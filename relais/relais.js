// Relais de notifications d'AZZ DRIVE (Cloudflare Worker).
// Le téléphone du proche s'abonne à un canal, l'appli du conducteur y envoie un message, le relais le remet à Apple, Google ou Mozilla.
// Le relais ne peut rien lire : il reçoit l'empreinte du canal, jamais le canal, et des messages déjà chiffrés avec lui (js/canal.js).
import { DurableObject } from 'cloudflare:workers';

const TEXTE = new TextEncoder();
const PAR_CANAL = 5; // téléphones reliés au même canal
const PAR_HEURE = 20; // messages par canal
const OUBLI = 400 * 864e5; // un canal jamais utilisé pendant treize mois est effacé
const PERMISES = ['https://vitrioweb.be', 'https://www.vitrioweb.be', 'https://spiecelucien-crypto.github.io'];
const POUSSEURS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

export const b64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const oct = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const colle = (...l) => { const r = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; };

// ---------- Chiffrement demandé par les navigateurs : RFC 8291 (aes128gcm) ----------
async function hkdf(sel, secret, info, n) {
  const k = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sel, info }, k, n * 8));
}
export async function chiffre(abonne, message) {
  const ua = oct(abonne.p256dh), nous = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', nous.publicKey));
  const lui = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const commun = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: lui }, nous.privateKey, 256));
  const ikm = await hkdf(oct(abonne.auth), commun, colle(TEXTE.encode('WebPush: info\0'), ua, pub), 32), sel = crypto.getRandomValues(new Uint8Array(16));
  const cle = await crypto.subtle.importKey('raw', await hkdf(sel, ikm, TEXTE.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(sel, ikm, TEXTE.encode('Content-Encoding: nonce\0'), 12);
  const corps = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, colle(TEXTE.encode(message), new Uint8Array([2]))));
  return colle(sel, new Uint8Array([0, 0, 16, 0, pub.length]), pub, corps); // taille d'enregistrement : 4096
}

// ---------- Une seule paire de clés pour tout le relais (VAPID), créée ici et jamais sortie ----------
export class Cles extends DurableObject {
  async paire() {
    let k = await this.ctx.storage.get('cles');
    if (!k) await this.ctx.blockConcurrencyWhile(async () => {
      k = await this.ctx.storage.get('cles'); if (k) return;
      const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      k = { pub: b64(await crypto.subtle.exportKey('raw', p.publicKey)), priv: await crypto.subtle.exportKey('jwk', p.privateKey) }; await this.ctx.storage.put('cles', k);
    });
    return k;
  }
  async publique() { return (await this.paire()).pub; }
  async signe(origine) { // jeton valable douze heures pour un service de notifications, réutilisé tant qu'il reste une heure
    this.jetons ||= new Map(); const n = Math.floor(Date.now() / 1000), j = this.jetons.get(origine); if (j && j.exp - n > 3600) return j.t;
    const k = await this.paire(), exp = n + 43200, corps = [{ typ: 'JWT', alg: 'ES256' }, { aud: origine, exp, sub: 'https://vitrioweb.be' }].map((x) => b64(TEXTE.encode(JSON.stringify(x)))).join('.');
    const cle = await crypto.subtle.importKey('jwk', k.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const t = `vapid t=${corps}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cle, TEXTE.encode(corps)))}, k=${k.pub}`; this.jetons.set(origine, { t, exp }); return t;
  }
}

// ---------- Un canal : les téléphones reliés ----------
export class Canal extends DurableObject {
  async lit() { return (await this.ctx.storage.get('abonnes')) || []; }
  async garde(l) { if (l.length) { await this.ctx.storage.put('abonnes', l); await this.ctx.storage.setAlarm(Date.now() + OUBLI); } else await this.ctx.storage.deleteAll(); }
  async alarm() { await this.ctx.storage.deleteAll(); }
  async relie(a) { const l = (await this.lit()).filter((x) => x.endpoint !== a.endpoint); l.push(a); await this.garde(l.slice(-PAR_CANAL)); return l.length; }
  async retire(endpoint) { await this.garde((await this.lit()).filter((x) => x.endpoint !== endpoint)); }
  async envoie(message) {
    const l = await this.lit(); if (!l.length) return { relies: 0, recus: 0 };
    const n = Date.now(); this.envois = (this.envois || []).filter((t) => n - t < 36e5); if (this.envois.length >= PAR_HEURE) return { trop: true }; this.envois.push(n);
    const cles = this.env.CLES.get(this.env.CLES.idFromName('relais'));
    const r = await Promise.all(l.map(async (a) => {
      try {
        const q = await fetch(a.endpoint, { method: 'POST', redirect: 'manual', headers: { Authorization: await cles.signe(new URL(a.endpoint).origin), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '14400', Urgency: 'high' }, body: await chiffre(a, message) });
        if (q.status !== 201 && q.status !== 200 && q.status !== 202) console.log('refus', new URL(a.endpoint).hostname, q.status);
        return q.status;
      } catch (e) { console.log('échec', e.message); return 0; }
    }));
    const partis = r.map((s) => s === 404 || s === 410); // téléphone désabonné
    await this.garde(l.filter((_, i) => !partis[i]));
    return { relies: l.length - partis.filter(Boolean).length, recus: r.filter((s) => s >= 200 && s < 300).length };
  }
}

// ---------- Adresses : GET /cle, PUT et DELETE /c/<empreinte>, POST /c/<empreinte> ----------
const rep = (corps, status, cors) => new Response(corps === null ? null : JSON.stringify(corps), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
function abonnement(a, essais) { // rien n'est envoyé ailleurs que chez les quatre services de notifications des navigateurs
  if (!a || typeof a.endpoint !== 'string' || a.endpoint.length > 1000 || !/^[\w-]{86,88}$/.test(a.p256dh || '') || !/^[\w-]{21,24}$/.test(a.auth || '')) return null;
  let u; try { u = new URL(a.endpoint); } catch { return null; }
  if (!(u.protocol === 'https:' && !u.port && !u.username && POUSSEURS.some((h) => h.test(u.hostname))) && !(essais && u.hostname === '127.0.0.1')) return null;
  return { endpoint: u.href, p256dh: a.p256dh, auth: a.auth };
}
export default {
  async fetch(req, env) {
    const u = new URL(req.url), o = req.headers.get('origin') || '', permise = PERMISES.includes(o) || (env.APERCUS && new RegExp(env.APERCUS).test(o));
    const cors = permise ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' } : {};
    if (u.pathname === '/cle' && req.method === 'GET') return rep({ cle: await env.CLES.get(env.CLES.idFromName('relais')).publique() }, 200, cors); // clé publique : sert aussi à voir que le relais répond
    if (!permise) return rep({ erreur: 'origine' }, 403, cors);
    if (req.method === 'OPTIONS') return rep(null, 204, cors);
    const m = /^\/c\/([0-9a-f]{40})$/.exec(u.pathname); if (!m) return rep({ erreur: 'adresse' }, 404, cors);
    if (+(req.headers.get('content-length') || 0) > 4000) return rep({ erreur: 'taille' }, 413, cors);
    const texte = await req.text(); if (texte.length > 4000) return rep({ erreur: 'taille' }, 413, cors);
    let d; try { d = JSON.parse(texte); } catch { return rep({ erreur: 'format' }, 400, cors); }
    const canal = env.CANAUX.get(env.CANAUX.idFromName(m[1]));
    if (req.method === 'PUT' || req.method === 'DELETE') {
      const a = abonnement(d, env.ESSAIS); if (!a) return rep({ erreur: 'abonnement' }, 400, cors);
      if (req.method === 'DELETE') { await canal.retire(a.endpoint); return rep({ ok: true }, 200, cors); }
      return rep({ relies: await canal.relie(a) }, 200, cors);
    }
    if (req.method === 'POST') {
      if (typeof d.m !== 'string' || !/^[\w-]{20,3000}$/.test(d.m)) return rep({ erreur: 'message' }, 400, cors);
      const r = await canal.envoie(JSON.stringify({ c: m[1], m: d.m })); return r.trop ? rep({ erreur: 'trop' }, 429, cors) : rep(r, 200, cors);
    }
    return rep({ erreur: 'méthode' }, 405, cors);
  },
};
