// Les autres voitures : amis sur la route et circulation de la simulation.
// Chacune roule dans une vraie bande de son propre sens, dépasse par la gauche, et deux voitures ne se touchent jamais à l'écran.
import * as THREE from 'three';
import { camions } from './objets.js';
import { adouci } from './chemin.js';
import { Autos, FOURGON, TEINTES } from './autos.js';

const entre = (l) => { const b = Math.floor(l); return b + adouci(l - b); }; // d'une bande à l'autre, départ et arrivée en douceur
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
    const manque = la + LARGEUR; if (manque > 0) la -= manque * clamp((12 - A) / 5, 0, 1) * clamp((9 - la) / 3, 0, 1) * clamp((-face - 0.6) / 0.3, 0, 1); // au coin d'une rue, chacune garde sa courbe
  } else { // même sens, ou rue qui coupe la nôtre : elle reste devant ou derrière tant qu'elle n'est pas franchement à côté
    const il = LONGUEUR * clamp((2.6 - Math.abs(la)) / 0.6, 0, 1); if (A < il) { if (!memoire.cote) memoire.cote = al >= 0 ? 1 : -1; al = memoire.cote * Math.max(il, al * memoire.cote); }
  }
  p.x = moi.x + fx * al + rx * la; p.z = moi.z + fz * al + rz * la;
  if (al * al + la * la < 30) { // virages et carrefours : on la pousse vers l'extérieur jusqu'à ce que rien ne se touche
    const M = coins(moi.x, moi.z, moi.cap), n = Math.hypot(al, la) || 1, gauche = n < 0.5 || (face < -0.3 && la < 1), ux = gauche ? -rx : (p.x - moi.x) / n, uz = gauche ? -rz : (p.z - moi.z) / n;
    for (let i = 0; i < 24 && touche(M, coins(p.x, p.z, p.cap)); i++) { p.x += ux * 0.3; p.z += uz * 0.3; }
  }
  return p;
}

// Un ami qui nous dépasse, ou que nous dépassons : celui qui dépasse se décale d'abord à gauche, passe à côté, puis se rabat.
// m : mémoire de cet ami ; al : son avance sur nous en mètres ; vr : sa vitesse moins la nôtre ; arret : l'un des deux est à l'arrêt.
// Remplit m.da (avance montrée), m.g (son écart à gauche, de 0 à 1) et m.n (le nôtre).
const LIBRE = 7.2;
export function passage(m, al, vr, arret, dt) {
  if (!m.c || Math.abs(al) > 60 || Math.abs(al - m.da) > 45) { m.c = al < 0 ? -1 : 1; m.da = m.c * Math.max(LIBRE, Math.abs(al)); m.en = false; m.t = m.g = m.n = 0; }
  const passe = !arret && (m.c < 0 ? al > 1 || (vr > 1.5 && al > -16) : al < -1 || (vr < -1.5 && al < 16));
  m.t = passe ? m.t + dt : Math.max(0, m.t - 2 * dt); if (m.t > 0.35) m.en = true;
  const qui = m.c < 0 ? 'g' : 'n', autre = m.c < 0 ? 'n' : 'g'; m[autre] = Math.max(0, m[autre] - dt / 1.2);
  m[qui] = m.en ? Math.min(1, m[qui] + dt / 1.2) : Math.max(0, m[qui] - dt / 1.2);
  const but = m.en && m[qui] > 0.92 ? al : m.c < 0 ? Math.min(al, -LIBRE) : Math.max(al, LIBRE), pas = (4 + Math.abs(vr) * 1.4) * dt;
  m.da += clamp((but - m.da) * Math.min(1, dt * 5), -pas, pas);
  if (m.en && m.da * m.c < -9) { m.c = -m.c; m.en = false; m.t = 0; } // passé : il se rabat
  else if (m.en && !passe && m.t === 0 && al * m.c > 9 && m.da * m.c >= LIBRE) m.en = false; // il a renoncé
  return m;
}

// Circulation d'exemple, seulement quand le trajet est simulé : en conduite réelle, l'écran ne montre que de vraies voitures.
// Bande d'une voiture : 0, celle où nous roulons, puis 1, 2, 3 vers la gauche. vis : elle roule sur l'autre chaussée d'une autoroute.
const MAX = 34, LONG = [4.2, 5.4, 12.5]; // voiture, fourgon, semi-remorque
const CAMIONS = [0xe9ebec, 0x2d4f86, 0xb8242b, 0xd8dadb, 0x3c6b4c, 0xe2a52c].map((c) => new THREE.Color(c));
export class Trafic {
  constructor(scene, halo) {
    this.l = []; this.autos = new Autos(scene, MAX, 70); const m = (this.camions = camions(MAX)); m.count = 0; m.frustumCulled = false; m.castShadow = true; scene.add(m);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 6), 3)); g.setDrawRange(0, 0);
    this.feux = new THREE.Points(g, new THREE.PointsMaterial({ map: halo, vertexColors: true, size: 1.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); this.feux.frustumCulled = false; scene.add(this.feux);
    this.graine = 7;
  }
  hasard() { this.graine = (this.graine * 16807) % 2147483647; return this.graine / 2147483647; }
  vide() { this.l.length = 0; this.autos.debut(); this.camions.count = 0; this.feux.geometry.setDrawRange(0, 0); this.pret = false; }
  voit(v) { for (const m of [this.autos, this.camions, this.feux]) m.visible = v; }

  // R : la rue ; s : notre distance sur le trajet ; v : notre vitesse ; amis : [{ s, sens, v, l }] ; notre : bande où nous sommes, 0 sauf si nous dépassons
  avance(dt, R, s, v, moi, nuit, amis, notre = 0, oeil = null) {
    const ch = R.chemin, re = R.retour; if (!ch) return this.vide();
    this.peuple(dt, R, ch, s, v, amis);
    const meme = this.l.filter((c) => c.sens > 0), nous = { s, v, l: notre, b: notre, long: 4.2, nous: true }, copains = amis.filter((o) => o.sens > 0).map((o) => ({ ...o, b: o.l, long: 4.2, ami: true })), autour = [...meme, nous, ...copains];
    for (const c of this.l) {
      const lim = R.limite(c.s) / 3.6; let but;
      if (c.sens > 0) but = this.memeSens(dt, ch, c, s, v, lim, autour);
      else {
        const u = ch.fin - c.s; but = lim * (c.vis ? 0.88 + 0.09 * c.b : 0.84) * c.allure; if (c.genre === 2) but = Math.min(but, 25);
        const nb = c.vis ? (R.vis.pose(c.s - 70, c.b) || { nb: 9 }).nb : re.libre(u, c.b, 70) < 70 ? c.b : 9; if (c.b > nb - 1) c.b = Math.max(0, nb - 1);
        if (!c.vis) but = Math.min(but, this.virage(re, u), c.s - s < 160 ? this.attend(ch, c, s, v, meme, amis) : 99);
        for (const o of this.l) if (o !== c && o.sens < 0 && o.vis === c.vis && this.memeBande(c, o)) but = this.suit(but, this.ecart(c, o), o.v);
        if (!c.vis) for (const o of amis) if (o.sens < 0) but = this.suit(but, c.s - o.s, o.v);
      }
      c.pousse = c.vis ? 0 : this.poussee(c, amis);
      but = Math.max(but, c.pousse); if (c.pousse) for (const o of this.l) if (o !== c && o.sens === c.sens && !o.vis && this.memeBande(c, o)) { const e = (o.s - c.s) * c.sens - (o.long + c.long) / 2 + 4.2; if (e > 0) but = Math.min(but, Math.max(0, o.v + (e - 6.5) * 0.7)); } // même pressée, jamais dans celle de devant
      c.v += clamp(but - c.v, (but < c.v - 4 ? -9 : -5) * dt, (c.pousse ? 5 : 2.4) * dt); c.s += c.sens * c.v * dt;
      if (c.sens > 0 && c.l < 0.7 && c.s > s && notre < 0.5) c.s = Math.max(c.s, s + 9 + v * 0.35); // jamais rattrapée
      const avant = entre(c.l); c.l += clamp(c.b - c.l, -0.45 * dt, 0.45 * dt); const l = entre(c.l);
      const p = c.vis ? R.vis.pose(c.s, l) : c.sens > 0 ? ch.voiture(c.s, l) : re.voiture(ch.fin - c.s, l); if (!p) { c.fini = true; continue; }
      c.p = { x: p.x, z: p.z, cap: Math.atan2(p.ux, -p.uz) / RAD - (dt > 0.001 ? Math.atan(((l - avant) / dt) * 3.4 / Math.max(6, c.v)) / RAD : 0) };
    }
    this.l = this.l.filter((c) => !c.fini && (c.sens < 0 ? c.s > s - 40 : c.s > s - 70 && c.s < s + 470 && c.s < ch.fin - 4));
    for (const c of this.l) {
      if (c.vis) continue;
      const x = c.p.x, z = c.p.z, pres = c.sens < 0 ? meme.filter((o) => o.p && Math.hypot(o.p.x - x, o.p.z - z) < 6.5) : [];
      for (const o of pres) ecarte(c.p, o.p); ecarte(c.p, moi, c);
      // Elle glisse vers la place où rien ne la touche au lieu d'y sauter ; si le temps presse, la garantie passe avant la douceur
      const e = c.e || (c.e = [0, 0]), k = 1 - Math.exp(-dt * 7), dx = c.p.x - x, dz = c.p.z - z; if (Math.hypot(dx - e[0], dz - e[1]) < 0.004) continue;
      const g = { x: x + e[0] + (dx - e[0]) * k, z: z + e[1] + (dz - e[1]) * k, cap: c.p.cap }, G = coins(g.x, g.z, g.cap); if (![moi, ...pres.map((o) => o.p)].some((o) => touche(coins(o.x, o.z, o.cap), G))) c.p = g; e[0] = c.p.x - x; e[1] = c.p.z - z;
    }
    this.dessine(nuit, oeil);
  }

  // Dans notre sens : chacune garde ses distances, dépasse par la gauche s'il y a la place et se rabat ensuite. Rend la vitesse voulue.
  memeSens(dt, ch, c, s, v, lim, autour) {
    const devant = c.s > s, colle = devant && c.s - s < 40; let but = lim * (c.b ? 1 + 0.06 * c.b : c.double ? 1.02 : 0.84) * c.allure;
    if (c.b || c.double) but = Math.max(but, v * 1.05 + 0.8 + c.b * 1.6); else if (devant) but = c.s - s > 55 + v * 1.6 ? v * 0.9 : Math.max(but, v + 0.4); // jamais rattrapée, jamais perdue de vue
    but = Math.min(but, Math.max(this.virage(ch, c.s), devant && c.s - s < 60 ? v + 0.4 : 0));
    for (const o of autour) if (o !== c && o.veut === c.b) { // on laisse entrer celle dont la bande s'arrête
      if (colle && o.s < c.s + 1 && c.s - o.s < 25) but = Math.max(but, o.v + 2.5); else if (!colle && o.s > c.s - 1 && o.s - c.s < 30) but = this.suit(but, Math.max(0.1, o.s - c.s), o.v);
    }
    let lent = null, frein = 1e9; for (const o of autour) if (o !== c && o.s > c.s && this.memeBande(c, o)) { const e = this.ecart(c, o); if (e < 45 && o.v < but - 1) lent = o; frein = this.suit(frein, e, o.v); }
    c.pause = (c.pause || 0) - dt;
    if (c.b > 0) {
      const portee = 70 + c.v * 4, reste = ch.libre(c.s, c.b, portee), voisines = this.genent(c, c.b - 1, autour), pret = Math.abs(c.l - c.b) < 0.5;
      if (reste < portee) { // sa bande s'arrête bientôt : elle le montre, prend ses distances, puis se rabat quand la place y est
        c.veut = c.b - 1; if (!voisines.length && pret) { c.b--; c.veut = -1; }
        for (const o of voisines) if (o.s > c.s) { if (!colle) but = this.suit(but, o.s - c.s, o.v); } else if (o.nous || o.ami || colle) but = Math.max(but, o.v + 4);
        if (!colle) but = Math.min(but, Math.sqrt(6 * Math.max(0, reste - 14)));
      } else { c.veut = -1; if (c.pause < 0 && devant && c.s - s > c.rentre && pret && !voisines.length) { c.b--; c.pause = 5; } }
    } else if (lent && c.double && c.pause < 0 && devant && ch.libre(c.s, 1, 260) >= 260 && !this.genent(c, 1, autour).length) { c.b = 1; c.pause = 5; }
    return Math.min(but, frein); // celle de devant a toujours le dernier mot
  }
  // Un ami arrive derrière, on ne peut pas le ralentir : elle avance, et celles de devant aussi. Rend la vitesse à tenir, 0 si personne ne pousse.
  poussee(c, amis) {
    let p = 0; const presse = (o, vo) => { const e = (c.s - o.s) * c.sens; return o !== c && o.sens === c.sens && e > 0 && e < 12 + Math.max(0, vo - c.v) * 2.4; }; // d'autant plus tôt qu'il arrive vite
    for (const o of amis) if (presse(o, o.v) && Math.abs(c.l - o.l) < 0.72) p = Math.max(p, o.v + 1);
    for (const o of this.l) if (!o.vis && o.pousse && presse(o, o.pousse) && this.memeBande(c, o)) p = Math.max(p, o.pousse + 1); // un peu plus vite que celle qui la suit
    return p;
  }
  memeBande(c, o) { return Math.abs(c.l - o.l) < 0.72 || Math.abs(c.b - o.l) < 0.5 || Math.abs(c.l - o.b) < 0.5; }
  // Celles qui empêchent de passer dans la bande b
  genent(c, b, autour) {
    return autour.filter((o) => { if (o === c || (Math.abs(o.l - b) > 0.6 && Math.abs(o.b - b) > 0.4)) return false; const e = o.s - c.s, suivante = e < 0 ? o.v : c.v, rapproche = suivante - (e < 0 ? c.v : o.v); return Math.abs(e) < 10 + (o.long + c.long) / 2 - 4.2 + suivante * 0.33 + Math.max(0, rapproche) * 1.6; });
  }
  virage(chemin, u) { const p = chemin.pose(u), q = chemin.pose(u + 14), a = Math.abs(ecartCap(Math.atan2(p.ux, -p.uz) / RAD, Math.atan2(q.ux, -q.uz) / RAD)); return a > 12 ? clamp(15 - a * 0.17, 4.5, 13) : 99; }

  // De nouvelles voitures apparaissent au loin ou derrière nous, là où elles ont vraiment la place
  peuple(dt, R, ch, s, v, amis) {
    if (!this.pret && R.complet) {
      this.pret = true; this.essai = 0; for (const d of [70, 150, 235, 330, 430]) this.enFace(R, s, s + d + this.hasard() * 30, amis);
      if (R.memeSens(s, s + 320) && ch.fin - s > 500) { for (const d of [48, 140]) this.ajoute(this.auto(1, s + d + this.hasard() * 20)); for (const d of [26, 85, 150, 240]) this.double(R, ch, s, s + d + this.hasard() * 25, v); }
      for (let d = 20; d < 470;) { d += this.vide1(R, s + d); this.autreChaussee(R, s + d); }
    }
    if (!this.pret) return;
    let loin = 0; for (const c of this.l) if (c.vis) loin = Math.max(loin, c.s); if (s + 480 - loin > (this.trou || 40)) { this.trou = this.vide1(R, s + 480); this.autreChaussee(R, s + 480); }
    this.essai -= dt; if (this.essai > 0) return; this.essai = 0.9 + this.hasard() * 3;
    if (this.l.filter((c) => c.sens < 0 && !c.vis).length < 9) this.enFace(R, s, s + 400 + this.hasard() * 110, amis);
    if (v > 6 && !this.l.some((c) => c.sens > 0 && !c.b && c.s > s) && ch.fin - s > 700 && R.memeSens(s, s + 330)) this.ajoute(this.auto(1, s + 290 + this.hasard() * 40));
    if (v > 8 && this.l.filter((c) => c.sens > 0).length < 10) this.double(R, ch, s, s - 40 - this.hasard() * 12, v);
  }
  vide1(R, s) { const a = this.hasard(); return 9 + (R.limite(s) / 3.6) * (0.5 + 2.6 * a * a); } // mètres jusqu'à la suivante, tous genres de circulation confondus
  ajoute(c) { if (this.l.length < MAX) this.l.push(c); }
  double(R, ch, s, ou, v) {
    if (!R.memeSens(Math.min(s, ou) - 6, s + 130)) return; const nb = ch.nb[clamp(Math.round(ou / PAS), 0, ch.n - 1)]; if (nb < 2) return;
    const b = 1 + Math.floor(this.hasard() * (nb - 1)), c = this.auto(1, ou); if (ch.libre(ou, b, 60 + v * 5) < 60 + v * 5) return;
    c.double = true; c.b = c.l = b; c.v = v * 1.08 + 1 + b * 1.6; c.rentre = 35 + this.hasard() * 160; if (this.l.some((o) => o.sens > 0 && this.memeBande(c, o) && Math.abs(o.s - ou) < 16 + v * 0.35)) return; this.ajoute(c);
  }
  autreChaussee(R, ou) {
    const p = R.vis.pose(ou, 0); if (!p) return; const r = this.hasard(), c = this.auto(-1, ou); c.vis = true; c.b = c.l = Math.min(p.nb - 1, r < 0.5 ? 0 : r < 0.85 ? 1 : 2 + Math.floor(this.hasard() * 2));
    if (!c.b && R.limite(ou) > 80 && this.hasard() < 0.4) { c.genre = 2; c.long = LONG[2]; c.taille = 1; c.teinte = CAMIONS[Math.floor(this.hasard() * CAMIONS.length)]; } c.v = (R.limite(ou) / 3.6) * 0.85; if (c.genre === 2) c.v = Math.min(c.v, 25);
    if (!this.l.some((o) => o.vis && this.memeBande(c, o) && Math.abs(o.s - ou) < 14 + (o.long + c.long) / 2)) this.ajoute(c);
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
  // Mètres entre deux qui se suivent, comme si toutes avaient la longueur d'une voiture. À l'intérieur d'un virage serré, la distance à vol d'oiseau est la plus courte des deux.
  ecart(c, o) { let e = (o.s - c.s) * c.sens; if (e > 0 && c.p && o.p) e = Math.min(e, Math.hypot(o.p.x - c.p.x, o.p.z - c.p.z)); return e - (o.long + c.long) / 2 + 4.2; }
  suit(but, ecart, v) { return ecart > 0 ? Math.min(but, Math.max(0, v + (ecart - 7 - 0.8 * v) * 0.4)) : but; } // freine en douceur jusqu'à sept mètres plus 0,8 seconde
  auto(sens, s) { const genre = this.hasard() < 0.16 ? 1 : 0; return { sens, s, v: 9, b: 0, l: 0, vis: false, genre, long: LONG[genre], allure: 0.92 + this.hasard() * 0.16, double: false, forme: genre ? FOURGON : Math.floor(this.hasard() * 3), teinte: TEINTES[genre ? 3 + Math.floor(this.hasard() * 3) : Math.floor(this.hasard() * TEINTES.length)], taille: genre ? 1 : 0.95 + this.hasard() * 0.05 }; }
  enFace(R, s, ou, amis) {
    if (ou > R.chemin.fin - 6 || !R.doubleSens(s, ou)) return;
    if (this.l.some((c) => c.sens < 0 && !c.vis && Math.abs(c.s - ou) < 32) || amis.some((o) => o.sens < 0 && Math.abs(o.s - ou) < 36)) return;
    const c = this.auto(-1, ou), re = R.retour, u = R.chemin.fin - ou; if (re.nb[clamp(Math.round(u / PAS), 0, re.n - 1)] > 1 && re.libre(u, 1, 200) >= 200 && this.hasard() < 0.4) c.b = c.l = 1; this.ajoute(c);
  }
  dessine(nuit, oeil) {
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), K = new THREE.Vector3(), po = this.feux.geometry.attributes.position, co = this.feux.geometry.attributes.color, T = this.camions; let nt = 0; this.autos.debut(); this.autos.feux(nuit);
    const vues = oeil ? this.l.filter((c) => Math.hypot(c.p.x - oeil.x, c.p.z - oeil.z) > 3.2) : this.l; // jamais une carrosserie collée à la caméra
    vues.forEach((c, i) => {
      const a = c.p.cap * RAD, fx = Math.sin(a), fz = -Math.cos(a);
      if (c.genre < 2) this.autos.pose(c.forme, c.p.x, c.p.z, a, c.taille, c.teinte, oeil ? (c.p.x - oeil.x) ** 2 + (c.p.z - oeil.z) ** 2 : 0);
      else { Q.setFromEuler(E.set(0, -a, 0)); M.compose(P.set(c.p.x, 0, c.p.z), Q, K.setScalar(1)); T.setMatrixAt(nt, M); T.setColorAt(nt++, c.teinte); }
      const av = (c.long / 2 + 0.1) * (c.sens < 0 ? 1 : -1); for (const [j, d] of [[0, -0.62], [1, 0.62]]) { po.setXYZ(i * 2 + j, c.p.x + fx * av - fz * d, 0.68, c.p.z + fz * av + fx * d); if (c.sens < 0) co.setXYZ(i * 2 + j, 1, 0.93, 0.8); else co.setXYZ(i * 2 + j, 0.75, 0.05, 0.03); }
    });
    this.autos.fin(); T.count = nt; T.instanceMatrix.needsUpdate = true; if (T.instanceColor) T.instanceColor.needsUpdate = true; po.needsUpdate = co.needsUpdate = true; this.feux.geometry.setDrawRange(0, vues.length * 2); this.feux.material.opacity = nuit * 0.95;
  }
}
