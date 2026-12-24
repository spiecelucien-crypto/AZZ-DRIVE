// Ligne réellement suivie sur la chaussée : la bande de droite, puis celle de gauche à l'approche d'un virage à gauche.
// Le trajet passe par l'axe des rues ; ici on le décale dans la bonne bande et on arrondit les virages.
const PAS = 2.5, TROU = -99; // mètres entre deux points ; place encore inconnue
export const adouci = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

export class Chemin {
  // P : points du trajet en mètres, cum : distances cumulées, gauches : distances des virages à gauche, ou : (x, z, cap, distance) -> tronçon de rue
  // ecart : jusqu'où l'axe de la rue peut s'éloigner du trajet et rester la même rue
  constructor(P, cum, gauches, ou, ecart = 2.5) {
    this.ecart = ecart;
    this.P = P; this.cum = cum; this.fin = cum[cum.length - 1]; this.gauches = gauches; this.ou = ou;
    const n = (this.n = Math.ceil(this.fin / PAS) + 1);
    this.dec = new Float32Array(n).fill(TROU); this.gau = new Float32Array(n); this.nb = new Uint8Array(n).fill(1); this.un = new Int8Array(n).fill(-1); this.X = new Float32Array(n).fill(NaN); this.Z = new Float32Array(n); this.B = new Map(); this.M = new Map(); this.version = 0;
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
    if (this.dec[k] === TROU) { const b = this.base(k), s = this.ou(b[0], b[1], (Math.atan2(b[2], -b[3]) * 180) / Math.PI, k * PAS); if (!s) return null; let l = (s.z - b[1]) * b[2] - (s.x - b[0]) * b[3]; if (Math.abs(l) > this.ecart) l = 0; this.dec[k] = s.dec + l; this.gau[k] = s.gau + l; this.nb[k] = s.nb || 1; this.un[k] = s.un ? 1 : 0; }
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
  largeur(k) { return this.nb[k] > 1 ? (this.dec[k] - this.gau[k]) / (this.nb[k] - 1) : 0; } // d'une bande, quand il y en a plusieurs dans notre sens
  // Demi-longueur du lissage, en pas : à 120 km/h, une bande de plus ou de moins se prend en douceur
  etale(k) { let r = 0; for (let i = -10; i <= 10; i += 5) { const j = Math.max(0, Math.min(this.n - 1, k + i)); if (this.un[j] === 1 && this.largeur(j) > 3.3) r++; } return 4 + Math.round(r * 1.6); }
  decal(k) { let t = 0, n = 0; for (let e = this.etale(k), i = -e; i <= e; i++) { const p = this.place(k + i); if (p !== null) { t += p; n++; } } return n ? t / n : 0; }
  // De notre place à la bande b, en mètres vers la gauche (0 : la plus à droite) ; b peut tomber entre deux bandes
  versBande(k, b) {
    let t = 0, n = 0; for (let i = -4; i <= 4; i++) { const j = Math.max(0, Math.min(this.n - 1, k + i)), p = this.place(j); if (p !== null) { t += p - this.dec[j] + Math.min(b, this.nb[j] - 1) * this.largeur(j); n++; } } return n ? t / n : 0;
  }
  // Sur combien de mètres la bande b reste-t-elle libre devant s ? Elle s'arrête là où la route se resserre ou quand nous passons à gauche pour tourner
  libre(s, b, max) { for (let k = Math.max(0, Math.floor(s / PAS)), f = Math.min(this.n - 1, Math.ceil((s + max) / PAS)); k <= f; k += 2) { const p = this.place(k); if (p !== null && (this.nb[k] <= b || Math.abs(p - this.dec[k]) > 0.3)) return Math.max(0, k * PAS - s); } return max; }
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
  // La même route suivie dans la bande b ; à 0, on suit notre propre ligne
  bande(s, b) {
    const p = this.pose(s), u = Math.max(0, Math.min(this.n - 1.001, s / PAS)), k = Math.floor(u), q = Math.min(1, b), a = q * this.versBande(k, Math.max(1, b)), c = q * this.versBande(k + 1, Math.max(1, b)), g = a + (c - a) * (u - k), e = (c - a) / PAS, x = p.ux + p.uz * e, z = p.uz - p.ux * e, L = Math.hypot(x, z);
    return { x: p.x + p.uz * g, z: p.z - p.ux * g, ux: x / L, uz: z / L };
  }
  // Une voiture entière à s mètres du départ, dans la bande b : ses deux essieux sont sur la ligne, elle pivote donc comme une vraie, sans à-coup
  voiture(s, b = 0, demi = 1.35) {
    const f = (u) => (b ? this.bande(u, b) : this.pose(u)), p = f(s - demi), q = f(s + demi), L = Math.hypot(q.x - p.x, q.z - p.z), w = adouci((L / demi - 0.5) / 0.9), m = w < 1 ? f(s) : p; // dans une épingle, les deux essieux se rejoignent : on garde alors la direction de la route
    const x = ((q.x - p.x) / (L || 1)) * w + m.ux * (1 - w), z = ((q.z - p.z) / (L || 1)) * w + m.uz * (1 - w), n = Math.hypot(x, z) || 1; return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, ux: x / n, uz: z / n };
  }
  // Position et cap à s mètres du départ
  pose(s) {
    const u = Math.max(0, Math.min(this.n - 1.001, s / PAS)), k = Math.floor(u), t = u - k, i = [k - 1, k, k + 1, k + 2].map((q) => this.point(q)), t2 = t * t, t3 = t2 * t;
    const c = (A) => { const a = A[i[0]], b = A[i[1]], d = A[i[2]], e = A[i[3]]; return [0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (3 * b - a - 3 * d + e) * t3), 0.5 * (d - a + 2 * (2 * a - 5 * b + 4 * d - e) * t + 3 * (3 * b - a - 3 * d + e) * t2)]; };
    const x = c(this.X), z = c(this.Z), L = Math.hypot(x[1], z[1]) || 1; return { x: x[0], z: z[0], ux: x[1] / L, uz: z[1] / L };
  }
}
