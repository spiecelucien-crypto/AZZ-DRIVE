// Pendant un essai seulement : une amie d'exemple arrive en face, pour montrer ce que l'on voit avec de vrais amis.
import { amis } from './amis.js';
import { pointAlong, headingAhead } from './geo.js';

let t = null;
// along : où nous en sommes ; libre(a, b) : la route est à double sens et connue entre ces deux points
export function lanceExemple(r, along, libre) {
  arreteExemple();
  if (amis.liste.length) return; // de vrais amis sont là : pas d'exemple
  const v = 11; let pos = null, attente = 0, dernier = performance.now();
  amis.exemple = { id: 'exemple', nom: 'Nora (exemple)', couleur: '#30d158', croise: 0, car: { model: 'citadine', vid: 'renault-clio', color: '#c8102e', plate: 'NORA' } };
  const pas = () => {
    const n = performance.now(), dt = Math.min(2, (n - dernier) / 1000), ici = along(); dernier = n;
    if (pos != null) { pos -= v * dt; if (pos < 20 || pos < ici - 180 || pos > ici + 900) { pos = null; attente = 25; amis.etats.delete('exemple'); amis.dit({ type: 'positions' }); } } else {
      attente -= dt; const s = ici + 330; if (attente <= 0 && s < r.length - 20 && libre(ici, s)) pos = s; // elle ne vient que là où deux voitures peuvent se croiser
    }
    if (pos == null) return;
    amis.etats.set('exemple', { coord: pointAlong(r.coords, r.cum, pos).p, cap: (headingAhead(r.coords, r.cum, pos, 10) + 180) % 360, vitesse: v, t: Date.now(), essai: true, recu: Date.now() });
    amis.dit({ type: 'positions' });
  };
  pas(); t = setInterval(pas, 1000);
}
export function arreteExemple() { clearInterval(t); t = null; amis.exemple = null; amis.etats.delete('exemple'); }
