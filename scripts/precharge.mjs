// Avant chaque mise en ligne : node scripts/precharge.mjs [dossier]
// 1. index.html : la liste des modules à charger d'avance, pour ne pas les découvrir l'un après l'autre.
// 2. sw.js : l'empreinte des fichiers gardés sur le téléphone. Sans elle, les gens garderaient l'ancienne version.
// Avec --verifie : dit seulement si tout est à jour.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dossier = process.argv.slice(2).find((a) => !a.startsWith('--'));
const racine = dossier || join(dirname(fileURLToPath(import.meta.url)), '../windows'), page = join(racine, 'index.html');
const html = readFileSync(page, 'utf8'), carte = JSON.parse(/<script type="importmap">(.*?)<\/script>/s.exec(html)[1]).imports;
const vus = new Set();
function suit(f) {
  if (vus.has(f)) return; vus.add(f);
  // imports écrits en tête de ligne, ou collés dans un fichier compacté ; les import() à la demande restent dehors
  for (const m of readFileSync(f, 'utf8').matchAll(/(?:^|[;}\n])\s*(?:import|export)\s*(?:[\w*{][^'"()]*?from\s*)?['"]([^'"]+)['"]/g)) {
    const u = carte[m[1]] ? join(racine, carte[m[1]]) : m[1].startsWith('.') ? join(dirname(f), m[1]) : null;
    if (u) suit(u);
  }
}
suit(join(racine, 'js/main.js'));
const liste = [...vus].map((f) => relative(racine, f)).filter((f) => f !== 'js/main.js');
const neuf = html.replace(/(<!-- avance -->)[\s\S]*?(<!-- \/avance -->)/, (_, a, b) => `${a}\n${liste.map((f) => `<link rel="modulepreload" href="${f}">`).join('\n')}\n${b}`);
const sw = join(racine, 'sw.js'), code = readFileSync(sw, 'utf8'), shell = [...code.slice(code.indexOf('const SHELL'), code.indexOf('];')).matchAll(/'([^']+)'/g)].map((m) => m[1]);
const absents = [...liste, 'js/main.js'].filter((f) => !shell.includes(f)).concat(shell.filter((f) => f !== './' && !existsSync(join(racine, f))));
if (absents.length) { console.error('SHELL de sw.js à corriger :', absents.join(', ')); process.exit(1); }
const empreinte = createHash('sha256').update(neuf).update(code.replace(/azz-[0-9a-f]{12}/, ''));
const tout = (d) => readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => (e.isDirectory() ? tout(join(d, e.name)) : [join(d, e.name)]));
for (const f of tout(racine)) if (f !== page && f !== sw && !f.endsWith('radars.json')) empreinte.update(relative(racine, f)).update(readFileSync(f));
const codeNeuf = code.replace(/azz-[0-9a-f]{12}/, 'azz-' + empreinte.digest('hex').slice(0, 12)), ajour = neuf === html && codeNeuf === code;
if (process.argv.includes('--verifie')) { console.log(ajour ? 'à jour' : 'à refaire'); process.exit(ajour ? 0 : 1); }
writeFileSync(page, neuf); writeFileSync(sw, codeNeuf); console.log(liste.length, 'modules,', /azz-[0-9a-f]{12}/.exec(codeNeuf)[0]);
