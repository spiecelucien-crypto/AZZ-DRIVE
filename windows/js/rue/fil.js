// Fil séparé : relie le constructeur de décor à la page.
import { branche, recoit } from './ouvrier.js';
branche((m, tr) => postMessage(m, tr || []));
onmessage = (e) => recoit(e.data);
