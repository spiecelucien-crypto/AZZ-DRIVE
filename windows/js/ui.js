// Petits outils d'interface partagés par les écrans : messages, feuilles, copie, réglages.
import { icon } from './icons.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer;
export function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

let sheetClose = null;
export function openSheet(title, body, onMount, onClose) {
  closeSheet(true);
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.id = 'sheet';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sh-grab"></div><div class="sh-head"><h3>${esc(title)}</h3><button class="sh-close" aria-label="Fermer">${icon('x', 20)}</button></div><div class="sh-body">${body}</div></div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));
  wrap.addEventListener('click', (e) => { if (e.target === wrap) closeSheet(); });
  $('.sh-close', wrap).onclick = () => closeSheet();
  sheetClose = onClose || null;
  onMount && onMount(wrap);
}
export function closeSheet(immediate) {
  const w = $('#sheet');
  if (!w) return;
  const cb = sheetClose; sheetClose = null;
  w.id = '';
  w.classList.remove('show');
  setTimeout(() => w.remove(), immediate ? 0 : 220);
  cb && cb();
}

export function copy(text, msg) {
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(msg)).catch(() => {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); toast(msg); } catch { toast('Copie impossible'); }
    t.remove();
  });
}

export function seg(id, options, value) {
  return `<div class="seg" id="${id}">${options.map(([v, l, ic]) => `<button data-v="${v}" class="${String(v) === String(value) ? 'on' : ''}">${ic ? icon(ic, 16) : ''}${l}</button>`).join('')}</div>`;
}
export function sw(id, on, title, sub) {
  return `<button class="row" id="${id}"><span class="rl"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</span><span class="switch ${on ? 'on' : ''}"></span></button>`;
}
export function bindSeg(el, id, f) {
  $$(`#${id} button`, el).forEach((b) => b.onclick = () => { $$(`#${id} button`, el).forEach((x) => x.classList.toggle('on', x === b)); f(b.dataset.v); });
}

const AV_COLORS = ['#e07a5f', '#7b8cde', '#3fb6a8', '#d4a72c', '#c86bbf', '#5aa0e0'];
export function avatar(v) {
  const n = (v.name || '?').trim();
  const ini = n.split(/\s+/).map((x) => x[0]).filter((x) => /[\p{L}\d]/u.test(x)).join('').slice(0, 2).toUpperCase();
  let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="av" style="background:${v.couleur || AV_COLORS[h % AV_COLORS.length]}" title="${esc(n)}">${esc(ini)}</span>`;
}
