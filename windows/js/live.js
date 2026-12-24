// Temps réel sans compte : relais MQTT publics par WebSocket sécurisé.
// On se branche sur deux relais à la fois : deux personnes se retrouvent même si l'un des deux est en panne.

// 340 Ko : chargés à la première connexion, pas à l'ouverture de l'application.
let biblio = null;
const mqtt = () => (biblio ||= import('../vendor/mqtt.esm.js').then((m) => (m.connect ? m : m.default)).catch((e) => { biblio = null; throw e; }));
// Essais sur l'ordinateur de développement : ?relais=ws://127.0.0.1:9001
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('relais');
export const BROKERS = LOCAL ? LOCAL.split(',') : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const SECOURS = 'wss://test.mosquitto.org:8081/mqtt';
export const ROOT = 'azzdrive/v1';

class Live {
  constructor() {
    this.clients = new Map(); // adresse -> client
    this.enCours = new Set(); // adresses dont la connexion se prépare
    this.handlers = new Map(); // filtre -> Set(fn)
    this.vus = new Map(); // messages déjà reçus par l'autre relais
    this.status = 'off';
    this.statusListeners = new Set();
  }
  onStatus(f) { this.statusListeners.add(f); f(this.status); return () => this.statusListeners.delete(f); }
  setStatus(s) { if (s === this.status) return; this.status = s; this.statusListeners.forEach((f) => f(s)); }
  get ouverts() { return [...this.clients.values()].filter((c) => c.connected); }
  get url() { for (const [u, c] of this.clients) if (c.connected) return u; return null; }

  async ouvre(url) {
    if (this.clients.has(url) || this.enCours.has(url)) return;
    this.enCours.add(url);
    const lib = await mqtt().catch(() => null);
    this.enCours.delete(url);
    if (!lib) return; // hors ligne : connect() dira « indisponible »
    const c = lib.connect(url, { clientId: 'azz_' + Math.random().toString(36).slice(2, 12), connectTimeout: 8000, reconnectPeriod: 4000, keepalive: 30, clean: true });
    this.clients.set(url, c);
    c.on('connect', () => { for (const f of this.handlers.keys()) c.subscribe(f, { qos: 0 }); this.setStatus('connecté'); this.reveille && this.reveille(c); });
    c.on('message', (topic, payload) => this.dispatch(topic, payload));
    c.on('close', () => { if (!this.ouverts.length && this.status === 'connecté') this.setStatus('reconnexion'); });
    c.on('error', () => {});
  }

  connect() {
    const ok = this.ouverts[0];
    if (ok) return Promise.resolve(ok);
    if (this.attente) return this.attente;
    this.attente = new Promise((res, rej) => {
      const fin = (f, v) => { clearTimeout(t1); clearTimeout(t2); this.attente = null; this.reveille = null; f(v); };
      this.reveille = (c) => fin(res, c);
      const t1 = setTimeout(() => LOCAL || this.ouvre(SECOURS), 6000);
      const t2 = setTimeout(() => { this.setStatus('indisponible'); fin(rej, new Error('Aucun relais temps réel joignable')); }, 14000);
      BROKERS.forEach((u) => this.ouvre(u));
      const c = this.ouverts[0]; if (c) this.reveille(c);
    });
    return this.attente;
  }

  dispatch(topic, payload) {
    const txt = payload.toString(), now = Date.now(), cle = topic + '\n' + txt;
    if (now - (this.vus.get(cle) || 0) < 5000) return;
    this.vus.set(cle, now);
    if (this.vus.size > 400) for (const [k, t] of this.vus) if (now - t > 5000) this.vus.delete(k);
    let data = null;
    if (txt) { try { data = JSON.parse(txt); } catch { return; } }
    for (const [filter, set] of this.handlers) if (match(filter, topic)) set.forEach((fn) => fn(topic, data));
  }

  async subscribe(filter, fn) {
    if (!this.handlers.has(filter)) this.handlers.set(filter, new Set());
    this.handlers.get(filter).add(fn);
    for (const c of this.ouverts) c.subscribe(filter, { qos: 0 });
    this.connect().catch(() => {});
    return () => {
      const s = this.handlers.get(filter);
      if (!s) return;
      s.delete(fn);
      if (!s.size) { this.handlers.delete(filter); for (const c of this.ouverts) c.unsubscribe(filter); }
    };
  }

  async publish(topic, data, { retain = false } = {}) {
    await this.connect();
    const m = data == null ? '' : JSON.stringify(data);
    for (const c of this.ouverts) c.publish(topic, m, { qos: 0, retain });
  }
}

function match(filter, topic) {
  const f = filter.split('/'), t = topic.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (f[i] === '+') { if (t[i] == null) return false; continue; }
    if (f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

export const live = new Live();
