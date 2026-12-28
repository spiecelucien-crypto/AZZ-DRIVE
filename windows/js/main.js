// AZZ DRIVE — application de navigation 3D (web app installable sur iPhone, Android et Windows).
import { store } from './store.js';
import { MapView, resolveStyleMode, maplibregl } from './map.js';
import { geocode, reverse, route as fetchRoute, detailsRoute, routeSummaryLabel, mainRoad } from './api.js';
import { NavEngine, maneuverTitle, maneuverStreet } from './nav.js';
import { Simulator } from './sim.js';
import { GPS, Compass, makeRoadSnapper } from './locate.js';
const compass = new Compass();
import { Voice, VOIX } from './voice.js';
import { Spotify } from './spotify.js';
import { TripShare, Reports } from './share.js';
import { live } from './live.js';
import { icon, maneuverIcon, REPORT_TYPES } from './icons.js';
import { MODELS, COLORS, Garage, portrait } from './car3d.js';
import { fete } from './fete.js';
import { VEHICLES, BRANDS, TYPE_LABEL, vehicleLabel, searchVehicles } from './vehicles.js';
import * as G from './geo.js';
import { Radars, beep, unlockAudio } from './radars.js';
import { $, $$, esc, toast, openSheet, closeSheet, seg, sw, avatar } from './ui.js';
import { Allure, Ressort } from './mouvement.js';
import { vue, VUES } from './vue.js';
import { PLAN, ESSAI, trajetEssai } from './plan.js';
import { amis } from './amis.js';
import { avertir } from './avertir.js';
import { brancheAmisCarte } from './amis-carte.js';
import { brancheCercle, openCercle, accueilleAmi } from './ecran-cercle.js';
import { openMusique, rendCarteMusique } from './ecran-musique.js';
import { openVoix } from './ecran-voix.js';
import { compte } from './compte.js';
import { brancheCompte, monCompte, openCompte } from './ecran-compte.js';
import { bandeauInstaller, brancheInstaller, ligneInstaller, surInstallation } from './installer.js';
import { lanceExemple, arreteExemple } from './exemple.js';

const params = new URLSearchParams(location.search);
const DEMO = params.get('demo');
const MONS = [3.9523, 50.4546], DEFAULT_CENTER = MONS;
const LOGO = '<svg class="logo-mark" viewBox="0 0 34 30" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"><path d="M17 2 3 28l14-7 14 7Z"/></svg>';

const S = {
  screen: 'explore', pos: null, dest: null, routes: [], activeId: null, nav: null, sim: null, gps: null,
  follow: true, disp: { coord: null, heading: 0, along: 0 }, fixPerf: 0, speed: 0,
  prevSpeed: 0, braking: false, tab: 'nav', arrived: false, searchMode: 'go', lastReportWatch: null,
  from: null, essai: false, posAvant: null, // départ choisi à la main ; essai lancé depuis le site ; position réelle pendant une simulation
  rerouting: false, lastOverWarn: 0, libre: null, rue: '', alertedReports: new Set(), radar: null, radarAlerted: new Set(), dispSpeed: 0, wakeLock: null, userMovedAt: 0,
};

const share = new TripShare();
const reports = new Reports();
let mapView, map, garage;
const markers = { dest: null, reports: new Map() };

// ---------------------------------------------------------------- Mise en page
function layout() {
  const w = innerWidth, h = innerHeight;
  const land = (w > h && h < 700) || w >= 900;
  document.body.classList.toggle('land', land);
  document.body.classList.toggle('port', !land);
  document.body.classList.toggle('wide', w >= 900 && h >= 600);
}
addEventListener('resize', () => { layout(); if (S.screen === 'drive') renderDrive(); });

function show(name) {
  S.screen = name;
  for (const id of ['explore', 'search', 'preview', 'drive']) $('#' + id).classList.toggle('hidden', id !== name);
  document.body.classList.toggle('drive', name === 'drive');
  if (name === 'drive') vue.ouvre(); else { vue.ferme(); ecranSeul(false); }
  // En conduite, l'attribution de la carte se replie sur son bouton « i » (touchez-le pour l'afficher)
  if (name === 'drive') document.querySelectorAll('.maplibregl-ctrl-attrib.maplibregl-compact-show').forEach((el) => el.classList.remove('maplibregl-compact-show'));
}

function greeting() {
  const h = new Date().getHours();
  const n = store.get('name');
  const g = h < 5 ? 'Bonsoir' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  return `${g}${n ? ' ' + esc(n) : ''}, on\u00a0roule\u00a0?`;
}

const STYLE_ICON = { auto: 'auto', nuit: 'moon', jour: 'sun', satellite: 'globe' };
const STYLE_LABEL = { auto: 'Auto', nuit: 'Nuit', jour: 'Jour', satellite: 'Satellite 3D' };

// ---------------------------------------------------------------- Explorer
function renderExplore() {
  const fav = store.get('favorites');
  const rec = store.get('recents').slice(0, 6);
  const car = store.get('car');
  const chip = (ic, title, sub, attrs) => `<button class="qd" ${attrs}><span class="qi">${icon(ic, 20)}</span><span><b>${esc(title)}</b><span>${esc(sub)}</span></span></button>`;
  $('#explore').innerHTML = `
    <div class="ex-top">
      <button class="searchbar card" id="exSearch">${LOGO}<span><b>Où allez-vous ?</b></span></button>
      <button class="roundbtn" id="exSettings" aria-label="Réglages">${icon('settings')}</button>
    </div>
    ${S.essai || DEMO ? '' : bandeauInstaller()}
    <div class="ex-right">
      <button class="roundbtn" id="exStyle" aria-label="Style de carte : ${STYLE_LABEL[store.get('mapStyle')]}">${icon(STYLE_ICON[store.get('mapStyle')])}</button>
      <button class="roundbtn" id="exLocate" aria-label="Me localiser">${icon('locate')}</button>
      <button class="roundbtn reportbtn" id="exReport" aria-label="Signaler">${icon('alert')}</button>
    </div>
    <div class="ex-speed hidden" id="exSpeed"><div class="speedpill card"><div class="sp-speed"><b class="num" id="exSpeedV">0</b><span>km/h</span></div></div></div>
    <div class="ex-sheet card">
      <h2>${greeting()}</h2>
      <button class="ex-auto" id="exAuto" aria-label="${esc(vehicleLabel(car) || 'Ma voiture')}, ouvrir le garage"></button>
      <div class="quick">
        ${chip('home', 'Maison', fav.home ? fav.home.title : 'Définir', `data-fav="home"`)}
        ${chip('work', 'Travail', fav.work ? fav.work.title : 'Définir', `data-fav="work"`)}
        ${rec.map((r, i) => chip('clock', r.title, r.subtitle || '', `data-rec="${i}"`)).join('')}
      </div>
      <button class="btn primary block ex-go" id="exRoule">${icon('wheel', 22)}${ESSAI ? 'Rouler dans Mons' : 'Rouler'}</button>
      <div class="ex-actions">
        <button class="act" id="exGarage">${icon('car')}<span>${esc(car.nick || 'Ma voiture')}</span></button>
        <button class="act" id="exPeople">${icon('users')}<span>Amis et proches</span>${amis.demandes.length ? `<i class="pastille">${amis.demandes.length}</i>` : ''}</button>
        <button class="act" id="exMusic">${icon('music')}<span>Musique</span></button>
      </div>
    </div>`;
  $('#exSearch').onclick = () => openSearch('go');
  $('#exSettings').onclick = openSettings; brancheInstaller($('#explore'));
  $('#exGarage').onclick = $('#exAuto').onclick = openGarage;
  setTimeout(() => { const b = $('#exAuto'); if (b && !b.firstChild) try { b.innerHTML = `<img alt="" src="${portrait(store.get('car'))}">`; } catch { b.remove(); } }, S.carteVue ? 0 : 500); S.carteVue = true;
  $('#exReport').onclick = openReport;
  $('#exPeople').onclick = () => openCercle('amis');
  $('#exMusic').onclick = () => openMusique(rienApres);
  $('#exRoule').onclick = () => (ESSAI ? partEssai() : startLibre());
  $('#exLocate').onclick = () => { S.follow = true; if (ESSAI) flyToPos(); else if (!S.pos) startGPS(true); else flyToPos(); };
  $('#exStyle').onclick = cycleStyle;
  $$('[data-fav]').forEach((b) => b.onclick = () => {
    const k = b.dataset.fav;
    const f = store.get('favorites')[k];
    if (f) goPreview(f); else openSearch(k === 'home' ? 'setHome' : 'setWork');
  });
  $$('[data-rec]').forEach((b) => b.onclick = () => goPreview(store.get('recents')[+b.dataset.rec]));
}

function cycleStyle() {
  const order = ['auto', 'nuit', 'jour', 'satellite'];
  const next = order[(order.indexOf(store.get('mapStyle')) + 1) % order.length];
  store.set('mapStyle', next);
  applyStyle();
  toast(`Carte : ${STYLE_LABEL[next]}`);
  if (S.screen === 'explore') renderExplore();
}
function applyStyle() { mapView.setMode(resolveStyleMode(store.get('mapStyle'), S.pos?.coord)); vue.lumiere(); }

function flyToPos() {
  if (!S.pos) return;
  map.easeTo({ center: S.pos.coord, zoom: 16.4, pitch: 55, duration: 800, padding: explorePadding() });
}

function explorePadding() {
  const land = document.body.classList.contains('land');
  return land ? { left: Math.min(440, innerWidth * 0.48), top: 60, right: 60, bottom: 20 } : { top: 80, bottom: ($('.ex-sheet')?.offsetHeight || 220) + 20, left: 0, right: 0 };
}

// ---------------------------------------------------------------- Recherche
let searchAbort = null, searchTimer = null;
function openSearch(mode = 'go') {
  if (ESSAI) { openSheet('Essai à Mons', `<p class="note" style="font-size:16px;margin-top:0">Cet essai contient le centre de Mons et un trajet de 2,8 km. L'application complète cherche une adresse partout et calcule l'itinéraire depuis votre position.</p><button class="btn primary block" id="esGo">${icon('wheel', 20)}Rouler dans Mons</button>`, (el) => { $('#esGo', el).onclick = () => { closeSheet(true); partEssai(); }; }); return; }
  S.searchMode = mode;
  const title = mode === 'setHome' ? 'Adresse de la maison' : mode === 'setWork' ? 'Adresse du travail' : mode === 'from' ? 'D\'où partez-vous ?' : 'Où allez-vous ?';
  $('#search').innerHTML = `
    <div class="s-head">
      <button class="roundbtn" id="sBack" aria-label="Retour">${icon('back')}</button>
      <label class="s-input">${icon('search', 20)}<input id="sInput" type="search" enterkeyhint="search" autocomplete="off" placeholder="${title}"></label>
    </div>
    <div class="s-list" id="sList"></div>`;
  show('search');
  $('#sBack').onclick = () => { show(S.dest && S.routes.length ? 'preview' : 'explore'); };
  const input = $('#sInput');
  input.oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => runSearch(input.value), 400); };
  input.onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(searchTimer); runSearch(input.value); } };
  renderSearchHome();
  setTimeout(() => input.focus(), 60);
}

function placeRow(p, i, ic = 'pin') {
  const d = S.pos && p.coord ? G.fmtDistance(G.dist(S.pos.coord, p.coord)) : '';
  return `<button class="s-item" data-i="${i}"><span class="si">${icon(ic, 20)}</span><span style="min-width:0"><b>${esc(p.title)}</b><span>${esc(p.subtitle || '')}</span></span><span class="sd">${d}</span></button>`;
}

function renderSearchHome() {
  const fav = store.get('favorites');
  const rec = store.get('recents');
  const items = [];
  let html = '';
  if (S.searchMode === 'from') { items.push({ title: 'Ma position', subtitle: S.pos ? 'Le GPS de cet appareil' : 'Autoriser la localisation', ici: true }); html += placeRow(items[0], 0, 'locate') + '<p class="note" style="padding:0 8px">Ou tapez une adresse : la voiture fera le trajet à l\'écran.</p>'; }
  if (S.searchMode === 'go') {
    html += `<div class="s-sec">Favoris</div>`;
    for (const k of ['home', 'work']) {
      const f = fav[k];
      items.push(f ? f : { title: k === 'home' ? 'Maison' : 'Travail', subtitle: 'Définir l\'adresse', set: k });
      html += placeRow(f ? { ...f, title: (k === 'home' ? 'Maison · ' : 'Travail · ') + f.title } : items[items.length - 1], items.length - 1, k === 'home' ? 'home' : 'work');
    }
  }
  if (rec.length) {
    html += `<div class="s-sec">Récents</div>`;
    rec.forEach((r) => { items.push(r); html += placeRow(r, items.length - 1, 'clock'); });
  }
  if (!items.length) html = `<div class="s-empty">Tapez une adresse, un lieu, une ville…</div>`;
  $('#sList').innerHTML = html;
  bindResults(items);
}

async function runSearch(q) {
  q = q.trim();
  if (q.length < 2) return renderSearchHome();
  if (searchAbort) searchAbort.abort();
  searchAbort = new AbortController();
  $('#sList').innerHTML = `<div class="skel"></div><div class="skel"></div><div class="skel"></div>`;
  try {
    const near = S.pos ? S.pos.coord : map.getCenter().toArray();
    const res = await geocode(q, near, searchAbort.signal);
    if (!res.length) { $('#sList').innerHTML = `<div class="s-empty">Aucun résultat pour « ${esc(q)} ».</div>`; return; }
    $('#sList').innerHTML = `<div class="s-sec">Résultats</div>` + res.map((p, i) => placeRow(p, i)).join('');
    bindResults(res);
  } catch (e) {
    if (q !== $('#sInput')?.value.trim()) return; // une autre recherche a pris la suite
    $('#sList').innerHTML = `<div class="s-empty">La recherche ne répond pas. Vérifiez la connexion, puis réessayez.<button class="btn secondary" id="sEncore" style="margin-top:16px">Réessayer</button></div>`;
    $('#sEncore').onclick = () => runSearch(q);
  }
}

function bindResults(items) {
  $$('#sList .s-item').forEach((b) => b.onclick = () => {
    const p = items[+b.dataset.i];
    if (p.ici) { S.from = null; if (S.pos) suiteDepart(); else attendsPosition(); return; }
    if (S.searchMode === 'from') { S.from = p; if (!p.ephemere) store.addRecent(p); suiteDepart(); return; }
    if (p.set) { openSearch(p.set === 'home' ? 'setHome' : 'setWork'); return; }
    if (S.searchMode === 'setHome' || S.searchMode === 'setWork') {
      const k = S.searchMode === 'setHome' ? 'home' : 'work';
      store.patch('favorites', { [k]: { title: p.title, subtitle: p.subtitle, coord: p.coord } });
      toast(k === 'home' ? 'Maison enregistrée' : 'Travail enregistré');
      renderExplore(); show('explore');
      return;
    }
    goPreview(p);
  });
}

const suiteDepart = () => (S.dest ? goPreview(S.dest) : openSearch('go'));
function attendsPosition() {
  $('#sList').innerHTML = '<div class="s-empty">Recherche de votre position…<br>Acceptez la demande de localisation.</div>';
  if (S.gps) { S.gps.stop(); S.gps = null; } startGPS(false);
  const t0 = Date.now(), t = setInterval(() => {
    if (S.screen !== 'search' || S.searchMode !== 'from') return clearInterval(t);
    if (S.pos) { clearInterval(t); suiteDepart(); } else if (Date.now() - t0 > 20000) { clearInterval(t); renderSearchHome(); toast('Position introuvable : tapez votre adresse de départ', 4500); }
  }, 300);
}

// ---------------------------------------------------------------- Aperçu des itinéraires
async function goPreview(place) {
  S.dest = place;
  S.routes = [];
  if (!place.ephemere) store.addRecent(place);
  show('preview');
  renderPreview(true);
  setDestMarker(place.coord);
  if (!S.from && !S.pos) { openSearch('from'); return; } // jamais de départ inventé
  const from = S.from ? S.from.coord : S.pos.coord, cap = !S.from && S.pos.speed > 3 ? S.pos.heading : null;
  try {
    const rs = await fetchRoute(from, place.coord, { avoidTolls: store.get('avoidTolls'), avoidHighways: store.get('avoidHighways'), heading: cap });
    if (S.dest !== place || S.screen !== 'preview') return;
    S.routes = rs;
    S.activeId = rs[0].id;
    S.origin = from;
    mapView.setRoutes(rs, S.activeId);
    mapView.setProgress(0);
    renderPreview(false);
    fitPreview();
    if (S.from || !S.pos) mapView.setCarPose(from, G.bearing(from, rs[0].coords[1] || from), carPx(), null);
  } catch (e) {
    console.error(e);
    renderPreview(false, 'Impossible de calculer l\'itinéraire. Vérifiez la connexion et réessayez.');
  }
}

function fitPreview() {
  const land = document.body.classList.contains('land');
  const pad = land ? { left: Math.min(460, innerWidth * 0.5), right: 60, top: 70, bottom: 40 } : { top: 110, bottom: Math.min(420, innerHeight * 0.5), left: 40, right: 40 };
  S.follow = false;
  mapView.fitRoutes(S.routes, pad);
}

function renderPreview(loading, error) {
  const p = S.dest;
  const now = Date.now();
  const routesHtml = loading ? '<div class="skel"></div><div class="skel"></div>' : error ? `<div class="pv-loading">${esc(error)}</div>` : S.routes.map((r) => {
    const eta = G.fmtClock(new Date(now + r.duration * 1000));
    const road = mainRoad(r);
    const tags = routeSummaryLabel(r).map((t) => `<span class="tag">${t}</span>`).join('');
    return `<button class="rt ${r.id === S.activeId ? 'on' : ''}" data-id="${r.id}"><div class="rt-time num">${G.fmtDuration(r.duration)}</div><div class="rt-meta"><b>${road ? 'Par ' + esc(road) : 'Itinéraire'}</b><span class="num">${G.fmtDistance(r.length)} · arrivée ${eta}</span>${tags}</div></button>`;
  }).join('');
  $('#preview').innerHTML = `
    <div class="pv-top">
      <button class="roundbtn" id="pvBack" aria-label="Retour">${icon('back')}</button>
      <div class="pv-dest card"><button id="pvDe"><i class="pv-a"></i><span><small>Départ</small><b>${esc(S.from ? S.from.title : 'Ma position')}</b></span></button><button id="pvA"><i class="pv-b"></i><span><small>Arrivée</small><b>${esc(p.title)}</b></span></button></div>
    </div>
    <div class="pv-sheet card">
      <div class="routes">${routesHtml}</div>
      <div class="pv-opts">
        <button class="chip ${store.get('avoidTolls') ? 'on' : ''}" id="oTolls">Éviter les péages</button>
        <button class="chip ${store.get('avoidHighways') ? 'on' : ''}" id="oHw">Éviter les autoroutes</button>
        <button class="chip ${avertir.actifs.length ? 'on' : ''}" id="oShare">${icon('bell', 18)}${avertir.actifs.length ? 'Préviendra ' + esc(avertir.actifs.map((c) => c.name).join(', ')) : 'Prévenir un proche'}</button>
      </div>
      <div class="pv-go">
        ${S.from ? '' : `<button class="btn primary" id="pvStart" ${loading || error ? 'disabled' : ''}>${icon('nav', 20)}Démarrer</button>`}
        <button class="btn ${S.from ? 'primary' : 'secondary'}" id="pvSim" ${loading || error ? 'disabled' : ''}>${icon('sim', 20)}${S.from ? 'Voir le trajet' : 'Simuler'}</button>
      </div>
      <p class="pv-note">${S.from ? 'La voiture roule toute seule à l\'écran. Pour rouler avec le GPS, partez de votre position.' : '« Démarrer » suit votre GPS sur la route. « Simuler » fait rouler la voiture toute seule.'}</p>
    </div>`;
  $('#pvBack').onclick = cancelPreview;
  $('#pvDe').onclick = () => openSearch('from'); $('#pvA').onclick = () => openSearch('go');
  $$('.rt').forEach((b) => b.onclick = () => selectRoute(b.dataset.id));
  $('#oTolls').onclick = () => { store.set('avoidTolls', !store.get('avoidTolls')); goPreview(S.dest); };
  $('#oHw').onclick = () => { store.set('avoidHighways', !store.get('avoidHighways')); goPreview(S.dest); };
  $('#oShare').onclick = () => openCercle('prevenir');
  if (!S.from) $('#pvStart').onclick = () => startNav(false);
  $('#pvSim').onclick = () => startNav(true);
}

function selectRoute(id) {
  S.activeId = id;
  mapView.setRoutes(S.routes, id);
  $$('.rt').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
}

function cancelPreview() {
  S.dest = null; S.from = null; S.routes = [];
  mapView.clearRoutes();
  setDestMarker(null);
  show('explore'); renderExplore();
  S.follow = true;
  if (S.pos) flyToPos();
}

function setDestMarker(coord) {
  if (markers.dest) { markers.dest.remove(); markers.dest = null; }
  if (!coord) return;
  const el = document.createElement('div');
  el.className = 'dest-mk';
  el.innerHTML = `<svg width="40" height="52" viewBox="0 0 40 52"><path d="M20 51s17-15.6 17-30A17 17 0 0 0 3 21c0 14.4 17 30 17 30Z" fill="#ff5b4a" stroke="#fff" stroke-width="2.5"/><path d="M14 30V12M14 12h12l-3 4 3 4H14" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  markers.dest = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(coord).addTo(map);
}

// ---------------------------------------------------------------- Navigation
async function startNav(simulate) {
  const r = S.routes.find((x) => x.id === S.activeId);
  if (!r) return;
  Voice.unlock(); unlockAudio();
  enableCompass();
  Voice.setEnabled(store.get('voice'));
  S.arrived = false; S.follow = true; S.tab = 'nav'; S.libre = null;
  S.routes = [r];
  mapView.setRoutes([r], r.id);
  S.nav = new NavEngine(r, { onVoice: (t, o) => Voice.say(t, o), onReroute: reroute, onArrive: arrive });
  S.disp.along = 0; S.simulating = simulate;
  S.alertedReports.clear();
  vue.trajet(r);
  show('drive');
  renderDrive();
  requestWakeLock();
  if (!r.limits) completeRoute(r);
  Voice.say(`C'est parti. ${S.nav.firstInstruction()}.`, { priority: true, cle: 'depart' });
  if (simulate) {
    S.posAvant = S.pos && S.pos.real ? S.pos : null; vue.circulation(true);
    S.sim = new Simulator(r, onFix, { multiplier: store.get('simSpeed'), getLimit: (i) => (r.limits ? r.limits[Math.min(i, r.limits.length - 1)] : 0) });
    S.sim.start(); if (S.essai) lanceExemple(r, () => S.disp.along, voieLibre);
  } else {
    vue.circulation(false);
    startGPS(false);
  }
  if (Spotify.state.connected && !Spotify.state.demo) Spotify.startPolling();
  if (share.active) share.setRoute(r, S.dest); else await suiviAuto();
}

// Rouler sans destination : la rue en 3D, la vitesse, les radars, les amis
async function startLibre() {
  Voice.unlock(); unlockAudio(); enableCompass();
  Voice.setEnabled(store.get('voice'));
  Object.assign(S, { nav: null, dest: null, routes: [], arrived: false, follow: true, tab: 'nav', simulating: false, libre: { t: Date.now(), m: 0, c: null } });
  vue.trajet(null); mapView.clearRoutes(); S.alertedReports.clear();
  show('drive'); renderDrive(); requestWakeLock();
  startGPS(false);
  if (!S.pos) toast('Recherche de votre position…', 4000);
  Voice.say('C\'est parti, bonne route !', { priority: true, cle: 'depart' });
  if (Spotify.state.connected && !Spotify.state.demo) Spotify.startPolling();
  await suiviAuto();
}
// Un proche sera prévenu : le lien du suivi doit exister avant le départ
async function suiviAuto() { if (!S.simulating && !share.active && store.get('avisSuivi') && avertir.actifs.length) await startShare(); }
const infosTrajet = () => ({ but: S.nav && S.dest ? S.dest.title : '', eta: S.nav?.state ? Date.now() + S.nav.state.remTime * 1000 : S.nav ? Date.now() + S.nav.route.duration * 1000 : 0, lien: share.active ? share.link : '', rue: S.rue });

// Essai sans GPS : trois kilomètres dans Mons, de la chaussée du Rœulx à la Grand-Place
async function partEssai() {
  try {
    const r = await trajetEssai(); r.cum = G.cumulative(r.coords);
    S.dest = { title: 'Grand-Place', subtitle: 'Mons, essai simulé', coord: r.coords[r.coords.length - 1] };
    S.routes = [r]; S.activeId = r.id; S.origin = r.coords[0]; S.pos = null; S.disp.coord = r.coords[0].slice();
    setDestMarker(S.dest.coord); await startNav(true); lanceExemple(r, () => S.disp.along, voieLibre);
  } catch (e) { console.error(e); toast('L\'essai ne se charge pas : vérifiez la connexion', 4000); }
}

const voieLibre = (a, b) => !!vue.rue && vue.rue.doubleSens(a, b);
const completeRoute = (r) => detailsRoute(r).then((d) => { if (d) { Object.assign(r, d); vue.details(r); } });

async function reroute(fix) {
  if (S.rerouting || !S.dest || S.simulating) return;
  S.rerouting = true;
  showBanner('route', 'Recalcul de l\'itinéraire…');
  Voice.say('Recalcul de l\'itinéraire', { cle: 'recalcul' });
  try {
    const rs = await fetchRoute(fix.coord, S.dest.coord, { alternates: 0, heading: fix.heading, avoidTolls: store.get('avoidTolls'), avoidHighways: store.get('avoidHighways') });
    const r = rs[0];
    S.routes = [r]; S.activeId = r.id;
    S.nav.setRoute(r);
    S.disp.along = 0; vue.trajet(r); S.manKey = null;
    mapView.setRoutes([r], r.id);
    if (share.active) share.setRoute(r);
    completeRoute(r);
    showBanner('route', `Nouvel itinéraire · ${G.fmtDuration(r.duration)}`, 3000);
  } catch (e) {
    showBanner('alert', 'Recalcul impossible, nouvel essai bientôt', 3000);
  } finally { S.rerouting = false; }
}

function arrive() {
  S.arrived = true; ecranSeul(false);
  Voice.say('Vous êtes arrivé à destination', { priority: true, cle: 'arrivee' });
  if (!S.simulating) avertir.arrivee({ but: S.dest?.title });
  if (share.active) share.update({ coord: S.pos?.coord || S.dest.coord, heading: S.disp.heading, speed: 0, remaining: 0, remTime: 0, status: 'arrivé', force: true });
  if (share.active) setTimeout(() => share.stop('arrivé'), 1500);
  if (S.sim) { S.sim.stop(); }
  const el = document.createElement('div');
  el.className = 'arrive card';
  el.id = 'arriveCard';
  el.innerHTML = `<div class="flag">${icon('flag', 30)}</div><h3>Vous êtes arrivé</h3><p>${esc(S.dest?.title || '')} · ${G.fmtClock(new Date())}</p><button class="btn primary block" id="arrDone">Terminer</button>`;
  $('#drive').appendChild(el); fete(el.parentNode);
  $('#arrDone').onclick = endNav;
}

function endNav() {
  const arrivee = S.arrived;
  if (S.sim) S.sim.stop();
  if (S.simulating && !ESSAI && !DEMO) { S.pos = S.posAvant; if (S.pos) S.disp.coord = S.pos.coord.slice(); } // retour à la vraie position
  if (!S.simulating && (S.speed < 3 || performance.now() - S.fixPerf > 5000)) avertir.arrivee({ rue: S.rue });
  S.sim = null; S.simulating = false; S.nav = null; S.arrived = false; S.libre = null; S.manKey = null;
  vue.trajet(null); vue.circulation(false); vue.rue?.manoeuvre(null); arreteExemple();
  if (share.active) share.stop(arrivee ? 'arrivé' : 'terminé');
  Spotify.stopPolling();
  Voice.tais();
  releaseWakeLock();
  mapView.clearRoutes();
  setDestMarker(null);
  S.routes = []; S.dest = null; S.from = null; S.essai = false;
  closeSheet();
  show('explore'); renderExplore();
  S.follow = true;
  if (S.pos) { mapView.setCarPose(S.pos.coord, S.disp.heading, carPx(), null); flyToPos(); }
  if (!ESSAI) startGPS(false);
}

function onFix(fix) {
  const now = performance.now();
  const dt = S.fixPerf ? (now - S.fixPerf) / 1000 : 1;
  S.prevSpeed = S.speed;
  S.speed = fix.speed || 0;
  S.braking = dt > 0 && (S.prevSpeed - S.speed) / dt > 1.2 && S.speed > 0.5 || (S.speed < 0.3 && S.prevSpeed > 0.3);
  S.fixPerf = now;
  S.pos = fix;
  if (fix.real) { store.data.lastPos = fix.coord; avertir.suis(fix, infosTrajet); }
  amis.position(S.nav?.state?.onRoute ? { ...fix, coord: S.nav.state.snapped } : fix, { conduite: S.screen === 'drive', essai: !fix.real });
  if (store.get('alertesAmis')) amis.surveille(fix.coord, S.speed > 1 ? fix.heading : null);
  if (S.libre) { if (S.libre.c && S.speed > 0.8) S.libre.m += Math.min(200, G.dist(S.libre.c, fix.coord)); S.libre.c = fix.coord; if (share.active) share.update({ coord: fix.coord, heading: S.disp.heading, speed: S.speed }); }
  if (!S.disp.coord) { S.disp.coord = fix.coord.slice(); S.disp.heading = fix.heading || 0; }
  if (S.nav && !S.arrived) {
    const st = S.nav.update(fix);
    if (share.active) share.update({ coord: st.snapped, heading: S.disp.heading, speed: S.speed, remaining: st.remaining, remTime: st.remTime, eta: Date.now() + st.remTime * 1000 });
    checkReportsAhead(st);
    checkSpeeding(st);
  }
  checkRadars(S.nav && !S.arrived ? S.nav.state : null);
  if (!S.lastRadarWatch || G.dist(S.lastRadarWatch, fix.coord) > 8000) {
    S.lastRadarWatch = fix.coord;
    if (store.get('radarsEnabled')) radars.watch(fix.coord).catch(() => {});
    refreshRadarLayer();
  }
  if (!S.lastReportWatch || G.dist(S.lastReportWatch, fix.coord) > 2500) {
    S.lastReportWatch = fix.coord;
    if (store.get('reportsEnabled')) reports.watch(fix.coord).catch(() => {});
  }
  if (S.screen === 'explore') {
    const sp = $('#exSpeed');
    if (sp) sp.classList.toggle('hidden', S.speed < 2);
  }
}

function checkSpeeding(st) {
  if (!store.get('showLimits') || !st.limit) return;
  const kmh = S.speed * 3.6;
  if (kmh > st.limit + store.get('limitTolerance') && Date.now() - S.lastOverWarn > 60000) {
    S.lastOverWarn = Date.now();
    Voice.say(`Attention, limitation à ${st.limit}`, { cle: 'vite' });
  }
}

// ---------------------------------------------------------------- Radars
const radars = new Radars();
radars.on(() => refreshRadarLayer());
function refreshRadarLayer() {
  const c = S.pos?.coord || store.get('lastPos');
  if (!mapView || !c) return;
  mapView.setRadars(store.get('radarsEnabled') && !store.get('radarZone') ? radars.geojson(c, 40000) : null);
  reperesRue();
}

// Panneaux flottants dans la rue : signalements et radars à moins d'un kilomètre
function reperesRue() {
  const c = S.pos?.coord; if (!vue.rue || !c) return;
  const l = reports.list().filter((r) => REPORT_TYPES[r.type] && G.dist(r.c, c) < 1000).map((r) => ({ id: r.id, c: r.c, texte: REPORT_TYPES[r.type].label, couleur: REPORT_TYPES[r.type].color }));
  if (store.get('radarsEnabled') && !store.get('radarZone')) for (const f of radars.geojson(c, 1000).features) l.push({ id: 'r' + f.geometry.coordinates.join(), c: f.geometry.coordinates, texte: f.properties.max ? `Radar ${f.properties.max}` : 'Radar', couleur: '#a855f7' });
  vue.rue.metsReperes(l);
}

function checkRadars(st) {
  if (!store.get('radarsEnabled') || !S.pos) { setRadar(null); return; }
  const pos = S.pos.coord;
  const onRoute = st && st.onRoute && S.nav;
  if (onRoute && params.get('radardemo') && !S.demoRadar) {
    S.demoRadar = true;
    const p = G.pointAlong(S.nav.route.coords, S.nav.route.cum, st.along + 420).p;
    const lim = parseInt(params.get('radardemo'), 10); radars.add([p[0], p[1], lim > 1 ? lim : 50, -1]); refreshRadarLayer();
  }
  let list = onRoute ? radars.onRoute(S.nav.route, st.along, pos, 2500)
    : S.speed > 3 && S.pos.heading != null ? radars.inCone(pos, S.pos.heading, 1500) : [];
  if (onRoute && store.get('reportsEnabled')) for (const r of reports.ahead(S.nav.route, st.along, 2500)) if (r.type === 'radar') list.push({ id: 'c' + r.id, c: r.c, max: 0, ahead: r.ahead, community: true });
  list = list.sort((a, b) => a.ahead - b.ahead);
  const alertDist = Math.max(400, S.speed * 15);
  const r = list.find((x) => x.ahead > -15 && x.ahead <= alertDist + 150);
  if (!r) { setRadar(null); return; }
  const max = r.max || (st && st.limit) || 0;
  const prev = S.radar && S.radar.id === r.id ? S.radar : null;
  S.radar = { id: r.id, c: r.c, max, community: !!r.community, alongAt: onRoute ? st.along + r.ahead : null, start: prev ? prev.start : Math.max(r.ahead, 1), urgent: prev?.urgent };
  if (!S.radarAlerted.has(r.id) && r.ahead <= alertDist) {
    S.radarAlerted.add(r.id);
    beep();
    const what = store.get('radarZone') ? 'Zone de danger' : r.community ? 'Radar signalé' : 'Radar';
    Voice.say(`${what} dans ${G.spokenDistance(Math.round(r.ahead / 10) * 10)}${max ? `, limité à ${max}` : ''}`, { priority: true, cle: store.get('radarZone') ? 'danger' : 'radar' });
  }
  renderRadarCard();
}

function setRadar(v) {
  if (!v && S.radar) { S.radar = null; renderRadarCard(); }
}

function renderRadarCard() {
  let c = $('#radarCard');
  if (!S.radar || S.screen !== 'drive' && S.screen !== 'explore') { if (c) { c.classList.add('out'); setTimeout(() => c.classList.contains('out') && c.remove(), 320); } return; }
  const host = S.screen === 'drive' ? $('#drive') : $('#explore');
  if (!host) return;
  if (!c || c.parentElement !== host) {
    c?.remove();
    c = document.createElement('div'); c.id = 'radarCard'; c.className = 'radarcard card out';
    c.innerHTML = `<div class="rc-ic">${icon('camera', 24)}</div><div class="rc-main"><div class="rc-t" id="rcT"></div><div class="rc-d num" id="rcD"></div></div><div class="limit num rc-lim" id="rcL"></div><i class="rc-bar"><b id="rcBar"></b></i>`;
    host.appendChild(c);
    requestAnimationFrame(() => c.classList.remove('out'));
    lastHud.rcD = lastHud.rcT = lastHud.rcL = null;
  }
  c.classList.remove('out');
  const mc = S.screen === 'drive' && $('#mcard');
  if (mc) {
    const land = document.body.classList.contains('land');
    const then = $('#mThen');
    const below = land && then && !then.classList.contains('hidden') ? then.offsetHeight + 10 : 0;
    c.style.top = (mc.offsetTop + mc.offsetHeight + 10 + below) + 'px';
    c.classList.toggle('lcol', land);
    if (land) { c.style.left = mc.offsetLeft + 'px'; c.style.width = mc.offsetWidth + 'px'; } else { c.style.left = ''; c.style.width = ''; }
  }
  setText('rcT', store.get('radarZone') ? 'Zone de danger' : S.radar.community ? 'Radar signalé' : 'Radar fixe');
  setText('rcL', S.radar.max ? String(S.radar.max) : '');
  $('#rcL').classList.toggle('hidden', !S.radar.max);
}

// Appelé à chaque image : compte à rebours fluide (interpolé entre deux points GPS).
function tickRadar() {
  const r = S.radar;
  if (!r) return;
  const c = $('#radarCard'); if (!c) return;
  let d = r.alongAt != null && S.disp.along != null && S.screen === 'drive' ? r.alongAt - S.disp.along : G.dist(S.disp.coord || S.pos.coord, r.c);
  d = Math.max(0, d);
  const label = d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1).replace('.', ',')} km`;
  setText('rcD', label);
  const bar = $('#rcBar'); if (bar) bar.style.transform = `scaleX(${G.clamp(d / r.start, 0, 1).toFixed(3)})`;
  const over = r.max && S.dispSpeed * 3.6 > r.max + store.get('limitTolerance');
  c.classList.toggle('over', !!over);
  if (over && d < 250 && !r.urgent) { r.urgent = true; beep(true); }
}

function checkReportsAhead(st) {
  if (!store.get('reportsEnabled')) return;
  const ahead = reports.ahead(S.nav.route, st.along, 900);
  const r = ahead[0];
  if (r && !S.alertedReports.has(r.id) && r.ahead < 700) {
    S.alertedReports.add(r.id);
    const t = REPORT_TYPES[r.type];
    Voice.say(`${t.label} signalé à ${G.spokenDistance(r.ahead)}`, { cle: 'danger' });
    showBanner(r.type, `${t.label} signalé · ${G.fmtDistance(r.ahead)}`, 6000);
  }
}

let bannerTimer;
function showBanner(kind, text, ms = 0) {
  if (S.screen !== 'drive') { toast(text, ms || 3000); return; }
  let b = $('#banner');
  if (!b) { b = document.createElement('div'); b.id = 'banner'; b.className = 'banner card'; $('#drive').appendChild(b); }
  const rt = REPORT_TYPES[kind];
  b.className = 'banner card' + (rt || kind === 'alert' ? ' alert' : '');
  b.innerHTML = `<span class="bi" style="background:${rt ? rt.color : kind === 'alert' ? '#ff9f0a' : '#0fb7c9'}">${icon(rt ? rt.icon : kind === 'alert' ? 'alert' : kind === 'ami' ? 'users' : 'route', 20)}</span><span>${esc(text)}</span>`;
  b.classList.remove('hidden'); placeBanner(b);
  clearTimeout(bannerTimer);
  if (ms) bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
}

// Le bandeau se glisse sous la manœuvre (téléphone droit) ou entre les deux cartes (couché) : il ne couvre jamais la voiture
function placeBanner(b) {
  const m = $('#mcard')?.getBoundingClientRect(), r = $('#tripCard')?.getBoundingClientRect(), W = $('#drive').clientWidth;
  if (!m?.width) { b.style.cssText = ''; return; }
  const droit = document.body.classList.contains('port'), g = droit ? 12 : m.right + 12, d = droit ? 12 : (r?.width && r.top < m.bottom ? W - r.left : 0) + 12;
  b.style.cssText = `left:${g}px;right:${d}px;bottom:auto;top:${droit ? m.bottom + 10 : m.top}px;transform:none;max-width:none;justify-content:center`;
}

// ---------------------------------------------------------------- HUD de conduite
function renderDrive() {
  if (S.screen !== 'drive') return;
  const arrived = $('#arriveCard');
  $('#drive').innerHTML = `
    <div class="topbar">
      <div class="logo">${LOGO}AZZ DRIVE</div>
      <nav class="tabs card" aria-label="Onglets">
        <button class="tab ${S.tab === 'nav' ? 'on' : ''}" data-tab="nav">${icon('nav', 18)}Navigation</button>
        <button class="tab ${S.tab === 'music' ? 'on' : ''}" data-tab="music">${icon('music', 18)}Musique</button>
        <button class="tab ${S.tab === 'trip' ? 'on' : ''}" data-tab="trip">${icon('users', 18)}Amis</button>
      </nav>
      <div class="tb-right"><button id="dSeul" aria-label="Écran seul, sans les boutons">${icon('plein', 22)}</button><button id="dMute" aria-label="Voix">${icon(store.get('voice') ? 'volume' : 'mute', 24)}</button><span class="clock num" id="dClock">${G.fmtClock(new Date())}</span></div>
    </div>
    <div class="mcard card" id="mcard">
      <div class="m-row">
        <div class="m-arrow" id="mArrow"></div>
        <div class="m-text"><div class="m-dist num" id="mDist">–</div><div class="m-title" id="mTitle"></div><div class="m-street" id="mStreet"></div></div>
      </div>
      <div class="m-stats num">
        <div>${icon('clock', 20)}<span id="mTime">–</span></div>
        <div>${icon('flag', 20)}<span id="mRem">–</span></div>
        <div class="eta" ${S.nav ? '' : 'hidden'}><span id="mEta">–</span></div>
      </div>
      <div class="m-progress"><i id="mProg"></i></div>
      ${S.nav && S.simulating ? '<div class="m-sim">Simulation · toucher pour avancer jusqu\'ici</div>' : ''}
    </div>
    <div class="m-then card hidden" id="mThen"></div>
    <button class="mini" id="dMini" aria-label="Agrandir la carte"></button>
    <div class="ruenom" id="dRue" hidden></div>
    <a class="ruecredit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>
    <div class="rcol">
      <div class="spcard card" id="spCard"></div>
      <button class="tripcard card" id="tripCard"></button>
    </div>
    <button class="roundbtn lg reportfab" id="dReport2" aria-label="Signaler">${icon('alert', 26)}</button>
    <div class="bottom">
      <div class="b-left">
        <button class="roundbtn lg" id="dCam" aria-label="Caméra"></button>
        <button class="roundbtn lg reportbtn" id="dReport" aria-label="Signaler">${icon('alert', 26)}</button>
      </div>
      <div class="speedpill card" id="speedPill">
        <div class="sp-speed"><b class="num" id="dSpeed">0</b><span>km/h</span></div>
        <div class="vsep" id="limSep"></div>
        <div class="limit num" id="dLimit">50</div>
      </div>
      <button class="stopbtn" id="dStop" aria-label="${S.nav ? 'Arrêter la navigation' : 'Terminer'}"><i></i><span>${S.nav ? 'Arrêter la navigation' : 'Terminer'}</span></button>
    </div>
    <button class="voile" id="dVoile" aria-label="Remettre les boutons"></button>`;
  if (arrived) $('#drive').appendChild(arrived);
  $('#dSeul').onclick = () => ecranSeul(true);
  $('#dVoile').onclick = () => ecranSeul(false);
  $$('.tab').forEach((b) => b.onclick = () => selectTab(b.dataset.tab));
  $('#dMute').onclick = () => { store.set('voice', !store.get('voice')); Voice.setEnabled(store.get('voice')); $('#dMute').innerHTML = icon(store.get('voice') ? 'volume' : 'mute', 24); toast(store.get('voice') ? 'Guidage vocal activé' : 'Guidage vocal coupé'); };
  $('#dStop').onclick = () => confirmStop();
  $('#dReport').onclick = openReport;
  $('#dReport2').onclick = openReport;
  $('#dCam').onclick = cameraButton;
  $('#tripCard').onclick = () => selectTab('trip');
  $('#dMini').onclick = () => { vue.prends('carte'); S.follow = true; toast('Carte en 3D. Le bouton en bas à gauche revient à la rue.', 3500); };
  if (S.nav && S.simulating) { const c = $('#mcard'); c.setAttribute('role', 'button'); c.tabIndex = 0; c.onclick = avanceSimulation; }
  if (!S.nav) { const c = $('#mcard'); c.classList.add('libre'); c.setAttribute('role', 'button'); c.tabIndex = 0; c.onclick = () => openSearch('go'); }
  montreRue(S.rue);
  rendCarteMusique();
  renderTripCard();
  updateCamButton();
  updateHUD(true);
}

// Simulation : aller juste avant la prochaine manœuvre, sans regarder toute la ligne droite
function avanceSimulation() {
  const st = S.nav?.state; if (!S.sim || !st || S.arrived) return;
  const a = Math.min(S.nav.route.length - 60, st.maneuver.along - 170); if (a < S.sim.along + 60) return toast('Vous y êtes presque');
  if (a - S.sim.along > 400) vue.patiente(); S.nav.saute(a); S.sim.along = a; S.disp.along = a;
}

// Écran seul : la route, sans bouton ni panneau. La voix, les alertes et le suivi continuent ; toucher l'écran remet tout.
function ecranSeul(oui) {
  if (document.body.classList.contains('seul') === oui) return;
  document.body.classList.toggle('seul', oui);
  if (oui) { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); toast('Touchez l\'écran pour retrouver les boutons', 3000); }
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (vue.rue) vue.rue.taille();
}
addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) ecranSeul(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') ecranSeul(false); });

// Nom de la rue où l'on roule (donné par le plan)
function montreRue(n) {
  S.rue = n || ''; const el = $('#dRue'); if (el) { el.hidden = !n; el.textContent = n || ''; }
  if (S.screen === 'drive' && !S.nav) setText('mTitle', n || 'Prêt à rouler');
}

function confirmStop() {
  if (S.arrived || !S.nav) return endNav();
  openSheet('Arrêter la navigation ?', `<p class="note" style="font-size:15px">Le guidage s'arrête${share.active ? ' et vos proches ne verront plus votre position' : ''}.</p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px"><button class="btn secondary" id="cNo">Continuer</button><button class="btn danger" id="cYes">Arrêter</button></div>`, (el) => {
    $('#cNo', el).onclick = closeSheet;
    $('#cYes', el).onclick = endNav;
  });
}

function selectTab(t) {
  S.tab = t;
  $$('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  if (t === 'music') openMusique(retourOnglet);
  else if (t === 'trip') openCercle(share.active && !amis.liste.length ? 'suivi' : 'amis');
  else closeSheet();
}

const rienApres = () => {};
function retourOnglet() { if (S.tab === 'nav') return; S.tab = 'nav'; $$('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'nav')); }

function cameraButton() {
  if (!S.follow && !vue.dansLaRue) { S.follow = true; updateCamButton(); return; }
  vue.prends(vue.suite); S.follow = true;
  toast(VUES[vue.choix]);
}
vue.surChoix = () => {
  if (S.screen !== 'drive') return;
  if (vue.choix === 'ensemble' && S.nav) {
    const r = S.nav.route, along = S.nav.state ? S.nav.state.along : 0;
    const rest = r.coords.filter((_, i) => r.cum[i] >= along - 50);
    const land = document.body.classList.contains('land');
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); map.fitBounds(G.bbox(rest.length > 1 ? rest : r.coords), { padding: land ? { left: Math.min(420, innerWidth * 0.36), right: Math.min(400, innerWidth * 0.33), top: 80, bottom: 90 } : { top: 230, bottom: 200, left: 40, right: 40 }, pitch: 30, bearing: 0, duration: 900, maxZoom: 17 });
  }
  camZoom = 17.6;
  updateCamButton();
};

function updateCamButton() {
  const b = $('#dCam');
  if (!b) return;
  const libre = !S.follow && !vue.dansLaRue;
  b.innerHTML = libre ? icon('locate', 26) : vue.icone(26);
  b.setAttribute('aria-label', libre ? 'Recentrer' : `${VUES[vue.choix]}. Changer de vue`);
  b.style.color = libre ? 'var(--cyan)' : '';
}

let lastHud = {};
function setText(id, v) { if (lastHud[id] !== v) { lastHud[id] = v; const el = document.getElementById(id); if (el) el.textContent = v; } }
function setHTML(id, v) { if (lastHud[id] !== v) { lastHud[id] = v; const el = document.getElementById(id); if (el) el.innerHTML = v; } }

function updateHUD(force) {
  if (S.screen !== 'drive') return;
  if (force) lastHud = {};
  const st = S.nav && S.nav.state;
  setText('dClock', G.fmtClock(new Date()));
  const kmh = Math.round(S.dispSpeed * 3.6);
  updateGpsBadge();
  if (!S.nav) {
    const l = S.libre || { t: Date.now(), m: 0 };
    setHTML('mArrow', icon('search', 34)); setText('mDist', 'Où allez-vous ?'); setText('mTitle', S.rue || 'Prêt à rouler'); setText('mStreet', '');
    setText('mTime', G.fmtDuration((Date.now() - l.t) / 1000)); setText('mRem', G.fmtDistance(l.m));
    toggleLimit(S.radar?.max && !S.radar.community ? S.radar.max : 0, kmh);
    return;
  }
  if (!st) {
    const m0 = S.nav?.route.maneuvers[1] || S.nav?.route.maneuvers[0];
    if (m0) {
      setHTML('mArrow', maneuverIcon(m0.kind, 72));
      const d = G.fmtDistanceParts(m0.along);
      setHTML('mDist', `${d.value}<small>${d.unit}</small>`);
      setText('mTitle', maneuverTitle(m0));
      setText('mStreet', maneuverStreet(m0));
      setText('mTime', G.fmtDuration(S.nav.route.duration));
      setText('mRem', G.fmtDistance(S.nav.route.length));
      setText('mEta', G.fmtClock(new Date(Date.now() + S.nav.route.duration * 1000)));
    }
    toggleLimit(0, kmh);
    return;
  }
  const m = st.maneuver;
  setHTML('mArrow', maneuverIcon(m.kind, 72));
  const d = G.fmtDistanceParts(st.toNext);
  setHTML('mDist', `${d.value}<small>${d.unit}</small>`);
  setText('mTitle', maneuverTitle(m));
  setText('mStreet', maneuverStreet(m));
  setText('mTime', G.fmtDuration(st.remTime));
  setText('mRem', G.fmtDistance(st.remaining));
  setText('mEta', G.fmtClock(new Date(Date.now() + st.remTime * 1000)));
  const prog = $('#mProg'); if (prog) prog.style.width = (st.progress * 100).toFixed(1) + '%';
  const then = $('#mThen');
  if (then) {
    if (st.after && st.toNext < 600 && st.after.kind !== 'straight') {
      then.classList.remove('hidden');
      setHTML('mThen', `Puis ${maneuverIcon(st.after.kind, 26)}`);
      const mc = $('#mcard');
      then.style.top = (mc.offsetTop + mc.offsetHeight + 8) + 'px';
    } else then.classList.add('hidden');
  }
  toggleLimit(store.get('showLimits') ? (S.radar?.max && !S.radar.community ? S.radar.max : st.limit) : 0, kmh);
  mapView.setProgress(st.progress);
  updateManeuverArrow(st);
}

// Flèche peinte sur la route pour la prochaine manœuvre (comme les GPS haut de gamme)
function sliceAlong(r, a, b) {
  a = Math.max(0, a); b = Math.min(r.length, b);
  const out = [G.pointAlong(r.coords, r.cum, a).p];
  for (let i = 0; i < r.coords.length; i++) if (r.cum[i] > a && r.cum[i] < b) out.push(r.coords[i]);
  out.push(G.pointAlong(r.coords, r.cum, b).p);
  return out;
}
function updateManeuverArrow(st) {
  const m = st.maneuver;
  const show = m && st.toNext < 450 && !/straight|arrive|depart|continue/.test(m.kind || '');
  const key = show ? m.along : -1;
  if (S.manKey === key) return;
  S.manKey = key;
  mapView.setManeuver(show ? sliceAlong(S.nav.route, m.along - 32, m.along + 20) : null);
  const r = S.nav.route; vue.rue?.manoeuvre(show ? { coord: G.pointAlong(r.coords, r.cum, m.along).p, avant: G.headingAhead(r.coords, r.cum, Math.max(0, m.along - 18), 12), apres: G.headingAhead(r.coords, r.cum, Math.min(r.length - 1, m.along + 6), 14) } : null);
}

// Qualité du signal : prévient si le GPS est imprécis ou perdu (tunnel) — la position est alors estimée.
function updateGpsBadge() {
  let b = $('#gpsBadge');
  if (!b) { b = document.createElement('div'); b.id = 'gpsBadge'; b.className = 'gps-badge card hidden'; $('#drive').appendChild(b); }
  let txt = '';
  if (!S.simulating && S.pos && S.pos.real) {
    const age = (performance.now() - S.fixPerf) / 1000;
    if (age > 5 && S.speed > 1.5) txt = 'Signal GPS perdu · position estimée';
    else if ((S.pos.rawAccuracy || 0) > 50) txt = 'GPS imprécis';
  }
  b.classList.toggle('hidden', !txt);
  if (txt && b.textContent !== txt) b.innerHTML = `<span class="pill-dot" style="background:var(--orange);box-shadow:none"></span>${txt}`;
}

function tableau(limite, kmh) {
  const st = S.nav && S.nav.state, m = S.nav && (st?.maneuver || S.nav.route.maneuvers[1] || S.nav.route.maneuvers[0]), d = m && G.fmtDistanceParts(st ? st.toNext : m.along);
  return { limite: limite || 0, trop: !!limite && kmh > limite + store.get('limitTolerance'), sens: m ? m.kind : '', dist: d ? `${d.value} ${d.unit}` : '', titre: m ? maneuverTitle(m) : '', rue: m ? maneuverStreet(m) : S.rue || '' };
}
function toggleLimit(limit, kmh) {
  S.bord = tableau(limit, kmh); // les écrans de la vue au volant montrent la même chose
  const lim = $('#dLimit'), sep = $('#limSep'), pill = $('#speedPill');
  if (!lim) return;
  const has = !!limit;
  lim.classList.toggle('hidden', !has); sep.classList.toggle('hidden', !has);
  if (has && lastHud.dLimit !== String(limit)) { setText('dLimit', String(limit)); lim.classList.remove('pop'); void lim.offsetWidth; lim.classList.add('pop'); }
  pill.classList.toggle('over', has && kmh > limit + store.get('limitTolerance'));
}

// ---------------------------------------------------------------- Partage avec les proches
function renderTripCard() {
  const el = $('#tripCard');
  if (!el) return;
  const enLigne = amis.proches(null).filter((a) => a.etat);
  el.classList.toggle('vide', !share.active && !enLigne.length);
  if (!share.active) {
    el.innerHTML = `<div class="tc-main"><div class="tc-title">${icon('users', 22)}<span class="t">Amis et proches</span></div><div class="tc-sub">${enLigne.length ? `${enLigne.length} ami${enLigne.length > 1 ? 's' : ''} en ligne` : 'Voyez vos amis sur la route'}</div>${enLigne.length ? `<div class="avatars">${enLigne.slice(0, 5).map((a) => avatar({ name: a.nom, couleur: a.couleur })).join('')}</div>` : ''}</div>${icon('chevron', 22)}`;
    return;
  }
  const vs = share.activeViewers();
  const sub = vs.length ? `${vs.length} personne${vs.length > 1 ? 's' : ''} sui${vs.length > 1 ? 'vent' : 't'} ce trajet` : 'Lien prêt · en attente de vos proches';
  el.innerHTML = `<div class="tc-main"><div class="tc-title">${icon('users', 22)}<span class="t">Trajet partagé</span><span class="pill-dot"></span></div><div class="tc-sub">${sub}</div>${vs.length ? `<div class="avatars">${vs.slice(0, 5).map(avatar).join('')}</div>` : ''}</div>${icon('chevron', 22)}`;
}

share.on((ev) => {
  renderTripCard();
  if (ev.type === 'viewers' && ev.isNew) toast(`${ev.viewer.name || 'Un proche'} suit votre trajet`);
  if (ev.type === 'reaction') { toast(`${ev.reaction.name || 'Un proche'} : ${ev.reaction.text}`, 4500); Voice.say(`Message de ${ev.reaction.name || 'un proche'} : ${ev.reaction.text}`); }
});
setInterval(renderTripCard, 15000);

async function startShare() {
  try {
    const r = S.nav ? S.nav.route : null;
    const car = store.get('car');
    await share.start({ name: store.get('name') || 'Un proche', dest: S.dest, car: { model: car.model, vid: car.vid || '', color: car.color, plate: car.plate }, route: r });
    if (S.pos && S.nav?.state) share.update({ coord: S.nav.state.snapped, heading: S.disp.heading, speed: S.speed, remaining: S.nav.state.remaining, remTime: S.nav.state.remTime, eta: Date.now() + S.nav.state.remTime * 1000, force: true });
    return true;
  } catch (e) { toast('Partage indisponible : ' + e.message, 4000); return false; }
}

function shareText() {
  const n = store.get('name');
  const dest = S.dest ? ` vers ${S.dest.title}` : '';
  const eta = S.nav?.state ? ` Arrivée prévue à ${G.fmtClock(new Date(Date.now() + S.nav.state.remTime * 1000))}.` : '';
  return `${n ? n + ' est' : 'Je suis'} en route${dest}.${eta} Suivez le trajet en direct : ${share.link}`;
}

brancheCercle({
  share, position: () => S.pos?.coord || null, enRoute: () => S.screen === 'drive', demarreSuivi: startShare,
  texteSuivi: () => (share.active ? shareText() : `${store.get('name') || 'Je'} ${store.get('name') ? 'est' : 'suis'} en route.`),
  vaVers: (l) => { if (S.screen === 'drive') endNav(); goPreview(l); },
  apresFermeture: () => { retourOnglet(); if (S.screen === 'preview') renderPreview(!S.routes.length); if (S.screen === 'explore') renderExplore(); },
});
amis.sur((e) => {
  if (e.type === 'demande') { toast(`${e.nom} veut rouler avec vous`, 4500); if (S.screen === 'explore' && !$('#sheet')) renderExplore(); }
  if (e.type === 'nouveau') toast(`${e.nom} et vous roulez maintenant ensemble`, 4500);
  if (e.type === 'salut') { showBanner('ami', `${e.nom} vous fait un appel de phares`, 5000); Voice.say(`Appel de phares de ${e.nom}`); }
  if (e.type === 'pres') { showBanner('ami', `${e.nom} est à ${G.fmtDistance(e.d)}${e.ou ? ', ' + e.ou : ''}`, 7000); Voice.say(`${e.nom} est à ${G.spokenDistance(e.d)}${e.ou ? ', ' + e.ou : ''}`, { cle: 'ami' }); }
  if (e.type === 'croise') { showBanner('ami', `Vous venez de croiser ${e.nom}`, 7000); Voice.say(`Vous venez de croiser ${e.nom}`, { cle: 'croise' }); }
  if (e.type === 'positions' || e.type === 'liste') renderTripCard();
});
avertir.sur((e) => { if (e.ok.length) toast(`${e.type === 'depart' ? 'Départ annoncé' : 'Arrivée annoncée'} à ${e.ok.join(', ')}`, 3500); else if (e.attente.length) toast('Pas de réseau : l\'avis partira dès que possible', 4000); else if (e.absents.length) toast(`${e.absents.join(', ')} : téléphone pas encore relié, personne n'est prévenu`, 4500); });

// ---------------------------------------------------------------- Signalements
function openReport() {
  const types = Object.entries(REPORT_TYPES);
  openSheet('Signaler', `<div class="rep-grid">${types.map(([k, t]) => `<button class="rep" data-r="${k}"><span class="ri" style="background:${t.color}">${icon(t.icon, 28)}</span>${t.label}</button>`).join('')}</div>
    <p class="note">Votre signalement est visible par les autres conducteurs AZZ DRIVE à proximité pendant ${'quelques'} minutes à quelques heures selon le type.</p>`, (el) => {
    $$('[data-r]', el).forEach((b) => b.onclick = async () => {
      const c = S.disp.coord || S.pos?.coord;
      if (!c) { toast('Position inconnue'); return; }
      closeSheet();
      try {
        await reports.add(b.dataset.r, c, S.disp.heading);
        toast(`Merci, ${REPORT_TYPES[b.dataset.r].label.toLowerCase()} signalé`);
      } catch { toast('Signalement non envoyé (hors ligne)'); }
    });
  });
}

reports.on((list) => {
  const seen = new Set();
  for (const r of list) {
    seen.add(r.id);
    if (markers.reports.has(r.id)) continue;
    const t = REPORT_TYPES[r.type];
    if (!t) continue;
    const el = document.createElement('button');
    el.className = 'rmk';
    el.style.background = t.color;
    el.innerHTML = icon(t.icon, 20);
    el.setAttribute('aria-label', t.label);
    el.onclick = (e) => { e.stopPropagation(); reportPopup(r); };
    markers.reports.set(r.id, new maplibregl.Marker({ element: el }).setLngLat(r.c).addTo(map));
  }
  for (const [id, m] of markers.reports) if (!seen.has(id)) { m.remove(); markers.reports.delete(id); }
  reperesRue();
});

function reportPopup(r) {
  const t = REPORT_TYPES[r.type];
  const mins = Math.max(1, Math.round((Date.now() - r.t) / 60000));
  openSheet(t.label, `<p class="note" style="font-size:15px;margin-top:0">Signalé il y a ${mins} min.</p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="btn secondary" id="rpYes">Toujours là</button><button class="btn danger" id="rpNo">Plus là</button></div>`, (el) => {
    $('#rpYes', el).onclick = () => { closeSheet(); toast('Merci'); };
    $('#rpNo', el).onclick = () => { reports.remove(r.id); closeSheet(); toast('Signalement retiré'); };
  });
}

// ---------------------------------------------------------------- Sélecteur marque / modèle
const carTitle = (car) => vehicleLabel(car) || MODELS[car.model]?.name || '';
function vehiclePicker(car, onPick) {
  let brand = (car.vid && VEHICLES[car.vid]?.brand) || '';
  const html = `<div class="vpick">
    <div class="vp-search">${icon('search', 18)}<input class="field" id="vpQ" placeholder="Rechercher : Clio, Tesla, BMW X5…" autocomplete="off"></div>
    <div class="vp-brands" id="vpBrands">${['', ...BRANDS].map((b) => `<button class="chip ${b === brand ? 'on' : ''}" data-b="${esc(b)}">${b ? esc(b) : 'Générique'}</button>`).join('')}</div>
    <div class="models vp-list" id="vpList"></div></div>`;
  const bind = (el) => {
    const list = $('#vpList', el);
    const item = (id, v) => `<button class="model ${car.vid === id ? 'on' : ''}" data-v="${id}"><b>${esc(v.name)}</b><span>${esc(TYPE_LABEL[v.base] || '')}${v.ev ? ' · électrique' : ''} · ${v.L.toFixed(2).replace('.', ',')} m</span></button>`;
    const generic = () => Object.entries(MODELS).map(([k, m]) => `<button class="model ${!car.vid && car.model === k ? 'on' : ''}" data-g="${k}"><b>${m.name}</b><span>${m.desc}</span></button>`).join('');
    const draw = (q) => {
      if (q) {
        const r = searchVehicles(q);
        list.innerHTML = r.length ? r.map((v) => item(Object.keys(VEHICLES).find((k) => VEHICLES[k] === v), { ...v, name: `${v.brand} ${v.name}` })).join('') : '<p class="note">Aucun modèle trouvé. Choisissez une silhouette générique.</p>';
      } else if (!brand) list.innerHTML = generic();
      else list.innerHTML = Object.entries(VEHICLES).filter(([, v]) => v.brand === brand).map(([k, v]) => item(k, v)).join('');
      $$('[data-v]', list).forEach((b) => b.onclick = () => { const v = VEHICLES[b.dataset.v]; car.vid = b.dataset.v; car.model = v.base; mark(b); onPick(); });
      $$('[data-g]', list).forEach((b) => b.onclick = () => { car.vid = ''; car.model = b.dataset.g; mark(b); onPick(); });
    };
    const mark = (b) => $$('.model', list).forEach((x) => x.classList.toggle('on', x === b));
    $$('[data-b]', el).forEach((b) => b.onclick = () => { brand = b.dataset.b; $('#vpQ', el).value = ''; $$('[data-b]', el).forEach((x) => x.classList.toggle('on', x === b)); draw(''); });
    $('#vpQ', el).oninput = (e) => draw(e.target.value.trim());
    draw('');
    const on = $('#vpBrands .on', el); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  };
  return { html, bind };
}

// ---------------------------------------------------------------- Garage (véhicule 3D)
function openGarage() {
  const car = { ...store.get('car') };
  const vp = vehiclePicker(car, () => { garage?.setCar(car); $('#gModel')?.replaceChildren(carTitle(car)); });
  openSheet('Ma voiture', `
    <div class="garage-view"><canvas id="gCanvas" aria-label="Aperçu 3D du véhicule"></canvas><div class="gv-name" id="gName">${esc(car.nick)}</div><div class="gv-model" id="gModel">${esc(carTitle(car))}</div><div class="gv-hint">Glissez pour tourner</div></div>
    <div class="group-t" style="margin-top:4px">Marque et modèle</div>
    ${vp.html}
    <div class="group-t">Couleur</div>
    <div class="colors">${COLORS.map((c) => `<button class="sw ${car.color.toLowerCase() === c.hex ? 'on' : ''}" data-c="${c.hex}" style="background:${c.hex}" aria-label="${c.name}"></button>`).join('')}<label class="sw custom" aria-label="Couleur personnalisée"><input type="color" id="gColor" value="${esc(car.color)}"></label></div>
    <div class="group-t">Personnalisation</div>
    <div class="group" style="padding:14px;display:grid;gap:10px">
      <input class="field" id="gNick" maxlength="24" placeholder="Nom de la voiture" value="${esc(car.nick)}">
      <input class="field" id="gPlate" maxlength="10" placeholder="Plaque (ex. 1-ABC-234)" value="${esc(car.plate)}" style="text-transform:uppercase">
    </div>
    <button class="btn primary block" id="gSave">${icon('check', 20)}Enregistrer</button>`, (el) => {
    const canvas = $('#gCanvas', el);
    if (garage) garage.destroy();
    garage = new Garage(canvas);
    garage.setCar(car);
    garage.start();
    const refresh = () => garage.setCar(car);
    vp.bind(el);
    $$('[data-c]', el).forEach((b) => b.onclick = () => { car.color = b.dataset.c; $$('.sw', el).forEach((x) => x.classList.toggle('on', x === b)); refresh(); });
    $('#gColor', el).oninput = (e) => { car.color = e.target.value; $$('.sw', el).forEach((x) => x.classList.remove('on')); e.target.parentElement.classList.add('on'); refresh(); };
    $('#gNick', el).oninput = (e) => { car.nick = e.target.value; $('#gName', el).textContent = car.nick; };
    let pt;
    $('#gPlate', el).oninput = (e) => { car.plate = e.target.value.toUpperCase(); clearTimeout(pt); pt = setTimeout(refresh, 300); };
    $('#gSave', el).onclick = () => {
      store.set('car', { ...car, nick: car.nick.trim() || 'Ma voiture', plate: (car.plate || 'AZZ-DRIVE').trim() });
      mapView.setCar(store.get('car')); vue.voiture(store.get('car'));
      closeSheet();
      toast('Voiture enregistrée');
      if (S.screen === 'explore') renderExplore();
    };
    setTimeout(() => garage.resize(), 50);
  }, () => { if (garage) { garage.destroy(); garage = null; } });
}

// ---------------------------------------------------------------- Réglages
function openSettings() {
  openSheet('Réglages', '<div id="setSheet"></div>', renderSettings);
}

function renderSettings() {
  const el = $('#setSheet');
  if (!el) return;
  const sp = Spotify.state;
  el.innerHTML = `
    ${ligneInstaller()}
    <div class="group-t">Profil</div>
    <div class="group"><div style="padding:14px"><input class="field" id="stName" maxlength="24" placeholder="Votre prénom (vu par vos proches)" aria-label="Votre prénom" value="${esc(store.get('name'))}"></div>
      ${compte.pret && !ESSAI ? `<button class="row" id="stCompte"><span class="rl"><b>${compte.actif ? 'Mon compte' : 'Créer un compte gratuit'}</b><span>${compte.actif ? `${esc(compte.etat.pseudo)}, compte gratuit` : 'Pour vos amis, vos proches et vos autres appareils'}</span></span>${icon('chevron', 20)}</button>` : ''}</div>
    <button class="row group" id="stGarage" style="margin-bottom:14px">${icon('car', 22)}<span class="rl"><b>${esc(store.get('car').nick)}</b><span>${esc(carTitle(store.get('car')))} · ${esc(store.get('car').plate)}</span></span>${icon('chevron', 20)}</button>
    <div class="group-t">Carte</div>
    <div class="group" style="padding:12px">${seg('stStyle', [['auto', 'Auto', 'auto'], ['nuit', 'Nuit', 'moon'], ['jour', 'Jour', 'sun'], ['satellite', 'Satellite', 'globe']], store.get('mapStyle'))}</div>
    <div class="group-t">Navigation</div>
    <div class="group">
      ${sw('stVoice', store.get('voice'), 'Guidage vocal', 'Annonces en français')}
      <button class="row" id="stVoix"><span class="rl"><b>Voix</b><span>${esc(Voice.choix.nom)} · ${VOIX.length} voix au choix, ou la vôtre</span></span>${icon('chevron', 20)}</button>
      ${sw('stLimits', store.get('showLimits'), 'Limitations de vitesse', 'Panneau et alerte en cas de dépassement')}
      <div class="row"><span class="rl"><b>Alerte au-delà de</b></span>${seg('stTol', [[0, '+0'], [5, '+5'], [10, '+10']], store.get('limitTolerance'))}</div>
      <div class="row col"><span class="rl"><b>Vue au départ</b></span>${seg('stCam', [['derriere', 'Derrière'], ['conducteur', 'Au volant'], ['carte', 'Carte 3D']], vue.choix)}</div>
      <div class="row"><span class="rl"><b>Simulation</b><span>Vitesse du trajet simulé</span></span>${seg('stSim', [[1, '×1'], [2, '×2'], [4, '×4'], [8, '×8']], store.get('simSpeed'))}</div>
    </div>
    <div class="group-t">Itinéraire</div>
    <div class="group">
      ${sw('stTolls', store.get('avoidTolls'), 'Éviter les péages')}
      ${sw('stHw', store.get('avoidHighways'), 'Éviter les autoroutes')}
    </div>
    <div class="group-t">Amis, proches et communauté</div>
    <div class="group">
      <button class="row" id="stAmis"><span class="rl"><b>Mes amis</b><span>${amis.liste.length ? `${amis.liste.length} ami${amis.liste.length > 1 ? 's' : ''}, visibles sur la route` : 'Voir leur voiture sur la route'}</span></span>${icon('chevron', 20)}</button>
      <button class="row" id="stContacts"><span class="rl"><b>Prévenir au départ et à l'arrivée</b><span>${avertir.actifs.length ? esc(avertir.actifs.map((c) => c.name).join(', ')) : avertir.pret ? 'Personne pour le moment' : ESSAI ? 'Pas pendant l\'essai' : 'En préparation'}</span></span>${icon('chevron', 20)}</button>
      ${sw('stReports', store.get('reportsEnabled'), 'Signalements', 'Police, accidents, dangers signalés par les conducteurs')}
      ${sw('stRadars', store.get('radarsEnabled'), 'Alertes radars', 'Bip, voix et compte à rebours avant chaque radar fixe')}
      ${sw('stRadarZone', store.get('radarZone'), 'Mode zones de danger', 'Obligatoire en France : pas de position exacte des radars')}
    </div>
    <div class="group-t">Spotify</div>
    <div class="group">
      <div class="row"><span style="color:var(--green)">${icon('spotify', 26)}</span><span class="rl"><b>${sp.connected ? (sp.demo ? 'Mode démo' : 'Connecté') : 'Non connecté'}</b><span>${sp.connected ? (sp.device ? 'Appareil : ' + esc(sp.device) : 'Commandes disponibles pendant la navigation') : 'Musique sans quitter la carte'}</span></span>${sp.connected ? '<button class="chip" id="stSpOut">Déconnecter</button>' : '<button class="chip" id="stSpIn">Ouvrir</button>'}</div>
    </div>
    <div class="group-t">À propos</div>
    <div class="group" style="padding:14px">
      <p class="note" style="margin:0">Cartes © OpenStreetMap, OpenFreeMap, OpenMapTiles · Imagerie satellite © Esri · Itinéraires Valhalla (FOSSGIS) et OSRM · Adresses Photon (Komoot) · Voix enregistrées avec elevenlabs.io · Temps réel par relais MQTT publics (EMQX, HiveMQ).</p>
      <p class="note">Dans la rue en 3D, l'emplacement, la forme et souvent la hauteur des bâtiments viennent d'OpenStreetMap. Quand la hauteur manque, elle est estimée. Les façades, les voitures et les lampadaires sont dessinés par AZZ DRIVE. Matières : ambientCG et Poly Haven (domaine public). Arbres faits avec EZ-Tree (Daniel Greenheck, licence MIT). Lettres : Rubik (licence OFL).</p>
      <p class="note"><a href="donnees.html" target="_blank" rel="noopener" style="color:var(--cyan);font-weight:600">Vos données : ce que nous gardons</a>. Respectez toujours le code de la route : ne manipulez pas le téléphone en conduisant.</p>
    </div>
    <button class="btn secondary block" id="stReset">Réinitialiser l'application</button>`;
  $('#stName', el).onchange = (e) => store.set('name', e.target.value.trim());
  brancheInstaller(el);
  const co = $('#stCompte', el); if (co) co.onclick = () => (compte.actif ? monCompte() : openCompte());
  $('#stGarage', el).onclick = () => { closeSheet(); setTimeout(openGarage, 220); };
  $('#stContacts', el).onclick = () => { closeSheet(); setTimeout(() => openCercle('prevenir'), 220); };
  $('#stAmis', el).onclick = () => { closeSheet(); setTimeout(() => openCercle('amis'), 220); };
  $('#stVoix', el).onclick = () => { closeSheet(); setTimeout(openVoix, 220); };
  const bindSeg = (id, key, cast, after) => $$(`#${id} button`, el).forEach((b) => b.onclick = () => { store.set(key, cast(b.dataset.v)); $$(`#${id} button`, el).forEach((x) => x.classList.toggle('on', x === b)); after && after(); });
  bindSeg('stStyle', 'mapStyle', String, () => { applyStyle(); if (S.screen === 'explore') renderExplore(); });
  bindSeg('stTol', 'limitTolerance', Number);
  bindSeg('stCam', 'vue', String, () => vue.prends(store.get('vue')));
  bindSeg('stSim', 'simSpeed', Number, () => { if (S.sim) S.sim.multiplier = store.get('simSpeed'); });
  const bindSw = (id, key, after) => { $('#' + id, el).onclick = () => { store.set(key, !store.get(key)); $('#' + id + ' .switch', el).classList.toggle('on', store.get(key)); after && after(); }; };
  bindSw('stVoice', 'voice', () => Voice.setEnabled(store.get('voice')));
  bindSw('stLimits', 'showLimits');
  bindSw('stTolls', 'avoidTolls');
  bindSw('stHw', 'avoidHighways');
  bindSw('stReports', 'reportsEnabled');
  bindSw('stRadars', 'radarsEnabled', refreshRadarLayer); bindSw('stRadarZone', 'radarZone', refreshRadarLayer);
  const spIn = $('#stSpIn', el); if (spIn) spIn.onclick = () => { closeSheet(); setTimeout(() => openMusique(rienApres), 220); };
  const spOut = $('#stSpOut', el); if (spOut) spOut.onclick = () => { Spotify.logout(); renderSettings(); };
  $('#stReset', el).onclick = () => { if (confirmInline(el, 'Effacer tous les réglages, favoris et la voiture ?')) { if (compte.actif) compte.sors(); store.reset(); Spotify.logout(); location.reload(); } };
}

function confirmInline(el, msg) {
  const b = $('#stReset', el);
  if (b.dataset.armed) return true;
  b.dataset.armed = '1';
  b.textContent = 'Touchez encore pour confirmer';
  b.classList.add('danger');
  setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Réinitialiser l\'application'; b.classList.remove('danger'); } }, 4000);
  return false;
}

// ---------------------------------------------------------------- Première ouverture
function onboarding() {
  return new Promise((resolve) => {
    const car = { ...store.get('car') };
    let step = 0;
    const fini = () => { enableCompass(); el._garage?.destroy(); store.set('car', car); store.set('onboarded', true); el.remove(); resolve(true); };
    const el = document.createElement('div');
    el.className = 'onb';
    document.body.appendChild(el);
    const render = () => {
      const dots = `<div class="dots">${[0, 1, 2].map((i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>`;
      if (step === 0) {
        el.innerHTML = `<div class="onb-card card"><div class="logo">${LOGO.replace('class="logo-mark"', 'style="color:var(--cyan);width:40px;height:34px"')}AZZ DRIVE</div>
          <h1>La route, en 3D.<br>Avec votre voiture.</h1>
          <p>Roulez dans les vraies rues reconstruites en 3D, comme si vous les voyiez à travers le pare-brise.</p>
          <div class="feat"><div>${icon('car')}Votre voiture en 3D : modèle, couleur, plaque</div><div>${icon('users')}Vos amis visibles sur la route et sur la carte</div><div>${icon('mic')}Douze voix, ou la vôtre</div><div>${icon('share')}Un lien pour qu'un proche suive votre trajet</div></div>
          ${ligneInstaller()}
          <button class="btn primary block" id="oNext">Commencer</button>${compte.pret && !compte.actif ? '<button class="onb-lien" id="oDeja">J\'ai déjà un compte</button>' : ''}${dots}</div>`;
        brancheInstaller(el);
        const d = $('#oDeja', el); if (d) d.onclick = () => openCompte({ entrer: true, suite: () => { Object.assign(car, store.get('car')); fini(); } });
      } else if (step === 1) {
        el.innerHTML = `<div class="onb-card card"><h1>Comment vous appelez-vous ?</h1><p>Vos amis et vos proches verront ce prénom, personne d'autre.</p>
          <input class="field" id="oName" placeholder="Votre prénom" maxlength="24" value="${esc(store.get('name'))}" style="height:54px;font-size:18px;margin-bottom:16px">
          <button class="btn primary block" id="oNext">Continuer</button>${dots}</div>`;
        setTimeout(() => $('#oName', el)?.focus(), 50);
      } else {
        const vp = vehiclePicker(car, () => el._garage?.setCar(car));
        el.innerHTML = `<div class="onb-card card"><h1 style="font-size:28px">Choisissez votre voiture</h1>
          <div class="garage-view" style="height:200px"><canvas id="oCanvas"></canvas></div>
          <div style="margin-bottom:12px">${vp.html}</div>
          <div class="colors" style="margin-bottom:18px">${COLORS.slice(0, 7).map((c) => `<button class="sw ${car.color === c.hex ? 'on' : ''}" data-c="${c.hex}" style="background:${c.hex}" aria-label="${c.name}"></button>`).join('')}</div>
          <button class="btn primary block" id="oNext">${icon('locate', 20)}Activer la localisation et partir</button>${dots}</div>`;
        const g = new Garage($('#oCanvas', el));
        g.setCar(car); g.start();
        vp.bind(el);
        $$('[data-c]', el).forEach((b) => b.onclick = () => { car.color = b.dataset.c; $$('[data-c]', el).forEach((x) => x.classList.toggle('on', x === b)); g.setCar(car); });
        el._garage = g;
      }
      $('#oNext', el).onclick = () => {
        if (step === 1) store.set('name', $('#oName', el).value.trim());
        if (step === 2) { fini(); return; }
        step++; render();
      };
    };
    render();
  });
}

// ---------------------------------------------------------------- GPS
function startGPS(fly) {
  if (S.gps) { if (fly && S.pos) flyToPos(); return; }
  S.gps = new GPS((fix) => {
    const first = !S.pos;
    if (S.simulating) { S.posAvant = fix; return; }
    onFix(fix);
    if (first && S.screen === 'explore') flyToPos();
  }, (e) => {
    if (e.code === 1) toast('Localisation refusée : autorisez-la dans les réglages du téléphone', 4500);
    else if (!S.pos) toast('Position GPS indisponible pour le moment');
  });
  // Hors navigation, la position est accrochée à la route affichée ; en navigation, le moteur accroche au trajet.
  const roadSnap = makeRoadSnapper(map);
  S.gps.compass = compass;
  S.gps.snapper = (c, h, v, a) => (S.nav && S.screen === 'drive' ? null : roadSnap(c, h, v, a));
  S.gps.start();
}
function enableCompass() { compass.enable(); }

async function requestWakeLock() {
  try { if ('wakeLock' in navigator) S.wakeLock = await navigator.wakeLock.request('screen'); } catch {}
}
function releaseWakeLock() { try { S.wakeLock && S.wakeLock.release(); } catch {} S.wakeLock = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.screen === 'drive') requestWakeLock(); });

// ---------------------------------------------------------------- Boucle d'animation (caméra + voiture)
function carPx() {
  const m = Math.min(innerWidth, innerHeight);
  if (vue.affichee) return 30;
  return S.screen === 'drive' ? G.clamp(m * 0.36, 110, 300) : G.clamp(m * 0.2, 60, 160);
}

let lastFrame = performance.now(), lastHudAt = 0, camZoom = 17.6, camPitch = 60, camBearing = 0;
// Qualité adaptative : si les images ralentissent, on baisse la résolution de rendu de la carte
// (2 → 1,5 → 1,25), puis on la remonte quand tout redevient fluide.
const PR_STEPS = [2, 1.75, 1.5, 1.25];
let qEma = 16, qAt = 0, qLevel = -1;
function adaptQuality(dt) {
  if (!map || navigator.webdriver || document.hidden || vue.affichee) return;
  const maxPR = Math.min(2, window.devicePixelRatio || 1);
  if (qLevel < 0) qLevel = PR_STEPS.findIndex((p) => p <= maxPR + 1e-6), qLevel = qLevel < 0 ? PR_STEPS.length - 1 : qLevel;
  qEma += (dt * 1000 - qEma) * 0.05;
  const now = performance.now();
  if (now - qAt < 3000) return;
  let next = qLevel;
  if (qEma > 26 && qLevel < PR_STEPS.length - 1) next = qLevel + 1;
  else if (qEma < 15 && PR_STEPS[qLevel] < maxPR - 1e-6 && now - qAt > 8000) next = qLevel - 1;
  if (next !== qLevel) { qLevel = next; map.setPixelRatio(Math.min(maxPR, PR_STEPS[qLevel])); qAt = now; }
  else if (qEma > 26 || qEma < 15) qAt = now - (qEma < 15 ? 0 : 0);
}

const allure = new Allure(), tourne = new Ressort(5.5);
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (map && S.disp.coord) {
    const st = S.nav && S.nav.state;
    let targetHeading = S.disp.heading;
    if (st && st.onRoute && S.screen === 'drive') {
      // Entre deux points GPS (et dans un tunnel, jusqu'à 30 s), la voiture continue le long du trajet à sa vitesse.
      const age = (now - S.fixPerf) / 1000;
      const since = Math.min(S.simulating ? 1.2 : 30, age) * (S.simulating ? S.sim?.multiplier || 1 : 1);
      const v = age > 3 && !S.simulating ? S.speed * Math.max(0.6, 1 - (age - 3) / 60) : S.speed;
      const target = Math.min(S.nav.route.length, st.along + (S.arrived ? 0 : v * since));
      if (Math.abs(target - S.disp.along) > 120 || dt > 0.09 && Math.abs(target - S.disp.along) > 30) { S.disp.along = target; allure.saute(v); }
      else S.disp.along = Math.min(S.nav.route.length, allure.avance(S.disp.along, target, S.arrived ? 0 : v * (S.simulating ? S.sim?.multiplier || 1 : 1), dt));
      S.disp.coord = G.pointAlong(S.nav.route.coords, S.nav.route.cum, S.disp.along).p;
      targetHeading = G.headingAhead(S.nav.route.coords, S.nav.route.cum, S.disp.along, 10);
    } else if (S.pos) {
      const since = Math.min(1.5, (now - S.fixPerf) / 1000);
      let tgt = S.pos.coord;
      if (S.speed > 1.5 && S.pos.heading != null) {
        const d = S.speed * since;
        const rad = (S.pos.heading * Math.PI) / 180;
        tgt = [tgt[0] + (Math.sin(rad) * d) / (111320 * Math.cos((tgt[1] * Math.PI) / 180)), tgt[1] + (Math.cos(rad) * d) / 110540];
      }
      if (G.dist(S.disp.coord, tgt) > 200) S.disp.coord = tgt.slice();
      else { // elle roule à sa vitesse, dans la direction où elle est tournée, et corrige le reste peu à peu
        const a = (S.disp.heading * Math.PI) / 180, d = S.speed > 0.8 ? S.dispSpeed * dt : 0, c = Math.cos((tgt[1] * Math.PI) / 180), k = 1 - Math.exp(-dt * (S.speed > 0.8 ? 1.6 : 4));
        const x = S.disp.coord[0] + (Math.sin(a) * d) / (111320 * c), y = S.disp.coord[1] + (Math.cos(a) * d) / 110540; S.disp.coord = [G.lerp(x, tgt[0], k), G.lerp(y, tgt[1], k)];
      }
      if (S.pos.heading != null && S.speed > 1) targetHeading = S.pos.heading;
      else if (compass.fresh && S.speed <= 1.4) targetHeading = compass.heading;
    }
    const prevH = S.disp.heading;
    S.disp.heading = tourne.angle(S.disp.heading, targetHeading, dt);
    const turnRate = dt > 0 ? (G.angleDiff(prevH, S.disp.heading) * Math.PI / 180) / dt : 0;
    const anim = { speed: S.speed, turnRate, braking: S.braking };

    if (S.screen === 'drive' && (vue.affichee || vue.dansLaRue)) { // pendant que la rue se charge, la petite carte est déjà cadrée : rien à télécharger jusqu'à l'horizon
      if (vue.affichee) vue.image(dt, { coord: S.disp.coord, cap: S.disp.heading, vitesse: S.dispSpeed, taux: turnRate, freine: S.braking, along: S.nav ? S.disp.along : null, date: new Date(), bord: S.bord });
      if (vue.mini(now)) { map.jumpTo({ center: S.disp.coord, zoom: 15.4, pitch: 0, bearing: S.disp.heading, padding: { top: 0, bottom: 0, left: 0, right: 0 } }); mapView.setCarPose(S.disp.coord, S.disp.heading, 30, anim); }
      camZoom = 17.6; camPitch = 60; camBearing = S.disp.heading;
    } else if (S.screen === 'drive' && S.follow && vue.choix !== 'ensemble') {
      const kmh = S.speed * 3.6;
      const zT = 18.4 - G.clamp((kmh - 20) / 100, 0, 1) * 1.5;
      const pT = 66;
      camZoom += (zT - camZoom) * (1 - Math.exp(-dt * 1.5));
      camPitch += (pT - camPitch) * (1 - Math.exp(-dt * 2));
      camBearing = G.lerpAngle(camBearing, S.disp.heading, 1 - Math.exp(-dt * 3.5));
      const land = document.body.classList.contains('land');
      const h = innerHeight;
      map.jumpTo({ center: S.disp.coord, zoom: camZoom, pitch: camPitch, bearing: camBearing, padding: { top: h * (land ? 0.42 : 0.3), bottom: land ? 0 : h * 0.14, left: 0, right: 0 } });
    } else if (S.screen === 'explore' && S.follow && S.pos) {
      camZoom += (16.6 - camZoom) * (1 - Math.exp(-dt * 1.2));
      camPitch += (58 - camPitch) * (1 - Math.exp(-dt * 1.5));
      if (S.speed > 2) camBearing = G.lerpAngle(camBearing, S.disp.heading, 1 - Math.exp(-dt * 2));
      if (!map.isMoving() || map._azzFollowing) {
        map._azzFollowing = true;
        map.jumpTo({ center: S.disp.coord, zoom: camZoom, pitch: camPitch, bearing: camBearing, padding: explorePadding() });
      }
    } else {
      camZoom = map.getZoom(); camPitch = map.getPitch(); camBearing = map.getBearing();
    }
    if (!vue.affichee) mapView.setCarPose(S.disp.coord, S.disp.heading, carPx(), anim);
  }
  // Vitesse affichée lissée à 60 i/s (le GPS n'en donne qu'une par seconde) : pas de saut de chiffres.
  S.dispSpeed += (S.speed - S.dispSpeed) * (1 - Math.exp(-dt * 3.2));
  if (Math.abs(S.speed - S.dispSpeed) < 0.05) S.dispSpeed = S.speed;
  const kmhD = String(Math.round(S.dispSpeed * 3.6));
  if (S.screen === 'drive') setText('dSpeed', kmhD); else if (S.screen === 'explore') setText('exSpeedV', kmhD);
  tickRadar();
  adaptQuality(dt);
  if (now - lastHudAt > 250) { lastHudAt = now; updateHUD(); }
  if (S.screen === 'drive' && !S.follow && S.userMovedAt && Date.now() - S.userMovedAt > 12000) { S.follow = true; updateCamButton(); }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- Démarrage
// Copie de l'application sur le téléphone. Première visite : la carte d'abord, la copie ensuite.
function horsLigne() {
  if (!('serviceWorker' in navigator) || (location.protocol !== 'https:' && !params.has('sw'))) return;
  setTimeout(() => navigator.serviceWorker.register('sw.js').catch(() => {}), navigator.serviceWorker.controller ? 0 : 6000);
}
async function boot() {
  layout();
  horsLigne();
  Voice.setEnabled(store.get('voice'));
  const styleParam = params.get('style');
  if (styleParam && ['nuit', 'jour', 'satellite', 'auto'].includes(styleParam)) store.data.mapStyle = styleParam;
  const lp = store.get('lastPos');
  if (ESSAI && !store.data.car.vid) store.data.car = { ...store.data.car, vid: 'peugeot-208', model: 'citadine', color: '#e8b30d' }; // bien visible, de jour comme de nuit
  mapView = new MapView($('#map'), { mode: resolveStyleMode(store.get('mapStyle'), lp), center: ESSAI ? PLAN.depart : lp || DEFAULT_CENTER, zoom: lp || ESSAI ? 15.5 : 13.5 });
  map = await mapView.ready;
  vue.brancher({ mapView, surRue: montreRue });
  brancheAmisCarte(map, () => openCercle('amis'));
  brancheCompte(() => { mapView.setCar(store.get('car')); vue.voiture(store.get('car')); vue.prends(store.get('vue')); applyStyle(); if (S.screen === 'explore') renderExplore(); });
  compte.sur(() => renderSettings()); compte.relit(); surInstallation(() => { if (S.screen === 'explore') renderExplore(); });
  radars.loadStatic('data/radars.json');
  window.__azz = { S, map, mapView, store, share, reports, Spotify, vue, amis, avertir, live, Voice };
  mapView.setCar(store.get('car'));
  const userMove = (e) => {
    if (!e.originalEvent) return;
    map._azzFollowing = false;
    if (S.follow) { S.follow = false; updateCamButton(); }
    S.userMovedAt = Date.now();
  };
  map.on('dragstart', userMove); map.on('rotatestart', userMove); map.on('pitchstart', userMove);
  map.on('zoomstart', userMove);
  map.on('click', 'route-alt', (e) => { if (S.screen === 'preview' && e.features[0]) selectRoute(e.features[0].properties.id); });
  $('#splash').classList.add('out');
  setTimeout(() => $('#splash').remove(), 500);

  try { await Spotify.handleRedirect(); } catch (e) { console.warn(e); }
  if (Spotify.state.connected) Spotify.refresh();

  show('explore'); renderExplore();
  requestAnimationFrame(frame);
  setInterval(() => { if (S.screen === 'explore' && !document.querySelector('.sheet-wrap')) { const h2 = $('.ex-sheet h2'); if (h2) h2.innerHTML = greeting(); } if (store.get('mapStyle') === 'auto') { const m = resolveStyleMode('auto', S.pos?.coord); if (m !== mapView.mode) mapView.setMode(m); } store.save(); }, 60000);

  if (DEMO) return demo(DEMO);
  if (ESSAI) { store.data.onboarded = true; onFix({ coord: PLAN.depart, speed: 0, heading: 200, accuracy: 5, t: Date.now(), real: false }); }
  if (!ESSAI && await essaiDuSite()) return;
  if (!store.get('onboarded')) await onboarding();
  amis.demarre().then(() => amis.relance()).catch(() => {}); avertir.vide();
  const inv = /^#ami=/.test(location.hash) ? location.href : ''; if (inv) { history.replaceState(null, '', location.pathname + location.search); accueilleAmi(inv); }
  if (!ESSAI) startGPS(true);
  // Raccourcis de l'icône (appui long) : Maison, Travail
  const but = { maison: 'home', travail: 'work' }[params.get('vers')], lieu = but && store.get('favorites')[but];
  if (but) { history.replaceState(null, '', location.pathname); if (!lieu) return openSearch(but === 'home' ? 'setHome' : 'setWork'); toast('Recherche de votre position…'); const t0 = Date.now(), t = setInterval(() => { if (!S.pos && Date.now() - t0 < 8000) return; clearInterval(t); if (S.screen === 'explore') goPreview(lieu); }, 200); }
}
// Essai lancé depuis la page « Essayer » du site : départ et arrivée déjà choisis
async function essaiDuSite() {
  let t = null; try { t = JSON.parse(sessionStorage.getItem('azz-trajet')); sessionStorage.removeItem('azz-trajet'); } catch { /* rien */ }
  const ok = (p) => p && Array.isArray(p.coord) && p.coord.length === 2 && p.coord.every(Number.isFinite) && Math.abs(p.coord[1]) < 85 && Math.abs(p.coord[0]) <= 180;
  if (!t || !ok(t.a) || !(t.ici || ok(t.de))) return false;
  const lieu = (p) => ({ title: String(p.title || 'Lieu choisi').slice(0, 80), subtitle: String(p.subtitle || '').slice(0, 120), coord: p.coord });
  S.essai = true; amis.demarre().catch(() => {}); startGPS(false);
  if (t.ici && ok(t.de) && !S.pos) S.pos = { coord: t.de.coord, speed: 0, heading: null, accuracy: 30, t: Date.now(), real: true };
  S.from = t.ici ? null : lieu(t.de); await goPreview(lieu(t.a)); return true;
}
addEventListener('hashchange', () => { if (/^#ami=/.test(location.hash)) { const u = location.href; history.replaceState(null, '', location.pathname + location.search); accueilleAmi(u); } });

// Mode démonstration (captures, essais sans GPS) : ?demo=drive | ?demo=preview | ?demo=explore
async function demo(kind) {
  store.data.onboarded = true;
  if (params.get('name')) store.data.name = params.get('name');
  if (params.get('car')) store.data.car = { ...store.data.car, model: params.get('car') };
  if (params.get('vid') && VEHICLES[params.get('vid')]) store.data.car = { ...store.data.car, vid: params.get('vid'), model: VEHICLES[params.get('vid')].base };
  if (params.get('color')) store.data.car = { ...store.data.car, color: '#' + params.get('color') };
  mapView.setCar(store.data.car);
  const start = [4.41755, 51.21808];
  onFix({ coord: start, speed: 0, heading: 250, accuracy: 5, t: Date.now(), real: false });
  const openDemoSheet = () => { const s = params.get('sheet'); if (!s) return; if (s === 'music') openMusique(rienApres); if (s === 'trip') openCercle('suivi'); if (s === 'amis') openCercle('amis'); if (s === 'prevenir') openCercle('prevenir'); if (s === 'voix') openVoix(); if (s === 'garage') openGarage(); if (s === 'report') openReport(); if (s === 'settings') openSettings(); };
  if (kind === 'explore') { flyToPos(); openDemoSheet(); return; }
  const dest = { title: 'Grote Markt', subtitle: '2000 Anvers', coord: [4.40035, 51.22117] };
  await goPreview(dest);
  if (kind === 'preview') return;
  Spotify.startDemo();
  if (params.get('share') !== '0') share.startDemo();
  await startNav(true);
  renderTripCard();
  openDemoSheet();
}

boot().catch((e) => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<div class="card" style="position:fixed;left:16px;right:16px;top:40%;padding:20px;z-index:50">Erreur de démarrage : ${esc(e.message)}</div>`); });
