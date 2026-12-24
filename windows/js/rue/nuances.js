// Nuanceurs des murs et des sols : matières photographiées, relief, fenêtres en retrait du mur, usure et saletés.
import * as THREE from 'three';
import { MATIERES, MAT, UNI, OUV, SOL, SOLS, CASE } from './couches.js';

const f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.'; };
export const TAILLES = new Float32Array([...MATIERES.map((m) => m[1]), 1]);
export const SOL_M = new Float32Array(SOLS.map((s) => MAT[s[0]]));
export const SOL_T = SOLS.map((s) => new THREE.Vector3(s[1], s[2], s[3]));

const OUTILS = `uniform mediump sampler2DArray uMatC,uMatN; uniform float uNuit; uniform float uTm[${UNI + 1}];
  float hz(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  uniform vec4 uLampes[8];
  vec3 lampes(vec3 p, vec3 n){ vec3 e=vec3(0.); for(int i=0;i<8;i++){ vec3 v=uLampes[i].xyz-p; float d=dot(v,v), c=max(dot(n,v)/sqrt(d),0.); e+=uLampes[i].w*c*smoothstep(900.,60.,d)/(9.+d*.55); } return e*vec3(1.,.76,.48)*uNuit; }
  float moyC(float m){ return max(textureLod(uMatC,vec3(.5,.5,m),9.).g,.02); }`;
// Le relief remplace la normale du triangle ; repere : tangente, montante et normale en coordonnées du monde
const NORMALE = `#include <normal_fragment_maps>
  normal=normalize((viewMatrix*vec4(tM*nt.x+bM*nt.y+nM*sqrt(max(.04,1.-dot(nt,nt))),0.)).xyz);`;

export function matiereMur(u) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = (h) => {
    Object.assign(h.uniforms, { uMatC: u.matC, uMatN: u.matN, uOuvC: u.ouvC, uOuvN: u.ouvN, uTm: u.tm, uNuit: u.nuit, uLampes: u.lampes, uAxe: u.axe, uSoleil: u.soleil });
    h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 inf; attribute vec2 uvm; varying vec2 vU; flat varying vec4 vI; varying vec3 vM; flat varying vec3 vNm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=uvm; vI=inf; vM=position; vNm=normal;');
    h.fragmentShader = h.fragmentShader.replace('#include <common>', `#include <common>
        ${OUTILS}
        uniform mediump sampler2DArray uOuvC,uOuvN; uniform vec4 uAxe; uniform vec3 uSoleil; varying vec2 vU; flat varying vec4 vI; varying vec3 vM; flat varying vec3 vNm;
        float verre=0., rug=.9; vec2 nt=vec2(0.); vec3 interieur=vec3(0.);`)
      .replace('#include <map_fragment>', `
        vec2 d0=uAxe.zw-uAxe.xy, d1=vM.xz-uAxe.xy; float tt=clamp(dot(d1,d0)/max(dot(d0,d0),.01),0.,1.); if(vM.y<4.6&&vM.y>.2&&length(d1-d0*tt)<2.1) discard;
        vec3 nM=normalize(vNm), tM=abs(nM.y)>.995?vec3(1.,0.,0.):normalize(vec3(nM.z,0.,-nM.x)), bM=cross(nM,tM), vue=cameraPosition-vM; float loin=length(vue); vue/=loin;
        float ma=vI.x; vec2 pm=vec2(dot(vM,tM),dot(vM,bM)), um=pm/uTm[int(ma+.5)]+vI.y*.173;
        vec4 c=texture(uMatC,vec3(um,ma)), q=texture(uMatN,vec3(um,ma));
        float gr=.78+.44*texture(uMatC,vec3(pm/11.+vI.y*.7,${f(MAT.enduitSale)})).a, sale=texture(uMatC,vec3(pm*vec2(.31,.045)+vI.y*.31,${f(MAT.enduitSale)})).a, vert=step(abs(nM.y),.5);
        vec3 mur=c.rgb*gr*vColor.rgb*(ma<${UNI - 0.5}?1.25:1.); nt=q.xy*2.-1.; rug=q.z;
        mur*=1.-vert*(.42*smoothstep(1.3,-.1,vM.y)*(.35+sale)+.07*smoothstep(.45,.8,sale)); // éclaboussures au pied, coulures plus haut
        mur*=mix(1.,.78+.5*c.a,.5); // creux des joints
        float ov=vI.z;
        if(ov>.5){
          vec2 ce=floor(vU); float ha=hz(ce+vI.y*.37), large=vI.w*.025; if((ov<16.5||abs(ov-${f(OUV.bureau)})<.5)&&ha>.55) ov+=1.;
          bool plein=ov>${f(OUV.vitrine0 - 0.5)}&&ov<${f(OUV.bureauRez + 0.5)}||abs(ov-${f(OUV.bandeHaute)})<.5; vec2 ex=vec2(plein?1.:large/${f(CASE[0])},1.);
          vec2 gx=dFdx(vU)*ex, gy=dFdy(vU)*ex, bo=vec2(.5/512.), po=clamp((vU-ce-vec2(.5,0.))*ex+vec2(.5,0.),bo,1.-bo);
          vec4 on=textureGrad(uOuvN,vec3(po,ov),gx,gy); vec3 vt=vec3(dot(vue,tM),dot(vue,bM),max(dot(vue,nM),.12)); float pres=smoothstep(95.,45.,loin), ombre=0., fond=1.;
          vec2 kp=vec2(1./${f(CASE[0])},1./${f(CASE[1])})*.13*pres; vec2 pp=po;
          if(on.a>.5){ pp=clamp(po-vt.xy/vt.z*kp,bo,1.-bo); vec4 o2=textureGrad(uOuvN,vec3(pp,ov),gx,gy); fond=smoothstep(.25,.75,o2.a); on=o2;
            vec3 so=vec3(dot(uSoleil,tM),dot(uSoleil,bM),dot(uSoleil,nM)); if(so.z>.02&&pres>.01){ vec2 ps=clamp(pp+so.xy/max(so.z,.15)*kp,bo,1.-bo); ombre=(1.-smoothstep(.3,.7,textureGrad(uOuvN,vec3(ps,ov),gx,gy).a))*pres; } }
          vec4 oc=textureGrad(uOuvC,vec3(pp,ov),gx,gy); verre=on.z*step(.5,on.z)*fond;
          float bord=vt.y>0.&&vt.y*1.3>abs(vt.x)&&pp.y<po.y?.95:.58; // dessus du seuil clair, côtés du mur dans l'ombre
          nt=mix(nt,on.xy*2.-1.,oc.a)*(.4+.6*fond); rug=mix(rug,.55,oc.a);
          float al=hz(ce+vI.y*1.7); if(verre>.5){ nt=(vec2(hz(ce+3.1+vI.y),hz(ce+7.7+vI.y))-.5)*.035+(vec2(sale,c.a)-.5)*.012;
            interieur=mix(vec3(1.,.62,.28),vec3(1.,.86,.66),fract(al*7.))*(.1+oc.rgb*3.4)*verre*step(al,ov>${f(OUV.vitrine0 - 0.5)}&&ov<${f(OUV.vitrine3 + 0.5)}?.92:.42); }
          mur=(mur*(1.-oc.a)+oc.rgb*mix(1.,.4,ombre*(1.-verre)))*mix(bord,1.,fond);
        }
        diffuseColor.rgb=mur;`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(rug,.045,verre);')
      .replace('#include <normal_fragment_maps>', NORMALE)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor=mix(material.specularColor,vec3(.13),verre); material.specularColorBlended=mix(material.specularColorBlended,vec3(.13),verre);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=interieur*uNuit*1.5+diffuseColor.rgb*(1.-verre)*(lampes(vM,nM)+vec3(1.,.74,.46)*uNuit*.1*exp(-max(vM.y-1.5,0.)*.24));');
  };
  return m;
}

export function matiereSol(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0, depthWrite: false });
  m.onBeforeCompile = (h) => {
    Object.assign(h.uniforms, { uMatC: u.matC, uMatN: u.matN, uTm: u.tm, uSolM: u.solM, uSolT: u.solT, uNuit: u.nuit, uLampes: u.lampes, uTemps: u.temps });
    h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute float couche; attribute vec3 mes; flat varying float vC; varying vec3 vS; varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=couche; vS=mes; vP=position.xz;');
    h.fragmentShader = h.fragmentShader.replace('#include <common>', `#include <common>
        ${OUTILS}
        uniform float uTemps, uSolM[${SOL.total}]; uniform vec3 uSolT[${SOL.total}]; flat varying float vC; varying vec3 vS; varying vec2 vP; float eau=0., rug=.9; vec2 nt=vec2(0.);`)
      .replace('#include <map_fragment>', `
        int k=int(vC+.5); float ma=uSolM[k]; vec3 nM=vec3(0.,1.,0.), tM=vec3(1.,0.,0.), bM=vec3(0.,0.,-1.); vec2 pm=vS.xy, um=pm/uTm[int(ma+.5)];
        bool route=k==${SOL.bitume}||k==${SOL.blanc}, vegetal=k<=${SOL.foret}; float loin=length(cameraPosition.xz-vP);
        vec4 c=texture(uMatC,vec3(um,ma)), q=texture(uMatN,vec3(um,ma)); float mo=moyC(ma);
        float n1=texture(uMatC,vec3(vP/61.+.13,${f(MAT.enduitSale)})).a, n2=texture(uMatC,vec3(vP.yx/17.+.41,${f(MAT.enduitSale)})).a;
        vec2 u2=mat2(.8,.6,-.6,.8)*um*(vegetal?.29:.17)+.3; vec4 c2=texture(uMatC,vec3(u2,ma)), q2=texture(uMatN,vec3(u2,ma));
        nt=q.xy*2.-1.; rug=q.z; vec3 s=c.rgb;
        if(vegetal){ float w=mix(.35,.8,smoothstep(8.,70.,loin)); s=mix(s,c2.rgb,w)*(.72+.56*n1); nt=mix(nt,q2.xy*2.-1.,w*.6); s=mix(s,s*vec3(1.16,1.02,.72),smoothstep(.45,.75,n2)*.6); }
        else s*=mix(1.,clamp(c2.g/mo,.6,1.5),.45)*(.86+.28*n1);
        s*=uSolT[k];
        if(route){
          vec2 uu=pm/${f(MATIERES[MAT.bitumeUse][1])}; float us=smoothstep(.5,.72,n1*.62+n2*.38); vec4 cu=texture(uMatC,vec3(uu,${f(MAT.bitumeUse)})), qu=texture(uMatN,vec3(uu,${f(MAT.bitumeUse)}));
          s=mix(s,cu.rgb,us*.75); nt=mix(nt,qu.xy*2.-1.,us*.75);
          if(vS.z>-20.){ float l=fract(vS.z), a=exp(-pow((l-.24)/.1,2.))+exp(-pow((l-.76)/.1,2.)), b=exp(-pow((l-.5)/.09,2.)); s*=1.-a*.13*(.5+n2)-b*.16*(.4+n1); rug-=a*.16; nt*=1.-a*.35; } // passages de roues lissés, trace d'huile au milieu
          s*=.98; if(k==${SOL.blanc}){ float t=smoothstep(.1,.42,c.a+(n2-.5)*.7); s=mix(s,vec3(.74,.74,.71)*(.82+.25*n1),t*.92); rug=mix(rug,.62,t); nt*=1.-t*.4; } }
        if(k==${SOL.bordure}){ s*=mix(.45,1.,smoothstep(.004,.012,abs(fract(vS.x)-.5))); }
        eau=k==${SOL.eau}?1.:0.; if(eau>.5){ vec2 w1=texture(uMatN,vec3(vP/7.+uTemps*vec2(.021,.013),${f(MAT.sable)})).xy-.5, w2=texture(uMatN,vec3(vP.yx/3.1-uTemps*vec2(.017,.027),${f(MAT.sable)})).xy-.5; nt=(w1+w2)*.14; s=vec3(.012,.026,.03); }
        diffuseColor.rgb=s;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(rug,.05,eau); if(route) roughnessFactor-=uNuit*.12;')
      .replace('#include <normal_fragment_maps>', NORMALE)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*(lampes(vec3(vP.x,0.,vP.y),nM)+vec3(1.,.74,.46)*uNuit*.05);');
  };
  return m;
}
