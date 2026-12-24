// Les autres voitures : amis sur la route et circulation de la simulation.
// Chacune roule dans la bande de droite de son propre sens, et deux voitures ne se touchent jamais à l'écran.
import * as THREE from 'three';
import { garees, TEINTES_AUTO } from './objets.js';

const RAD = Math.PI / 180, PAS = 2.5, clamp = THREE.MathUtils.clamp;
const ecartCap = (a, b) => ((b - a + 540) % 360) - 180;

// Où en est une voiture sur notre trajet : distance depuis le départ et sens (1 comme nous, -1 en face) ; null si elle roule ailleurs
export function surTrajet(ch, x, z, cap, milieu, portee = 560) {
  let best = null, d = 14;
  for (let k = Math.max(0, Math.round((milieu - portee) / PAS)), fin = Math.min(ch.n - 1, Math.round((milieu + portee) / PAS)); k <= fin; k++) {
    const b = ch.base(k), e = Math.hypot(x - b[0], z - b[1]); if (e >= d) continue;
    const q = Math.abs(ecartCap(Math.atan2(b[2], -b[3]) / RAD, cap)), t = Math.min(q, 180 - q), f = e + t * 0.09;
    if (f < d && t < 50) { d = f; best = { s: clamp(k * PAS + (x - b[0]) * b[2] + (z - b[1]) * b[3], 0, ch.fin), sens: q < 90 ? 1 : -1 }; }
  }
  return best;
}

// Dernière garantie, une fois les bandes choisies : p et moi sont { x, z, cap }. p est déplacée le moins possible.
const LARGEUR = 2.2, LONGUEUR = 6.4;
const coins = (x, z, cap) => { const a = cap * RAD, fx = Math.sin(a) * 2.25, fz = -Math.cos(a) * 2.25, rx = Math.cos(a), rz = Math.sin(a); return [[x + fx + rx, z + fz + rz], [x + fx - rx, z + fz - rz], [x - fx - rx, z - fz - rz], [x - fx + rx, z - fz + rz]]; };
function touche(A, B) { // deux carrosseries de 4,5 m sur 2 m se chevauchent-elles ?
  for (const P of [A, B]) for (let i = 0; i < 2; i++) { const nx = P[i + 1][1] - P[i][1], nz = P[i][0] - P[i + 1][0]; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const q of A) { const t = q[0] * nx + q[1] * nz; a = Math.min(a, t); b = Math.max(b, t); } for (const q of B) { const t = q[0] * nx + q[1] * nz; c = Math.min(c, t); d = Math.max(d, t); } if (b < c || d < a) return false; }
  return true;
}
export function ecarte(p, moi, memoire = {}) {
  const a = moi.cap * RAD, fx = Math.sin(a), fz = -Math.cos(a), rx = Math.cos(a), rz = Math.sin(a), dx = p.x - moi.x, dz = p.z - moi.z;
  let al = dx * fx + dz * fz, la = dx * rx + dz * rz; const A = Math.abs(al), face = Math.cos((p.cap - moi.cap) * RAD);
  if (A > 12 || Math.abs(la) > 9) { memoire.cote = 0; return p; }
  if (face < -0.3) { // en face : elle passe toujours à notre gauche
    const manque = la + LARGEUR; if (manque > 0) la -= manque * clamp((12 - A) / 5, 0, 1);
  } else if (Math.abs(la) < LARGEUR && A < LONGUEUR) { // même sens, ou rue qui coupe la nôtre : elle reste devant ou derrière
    if (!memoire.cote) memoire.cote = al >= 0 ? 1 : -1; al = memoire.cote * LONGUEUR;
  }
  p.x = moi.x + fx * al + rx * la; p.z = moi.z + fz * al + rz * la;
  if (al * al + la * la < 30) { // virages et carrefours : on la pousse vers l'extérieur jusqu'à ce que rien ne se touche
    const M = coins(moi.x, moi.z, moi.cap), n = Math.hypot(al, la) || 1, gauche = face < -0.3 || n < 0.5, ux = gauche ? -rx : (p.x - moi.x) / n, uz = gauche ? -rz : (p.z - moi.z) / n;
    for (let i = 0; i < 24 && touche(M, coins(p.x, p.z, p.cap)); i++) { p.x += ux * 0.3; p.z += uz * 0.3; }
  }
  return p;
}

// Circulation d'exemple, seulement quand le trajet est simulé : en conduite réelle, l'écran ne montre que de vraies voitures.
const MAX = 22;
export class Trafic {
  constructor(scene, halo) {
    this.l = []; this.m = garees(MAX); this.m.count = 0; this.m.frustumCulled = false; this.m.castShadow = true; scene.add(this.m);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 6), 3)); g.setDrawRange(0, 0);
    this.feux = new THREE.Points(g, new THREE.PointsMaterial({ map: halo, vertexColors: true, size: 1.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); this.feux.frustumCulled = false; scene.add(this.feux);
    this.graine = 7;
  }
  hasard() { this.graine = (this.graine * 16807) % 2147483647; return this.graine / 2147483647; }
  vide() { this.l.length = 0; this.m.count = 0; this.feux.geometry.setDrawRange(0, 0); this.pret = false; }
  voit(v) { this.m.visible = this.feux.visible = v; }

  // R : la rue ; s : notre distance sur le trajet ; v : notre vitesse ; amis : [{ s, sens, v }]
  avance(dt, R, s, v, moi, nuit, amis) {
    const ch = R.chemin, re = R.retour; if (!ch) return this.vide();
    const face = this.l.filter((c) => c.sens < 0), devant = this.l.filter((c) => c.sens > 0);
    // En face : seulement si toute la rue entre elle et nous est à double sens
    if (!this.pret && R.complet) { this.pret = true; for (const d of [70, 150, 235, 330, 430]) this.enFace(R, s, s + d + this.hasard() * 30, amis); if (R.memeSens(s, s + 320) && ch.fin - s > 500) for (const d of [48, 140]) this.l.push(this.auto(1, s + d + this.hasard() * 20)); this.essai = 0; }
    this.essai = (this.essai || 0) - dt;
    if (this.pret && this.essai <= 0) {
      this.essai = 1.2 + this.hasard() * 3.4;
      if (face.length < 9) this.enFace(R, s, s + 400 + this.hasard() * 110, amis);
      // Route à plusieurs bandes : on se fait dépasser par la gauche
      if (v > 17 && devant.length < 7 && this.hasard() < 0.6 && R.plusieursBandes(s - 40, s + 130) && !devant.some((c) => Math.abs(c.s - s + 34) < 26)) { const c = this.auto(1, s - 34); c.double = true; c.v = v * 1.14 + 1; this.l.push(c); }
    }
    for (const c of this.l) {
      const sens = c.sens, chemin = sens > 0 ? ch : re, u = sens > 0 ? c.s : ch.fin - c.s;
      const p = chemin.pose(u), q = chemin.pose(u + 14), virage = Math.abs(ecartCap(Math.atan2(p.ux, -p.uz) / RAD, Math.atan2(q.ux, -q.uz) / RAD));
      let but = (R.limite(c.s) / 3.6) * (c.double ? 1.1 : 0.84) * c.allure; if (virage > 12) but = Math.min(but, clamp(15 - virage * 0.17, 4.5, 13));
      if (c.double) but = Math.max(but, v * 1.06 + 0.6); else if (sens > 0) but = Math.max(but, v + 0.4); // celles de devant ne se font jamais rattraper
      // La distance avec la voiture qui précède
      for (const o of this.l) if (o !== c && o.sens === sens && o.double === c.double) but = this.suit(but, (o.s - c.s) * sens, o.v);
      if (sens < 0 && c.s - s < 160) but = Math.min(but, this.attend(ch, c, s, v, devant, amis));
      for (const o of amis) if (o.sens === sens && !c.double) { but = this.suit(but, (o.s - c.s) * sens, o.v); if ((c.s - o.s) * sens > 0 && (c.s - o.s) * sens < 13) but = Math.max(but, o.v + 1); }
      c.v += clamp(but - c.v, -5 * dt, 2.4 * dt); c.s += sens * c.v * dt;
      if (sens > 0 && !c.double) c.s = Math.max(c.s, s + 9 + v * 0.35);
      c.p = c.double ? this.aGauche(ch, c.s) : { x: p.x, z: p.z, cap: Math.atan2(p.ux, -p.uz) / RAD };
    }
    for (const c of this.l) {
      if (c.sens < 0) for (const o of devant) if (Math.hypot(o.p.x - c.p.x, o.p.z - c.p.z) < 6.5) ecarte(c.p, o.p);
      ecarte(c.p, moi, c);
    }
    this.l = this.l.filter((c) => (c.sens < 0 ? c.s > s - 40 : c.s > s - 45 && c.s < s + 470 && c.s < ch.fin - 4));
    this.dessine(nuit);
  }
  // Virage serré : celle d'en face laisse passer avant de s'y engager. Rend la vitesse à ne pas dépasser.
  attend(ch, c, s, v, devant, amis) {
    const cap = (x) => { const b = ch.base(clamp(Math.round(x / PAS), 0, ch.n - 1)); return Math.atan2(b[2], -b[3]) / RAD; };
    for (let d = 7; d <= 28; d += 3) {
      const ou = c.s - d; if (ou < 8 || Math.abs(ecartCap(cap(ou - 7), cap(ou + 7))) < 38) continue;
      const vient = (o, vo) => o < ou + 10 && o > ou - 14 - vo * 2.2;
      return vient(s, v) || devant.some((o) => vient(o.s, o.v)) || amis.some((o) => o.sens > 0 && vient(o.s, o.v)) ? Math.sqrt(8 * Math.max(0, d - 10)) : 99;
    }
    return 99;
  }
  suit(but, ecart, v) { return ecart > 0 && ecart < 9 + v * 1.1 ? Math.min(but, Math.max(0, v - (ecart < 9 ? 2 : 0))) : but; }
  auto(sens, s) { return { sens, s, v: 9, allure: 0.92 + this.hasard() * 0.16, double: false, teinte: TEINTES_AUTO[Math.floor(this.hasard() * TEINTES_AUTO.length)], taille: 0.95 + this.hasard() * 0.11 }; }
  enFace(R, s, ou, amis) {
    if (ou > R.chemin.fin - 6 || !R.doubleSens(s, ou)) return;
    if (this.l.some((c) => c.sens < 0 && Math.abs(c.s - ou) < 32) || amis.some((o) => o.sens < 0 && Math.abs(o.s - ou) < 36)) return;
    this.l.push(this.auto(-1, ou));
  }
  aGauche(ch, s) { // même courbe que la nôtre, une bande plus à gauche
    const p = ch.pose(s), k = clamp(Math.round(s / PAS), 0, ch.n - 1); ch.place(k); const g = Math.max(0, ch.dec[k] - ch.gau[k]); return { x: p.x + p.uz * g, z: p.z - p.ux * g, cap: Math.atan2(p.ux, -p.uz) / RAD };
  }
  dessine(nuit) {
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), K = new THREE.Vector3(), po = this.feux.geometry.attributes.position, co = this.feux.geometry.attributes.color; const n = Math.min(MAX, this.l.length);
    for (let i = 0; i < n; i++) {
      const c = this.l[i], a = c.p.cap * RAD, fx = Math.sin(a), fz = -Math.cos(a); Q.setFromEuler(E.set(0, -a, 0)); P.set(c.p.x, 0, c.p.z); K.setScalar(c.taille); M.compose(P, Q, K); this.m.setMatrixAt(i, M); this.m.setColorAt(i, c.teinte);
      const av = c.sens < 0 ? 2.2 : -2.15; for (const [j, d] of [[0, -0.62], [1, 0.62]]) { po.setXYZ(i * 2 + j, c.p.x + fx * av - fz * d, 0.68, c.p.z + fz * av + fx * d); if (c.sens < 0) co.setXYZ(i * 2 + j, 1, 0.93, 0.8); else co.setXYZ(i * 2 + j, 0.75, 0.05, 0.03); }
    }
    this.m.count = n; this.m.instanceMatrix.needsUpdate = true; if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true; po.needsUpdate = co.needsUpdate = true; this.feux.geometry.setDrawRange(0, n * 2); this.feux.material.opacity = nuit * 0.95;
  }
}
