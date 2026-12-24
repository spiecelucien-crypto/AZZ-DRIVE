// Chiffrement des positions (AES-GCM). Un secret donne le sujet à écouter sur le relais et la clé de lecture :
// sans le secret, un relais ou un curieux ne voit ni qui roule, ni où.
const enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const deb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const nouveauSecret = () => b64(crypto.getRandomValues(new Uint8Array(16)));
export const estSecret = (s) => /^[\w-]{22}$/.test(s || '');
export const hache = async (...morceaux) => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(morceaux.flatMap((m) => [...(typeof m === 'string' ? enc.encode(m) : m)]))));
export const hex = (u, n) => [...u.slice(0, n)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const cleAES = (octets) => crypto.subtle.importKey('raw', octets, 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function ferme(cle, o) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return b64(new Uint8Array([...iv, ...new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, enc.encode(JSON.stringify(o))))]));
}
export async function ouvre(cle, x) {
  try { const b = deb64(x); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, cle, b.slice(12)))); } catch { return null; }
}
const canaux = new Map();
export async function canal(secret) {
  if (!canaux.has(secret)) { const s = deb64(secret); canaux.set(secret, { sujet: hex(await hache('azz-sujet', s), 12), cle: await cleAES(await hache('azz-cle', s)) }); }
  return canaux.get(secret);
}
