// Voix du guidage. Trois familles :
// - des voix enregistrées (voix/*.mp3 : 28 phrases par voix) ;
// - des personnalités lues par la voix de l'appareil, seules à pouvoir dire les noms de rue ;
// - les voix que l'utilisateur enregistre lui-même (gardées sur l'appareil).
// iOS exige un premier son lors d'un geste : unlock() est appelé au démarrage d'un trajet.
import { store } from './store.js';

export const PHRASES = [
  ['d50', 'Dans cinquante mètres'], ['d100', 'Dans cent mètres'], ['d200', 'Dans deux cents mètres'], ['d300', 'Dans trois cents mètres'], ['d500', 'Dans cinq cents mètres'], ['d800', 'Dans huit cents mètres'], ['d1000', 'Dans un kilomètre'], ['d2000', 'Dans deux kilomètres'],
  ['droite', 'Tournez à droite'], ['gauche', 'Tournez à gauche'], ['serre-droite', 'Serrez à droite'], ['serre-gauche', 'Serrez à gauche'], ['demi-tour', 'Faites demi-tour'],
  ['rond1', 'Au rond-point, première sortie'], ['rond2', 'Au rond-point, deuxième sortie'], ['rond3', 'Au rond-point, troisième sortie'], ['rond4', 'Au rond-point, quatrième sortie'],
  ['sortie', 'Prenez la sortie'], ['tout-droit', 'Continuez tout droit'], ['depart', 'C\'est parti, bonne route !'], ['presque', 'Vous y êtes presque'], ['arrivee', 'Vous êtes arrivé'], ['recalcul', 'Je cherche un autre itinéraire'],
  ['radar', 'Attention, radar'], ['danger', 'Attention, danger sur la route'], ['vite', 'Vous roulez trop vite'], ['ami', 'Un ami est tout près de vous'], ['croise', 'Vous venez de croiser un ami'],
];

const bas = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s), haut = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const court = (t) => haut(t.replace(/^(tournez|prenez|serrez) /i, '').replace(/^dans (.+?), (tournez |prenez |serrez )?/i, (m, d) => `${d}, `));
// Chaque personnalité reformule la phrase neutre ; « cle » dit de quel moment il s'agit
export const VOIX = [
  { id: 'jeanne', nom: 'Jeanne', sous: 'Posée et chaleureuse', son: 'jeanne' },
  { id: 'hugo', nom: 'Hugo', sous: 'Le copain qui tutoie', son: 'hugo' },
  { id: 'marcel', nom: 'Marcel', sous: 'Zen, rien ne presse', son: 'marcel' },
  { id: 'gaelle', nom: 'Gaëlle', sous: 'Raconte la route comme un conte', son: 'gaelle' },
  { id: 'alexandre', nom: 'Alexandre', sous: 'Du Québec', son: 'alexandre' },
  { id: 'heros', nom: 'Le Héros', sous: 'Chaque virage est une aventure', son: 'heros' },
  { id: 'classique', nom: 'Classique', sous: 'Dit les noms de rue', vite: 1, ton: 1 },
  { id: 'rallye', nom: 'Copilote de rallye', sous: 'Bref et rapide', vite: 1.22, ton: 0.95, dit: (t, c) => ({ depart: 'Trois, deux, un, partez !', arrivee: 'Arrivée ! Belle spéciale.', recalcul: 'On change de tracé.', vite: 'Trop vite, freine !', presque: 'Dernière ligne droite !' }[c] || court(t)) },
  { id: 'capitaine', nom: 'Capitaine', sous: 'La route est un océan', vite: 0.95, ton: 0.7, dit: (t, c) => ({ depart: 'Larguez les amarres !', arrivee: 'Terre ! Nous voilà au port.', recalcul: 'Le vent tourne, je refais la carte.', vite: 'Réduisez la voilure, moussaillon !', presque: 'Terre en vue !', croise: 'Un navire ami vient de passer.' }[c] || t.replace(/à droite/g, 'à tribord, à droite').replace(/à gauche/g, 'à bâbord, à gauche')) },
  { id: 'robot', nom: 'Robot', sous: 'Précis au mètre près', vite: 1.05, ton: 0.35, dit: (t, c) => ({ depart: 'Séquence de départ activée.', arrivee: 'Destination atteinte. Mission terminée.', recalcul: 'Erreur de trajectoire. Calcul en cours.', vite: 'Alerte. Vitesse excessive.', presque: 'Destination imminente.' }[c] || `Instruction. ${haut(t)}`) },
  { id: 'majordome', nom: 'Majordome', sous: 'D\'une politesse extrême', vite: 0.95, ton: 0.85, dit: (t, c) => ({ depart: 'La voiture est avancée. Nous pouvons partir.', arrivee: 'Nous y voici. Ce fut un honneur.', recalcul: 'Permettez que je consulte à nouveau le plan.', vite: 'Sans vouloir vous commander, nous roulons un peu vite.', presque: 'Nous arrivons sous peu.' }[c] || (/dans /i.test(t) ? t.replace(/, (.)/, ', si vous le voulez bien, $1') : `Je vous prie, ${bas(t)}`)) },
  { id: 'mamie', nom: 'Mamie', sous: 'Et tu as mis ton écharpe ?', vite: 0.88, ton: 1.35, dit: (t, c) => ({ depart: 'En route mon petit, et mets bien ta ceinture.', arrivee: 'Nous y voilà mon petit. Tu as faim ?', recalcul: 'Oh, on s\'est trompés. Ce n\'est pas grave.', vite: 'Doucement mon petit, tu vas trop vite !', presque: 'On y est presque, mon petit.' }[c] || `${haut(t)}, mon petit`) },
];

let voixSys = null, actif = true, ctx = null, tables = null, deverrouille = false, dernier = '', dernierA = 0, enCours = [];
const sons = new Map();

function choisisSysteme() {
  if (!window.speechSynthesis) return;
  const fr = Voice.systeme(), v = store.get('voixSysteme');
  voixSys = fr.find((x) => x.voiceURI === v) || fr.find((x) => /fr-BE/i.test(x.lang)) || fr.find((x) => /Amélie|Thomas|Audrey|Aurélie|Google français/i.test(x.name)) || fr.find((x) => /fr-FR/i.test(x.lang)) || fr[0] || null;
}

export const Voice = {
  get enabled() { return actif; },
  setEnabled(v) { actif = v; if (!v) this.tais(); },
  get choix() { return this.trouve(store.get('voix')); },
  trouve(id) { return VOIX.find((v) => v.id === id) || (store.get('mesVoix') || []).map((v) => ({ ...v, perso: true, sous: 'Votre enregistrement' })).find((v) => v.id === id) || VOIX.find((v) => v.id === 'classique'); },
  systeme() { return window.speechSynthesis ? speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang || '')) : []; },
  choisisSysteme,

  unlock() {
    if (deverrouille) return; deverrouille = true;
    this.seance(); this.contexte();
    try { if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch { /* pas de synthèse */ }
    if (this.choix.son || this.choix.perso) this.charge(this.choix).catch(() => {});
  },
  // iPhone : « transient » se pose sur la musique, « playback » passe outre le mode silencieux mais la coupe
  seance() { try { if (navigator.audioSession) navigator.audioSession.type = store.get('voixForte') ? 'playback' : 'transient'; } catch { /* réservé à Safari récent */ } },
  contexte() { if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (A) ctx = new A(); } if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; },

  async charge(v) {
    if (sons.has(v.id)) return sons.get(v.id);
    const c = this.contexte(); if (!c) return null;
    let r = null;
    if (v.son) {
      tables ||= fetch('voix/voix.json').then((x) => x.json()).catch((e) => { tables = null; throw e; });
      const [t, b] = await Promise.all([tables, fetch(`voix/${v.son}.mp3`).then((x) => { if (!x.ok) throw new Error('voix absente'); return x.arrayBuffer(); }).then((x) => c.decodeAudioData(x))]);
      r = new Map(Object.entries(t[v.son]).map(([k, [a, d]]) => [k, { b, a, d }]));
    } else if (v.perso) {
      const { lisVoix } = await import('./mavoix.js'); r = new Map();
      for (const [k, blob] of Object.entries(await lisVoix(v.id))) try { const b = await c.decodeAudioData(await blob.arrayBuffer()); r.set(k, { b, a: 0, d: b.duration }); } catch { /* extrait illisible */ }
    }
    sons.set(v.id, r); return r;
  },
  oublie(id) { sons.delete(id); },
  tais() { if (window.speechSynthesis) speechSynthesis.cancel(); for (const s of enCours) try { s.stop(); } catch { /* déjà fini */ } enCours = []; this.fin = 0; },

  joue(m, cles) {
    const c = this.contexte(); let t = Math.max(c.currentTime + 0.03, this.fin || 0);
    for (const k of cles) { const e = m.get(k), s = c.createBufferSource(); s.buffer = e.b; s.connect(c.destination); s.start(t, e.a, e.d); s.onended = () => { enCours = enCours.filter((x) => x !== s); }; enCours.push(s); t += e.d + 0.02; }
    this.fin = t;
  },
  // cle : moment du guidage ; clips : phrases enregistrées équivalentes
  async say(texte, { force = false, priority = false, cle = '', clips = cle ? [cle] : [], voix = null } = {}) {
    if ((!actif && !force) || !texte) return;
    const n = Date.now(); if (texte === dernier && n - dernierA < 4000 && !force) return; dernier = texte; dernierA = n;
    if (priority) this.tais();
    const v = voix || this.choix;
    if ((v.son || v.perso) && clips.length) {
      try { const m = await this.charge(v); if (m && ctx.state === 'running' && clips.every((k) => m.has(k))) { this.joue(m, clips); return; } } catch { /* pas de réseau : voix de l'appareil */ }
    }
    if (!window.speechSynthesis) return;
    if (!voixSys) choisisSysteme();
    const u = new SpeechSynthesisUtterance(v.dit ? v.dit(texte, cle) : texte);
    u.lang = voixSys ? voixSys.lang : 'fr-FR'; if (voixSys) u.voice = voixSys;
    u.rate = Math.min(2, (v.vite || 1) * (store.get('voiceRate') || 1)); u.pitch = v.ton || 1;
    speechSynthesis.speak(u);
  },
  essaie(v) {
    this.unlock(); this.tais();
    if (v.son || v.perso) return this.say('Dans deux cents mètres, tournez à droite', { force: true, clips: ['d200', 'droite'], voix: v }).then(() => this.say('Vous êtes arrivé', { force: true, cle: 'arrivee', voix: v }));
    return this.say('Dans 200 mètres, tournez à droite sur Grand-Rue', { force: true, cle: 'virage', voix: v }).then(() => this.say('Vous êtes arrivé', { force: true, cle: 'arrivee', voix: v }));
  },
};

// Phrases enregistrées qui correspondent à une manœuvre et à une distance
const ACTIONS = { right: 'droite', 'sharp-right': 'droite', 'slight-right': 'serre-droite', left: 'gauche', 'sharp-left': 'gauche', 'slight-left': 'serre-gauche', uturn: 'demi-tour', 'exit-right': 'sortie', 'exit-left': 'sortie', merge: 'tout-droit', straight: 'tout-droit' };
export function clipsManoeuvre(m, d = 0) {
  const a = m.kind === 'roundabout' ? (m.exit >= 1 && m.exit <= 4 ? 'rond' + m.exit : '') : ACTIONS[m.kind];
  if (!a) return [];
  if (!d) return [a];
  const p = [50, 100, 200, 300, 500, 800, 1000, 2000].reduce((x, y) => (Math.abs(y - d) < Math.abs(x - d) ? y : x));
  return ['d' + p, a];
}

if (window.speechSynthesis) { choisisSysteme(); speechSynthesis.onvoiceschanged = choisisSysteme; }
