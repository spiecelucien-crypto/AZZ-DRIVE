// D'où viennent les plans : OpenStreetMap par OpenFreeMap, ou le centre de Mons livré avec l'application (?essai=mons).
export const PLAN = { tilejson: 'https://tiles.openfreemap.org/planet', source: null, carte: 'https://tiles.openfreemap.org/styles/liberty', bornes: null };
export const ESSAI = !!globalThis.AZZ_ESSAI || new URLSearchParams(location.search).get('essai') === 'mons'; // essai.html, ou ?essai=mons
if (ESSAI) Object.assign(PLAN, { tilejson: null, carte: null, source: 'essai://{z}/{x}/{y}', bornes: [3.9333, 50.4437, 3.9768, 50.4713], depart: [3.955994, 50.459384] });
// Les quatre tuiles de l'essai tiennent dans un seul fichier texte : tous les hébergeurs le servent, alors que certains refusent les .pbf
let lot = null;
export async function tuileEssai(x, y) {
  lot ||= fetch(new URL('../data/mons/tuiles.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('tuiles absentes'); return r.json(); });
  lot.catch(() => { lot = null; });
  const t = (await lot)[`${x}-${y}`];
  return t ? Uint8Array.from(atob(t), (c) => c.charCodeAt(0)) : null;
}
export const trajetEssai = () => fetch(new URL('../data/mons/trajet.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('trajet absent'); return r.json(); });
