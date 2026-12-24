// Amis sur la route : chacun voit la voiture des autres, sans compte ni serveur à nous.
// - Le lien d'ami contient une clé publique : il sert à demander, il ne montre aucune position.
// - Une fois la demande acceptée, chacun donne à l'autre la clé secrète de ses positions.
// - Les positions voyagent chiffrées (AES-GCM) par les relais publics et ne sont pas conservées.
import { live, ROOT } from './live.js';
import { store } from './store.js';
import { appBase } from './share.js';
import { dist, bearing, angleDiff } from './geo.js';

const enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const deb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const COULEURS = ['#30d158', '#ff9f0a', '#bf5af2', '#64d2ff', '#ff6482', '#ffd60a'];
const COURBE = { name: 'ECDH', namedCurve: 'P-256' };
const PRESENT = 75000; // sans nouvelle depuis ce délai, l'ami n'est plus affiché
// La voiture d'un ami vient du réseau : on ne garde que ce qui est attendu
const autoSure = (c) => (c && typeof c === 'object' ? { model: String(c.model || 'citadine').slice(0, 20), vid: String(c.vid || '').slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#3a4a66', plate: String(c.plate || '').slice(0, 10) } : null);
const nomCourt = (s) => String(s || '').trim().slice(0, 24) || 'Ami';

const hache = async (...morceaux) => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(morceaux.flatMap((m) => [...(typeof m === 'string' ? enc.encode(m) : m)]))));
const hex = (u, n) => [...u.slice(0, n)].map((x) => x.toString(16).padStart(2, '0')).join('');
const cleAES = (octets) => crypto.subtle.importKey('raw', octets, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function ferme(cle, o) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return b64(new Uint8Array([...iv, ...new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, enc.encode(JSON.stringify(o))))]));
}
async function ouvre(cle, x) {
  try { const b = deb64(x); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, cle, b.slice(12)))); } catch { return null; }
}
const canaux = new Map();
async function canal(secret) { // secret de position -> sujet du relais et clé de lecture
  if (!canaux.has(secret)) { const s = deb64(secret); canaux.set(secret, { sujet: hex(await hache('azz-sujet', s), 12), cle: await cleAES(await hache('azz-cle', s)) }); }
  return canaux.get(secret);
}
const idDe = async (pub) => hex(await hache('azz-id', deb64(pub)), 9);

class Amis {
  constructor() { this.etats = new Map(); this.ecoutes = new Set(); this.unsub = new Map(); this.alertes = new Map(); this.dernier = 0; this.jeton = 0; }
  sur(f) { this.ecoutes.add(f); return () => this.ecoutes.delete(f); }
  dit(e) { this.ecoutes.forEach((f) => f(e)); }
  get liste() { return store.get('amis') || []; }
  get demandes() { return store.get('demandes') || []; }
  get envoyees() { return store.get('envoyees') || []; }
  get nom() { return store.get('name') || ''; }
  get possible() { return !!(globalThis.crypto && crypto.subtle); }

  // Identité de l'appareil, créée au premier usage et gardée ici seulement
  async moi() {
    if (this.id) return this.id;
    let m = store.get('moi');
    if (!m) {
      const p = await crypto.subtle.generateKey(COURBE, true, ['deriveBits']);
      const pub = b64(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey)));
      m = { id: await idDe(pub), pub, prive: await crypto.subtle.exportKey('jwk', p.privateKey), secret: b64(crypto.getRandomValues(new Uint8Array(16))) };
      store.set('moi', m);
    }
    this.prive = await crypto.subtle.importKey('jwk', m.prive, COURBE, false, ['deriveBits']);
    this.id = m;
    return m;
  }
  async commune(pub) { // clé connue seulement des deux personnes
    await this.moi();
    const k = await crypto.subtle.importKey('raw', deb64(pub), COURBE, false, []);
    return cleAES(await hache('azz-boite', new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: k }, this.prive, 256))));
  }
  async lien() { const m = await this.moi(); this.demarre().catch(() => {}); /* prêt à recevoir la demande, même par le code QR */ return `${appBase()}#ami=${m.pub}.${b64(enc.encode(this.nom || 'Un ami'))}`; }

  // Accepte le lien complet ou seulement la partie après « ami= »
  async lis(texte) {
    const m = /(?:ami=)?([A-Za-z0-9_-]{87})\.([A-Za-z0-9_-]*)/.exec(String(texte || ''));
    if (!m) return null;
    let nom = 'Ami'; try { nom = nomCourt(dec.decode(deb64(m[2]))); } catch { /* nom illisible */ }
    return { id: await idDe(m[1]), pub: m[1], nom };
  }

  voiture() { const c = store.get('car') || {}; return { model: c.model, vid: c.vid || '', color: c.color, plate: c.plate }; }
  async ecris(vers, o, garder = true) {
    const m = await this.moi();
    const x = await ferme(await this.commune(vers.pub), { ...o, nom: this.nom || 'Un ami', t: Date.now() });
    await live.publish(`${ROOT}/ami/${vers.id}/boite/${m.id}-${o.type}`, { k: m.pub, x }, { retain: garder });
  }

  async demande(a) {
    const m = await this.moi();
    if (a.id === m.id) throw new Error('C\'est votre propre lien : envoyez-le à un ami.');
    if (this.liste.some((x) => x.id === a.id)) throw new Error(`${a.nom} est déjà dans vos amis.`);
    const deja = this.demandes.find((x) => x.id === a.id);
    if (deja) return this.accepte(a.id);
    store.set('envoyees', [...this.envoyees.filter((x) => x.id !== a.id), { ...a, t: Date.now() }]);
    await this.demarre();
    await this.ecris(a, { type: 'demande', secret: m.secret, car: this.voiture() });
    this.dit({ type: 'liste' });
  }
  async accepte(id) {
    const d = this.demandes.find((x) => x.id === id); if (!d) return;
    const m = await this.moi();
    store.set('demandes', this.demandes.filter((x) => x.id !== id));
    this.range(d);
    await this.demarre();
    await this.ecris(d, { type: 'accord', secret: m.secret, car: this.voiture() });
    this.dit({ type: 'liste' });
  }
  refuse(id) { store.set('demandes', this.demandes.filter((x) => x.id !== id)); this.dit({ type: 'liste' }); }
  annule(id) { const a = this.envoyees.find((x) => x.id === id); store.set('envoyees', this.envoyees.filter((x) => x.id !== id)); if (a) this.moi().then((m) => live.publish(`${ROOT}/ami/${a.id}/boite/${m.id}-demande`, null, { retain: true })).catch(() => {}); this.dit({ type: 'liste' }); }
  range(a) {
    const l = this.liste.slice(), i = l.findIndex((x) => x.id === a.id);
    const v = { id: a.id, pub: a.pub, secret: a.secret, nom: nomCourt(a.nom), car: a.car || null };
    if (i >= 0) l[i] = { ...l[i], ...v, car: v.car || l[i].car }; else l.push({ ...v, couleur: COULEURS[l.length % COULEURS.length], croise: 0, depuis: Date.now() });
    store.set('amis', l);
  }
  // Retirer quelqu'un change ma clé : les autres reçoivent la nouvelle, cette personne ne voit plus rien.
  async retire(id) {
    await this.moi(); await this.publie({ fin: 1 });
    store.set('amis', this.liste.filter((x) => x.id !== id)); this.etats.delete(id);
    this.id = { ...this.id, secret: b64(crypto.getRandomValues(new Uint8Array(16))) }; store.set('moi', this.id);
    for (const a of this.liste) this.ecris(a, { type: 'cle', secret: this.id.secret }).catch(() => {});
    await this.demarre(); this.dit({ type: 'liste' });
  }
  async salue(id) { const a = this.liste.find((x) => x.id === id); if (a) await this.ecris(a, { type: 'salut' }, false); }

  async demarre() {
    if (!this.possible || (!store.get('moi') && !this.liste.length)) return;
    const jeton = ++this.jeton, m = await this.moi(), voulu = new Map();
    voulu.set(`${ROOT}/ami/${m.id}/boite/+`, (t, d) => this.recoitBoite(t, d));
    for (const a of this.liste) voulu.set(`${ROOT}/ami/${(await canal(a.secret)).sujet}/pos`, (t, d) => this.recoitPos(a.id, a.secret, d));
    if (jeton !== this.jeton) return;
    for (const [k, u] of this.unsub) if (!voulu.has(k)) { u(); this.unsub.delete(k); }
    for (const [k, f] of voulu) if (!this.unsub.has(k)) { this.unsub.set(k, () => {}); const u = await live.subscribe(k, f); this.unsub.set(k, u); }
  }
  // Une demande restée sans réponse est renvoyée à l'ouverture (les relais publics oublient parfois)
  async relance() { const m = this.envoyees.length && await this.moi(); for (const a of this.envoyees) if (Date.now() - a.t < 14 * 864e5) this.ecris(a, { type: 'demande', secret: m.secret, car: this.voiture() }).catch(() => {}); }

  async recoitBoite(sujet, d) {
    if (!d || typeof d.k !== 'string' || typeof d.x !== 'string') return;
    let m = null, id = '';
    try { id = await idDe(d.k); m = await ouvre(await this.commune(d.k), d.x); } catch { /* message étranger */ }
    if (!m) return;
    if (m.type !== 'salut') live.publish(sujet, null, { retain: true }).catch(() => {});
    const a = { id, pub: d.k, secret: m.secret, nom: nomCourt(m.nom), car: autoSure(m.car) }, ami = this.liste.find((x) => x.id === id), envoi = this.envoyees.find((x) => x.id === id);
    if (m.type === 'salut') { if (ami && Date.now() - m.t < 30000) { const e = this.etats.get(id); if (e) e.salut = Date.now(); this.dit({ type: 'salut', nom: ami.nom, id }); } return; }
    if (typeof m.secret !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(m.secret)) return;
    if (m.type === 'demande' && !ami && !envoi) {
      const neuve = !this.demandes.some((x) => x.id === id);
      store.set('demandes', [...this.demandes.filter((x) => x.id !== id), { ...a, t: m.t }].slice(-20));
      this.dit({ type: neuve ? 'demande' : 'liste', nom: a.nom, id });
    } else if (m.type === 'demande' || (m.type === 'accord' && (envoi || ami))) {
      // Nous nous sommes demandés tous les deux, ou ma demande est acceptée
      store.set('envoyees', this.envoyees.filter((x) => x.id !== id)); this.range(a); await this.demarre();
      if (m.type === 'demande') this.ecris(a, { type: 'accord', secret: this.id.secret, car: this.voiture() }).catch(() => {});
      this.dit({ type: ami ? 'liste' : 'nouveau', nom: a.nom, id });
    } else if (m.type === 'cle' && ami) { this.range({ ...a, nom: m.nom || ami.nom }); await this.demarre(); this.dit({ type: 'liste' }); }
  }
  async recoitPos(id, secret, d) {
    if (!d || typeof d.x !== 'string') return;
    const m = await ouvre((await canal(secret)).cle, d.x), a = this.liste.find((x) => x.id === id);
    if (!m || !a || Math.abs(Date.now() - m.t) > PRESENT) return;
    if (m.fin) { this.etats.delete(id); this.dit({ type: 'positions' }); return; }
    const av = this.etats.get(id) || {};
    if (!Array.isArray(m.c) || !m.c.every(Number.isFinite) || (av.t && m.t < av.t)) return;
    const nom = m.n ? nomCourt(m.n) : a.nom;
    const car = autoSure(m.car);
    if (nom !== a.nom || (car && JSON.stringify(car) !== JSON.stringify(a.car))) store.set('amis', this.liste.map((x) => (x.id === id ? { ...x, nom, car: car || x.car } : x)));
    this.etats.set(id, { ...av, coord: m.c, cap: +m.h || 0, vitesse: +m.v || 0, t: m.t, essai: !!m.e, recu: Date.now() });
    this.dit({ type: 'positions' });
  }

  // Envoi de ma position : souvent en roulant, rarement à l'arrêt, jamais si je suis invisible
  position(fix, { conduite = false, essai = false } = {}) {
    const v = store.get('visible');
    if (!this.liste.length || v === 'jamais' || (v === 'conduite' && !conduite)) return;
    const n = Date.now(); if (n - this.dernier < ((fix.speed || 0) > 1 ? 1500 : 12000)) return;
    this.dernier = n;
    this.publie({ c: [+fix.coord[0].toFixed(6), +fix.coord[1].toFixed(6)], h: Math.round((this.cap = fix.heading ?? this.cap ?? 0)), v: +(fix.speed || 0).toFixed(1), n: this.nom, car: this.voiture(), ...(essai ? { e: 1 } : {}) });
  }
  async publie(o) { try { const { sujet, cle } = await canal((await this.moi()).secret); await live.publish(`${ROOT}/ami/${sujet}/pos`, { x: await ferme(cle, { ...o, t: Date.now() }) }); } catch { /* hors ligne : la prochaine position suivra */ } }
  disparais() { this.dernier = 0; if (this.liste.length) this.publie({ fin: 1 }); }

  // Mes amis, du plus proche au plus loin ; « etat » est vide si la personne n'est pas en ligne
  proches(coord) {
    const n = Date.now();
    return (this.exemple ? [...this.liste, this.exemple] : this.liste).map((a) => { const e = this.etats.get(a.id), ok = e && n - e.recu < PRESENT; return { ...a, etat: ok ? e : null, d: ok && coord ? dist(coord, e.coord) : null }; })
      .sort((x, y) => (x.d ?? 1e12) - (y.d ?? 1e12));
  }
  // Prévient quand un ami est tout près, puis quand on vient de le croiser
  surveille(coord, cap) {
    const n = Date.now();
    for (const a of this.proches(coord)) {
      if (!a.etat) continue;
      const w = this.alertes.get(a.id) || { min: 1e9, pres: 0, croise: 0 }; this.alertes.set(a.id, w);
      if (a.d < 500 && a.d > 45 && n - w.pres > 600000) {
        w.pres = n; const r = cap == null ? null : angleDiff(cap, bearing(coord, a.etat.coord));
        this.dit({ type: 'pres', nom: a.nom, id: a.id, d: a.d, ou: r == null ? '' : Math.abs(r) < 50 ? 'devant vous' : Math.abs(r) > 130 ? 'derrière vous' : r > 0 ? 'sur votre droite' : 'sur votre gauche' });
      }
      if (a.d > 600) { w.min = 1e9; continue; }
      if (a.d < w.min) w.min = a.d;
      else if (w.min < 45 && a.d > w.min + 35) {
        w.min = 1e9;
        if (n - w.croise > 120000) { w.croise = n; store.set('amis', this.liste.map((x) => (x.id === a.id ? { ...x, croise: (x.croise || 0) + 1, croiseLe: n } : x))); this.dit({ type: 'croise', nom: a.nom, id: a.id }); }
      }
    }
  }
}
export const amis = new Amis();
