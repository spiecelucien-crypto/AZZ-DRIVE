// Petites images dessinées par code : feuillage, halos, phares, étiquettes.
import * as THREE from 'three';

const T = 256;
let graine = 1;
const al = () => { graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0; return graine / 4294967296; };
const rgb = (c, k = 1) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')})`;

function toile(w = T, h = T) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }

// ---------- Feuillage, halos, plaques ----------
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
