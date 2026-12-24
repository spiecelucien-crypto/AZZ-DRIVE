// Vue de conduite : la rue en 3D à hauteur de route, avec la carte réduite dans un coin.
// Le moteur 3D (js/rue) n'est chargé qu'au premier départ.
import { $, toast } from './ui.js';
import { icon } from './icons.js';
import { store } from './store.js';
import { PLAN, ESSAI } from './plan.js';

export const VUES = { derriere: 'Vue derrière la voiture', conducteur: 'Vue du conducteur', carte: 'Carte en 3D', ensemble: 'Trajet entier' };
const ICONES = { derriere: 'car', conducteur: 'wheel', carte: 'map', ensemble: 'route' };

class Vue {
  constructor() { this.rue = null; this.actif = false; this.panne = false; this.miniAt = 0; this.tr = null; }
  get choix() { const v = store.get('vue'); return this.panne && (v === 'derriere' || v === 'conducteur') ? 'carte' : v; }
  get dansLaRue() { return this.choix === 'derriere' || this.choix === 'conducteur'; }
  get affichee() { return this.actif && this.dansLaRue && !!this.rue; }
  get cycle() { return ['derriere', 'conducteur', 'carte', ...(this.tr && !ESSAI ? ['ensemble'] : [])]; }
  get suite() { return this.cycle[(this.cycle.indexOf(this.choix) + 1) % this.cycle.length]; }

  brancher({ mapView, surRue }) { this.mapView = mapView; this.surRue = surRue; addEventListener('resize', () => { if (this.affichee) this.rue.taille(); }); }

  async charge() {
    if (this.rue || this.panne) return;
    if (this.enCours) return;
    this.enCours = true;
    try {
      const { Rue } = await import('./rue/rue.js');
      this.rue = new Rue($('#rue'), { source: PLAN.source, tilejson: PLAN.tilejson });
    } catch (e) { console.error('rue 3D', e); this.enCours = false; this.abandonne('La vue de la rue ne démarre pas sur cet appareil : voici la carte en 3D.'); return; }
    this.enCours = false;
    this.rue.voiture(store.get('car'));
    this.rue.sur('complet', () => $('#rueCharge')?.classList.add('fini'));
    this.rue.sur('erreur', () => { const c = $('#rueCharge b'); if (c && !this.rue?.cellules.size) c.textContent = 'Plan des rues injoignable. Vérifiez la connexion.'; });
    this.rue.sur('perdu', () => this.abandonne('La vue 3D s\'est arrêtée : voici la carte.'));
    this.rue.sur('rue', (n) => this.surRue && this.surRue(n));
    this.lumiere();
    this.trajet(this.tr); if (this.circ) this.rue.circulation(true);
    this.applique();
  }
  abandonne(msg) { this.panne = true; if (this.rue) { try { this.rue.detruit(); } catch { /* contexte déjà perdu */ } this.rue = null; } toast(msg, 5000); this.applique(); this.surChoix && this.surChoix(); }

  ouvre() { this.actif = true; this.applique(); }
  ferme() { this.actif = false; this.applique(); }
  prends(v) {
    if (this.panne && (v === 'derriere' || v === 'conducteur')) { toast('La vue de la rue n\'est pas disponible sur cet appareil'); return; }
    store.set('vue', v); this.applique(); this.surChoix && this.surChoix();
  }
  icone(taille) { return icon(ICONES[this.choix], taille); }

  applique() {
    const r = this.actif && this.dansLaRue;
    const avant = document.body.classList.contains('rue');
    document.body.classList.toggle('rue', r); document.body.classList.toggle('volant', r && this.choix === 'conducteur');
    if (r) { this.charge(); if (this.rue) { this.rue.changeVue(this.choix); this.rue.taille(); } }
    if (avant !== r) this.mapView?.map?.resize();
  }
  voiture(spec) { this.rue && this.rue.voiture(spec); }
  // Le réglage de la carte vaut aussi pour la rue ; « auto » suit le vrai soleil
  lumiere() { if (this.rue) { const m = store.get('mapStyle'); this.rue.lumiere = m === 'nuit' || m === 'jour' ? m : 'auto'; } }
  trajet(r) { this.tr = r || null; if (this.rue) this.rue.trajet(this.tr); }
  // Autres voitures d'exemple, seulement pendant une simulation
  circulation(oui) { this.circ = !!oui; if (this.rue) this.rue.circulation(this.circ); }
  details(r) { if (this.rue) this.rue.details(r); }

  image(dt, etat) {
    this.rue.avance(dt, etat); this.rue.image();
    if (!navigator.webdriver) this.rue.mesure(dt);
  }
  // Un saut loin sur le trajet : le voile reste le temps que la rue se construise
  patiente() { if (!this.rue) return; this.rue.complet = false; this.rue.dernierBesoin = null; $('#rueCharge')?.classList.remove('fini'); }
  // La petite carte n'a pas besoin de 60 images par seconde
  mini(now) { if (now - this.miniAt < 140) return false; this.miniAt = now; return true; }
}
export const vue = new Vue();
