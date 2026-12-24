// Passage en tunnel sur un trajet : un tube éclairé qui suit la rue, et un portail en béton à l'entrée.
import * as THREE from 'three';

const PAS = 2.5, H = 4.7;
let tx = null;
function texture() { // bas de l'image : mur carrelé ; haut : plafond et ses néons. Un motif couvre dix mètres.
  if (tx) return tx;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#50545a'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#33363b'; g.fillRect(0, 0, 512, 128); // plafond
  for (const x of [128, 384]) { const d = g.createRadialGradient(x, 64, 4, x, 64, 110); d.addColorStop(0, 'rgba(255,226,170,.85)'); d.addColorStop(1, 'rgba(255,210,140,0)'); g.fillStyle = d; g.fillRect(x - 120, 0, 240, 128); g.fillStyle = '#fff4dc'; g.fillRect(x - 46, 57, 92, 14); }
  const m = g.createLinearGradient(0, 128, 0, 256); m.addColorStop(0, '#6f7277'); m.addColorStop(0.35, '#a7a69f'); m.addColorStop(0.9, '#8c8a83'); m.addColorStop(1, '#55534f'); g.fillStyle = m; g.fillRect(0, 128, 512, 128);
  g.strokeStyle = 'rgba(40,40,42,.28)'; g.lineWidth = 1; for (let x = 0; x < 512; x += 32) { g.beginPath(); g.moveTo(x, 160); g.lineTo(x, 256); g.stroke(); } for (let y = 160; y < 256; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  for (const x of [128, 384]) { const d = g.createRadialGradient(x, 136, 6, x, 150, 130); d.addColorStop(0, 'rgba(255,222,160,.55)'); d.addColorStop(1, 'rgba(255,210,140,0)'); g.fillStyle = d; g.fillRect(x - 128, 128, 256, 128); }
  g.fillStyle = '#c9a227'; g.fillRect(0, 226, 512, 5);
  tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = THREE.RepeatWrapping; tx.anisotropy = 4; return tx;
}

// ch : Chemin ; de, a : distances d'entrée et de sortie ; seg : tronçon de rue au milieu (demi-largeur, places)
export function construitTunnel(ch, de, a, seg, horizon) {
  const G = new THREE.Group(), w = seg.w + 0.8, i0 = Math.floor((de - 16) / PAS), i1 = Math.ceil((a + 3) / PAS), n = i1 - i0 + 1;
  const pt = (i) => { let x = 0, z = 0, ux = 0, uz = 0; for (let k = -2; k <= 2; k++) { const b = ch.base(Math.max(0, Math.min(ch.n - 1, i + k))); x += b[0]; z += b[1]; ux += b[2]; uz += b[3]; } const L = Math.hypot(ux, uz) || 1; return [x / 5, z / 5, ux / L, uz / L]; };
  const P = []; for (let i = i0; i <= i1; i++) P.push(pt(i));
  const bande = (f, v0, v1, mat, ordre, lampe) => { // f(p) : les deux bords de la bande
    const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), ix = []; for (let i = 0; i < n; i++) { const [q, r] = f(P[i]); pos.set([...q, ...r], i * 6); uv.set([(i * PAS) / 10, v0, (i * PAS) / 10, v1], i * 4); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; if (ordre) m.renderOrder = ordre; if (lampe) m.receiveShadow = false; G.add(m);
  };
  const mur = new THREE.MeshBasicMaterial({ map: texture(), side: THREE.DoubleSide, fog: false }), route = new THREE.MeshBasicMaterial({ color: 0x3d4045, side: THREE.DoubleSide, fog: false, depthWrite: false }), blanc = new THREE.MeshBasicMaterial({ color: 0xb9b7ae, side: THREE.DoubleSide, fog: false, depthWrite: false });
  const cote = (p, o, y) => [p[0] - p[3] * o, y, p[1] + p[2] * o];
  bande((p) => [cote(p, -w, 0), cote(p, w, 0)], 0, 1, route, -19); bande((p) => [cote(p, -w, 0), cote(p, -w, H)], 0.01, 0.49, mur); bande((p) => [cote(p, w, 0), cote(p, w, H)], 0.01, 0.49, mur); bande((p) => [cote(p, -w, H), cote(p, w, H)], 0.51, 0.99, mur);
  for (const o of [-seg.w + 0.25, seg.w - 0.25]) bande((p) => [cote(p, o - 0.07, 0), cote(p, o + 0.07, 0)], 0, 1, blanc, -17);
  const ecart = seg.dec - seg.gau, nb = seg.un ? Math.round(ecart / 3.3) + 1 : 1, traits = seg.un ? Array.from({ length: nb - 1 }, (_, i) => seg.gau + ((i + 0.5) * ecart) / (nb - 1)) : [0];
  for (const o of traits) { const pos = [], ix = []; for (let i = 1; i < n - 1; i += 4) { const q = pos.length / 3; pos.push(...cote(P[i], o - 0.08, 0), ...cote(P[i], o + 0.08, 0), ...cote(P[i + 1], o - 0.08, 0), ...cote(P[i + 1], o + 0.08, 0)); ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, blanc); m.renderOrder = -17; m.frustumCulled = false; G.add(m); }
  // Le jour au bout
  const panneau = (p, sens, mat, l, h, y = h / 2) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), mat); m.position.set(p[0], y, p[1]); m.rotation.y = Math.atan2(-p[2] * sens, -p[3] * sens); return m; };
  G.add(panneau(P[n - 1], 1, new THREE.MeshBasicMaterial({ color: horizon, side: THREE.DoubleSide, fog: false }), w * 2, H)); G.visible = false;
  // Portail vu de la rue
  const E = new THREE.Group(), e = pt(Math.round(de / PAS)), beton = new THREE.MeshStandardMaterial({ color: 0x8f8d87, roughness: 0.95 }), noir = new THREE.MeshBasicMaterial({ color: 0x14161a, fog: false });
  const bloc = (o, y, l, h) => { const m = new THREE.Mesh(new THREE.BoxGeometry(l, h, 1.4), beton); const q = cote(e, o, y); m.position.set(...q); m.rotation.y = Math.atan2(-e[2], -e[3]); m.castShadow = true; E.add(m); };
  E.add(panneau(e, 1, noir, w * 2, H)); bloc(-w - 0.5, H / 2 + 0.3, 1, H + 0.6); bloc(w + 0.5, H / 2 + 0.3, 1, H + 0.6); bloc(0, H + 0.6, w * 2 + 2, 1.2);
  return { G, E, jette() { for (const g of [G, E]) g.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); } }); } };
}
