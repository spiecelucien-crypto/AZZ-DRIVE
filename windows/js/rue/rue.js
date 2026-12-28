// Vue « rue » : on roule à hauteur de voiture dans la ville réelle, bâtiments à gauche et à droite.
import * as THREE from 'three';
import { buildCar, animateCar, disposeCar } from '../car3d.js';
import { textureHalo, texturePhares, textureTexte } from './textures.js';
import { matieres } from './matieres.js';
import { matiereMur, matiereSol, TAILLES, SOL_M, SOL_T } from './nuances.js';
import { Arbres } from './arbres.js';
import { lampadaires, chevrons, panneauVitesse, panneauDirection } from './objets.js';
import { Habitacle } from './habitacle.js';
import { Ciel, soleil, ambiance } from './ciel.js';
import { Chemin, adouci } from './chemin.js';
import { construitTunnel } from './tunnel.js';
import { EnVis } from './vis.js';
import { Ressort } from '../mouvement.js';
import { Autos, FOURGON, TEINTES } from './autos.js';
import { Trafic, surTrajet, ecarte, passage } from './autres.js';

const V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp, RAD = Math.PI / 180;
const RAYON = 620;
const PLANS = ['fond', 'bas', 'route', 'traits'];
const angle = (a, b) => ((b - a + 540) % 360) - 180;

export class Rue {
  constructor(hote, { source = null, tilejson = null, webgl = {} } = {}) {
    this.hote = hote; this.source = source; this.tilejson = tilejson;
    this.vue = 'derriere'; this.lumiere = 'auto'; this.cellules = new Map(); this.file = []; this.amis = new Map(); this.reperes = new Map(); this.ecoute = {};
    this.resEcart = new Ressort(4.2); this.resCam = new Ressort(4.6); this.decal = 0; this.decalVoulu = 0; this.rueActuelle = ''; this.complet = false; this.qualite = 2;
    const tactile = matchMedia('(pointer: coarse)').matches;
    const r = (this.rendu = new THREE.WebGLRenderer({ antialias: !tactile || devicePixelRatio < 2.5, powerPreference: 'high-performance', ...webgl }));
    r.debug.checkShaderErrors = false; // cette vérification fige l'écran pendant la préparation de la 3D
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.ratioMax = Math.min(devicePixelRatio || 1, tactile ? 1.75 : 2); this.ratio = this.ratioMax; r.setPixelRatio(this.ratio);
    hote.appendChild(r.domElement); r.domElement.setAttribute('aria-label', 'Vue de la rue en 3D');
    r.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.dit('perdu'); });
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(62, 1, 0.12, 1400); this.scene.add(this.cam);
    this.scene.fog = new THREE.Fog(0xcccccc, 130, RAYON * 0.95);
    this.construit(); this.taille();
  }
  sur(n, f) { this.ecoute[n] = f; return this; }
  dit(n, v) { const f = this.ecoute[n]; if (f) f(v); }

  construit() {
    const S = this.scene, an = Math.min(8, this.rendu.capabilities.getMaxAnisotropy());
    const M = (this.mat = matieres(this.rendu, an)), t = (r) => ({ value: r.texture });
    this.u = { matC: t(M.matC), matN: t(M.matN), ouvC: t(M.ouvC), ouvN: t(M.ouvN), tm: { value: TAILLES }, solM: { value: SOL_M }, solT: { value: SOL_T }, nuit: { value: 0 }, axe: { value: new THREE.Vector4() }, temps: { value: 0 }, soleil: { value: new V3(0, 1, 0) }, astre: { value: new THREE.Color() }, lampes: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -99, 0, 0)) } };
    this.voute = new Ciel(this.rendu, this.mat.leger); this.ciel = this.voute.dome; this.voute.u.temps = this.u.temps; S.add(this.ciel);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x6b665c, 1); S.add(this.hemi);
    const s = (this.sol = new THREE.DirectionalLight(0xffffff, 3)); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); const c = s.shadow.camera; c.left = c.bottom = -72; c.right = c.top = 72; c.near = 1; c.far = 330; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.12; S.add(s, s.target);
    const u = this.u; this.matMur = matiereMur(u); this.matSol = matiereSol(u);
    this.matPied = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, vertexColors: true, depthWrite: false, fog: false });
    // Mobilier
    this.arbres = new Arbres(S, this.u, this.mat.leger);
    this.nL = 260; [this.mats, this.tetes] = lampadaires(this.nL);
    this.nV = 150; this.garees = new Autos(S, this.nV); this.gares = [];
    for (const m of [this.mats, this.tetes]) { m.count = 0; m.frustumCulled = false; m.castShadow = m !== this.tetes; m.receiveShadow = false; S.add(m); }
    this.halo = textureHalo();
    const flaque = new THREE.PlaneGeometry(1, 1); flaque.rotateX(-Math.PI / 2);
    this.flaques = new THREE.InstancedMesh(flaque, new THREE.MeshBasicMaterial({ map: this.halo, color: 0xffb765, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }), this.nL); this.flaques.frustumCulled = false; this.flaques.renderOrder = -4; this.flaques.count = 0; S.add(this.flaques);
    this.points = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.nL * 3), 3)), new THREE.PointsMaterial({ map: this.halo, color: 0xffcf8f, size: 2.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); this.points.frustumCulled = false; this.points.geometry.setDrawRange(0, 0); S.add(this.points);
    // Phares
    this.faisceau = new THREE.Mesh(new THREE.PlaneGeometry(13, 26), new THREE.MeshBasicMaterial({ map: texturePhares(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 })); this.faisceau.geometry.rotateX(-Math.PI / 2); this.faisceau.geometry.translate(0, 0.02, -14.4); this.faisceau.renderOrder = -3; S.add(this.faisceau);
    this.phare = new THREE.SpotLight(0xfff0d8, 0, 60, 0.5, 0.7, 1.1); S.add(this.phare, this.phare.target);
    // Ruban du trajet
    this.nR = 96; const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.nR * 6), 3)); rg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.nR * 4), 2)); const ix = []; for (let i = 0; i < this.nR - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); rg.setIndex(ix); rg.setDrawRange(0, 0);
    this.ruban = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { temps: u.temps, portee: { value: 200 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 v; uniform float temps,portee; void main(){ float x=abs(v.x*2.-1.); float a=smoothstep(1.,.86,x)*smoothstep(0.,7.,v.y)*smoothstep(portee,portee*.55,v.y); float p=fract((v.y+x*1.15)/7.-temps*.55); float c=smoothstep(.0,.03,p)*smoothstep(.2,.17,p)*step(x,.72); vec3 k=mix(vec3(.03,.13,1.),vec3(1.),c); k+=vec3(.25,.35,.2)*smoothstep(.8,.9,x); gl_FragColor=vec4(k,a*mix(.62,.95,c));\n#include <colorspace_fragment>\n}' }));
    this.ruban.frustumCulled = false; this.ruban.renderOrder = -2; S.add(this.ruban);
    this.fleches = chevrons(); this.fleches.visible = false; S.add(this.fleches);
    const col = new THREE.CylinderGeometry(1.6, 1.6, 60, 24, 1, true); col.translate(0, 30, 0); this.but = new THREE.Mesh(col, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float y; void main(){ y=position.y/60.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float y; void main(){ gl_FragColor=vec4(.15,.84,.91,.55*pow(1.-y,2.)); }' })); this.but.visible = false; S.add(this.but);
    this.moi = new THREE.Group(); S.add(this.moi);
  }

  // ---------- Décor ----------
  origine(coord) {
    const [lon, lat] = coord; this.O = { lon, lat, kx: 111319.49 * Math.cos(lat * RAD), ky: 111319.49 };
    for (const k of [...this.cellules.keys()]) this.retire(k); this.file.length = 0; this.complet = false; this.dernierBesoin = null;
    this.trLoc = null; const m = { t: 'debut', origine: this.O, source: this.source, tilejson: this.tilejson };
    if (this.fil) { this.fil.postMessage(m); this.envoieVoies(); return; }
    const recu = (d) => { if (d.t === 'cellule') this.file.push(d.c); else if (d.t === 'complet') { this.complet = true; this.dit('complet'); } else if (d.t === 'erreur') this.dit('erreur', d.m); };
    const direct = () => import('./ouvrier.js').then((o) => { o.branche(recu); this.fil = { postMessage: (x) => o.recoit(x), terminate() {} }; o.recoit(m); this.envoieVoies(); this.dernierBesoin = null; });
    try { this.fil = new Worker(new URL('./fil.js', import.meta.url), { type: 'module' }); this.fil.onmessage = (e) => recu(e.data); this.fil.onerror = (e) => { e.preventDefault(); if (!this.cellules.size && !this.file.length) { this.fil.terminate(); this.fil = null; direct(); } }; this.fil.postMessage(m); this.envoieVoies(); } catch { direct(); }
  }
  local(c) { return [(c[0] - this.O.lon) * this.O.kx, (this.O.lat - c[1]) * this.O.ky]; }
  ajoute(c) {
    if (this.cellules.has(c.cle)) this.retire(c.cle); // même endroit redessiné avec le bon nombre de bandes
    const G = new THREE.Group(); const boule = new THREE.Sphere(new V3(c.x, 6, c.z), c.r + 26);
    if (c.bat.n) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(c.bat.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(c.bat.nor, 4, true)); g.setAttribute('uvm', new THREE.BufferAttribute(c.bat.uv, 2)); g.setAttribute('inf', new THREE.BufferAttribute(c.bat.inf, 4)); g.setAttribute('color', new THREE.BufferAttribute(c.bat.col, 4, true)); g.setIndex(new THREE.BufferAttribute(c.bat.idx, 1)); g.boundingSphere = boule;
      const m = new THREE.Mesh(g, this.matMur); m.castShadow = m.receiveShadow = true; G.add(m);
    }
    PLANS.forEach((n, i) => { const p = c[n]; if (!p.idx.length) return; const g = new THREE.BufferGeometry(), nb = p.c.length, no = new Int8Array(nb * 4); for (let k = 0; k < nb; k++) no[k * 4 + 1] = 127; g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(no, 4, true)); g.setAttribute('couche', new THREE.BufferAttribute(p.c, 1)); g.setAttribute('mes', new THREE.BufferAttribute(p.m, 3)); g.setIndex(new THREE.BufferAttribute(p.idx, 1)); g.boundingSphere = boule; const m = new THREE.Mesh(g, this.matSol); m.receiveShadow = true; m.renderOrder = -20 + i; G.add(m); });
    if (c.pied.idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(c.pied.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(c.pied.a, 4, true)); g.setIndex(new THREE.BufferAttribute(c.pied.idx, 1)); g.boundingSphere = boule; const m = new THREE.Mesh(g, this.matPied); m.renderOrder = -10; G.add(m); }
    G.traverse((o) => { o.matrixAutoUpdate = false; });
    G.visible = !this.dansTunnel; this.scene.add(G); this.cellules.set(c.cle, { G, x: c.x, z: c.z, segs: c.segs, noms: c.noms, arbres: c.arbres, lampes: c.lampes, autos: c.autos, poi: c.poi });
    this.mobilier = true; if (this.chemin) { const tout = this.voiesNeuves > 0 && this.voiesNeuves--; this.chemin.rafraichit(tout); this.retour.rafraichit(tout); this.vis.rafraichit(tout); }
  }
  retire(k) { const c = this.cellules.get(k); if (!c) return; this.scene.remove(c.G); c.G.traverse((o) => o.geometry && o.geometry.dispose()); this.cellules.delete(k); this.mobilier = true; }
  remplit(x, z) { // place le mobilier le plus proche dans les réserves d'instances
    this.mobilier = false; this.mobX = x; this.mobZ = z;
    const A = [], L = [], V = [];
    for (const c of this.cellules.values()) {
      for (let i = 0; i < c.arbres.length; i += 4) { const d = (c.arbres[i] - x) ** 2 + (c.arbres[i + 1] - z) ** 2; if (d < 160000) A.push([d, c.arbres, i]); }
      for (let i = 0; i < c.lampes.length; i += 4) { const d = (c.lampes[i] - x) ** 2 + (c.lampes[i + 1] - z) ** 2; if (d < 90000) L.push([d, c.lampes, i]); }
      for (let i = 0; i < c.autos.length; i += 4) { const d = (c.autos[i] - x) ** 2 + (c.autos[i + 1] - z) ** 2; if (d < 40000) V.push([d, c.autos, i]); }
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new V3(), K = new V3(), C = new THREE.Color(), tri = (a, b) => a[0] - b[0];
    A.sort(tri); L.sort(tri); V.sort(tri);
    this.arbres.place(A.map(([, a, i]) => [a[i], a[i + 1], a[i + 2], a[i + 3]]), x, z);
    const nl = Math.min(L.length, this.nL), pp = this.points.geometry.attributes.position;
    for (let n = 0; n < nl; n++) { const [, a, i] = L[n]; const o = a[i + 2], e = a[i + 3]; Q.setFromEuler(E.set(0, -o, 0)); P.set(a[i], 0, a[i + 1]); M.compose(P, Q, K.setScalar(e)); this.mats.setMatrixAt(n, M); this.tetes.setMatrixAt(n, M); const hx = a[i] + Math.cos(o) * 1.45 * e, hz = a[i + 1] + Math.sin(o) * 1.45 * e; pp.setXYZ(n, hx, 6.4 * e, hz); M.makeScale(15 * e * e, 1, 15 * e * e).setPosition(hx, 0.02, hz); this.flaques.setMatrixAt(n, M); }
    this.lampesPres = L.slice(0, 60).map(([, a, i]) => [a[i] + Math.cos(a[i + 2]) * 1.45 * a[i + 3], 6.4 * a[i + 3], a[i + 1] + Math.sin(a[i + 2]) * 1.45 * a[i + 3], a[i + 3]]);
    this.mats.count = this.tetes.count = this.flaques.count = nl; this.points.geometry.setDrawRange(0, nl); pp.needsUpdate = true;
    this.gares = V.slice(0, this.nV).map(([, a, i]) => { const h = Math.floor(a[i + 3] * 997); return { x: a[i], z: a[i + 1], a: a[i + 2] + (a[i + 3] > 0.8 ? Math.PI : 0), f: h % 11 === 0 ? FOURGON : h % 5, e: 0.97 + (h % 7) * 0.01, t: TEINTES[(h * 7) % TEINTES.length] }; }); this.poseGarees(x, z);
    for (const m of [this.mats, this.tetes, this.flaques]) m.instanceMatrix.needsUpdate = true;
  }
  poseGarees(x, z) { this.garX = x; this.garZ = z; const G = this.garees; G.debut(); for (const g of this.gares) G.pose(g.f, g.x, g.z, g.a, g.e, g.t, (g.x - x) ** 2 + (g.z - z) ** 2); G.fin(); }
  segProche(x, z, r = 14, cap = null, sous = 0) { // sous : 1 pour chercher la rue en tunnel sous celle du dessus
    let d = r, best = null;
    for (const c of this.cellules.values()) {
      if (Math.abs(c.x - x) > 160 || Math.abs(c.z - z) > 160) continue; const s = c.segs;
      for (let i = 0; i < s.length; i += 11) {
        if (s[i + 7] !== sous) continue;
        const dx = s[i + 2] - s[i], dz = s[i + 3] - s[i + 1], L = dx * dx + dz * dz || 1; let t = ((x - s[i]) * dx + (z - s[i + 1]) * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
        let e = Math.hypot(x - s[i] - dx * t, z - s[i + 1] - dz * t);
        if (cap != null) { const a = Math.atan2(dx, -dz) / RAD; const q = Math.abs(angle(a, cap)); e += (s[i + 5] ? q : Math.min(q, 180 - q)) * 0.09; } // une rue à sens unique ne se prend que dans son sens
        if (e < d) { d = e; best = { w: s[i + 4], un: s[i + 5], nom: s[i + 6] >= 0 ? c.noms[s[i + 6]] : '', tunnel: s[i + 7], dec: s[i + 8], gau: s[i + 9], nb: s[i + 10], x: s[i] + dx * t, z: s[i + 1] + dz * t, cap: (Math.atan2(dx, -dz) / RAD + 360) % 360 }; }
      }
    }
    return best;
  }

  // L'autre chaussée d'une route à terre-plein : à gauche, dans l'autre sens, au moins deux bandes, pas plus de seize mètres entre les deux
  enVis(x, z, ux, uz, w) {
    let d = 1e9, best = null;
    for (const c of this.cellules.values()) {
      if (Math.abs(c.x - x) > 190 || Math.abs(c.z - z) > 190) continue; const s = c.segs;
      for (let i = 0; i < s.length; i += 11) {
        if (!s[i + 5] || s[i + 7] || s[i + 10] < 2) continue;
        const dx = s[i + 2] - s[i], dz = s[i + 3] - s[i + 1], L = Math.hypot(dx, dz) || 1; if ((dx * ux + dz * uz) / L > -0.9) continue;
        const t = clamp(((x - s[i]) * dx + (z - s[i + 1]) * dz) / L / L, 0, 1), px = s[i] + dx * t, pz = s[i + 1] + dz * t, e = Math.hypot(px - x, pz - z), g = (px - x) * uz - (pz - z) * ux;
        if (e < d && g > e * 0.9 && e - w - s[i + 4] < 16) { d = e; best = { x: px, z: pz, ux: dx / L, uz: dz / L, dec: s[i + 8], nb: s[i + 10], lb: (s[i + 8] - s[i + 9]) / (s[i + 10] - 1) }; }
      }
    }
    return best;
  }

  // ---------- Réglages venus de l'application ----------
  voiture(spec) { if (this.auto) { this.moi.remove(this.auto); disposeCar(this.auto); } this.auto = buildCar(spec || {}); this.ombre(this.auto); this.moi.add(this.auto); this.spec = spec; if (this.cockpit) { this.cam.remove(this.cockpit); this.cockpit.jette(); this.cockpit = null; } this.changeVue(this.vue); }
  ombre(g) { g.traverse((o) => { if (o.isMesh && !o.material.transparent && !o.material.isMeshBasicMaterial) o.castShadow = true; }); }
  changeVue(v) { this.vue = v; const c = v === 'conducteur'; if (c && !this.cockpit) { this.cockpit = new Habitacle(new THREE.Color((this.spec && this.spec.color) || '#0d0f13')); this.cam.add(this.cockpit); } if (this.cockpit) this.cockpit.visible = c; this.moi.visible = !c; this.camPos = null; }
  trajet(r) { // r : { coords, cum, maneuvers, limits, voies } ou null
    const c = r && r.coords; this.tr = c && c.length > 1 ? { coords: c, cum: r.cum, r } : null; this.trLoc = null; this.chemin = this.retour = null; if (this.autres) this.autres.vide(); this.trAt = -1e9; this.ruban.visible = !!this.tr; this.butC = (this.tr && c[c.length - 1]) || null; this.ch = null; this.envoieVoies(); this.metsPanneaux(); this.metsTunnels();
  }
  // Nombre de bandes et limitations connus pour ce trajet, souvent reçus une seconde après le départ
  details(r) { if (this.tr && this.tr.r === r) { this.envoieVoies(); this.metsPanneaux(); this.metsTunnels(); } }
  metsTunnels() {
    for (const t of this.tunnels || []) if (t.o) { this.scene.remove(t.o.G, t.o.E); t.o.jette(); } this.tunnels = []; const v = this.tr && this.tr.r.tunnels; if (!v) return; const c = this.tr.cum;
    for (let i = 0; i < v.length; i++) if (v[i]) { const d = this.tunnels[this.tunnels.length - 1]; if (d && c[i] - d.a < 25) d.a = c[i + 1]; else this.tunnels.push({ de: c[i], a: c[i + 1], o: null }); } // deux morceaux presque collés : un seul tunnel
    this.tunnels = this.tunnels.filter((t) => t.a - t.de > 30); if (this.chemin) { this.chemin.rafraichit(true); this.retour.rafraichit(true); this.vis.rafraichit(true); } // sous un simple pont, on reste à l'air libre
  }
  tunnelEn(s) { for (const t of this.tunnels || []) if (s >= t.de - 1 && s <= t.a) return t; return null; }
  majTunnels(along, dt) {
    const ici = along == null ? null : this.tunnelEn(along);
    for (const t of this.tunnels || []) {
      const pres = along != null && along > t.de - 260 && along < t.a + 30;
      if (pres && !t.o) { const m = this.chemin.base(Math.round((t.de + t.a) / 2 / 2.5)), g = this.segProche(m[0], m[1], 12, (Math.atan2(m[2], -m[3]) / RAD), 1) || this.seg; if (!g) continue; t.o = construitTunnel(this.chemin, t.de, t.a, g, this.scene.fog.color); this.scene.add(t.o.G, t.o.E); }
      if (!pres && t.o) { this.scene.remove(t.o.G, t.o.E); t.o.jette(); t.o = null; }
      if (t.o) { t.o.G.visible = t === ici; t.o.E.visible = !ici && along < t.de; }
    }
    const dans = !!(ici && ici.o); if (dans !== !!this.dansTunnel) { // on entre ou on sort : la ville disparaît ou revient, l'œil s'habitue
      this.dansTunnel = dans; for (const c of this.cellules.values()) c.G.visible = !dans; for (const m of [this.ciel, this.arbres.G, this.mats, this.tetes, this.garees]) m.visible = !dans; this.eclat = dans ? 0.35 : 1.9;
    }
    if (this.eclat != null) { this.eclat += (1 - this.eclat) * (1 - Math.exp(-dt * 2.6)); this.rendu.toneMappingExposure = this.eclat; if (Math.abs(this.eclat - 1) < 0.01) { this.eclat = null; this.rendu.toneMappingExposure = 1; } }
    this.sol.intensity = this.amb.force * (dans ? 0.04 : 1); this.flaques.visible = this.points.visible = !dans && this.nuit > 0.02; if (dans) this.faisceau.material.opacity = 0.4;
  }
  envoieVoies() {
    const v = this.tr && this.tr.r.voies; if (!this.O || !this.fil) return; if (!v) { if (this.voiesEnvoyees) { this.voiesEnvoyees = false; this.fil.postMessage({ t: 'voies', l: null }); } return; }
    const l = [], c = this.tr.coords; for (let i = 0; i < c.length - 1; i++) l.push(...this.local(c[i]), ...this.local(c[i + 1]), v[i]); this.voiesEnvoyees = true; this.voiesNeuves = 90; this.fil.postMessage({ t: 'voies', l: new Float32Array(l) });
  }
  prepareChemin() {
    if (!this.trLoc) { const { coords, cum, r } = this.tr; this.trLoc = coords.map((c) => this.local(c)); this.trAt = -1e9; this.chemin = new Chemin(this.trLoc, cum, (r.maneuvers || []).filter((m) => /left|uturn/.test(m.kind)).map((m) => m.along), (x, z, cap, s) => { const t = this.tunnelEn(s) ? 1 : 0; return this.segProche(x, z, 9, cap, t) || (t ? this.segProche(x, z, 9, cap) : null); });
      const fin = this.chemin.fin; this.vis = new EnVis(this.chemin, (x, z, ux, uz, w) => this.enVis(x, z, ux, uz, w)); this.retour = new Chemin(this.trLoc.slice().reverse(), Array.from(cum, (c) => fin - c).reverse(), [], (x, z, cap) => this.segProche(x, z, 9, cap), 9); } // le même trajet vu par ceux d'en face
    return this.chemin;
  }
  // Ce que l'on sait de la route entre deux points du trajet ; faux tant que le décor n'est pas chargé jusque-là
  partout(a, b, f) { const ch = this.chemin; if (!ch) return false; for (let k = Math.max(0, Math.floor(a / 2.5)), n = Math.min(ch.n - 1, Math.ceil(b / 2.5)); k <= n; k += 2) if (ch.sens(k) < 0 || !f(ch, k)) return false; return true; }
  doubleSens(a, b) { return this.partout(a, b, (ch, k) => ch.croise(k) && this.retour.sens(ch.n - 1 - k) >= 0) && !this.tunnelEn(a) && !this.tunnelEn(b) && !(this.tunnels || []).some((t) => t.de < b && t.a > a); }
  memeSens(a, b) { return this.partout(a, b, () => true) && !(this.tunnels || []).some((t) => t.de < b && t.a > a); }
  limite(s) { const l = this.tr && this.tr.r.limits, c = this.tr && this.tr.cum; if (!l) return 50; let i = 0, j = c.length - 2; while (i < j) { const m = (i + j + 1) >> 1; if (c[m] <= s) i = m; else j = m - 1; } return l[i] || 50; }
  circulation(oui) { this.trafic = oui; if (oui && !this.autres) this.autres = new Trafic(this.scene, this.halo); if (this.autres) { this.autres.vide(); this.autres.voit(oui); } }
  // Panneaux C43 là où la limitation change, et panneaux des sorties, d'après OpenStreetMap le long du trajet
  metsPanneaux() {
    for (const p of this.panneaux || []) this.scene.remove(p.G); this.panneaux = []; if (!this.tr) return; const { coords, cum, r } = this.tr, l = r.limits;
    for (const m of r.maneuvers || []) if (m.panneau && /left|right/.test(m.kind)) for (const d of m.highway || m.kind.startsWith('exit') ? [420, 45] : [70]) if (m.along > d + 60) this.panneaux.push({ s: m.along - d, dir: { ...m.panneau, gauche: /left/.test(m.kind) }, G: null });
    if (!l) return; let avant = l[0], dernier = -1e9;
    for (let i = 1; i < coords.length - 1; i++) if (l[i] > 0 && l[i] !== avant) { avant = l[i]; const s = cum[i] + 14; if (s - dernier < 60 || this.panneaux.length > 400) continue; dernier = s; this.panneaux.push({ s, v: l[i], G: null }); }
  }
  majPanneaux(along) {
    for (const p of this.panneaux || []) {
      const pres = along != null && p.s > along - 40 && p.s < along + (p.dir ? 380 : 260); if (!pres) { if (p.G) p.G.visible = false; continue; }
      if (!p.G) { const q = this.chemin.base(Math.round(p.s / 2.5)), g = this.segProche(q[0], q[1], 9); if (!g) continue; const d = g.w + (p.dir ? 3.6 : 0.75); p.G = p.dir ? panneauDirection(p.dir) : panneauVitesse(p.v); p.G.position.set(q[0] - q[3] * d, 0, q[1] + q[2] * d); p.G.rotation.y = Math.atan2(-q[2], -q[3]); this.scene.add(p.G); }
      p.G.visible = true;
    }
  }
  manoeuvre(m) { this.man = m; }
  metsAmis(liste) {
    const vus = new Set();
    for (const a of liste) {
      vus.add(a.id); let q = this.amis.get(a.id); const cle = JSON.stringify([a.car, a.name]);
      if (!q || q.cle !== cle) {
        if (q) this.oteAmi(a.id);
        const G = buildCar(a.car || {}); this.ombre(G); const t = textureTexte(a.name || 'Ami', { pastille: '#30d158', bord: a.couleur || '#30d158' }); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true, fog: false, sizeAttenuation: true })); const h = 0.62; s.scale.set((h * t.userData.w) / t.userData.h, h, 1); this.scene.add(G, s); q = { G, s, cle, h, r: t.userData.w / t.userData.h }; this.amis.set(a.id, q);
      }
      q.a = a; q.recu = performance.now();
    }
    for (const k of [...this.amis.keys()]) if (!vus.has(k)) this.oteAmi(k);
  }
  oteAmi(k) { const q = this.amis.get(k); if (!q) return; this.scene.remove(q.G, q.s); disposeCar(q.G); q.s.material.map.dispose(); q.s.material.dispose(); this.amis.delete(k); }
  metsReperes(liste) { // radars et signalements : panneau flottant au bord de la route
    const vus = new Set();
    for (const r of liste) { vus.add(r.id); if (this.reperes.has(r.id)) continue; const t = textureTexte(r.texte, { bord: r.couleur, pastille: r.couleur }); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, fog: false })); s.scale.set((1.15 * t.userData.w) / t.userData.h, 1.15, 1); s.userData.c = r.c; this.scene.add(s); this.reperes.set(r.id, s); }
    for (const [k, s] of this.reperes) if (!vus.has(k)) { this.scene.remove(s); s.material.map.dispose(); s.material.dispose(); this.reperes.delete(k); }
  }

  // ---------- Image par image ----------
  avance(dt, e) { // e : { coord, cap, vitesse, taux, freine, along, date }
    if (!this.O || Math.hypot(...this.local(e.coord)) > 6000) this.origine(e.coord);
    const [x0, z0] = this.local(e.coord), t = (this.u.temps.value += dt);
    if (!this.dernierBesoin || Math.hypot(x0 - this.dernierBesoin[0], z0 - this.dernierBesoin[1]) > 55) {
      this.dernierBesoin = [x0, z0]; this.complet = false; if (this.fil) this.fil.postMessage({ t: 'besoin', x: x0, z: z0, r: RAYON });
      const j = []; for (const [k, c] of this.cellules) if (Math.hypot(c.x - x0, c.z - z0) > RAYON + 190) { this.retire(k); j.push(k); } if (j.length && this.fil) this.fil.postMessage({ t: 'jette', cles: j });
    }
    for (let i = 0; i < (this.cellules.size < 6 ? 6 : 1) && this.file.length; i++) this.ajoute(this.file.shift());
    if (this.mobilier && !this.file.length || (this.mobX != null && Math.hypot(x0 - this.mobX, z0 - this.mobZ) > 40)) this.remplit(x0, z0);
    else if (this.garX != null && Math.hypot(x0 - this.garX, z0 - this.garZ) > 9) this.poseGarees(x0, z0);
    this.arbres.bouge(x0, z0);

    // Rue empruntée et place sur la chaussée
    if (!this.segAt || t - this.segAt > 0.14 || t < this.segAt) { this.segAt = t; this.seg = this.segProche(x0, z0, 16, e.cap, this.tr && e.along != null && this.tunnelEn(e.along) ? 1 : 0); const g = this.seg, r = e.cap * RAD, axe = g ? (g.x - x0) * Math.cos(r) + (g.z - z0) * Math.sin(r) : 0; this.decalVoulu = g ? (Math.abs(axe) < 10 ? axe : 0) + g.dec : 0; const n = this.seg && this.seg.nom || ''; if (n !== this.rueActuelle) { this.rueActuelle = n; this.dit('rue', n); } }
    this.decal += (this.decalVoulu - this.decal) * (1 - Math.exp(-dt * 2.4));
    let cap = e.cap, x = x0 + Math.cos(cap * RAD) * this.decal, z = z0 + Math.sin(cap * RAD) * this.decal, taux = e.taux || 0;
    if (this.tr && e.along != null) { // sur un trajet : la voiture suit la ligne de sa bande, virages compris
      const p = this.prepareChemin().voiture(e.along); if (Math.hypot(p.x - x0, p.z - z0) < 14) { x = p.x; z = p.z; cap = (Math.atan2(p.ux, -p.uz) / RAD + 360) % 360; if (this.ch != null && dt > 0) taux = this.tauxL = (this.tauxL || 0) + ((angle(this.ch, cap) * RAD) / dt - (this.tauxL || 0)) * Math.min(1, dt * 8); this.ch = cap; }
      // Place dans la rue apprise en route : on glisse vers elle au lieu de sauter
      const c = Math.cos(cap * RAD), q = Math.sin(cap * RAD); if (this.placeAvant && dt < 0.09) { const lat = (this.placeAvant[0] - x) * c + (this.placeAvant[1] - z) * q, reste = Math.abs(lat) < 9 ? lat * Math.exp(-dt * 5) : 0; x += c * reste; z += q * reste; }
      this.placeAvant = [x, z];
    } else this.placeAvant = null;
    { // nous dépassons un ami : notre voiture se décale à gauche, passe à côté de lui et se rabat
      const g = this.ecartMoi || 0, d = this.resEcart.vers(g, this.ecartVoulu || 0, dt) - g, c = cap * RAD; this.ecartMoi = g + d; x -= Math.cos(c) * this.ecartMoi; z -= Math.sin(c) * this.ecartMoi; if (dt > 0.001) cap -= Math.atan(d / dt / Math.max(7, e.vitesse)) / RAD;
    }
    const a = cap * RAD, dx = Math.sin(a), dz = -Math.cos(a), rx = Math.cos(a), rz = Math.sin(a);
    this.moi.position.set(x, 0, z); this.moi.rotation.y = -a;
    const A = this.regleLumiere(e.date || Date.now(), dt), nuit = A.nuit;
    if (this.auto) animateCar(this.auto, { speed: e.vitesse, turnRate: taux, braking: e.freine, night: nuit > 0.5, dt }), (this.auto.userData.glow.material.opacity = e.freine ? 0.55 : nuit * 0.3);

    // Caméra
    const v = e.vitesse, vs = clamp(v / 30, 0, 1), por = this.L < this.H, C = this.cam;
    let f = por ? 78 : 58; let vise = cap; if (this.placeAvant) { const q = this.chemin.pose(e.along + 2 + v * 0.75); vise = cap + clamp(angle(cap, Math.atan2(q.ux, -q.uz) / RAD), -40, 40) * 0.55; } // le regard entre dans le virage un peu avant la voiture
    if (this.capCam == null || Math.abs(angle(this.capCam, cap)) > 120) { this.capCam = cap; this.resCam.v = 0; } else this.capCam = this.resCam.angle(this.capCam, vise, dt);
    if (this.vue === 'conducteur') {
      const oy = 1.22; C.position.set(x + dx * 0.15 - rx * 0.36, oy + Math.sin(t * 9) * 0.0035 * vs, z + dz * 0.15 - rz * 0.36);
      const reg = this.capCam + clamp(angle(this.capCam, cap), -25, 25) * 0.9; C.rotation.set(0, 0, 0); C.lookAt(C.position.x + Math.sin(reg * RAD) * 10, oy - (por ? 0.15 : 0.35), C.position.z - Math.cos(reg * RAD) * 10); f += 2 + vs * 6;
      if (this.cockpit) this.cockpit.anime(e, taux, nuit, dt), (this.capV = cap);
    } else {
      const c = this.capCam * RAD, L = (this.auto && this.auto.userData.spec.L) || 4.2, rec = (por ? 5.9 : 5.2) + L * 0.36 + vs * 1.5, ht = (por ? 2.35 : 2.0) + vs * 0.35;
      let ox = -Math.sin(c) * rec, oz = Math.cos(c) * rec;
      if (this.placeAvant && e.along > rec) { // sur un trajet, la caméra reste dans notre bande derrière nous : dans un virage, celles d'en face ne la traversent pas
        const q = this.chemin.pose(e.along - rec), n = this.ecartMoi, qx = q.x + q.uz * n - x, qz = q.z - q.ux * n - z, l = Math.hypot(qx, qz); if (l > rec * 0.72 && l < rec * 1.5) { ox = qx; oz = qz; }
      }
      const o = this.recul, i = o && dt < 0.09 ? 1 - Math.exp(-dt * 9) : 1; if (i < 1) { ox = o[0] + (ox - o[0]) * i; oz = o[1] + (oz - o[1]) * i; } this.recul = [ox, oz];
      C.position.set(x + ox, ht, z + oz); C.lookAt(x + Math.sin(c) * 9, por ? 1.55 : 1.35, z - Math.cos(c) * 9); f += vs * 7;
    }
    if (Math.abs(C.fov - f) > 0.05) { C.fov += (f - C.fov) * Math.min(1, dt * 3 + (this.camPos ? 0 : 1)); C.updateProjectionMatrix(); } this.camPos = true;
    this.ciel.position.copy(C.position); this.u.axe.value.set(C.position.x, C.position.z, x, z);

    // Soleil et ombres centrés devant la voiture
    const cx = Math.round((x + dx * 34) / 3) * 3, cz = Math.round((z + dz * 34) / 3) * 3; this.sol.target.position.set(cx, 0, cz); this.sol.position.set(cx, 0, cz).addScaledVector(this.dirS, 160);
    if (nuit > 0.02 && this.lampesPres) { // les huit lampadaires les plus proches éclairent vraiment murs et chaussée
      const l = this.lampesPres.map((p) => [Math.hypot(p[0] - x - dx * 14, p[2] - z - dz * 14), p]).sort((p, q) => p[0] - q[0]), max = l.length > 8 ? l[8][0] : 1e9;
      this.u.lampes.value.forEach((v, i) => { const q = l[i]; if (q) v.set(q[1][0], q[1][1], q[1][2], 13 * q[1][3] * clamp((max - q[0]) / 12, 0, 1)); else v.w = 0; });
    }
    // Phares
    this.faisceau.position.set(x, 0, z); this.faisceau.rotation.y = -a; this.faisceau.material.opacity = nuit * 0.5; this.phare.intensity = nuit * 90; this.phare.visible = nuit > 0.05; this.phare.position.set(x + dx * 2, 0.75, z + dz * 2); this.phare.target.position.set(x + dx * 22, 0.4, z + dz * 22);
    this.majRuban(e); this.majPanneaux(this.tr ? e.along : null); this.majTunnels(this.tr ? e.along : null, dt); this.majFleches(t, x, z); this.majAmis(dt, { x, z, cap, v: e.vitesse }, nuit, this.tr ? e.along : null);
    if (this.trafic && this.tr && e.along != null) { this.autres.voit(!this.dansTunnel); this.autres.avance(dt, this, e.along, e.vitesse, { x, z, cap }, nuit, [...this.amis.values()].filter((q) => q.sens).map((q) => ({ s: q.sens > 0 ? q.vu : this.chemin.fin - q.vu, sens: q.sens, v: q.a.vitesse || 0, l: q.sens > 0 && q.pa ? q.pa.g : 0 })), (this.ecartMoi || 0) / 3.2, this.cam.position); }
    for (const s of this.reperes.values()) { const [px, pz] = this.local(s.userData.c), d = Math.hypot(px - x, pz - z); s.position.set(px, 3.4 + Math.min(4, d * 0.012), pz); s.visible = d < 420; }
    if (this.butC) { const [bx, bz] = this.local(this.butC); this.but.position.set(bx, 0, bz); this.but.visible = Math.hypot(bx - x, bz - z) < 500; } else this.but.visible = false;
  }
  regleLumiere(date, dt) {
    if (!this.amb || Date.now() - this.ambAt > 20000 || this.ambM !== this.lumiere) {
      const s = soleil(date, this.O.lat, this.O.lon); if (this.lumiere === 'jour') { s.alt = Math.max(s.alt, 24); if (s.alt < 25) s.az = 205; } if (this.lumiere === 'nuit') { s.alt = Math.min(s.alt, -10); }
      const A = (this.amb = ambiance(s.alt)); this.ambAt = Date.now(); this.ambM = this.lumiere; this.date = date;
      const h = Math.max(s.alt, A.nuit > 0.6 ? 38 : 7) * RAD, z = s.az * RAD; this.dirS = new V3(Math.sin(z) * Math.cos(h), Math.sin(h), -Math.cos(z) * Math.cos(h)); this.u.soleil.value.copy(this.dirS); this.u.astre.value.copy(A.soleil).multiplyScalar(A.force * 0.3);
      const hr = s.alt * RAD; if (this.voute.regle(A, new V3(Math.sin(z) * Math.cos(hr), Math.sin(hr), -Math.cos(z) * Math.cos(hr)), this.dirS)) this.scene.environment = this.voute.env.texture;
      this.scene.fog.color.copy(A.horizon); this.scene.fog.near = 130 - A.nuit * 60; this.sol.color.copy(A.soleil); this.sol.intensity = A.force; this.sol.castShadow = this.qualite > 0 && A.nuit < 0.9; this.hemi.color.copy(A.zenith).lerp(new THREE.Color(0xfff6ea), 0.8); this.hemi.groundColor.set(0x8d8474).multiplyScalar(1 - A.nuit * 0.5); this.hemi.intensity = A.ciel * (0.62 - A.nuit * 0.2);
      this.scene.environmentIntensity = 0.62 - A.nuit * 0.1;
      this.u.nuit.value = A.nuit; this.flaques.material.opacity = A.nuit * 0.34; this.points.material.opacity = A.nuit * 0.85; this.flaques.visible = this.points.visible = A.nuit > 0.02; this.tetes.material.color.set(0xc9ced2).lerp(new THREE.Color(3.2, 2.5, 1.6), A.nuit);
      this.nuit = A.nuit;
    }
    return this.amb;
  }
  majRuban(e) {
    const fin = this.tr ? this.tr.cum[this.tr.cum.length - 1] : 0, s0 = e.along + 3.4, long = Math.min(230, fin - s0); if (!this.tr || e.along == null || long < 4) { this.ruban.visible = false; return; }
    this.ruban.visible = true; const ch = this.chemin; if (Math.abs(e.along - this.trAt) < 1.5 && this.trV === ch.version) return; this.trAt = e.along; this.trV = ch.version;
    const n = Math.min(this.nR, Math.max(2, Math.floor(long / 2.5))), pos = this.ruban.geometry.attributes.position, uv = this.ruban.geometry.attributes.uv, w = 0.95; this.ruban.material.uniforms.portee.value = long;
    for (let k = 0; k < n; k++) { const y = (long * k) / (n - 1), p = ch.pose(s0 + y); pos.setXYZ(k * 2, p.x + p.uz * w, 0.03, p.z - p.ux * w); pos.setXYZ(k * 2 + 1, p.x - p.uz * w, 0.03, p.z + p.ux * w); uv.setXY(k * 2, 0, y); uv.setXY(k * 2 + 1, 1, y); }
    pos.needsUpdate = uv.needsUpdate = true; this.ruban.geometry.setDrawRange(0, (n - 1) * 6);
  }
  majFleches(t, x, z) {
    const m = this.man; if (!m) { this.fleches.visible = false; return; }
    const [px, pz] = this.local(m.coord), d = Math.hypot(px - x, pz - z); this.fleches.visible = d < 190 && d > 5; if (!this.fleches.visible) return;
    const a = m.avant * RAD, g = angle(m.avant, m.apres) < 0, av = 5.5; this.fleches.position.set(px + Math.sin(a) * av, 0, pz - Math.cos(a) * av); this.fleches.rotation.y = -a; this.fleches.scale.set(g ? -1 : 1, 1, 1); const e = 1 + clamp((d - 40) / 130, 0, 1) * 0.9; this.fleches.scale.multiplyScalar(e);
    this.fleches.children.forEach((c, i) => { c.material.side = THREE.DoubleSide; c.material.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 5 - i * 0.9)); });
  }
  majAmis(dt, moi, nuit, along) {
    const { x, z } = moi, k = 1 - Math.exp(-dt * 4), ch = along != null ? this.chemin : null; let notre = 0;
    for (const q of this.amis.values()) {
      const a = q.a; let [ax, az] = this.local(a.coord); const age = Math.min(4, (performance.now() - q.recu) / 1000), c = (a.cap || 0) * RAD, av = (a.vitesse || 0) * age; ax += Math.sin(c) * av; az -= Math.cos(c) * av;
      const avant = q.p, t = ch && Math.hypot(ax - x, az - z) < 560 ? surTrajet(ch, ax, az, a.cap || 0, along) : null; let p, mode;
      if (t && (t.sens > 0 || ch.croise(Math.round(t.s / 2.5)))) { // sur notre trajet : la courbe exacte de sa bande, dans son sens
        const voie = t.sens > 0 ? ch : this.retour; let s = t.sens > 0 ? t.s : ch.fin - t.s; const suite = q.sens === t.sens && q.d != null ? q.d + (a.vitesse || 0) * dt : 0; if (suite && Math.abs(s - suite) < 60) s = suite + (s - suite) * k;
        q.d = q.vu = s; q.sens = mode = t.sens; let o;
        if (mode > 0) { const m = passage((q.pa = q.pa || {}), s - along, (a.vitesse || 0) - moi.v, moi.v < 1.5 && !(a.vitesse > 3), dt), j = Math.round(along / 2.5), l = ch.nb[j] > 1 ? ch.largeur(j) : 2.9; q.vu = along + m.da; o = ch.voiture(q.vu); const g = adouci(m.g); o.x += o.uz * g * l; o.z -= o.ux * g * l; notre = Math.max(notre, adouci(m.n) * l); } else o = voie.voiture(s);
        p = { x: o.x, z: o.z, cap: Math.atan2(o.ux, -o.uz) / RAD };
      } else { // ailleurs : la bande de droite de la rue où elle roule ; à l'arrêt loin d'une rue, elle reste où elle est
        q.sens = 0; mode = 0; const s = this.segProche(ax, az, a.vitesse > 1 ? 13 : 5, a.cap); let cap = a.cap || 0;
        if (s) { cap = Math.abs(angle(s.cap, cap)) > 90 ? s.cap + 180 : s.cap; ax = s.x + Math.cos(cap * RAD) * s.dec; az = s.z + Math.sin(cap * RAD) * s.dec; }
        const l = q.l && Math.hypot(q.l[0] - ax, q.l[1] - az) < 60 ? q.l : [ax, az, cap]; l[0] += (ax - l[0]) * k; l[1] += (az - l[1]) * k; l[2] += angle(l[2], cap) * k; q.l = l; p = { x: l[0], z: l[1], cap: l[2] };
      }
      if (mode) q.l = null;
      else { // sans trajet commun, dans la même rue et le même sens : on dépasse aussi à côté
        const c = moi.cap * RAD, f = (p.x - x) * Math.sin(c) - (p.z - z) * Math.cos(c), l = (p.x - x) * Math.cos(c) + (p.z - z) * Math.sin(c) - (this.ecartMoi || 0);
        if (Math.abs(angle(moi.cap, p.cap)) < 30 && Math.abs(l) < 4 && Math.abs(f) < 60) { const m = passage((q.pa = q.pa || {}), f, (a.vitesse || 0) - moi.v, moi.v < 1.5 && !(a.vitesse > 3), dt), g = (p.cap || 0) * RAD, y = adouci(m.g) * 2.9; p.x += Math.sin(c) * (m.da - f) - Math.cos(g) * y; p.z -= Math.cos(c) * (m.da - f) + Math.sin(g) * y; notre = Math.max(notre, adouci(m.n) * 2.9); }
      }
      // Passage d'une façon de la placer à l'autre : elle glisse, elle ne saute pas
      if (avant && q.mode !== mode) { const e = [avant[0] - p.x, avant[1] - p.z]; q.e = Math.hypot(...e) < 25 ? e : null; } q.mode = mode;
      if (q.e) { q.e[0] *= 1 - k; q.e[1] *= 1 - k; p.x += q.e[0]; p.z += q.e[1]; }
      ecarte(p, moi, (q.pres = q.pres || {})); q.p = [p.x, p.z, p.cap];
      const dist = Math.hypot(q.p[0] - x, q.p[1] - z), vis = dist < 480 && (!this.dansTunnel || q.sens > 0); q.G.visible = vis && Math.hypot(q.p[0] - this.cam.position.x, q.p[1] - this.cam.position.z) > 3.4; q.s.visible = vis; q.G.position.set(q.p[0], 0, q.p[1]); q.G.rotation.y = -q.p[2] * RAD; animateCar(q.G, { speed: a.vitesse || 0, turnRate: 0, night: nuit > 0.5, dt });
      const h = q.h * clamp(dist / 13, 1, 22); q.s.scale.set(h * q.r, h, 1); q.s.position.set(q.p[0], 2.3 + h * 0.7, q.p[1]); q.dist = dist;
      const f = a.salut && Date.now() - a.salut < 2600; if (q.G.userData.beam) q.G.userData.beam.material.opacity = f ? (Math.sin(performance.now() / 70) > 0 ? 0.9 : 0) : nuit > 0.5 ? 0.3 : 0;
    }
    this.ecartVoulu = notre;
  }
  image() { if (this.cockpit && this.cockpit.visible && this.capV != null) this.cockpit.reflete(this.rendu, this.scene, this.moi.position.x, this.moi.position.z, this.capV, this.L > this.H); this.rendu.render(this.scene, this.cam); }
  mesure(dt) { // baisse la finesse si le téléphone ne suit pas, la remonte ensuite
    if (dt > 0.09) return; this.moy = (this.moy || 0.017) * 0.96 + dt * 0.04; const n = performance.now(); if (n - (this.mAt || n - 1500) < 2200) { this.mAt = this.mAt || n; return; } this.mAt = n;
    if (this.moy > 0.027) { if (this.ratio > 1.01) this.ratio = Math.max(1, this.ratio - 0.25); else if (this.qualite > 1) { this.qualite = 1; this.sol.shadow.mapSize.set(1024, 1024); if (this.sol.shadow.map) { this.sol.shadow.map.dispose(); this.sol.shadow.map = null; } } else if (this.qualite > 0) { this.qualite = 0; this.sol.castShadow = false; } else if (this.ratio > 0.75) this.ratio = 0.75; else return; this.rendu.setPixelRatio(this.ratio); this.taille(); }
    else if (this.moy < 0.0175 && this.ratio < this.ratioMax && this.qualite > 0) { this.ratio = Math.min(this.ratioMax, this.ratio + 0.125); this.rendu.setPixelRatio(this.ratio); this.taille(); this.mAt = n + 6000; }
  }
  taille() { const w = this.hote.clientWidth || innerWidth, h = this.hote.clientHeight || innerHeight; this.L = w; this.H = h; this.rendu.setSize(w, h); this.cam.aspect = w / h; this.cam.clearViewOffset(); this.cam.updateProjectionMatrix(); }
  detruit() { if (this.fil) this.fil.terminate(); for (const k of [...this.cellules.keys()]) this.retire(k); this.mat.jette(); this.voute.jette(); this.rendu.dispose(); this.rendu.domElement.remove(); }
}
