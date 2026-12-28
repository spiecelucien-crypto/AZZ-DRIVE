// Service worker AZZ DRIVE : ouverture instantanée, même avec peu de réseau ou sans réseau.
// L'application s'ouvre depuis le téléphone. Une nouvelle version se prépare à côté et prend le relais à l'ouverture suivante :
// tous les fichiers d'une page viennent ainsi de la même version.
const V = 'azz-d7c68ec96fff'; // empreinte des fichiers, écrite par scripts/precharge.mjs
const TILES = 'azz-tiles';
const MAX_TILES = 2500;
let puts = 0;
// Limite la taille du cache des tuiles (supprime les plus anciennes)
async function trim(c) { const keys = await c.keys(); if (keys.length > MAX_TILES) await Promise.all(keys.slice(0, keys.length - MAX_TILES + 300).map((k) => c.delete(k))); }
// Gardés dès la première visite. Les matières, les arbres et les voix (4 Mo) le sont à leur première utilisation.
const SHELL = [
  './', 'suivre.html', 'proche.html', 'essai.html', 'donnees.html', 'css/app.css', 'css/enhance.css', 'css/rue.css', 'css/joie.css', 'polices/rubik.woff2',
  'manifest.webmanifest', 'js/amis-carte.js', 'js/amis.js', 'js/api.js', 'js/avertir.js', 'js/canal.js', 'js/car3d.js', 'js/carrosserie.js',
  'js/cle.js', 'js/compte.js', 'js/config.js', 'js/ecran-cercle.js', 'js/ecran-compte.js', 'js/ecran-musique.js', 'js/ecran-voix.js', 'js/exemple.js', 'js/fete.js', 'js/geo.js',
  'js/graphics.js', 'js/icons.js', 'js/installer.js', 'js/live.js', 'js/locate.js', 'js/main.js', 'js/map.js', 'js/mavoix.js', 'js/mouvement.js', 'js/nav.js',
  'js/plan.js', 'js/proche.js', 'js/radars.js', 'js/share.js', 'js/sim.js', 'js/soleil.js', 'js/spotify.js', 'js/store.js', 'js/suivre.js',
  'js/ui.js', 'js/vehicles.js', 'js/voice.js', 'js/vue.js', 'js/rue/arbres.js', 'js/rue/autos.js', 'js/rue/autres.js', 'js/rue/chemin.js',
  'js/rue/ciel.js', 'js/rue/couches.js', 'js/rue/fil.js', 'js/rue/habitacle.js', 'js/rue/matieres.js', 'js/rue/nuances.js', 'js/rue/objets.js',
  'js/rue/ouvertures.js', 'js/rue/ouvrier.js', 'js/rue/rue.js', 'js/rue/textures.js', 'js/rue/tuiles.js', 'js/rue/tunnel.js', 'js/rue/vis.js',
  'data/radars.json', 'vendor/maplibre-gl.mjs', 'vendor/maplibre-gl-worker.mjs', 'vendor/maplibre-gl.css', 'vendor/three.module.js',
  'vendor/three.core.js', 'vendor/RoomEnvironment.js', 'vendor/qrcode.js', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
];
const FRAIS = /\/data\/radars\.json$/; // mis à jour entre deux versions : le réseau d'abord

// Certains hébergeurs redirigent « page.html » vers « page » : une réponse redirigée ne peut pas ouvrir une page hors ligne
const nette = (r) => (r.redirected ? new Response(r.body, { status: r.status, headers: r.headers }) : r);
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => Promise.all(SHELL.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(u); return c.put(u, nette(r)); }))))); });
// Page rechargée alors qu'une nouvelle version attend, et aucun autre onglet ouvert : on lui laisse la place avant d'afficher quoi que ce soit.
let essaye = false;
async function releve() {
  if (essaye || !self.registration.waiting || (await self.clients.matchAll()).length > 1) return null;
  essaye = true;
  self.registration.waiting.postMessage('releve');
  return new Response('', { headers: { Refresh: '0', 'content-type': 'text/html' } });
}
self.addEventListener('message', (e) => { if (e.data === 'releve') self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== TILES && k.startsWith('azz-')).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

async function local(req, url) {
  const c = await caches.open(V), page = req.mode === 'navigate';
  const garde = async () => (await c.match(req, { ignoreSearch: page })) || (page ? await c.match(url.pathname + '.html') || (/\/index(\.html)?$/.test(url.pathname) ? await c.match('./') : undefined) : undefined);
  const reseau = async () => { const r = await fetch(req); if (r.status === 200) c.put(req, nette(r.clone())).catch(() => {}); return r; };
  if (FRAIS.test(url.pathname)) return reseau().catch(async () => (await garde()) || Response.error());
  return (await garde()) || reseau().catch(async () => (page && await c.match('./')) || Response.error());
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  // Tuiles de carte : cache d'abord (rapide, économise les données)
  if (url.hostname === 'tiles.openfreemap.org' || url.hostname.endsWith('arcgisonline.com')) {
    e.respondWith(caches.open(TILES).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && !/styles\//.test(url.pathname)) { c.put(req, res.clone()); if (++puts % 100 === 0) trim(c); }
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(req.mode === 'navigate' ? releve().then((r) => r || local(req, url)) : local(req, url));
});
