// D'où viennent les plans : OpenStreetMap par OpenFreeMap, ou le centre de Mons livré avec l'application (?essai=mons).
export const PLAN = { tilejson: 'https://tiles.openfreemap.org/planet', source: null, carte: 'https://tiles.openfreemap.org/styles/liberty', bornes: null };
export const ESSAI = !!globalThis.AZZ_ESSAI || new URLSearchParams(location.search).get('essai') === 'mons'; // essai.html, ou ?essai=mons
if (ESSAI) Object.assign(PLAN, { tilejson: null, carte: null, source: new URL('../data/mons/', import.meta.url).href + '{z}-{x}-{y}.pbf', bornes: [3.9333, 50.4437, 3.9768, 50.4713], depart: [3.955994, 50.459384] });
export const trajetEssai = () => fetch(new URL('../data/mons/trajet.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('trajet absent'); return r.json(); });
