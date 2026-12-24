// Voitures de la rue : garées ou en circulation. Mêmes carrosseries que la nôtre, plus légères ; encore plus simples au loin.
import * as THREE from 'three';
import { MODELS } from '../car3d.js';
import { taille } from '../vehicles.js';
import { caisse, cotes, habille, geometrie, roues } from '../carrosserie.js';

// Formes sans marque. Les cinq premières sont des voitures, la dernière un fourgon
const S = (base, L, W, H, plus) => ({ ...taille(MODELS[base], L, W, H), ...plus });
const FORMES = [
  S('citadine', 4.02, 1.76, 1.46, { front: 'slim', grille: 'wide', rear: 'split' }),
  S('suv', 4.22, 1.82, 1.62, { front: 'fang', grille: 'frame', rear: 'claw', rails: false }),
  S('citadine', 4.2, 1.8, 1.44, { front: 'slim', grille: 'closed', rear: 'bar', roofBlack: true }),
  S('berline', 4.4, 1.81, 1.43, { front: 'slim', grille: 'star', rear: 'split' }),
  S('break', 4.42, 1.8, 1.47, { front: 'round', grille: 'wide', rear: 'vertical' }),
  S('utilitaire', 5.35, 2.0, 2.28, { front: 'slim', grille: 'wide', rear: 'vertical' }),
];
export const FOURGON = 5, LONGUEURS = FORMES.map((p) => p.L);
export const TEINTES = [0x101215, 0x23272c, 0x5a6067, 0x9aa0a6, 0xe4e6e7, 0xd2d5d6, 0x16305f, 0x7a1519, 0x274536, 0x7d8389, 0x2f5f8f, 0xb8a888].map((c) => new THREE.Color(c));
const faites = new Map();
function forme(i, loin) { const cle = i * 2 + (loin ? 1 : 0); let f = faites.get(cle); if (!f) { const p = FORMES[i], c = caisse(p, loin ? 0.2 : 0.55); f = { g: geometrie(roues(c, p, p.W, loin ? 9 : 18)), c: cotes(p, c.g) }; faites.set(cle, f); } return f; }

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), H = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), K = new THREE.Vector3();
let tache = null;
function textureTache() { // ombre de contact, sombre sous la caisse et fondue autour
  if (tache) return tache; const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), d = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = Math.max(0, Math.abs(x - 31.5) / 32 - 0.42) / 0.58, v = Math.max(0, Math.abs(y - 63.5) / 64 - 0.62) / 0.38, r = Math.min(1, Math.hypot(u, v)); d.data[(y * 64 + x) * 4 + 3] = 215 * (1 - r * r * (3 - 2 * r)); }
  g.putImageData(d, 0, 0); return (tache = new THREE.CanvasTexture(c));
}

export class Autos {
  // max : voitures montrées en même temps ; pres : distance où la forme détaillée laisse place à la simple
  constructor(scene, max, pres = 45) {
    this.max = max; this.pres2 = pres * pres; this.G = new THREE.Group(); this.lots = [];
    for (let i = 0; i < FORMES.length; i++) for (const loin of [false, true]) {
      const f = forme(i, loin), k = { ...f.c, uFeu: { value: new THREE.Color(0.5, 0.025, 0.02) }, uPhare: { value: 0.3 } };
      const m = new THREE.InstancedMesh(f.g, habille(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), k), max); m.setColorAt(0, TEINTES[0]); m.count = 0; m.frustumCulled = false; m.castShadow = !loin; this.G.add(m); this.lots.push({ m, k });
    }
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    this.taches = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: textureTache(), transparent: true, depthWrite: false, color: 0x000000 }), max); this.taches.renderOrder = -3; this.taches.count = 0; this.taches.frustumCulled = false; this.G.add(this.taches); scene.add(this.G);
  }
  get visible() { return this.G.visible; } set visible(v) { this.G.visible = v; }
  debut() { for (const l of this.lots) l.m.count = 0; this.taches.count = 0; }
  // f : forme ; a : cap en radians ; d2 : carré de la distance à l'œil
  pose(f, x, z, a, e, teinte, d2) {
    if (this.taches.count >= this.max) return; const { m } = this.lots[f * 2 + (d2 > this.pres2 ? 1 : 0)], n = m.count++, p = FORMES[f];
    Q.setFromAxisAngle(H, -a); M.compose(P.set(x, 0, z), Q, K.setScalar(e)); m.setMatrixAt(n, M); m.setColorAt(n, teinte);
    M.compose(P.set(x, 0.025, z), Q, K.set(p.W * 1.36 * e, 1, p.L * 1.14 * e)); this.taches.setMatrixAt(this.taches.count++, M);
  }
  fin() { for (const { m } of this.lots) if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } this.taches.instanceMatrix.needsUpdate = true; }
  // La nuit, celles qui roulent ont leurs feux allumés
  feux(nuit) { for (const { k } of this.lots) { k.uFeu.value.setRGB(0.5 + nuit * 1.3, 0.025 + nuit * 0.05, 0.02 + nuit * 0.04); k.uPhare.value = 0.3 + nuit * 1.6; } }
}
