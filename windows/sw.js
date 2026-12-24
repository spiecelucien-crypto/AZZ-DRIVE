// Service worker AZZ DRIVE : ouverture instantanée et fonctionnement de base hors ligne.
const V = 'azz-v12';
const TILES = 'azz-tiles';
const MAX_TILES = 2500;
let puts = 0;
// Limite la taille du cache des tuiles (supprime les plus anciennes)
async function trim(c) { const keys = await c.keys(); if (keys.length > MAX_TILES) await Promise.all(keys.slice(0, keys.length - MAX_TILES + 300).map((k) => c.delete(k))); }
const SHELL = ['./', 'index.html', 'suivre.html', 'proche.html', 'essai.html', 'css/app.css', 'css/enhance.css', 'css/rue.css', 'css/joie.css', 'polices/rubik.woff2', 'manifest.webmanifest',
  'js/amis-carte.js', 'js/amis.js', 'js/api.js', 'js/avertir.js', 'js/canal.js', 'js/car3d.js', 'js/carrosserie.js', 'js/cle.js', 'js/config.js', 'js/ecran-cercle.js', 'js/ecran-musique.js', 'js/ecran-voix.js', 'js/exemple.js', 'js/fete.js', 'js/geo.js', 'js/graphics.js', 'js/icons.js', 'js/live.js', 'js/locate.js', 'js/main.js', 'js/map.js', 'js/mavoix.js', 'js/mouvement.js', 'js/nav.js', 'js/plan.js', 'js/proche.js', 'js/radars.js', 'js/share.js', 'js/sim.js', 'js/soleil.js', 'js/spotify.js', 'js/store.js', 'js/suivre.js', 'js/ui.js', 'js/vehicles.js', 'js/voice.js', 'js/vue.js', 'js/rue/arbres.js', 'js/rue/autos.js', 'js/rue/autres.js', 'js/rue/chemin.js', 'js/rue/ciel.js', 'js/rue/couches.js', 'js/rue/fil.js', 'js/rue/habitacle.js', 'js/rue/matieres.js', 'js/rue/nuances.js', 'js/rue/objets.js', 'js/rue/ouvertures.js', 'js/rue/ouvrier.js', 'js/rue/rue.js', 'js/rue/textures.js', 'js/rue/tuiles.js', 'js/rue/tunnel.js', 'js/rue/vis.js',
  'data/radars.json', 'data/matieres/m0.webp', 'data/matieres/m1.webp', 'data/matieres/m2.webp', 'data/matieres/m3.webp', 'data/matieres/m4.webp', 'data/matieres/m5.webp', 'data/matieres/m6.webp', 'data/matieres/m7.webp', 'data/arbres/arbres.bin', 'data/arbres/arbres.json', 'data/arbres/ecorce.webp', 'data/arbres/feuilles.webp', 'data/arbres/loin.webp', 'voix/voix.json', 'vendor/maplibre-gl.mjs', 'vendor/maplibre-gl-worker.mjs', 'vendor/maplibre-gl.css', 'vendor/three.module.js', 'vendor/three.core.js', 'vendor/RoomEnvironment.js', 'vendor/mqtt.esm.js', 'vendor/earcut.js', 'vendor/qrcode.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png'];

// Certains hébergeurs redirigent « page.html » vers « page » : une réponse redirigée ne peut pas ouvrir une page hors ligne
const nette = (r) => (r.redirected ? new Response(r.body, { status: r.status, headers: r.headers }) : r);
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => Promise.all(SHELL.map((u) => fetch(u, { cache: 'reload' }).then((r) => { if (!r.ok) throw new Error(u); return c.put(u, nette(r)); })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== TILES && k.startsWith('azz-')).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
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
  // Application : réseau d'abord (toujours la dernière version), cache en secours hors ligne
  e.respondWith(fetch(req).then((res) => {
    if (res.status === 200) { const copy = nette(res.clone()); caches.open(V).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then((r) => r || (req.mode === 'navigate' ? caches.match(url.pathname + '.html') : undefined)).then((r) => r || caches.match('index.html'))));
});
