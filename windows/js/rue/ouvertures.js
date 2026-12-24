// Fenêtres, portes, garages et vitrines, dessinés en mètres dans une travée de 2,90 m sur 2,95 m.
// Deux dessins par ouverture : la couleur (transparente là où le mur se voit) et les mesures (rouge : vitre, vert : relief, bleu : creux dans le mur).
import { OUV, CASE } from './couches.js';

const T = 512, L = CASE[0], H = CASE[1];
let graine = 7, g, m;
const al = (a = 0, b = 1) => { graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0; return a + (graine / 4294967296) * (b - a); };
const X = (x) => (x / L) * T, Y = (y) => T - (y / H) * T;
const mes = (z, verre = 0, creux = 0) => `rgb(${verre * 255},${Math.round(128 + Math.max(-0.26, Math.min(0.26, z)) * 480)},${creux * 255})`;
const boite = (c, x, y, w, h) => c.fillRect(X(x), Y(y + h), X(w), (h / H) * T);
function pose(x, y, w, h, couleur, z = null, creux = 0, verre = 0) { if (couleur) { g.fillStyle = couleur; boite(g, x, y, w, h); } if (z !== null) { m.fillStyle = mes(z, verre, creux); boite(m, x, y, w, h); } }
function degrade(x, y, w, h, haut, bas, cote = false) { const d = cote ? g.createLinearGradient(X(x), 0, X(x + w), 0) : g.createLinearGradient(0, Y(y + h), 0, Y(y)); d.addColorStop(0, haut); d.addColorStop(1, bas); g.fillStyle = d; boite(g, x, y, w, h); }
const PIERRE = '#8b9296', BLANC = '#eceeec', ALU = '#383d42', BRUN = '#5a3d29', CREUX = 0.13;

// Ce que l'on voit derrière la vitre : pièce sombre, plafond un peu plus clair, rideaux, plantes, store
function vitre(x, y, w, h, dedans = '') {
  pose(x, y, w, h, '#1b2126', -CREUX - 0.03, 1, 1); degrade(x, y + h * 0.35, w, h * 0.65, '#46515a', '#1d2429'); degrade(x, y, w, h * 0.35, '#1d2429', '#2b2a27');
  const plis = (a, b, c, k) => { for (let p = a; p < b - 0.004; p += 0.045) { const q = Math.min(0.045, b - p); g.fillStyle = `rgba(${c},${k * al(0.74, 1)})`; boite(g, p, y, q, h); g.fillStyle = 'rgba(0,0,0,.10)'; boite(g, p + q * 0.7, y, q * 0.3, h); } };
  if (/voile/.test(dedans)) plis(x, x + w, '232,231,225', 0.72);
  if (/demi/.test(dedans)) { for (let p = x; p < x + w - 0.004; p += 0.04) { g.fillStyle = `rgba(236,234,228,${al(0.62, 0.85)})`; boite(g, p, y, Math.min(0.04, x + w - p), h * 0.55); } }
  if (/cotes/.test(dedans)) { const c = ['206,198,182', '150,120,104', '120,132,140', '224,220,210'][Math.floor(al(0, 4))], q = Math.min(0.26, w * 0.27); plis(x, x + q, c, 0.95); plis(x + w - q, x + w, c, 0.95); }
  if (/store/.test(dedans)) { const n = h * al(0.4, 0.75); for (let p = y + h - n; p < y + h; p += 0.03) { g.fillStyle = 'rgba(214,214,208,.9)'; boite(g, x, p, w, 0.021); } }
  if (/plante/.test(dedans)) for (let k = 0; k < 3; k++) { const px = x + w * al(0.15, 0.85); g.fillStyle = ['#d9d5cb', '#7a4a34', '#33383c'][k % 3]; boite(g, px - 0.06, y, 0.12, 0.13); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${40 + al(0, 40)},${74 + al(0, 50)},${38 + al(0, 20)},.95)`; g.beginPath(); g.ellipse(X(px + al(-0.12, 0.12)), Y(y + al(0.13, 0.42)), 7, 2.6, al(0, 3.1), 0, 7); g.fill(); } }
  g.save(); g.beginPath(); g.rect(X(x), Y(y + h), X(w), (h / H) * T); g.clip(); g.fillStyle = 'rgba(255,255,255,.05)'; g.beginPath(); g.moveTo(X(x), Y(y + h * 0.25)); g.lineTo(X(x + w * 0.8), Y(y + h)); g.lineTo(X(x + w * 1.1), Y(y + h)); g.lineTo(X(x), Y(y)); g.fill(); g.restore();
}
function cadre(x, y, w, h, c, e = 0.06, z = -CREUX) { // profilé avec une arête claire et un joint sombre
  pose(x, y, w, h, c, z, 1); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1.2; g.strokeRect(X(x + e) - 0.6, Y(y + h - e) - 0.6, X(w - 2 * e) + 1.2, ((h - 2 * e) / H) * T + 1.2); degrade(x, y + h - 0.012, w, 0.012, 'rgba(255,255,255,.35)', 'rgba(255,255,255,.1)');
}
const vantail = (x, y, w, h, c, dedans, e = 0.055) => { cadre(x, y, w, h, c, e, -CREUX + 0.015); vitre(x + e, y + e, w - 2 * e, h - 2 * e, dedans); };
function volet(x, y, w, h, part, c = [206, 206, 200]) { // volet roulant, lames de 4,5 cm
  const b = y + h * (1 - part); pose(x, b, w, h * part, `rgb(${c})`, -CREUX + 0.05, 1);
  for (let p = b; p < y + h - 0.01; p += 0.045) { degrade(x, p, w, 0.045, `rgb(${c.map((v) => v * 1.06)})`, `rgb(${c.map((v) => v * 0.82)})`); m.fillStyle = mes(-CREUX + 0.035, 0, 1); boite(m, x, p, w, 0.01); } pose(x, b, w, 0.05, `rgb(${c.map((v) => v * 0.7)})`);
}
function creuse(x, y, w, h) { m.fillStyle = mes(-CREUX, 0, 1); boite(m, x, y, w, h); g.fillStyle = '#2a2d30'; boite(g, x, y, w, h); }
function linteau(x, y, w, sorte) {
  if (sorte === 'pierre') { pose(x - 0.12, y, w + 0.24, 0.2, PIERRE, 0.015); degrade(x - 0.12, y + 0.185, w + 0.24, 0.015, 'rgba(255,255,255,.4)', 'rgba(255,255,255,.1)'); }
  if (sorte === 'briques') { for (let p = x - 0.08; p < x + w + 0.08; p += 0.066) { g.fillStyle = `rgba(${al() < 0.5 ? '40,20,14' : '255,220,200'},${al(0.03, 0.1)})`; boite(g, p, y, 0.056, 0.2); g.fillStyle = 'rgba(168,160,148,.3)'; boite(g, p + 0.056, y, 0.01, 0.2); } g.fillStyle = 'rgba(168,160,148,.3)'; boite(g, x - 0.08, y + 0.2, w + 0.16, 0.01); }
}
function seuil(x, y, w, c = PIERRE) { pose(x - 0.08, y - 0.07, w + 0.16, 0.07, c, 0.05); degrade(x - 0.08, y - 0.014, w + 0.16, 0.014, 'rgba(255,255,255,.45)', 'rgba(255,255,255,.12)'); degrade(x - 0.08, y - 0.16, w + 0.16, 0.09, 'rgba(0,0,0,.3)', 'rgba(0,0,0,0)'); for (const q of [x - 0.07, x + w + 0.03]) degrade(q, y - 0.8, 0.04, 0.73, 'rgba(30,28,24,.1)', 'rgba(30,28,24,0)'); } // coulures sous le seuil
function plinthe(h = 0.42, c = '#747c81') { pose(0, 0, L, h, c, 0.03); for (let p = 0.72; p < L; p += 0.73) { g.fillStyle = 'rgba(0,0,0,.25)'; boite(g, p, 0, 0.008, h); } degrade(0, h - 0.012, L, 0.012, 'rgba(255,255,255,.4)', 'rgba(255,255,255,.1)'); degrade(0, 0, L, 0.2, 'rgba(0,0,0,0)', 'rgba(20,18,14,.42)'); }

function fenetre(x, y, w, h, { c = BLANC, imposte = 0.26, dedans = 'cotes', lint = 'pierre', bas = PIERRE, ferme = 0, vantaux = 2 } = {}) {
  linteau(x, y + h, w, lint); creuse(x, y, w, h);
  const e = 0.055, hi = imposte ? h * imposte : 0; cadre(x, y, w, h, c, e);
  if (hi) vitre(x + e, y + h - hi, w - 2 * e, hi - e, '');
  const n = vantaux, wv = (w - 2 * 0.03) / n; for (let k = 0; k < n; k++) vantail(x + 0.03 + k * wv, y + 0.03, wv - 0.004, h - hi - 0.045, c, dedans);
  if (ferme) volet(x + 0.03, y + 0.02, w - 0.06, h - 0.03, ferme);
  if (bas) seuil(x, y, w, bas);
}
function porte(x, y, w, h, c, { imposte = 0.4, panneaux = 'classique', cadreC = PIERRE, vitree = false } = {}) {
  if (cadreC) { pose(x - 0.16, 0, w + 0.32, y + h + imposte + 0.2, cadreC, 0.02); for (let p = 0.4; p < 2.8; p += 0.42) { g.fillStyle = 'rgba(0,0,0,.2)'; boite(g, x - 0.16, p, 0.16, 0.007); boite(g, x + w, p, 0.16, 0.007); } }
  creuse(x, y, w, h + imposte); if (imposte) { cadre(x, y + h, w, imposte, c); vitre(x + 0.05, y + h + 0.05, w - 0.1, imposte - 0.1, 'voile'); }
  pose(x, y, w, h, c, -CREUX, 1); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.5; g.strokeRect(X(x + 0.03), Y(y + h - 0.03), X(w - 0.06), ((h - 0.05) / H) * T);
  const relief = (a, b, p, q) => { pose(a, b, p, q, 'rgba(0,0,0,.2)', -CREUX - 0.025, 1); pose(a + 0.03, b + 0.03, p - 0.06, q - 0.06, 'rgba(255,255,255,.12)', -CREUX, 1); };
  if (panneaux === 'classique') for (const a of [x + 0.1, x + w / 2 + 0.03]) { relief(a, y + 0.16, w / 2 - 0.13, 0.62); if (vitree) vitre(a, y + 0.92, w / 2 - 0.13, h - 1.08, 'voile'); else relief(a, y + 0.92, w / 2 - 0.13, h - 1.08); }
  if (panneaux === 'moderne') { for (let p = y + 0.2; p < y + h - 0.1; p += 0.26) { g.fillStyle = 'rgba(255,255,255,.14)'; boite(g, x + 0.04, p, w - 0.08, 0.008); m.fillStyle = mes(-CREUX - 0.02, 0, 1); boite(m, x + 0.04, p, w - 0.08, 0.012); } vitre(x + w * 0.64, y + 0.25, 0.14, h - 0.5, ''); pose(x + 0.1, y + 0.6, 0.035, 1.1, '#c9ced2', -CREUX + 0.05, 1); }
  if (panneaux === 'ovale') { relief(x + 0.14, y + 0.16, w - 0.28, 0.6); vitre(x + 0.22, y + 0.95, w - 0.44, h - 1.15, 'voile'); }
  g.fillStyle = '#cfc6a8'; g.beginPath(); g.arc(X(x + w - 0.08), Y(y + 1.0), 4.5, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.4)'; boite(g, x + w * 0.32, y + 0.84, w * 0.36, 0.035);
  pose(x - 0.2, 0, w + 0.4, Math.max(0.06, y), '#8d9396', 0.12); degrade(x - 0.2, y - 0.015, w + 0.4, 0.015, 'rgba(255,255,255,.5)', 'rgba(255,255,255,.1)');
  pose(x + w + 0.24, 1.5, 0.12, 0.17, '#1f3f7a', 0.01); g.fillStyle = '#fff'; g.font = '700 15px Arial'; g.textAlign = 'center'; g.fillText(String(Math.floor(al(2, 98))), X(x + w + 0.3), Y(1.54)); // plaque de numéro émaillée
}
function garage(x, w, h, c, bois) {
  linteau(x, h, w, 'pierre'); creuse(x, 0, w, h); pose(x, 0.02, w, h - 0.02, c, -CREUX, 1);
  if (bois) for (let p = x; p < x + w; p += 0.12) { g.fillStyle = `rgba(0,0,0,${al(0.04, 0.2)})`; boite(g, p, 0.02, 0.11, h); g.fillStyle = 'rgba(0,0,0,.5)'; boite(g, p + 0.11, 0.02, 0.01, h); }
  for (let k = 0; k < 4; k++) { const y = 0.02 + (k * (h - 0.02)) / 4, q = (h - 0.02) / 4; g.fillStyle = 'rgba(0,0,0,.36)'; boite(g, x, y, w, 0.012); m.fillStyle = mes(-CREUX - 0.03, 0, 1); boite(m, x, y, w, 0.018); if (!bois) for (let p = y + 0.12; p < y + q - 0.05; p += 0.14) { g.fillStyle = 'rgba(0,0,0,.09)'; boite(g, x, p, w, 0.02); m.fillStyle = mes(-CREUX - 0.012, 0, 1); boite(m, x, p, w, 0.02); } }
  degrade(x, h - 0.16, w, 0.16, 'rgba(0,0,0,.42)', 'rgba(0,0,0,0)'); pose(x + w / 2 - 0.09, 0.62, 0.18, 0.035, '#5c6165');
}

const COMMERCES = [['#1f4a55', '#f1ede2', '#2b3236'], ['#7a2632', '#f4e9dc', '#4a3226'], ['#22313f', '#ffffff', '#d9d6cd'], ['#5d6b3a', '#f6f1e0', '#39404a']];
function vitrine(k) {
  const [ens, let_, cad] = COMMERCES[k]; pose(0, 0, L, 2.9, cad, 0.02); pose(0, 2.32, L, 0.46, ens, 0.08); degrade(0, 2.32, L, 0.03, 'rgba(0,0,0,.5)', 'rgba(0,0,0,.15)'); degrade(0, 2.75, L, 0.03, 'rgba(255,255,255,.35)', 'rgba(255,255,255,.08)');
  g.fillStyle = let_; let x = 0.75; for (let i = 0; i < 9; i++) { const w = al(0.07, 0.14); if (i !== 4) boite(g, x, 2.46, w, al(0.13, 0.19)); x += w + 0.045; } // lettrage illisible, volontairement
  creuse(0.08, 0.4, L - 0.16, 1.86); vitre(0.12, 0.44, 1.62, 1.78, ''); vitre(1.94, 0.1, 0.78, 2.12, ''); pose(1.8, 0.06, 0.1, 2.2, cad, -CREUX + 0.03, 1); pose(2.0, 1.0, 0.03, 0.4, '#c9ced2', -CREUX + 0.04, 1);
  // étalage : rayons, articles, luminaires
  for (let r = 0; r < 3; r++) { const y = 0.46 + r * 0.46; g.fillStyle = 'rgba(190,176,150,.55)'; boite(g, 0.16, y, 1.54, 0.025); for (let p = 0.2; p < 1.62; p += al(0.09, 0.19)) { g.fillStyle = `hsla(${[20, 200, 90, 340][k] + al(-50, 50)},${al(18, 48)}%,${al(38, 70)}%,.85)`; boite(g, p, y + 0.025, al(0.06, 0.13), al(0.1, 0.34)); } }
  for (const p of [0.5, 0.95, 1.4, 2.3]) { g.fillStyle = 'rgba(255,240,205,.9)'; g.beginPath(); g.arc(X(p), Y(2.08), 4, 0, 7); g.fill(); } g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(X(0.12), Y(0.9)); g.lineTo(X(1.2), Y(2.2)); g.lineTo(X(1.6), Y(2.2)); g.lineTo(X(0.12), Y(0.5)); g.fill();
}

const D = {
  pvc: () => fenetre(0.8, 0.86, 1.3, 1.52, { lint: 'briques' }), pvc2: () => fenetre(0.8, 0.86, 1.3, 1.52, { lint: 'briques', dedans: 'voile', ferme: 0.45 }),
  double: () => { for (const x of [0.42, 1.7]) fenetre(x, 0.72, 0.78, 1.8, { imposte: 0.24, dedans: 'cotes', vantaux: 1 }); }, double2: () => { fenetre(0.42, 0.72, 0.78, 1.8, { imposte: 0.24, dedans: 'voile', vantaux: 1 }); fenetre(1.7, 0.72, 0.78, 1.8, { imposte: 0.24, dedans: 'voile', vantaux: 1, ferme: 0.3 }); },
  alu: () => fenetre(0.68, 0.84, 1.54, 1.42, { c: ALU, imposte: 0, lint: '', bas: '#6d7479', dedans: 'store' }), alu2: () => fenetre(0.68, 0.84, 1.54, 1.42, { c: ALU, imposte: 0, lint: '', bas: '#6d7479', dedans: 'cotes' }),
  balcon: () => { fenetre(0.88, 0.16, 1.14, 2.3, { imposte: 0.2, dedans: 'cotes' }); garde(); }, balcon2: () => { fenetre(0.88, 0.16, 1.14, 2.3, { imposte: 0.2, dedans: 'voile' }); garde(); },
  boisF: () => fenetre(0.62, 0.84, 1.66, 1.42, { c: BRUN, imposte: 0, lint: 'briques', dedans: 'demi', vantaux: 3 }), boisF2: () => fenetre(0.62, 0.84, 1.66, 1.42, { c: BRUN, imposte: 0, lint: 'briques', dedans: 'cotes', vantaux: 3, ferme: 0.6 }),
  rezLarge: () => { fenetre(0.5, 0.88, 1.9, 1.52, { imposte: 0.24, dedans: 'demi plante', vantaux: 2 }); plinthe(); }, rezLarge2: () => { fenetre(0.5, 0.88, 1.9, 1.52, { imposte: 0.24, dedans: 'voile', ferme: 0.96 }); plinthe(); },
  rezDouble: () => { for (const x of [0.38, 1.68]) fenetre(x, 0.82, 0.84, 1.72, { imposte: 0.24, dedans: 'demi', vantaux: 1 }); plinthe(0.5); soupirail(); }, rezDouble2: () => { for (const x of [0.38, 1.68]) fenetre(x, 0.82, 0.84, 1.72, { imposte: 0.24, dedans: 'voile plante', vantaux: 1 }); plinthe(0.5); soupirail(); },
  rezAlu: () => { fenetre(0.46, 0.82, 1.98, 1.48, { c: ALU, imposte: 0, lint: '', bas: '#6d7479', dedans: 'cotes plante' }); plinthe(0.24, '#60676c'); }, rezAlu2: () => { fenetre(0.46, 0.82, 1.98, 1.48, { c: ALU, imposte: 0, lint: '', bas: '#6d7479', dedans: 'store' }); plinthe(0.24, '#60676c'); },
  porteBois: () => { plinthe(0.45); porte(0.92, 0.18, 1.02, 2.05, '#4b2f20'); }, porteModerne: () => { plinthe(0.24, '#60676c'); porte(0.9, 0.12, 1.04, 2.2, ALU, { imposte: 0, panneaux: 'moderne', cadreC: null }); }, portePvc: () => { plinthe(0.42); porte(0.92, 0.16, 1.0, 2.05, BLANC, { panneaux: 'ovale', imposte: 0.34 }); },
  garageBlanc: () => { plinthe(0.24); garage(0.2, 2.5, 2.2, '#e6e7e4'); }, garageBois: () => { plinthe(0.3); garage(0.2, 2.5, 2.2, '#6a4a32', true); },
  vitrine0: () => vitrine(0), vitrine1: () => vitrine(1), vitrine2: () => vitrine(2), vitrine3: () => vitrine(3),
  bureau: () => bureau(''), bureau2: () => bureau('store'),
  bureauRez: () => { creuse(0, 0.06, L, 2.62); for (const x of [0.03, 1.0, 1.96]) vantail(x, 0.08, 0.92, 2.56, ALU, '', 0.05); pose(0, 2.68, L, 0.24, '#5d646a', 0.06); },
  loggia: () => { creuse(0.3, 0.12, 2.3, 2.4); for (const x of [0.34, 1.46]) vantail(x, 0.12, 1.1, 2.36, ALU, 'cotes', 0.06); pose(0.18, 0, 2.54, 0.12, '#b9bbb8', 0.2); degrade(0.18, 0, 2.54, 0.03, 'rgba(0,0,0,0)', 'rgba(0,0,0,.4)'); g.fillStyle = 'rgba(176,198,204,.34)'; boite(g, 0.2, 0.12, 2.5, 0.95); pose(0.18, 1.05, 2.54, 0.045, '#8b9094', 0.2); for (const x of [0.18, 1.43, 2.68]) pose(x, 0.12, 0.035, 0.94, '#8b9094', 0.2); },
  quai: () => { creuse(0.2, 0, 2.5, 2.75); pose(0.2, 0, 2.5, 2.75, '#c9ced1', -CREUX, 1); for (let y = 0.1; y < 2.7; y += 0.44) { g.fillStyle = 'rgba(0,0,0,.26)'; boite(g, 0.2, y, 2.5, 0.014); m.fillStyle = mes(-CREUX - 0.03, 0, 1); boite(m, 0.2, y, 2.5, 0.02); } vitre(0.5, 1.5, 1.9, 0.26, ''); pose(0.1, 0, 0.1, 0.9, '#d9b53a', 0.06); pose(2.7, 0, 0.1, 0.9, '#d9b53a', 0.06); },
  bandeHaute: () => { creuse(0.06, 1.72, 2.78, 0.82); for (const x of [0.08, 1.46]) vantail(x, 1.74, 1.36, 0.78, '#8e969c', '', 0.05); },
  velux: () => { pose(0.3, 0.2, 2.3, 2.55, '#33373b', 0.05); vitre(0.6, 0.55, 1.7, 1.85, 'store'); },
};
function garde() { pose(0.72, 0.18, 1.46, 0.035, '#1d2023', 0.14); pose(0.72, 1.08, 1.46, 0.045, '#1d2023', 0.16); for (let x = 0.74; x < 2.16; x += 0.105) { g.fillStyle = '#1d2023'; boite(g, x, 0.2, 0.017, 0.9); } }
function soupirail() { pose(1.2, 0.1, 0.5, 0.24, '#23272a', -0.05); for (let x = 1.24; x < 1.68; x += 0.07) { g.fillStyle = '#6a7176'; boite(g, x, 0.1, 0.018, 0.24); } }
function bureau(dedans) { creuse(0, 0.86, L, 1.86); for (const x of [0.02, 0.98, 1.94]) vantail(x, 0.88, 0.94, 1.82, '#4b5258', dedans, 0.035); pose(0, 0.78, L, 0.08, '#9aa0a4', 0.05); degrade(0, 0.62, L, 0.16, 'rgba(0,0,0,.3)', 'rgba(0,0,0,0)'); }

// Dessine l'ouverture n dans les deux toiles de 512 pixels
export function dessine(nom, gc, gm) {
  g = gc; m = gm; graine = 31 + OUV[nom] * 7919; g.clearRect(0, 0, T, T); m.fillStyle = mes(0); m.fillRect(0, 0, T, T); if (D[nom]) D[nom]();
}
export const NOMS_OUV = Object.keys(D);
