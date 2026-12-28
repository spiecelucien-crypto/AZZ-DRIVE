// Clé Spotify commune à tous les utilisateurs (Client ID, 32 caractères). Ce n'est pas un secret.
// Vide : chacun colle la sienne dans l'écran Musique.
export const SPOTIFY_CLIENT_ID = '';
// Relais de notifications (dossier relais/), en service depuis le 24/12/2026. Vide : « Prévenir » s'affiche « en préparation ». Essais sur l'ordinateur de développement : ?avis=http://127.0.0.1:8787
const local = globalThis.location && ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('avis');
export const RELAIS_AVIS = local || 'https://azz-relais.relaispose.workers.dev';
// Comptes gratuits (dossier comptes/), proposés là où le service les accepte : vitrioweb.be et les aperçus du site. Ailleurs, l'application ne demande aucun compte.
// Essais sur l'ordinateur de développement : ?comptes=http://localhost:8788
const hote = globalThis.location?.hostname || '';
export const COMPTES = /(^|\.)vitrioweb\.be$|-drop-c0356746-adc\.relaispose\.workers\.dev$/.test(hote) ? 'https://azz-comptes.relaispose.workers.dev' : ['localhost', '127.0.0.1'].includes(hote) && new URLSearchParams(location.search).get('comptes') || '';
