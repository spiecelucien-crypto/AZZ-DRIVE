// Données locales (restent sur l'appareil) : réglages, véhicule, favoris, récents, proches.
import { VEHICLES } from './vehicles.js';

const KEY = 'azzdrive.v1';

const DEFAULTS = {
  onboarded: false,
  name: '',
  car: { model: 'citadine', vid: '', color: '#0d0f13', plate: 'AZZ-DRIVE', nick: 'Ma voiture' },
  mapStyle: 'auto', // auto | nuit | jour | satellite
  voice: true,
  voix: 'jeanne', // personnalité du guidage (js/voix.js)
  voixSysteme: '', // voix de l'appareil choisie pour les personnalités lues
  voixForte: false, // iPhone : parler même en mode silencieux
  mesVoix: [], // voix enregistrées par l'utilisateur
  voiceRate: 1.0,
  showLimits: true,
  limitTolerance: 5,
  avoidTolls: false,
  avoidHighways: false,
  autoShare: false,
  vue: 'derriere', // derriere | conducteur | carte | ensemble
  simSpeed: 1,
  spotifyClientId: '',
  favorites: { home: null, work: null },
  recents: [],
  contacts: [],
  avisSuivi: true, // joindre le suivi en direct au message de départ
  avisBut: true, // écrire la destination dans le message de départ
  amis: [], demandes: [], envoyees: [], moi: null,
  visible: 'toujours', // toujours (application ouverte) | conduite | jamais
  alertesAmis: true,
  musiques: [], // liens Spotify enregistrés
  reportsEnabled: true,
  radarsEnabled: true,
  radarZone: false,
  lastPos: null,
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const d = JSON.parse(raw);
    if (d.camera === 'overview' && !d.vue) d.vue = 'ensemble';
    delete d.camera;
    return { ...structuredClone(DEFAULTS), ...d, car: { ...DEFAULTS.car, ...(d.car || {}) }, favorites: { ...DEFAULTS.favorites, ...(d.favorites || {}) } };
  } catch { return structuredClone(DEFAULTS); }
}

// Voiture choisie dans le garage du site AZZ DRIVE, quand l'application est servie à la même adresse
function duSite(d) {
  try {
    const t = localStorage.getItem('azz-voiture'); if (!t || t === d.duSite) return d;
    const { vid, color, plate } = JSON.parse(t), v = VEHICLES[vid]; d.duSite = t;
    if (v) d.car = { ...d.car, vid, model: v.base, color: /^#[0-9a-f]{6}$/i.test(color) ? color : d.car.color, plate: String(plate || d.car.plate).slice(0, 10) };
  } catch { /* rien à reprendre */ }
  return d;
}

const listeners = new Set();
export const store = {
  data: duSite(load()),
  get(k) { return this.data[k]; },
  set(k, v) { this.data[k] = v; this.save(); listeners.forEach((f) => f(k, v)); },
  patch(k, obj) { this.set(k, { ...this.data[k], ...obj }); },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {} },
  on(f) { listeners.add(f); return () => listeners.delete(f); },
  addRecent(place) {
    const list = (this.data.recents || []).filter((p) => !(Math.abs(p.coord[0] - place.coord[0]) < 1e-4 && Math.abs(p.coord[1] - place.coord[1]) < 1e-4));
    list.unshift({ title: place.title, subtitle: place.subtitle || '', coord: place.coord, t: Date.now() });
    this.set('recents', list.slice(0, 12));
  },
  reset() { localStorage.removeItem(KEY); this.data = structuredClone(DEFAULTS); },
};
