// Ligne réellement suivie sur la chaussée : la bande de droite, puis celle de gauche à l'approche d'un virage à gauche.
// Le trajet passe par l'axe des rues ; ici on le décale dans la bonne bande et on arrondit les virages.
const PAS = 2.5, TROU = -99; // mètres entre deux points ; place encore inconnue
const adouci = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

export class Chemin {
  // P : points du trajet en mètres, cum : distances cumulées, gauches : distances des virages à gauche, ou : (x, z, cap, distance) -> tronçon de rue
  // ecart : jusqu'où l'axe de la rue peut s'éloigner du trajet et rester la même rue
  constructor(P, cum, gauches, ou, ecart = 2.5) {
    this.ecart = ecart;
    this.P = P; this.cum = cum; this.fin = cum[cum.length - 1]; this.gauches = gauches; this.ou = ou;
    const n = (this.n = Math.ceil(this.fin / PAS) + 1);
    this.dec = new Float32Array(n).fill(TROU); this.gau = new Float32Array(n); this.un = new Int8Array(n).fill(-1); this.X = new Float32Array(n).fill(NaN); this.Z = new Float32Array(n); this.B = new Map(); this.M = new Map(); this.version = 0;
  }
  // Le décor a changé : on garde les places connues, on recalcule les courbes
  rafraichit(tout) { this.version++; this.X.fill(NaN); if (tout) { this.dec.fill(TROU); this.un.fill(-1); } }
  base(k) { // point de l'axe et direction, à k pas du départ
    let b = this.B.get(k); if (b) return b;
    const c = this.cum, s = Math.max(0, Math.min(this.fin, k * PAS)); let i = 0, j = c.length - 2;
    while (i < j) { const m = (i + j + 1) >> 1; if (c[m] <= s) i = m; else j = m - 1; }
    const a = this.P[i], q = this.P[i + 1], L = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, t = (s - c[i]) / (c[i + 1] - c[i] || 1);
    b = [a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t, (q[0] - a[0]) / L, (q[1] - a[1]) / L]; this.B.set(k, b); return b;
  }
  place(k) {
    k = Math.max(0, Math.min(this.n - 1, k));
    if (this.dec[k] === TROU) { const b = this.base(k), s = this.ou(b[0], b[1], (Math.atan2(b[2], -b[3]) * 180) / Math.PI, k * PAS); if (!s) return null; let l = (s.z - b[1]) * b[2] - (s.x - b[0]) * b[3]; if (Math.abs(l) > this.ecart) l = 0; this.dec[k] = s.dec + l; this.gau[k] = s.gau + l; this.un[k] = s.un ? 1 : 0; }
    const s = k * PAS; let g = 0; for (const v of this.gauches) if (s > v - 120 && s < v + 60) g = Math.max(g, s < v ? adouci((s - v + 118) / 48) : 1 - adouci((s - v - 6) / 48));
    return this.dec[k] + (this.gau[k] - this.dec[k]) * g;
  }
  // 0 : rue à double sens, 1 : sens unique, -1 : pas encore connue
  sens(k) { this.place(k); return this.un[Math.max(0, Math.min(this.n - 1, k))]; }
  // Peut-on y croiser quelqu'un ? Oui aussi devant un îlot, où chaque sens a sa branche sur quelques mètres
  croise(k) {
    const u = this.sens(k); if (u !== 1) return u === 0; let i = 1, j = 1;
    while (i < 20 && this.sens(k - i) === 1 && k - i > 0) i++; while (j < 20 && this.sens(k + j) === 1 && k + j < this.n - 1) j++;
    return i + j < 20 && this.sens(k - i) === 0 && this.sens(k + j) === 0;
  }
  decal(k) { let t = 0, n = 0; for (let i = -4; i <= 4; i++) { const p = this.place(k + i); if (p !== null) { t += p; n++; } } return n ? t / n : 0; }
  milieu(k) { // axe de la rue, moyenne sur vingt mètres : la courbe d'un vrai virage, la même dans les deux sens
    k = Math.max(0, Math.min(this.n - 1, k)); let m = this.M.get(k); if (m) return m; let x = 0, z = 0, w = 0;
    for (let i = -4; i <= 4; i++) { const b = this.base(Math.max(0, Math.min(this.n - 1, k + i))), q = 5 - Math.abs(i); x += b[0] * q; z += b[1] * q; w += q; }
    m = [x / w, z / w]; this.M.set(k, m); return m;
  }
  point(k) { // l'axe, puis la bande à côté : deux voitures en sens inverse gardent toujours le même écart
    k = Math.max(0, Math.min(this.n - 1, k));
    if (Number.isNaN(this.X[k])) { const m = this.milieu(k), a = this.milieu(k - 1), b = this.milieu(k + 1), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = this.decal(k); this.X[k] = m[0] - ((b[1] - a[1]) / L) * d; this.Z[k] = m[1] + ((b[0] - a[0]) / L) * d; }
    return k;
  }
  // Position et cap à s mètres du départ
  pose(s) {
    const u = Math.max(0, Math.min(this.n - 1.001, s / PAS)), k = Math.floor(u), t = u - k, i = [k - 1, k, k + 1, k + 2].map((q) => this.point(q)), t2 = t * t, t3 = t2 * t;
    const c = (A) => { const a = A[i[0]], b = A[i[1]], d = A[i[2]], e = A[i[3]]; return [0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (3 * b - a - 3 * d + e) * t3), 0.5 * (d - a + 2 * (2 * a - 5 * b + 4 * d - e) * t + 3 * (3 * b - a - 3 * d + e) * t2)]; };
    const x = c(this.X), z = c(this.Z), L = Math.hypot(x[1], z[1]) || 1; return { x: x[0], z: z[0], ux: x[1] / L, uz: z[1] / L };
  }
}
