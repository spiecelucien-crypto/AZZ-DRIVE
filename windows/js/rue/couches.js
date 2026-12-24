// Matières photographiées (data/matieres, sources CC0 : ambientCG et Poly Haven), dans l'ordre des fichiers m0 à m7.
// nom : [taille réelle en mètres, rugosité, force du relief, couleur moyenne]
export const MATIERES = [
  ['briqueRouge', 1.5, 0.9, 1.6, [140, 92, 78]], ['briqueVive', 1.55, 0.88, 1.5, [146, 90, 72]], ['briqueVieille', 1.7, 0.94, 1.8, [136, 106, 90]], ['briqueSombre', 1.1, 0.8, 1.5, [84, 62, 58]],
  ['briqueBrune', 1.15, 0.9, 1.5, [128, 98, 78]], ['briqueJaune', 1.8, 0.92, 1.6, [170, 150, 118]], ['enduit', 2.6, 0.92, 0.35, [226, 224, 218]], ['enduitSale', 3.4, 0.94, 0.4, [214, 210, 204]],
  ['pierre', 2.6, 0.82, 1.2, [190, 184, 170]], ['panneau', 4.2, 0.85, 0.7, [176, 174, 168]], ['tole', 2.4, 0.42, 2.6, [196, 200, 204]], ['bois', 2.6, 0.72, 1.4, [120, 92, 66]],
  ['tuile', 3, 0.78, 3, [142, 86, 68]], ['tuileNoire', 3, 0.55, 3, [70, 71, 76]], ['tuilePlate', 1.9, 0.85, 2.4, [144, 86, 66]], ['ardoise', 2.2, 0.62, 1.8, [98, 102, 108]],
  ['toitPlat', 3, 0.95, 0.9, [92, 92, 94]], ['bitume', 7.5, 0.86, 0.55, [98, 98, 99]], ['bitumeUse', 9, 0.88, 0.6, [100, 100, 100]], ['herbe', 2.4, 1, 1.4, [92, 106, 58]],
  ['pre', 2.8, 1, 1.4, [84, 98, 54]], ['prairie', 4.5, 1, 1.2, [118, 120, 74]], ['champ', 5, 1, 1.6, [122, 102, 78]], ['foret', 3, 1, 1.6, [86, 74, 52]],
  ['dalle', 1.5, 0.9, 1.1, [140, 140, 136]], ['klinker', 2.2, 0.9, 1.4, [142, 140, 136]], ['klinkerBrun', 2.4, 0.9, 1.4, [140, 116, 104]], ['paves', 2, 0.82, 2.2, [120, 116, 108]],
  ['gravier', 2.4, 0.96, 1.4, [138, 132, 122]], ['beton', 3.6, 0.88, 0.5, [168, 166, 160]], ['sable', 4, 1, 1, [190, 166, 124]], ['feuilles', 2.4, 0.95, 1.6, [130, 100, 56]],
];
export const MAT = Object.fromEntries(MATIERES.map(([n], i) => [n, i]));
export const UNI = MATIERES.length; // couleur pleine, sans photo

// Ouvertures dessinées une fois au démarrage (js/rue/ouvertures.js). Celles qui vont par deux partagent leur châssis : rideaux d'un côté, volet de l'autre.
const O = ['rien', 'pvc', 'pvc2', 'double', 'double2', 'alu', 'alu2', 'balcon', 'balcon2', 'boisF', 'boisF2', 'rezLarge', 'rezLarge2', 'rezDouble', 'rezDouble2', 'rezAlu', 'rezAlu2', 'porteBois', 'porteModerne', 'portePvc', 'garageBlanc', 'garageBois',
  'vitrine0', 'vitrine1', 'vitrine2', 'vitrine3', 'bureau', 'bureau2', 'bureauRez', 'loggia', 'quai', 'bandeHaute', 'velux'];
export const OUV = Object.fromEntries(O.map((n, i) => [n, i])); OUV.total = O.length;
export const CASE = [2.9, 2.95]; // largeur et hauteur d'une travée, en mètres

// Couleurs des murs : 204 garde la photo telle quelle, 255 l'éclaircit d'un quart. teinte() vise une couleur précise.
export const NEUTRE = [204, 204, 204];
const lin = (v) => { v /= 255; return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const teinte = (mat, c) => c.map((v, i) => Math.min(255, Math.round((lin(v) / lin(MATIERES[mat][4][i])) * 204)));

export const STYLES = { briqueRouge: 0, briqueBrune: 1, briqueJaune: 2, enduit: 3, enduitGris: 4, pierre: 5, moderne: 6, bardage: 7, abri: 8 };
// Par style, dans l'ordre ci-dessus. m : matières ; e : ouvertures de l'étage ; r : du rez-de-chaussée, au même rang ; p : portes ; g : garages ; c : couleurs visées (aucune : celle de la photo)
export const FACADES = [
  { m: ['briqueRouge', 'briqueVive', 'briqueVieille'], e: ['pvc', 'double', 'boisF', 'double'], r: ['rezLarge', 'rezDouble', 'rezLarge', 'rezDouble'], p: ['porteBois', 'portePvc'], g: ['garageBlanc', 'garageBois'] },
  { m: ['briqueBrune', 'briqueSombre', 'briqueBrune'], e: ['alu', 'boisF', 'pvc'], r: ['rezAlu', 'rezLarge', 'rezLarge'], p: ['porteModerne', 'porteBois'], g: ['garageBois', 'garageBlanc'] },
  { m: ['briqueJaune'], e: ['boisF', 'alu', 'pvc'], r: ['rezLarge', 'rezAlu', 'rezLarge'], p: ['porteBois', 'portePvc'], g: ['garageBlanc', 'garageBois'] },
  { m: ['enduit', 'enduitSale', 'enduit'], e: ['double', 'pvc', 'balcon', 'double'], r: ['rezDouble', 'rezLarge', 'rezDouble', 'rezDouble'], p: ['porteBois', 'portePvc'], g: ['garageBlanc', 'garageBois'], c: [[228, 224, 212], [222, 208, 180], [226, 224, 218], [208, 190, 162], [204, 208, 208], [222, 198, 176], [214, 214, 196]] },
  { m: ['enduit', 'enduitSale'], e: ['alu', 'alu', 'pvc'], r: ['rezAlu', 'rezAlu', 'rezLarge'], p: ['porteModerne', 'portePvc'], g: ['garageBlanc', 'garageBois'], c: [[186, 188, 188], [226, 226, 222], [164, 162, 156], [206, 202, 194]] },
  { m: ['pierre'], e: ['double', 'balcon'], r: ['rezDouble', 'rezDouble'], p: ['porteBois'], g: ['garageBois'] },
  { m: ['panneau', 'enduit', 'beton'], e: ['bureau', 'bureau', 'loggia'], r: ['bureauRez', 'bureauRez', 'rezAlu'], p: ['porteModerne'], g: ['quai'] },
  { m: ['tole', 'panneau', 'tole'], e: ['bandeHaute'], r: ['bandeHaute'], p: ['porteModerne'], g: ['quai'], c: [[190, 194, 196], [150, 160, 170], [204, 200, 190], [120, 128, 134], [176, 184, 178]] },
  { m: ['bois', 'briqueVieille', 'panneau'], e: ['rien'], r: ['rien'], p: ['garageBois', 'garageBlanc'], g: ['garageBlanc'] },
];

export const SOL = { pre: 0, herbe: 1, jardin: 2, champ: 3, foret: 4, sable: 5, eau: 6, cour: 7, dalle: 8, trottoir: 9, bordure: 10, bitume: 11, paves: 12, sentier: 13, terre: 14, gravier: 15, blanc: 16, metal: 17, rigole: 18, total: 19 };
// Matière de chaque sol, et teinte qui la multiplie
export const SOLS = [['pre', 1.02, 1, 0.94], ['herbe', 1, 1, 1], ['prairie', 0.92, 0.98, 0.86], ['champ', 1, 1, 1], ['foret', 1, 1, 1], ['sable', 1, 1, 1], ['beton', 0.2, 0.32, 0.38], ['klinker', 0.92, 0.92, 0.9], ['klinker', 1, 0.98, 0.95], ['dalle', 1.06, 1.05, 1.02], ['beton', 0.86, 0.87, 0.88],
  ['bitume', 1, 1, 1], ['paves', 1, 1, 1], ['klinkerBrun', 0.96, 0.96, 0.96], ['champ', 1.1, 1.06, 1], ['gravier', 1, 1, 1], ['bitume', 1, 1, 1], ['beton', 0.9, 0.92, 0.95], ['beton', 0.7, 0.7, 0.7]];
