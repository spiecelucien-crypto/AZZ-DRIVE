// Écran « Voix » : choisir, écouter, régler, ou enregistrer sa propre voix.
import { $, $$, esc, toast, openSheet, closeSheet, seg, sw, bindSeg } from './ui.js';
import { icon } from './icons.js';
import { store } from './store.js';
import { uid } from './geo.js';
import { Voice, VOIX, PHRASES } from './voice.js';
import { micro, garde, effaceVoix, Enregistreur } from './mavoix.js';

const mes = () => store.get('mesVoix') || [];
const TEINTES = { jeanne: '#e07a5f', hugo: '#2f8fe0', marcel: '#3fb6a8', gaelle: '#c86bbf', alexandre: '#4f6fd8', heros: '#e0532f', classique: '#5b6b8a', rallye: '#d4a72c', capitaine: '#1f6f8b', robot: '#7a8699', majordome: '#3a3f55', mamie: '#b56aa0' };

export function openVoix() { openSheet('Voix du guidage', '<div id="voixSheet"></div>', rend); }

function carte(v) {
  const on = Voice.choix.id === v.id;
  return `<div class="vx ${on ? 'on' : ''}"><button class="vx-main" data-prend="${v.id}" aria-pressed="${on}"><span class="vx-ic" style="background:${TEINTES[v.id] || '#27a7b8'}">${esc(v.nom.replace(/^Le /, '')[0])}</span><span><b>${esc(v.nom)}</b><span>${esc(v.sous)}</span></span></button><button class="vx-play" data-essai="${v.id}" aria-label="Écouter ${esc(v.nom)}">${icon('play', 18)}</button></div>`;
}

function rend() {
  const el = $('#voixSheet'); if (!el) return;
  const sys = Voice.systeme(), lu = !Voice.choix.son && !Voice.choix.perso;
  el.innerHTML = `
    <div class="group-t" style="margin-top:4px">Voix enregistrées</div>
    <div class="vx-grid">${VOIX.filter((v) => v.son).map(carte).join('')}</div>
    <p class="note">Les noms de rue s'affichent à l'écran. Pour les entendre, prenez une voix de la liste suivante.</p>
    <div class="group-t">Personnalités lues par votre téléphone</div>
    <div class="vx-grid">${VOIX.filter((v) => !v.son).map(carte).join('')}</div>
    <div class="group-t">Mes voix</div>
    ${mes().length ? `<div class="vx-grid">${mes().map((v) => carte({ ...v, sous: `${v.n} phrases sur ${PHRASES.length}` })).join('')}</div>` : ''}
    <button class="btn secondary block" id="vxNeuf" ${micro() ? '' : 'disabled'} style="margin-top:10px">${icon('mic', 20)}Enregistrer une voix</button>
    <p class="note">${micro() ? `La vôtre, celle d'un enfant, d'un ami… ${PHRASES.length} phrases courtes, environ trois minutes. Les sons restent sur ce téléphone.` : 'Ce navigateur ne permet pas d\'enregistrer.'}</p>
    ${mes().some((v) => v.id === Voice.choix.id) ? `<button class="btn danger block" id="vxOte">${icon('trash', 18)}Effacer « ${esc(Voice.choix.nom)} »</button>` : ''}
    <div class="group-t">Réglages</div>
    <div class="group">
      ${sw('vxOn', store.get('voice'), 'Guidage vocal', 'Virages, radars, dangers et amis')}
      ${navigator.audioSession ? sw('vxFort', store.get('voixForte'), 'Parler en mode silencieux', 'La musique se met alors en pause pendant les phrases') : ''}
      ${lu ? `<div class="row"><span class="rl"><b>Débit</b></span>${seg('vxDebit', [[0.85, 'Lent'], [1, 'Normal'], [1.2, 'Rapide']], store.get('voiceRate'))}</div>
      ${sys.length > 1 ? `<label class="row"><span class="rl"><b>Voix du téléphone</b><span>${sys.length} voix françaises trouvées</span></span><select class="field" id="vxSys" style="max-width:190px"><option value="">Automatique</option>${sys.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === store.get('voixSysteme') ? 'selected' : ''}>${esc(v.name.replace(/\s*\(.*\)/, ''))} · ${esc(v.lang)}</option>`).join('')}</select></label>` : ''}` : ''}
    </div>
    ${/iphone|ipad/i.test(navigator.userAgent) ? '<p class="note">Sur iPhone, la voix se tait quand le bouton silencieux est activé.</p>' : ''}`;
  $$('[data-prend]', el).forEach((b) => b.onclick = () => { store.set('voix', b.dataset.prend); store.set('voice', true); Voice.setEnabled(true); rend(); Voice.essaie(Voice.choix); });
  $$('[data-essai]', el).forEach((b) => b.onclick = () => Voice.essaie(Voice.trouve(b.dataset.essai)));
  $('#vxNeuf', el).onclick = nouvelle;
  const o = $('#vxOte', el); if (o) o.onclick = async () => { if (!o.dataset.sur) { o.dataset.sur = 1; o.textContent = 'Touchez encore pour effacer'; return; } const id = Voice.choix.id; await effaceVoix(id).catch(() => {}); Voice.oublie(id); store.set('mesVoix', mes().filter((v) => v.id !== id)); store.set('voix', 'jeanne'); rend(); };
  $('#vxOn', el).onclick = () => { store.set('voice', !store.get('voice')); Voice.setEnabled(store.get('voice')); rend(); };
  const f = $('#vxFort', el); if (f) f.onclick = () => { store.set('voixForte', !store.get('voixForte')); Voice.seance(); rend(); };
  bindSeg(el, 'vxDebit', (v) => { store.set('voiceRate', +v); Voice.essaie(Voice.choix); });
  const s = $('#vxSys', el); if (s) s.onchange = () => { store.set('voixSysteme', s.value); Voice.choisisSysteme(); Voice.essaie(Voice.choix); };
}

// ---------- Enregistrement ----------
function nouvelle() {
  const v = { id: 'moi-' + uid(8), nom: '', n: 0 }, e = new Enregistreur(); let i = 0, enCours = false, dernier = null;
  openSheet('Enregistrer une voix', '<div id="enrg"></div>', () => {
    const el = $('#enrg');
    el.innerHTML = `<p class="note" style="font-size:15px;margin-top:0">Installez-vous au calme. Chaque phrase s'affiche ; vous parlez, l'enregistrement s'arrête tout seul. Vous pouvez changer les mots : « à droite toute ! » marche aussi.</p>
      <input class="field" id="enNom" maxlength="20" placeholder="Nom de cette voix (ex. Papa)" autocomplete="off" style="height:52px;margin-bottom:14px"><button class="btn primary block" id="enGo">${icon('mic', 20)}Commencer</button>`;
    $('#enGo').onclick = async () => {
      v.nom = $('#enNom').value.trim() || 'Ma voix';
      try { await e.ouvre(); } catch { toast('Micro refusé : autorisez-le dans les réglages du navigateur', 4500); return; }
      if (!$('#enrg')) { e.ferme(); return; } etape();
    };
  }, () => { e.ferme(); if (v.n) fini(false); });

  const etape = () => {
    const el = $('#enrg'); if (!el) return;
    if (i >= PHRASES.length) { fini(true); return; }
    el.innerHTML = `<div class="en-tete num">${i + 1} sur ${PHRASES.length}</div><div class="en-barre"><i style="width:${(i / PHRASES.length) * 100}%"></i></div>
      <div class="en-phrase">${esc(PHRASES[i][1])}</div>
      <button class="en-micro" id="enMic" aria-label="Enregistrer cette phrase">${icon('mic', 40)}</button><p class="note" id="enDit" style="text-align:center;min-height:20px">Touchez le micro, puis lisez la phrase.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="btn secondary" id="enAvant" ${dernier ? '' : 'disabled'}>Refaire la précédente</button><button class="btn secondary" id="enPasse">Passer</button></div>`;
    $('#enPasse').onclick = () => { if (enCours) return; i++; etape(); };
    $('#enAvant').onclick = () => { if (enCours || !dernier) return; i = dernier.i; dernier = null; etape(); };
    $('#enMic').onclick = async () => {
      if (enCours) return; enCours = true; const mic = $('#enMic'); mic.classList.add('on'); $('#enDit').textContent = 'Parlez…';
      const b = await e.prends((n) => { mic.style.setProperty('--n', n.toFixed(2)); });
      enCours = false; if (!$('#enrg')) return;
      if (!b) { mic.classList.remove('on'); $('#enDit').textContent = 'Rien entendu. Rapprochez-vous et recommencez.'; return; }
      try { await garde(v.id, PHRASES[i][0], b); } catch { toast('Mémoire pleine : la phrase n\'est pas gardée', 4000); return; }
      if (!v.deja?.has(PHRASES[i][0])) { v.deja = (v.deja || new Set()).add(PHRASES[i][0]); v.n++; }
      dernier = { i }; i++; etape(); const m = $('#enMic'); if (m && i < PHRASES.length) setTimeout(() => { if ($('#enMic') === m) m.click(); }, 700);
    };
  };
  const fini = (ouvre) => {
    e.ferme(); if (!v.n) { if (ouvre) openVoix(); return; }
    store.set('mesVoix', [...mes().filter((x) => x.id !== v.id), { id: v.id, nom: v.nom, n: v.n }]); store.set('voix', v.id); v.n = 0;
    toast(`Voix « ${v.nom} » enregistrée`); if (ouvre) { closeSheet(true); openVoix(); Voice.essaie(Voice.choix); }
  };
}
