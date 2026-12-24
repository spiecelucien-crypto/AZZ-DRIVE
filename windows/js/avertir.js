// Prévenir quelqu'un du départ et de l'arrivée, sans rien toucher.
// Une page web ne peut pas envoyer un SMS toute seule : le message part en notification, par notre relais (dossier relais/).
// La personne prévenue relie son téléphone une fois, avec proche.html. Le relais ne peut pas lire les messages (js/canal.js).
import './canal.js';
import { RELAIS_AVIS } from './config.js';
import { ESSAI } from './plan.js';
import { store } from './store.js';
import { appBase } from './share.js';
import { dist, fmtClock, uid } from './geo.js';

const FILE = 'azzdrive.avis';
const lisFile = () => { try { return JSON.parse(localStorage.getItem(FILE) || '[]'); } catch { return []; } };
const gardeFile = (l) => { try { localStorage.setItem(FILE, JSON.stringify(l)); } catch { /* mémoire pleine */ } };
const b64txt = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

class Avertir {
  constructor() {
    this.ecoutes = new Set(); this.repos(); addEventListener('online', () => this.vide());
    // À l'arrêt, certains téléphones n'envoient plus de position : on compte quand même les minutes
    setInterval(() => { const u = this.vu; if (u && this.etat === 'route' && Date.now() - u.n > 15000 && u.fix.speed < 3) this.suis({ ...u.fix, speed: 0 }, u.infos); }, 20000);
  }
  sur(f) { this.ecoutes.add(f); }
  dit(e) { this.ecoutes.forEach((f) => f(e)); }
  repos() { this.etat = 'repos'; this.vite = 0; this.arretDepuis = 0; }

  get contacts() { return store.get('contacts') || []; }
  get pret() { return !!RELAIS_AVIS && !ESSAI; } // l'essai de Mons ne roule pas pour de vrai : rien à annoncer
  get actifs() { return !this.pret ? [] : this.contacts.filter((c) => c.canal && c.auto !== false); }
  nouveau(nom, tel = '') { const c = { id: uid(8), name: nom, phone: tel, canal: 'azz-' + uid(20), auto: true }; store.set('contacts', [...this.contacts, c]); return c; }
  // Les proches enregistrés avec l'ancienne version reçoivent aussi un canal
  complete() { if (this.contacts.some((c) => !c.canal)) store.set('contacts', this.contacts.map((c) => (c.canal ? c : { id: uid(8), ...c, canal: 'azz-' + uid(20), auto: false }))); }
  change(id, v) { store.set('contacts', this.contacts.map((c) => (c.id === id ? { ...c, ...v } : c))); }
  retire(id) { store.set('contacts', this.contacts.filter((c) => c.id !== id)); }
  invitation(c) { return `${appBase()}proche.html#${c.canal}.${b64txt(store.get('name') || 'Un proche')}`; }

  // Rend true (remis), false (téléphone pas encore relié, ou refus) ou null (pas de réseau : le message reste en attente)
  async envoie(c, { titre, texte, lien }) {
    const { empreinte, scelle } = self.AZZ_CANAL, x = { id: await empreinte(c.canal), m: await scelle(c.canal, { titre, texte, lien, t: Date.now() }), t: Date.now() };
    const r = await this.poste(x); if (r !== null) return r;
    gardeFile([...lisFile(), x].slice(-30)); clearTimeout(this.relance); this.relance = setTimeout(() => this.vide(), 30000); return null;
  }
  async poste(x) {
    try {
      const r = await fetch(`${RELAIS_AVIS}/c/${x.id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ m: x.m }) });
      if (r.ok) { const d = await r.json(); return d.recus > 0 ? true : d.relies ? null : false; }
      return r.status >= 500 || r.status === 429 ? null : false;
    } catch { return null; }
  }
  // Messages restés en attente : ils portent leur heure, on les abandonne après deux heures
  async vide() {
    if (!this.pret) return;
    const l = lisFile().filter((x) => x.id && Date.now() - x.t < 72e5), reste = []; gardeFile([]);
    for (const x of l) if (await this.poste(x) === null) reste.push(x);
    if (reste.length) { gardeFile([...reste, ...lisFile()]); clearTimeout(this.relance); this.relance = setTimeout(() => this.vide(), 60000); }
  }
  async tous(message) {
    const l = this.actifs; if (!l.length) return;
    const r = await Promise.all(l.map((c) => this.envoie(c, message)));
    const ok = l.filter((_, i) => r[i]).map((c) => c.name), attente = l.filter((_, i) => r[i] === null).map((c) => c.name), absents = l.filter((_, i) => r[i] === false).map((c) => c.name);
    this.dit({ type: message.fin ? 'arrivee' : 'depart', ok, attente, absents });
  }
  essai(c) { const n = store.get('name') || 'Un proche'; return this.envoie(c, { titre: 'AZZ DRIVE', texte: `Essai réussi. Ce téléphone sonnera quand ${n} prend la route, puis à l'arrivée.` }); }

  // Départ : la voiture roule vraiment. Arrivée : fin du guidage, « Terminer », ou quatre minutes à l'arrêt.
  suis(fix, infos) {
    this.vu = { fix, infos, n: Date.now() };
    const v = fix.speed || 0, n = Date.now();
    if (this.etat === 'repos') {
      this.vite = v > 3 && (fix.accuracy || 0) < 80 ? this.vite + 1 : 0;
      if (this.vite >= 4 && this.actifs.length) { this.etat = 'route'; this.depart = { t: n, c: fix.coord }; this.loin = 0; this.arretDepuis = 0; this.partie(infos()); }
      return;
    }
    this.ici = fix.coord; this.loin = Math.max(this.loin, dist(this.depart.c, fix.coord));
    if (v < 0.8) { if (!this.arretDepuis) this.arretDepuis = n; else if (n - this.arretDepuis > 240000) this.arrivee(infos(), this.arretDepuis); } else this.arretDepuis = 0;
  }
  partie({ but, eta, lien }) {
    const n = store.get('name') || 'Votre proche', d = store.get('avisBut') && but ? ` vers ${but}` : '';
    this.tous({ titre: `${n} prend la route`, texte: `Départ à ${fmtClock(new Date())}${d}.${eta ? ` Arrivée prévue à ${fmtClock(new Date(eta))}.` : ''}${lien ? ' Touchez pour suivre le trajet.' : ''}`, lien });
  }
  arrivee({ but, rue } = {}, quand = Date.now()) {
    if (this.etat !== 'route') return;
    const c = this.ici || this.depart.c, court = this.loin < 150;
    this.repos();
    const f = store.get('favorites') || {}, pres = (x) => x && dist(x.coord, c) < 200;
    const ou = but || (pres(f.home) ? 'la maison' : pres(f.work) ? 'le travail' : rue || '');
    const n = store.get('name') || 'Votre proche';
    // Le départ a été annoncé : la fin l'est toujours, même après quelques mètres
    this.tous({ titre: court && !but ? `${n} a arrêté le trajet` : `${n} est à bon port`, texte: `${court && !but ? 'Arrêt' : 'Arrivée'} à ${fmtClock(new Date(quand))}${store.get('avisBut') && ou ? ` · ${ou}` : ''}.`, fin: true });
  }
}
export const avertir = new Avertir();
