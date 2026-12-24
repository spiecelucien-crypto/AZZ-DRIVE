// Poste de conduite, fixé à la caméra : capot, planche de bord, volant, montant, rétroviseurs et deux écrans qui affichent
// la vraie vitesse, la limite et la prochaine manœuvre. Repère : l'œil est à l'origine, x à droite, y en haut, -z devant.
import * as THREE from 'three';
import { maneuverIcon } from '../icons.js';

const V3 = THREE.Vector3, AXE = 0.36; // l'œil est à 36 cm à gauche du milieu de la voiture

// Surface tendue entre des profils : f(u, v) rend [x, y, z]
function nappe(f, nu, nv, ru = 1, rv = 1) {
  const p = [], t = [], i = [];
  for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) { p.push(...f(a / nu, b / nv)); t.push((a / nu) * ru, (b / nv) * rv); }
  for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) { const k = b * (nu + 1) + a; i.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(i); g.computeVertexNormals(); return g;
}
// Plaque aux coins ronds, bords adoucis
function forme(l, h, r) {
  const s = new THREE.Shape(), x = l / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s;
}
function plaque(l, h, e, r) {
  const b = Math.min(e * 0.4, 0.006), g = new THREE.ExtrudeGeometry(forme(l, h, r), { depth: e, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 8 }); g.translate(0, 0, -e / 2); return g;
}
function glace(l, h, r) { // miroir plat aux coins ronds ; l'image y est retournée, comme dans un vrai rétroviseur
  const g = new THREE.ShapeGeometry(forme(l, h, r), 8), p = g.attributes.position, t = g.attributes.uv; for (let i = 0; i < p.count; i++) t.setXY(i, 0.5 - p.getX(i) / l, 0.5 + p.getY(i) / h); return g;
}
function grain() { // cuir et mousse : petites bosses serrées
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128); let k = 7; const al = () => { k = (Math.imul(k, 1664525) + 1013904223) >>> 0; return k / 4294967296; };
  for (let i = 0; i < 1500; i++) { const x = al() * 128, y = al() * 128, r = 1 + al() * 2.2; g.fillStyle = al() < 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.2)'; for (const dx of [0, -128, 128]) { g.beginPath(); g.ellipse(x + dx, y, r, r * 0.8, al() * 3, 0, 7); g.fill(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

const fleches = new Map(); // dessins de manœuvre, une image par sens
function fleche(sens, pret) {
  if (!fleches.has(sens)) { const i = new Image(); i.onload = () => { i.pret = true; pret(); }; i.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(maneuverIcon(sens, 192).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/currentColor/g, '#ffffff')); fleches.set(sens, i); }
  const i = fleches.get(sens); return i.pret ? i : null;
}
const POLICE = 'Rubik, system-ui, sans-serif';
function ecran(l, h, larg, haut) {
  const c = document.createElement('canvas'); c.width = larg; c.height = haut; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ map: t, fog: false, toneMapped: false })); return { m, t, g: c.getContext('2d'), l: larg, h: haut, cle: '' };
}
function court(g, texte, max) { let t = texte || ''; while (t.length > 3 && g.measureText(t).width > max) t = t.slice(0, -2).trimEnd() + '…'; return t; }

function dessineCompteur(e, d) {
  const { g, l, h } = e, f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#101a4a'); f.addColorStop(1, '#0a1030'); g.fillStyle = f; g.fillRect(0, 0, l, h);
  const a = Math.min(1, d.v / 140); g.lineCap = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.moveTo(26, h - 20); g.lineTo(l - 26, h - 20); g.stroke();
  if (a > 0.01) { g.strokeStyle = d.trop ? '#ff5b4a' : '#ffc91f'; g.beginPath(); g.moveTo(26, h - 20); g.lineTo(26 + (l - 52) * a, h - 20); g.stroke(); }
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = d.trop ? '#ff8a7c' : '#ffffff'; g.font = `800 104px ${POLICE}`; g.fillText(d.v, l / 2, 100); g.fillStyle = 'rgba(255,255,255,.7)'; g.font = `500 22px ${POLICE}`; g.fillText('km/h', l / 2, 126);
  if (d.limite) { g.fillStyle = '#fff'; g.beginPath(); g.arc(78, 68, 46, 0, 7); g.fill(); g.strokeStyle = '#e0202b'; g.lineWidth = 11; g.beginPath(); g.arc(78, 68, 39, 0, 7); g.stroke(); g.fillStyle = '#101014'; g.font = `800 ${d.limite > 99 ? 32 : 40}px ${POLICE}`; g.fillText(d.limite, 78, 82); }
  if (d.sens) { const i = fleche(d.sens, () => { e.cle = ''; }); if (i) g.drawImage(i, l - 122, 12, 78, 78); g.fillStyle = '#fff'; g.font = `700 27px ${POLICE}`; g.fillText(d.dist, l - 83, 120); }
}
function dessineNavigation(e, d) {
  const { g, l, h } = e; g.fillStyle = '#0d1333'; g.fillRect(0, 0, l, h); g.textBaseline = 'alphabetic';
  if (d.sens) {
    g.fillStyle = '#2f5bff'; g.fillRect(0, 0, l, h); g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.roundRect(12, 12, l - 24, h - 24, 20); g.stroke();
    const i = fleche(d.sens, () => { e.cle = ''; }); if (i) g.drawImage(i, 34, 40, 160, 160);
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `800 82px ${POLICE}`; g.fillText(d.dist, 214, 112); g.font = `600 33px ${POLICE}`; g.fillText(court(g, d.titre, l - 244), 214, 164); g.fillStyle = '#ffe07a'; g.font = `500 30px ${POLICE}`; g.fillText(court(g, d.rue, l - 72), 38, 256);
  } else { g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `800 58px ${POLICE}`; g.fillText('AZZ DRIVE', l / 2, h / 2 + 4); g.fillStyle = '#ffc91f'; g.font = `600 30px ${POLICE}`; g.fillText(court(g, d.rue || 'Bonne route', l - 60), l / 2, h / 2 + 52); }
}

export class Habitacle extends THREE.Group {
  constructor(couleur) {
    super(); const bosses = grain(), std = (color, roughness, o) => new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.5, ...o });
    const m = this.m = { mousse: std(0x2b2e37, 0.86, { bumpMap: bosses, bumpScale: 0.7, side: THREE.DoubleSide }), bas: std(0x3a3d47, 0.8, { bumpMap: bosses, bumpScale: 0.5, side: THREE.DoubleSide }), noir: std(0x0c0d10, 0.35), cuir: std(0x1a1b20, 0.58, { bumpMap: bosses, bumpScale: 0.6 }), metal: std(0xc9ced6, 0.28, { metalness: 0.9, envMapIntensity: 0.9 }), tissu: std(0x5f6168, 0.95), couture: std(0xffc91f, 0.7), glace: std(0xe8eef5, 0.04, { metalness: 1, envMapIntensity: 1.5 }), retro: new THREE.MeshBasicMaterial({ color: 0xd8dde6, fog: false }), peint: new THREE.MeshPhysicalMaterial({ color: couleur, metalness: 0.1, roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.1, envMapIntensity: 0.55, side: THREE.DoubleSide }), filet: new THREE.MeshBasicMaterial({ color: 0x2f5bff, fog: false }) };
    const pose = (g, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, dans = this) => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); dans.add(o); return o; };

    // Capot : bombé au milieu, deux plis, bords et nez qui plongent
    pose(nappe((u, v) => { const x = (u - 0.5) * 2, b = Math.abs(x), z = v; return [AXE + x * (0.8 - 0.07 * z * z), -0.352 - 0.085 * z - 0.05 * x * x - 0.12 * Math.pow(b, 7) - 0.15 * Math.pow(z, 7) + 0.014 * Math.exp(-Math.pow((b - 0.62 + 0.16 * z) / 0.055, 2)), -0.98 - 1.16 * z]; }, 44, 20), m.peint);

    // Planche de bord : dessus de mousse, arrondi, puis face
    const profil = new THREE.CatmullRomCurve3([[-1.3, -0.395], [-1.08, -0.36], [-0.92, -0.35], [-0.82, -0.352], [-0.765, -0.368], [-0.75, -0.392]].map(([z, y]) => new V3(0, y, z)));
    const creux = (u) => { const x = u * 2.5 - 0.92, q = (x - AXE) / 1.25; return [x, -0.035 * q * q * q * q, 0.07 * q * q]; };
    pose(nappe((u, v) => { const [x, dy, dz] = creux(u), p = profil.getPoint(v); return [x, p.y + dy, p.z - dz]; }, 40, 22, 30, 9), m.mousse);
    const face = (y0, y1, z0, z1, mat, ru, rv) => pose(nappe((u, v) => { const [x, dy, dz] = creux(1 - u); return [x, y0 + (y1 - y0) * v + dy, z0 + (z1 - z0) * v - dz]; }, 40, 4, ru, rv), mat);
    face(-0.392, -0.405, -0.75, -0.744, m.filet); face(-0.405, -0.452, -0.744, -0.742, m.metal); face(-0.452, -0.8, -0.742, -0.62, m.bas, 30, 5);
    for (const x of [-0.5, 0.95]) { pose(plaque(0.19, 0.072, 0.02, 0.02), m.noir, x, -0.43, -0.752); for (let k = 0; k < 4; k++) pose(plaque(0.165, 0.005, 0.012, 0.002), m.metal, x, -0.455 + k * 0.0165, -0.738, 0.35); }

    // Écrans : compteur au-dessus du volant, navigation au milieu
    pose(plaque(0.33, 0.108, 0.02, 0.018), m.noir, 0, -0.268, -0.826, -0.2); pose(plaque(0.22, 0.05, 0.05, 0.02), m.mousse, 0, -0.335, -0.85, -0.2);
    this.compteur = ecran(0.316, 0.0938, 512, 152); this.compteur.m.position.set(0, -0.2655, -0.8095); this.compteur.m.rotation.x = -0.2; this.add(this.compteur.m);
    const nav = new THREE.Group(); nav.position.set(0.47, -0.262, -0.83); nav.rotation.set(-0.16, -0.3, 0, 'YXZ'); this.add(nav); pose(plaque(0.29, 0.17, 0.016, 0.018), m.noir, 0, 0, 0, 0, 0, 0, nav); pose(plaque(0.12, 0.09, 0.03, 0.02), m.noir, 0, -0.09, -0.02, 0, 0, 0, nav);
    this.navigation = ecran(0.274, 0.154, 512, 288); this.navigation.m.position.z = 0.0155; nav.add(this.navigation.m);

    // Volant : jante aplatie en bas, trois branches, moyeu
    const v = this.volant = new THREE.Group(), R = 0.172;
    class Jante extends THREE.Curve { constructor(r) { super(); this.r = r; } getPoint(t, o = new V3()) { const a = t * Math.PI * 2, y = Math.sin(a) * this.r, b = -0.8 * this.r; return o.set(Math.cos(a) * this.r, y < b ? b + (y - b) * 0.28 : y, 0); } }
    const jante = new THREE.TubeGeometry(new Jante(R), 84, 0.0165, 14, true); const uv = jante.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 22, uv.getY(i) * 2.2); pose(jante, m.cuir, 0, 0, 0, 0, 0, 0, v);
    for (let k = 0; k < 70; k++) { const a = (k / 70) * Math.PI * 2 + 0.02, p = new Jante(R - 0.0125).getPoint(a / (Math.PI * 2)); pose(new THREE.BoxGeometry(0.0022, 0.0065, 0.0022), m.couture, p.x, p.y, 0.0112, 0, 0, a + 0.35, v); }
    pose(new THREE.SphereGeometry(0.062, 32, 18).scale(1.12, 0.92, 0.42), m.cuir, 0, -0.004, 0.006, 0, 0, 0, v);
    for (const s of [-1, 1]) { pose(plaque(0.088, 0.044, 0.016, 0.012), m.noir, s * 0.105, 0.004, 0, 0, 0, s * 0.06, v); pose(plaque(0.078, 0.007, 0.006, 0.003), m.metal, s * 0.11, -0.022, 0.008, 0, 0, s * 0.06, v); for (const y of [0.012, -0.006]) pose(plaque(0.022, 0.011, 0.005, 0.004), m.bas, s * 0.098, y, 0.0115, 0, 0, s * 0.06, v); }
    pose(plaque(0.034, 0.09, 0.012, 0.01), m.metal, 0, -0.092, -0.002, 0, 0, 0, v);
    { const s = new THREE.Shape(); s.moveTo(0, 0.017); s.lineTo(0.0145, -0.014); s.lineTo(0, -0.007); s.lineTo(-0.0145, -0.014); pose(new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: false }), m.metal, 0, -0.002, 0.0305, 0, 0, 0, v); }
    this.fusionne(v); const col = new THREE.Group(); col.position.set(0, -0.462, -0.6); col.rotation.x = -0.4; col.add(v); this.add(col);
    pose(new THREE.CylinderGeometry(0.045, 0.06, 0.16, 20), m.noir, 0, -0.5, -0.7, Math.PI / 2 - 0.4);

    // Montants, pavillon et rétroviseurs
    for (const s of [-1, 1]) { const x = (d) => AXE + s * d, c = new THREE.CatmullRomCurve3([new V3(x(1.12), -0.42, -1.06), new V3(x(1.06), -0.1, -0.86), new V3(x(0.97), 0.18, -0.62), new V3(x(0.86), 0.4, -0.3)]); pose(new THREE.TubeGeometry(c, 20, 0.031, 12), m.tissu); }
    pose(nappe((u, w) => [AXE + (u - 0.5) * 2.1, 0.41 + 0.03 * (1 - Math.pow(2 * u - 1, 2)) + 0.05 * w, -0.62 + 0.6 * w], 14, 3), m.tissu.clone()).material.side = THREE.DoubleSide;
    const r = this.retro = new THREE.Group(); r.position.set(0.36, 0.235, -0.64); r.rotation.set(0.1, -0.34, 0); this.add(r); pose(plaque(0.25, 0.07, 0.026, 0.028), m.noir, 0, 0, 0, 0, 0, 0, r); pose(new THREE.CylinderGeometry(0.009, 0.012, 0.13, 10), m.noir, 0, 0.08, -0.03, 0, 0, 0, r); pose(glace(0.234, 0.056, 0.024), m.retro, 0, 0, 0.0195, 0, 0, 0, r); this.fusionne(r);
    pose(new THREE.SphereGeometry(0.1, 28, 18).scale(1.05, 0.72, 0.6), m.peint, -0.98, -0.235, -0.86, 0, 0.3); pose(plaque(0.165, 0.105, 0.01, 0.03), m.glace, -0.955, -0.235, -0.798, 0, 0.42);
    this.fusionne(this, [this.compteur.m]);
    this.cible = new THREE.WebGLRenderTarget(512, 124, { type: THREE.HalfFloatType, samples: 2 }); m.retro.map = this.cible.texture; this.oeil = new THREE.PerspectiveCamera(13, 512 / 124, 2.5, 1400);
    this.fusionne(nav, [this.navigation.m]);

    this.lueur = new THREE.PointLight(0x7f9dff, 0, 1.6, 1.5); this.lueur.position.set(0.12, -0.12, -0.55); this.add(this.lueur);
    if (document.fonts && document.fonts.load) Promise.all(['800', '600'].map((g) => document.fonts.load(`${g} 40px Rubik`))).then(() => { this.compteur.cle = this.navigation.cle = ''; }, () => {});
  }
  // Une seule pièce par matière : moins d'ordres au processeur graphique
  fusionne(hote, sauf = []) {
    const par = new Map(); for (const o of [...hote.children]) { if (!o.isMesh || sauf.includes(o)) continue; o.updateMatrix(); if (!par.has(o.material)) par.set(o.material, []); par.get(o.material).push(o); }
    for (const [mat, l] of par) {
      if (l.length < 2) continue; const P = [], N = [], T = [], I = [];
      for (const o of l) { const g = o.geometry.applyMatrix4(o.matrix), b = P.length / 3, n = g.attributes.position.count, t = g.attributes.uv; for (const [d, a] of [[P, g.attributes.position], [N, g.attributes.normal]]) for (let i = 0; i < n; i++) d.push(a.getX(i), a.getY(i), a.getZ(i)); for (let i = 0; i < n; i++) T.push(t.getX(i), t.getY(i)); if (g.index) for (const k of g.index.array) I.push(b + k); else for (let k = 0; k < n; k++) I.push(b + k); hote.remove(o); g.dispose(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); hote.add(new THREE.Mesh(g, mat));
    }
  }
  // e : { vitesse (m/s), taux (rad/s), bord: { limite, trop, sens, dist, titre, rue } }
  anime(e, taux, nuit, dt) {
    const but = -THREE.MathUtils.clamp(taux * 2.6, -2.2, 2.2); this.volant.rotation.z += (but - this.volant.rotation.z) * (1 - Math.exp(-dt * 6)); this.lueur.intensity = nuit * 0.16;
    const b = e.bord || {}, d = { ...b, v: Math.round(e.vitesse * 3.6) };
    for (const [ec, cle, f] of [[this.compteur, [d.v, d.limite, d.trop, d.sens, d.dist].join('|') + '.', dessineCompteur], [this.navigation, [d.sens, d.dist, d.titre, d.rue].join('|') + '.', dessineNavigation]]) if (ec.cle !== cle) { ec.cle = cle; f(ec, d); ec.t.needsUpdate = true; }
    if (this.nuit !== nuit) { this.nuit = nuit; const k = 1 - nuit * 0.28; this.compteur.m.material.color.setScalar(k); this.navigation.m.material.color.setScalar(k); this.m.filet.color.set(0x2f5bff).multiplyScalar(0.55 + nuit * 0.7); }
  }
  // Le rétroviseur montre vraiment la rue derrière : une petite image, une fois sur trois
  reflete(rendu, scene, x, z, cap, large) {
    this.retro.visible = large; if (!large || (this.tour = (this.tour || 0) + 1) % 3 !== 1) return; const o = this.oeil, a = cap * Math.PI / 180; o.position.set(x, 1.38, z); o.lookAt(x - Math.sin(a) * 20, 1.05, z + Math.cos(a) * 20); o.updateMatrixWorld();
    const cible = rendu.getRenderTarget(), ombres = rendu.shadowMap.autoUpdate; this.visible = false; rendu.shadowMap.autoUpdate = false; rendu.setRenderTarget(this.cible); rendu.render(scene, o); rendu.setRenderTarget(cible); rendu.shadowMap.autoUpdate = ombres; this.visible = true;
  }
  jette() { this.cible.dispose(); this.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); this.compteur.t.dispose(); this.navigation.t.dispose(); this.m.mousse.bumpMap.dispose(); }
}
