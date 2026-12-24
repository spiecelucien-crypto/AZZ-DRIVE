// « Ma voix » : les phrases du guidage enregistrées par l'utilisateur ou un proche.
// Les sons restent sur l'appareil (IndexedDB), rien n'est envoyé.
const BASE = 'azzdrive-voix', TABLE = 'extraits';
let base = null;
function ouvre() {
  base ||= new Promise((res, rej) => { const r = indexedDB.open(BASE, 1); r.onupgradeneeded = () => r.result.createObjectStore(TABLE); r.onsuccess = () => res(r.result); r.onerror = () => { base = null; rej(r.error); }; });
  return base;
}
async function table(mode, f) {
  const db = await ouvre();
  return new Promise((res, rej) => { const t = db.transaction(TABLE, mode), q = f(t.objectStore(TABLE)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); });
}
const bornes = (id) => IDBKeyRange.bound(id + '/', id + '/\uffff');
export const garde = (id, cle, blob) => table('readwrite', (s) => s.put(blob, `${id}/${cle}`));
export const effaceVoix = (id) => table('readwrite', (s) => s.delete(bornes(id)));
export async function lisVoix(id) {
  const cles = await table('readonly', (s) => s.getAllKeys(bornes(id))), v = await table('readonly', (s) => s.getAll(bornes(id)));
  return Object.fromEntries(cles.map((k, i) => [k.slice(id.length + 1), v[i]]));
}

export const micro = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && window.indexedDB);

// Enregistre une phrase : commence à parler, s'arrête seul après un silence ou cinq secondes
export class Enregistreur {
  async ouvre() {
    this.flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const A = window.AudioContext || window.webkitAudioContext; this.ctx = new A(); await this.ctx.resume().catch(() => {});
    this.an = this.ctx.createAnalyser(); this.an.fftSize = 1024; this.ctx.createMediaStreamSource(this.flux).connect(this.an); this.buf = new Float32Array(1024);
  }
  niveau() { this.an.getFloatTimeDomainData(this.buf); let s = 0; for (const x of this.buf) s += x * x; return Math.sqrt(s / this.buf.length); }
  prends(surNiveau) {
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const r = (this.r = new MediaRecorder(this.flux, type ? { mimeType: type } : {})), m = [];
    return new Promise((res) => {
      let parle = false, silence = 0; const t0 = performance.now();
      r.ondataavailable = (e) => e.data.size && m.push(e.data);
      r.onstop = () => { clearInterval(h); surNiveau && surNiveau(0); res(parle ? new Blob(m, { type: r.mimeType }) : null); };
      const h = setInterval(() => {
        const n = this.niveau(), t = performance.now() - t0; surNiveau && surNiveau(Math.min(1, n * 6));
        if (n > 0.018) { parle = true; silence = 0; } else if (parle) silence += 50;
        if (r.state === 'recording' && ((parle && silence > 650) || t > 5000)) r.stop();
      }, 50);
      r.start();
    });
  }
  ferme() { try { if (this.r && this.r.state === 'recording') this.r.stop(); } catch { /* déjà arrêté */ } this.flux && this.flux.getTracks().forEach((t) => t.stop()); this.ctx && this.ctx.close().catch(() => {}); }
}
