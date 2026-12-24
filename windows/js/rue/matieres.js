// Prépare sur la carte graphique les matières photographiées et les ouvertures : une pile de couleurs, une pile de reliefs pour chacune.
import * as THREE from 'three';
import { MATIERES, UNI, OUV } from './couches.js';
import { dessine, NOMS_OUV } from './ouvertures.js';

const SOMMET = 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const LIN = 'vec3 lin(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c)); }';
// Relief : la hauteur voisine donne la pente ; bords repliés, la matière se répète sans couture
const COULEUR = `varying vec2 v; uniform sampler2D t; uniform vec4 z; uniform vec3 uni; uniform float mode; ${LIN}
  void main(){ if(mode<.5){ gl_FragColor=vec4(lin(uni),1.); return; } vec2 p=clamp(fract(v),.5/512.,1.-.5/512.);
    if(mode<1.5) gl_FragColor=vec4(lin(texture2D(t,vec2(z.x+p.x*z.z,z.y+p.y*z.w)).rgb),texture2D(t,vec2(z.x+p.x*z.z,z.y-.5+p.y*z.w)).r);
    else { vec4 c=texture2D(t,v); gl_FragColor=vec4(lin(c.a>.004?c.rgb/c.a:vec3(0.))*c.a,c.a); } }`;
const RELIEF = `varying vec2 v; uniform sampler2D t; uniform vec4 z; uniform vec4 par; uniform float mode;
  float h(vec2 o){ vec2 p=v+o/512.; p=mode>1.5?clamp(p,.5/512.,1.-.5/512.):clamp(fract(p),.5/512.,1.-.5/512.); return mode>1.5?texture2D(t,p).g:texture2D(t,vec2(z.x+p.x*z.z,z.y-.5+p.y*z.w)).r; }
  void main(){ if(mode<.5){ gl_FragColor=vec4(.5,.5,par.y,1.); return; }
    vec2 d=vec2(h(vec2(-1,0))-h(vec2(1,0))+.5*(h(vec2(-1,1))-h(vec2(1,1))+h(vec2(-1,-1))-h(vec2(1,-1))), h(vec2(0,-1))-h(vec2(0,1))+.5*(h(vec2(1,-1))-h(vec2(1,1))+h(vec2(-1,-1))-h(vec2(-1,1))))*par.x;
    vec2 n=clamp(d/sqrt(1.+dot(d,d)),-.97,.97)*.5+.5;
    if(mode>1.5){ vec4 c=texture2D(t,v); gl_FragColor=vec4(n,c.r,c.b); } else gl_FragColor=vec4(n,clamp(par.y+(.5-h(vec2(0)))*.16,0.,1.),h(vec2(0))); }`;

export function matieres(rendu, aniso) {
  const leger = navigator.deviceMemory && navigator.deviceMemory < 6 && matchMedia('(pointer: coarse)').matches, T = leger ? 256 : 512;
  const pile = (n, srgb) => { const r = new THREE.WebGLArrayRenderTarget(T, T, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace }); r.texture.generateMipmaps = false; return r; };
  const matC = pile(UNI + 1, true), matN = pile(UNI + 1, false), ouvC = pile(OUV.total, true), ouvN = pile(OUV.total, false);
  const cam = new THREE.Camera(), scene = new THREE.Scene(), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const u = { t: { value: null }, z: { value: new THREE.Vector4(0, 0, 1, 1) }, par: { value: new THREE.Vector4() }, uni: { value: new THREE.Vector3() }, mode: { value: 0 } };
  const mc = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SOMMET, fragmentShader: COULEUR, depthTest: false, depthWrite: false, blending: THREE.NoBlending }), mn = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SOMMET, fragmentShader: RELIEF, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const tri = new THREE.Mesh(geo, mc); tri.frustumCulled = false; scene.add(tri);
  const peint = (cible, i, mat, reduit) => { const av = rendu.getRenderTarget(), tm = rendu.toneMapping, om = rendu.shadowMap.autoUpdate; rendu.toneMapping = THREE.NoToneMapping; rendu.shadowMap.autoUpdate = false; tri.material = mat; cible.texture.generateMipmaps = !!reduit; rendu.setRenderTarget(cible, i); rendu.render(scene, cam); cible.texture.generateMipmaps = false; rendu.setRenderTarget(av); rendu.toneMapping = tm; rendu.shadowMap.autoUpdate = om; };
  const couche = (i, fin) => { const [, taille, rugo, relief, moyen] = MATIERES[i] || ['uni', 1, 0.85, 0, [255, 255, 255]]; u.uni.value.set(moyen[0] / 255, moyen[1] / 255, moyen[2] / 255); u.par.value.set((relief * 0.02 * 512) / taille / 4, rugo, 0, 0); peint(matC, i, mc, fin); peint(matN, i, mn, fin); };
  // D'abord des aplats de la bonne couleur : la rue s'affiche même sans les photos
  u.mode.value = 0; for (let i = 0; i <= UNI; i++) couche(i, i === UNI);
  // Ouvertures
  const toile = () => { const c = document.createElement('canvas'); c.width = c.height = 512; return [c, c.getContext('2d')]; }, [a, ga] = toile(), [b, gb] = toile(), ta = new THREE.CanvasTexture(a), tb = new THREE.CanvasTexture(b);
  for (const t of [ta, tb]) { t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } ta.premultiplyAlpha = true;
  u.mode.value = 0; u.uni.value.set(1, 1, 1); u.par.value.set(0, 0, 0, 0); peint(ouvC, 0, mc); peint(ouvN, 0, mn);
  NOMS_OUV.forEach((n, k) => { dessine(n, ga, gb); ta.needsUpdate = tb.needsUpdate = true; u.mode.value = 2; u.par.value.set(2.6, 0, 0, 0); const fin = k === NOMS_OUV.length - 1; u.t.value = ta; peint(ouvC, OUV[n], mc, fin); u.t.value = tb; peint(ouvN, OUV[n], mn, fin); });
  ta.dispose(); tb.dispose();
  // Puis les photos, quatre matières par fichier
  const photo = async (k) => {
    let im; for (let essai = 0; !im; essai++) try { const r = await fetch(new URL(`../../data/matieres/m${k}.webp`, import.meta.url)); if (!r.ok) throw new Error('HTTP ' + r.status); im = await image(await r.blob()); } catch (e) { if (essai > 1) throw e; await new Promise((f) => setTimeout(f, 900)); }
    const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    u.t.value = t; u.mode.value = 1; for (let i = 0; i < 4; i++) { u.z.value.set((i % 2) * 0.5, 0.75 - (i >> 1) * 0.25, 0.5, 0.25); couche(k * 4 + i, i === 3); } t.dispose(); im.close && im.close();
  };
  const pret = Promise.allSettled(Array.from({ length: Math.ceil(UNI / 4) }, (_, k) => photo(k))).then((l) => { mc.dispose(); mn.dispose(); geo.dispose(); return l.every((x) => x.status === 'fulfilled'); });
  return { matC, matN, ouvC, ouvN, pret, leger, jette() { for (const r of [matC, matN, ouvC, ouvN]) r.dispose(); } };
}
async function image(blob) {
  if (globalThis.createImageBitmap) try { return await createImageBitmap(blob, { imageOrientation: 'flipY', colorSpaceConversion: 'none' }); } catch { /* option inconnue : image simple */ }
  const i = new Image(), url = URL.createObjectURL(blob); try { i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.translate(0, c.height); x.scale(1, -1); x.drawImage(i, 0, 0); return c; } finally { URL.revokeObjectURL(url); }
}
