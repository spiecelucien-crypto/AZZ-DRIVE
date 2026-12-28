// Compte gratuit : clé d'accès du téléphone (visage, empreinte ou code) et code de secours. Ni mot de passe, ni e-mail.
// Le service (dossier comptes/) garde un prénom, la voiture, la voix et l'affichage choisis. Jamais une position, un trajet, une adresse, un ami ou une plaque.
import { store } from './store.js';
import { COMPTES } from './config.js';
import { VOIX } from './voice.js';

const CLE = 'azzdrive.compte';
const JOUR = 864e5;
const DITS = {
  reseau: 'Pas de réponse. Vérifiez votre connexion, puis réessayez.', panne: 'Les comptes sont en panne pour le moment. Réessayez plus tard.', trop: 'Trop d\'essais. Attendez une minute, puis réessayez.',
  pseudo: 'Écrivez un prénom ou un pseudo.', annule: 'La demande a été fermée ou refusée. Réessayez, ou utilisez un code de secours.', inconnue: 'Cette clé d\'accès n\'ouvre aucun compte. Créez-en un, ou utilisez votre code de secours.',
  code: 'Ce code n\'ouvre aucun compte. Vérifiez les 24 lettres et chiffres.', session: 'Vous avez été déconnecté. Reconnectez-vous.', compte: 'Ce compte n\'existe plus.', defi: 'La demande a expiré. Réessayez.', deja: 'Ce téléphone a déjà une clé d\'accès pour ce compte.',
  'trop-de-cles': 'Ce compte a déjà dix clés d\'accès.', incompatible: 'Ce navigateur ne gère pas les clés d\'accès. Utilisez un code de secours.',
};
class Souci extends Error { constructor(quoi) { super(DITS[quoi] || 'La vérification a échoué. Réessayez, ou utilisez votre code de secours.'); this.quoi = quoi; } }

const b64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const oct = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const lis = () => { try { const e = JSON.parse(localStorage.getItem(CLE)); return e && e.jeton ? e : null; } catch { return null; } };
let etat = lis(), defi = null, attente = null, envoi = null;
const ecouteurs = new Set();
const range = (e) => { etat = e; try { e ? localStorage.setItem(CLE, JSON.stringify(e)) : localStorage.removeItem(CLE); } catch { /* navigation privée : le compte vaut jusqu'à la fermeture */ } ecouteurs.forEach((f) => f()); };

async function appel(nom, corps, jeton = etat?.jeton) {
  const [method, chemin] = nom.split(' '), arret = new AbortController(), t = setTimeout(() => arret.abort(), 12000); let r, d;
  try {
    r = await fetch(COMPTES + chemin, { method, keepalive: true, signal: arret.signal, headers: { ...(corps ? { 'content-type': 'application/json' } : {}), ...(jeton ? { authorization: 'Bearer ' + jeton } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
    d = await r.json();
  } catch { throw new Souci(r && r.status >= 500 ? 'panne' : 'reseau'); } finally { clearTimeout(t); }
  if (r.ok) return d;
  if (r.status === 401 && jeton && jeton === etat?.jeton) range(null);
  throw new Souci(d.erreur);
}

// Une clé créée sur un aperçu du site sert à tous les aperçus, jamais à vitrioweb.be
const site = () => { const h = location.hostname; return h.endsWith('vitrioweb.be') ? 'vitrioweb.be' : h.endsWith('.relaispose.workers.dev') ? 'relaispose.workers.dev' : h; };
// La demande est préparée à l'ouverture de l'écran : Safari veut que la clé soit réclamée juste après le toucher
const frais = () => defi && Date.now() - defi.t < 8 * 60e3;
async function demande() { if (!frais()) defi = { t: Date.now(), p: appel('POST /defi', {}, null) }; const p = defi.p; try { return (await p).defi; } catch (e) { defi = null; throw e; } }
const refus = (e) => { if (e instanceof Souci) return e; if (e?.name === 'InvalidStateError') return new Souci('deja'); return new Souci(e?.name === 'NotAllowedError' || e?.name === 'AbortError' ? 'annule' : 'incompatible'); };

async function nouvelleCle(pseudo) {
  try {
    const challenge = oct(await demande()); defi = null;
    const c = await navigator.credentials.create({ publicKey: { challenge, rp: { id: site(), name: 'AZZ DRIVE' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: pseudo, displayName: pseudo }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none', timeout: 120000 } });
    const spki = c.response.getPublicKey?.(); if (!spki) throw new Souci('incompatible');
    return { id: c.id, client: b64(c.response.clientDataJSON), auth: b64(c.response.getAuthenticatorData()), spki: b64(spki), algo: c.response.getPublicKeyAlgorithm() };
  } catch (e) { throw refus(e); }
}
const oublieCle = (id) => { if (id) globalThis.PublicKeyCredential?.signalUnknownCredential?.({ rpId: site(), credentialId: id }).catch(() => {}); }; // le téléphone retire une clé qui n'ouvre plus rien

const reglages = () => { const { model, vid, color } = store.get('car'), voix = store.get('voix'); return { car: { model, vid, color }, vue: store.get('vue'), mapStyle: store.get('mapStyle'), ...(VOIX.some((v) => v.id === voix) ? { voix } : {}) }; };
function recoit(d, cle) { // rend le compte ouvert ; l'écran décide ensuite quoi reprendre
  range({ jeton: d.jeton || etat.jeton, pseudo: d.compte.pseudo, cree: d.compte.cree, cles: d.compte.cles, appareils: d.compte.appareils, vu: Date.now(), cle: cle ?? etat?.cle ?? null }); return d.compte;
}

export const compte = {
  pret: !!COMPTES,
  get actif() { return !!etat; },
  get etat() { return etat; },
  get cleOk() { return !!(globalThis.PublicKeyCredential && navigator.credentials?.create && globalThis.isSecureContext); },
  sur(f) { ecouteurs.add(f); return () => ecouteurs.delete(f); },
  prepare() { if (this.cleOk) demande().catch(() => {}); },
  // Crée le compte et rend le code de secours. Une clé déjà créée est gardée si le réseau tombe au mauvais moment.
  async cree(pseudo, avecCle = true) {
    const cle = avecCle ? attente || (attente = await nouvelleCle(pseudo)) : null;
    try { const d = await appel('POST /compte', { pseudo, reglages: reglages(), ...(cle ? { cle } : {}) }, null); attente = null; recoit(d, cle?.id); return d.code; } catch (e) { if (attente && !['reseau', 'trop', 'pseudo'].includes(e.quoi)) { oublieCle(attente.id); attente = null; } throw e; }
  },
  async entre() {
    let c; try { const challenge = oct(await demande()); defi = null; c = await navigator.credentials.get({ publicKey: { challenge, rpId: site(), userVerification: 'required', timeout: 120000 } }); } catch (e) { throw refus(e); }
    try { return recoit(await appel('POST /entre', { id: c.id, client: b64(c.response.clientDataJSON), auth: b64(c.response.authenticatorData), sig: b64(c.response.signature) }, null), c.id); } catch (e) { if (e.quoi === 'inconnue') oublieCle(c.id); throw e; }
  },
  async entreCode(code) { return recoit(await appel('POST /entre-code', { code }, null)); },
  async ajouteCle() { const cle = await nouvelleCle(etat.pseudo); try { return recoit(await appel('POST /cle', { cle }), cle.id); } catch (e) { oublieCle(cle.id); throw e; } },
  async nouveauCode() { return (await appel('POST /code', {})).code; },
  // Cet appareil oublie le compte tout de suite, même sans réseau. Déconnecter les autres demande une réponse du service.
  async sors(partout) { const j = etat.jeton; if (partout) { await appel('POST /sortie', { partout: true }); range(null); return; } range(null); appel('POST /sortie', {}, j).catch(() => {}); },
  async supprime() { const cle = etat.cle; await appel('DELETE /moi', {}); oublieCle(cle); range(null); },
  // Une fois par jour, sans bloquer l'application : un compte supprimé ou déconnecté ailleurs se voit ici aussi
  relit() { if (etat && Date.now() - etat.vu > JOUR) appel('GET /moi').then((d) => recoit(d)).catch(() => {}); },
};
// Le compte suit les changements de voiture, de voix, de vue, de carte et de prénom
store.on((k) => {
  if (!etat || !['car', 'voix', 'vue', 'mapStyle', 'name'].includes(k)) return;
  clearTimeout(envoi); envoi = setTimeout(() => { if (etat) appel('PUT /moi', { reglages: reglages(), ...(store.get('name') ? { pseudo: store.get('name') } : {}) }).then((d) => recoit(d)).catch(() => {}); }, 2500);
});
