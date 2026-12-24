// Arbres : troncs, branches et feuilles en entier près de la voiture, images tournées vers la caméra plus loin.
// Formes et écorces : EZ-Tree (licence MIT), préparées une fois dans data/arbres.
import * as THREE from 'three';

const D = (n) => new URL('../../data/arbres/' + n, import.meta.url);
export const ESPECES = { chene: 0, frene: 1, tremble: 2, pin: 3, buisson: 4 };
const LOIN = 1500;
// Une image garde deux vues de chaque espèce ; vide veut dire « pas encore chargé »
async function texture(n, repete) { const t = await new THREE.TextureLoader().loadAsync(D(n).href); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (repete) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

export class Arbres {
  constructor(scene, u, leger) {
    this.G = new THREE.Group(); scene.add(this.G); this.pres = []; this.liste = []; this.max = leger ? 5 : 9; this.rayon = leger ? 34 : 48; this.u = u; // max : arbres entiers par espèce
    this.pret = this.charge().catch(() => {}); // sans ces fichiers, la rue se passe d'arbres
  }
  async charge() {
    const [d, bin, feuilles, loin, ecorce] = await Promise.all([fetch(D('arbres.json')).then((r) => r.json()), fetch(D('arbres.bin')).then((r) => r.arrayBuffer()), texture('feuilles.webp'), texture('loin.webp'), texture('ecorce.webp', true)]);
    this.d = d; const u = this.u;
    const vent = 'vec3 transformed=vec3(position); { vec3 o=vec3(instanceMatrix[3]); float s=uTemps*1.4+o.x*.7+o.z*.4; transformed.xz+=(vec2(sin(s),cos(s*.83))*.012+vec2(sin(s*2.7+position.x*2.+position.y),cos(s*2.3+position.z*2.))*.011)*max(position.y-1.,0.)*FORCE; }';
    const mf = new THREE.MeshLambertMaterial({ map: feuilles, alphaTest: 0.42, side: THREE.DoubleSide }), me = new THREE.MeshLambertMaterial({ map: ecorce });
    const patch = (feuille) => (h) => {
      Object.assign(h.uniforms, { uTemps: u.temps, uSoleil: u.soleil, uAstre: u.astre });
      h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying float vAo; varying vec3 vMo; uniform float uTemps;').replace('#include <begin_vertex>', vent.replace('FORCE', feuille ? '1.' : '.45') + '\nvAo=ao; vMo=(instanceMatrix*vec4(transformed,1.)).xyz;');
      h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo; varying vec3 vMo; uniform vec3 uSoleil,uAstre;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=vAo;');
      if (feuille) h.fragmentShader = h.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*uAstre*(.05+.42*pow(max(dot(normalize(vMo-cameraPosition),uSoleil),0.),3.))*vAo;'); // le soleil traverse les feuilles
    };
    mf.onBeforeCompile = patch(true); me.onBeforeCompile = patch(false); mf.customProgramCacheKey = () => 'feuille'; me.customProgramCacheKey = () => 'ecorce';
    this.esp = d.map((e) => {
      const P = new Int16Array(bin, e.pos, e.n * 3), p = new Float32Array(P.length), U = new Int16Array(bin, e.uv, e.n * 2), q = new Float32Array(U.length); for (let i = 0; i < P.length; i++) p[i] = (P[i] / 32767) * e.e; for (let i = 0; i < U.length; i++) q[i] = (U[i] / 32767) * e.ue;
      const N = new THREE.InterleavedBuffer(new Int8Array(bin, e.nor, e.n * 4), 4), I = new Uint16Array(bin, e.idx, e.ib + e.il);
      const morceau = (a, n, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(N, 3, 0, true)); g.setAttribute('ao', new THREE.InterleavedBufferAttribute(N, 1, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(q, 2)); g.setIndex(new THREE.BufferAttribute(I.slice(a, a + n), 1)); const o = new THREE.InstancedMesh(g, m, this.max); o.count = 0; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; this.G.add(o); return o; };
      return [morceau(0, e.ib, me), morceau(e.ib, e.il, mf)];
    });
    // Images de loin
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0); this.tui = new THREE.InstancedBufferAttribute(new Float32Array(LOIN * 2), 2); g.setAttribute('tui', this.tui);
    const face = (h) => { h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 tui;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv=(uv*vec2(.98,.985)+vec2(.01,0.))*vec2(.2,.5)+tui;').replace('#include <begin_vertex>', 'vec3 dr=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])); vec3 transformed=dr*position.x+vec3(0.,position.y,0.);'); };
    const ml = new THREE.MeshLambertMaterial({ map: loin, alphaTest: 0.36 });
    ml.onBeforeCompile = (h) => { face(h); Object.assign(h.uniforms, { uSoleil: u.soleil, uAstre: u.astre }); h.vertexShader = h.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 dn=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])); vec3 objectNormal=normalize(dn*position.x*1.7+vec3(0.,(position.y-.5)*1.5+.3,0.)+cross(dn,vec3(0.,1.,0.))*.75);'); h.vertexShader = h.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMo=(instanceMatrix*vec4(transformed,1.)).xyz;').replace('void main() {', 'varying vec3 vMo;\nvoid main() {'); h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMo; uniform vec3 uSoleil,uAstre;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*uAstre*(.05+.3*pow(max(dot(normalize(vMo-cameraPosition),uSoleil),0.),3.));'); };
    this.loin = new THREE.InstancedMesh(g, ml, LOIN); const md = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: loin, alphaTest: 0.36 }); md.onBeforeCompile = face; this.loin.customDepthMaterial = md; this.loin.count = 0; this.loin.frustumCulled = false; this.loin.castShadow = true; this.G.add(this.loin); this.loin.setColorAt(0, new THREE.Color(1, 1, 1));
    this.place(this.liste, this.vx || 0, this.vz || 0);
  }
  // l : [x, z, taille, genre] du plus proche au plus lointain ; genre : 0 feuillu, 1 conifère, 2 haie, 3 arbre de rue
  place(l, x, z) {
    this.vx = x; this.vz = z; this.liste = l; if (!this.loin) return; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), K = new THREE.Vector3(), C = new THREE.Color(); this.q = new Uint8Array(LOIN); this.t = [];
    const n = Math.min(l.length, LOIN);
    for (let i = 0; i < n; i++) {
      const [ax, az, s, genre] = l[i], a = Math.abs((ax * 7.31 + az * 3.17) % 1), b = Math.abs((ax * 2.7 + az * 9.1) % 1), e = genre === 1 ? 3 : genre === 2 ? 4 : genre === 3 ? 2 : a < 0.45 ? 0 : a < 0.75 ? 1 : 2;
      const k = (genre === 2 ? 2.15 : genre === 3 ? 0.78 : 0.86) * s, h = k * (genre === 2 ? 0.66 : 0.92 + b * 0.18), c = [0.86 + a * 0.24, 0.9 + b * 0.16, 0.82 + (1 - a) * 0.2]; this.t.push({ x: ax, z: az, e, k, h, r: a * 6.283, c });
      this.tui.setXY(i, e / 5, b < 0.5 ? 0 : 0.5); M.compose(P.set(ax, 0, az), Q, K.set(k * this.d[e].cote, h * this.d[e].cote, k * this.d[e].cote)); this.loin.setMatrixAt(i, M); this.loin.setColorAt(i, C.setRGB(...c));
    }
    this.loin.count = n; this.tui.needsUpdate = true; this.loin.instanceColor.needsUpdate = true; this.pres = []; this.ax = null; this.bouge(x, z);
  }
  // Chaque fois que l'on avance de quelques mètres : les plus proches passent en entier
  bouge(x, z) {
    if (!this.loin || (this.ax != null && Math.hypot(x - this.ax, z - this.az) < 5)) return; this.ax = x; this.az = z; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), K = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
    for (const [i, m] of this.pres) this.loin.setMatrixAt(i, m); this.pres = []; const nb = [0, 0, 0, 0, 0], c = [];
    this.t.forEach((t, i) => { const d = Math.hypot(t.x - x, t.z - z); if (d < this.rayon) c.push([d, i]); }); c.sort((a, b) => a[0] - b[0]);
    for (const [, i] of c) { const t = this.t[i]; if (nb[t.e] >= this.max) continue; const n = nb[t.e]++; M.compose(P.set(t.x, 0, t.z), Q.setFromAxisAngle(Y, t.r), K.set(t.k, t.h, t.k)); for (const o of this.esp[t.e]) { o.setMatrixAt(n, M); o.setColorAt(n, C.setRGB(...t.c)); } const v = new THREE.Matrix4(); this.loin.getMatrixAt(i, v); this.pres.push([i, v.clone()]); this.loin.setMatrixAt(i, v.makeScale(0, 0, 0)); }
    this.esp.forEach((l, e) => l.forEach((o) => { o.count = nb[e]; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; })); this.loin.instanceMatrix.needsUpdate = true;
  }
}
