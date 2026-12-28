// Véhicules 3D procéduraux (Three.js) : carrosserie vernie, vitrage teinté, jantes, feux, plaque.
// Repère du modèle : mètres, Y vers le haut, avant du véhicule vers -Z.
import * as THREE from 'three';
import { resolveSpec } from './vehicles.js';
import { caisse, cotes, habille, geometrie } from './carrosserie.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';

export const MODELS = {
  citadine: { name: 'Citadine', desc: 'Compacte 5 portes', L: 4.05, W: 1.80, H: 1.44, wheelR: 0.33, wheelBase: 2.56, sill: 0.30, nose: 0.76, belt: 0.94, wsBase: -0.96, roofF: -0.26, roofR: 1.40, rgBase: 1.84, tail: 1.00, rearDrop: 0.04, tumble: 0.14 },
  berline: { name: 'Berline', desc: 'Grande routière', L: 4.75, W: 1.86, H: 1.42, wheelR: 0.34, wheelBase: 2.86, sill: 0.30, nose: 0.73, belt: 0.92, wsBase: -1.02, roofF: -0.18, roofR: 1.20, rgBase: 1.78, tail: 0.96, rearDrop: 0.0, tumble: 0.16, trunk: true },
  suv: { name: 'SUV', desc: 'Haut et robuste', L: 4.55, W: 1.92, H: 1.70, wheelR: 0.38, wheelBase: 2.72, sill: 0.42, nose: 0.95, belt: 1.12, wsBase: -1.08, roofF: -0.38, roofR: 1.70, rgBase: 2.10, tail: 1.18, rearDrop: 0.03, tumble: 0.12, rails: true, cladding: true },
  sportive: { name: 'Sportive', desc: 'Coupé bas et large', L: 4.45, W: 1.94, H: 1.26, wheelR: 0.35, wheelBase: 2.62, sill: 0.24, nose: 0.62, belt: 0.84, wsBase: -0.62, roofF: 0.08, roofR: 0.92, rgBase: 1.95, tail: 0.92, rearDrop: 0.0, tumble: 0.22, spoiler: true, sport: true, rim: 'multi' },
  break: { name: 'Break', desc: 'Familiale à grand coffre', L: 4.70, W: 1.83, H: 1.48, wheelR: 0.33, wheelBase: 2.80, sill: 0.30, nose: 0.74, belt: 0.93, wsBase: -1.02, roofF: -0.22, roofR: 1.88, rgBase: 2.17, tail: 1.06, rearDrop: 0.06, tumble: 0.14 },
  utilitaire: { name: 'Utilitaire', desc: 'Fourgon de livraison', L: 5.10, W: 2.00, H: 2.15, wheelR: 0.36, wheelBase: 3.30, sill: 0.40, nose: 0.95, belt: 1.16, wsBase: -1.62, roofF: -1.05, roofR: 2.50, rgBase: 2.55, tail: 2.10, rearDrop: 0.0, tumble: 0.04, van: true },
};

export const COLORS = [
  { id: 'noir', name: 'Noir', hex: '#0d0f13' },
  { id: 'blanc', name: 'Blanc nacré', hex: '#e9ebee' },
  { id: 'gris', name: 'Gris titane', hex: '#5b6068' },
  { id: 'argent', name: 'Argent', hex: '#a9aeb5' },
  { id: 'rouge', name: 'Rouge', hex: '#b3121b' },
  { id: 'bleu', name: 'Bleu nuit', hex: '#163a8a' },
  { id: 'vert', name: 'Vert anglais', hex: '#1f4d3a' },
  { id: 'jaune', name: 'Jaune', hex: '#e8b30d' },
  { id: 'orange', name: 'Orange', hex: '#e2621b' },
  { id: 'violet', name: 'Violet', hex: '#4b2a7b' },
];

let envCache = new WeakMap();
export function environmentFor(renderer, kind = 'room') {
  const key = kind;
  let per = envCache.get(renderer);
  if (!per) { per = {}; envCache.set(renderer, per); }
  if (per[key]) return per[key];
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(kind === 'room' ? new RoomEnvironment() : skyScene(kind), 0.04).texture;
  pmrem.dispose();
  per[key] = tex;
  return tex;
}

// Environnement « ciel » pour la carte : ciel sombre au zénith (le toit reste de la couleur de la peinture),
// horizon clair et quelques bandes lumineuses latérales pour des reflets de carrosserie crédibles.
function skyScene(kind) {
  const scene = new THREE.Scene();
  const night = kind === 'night';
  const top = new THREE.Color(night ? 0x0b1220 : 0x34465e);
  const hor = new THREE.Color(night ? 0x5a6a84 : 0xc8d4e2);
  const bot = new THREE.Color(night ? 0x07090d : 0x2a2c30);
  const geo = new THREE.SphereGeometry(10, 48, 24);
  const cols = [];
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    const c = y > 0 ? hor.clone().lerp(top, Math.pow(y, 0.55)) : hor.clone().lerp(bot, Math.pow(-y, 0.35));
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const strip = new THREE.MeshBasicMaterial({ color: night ? 0xd0dcf5 : 0xffffff });
  for (const [x, z, ry] of [[-8, 0, Math.PI / 2], [8, 0, -Math.PI / 2], [0, -8, 0], [0, 8, Math.PI]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.9), strip);
    m.position.set(x, 1.6, z); m.rotation.y = ry;
    scene.add(m);
  }
  return scene;
}

function plateTexture(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 112;
  const g = c.getContext('2d');
  g.fillStyle = '#f7f7f4'; g.beginPath(); g.roundRect(0, 0, 512, 112, 14); g.fill();
  g.fillStyle = '#163ea8'; g.beginPath(); g.roundRect(0, 0, 70, 112, [14, 0, 0, 14]); g.fill();
  g.fillStyle = '#ffd200';
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.arc(35 + Math.cos(a) * 18, 40 + Math.sin(a) * 18, 3, 0, 7); g.fill(); }
  g.fillStyle = '#fff'; g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('B', 35, 98);
  g.fillStyle = '#a3172b'; g.font = 'bold 74px system-ui, "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText((text || 'AZZ-DRIVE').toUpperCase().slice(0, 10), 290, 60);
  g.strokeStyle = '#1b1b1b'; g.lineWidth = 4; g.beginPath(); g.roundRect(2, 2, 508, 108, 12); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const shared = {};
function sharedTextures() {
  if (!shared.shadow) {
    shared.shadow = radialTexture('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)');
    shared.glowRed = radialTexture('rgba(255,40,40,0.9)', 'rgba(255,0,0,0)');
    shared.glowWhite = radialTexture('rgba(255,244,214,0.85)', 'rgba(255,240,200,0)');
  }
  return shared;
}

function makeWheel(p, mats) {
  const g = new THREE.Group();
  const r = p.wheelR, w = p.van ? 0.24 : p.sport ? 0.28 : 0.25;
  const style = p.rim || (p.van ? 'van' : '5');
  // Pneu au profil arrondi (tour)
  const prof = [];
  const rimR = r * 0.7;
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    const bulge = Math.sin(a);
    prof.push(new THREE.Vector2(rimR + (r - rimR) * (0.55 + 0.45 * bulge), -w / 2 + (w * i) / 16 * 1.0 - Math.cos(a) * 0.0));
  }
  prof.unshift(new THREE.Vector2(rimR, -w / 2)); prof.push(new THREE.Vector2(rimR, w / 2));
  const tireGeo = new THREE.LatheGeometry(prof, 40);
  tireGeo.rotateZ(Math.PI / 2);
  g.add(new THREE.Mesh(tireGeo, mats.tire));
  // Disque et étrier de frein (visibles entre les branches)
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.82, rimR * 0.82, 0.03, 28), mats.disc);
  disc.rotation.z = Math.PI / 2; disc.position.x = -0.02; g.add(disc);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.09), mats.caliper);
  cal.position.set(0.0, rimR * 0.55, -rimR * 0.35); g.add(cal);
  g.userData.caliper = cal;
  // Jante : fond creux + branches doubles
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, w * 0.7, 32, 1, true), mats.rimDark);
  barrel.rotation.z = Math.PI / 2; g.add(barrel);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR - 0.008, 0.012, 8, 40), mats.rim);
  lip.rotation.y = Math.PI / 2; lip.position.x = w * 0.33; g.add(lip);
  const spokes = style === 'van' ? 6 : style === 'multi' ? 10 : style === 'y' ? 10 : style === 'aero' ? 5 : 5;
  const face = new THREE.Group();
  if (style === 'aero') {
    // Jante aérodynamique (voitures électriques) : flasque presque plein
    const plate = new THREE.Mesh(new THREE.CircleGeometry(rimR * 0.96, 36), mats.rimDark);
    plate.rotation.y = Math.PI / 2; plate.position.x = w * 0.28; face.add(plate);
  }
  for (let i = 0; i < spokes; i++) {
    const thin = style === 'multi' || style === 'y';
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.035, rimR * (style === 'aero' ? 0.6 : 0.92), thin ? 0.035 : 0.065), mats.rim);
    sp.geometry.translate(0, rimR * 0.46, 0);
    // jantes en Y : branches groupées par paires
    sp.rotation.x = (i / spokes) * Math.PI * 2 + (style === 'y' ? (i % 2 ? -0.16 : 0.16) : 0);
    sp.rotation.order = 'XYZ';
    sp.position.x = w * 0.3;
    // légère concavité : branches inclinées vers l'intérieur
    sp.geometry.rotateZ(-0.12);
    face.add(sp);
  }
  g.add(face);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.04, 20), mats.rim);
  hub.rotation.z = Math.PI / 2; hub.position.x = w * 0.3; g.add(hub);
  const cap = new THREE.Mesh(new THREE.CircleGeometry(0.045, 20), mats.chrome);
  cap.rotation.y = Math.PI / 2; cap.position.x = w * 0.3 + 0.021; g.add(cap);
  return g;
}

// Réunit les pièces d'un groupe par matière : une roue passe d'une vingtaine de tracés à cinq
function reunit(groupe, sauf = null) {
  const par = new Map(), sortie = new THREE.Group(); groupe.updateMatrixWorld(true); const inv = groupe.matrixWorld.clone().invert(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), v = new THREE.Vector3();
  groupe.traverse((o) => { if (!o.isMesh || o === sauf) return; if (!par.has(o.material)) par.set(o.material, { p: [], n: [], i: [] }); const d = par.get(o.material), g = o.geometry, b = d.p.length / 3; M.multiplyMatrices(inv, o.matrixWorld); N.getNormalMatrix(M);
    const P = g.attributes.position, Q = g.attributes.normal; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); d.p.push(v.x, v.y, v.z); v.fromBufferAttribute(Q, i).applyMatrix3(N).normalize(); d.n.push(v.x, v.y, v.z); }
    if (g.index) for (const k of g.index.array) d.i.push(b + k); else for (let k = 0; k < P.count; k++) d.i.push(b + k); g.dispose(); });
  for (const [m, d] of par) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)); g.setIndex(d.i); sortie.add(new THREE.Mesh(g, m)); }
  return sortie;
}

export function buildCar({ model = 'citadine', vid = '', color = '#0d0f13', plate = 'AZZ-DRIVE' } = {}) {
  const p = resolveSpec(MODELS, { model, vid }), root = new THREE.Group(), body = new THREE.Group(); root.name = 'car'; root.add(body);
  const c = caisse(p, 1), k = cotes(p, c.g), { zF, zR, r, f } = c.g;
  const mats = {
    paint: habille(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color), metalness: 0.35, roughness: 0.27, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide }), k),
    trim: new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.7, metalness: 0.1 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.9 }),
    rim: new THREE.MeshStandardMaterial({ color: p.sport || p.roofBlack ? 0x8f959d : 0xb9bec6, metalness: 0.95, roughness: 0.22 }),
    rimDark: new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.8, roughness: 0.4 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe8ecf0, metalness: 1, roughness: 0.12 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x6a6d73, metalness: 0.85, roughness: 0.4 }),
    caliper: new THREE.MeshStandardMaterial({ color: p.sport ? 0xc8202a : 0x3a3d42, metalness: 0.3, roughness: 0.4 }),
    plate: new THREE.MeshStandardMaterial({ map: plateTexture(plate), roughness: 0.5 }),
    stop: new THREE.MeshBasicMaterial({ color: 0x7a0a0e }),
  };
  body.add(new THREE.Mesh(geometrie(c), mats.paint));

  // Surface réelle à l'arrière et à l'avant : la plaque et les sorties d'échappement s'y posent
  const surface = (y, bout) => { let z = bout > 0 ? -9 : 9; for (let i = 0; i < c.pos.length; i += 3) if (c.zone[i / 3] === 0 && Math.abs(c.pos[i]) < 0.3 && Math.abs(c.pos[i + 1] - y) < 0.09) z = bout > 0 ? Math.max(z, c.pos[i + 2]) : Math.min(z, c.pos[i + 2]); return Math.abs(z) > 8 ? (bout > 0 ? r : f) : z; };
  const yR = p.van ? p.sill + 0.42 : p.sill + 0.35, yF = p.sill + 0.2;
  const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.113), mats.plate); pr.position.set(0, yR, surface(yR, 1) + 0.012); body.add(pr);
  const pf = pr.clone(); pf.rotation.y = Math.PI; pf.position.set(0, yF, surface(yF, -1) - 0.012); body.add(pf);
  // Troisième feu stop, au-dessus de la lunette
  const st = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.018, 0.03), mats.stop); st.position.set(0, c.g.haut(p.van ? r - 0.05 : p.roofR) - 0.03, p.van ? r - 0.005 : p.roofR + 0.05); body.add(st);

  const pieces = new THREE.Group(), pose = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); pieces.add(o); return o; };
  if (!p.van && !p.ev) for (const s of p.sport ? [-1, 1] : [-1]) { const o = pose(new THREE.CylinderGeometry(0.042, 0.045, 0.1, 18, 1, true), mats.chrome, s * p.W * 0.3, p.sill + 0.075, r - 0.035); o.rotation.x = Math.PI / 2; }
  const demiToit = (p.W / 2) * 0.952 * (1 - p.tumble);
  if (p.rails) for (const s of [-1, 1]) { // barres de toit, posées sur la courbe du pavillon
    const x = demiToit * 0.78, a = p.roofF + 0.25, b = p.roofR - 0.1, n = 10, pts = Array.from({ length: n + 1 }, (_, i) => { const z = a + ((b - a) * i) / n, bout = i === 0 || i === n; return new THREE.Vector3(s * x, c.toit(x, z) + (bout ? 0 : 0.045), z); });
    const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), 30, 0.014, 6), mats.chrome); pieces.add(t);
  }
  if (p.spoiler) { const y = c.g.haut(r - 0.2); pose(new THREE.BoxGeometry(p.W * 0.8, 0.024, 0.2), mats.trim, 0, y + 0.11, r - 0.17); for (const s of [-1, 1]) pose(new THREE.BoxGeometry(0.03, 0.12, 0.09), mats.trim, s * p.W * 0.3, y + 0.05, r - 0.16); }
  if (!p.van) { const a = pose(new THREE.ConeGeometry(0.03, 0.05, 12), mats.trim, 0, c.g.haut(p.roofR - 0.2) + 0.015, p.roofR - 0.2); a.scale.set(0.55, 1, 2.4); }
  if (pieces.children.length) body.add(reunit(pieces));

  // Roues
  const wheels = [];
  for (const z of [zF, zR]) for (const side of [-1, 1]) {
    const brut = makeWheel(p, mats), pivot = new THREE.Group(), cal = brut.userData.caliper, w = reunit(brut, cal);
    pivot.position.set(side * (p.W / 2 - 0.185), p.wheelR, z); if (side < 0) w.rotation.y = Math.PI;
    pivot.add(w, cal); root.add(pivot); wheels.push({ pivot, wheel: w, front: z === zF, side }); // l'étrier ne tourne pas
  }

  // Ombre portée + halos au sol
  const tx = sharedTextures();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(p.W * 1.45, p.L * 1.2), new THREE.MeshBasicMaterial({ map: tx.shadow, transparent: true, depthWrite: false, opacity: 0.8 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01; shadow.renderOrder = -1; root.add(shadow);
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(p.W * 1.08, p.L * 0.98), new THREE.MeshBasicMaterial({ map: tx.shadow, transparent: true, depthWrite: false, opacity: 0.95 }));
  ao.rotation.x = -Math.PI / 2; ao.position.y = 0.015; ao.renderOrder = -1; root.add(ao);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(p.W * 1.5, 1.7), new THREE.MeshBasicMaterial({ map: tx.glowRed, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.02, p.L / 2 + 0.45); root.add(glow);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(p.W * 2.0, 6.5), new THREE.MeshBasicMaterial({ map: tx.glowWhite, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.02, -p.L / 2 - 3.2); root.add(beam);

  root.userData = { spec: p, wheels, body, mats, glow, beam, feux: k, spin: 0, braque: 0, tangue: 0 };
  return root;
}

// Animation : roues, braquage, roulis, freinage, mode nuit. Les ressorts dépendent du temps écoulé : même souplesse à 30, 60 ou 120 images par seconde
export function animateCar(car, { speed = 0, turnRate = 0, braking = false, night = false, dt = 0.016 }) {
  const u = car.userData, vers = (a, b, t) => a + (b - a) * (1 - Math.exp(-dt / t));
  u.spin = (u.spin + (speed * dt) / u.spec.wheelR) % (Math.PI * 2);
  // Angle des roues : celui du virage réellement suivi (empattement × lacet ÷ vitesse), limité comme sur une vraie voiture
  const cible = THREE.MathUtils.clamp(Math.atan2(u.spec.wheelBase * turnRate, Math.max(2.5, speed)), -0.55, 0.55); u.braque = vers(u.braque, cible, 0.12);
  for (const w of u.wheels) { w.wheel.rotation.x = w.side < 0 ? u.spin : -u.spin; w.pivot.rotation.y = w.front ? -u.braque : 0; }
  u.body.rotation.z = vers(u.body.rotation.z, THREE.MathUtils.clamp(turnRate * speed * 0.006, -0.04, 0.04), 0.28);
  u.body.rotation.x = vers(u.body.rotation.x, braking ? -0.014 : 0, 0.3);
  const intensite = braking ? 2.6 : night ? 1.25 : 0.55; u.feux.uFeu.value.setRGB(intensite, intensite * 0.05, intensite * 0.04); u.feux.uPhare.value = night ? 1.4 : 0.3;
  u.mats.stop.color.setHex(braking ? 0xff3b3b : 0x5a080b);
  u.glow.material.opacity = braking ? 0.6 : night ? 0.35 : 0;
  u.beam.material.opacity = night ? 0.3 : 0;
}

export function disposeCar(car) {
  car.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const m = o.material;
      if (m.map && m.map !== shared.shadow && m.map !== shared.glowRed && m.map !== shared.glowWhite) m.map.dispose();
      m.dispose();
    }
  });
}

// Portrait de la voiture sur fond transparent, pour l'accueil. Gardé en mémoire : une seule image par voiture
const portraits = new Map();
export function portrait(spec, W = 612, H = 408) {
  const cle = JSON.stringify([spec.vid, spec.model, spec.color, spec.plate]); if (portraits.has(cle)) return portraits.get(cle);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.debug.checkShaderErrors = false; r.setSize(W, H, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
  const s = new THREE.Scene(); s.environment = environmentFor(r, 'day'); const k = new THREE.DirectionalLight(0xfff3df, 2.6); k.position.set(-3, 7, -4); s.add(k, new THREE.HemisphereLight(0xffffff, 0xb9b2a4, 1.1));
  const v = buildCar(spec); v.userData.glow.visible = v.userData.beam.visible = false; animateCar(v, { night: false, turnRate: 0, dt: 1 }); for (const w of v.userData.wheels) if (w.front) w.pivot.rotation.y = 0.32; v.userData.feux.uPhare.value = 1; s.add(v);
  const L = v.userData.spec.L, a = 2.28 + Math.PI, c = new THREE.PerspectiveCamera(24, W / H, 0.1, 60), d = L * 2.08 + 1.2; c.position.set(Math.sin(a) * d, 1.75, Math.cos(a) * d); c.lookAt(0, 0.62, 0); r.render(s, c);
  const url = r.domElement.toDataURL('image/webp', 0.9); disposeCar(v); s.environment.dispose(); envCache.delete(r); r.dispose(); r.forceContextLoss(); portraits.set(cle, url); return url;
}

// Aperçu « garage » : scène studio qui tourne lentement
export class Garage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.debug.checkShaderErrors = false; // cette vérification fige l'écran pendant la préparation de la 3D
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.environment = environmentFor(this.renderer, 'day');
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 6, 3); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc6ff, 1.0); rim.position.set(-5, 3, -4); this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x202024, 0.6));
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.5, 3.62, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004;
    this.scene.add(ring);
    this.angle = 0.7;
    this.running = false;
    this.drag = null;
    canvas.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, a: this.angle }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (this.drag) this.angle = this.drag.a + (e.clientX - this.drag.x) * 0.01; });
    canvas.addEventListener('pointerup', () => { this.drag = null; });
    this.loop = this.loop.bind(this);
  }
  setCar(spec) {
    if (this.car) { this.scene.remove(this.car); disposeCar(this.car); }
    this.car = buildCar(spec);
    this.car.userData.glow.visible = false;
    this.car.userData.beam.visible = false;
    this.scene.add(this.car);
    const L = this.car.userData.spec.L;
    this.dist = L * 1.55 + 2.2;
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  start() { if (!this.running) { this.running = true; this.resize(); requestAnimationFrame(this.loop); } }
  stop() { this.running = false; }
  destroy() { this.running = false; try { if (this.car) disposeCar(this.car); this.renderer.dispose(); this.renderer.forceContextLoss(); } catch {} }
  loop() {
    if (!this.running) return;
    if (!this.drag) this.angle += 0.004;
    const d = this.dist || 8;
    this.camera.position.set(Math.sin(this.angle) * d, 1.7, Math.cos(this.angle) * d);
    this.camera.lookAt(0, 0.62, 0);
    if (this.car) animateCar(this.car, { speed: 0, dt: 0.016 });
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  }
}

// Couche personnalisée MapLibre : la voiture rendue dans la scène de la carte
export class CarLayer {
  constructor() {
    this.id = 'azz-car';
    this.type = 'custom';
    this.renderingMode = '3d';
    this.pose = null; // {lngLat, heading, scale}
    this.spec = null;
    this.night = false;
    this.anim = { speed: 0, turnRate: 0, braking: false };
    this.lastT = performance.now();
  }
  setSpec(spec) {
    this.spec = spec;
    if (this.scene) this.rebuild();
  }
  rebuild() {
    if (this.car) { this.scene.remove(this.car); disposeCar(this.car); }
    this.car = buildCar(this.spec || {});
    this.scene.add(this.car);
  }
  onAdd(map, gl) {
    this.map = map;
    if (!this.renderer || this.gl !== gl) {
      this.gl = gl;
      this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      this.renderer.debug.checkShaderErrors = false;
      this.renderer.autoClear = false;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.0;
      this.scene = new THREE.Scene();
      this.scene.environment = environmentFor(this.renderer, this.night ? 'night' : 'day');
      this.envKind = this.night ? 'night' : 'day';
      this.camera = new THREE.Camera();
      this.hemi = new THREE.HemisphereLight(0xdde6ff, 0x30302c, 0.9);
      this.scene.add(this.hemi);
      this.sun = new THREE.DirectionalLight(0xffffff, 1.6);
      this.sun.position.set(-3, 8, 5);
      this.scene.add(this.sun);
      this.back = new THREE.DirectionalLight(0xbcd2ff, 0.5);
      this.back.position.set(2, 4, 8);
      this.scene.add(this.back);
      this.rebuild();
    }
  }
  render(gl, args) {
    if (!this.pose || !this.car || !window.maplibregl) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    const { lngLat, heading, scale } = this.pose;
    const mc = window.maplibregl.MercatorCoordinate.fromLngLat(lngLat, 0);
    const s = mc.meterInMercatorCoordinateUnits() * (scale || 1);
    this.car.rotation.y = THREE.MathUtils.degToRad(-heading);
    animateCar(this.car, { ...this.anim, night: this.night, dt });
    this.hemi.intensity = this.night ? 0.55 : 0.95;
    this.sun.intensity = this.night ? 0.7 : 1.7;
    const kind = this.night ? 'night' : 'day';
    if (this.envKind !== kind) { this.envKind = kind; this.scene.environment = environmentFor(this.renderer, kind); }
    this.scene.environmentIntensity = this.night ? 0.9 : 1.0;

    const m = new THREE.Matrix4().fromArray((args.defaultProjectionData && args.defaultProjectionData.mainMatrix) || args.modelViewProjectionMatrix);
    const l = new THREE.Matrix4()
      .makeTranslation(mc.x, mc.y, mc.z)
      .scale(new THREE.Vector3(s, -s, s))
      .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    const mvp = m.multiply(l);
    // Position de la caméra dans le repère du modèle (pour des reflets corrects)
    const inv = mvp.clone().invert();
    const eye = new THREE.Vector4(0, 0, -1, 0).applyMatrix4(inv);
    let eyePos = new THREE.Vector3(0, 30, 30);
    if (Math.abs(eye.w) > 1e-12) eyePos = new THREE.Vector3(eye.x / eye.w, eye.y / eye.w, eye.z / eye.w);
    if (!isFinite(eyePos.x) || eyePos.length() > 1e6) eyePos.set(0, 30, 30);
    // Éclairage lié à la caméra : la face visible reste bien éclairée et le toit ne « brûle » pas.
    const ed = eyePos.clone().setY(0).normalize();
    const side = new THREE.Vector3(-ed.z, 0, ed.x);
    this.sun.position.set(ed.x * 4 + side.x * 2, 9, ed.z * 4 + side.z * 2);
    this.back.position.set(side.x * 6 - ed.x * 2, 2.5, side.z * 6 - ed.z * 2);
    this.camera.projectionMatrix.copy(mvp).multiply(new THREE.Matrix4().makeTranslation(eyePos.x, eyePos.y, eyePos.z));
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.camera.matrixWorld.makeTranslation(eyePos.x, eyePos.y, eyePos.z);
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }
}
