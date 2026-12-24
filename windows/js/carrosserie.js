// Carrosseries : une surface galbée d'un seul tenant, calculée d'après les cotes du modèle. Vitres, feux, joints et calandre sont tracés
// par le nuanceur au millimètre, donc nets de près comme de loin. Repère : avant vers -z, roues posées sur y = 0.
import * as THREE from 'three';

const borne = (v, a, b) => Math.max(a, Math.min(b, v)), mel = (a, b, t) => a + (b - a) * t, doux = (a, b, v) => { v = borne((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
// Courbe lisse qui passe par tous les points sans les dépasser (cubique monotone)
function courbe(P) {
  const n = P.length, h = [], d = [], m = []; for (let i = 0; i < n - 1; i++) { h.push(P[i + 1][0] - P[i][0]); d.push((P[i + 1][1] - P[i][1]) / h[i]); }
  m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i]);
  return (x) => { if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1]; let i = 0; while (x > P[i + 1][0]) i++; const t = (x - P[i][0]) / h[i], u = 1 - t; return P[i][1] * u * u * (1 + 2 * t) + P[i + 1][1] * t * t * (3 - 2 * t) + h[i] * t * u * (m[i] * u - m[i + 1] * t); };
}

export function lignes(p) { // les grandes lignes du modèle, vues de côté et de dessus
  const f = -p.L / 2, r = p.L / 2, W = p.W / 2, dF = p.van ? 0.3 : 0.36, dR = p.van ? 0.14 : p.trunk ? 0.3 : 0.24, zF = -p.wheelBase / 2 - 0.02 + (p.van ? -0.25 : 0), zR = p.wheelBase / 2 + (p.van ? -0.1 : 0);
  const vA = [p.wsBase, p.belt], vB = [p.roofF, p.H - 0.05], lA = [p.roofR, p.H - p.rearDrop - 0.04], lB = [Math.min(p.rgBase, r - 0.1), p.trunk ? p.belt + 0.03 : p.van ? p.H - 0.06 : p.belt + 0.05];
  const T = [[f, p.nose - 0.03], [f + dF, p.nose + 0.04], [mel(f + dF, p.wsBase, 0.5), mel(p.nose + 0.04, p.belt, 0.66)], [p.wsBase - 0.03, p.belt + 0.005], [mel(vA[0], vB[0], 0.5), mel(vA[1], vB[1], 0.52)], [vB[0], vB[1]], [p.roofF + 0.42, p.H], [mel(p.roofF, p.roofR, 0.62), p.H - p.rearDrop * 0.35], [lA[0], lA[1]]];
  if (p.van) T.push([r, p.H - 0.05]); else { T.push([mel(lA[0], lB[0], 0.5), mel(lA[1], lB[1], 0.47)], lB); if (p.trunk) T.push([r - dR, p.tail + 0.01], [r, p.tail - 0.02]); else if (lB[0] < r - 0.12) T.push([r, lB[1] - 0.03]); }
  const haut = courbe(T.filter((q, i, a) => !i || q[0] > a[i - 1][0] + 0.02)), fin = p.van ? p.belt + 0.02 : Math.min(p.tail - 0.05, p.belt + 0.05);
  const epaule = courbe([[f, p.nose - 0.075], [f + dF, p.nose - 0.02], [p.wsBase, p.belt - 0.035], [mel(p.roofF, p.roofR, 0.5), p.belt - 0.015], [r - 0.45, fin], [r, fin - 0.02]]);
  const plan = courbe([[f, 0.9], [f + 0.5, 0.965], [zF + 0.15, 1], [zR, 1], [r - 0.4, p.van ? 0.995 : 0.965], [r, p.van ? 0.98 : 0.92]]);
  return { f, r, W, dF, dR, zF, zR, haut, epaule, plan, vA, vB, lA, lB, passage: p.wheelR + 0.055 };
}

// fin : 1 pour notre voiture, 0,5 environ pour celles de la rue
export function caisse(p, fin = 1) {
  const g = lignes(p), { f, r, W, zF, zR, passage } = g, NB = Math.round(16 * fin) + 2, NH = Math.round(20 * fin) + 2, demi = NB + NH, total = demi * 2 + 1; // demi-coupe : flanc puis pavillon
  const bas = (z) => p.sill + 0.05 * (1 - doux(f, f + 0.5, z)) + 0.05 * doux(r - 0.5, r, z);
  const coupe = (z, k) => { // k : 0 en bas du flanc, NB à l'épaule, demi au milieu du pavillon
    const wM = W * g.plan(z), y0 = bas(z), yS = Math.min(g.epaule(z), g.haut(z) - 0.012), yT = g.haut(z);
    if (k <= NB) { const v = k / NB, y = mel(y0, yS, v); return [flanc(z, y, wM, y0, yS), y]; }
    const a = wM * 0.952 - 0.042, t = ((k - NB) / NH) * (Math.PI / 2), n = 2 / 3.3, y = yS + (yT - yS) * Math.pow(Math.sin(t), n), ph = borne((y - p.belt) / (p.H - p.belt), 0, 1); return [a * Math.pow(Math.max(0, Math.cos(t)), n) * (1 - p.tumble * ph - 0.02 * ph * ph), y];
  };
  const flanc = (z, y, wM, y0, yS) => { const v = borne((y - y0) / (yS - y0), 0, 1); let x = wM * (v < 0.52 ? 1 - 0.085 * Math.pow((0.52 - v) / 0.52, 2.1) : 1 - 0.048 * Math.pow((v - 0.52) / 0.48, 2.2)); x -= 0.013 * Math.exp(-(((v - 0.33) / 0.13) ** 2)); for (const c of [zF, zR]) x += 0.02 * (1 - doux(passage, passage + 0.16, Math.hypot(z - c, y - p.wheelR))); return x; };
  // Avancée du bouclier et du hayon selon la hauteur : arête arrondie en haut, lèvre rentrée en bas
  const zA = f + g.dF, zB = r - g.dR, fond = (y, bout) => { const av = bout < 0, yt = g.haut(av ? zA : zB), ym = av ? p.nose - 0.17 : yt - (p.van ? 0.12 : 0.17), e = av ? 2.5 : 3, t = borne((y - ym) / (yt - ym), 0, 1), d = av ? g.dF : g.dR, pc = p.sill + 0.34;
    return (d - 0.06 * (1 - doux(p.sill, p.sill + 0.15, y)) - (av ? 0.03 : p.van ? 0.03 : 0.055) * doux(pc, pc + (av ? 0.3 : 0.05), y)) * Math.pow(Math.max(0, 1 - Math.pow(t, e)), 1 / e); };
  // Tranches : bouclier avant, corps, bouclier arrière
  const S = [], nC = Math.round(9 * fin) + 2, z0 = zA, z1 = zB; for (let i = 0; i < nC; i++) S.push([z0, ((nC - i) / nC) * (Math.PI / 2), -1]);
  const Z = [z0]; { const n = Math.round(58 * fin), im = [zF - passage, zF + passage, p.wsBase, p.roofF, p.roofF + 0.4, p.roofR, g.lB[0], zR - passage, zR + passage]; for (let i = 1; i < n; i++) { let z = mel(z0, z1, i / n); const q = im.reduce((b, c) => (Math.abs(c - z) < Math.abs(b - z) ? c : b), 1e9); if (Math.abs(q - z) < ((z1 - z0) / n) * 0.5) z = q; if (z > Z[Z.length - 1] + 0.01) Z.push(z); } } Z.push(z1);
  for (const z of Z) S.push([z, 0, 0]); for (let i = 1; i <= nC; i++) S.push([z1, (i / nC) * (Math.PI / 2), 1]);
  const pos = [], vit = [], zone = [], idx = [], dans = [], ajoute = (x, y, z, v, q) => { pos.push(x, y, z); vit.push(v); zone.push(q); return zone.length - 1; };
  for (const [z, a, bout] of S) for (let k = -demi; k <= demi; k++) {
    let [x, y] = coupe(z, demi - Math.abs(k)), zz = z; const s = k < 0 ? 1 : -1;
    if (bout) { const m = 2 / (bout < 0 ? 3 : p.van ? 6 : 4), u = x / W; zz = z + bout * (fond(y, bout) * Math.pow(Math.sin(a), m) - 0.06 * Math.pow(Math.max(0, Math.cos(a)) * u, 2) * Math.sin(a)); x *= Math.pow(Math.max(0, Math.cos(a)), m); }
    let ici = false; if (!bout && demi - Math.abs(k) <= NB) for (const c of [zF, zR]) { const dz = z - c, dy = y - p.wheelR, d = Math.hypot(dz, dy); if (d < passage - 1e-4) { ici = true; const q = Math.max(d, 0.02); zz = c + (dz / q) * passage; y = Math.max(bas(z), p.wheelR + (dy / q) * passage); if (dy < 0) { y = bas(z); zz = c + Math.sign(dz || 1) * Math.sqrt(Math.max(0, passage ** 2 - (y - p.wheelR) ** 2)); } x = flanc(zz, y, W * g.plan(zz), bas(zz), g.epaule(zz)); } }
    dans.push(ici); ajoute(s * x, y, zz, vitre(p, g, Math.abs(x), y, zz), 0);
  }
  for (let i = 1; i < S.length; i++) for (let k = 1; k < total; k++) { const a = (i - 1) * total + k - 1, b = a + 1, c = i * total + k - 1, d = c + 1; if (dans[a] && dans[b] && dans[c] && dans[d]) continue; idx.push(a, b, c, b, d, c); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); const nor = Array.from(geo.attributes.normal.array);
  const plus = (q, n, z) => { const o = zone.length; for (const v of q) { ajoute(v[0], v[1], v[2], -1, z); nor.push(...n); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  // Intérieur des ailes et dessous, noirs
  for (const s of [-1, 1]) for (const c of [zF, zR]) { const n = Math.round(16 * fin) + 2, a0 = Math.asin(borne((p.sill - p.wheelR) / passage, -1, 1)); for (let i = 0; i < n; i++) { const a = mel(a0, Math.PI - a0, i / n), b = mel(a0, Math.PI - a0, (i + 1) / n), q = (t, x) => { const z = c + Math.cos(t) * passage; return [s * (x || flanc(z, borne(p.wheelR + Math.sin(t) * passage, p.sill, g.epaule(z)), W * g.plan(z), bas(z), g.epaule(z)) * (z < zA ? Math.pow(Math.max(0, 1 - Math.pow((zA - z) / g.dF, 3)), 1 / 3) : z > zB ? Math.pow(Math.max(0, 1 - Math.pow((z - zB) / g.dR, 4)), 1 / 4) : 1) - 0.004), Math.min(p.wheelR + Math.sin(t) * passage, Math.min(g.epaule(z), g.haut(z)) - 0.05), z]; }, m = (a + b) / 2, l = [q(a, 0), q(b, 0), q(b, W - 0.34), q(a, W - 0.34)]; plus(s > 0 ? l : l.reverse(), [0, -Math.sin(m), -Math.cos(m)], 1); } plus([[s * (W - 0.33), p.sill, c - passage], [s * (W - 0.33), p.sill + 0.5, c - passage], [s * (W - 0.33), p.sill + 0.5, c + passage], [s * (W - 0.33), p.sill, c + passage]], [s, 0, 0], 1); }
  plus([[-W * 0.9, p.sill + 0.03, f + 0.2], [W * 0.9, p.sill + 0.03, f + 0.2], [W * 0.9, p.sill + 0.03, r - 0.15], [-W * 0.9, p.sill + 0.03, r - 0.15]], [0, -1, 0], 1);
  // Rétroviseurs
  for (const s of [-1, 1]) { const m = new THREE.SphereGeometry(1, Math.round(14 * fin) + 4, Math.round(8 * fin) + 3), a = m.attributes, o = zone.length, h = p.van ? 0.13 : 0.075; for (let i = 0; i < a.position.count; i++) { const n = [a.normal.getX(i) / 0.12, a.normal.getY(i) / h, a.normal.getZ(i) / 0.075], l = Math.hypot(...n); const q = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.72); let z = a.position.getZ(i); if (z > 0.35) z = 0.35; ajoute(s * (W + 0.075) + q(a.position.getX(i)) * 0.105, p.belt + 0.07 + q(a.position.getY(i)) * h * 0.92, p.wsBase + 0.42 + z * 0.075, z >= 0.35 ? 0.05 : -1, 5); nor.push(n[0] / l, n[1] / l, n[2] / l); } for (const v of m.index.array) idx.push(o + v); plus([[s * (W - 0.06), p.belt + 0.03, p.wsBase + 0.38], [s * (W + 0.05), p.belt + 0.04, p.wsBase + 0.38], [s * (W + 0.05), p.belt + 0.04, p.wsBase + 0.46], [s * (W - 0.06), p.belt + 0.03, p.wsBase + 0.46]], [0, 1, 0], 1); }
  // Hauteur du pavillon à x mètres du milieu
  const toit = (x, z) => { for (let k = demi; k >= NB; k -= 0.25) { const q = coupe(z, k); if (q[0] >= x) return q[1]; } return g.epaule(z); };
  return { pos, nor, vit, zone, idx, g, toit };
}
// Distance signée au bord d'une vitre, en mètres : positive dans la vitre
function vitre(p, g, ax, y, z) {
  const cote = (A, B, z, y) => { const dz = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dz, dy) || 1; return ((z - A[0]) * dy - (y - A[1]) * dz) / L; }; // à l'arrière de la ligne : positif
  const av = cote(g.vA, g.vB, z, y), ar = -cote(g.lB, g.lA, z, y) * (g.lA[0] < g.lB[0] ? 1 : 1), pav = g.haut(z);
  const larg = (g.W * g.plan(z) * 0.952 - 0.042) * (1 - p.tumble * borne((y - p.belt) / (p.H - p.belt), 0, 1)), bord = larg - ax; // vers le montant
  const flancV = Math.min(y - p.belt - 0.022, pav - 0.085 - y, av - 0.115, p.van ? p.wsBase + 1.5 - z : ligneAr(p, g, z, y) - (p.trunk ? 0.2 : 0.16), 0.075 - bord);
  const pare = Math.min(y - p.belt + 0.0, p.H - 0.075 - y, bord - 0.075, 0.09 - Math.abs(av));
  const lun = p.van ? -1 : Math.min(y - g.lB[1] - 0.05, g.lA[1] - 0.045 - y, bord - 0.1, 0.1 - Math.abs(ligneAr(p, g, z, y)));
  return borne(Math.max(flancV, pare, lun), -0.5, 0.5);
}
const ligneAr = (p, g, z, y) => { const A = g.lA, B = g.lB, dz = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dz, dy) || 1; return -((z - A[0]) * -dy + (y - A[1]) * dz) / L; }; // devant la lunette : positif

const FACE = { slim: 0, fang: 1, round: 2 }, CAL = { wide: 0, kidney: 1, frame: 2, star: 3, closed: 4 }, ARR = { split: 0, bar: 1, claw: 2, round: 3, vertical: 4, tri: 5 };
export function cotes(p, g) {
  return { uA: { value: new THREE.Vector4(p.L / 2, p.W / 2, p.sill, p.belt) }, uB: { value: new THREE.Vector4(p.nose, p.van ? p.belt + 0.05 : Math.min(p.tail, p.belt + 0.06), p.wheelR, p.H) }, uC: { value: new THREE.Vector4(g.zF, g.zR, p.wsBase, (p.roofF + p.roofR) / 2 - (p.van ? 0.9 : 0.1)) },
    uD: { value: new THREE.Vector4(FACE[p.front || 'slim'] ?? 0, CAL[p.grille || 'wide'] ?? 0, ARR[p.rear || 'split'] ?? 0, (p.van ? 1 : 0) + (p.cladding ? 2 : 0) + (p.roofBlack ? 4 : 0) + (p.sport ? 8 : 0) + (p.trunk ? 16 : 0)) }, uFeu: { value: new THREE.Color(0xd41a1a) }, uPhare: { value: 0.35 } };
}
// Peinture, vitres et feux. fixe : cotes(p) d'un modèle ; instance : la peinture vient de la couleur de chaque exemplaire
export function habille(m, fixe) {
  m.onBeforeCompile = (h) => {
    Object.assign(h.uniforms, fixe);
    h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute float vit; attribute float zone; varying float vV; varying float vZ; varying vec3 vP; varying vec3 vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvV=vit; vZ=zone; vP=position; vN=normal;');
    h.fragmentShader = h.fragmentShader.replace('#include <common>', `#include <common>
      varying float vV,vZ; varying vec3 vP,vN; uniform vec4 uA,uB,uC,uD; uniform vec3 uFeu; uniform float uPhare; float rug=.27, met=.35, vernis=1.; vec3 lum=vec3(0.);
      float bo(vec2 p, vec2 c, vec2 d, float r){ vec2 q=abs(p-c)-d+r; return min(max(q.x,q.y),0.)+length(max(q,0.))-r; }
      float net(float d){ float w=max(fwidth(d),.0008); return clamp(.5-d/w,0.,1.); } // 1 à l'intérieur
      float trait(float d, float e){ float w=max(fwidth(d),.0005); return clamp((e-abs(d))/w+.5,0.,1.)*min(1.,e*2.2/w+.12); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 P=vP; float ax=abs(P.x), y=P.y, L2=uA.x, W2=uA.y, sill=uA.z, belt=uA.w, nose=uB.x, tail=uB.y, H=uB.w; int dr=int(uD.w+.5); bool fourgon=(dr&1)>0, protege=(dr&2)>0, toitNoir=(dr&4)>0, malle=(dr&16)>0;
      vec3 noir=vec3(.012,.013,.015), verreC=vec3(.010,.014,.018), chrome=vec3(.72,.74,.76); float flanc=smoothstep(.55,.75,abs(normalize(vN).x));
      if(vZ<.5||vZ>4.5){
        float av=step(P.z,-L2+.62), ar=step(L2-.5,P.z);
        if(toitNoir&&y>H-.12&&vV<0.) diffuseColor.rgb=noir;
        // Joints de portes, capot, coffre
        float j=0.; if(vZ<.5){ float bz=uC.w; if(y<belt+.01&&y>sill+.11){ j=max(j,trait(P.z-uC.z-.12-(belt-y)*.12,.0035)*flanc); j=max(j,trait(P.z-(fourgon?uC.z+1.4:bz),.0035)*flanc); if(!fourgon&&(dr&8)==0&&P.z<uC.y+.2) j=max(j,trait(P.z-min(bz+.95,uC.y-uB.z*.2)-max(0.,uB.z+.25-y)*-.25,.0035)*flanc); }
          j=max(j,trait(y-sill-.11,.003)*flanc*step(uC.x+uB.z,P.z)*step(P.z,uC.y-uB.z));
          if(P.z<uC.z) j=max(j,trait(ax-W2*.8-(P.z+L2)*.02,.0035)*step(.6,vN.y)*step(-L2+.12,P.z)); if(ar>.5) j=max(j,trait(bo(vec2(ax,y),vec2(0.,mix(sill+.26,malle?belt+.2:H,.5)),vec2(W2*(fourgon?.93:.74),(malle?belt+.2:H)-sill-.26)*vec2(1.,.5),.06),.0035)*step(.3,vN.z)); if(fourgon&&ar>.5) j=max(j,trait(P.x,.004)*step(sill+.3,y));
          for(int i=0;i<2;i++){ if(i==1&&(fourgon||(dr&8)>0)) break; float hz2=(i==0?(fourgon?uC.z+1.4:bz):min(bz+.95,uC.y-uB.z*.2))-.17; float d=bo(vec2(P.z,y),vec2(hz2,belt-.105),vec2(.085,.012),.012); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.45,flanc*(net(d-.012)-net(d))*.8); if(flanc>.5&&d<.0){ met=.8; rug=.2; } }
          float jc=net(abs(vV+.012)-.006)*flanc*step(y,belt+.03); diffuseColor.rgb=mix(diffuseColor.rgb,chrome,jc*.9); met=mix(met,1.,jc); }
        diffuseColor.rgb*=1.-j*.93;
        // Bas de caisse et protections
        float bas=net(y-sill-.085-(protege?.05:0.)); if(protege&&vZ<.5) for(int i=0;i<2;i++) bas=max(bas,net(length(vec2(P.z-(i==0?uC.x:uC.y),y-uB.z))-uB.z-.115)*flanc); if(vZ>.5) bas=0.;
        // Vitres et leur cadre noir
        float dv=-vV; if(fourgon&&vZ<.5&&ar>.5&&vN.z>.5) dv=bo(vec2(ax,y),vec2(W2*.45,belt+(H-belt)*.48),vec2(W2*.36,(H-belt)*.27),.05); float ve=net(dv), ca=net(dv-.02);
        if(vZ>4.5){ ca=ve; }
        diffuseColor.rgb=mix(diffuseColor.rgb,noir,max(bas,ca)); rug=mix(rug,.75,bas); met=mix(met,0.,max(bas,ca)); vernis*=1.-bas; rug=mix(rug,.18,ca);
        float haut=clamp((y-belt)/(H-belt),0.,1.); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.034,.036,.038),verreC,smoothstep(0.,.55,haut)),ve); rug=mix(rug,.04,ve);
        if(flanc>.5&&vZ<.5) { float mo=trait(P.z-(fourgon?uC.z+1.52:uC.w),.045)*ve; diffuseColor.rgb=mix(diffuseColor.rgb,noir*1.4,mo); rug=mix(rug,.3,mo); }
        // Face avant
        if(av>.5&&vZ<.5&&vN.z<.45){ vec2 q=vec2(ax,y); int fa=int(uD.x+.5), cg=int(uD.y+.5); float d, gr=1e3;
          if(cg==0) gr=min(bo(q,vec2(0.,nose-.135),vec2(W2*.44,.035),.02),1e3); if(cg==1) gr=bo(q,vec2(.155,nose-.17),vec2(.125,.1),.04); if(cg==2) gr=bo(vec2(ax-(y-nose+.2)*.18,y),vec2(0.,nose-.21),vec2(W2*.46,.15),.05); if(cg==3) gr=bo(vec2(ax+(y-nose+.2)*.25,y),vec2(0.,nose-.185),vec2(W2*.5,.095),.05);
          float pr=bo(vec2(ax,y),vec2(0.,sill+.155),vec2(W2*(cg==4?.6:.68),cg==4?.04:.065),.03), la=max(net(gr),net(pr)), fil=.35+.65*step(.45,fract(y*42.));
          float cad=net(gr-.012)-net(gr); if(cg>0&&cg<4){ diffuseColor.rgb=mix(diffuseColor.rgb,chrome,cad); met=mix(met,1.,cad); rug=mix(rug,.12,cad); }
          diffuseColor.rgb=mix(diffuseColor.rgb,cg==1?noir*(.4+2.4*step(.5,fract(P.x*48.))):noir*(.35+1.8*fil),la); met*=1.-la; rug=mix(rug,.5,la); vernis*=1.-la;
          if(cg==3){ float et=net(abs(length(vec2(P.x,y-nose+.185))-.062)-.007); diffuseColor.rgb=mix(diffuseColor.rgb,chrome,et); met=mix(met,1.,et); }
          float ab=net(bo(q,vec2(W2*.83,sill+.2),vec2(.05,.075),.03)); diffuseColor.rgb=mix(diffuseColor.rgb,noir,ab); vernis*=1.-ab;
          if(fa==2) d=length(q-vec2(W2*.72,nose-.1))-.1; else d=max(bo(vec2(ax,y-(ax-W2*.5)*.16),vec2(W2*.75,nose-.145),vec2(W2*.24,.05),.03),P.z+L2-.34+(nose-.145-y)*1.1);
          float ph=net(d); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.055,.062),ph); rug=mix(rug,.05,ph); met=mix(met,.2,ph);
          float led=fa==2?net(abs(d+.018)-.008):net(abs(d+.014)-.0055)*max(step(y-(ax-W2*.5)*.16,nose-.172),0.); if(fa==1) led=max(led,net(bo(vec2(ax-(nose-.2-y)*.22,y),vec2(W2*.83,nose-.3),vec2(.011,.11),.01)));
          float pj=fa==2?net(length(q-vec2(W2*.72,nose-.1))-.045):max(net(length(vec2(ax-W2*.67,y-nose+.122))-.026),net(length(vec2(ax-W2*.8,y-nose+.10))-.026)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.54,.6),pj*.8); lum+=vec3(1.,.97,.9)*(led*(.9+uPhare*1.6)+pj*uPhare*3.2)*ph+vec3(1.,.97,.9)*led*(1.-ph)*(.9+uPhare); }
        // Face arrière
        if(ar>.5&&vZ<.5&&vN.z>-.2){ vec2 q=vec2(ax,y); int st=int(uD.z+.5); float ty=min(tail-.13,belt), d=1e3, l=1e3;
          if(st==0){ d=bo(q,vec2(W2*.8,ty),vec2(W2*.24,.075),.035); l=min(abs(bo(q,vec2(W2*.8,ty),vec2(W2*.2,.05),.025))-.008,1e3); }
          if(st==1){ d=bo(q,vec2(0.,ty+.01),vec2(W2*1.2,.048),.02); l=bo(q,vec2(0.,ty+.014),vec2(W2*1.2,.011),.008); l=min(l,bo(q,vec2(W2*.82,ty+.002),vec2(W2*.17,.03),.012)); }
          if(st==2||st==5){ d=bo(q,vec2(W2*.76,ty),vec2(W2*.26,.082),.03); float o=st==2?(y-ty)*.45:0.; l=min(min(bo(vec2(ax-o,y),vec2(W2*.62,ty),vec2(.017,.058),.01),bo(vec2(ax-o,y),vec2(W2*.74,ty),vec2(.017,.058),.01)),bo(vec2(ax-o,y),vec2(W2*.86,ty),vec2(.017,.058),.01)); }
          if(st==3){ float a=length(q-vec2(W2*.8,ty))-.085, b=length(q-vec2(W2*.56,ty))-.085; d=min(a,b); l=min(abs(a+.026)-.011,abs(b+.026)-.011); }
          if(st==4){ float v=fourgon?.17:.15; d=bo(q,vec2(W2*(fourgon?.93:.88),ty-.02),vec2(.062,v),.025); l=min(bo(q,vec2(W2*(fourgon?.93:.88)-.012,ty-.02),vec2(.018,v-.03),.012),1e3); }
          if(fourgon&&st!=4){ d=bo(q,vec2(W2*.93,ty-.05),vec2(.075,.17),.02); l=bo(q,vec2(W2*.93,ty-.02),vec2(.03,.1),.015); }
          d=max(d,L2-(fourgon?.12:.27)-P.z); float bl=net(d), le=net(l)*bl; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.004,.006),bl); rug=mix(rug,.06,bl); met=mix(met,0.,bl); lum+=uFeu*(le*1.55+bl*.10);
          float ref=net(bo(q,vec2(W2*.74,sill+.17),vec2(.09,.014),.01)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.01,.012),ref);
          float cr=net(bo(q,vec2(0.,fourgon?sill+.42:sill+.35),vec2(.30,.085),.02)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.45,cr*.8); float di=net(y-sill-.13)*step(ax,W2*.78); diffuseColor.rgb=mix(diffuseColor.rgb,noir,di); vernis*=1.-di; rug=mix(rug,.7,di); }
      } else if(vZ<1.5){ diffuseColor.rgb=vec3(.006); rug=1.; met=0.; vernis=0.; }
      else if(vZ<2.5){ diffuseColor.rgb=vec3(.014,.014,.015); rug=.9; met=0.; vernis=0.; }
      else if(vZ<3.5){ diffuseColor.rgb=vec3(.52,.54,.56); rug=.28; met=.9; vernis=0.; }
      else { diffuseColor.rgb=vec3(.05,.052,.055); rug=.5; met=.7; vernis=0.; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rug;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=met;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=lum;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=vernis;\n#endif');
  };
  return m;
}
export function geometrie(c) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.nor, 3)); g.setAttribute('vit', new THREE.Float32BufferAttribute(c.vit, 1)); g.setAttribute('zone', new THREE.Float32BufferAttribute(c.zone, 1)); g.setIndex(c.idx); return g; }

// Roue simple pour les voitures de la rue, ajoutée à la même géométrie
export function roues(c, p, W = p.W, n = 18) {
  const R = p.wheelR, w = 0.21; const pose = (x, y, z, a, b, d, q) => { c.pos.push(x, y, z); c.nor.push(a, b, d); c.vit.push(-1); c.zone.push(q); return c.zone.length - 1; };
  for (const z of [c.g.zF, c.g.zR]) for (const s of [-1, 1]) {
    const xe = s * (W / 2 - 0.035), xi = xe - s * w, prof = [[xi, R, 0, 1], [xe - s * 0.035, R, 0, 1], [xe, R * 0.93, 1, 0.5], [xe, R * 0.68, 1, 0]]; let av = null;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), l = prof.map(([x, r, nx, nr]) => pose(x, R + sa * r, z + ca * r, s * nx, sa * nr, ca * nr, 2)); if (av) for (let k = 0; k < 3; k++) { if (s > 0) c.idx.push(av[k], av[k + 1], l[k], l[k], av[k + 1], l[k + 1]); else c.idx.push(av[k], l[k], av[k + 1], l[k], l[k + 1], av[k + 1]); } av = l; }
    const tri = (a, b, d) => c.idx.push(...(s > 0 ? [a, d, b] : [a, b, d])), fond = pose(xe - s * 0.05, R, z, s, 0, 0, 4), cer = Array.from({ length: n + 1 }, (_, i) => pose(xe - s * 0.045, R + Math.sin((i / n) * 6.2832) * R * 0.68, z + Math.cos((i / n) * 6.2832) * R * 0.68, s, 0, 0, 4)); for (let i = 0; i < n; i++) tri(fond, cer[i], cer[i + 1]);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.2832, l = [[-0.16, 0.12], [0.16, 0.12], [0.13, 0.67], [-0.13, 0.67]].map(([d, r]) => { const q = a + d * (r < 0.3 ? 2.4 : 1); return pose(xe - s * 0.012, R + Math.sin(q) * R * r, z + Math.cos(q) * R * r, s * 0.95, Math.sin(q) * 0.2, Math.cos(q) * 0.2, 3); }); tri(l[0], l[1], l[2]); tri(l[0], l[2], l[3]); }
    const m = pose(xe - s * 0.008, R, z, s, 0, 0, 3), hub = Array.from({ length: 9 }, (_, i) => pose(xe - s * 0.008, R + Math.sin((i / 8) * 6.2832) * R * 0.17, z + Math.cos((i / 8) * 6.2832) * R * 0.17, s, 0, 0, 3)); for (let i = 0; i < 8; i++) tri(m, hub[i], hub[i + 1]);
  }
  return c;
}
