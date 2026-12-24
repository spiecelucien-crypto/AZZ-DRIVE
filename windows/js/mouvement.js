// Mouvements sans à-coup : la position d'un GPS arrive une fois par seconde, l'écran se redessine soixante fois.
const borne = (v, a, b) => Math.max(a, Math.min(b, v));

// Avance le long du trajet. La voiture montrée a sa propre vitesse, qui ne change jamais d'un coup et ne devient jamais négative :
// elle rattrape la position connue en roulant un peu plus vite ou un peu moins vite, comme un conducteur.
export class Allure {
  constructor() { this.v = 0; }
  saute(v) { this.v = v; }
  // s : place montrée ; but : place connue ; vb : vitesse connue. Rend la nouvelle place montrée
  avance(s, but, vb, dt) {
    const e = but - s, voulu = vb < 0.3 && Math.abs(e) < 0.4 ? 0 : Math.max(0, vb + borne(e * 0.7, -0.35 * vb - 1.5, 0.4 * vb + 3)), a = 2.4 + Math.abs(e) * 0.6;
    this.v += borne((voulu - this.v) * (1 - Math.exp(-dt * 3)), -a * 1.7 * dt, a * dt); if (this.v < 0.02 && !voulu) this.v = 0;
    return s + this.v * dt;
  }
}

// Ressort amorti juste ce qu'il faut : rejoint sa cible sans la dépasser, départ et arrivée en douceur. raideur en 1/s
export class Ressort {
  constructor(raideur) { this.k = raideur; this.v = 0; }
  vers(x, but, dt) { return this.pousse(x, but - x, dt); }
  angle(x, but, dt) { return (this.pousse(x, ((but - x + 540) % 360) - 180, dt) + 360) % 360; } // en degrés, par le plus court
  pousse(x, e, dt) { const w = this.k, n = Math.ceil((dt * w) / 0.25), h = dt / n; for (let i = 0; i < n; i++) { this.v += (w * w * e - 2 * w * this.v) * h; x += this.v * h; e -= this.v * h; } return x; }
}
