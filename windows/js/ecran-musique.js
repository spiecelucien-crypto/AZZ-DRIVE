// Musique : mes playlists Spotify en un geste, et la lecture pilotée depuis l'écran si le compte est connecté.
import { $, $$, esc, toast, openSheet, copy } from './ui.js';
import { icon } from './icons.js';
import { store } from './store.js';
import { Spotify, redirectUri } from './spotify.js';

const SORTES = { playlist: 'Playlist', album: 'Album', track: 'Titre', artist: 'Artiste', show: 'Podcast', episode: 'Épisode' };
const mes = () => store.get('musiques') || [];
const lienApp = (m) => `spotify:${m.sorte}:${m.id}`;
const pochette = (art, taille) => (art ? `<div class="sp-art" style="background-image:url('${esc(encodeURI(art))}')"></div>` : `<div class="sp-art">${icon('music', taille || 24)}</div>`);

// Reconnaît un lien partagé depuis Spotify (site ou application)
export function lisLien(t) {
  const m = /(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?|spotify:)(playlist|album|track|artist|show|episode)[/:]([A-Za-z0-9]{22})/.exec(String(t || ''));
  return m ? { sorte: m[1], id: m[2] } : null;
}
async function ajoute(texte) {
  const l = lisLien(texte);
  if (!l) { toast(/spotify\.link/.test(texte) ? 'Ce lien court ne passe pas : dans Spotify, touchez Partager puis Copier le lien' : 'Collez un lien Spotify : Partager, puis Copier le lien', 4500); return false; }
  if (mes().some((x) => x.id === l.id)) { toast('Déjà dans vos musiques'); return false; }
  const v = { ...l, nom: SORTES[l.sorte] + ' Spotify', art: '' };
  try { const d = await (await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${l.sorte}/${l.id}`)}`)).json(); if (d.title) v.nom = String(d.title).slice(0, 60); if (/^https:\/\//.test(d.thumbnail_url || '')) v.art = d.thumbnail_url; } catch { /* le nom reste à écrire */ }
  store.set('musiques', [v, ...mes()].slice(0, 24)); toast(`« ${v.nom} » ajouté`); return true;
}
// Compte connecté : la lecture démarre ici. Sinon, l'application Spotify s'ouvre sur la bonne playlist.
export function lance(m) {
  store.set('musiques', [m, ...mes().filter((x) => x.id !== m.id)]);
  if (Spotify.state.connected && !Spotify.state.demo && m.sorte !== 'episode') { Spotify.play(lienApp(m)).then(() => toast(`Lecture : ${m.nom}`)).catch((e) => { toast(e.message, 4000); }); return; }
  let parti = false; const vu = () => { if (document.hidden) parti = true; }; document.addEventListener('visibilitychange', vu); addEventListener('blur', () => { parti = true; }, { once: true });
  location.href = lienApp(m);
  setTimeout(() => { document.removeEventListener('visibilitychange', vu); if (!parti && !document.hidden) toast('Spotify ne s\'ouvre pas : installez l\'application sur ce téléphone', 4500); }, 2200);
}

// Petite carte de l'écran de conduite
export function rendCarteMusique() {
  const el = $('#spCard'); if (!el) return;
  const s = Spotify.state, t = s.track;
  if (s.connected && t) {
    el.classList.remove('vide');
    const pct = t.duration ? Math.min(100, ((t.progress + (s.playing ? Date.now() - t.at : 0)) / t.duration) * 100) : 0;
    el.innerHTML = `<div class="sp-head">${icon('spotify', 26)}Spotify</div><div class="sp-body">${pochette(t.art)}<div class="sp-t"><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></div></div>
      <div class="sp-ctrl"><button data-c="prev" aria-label="Précédent">${icon('prev', 26)}</button><button class="pp" data-c="toggle" aria-label="${s.playing ? 'Pause' : 'Lecture'}">${icon(s.playing ? 'pause' : 'play', 26)}</button><button data-c="next" aria-label="Suivant">${icon('next', 26)}</button></div><div class="sp-bar"><i style="width:${pct.toFixed(1)}%"></i></div>`;
    $$('[data-c]', el).forEach((b) => b.onclick = () => Spotify.command(b.dataset.c).catch((e) => toast(e.message, 4000)));
    return;
  }
  const m = mes()[0]; el.classList.toggle('vide', !m);
  el.innerHTML = m
    ? `<div class="sp-head">${icon('spotify', 26)}Spotify</div><div class="sp-body">${pochette(m.art)}<button class="sp-t" id="spTout"><b>${esc(m.nom)}</b><span>${SORTES[m.sorte]}</span></button></div><div class="sp-ctrl"><button class="pp" id="spVa" aria-label="Lancer ${esc(m.nom)}">${icon('play', 26)}</button></div>`
    : `<div class="sp-head">${icon('spotify', 26)}Spotify</div><div class="sp-connect"><span>Votre playlist, à un geste</span><button class="btn green" style="height:42px;font-size:15px" id="spTout">Ajouter</button></div>`;
  $('#spTout').onclick = () => openMusique();
  const v = $('#spVa'); if (v) v.onclick = () => lance(m);
}

let ferme = null;
export function openMusique(apres) { if (apres) ferme = apres; openSheet('Musique', '<div id="musicSheet"></div>', rend, () => ferme && ferme()); }
Spotify.on(() => { rendCarteMusique(); if ($('#musicSheet') && !$('#musicSheet input:focus')) rend(); });

function rend() {
  const el = $('#musicSheet'); if (!el) return;
  const s = Spotify.state, t = s.track, l = mes();
  el.innerHTML = `
    ${s.connected ? `<div class="group" style="padding:14px"><div class="np">${pochette(t && t.art, 34)}<div style="min-width:0"><b>${esc(t ? t.title : 'Aucune lecture')}</b><span class="muted">${esc(t ? t.artist : s.device ? 'Appareil : ' + s.device : 'Lancez un titre dans Spotify sur ce téléphone')}</span></div></div>
      <div class="sp-ctrl" style="margin-top:12px"><button data-c="prev" aria-label="Précédent">${icon('prev', 28)}</button><button class="pp" data-c="toggle" aria-label="Lecture ou pause">${icon(s.playing ? 'pause' : 'play', 28)}</button><button data-c="next" aria-label="Suivant">${icon('next', 28)}</button></div></div>
      <label class="s-input" style="margin-bottom:12px">${icon('search', 20)}<input id="mSearch" type="search" placeholder="Titre, artiste, playlist…" autocomplete="off"></label><div id="mResults"></div>` : ''}
    <div class="group-t" style="margin-top:4px">Mes musiques</div>
    ${l.length ? `<div class="group">${l.map((m, i) => `<div class="row mu"><button class="mu-l" data-l="${i}">${pochette(m.art, 18)}<span class="rl"><b>${esc(m.nom)}</b><span>${SORTES[m.sorte]}</span></span>${icon('play', 20)}</button><button class="sh-close" data-o="${i}" aria-label="Retirer ${esc(m.nom)}">${icon('x', 16)}</button></div>`).join('')}</div>` : ''}
    <div class="group" style="padding:14px"><div class="am-colle" style="margin:0"><input class="field" id="muLien" placeholder="Coller un lien Spotify" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn green" id="muPlus">Ajouter</button></div>
      <p class="note">Dans Spotify : <b>Partager</b>, puis <b>Copier le lien</b>. ${s.connected ? '' : 'Un geste ouvre ensuite Spotify sur cette playlist ; revenez à AZZ DRIVE, la musique continue et la voix se pose dessus.'}</p></div>
    ${s.connected ? '<div class="group-t">Playlists de mon compte</div><div class="pl-grid" id="mPlaylists"><div class="skel"></div></div>' : connexion()}`;
  $$('[data-l]', el).forEach((b) => b.onclick = () => lance(l[+b.dataset.l]));
  $$('[data-o]', el).forEach((b) => b.onclick = () => { store.set('musiques', l.filter((_, i) => i !== +b.dataset.o)); rend(); rendCarteMusique(); });
  const plus = async () => { const b = $('#muPlus'); b.disabled = true; const ok = await ajoute($('#muLien').value); b.disabled = false; if (ok) { rend(); rendCarteMusique(); } };
  $('#muPlus', el).onclick = plus; $('#muLien', el).onkeydown = (e) => { if (e.key === 'Enter') plus(); };
  if (s.connected) compte(el, s); else lieConnexion(el);
}

function compte(el, s) {
  $$('[data-c]', el).forEach((b) => b.onclick = () => Spotify.command(b.dataset.c).catch((e) => toast(e.message, 4000)));
  let tm;
  $('#mSearch', el).oninput = (e) => {
    clearTimeout(tm); const q = e.target.value.trim();
    tm = setTimeout(async () => {
      const z = $('#mResults'); if (!z) return;
      if (q.length < 2 || s.demo) { z.innerHTML = ''; return; }
      try {
        const res = await Spotify.search(q);
        z.innerHTML = `<div class="group">${res.map((r, i) => `<button class="row" data-u="${i}">${pochette(r.art, 18)}<span class="rl"><b>${esc(r.name)}</b><span>${esc(r.sub)}</span></span>${icon('play', 18)}</button>`).join('')}</div>`;
        $$('[data-u]', z).forEach((b) => b.onclick = () => Spotify.play(res[+b.dataset.u].uri).then(() => toast('Lecture lancée')).catch((x) => toast(x.message, 4000)));
      } catch (x) { z.innerHTML = `<p class="note">${esc(x.message)}</p>`; }
    }, 350);
  };
  const z = $('#mPlaylists', el);
  if (s.demo) { z.innerHTML = '<p class="note">Aperçu sans compte.</p>'; return; }
  Spotify.playlists().then((p) => {
    if (!z.isConnected) return;
    z.innerHTML = p.length ? p.map((x, i) => `<button class="pl" data-p="${i}"><div class="pa" style="${x.art ? `background-image:url('${esc(encodeURI(x.art))}')` : ''}">${x.art ? '' : icon('music', 30)}</div><b>${esc(x.name)}</b></button>`).join('') : '<p class="note">Aucune playlist sur ce compte.</p>';
    $$('[data-p]', z).forEach((b) => b.onclick = () => Spotify.play(p[+b.dataset.p].uri).then(() => toast('Playlist lancée')).catch((x) => toast(x.message, 4000)));
  }).catch((x) => { z.innerHTML = `<p class="note">${esc(x.message)}</p>`; });
}

function connexion() {
  const err = Spotify.state.error ? `<p class="note" style="color:#ff8a80">${esc(Spotify.state.error)}</p>` : '';
  if (Spotify.fourni) return `<div class="group" style="padding:16px"><div class="live-head">${icon('spotify', 26)}<span style="color:var(--green)">Piloter Spotify d'ici</span></div><p class="note" style="margin:10px 0 12px">Titre en cours, pause, suivant et vos playlists sur l'écran de conduite. Compte Premium nécessaire.</p><button class="btn green block" id="spLogin">Connecter mon compte</button>${err}</div>`;
  return `<details class="group sp-det"><summary>${icon('spotify', 24)}<span>Piloter Spotify d'ici</span>${icon('chevron', 18)}</summary><div style="padding:0 16px 16px">
      <p class="note" style="margin:0 0 12px">Titre en cours, pause et suivant sur l'écran de conduite. Spotify demande un compte Premium et une clé gratuite, à créer une seule fois sur son site.</p>
      <ol class="steps"><li>Ouvrez <b>developer.spotify.com/dashboard</b> et connectez-vous.</li><li><b>Create app</b> : nom « AZZ DRIVE », cochez <b>Web API</b>.</li><li>Dans <b>Redirect URIs</b>, collez cette adresse :</li></ol>
      <div class="code" style="margin:8px 0">${esc(redirectUri())}</div><button class="btn secondary block" id="spCopy" style="height:44px;margin-bottom:12px">${icon('copy', 18)}Copier l'adresse</button>
      <ol class="steps" start="4"><li>Enregistrez, puis collez le <b>Client ID</b> ici :</li></ol>
      <input class="field" id="spCid" placeholder="Client ID (32 caractères)" value="${esc(store.get('spotifyClientId'))}" style="margin:8px 0 12px" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn green block" id="spLogin">Connecter mon compte</button>${err}</div></details>`;
}
function lieConnexion(el) {
  const c = $('#spCopy', el); if (c) c.onclick = () => copy(redirectUri(), 'Adresse copiée');
  $('#spLogin', el).onclick = () => { const i = $('#spCid', el); if (i) { const v = i.value.trim(); if (!/^[0-9a-f]{32}$/i.test(v)) { toast('Le Client ID compte 32 caractères'); return; } store.set('spotifyClientId', v); } Spotify.login().catch((e) => toast(e.message)); };
}
