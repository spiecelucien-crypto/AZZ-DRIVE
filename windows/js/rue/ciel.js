// Position du soleil, couleurs du moment et dôme du ciel.
import * as THREE from 'three';

export function soleil(date, lat, lon) {
  const rad = Math.PI / 180, j = date / 864e5 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * j) * rad, q = 280.459 + 0.98564736 * j, l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.44 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const ts = ((18.697374558 + 24.06570982441908 * j) % 24) * 15 + lon, H = ts * rad - ra, f = lat * rad;
  const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H));
  return { alt: alt / rad, az: (az / rad + 360) % 360 };
}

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

export function dome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, astre: { value: new THREE.Color() }, dir: { value: new THREE.Vector3(0, 1, 0) }, nuit: { value: 0 }, temps: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vD; uniform vec3 zenith,horizon,astre,dir; uniform float nuit,temps;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float b(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*b(p); p=p*2.03+7.1; a*=.5; } return s; }
      void main(){
        vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=mix(horizon,zenith,pow(clamp(y*1.25,0.,1.),.52));
        float s=max(dot(d,normalize(dir)),0.); c+=astre*(pow(s,900.)*1.6*(1.-nuit)+pow(s,24.)*.16*(1.-nuit*.8)+pow(s,5.)*.07*(1.-nuit*.7));
        if(y>.015){ vec2 q=d.xz/(y+.16)*1.15+temps*.004; float n=smoothstep(.5,.82,fbm(q)); vec3 cl=mix(mix(vec3(1.),horizon,.35),horizon*.55,nuit); c=mix(c,cl+astre*pow(s,6.)*.25*(1.-nuit),n*.72*smoothstep(.015,.16,y)); 
          if(nuit>.4){ vec2 g=floor(d.xz/(y+.35)*150.); float e=step(.9965,h(g)); c+=e*(nuit-.4)*1.1*(1.-n)*smoothstep(.05,.3,y); } }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), mat);
  m.frustumCulled = false; m.renderOrder = -100;
  return m;
}
