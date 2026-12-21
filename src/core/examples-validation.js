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

// Spectre des problèmes 1, 2 et 3 de NUREG/CR-1677 vol. 1 : période (s), accélération (in/s²).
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

/** Cas sismique commun aux problèmes 3 et 7 : SRSS des modes et des directions, sans masse manquante. */
const nureg1677Seismic = (cutoff, spectra) => ({
  id: 'S1',
  type: 'seismic',
  label: t('Séisme (NUREG/CR-1677)'),
  enabled: true,
  method: 'spectral',
  dampingLaw: 'constant',
  damping: 2,
  cutoff,
  maxModes: 60,
  modal: 'SRSS',
  directional: 'SRSS',
  rigid: 'none',
  interp: 'period',
  sameHorizontal: true,
  missingMass: false,
  levels: [{ level: 'C', enabled: true, factor: 1 }],
  spectra,
});

/**
 * NUREG/CR-1677 vol. 1, problème 3 : extension du problème 1 avec un piquage, deux supports à
 * ressort, trois appuis raides dont un incliné, trois extrémités (nœud 17 rotulé) ; tube à masse
 * répartie, 350 psi raidissant les coudes, dix modes, spectre du problème 1.
 * Données du listing du rapport (p. 81 à 90) :
 *  - la masse répartie (5,639·10⁻³ lb·s²/in par pouce) est concentrée aux nœuds du rapport, par
 *    moitié de chaque élément, comme dans EPIPE ; le tube est donc sans masse ici ;
 *  - l'appui incliné du nœud 15, direction (−1 ; 1 ; 1,4), est une bielle : un barreau de 40 in,
 *    de raideur axiale 10⁸ lb/in et de flexion négligeable, ancré au nœud 29.
 * Le rapport se contredit sur les ressorts des nœuds 11 et 13. Sa première table des nœuds les met
 * suivant Y ; la seconde (« generated nodal data ») échange les nœuds 27 et 28, ce qui les couche à
 * 1,4° de Z. Ses fréquences (7,118 Hz…) viennent des ressorts suivant Z, ses déplacements et
 * réactions des ressorts suivant Y. Les ressorts sont ici suivant Y (figure 3.1) ; les fréquences
 * correspondantes sont celles du jeu de vérification ANSYS vm-nr1677-1-3a (9,360 Hz…).
 * Repères : nœuds du rapport ; coudes 3, 4, 5 = B3A, B3M, B3B ; 7, 8, 9 = B7A, B7M, B7B ;
 * 14 = B14A ; 19 = B19A, 20 = B19B. Axes du rapport (Y vertical).
 */
export function nureg1677p3() {
  const m = emptyModel();
  m.meta.title = t('NUREG/CR-1677 vol. 1, problème 3 – ligne à piquage et appui incliné');
  m.meta.notes = t('Benchmark NRC (BNL, 1980). Tube 7,288" × 0,241", quatre coudes de rayon 36,3 in raidis par 350 psi, piquage au nœud 12, masse de 1,518 lb·s²/in au nœud 18 ; ressorts verticaux aux nœuds 11 et 13, appuis raides aux nœuds 7 (Z), 9 (X) et 15 (incliné, représenté par une bielle), nœud 17 rotulé. Masse répartie concentrée aux nœuds du rapport ; spectre du problème 1, facteurs X = 1, Y = 0,667, Z = 1 ; 10 modes, SRSS, sans masse manquante. Références : fréquences 9,36 / 12,71 / 15,38 / 17,80 / 21,60 / 25,10 / 32,03 / 38,07 / 40,29 / 48,90 Hz ; déplacements et réactions du rapport. Les fréquences imprimées dans le rapport (7,118 Hz…) sont celles d’un autre calcul, aux ressorts couchés suivant Z. La vérification RCC-M n’a pas de sens ici (contrainte admissible fictive).');
  m.code = { id: 'rccm-c', params: { ...m.code.params, pressureCorrection: true } };
  m.settings = { ...m.settings, vertical: 'Y', meshMaxLength: 5000, bendDivisionAngle: 5 };
  // bielle : raideur axiale K, longueur L, barreau plein d'aire K·L/E
  const [K, L, E] = [1e8, 40, 1e15];
  const rod = 2 * Math.sqrt((K * L) / E / Math.PI);
  m.materials = [material('NRC3', t('Matériau du problème 3 (E = 24·10⁶ psi, masse aux nœuds)'), 24e6 * PSI, 0), material('BIELLE', t('Bielle de l’appui incliné (raideur 10⁸ lb/in, sans masse)'), E * PSI, 0)];
  // admissible fictive à l'échelle de cette section minuscule : la bielle ne pilote pas le taux de travail
  for (const row of m.materials[1].table) row.S = row.Sy = 1e9;
  m.sections = [section('P3', t('Tube 7,288" × 0,241"'), 7.288 * IN, 0.241 * IN), section('BIELLE', t('Bielle de l’appui incliné'), rod * IN, 0.499 * rod * IN)];
  const p = pipe({ section: 'P3', material: 'NRC3', T1: 20, P1: 350 * PSI });
  m.components.push(
    p('1', '2', [0, 54.45, 0]), p('2', 'B3', [0, 90.75, 0]), p('B3', '6', [54.15, 0, 0]), p('6', 'B7', [54.15, 0, 0]),
    p('B7', '10', [0, 0, 56.8]), p('10', '11', [0, 0, 20.5]), p('11', '12', [0, 0, 20.5]), p('12', '13', [0, 0, 20.5]),
    p('13', 'B14', [0, 0, 106.8]), p('B14', '15', [0, 36.3, 0]), p('15', '16', [0, 54.5, 0]), p('16', '17', [0, 54, 0]),
    p('12', '18', [40, 0, 0]), p('18', 'B19', [76.3, 0, 0]), p('B19', '21', [0, 0, -77.8]),
  );
  const n = Math.hypot(1, 1, 1.4);
  m.components.push(pipe({ section: 'BIELLE', material: 'BIELLE', T1: 20, P1: 0 })('15', '29', [-L / n, L / n, (1.4 * L) / n]));
  for (const node of ['B3', 'B7', 'B14', 'B19']) m.components.push({ type: 'bend', node, radiusType: '', radius: 36.3 * IN, t: '', divisions: '' });
  // masse répartie concentrée aux nœuds : [de, à, longueur (in)] des éléments du rapport
  const arc = (36.3 * Math.PI) / 2;
  const elements = [
    ['1', '2', 54.45], ['2', 'B3A', 54.45], ['B3A', 'B3M', arc / 2], ['B3M', 'B3B', arc / 2], ['B3B', '6', 17.85], ['6', 'B7A', 17.85], ['B7A', 'B7M', arc / 2], ['B7M', 'B7B', arc / 2],
    ['B7B', '10', 20.5], ['10', '11', 20.5], ['11', '12', 20.5], ['12', '13', 20.5], ['13', 'B14A', 70.5], ['B14A', '15', arc], ['15', '16', 54.5], ['16', '17', 54],
    ['12', '18', 40], ['18', 'B19A', 40], ['B19A', 'B19B', arc], ['B19B', '21', 41.5],
  ];
  const lumped = new Map([['18', 1.518]]);
  for (const [a, b, len] of elements) for (const node of [a, b]) lumped.set(node, (lumped.get(node) ?? 0) + (5.639e-3 * len) / 2);
  for (const node of ['1', '17', '21']) lumped.delete(node); // extrémités bloquées
  for (const [node, v] of lumped) m.components.push({ type: 'mass', node, mass: Math.round(v * SLINCH * 1e4) / 1e4, label: '' });
  for (const node of ['1', '21', '29']) m.components.push({ type: 'support', node, kind: 'anchor', label: `A${node}` });
  const LBIN = LBF / IN; // N/mm par lb/in
  for (const [node, dofs, k, label] of [['17', 'DX DY DZ', '', 'A17'], ['B7A', 'DZ', 1e8, 'R7'], ['B7B', 'DX', 1e8, 'R9'], ['11', 'DY', 1e4, 'R11'], ['13', 'DY', 1e4, 'R13']]) {
    m.components.push({ type: 'support', node, kind: 'custom', dofs, stiffness: k && Math.round(k * LBIN * 1e4) / 1e4, preload: '', imposed: '', label });
  }
  const points = nureg1677Spectrum();
  // dix modes : le onzième est au-delà de 50 Hz
  m.loadCases = [nureg1677Seismic(50, Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, { factor: d === 'Y' ? 0.667 : 1, points: points.map((q) => [...q]) }])))];
  return ensureIds(m);
}

/**
 * NUREG/CR-1677 vol. 1, problème 5 : ligne réelle entre deux ancrages, en tube de 14 in puis de
 * 12,75 in à paroi épaisse, dix coudes, deux robinets avec leur tige, cinq supports intermédiaires ;
 * quatorze masses ponctuelles (tube sans masse répartie), spectre propre au problème, facteurs
 * 1 / 0,667 / 1, onze modes, SRSS des modes et des directions, sans masse manquante.
 * Les robinets sont des tubes épais dont le module est multiplié par trois (pratique de l'époque).
 * Données relevées d'abord dans le modèle du manuel de vérification de ROHR2 (SIGMA
 * Ingenieurgesellschaft, fichier Problem5_1), puis contrôlées sur le listing du rapport (p. 218 à
 * 227), qui confirme les modules et les directions des appuis raides. Trois valeurs en viennent :
 * le module des robinets (75,6·10⁶ psi, soit 3 × 25,2·10⁶), et, là où le modèle ROHR2 diffère, la
 * raideur du ressort du nœud 13 (450 lb/in) et la masse du nœud 25 (0,59369 lb·s²/in).
 * Repères : nœuds du rapport, sauf sur les coudes, où chaque coude porte le numéro de son premier
 * nœud (coude B4 : nœuds 4 = B4A et 5 = B4B). Les coudes B6 et B7 se suivent sans partie droite :
 * le nœud 7 est B6B. De même 2 = B2A, 3 = B2B, 6 = B6A, 8 = B7B, 9 = B9A, 10 = B9B, 13 = B13A,
 * 14 = B13B, 16 = B16A, 17 = B16B, 30 = B30A, 31 = B30B, 32 = B32A. Axes du rapport (Y vertical).
 */
export function nureg1677p5() {
  const m = emptyModel();
  m.meta.title = t('NUREG/CR-1677 vol. 1, problème 5 – ligne à deux robinets');
  m.meta.notes = t('Benchmark NRC (BNL, 1980), tiré d’une ligne réelle. Tube 14" × 0,438" puis 12,75" × 1,312", dix coudes, deux robinets (tubes épais à module triplé) avec leur tige, ancrages aux nœuds 1 et 33, appuis raides aux nœuds 7 (Y) et 18 (Y, Z), ressorts verticaux aux nœuds 13, 25 et 31 ; tube sans masse, 14 masses ponctuelles. Spectre du problème (interpolation linéaire en période), facteurs X = 1, Y = 0,667, Z = 1 ; 11 modes, SRSS, sans masse manquante. Références : fréquences 4,036 / 4,257 / 9,116 / 11,19 / 17,11 / 18,17 / 22,38 / 27,19 / 28,01 / 37,98 / 40,97 Hz ; déplacements des nœuds 8 (B7B), 15 et 23. Nœuds des coudes : 4 = B4A, 5 = B4B, 7 = B6B, etc. La vérification RCC-M n’a pas de sens ici (contrainte admissible fictive).');
  m.settings = { ...m.settings, vertical: 'Y', meshMaxLength: 5000, bendDivisionAngle: 5 };
  m.materials = [
    material('NRC5A', t('Ligne de 14" (E = 26,2·10⁶ psi, sans masse)'), 26.2e6 * PSI, 0),
    material('NRC5B', t('Tube épais de 12,75" et tiges (E = 25,2·10⁶ psi, sans masse)'), 25.2e6 * PSI, 0),
    material('NRC5V', t('Corps de robinet (module triplé : 75,6·10⁶ psi, sans masse)'), 75.6e6 * PSI, 0),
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
    ['22', 6.78566], ['23', 0.63406], ['25', 0.59369], ['27', 6.95386], ['28', 0.63406], ['B30B', 3.73959]];
  for (const [node, v] of masses) m.components.push({ type: 'mass', node, mass: Math.round(v * SLINCH * 1e4) / 1e4, label: '' });
  m.components.push({ type: 'support', node: '1', kind: 'anchor', label: 'A1' }, { type: 'support', node: '33', kind: 'anchor', label: 'A33' });
  // appuis élastiques (lb/in) : nœud, directions, raideur
  const LBIN = LBF / IN; // N/mm par lb/in
  for (const [node, dofs, k, label] of [['B6B', 'DY', 1e7, 'R7'], ['B13A', 'DY', 450, 'R13'], ['18', 'DY DZ', 1e7, 'R18'], ['25', 'DY', 800, 'R25'], ['B30B', 'DY', 600, 'R31']]) {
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
 * NUREG/CR-1677 vol. 1, problème 7 : réseau réel à quatre branches et cinq ancrages, en
 * tube de 4 in et de 3 in, treize coudes, huit vannes (tubes à module triplé), quatre ressorts de
 * 1 lb/in et deux appuis raides ; vingt-trois masses ponctuelles (tube sans masse répartie), un
 * spectre horizontal et un spectre vertical, vingt-deux modes, sans masse manquante.
 * Données du listing du rapport (p. 331 à 346), identiques à celles du jeu de vérification ANSYS
 * vm-nr1677-1-7a. Les ancrages intermédiaires (10⁹ lb/in, 10¹¹ in·lb/rad) sont pris rigides.
 * Le rapport ajoute en valeur absolue les modes distants de moins de 10 % ; l'application donne la
 * SRSS, et le test recompose les deux solutions du rapport (7a et 7b) à partir des modes.
 * Repères : nœuds du rapport ; chaque coude porte le numéro de son premier nœud (B2 : nœuds
 * 2 = B2A et 4 = B2B ; B31 : 31 et 33…). Axes du rapport (Y vertical).
 */
export function nureg1677p7() {
  const m = emptyModel();
  m.meta.title = t('NUREG/CR-1677 vol. 1, problème 7 – réseau à cinq ancrages');
  m.meta.notes = t('Benchmark NRC (BNL, 1980), tiré d’une installation réelle. Tubes 4,5" × 0,337" et 3,5" × 0,300", treize coudes, huit vannes (module triplé), cinq ancrages, deux appuis raides verticaux aux nœuds 20 et 110, quatre ressorts de 1 lb/in ; tube sans masse, 23 masses ponctuelles. Un spectre horizontal et un spectre vertical (interpolation linéaire en période), facteurs 1 ; 22 modes, SRSS, sans masse manquante. Références : fréquences 5,034 / 7,813 / 8,193 / 8,977 / 9,312 / 9,895 / 13,22 / 14,96 / 15,07 / 17,75 Hz, etc., jusqu’à 48,09 Hz. Le rapport regroupe les modes voisins (somme en valeur absolue) : certains de ses déplacements sont plus grands que ceux de la SRSS. La vérification RCC-M n’a pas de sens ici (contrainte admissible fictive).');
  m.settings = { ...m.settings, vertical: 'Y', meshMaxLength: 5000, bendDivisionAngle: 5 };
  m.materials = [
    material('NRC7', t('Tube du problème 7 (E = 27·10⁶ psi, sans masse)'), 27e6 * PSI, 0),
    material('NRC7V', t('Vannes (module triplé : 81·10⁶ psi, sans masse)'), 81e6 * PSI, 0),
  ];
  m.sections = [section('T4', t('Tube 4,5" × 0,337"'), 4.5 * IN, 0.337 * IN), section('T3', t('Tube 3,5" × 0,300"'), 3.5 * IN, 0.3 * IN)];
  // coordonnées (in) des nœuds et des sommets de coudes (B…) ; Y = H sur la partie horizontale
  const H = -71.04;
  const P = {
    1: [0, 0, 0], B2: [0, -12, 0], 5: [0, -12, -38.04], 6: [0, -12, -54], B6: [0, -12, -60], 10: [0, -36, -60], B11: [0, H, -60], 15: [0, H, -36], B16: [0, H, 0],
    18: [-6, H, 0], 20: [-21.96, H, 0], 25: [-57.96, H, 0], 30: [-117, H, 0], 60: [-165, H, 0], 65: [-213, H, 0], 70: [-255, H, 0],
    B31: [-141, H, -24], 35: [-141, H, -46.56], 40: [-141, H, -82.56], B41: [-141, H, -106.56], 44: [-136.5, H, -106.56], 45: [-122.46, H, -106.56],
    B46: [-92.94, H, -106.56], 50: [-92.94, -91.08, -106.56], 55: [-92.94, -107.04, -106.56],
    B71: [-279, H, -24], 75: [-279, H, -46.56], 80: [-279, H, -82.56], B81: [-279, H, -106.56], 84: [-274.5, H, -106.56], 85: [-260.46, H, -106.56],
    B86: [-230.94, H, -106.56], 90: [-230.94, -91.08, -106.56], 95: [-230.94, -107.04, -106.56],
    98: [-259.08, H, 0], 100: [-263.04, H, 0], 105: [-315, H, 0], 110: [-375, H, 0], B111: [-417, H, 0], 115: [-417, H, -18.12], 120: [-417, H, -78.12],
    B121: [-417, H, -106.68], 124: [-412.5, H, -106.68], 125: [-398.46, H, -106.68], B126: [-368.94, H, -106.68], 130: [-368.94, -91.08, -106.68], 140: [-368.94, -107.04, -106.68],
  };
  // tronçons : [section, nœuds successifs] ; vannes entre les nœuds de VALVES
  const runs = [
    ['T4', '1 B2 5 6 B6 10 B11 15 B16 18 20 25 30 60 65 70 98 100'],
    ['T3', '30 B31 35 40 B41 44 45 B46 50 55'],
    ['T3', '70 B71 75 80 B81 84 85 B86 90 95'],
    ['T3', '100 105 110 B111 115 120 B121 124 125 B126 130 140'],
  ];
  const VALVES = new Set(['5-6', '18-20', '44-45', '50-55', '84-85', '90-95', '124-125', '130-140']);
  for (const [sec, list] of runs) {
    const nodes = list.split(' ');
    for (let k = 1; k < nodes.length; k++) {
      const [a, b] = [nodes[k - 1], nodes[k]];
      m.components.push(pipe({ section: sec, material: VALVES.has(`${a}-${b}`) ? 'NRC7V' : 'NRC7', T1: 20, P1: 0 })(a, b, P[b].map((v, d) => v - P[a][d])));
    }
  }
  for (const node of Object.keys(P).filter((q) => q.startsWith('B'))) {
    m.components.push({ type: 'bend', node, radiusType: '', radius: (['B2', 'B6', 'B11', 'B16'].includes(node) ? 6 : 4.5) * IN, t: '', divisions: '' });
  }
  // masses (lb·s²/in) ; celle du nœud 65, ancré, est sans effet
  const masses = {
    5: 0.47179, 10: 0.37604, 15: 0.40399, 20: 0.35016, 25: 0.22179, 30: 0.33799, 35: 0.14441, 40: 0.26889, 45: 0.29011, 50: 0.12733, 60: 0.22386, 65: 0.2099, 70: 0.2862,
    75: 0.14441, 80: 0.33799, 85: 0.29011, 90: 0.12733, 105: 0.19358, 110: 0.18737, 115: 0.18737, 120: 0.31366, 125: 0.29736, 130: 0.12733,
  };
  for (const [node, v] of Object.entries(masses)) m.components.push({ type: 'mass', node, mass: Math.round(v * SLINCH * 1e4) / 1e4, label: '' });
  for (const node of ['1', '55', '65', '95', '140']) m.components.push({ type: 'support', node, kind: 'anchor', label: `A${node}` });
  const LBIN = LBF / IN; // N/mm par lb/in
  for (const [node, k] of [['10', 1], ['40', 1], ['80', 1], ['120', 1], ['20', 1e9], ['110', 1e9]]) {
    m.components.push({ type: 'support', node, kind: 'custom', dofs: 'DY', stiffness: Math.round(k * LBIN * 1e4) / 1e4, preload: '', imposed: '', label: `R${node}` });
  }
  // spectres : période (s), accélération (g de 386,4 in/s²)
  const horizontal = [[0.01, 0.13], [0.1, 0.13], [0.31, 1.65], [0.35, 0.35], [0.5, 0.55], [0.58, 1.9], [0.805, 1.7], [0.9, 0.45], [1, 0.18], [1.1, 0.1], [1.2, 0.07]];
  const vertical = [[0.01, 0.2], [0.1, 0.2], [0.22, 0.3], [0.32, 1], [0.37, 2.15], [0.42, 2.15], [0.52, 2.55], [0.6, 0.6], [0.7, 0.3], [0.8, 0.2], [1.1, 0.12]];
  const points = (table) => table.map(([T, a]) => [Math.round(1e5 / T) / 1e5, Math.round(((a * 386.4) / G_IN) * 1e6) / 1e6]).sort((a, b) => a[0] - b[0]);
  // vingt-deux modes : le vingt-troisième est à 50,2 Hz
  m.loadCases = [nureg1677Seismic(49, { X: { factor: 1, points: points(horizontal) }, Y: { factor: 1, points: points(vertical) }, Z: { factor: 1, points: points(horizontal) } })];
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
