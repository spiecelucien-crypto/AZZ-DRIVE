// Construit le décor de la rue hors du fil principal : tuiles OpenStreetMap -> murs, toits, chaussées, arbres.
// Repère local en mètres : x vers l'est, z vers le sud, y vers le haut. Une tuile z14 est découpée en 6 x 6 cellules.
import earcut from '../../vendor/earcut.js';
import { decode } from './tuiles.js';
import { MAT, UNI, OUV, SOL, STYLES, FACADES, NEUTRE, teinte } from './couches.js';
import { tuileEssai } from '../plan.js';

const Z = 14, N = 2 ** Z, DIV = 6;
const COUCHES = ['building', 'transportation', 'transportation_name', 'landcover', 'landuse', 'park', 'water', 'waterway', 'poi'];
let O = null; // { lon, lat, kx, ky }
let source = null;
const tuiles = new Map(); // "x/y" -> Promise<tuile préparée>
let besoin = null, enCours = false, lot = 0; // lot : change quand le décor déjà préparé n'est plus bon
const envoyees = new Set();
let poste = () => {}; // renseigné par branche() : messages vers la page

const lonDe = (x) => (x / N) * 360 - 180;
const latDe = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;
const txDe = (lon) => ((lon + 180) / 360) * N;
const tyDe = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N;

function hasard(a, b = 0) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------- Bandes de circulation ----------
// Pose sur la rue : nb (bandes dans mon sens), na (bandes en face), lb (largeur d'une bande), bau, w (demi-largeur),
// g (bord gauche des bandes de mon sens, compté depuis l'axe, positif à droite), dec et gau (milieu de la bande de droite, de celle de gauche).
function bandes(li, cls, un, ramp, connu, long, place) {
  const b = BANDES[cls] || BANDES.minor, voie = cls === 'motorway' || cls === 'trunk';
  let lb = b[0], nb = un ? b[1] : b[2], bau = ramp ? 0 : b[3];
  if (un && !voie && long < 60) nb = 1; // courte branche autour d'un îlot
  if (ramp) nb = 1;
  if (connu) nb = Math.max(1, Math.min(6, connu));
  if (un && nb === 1) lb = ramp ? 4 : 3.5;
  const md = voie && !ramp ? 0.55 : 0.35, na = un ? 0 : nb; let n = nb + na, w = (n * lb + 2 * md + bau) / 2;
  const max = Math.max(1.5, place);
  if (w > max) { // façades trop proches : bandes plus étroites, puis moins nombreuses
    while (n > (un ? 1 : 2) && (2 * max - 2 * md - bau) / n < 2.6) { nb--; n -= un ? 1 : 2; bau = 0; }
    lb = Math.min(lb, Math.max(1.2, (2 * max - 2 * md - bau) / n)); w = Math.min(w, max, (n * lb + 2 * md + bau) / 2);
  }
  li.nb = nb; li.na = un ? 0 : nb; li.lb = lb; li.bau = bau; li.md = md; li.w = w; li.g = un ? -w + md : 0;
  const serre = !un && lb < 1.9; // rue étroite à double sens : chacun se serre sur sa droite
  li.dec = serre ? Math.max(lb / 2, Math.min(1.08, max - 1)) : li.g + (nb - 0.5) * lb; li.gau = serre ? li.dec : li.g + 0.5 * lb;
}
// Bandes connues le long du trajet (Valhalla) : Float32Array de cinq valeurs par tronçon, x0 z0 x1 z1 n
let trajetVoies = null;
// Bandes du trajet à cet endroit ; oppose : on cherche l'autre chaussée d'une route à terre-plein, qui longe le trajet en sens inverse
function voiesEn(x, z, ux, uz, oppose) {
  let d = oppose ? 45 : 5, n = 0;
  trajetVoies.autour(x, z, d, (s) => { const L = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1, c = ((s[2] - s[0]) * ux + (s[3] - s[1]) * uz) / L; if (oppose ? c > -0.9 : Math.abs(c) < 0.8) return; const e = dSeg(x, z, s[0], s[1], s[2], s[3]); if (e < d) { d = e; n = s[4]; } });
  return n;
}
function nbVoies(p, separee) {
  if (!trajetVoies) return 0;
  for (const oppose of separee ? [false, true] : [false]) {
    const c = [0, 0, 0, 0, 0, 0, 0, 0, 0]; let vus = 0;
    parcours(p, 14, 7, (x, z, ux, uz) => { const n = voiesEn(x, z, ux, uz, oppose); if (n) { c[Math.min(8, n)]++; vus++; } });
    if (vus > 1) return c.findIndex((k) => k >= vus * 0.35); // le plus petit nombre courant : les bandes en plus ne servent souvent qu'à tourner
  }
  return 0;
}
// Le trajet passe-t-il à moins de d mètres de ce point ?
function trajetPres(x, z, d) { let o = false; trajetVoies.autour(x, z, d, (s) => { if (!o && dSeg(x, z, s[0], s[1], s[2], s[3]) < d) o = true; }); return o; }

// ---------- Ponts au-dessus de nous ----------
// Un pont que le trajet n'emprunte pas est dressé en vrai : tablier, piles, et un remblai de chaque côté. Sans trajet connu, tout reste à plat.
const TABLIER = 5.6, EPAIS = 0.85, RAMPE = 75;
function enjambe(T, l) { // passe-t-il au-dessus du trajet ou d'une voie rapide, sans être lui-même sur le trajet ?
  if (!trajetVoies || (!l.rail && !l.w)) return false; let croise = false, dessus = 0, n = 0;
  parcours(l.p, 3, 1, (x, z, ux, uz) => {
    n++; let d = 6; trajetVoies.autour(x, z, 6, (s) => { const L = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1, c = Math.abs(((s[2] - s[0]) * ux + (s[3] - s[1]) * uz) / L), e = dSeg(x, z, s[0], s[1], s[2], s[3]); if (e < d && c > 0.85) { d = e; dessus++; } if (e < 2 && c < 0.8) croise = true; });
    if (!croise) T.gR.autour(x, z, 2, (q) => { const r = q[4]; if (r.pont || r.tunnel || r.eau || !/motorway|trunk/.test(r.cls)) return; const L = Math.hypot(q[2] - q[0], q[3] - q[1]) || 1; if (Math.abs(((q[2] - q[0]) * ux + (q[3] - q[1]) * uz) / L) < 0.8 && dSeg(x, z, q[0], q[1], q[2], q[3]) < 2) croise = true; });
  });
  return croise && dessus < n * 0.3;
}
function suite(T, l, bout) { // la route qui prolonge le pont : { l, p } avec p qui s'en éloigne, ou null
  const p = bout ? l.p : retourne(l.p), e = p.length, x = p[e - 2], z = p[e - 1], ux = x - p[e - 4], uz = z - p[e - 3], L = Math.hypot(ux, uz) || 1; let best = null, m = 0.8;
  for (const r of T.routes) { if (r === l || r.eau || !!r.rail !== !!l.rail || !!r.pieton !== !!l.pieton) continue; for (const q of [r.p, retourne(r.p)]) { if (Math.hypot(q[0] - x, q[1] - z) > 1.2) continue; const dx = q[2] - q[0], dz = q[3] - q[1], c = (dx * ux + dz * uz) / L / (Math.hypot(dx, dz) || 1) + (r.cls === l.cls ? 0.1 : 0); if (c > m) { m = c; best = { l: r, p: q }; } } }
  return best || { l: null, p: [x, z, x + (ux / L) * RAMPE, z + (uz / L) * RAMPE] };
}
function leve(T, premier) {
  const file = [premier], vus = new Set(file), rampes = [];
  while (file.length) { const l = file.pop(); for (const bout of [false, true]) { const s = suite(T, l, bout); if (s.l && s.l.pont) { if (!vus.has(s.l)) { if (vus.size > 12) return; vus.add(s.l); file.push(s.l); } } else rampes.push({ p: coupeLigne(s.p, RAMPE)[0], w: s.l ? s.l.w : l.w, l }); } }
  for (const l of vus) { let n = 0, sur = 0; parcours(l.p, 3, 1, (x, z, ux, uz) => { n++; trajetVoies.autour(x, z, 5, (s) => { const L = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1; if (Math.abs(((s[2] - s[0]) * ux + (s[3] - s[1]) * uz) / L) > 0.85 && dSeg(x, z, s[0], s[1], s[2], s[3]) < 5) sur++; }); }); if (sur > n * 0.3) return; }
  for (const r of rampes) { let gene = false; parcours(r.p, 6, 1, (x, z) => { if (trajetPres(x, z, 9)) gene = true; }); if (gene) return; } // le remblai tomberait sur notre route : on laisse à plat
  for (const l of vus) { l.haut = true; l.rampes = rampes.filter((r) => r.l === l); }
}
const BETON = MAT.beton, TALUS = MAT.pre, CHAUSSEE = MAT.bitume;
function face(B, a, b, c, d, nx, ny, nz, mat) { const i = B.n; for (const q of [a, b, c, d]) B.s(q[0], q[1], q[2], nx, ny, nz, 0, 0, mat, 0, NEUTRE); const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz > 0) B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else B.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); }
// Suite de points avec, à chacun, la direction moyenne de la ligne : les morceaux se rejoignent sans fente
function reperes(p) { const o = [], n = p.length / 2; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1) * 2, b = Math.min(n - 1, i + 1) * 2, dx = p[b] - p[a], dz = p[b + 1] - p[a + 1], L = Math.hypot(dx, dz) || 1; o.push([p[i * 2], p[i * 2 + 1], -dz / L, dx / L]); } return o; }
function pont(T, l, ici, B) {
  const R = reperes(decoupe(l.p, 8)), w = Math.max(1.3, l.w) + 0.35, H = TABLIER, bas = H - EPAIS, haut = H + 0.75; let pile = -5, s = 0;
  for (let i = 1; i < R.length; i++) {
    const [ax, az, anx, anz] = R[i - 1], [bx, bz, bnx, bnz] = R[i], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / (L || 1), uz = (bz - az) / (L || 1); s += L; if (!ici((ax + bx) / 2, (az + bz) / 2)) continue;
    const P = (k, y, o) => k ? [bx + bnx * o, y, bz + bnz * o] : [ax + anx * o, y, az + anz * o];
    face(B, P(0, H, -w), P(1, H, -w), P(1, H, w), P(0, H, w), 0, 1, 0, CHAUSSEE); face(B, P(0, bas, -w), P(1, bas, -w), P(1, bas, w), P(0, bas, w), 0, -1, 0, BETON);
    for (const c of [-1, 1]) { const o = w * c, e = (w + 0.2) * c, nx = -uz * c, nz = ux * c; face(B, P(0, bas, e), P(1, bas, e), P(1, haut, e), P(0, haut, e), nx, 0, nz, BETON); face(B, P(0, H, o), P(1, H, o), P(1, haut, o), P(0, haut, o), -nx, 0, -nz, BETON); face(B, P(0, haut, o), P(1, haut, o), P(1, haut, e), P(0, haut, e), 0, 1, 0, BETON); face(B, P(0, bas, o), P(1, bas, o), P(1, bas, e), P(0, bas, e), 0, -1, 0, BETON); }
    if (s - pile > 14 && s > 6 && s < l.LT - 6 && !surRoute(T, bx, bz, l, 1.3)) { pile = s; for (const o of w > 4 ? [-w * 0.55, w * 0.55] : [0]) { const x = bx + bnx * o, z = bz + bnz * o; if (!surRoute(T, x, z, l, 1)) boite(B, x, z, 0.42, 0, bas, ux, uz, BETON, 0); } }
  }
  for (const r of l.rampes) {
    const Q = reperes(decoupe(r.p, 9)), LR = longueur(r.p); let d = 0; const h = (x) => { const t = Math.min(1, x / LR); return H * (1 - t * t * (3 - 2 * t)); };
    for (let i = 1; i < Q.length; i++) {
      const [ax, az, anx, anz] = Q[i - 1], [bx, bz, bnx, bnz] = Q[i], h0 = h(d), h1 = h((d += Math.hypot(bx - ax, bz - az))), v = Math.max(1.3, r.w) + 0.55, va = d < 12 ? Math.max(v, w) : v; if (!ici((ax + bx) / 2, (az + bz) / 2)) continue;
      const P = (k, y, o) => k ? [bx + bnx * o, y, bz + bnz * o] : [ax + anx * o, y, az + anz * o];
      face(B, P(0, h0, -va), P(1, h1, -v), P(1, h1, v), P(0, h0, va), 0, 1, 0, CHAUSSEE);
      for (const c of [-1, 1]) face(B, P(0, h0, va * c), P(1, h1, v * c), P(1, 0, (v + h1 * 1.5) * c), P(0, 0, (va + h0 * 1.5) * c), anx * c * 0.55, 0.83, anz * c * 0.55, TALUS);
      if (i === 1) { const nx = (ax - bx) / (Math.hypot(bx - ax, bz - az) || 1), nz = (az - bz) / (Math.hypot(bx - ax, bz - az) || 1), g = va + h0 * 1.5; face(B, P(0, 0, -va), P(0, 0, va), P(0, h0, va), P(0, h0, -va), nx, 0, nz, BETON); for (const c of [-1, 1]) face(B, P(0, 0, va * c), P(0, 0, g * c), P(0, h0, va * c), P(0, h0, va * c), nx, 0, nz, TALUS); }
    }
  }
}

// Une grande route change de nombre de bandes en chemin : un morceau par nombre, s'il dure au moins 70 mètres
const PAS_VOIES = 14;
function parVoies(p, separee) {
  const v = []; if (!trajetVoies) return [p]; parcours(p, PAS_VOIES, 0, (x, z, ux, uz) => v.push(voiesEn(x, z, ux, uz, false) || (separee ? voiesEn(x, z, ux, uz, true) : 0)));
  const runs = []; for (const n of v) { const d = runs[runs.length - 1]; if (d && (d.n === n || !n)) d.c++; else runs.push({ n, c: 1 }); }
  for (let i; runs.length > 1 && (i = runs.findIndex((q) => q.c < 5 || !q.n)) >= 0;) { const g = runs[i - 1], d = runs[i + 1], a = !g ? d : !d ? g : g.n < d.n ? g : d; a.c += runs[i].c; runs.splice(i, 1); for (let j = runs.length - 1; j > 0; j--) if (runs[j].n === runs[j - 1].n) { runs[j - 1].c += runs[j].c; runs.splice(j, 1); } }
  if (runs.length < 2) return [p];
  const o = []; let reste = p; for (const u of runs.slice(0, -1)) { const [a, b] = coupeLigne(reste, u.c * PAS_VOIES); if (!b) break; o.push(a); reste = b; } o.push(reste); return o;
}
function coupeLigne(p, d) { // deux morceaux, coupés à d mètres du début
  let s = 0; for (let i = 2; i < p.length; i += 2) { const L = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (s + L > d) { const t = Math.max(0.02, Math.min(0.98, (d - s) / L)), x = p[i - 2] + (p[i] - p[i - 2]) * t, z = p[i - 1] + (p[i + 1] - p[i - 1]) * t; return [[...p.slice(0, i), x, z], [x, z, ...p.slice(i)]]; } s += L; }
  return [p, null];
}
const longueur = (p) => { let L = 0; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return L; };
const tourne = (p) => { let t = 0; for (let i = 4; i < p.length; i += 2) { const a = Math.atan2(p[i - 1] - p[i - 3], p[i - 2] - p[i - 4]), b = Math.atan2(p[i + 1] - p[i - 1], p[i] - p[i - 2]); let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d; t += d; } return t; }; // somme des virages, en radians
const retourne = (p) => { const o = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };

// ---------- Grilles de recherche ----------
class Grille {
  constructor(pas) { this.pas = pas; this.m = new Map(); }
  cle(i, j) { return i * 73856093 + j; }
  ajoute(x0, z0, x1, z1, v) {
    const p = this.pas;
    for (let i = Math.floor(x0 / p); i <= Math.floor(x1 / p); i++) for (let j = Math.floor(z0 / p); j <= Math.floor(z1 / p); j++) {
      const k = this.cle(i, j); const l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]);
    }
  }
  autour(x, z, r, f) {
    const p = this.pas;
    for (let i = Math.floor((x - r) / p); i <= Math.floor((x + r) / p); i++) for (let j = Math.floor((z - r) / p); j <= Math.floor((z + r) / p); j++) {
      const l = this.m.get(this.cle(i, j)); if (l) for (const v of l) f(v);
    }
  }
}

function dSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  let t = L ? ((px - ax) * dx + (pz - az) * dz) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
function dedans(px, pz, r) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    if ((r[i + 1] > pz) !== (r[j + 1] > pz) && px < ((r[j] - r[i]) * (pz - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  }
  return c;
}
function aire(r) { let s = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) s += (r[j] - r[i]) * (r[j + 1] + r[i + 1]); return s / 2; }

// ---------- Préparation d'une tuile ----------
async function charge(x, y) {
  if (source.startsWith('essai:')) return tuileEssai(x, y);
  const url = source.replace('{z}', Z).replace('{x}', x).replace('{y}', y);
  for (let essai = 0; ; essai++) {
    try {
      const r = await fetch(url);
      if (r.status === 404 || r.status === 204 || /html/.test(r.headers.get('content-type') || '')) return null; // pas de tuile ici
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) { if (essai >= 2) throw e; await new Promise((f) => setTimeout(f, 600 * (essai + 1))); }
  }
}

function tuile(x, y) {
  const k = `${x}/${y}`;
  if (!tuiles.has(k)) {
    if (tuiles.size > 11) tuiles.delete(tuiles.keys().next().value);
    const p = charge(x, y).then((b) => prepare(x, y, b));
    p.catch(() => tuiles.delete(k));
    tuiles.set(k, p);
  }
  return tuiles.get(k);
}

const LARGE = { service: 3.8, track: 2.6, busway: 4 }; // largeurs entières des petites voies, en mètres
// Bandes de circulation : largeur d'une bande, nombre dans un sens unique, nombre par sens en double sens, bande d'arrêt d'urgence.
// OpenStreetMap donne la classe et le sens ; le nombre exact vient du trajet quand il est connu (voir T.nbVoies).
const BANDES = { motorway: [3.6, 2, 1, 2.6], trunk: [3.4, 2, 1, 0], primary: [3.3, 2, 1, 0], secondary: [3.2, 2, 1, 0], tertiary: [3.1, 1, 1, 0], minor: [2.9, 1, 1, 0] };

function prepare(tx, ty, octets) {
  const X0 = (lonDe(tx) - O.lon) * O.kx, X1 = (lonDe(tx + 1) - O.lon) * O.kx;
  const Z0 = (O.lat - latDe(ty)) * O.ky, Z1 = (O.lat - latDe(ty + 1)) * O.ky;
  const T = { tx, ty, X0, X1, Z0, Z1, bat: [], routes: [], sols: [], poi: [], parCellule: new Map() };
  if (!octets) return T;
  const L = decode(octets, COUCHES);
  const conv = (r, e) => { const o = new Float64Array(r.length); for (let i = 0; i < r.length; i += 2) { o[i] = X0 + (r[i] / e) * (X1 - X0); o[i + 1] = Z0 + (r[i + 1] / e) * (Z1 - Z0); } return o; };
  const polys = (f) => { // regroupe anneaux extérieurs et trous
    const out = [];
    for (const r of f.g) {
      if (r.length < 6) continue;
      let n = r.length; if (r[0] === r[n - 2] && r[1] === r[n - 1]) n -= 2;
      const c = conv(r.slice(0, n), f.e); const a = aire(c);
      if (Math.abs(a) < 0.5) continue;
      if (!out.length || Math.sign(a) === out[0].s) out.push({ s: Math.sign(a), a: Math.abs(a), r: [c] });
      else out[out.length - 1].r.push(c);
    }
    return out;
  };

  // Bâtiments
  const gB = new Grille(24), gM = new Grille(16);
  for (const f of L.building || []) {
    if (f.p.hide_3d) continue;
    for (const po of polys(f)) {
      const r = po.r[0];
      let cx = 0, cz = 0, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (let i = 0; i < r.length; i += 2) { cx += r[i]; cz += r[i + 1]; x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
      cx /= r.length / 2; cz /= r.length / 2;
      const b = { r, trous: po.r.slice(1), sens: po.s, a: po.a, cx, cz, x0, z0, x1, z1, h: f.p.render_height ?? 5, bas: f.p.render_min_height || 0, couleur: f.p.colour, id: hasard(Math.round(cx * 7), Math.round(cz * 7)) };
      b.dehors = cx < X0 || cx >= X1 || cz < Z0 || cz >= Z1;
      T.bat.push(b);
      gB.ajoute(x0, z0, x1, z1, b);
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) gM.ajoute(Math.min(r[i], r[j]), Math.min(r[i + 1], r[j + 1]), Math.max(r[i], r[j]), Math.max(r[i + 1], r[j + 1]), [r[j], r[j + 1], r[i], r[i + 1]]);
    }
  }
  T.gB = gB;
  T.libre = (x, z, max = 12) => { let d = max; gM.autour(x, z, max, (e) => { d = Math.min(d, dSeg(x, z, e[0], e[1], e[2], e[3])); }); return d; };
  T.dansBat = (x, z, sauf) => { let v = null; gB.autour(x, z, 0.1, (b) => { if (b !== sauf && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && dedans(x, z, b.r)) v = b; }); return v; };

  // Noms de rue
  const noms = new Grille(40);
  T.noms = [];
  for (const f of L.transportation_name || []) {
    const n = f.p['name:latin'] || f.p.name; if (!n) continue;
    let k = T.noms.indexOf(n); if (k < 0) k = T.noms.push(n) - 1;
    for (const g of f.g) { const p = conv(g, f.e); for (let i = 2; i < p.length; i += 2) noms.ajoute(Math.min(p[i], p[i - 2]), Math.min(p[i + 1], p[i - 1]), Math.max(p[i], p[i - 2]), Math.max(p[i + 1], p[i - 1]), [p[i - 2], p[i - 1], p[i], p[i + 1], k]); }
  }
  const nomEn = (x, z) => { let d = 5, k = -1; noms.autour(x, z, 5, (s) => { const e = dSeg(x, z, s[0], s[1], s[2], s[3]); if (e < d) { d = e; k = s[4]; } }); return k; };

  // Chaussées
  const gR = new Grille(40);
  for (const f of L.transportation || []) {
    if (f.t !== 2) { if (f.t === 3) for (const po of polys(f)) T.sols.push({ po, c: SOL.dalle, o: 1 }); continue; }
    let cls = f.p.class || 'minor';
    if (cls === 'street') cls = 'minor';
    if (/_construction$/.test(cls) || cls === 'ferry' || cls === 'aerialway') continue;
    const sousTerre = f.p.brunnel === 'tunnel'; // trop court, c'est un simple passage sous un pont : la rue reste dessinée
    const rail = cls === 'rail' || cls === 'transit' || cls === 'tram';
    const tram = cls === 'tram' || f.p.subclass === 'tram' || f.p.subclass === 'light_rail';
    const pieton = cls === 'path' || cls === 'pedestrian';
    const zone = pieton && (f.p.subclass === 'pedestrian' || cls === 'pedestrian');
    const w = rail ? 3.2 : pieton ? (zone ? 5 : f.p.subclass === 'steps' ? 1.6 : 1.8) : LARGE[cls] || 0; // 0 : largeur calculée par bandes()
    const un = f.p.oneway === 1 || f.p.oneway === -1 || cls === 'motorway';
    for (const g of f.g) {
      let p = nettoie(conv(g, f.e));
      if (p.length < 4) continue;
      if (f.p.oneway === -1) p = retourne(p); // le tracé suit toujours le sens de circulation
      const grande = /motorway|trunk|primary|secondary/.test(cls), separee = grande && un && !f.p.ramp;
      let avant = null;
      for (p of grande && !f.p.ramp ? parVoies(p, separee) : [p]) {
        const LT = longueur(p), tunnel = sousTerre && LT > 35, li = { p, LT, cls, marche: cls === 'path' && f.p.subclass === 'footway' || zone, w: w / 2, un, rail, tram, pieton, zone, tunnel, ramp: !!f.p.ramp, pont: f.p.brunnel === 'bridge', non: f.p.surface === 'unpaved' };
        if (!rail && !tunnel) {
          const s = []; let urbain = 0, nb = 0;
          parcours(p, 9, 4, (x, z) => { const d = T.libre(x, z, 14); s.push(d); nb++; if (d < 13) urbain++; });
          s.sort((a, b) => a - b);
          const c = s.length ? s[Math.floor(s.length * 0.2)] : 14;
          li.urbain = nb ? urbain / nb : 0;
          li.c = c;
          if (pieton) li.w = Math.max(0.8, Math.min(li.w, c)); else if (w) li.w = Math.max(1.5, Math.min(li.w, c - 0.75)); else bandes(li, cls, un, f.p.ramp, nbVoies(p, separee), LT, li.urbain > 0.2 ? c - 0.75 : 99);
          const trot = !pieton && li.urbain > 0.25 && !/motorway|trunk|service|track/.test(cls);
          li.tr = trot ? Math.max(0.6, c < 6.5 ? c - li.w + 0.4 : 1.9) : 0;
          // Bandes de stationnement, seulement s'il reste la place entre la chaussée et les façades
          const ou = trot && LT > 34 && !(un && LT / (tourne(p) || 0.01) < 45) && // jamais sur un rond-point
            /minor|tertiary/.test(cls) && c > li.w + 3.4;
          li.pd = ou ? 2.05 : 0; li.pg = ou && hasard(Math.round(p[0] * 3), Math.round(p[1] * 3)) < (un ? 0.7 : 0.5) ? 2.05 : 0;
        } else { li.urbain = 0; if (!rail && !pieton && !w) bandes(li, cls, un, f.p.ramp, nbVoies(p, separee), LT, 99); }
        T.routes.push(li);
        for (let i = 2; i < p.length; i += 2) {
          const seg = [p[i - 2], p[i - 1], p[i], p[i + 1], li];
          if (!tunnel || !rail) gR.ajoute(Math.min(p[i], p[i - 2]), Math.min(p[i + 1], p[i - 1]), Math.max(p[i], p[i - 2]), Math.max(p[i + 1], p[i - 1]), seg);
        }
        if (avant && Math.abs(avant.w - li.w) > 0.5) { if (avant.w < li.w) avant.apres = li.w; else li.avant = avant.w; } // la chaussée s'élargit ou se resserre en biseau
        avant = li;
      }
    }
  }
  T.gR = gR; T.nomEn = nomEn;
  for (const l of T.routes) if (l.pont && !l.haut && !l.tunnel && enjambe(T, l)) leve(T, l);
  // Passages piétons : là où un chemin piéton d'OpenStreetMap traverse une rue
  T.gZ = new Grille(20);
  for (const l of T.routes) if (l.marche && !l.tunnel && !l.pont) for (let i = 2, p = l.p; i < p.length; i += 2) {
    const ax = p[i - 2], az = p[i - 1], bx = p[i], bz = p[i + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    gR.autour((ax + bx) / 2, (az + bz) / 2, L / 2 + 1, (q) => {
      const r = q[4]; if (!r.nb || r.tunnel || r.pont || r.cls === 'motorway' || r.urbain < 0.1) return;
      const ex = q[2] - q[0], ez = q[3] - q[1], D = dx * ez - dz * ex, M = Math.hypot(ex, ez); if (Math.abs(D) < 0.75 * L * M) return;
      const t = ((q[0] - ax) * ez - (q[1] - az) * ex) / D, u = ((q[0] - ax) * dz - (q[1] - az) * dx) / D; if (t < 0 || t > 1 || u < 0 || u > 1) return;
      const x = ax + dx * t, z = az + dz * t; let seul = true; T.gZ.autour(x, z, 9, (o) => { if (Math.hypot(o[0] - x, o[1] - z) < 8) seul = false; });
      if (seul) T.gZ.ajoute(x, z, x, z, [x, z, ex / M, ez / M, r]);
    });
  }
  T.route = (x, z, r, auto) => { let d = r, s = null; gR.autour(x, z, r, (q) => { if (q[4].rail || (auto && (q[4].pieton && !q[4].zone || q[4].cls === 'service' || q[4].tunnel))) return; const e = dSeg(x, z, q[0], q[1], q[2], q[3]); if (e < d) { d = e; s = q; } }); return s && { d, s }; };

  // Sols : un champ sur deux est labouré, les autres sont verts
  const labour = (f) => { const g = f.g[0]; return hasard(g[0] | 0, (g[1] | 0) + g.length) < 0.5; };
  const sol = (nom, f) => {
    const c = f.p.class;
    if (nom === 'water') return [SOL.eau, 3];
    if (nom === 'landcover') return c === 'farmland' ? [labour(f) ? SOL.champ : SOL.pre, 1] : c === 'sand' ? [SOL.sable, 1] : c === 'wood' ? [SOL.foret, 1] : c === 'rock' || c === 'ice' ? [SOL.gravier, 1] : [SOL.herbe, 2];
    if (nom === 'park') return null;
    if (/residential|suburb|quarter|neighbourhood/.test(c)) return [SOL.jardin, 0];
    if (/commercial|retail|industrial|school|university|college|hospital|railway|bus_station|garages/.test(c)) return [c === 'railway' ? SOL.gravier : SOL.cour, 0.5];
    if (/pitch|playground|stadium|cemetery/.test(c)) return [c === 'cemetery' ? SOL.gravier : SOL.herbe, 2];
    return null;
  };
  for (const nom of ['landuse', 'landcover', 'water']) for (const f of L[nom] || []) {
    if (f.t !== 3 || f.p.brunnel === 'tunnel') continue;
    const s = sol(nom, f); if (!s) continue;
    for (const po of polys(f)) T.sols.push({ po, c: s[0], o: s[1], bois: f.p.class === 'wood', parc: nom === 'landcover' && s[0] === SOL.herbe && f.p.subclass === 'park' });
  }
  for (const f of L.waterway || []) if (f.t === 2 && f.p.brunnel !== 'tunnel') for (const g of f.g) T.routes.push({ p: nettoie(conv(g, f.e)), cls: 'eau', w: f.p.class === 'river' || f.p.class === 'canal' ? 5 : 1.1, eau: true });
  T.sols.sort((a, b) => a.o - b.o);
  for (const s of T.sols) { const r = s.po.r[0]; s.x0 = s.z0 = 1e9; s.x1 = s.z1 = -1e9; for (let i = 0; i < r.length; i += 2) { s.x0 = Math.min(s.x0, r[i]); s.x1 = Math.max(s.x1, r[i]); s.z0 = Math.min(s.z0, r[i + 1]); s.z1 = Math.max(s.z1, r[i + 1]); } }
  for (const f of L.poi || []) if (f.t === 1 && f.p.name) { const p = conv(f.g[0], f.e); T.poi.push({ x: p[0], z: p[1], n: f.p['name:latin'] || f.p.name, c: f.p.class, r: f.p.rank || 99 }); }

  estime(T);
  const c = (v, a, b) => Math.max(0, Math.min(DIV - 1, Math.floor(((v - a) / (b - a)) * DIV)));
  T.cellule = (x, z) => c(x, X0, X1) + c(z, Z0, Z1) * DIV;
  for (const b of T.bat) { if (b.dehors) continue; const k = T.cellule(b.cx, b.cz); if (!T.parCellule.has(k)) T.parCellule.set(k, []); T.parCellule.get(k).push(b); }
  return T;
}

function nettoie(p) {
  const o = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) if (Math.hypot(p[i] - o[o.length - 2], p[i + 1] - o[o.length - 1]) > 0.4) o.push(p[i], p[i + 1]);
  return o;
}
function parcours(p, pas, debut, f) {
  let reste = debut;
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], L = Math.hypot(dx, dz);
    if (!L) continue;
    while (reste <= L) { f(p[i - 2] + (dx * reste) / L, p[i - 1] + (dz * reste) / L, dx / L, dz / L, i); reste += pas; }
    reste -= L;
  }
}

// Hauteurs : celle d'OpenStreetMap quand elle existe, sinon une estimation d'après la surface et le voisinage.
function estime(T) {
  for (const b of T.bat) {
    const alea = b.id;
    let mitoyen = 0, per = 0;
    const r = b.r;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], L = Math.hypot(dx, dz); if (L < 1) continue; per += L;
      const nx = (dz / L) * b.sens, nz = (-dx / L) * b.sens;
      const mx = (r[i] + r[j]) / 2, mz = (r[i + 1] + r[j + 1]) / 2;
      const v = T.dansBat(mx + nx * 0.7, mz + nz * 0.7, b); if (v && v.a > 32) mitoyen++;
    }
    let voisins = 0; T.gB.autour(b.cx, b.cz, 24, () => { voisins++; });
    const dense = mitoyen > 0 && voisins > 34;
    b.mitoyen = mitoyen; b.dense = dense;
    const connu = b.h !== 5 && b.h > 1;
    const route = T.route(b.cx, b.cz, 45, true);
    b.route = route;
    // Orientation : axe du bâtiment le plus parallèle à la rue
    let ux = 1, uz = 0, best = 1e18;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], L = Math.hypot(dx, dz); if (L < 1.5) continue;
      const vx = dx / L, vz = dz / L;
      let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9;
      for (let k = 0; k < r.length; k += 2) { const p = r[k] * vx + r[k + 1] * vz, q = -r[k] * vz + r[k + 1] * vx; a0 = Math.min(a0, p); a1 = Math.max(a1, p); c0 = Math.min(c0, q); c1 = Math.max(c1, q); }
      const s = (a1 - a0) * (c1 - c0);
      if (s < best - 0.01) { best = s; ux = vx; uz = vz; b.la = a1 - a0; b.lc = c1 - c0; }
    }
    let ex = ux, ez = uz, long = b.la >= b.lc;
    if (route) { const s = route.s, L = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1; const rx = (s[2] - s[0]) / L, rz = (s[3] - s[1]) / L; if (Math.abs(rx * ux + rz * uz) < 0.707) { ex = -uz; ez = ux; long = !long; } }
    if (mitoyen === 0 && !long && Math.max(b.la, b.lc) > Math.min(b.la, b.lc) * 1.35) { const t = ex; ex = -ez; ez = t; } // maison isolée : faîte dans la longueur
    b.ex = ex; b.ez = ez;
    let toit = 'plat', eaves, style;
    if (b.bas > 0) { eaves = Math.max(b.h, b.bas + 2.5); style = STYLES.pierre; }
    else if (b.a < 30) { eaves = connu && b.h < 5 ? b.h : 2.5 + alea * 0.5; style = alea < 0.5 ? STYLES.abri : STYLES.briqueRouge; }
    else if (b.a < 300) {
      const niv = connu ? 0 : dense ? (alea < 0.22 ? 2 : alea < 0.86 ? 3 : 4) : mitoyen ? (alea < 0.75 ? 2 : 3) : alea < 0.55 ? 1.6 : 2;
      eaves = connu ? b.h : niv * 2.95 + 0.35;
      toit = connu && b.h > 15 ? 'plat' : alea * 7.3 % 1 < (dense ? 0.9 : 0.93) ? 'pente' : 'plat';
      const s = (alea * 17.7) % 1;
      style = s < 0.34 ? STYLES.briqueRouge : s < 0.52 ? STYLES.briqueBrune : s < 0.62 ? STYLES.briqueJaune : s < 0.82 ? STYLES.enduit : s < 0.93 ? STYLES.enduitGris : STYLES.pierre;
    } else if (b.a < 1100) {
      eaves = connu ? b.h : dense ? 9.4 + Math.floor(alea * 2.4) * 3 : 5 + alea * 3;
      toit = !connu && dense && alea < 0.5 ? 'pente' : 'plat';
      const s = (alea * 17.7) % 1;
      style = !dense && !connu && s < 0.4 ? STYLES.bardage : s < 0.3 ? STYLES.briqueRouge : s < 0.5 ? STYLES.pierre : s < 0.75 ? STYLES.enduit : STYLES.moderne;
    } else { eaves = connu ? b.h : 7 + alea * 3; const s = (alea * 17.7) % 1; style = eaves > 12 ? (s < 0.5 ? STYLES.moderne : STYLES.pierre) : dense || s < 0.35 ? STYLES.briqueRouge : STYLES.bardage; }
    if (eaves > 26) style = alea < 0.6 ? STYLES.moderne : STYLES.enduitGris;
    // Toit en pente : f(p) = égout + pente x (D - |distance au faîte|)
    if (toit === 'pente') {
      const nx = -ez, nz = ex; let q0 = 1e9, q1 = -1e9;
      for (let k = 0; k < r.length; k += 2) { const q = r[k] * nx + r[k + 1] * nz; q0 = Math.min(q0, q); q1 = Math.max(q1, q); }
      const D = (q1 - q0) / 2; const mont = Math.min(D * (0.62 + alea * 0.22), 4.4);
      if (connu) eaves = Math.max(2.6, b.h - mont);
      b.toit = { nx, nz, q: (q0 + q1) / 2, D, k: mont / D, mont };
    }
    b.e = eaves; b.style = style; b.haut = eaves;
  }
}

// ---------- Tampons ----------
class Tampon {
  constructor(n) { this.n = 0; this.pos = new Float32Array(n * 3); this.nor = new Int8Array(n * 4); this.uv = new Float32Array(n * 2); this.inf = new Uint8Array(n * 4); this.col = new Uint8Array(n * 4); this.idx = []; }
  grandit() { const g = (a) => { const b = new a.constructor(a.length * 2); b.set(a); return b; }; this.pos = g(this.pos); this.nor = g(this.nor); this.uv = g(this.uv); this.inf = g(this.inf); this.col = g(this.col); }
  s(x, y, z, nx, ny, nz, u, v, mat, graine, c, ouv = 0, large = 0) { // ouv : fenêtre ou porte de la travée ; large : largeur de la travée, en pas de 2,5 cm
    const i = this.n++; if (i * 3 >= this.pos.length) this.grandit();
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.nor[i * 4] = nx * 127; this.nor[i * 4 + 1] = ny * 127; this.nor[i * 4 + 2] = nz * 127;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    this.inf[i * 4] = mat; this.inf[i * 4 + 1] = graine; this.inf[i * 4 + 2] = ouv; this.inf[i * 4 + 3] = large;
    this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2]; this.col[i * 4 + 3] = 255;
    return i;
  }
  // Panneau vertical de a à b, hauteurs indépendantes à chaque bout
  mur(ax, az, bx, bz, y0, ya, yb, nx, nz, u0, u1, v0, va, vb, mat, g, c, sens, ouv = 0, large = 0) {
    if (ouv && (bx - ax) * nz - (bz - az) * nx < 0) [u0, u1] = [u1, u0]; // vue de face, la travée se lit toujours de gauche à droite
    const w = Math.min(255, Math.round(large * 40)), i = this.s(ax, y0, az, nx, 0, nz, u0, v0, mat, g, c, ouv, w); this.s(bx, y0, bz, nx, 0, nz, u1, v0, mat, g, c, ouv, w);
    this.s(bx, yb, bz, nx, 0, nz, u1, vb, mat, g, c, ouv, w); this.s(ax, ya, az, nx, 0, nz, u0, va, mat, g, c, ouv, w);
    if (sens) this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  fini() { return { n: this.n, pos: this.pos.slice(0, this.n * 3), nor: this.nor.slice(0, this.n * 4), uv: this.uv.slice(0, this.n * 2), inf: this.inf.slice(0, this.n * 4), col: this.col.slice(0, this.n * 4), idx: this.n < 65536 ? new Uint16Array(this.idx) : new Uint32Array(this.idx) }; }
}
class Plan { // géométrie au sol, dessinée dans l'ordre d'ajout. m : mètres le long de la rue, écart à l'axe, rang de la bande
  constructor() { this.p = []; this.c = []; this.i = []; this.m = []; }
  s(x, z, c, s = x, o = z, b = -99) { this.p.push(x, 0, z); this.c.push(c); this.m.push(s, o, b); return this.c.length - 1; }
  quad(ax, az, bx, bz, cx, cz, dx, dz, c, m) { // m : trois mesures par coin, ou rien
    const q = [ax, az, bx, bz, cx, cz, dx, dz], i = this.c.length; for (let k = 0; k < 4; k++) if (m) this.s(q[k * 2], q[k * 2 + 1], c, m[k * 3], m[k * 3 + 1], m[k * 3 + 2]); else this.s(q[k * 2], q[k * 2 + 1], c);
    const f = (bx - ax) * (dz - az) - (bz - az) * (dx - ax) > 0; if (f) this.i.push(i, i + 2, i + 1, i, i + 3, i + 2); else this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  eventail(x, z, r, a0, a1, n, c, m = null) { // m : [longueur, angle de la rue] pour garder le même repère que le ruban
    const p = (a, d) => m ? [x + Math.cos(a) * d, z + Math.sin(a) * d, c, m[0] + Math.cos(a - m[1]) * d, Math.sin(a - m[1]) * d] : [x + Math.cos(a) * d, z + Math.sin(a) * d, c];
    const o = this.s(...p(a0, 0)); let av = -1; for (let k = 0; k <= n; k++) { const j = this.s(...p(a0 + ((a1 - a0) * k) / n, r)); if (av >= 0) this.i.push(o, j, av); av = j; }
  }
  fini() { return { pos: new Float32Array(this.p), c: new Uint8Array(this.c), m: new Float32Array(this.m), idx: this.c.length < 65536 ? new Uint16Array(this.i) : new Uint32Array(this.i) }; }
}
class Pied { // ombre douce au pied des murs : noire contre le mur, nulle à un mètre
  constructor() { this.p = []; this.a = []; this.i = []; }
  pose(ax, az, bx, bz, nx, nz, d = 1.1, f = 150) { const i = this.a.length / 4; for (const [x, z, a] of [[ax, az, f], [bx, bz, f], [bx + nx * d, bz + nz * d, 0], [ax + nx * d, az + nz * d, 0]]) { this.p.push(x, 0, z); this.a.push(0, 0, 0, a); } this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  fini() { return { pos: new Float32Array(this.p), a: new Uint8Array(this.a), idx: this.a.length < 262144 ? new Uint16Array(this.i) : new Uint32Array(this.i) }; }
}

// ---------- Une cellule ----------
const CORNICHES = [[236, 234, 228], [214, 206, 190], [92, 66, 48], [58, 62, 66], [236, 234, 228]].map((c) => c.map((v) => ((v / 255) ** 2.2) * 255));
const BOUTIQUES = [OUV.vitrine0, OUV.vitrine1, OUV.vitrine2, OUV.vitrine3];

function batiment(b, T, B, pied) {
  const g = Math.floor(b.id * 255), de = (k) => ((b.id * k) % 1 + 1) % 1, F = FACADES[b.style], pris = (l, k) => l[Math.floor(de(k) * l.length)], rg = Math.floor(de(53.3) * F.e.length);
  const mat = MAT[pris(F.m, 97.7)], ton = 0.86 + de(41.9) * 0.26, tc = b.couleur ? hex(b.couleur, NEUTRE) : F.c ? teinte(mat, pris(F.c, 61.3)) : (b.style === STYLES.briqueRouge ? [172, 184, 188] : [200, 202, 202]).map((v) => Math.min(255, v * ton));
  const FENETRE = OUV[F.e[rg]], REZ = OUV[F.r[rg]], PORTE = OUV[pris(F.p, 29.1)], GARAGE = OUV[pris(F.g, 19.7)];
  const R = b.toit, f = R ? (x, z) => b.e + Math.max(0, R.k * (R.D - Math.abs(x * R.nx + z * R.nz - R.q))) : () => b.e;
  const petit = b.a < 30, usine = b.style === STYLES.bardage, commerce = b.route && b.dense && b.route.d < 20 && (b.route.s[4].zone || /secondary|primary/.test(b.route.s[4].cls) ? b.id * 5.1 % 1 < 0.62 : b.id * 5.1 % 1 < 0.2);
  const etages = Math.max(1, Math.round((b.e - b.bas) / 3)), hEt = (b.e - b.bas) / etages;
  const anneaux = [b.r, ...b.trous];
  let porteMise = false;
  for (let ai = 0; ai < anneaux.length; ai++) {
    const r = anneaux[ai];
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      let ax = r[j], az = r[j + 1], bx = r[i], bz = r[i + 1];
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 0.12) continue;
      const nx = (dz / L) * b.sens, nz = (-dx / L) * b.sens; // normale extérieure
      const sens = b.sens < 0;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      let y0 = b.bas, cache = false;
      let v = T.dansBat(mx + nx * 0.6, mz + nz * 0.6, b);
      if (v && L > 2) for (const q of [0.06, 0.94]) { const w = v && T.dansBat(ax + dx * q + nx * 0.6, az + dz * q + nz * 0.6, b); v = !w ? null : w.haut < v.haut ? w : v; } // un voisin plus court ne cache pas tout le mur
      if (v && v.bas <= b.bas) { if (v.haut >= b.e - 0.3 && !R) continue; if (v.haut > y0) { y0 = Math.min(v.haut, b.e); cache = true; } }
      if (y0 < 0.2 && L > 0.4) pied.pose(ax, az, bx, bz, nx, nz);
      // Partie sous l'égout
      if (y0 < b.e - 0.05) {
        const n = Math.max(1, Math.round(L / 2.9));
        const q = b.route && !cache ? T.route(mx + nx * 4, mz + nz * 4, 26, true) : null;
        const rue = q && L > 2 && versRoute(q.s, mx, mz, nx, nz) > 0.45 && !T.dansBat(mx + nx * 3.5, mz + nz * 3.5, b);
        const aveugle = cache || petit && !rue || L < 1.5 || (!rue && b.a < 300 && ((g + i) % 5 < 2));
        if (aveugle) B.mur(ax, az, bx, bz, y0, b.e, b.e, nx, nz, 0, 1, 0, 1, 1, mat, g, tc, sens);
        else {
          const p = (k) => [ax + (dx * k) / n, az + (dz * k) / n];
          const y1 = y0 + hEt;
          const large = L / n, seule = large < 2.5 && (FENETRE === OUV.double || FENETRE === OUV.alu || FENETRE === OUV.boisF), haut = seule ? OUV.pvc : FENETRE, bas = petit ? 0 : large < 2.5 && REZ ? (REZ === OUV.bandeHaute || REZ === OUV.bureauRez ? REZ : OUV.rezLarge) : REZ;
          let porte = -1, garage = -1;
          if (rue && !porteMise && !commerce) { porte = Math.floor(b.id * 31) % n; porteMise = true; if (!petit && large > 2.3 && n > (usine ? 1 : 2) && de(23.3) < (usine ? 0.8 : b.dense ? 0.14 : 0.42)) garage = porte ? porte - 1 : 1; }
          for (let k = 0; k < n;) {
            const type = commerce && rue ? BOUTIQUES[g % 4] : k === porte ? PORTE : k === garage ? GARAGE : rue ? bas : haut;
            let m = k + 1; if (k !== porte && k !== garage) while (m < n && m !== porte && m !== garage) m++;
            const a = p(k), c = p(m); B.mur(a[0], a[1], c[0], c[1], y0, y1, y1, nx, nz, k, m, 0, 1, 1, mat, g, tc, sens, type, large); k = m;
          }
          if (etages > 1) B.mur(ax, az, bx, bz, y1, b.e, b.e, nx, nz, 0, n, 1, etages, etages, mat, g, tc, sens, haut, large);
          if (rue && b.a > 30) { // corniche
            const s = 0.28, h0 = b.e - 0.28, h1 = b.e + (R ? 0.02 : 0.12), cc = usine ? tc.map((v) => v * 0.7) : pris(CORNICHES, 71.9);
            const ex = ax + nx * s, ez = az + nz * s, fx = bx + nx * s, fz = bz + nz * s;
            B.mur(ex, ez, fx, fz, h0, h1, h1, nx, nz, 0, 1, 0, 1, 1, UNI, g, cc, sens);
            const o = B.s(ax, h0, az, 0, -1, 0, 0, 0, UNI, g, cc); B.s(bx, h0, bz, 0, -1, 0, 0, 0, UNI, g, cc); B.s(fx, h0, fz, 0, -1, 0, 0, 0, UNI, g, cc); B.s(ex, h0, ez, 0, -1, 0, 0, 0, UNI, g, cc);
            if (sens) B.idx.push(o, o + 2, o + 1, o, o + 3, o + 2); else B.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
            const q = B.s(ax, h1, az, 0, 1, 0, 0, 0, UNI, g, cc); B.s(bx, h1, bz, 0, 1, 0, 0, 0, UNI, g, cc); B.s(fx, h1, fz, 0, 1, 0, 0, 0, UNI, g, cc); B.s(ex, h1, ez, 0, 1, 0, 0, 0, UNI, g, cc);
            if (sens) B.idx.push(q, q + 1, q + 2, q, q + 2, q + 3); else B.idx.push(q, q + 2, q + 1, q, q + 3, q + 2);
            for (const [px, pz, qx, qz, k] of [[ax, az, ex, ez, 1], [bx, bz, fx, fz, -1]]) B.mur(px, pz, qx, qz, h0, h1, h1, (-dx / L) * k, (-dz / L) * k, 0, 1, 0, 1, 1, UNI, g, cc, sens === k < 0);
          }
        }
      }
      // Pignon : du bas du toit jusqu'à la pente, coupé au faîte
      if (R) {
        const qa = ax * R.nx + az * R.nz - R.q, qb = bx * R.nx + bz * R.nz - R.q;
        const pts = [[ax, az, 0]]; if (qa * qb < 0) { const s = qa / (qa - qb); pts.push([ax + dx * s, az + dz * s, s]); } pts.push([bx, bz, 1]);
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], c = pts[k], ya = f(a[0], a[1]), yc = f(c[0], c[1]);
          if (ya < b.e + 0.05 && yc < b.e + 0.05) continue;
          B.mur(a[0], a[1], c[0], c[1], b.e, ya, yc, nx, nz, 0, 1, 0, 1, 1, mat, g, tc, sens);
        }
      }
    }
  }
  // Toit
  const trous = b.trous.filter((h) => h.length >= 6);
  if (!R || trous.length) nappe(b.r, trous, B, () => (R ? b.e + R.mont * 0.4 : b.e), 0, 1, 0, b.a > 900 && de(3.7) < 0.5 ? MAT.gravier : MAT.toitPlat, g, NEUTRE);
  else {
    const L = Math.hypot(R.k, 1), couche = MAT[pris(b.style === STYLES.briqueRouge || b.style === STYLES.enduit ? ['tuile', 'tuilePlate', 'tuile', 'ardoise', 'tuileNoire'] : ['tuileNoire', 'ardoise', 'tuileNoire', 'tuile', 'ardoise'], 33.7)];
    const tt = NEUTRE.map((v) => v * (0.84 + de(83.1) * 0.3));
    for (const s of [1, -1]) { const m = coupe(b.r, R.nx * s, R.nz * s, R.q * s); if (m.length >= 6) nappe(m, [], B, f, (R.nx * R.k * s) / L, 1 / L, (R.nz * R.k * s) / L, couche, g, tt, R); }
    if (b.a > 45 && b.id * 9.7 % 1 < 0.8) { // cheminée
      const s = (b.id * 13 % 1 - 0.5) * 0.7 * (Math.abs(R.nx * b.ex) < 0.5 ? Math.max(b.la, b.lc) : Math.min(b.la, b.lc));
      const cx = b.cx + b.ex * s * 0.8, cz = b.cz + b.ez * s * 0.8;
      if (dedans(cx, cz, b.r)) boite(B, cx, cz, 0.38, f(cx, cz) - 0.6, b.e + R.mont + 0.9, b.ex, b.ez, MAT.briqueBrune, g);
    }
  }
}
function versRoute(s, x, z, nx, nz) {
  const dx = s[2] - s[0], dz = s[3] - s[1], L = dx * dx + dz * dz || 1; let t = ((x - s[0]) * dx + (z - s[1]) * dz) / L; t = Math.max(0, Math.min(1, t));
  const vx = s[0] + dx * t - x, vz = s[1] + dz * t - z, d = Math.hypot(vx, vz) || 1; return (vx * nx + vz * nz) / d;
}
function coupe(r, nx, nz, q) { // demi-plan n.p >= q
  const o = [];
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const a = r[j] * nx + r[j + 1] * nz - q, b = r[i] * nx + r[i + 1] * nz - q;
    if (a >= 0 !== b >= 0) { const t = a / (a - b); o.push(r[j] + (r[i] - r[j]) * t, r[j + 1] + (r[i + 1] - r[j + 1]) * t); }
    if (b >= 0) o.push(r[i], r[i + 1]);
  }
  return o;
}
function nappe(r, trous, B, f, nx, ny, nz, couche, g, c, R) {
  const pts = Array.from(r), h = [];
  for (const t of trous) { h.push(pts.length / 2); for (const v of t) pts.push(v); }
  const tri = earcut(pts, h.length ? h : null), o = B.n;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], z = pts[i + 1], y = f(x, z);
    B.s(x, y, z, nx, ny, nz, 0, 0, couche, g, c);
  }
  for (let i = 0; i < tri.length; i += 3) { // face vers le haut
    const a = tri[i], b = tri[i + 1], d = tri[i + 2];
    const s = (pts[b * 2] - pts[a * 2]) * (pts[d * 2 + 1] - pts[a * 2 + 1]) - (pts[b * 2 + 1] - pts[a * 2 + 1]) * (pts[d * 2] - pts[a * 2]);
    if (s > 0) B.idx.push(o + a, o + d, o + b); else B.idx.push(o + a, o + b, o + d);
  }
}
function boite(B, cx, cz, d, y0, y1, ex, ez, mat, g, col = NEUTRE) {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + (ex * a - ez * b) * d, cz + (ez * a + ex * b) * d]);
  for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); B.mur(p[0], p[1], q[0], q[1], y0, y1, y1, dz / L, -dx / L, 0, 1, 0, 1, 1, mat, g, col, false); }
  const o = B.n; for (const p of c) B.s(p[0], y1, p[1], 0, 1, 0, 0, 0, UNI, g, [90, 84, 80]); B.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
}
function hex(c, d) { const m = /^#?([0-9a-f]{6})$/i.exec(c); if (!m) return d; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, v * 0.6 + 90)); }

// Ruban le long d'une ligne : décalages gauche/droite, raccords en onglet, triangles rangés par cellule
function ruban(p, g, d, couche, ici, P, bouts, l = null) { // l : la rue, pour connaître la place des roues
  const n = p.length / 2, ox = [], oz = [], G = typeof g !== 'number', rb = typeof bouts === 'number' ? bouts : d; // g et d : nombres, ou un décalage par point
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let x1 = p[i * 2] - p[a * 2], z1 = p[i * 2 + 1] - p[a * 2 + 1], x2 = p[b * 2] - p[i * 2], z2 = p[b * 2 + 1] - p[i * 2 + 1];
    const l1 = Math.hypot(x1, z1) || 1, l2 = Math.hypot(x2, z2) || 1;
    if (i === 0) { x1 = x2 / l2; z1 = z2 / l2; } else { x1 /= l1; z1 /= l1; }
    if (i === n - 1) { x2 = x1; z2 = z1; } else { x2 /= l2; z2 /= l2; }
    let mx = -(z1 + z2), mz = x1 + x2; const lm = Math.hypot(mx, mz) || 1; mx /= lm; mz /= lm;
    const k = Math.min(1.9, 1 / Math.max(0.3, mx * -z1 + mz * x1));
    ox.push(mx * k); oz.push(mz * k);
  }
  let s0 = 0, s1 = 0; const rg = l && l.lb ? (o) => (o - l.g) / l.lb : () => -99;
  for (let i = 1; i < n; i++) {
    const x0 = p[i * 2 - 2], z0 = p[i * 2 - 1], x1 = p[i * 2], z1 = p[i * 2 + 1]; s0 = s1; s1 += Math.hypot(x1 - x0, z1 - z0);
    if (!ici((x0 + x1) / 2, (z0 + z1) / 2)) continue;
    const g0 = G ? g[i - 1] : g, g1 = G ? g[i] : g, d0 = G ? d[i - 1] : d, d1 = G ? d[i] : d;
    P.quad(x0 + ox[i - 1] * g0, z0 + oz[i - 1] * g0, x1 + ox[i] * g1, z1 + oz[i] * g1, x1 + ox[i] * d1, z1 + oz[i] * d1, x0 + ox[i - 1] * d0, z0 + oz[i - 1] * d0, couche, [s0, g0, rg(g0), s1, g1, rg(g1), s1, d1, rg(d1), s0, d0, rg(d0)]);
  }
  if (bouts) {
    if (ici(p[0], p[1])) { const a = Math.atan2(p[3] - p[1], p[2] - p[0]); P.eventail(p[0], p[1], rb, a + Math.PI / 2, a + Math.PI * 1.5, 6, couche, [0, a]); }
    const e = p.length; if (ici(p[e - 2], p[e - 1])) { const a = Math.atan2(p[e - 1] - p[e - 3], p[e - 2] - p[e - 4]); P.eventail(p[e - 2], p[e - 1], rb, a - Math.PI / 2, a + Math.PI / 2, 6, couche, [s1, a]); }
  }
}

// Trottoir prolongé jusqu'à la façade quand elle est proche, sinon largeur courante
function bordsTrottoir(T, l) {
  const e = (l.e = decoupe(l.p, 7)), n = e.length / 2; l.tg = []; l.td = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = e[b * 2] - e[a * 2], dz = e[b * 2 + 1] - e[a * 2 + 1], L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
    for (const c of [-1, 1]) {
      const pk = c < 0 ? l.pg : l.pd; let r = Math.min(1.9, Math.max(l.tr, 1.4)) + pk;
      for (let k = l.w + 0.5 + pk; k < l.w + 8; k += 0.8) if (T.dansBat(e[i * 2] + nx * k * c, e[i * 2 + 1] + nz * k * c)) { r = k - l.w + 0.9; break; }
      (c < 0 ? l.tg : l.td).push(c * (l.w + r));
    }
  }
}

function rogne(r, x0, z0, x1, z1) { let o = coupe(r, 1, 0, x0); if (o.length) o = coupe(o, -1, 0, -x1); if (o.length) o = coupe(o, 0, 1, z0); if (o.length) o = coupe(o, 0, -1, -z1); return o; }

// Longs segments coupés pour que chaque morceau tombe dans la bonne cellule
function decoupe(p, max = 60) { const o = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) { const L = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]), k = Math.ceil(L / max); for (let j = 1; j <= k; j++) o.push(p[i - 2] + ((p[i] - p[i - 2]) * j) / k, p[i - 1] + ((p[i + 1] - p[i - 1]) * j) / k); } return o; }

const rang = { path: 0, track: 1, service: 2, minor: 3, tertiary: 4, secondary: 5, primary: 6, trunk: 7, motorway: 8 };
const zebra = (T, x, z, r) => { let o = false; T.gZ.autour(x, z, r, (q) => { if (Math.hypot(q[0] - x, q[1] - z) < r) o = true; }); return o; };

// Marquages au sol : axe, séparation des bandes, rives
function marquages(T, l, ici, [x0, z0, x1, z1], traits) {
  const pres = (x, z) => x > x0 - 9 && x < x1 + 9 && z > z0 - 9 && z < z1 + 9, voie = l.cls === 'motorway' || l.cls === 'trunk', ville = l.urbain > 0.2;
  const tirets = (o, pas, m, e) => { let s = 8; parcours(l.p, pas, 8, (x, z, ux, uz) => { s += pas; if (s - pas > l.LT - 6) return; const ax = x - uz * o, az = z + ux * o; if (!ici(ax, az) || carrefour(T, ax, az, ux, uz, l, rang[l.cls] ?? 3) || zebra(T, x, z, m + 2.4)) return; traits.quad(ax - ux * m - uz * -e, az - uz * m + ux * -e, ax + ux * m - uz * -e, az + uz * m + ux * -e, ax + ux * m - uz * e, az + uz * m + ux * e, ax - ux * m - uz * e, az - uz * m + ux * e, SOL.blanc); }); };
  const ligne = (o, e) => { // trait continu, coupé dans les carrefours
    const f = l.f || (l.f = decoupe(l.p, 4)); let r = [];
    const pose = () => { if (r.length > 5) ruban(r, o - e, o + e, SOL.blanc, ici, traits, false); r = []; };
    for (let i = 0; i < f.length; i += 2) { const j = Math.min(i + 2, f.length - 2), k = j - 2, dx = f[j] - f[k], dz = f[j + 1] - f[k + 1], L = Math.hypot(dx, dz) || 1, x = f[i] - (dz / L) * o, z = f[i + 1] + (dx / L) * o; if (pres(x, z) && !carrefour(T, x, z, dx / L, dz / L, l, 2.5) && !zebra(T, f[i], f[i + 1], 3)) r.push(f[i], f[i + 1]); else pose(); }
    pose();
  };
  if (l.LT < 18 || l.lb < 2.3) return;
  const pas = voie ? 12.5 : ville ? 6.5 : 10, m = 1.4, e = voie ? 0.085 : 0.075;
  if (l.na) { if (l.nb > 1) { ligne(-0.13, 0.06); ligne(0.13, 0.06); } else tirets(0, pas, m, e); }
  for (let k = 1; k < l.nb; k++) { tirets(l.g + k * l.lb, pas, m, e); if (l.na) tirets(-l.g - k * l.lb, pas, m, e); }
  const d = l.g + l.nb * l.lb, rive = voie || (!ville && l.cls !== 'minor');
  if (rive) { ligne(d + 0.1, l.bau ? 0.11 : 0.075); ligne(l.na ? -d - 0.1 : l.g - 0.1, 0.075); }
  else { if (l.pd) ligne(l.w, 0.05); if (l.pg) ligne(-l.w, 0.05); }
}
// Glissières métalliques le long des voies rapides, interrompues aux bretelles
function glissieres(T, l, ici, B) {
  const f = l.f || (l.f = decoupe(l.p, 4)), gris = [112, 118, 122];
  for (const o of l.na ? [l.w + 0.9] : [-l.w - 0.6, l.w + 0.9]) for (let i = 2; i < f.length; i += 2) {
    const dx = f[i] - f[i - 2], dz = f[i + 1] - f[i - 1], L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L, ax = f[i - 2] + nx * o, az = f[i - 1] + nz * o, bx = f[i] + nx * o, bz = f[i + 1] + nz * o;
    if (!ici((ax + bx) / 2, (az + bz) / 2) || surRoute(T, ax, az, l, 0.5) || surRoute(T, bx, bz, l, 0.5) || T.libre(ax, az, 2) < 1.2) continue;
    B.mur(ax, az, bx, bz, 0.46, 0.78, 0.78, nx, nz, 0, 1, 0, 1, 1, UNI, 0, gris, false); B.mur(ax, az, bx, bz, 0.46, 0.78, 0.78, -nx, -nz, 0, 1, 0, 1, 1, UNI, 0, gris, true);
    boite(B, ax, az, 0.05, 0, 0.7, dx / L, dz / L, UNI, 0, gris);
  }
}

// Du bitume en plus sur soixante mètres, là où une bande commence ou finit
// Bordures en relief : dix centimètres de haut, coupées aux carrefours et aux passages piétons
function bordures(T, l, ici, B) {
  const p = decoupe(l.p, 4), R = reperes(p), col = [196, 197, 196]; let h = 0;
  for (const c of [-1, 1]) {
    const o = l.w + (c > 0 ? l.pd : l.pg), pt = (r, d) => [r[0] + r[2] * d * c, r[1] + r[3] * d * c], libre = (r) => { const q = pt(r, o + 0.1); return !surRoute(T, q[0], q[1], l, 0.05) && !zebra(T, r[0], r[1], 2.6); }; let av = libre(R[0]);
    for (let i = 1; i < R.length; i++) {
      const ok = libre(R[i]), a = R[i - 1], b = R[i], avant = av; av = ok; if (!ok || !avant || !ici((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue; h = 0.1;
      const a0 = pt(a, o), b0 = pt(b, o), a1 = pt(a, o + 0.15), b1 = pt(b, o + 0.15), nx = -(a[2] + b[2]) / 2 * c, nz = -(a[3] + b[3]) / 2 * c;
      B.mur(a0[0], a0[1], b0[0], b0[1], 0, h, h, nx, nz, 0, 1, 0, 1, 1, MAT.beton, 9, col, c > 0);
      const k = B.s(a0[0], h, a0[1], 0, 1, 0, 0, 0, MAT.beton, 9, col); B.s(b0[0], h, b0[1], 0, 1, 0, 0, 0, MAT.beton, 9, col); B.s(b1[0], h, b1[1], 0, 1, 0, 0, 0, MAT.beton, 9, col); B.s(a1[0], h, a1[1], 0, 1, 0, 0, 0, MAT.beton, 9, col);
      if (c > 0) B.idx.push(k, k + 2, k + 1, k, k + 3, k + 2); else B.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
}

function biseau(l, p, large, ici, route) {
  const [a] = coupeLigne(p, 60), e = decoupe(a, 6), g = [], d = []; let s = 0; for (let i = 0; i < e.length; i += 2) { if (i) s += Math.hypot(e[i] - e[i - 2], e[i + 1] - e[i - 1]); const w = l.w + (large - l.w) * Math.max(0, 1 - s / 60); g.push(-w); d.push(w); }
  ruban(e, g, d, SOL.bitume, ici, route, false);
}

function cellule(T, ci, cj) {
  const dx = (T.X1 - T.X0) / DIV, dz = (T.Z1 - T.Z0) / DIV, x0 = T.X0 + ci * dx, z0 = T.Z0 + cj * dz, x1 = x0 + dx, z1 = z0 + dz;
  const ici = (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1;
  const B = new Tampon(4096), pied = new Pied(), fond = new Plan(), bas = new Plan(), route = new Plan(), traits = new Plan();
  const arbres = [], lampes = [], autos = [], segs = [], voies = [];
  for (const b of T.parCellule.get(ci + cj * DIV) || []) { try { batiment(b, T, B, pied); } catch (e) { /* contour invalide : on passe */ } }

  const lb = T.parCellule.get(ci + cj * DIV) || [], dense = lb.length > 25 && lb.filter((b) => b.dense).length > lb.length * 0.45;
  fond.quad(x0, z0, x1, z0, x1, z1, x0, z1, dense ? SOL.dalle : SOL.pre);
  const nature = (x, z) => { let c = SOL.pre; for (const s of T.sols) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && dedans(x, z, s.po.r[0]) && !s.po.r.slice(1).some((h) => dedans(x, z, h))) c = s.c; return c; };
  for (const s of T.sols) {
    if (s.x1 < x0 || s.x0 > x1 || s.z1 < z0 || s.z0 > z1) continue;
    const e = rogne(s.po.r[0], x0, z0, x1, z1); if (e.length < 6) continue;
    const pts = e, h = [];
    for (const t of s.po.r.slice(1)) { const q = rogne(t, x0, z0, x1, z1); if (q.length >= 6 && Math.abs(aire(q)) > 1) { h.push(pts.length / 2); pts.push(...q); } }
    const tri = earcut(pts, h.length ? h : null), o = fond.c.length;
    const sc = dense && s.c === SOL.jardin ? SOL.dalle : s.c;
    for (let i = 0; i < pts.length; i += 2) fond.s(pts[i], pts[i + 1], sc);
    for (let i = 0; i < tri.length; i += 3) { const a = tri[i], b = tri[i + 1], d = tri[i + 2]; const q = (pts[b * 2] - pts[a * 2]) * (pts[d * 2 + 1] - pts[a * 2 + 1]) - (pts[b * 2 + 1] - pts[a * 2 + 1]) * (pts[d * 2] - pts[a * 2]); if (q > 0) fond.i.push(o + a, o + d, o + b); else fond.i.push(o + a, o + b, o + d); }
  }
  const R = T.routes.filter((l) => { l.b = l.b || bornes(l.p); return !(l.b[2] < x0 - 9 || l.b[0] > x1 + 9 || l.b[3] < z0 - 9 || l.b[1] > z1 + 9); });
  for (const l of R) if (!l.d) l.d = decoupe(l.p);
  for (const l of R) if (l.eau) ruban(l.d, -l.w, l.w, SOL.eau, ici, fond, true);
  const auto = R.filter((l) => !l.eau && !l.rail && !l.tunnel && !l.haut);
  for (const l of T.routes) if (l.haut) pont(T, l, ici, B);
  // Sans trottoir : accotement d'herbe, puis un liseré de gravier contre la chaussée
  for (const l of auto) if (!l.tr && !l.pieton && !l.non && l.cls !== 'track') { const h = l.w + (l.cls === 'motorway' || l.cls === 'trunk' ? 4.5 : 1.8); ruban(l.d, -h, h, SOL.herbe, ici, bas, h); }
  for (const l of auto) if (!l.tr && !l.pieton && !l.non && l.cls !== 'track') ruban(l.d, -l.w - 0.2, l.w + 0.2, SOL.gravier, ici, bas, l.w + 0.2);
  for (const l of auto) if (l.tr) { if (!l.tg) bordsTrottoir(T, l); ruban(l.e, l.tg, l.td, dense ? SOL.dalle : SOL.trottoir, ici, bas, l.w + 1.4); }
  for (const l of auto) if (l.tr && dense) ruban(l.d, -l.w - l.pg - 1.5, l.w + l.pd + 1.5, SOL.trottoir, ici, bas, l.w + 1.2);
  for (const l of auto) if (l.tr) ruban(l.d, -l.w - l.pg - 0.16, l.w + l.pd + 0.16, SOL.bordure, ici, bas, l.w + 0.16);
  for (const l of auto) { if (l.pd) ruban(l.d, l.w - 0.1, l.w + l.pd, SOL.bitume, ici, bas, false); if (l.pg) ruban(l.d, -l.w - l.pg, -l.w + 0.1, SOL.bitume, ici, bas, false); }
  auto.sort((a, b) => (rang[a.cls] ?? 3) - (rang[b.cls] ?? 3));
  for (const l of auto) ruban(l.d, -l.w, l.w, l.non || l.cls === 'track' ? SOL.terre : l.zone ? SOL.paves : l.pieton ? SOL.sentier : SOL.bitume, ici, route, true, l);
  for (const l of auto) { if (l.avant) biseau(l, l.p, l.avant, ici, route); if (l.apres) biseau(l, retourne(l.p), l.apres, ici, route); }
  for (const l of R) if (l.rail && !l.tunnel && !l.haut) { if (!l.tram) ruban(l.d, -1.7, 1.7, SOL.gravier, ici, route, false); ruban(l.d, -0.78, -0.68, SOL.metal, ici, traits, false); ruban(l.d, 0.68, 0.78, SOL.metal, ici, traits, false); }
  for (const l of auto) {
    if (l.pieton || /service|track/.test(l.cls)) continue;
    const p = l.p, LT = l.LT;
    marquages(T, l, ici, [x0, z0, x1, z1], traits); if (l.tr) bordures(T, l, ici, B);
    if (l.cls === 'motorway' && l.urbain < 0.2) glissieres(T, l, ici, B);
    // Mobilier : lampadaires, arbres d'alignement, voitures garées
    let k = 0;
    if ((l.urbain > 0.3 || (l.urbain > 0.04 && /trunk|primary|secondary/.test(l.cls) && !l.ramp)) && LT > 20) parcours(p, 27, 13, (x, z, ux, uz) => { k++; if (!ici(x, z)) return; const c = k % 2 ? 1 : -1, d = l.w + 0.55 + (c > 0 ? l.pd : l.pg), qx = x - uz * d * c, qz = z + ux * d * c; if (T.libre(qx, qz, 1) > 0.35 && !T.dansBat(qx, qz) && !surRoute(T, qx, qz, l, 0.3)) lampes.push(qx, qz, Math.atan2(uz * c, -ux * c), 1); });
    if (l.cls === 'motorway' && !l.ramp) parcours(p, 44, 20, (x, z, ux, uz) => { const d = -l.w - 1.1, qx = x - uz * d, qz = z + ux * d; if (ici(x, z) && !surRoute(T, qx, qz, l, 0.2)) lampes.push(qx, qz, Math.atan2(-uz, ux), 1.65); }); // sur le terre-plein, plus hauts
    if (l.urbain < 0.12 && !l.ramp) campagne(T, l, ici, arbres);
    else if (/primary|secondary|tertiary/.test(l.cls) && l.c > l.w + 4 && LT > 40) { k = 0; parcours(p, 15, 7, (x, z, ux, uz) => { k++; for (const c of [1, -1]) { if (hasard(Math.round(x * 3), Math.round(z * 3) + c) < 0.45) continue; const d = l.w + 2.7 + (c > 0 ? l.pd : l.pg), qx = x - uz * d * c, qz = z + ux * d * c; if (ici(qx, qz) && T.libre(qx, qz, 4) > 3.2 && !T.dansBat(qx, qz) && !surRoute(T, qx, qz, l, 1)) arbres.push(qx, qz, 0.8 + hasard(Math.round(qx), Math.round(qz)) * 0.4, 3); } }); }
    for (const [c, large] of [[1, l.pd], [-1, l.pg]]) if (large) { let s = 12; parcours(p, 6.1, 13, (x, z, ux, uz) => { s += 6.1; if (s > LT - 9 || !ici(x, z)) return; const a = hasard(Math.round(x * 5), Math.round(z * 5) + c); if (a < 0.42) return; const d = (l.w + 1.02) * c, qx = x - uz * d, qz = z + ux * d; if (T.libre(qx, qz, 2) > 1.1 && !surRoute(T, qx, qz, l, 4.8, true) && !zebra(T, x, z, 5)) autos.push(qx, qz, Math.atan2(ux, -uz) + (c < 0 && !l.un ? Math.PI : 0), a); }); }
  }
  // Arbres : bois, parcs et jardins
  for (const s of T.sols) {
    if (!(s.bois || s.parc) || s.x1 < x0 || s.x0 > x1 || s.z1 < z0 || s.z0 > z1) continue;
    const pas = s.bois ? 7.5 : 17; let n = 0;
    for (let i = Math.floor(Math.max(x0, s.x0) / pas); i <= Math.min(x1, s.x1) / pas; i++) for (let j = Math.floor(Math.max(z0, s.z0) / pas); j <= Math.min(z1, s.z1) / pas; j++) {
      const a = hasard(i, j), x = (i + 0.15 + a * 0.7) * pas, z = (j + 0.15 + hasard(j, i) * 0.7) * pas;
      if (n > 260 || !ici(x, z) || a < 0.25 || !dedans(x, z, s.po.r[0]) || T.libre(x, z, 3) < 2.5 || T.dansBat(x, z) || surRoute(T, x, z, null, 1.6)) continue; n++;
      arbres.push(x, z, 0.85 + a * 0.6, s.bois && hasard(i + 7, j) < 0.35 ? 1 : 0);
    }
  }
  if (T.bat.length) for (let i = Math.floor(x0 / 15); i <= x1 / 15; i++) for (let j = Math.floor(z0 / 15); j <= z1 / 15; j++) {
    const a = hasard(i * 3 + 1, j * 5 + 2); if (a < 0.6) continue;
    const x = (i + 0.1 + hasard(i, j + 9) * 0.8) * 15, z = (j + 0.1 + hasard(i + 9, j) * 0.8) * 15;
    if (!ici(x, z)) continue; const c = nature(x, z); if (c !== SOL.jardin && c !== SOL.herbe) continue;
    const d = T.libre(x, z, 14); if (d < 2.8 || d > 13.5 || T.dansBat(x, z) || surRoute(T, x, z, null, 2)) continue;
    arbres.push(x, z, 0.45 + a * 0.45, hasard(j, i) < 0.3 ? 1 : 0);
  }
  // Passages piétons
  T.gZ.autour((x0 + x1) / 2, (z0 + z1) / 2, Math.max(dx, dz) / 2 + 2, (q) => {
    const [x, z, ux, uz, r] = q; if (!ici(x, z) || q.fait === ci + cj * DIV) return; q.fait = ci + cj * DIV;
    for (let o = -r.w + 0.55; o <= r.w - 0.5; o += 1) { const ax = x - uz * o, az = z + ux * o, e = 0.25, m = 1.5; traits.quad(ax - ux * m - uz * -e, az - uz * m + ux * -e, ax + ux * m - uz * -e, az + uz * m + ux * -e, ax + ux * m - uz * e, az + uz * m + ux * e, ax - ux * m - uz * e, az - uz * m + ux * e, SOL.blanc); }
  });
  // Tronçons pour savoir sur quelle rue on roule
  for (const l of R) { if (l.eau || l.rail || l.haut || (l.pieton && !l.zone)) continue; const p = l.d; for (let i = 2; i < p.length; i += 2) { const mx = (p[i] + p[i - 2]) / 2, mz = (p[i + 1] + p[i - 1]) / 2; if (ici(mx, mz)) segs.push(p[i - 2], p[i - 1], p[i], p[i + 1], l.w, l.un ? 1 : 0, T.nomEn(mx, mz), l.tunnel ? 1 : 0, l.dec || 0, l.gau || 0, l.nb || 1); } }
  const poi = T.poi.filter((p) => ici(p.x, p.z) && p.r < 30);
  return { cle: `${T.tx}/${T.ty}/${ci}/${cj}`, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(dx, dz) / 2, bat: B.fini(), pied: pied.fini(), fond: fond.fini(), bas: bas.fini(), route: route.fini(), traits: traits.fini(), arbres: new Float32Array(arbres), lampes: new Float32Array(lampes), autos: new Float32Array(autos), segs: new Float32Array(segs), noms: T.noms, poi };
}
// Hors des villes : alignements d'arbres, haies et bosquets au bord de la route, par tronçons d'environ cent mètres
function campagne(T, l, ici, arbres) {
  const recul = l.cls === 'motorway' ? 8 : l.cls === 'trunk' ? 5 : 3.2;
  for (const c of [1, -1]) parcours(l.p, 2.4, 6, (x, z, ux, uz) => {
    const g = hasard(Math.floor(x / 110) * 3 + c, Math.floor(z / 110) * 7 + 5); if (g < 0.3) return; // vue dégagée sur les champs
    const a = hasard(Math.round(x * 3) + c, Math.round(z * 3)), haie = g > 0.62 && g < 0.84; if (!haie && a > (g >= 0.84 ? 0.4 : 0.2)) return;
    const d = l.w + recul + (haie ? a * 0.5 : g >= 0.84 ? a * 26 : 0.8), qx = x - uz * d * c, qz = z + ux * d * c;
    if (!ici(qx, qz) || T.libre(qx, qz, 4) < 3 || T.dansBat(qx, qz) || surRoute(T, qx, qz, l, 1.4) || surRoute(T, qx, qz, null, 0.8)) return;
    if (haie) arbres.push(qx, qz, 0.56 + a * 0.2, 2); else arbres.push(qx, qz, 0.8 + hasard(Math.round(qx), Math.round(qz)) * 0.55, g >= 0.84 && a < 0.12 ? 1 : 0);
  });
}
// autos : seulement les rues où l'on roule ; on ne se gare pas à moins de cinq mètres d'un carrefour
function surRoute(T, x, z, sauf, m, autos) { let o = false; T.gR.autour(x, z, 9, (q) => { if (o || q[4] === sauf || q[4].tunnel || q[4].eau || q[4].haut || (autos && (q[4].pieton || q[4].cls === 'service' || (q[4].cls === sauf.cls && memeSuite(q, sauf))))) return; if (dSeg(x, z, q[0], q[1], q[2], q[3]) < q[4].w + m) o = true; }); return o; }
// La même rue, coupée en deux morceaux par la carte, ne compte pas comme un carrefour
function memeSuite(q, l) { const p = l.p, n = p.length, dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz) || 1; for (const [i, j] of [[0, 2], [n - 2, n - 4]]) if (Math.min(Math.hypot(q[0] - p[i], q[1] - p[i + 1]), Math.hypot(q[2] - p[i], q[3] - p[i + 1])) < 1) { const ux = p[i] - p[j], uz = p[i + 1] - p[j + 1], M = Math.hypot(ux, uz) || 1; if (Math.abs((dx * ux + dz * uz) / L / M) > 0.93) return true; } return false; }
// Un marquage de l s'arrête là où passe une autre rue de même niveau, sauf si c'est la même rue qui continue
function carrefour(T, x, z, ux, uz, l, mini) {
  let o = false;
  T.gR.autour(x, z, 9, (q) => {
    const r = q[4]; if (o || r === l || r.tunnel || r.pieton || r.pont !== l.pont || (rang[r.cls] ?? 3) < mini) return;
    if (r.cls === l.cls && r.ramp === l.ramp) { const dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz) || 1; if (Math.abs((dx * ux + dz * uz) / L) > 0.93) return; }
    if (dSeg(x, z, q[0], q[1], q[2], q[3]) < r.w - 0.15) o = true;
  });
  return o;
}
function bornes(p) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a, b, c, d]; }

// ---------- Travail demandé par la page ----------
async function travaille() {
  if (enCours) return; enCours = true;
  let erreurs = 0;
  try {
    while (besoin) {
      const { x, z, r } = besoin, lon = O.lon + x / O.kx, lat = O.lat - z / O.ky;
      const fx = txDe(lon), fy = tyDe(lat), cote = ((lonDe(1) - lonDe(0)) * O.kx) / DIV;
      const k = Math.ceil(r / cote), ci = Math.floor(fx * DIV), cj = Math.floor(fy * DIV);
      let choix = null, dm = r;
      for (let i = ci - k; i <= ci + k; i++) for (let j = cj - k; j <= cj + k; j++) {
        const cle = `${Math.floor(i / DIV)}/${Math.floor(j / DIV)}/${((i % DIV) + DIV) % DIV}/${((j % DIV) + DIV) % DIV}`;
        if (envoyees.has(cle)) continue;
        const d = Math.hypot(((i + 0.5) / DIV - fx) * DIV * cote, ((j + 0.5) / DIV - fy) * DIV * cote);
        if (d < dm) { dm = d; choix = [cle, Math.floor(i / DIV), Math.floor(j / DIV), ((i % DIV) + DIV) % DIV, ((j % DIV) + DIV) % DIV]; }
      }
      if (!choix) { poste({ t: 'complet' }); break; }
      try {
        const l = lot, T = await tuile(choix[1], choix[2]); if (l !== lot) continue;
        const c = cellule(T, choix[3], choix[4]);
        envoyees.add(choix[0]);
        const tr = [c.arbres.buffer, c.lampes.buffer, c.autos.buffer, c.segs.buffer, c.bat.pos.buffer, c.bat.nor.buffer, c.bat.uv.buffer, c.bat.inf.buffer, c.bat.col.buffer, c.bat.idx.buffer, c.pied.pos.buffer, c.pied.a.buffer, c.pied.idx.buffer];
        for (const p of [c.fond, c.bas, c.route, c.traits]) tr.push(p.pos.buffer, p.c.buffer, p.m.buffer, p.idx.buffer);
        poste({ t: 'cellule', c }, tr);
      } catch (e) { erreurs++; poste({ t: 'erreur', m: String((e && e.message) || e) }); if (erreurs > 3) break; await new Promise((f) => setTimeout(f, 1500)); }
      await new Promise((f) => setTimeout(f, 0)); // laisse passer les nouveaux messages
    }
  } finally { enCours = false; }
}

// Appelé depuis fil.js (Web Worker) ou, si le navigateur refuse les workers, directement par la page.
export function branche(f) { poste = f; }
export async function recoit(m) {
  if (m.t === 'debut') {
    O = m.origine; lot++; tuiles.clear(); envoyees.clear(); source = m.source;
    if (m.tilejson) { try { const j = await (await fetch(m.tilejson)).json(); source = j.tiles[0]; } catch (err) { poste({ t: 'erreur', m: 'carte injoignable' }); return; } }
    travaille();
  } else if (m.t === 'voies') { // nombre de bandes le long du trajet : les cellules déjà faites sont redessinées
    trajetVoies = null; if (m.l && m.l.length) { trajetVoies = new Grille(40); for (let i = 0; i < m.l.length; i += 5) { const s = m.l.slice(i, i + 5); trajetVoies.ajoute(Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3]), s); } }
    if (envoyees.size || tuiles.size) { lot++; tuiles.clear(); envoyees.clear(); if (source) travaille(); }
  } else if (m.t === 'besoin') { besoin = m; if (source) travaille(); }
  else if (m.t === 'jette') for (const k of m.cles) envoyees.delete(k);
}
