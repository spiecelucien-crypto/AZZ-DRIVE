// Écrans du compte gratuit : le proposer quand une fonction le demande, l'ouvrir ailleurs avec la clé d'accès ou le code, le gérer dans les réglages.
import { $, esc, toast, openSheet, closeSheet, copy } from './ui.js';
import { icon } from './icons.js';
import { store } from './store.js';
import { ESSAI } from './plan.js';
import { compte } from './compte.js';

const POURQUOI = {
  amis: 'Vous voyez la voiture de vos amis sur la route, et ils voient la vôtre. Il faut un compte gratuit.',
  prevenir: 'Le téléphone de vos proches sonne quand vous partez et quand vous arrivez. Il faut un compte gratuit.',
  suivi: 'Un proche suit votre voiture sur la carte jusqu\'à l\'arrivée. Il faut un compte gratuit.',
};
const SUITE = { amis: 'Voir mes amis', prevenir: 'Prévenir un proche', suivi: 'Partager mon trajet' };
const CONFIDENTIEL = 'donnees.html';
let applique = () => {};
export function brancheCompte(f) { applique = f; }

// Fait l'action tout de suite si le compte est ouvert, sinon après l'avoir créé ou ouvert
export function avecCompte(raison, suite) { if (ESSAI || !compte.pret || compte.actif) return suite(); openCompte({ raison, suite }); }

// Un bouton occupé : une seule demande à la fois, et le souci s'écrit sous les boutons
async function pendant(b, el, f) {
  const s = $('#coSouci', el), t = b.innerHTML; if (b.disabled) return; b.disabled = true; b.textContent = 'Un instant…'; s.textContent = '';
  try { await f(); } catch (e) { if (!s.isConnected) { toast(e.message, 4000); return; } s.textContent = e.message; $('#coSecours', el)?.classList.remove('hidden'); compte.prepare(); }
  b.disabled = false; b.innerHTML = t;
}
const souci = '<p class="co-souci" id="coSouci" role="alert"></p>';

export function openCompte({ raison = '', suite = null, entrer = false } = {}) {
  if (compte.actif) return monCompte();
  compte.prepare();
  const continuer = () => { closeSheet(true); suite?.(); };
  const creer = () => openSheet('Compte gratuit', `<div class="co">
    <p class="co-dit">${esc(POURQUOI[raison] || 'Pour vos amis sur la route, les messages à vos proches, et pour retrouver votre voiture sur un autre téléphone. Le GPS marche sans compte.')}</p>
    <label class="co-l" for="coNom">Votre prénom ou un pseudo</label><input class="field" id="coNom" maxlength="24" autocomplete="nickname" enterkeyhint="done" value="${esc(store.get('name'))}">
    <button class="btn primary block" id="coCree">${icon('check', 20)}Créer mon compte</button>${souci}
    ${compte.cleOk ? '<button class="btn secondary block hidden" id="coSecours">Créer avec un code de secours seulement</button>' : ''}
    <button class="btn secondary block" id="coDeja">J'ai déjà un compte</button>
    <p class="note">${compte.cleOk ? 'Pas de mot de passe ni d\'e-mail. Votre appareil vous reconnaît avec le visage, l\'empreinte ou le code qui le déverrouille déjà. AZZ DRIVE ne reçoit ni l\'un ni l\'autre.' : 'Pas de mot de passe ni d\'e-mail. Ce navigateur ne gère pas les clés d\'accès : vous recevrez un code à garder.'} <a href="${CONFIDENTIEL}" target="_blank" rel="noopener">Ce que nous gardons</a></p></div>`, (el) => {
    const nom = $('#coNom', el), va = (b, avecCle) => { const p = nom.value.trim(); if (!p) { $('#coSouci', el).textContent = 'Écrivez un prénom ou un pseudo.'; nom.focus(); return; } pendant(b, el, async () => { const code = await compte.cree(p, avecCle); store.set('name', p); montreCode(code, { neuf: true, suite: continuer, bouton: SUITE[raison] }); }); };
    $('#coCree', el).onclick = (e) => va(e.currentTarget, compte.cleOk);
    const s = $('#coSecours', el); if (s) s.onclick = (e) => va(e.currentTarget, false);
    $('#coDeja', el).onclick = retour;
  });
  const retour = () => openSheet('Retrouver mon compte', `<div class="co">
    ${compte.cleOk ? `<button class="btn primary block" id="coEntre">${icon('check', 20)}Ouvrir avec ma clé d'accès</button><p class="note">Elle est dans le téléphone où vous avez créé le compte, et sur vos autres appareils reliés au même compte Apple ou Google.</p>` : ''}
    <label class="co-l" for="coCode">Ou votre code de secours</label><input class="field co-code" id="coCode" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX">
    <button class="btn secondary block" id="coOuvre">Ouvrir avec le code</button>${souci}
    <button class="btn secondary block" id="coNouveau">Créer un compte</button></div>`, (el) => {
    const entre = (b, f) => pendant(b, el, async () => { const c = await f(); reprend(c); ouvert(c); }), e = $('#coEntre', el), code = $('#coCode', el), o = $('#coOuvre', el);
    if (e) e.onclick = () => entre(e, () => compte.entre());
    o.onclick = () => { if (code.value.replace(/[^0-9a-z]/gi, '').length !== 24) { $('#coSouci', el).textContent = 'Le code compte 24 lettres et chiffres.'; code.focus(); return; } entre(o, () => compte.entreCode(code.value)); };
    code.onkeydown = (x) => { if (x.key === 'Enter') o.click(); }; $('#coNouveau', el).onclick = creer;
  });
  // Un dernier toucher après la connexion : iPhone l'exige pour le son et la boussole
  const ouvert = (c) => openSheet('Compte ouvert', `<div class="co"><p class="co-dit">Bonjour ${esc(c.pseudo)}. Votre voiture, votre voix et vos réglages sont de retour.</p><button class="btn primary block" id="coVa">${esc(SUITE[raison] || 'Continuer')}</button></div>`, (el) => { $('#coVa', el).onclick = continuer; });
  (entrer ? retour : creer)();
}

// Reprend ce que le compte connaît ; la plaque et le surnom de la voiture restent ceux de cet appareil
function reprend(c) {
  const r = c.reglages || {}; store.set('name', c.pseudo); if (r.car) store.set('car', { ...store.get('car'), ...r.car });
  for (const k of ['voix', 'vue', 'mapStyle']) if (r[k]) store.set(k, r[k]); applique();
}

function montreCode(code, { neuf = false, suite, bouton } = {}) {
  openSheet(neuf ? 'Compte créé' : 'Nouveau code de secours', `<div class="co"><p class="co-dit">${compte.etat?.cles ? 'Notez ce code. Il ouvre votre compte si vous perdez ce téléphone.' : 'Notez ce code. C\'est le seul moyen de retrouver votre compte.'}</p>
    <p class="co-grand" id="coCodeT">${code.split('-').map((x) => `<span>${esc(x)}</span>`).join('')}</p><button class="btn secondary block" id="coCopie">${icon('copy', 20)}Copier le code</button>
    <p class="note">${neuf ? 'Il ne sera plus affiché. Vous pourrez en demander un autre dans « Mon compte ».' : 'L\'ancien code ne marche plus.'}</p><button class="btn primary block" id="coNote">${suite && bouton ? 'J\'ai noté le code : ' + esc(bouton.toLowerCase()) : 'J\'ai noté le code'}</button></div>`, (el) => {
    $('#coCopie', el).onclick = () => copy('Code de secours AZZ DRIVE : ' + code, 'Code copié. Collez-le dans vos notes.'); $('#coNote', el).onclick = () => (suite ? suite() : closeSheet());
  });
}

export function monCompte() {
  if (!compte.actif) return openCompte();
  const e = compte.etat, depuis = new Date(e.cree * 864e5).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' });
  openSheet('Mon compte', `<div class="co"><p class="co-dit"><b>${esc(e.pseudo)}</b><br>Compte gratuit, créé le ${depuis}</p>
    <div class="group"><div class="row"><span class="rl"><b>Clés d'accès</b><span>${e.cles ? `${e.cles} enregistrée${e.cles > 1 ? 's' : ''}` : 'Aucune : seul votre code ouvre ce compte'}</span></span>${compte.cleOk ? '<button class="chip" id="moCle">Ajouter</button>' : ''}</div>
      <div class="row"><span class="rl"><b>Code de secours</b><span>En demander un nouveau annule l'ancien</span></span><button class="chip" id="moCode">Nouveau</button></div>
      <div class="row"><span class="rl"><b>Appareils connectés</b><span>${e.appareils || 1}</span></span>${e.appareils > 1 ? '<button class="chip" id="moPartout">Tout déconnecter</button>' : ''}</div></div>${souci}
    <div class="group-t">Ce que le compte garde</div>
    <p class="note" style="font-size:15px">Votre prénom ou pseudo, le modèle et la couleur de votre voiture, votre voix, vos réglages d'affichage, la date de création et le dernier jour d'utilisation. Vos trajets, vos adresses, votre plaque et vos amis n'y sont pas. <a href="${CONFIDENTIEL}" target="_blank" rel="noopener">En savoir plus</a></p>
    <button class="btn secondary block" id="moSort">Se déconnecter</button><button class="btn danger block" id="moOte">Supprimer mon compte</button></div>`, (el) => {
    const fait = (b, f) => { if (b) b.onclick = () => pendant(b, el, f); }, sur = (b, texte, f) => { if (b) b.onclick = () => { if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = texte; return; } pendant(b, el, f); }; };
    if (compte.cleOk) compte.prepare();
    fait($('#moCle', el), async () => { await compte.ajouteCle(); toast('Clé d\'accès ajoutée'); monCompte(); });
    sur($('#moCode', el), 'Remplacer ?', async () => montreCode(await compte.nouveauCode(), { suite: monCompte }));
    sur($('#moPartout', el), 'Confirmer', async () => { await compte.sors(true); closeSheet(); toast('Tous vos appareils sont déconnectés'); });
    sur($('#moSort', el), e.cles ? 'Touchez encore pour vous déconnecter' : 'Avez-vous votre code ? Touchez encore', async () => { await compte.sors(); closeSheet(); toast('Vous êtes déconnecté'); });
    sur($('#moOte', el), 'Touchez encore : suppression définitive', async () => { await compte.supprime(); closeSheet(); toast('Compte supprimé. Vos réglages restent sur cet appareil.', 4000); });
  });
}
