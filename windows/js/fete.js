// Confettis de l'arrivée : trois secondes, puis plus rien ne tourne
const TONS = ['#ffc91f', '#ff5b4a', '#10b981', '#2f5bff', '#7c5cff', '#18a8f5'];
export function fete(hote = document.body) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'), W = innerWidth, H = innerHeight, r = Math.min(2, devicePixelRatio || 1); c.className = 'fete'; c.width = W * r; c.height = H * r; hote.appendChild(c);
  const g = c.getContext('2d'); g.scale(r, r);
  const P = Array.from({ length: 130 }, (_, i) => { const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.5, v = 480 + Math.random() * 620, s = i % 2 ? 1 : -1; return { x: W / 2 + s * W * 0.36, y: H * 0.86, vx: Math.cos(a) * v * 0.7 - s * 130, vy: Math.sin(a) * v, l: 7 + Math.random() * 7, h: 5 + Math.random() * 4, t: Math.random() * 6, w: 4 + Math.random() * 8, c: TONS[i % TONS.length], rond: i % 5 === 0 }; });
  let avant = performance.now(); const debut = avant;
  (function image(n) {
    const dt = Math.min(0.05, (n - avant) / 1000), age = (n - debut) / 1000; avant = n; g.clearRect(0, 0, W, H); if (age > 3.4 || !c.isConnected) { c.remove(); return; }
    g.globalAlpha = Math.min(1, Math.max(0, (3.4 - age) / 0.6));
    for (const p of P) { p.vy += 900 * dt; p.vx *= 1 - 1.1 * dt; if (p.vy > 170) p.vy += (170 - p.vy) * 4 * dt; p.x += (p.vx + Math.sin(p.t * 1.7) * 40) * dt; p.y += p.vy * dt; p.t += p.w * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.t * 0.6); g.scale(1, Math.cos(p.t)); g.fillStyle = p.c; if (p.rond) { g.beginPath(); g.arc(0, 0, p.l / 2, 0, 7); g.fill(); } else g.fillRect(-p.l / 2, -p.h / 2, p.l, p.h); g.restore(); }
    requestAnimationFrame(image);
  })(avant);
}
