// Écran « Amis et proches » : mes amis sur la route, les personnes à prévenir, le suivi du trajet.
import { $, $$, esc, toast, openSheet, closeSheet, copy, seg, sw, bindSeg, avatar } from './ui.js';
import { icon } from './icons.js';
import { store } from './store.js';
import { ESSAI } from './plan.js';
import { amis } from './amis.js';
import { avertir } from './avertir.js';
import { compte } from './compte.js';
import { avecCompte } from './ecran-compte.js';
import { fmtDistance, fmtClock } from './geo.js';
import qrcode from '../vendor/qrcode.js';

let onglet = 'amis', ctx = null; // ctx : { share, position(), enRoute(), demarreSuivi(), texteSuivi(), vaVers(lieu), apresFermeture() }
export function brancheCercle(c) {
  ctx = c;
  amis.sur((e) => { if (onglet === 'amis' && $('#cercle')) (e.type === 'positions' ? majAmis() : rend()); });
  ctx.share.on(() => { if (onglet === 'suivi') rend(); });
  setInterval(() => { if (onglet === 'amis' && $('#cercle')) majAmis(); }, 5000);
}

// Qui a déjà des amis ou des proches reliés garde tout, même sans compte
const dejaRelie = () => amis.liste.length + amis.demandes.length + amis.envoyees.length + avertir.contacts.length > 0 || ctx.share.active;
export function openCercle(t = onglet) {
  onglet = t;
  if (dejaRelie()) ouvre(); else avecCompte(t, ouvre);
}
function ouvre() {
  openSheet('Amis et proches', `${seg('ceOng', [['amis', 'Amis', 'users'], ['prevenir', 'Prévenir', 'bell'], ['suivi', 'Suivi', 'share']], onglet)}<div id="cercle" style="margin-top:14px"></div>`, (el) => {
    bindSeg(el, 'ceOng', (v) => { onglet = v; rend(); }); rend();
  }, () => ctx.apresFermeture());
}
const rend = () => { const el = $('#cercle'); if (el) ({ amis: rendAmis, prevenir: rendPrevenir, suivi: rendSuivi })[onglet](el); };

function qr(zone, texte) {
  try { const q = qrcode(0, 'M'); q.addData(texte); q.make(); zone.innerHTML = q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }); } catch { zone.remove(); }
}
async function partage(titre, texte, url) {
  if (navigator.share) { try { await navigator.share({ title: titre, text: texte, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copy(`${texte} ${url}`, 'Message copié : collez-le dans votre conversation');
}

// ---------------------------------------------------------------- Amis
const ligneAmi = (a) => {
  const e = a.etat, kmh = e ? Math.round(e.vitesse * 3.6) : 0;
  const etat = !e ? 'Pas en ligne' : `${a.d == null ? 'En ligne' : 'À ' + fmtDistance(a.d)} · ${e.essai ? 'essai simulé' : kmh > 3 ? kmh + ' km/h' : 'à l\'arrêt'}`;
  return { etat, ligne: !!e };
};
function majAmis() { for (const a of amis.proches(ctx.position())) { const r = $(`#cercle [data-ami="${a.id}"]`); if (!r) continue; const l = ligneAmi(a); $('.am-etat', r).textContent = l.etat; r.classList.toggle('en', l.ligne); } }

function rendAmis(el) {
  if (!amis.possible) { el.innerHTML = '<p class="note" style="font-size:15px">Les amis demandent une adresse sécurisée (https). Ouvrez l\'application depuis son adresse officielle.</p>'; return; }
  const l = amis.proches(ctx.position()), dem = amis.demandes, env = amis.envoyees;
  el.innerHTML = `
    ${dem.map((d) => `<div class="group am-dem"><div class="row">${avatar({ name: d.nom })}<span class="rl"><b>${esc(d.nom)}</b><span>veut rouler avec vous : vous verrez chacun la voiture de l'autre.</span></span></div><div class="am-2"><button class="btn secondary" data-non="${d.id}">Refuser</button><button class="btn primary" data-oui="${d.id}">Accepter</button></div></div>`).join('')}
    ${l.length ? `<div class="group">${l.map((a) => { const x = ligneAmi(a); return `<div class="am ${x.ligne ? 'en' : ''}" data-ami="${a.id}"><button class="row am-l" data-ouvre="${a.id}" aria-expanded="false">${avatar({ name: a.nom, couleur: a.couleur })}<span class="rl"><b>${esc(a.nom)}</b><span class="am-etat">${x.etat}</span></span><i class="am-pt"></i></button>
      <div class="am-act"><button class="chip" data-va="${a.id}">${icon('nav', 16)}Le rejoindre</button><button class="chip" data-salue="${a.id}">${icon('sun', 16)}Appel de phares</button><button class="chip" data-ote="${a.id}">${icon('trash', 16)}Retirer</button><p class="note">${a.croise ? `Croisé ${a.croise} fois sur la route.` : 'Pas encore croisé sur la route.'}</p></div></div>`; }).join('')}</div>` : ''}
    ${env.length ? `<div class="group">${env.map((a) => `<div class="row">${avatar({ name: a.nom })}<span class="rl"><b>${esc(a.nom)}</b><span>Demande envoyée, en attente de sa réponse</span></span><button class="sh-close" data-annule="${a.id}" aria-label="Annuler la demande">${icon('x', 18)}</button></div>`).join('')}</div>` : ''}
    <div class="group" style="padding:16px">
      <div class="live-head">${icon('plus', 22)}Ajouter un ami</div>
      <p class="note" style="font-size:14px;margin:8px 0 12px">Envoyez votre lien, ou faites scanner ce code. Votre ami touche « Demander », vous acceptez, et vos voitures apparaissent l'une chez l'autre, sur la route et sur la carte.</p>
      ${store.get('name') ? '' : '<input class="field" id="amNom" maxlength="24" placeholder="Votre prénom, pour que vos amis vous reconnaissent" style="margin-bottom:10px">'}
      <div class="am-qr" id="amQr"></div>
      <button class="btn primary block" id="amEnvoie">${icon('share', 20)}Envoyer mon lien</button>
      <div class="am-colle"><input class="field" id="amLien" placeholder="Coller le lien d'un ami" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn secondary" id="amDemande">Demander</button></div>
    </div>
    <div class="group-t">Qui me voit</div>
    <div class="group" style="padding:12px">${seg('amVis', [['toujours', 'Application ouverte'], ['conduite', 'En roulant'], ['jamais', 'Personne']], store.get('visible'))}</div>
    <div class="group">${sw('amAlerte', store.get('alertesAmis'), 'M\'annoncer un ami tout près', 'À la voix et à l\'écran, puis quand vous le croisez')}</div>
    <p class="note">Votre position part chiffrée vers vos amis seulement, tant que l'application est ouverte à l'écran. Elle n'est enregistrée nulle part. Retirer un ami lui coupe l'accès tout de suite.</p>`;
  const montre = () => amis.lien().then((u) => { const z = $('#amQr'); if (z) qr(z, u); return u; }); montre().catch(() => {});
  const n = $('#amNom', el); if (n) n.onchange = () => { store.set('name', n.value.trim()); montre(); };
  $('#amEnvoie', el).onclick = async () => { if (n && n.value.trim()) store.set('name', n.value.trim()); const u = await amis.lien(); amis.demarre(); partage('AZZ DRIVE', 'Rejoins-moi sur AZZ DRIVE : on verra nos voitures sur la route.', u); };
  $('#amDemande', el).onclick = () => demande($('#amLien', el).value);
  $$('[data-oui]', el).forEach((b) => b.onclick = () => { b.disabled = true; const d = dem.find((x) => x.id === b.dataset.oui); amis.accepte(b.dataset.oui).then(() => toast(`${d.nom} est maintenant dans vos amis`)).catch(() => toast('Réponse gardée, elle partira avec le réseau')); });
  $$('[data-non]', el).forEach((b) => b.onclick = () => amis.refuse(b.dataset.non));
  $$('[data-annule]', el).forEach((b) => b.onclick = () => amis.annule(b.dataset.annule));
  $$('[data-ouvre]', el).forEach((b) => b.onclick = () => { const o = b.parentElement.classList.toggle('ouvert'); b.setAttribute('aria-expanded', o); });
  const ami = (id) => amis.proches(ctx.position()).find((x) => x.id === id);
  $$('[data-va]', el).forEach((b) => b.onclick = () => { const a = ami(b.dataset.va); if (!a.etat) { toast(`${a.nom} n'est pas en ligne`); return; } closeSheet(); ctx.vaVers({ title: a.nom, subtitle: 'Position de votre ami', coord: a.etat.coord.slice(), ephemere: true }); });
  $$('[data-salue]', el).forEach((b) => b.onclick = () => { const a = ami(b.dataset.salue); amis.salue(a.id).then(() => toast(a.etat ? `Appel de phares envoyé à ${a.nom}` : `${a.nom} n'est pas en ligne`)).catch(() => toast('Pas de réseau')); });
  $$('[data-ote]', el).forEach((b) => b.onclick = () => { if (!b.dataset.sur) { b.dataset.sur = 1; b.lastChild.textContent = 'Confirmer le retrait'; return; } amis.retire(b.dataset.ote); });
  bindSeg(el, 'amVis', (v) => { if (v === 'jamais') amis.disparais(); store.set('visible', v); });
  $('#amAlerte', el).onclick = () => { store.set('alertesAmis', !store.get('alertesAmis')); $('#amAlerte .switch').classList.toggle('on', store.get('alertesAmis')); };
}
async function demande(texte) {
  try { const a = await amis.lis(texte); if (!a) { toast('Ce lien n\'est pas un lien d\'ami AZZ DRIVE'); return; } await amis.demande(a); toast(`Demande envoyée à ${a.nom}`); } catch (e) { toast(e.message, 3500); }
}

// Ouverture de l'application par un lien d'ami
export async function accueilleAmi(texte) {
  const a = await amis.lis(texte).catch(() => null);
  if (!a) { toast('Lien d\'ami incomplet : demandez-le à nouveau', 4000); return; }
  if (amis.liste.some((x) => x.id === a.id)) { toast(`${a.nom} est déjà dans vos amis`); openCercle('amis'); return; }
  openSheet('Rouler ensemble', `<div class="am-inv">${avatar({ name: a.nom })}<h3>${esc(a.nom)} vous invite</h3><p class="note" style="font-size:15px">Une fois la demande acceptée, vous verrez sa voiture sur la route et sur la carte, et ${esc(a.nom)} verra la vôtre. Vous pouvez arrêter quand vous voulez.</p>
    ${store.get('name') || (compte.pret && !compte.actif) ? '' : '<input class="field" id="inNom" maxlength="24" placeholder="Votre prénom" style="height:52px;margin-bottom:12px">'}<button class="btn primary block" id="inOui">Demander à ${esc(a.nom)}</button></div>`, (el) => {
    $('#inOui', el).onclick = async () => { const n = $('#inNom', el); if (n) { if (!n.value.trim()) { toast('Indiquez votre prénom'); n.focus(); return; } store.set('name', n.value.trim()); } avecCompte('amis', async () => { closeSheet(true); await demande(texte); onglet = 'amis'; ouvre(); }); };
  });
}

// ---------------------------------------------------------------- Prévenir
function rendPrevenir(el) {
  if (!avertir.pret) {
    el.innerHTML = `<div class="group" style="padding:16px"><div class="live-head">${icon('bell', 22)}${ESSAI ? 'Dans l\'application complète' : 'En préparation'}</div>
      <p class="note" style="font-size:15px;margin:10px 0 14px">${ESSAI ? 'Le téléphone de votre proche sonne tout seul à votre départ, puis à votre arrivée. Cet essai roule tout seul dans Mons : il ne prévient personne.' : 'Bientôt, le téléphone de votre proche sonnera tout seul à votre départ, puis à votre arrivée. Le service qui porte ces messages n\'est pas encore en place.'}</p>${ESSAI ? '</div>' : `
      <p class="note" style="font-size:15px;margin:0 0 14px">En attendant, envoyez le lien du suivi : votre proche voit la voiture avancer et l'heure d'arrivée.</p>
      <button class="btn primary block" id="avVersSuivi">${icon('share', 20)}Ouvrir le suivi</button></div>`}`;
    if (!ESSAI) $('#avVersSuivi', el).onclick = () => $('#ceOng [data-v=suivi]').click();
    return;
  }
  avertir.complete(); const cs = avertir.contacts;
  el.innerHTML = `
    <p class="note" style="font-size:15px;margin-top:0">La personne reçoit une notification sur son téléphone quand vous prenez la route, puis quand vous arrivez. Tout part tout seul, sans toucher l'écran.</p>
    ${cs.map((c) => `<div class="group"><div class="row">${avatar(c)}<span class="rl"><b>${esc(c.name)}</b><span>${c.auto === false ? 'Non prévenu' : c.vu ? `Essai réussi le ${new Date(c.vu).toLocaleDateString('fr-BE')}` : 'À relier : envoyez l\'invitation'}</span></span><button class="switch ${c.auto === false ? '' : 'on'}" data-auto="${c.id}" aria-label="Prévenir ${esc(c.name)} automatiquement"></button></div>
      <div class="av-act"><button class="chip" data-inv="${c.id}">${icon('share', 16)}Inviter</button><button class="chip" data-test="${c.id}">${icon('bell', 16)}Essayer</button>${c.phone ? `<a class="chip" href="sms:${esc(c.phone)}?&body=${encodeURIComponent(ctx.texteSuivi())}">${icon('message', 16)}SMS</a>` : ''}<button class="chip" data-del="${c.id}" aria-label="Supprimer ${esc(c.name)}">${icon('trash', 16)}</button></div></div>`).join('')}
    <div class="group" style="padding:14px;display:grid;gap:10px">
      <div class="live-head">${icon('plus', 22)}Ajouter une personne</div>
      <input class="field" id="avNom" placeholder="Prénom (ex. Maman)" autocomplete="off" maxlength="24">
      <input class="field" id="avTel" type="tel" placeholder="Téléphone (facultatif)" autocomplete="off">
      <button class="btn primary" id="avPlus">Ajouter</button>
    </div>
    <div class="group">
      ${sw('avBut', store.get('avisBut'), 'Dire où je vais', 'La destination et l\'heure d\'arrivée prévue')}
      ${sw('avSuivi', store.get('avisSuivi'), 'Joindre le suivi en direct', 'Un lien pour voir la voiture avancer sur la carte')}
    </div>
    <div class="group-t">Comment ça marche</div>
    <ol class="steps"><li>Ajoutez la personne, puis touchez <b>Inviter</b>.</li><li>Elle ouvre le lien et touche <b>Me prévenir</b>. Rien à installer, sans compte. Sur iPhone, elle ajoute d'abord la page à son écran d'accueil.</li><li>Touchez <b>Essayer</b> : son téléphone doit sonner.</li></ol>
    <p class="note">Un site ne peut pas envoyer un SMS tout seul, c'est interdit par les téléphones. Les messages partent donc en notification, chiffrés : vous seuls pouvez les lire. Le départ est détecté quand la voiture roule vraiment, l'arrivée à destination ou après quatre minutes à l'arrêt. AZZ DRIVE doit être ouvert à l'écran.</p>`;
  const c = (id) => avertir.contacts.find((x) => x.id === id);
  $('#avPlus', el).onclick = () => { const n = $('#avNom', el).value.trim(); if (!n) { toast('Indiquez un prénom'); return; } avertir.nouveau(n, $('#avTel', el).value.trim()); rend(); toast(`Envoyez maintenant l'invitation à ${n}`); };
  $$('[data-inv]', el).forEach((b) => b.onclick = () => { const p = c(b.dataset.inv); partage('AZZ DRIVE', `Avec ce lien, ton téléphone te préviendra quand je prends la route et quand j'arrive.`, avertir.invitation(p)); });
  $$('[data-test]', el).forEach((b) => b.onclick = async () => { const p = c(b.dataset.test); b.disabled = true; const r = await avertir.essai(p); b.disabled = false; if (r) { avertir.change(p.id, { vu: Date.now() }); rend(); toast(`Message remis. Demandez à ${p.name} si son téléphone a sonné.`, 4500); } else toast(r === null ? 'Pas de réseau : le message partira dès que possible' : `${p.name} n'a pas encore relié son téléphone. Envoyez-lui l'invitation.`, 4500); });
  $$('[data-del]', el).forEach((b) => b.onclick = () => { if (!b.dataset.sur) { b.dataset.sur = 1; b.append('Supprimer ?'); return; } avertir.retire(b.dataset.del); rend(); });
  $$('[data-auto]', el).forEach((b) => b.onclick = () => { const p = c(b.dataset.auto); avertir.change(p.id, { auto: p.auto === false }); rend(); });
  for (const [id, k] of [['avBut', 'avisBut'], ['avSuivi', 'avisSuivi']]) $('#' + id, el).onclick = () => { store.set(k, !store.get(k)); $(`#${id} .switch`).classList.toggle('on', store.get(k)); };
}

// ---------------------------------------------------------------- Suivi en direct
function rendSuivi(el) {
  const s = ctx.share;
  if (!s.active) {
    el.innerHTML = `<div class="group" style="padding:16px"><p class="note" style="font-size:15px;margin:0 0 14px">Envoyez un lien : la personne voit votre voiture avancer sur la carte et l'heure d'arrivée, sans rien installer. Elle peut vous envoyer un petit mot, lu à voix haute. Le suivi s'arrête tout seul à l'arrivée.</p>
      <button class="btn primary block" id="shStart" ${ctx.enRoute() ? '' : 'disabled'}>${icon('share', 20)}Partager mon trajet</button>${ctx.enRoute() ? '' : '<p class="note">Prenez d\'abord la route : le suivi commence avec le trajet.</p>'}</div>`;
    $('#shStart', el).onclick = async (e) => { e.currentTarget.disabled = true; await ctx.demarreSuivi(); rend(); };
    return;
  }
  const vs = s.activeViewers(), t = encodeURIComponent(ctx.texteSuivi());
  el.innerHTML = `
    <div class="group" style="padding:16px"><div class="live-head"><span class="pill-dot"></span>En direct · ${vs.length ? `${vs.length} personne${vs.length > 1 ? 's' : ''} sui${vs.length > 1 ? 'vent' : 't'}` : 'personne ne suit encore'}</div>
      <div class="code" style="margin-top:12px">${esc(s.link)}</div>
      <div class="share-btns"><a class="wa" href="https://wa.me/?text=${t}" target="_blank" rel="noopener">${icon('message', 22)}WhatsApp</a><a href="sms:?&body=${t}">${icon('phone', 22)}SMS</a><button id="shCopy">${icon('copy', 22)}Copier</button><button id="shMore">${icon('share', 22)}Plus…</button></div></div>
    ${vs.length ? `<div class="group-t">Suivent le trajet</div><div class="group">${vs.map((v) => `<div class="row">${avatar(v)}<span class="rl"><b>${esc(v.name)}</b><span>connecté</span></span></div>`).join('')}</div>` : ''}
    ${s.reactions.length ? `<div class="group-t">Messages reçus</div><div class="group" style="padding:0 16px">${s.reactions.map((r) => `<div class="react">${avatar(r)}<span><b>${esc(r.name || 'Proche')}</b> · ${esc(r.text)} <span class="muted">${fmtClock(new Date(r.t))}</span></span></div>`).join('')}</div>` : ''}
    <button class="btn danger block" id="shStop" style="margin-top:6px">Arrêter le suivi</button>
    <p class="note">Toute personne qui a le lien voit votre position pendant ce trajet. Après l'arrivée, le lien ne montre plus votre position.</p>`;
  $('#shCopy', el).onclick = () => copy(s.link, 'Lien copié');
  $('#shMore', el).onclick = () => partage('AZZ DRIVE', ctx.texteSuivi().replace(s.link, '').trim(), s.link);
  $('#shStop', el).onclick = () => { s.stop('arrêté'); toast('Suivi arrêté'); rend(); };
}
