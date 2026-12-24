// L'autre chaussée d'une autoroute ou d'un boulevard à terre-plein : où passent les voitures d'en face.
// Un repère tous les dix mètres de notre trajet, posé sur le tracé réel de cette chaussée.
const PAS = 10;

export class EnVis {
  // ch : notre Chemin ; cherche : (x, z, ux, uz, demi-largeur) -> { x, z, ux, uz, dec, nb, lb } ou null
  constructor(ch, cherche) { this.ch = ch; this.cherche = cherche; this.N = new Map(); }
  // Le décor a changé : les repères trouvés restent bons, on recherche les autres
  rafraichit(tout) { if (tout) this.N.clear(); else for (const [j, r] of this.N) if (!r) this.N.delete(j); }
  repere(j) {
    let r = this.N.get(j); if (r !== undefined) return r;
    const k = j * (PAS / 2.5); if (j < 0 || k >= this.ch.n || this.ch.sens(k) !== 1) return null; // une rue à double sens n'a pas d'autre chaussée
    const b = this.ch.base(k); r = this.cherche(b[0], b[1], b[2], b[3], this.ch.dec[k]); if (r && this.repris(k, r)) r = null; this.N.set(j, r); return r;
  }
  // Après un demi-tour, notre trajet emprunte lui-même cette chaussée : elle n'est pas en face
  repris(k, r) { for (let i = 12; i < 480; i += 2) for (const q of [k - i, k + i]) if (q >= 0 && q < this.ch.n) { const b = this.ch.base(q); if (Math.abs(b[0] - r.x) < 6 && Math.abs(b[1] - r.z) < 6) return true; } return false; }
  // Voiture d'en face à la hauteur s de notre trajet, dans sa bande b ; null s'il n'y a pas d'autre chaussée ici
  pose(s, b) { const p = this.brut(s - 4, b), q = this.brut(s + 4, b); if (!p || !q) return this.brut(s, b); const x = q.x - p.x, z = q.z - p.z, L = Math.hypot(x, z) || 1; return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, ux: p.ux * x + p.uz * z > 0 ? x / L : -x / L, uz: p.ux * x + p.uz * z > 0 ? z / L : -z / L, nb: Math.min(p.nb, q.nb) }; }
  brut(s, b) {
    const u = s / PAS, j = Math.floor(u), t = u - j, A = this.repere(j), B = this.repere(j + 1); if (!A || !B || Math.hypot(A.x - B.x, A.z - B.z) > 24) return null;
    let d = 0, n = 0; for (let i = -1; i <= 2; i++) { const r = this.repere(j + i); if (r) { const q = i < 1 ? 1 - Math.abs(i + t) / 2.5 : 1 - Math.abs(i - t) / 2.5; d += (r.dec - Math.min(b, r.nb - 1) * r.lb) * q; n += q; } } d /= n;
    let x = A.ux + (B.ux - A.ux) * t, z = A.uz + (B.uz - A.uz) * t; const L = Math.hypot(x, z) || 1; x /= L; z /= L;
    return { x: A.x + (B.x - A.x) * t - z * d, z: A.z + (B.z - A.z) * t + x * d, ux: x, uz: z, nb: Math.min(A.nb, B.nb) };
  }
}
