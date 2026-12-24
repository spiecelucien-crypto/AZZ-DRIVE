// Page de la personne à prévenir : relie son téléphone au canal secret, puis montre les derniers messages.
import { $, esc, toast } from './ui.js';
import { icon } from './icons.js';
import { fmtClock } from './geo.js';
import { RELAIS_AVIS } from './config.js';
import './canal.js';

const { empreinte, canaux, garde, oublie, messages, oct } = self.AZZ_CANAL;
const LOGO = '<div class="logo"><svg viewBox="0 0 34 30" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" style="color:var(--cyan)"><path d="M17 2 3 28l14-7 14 7Z"/></svg>AZZ DRIVE</div>';
const ua = navigator.userAgent, page = $('#page');
const iphone = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installee = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// L'invitation : « azz-<canal>.<prénom> », dans l'adresse. Sur iPhone, seul un cookie passe de Safari à l'écran d'accueil.
const lis = (t) => {
  const m = /(azz-[A-Za-z0-9]{12,40})\.([A-Za-z0-9_-]{1,120})\s*$/.exec(t || ''); if (!m) return null;
  let nom = 'Votre proche'; try { nom = new TextDecoder().decode(oct(m[2])).slice(0, 24).trim() || nom; } catch { /* prénom illisible */ }
  return { canal: m[1], nom, texte: m[0].trim() };
};
const dossier = location.pathname.replace(/[^/]*$/, '');
const cookie = (v, duree) => { document.cookie = `azz-invite=${v}; path=${dossier}; max-age=${duree}; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`; };
let invite = lis(location.hash);
if (invite && iphone && !installee) cookie(invite.texte, 86400);
if (!invite && installee) { invite = lis((/azz-invite=([^;]+)/.exec(document.cookie) || [])[1]); }

const pas = (n, titre, corps) => `<div class="group pas"><i>${n}</i><b>${titre}</b>${corps}</div>`;
const relais = (methode, id, corps) => fetch(`${RELAIS_AVIS}/c/${id}`, { method: methode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) });
const plat = (s) => { const j = s.toJSON(); return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }; };
const enregistre = () => navigator.serviceWorker.register('sw-proche.js', { scope: 'proche' });

async function abonne() { // l'abonnement de ce téléphone, créé avec la clé publique du relais
  const w = await enregistre(); await navigator.serviceWorker.ready;
  const { cle } = await (await fetch(RELAIS_AVIS + '/cle')).json(), voulue = oct(cle); let s = await w.pushManager.getSubscription();
  if (s && s.options.applicationServerKey && String(new Uint8Array(s.options.applicationServerKey)) !== String(voulue)) { await s.unsubscribe(); s = null; }
  return s || w.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: voulue });
}
async function relie(b) {
  b.disabled = true;
  try {
    if (await Notification.requestPermission() !== 'granted') { toast('Notifications refusées. Autorisez-les pour ce site dans les réglages du téléphone, puis réessayez.', 6000); return; }
    const s = plat(await abonne()), id = await empreinte(invite.canal), r = await relais('PUT', id, s); if (!r.ok) throw new Error('relais ' + r.status);
    await garde({ id, canal: invite.canal, nom: invite.nom }); cookie('', 0); if (location.hash) history.replaceState(null, '', location.pathname); rend();
  } catch (e) { console.warn(e); toast('Le lien n\'a pas pu se faire. Vérifiez la connexion, puis réessayez.', 5000); } finally { b.disabled = false; }
}
async function delie(c) {
  try { const w = await navigator.serviceWorker.getRegistration('proche'), s = w && await w.pushManager.getSubscription(); if (s) await relais('DELETE', c.id, plat(s)); } catch { /* le relais oubliera ce téléphone au prochain envoi */ }
  await oublie(c.id); if (!(await canaux()).length) { const w = await navigator.serviceWorker.getRegistration('proche'), s = w && await w.pushManager.getSubscription(); if (s) await s.unsubscribe(); } rend();
}

const COLLER = `<div class="group pas"><i>${icon('share', 18)}</i><b>Collez l'invitation</b><p>Le lien reçu par message, en entier.</p><input class="field" id="prColle" placeholder="https://…" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn primary" id="prLis">Continuer</button></div>`;
async function rend() {
  const l = possible ? await canaux().catch(() => []) : [], deja = invite && l.some((c) => c.canal === invite.canal), n = invite && esc(invite.nom);
  let h = LOGO;
  if (!RELAIS_AVIS) h += '<h1>Bientôt disponible</h1><p>Les notifications de départ et d\'arrivée ne sont pas encore en service.</p>';
  else if (invite && !deja) {
    h += `<h1>Sachez quand ${n} part et quand ${n} arrive</h1><p>Votre téléphone sonne deux fois : au départ, puis à l'arrivée. Rien à ouvrir, rien à demander.</p>`;
    if (iphone && !installee) h += pas(1, 'Ajoutez cette page à l\'écran d\'accueil', '<p>Dans Safari, touchez <b>Partager</b>, puis <b>Sur l\'écran d\'accueil</b>. Un iPhone n\'accepte les notifications d\'un site que de cette façon.</p>') + pas(2, 'Ouvrez la nouvelle icône', '<p>Elle s\'appelle AZZ Proche. Touchez <b>Me prévenir</b>, puis acceptez les notifications.</p>');
    else if (!possible) h += '<div class="group" style="padding:16px"><b>Ce navigateur ne reçoit pas de notifications</b><p class="note">Ouvrez le lien dans Chrome, Edge, Firefox ou Samsung Internet. Sur iPhone, dans Safari avec iOS 16.4 ou plus récent.</p></div>';
    else h += `<button class="btn primary block" id="prOui">${icon('bell', 20)}Me prévenir</button><p class="note">Votre téléphone demande une autorisation : acceptez-la. Sans compte, sans application à installer.</p>`;
  } else if (l.length) h += `<h1>C'est relié</h1><p>Ce téléphone sonnera au départ et à l'arrivée de ${l.map((c) => esc(c.nom)).join(', ')}, même si cette page est fermée.</p>`;
  else if (installee) h += `<h1>Reliez ce téléphone</h1><p>Il manque le lien envoyé par votre proche.</p>${COLLER}`;
  else h += '<h1>Lien incomplet</h1><p>Demandez à votre proche de renvoyer l\'invitation depuis AZZ DRIVE, sans rien enlever à l\'adresse.</p>';
  if (l.length) {
    const ms = await messages();
    h += `<div class="group-t">Derniers messages</div><div class="group">${ms.length ? ms.slice(0, 10).map((x) => `<div class="msg"><b>${esc(x.titre)}</b><span>${fmtClock(new Date(x.t))} · ${esc(x.texte)}</span>${suivable(x) ? `<br><a href="${esc(x.lien)}" style="color:var(--cyan)">Suivre le trajet</a>` : ''}</div>`).join('') : `<div class="msg"><span>Aucun message pour le moment. Demandez à ${esc(l[l.length - 1].nom)} de toucher « Essayer » dans AZZ DRIVE : ce téléphone doit sonner.</span></div>`}</div>
      <div class="group-t">Personnes suivies</div><div class="group">${l.map((c) => `<div class="row"><span class="rl"><b>${esc(c.nom)}</b><span>Départ et arrivée</span></span><button class="chip" data-stop="${c.id}">Arrêter</button></div>`).join('')}</div>`;
  }
  page.innerHTML = h;
  const o = $('#prOui'); if (o) o.onclick = () => relie(o);
  const k = $('#prLis'); if (k) k.onclick = () => { const x = lis($('#prColle').value); if (!x) { toast('Ce lien n\'est pas une invitation AZZ DRIVE. Copiez-le en entier.', 4500); return; } invite = x; rend(); };
  document.querySelectorAll('[data-stop]').forEach((b) => { b.onclick = () => { if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = 'Ne plus être prévenu ?'; return; } b.disabled = true; delie(l.find((c) => c.id === b.dataset.stop)); }; });
}
const suivable = (x) => { try { return x.lien && Date.now() - x.t < 6 * 36e5 && new URL(x.lien).origin === location.origin; } catch { return false; } };

if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', () => rend());
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#prColle')) rend(); });
addEventListener('hashchange', () => { invite = lis(location.hash) || invite; rend(); });
await rend();
// L'abonnement d'un téléphone peut changer : on le redonne au relais à chaque ouverture
if (RELAIS_AVIS && possible && Notification.permission === 'granted') { const l = await canaux().catch(() => []); if (l.length) try { const s = plat(await abonne()); await Promise.all(l.map((c) => relais('PUT', c.id, s))); } catch { /* hors ligne */ } }
