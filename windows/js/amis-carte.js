// Les voitures des amis : sur la carte (marqueurs) et dans la rue en 3D. Entre deux positions, elles avancent à leur vitesse.
import { esc } from './ui.js';
import { icon } from './icons.js';
import { amis } from './amis.js';
import { vue } from './vue.js';
import { maplibregl } from './map.js';

const marques = new Map();
let carte = null;

function avance(e) {
  const s = Math.min(6, (Date.now() - e.recu) / 1000), d = e.vitesse > 1 ? e.vitesse * s : 0, r = ((e.cap || 0) * Math.PI) / 180, [x, y] = e.coord;
  return [x + (Math.sin(r) * d) / (111320 * Math.cos((y * Math.PI) / 180)), y + (Math.cos(r) * d) / 110540];
}
export function brancheAmisCarte(map, touche) {
  carte = map;
  amis.sur((e) => { if (e.type === 'positions' || e.type === 'liste' || e.type === 'salut') dessine(touche); });
  setInterval(() => dessine(touche), 1000);
}
function dessine(touche) {
  const la = amis.proches(null).filter((a) => a.etat), vus = new Set(la.map((a) => a.id));
  for (const a of la) {
    const cle = a.nom + (a.car || {}).color; let m = marques.get(a.id);
    if (!m || m.cle !== cle) {
      if (m) m.mk.remove();
      const el = document.createElement('button'); el.className = 'amk'; el.setAttribute('aria-label', `${a.nom} sur la carte`);
      el.innerHTML = `<span class="amk-v" style="--c:${esc((a.car || {}).color || '#27d7e8')}">${icon('car', 18)}</span><b>${esc(a.nom)}</b>`;
      el.onclick = (ev) => { ev.stopPropagation(); touche && touche(a); };
      m = { cle, el, mk: new maplibregl.Marker({ element: el }).setLngLat(a.etat.coord).addTo(carte) }; marques.set(a.id, m);
    }
    m.mk.setLngLat(avance(a.etat));
  }
  for (const [id, m] of marques) if (!vus.has(id)) { m.mk.remove(); marques.delete(id); }
  if (vue.rue) vue.rue.metsAmis(la.map((a) => ({ id: a.id, name: a.nom, coord: avance(a.etat), cap: a.etat.cap, vitesse: a.etat.vitesse, car: a.car || {}, couleur: a.couleur, salut: a.etat.salut })));
}
