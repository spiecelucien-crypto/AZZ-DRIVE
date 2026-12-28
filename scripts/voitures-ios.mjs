// Exporte les voitures 3D de l'application web pour l'application iPhone : mêmes formes, mêmes cotes.
//   node scripts/voitures-ios.mjs
// À relancer après un changement de windows/js/vehicles.js, carrosserie.js ou car3d.js.
// Écrit dans Voitures3D/ : catalogue.json (modèles et couleurs), peinture.metal.txt (vitres, feux et joints)
// et une voiture par fichier <id>.azz, lus par Sources/Vehicle/VehicleMesh.swift.
import { registerHooks } from 'node:module';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';

const racine = new URL('../', import.meta.url), js = new URL('windows/js/', racine), sortie = new URL('Voitures3D/', racine);
registerHooks({ resolve: (nom, contexte, suite) => (nom === 'three' ? { url: new URL('windows/vendor/three.module.js', racine).href, shortCircuit: true } : suite(nom, contexte)) });
// Les textures (plaque, ombre) sont refaites par iOS : ici, un faux dessin suffit.
const crayon = new Proxy({}, { get: (_, cle) => (cle === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => crayon }) };

const { MODELS, COLORS, buildCar } = await import(new URL('car3d.js', js));
const { VEHICLES } = await import(new URL('vehicles.js', js));
const { habille } = await import(new URL('carrosserie.js', js));

const ECHELLE = 8192, FINESSE = 2047; // positions au huitième de millimètre
const borne = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));

// Octets faibles puis octets forts de l'écart, sur 16 bits
function ecarts(n, valeur) {
  const o = Buffer.alloc(n * 2); let avant = 0;
  for (let i = 0; i < n; i++) { const v = valeur(i), d = (v - avant) & 0xffff; avant = v; o[i] = d & 255; o[n + i] = d >> 8; }
  return o;
}

function morceau(maillage, matiere, repere) {
  const g = maillage.geometry, P = g.attributes.position, N = g.attributes.normal, n = P.count;
  maillage.updateWorldMatrix(true, false);
  const M = repere.matrixWorld.clone().invert().multiply(maillage.matrixWorld), p = P.clone().applyMatrix4(M), q = N.clone().applyNormalMatrix(new N3().getNormalMatrix(M));
  const vitres = g.attributes.vit, zones = g.attributes.zone, index = g.index ? g.index.array : Array.from({ length: n }, (_, i) => i);
  if (n > 65535) throw new Error('trop de sommets');
  // Chaque composante à la suite, en écarts d'un sommet à l'autre : quatre fois plus léger une fois compressé
  const suite = [[p, 'getX', ECHELLE], [p, 'getY', ECHELLE], [p, 'getZ', ECHELLE], [q, 'getX', FINESSE], [q, 'getY', FINESSE], [q, 'getZ', FINESSE], ...(vitres ? [[vitres, 'getX', ECHELLE], [zones, 'getX', 1]] : [])]
    .map(([a, f, k]) => ecarts(n, (i) => borne(a[f](i) * k)));
  suite.push(ecarts(index.length, (i) => index[i]));
  return { fiche: { m: matiere, n, i: index.length, peinture: !!vitres }, donnees: suite };
}
const N3 = (await import('three')).Matrix3;
const r4 = (v) => Math.round(v * 1e4) / 1e4;

function voiture(choix) {
  const v = buildCar(choix), u = v.userData, nomDe = new Map(Object.entries(u.mats).map(([nom, m]) => [m, nom]));
  v.updateMatrixWorld(true);
  const morceaux = [], prend = (objet, partie, repere) => objet.traverse((o) => { if (!o.isMesh) return; const nom = nomDe.get(o.material); if (nom === 'plate') return; const x = morceau(o, nom, repere); x.fiche.p = partie; morceaux.push(x); });
  prend(u.body, 'caisse', v);
  const roue = u.wheels.find((w) => w.side > 0); prend(roue.wheel, 'roue', roue.pivot); prend(roue.pivot.children[1], 'etrier', roue.pivot);
  const plaques = u.body.children.filter((o) => o.material === u.mats.plate).map((o) => [r4(o.position.y), r4(o.position.z)]);
  const fiche = {
    l: u.spec.L, w: u.spec.W, rayon: r4(u.spec.wheelR), empattement: r4(u.spec.wheelBase), plaques,
    roues: u.wheels.map((w) => ({ x: r4(w.pivot.position.x), z: r4(w.pivot.position.z), avant: w.front })),
    cotes: ['uA', 'uB', 'uC', 'uD'].map((k) => u.feux[k].value.toArray().map(r4)),
    matieres: Object.fromEntries(Object.entries(u.mats).filter(([k]) => !['paint', 'plate', 'stop'].includes(k)).map(([k, m]) => [k, { c: '#' + m.color.getHexString(), metal: m.metalness, rug: m.roughness }])),
    morceaux: morceaux.map((x) => x.fiche),
  };
  const tete = Buffer.from(JSON.stringify(fiche)), pad = Buffer.alloc((4 - (tete.length % 4)) % 4, 32), taille = Buffer.alloc(4); taille.writeUInt32LE(tete.length + pad.length);
  return deflateRawSync(Buffer.concat([taille, tete, pad, ...morceaux.flatMap((x) => x.donnees)]), { level: 9 });
}

// Le nuanceur de la carrosserie, traduit de GLSL en Metal pour SceneKit : vitres, feux, calandre et joints y sont dessinés
function peinture() {
  const m = {}, h = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>@@#include <color_fragment>@@' };
  habille(m, {}); m.onBeforeCompile(h);
  const [entete, corps] = h.fragmentShader.replace(/#include <\w+>/g, '').split('@@');
  const metal = (t) => t.replace(/\bvec([234])\b/g, 'float$1').replace(/length\(max\(q,0\.\)\)/g, 'length(max(q,float2(0.)))').trim();
  const lignes = metal(entete).split('\n').map((l) => l.trim()), fonctions = lignes.filter((l) => /^float (bo|net|trait)\(/.test(l));
  const locales = lignes.find((l) => l.startsWith('varying')).match(/float rug=.*$/)[0];
  if (fonctions.length !== 3 || /\b(vec|varying|uniform|gl_)/.test(fonctions.join() + locales + metal(corps))) throw new Error('nuanceur : traduction à revoir');
  // SceneKit ne lit qu'une déclaration par ligne
  return `#pragma arguments
float4 uA;
float4 uB;
float4 uC;
float4 uD;
float3 uFeu;
float uPhare;
#pragma varyings
float vV;
float vZ;
float3 vP;
float3 vN;
#pragma declaration
${fonctions.join('\n')}
#pragma body
float vV=in.vV, vZ=in.vZ; float3 vP=in.vP, vN=normalize(in.vN);
float4 diffuseColor=float4(_surface.diffuse);
${locales}
${metal(corps)}
_surface.diffuse=decltype(_surface.diffuse)(diffuseColor);
_surface.roughness=rug; _surface.metalness=met; _surface.clearCoat=vernis;
_surface.emission.rgb+=lum;
`;
}

mkdirSync(sortie, { recursive: true });
for (const f of readdirSync(sortie)) if (f.endsWith('.azz')) rmSync(new URL(f, sortie));
const liste = [
  ...Object.entries(MODELS).map(([id, m]) => ({ id, marque: '', nom: m.name, type: id, choix: { model: id } })),
  ...Object.values(VEHICLES).map((v) => ({ id: v.id, marque: v.brand, nom: v.name, type: v.base, choix: { vid: v.id } })),
];
let total = 0;
for (const v of liste) { const d = voiture(v.choix); total += d.length; writeFileSync(new URL(v.id + '.azz', sortie), d); }
writeFileSync(new URL('peinture.metal.txt', sortie), peinture());
writeFileSync(new URL('catalogue.json', sortie), JSON.stringify({ voitures: liste.map(({ choix, ...v }) => v), couleurs: COLORS.map((c) => ({ id: c.id, nom: c.name, hex: c.hex })) }, null, 1) + '\n');
console.log(`${liste.length} voitures, ${(total / 1e6).toFixed(1)} Mo`);
