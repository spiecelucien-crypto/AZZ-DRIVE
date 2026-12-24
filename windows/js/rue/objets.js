// Mobilier de rue en 3D : arbres, lampadaires, voitures garées, poste de conduite, flèches.
import * as THREE from 'three';
import { textureFeuilles } from './textures.js';

function fusion(geos) { // fusion simple de géométries non indexées avec position, normale, uv, couleur
  let n = 0; const g = geos.map(([a, c]) => { const b = a.index ? a.toNonIndexed() : a; n += b.attributes.position.count; return [b, c]; });
  const p = new Float32Array(n * 3), no = new Float32Array(n * 3), uv = new Float32Array(n * 2), co = new Float32Array(n * 3); let o = 0;
  for (const [b, c] of g) { const k = b.attributes.position.count; p.set(b.attributes.position.array, o * 3); no.set(b.attributes.normal.array, o * 3); if (b.attributes.uv) uv.set(b.attributes.uv.array, o * 2); const q = new THREE.Color(c); for (let i = 0; i < k; i++) { co[(o + i) * 3] = q.r; co[(o + i) * 3 + 1] = q.g; co[(o + i) * 3 + 2] = q.b; } o += k; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.BufferAttribute(no, 3)); r.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); r.setAttribute('color', new THREE.BufferAttribute(co, 3));
  return r;
}
const pose = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); return g; };

function couronne() { // feuillage : cartes réparties sur quatre masses inégales, normales vers l'extérieur
  const l = [], masses = [[0, 5.0, 0, 1.25], [0.95, 4.35, 0.35, 0.95], [-0.8, 4.2, -0.55, 1.0], [-0.1, 4.1, 0.95, 0.88]];
  let k = 0;
  for (const [mx, my, mz, mr] of masses) for (let i = 0; i < 7; i++) {
    const y = 1 - ((i + 0.5) / 7) * 1.9, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + k * 1.3, d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), t = mr * (1.45 + ((k * 7) % 5) * 0.07);
    const g = new THREE.PlaneGeometry(t, t); g.rotateZ(k * 1.1); g.applyMatrix4(new THREE.Matrix4().lookAt(d, new THREE.Vector3(), new THREE.Vector3(0.1, 1, 0.2))); g.translate(mx + d.x * mr * 0.72, my + d.y * mr * 0.72, mz + d.z * mr * 0.72);
    l.push([g, 0xffffff]); k++;
  }
  const r = fusion(l), p = r.attributes.position, no = r.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i), (p.getY(i) - 3.9) * 0.9, p.getZ(i)).normalize(); no.setXYZ(i, v.x, v.y, v.z); }
  return r;
}
function sapin() { const l = []; for (let i = 0; i < 4; i++) { const g = new THREE.ConeGeometry(2.1 - i * 0.45, 2.9, 8, 1, true); const u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 2, u.getY(k)); g.translate(0, 2.3 + i * 1.55, 0); l.push([g, 0xffffff]); } return fusion(l); }

export function arbres(max) {
  const mf = new THREE.MeshLambertMaterial({ map: textureFeuilles(false), alphaTest: 0.42, side: THREE.DoubleSide });
  const ms = new THREE.MeshLambertMaterial({ map: textureFeuilles(true), alphaTest: 0.4, side: THREE.DoubleSide });
  ms.map.wrapS = THREE.RepeatWrapping;
  const mt = new THREE.MeshLambertMaterial({ color: 0x5d4c3c });
  const tronc = new THREE.CylinderGeometry(0.11, 0.19, 4.2, 6); tronc.translate(0, 2.1, 0);
  return [new THREE.InstancedMesh(couronne(), mf, max), new THREE.InstancedMesh(sapin(), ms, Math.ceil(max / 2)), new THREE.InstancedMesh(tronc, mt, max * 1.5 | 0)];
}

export function lampadaires(max) {
  const mat = new THREE.CylinderGeometry(0.05, 0.085, 6.4, 7); mat.translate(0, 3.2, 0);
  const g = fusion([[mat, 0x3d444b], [pose(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), 0.7, 6.45, 0, 0, 0, Math.PI / 2 - 0.12), 0x3d444b], [pose(new THREE.BoxGeometry(0.62, 0.09, 0.2), 1.45, 6.52, 0), 0x2c3137]]);
  const tete = new THREE.BoxGeometry(0.5, 0.03, 0.15); tete.translate(1.45, 6.46, 0);
  return [new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), max), new THREE.InstancedMesh(tete, new THREE.MeshBasicMaterial({ color: 0xffffff }), max)];
}

function profil(pts, larg, z0 = 0) { const s = new THREE.Shape(); pts.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); const g = new THREE.ExtrudeGeometry(s, { depth: larg, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 1, steps: 1 }); g.rotateY(-Math.PI / 2); g.translate(larg / 2, 0, z0); return g; }
export function garees(max) { // berline compacte simplifiée, avant vers -z
  const corps = profil([[-2.0, 0.3], [2.0, 0.3], [2.05, 0.62], [1.95, 0.9], [-0.9, 0.95], [-1.95, 0.72], [-2.05, 0.5]], 1.62), cab = profil([[-0.85, 0.94], [1.85, 0.92], [1.45, 1.36], [-0.12, 1.4]], 1.36), toit = profil([[-0.1, 1.4], [1.42, 1.36], [1.4, 1.44], [-0.02, 1.47]], 1.26);
  const l = [[corps, 0xffffff], [cab, 0x11161c], [toit, 0xffffff]];
  for (const x of [-0.8, 0.8]) for (const z of [-1.25, 1.25]) { const r = new THREE.CylinderGeometry(0.32, 0.32, 0.2, 14); r.rotateZ(Math.PI / 2); r.translate(x, 0.32, z); l.push([r, 0x0c0d0f]); const j = new THREE.CylinderGeometry(0.19, 0.19, 0.02, 10); j.rotateZ(Math.PI / 2); j.translate(x * 1.135, 0.32, z); l.push([j, 0x8a9097]); }
  for (const x of [-0.62, 0.62]) { l.push([pose(new THREE.BoxGeometry(0.34, 0.12, 0.05), x, 0.66, -2.1), 0xf2f4f6], [pose(new THREE.BoxGeometry(0.3, 0.13, 0.05), x, 0.74, 2.08), 0x7a1016]); }
  const m = new THREE.InstancedMesh(fusion(l), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25 }), max);
  return m;
}
const roues = (l, z, r, x = 0.82) => { for (const u of [-x, x]) for (const w of z) { const g = new THREE.CylinderGeometry(r, r, 0.24, 14); g.rotateZ(Math.PI / 2); g.translate(u, r, w); l.push([g, 0x0c0d0f]); const j = new THREE.CylinderGeometry(r * 0.58, r * 0.58, 0.02, 10); j.rotateZ(Math.PI / 2); j.translate(u + Math.sign(u) * 0.125, r, w); l.push([j, 0x9aa0a6]); } };
const bloc = (l, w, h, d, x, y, z, c) => l.push([pose(new THREE.BoxGeometry(w, h, d), x, y, z), c]);
const teinte = (l, max, dur) => new THREE.InstancedMesh(fusion(l), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: dur, metalness: 0.15 }), max);
export function camionnettes(max) { // fourgon tôlé de 5,4 m, avant vers -z
  const l = [[profil([[-2.6, 0.34], [2.65, 0.34], [2.65, 2.3], [2.5, 2.42], [-0.75, 2.42], [-1.45, 1.42], [-2.5, 1.12], [-2.65, 0.8]], 1.78), 0xffffff], [profil([[-0.86, 2.18], [-1.5, 1.42], [-1.42, 1.38], [-0.72, 2.18]], 1.66), 0x11161c]];
  for (const x of [-0.96, 0.96]) bloc(l, 0.02, 0.62, 0.95, x, 1.72, -0.62, 0x11161c);
  bloc(l, 1.5, 0.55, 0.02, 0, 1.75, 2.72, 0x11161c); for (const x of [-0.68, 0.68]) { bloc(l, 0.36, 0.2, 0.06, x, 0.92, -2.66, 0xf2f4f6); bloc(l, 0.16, 0.5, 0.05, x * 1.2, 1.05, 2.72, 0x7a1016); }
  bloc(l, 1.8, 0.22, 0.1, 0, 0.45, -2.68, 0x24282d); roues(l, [-1.65, 1.6], 0.35, 0.84); return teinte(l, max, 0.42);
}
export function camions(max) { // semi-remorque de 12,5 m : cabine de couleur, caisse claire
  const l = []; bloc(l, 2.45, 2.75, 9.3, 0, 2.42, 1.6, 0xf4f4f1); bloc(l, 2.35, 0.16, 9.2, 0, 0.98, 1.6, 0x2b2f34); bloc(l, 2.47, 0.3, 9.32, 0, 1.2, 1.6, 0xffffff);
  bloc(l, 2.4, 2.35, 1.85, 0, 1.85, -4.85, 0xffffff); bloc(l, 2.3, 0.6, 1.5, 0, 3.25, -4.6, 0xffffff); bloc(l, 2.2, 0.85, 0.04, 0, 2.35, -5.79, 0x11161c); for (const x of [-1.21, 1.21]) { bloc(l, 0.02, 0.7, 0.85, x, 2.35, -5.05, 0x11161c); bloc(l, 0.12, 0.5, 0.18, x * 1.12, 2.35, -5.7, 0x1b1e22); }
  bloc(l, 2.4, 0.5, 0.1, 0, 0.65, -5.8, 0x24282d); for (const x of [-0.92, 0.92]) { bloc(l, 0.42, 0.2, 0.06, x, 0.78, -5.86, 0xf2f4f6); bloc(l, 0.4, 0.16, 0.05, x, 0.82, 6.27, 0x7a1016); }
  roues(l, [-4.75, -2.3, 3.4, 4.5, 5.6], 0.5, 1.08); return teinte(l, max, 0.6);
}
export const TEINTES_AUTO = [0x15171a, 0x2a2e33, 0x6b7178, 0xa9aeb4, 0xe8e9ea, 0xd7d9da, 0x1c2f55, 0x5a1518, 0x2f4a3a, 0x8f9499].map((c) => new THREE.Color(c));

// Poste de conduite : capot, planche de bord et volant, fixés à la caméra
export function poste(couleur) {
  const G = new THREE.Group(), noir = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.82 }), clair = new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: 0.55 }), peint = new THREE.MeshPhysicalMaterial({ color: couleur, metalness: 0.45, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.1 });
  const capot = new THREE.PlaneGeometry(1.62, 1.25, 18, 10); capot.rotateX(-Math.PI / 2); const p = capot.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.81, z = p.getZ(i); p.setY(i, -0.07 * x * x - 0.13 * Math.pow(Math.max(0, -z / 0.625), 2) + 0.018 * Math.cos(x * 6)); } capot.computeVertexNormals();
  const c = new THREE.Mesh(capot, peint); c.position.set(0.34, -0.5, -1.72); G.add(c);
  const s = new THREE.Shape(); s.moveTo(-1.1, -0.6); s.lineTo(-1.1, -0.02); s.quadraticCurveTo(-0.5, 0.05, -0.3, 0.075); s.quadraticCurveTo(0, 0.13, 0.3, 0.075); s.quadraticCurveTo(0.8, 0.03, 1.7, -0.02); s.lineTo(1.7, -0.6);
  const d = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.32, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }), noir); d.position.set(0, -0.49, -1.05); G.add(d);
  const v = new THREE.Group(); const j = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.0165, 12, 48), clair); v.add(j);
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 12), noir); m.scale.set(1, 1, 0.45); v.add(m);
  for (const a of [0, Math.PI, -Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.034, 0.014), noir); b.position.set(Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0); b.rotation.z = a; v.add(b); }
  const col = new THREE.Group(); col.position.set(0, -0.36, -0.62); col.rotation.x = -0.42; col.add(v); G.add(col);
  for (const x of [-0.92, 1.56]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.075, 2.4, 0.09), noir); t.position.set(x, 0.05, -1.02); t.rotation.z = x < 0 ? -0.14 : 0.14; t.rotation.x = 0.62; G.add(t); }
  const r = new THREE.Mesh(new THREE.BoxGeometry(3, 0.12, 0.3), noir); r.position.set(0.34, 0.62, -0.5); G.add(r);
  const lueur = new THREE.PointLight(0x9fd8ff, 0, 2.2, 1.6); lueur.position.set(0.1, 0.05, -0.55); G.add(lueur);
  G.userData = { volant: v, peint, lueur };
  return G;
}

export function chevrons() { // trois chevrons dressés, pointe vers +x
  const s = new THREE.Shape(); s.moveTo(-0.55, 0.85); s.lineTo(0.05, 0.85); s.lineTo(0.75, 0); s.lineTo(0.05, -0.85); s.lineTo(-0.55, -0.85); s.lineTo(0.15, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }), G = new THREE.Group();
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x27d7e8, transparent: true, fog: false })); m.position.set((i - 1) * 1.45, 2.5, 0); G.add(m); }
  return G;
}

// Panneau de limitation C43 sur son poteau, face tournée vers +z, le côté d'où l'on arrive
const faces = new Map();
export function panneauVitesse(v) {
  if (!faces.has(v)) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#c4122a'; g.beginPath(); g.arc(64, 64, 64, 0, 7); g.fill(); g.fillStyle = '#fbfbf8'; g.beginPath(); g.arc(64, 64, 47, 0, 7); g.fill();
    g.fillStyle = '#111'; g.font = `700 ${v > 99 ? 48 : 60}px "DIN Alternate","Arial Narrow",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(v), 64, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; faces.set(v, new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12, alphaTest: 0.5 }));
  }
  const G = new THREE.Group(), gris = new THREE.MeshStandardMaterial({ color: 0x9aa1a7, roughness: 0.5, metalness: 0.5 });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.75, 8), gris); m.position.y = 1.375; m.castShadow = true;
  const d = new THREE.Mesh(new THREE.CircleGeometry(0.36, 32), faces.get(v)); d.position.set(0, 2.45, 0.05); d.castShadow = true;
  const b = new THREE.Mesh(new THREE.CircleGeometry(0.36, 32), gris); b.rotation.y = Math.PI; b.position.set(0, 2.45, 0.04);
  G.add(m, d, b); return G;
}

// Panneau bleu de sortie ou de bifurcation, face vers +z : numéro, routes, destinations et flèche
export function panneauDirection({ numero, routes, vers, gauche }) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), L = [...(routes.length ? [routes.join('  ')] : []), ...vers].slice(0, 4), police = (t) => `600 ${t}px "Overpass","Arial Narrow",Arial,sans-serif`;
  g.font = police(62); const large = Math.max(numero ? 330 : 240, ...L.map((t) => g.measureText(t).width)) + 210, haut = 60 + L.length * 82 + (numero ? 84 : 0); c.width = Math.min(1024, Math.ceil(large)); c.height = Math.max(200, haut);
  const W = c.width, H = c.height; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, W, H, 26); g.fill(); g.fillStyle = '#0a4aa3'; g.beginPath(); g.roundRect(8, 8, W - 16, H - 16, 20); g.fill();
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; const x0 = gauche ? 170 : 44; let y = 71;
  if (numero) { g.lineWidth = 5; g.strokeStyle = '#fff'; g.font = police(50); const t = `Sortie ${numero}`; g.beginPath(); g.roundRect(x0, y - 36, g.measureText(t).width + 40, 70, 14); g.stroke(); g.fillText(t, x0 + 20, y + 1); y += 88; }
  g.font = police(62); for (const t of L) { g.fillText(t, x0, y, W - 200); y += 82; }
  g.save(); g.translate(gauche ? 92 : W - 88, H / 2); g.rotate(gauche ? -Math.PI / 4 : Math.PI / 4); g.lineWidth = 19; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(0, 58); g.lineTo(0, -54); g.moveTo(-36, -18); g.lineTo(0, -56); g.lineTo(36, -18); g.stroke(); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const w = W * 0.0068, h = H * 0.0068, G = new THREE.Group(), gris = new THREE.MeshStandardMaterial({ color: 0x9aa1a7, roughness: 0.5, metalness: 0.5 }), y0 = 2.1 + h / 2;
  const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.2, alphaTest: 0.5 })); f.position.set(w / 2, y0, 0.07);
  const dos = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.04), gris); dos.position.set(w / 2, y0, 0.03); dos.castShadow = true; G.add(f, dos);
  for (const x of [w * 0.2, w * 0.8]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, y0 + h / 2 - 0.1, 10), gris); m.position.set(x, (y0 + h / 2 - 0.1) / 2, 0); m.castShadow = true; G.add(m); }
  return G;
}
