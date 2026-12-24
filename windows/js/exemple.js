// Essai à Mons seulement : une amie d'exemple arrive en face, pour montrer ce que l'on voit avec de vrais amis.
import { amis } from './amis.js';
import { pointAlong, headingAhead, clamp } from './geo.js';

let t = null;
export function lanceExemple(r, along) {
  arreteExemple();
  if (amis.liste.length) return; // de vrais amis sont là : pas d'exemple
  let pos = Math.min(r.length - 30, 650), v = 11, dernier = performance.now();
  amis.exemple = { id: 'exemple', nom: 'Nora (exemple)', couleur: '#30d158', croise: 0, car: { model: 'citadine', vid: 'renault-clio', color: '#c8102e', plate: 'NORA' } };
  const pas = () => {
    const n = performance.now(); pos -= v * Math.min(2, (n - dernier) / 1000); dernier = n;
    if (pos < 20 || pos < along() - 260) pos = clamp(along() + 1500, 40, r.length - 30); // elle repart plus loin, on la recroise
    amis.etats.set('exemple', { coord: pointAlong(r.coords, r.cum, pos).p, cap: (headingAhead(r.coords, r.cum, pos, 10) + 180) % 360, vitesse: v, t: Date.now(), essai: true, recu: Date.now() });
    amis.dit({ type: 'positions' });
  };
  pas(); t = setInterval(pas, 1000);
}
export function arreteExemple() { clearInterval(t); t = null; amis.exemple = null; amis.etats.delete('exemple'); }
