// Canal secret entre un conducteur et la personne à prévenir. Lu par l'appli, la page proche.html et son service worker (d'où l'absence d'import).
// Le relais ne reçoit que l'empreinte du canal et des messages chiffrés avec lui : il ne peut ni les lire, ni retrouver le canal.
(() => {
  const T = new TextEncoder();
  const b64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const oct = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const sha = (t) => crypto.subtle.digest('SHA-256', T.encode(t));
  const empreinte = async (canal) => [...new Uint8Array(await sha('azz-canal|' + canal))].slice(0, 20).map((x) => x.toString(16).padStart(2, '0')).join('');
  const cle = async (canal) => crypto.subtle.importKey('raw', await sha('azz-cle|' + canal), 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function scelle(canal, o) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cle(canal), T.encode(JSON.stringify(o)))), r = new Uint8Array(12 + c.length); r.set(iv); r.set(c, 12); return b64(r); }
  async function ouvre(canal, t) { const r = oct(t); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.slice(0, 12) }, await cle(canal), r.slice(12)))); }
  // Sur le téléphone du proche : les canaux reliés et les derniers messages, dans la mémoire du navigateur
  const base = () => new Promise((ok, non) => { const d = indexedDB.open('azz-proche', 1); d.onupgradeneeded = () => { d.result.createObjectStore('canaux', { keyPath: 'id' }); d.result.createObjectStore('messages', { keyPath: 'n', autoIncrement: true }); }; d.onsuccess = () => ok(d.result); d.onerror = () => non(d.error); });
  async function range(magasin, mode, f) { const b = await base(); try { return await new Promise((ok, non) => { const t = b.transaction(magasin, mode), q = f(t.objectStore(magasin)); t.oncomplete = () => ok(q && q.result); t.onerror = () => non(t.error); }); } finally { b.close(); } }
  const canaux = () => range('canaux', 'readonly', (m) => m.getAll()), garde = (c) => range('canaux', 'readwrite', (m) => m.put(c)), oublie = (id) => range('canaux', 'readwrite', (m) => m.delete(id));
  const messages = async () => (await range('messages', 'readonly', (m) => m.getAll())).reverse();
  async function note(x) { await range('messages', 'readwrite', (m) => m.add(x)); const l = await messages(); if (l.length > 30) await range('messages', 'readwrite', (m) => { for (const y of l.slice(30)) m.delete(y.n); }); }
  self.AZZ_CANAL = { empreinte, scelle, ouvre, canaux, garde, oublie, messages, note, oct };
})();
