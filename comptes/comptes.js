// Comptes gratuits d'AZZ DRIVE (Cloudflare Worker et base D1 hébergée dans l'Union européenne).
// Pas de mot de passe ni d'adresse e-mail : une clé d'accès (Face ID, empreinte, code du téléphone) et un code de secours.
// Ce que la base garde : un prénom ou pseudo, la voiture et la voix choisies, la date de création, le dernier jour d'utilisation.
// Elle ne garde ni position, ni trajet, ni adresse, ni ami, ni plaque. Le code de secours et les jetons n'y sont que sous forme d'empreinte.

const PERMISES = { 'https://vitrioweb.be': 'vitrioweb.be', 'https://www.vitrioweb.be': 'vitrioweb.be' };
const TEXTE = new TextEncoder();
const JOUR = 864e5;
const DEFI = 10 * 60e3; // une demande de clé d'accès vaut dix minutes
const SESSION = 400; // jours sans utilisation avant de redemander la connexion
const OUBLI = 730; // jours sans utilisation avant d'effacer le compte
const PAR_COMPTE = 10; // appareils connectés et clés d'accès par compte
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // sans I, L, O, U : rien à confondre en recopiant

export const b64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const oct = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const hache = async (o) => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof o === 'string' ? TEXTE.encode(o) : o));
const empreinte = async (t) => b64(await hache(t));
const hasard = (n) => crypto.getRandomValues(new Uint8Array(n));
const lettres = (n) => [...hasard(n)].map((x) => ALPHABET[x & 31]).join('');
const jour = () => Math.floor(Date.now() / JOUR);
const pareil = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
class Refus extends Error { constructor(quoi, status = 400) { super(quoi); this.status = status; } }
const exige = (v, quoi, status) => { if (!v) throw new Refus(quoi, status); };

// ---------- Ce que l'appli a le droit d'enregistrer ----------
export function pseudoSur(t) {
  const p = typeof t === 'string' ? t.normalize('NFC').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24) : '';
  exige(p, 'pseudo'); return p;
}
export function reglagesSurs(r) {
  exige(r && typeof r === 'object' && !Array.isArray(r), 'reglages');
  const s = {}, mot = (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
  if (r.car && typeof r.car === 'object' && mot(r.car.model) && /^#[0-9a-f]{6}$/i.test(r.car.color)) s.car = { model: r.car.model, vid: mot(r.car.vid) ? r.car.vid : '', color: r.car.color };
  for (const k of ['voix', 'vue', 'mapStyle']) if (mot(r[k])) s[k] = r[k];
  return JSON.stringify(s);
}

// ---------- Clé d'accès (WebAuthn) ----------
export function brute(der) { // signature ECDSA : de la forme DER du téléphone aux 64 octets attendus ici
  exige(der[0] === 0x30 && der[1] === der.length - 2 && der.length < 80, 'signature');
  let i = 2; const r = new Uint8Array(64);
  for (const fin of [32, 64]) {
    exige(der[i] === 2, 'signature'); const n = der[i + 1]; let v = der.slice(i + 2, i + 2 + n); exige(n > 0 && v.length === n, 'signature'); i += 2 + n;
    while (v.length > 1 && v[0] === 0) v = v.slice(1); exige(v.length <= 32, 'signature'); r.set(v, fin - v.length);
  }
  exige(i === der.length, 'signature'); return r;
}
const ALGOS = { '-7': [{ name: 'ECDSA', namedCurve: 'P-256' }, { name: 'ECDSA', hash: 'SHA-256' }], '-257': [{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, { name: 'RSASSA-PKCS1-v1_5' }] };
const texteB64 = (t, max, quoi) => { exige(typeof t === 'string' && t.length <= max && /^[\w-]+$/.test(t), quoi); return oct(t); };

// Vérifie ce que le téléphone a signé : la bonne sorte, notre demande, notre site, une vraie personne. Rend les données utiles.
async function lit(d, type, site, origine) {
  const client = texteB64(d.client, 2000, 'cle'), auth = texteB64(d.auth, 4000, 'cle'); let c;
  try { c = JSON.parse(new TextDecoder().decode(client)); } catch { throw new Refus('cle'); }
  exige(c.type === type && c.origin === origine && !c.crossOrigin && typeof c.challenge === 'string', 'cle');
  exige(auth.length >= 37 && pareil(auth.slice(0, 32), await hache(site)), 'cle');
  exige((auth[32] & 5) === 5, 'cle'); // présence et vérification (visage, empreinte ou code)
  return { client, auth, defi: c.challenge, compteur: new DataView(auth.buffer, auth.byteOffset + 33, 4).getUint32(0) };
}
async function neuve(d, site, origine) { // une nouvelle clé d'accès
  const r = await lit(d, 'webauthn.create', site, origine), id = texteB64(d.id, 700, 'cle'), spki = texteB64(d.spki, 1200, 'cle'), algo = ALGOS[d.algo]; exige(algo, 'algo');
  const n = r.auth.length > 55 && (r.auth[53] << 8) | r.auth[54]; exige((r.auth[32] & 64) && n === id.length && pareil(r.auth.slice(55, 55 + n), id), 'cle'); // l'identifiant est bien celui de cette clé
  try { await crypto.subtle.importKey('spki', spki, algo[0], false, ['verify']); } catch { throw new Refus('cle'); }
  return { ...r, id: d.id, spki: d.spki, algo: +d.algo };
}

// ---------- Base ----------
const une = (env, sql, ...v) => env.BASE.prepare(sql).bind(...v).first();
const ordre = (env, sql, ...v) => env.BASE.prepare(sql).bind(...v);
async function consomme(env, defi) { // une demande ne sert qu'une fois
  exige(/^[\w-]{43}$/.test(defi || ''), 'defi'); const l = await une(env, 'DELETE FROM defis WHERE id = ? RETURNING fin', defi); exige(l && l.fin > Date.now(), 'defi');
}
async function session(env, compte) { // rend le jeton, dont la base ne garde que l'empreinte ; les plus anciens appareils au-delà de dix sont déconnectés
  const jeton = b64(hasard(32));
  await env.BASE.batch([
    ordre(env, 'INSERT INTO sessions (jeton, compte, vu) VALUES (?, ?, ?)', await empreinte(jeton), compte, jour()),
    ordre(env, 'DELETE FROM sessions WHERE compte = ?1 AND rowid NOT IN (SELECT rowid FROM sessions WHERE compte = ?1 ORDER BY rowid DESC LIMIT ?2)', compte, PAR_COMPTE),
    ordre(env, 'UPDATE comptes SET vu = ? WHERE id = ?', jour(), compte),
  ]);
  return jeton;
}
async function fiche(env, id) {
  const c = await une(env, 'SELECT id, pseudo, reglages, cree, vu, (SELECT count(*) FROM cles WHERE compte = comptes.id) AS cles, (SELECT count(*) FROM sessions WHERE compte = comptes.id) AS appareils FROM comptes WHERE id = ?', id);
  exige(c, 'compte', 401); return { pseudo: c.pseudo, reglages: JSON.parse(c.reglages), cree: c.cree, vu: c.vu, cles: c.cles, appareils: c.appareils };
}
async function secours(id) { const s = lettres(16); return { code: (id + s).match(/.{4}/g).join('-'), hache: await empreinte(id + s) }; }
async function connecte(req, env) {
  const m = /^Bearer ([\w-]{43})$/.exec(req.headers.get('authorization') || ''); exige(m, 'session', 401);
  const h = await empreinte(m[1]), s = await une(env, 'SELECT compte, vu FROM sessions WHERE jeton = ?', h); exige(s && jour() - s.vu <= SESSION, 'session', 401);
  if (s.vu !== jour()) await env.BASE.batch([ordre(env, 'UPDATE sessions SET vu = ? WHERE jeton = ?', jour(), h), ordre(env, 'UPDATE comptes SET vu = ? WHERE id = ?', jour(), s.compte)]);
  return { id: s.compte, jeton: h };
}

// ---------- Adresses ----------
const ROUTES = {
  'POST /defi': async (d, { env }) => { const id = b64(hasard(32)); await ordre(env, 'INSERT INTO defis (id, fin) VALUES (?, ?)', id, Date.now() + DEFI).run(); return { defi: id }; },
  'POST /compte': async (d, { env, site, origine }) => { // création, avec ou sans clé d'accès
    const pseudo = pseudoSur(d.pseudo), reglages = reglagesSurs(d.reglages || {}), id = lettres(8), s = await secours(id); let cle = null;
    if (d.cle) { cle = await neuve(d.cle, site, origine); await consomme(env, cle.defi); }
    const l = [ordre(env, 'INSERT INTO comptes (id, pseudo, reglages, secours, cree, vu) VALUES (?, ?, ?, ?, ?, ?)', id, pseudo, reglages, s.hache, jour(), jour())];
    if (cle) l.push(ordre(env, 'INSERT INTO cles (id, compte, site, spki, algo, compteur) VALUES (?, ?, ?, ?, ?, ?)', cle.id, id, site, cle.spki, cle.algo, cle.compteur));
    await env.BASE.batch(l); return { jeton: await session(env, id), code: s.code, compte: await fiche(env, id) };
  },
  'POST /entre': async (d, { env, site, origine }) => { // retour avec la clé d'accès
    const r = await lit(d, 'webauthn.get', site, origine); await consomme(env, r.defi); texteB64(d.id, 700, 'cle');
    const k = await une(env, 'SELECT compte, spki, algo, compteur FROM cles WHERE id = ? AND site = ?', d.id, site); exige(k, 'inconnue', 404);
    const [importe, verifie] = ALGOS[k.algo], sig = texteB64(d.sig, 1200, 'signature'), cle = await crypto.subtle.importKey('spki', oct(k.spki), importe, false, ['verify']);
    const signe = new Uint8Array(r.auth.length + 32); signe.set(r.auth); signe.set(await hache(r.client), r.auth.length);
    exige(await crypto.subtle.verify(verifie, cle, k.algo === -7 ? brute(sig) : sig, signe), 'signature', 403);
    exige(!(k.compteur && r.compteur <= k.compteur), 'copie', 403); // clé recopiée ailleurs
    if (r.compteur) await ordre(env, 'UPDATE cles SET compteur = ? WHERE id = ?', r.compteur, d.id).run();
    return { jeton: await session(env, k.compte), compte: await fiche(env, k.compte) };
  },
  'POST /entre-code': async (d, { env }) => { // retour avec le code de secours
    const t = String(d.code || '').slice(0, 60).toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0').replace(/[^0-9A-Z]/g, ''); exige(t.length === 24, 'code');
    const c = await une(env, 'SELECT id, secours FROM comptes WHERE id = ?', t.slice(0, 8)), h = await empreinte(t); exige(c && pareil(TEXTE.encode(h), TEXTE.encode(c.secours)), 'code', 403);
    return { jeton: await session(env, c.id), compte: await fiche(env, c.id) };
  },
  'GET /moi': async (d, { env, moi }) => ({ compte: await fiche(env, (await moi()).id) }),
  'PUT /moi': async (d, { env, moi }) => {
    const { id } = await moi(); if (d.pseudo !== undefined) await ordre(env, 'UPDATE comptes SET pseudo = ? WHERE id = ?', pseudoSur(d.pseudo), id).run();
    if (d.reglages !== undefined) await ordre(env, 'UPDATE comptes SET reglages = ? WHERE id = ?', reglagesSurs(d.reglages), id).run(); return { compte: await fiche(env, id) };
  },
  'POST /cle': async (d, { env, site, origine, moi }) => { // une clé d'accès de plus, sur un compte ouvert avec le code
    const { id } = await moi(), k = await neuve(d.cle || {}, site, origine); await consomme(env, k.defi);
    exige((await une(env, 'SELECT count(*) AS n FROM cles WHERE compte = ?', id)).n < PAR_COMPTE, 'trop-de-cles', 409);
    await ordre(env, 'INSERT INTO cles (id, compte, site, spki, algo, compteur) VALUES (?, ?, ?, ?, ?, ?)', k.id, id, site, k.spki, k.algo, k.compteur).run(); return { compte: await fiche(env, id) };
  },
  'POST /code': async (d, { env, moi }) => { const { id } = await moi(), s = await secours(id); await ordre(env, 'UPDATE comptes SET secours = ? WHERE id = ?', s.hache, id).run(); return { code: s.code }; }, // l'ancien code ne vaut plus rien
  'POST /sortie': async (d, { env, moi }) => { const m = await moi(); await ordre(env, d.partout ? 'DELETE FROM sessions WHERE compte = ?' : 'DELETE FROM sessions WHERE jeton = ?', d.partout ? m.id : m.jeton).run(); return { ok: true }; },
  'DELETE /moi': async (d, { env, moi }) => { await efface(env, (await moi()).id); return { ok: true }; },
};
const efface = (env, id) => env.BASE.batch(['DELETE FROM sessions WHERE compte = ?', 'DELETE FROM cles WHERE compte = ?', 'DELETE FROM comptes WHERE id = ?'].map((q) => ordre(env, q, id)));
const STRICTES = new Set(['POST /compte', 'POST /entre', 'POST /entre-code']);

export default {
  async fetch(req, env) {
    const u = new URL(req.url), origine = req.headers.get('origin') || '', site = (env.OUVERT !== 'non' && PERMISES[origine]) || (env.APERCUS && new RegExp(env.APERCUS).test(origine) ? env.SITE_APERCU || new URL(origine).hostname : '');
    const cors = site ? { 'access-control-allow-origin': origine, 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '86400', vary: 'origin' } : {};
    const rep = (corps, status = 200) => new Response(corps === null ? null : JSON.stringify(corps), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    if (u.pathname === '/etat' && req.method === 'GET') { try { await une(env, 'SELECT count(*) AS n FROM comptes'); return rep({ ok: true }); } catch { return rep({ ok: false }, 503); } }
    if (!site) return rep({ erreur: 'origine' }, 403);
    if (req.method === 'OPTIONS') return rep(null, 204);
    const nom = `${req.method} ${u.pathname}`, faire = Object.hasOwn(ROUTES, nom) && ROUTES[nom]; if (!faire) return rep({ erreur: 'adresse' }, 404);
    try {
      const ip = req.headers.get('cf-connecting-ip') || 'local'; // sert à compter sur une minute, jamais enregistrée
      for (const l of STRICTES.has(nom) ? [env.LIMITE, env.LIMITE_ENTREE] : [env.LIMITE]) if (l) exige((await l.limit({ key: ip })).success, 'trop', 429);
      const texte = req.method === 'GET' ? '' : await req.text(); exige(texte.length <= 9000, 'taille', 413);
      let d; try { d = texte ? JSON.parse(texte) : {}; } catch { throw new Refus('format'); } exige(d && typeof d === 'object', 'format');
      return rep(await faire(d, { env, site, origine, moi: () => connecte(req, env) }));
    } catch (e) {
      if (e instanceof Refus) return rep({ erreur: e.message }, e.status);
      console.log('panne', nom, e.message); return rep({ erreur: 'panne' }, 500);
    }
  },
  // Chaque nuit : demandes périmées, appareils oubliés, puis comptes jamais rouverts depuis deux ans
  async scheduled(evenement, env) {
    await ordre(env, 'DELETE FROM defis WHERE fin < ?', Date.now()).run();
    await ordre(env, 'DELETE FROM sessions WHERE vu < ?', jour() - SESSION).run();
    const vieux = 'SELECT id FROM comptes WHERE vu < ?', d = jour() - OUBLI;
    await env.BASE.batch([ordre(env, `DELETE FROM sessions WHERE compte IN (${vieux})`, d), ordre(env, `DELETE FROM cles WHERE compte IN (${vieux})`, d), ordre(env, 'DELETE FROM comptes WHERE vu < ?', d)]);
  },
};
