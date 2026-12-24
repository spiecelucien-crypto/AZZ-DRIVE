// Position du soleil, couleurs du moment, dôme du ciel, nuages, et ce que le ciel éclaire et reflète.
import * as THREE from 'three';
export { soleil } from '../soleil.js';

const P = [ // hauteur du soleil, zénith, horizon, soleil, force du soleil, force du ciel
  [-9, 0x0b1120, 0x2a3044, 0xa9b8e8, 0.24, 0.55],
  [-3, 0x22356b, 0xb26a5c, 0xffa070, 0.3, 0.7],
  [2, 0x3f6db0, 0xf2b183, 0xffb27a, 1.7, 0.95],
  [10, 0x3f80cf, 0xcfdfee, 0xffe2bd, 3.0, 1.15],
  [35, 0x2f77d2, 0xc7dcf0, 0xfff4e2, 3.6, 1.3],
];
export function ambiance(alt) {
  let i = 0; while (i < P.length - 2 && alt > P[i + 1][0]) i++;
  const a = P[i], b = P[i + 1], t = THREE.MathUtils.clamp((alt - a[0]) / (b[0] - a[0]), 0, 1), m = (k) => new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t), n = (k) => a[k] + (b[k] - a[k]) * t;
  return { zenith: m(1), horizon: m(2), soleil: m(3), force: n(4), ciel: n(5), nuit: THREE.MathUtils.clamp((3 - alt) / 7, 0, 1) };
}

const BRUIT = `float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13+p.y*3.7); }
  float b(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }`;
const PLEIN = 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';

export class Ciel {
  constructor(rendu, leger) {
    this.rendu = rendu; const l = leger ? 1024 : 2048;
    this.nuages = new THREE.WebGLRenderTarget(l, l / 2, { depthBuffer: false, wrapS: THREE.RepeatWrapping, generateMipmaps: false });
    // Nuages peints une fois par position du soleil : rouge, lumière reçue ; vert, épaisseur ; opacité à part
    this.peintre = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { dir: { value: new THREE.Vector3(0, 1, 0) } }, vertexShader: PLEIN,
      fragmentShader: `varying vec2 v; uniform vec3 dir; ${BRUIT}
        float f5(vec2 p){ float s=0.,a=.5; mat2 m=mat2(.8,.6,-.6,.8); for(int i=0;i<6;i++){ s+=a*b(p); p=m*p*2.07+9.2; a*=.49; } return s; }
        float dens(vec2 q){ vec2 w=vec2(b(q*.7+3.),b(q*.7+17.))-.5; float g=f5(q*.55+w*.7), k=b(q*.16+4.); return smoothstep(.0,.34,g-mix(.58,.40,k)); }
        void main(){ float a=v.x*6.2831853, y=sin(v.y*1.5707963), r=cos(v.y*1.5707963); vec3 d=vec3(r*cos(a),y,r*sin(a)); vec2 q=d.xz/(y+.13)*1.35;
          float e=dens(q); vec2 s=normalize(dir.xz+1e-4)*(.05+.16*(1.-clamp(dir.y,0.,1.))); float o=0.; for(int i=1;i<5;i++) o+=dens(q+s*float(i)*.55)*.36;
          float cir=smoothstep(.5,.95,f5(vec2(q.x*.35+q.y*.2,q.y*1.5-q.x*.4)*.6+30.))*.32*smoothstep(.1,.4,y);
          float al=max(e*smoothstep(.0,.13,y),cir); gl_FragColor=vec4(mix(1.,exp(-o*1.35-e*.35),step(cir,e)),e,0.,al); }`,
    });
    this.tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), this.peintre); this.tri.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.tri); this.cam = new THREE.Camera();
    this.u = { zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, astre: { value: new THREE.Color() }, dir: { value: new THREE.Vector3(0, 1, 0) }, nuit: { value: 0 }, temps: { value: 0 }, nuages: { value: this.nuages.texture }, disque: { value: 1 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: this.u,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vD; uniform vec3 zenith,horizon,astre,dir; uniform float nuit,temps,disque; uniform sampler2D nuages; ${BRUIT}
        void main(){
          vec3 d=normalize(vD), so=normalize(dir); float y=max(d.y,0.), jour=1.-nuit, s=max(dot(d,so),0.);
          vec3 c=mix(horizon,zenith,1.-exp(-y*3.1)); c=mix(c,horizon*1.06,exp(-y*11.)*.75);
          float bas=1.-clamp(so.y*2.2,0.,1.); c+=astre*(pow(s,7.)*.13+pow(s,2.)*.1*bas*exp(-y*3.))*jour; c+=astre*pow(s,90.)*.35*jour;
          float sol2=smoothstep(.99985,.99993,s)*jour*disque; 
          if(y>.002){ float e=asin(clamp(d.y,0.,1.))/1.5707963, a=atan(d.z,d.x)/6.2831853+temps*.00012; vec4 n=textureGrad(nuages,vec2(a,e),vec2(0.),vec2(0.));
            vec3 clair=mix(vec3(1.),astre,.45)*1.12+astre*pow(s,10.)*.5, sombre=mix(horizon,zenith,.35)*.78+vec3(.06); vec3 cl=mix(sombre,clair,n.r); cl=mix(cl,horizon*.42+astre*.03,nuit); cl=mix(cl,horizon*1.03,exp(-y*9.)*.8);
            c=mix(c,cl,n.a*.94); sol2*=1.-n.a;
            if(nuit>.4&&disque>.5){ vec2 g=d.xz/(y+.35)*150., i=floor(g); float e2=step(.9962,h(i))*smoothstep(.5,.0,length(fract(g)-.5)); c+=e2*(nuit-.4)*(.6+h(i+3.)*1.8)*(1.-n.a)*smoothstep(.05,.3,y); } }
          c+=astre*(sol2*14.+pow(s,1400.)*1.2*jour*disque);
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })); this.dome.frustumCulled = false; this.dome.renderOrder = -100;
    // Décor des reflets : le même ciel, une ligne de façades à l'horizon et la chaussée
    this.pm = new THREE.PMREMGenerator(rendu); this.envS = new THREE.Scene(); const d2 = new THREE.Mesh(this.dome.geometry, this.dome.material); d2.frustumCulled = false; d2.renderOrder = -100;
    this.villes = new THREE.MeshBasicMaterial({ map: horizonVille(), transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }); const v = new THREE.Mesh(new THREE.CylinderGeometry(60, 60, 34, 48, 1, true), this.villes); v.position.y = 14; v.renderOrder = -50;
    this.terre = new THREE.MeshBasicMaterial({ color: 0x55565a, fog: false }); const t = new THREE.Mesh(new THREE.CircleGeometry(62, 32), this.terre); t.rotation.x = -Math.PI / 2; t.position.y = -1.6; this.envS.add(d2, v, t);
  }
  regle(A, dirVraie, dirLumiere) { // A : ambiance() ; vrai si le ciel a changé assez pour refaire les nuages et les reflets
    const u = this.u; u.zenith.value.copy(A.zenith); u.horizon.value.copy(A.horizon); u.astre.value.copy(A.soleil); u.nuit.value = A.nuit; u.dir.value.copy(dirVraie);
    if (this.fait && this.fait.dot(dirVraie) > 0.9994) return false; this.fait = dirVraie.clone();
    const r = this.rendu, av = r.getRenderTarget(), tm = r.toneMapping, om = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; this.peintre.uniforms.dir.value.copy(dirLumiere); r.setRenderTarget(this.nuages); r.render(this.sc, this.cam);
    const f = 0.16 + A.force * 0.17; this.villes.color.setRGB(1, 0.98, 0.95).multiplyScalar(A.nuit > 0.5 ? 0.1 : f); this.terre.color.setRGB(0.3, 0.29, 0.28).multiplyScalar(A.nuit > 0.5 ? 0.12 : f * 1.5); u.disque.value = 0; const l = u.zenith.value.getHSL({}); u.zenith.value.setHSL(l.h, l.s * 0.45, l.l); // la lumière du ciel est moins bleue que le ciel
    const t = this.pm.fromScene(this.envS, 0.012, 0.1, 900); u.disque.value = 1; u.zenith.value.copy(A.zenith); r.setRenderTarget(av); r.toneMapping = tm; r.shadowMap.autoUpdate = om; if (this.env) this.env.dispose(); this.env = t; return true;
  }
  jette() { this.nuages.dispose(); if (this.env) this.env.dispose(); this.pm.dispose(); }
}
function horizonVille() { // façades simples vues dans les vitres et la carrosserie
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const g = c.getContext('2d'); let k = 11; const al = () => { k = (Math.imul(k, 1664525) + 1013904223) >>> 0; return k / 4294967296; };
  for (let x = 0; x < 1024;) { const w = 16 + al() * 30, h = 34 + al() * 46, t = [[150, 88, 72], [196, 186, 168], [170, 150, 120], [120, 96, 84], [206, 204, 198]][Math.floor(al() * 5)], y = 128 - h; g.fillStyle = `rgb(${t})`; g.fillRect(x, y, w, h); if (al() < 0.7) { g.fillStyle = al() < 0.5 ? '#6a4238' : '#4a4d55'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.5, y - 12); g.lineTo(x + w, y); g.fill(); } g.fillStyle = 'rgba(30,38,46,.85)'; for (let yy = y + 6; yy < 122; yy += 15) for (let xx = x + 4; xx < x + w - 6; xx += 10) g.fillRect(xx, yy, 5, 8); x += w + (al() < 0.12 ? 26 : 0); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
