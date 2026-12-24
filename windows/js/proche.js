// Page de la personne à prévenir : relie son téléphone au canal secret, puis montre les derniers messages.
import { $, $$, esc, copy } from './ui.js';
import { icon } from './icons.js';
import { fmtClock } from './geo.js';

const m = /^#(azz-[A-Za-z0-9]{12,40})\.([A-Za-z0-9_-]{1,120})$/.exec(location.hash);
const LOGO = '<div class="logo"><svg viewBox="0 0 34 30" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" style="color:var(--cyan)"><path d="M17 2 3 28l14-7 14 7Z"/></svg>AZZ DRIVE</div>';
const nom = (() => { try { return new TextDecoder().decode(Uint8Array.from(atob(m[2].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))).slice(0, 24).trim() || 'Votre proche'; } catch { return 'Votre proche'; } })();
const ua = navigator.userAgent, page = $('#page');
let tel = /android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iphone' : 'ordinateur';

const pas = (n, titre, corps) => `<div class="group pas"><i>${n}</i><b>${titre}</b>${corps}</div>`;
const ETAPES = {
  android: (c) => pas(1, 'Installez ntfy', `<p>Une application gratuite de notifications, sans compte. Une seule fois.</p><a class="btn secondary" href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">${icon('download', 20)}Ouvrir le Play Store</a>`)
    + pas(2, 'Reliez ce téléphone', `<p>Revenez ensuite sur cette page et touchez ce bouton. Acceptez les notifications quand le téléphone le demande.</p><a class="btn primary" href="ntfy://ntfy.sh/${c}?display=${encodeURIComponent('AZZ DRIVE · ' + nom)}">${icon('bell', 20)}Me prévenir</a>`),
  iphone: (c) => pas(1, 'Installez ntfy', `<p>Une application gratuite de notifications, sans compte. Une seule fois.</p><a class="btn secondary" href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">${icon('download', 20)}Ouvrir l'App Store</a>`)
    + pas(2, 'Copiez ce code', `<p>Il est secret : il ne sert qu'à vous et à ${esc(nom)}.</p><div class="code">${c}</div><button class="btn primary" id="prCopie">${icon('copy', 20)}Copier le code</button>`)
    + pas(3, 'Collez-le dans ntfy', '<p>Ouvrez ntfy, touchez <b>+</b> en haut à droite, collez le code dans <b>Topic name</b>, puis touchez <b>Subscribe</b>. Acceptez les notifications.</p>'),
  ordinateur: (c) => pas(1, 'Ouvrez votre canal', `<p>Sur la page qui s'ouvre, acceptez l'abonnement et les notifications. Elles arrivent quand le navigateur est ouvert ; un téléphone est plus sûr.</p><a class="btn primary" href="https://ntfy.sh/${c}" target="_blank" rel="noopener">${icon('bell', 20)}Me prévenir ici</a>`),
};

function rend() {
  const c = m[1], fin = tel === 'iphone' ? 4 : tel === 'android' ? 3 : 2;
  page.innerHTML = `${LOGO}<h1>Sachez quand ${esc(nom)} part et quand ${esc(nom)} arrive</h1><p>Votre téléphone sonne deux fois : au départ, puis à l'arrivée. Rien à ouvrir, rien à demander.</p>
    <div class="autres">${[['iphone', 'iPhone'], ['android', 'Android'], ['ordinateur', 'Ordinateur']].map(([k, l]) => `<button class="chip ${k === tel ? 'on' : ''}" data-tel="${k}" aria-pressed="${k === tel}">${l}</button>`).join('')}</div>
    ${ETAPES[tel](c)}${pas(fin, 'Vérifiez', `<p>Demandez à ${esc(nom)} de toucher <b>Essayer</b> dans AZZ DRIVE. Votre téléphone doit sonner.</p>`)}
    <div class="group-t">Derniers messages</div><div class="group" id="prMsg"><div class="msg"><span>Chargement…</span></div></div>
    <p class="note">Pour arrêter, désabonnez-vous dans ntfy. Ne transmettez pas cette page : elle donne accès aux messages de ${esc(nom)}.</p>`;
  $$('[data-tel]').forEach((b) => b.onclick = () => { tel = b.dataset.tel; rend(); });
  const k = $('#prCopie'); if (k) k.onclick = () => copy(c, 'Code copié');
  messages();
}
async function messages() {
  const z = $('#prMsg'); if (!z) return;
  try {
    const r = await fetch(`https://ntfy.sh/${m[1]}/json?poll=1&since=12h`); if (!r.ok) throw new Error('HTTP ' + r.status);
    const l = (await r.text()).split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((x) => x.event === 'message').reverse().slice(0, 8);
    z.innerHTML = l.length ? l.map((x) => `<div class="msg"><b>${esc(x.title || 'AZZ DRIVE')}</b><span>${fmtClock(new Date(x.time * 1000))} · ${esc(x.message || '')}</span>${/^https:\/\//.test(x.click || '') && new URL(x.click).origin === location.origin ? `<br><a href="${esc(x.click)}" style="color:var(--cyan)">Suivre le trajet</a>` : ''}</div>`).join('') : '<div class="msg"><span>Aucun message ces douze dernières heures.</span></div>';
  } catch { z.innerHTML = '<div class="msg"><span>Messages injoignables pour le moment.</span></div>'; }
}
if (m) { rend(); setInterval(messages, 60000); } else page.innerHTML = `${LOGO}<h1>Lien incomplet</h1><p>Demandez à votre proche de renvoyer l'invitation depuis AZZ DRIVE, sans rien enlever à l'adresse.</p>`;
