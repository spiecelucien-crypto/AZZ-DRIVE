// Mettre AZZ DRIVE sur l'écran d'accueil : un seul toucher quand le navigateur le propose, sinon les étapes illustrées de l'appareil.
import { $, esc, toast, openSheet, closeSheet, copy } from './ui.js';
import { icon } from './icons.js';
import { store } from './store.js';
import { ESSAI } from './plan.js';
import { compte } from './compte.js';
import qrcode from '../vendor/qrcode.js';

const ua = navigator.userAgent;
const IOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ANDROID = /android/i.test(ua);
const DANS_UNE_APPLI = /instagram|fban|fbav|fb_iab|tiktok|musical_ly|bytedance|snapchat|linkedinapp/i.test(ua); // le navigateur d'Instagram, de TikTok… ne sait pas installer
const REPOS = 14 * 864e5; // bandeau fermé : on n'en reparle pas avant deux semaines

let invite = null; // la proposition d'installation d'Android et des ordinateurs, à garder pour notre bouton
const ecouteurs = new Set();
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; ecouteurs.forEach((f) => f()); });
addEventListener('appinstalled', () => { invite = null; toast('AZZ DRIVE est sur votre écran d\'accueil', 4000); ecouteurs.forEach((f) => f()); });

export const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const surInstallation = (f) => ecouteurs.add(f);
const possible = () => !ESSAI && !installee();

// Une ligne dans les réglages
export const ligneInstaller = () => (possible() ? `<button class="installbar" id="inLigne">${icon('download', 22)}<span><b>Installer l'application</b>Une icône sur votre écran d'accueil, gratuite</span>${icon('chevron', 20)}</button>` : '');
// Le bandeau de l'accueil, sur téléphone seulement
const venuDuSite = () => { try { return !!sessionStorage.getItem('azz-retour'); } catch { return false; } }; // le bouton « Quitter l'essai » occupe la place
export const bandeauInstaller = () => (possible() && !venuDuSite() && (IOS || ANDROID) && Date.now() - (store.get('installeVu') || 0) > REPOS ? `<div class="ex-inst card" id="inBande"><button id="inBandeOui"><img src="icons/icon-192.png" alt="" width="40" height="40"><span><b>Installer AZZ DRIVE</b>Ouverture en un toucher</span></button><button class="sh-close" id="inBandeNon" aria-label="Fermer">${icon('x', 18)}</button></div>` : '');
export function brancheInstaller(el) {
  const l = $('#inLigne', el), o = $('#inBandeOui', el), n = $('#inBandeNon', el);
  if (l) l.onclick = openInstaller; if (o) o.onclick = openInstaller;
  if (n) n.onclick = () => { store.set('installeVu', Date.now()); $('#inBande').remove(); };
}

const adresse = () => location.origin + location.pathname;
const POINTS = '<svg class="ic" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
const PLUS = '<svg class="ic" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
// Un guillemet ne se retrouve jamais seul à la ligne
const colle = (t) => t.replace(/« /g, '«\u00a0').replace(/ (»|\?)/g, '\u00a0$1');
const etapes = (l) => colle(`<ol class="in-pas">${l.map(([dessin, texte, sous]) => `<li><span class="in-ic">${dessin}</span><span><b>${texte}</b>${sous ? `<small>${sous}</small>` : ''}</span></li>`).join('')}</ol>`);
const bascule = '<i class="switch on"></i>';

function contenu() {
  if (DANS_UNE_APPLI) return `<p class="co-dit">Vous êtes dans une autre application, qui ne sait pas installer AZZ DRIVE.</p>${etapes([[icon('copy', 24), 'Copiez l\'adresse', 'Avec le bouton ci-dessous'], [icon('globe', 24), IOS ? 'Ouvrez Safari' : 'Ouvrez Chrome', 'Collez l\'adresse en haut ou en bas de l\'écran'], [icon('download', 24), 'Touchez « Installer AZZ DRIVE »', 'Sur l\'écran d\'accueil de l\'application']])}<button class="btn primary block" id="inCopie">${icon('copy', 20)}Copier l'adresse</button>`;
  if (IOS) return `${etapes([[POINTS, 'Touchez le bouton Menu, à côté de l\'adresse', 'Vous voyez déjà le bouton Partager ? Passez à l\'étape 2.'], [icon('share', 24), 'Touchez « Partager »'], [PLUS, 'Faites défiler, puis « Sur l\'écran d\'accueil »', 'Absent ? Touchez « Modifier les actions » tout en bas pour l\'ajouter.'], [bascule, 'Laissez « Ouvrir comme app web » allumé, puis « Ajouter »']])}
    <p class="note">${!compte.pret ? 'L\'application installée repart de zéro : vous y choisirez à nouveau votre voiture.' : compte.actif ? 'L\'application installée repart de zéro. À la première ouverture, touchez « J\'ai déjà un compte » : votre voiture et vos réglages reviennent. Vos amis sont à inviter à nouveau.' : 'L\'application installée repart de zéro : installez-la avant de choisir votre voiture et d\'ajouter vos amis.'}</p>`;
  if (ANDROID) return etapes([[POINTS, 'Ouvrez le menu du navigateur', 'Trois points ou trois traits, en haut ou en bas'], [PLUS, 'Touchez « Installer » ou « Ajouter à l\'écran d\'accueil »'], [icon('check', 24), 'Confirmez', 'L\'icône apparaît parmi vos applications']]);
  return `<p class="co-dit">AZZ DRIVE se conduit sur un téléphone. Scannez ce code avec l'appareil photo, puis installez l'application depuis la page qui s'ouvre.</p><div class="am-qr" id="inQr"></div><div class="code" style="text-align:center">${esc(adresse())}</div>`;
}

export async function openInstaller() {
  if (invite) { // Android et ordinateur : la fenêtre du navigateur s'ouvre tout de suite
    const p = invite; invite = null;
    try { await p.prompt(); const { outcome } = await p.userChoice; if (outcome === 'accepted') closeSheet(); return; } catch { /* le navigateur refuse : on montre les étapes */ }
  }
  openSheet('Installer AZZ DRIVE', `<div class="co">${contenu()}</div>`, (el) => {
    const c = $('#inCopie', el), q = $('#inQr', el); if (c) c.onclick = () => copy(adresse(), 'Adresse copiée');
    if (q) { const k = qrcode(0, 'M'); k.addData(adresse()); k.make(); q.innerHTML = k.createSvgTag({ cellSize: 4, margin: 12, scalable: true }); }
  });
}
