// Cas de validation issus de la littérature (données publiques), en complément
// de src/core/examples.js. Les références chiffrées sont dans docs/THEORIE.md et
// vérifiées par tests/reference.test.mjs.

import { emptyModel, ensureIds } from './model.js';
import { t, decimals } from '../i18n.js';

const IN = 25.4; // mm par pouce
const PSI = 6.894757e-3; // MPa par psi
const LBF = 4.4482216; // N par livre-force
const SLINCH = 175.12684; // kg par lb·s²/in (unité de masse du système in-lb-s)
const G_IN = 386.0886; // pesanteur normale, in/s²

const pipe = (base) => (n1, n2, d) => ({ type: 'pipe', n1, n2, dx: d[0] * IN, dy: d[1] * IN, dz: d[2] * IN, ...base });
const material = (id, name, E, density) => ({ id, name, density, nu: 0.3, table: [{ T: 20, E, alpha: 12, S: 1000, Sy: 1000 }, { T: 400, E, alpha: 12, S: 1000, Sy: 1000 }] });
const section = (id, name, od, t) => ({ id, name, od, t, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 });

// Spectre des problèmes 1 et 2 de NUREG/CR-1677 vol. 1 : période (s), accélération (in/s²).
const NUREG1677_SPECTRUM = [[0.001698, 145], [0.0286, 380], [0.058, 775], [0.071, 775], [0.091, 440], [0.114, 1188], [0.141, 1188], [0.172, 700], [0.2, 871], [0.25, 871], [0.323, 400]];
/** Le même spectre en points [fréquence (Hz), accélération (g)] de l'application. */
const nureg1677Spectrum = () => NUREG1677_SPECTRUM.map(([T, a]) => [Math.round(1e5 / T) / 1e5, Math.round((a / G_IN) * 1e6) / 1e6]).sort((a, b) => a[0] - b[0]);

/**
 * NUREG/CR-1677 vol. 1, problème 1 (Bezler, Hartzman, Reich, BNL, 1980) : la
 * tuyauterie de Hovgaard avec masses concentrées, sous spectre de réponse.
 * Tube sans masse répartie, neuf masses ponctuelles (nœuds 2 à 10 du rapport),
 * cinq modes, SRSS des modes et des directions, sans masse manquante.
 * Repères : nœuds 1 à 11 du rapport ; 3, 4, 5 = C1A, C1M, C1B ; 7, 8, 9 = C2A,
 * C2M, C2B. Axes du rapport conservés (Y vertical).
 */
export function nureg1677p1() {
  const m = emptyModel();
  m.meta.title = t('NUREG/CR-1677 vol. 1, problème 1 – Hovgaard à masses concentrées');
  m.meta.notes = t('Benchmark NRC (BNL, 1980). Nœuds 3, 4, 5 = C1A, C1M, C1B ; nœuds 7, 8, 9 = C2A, C2M, C2B. Tube sans masse, 9 masses ponctuelles ; spectre tabulé en période (interpolation linéaire en période), facteurs X = 1, Y = 0,667, Z = 1 ; 5 modes, SRSS, sans masse manquante. Références : fréquences 28,53 / 55,77 / 81,50 / 141,7 / 162,8 Hz ; déplacements UX(5) = 0,1994 mm, UY(7) = 0,0634 mm, UZ(4) = 0,4432 mm. La vérification RCC-M n’a pas de sens ici (contrainte admissible fictive).');
  m.settings = { ...m.settings, vertical: 'Y', meshMaxLength: 5000, bendDivisionAngle: 2.25 };
  m.materials = [material('NRC1', t('Matériau du problème 1 (E = 24·10⁶ psi, sans masse)'), 24e6 * PSI, 0)];
  m.sections = [section('P1', t('Tube 7,288" × 0,241"'), 7.288 * IN, 0.241 * IN)];
  const p = pipe({ section: 'P1', material: 'NRC1', T1: 20, P1: 0 });
  m.components.push(p('1', '2', [0, 54.45, 0]), p('2', 'C1', [0, 90.75, 0]), p('C1', '6', [54.15, 0, 0]), p('6', 'C2', [54.15, 0, 0]), p('C2', '10', [0, 0, 56.8]), p('10', '11', [0, 0, 20.5]));
  for (const node of ['C1', 'C2']) m.components.push({ type: 'bend', node, radiusType: '', radius: 36.3 * IN, t: '', divisions: '' });
  const masses = [['2', 0.03988], ['C1A', 0.05032], ['C1M', 0.02088], ['C1B', 0.01698], ['6', 0.01307], ['C2A', 0.01698], ['C2M', 0.01044], ['C2B', 0.01795], ['10', 0.01501]];
  for (const [node, v] of masses) m.components.push({ type: 'mass', node, mass: Math.round(v * SLINCH * 1e4) / 1e4, label: '' });
  m.components.push({ type: 'support', node: '1', kind: 'anchor', label: 'A1' }, { type: 'support', node: '11', kind: 'anchor', label: 'A11' });
  const points = nureg1677Spectrum();
  m.loadCases = [
    {
      id: 'S1',
      type: 'seismic',
      label: t('Séisme (NUREG/CR-1677)'),
      enabled: true,
      method: 'spectral',
      dampingLaw: 'constant',
      damping: 2,
      cutoff: 180,
      maxModes: 60,
      modal: 'SRSS',
      directional: 'SRSS',
      rigid: 'none',
      interp: 'period',
      sameHorizontal: true,
      missingMass: false,
      levels: [{ level: 'C', enabled: true, factor: 1 }],
      spectra: Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, { factor: d === 'Y' ? 0.667 : 1, points: points.map((q) => [...q]) }])),
    },
  ];
  return ensureIds(m);
}

/**
 * NUREG/CR-1677 vol. 1, problème 2 (« coffee table ») : cadre rectangulaire de 27,25 × 17,25 in
 * porté par quatre pieds de 98,625 in encastrés à leur base, en tube 2,375 × 0,154 in sans masse
 * répartie, 14 masses ponctuelles ; même spectre que le problème 1, facteurs 1 / 0,667 / 1, cinq
 * modes, SRSS des modes et des directions, sans masse manquante. Structure à double symétrie, avec
 * deux paires de modes voisins (8,71 / 8,81 Hz et 40,4 / 41,6 Hz).
 * Données relevées dans le modèle du manuel de vérification de ROHR2 (SIGMA Ingenieurgesellschaft,
 * cas « Coffee Table », fichier Problem2_0), où les cotes sont en pieds arrondis au millième et les
 * masses en kilogrammes. Les valeurs retenues ici en sont les valeurs rondes du système in-lb-s :
 * cotes de 8,625, 17,25, 18,625, 27,25, 30 et 80 in, masses de 0,0447 (mi-hauteur des pieds),
 * 0,04327 (angles du cadre) et 0,00894 lb·s²/in (nœuds intermédiaires du cadre). Elles redonnent
 * les cinq fréquences du rapport à 0,002 % près.
 * Repères : nœuds 1 à 18 du rapport (15 à 18 : pieds encastrés ; 1 à 4 : mi-hauteur ; 5, 7, 10,
 * 12 : angles du cadre). Axes du rapport conservés (Y vertical).
 */
export function nureg1677p2() {
  const m = emptyModel();
  m.meta.title = t('NUREG/CR-1677 vol. 1, problème 2 – structure à quatre pieds');
  m.meta.notes = t('Benchmark NRC (BNL, 1980), dit « coffee table ». Cadre de 27,25 × 17,25 in sur quatre pieds de 98,625 in encastrés, tube 2,375 × 0,154 in sans masse, 14 masses ponctuelles ; spectre du problème 1 (interpolation linéaire en période), facteurs X = 1, Y = 0,667, Z = 1 ; 5 modes, SRSS, sans masse manquante. Références : fréquences 8,712 / 8,806 / 17,508 / 40,367 / 41,626 Hz ; déplacements du nœud 1 : 5,84 et 5,72 mm suivant X et Z ; du nœud 7 : 11,71 et 11,33 mm. Le rapport regroupe les modes voisins (somme en valeur absolue) : sa composante verticale est plus grande que celle de la SRSS. La vérification RCC-M n’a pas de sens ici (contrainte admissible fictive).');
  m.settings = { ...m.settings, vertical: 'Y', meshMaxLength: 5000 };
  m.materials = [material('NRC2', t('Matériau du problème 2 (E = 27,9·10⁶ psi, sans masse)'), 27.9e6 * PSI, 0)];
  m.sections = [section('P2', t('Tube 2,375" × 0,154"'), 2.375 * IN, 0.154 * IN)];
  const p = pipe({ section: 'P2', material: 'NRC2', T1: 20, P1: 0 });
  // cotes (in) : X suivant le grand côté du cadre, Z suivant le petit, Y vertical
  const X = [0, 8.625, 18.625, 27.25];
  const Z = [0, 8.625, 17.25];
  const BASE = -80;
  const MID = -30;
  const TOP = 18.625;
  m.nodeCoords = [{ node: '15', x: 0, y: BASE * IN, z: 0 }];
  // pieds : [base, mi-hauteur, angle du cadre, x, z]
  const legs = [['15', '1', '7', X[0], Z[0]], ['16', '2', '10', X[3], Z[0]], ['17', '3', '12', X[3], Z[2]], ['18', '4', '5', X[0], Z[2]]];
  // le premier pied part du nœud placé ; les autres sont placés par le cadre, puis descendus
  m.components.push(p('15', '1', [0, MID - BASE, 0]), p('1', '7', [0, TOP - MID, 0]));
  // cadre : 7 – 8 – 9 – 10 – 11 – 12 – 13 – 14 – 5 – 6 – 7
  m.components.push(
    p('7', '8', [X[1], 0, 0]), p('8', '9', [X[2] - X[1], 0, 0]), p('9', '10', [X[3] - X[2], 0, 0]),
    p('10', '11', [0, 0, Z[1]]), p('11', '12', [0, 0, Z[2] - Z[1]]),
    p('12', '13', [X[2] - X[3], 0, 0]), p('13', '14', [X[1] - X[2], 0, 0]), p('14', '5', [-X[1], 0, 0]),
    p('5', '6', [0, 0, Z[1] - Z[2]]), p('6', '7', [0, 0, -Z[1]]),
  );
  for (const [base, mid, top] of legs.slice(1)) m.components.push(p(top, mid, [0, MID - TOP, 0]), p(mid, base, [0, BASE - MID, 0]));
  const mass = (node, v) => m.components.push({ type: 'mass', node, mass: Math.round(v * SLINCH * 1e4) / 1e4, label: '' });
  for (const node of ['1', '2', '3', '4']) mass(node, 0.0447);
  for (const node of ['5', '7', '10', '12']) mass(node, 0.04327);
  for (const node of ['6', '8', '9', '11', '13', '14']) mass(node, 0.00894);
  for (const [base] of legs) m.components.push({ type: 'support', node: base, kind: 'anchor', label: `A${base}` });
  const points = nureg1677Spectrum();
  m.loadCases = [
    {
      id: 'S1',
      type: 'seismic',
      label: t('Séisme (NUREG/CR-1677)'),
      enabled: true,
      method: 'spectral',
      dampingLaw: 'constant',
      damping: 2,
      // cinq modes : le sixième est à 42,4 Hz
      cutoff: 42,
      maxModes: 60,
      modal: 'SRSS',
      directional: 'SRSS',
      rigid: 'none',
      interp: 'period',
      sameHorizontal: true,
      missingMass: false,
      levels: [{ level: 'C', enabled: true, factor: 1 }],
      spectra: Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, { factor: d === 'Y' ? 0.667 : 1, points: points.map((q) => [...q]) }])),
    },
  ];
  return ensureIds(m);
}

/**
 * NUREG/CR-1677 vol. 1, problème 5 : ligne réelle entre deux ancrages, en tube de 14 in puis de
 * 12,75 in à paroi épaisse, dix coudes, deux robinets avec leur tige, cinq supports intermédiaires ;
 * quatorze masses ponctuelles (tube sans masse répartie), spectre propre au problème, facteurs
 * 1 / 0,667 / 1, onze modes, SRSS des modes et des directions, sans masse manquante.
 * Les robinets sont des tubes épais dont le module est multiplié par trois (pratique de l'époque).
 * Données relevées dans le modèle du manuel de vérification de ROHR2 (SIGMA Ingenieurgesellschaft,
 * fichier Problem5_1) : cotes en pieds arrondis au millième, masses, raideurs et spectre.
 * Trois points ne s'y lisent pas et ont été fixés en comparant les fréquences à celles du rapport
 * (écart quadratique de 0,4 % pour la combinaison retenue, plus de 1,2 % pour les autres) :
 *  - le module de 26,2·10⁶ psi va à la ligne de 14 in, celui de 25,2·10⁶ psi au tube épais de 12,75 in ;
 *  - l'appui raide du nœud 18 bloque Y et Z, celui du nœud 7 bloque Y ;
 *  - le module des robinets est pris à trois fois 26,2·10⁶ psi (effet inférieur à 0,1 %).
 * Repères : nœuds du rapport, sauf sur les coudes, où chaque coude porte le numéro de son premier
 * nœud (coude B4 : nœuds 4 = B4A et 5 = B4B). Les coudes B6 et B7 se suivent sans partie droite :
 * le nœud 7 est B6B. De même 2 = B2A, 3 = B2B, 6 = B6A, 8 = B7B, 9 = B9A, 10 = B9B, 13 = B13A,
 * 14 = B13B, 16 = B16A, 17 = B16B, 30 = B30A, 31 = B30B, 32 = B32A. Axes du rapport (Y vertical).
 */
export function nureg1677p5() {
  const m = emptyModel();
  m.meta.title = t('NUREG/CR-1677 vol. 1, problème 5 – ligne à deux robinets');
  m.meta.notes = t('Benchmark NRC (BNL, 1980), tiré d’une ligne réelle. Tube 14" × 0,438" puis 12,75" × 1,312", dix coudes, deux robinets (tubes épais à module triplé) avec leur tige, ancrages aux nœuds 1 et 33, appuis raides aux nœuds 7 (Y) et 18 (Y, Z), ressorts verticaux aux nœuds 13, 25 et 31 ; tube sans masse, 14 masses ponctuelles. Spectre du problème (interpolation linéaire en période), facteurs X = 1, Y = 0,667, Z = 1 ; 11 modes, SRSS, sans masse manquante. Références : fréquences 4,04 / 4,26 / 9,12 / 11,12 / 17,11 / 18,17 / 22,58 / 27,19 / 28,01 / 37,98 / 40,97 Hz ; déplacements des nœuds 8 (B7B), 15 et 23. Nœuds des coudes : 4 = B4A, 5 = B4B, 7 = B6B, etc. La vérification RCC-M n’a pas de sens ici (contrainte admissible fictive).');
  m.settings = { ...m.settings, vertical: 'Y', meshMaxLength: 5000, bendDivisionAngle: 5 };
  m.materials = [
    material('NRC5A', t('Ligne de 14" (E = 26,2·10⁶ psi, sans masse)'), 26.2e6 * PSI, 0),
    material('NRC5B', t('Tube épais de 12,75" et tiges (E = 25,2·10⁶ psi, sans masse)'), 25.2e6 * PSI, 0),
    material('NRC5V', t('Corps de robinet (module triplé : 78,6·10⁶ psi, sans masse)'), 78.6e6 * PSI, 0),
  ];
  m.sections = [
    section('T14', t('Tube 14" × 0,438"'), 14 * IN, 0.438 * IN),
    section('T12', t('Tube 12,75" × 0,375"'), 12.75 * IN, 0.375 * IN),
    section('T12E', t('Tube 12,75" × 1,312"'), 12.75 * IN, 1.312 * IN),
    section('TIGE', t('Tige de robinet 12,75" × 2"'), 12.75 * IN, 2 * IN),
  ];
  // coordonnées (in) des nœuds et des sommets de coudes (B…)
  const P = {
    1: [0, 0, 0], B2: [21, 0, -4.92], B4: [47.4, 0, -4.92], B6: [47.4, 0, -100.92], B7: [89.4, 0, -100.92], B9: [89.4, 0, -4.92],
    11: [146.4, 0, -4.92], 12: [206.4, 0, -4.92], B13: [266.4, 0, -4.92], 15: [266.4, 0, -72.48], B16: [266.4, 0, -96.48],
    18: [323.28, -13.68, -154.56], 19: [327.96, -14.76, -159.36], 20: [336.816, -16.944, -168.396], B20: [342.144, -18.264, -173.856],
    21: [349.884, -18.264, -173.856], 22: [370.884, -18.264, -173.856], 23: [370.884, 30.696, -173.856], 24: [391.884, -18.264, -173.856],
    25: [404.844, -18.264, -173.856], 26: [417.804, -18.264, -173.856], 27: [438.804, -18.264, -173.856], 28: [438.804, 30.696, -173.856],
    29: [459.804, -18.264, -173.856], B30: [479.808, -18.264, -173.856], B32: [519.84, -18.264, -215.04], 33: [519.84, -0.264, -215.04],
  };
  // tubes : [de, à, section, matériau] ; les nœuds 20 et 21 sont les points de tangence du coude B20
  const line = [
    ['1', 'B2', 'T14', 'NRC5A'], ['B2', 'B4', 'T14', 'NRC5A'], ['B4', 'B6', 'T14', 'NRC5A'], ['B6', 'B7', 'T14', 'NRC5A'], ['B7', 'B9', 'T14', 'NRC5A'],
    ['B9', '11', 'T14', 'NRC5A'], ['11', '12', 'T14', 'NRC5A'], ['12', 'B13', 'T14', 'NRC5A'], ['B13', '15', 'T14', 'NRC5A'], ['15', 'B16', 'T14', 'NRC5A'],
    ['B16', '18', 'T14', 'NRC5A'], ['18', '19', 'T14', 'NRC5A'], ['19', '20', 'T14', 'NRC5A'], ['20', 'B20', 'T12', 'NRC5A'], ['B20', '21', 'T12', 'NRC5A'],
    ['21', '22', 'T12E', 'NRC5V'], ['22', '24', 'T12E', 'NRC5V'], ['24', '25', 'T12E', 'NRC5B'], ['25', '26', 'T12E', 'NRC5B'],
    ['26', '27', 'T12E', 'NRC5V'], ['27', '29', 'T12E', 'NRC5V'], ['29', 'B30', 'T12E', 'NRC5B'], ['B30', 'B32', 'T12E', 'NRC5B'], ['B32', '33', 'T12E', 'NRC5B'],
    ['22', '23', 'TIGE', 'NRC5B'], ['27', '28', 'TIGE', 'NRC5B'],
  ];
  for (const [a, b, sec, mat] of line) {
    m.components.push({ type: 'pipe', n1: a, n2: b, dx: (P[b][0] - P[a][0]) * IN, dy: (P[b][1] - P[a][1]) * IN, dz: (P[b][2] - P[a][2]) * IN, section: sec, material: mat, T1: 20, P1: 0 });
  }
  // coudes : rayon de 21 in sur la ligne de 14 in, de 18 in sur celle de 12,75 in
  for (const node of ['B2', 'B4', 'B6', 'B7', 'B9', 'B13', 'B16']) m.components.push({ type: 'bend', node, radiusType: '', radius: 21 * IN, t: '', divisions: '' });
  for (const node of ['B20', 'B30', 'B32']) m.components.push({ type: 'bend', node, radiusType: '', radius: 18 * IN, t: '', divisions: '' });
  // masses (lb·s²/in) : nœuds 4, 7, 10, 11, 12, 13, 15, 18, 22 et 27 (robinets), 23 et 28 (têtes de tige), 25, 31
  const masses = [['B4A', 2.81159], ['B6B', 4.04317], ['B9B', 2.54889], ['11', 1.40629], ['12', 1.45029], ['B13A', 1.86849], ['15', 2.85658], ['18', 2.02459],
    ['22', 6.78566], ['23', 0.63406], ['25', 0.77519], ['27', 6.95386], ['28', 0.63406], ['B30B', 3.73959]];
  for (const [node, v] of masses) m.components.push({ type: 'mass', node, mass: Math.round(v * SLINCH * 1e4) / 1e4, label: '' });
  m.components.push({ type: 'support', node: '1', kind: 'anchor', label: 'A1' }, { type: 'support', node: '33', kind: 'anchor', label: 'A33' });
  // appuis élastiques (lb/in) : nœud, directions, raideur
  const LBIN = LBF / IN; // N/mm par lb/in
  for (const [node, dofs, k, label] of [['B6B', 'DY', 1e7, 'R7'], ['B13A', 'DY', 430, 'R13'], ['18', 'DY DZ', 1e7, 'R18'], ['25', 'DY', 800, 'R25'], ['B30B', 'DY', 600, 'R31']]) {
    m.components.push({ type: 'support', node, kind: 'custom', dofs, stiffness: Math.round(k * LBIN * 1e4) / 1e4, preload: '', imposed: '', label });
  }
  // spectre du problème : période (s), accélération (in/s²)
  const table = [[0.001, 37.0944], [0.025, 37.0944], [0.085, 46.368], [0.14, 115.92], [0.155, 309.12], [0.1551, 425.04], [0.19, 425.04], [0.191, 185.472], [0.2, 115.92], [0.25, 46.368], [0.33, 27.8208], [0.6, 9.2736], [1, 4.6368]];
  const points = table.map(([T, a]) => [Math.round(1e5 / T) / 1e5, Math.round((a / G_IN) * 1e6) / 1e6]).sort((a, b) => a[0] - b[0]);
  m.loadCases = [
    {
      id: 'S1',
      type: 'seismic',
      label: t('Séisme (NUREG/CR-1677)'),
      enabled: true,
      method: 'spectral',
      dampingLaw: 'constant',
      damping: 2,
      // onze modes : le douzième est à 49,6 Hz
      cutoff: 42,
      maxModes: 60,
      modal: 'SRSS',
      directional: 'SRSS',
      rigid: 'none',
      interp: 'period',
      sameHorizontal: true,
      missingMass: false,
      levels: [{ level: 'C', enabled: true, factor: 1 }],
      spectra: Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, { factor: d === 'Y' ? 0.667 : 1, points: points.map((q) => [...q]) }])),
    },
  ];
  return ensureIds(m);
}

/**
 * Ligne BM3 de NUREG/CR-6645 (Morante, Wang, BNL, 1999), reprise par Code_Aster
 * SDLL149 et le manuel de vérification ANSYS : trois diamètres, dix coudes, trois
 * ancrages, sept appuis élastiques ; spectre à 1 % suivant X, 14 modes, SRSS et
 * masse manquante (accélération à période nulle 0,54 g). Modèle à masses
 * concentrées aux 38 nœuds du rapport (tubes droits non subdivisés).
 * Repères : nœuds du rapport ; chaque coude porte le numéro de son premier nœud
 * (coude B7 : nœuds 7 = B7A et 8 = B7B).
 */
export function bm3({ density3 = 1.2908e-3 } = {}) {
  const m = emptyModel();
  m.meta.title = t('NUREG/CR-6645 – ligne BM3 (spectral, masse manquante)');
  m.meta.notes = t('Benchmark NRC (BNL, 1999 ; Code_Aster SDLL149 ; ANSYS VM-NR6645). Coude Bn : nœuds n = BnA et n+1 = BnB. Masses volumiques équivalentes (tube plein), masses concentrées aux nœuds du rapport. Spectre à 1 % suivant X, 14 modes, SRSS + masse manquante. Références : fréquences 2,91 / 4,39 / 5,52 / 5,70 / 6,98 / 7,34 / 7,88 / 10,30 / 11,06 / 11,23 / 11,50 / 12,43 / 13,88 / 16,12 Hz. La vérification RCC-M n’a pas de sens ici (contrainte admissible fictive).');
  m.settings = { ...m.settings, vertical: 'Z', meshMaxLength: 50000, bendDivisionAngle: 15 };
  const E = 2.9e7 * PSI;
  const rho = (v) => Math.round(v * (SLINCH / (IN / 1000) ** 3) * 10) / 10; // lb·s²/in⁴ → kg/m³
  m.materials = [material('M1', t('BM3 – section 1 (masse volumique équivalente)'), E, rho(1.043e-3)), material('M2', t('BM3 – section 2'), E, rho(1.107e-3)), material('M3', t('BM3 – section 3'), E, rho(density3))];
  m.sections = [section('S1', t('Tube 3,5" × 0,216"'), 3.5 * IN, 0.216 * IN), section('S2', t('Tube 4,5" × 0,237"'), 4.5 * IN, 0.237 * IN), section('S3', t('Tube 8,625" × 0,322"'), 8.625 * IN, 0.322 * IN)];
  const p1 = pipe({ section: 'S1', material: 'M1', T1: 20, P1: 0 });
  const p2 = pipe({ section: 'S2', material: 'M2', T1: 20, P1: 0 });
  const p3 = pipe({ section: 'S3', material: 'M3', T1: 20, P1: 0 });
  m.components.push(
    // ligne 3,5" : ancrage 1 → nœud 21
    p1('1', 'B2', [19.5, 0, 0]),
    p1('B2', '4', [0, -180, 0]),
    p1('4', 'B5', [0, -24, 0]),
    p1('B5', 'B7', [0, 0, 144]),
    p1('B7', '9', [76.5, 0, 0]),
    p1('9', '10', [158, 0, 0]),
    p1('10', '11', [79, 0, 0]),
    p1('11', '12', [78, 0, 0]),
    p1('12', 'B13', [76.5, 0, 0]),
    p1('B13', '15', [0, 0, 48]),
    p1('15', 'B16', [0, 0, 48]),
    p1('B16', '18', [87.5, 0, 0]),
    p1('18', 'B19', [152.5, 0, 0]),
    p1('B19', '21', [0, -60, 0]),
    // ligne 4,5" : nœud 21 → ancrage 31
    p2('21', '22', [0, 0, -35]),
    p2('22', 'B23', [0, 0, -21]),
    p2('B23', '25', [26, 0, 0]),
    p2('25', 'B26', [98, 0, 0]),
    p2('B26', '28', [0, 0, -24]),
    p2('28', 'B29', [0, 0, -24]),
    p2('B29', '31', [0, -96, 0]),
    // ligne 8,625" : nœud 21 → ancrage 38
    p3('21', '32', [0, 0, 15]),
    p3('32', '33', [0, 0, 15]),
    p3('33', '34', [0, 0, 36]),
    p3('34', 'B35', [0, 0, 120]),
    p3('B35', '37', [120, 0, 0]),
    p3('37', '38', [108, 0, 0]),
  );
  const bends = [['B2', 4.5], ['B5', 4.5], ['B7', 4.5], ['B13', 4.5], ['B16', 4.5], ['B19', 4.5], ['B23', 6], ['B26', 6], ['B29', 6], ['B35', 12]];
  for (const [node, R] of bends) m.components.push({ type: 'bend', node, radiusType: '', radius: R * IN, t: '', divisions: '' });
  for (const [node, label] of [['1', 'A1'], ['31', 'A31'], ['38', 'A38']]) m.components.push({ type: 'support', node, kind: 'anchor', label });
  // appuis élastiques (lb/in) : nœud du rapport → [repère du modèle, directions, raideur]
  const K = (v) => Math.round(v * (LBF / IN) * 100) / 100;
  const springs = [
    ['4', 'DX DZ', 1e8, 'R4'],
    ['B7A', 'DY', 1e8, 'R7'],
    ['11', 'DY', 1e8, 'R11Y'],
    ['11', 'DZ', 1e5, 'R11Z'],
    ['15', 'DX', 1e5, 'R15'],
    ['B16B', 'DY', 1e8, 'R17Y'],
    ['B16B', 'DZ', 1e5, 'R17Z'],
    ['B23A', 'DX', 1e5, 'R23X'],
    ['B23A', 'DY', 1e8, 'R23Y'],
    ['B35B', 'DY', 1e8, 'R36Y'],
    ['B35B', 'DZ', 1e5, 'R36Z'],
  ];
  for (const [node, dofs, k, label] of springs) m.components.push({ type: 'support', node, kind: 'custom', stiffness: K(k), preload: '', dofs, imposed: '', label });
  const f = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3, 3.15, 3.3, 3.45, 3.6, 3.8, 4, 4.2, 4.4, 4.6, 4.8, 5, 5.25, 5.5, 5.75, 6, 6.25,
    6.5, 6.75, 7, 7.25, 7.5, 7.75, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 16, 17, 18, 20, 22, 25, 28, 31, 34];
  const a = [0.06, 0.13, 0.13, 0.2, 0.35, 0.39, 0.37, 0.41, 0.76, 0.64, 0.59, 0.91, 1.03, 1.46, 0.95, 0.91, 1.61, 1.92, 1.57, 1.18, 2.65, 2.85, 3.26, 4.47, 4.75, 5.29, 7.44, 4.27, 4.61, 4.13, 3.96, 4.05, 2.44, 2.09, 2.29, 1.52, 1.34, 1.37, 1.36,
    1.31, 1.69, 1.27, 1.04, 0.76, 0.76, 0.69, 0.7, 0.74, 0.7, 0.67, 0.66, 0.61, 0.75, 0.6, 0.69, 0.61, 0.7, 0.59, 0.61, 0.56, 0.59, 0.59, 0.59, 0.58, 0.59, 0.58, 0.55, 0.56, 0.55, 0.55, 0.55, 0.54, 0.54, 0.54, 0.54];
  m.loadCases = [
    {
      id: 'S1',
      type: 'seismic',
      label: t('Séisme X (BM3)'),
      enabled: true,
      method: 'spectral',
      dampingLaw: 'constant',
      damping: 1,
      cutoff: 17,
      maxModes: 60,
      modal: 'SRSS',
      directional: 'SRSS',
      rigid: 'none',
      interp: 'loglog',
      sameHorizontal: false,
      missingMass: true,
      levels: [{ level: 'C', enabled: true, factor: 1 }],
      spectra: { X: { factor: 1, points: f.map((x, k) => [x, a[k]]) }, Y: { factor: 0, points: [] }, Z: { factor: 0, points: [] } },
    },
  ];
  return ensureIds(m);
}

/**
 * SDLL14 (guide VPCS, AFNOR 1990 ; Code_Aster V2.02.014) : modes de vibration
 * d'un coude mince à 90° (R = 1 m, tube 20 × 2 mm) prolongé par deux bras droits
 * de longueur l, encastré aux extrémités C et D, appuyé aux raccords A et B
 * (déplacements transverses nuls). Coude dans le plan XY, Z hors plan.
 * @param l longueur des bras (mm) : 2000 (référence), 600 ou 0
 */
export function sdll14({ l = 2000 } = {}) {
  const m = emptyModel();
  m.meta.title = t('SDLL14 – modes de vibration d’un coude mince (VPCS)');
  m.meta.notes = t('Cas du guide de validation AFNOR/SFM (VPCS), repris par Code_Aster V2.02.014. Coude R = 1 m entre A (= VA) et B (= VB), bras de 2 m, encastrements en C et D, appuis transverses en A et B. Fréquences de référence : 17,9 / 24,8 / 25,3 / 27,0 Hz (AFNOR) ; PIPESTRESS : 17,64 / 24,39 / 24,89 / 26,63 Hz ; Code_Aster (poutres) : 17,73 / 24,71 / 25,24 / 27,07 Hz. Le spectre n’est là que pour déclencher l’analyse modale (onglet Résultats, modes propres).');
  m.settings = { ...m.settings, vertical: 'Z', meshMaxLength: 100, bendDivisionAngle: 3 };
  m.materials = [material('ACIER', t('Acier (E = 210 000 MPa, ρ = 7800 kg/m³)'), 210000, 7800)];
  m.sections = [section('T20', t('Tube 20 × 2'), 20, 2)];
  const base = { section: 'T20', material: 'ACIER', T1: 20, P1: 0 };
  m.components.push({ type: 'pipe', n1: 'C', n2: 'V', dx: l + 1000, dy: 0, dz: 0, ...base }, { type: 'pipe', n1: 'V', n2: 'D', dx: 0, dy: -(l + 1000), dz: 0, ...base });
  m.components.push({ type: 'bend', node: 'V', radiusType: '', radius: 1000, t: '', divisions: '' });
  m.components.push({ type: 'support', node: 'C', kind: 'anchor', label: 'C' }, { type: 'support', node: 'D', kind: 'anchor', label: 'D' });
  if (l > 0) {
    m.components.push({ type: 'support', node: 'VA', kind: 'custom', stiffness: '', preload: '', dofs: 'DY DZ', imposed: '', label: 'A' });
    m.components.push({ type: 'support', node: 'VB', kind: 'custom', stiffness: '', preload: '', dofs: 'DX DZ', imposed: '', label: 'B' });
  }
  m.nodeCoords = [{ node: 'C', x: -l, y: 1000, z: 0 }];
  const flat = [[1, 1], [1000, 1]];
  m.loadCases = [
    {
      id: 'S1',
      type: 'seismic',
      label: t('Analyse modale (spectre unité)'),
      enabled: true,
      method: 'spectral',
      dampingLaw: 'constant',
      damping: 2,
      cutoff: l >= 2000 ? 40 : 300,
      maxModes: 60,
      modal: 'CQC',
      directional: 'SRSS',
      rigid: 'none',
      interp: 'loglog',
      sameHorizontal: true,
      missingMass: true,
      levels: [{ level: 'C', enabled: true, factor: 1 }],
      spectra: Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, { factor: 1, points: flat.map((q) => [...q]) }])),
    },
  ];
  return ensureIds(m);
}

/**
 * ASME B31.3-2012, annexe S : exemple 1 (ligne plane DN400 entre deux ancrages, § S301) et
 * exemple 2 (même ligne doublée par symétrie, appui Y+ au nœud 50 qui décolle en service, § S302).
 * Données des tableaux S301.3.1, S301.3.2 et S302.3 ; options de calcul du § S301.3 : raidissement
 * des coudes par la pression, sections nominales pour les raideurs, sections diminuées de la
 * surépaisseur pour S_L, module de référence à 21 °C.
 */
export function b313AppendixS({ example = 2 } = {}) {
  const lift = example === 2;
  const m = emptyModel();
  m.meta.title = lift ? t('Validation – ASME B31.3, annexe S, exemple 2 (appui qui décolle)') : t('Validation – ASME B31.3, annexe S, exemple 1');
  m.meta.notes = lift
    ? t('ASTM A106 Gr. B, DN400 × 9,53 mm, calorifuge 127 mm, eau ; cas de service 1 : 288 °C, 3 795 kPa. L’appui du nœud 50 décolle en service : la contrainte S_L est vérifiée aussi appui retiré (condition 3 du tableau S302.6.2.1), où elle dépasse S_h au nœud 20.')
    : t('ASTM A106 Gr. B, DN400 × 9,53 mm, calorifuge 127 mm, eau ; 260 °C, 3 450 kPa.');
  Object.assign(m.settings, { vertical: 'Y', tRef: 20, thermalModulus: 'cold', allowances: true, bendInnerPoints: true, solver: lift ? 'nonlinear' : 'linear' });
  m.code = { id: 'b31-3', params: { pressureCorrection: true, cycles: 7000 } };
  // dilatation totale depuis 21 °C (tableau C-1, acier au carbone) : 3,62 in/100 ft à 500 °F et
  // 4,11 in/100 ft à 550 °F, soit 3,0155 et 3,4236 mm/m ; coefficients moyens depuis 20 °C
  m.materials = [
    {
      id: 'A106B',
      name: 'ASTM A106 Gr. B',
      density: 7833.4,
      nu: 0.3,
      table: [
        { T: 20, E: 203400, alpha: 11.5, S: 138, Sy: 241 },
        { T: 204, E: 203400, alpha: 12.2, S: 138, Sy: 241 },
        { T: 260, E: 203400, alpha: 3015.5 / 240, S: 130.3, Sy: 241 },
        { T: 288, E: 203400, alpha: 3423.6 / 268, S: 124.8, Sy: 241 },
        { T: 316, E: 203400, alpha: 13.0, S: 119.3, Sy: 241 },
      ],
    },
  ];
  m.sections = [{ id: 'DN400', name: t('DN400 (NPS 16) Sch 30 (406,4 × 9,53)'), od: 406.4, t: 9.53, millTol: 12.5, corrosion: 1.59, fluidDensity: 1000, insulThk: 127, insulDensity: 176 }];
  const cond = { section: 'DN400', material: 'A106B', T1: lift ? 288 : 260, P1: lift ? 3.795 : 3.45 };
  const half = [
    ['10', '15', 6100, 0],
    ['15', '20', 6100, 0],
    ['20', '30', 3050, 0],
    ['30', '40', 0, 6100],
    ['40', '45', 3050, 0],
    ['45', '50', 6100, 0],
  ];
  // exemple 2 : seconde moitié, symétrique de la première par rapport au nœud 50
  const mirror = [
    ['50', '145', 6100, 0],
    ['145', '140', 3050, 0],
    ['140', '130', 0, -6100],
    ['130', '120', 3050, 0],
    ['120', '115', 6100, 0],
    ['115', '110', 6100, 0],
  ];
  for (const [n1, n2, dx, dy] of lift ? [...half, ...mirror] : half) m.components.push({ type: 'pipe', n1, n2, dx, dy, dz: 0, ...cond });
  for (const node of lift ? ['30', '40', '140', '130'] : ['30', '40']) m.components.push({ type: 'bend', node, radiusType: '', radius: 609.6, t: '', divisions: '' });
  m.components.push({ type: 'support', node: '10', kind: 'anchor', label: t('Ancrage 10') });
  m.components.push({ type: 'support', node: '20', kind: 'clamp', label: 'Y 20' });
  if (lift) {
    m.components.push({ type: 'support', node: '50', kind: 'rest', label: 'Y+ 50' });
    m.components.push({ type: 'support', node: '120', kind: 'clamp', label: 'Y 120' });
    m.components.push({ type: 'support', node: '110', kind: 'anchor', label: t('Ancrage 110') });
  } else {
    m.components.push({ type: 'support', node: '50', kind: 'anchor', label: t('Ancrage 50') });
  }
  m.loadCases = m.loadCases.filter((c) => c.type !== 'seismic');
  return ensureIds(m);
}
