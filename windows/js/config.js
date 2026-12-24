// Clé Spotify commune à tous les utilisateurs (Client ID, 32 caractères). Ce n'est pas un secret.
// Vide : chacun colle la sienne dans l'écran Musique.
export const SPOTIFY_CLIENT_ID = '';
// Relais de notifications (dossier relais/). Vide : « Prévenir » reste affiché « en préparation ». Essais sur l'ordinateur de développement : ?avis=http://127.0.0.1:8787
const local = globalThis.location && ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('avis');
export const RELAIS_AVIS = local || '';
