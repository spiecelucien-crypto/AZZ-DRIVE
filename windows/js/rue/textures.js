// Textures dessinées par code : façades belges, toits, sols, feuillage. Rien n'est téléchargé.
import * as THREE from 'three';
import { STYLES, NB_STYLES, MUR, SOL } from './couches.js';

const T = 256;
let graine = 1;
const al = () => { graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0; return graine / 4294967296; };
const rgb = (c, k = 1) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')})`;

function toile(w = T, h = T) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }

function grain(g, f, w = T, h = T) {
  const d = g.getImageData(0, 0, w, h), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const n = (al() - 0.5) * f; p[i] += n; p[i + 1] += n; p[i + 2] += n; }
  g.putImageData(d, 0, 0);
}

// ---------- Murs ----------
function brique(g, base, joint) {
  g.fillStyle = rgb(joint); g.fillRect(0, 0, T, T);
  const h = T / 40, w = T / 13;
  for (let r = 0; r < 40; r++) for (let i = -1; i < 14; i++) {
    const k = 0.8 + al() * 0.36;
    g.fillStyle = rgb([base[0] * k, base[1] * (k + (al() - 0.5) * 0.08), base[2] * k]);
    g.fillRect(i * w + (r % 2 ? w / 2 : 0) + 0.7, r * h + 0.6, w - 1.3, h - 1.2);
  }
}
function enduit(g, base) {
  g.fillStyle = rgb(base); g.fillRect(0, 0, T, T);
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(90,80,70,${al() * 0.035})`; const x = al() * T; g.fillRect(x, 0, 3 + al() * 14, T); }
  grain(g, 9);
}
function pierre(g, base) {
  g.fillStyle = rgb(base, 0.8); g.fillRect(0, 0, T, T);
  for (let r = 0; r < 8; r++) for (let i = -1; i < 5; i++) { g.fillStyle = rgb(base, 0.93 + al() * 0.12); g.fillRect(i * 64 + (r % 2 ? 32 : 0) + 1, r * 32 + 1, 62, 30); }
  grain(g, 10);
}
const FOND = {
  [STYLES.briqueRouge]: (g) => brique(g, [150, 74, 56], [176, 164, 152]),
  [STYLES.briqueBrune]: (g) => brique(g, [112, 74, 58], [138, 126, 116]),
  [STYLES.briqueJaune]: (g) => brique(g, [190, 160, 112], [196, 188, 172]),
  [STYLES.enduit]: (g) => enduit(g, [226, 220, 208]),
  [STYLES.enduitGris]: (g) => enduit(g, [186, 186, 184]),
  [STYLES.pierre]: (g) => pierre(g, [196, 186, 166]),
  [STYLES.moderne]: (g) => { enduit(g, [170, 176, 182]); },
  [STYLES.bardage]: (g) => { g.fillStyle = '#b9c0c6'; g.fillRect(0, 0, T, T); for (let x = 0; x < T; x += 16) { const d = g.createLinearGradient(x, 0, x + 16, 0); d.addColorStop(0, 'rgba(60,70,80,.34)'); d.addColorStop(0.3, 'rgba(255,255,255,.18)'); d.addColorStop(1, 'rgba(40,50,60,.12)'); g.fillStyle = d; g.fillRect(x, 0, 16, T); } grain(g, 6); },
  [STYLES.abri]: (g) => { g.fillStyle = '#8f8a82'; g.fillRect(0, 0, T, T); for (let y = 0; y < T; y += 21) { g.fillStyle = rgb([150, 144, 134], 0.92 + al() * 0.12); g.fillRect(0, y + 1, T, 19); } grain(g, 10); },
};

// Vitre : dessinée dans la couleur et notée dans le masque (reflets de jour, lumière de nuit)
function vitre(g, m, x, y, w, h, rideau) {
  const d = g.createLinearGradient(0, y, 0, y + h); d.addColorStop(0, '#5d7286'); d.addColorStop(0.5, '#33424f'); d.addColorStop(1, '#222c35');
  g.fillStyle = d; g.fillRect(x, y, w, h);
  if (rideau) { g.fillStyle = 'rgba(236,232,222,.5)'; g.fillRect(x, y, w * 0.22, h); g.fillRect(x + w * 0.78, y, w * 0.22, h); g.fillStyle = 'rgba(236,232,222,.18)'; g.fillRect(x, y, w, h * 0.55); }
  g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.moveTo(x, y + h * 0.65); g.lineTo(x + w * 0.62, y); g.lineTo(x + w * 0.9, y); g.lineTo(x, y + h * 0.95); g.fill();
  m.fillStyle = '#fff'; m.fillRect(x, y, w, h);
}
function chassis(g, m, x, y, w, h, { cadre = '#eef0ee', croisee = true, rideau = true, linteau = '#8d9499', seuil = '#7b8388', volet = null } = {}) {
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x - 3, y - 3, w + 6, h + 5);
  if (linteau) { g.fillStyle = linteau; g.fillRect(x - 9, y - 16, w + 18, 14); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x - 9, y - 16, w + 18, 2); }
  g.fillStyle = cadre; g.fillRect(x, y, w, h);
  const b = 6;
  if (croisee) { const hw = (w - b * 3) / 2, ht = h * 0.26; vitre(g, m, x + b, y + b, w - 2 * b, ht - b, false); vitre(g, m, x + b, y + ht + b, hw, h - ht - 2 * b, rideau); vitre(g, m, x + 2 * b + hw, y + ht + b, hw, h - ht - 2 * b, rideau); }
  else vitre(g, m, x + b, y + b, w - 2 * b, h - 2 * b, rideau);
  g.fillStyle = 'rgba(0,0,0,.34)'; g.fillRect(x, y, w, 5); // ombre du tableau
  if (volet) { g.fillStyle = volet; for (const vx of [x - 38, x + w + 6]) { g.fillRect(vx, y, 32, h); g.fillStyle = 'rgba(0,0,0,.14)'; for (let k = 6; k < h; k += 9) g.fillRect(vx + 3, y + k, 26, 3); g.fillStyle = volet; } }
  if (seuil) { g.fillStyle = seuil; g.fillRect(x - 11, y + h, w + 22, 9); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x - 11, y + h + 9, w + 22, 4); }
}
function porte(g, m, x, y, w, h, c) {
  g.fillStyle = '#8d9499'; g.fillRect(x - 12, y - 14, w + 24, h + 14);
  g.fillStyle = '#e8e8e4'; g.fillRect(x, y, w, h);
  vitre(g, m, x + 5, y + 5, w - 10, 30, false);
  g.fillStyle = c; g.fillRect(x + 4, y + 40, w - 8, h - 40);
  g.fillStyle = 'rgba(0,0,0,.22)'; for (const [a, b] of [[0.08, 0.3], [0.52, 0.34]]) { g.fillRect(x + 12, y + 44 + h * a, (w - 32) / 2, h * b); g.fillRect(x + w / 2 + 4, y + 44 + h * a, (w - 32) / 2, h * b); }
  g.fillStyle = '#d8c078'; g.beginPath(); g.arc(x + w - 14, y + h * 0.58, 4, 0, 7); g.fill();
  g.fillStyle = '#6d757a'; g.fillRect(x - 14, y + h, w + 28, 12);
}
const PLINTHE = (g) => { g.fillStyle = 'rgba(96,104,110,.92)'; g.fillRect(0, T - 34, T, 34); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, T - 34, T, 2); };
const PORTES = ['#2f4a3c', '#5a2a24', '#22364f', '#6b4a2c', '#3b3f45', '#7a2f2f', '#e9e7e1', '#2d2f33', '#3b4d5a'];

function facade(style, type, g, m) {
  FOND[style](g);
  const brq = style <= 2, lint = brq ? '#9aa1a4' : style === STYLES.pierre ? '#d8d0bc' : null;
  if (type === 3) { if (style === STYLES.bardage) return; if (type === 3) return; }
  if (style === STYLES.moderne) {
    if (type === 2) { vitre(g, m, 8, 30, 240, 226, false); g.fillStyle = '#5a6168'; g.fillRect(124, 30, 8, 226); g.fillRect(8, 30, 240, 6); return; }
    g.fillStyle = '#6a7178'; g.fillRect(0, 60, T, 150); vitre(g, m, 6, 66, 118, 138, type === 0); vitre(g, m, 132, 66, 118, 138, type === 0);
    if (type === 1) { g.fillStyle = 'rgba(70,78,86,.9)'; g.fillRect(0, T - 24, T, 24); }
    return;
  }
  if (style === STYLES.bardage) {
    if (type === 2) { g.fillStyle = '#5c6772'; g.fillRect(24, 40, 208, 216); for (let y = 48; y < 250; y += 20) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(24, y, 208, 3); } } else if (type === 1) { g.fillStyle = 'rgba(70,78,86,.8)'; g.fillRect(0, 200, T, 56); } else { vitre(g, m, 20, 96, 216, 54, false); }
    return;
  }
  if (style === STYLES.abri) { if (type === 2) { g.fillStyle = '#d5d2ca'; g.fillRect(14, 50, 228, 206); g.fillStyle = 'rgba(0,0,0,.13)'; for (let y = 60; y < 250; y += 24) g.fillRect(14, y, 228, 4); } return; }
  if (type === 0) chassis(g, m, 72, 62, 112, 146, { linteau: lint, volet: style === STYLES.enduit ? 'rgba(96,120,112,1)' : null, cadre: style === STYLES.enduitGris ? '#3a4046' : '#eef0ee', croisee: style !== STYLES.enduitGris });
  if (type === 1) { chassis(g, m, 58, 66, 140, 128, { linteau: lint, cadre: style === STYLES.enduitGris ? '#3a4046' : '#eef0ee', croisee: brq }); PLINTHE(g); }
  if (type === 2) { PLINTHE(g); porte(g, m, 78, 44, 100, 200, PORTES[style]); }
}

const ENSEIGNES = ['#1d4e59', '#7a2430', '#20303f', '#6a5524'];
function vitrine(k, g, m) {
  g.fillStyle = ['#2a3338', '#4b2f22', '#e4e1d8', '#39404a'][k]; g.fillRect(0, 0, T, T);
  g.fillStyle = ENSEIGNES[k]; g.fillRect(0, 12, T, 40); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, 12, T, 3);
  g.fillStyle = 'rgba(255,255,255,.78)'; for (let x = 60, i = 0; x < 190; x += 14, i++) if (i % 5 !== 3) g.fillRect(x, 26, 9, 13); // lettrage illisible, volontairement
  vitre(g, m, 10, 62, 236, 152, false);
  for (let i = 0; i < 7; i++) { g.fillStyle = `hsla(${al() * 360},35%,${45 + al() * 25}%,.55)`; g.fillRect(16 + i * 32, 214 - 20 - al() * 44, 24, 64); }
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(124, 62, 7, 152); g.fillStyle = '#6d757a'; g.fillRect(0, 214, T, 42);
}
function tuile(g, base) {
  g.fillStyle = rgb(base, 0.6); g.fillRect(0, 0, T, T); const w = T / 12, h = T / 10;
  for (let r = 0; r < 10; r++) for (let i = -1; i < 13; i++) { const x = i * w + (r % 2 ? w / 2 : 0), y = r * h, k = 0.82 + al() * 0.32; const d = g.createLinearGradient(0, y, 0, y + h); d.addColorStop(0, rgb(base, k * 1.08)); d.addColorStop(1, rgb(base, k * 0.74)); g.fillStyle = d; g.fillRect(x + 0.6, y, w - 1.2, h - 1.6); }
}

function melange(g, m, dest, i) { // couleur + masque des vitres dans l'alpha
  const a = g.getImageData(0, 0, T, T).data, b = m.getImageData(0, 0, T, T).data, o = i * T * T * 4;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const s = (y * T + x) * 4, d = o + ((T - 1 - y) * T + x) * 4; dest[d] = a[s]; dest[d + 1] = a[s + 1]; dest[d + 2] = a[s + 2]; dest[d + 3] = 255 - b[s]; }
}
function reseau(data, n, aniso) {
  const t = new THREE.DataArrayTexture(data, T, T, n);
  t.format = THREE.RGBAFormat; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

export function texturesMurs(aniso) {
  graine = 77;
  const data = new Uint8Array(T * T * 4 * MUR.total), [, g] = toile(), [, m] = toile();
  const pose = (i, f) => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, T, T); m.fillStyle = '#000'; m.fillRect(0, 0, T, T); f(g, m); melange(g, m, data, i); };
  for (let s = 0; s < NB_STYLES; s++) for (let k = 0; k < 4; k++) pose(s * 4 + k, (a, b) => facade(s, k, a, b));
  for (let k = 0; k < MUR.nVitrines; k++) pose(MUR.vitrine + k, (a, b) => vitrine(k, a, b));
  pose(MUR.tuile, (a) => tuile(a, [150, 84, 62]));
  pose(MUR.ardoise, (a) => tuile(a, [78, 82, 92]));
  pose(MUR.toitPlat, (a) => { a.fillStyle = '#5b5c5e'; a.fillRect(0, 0, T, T); grain(a, 30); });
  pose(MUR.toitGris, (a) => { a.fillStyle = '#8b8d8e'; a.fillRect(0, 0, T, T); for (let x = 0; x < T; x += 64) { a.fillStyle = 'rgba(0,0,0,.12)'; a.fillRect(x, 0, 2, T); } grain(a, 14); });
  pose(MUR.uni, (a) => { a.fillStyle = '#ffffff'; a.fillRect(0, 0, T, T); });
  return reseau(data, MUR.total, aniso);
}

// ---------- Sols ----------
export const TAILLE_SOL = new Float32Array(SOL.total).fill(4);
function taches(g, n, c, r0, r1) { for (let i = 0; i < n; i++) { const x = al() * T, y = al() * T, r = r0 + al() * (r1 - r0); g.fillStyle = c(); for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) { if (x + dx + r < 0 || x + dx - r > T || y + dy + r < 0 || y + dy - r > T) continue; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fill(); } } }
export function texturesSols(aniso) {
  graine = 991;
  const data = new Uint8Array(T * T * 4 * SOL.total), [, g] = toile(), [, m] = toile();
  const pose = (i, taille, f) => { TAILLE_SOL[i] = taille; g.clearRect(0, 0, T, T); m.fillStyle = '#000'; m.fillRect(0, 0, T, T); f(g, m); melange(g, m, data, i); };
  const herbe = (b, v) => (a) => { a.fillStyle = rgb(b); a.fillRect(0, 0, T, T); taches(a, 60, () => { const k = 0.82 + al() * 0.36; return `rgba(${b.map((c) => Math.round(c * k)).join(',')},.3)`; }, 8, 34); for (let i = 0; i < 2600; i++) { const k = 0.62 + al() * 0.85; a.strokeStyle = `rgba(${b.map((c) => Math.round(c * k)).join(',')},.5)`; const x = al() * T, y = al() * T; a.beginPath(); a.moveTo(x, y); a.lineTo(x + (al() - 0.5) * 4, y - 2 - al() * v); a.stroke(); } };
  pose(SOL.pre, 9, herbe([112, 122, 78], 5)); pose(SOL.herbe, 7, herbe([102, 124, 70], 4)); pose(SOL.jardin, 7, herbe([116, 124, 88], 4)); pose(SOL.champ, 14, (a) => { herbe([128, 112, 74], 3)(a); for (let x = 0; x < T; x += 16) { a.fillStyle = 'rgba(60,44,26,.22)'; a.fillRect(x, 0, 7, T); } });
  pose(SOL.foret, 8, herbe([84, 82, 50], 3)); pose(SOL.sable, 6, (a) => { a.fillStyle = '#cdb98c'; a.fillRect(0, 0, T, T); grain(a, 22); });
  pose(SOL.eau, 16, (a, b) => { a.fillStyle = '#35566a'; a.fillRect(0, 0, T, T); taches(a, 60, () => 'rgba(110,150,168,.16)', 6, 26); b.fillStyle = '#fff'; b.fillRect(0, 0, T, T); });
  pose(SOL.cour, 5, (a) => { a.fillStyle = '#8f8d88'; a.fillRect(0, 0, T, T); taches(a, 30, () => 'rgba(60,60,58,.08)', 10, 40); grain(a, 20); });
  const dalles = (b, n) => (a) => { a.fillStyle = rgb(b, 0.72); a.fillRect(0, 0, T, T); const s = T / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { a.fillStyle = rgb(b, 0.9 + al() * 0.16); a.fillRect(i * s + 1, j * s + 1, s - 2, s - 2); } grain(a, 12); };
  pose(SOL.dalle, 3.2, dalles([158, 152, 144], 8)); pose(SOL.trottoir, 2.4, dalles([150, 148, 142], 8)); pose(SOL.bordure, 2, (a) => { a.fillStyle = '#a3a29d'; a.fillRect(0, 0, T, T); grain(a, 14); });
  pose(SOL.bitume, 6, (a) => { a.fillStyle = '#4c4e51'; a.fillRect(0, 0, T, T); taches(a, 24, () => `rgba(${al() < 0.5 ? '30,30,32' : '120,120,122'},.07)`, 14, 50); grain(a, 34); });
  pose(SOL.paves, 2.6, (a) => { a.fillStyle = '#4e4b47'; a.fillRect(0, 0, T, T); const s = T / 16; for (let j = 0; j < 16; j++) for (let i = -1; i < 17; i++) { a.fillStyle = rgb([134, 128, 120], 0.8 + al() * 0.34); a.beginPath(); a.roundRect(i * s + (j % 2 ? s / 2 : 0) + 1, j * s + 1, s - 2, s - 2, 3); a.fill(); } grain(a, 12); });
  pose(SOL.sentier, 3, (a) => { a.fillStyle = '#8b8780'; a.fillRect(0, 0, T, T); grain(a, 26); }); pose(SOL.terre, 5, (a) => { a.fillStyle = '#86745a'; a.fillRect(0, 0, T, T); taches(a, 40, () => 'rgba(60,48,32,.14)', 6, 26); grain(a, 24); });
  pose(SOL.gravier, 3, (a) => { a.fillStyle = '#85817a'; a.fillRect(0, 0, T, T); taches(a, 900, () => rgb([140, 134, 126], 0.7 + al() * 0.6), 2, 5); });
  pose(SOL.blanc, 2, (a) => { a.fillStyle = '#e9e9e4'; a.fillRect(0, 0, T, T); grain(a, 26); }); pose(SOL.metal, 1, (a) => { a.fillStyle = '#b7bcc0'; a.fillRect(0, 0, T, T); });
  return reseau(data, SOL.total, aniso);
}

// ---------- Feuillage, halos, plaques ----------
export function textureFeuilles(conifere) {
  graine = conifere ? 5 : 9;
  const [c, g] = toile();
  for (let i = 0; i < (conifere ? 1500 : 900); i++) {
    const a = al() * 6.283, r = Math.sqrt(al()) * 116, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r * 0.96, k = 0.55 + al() * 0.6;
    g.fillStyle = conifere ? rgb([56, 84, 52], k) : rgb([96, 122, 52], k);
    g.save(); g.translate(x, y); g.rotate(al() * 6.283); g.beginPath(); if (conifere) g.rect(-8, -1.3, 16, 2.6); else g.ellipse(0, 0, 7.5, 4.2, 0, 0, 7); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function textureHalo() {
  const [c, g] = toile(128, 128); const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(0.18, 'rgba(255,255,255,.5)'); d.addColorStop(0.5, 'rgba(255,255,255,.12)'); d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t;
}
export function texturePhares() {
  const [c, g] = toile(256, 256); // deux faisceaux au sol, voiture en bas
  g.filter = 'blur(9px)';
  for (const s of [-1, 1]) { const d = g.createLinearGradient(0, 250, 0, 10); d.addColorStop(0, 'rgba(255,244,220,0)'); d.addColorStop(0.12, 'rgba(255,244,220,.75)'); d.addColorStop(0.5, 'rgba(255,244,220,.32)'); d.addColorStop(1, 'rgba(255,244,220,0)'); g.fillStyle = d; g.beginPath(); g.moveTo(128 + s * 12, 250); g.lineTo(128 + s * 96, 14); g.lineTo(128 - s * 26, 14); g.fill(); }
  return new THREE.CanvasTexture(c);
}
export function textureTexte(texte, { fond = 'rgba(8,14,26,.86)', couleur = '#fff', bord = '#27d7e8', taille = 44, pastille = null } = {}) {
  const [c, g] = toile(8, 8); const police = `700 ${taille}px "SF Pro Display","Segoe UI",system-ui,sans-serif`;
  g.font = police; const w = Math.ceil(g.measureText(texte).width) + taille * (pastille ? 1.9 : 1.3), h = Math.ceil(taille * 1.75);
  c.width = w; c.height = h; g.font = police; g.fillStyle = fond; g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, h * 0.36); g.fill(); g.lineWidth = 4; g.strokeStyle = bord; g.stroke();
  let x = taille * 0.65; if (pastille) { g.fillStyle = pastille; g.beginPath(); g.arc(x + taille * 0.12, h / 2, taille * 0.24, 0, 7); g.fill(); x += taille * 0.6; }
  g.fillStyle = couleur; g.textBaseline = 'middle'; g.fillText(texte, x, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { w, h }; return t;
}
