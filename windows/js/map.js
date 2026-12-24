// Carte 3D MapLibre : styles Nuit / Jour / Satellite 3D, bâtiments en relief, ciel, tracés et voiture 3D.
// Optimisations : pixel ratio adaptatif, anticrénelage conditionnel sur mobile et repeinture regroupée par frame.
import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { CarLayer } from './car3d.js';
import { PLAN, ESSAI, tuileEssai } from './plan.js';
import { soleil } from './soleil.js';
import { metersPerPixel, clamp, lerp, lerpAngle, angleDiff, bbox } from './geo.js';

window.maplibregl = maplibregl;
if (ESSAI) maplibregl.addProtocol('essai', async ({ url }) => { const [, x, y] = url.slice(8).split('/'); return { data: ((await tuileEssai(x, y)) || new Uint8Array(0)).buffer }; });
const EMPTY = { type: 'FeatureCollection', features: [] };
let baseStylePromise = null;
function baseStyle() {
  if (!PLAN.carte) return Promise.resolve(styleSimple());
  if (!baseStylePromise) baseStylePromise = fetch(PLAN.carte, { signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch((e) => { console.warn('style de carte', e); baseStylePromise = null; return styleSimple(); });
  return baseStylePromise;
}
// Carte réduite à l'essentiel, sans serveur de style ni polices : essai livré avec l'application, ou secours
function styleSimple() {
  const src = PLAN.source ? { type: 'vector', tiles: [PLAN.source], minzoom: 14, maxzoom: 14, bounds: PLAN.bornes || undefined, attribution: '© OpenStreetMap, Overture Maps' } : { type: 'vector', url: PLAN.tilejson };
  const l = (id, type, sl, paint, plus = {}) => ({ id, type, source: 'openmaptiles', 'source-layer': sl, paint, ...plus });
  const routes = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'street', 'service'], larg = (a, b) => ['interpolate', ['exponential', 1.6], ['zoom'], 12, a, 15.4, b, 19, b * 8];
  const v = (id, cl, c, w) => l(id, 'line', 'transportation', { 'line-color': c, 'line-width': w }, { filter: ['in', ['get', 'class'], ['literal', cl]], layout: { 'line-cap': 'round', 'line-join': 'round' } });
  return { version: 8, sources: { openmaptiles: src }, layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#ece8df' } },
    l('landcover_grass', 'fill', 'landcover', { 'fill-color': '#cfe3b8' }), l('landuse', 'fill', 'landuse', { 'fill-color': '#e6e1d6' }), l('park', 'fill', 'park', { 'fill-color': '#c4deac' }), l('water', 'fill', 'water', { 'fill-color': '#9cc7e8' }),
    v('road_path', ['path', 'pedestrian', 'track'], '#d9d2c5', larg(0.5, 1.4)), v('road_casing', routes, '#c9c1b3', larg(1.2, 7)), v('road_minor', routes.slice(4), '#ffffff', larg(0.8, 5)), v('road_major', routes.slice(0, 4), '#ffe2a0', larg(1.4, 6.4)),
    v('road_rail', ['rail', 'transit'], '#b4afa8', larg(0.6, 1.6)), l('building', 'fill', 'building', { 'fill-color': '#cbbfac' }),
    l('building-3d', 'fill-extrusion', 'building', { 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-color': '#d2c7b6' }, { minzoom: 15 }),
  ] };
}

const ROAD_NIGHT = {
  motorway: '#5b6b8a', trunk: '#506080', primary: '#47566f', secondary: '#3e4b61', tertiary: '#374355', minor: '#2f3a4b', service: '#283242',
};

function roadClassColor(night) {
  const c = night ? ROAD_NIGHT : null;
  if (!c) return null;
  return ['match', ['get', 'class'], 'motorway', c.motorway, 'trunk', c.trunk, 'primary', c.primary, 'secondary', c.secondary, 'tertiary', c.tertiary, ['minor', 'street'], c.minor, c.service];
}

function nightify(style) {
  const s = structuredClone(style);
  for (const l of s.layers) {
    const p = (l.paint = l.paint || {});
    const sl = l['source-layer'] || '';
    const id = l.id;
    if (l.type === 'background') p['background-color'] = '#0c1322';
    else if (l.type === 'fill') {
      if (sl === 'water') p['fill-color'] = '#0a2236';
      else if (sl === 'building') { p['fill-color'] = '#1a2233'; p['fill-outline-color'] = '#232d42'; }
      else if (/park|wood|grass|forest|landcover/.test(id) || sl === 'park' || sl === 'landcover') { p['fill-color'] = '#0f1e1d'; }
      else if (sl === 'transportation') p['fill-color'] = '#2a3445';
      else if (sl === 'aeroway') p['fill-color'] = '#141c2b';
      else p['fill-color'] = '#0f1828';
      delete p['fill-pattern'];
    } else if (l.type === 'line') {
      if (sl === 'transportation') {
        if (/casing/.test(id)) p['line-color'] = '#070b13';
        else if (/rail/.test(id)) p['line-color'] = '#2a3142';
        else if (/path|pedestrian|cycle|steps|track/.test(id)) p['line-color'] = '#243044';
        else p['line-color'] = roadClassColor(true);
      } else if (sl === 'waterway') p['line-color'] = '#0d2a44';
      else if (sl === 'boundary') p['line-color'] = '#3b4660';
      else if (sl === 'aeroway') p['line-color'] = '#1f2838';
      else p['line-color'] = '#253044';
      delete p['line-pattern'];
    } else if (l.type === 'fill-extrusion') {
      p['fill-extrusion-color'] = ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, '#1b2437', 30, '#26314a', 120, '#344161'];
      p['fill-extrusion-opacity'] = 0.95;
      p['fill-extrusion-vertical-gradient'] = true;
    } else if (l.type === 'symbol') {
      if (l.layout && (l.layout['text-field'] || l.layout['text-font'])) {
        p['text-color'] = /highway|road|transportation/.test(id) ? '#aeb9cc' : sl === 'water_name' ? '#5f86b0' : '#c9d3e0';
        p['text-halo-color'] = '#0b1220';
        p['text-halo-width'] = 1.2;
      }
      if (/poi/.test(id)) p['icon-opacity'] = 0.75;
    } else if (l.type === 'hillshade' || l.type === 'raster') {
      l.layout = { ...(l.layout || {}), visibility: 'none' };
    }
  }
  s.sky = { 'sky-color': '#0a1430', 'horizon-color': '#3b4a86', 'fog-color': '#121b33', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.55, 'atmosphere-blend': 0 };
  s.light = { anchor: 'viewport', color: '#b8c6ff', intensity: 0.35, position: [1.5, 200, 40] };
  return s;
}

function dayify(style) {
  const s = structuredClone(style);
  for (const l of s.layers) {
    if (l.type === 'fill-extrusion') {
      l.paint['fill-extrusion-color'] = ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, '#e6e1d8', 40, '#d9d3c8', 150, '#cfc8bb'];
      l.paint['fill-extrusion-opacity'] = 0.92;
      l.paint['fill-extrusion-vertical-gradient'] = true;
    }
  }
  s.sky = { 'sky-color': '#5c9ae6', 'horizon-color': '#dbe8f7', 'fog-color': '#eef3f9', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.6, 'atmosphere-blend': 0 };
  s.light = { anchor: 'viewport', color: '#ffffff', intensity: 0.3, position: [1.5, 210, 30] };
  return s;
}

function satellite(style) {
  const s = structuredClone(style);
  s.sources.esri = {
    type: 'raster', tileSize: 256, maxzoom: 19,
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Imagerie © Esri, Maxar, Earthstar Geographics',
  };
  const keep = [];
  keep.push({ id: 'sat-bg', type: 'background', paint: { 'background-color': '#1d2420' } });
  keep.push({ id: 'sat', type: 'raster', source: 'esri', paint: { 'raster-saturation': -0.05, 'raster-contrast': 0.08, 'raster-brightness-max': 0.92 } });
  for (const l of s.layers) {
    if (l.type === 'fill-extrusion') {
      keep.push({ ...l, paint: { ...l.paint, 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, '#cfc9bf', 60, '#bdb6aa'], 'fill-extrusion-opacity': 0.82, 'fill-extrusion-vertical-gradient': true } });
    } else if (l.type === 'symbol' && /highway-name|road_shield|place|label_city|label_town|label_village|label_other|poi_transit/.test(l.id)) {
      const p = { ...(l.paint || {}) };
      if (l.layout && l.layout['text-field']) { p['text-color'] = '#ffffff'; p['text-halo-color'] = 'rgba(0,0,0,0.85)'; p['text-halo-width'] = 1.6; }
      keep.push({ ...l, paint: p });
    } else if (l.type === 'line' && l['source-layer'] === 'transportation' && /motorway|trunk|primary/.test(l.id) && !/casing|tunnel|bridge/.test(l.id)) {
      keep.push({ ...l, paint: { ...l.paint, 'line-color': 'rgba(255,214,120,0.35)', 'line-opacity': 0.6 } });
    }
  }
  s.layers = keep;
  s.sky = { 'sky-color': '#4d84c9', 'horizon-color': '#c9d9ea', 'fog-color': '#d6e1ec', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.5, 'fog-ground-blend': 0.5, 'atmosphere-blend': 0 };
  s.light = { anchor: 'viewport', color: '#ffffff', intensity: 0.3, position: [1.5, 210, 30] };
  return s;
}

// « auto » : jour ou nuit selon le vrai soleil à cet endroit
export function resolveStyleMode(mode, c) {
  if (mode !== 'auto') return mode;
  const [lon, lat] = c || [4.4, 50.6];
  return soleil(new Date(), lat, lon).alt < -1 ? 'nuit' : 'jour';
}

export class MapView {
  constructor(container, { mode = 'nuit', center = [4.4025, 51.2194], zoom = 15 } = {}) {
    this.container = container;
    this.mode = mode;
    this.carLayer = new CarLayer();
    this.routeData = { type: 'FeatureCollection', features: [] };
    this.progress = 0;
    this.repaintQueued = false;
    this.ready = this.init(center, zoom);
  }

  async styleFor(mode) {
    const base = await baseStyle();
    const style = mode === 'satellite' ? satellite(base) : mode === 'jour' ? dayify(base) : nightify(base);
    this.paintSky(style.sky);
    document.body.classList.toggle('map-light', mode === 'jour');
    document.body.classList.toggle('map-sat', mode === 'satellite');
    document.body.classList.toggle('clair', mode !== 'nuit'); // boutons et cartes suivent la carte
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', mode === 'nuit' ? '#131943' : '#eaf1ff');
    return style;
  }

  paintSky(sky) {
    if (!sky || !this.container) return;
    const el = typeof this.container === 'string' ? document.getElementById(this.container) : this.container;
    if (el) el.style.background = `linear-gradient(180deg, ${sky['sky-color']} 0%, ${sky['horizon-color']} 22%, ${sky['fog-color']} 40%)`;
  }

  async init(center, zoom) {
    const style = await this.styleFor(this.mode);
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    const dpr = window.devicePixelRatio || 1;
    this.map = new maplibregl.Map({
      container: this.container, style, center, zoom, pitch: 55, bearing: 0, maxPitch: 85,
      attributionControl: { compact: true },
      pixelRatio: Math.min(isTouch ? 1.5 : 2, dpr),
      canvasContextAttributes: { antialias: !isTouch, powerPreference: 'high-performance' },
      fadeDuration: 150,
    });
    this.map.on('style.load', () => this.installLayers());
    this.map.on('styleimagemissing', (e) => { if (!this.map.hasImage(e.id)) this.map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); });
    // La carte n'attend pas un réseau lent pour laisser l'application s'ouvrir
    await new Promise((res) => { this.map.once('load', res); this.map.once('style.load', () => setTimeout(res, 5000)); });
    return this.map;
  }

  requestRepaint() {
    if (!this.map || this.repaintQueued) return;
    this.repaintQueued = true;
    requestAnimationFrame(() => {
      this.repaintQueued = false;
      this.map.triggerRepaint();
    });
  }

  installLayers() {
    const m = this.map;
    this.carLayer.night = this.mode === 'nuit';
    if (!m.getSource('routes')) m.addSource('routes', { type: 'geojson', data: this.routeData, lineMetrics: true });
    const firstSymbol = m.getStyle().layers.find((l) => l.type === 'symbol');
    const before = firstSymbol ? firstSymbol.id : undefined;
    this.ensureImages();
    if (!m.getSource('maneuver')) m.addSource('maneuver', { type: 'geojson', data: this.maneuverData || EMPTY });
    if (!m.getLayer('route-alt-casing')) {
      m.addLayer({ id: 'route-alt-casing', type: 'line', source: 'routes', filter: ['!=', ['get', 'active'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#33488f', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 16, 12, 19, 26], 'line-opacity': 0.8 } }, before);
      m.addLayer({ id: 'route-alt', type: 'line', source: 'routes', filter: ['!=', ['get', 'active'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#9db2f5', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 16, 8, 19, 18], 'line-opacity': 0.75 } }, before);
      m.addLayer({ id: 'route-glow', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#6f8dff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 14, 16, 30, 19, 70], 'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 8, 16, 18, 19, 40], 'line-opacity': this.mode === 'nuit' ? 0.35 : 0.18 } }, before);
      m.addLayer({ id: 'route-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 8, 16, 16, 19, 36] } }, before);
      m.addLayer({ id: 'route-line', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5, 16, 11, 19, 28], 'line-gradient': this.gradient() } }, before);
      m.addLayer({ id: 'route-arrows', type: 'symbol', source: 'routes', filter: ['==', ['get', 'active'], true], minzoom: 14,
        layout: { 'symbol-placement': 'line', 'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 14, 60, 18, 110], 'icon-image': 'azz-chevron', 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.5, 17, 0.95, 19, 1.7], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
        paint: { 'icon-opacity': 0.9 } }, before);
      m.addLayer({ id: 'man-casing', type: 'line', source: 'maneuver', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': '#1c3aa8', 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 7, 17, 13, 19, 30] } }, before);
      m.addLayer({ id: 'man-line', type: 'line', source: 'maneuver', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 4, 17, 8, 19, 20] } }, before);
      m.addLayer({ id: 'man-head', type: 'symbol', source: 'maneuver', filter: ['==', ['geometry-type'], 'Point'],
        layout: { 'icon-image': 'azz-head', 'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.4, 17, 0.75, 19, 1.7], 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } }, before);
    }
    if (!m.getSource('radars')) m.addSource('radars', { type: 'geojson', data: this.radarData || EMPTY });
    if (!m.getLayer('radars')) {
      m.addLayer({ id: 'radars', type: 'symbol', source: 'radars', minzoom: 11,
        layout: { 'icon-image': 'azz-radar', 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.45, 15, 0.8, 18, 1.1], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-pitch-alignment': 'viewport' } });
    }
    if (!m.getLayer(this.carLayer.id)) m.addLayer(this.carLayer);
    this.onStyle && this.onStyle();
  }

  setRadars(fc) {
    this.radarData = fc || EMPTY;
    const src = this.map && this.map.getSource('radars');
    if (src) src.setData(this.radarData);
  }

  ensureImages() {
    const m = this.map;
    const mk = (id, w, h, draw) => {
      if (m.hasImage(id)) return;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); draw(g, w, h);
      m.addImage(id, g.getImageData(0, 0, w, h), { pixelRatio: 2 });
    };
    mk('azz-radar', 72, 88, (g) => {
      g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(36, 34, 30, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(24, 58); g.lineTo(36, 82); g.lineTo(48, 58); g.fill();
      g.shadowColor = 'transparent';
      const gr = g.createLinearGradient(0, 8, 0, 60); gr.addColorStop(0, '#b56cff'); gr.addColorStop(1, '#7c2fe0');
      g.fillStyle = gr; g.beginPath(); g.arc(36, 34, 25, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; roundRect(g, 20, 25, 32, 20, 4); g.fill();
      g.fillRect(29, 21, 12, 6);
      g.fillStyle = '#7c2fe0'; g.beginPath(); g.arc(36, 35, 6.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(36, 35, 3, 0, Math.PI * 2); g.fill();
    });
    mk('azz-chevron', 48, 48, (g) => { g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(16, 10); g.lineTo(32, 24); g.lineTo(16, 38); g.stroke(); });
    mk('azz-head', 96, 96, (g) => { g.fillStyle = '#1c3aa8'; g.beginPath(); g.moveTo(48, 4); g.lineTo(92, 70); g.lineTo(4, 70); g.closePath(); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(48, 14); g.lineTo(80, 64); g.lineTo(16, 64); g.closePath(); g.fill(); });
  }

  setManeuver(coords) {
    if (!coords || coords.length < 2) this.maneuverData = EMPTY;
    else {
      const a = coords[coords.length - 2], b = coords[coords.length - 1];
      const br = (Math.atan2((b[0] - a[0]) * Math.cos((b[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
      this.maneuverData = { type: 'FeatureCollection', features: [
        { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } },
        { type: 'Feature', properties: { b: br }, geometry: { type: 'Point', coordinates: b } },
      ] };
    }
    const src = this.map && this.map.getSource('maneuver');
    if (src) src.setData(this.maneuverData);
  }

  gradient() {
    const p = clamp(this.progress, 0, 0.9999);
    if (p <= 0.0001) return ['interpolate', ['linear'], ['line-progress'], 0, '#2f5bff', 1, '#2f5bff'];
    return ['step', ['line-progress'], 'rgba(130,140,160,0.55)', p, '#2f5bff'];
  }

  setProgress(p) {
    this.progress = p;
    if (this.map && this.map.getLayer('route-line')) this.map.setPaintProperty('route-line', 'line-gradient', this.gradient());
  }

  async setMode(mode) {
    if (mode === this.mode && this.map) return;
    this.mode = mode;
    await this.ready;
    const style = await this.styleFor(mode);
    this.map.setStyle(style, { diff: false });
  }

  setRoutes(routes, activeId) {
    this.routeData = {
      type: 'FeatureCollection',
      features: routes.map((r) => ({ type: 'Feature', properties: { id: r.id, active: r.id === activeId }, geometry: { type: 'LineString', coordinates: r.coords } }))
        .sort((a, b) => (a.properties.active ? 1 : 0) - (b.properties.active ? 1 : 0)),
    };
    const src = this.map && this.map.getSource('routes');
    if (src) src.setData(this.routeData);
  }

  clearRoutes() { this.setRoutes([], null); this.setProgress(0); this.setManeuver(null); }

  fitRoutes(routes, padding) {
    const all = routes.flatMap((r) => r.coords);
    if (!all.length) return;
    const b = bbox(all);
    this.map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); // la marge du suivi s'ajouterait à celle-ci et plus rien ne tiendrait
    this.map.fitBounds(b, { padding, pitch: 35, bearing: 0, duration: 900, maxZoom: 16.5 });
  }

  setCar(spec) { this.carLayer.setSpec(spec); this.requestRepaint(); }

  carScale(lat, zoom, targetPx) {
    const mpp = metersPerPixel(lat, zoom);
    const L = (this.carLayer.car && this.carLayer.car.userData.spec.L) || 4.2;
    return clamp((targetPx * mpp) / L, 1, 40);
  }

  setCarPose(lngLat, heading, targetPx, anim) {
    if (!this.map) return;
    const z = this.map.getZoom();
    this.carLayer.pose = { lngLat, heading, scale: this.carScale(lngLat[1], z, targetPx) };
    if (anim) this.carLayer.anim = anim;
    this.requestRepaint();
  }

  hideCar() { this.carLayer.pose = null; this.requestRepaint(); }
}

export { maplibregl };

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
