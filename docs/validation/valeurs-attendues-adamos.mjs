// Cas « NL-ADAMOS » : solveur temporel comparé à la méthode ADAMOS de PIPESTRESS (carte PACC), sur les
// mêmes accélérogrammes.
//
// Ligne DN200 plane et horizontale, trois calculs (une seule carte RACC ou PACC par exécution) :
//   0. nl-adamos-0.fre    contrôle : calcul temporel linéaire (RACC), sans butée ;
//   1. nl-adamos.fre      trois butées latérales à jeu, appuis verticaux bilatéraux ;
//   2. nl-adamos-2.fre    trois appuis simples qui décollent, sans butée, séisme vertical × 4, poids par 1 g vertical.
// La ligne est horizontale pour que le poids ne la déplace pas de côté : ADAMOS part du repos, sans le poids.
//
// Le script écrit, à côté de lui :
//   - les trois jeux de données, les fichiers d'accélérations (.comp, .load) et de commandes (.cmd) ;
//   - les deux modèles jumeaux (.json, bouton Ouvrir de l'application) ;
//   - la fiche nl-adamos-valeurs-attendues.md.
// Les accélérations de nl-adamos.load font foi : elles sont relues si le fichier existe, pour que la
// fiche reste comparable aux calculs déjà faits, même si le générateur de l'application change.
//
// Usage : node docs/validation/valeurs-attendues-adamos.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { emptyModel, ensureIds, normalizeModel } from '../../src/core/model.js';
import { accelerogramSets } from '../../src/fem/accelerogram.js';
import { spectrumAt } from '../../src/fem/spectral.js';
import { runAnalysis } from '../../src/analysis.js';
import { checkDeck } from './valeurs-attendues-collecteur.mjs';
import { emulateAdamos } from './emulation-adamos.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));

// ---------------------------------------------------------------------------------------
// Modèle
// ---------------------------------------------------------------------------------------

/** Tubes droits : nœuds, longueurs suivant X et Y (mm). Coudes de rayon 305 mm aux nœuds 30 et 50. */
const PIPES = [['10', '20', 4000, 0], ['20', '30', 4000, 0], ['30', '40', 0, 3500], ['40', '50', 0, 3500], ['50', '60', 4000, 0], ['60', '70', 4000, 0]];
const BENDS = { 30: '31', 50: '51' }; // nœud du coude → point de sortie dans le jeu de données
const RADIUS = 305;
const RESTS = [['A1', '20'], ['A2', '40'], ['A3', '60']];
const REST_STIFFNESS = 50; // kN/mm
/** Butées : repère, nœud, direction, jeux côté − et côté + (mm). B2 est dissymétrique pour contrôler le sens. */
const STOPS = [['B1', '20', 'DY', 3, 3], ['B2', '40', 'DX', 2, 6], ['B3', '60', 'DY', 4, 4]];
const STOP_STIFFNESS = 20; // kN/mm
const DAMPING = 5; // %
const CUTOFF = 100; // Hz
const LIFT_FACTOR = 4; // séisme vertical du second passage
/** Appuis simples (cartes GAPR), mm : jeu vers le bas (nul, le calcul ne converge pas) et course libre vers le haut. */
const REST_GAP = 0.001, REST_TRAVEL = 200;
/** Réglages des cartes PACC : les seuls essayés avec lesquels les appuis simples convergent (comparaison-adamos.md § 5). */
const PACC_CUTOFF = 300; // Hz
const PACC_TOLERANCES = 'IT=999 E1=0.001 E2=1. E3=.00001 E4=10000.';
/** Second passage : 1 g vertical établi en 2 s, maintenu 0,5 s, puis séisme. */
const RAMP = 2, HOLD = 0.5; // s
const RUNS = [['nl-adamos-0', 'nl-adamos'], ['nl-adamos', 'nl-adamos'], ['nl-adamos-2', 'nl-adamos-2']]; // jeu de données, fichier THACC

/**
 * Modèle jumeau.
 * @param record  accélérations { dt, X, Y, Z } (g)
 * @param stops   butées à jeu (vide : aucune)
 * @param lift    appuis simples qui décollent, au lieu d'appuis bilatéraux
 * @param rests   faux : sans appui vertical (modal du second jeu de données)
 */
function twin({ record, stops = [], lift = false, rests = true, title = '', notes = '' }) {
  const m = emptyModel();
  Object.assign(m.meta, { title, notes });
  Object.assign(m.settings, { solver: 'transient', bendInnerPoints: false });
  m.sections = [{ id: 'DN200', name: 'DN200 (219,1 × 8,18)', od: 219.1, t: 8.18, millTol: 12.5, corrosion: 0, fluidDensity: 1000, insulThk: 0, insulDensity: 0 }];
  for (const [n1, n2, dx, dy] of PIPES) m.components.push({ type: 'pipe', n1, n2, dx, dy, dz: 0, section: 'DN200', material: 'P265GH', T1: 20, P1: 3 });
  for (const node of Object.keys(BENDS)) m.components.push({ type: 'bend', node, radiusType: '', radius: RADIUS, t: '', divisions: '' });
  m.components.push({ type: 'support', node: '10', kind: 'anchor', label: 'PF1' }, { type: 'support', node: '70', kind: 'anchor', label: 'PF2' });
  if (rests) {
    for (const [label, node] of RESTS) {
      m.components.push({ type: 'support', node, ...(lift ? { kind: 'rest' } : { kind: 'custom', dofs: 'DZ' }), stiffness: REST_STIFFNESS * 1000, label });
    }
  }
  for (const [label, node, dofs, a, b] of stops) m.components.push({ type: 'support', node, kind: 'custom', dofs, gap: `${a}/${b}`, stiffness: STOP_STIFFNESS * 1000, label });
  m.loadCases = m.loadCases.filter((c) => c.type !== 'seismic');
  m.loadCases.push({ type: 'seismic', id: 'E1', label: 'Séisme (accélérations importées)', active: true, signals: 'imported', records: [record], interp: 'linlin', damping: DAMPING, cutoff: CUTOFF });
  return ensureIds(normalizeModel(m));
}

// ---------------------------------------------------------------------------------------
// Accélérations
// ---------------------------------------------------------------------------------------

const SPECTRUM = [[0.5, 0.1], [1, 0.25], [2, 0.6], [3, 1], [8, 1], [15, 0.55], [33, 0.3], [50, 0.3]]; // Hz, g
const SERIES = { X: 'ACCX', Y: 'ACCY', Z: 'ACCZ' };
const LOAD_FILE = `${HERE}nl-adamos.load`;

/** Accélérations du cas, 10 s au pas de 5 ms, compatibles avec le spectre (Z : 2/3). */
function newRecord() {
  const dt = 0.005;
  const target = (k) => (f) => k * spectrumAt(SPECTRUM, f, 'linlin');
  const set = accelerogramSets({ spectra: { X: target(1), Y: target(1), Z: target(2 / 3) }, count: 1, fMin: 0.5, fMax: 33, xi: DAMPING / 100, duration: 10, dt })[0];
  const values = (d) => Array.from(set[d].a, (x, i) => (i === 0 ? 0 : +x.toFixed(5)));
  return { name: 'nl-adamos', dt, X: values('X'), Y: values('Y'), Z: values('Z') };
}

/**
 * Accélérations du second passage : ADAMOS part du repos, sans le poids ; celui-ci est donc appliqué par une
 * accélération verticale de 1 g établie progressivement, sur laquelle le séisme (vertical × 4) se superpose ensuite.
 */
function withWeight(record) {
  const { dt } = record, up = Math.round(RAMP / dt), before = up + Math.round(HOLD / dt);
  const series = (a, factor, g) => [
    ...Array.from({ length: before }, (_, i) => (i < up ? g * 0.5 * (1 - Math.cos((Math.PI * i) / up)) : g)),
    ...a.map((x) => g + factor * x),
  ].map((x) => +x.toFixed(5));
  return { name: 'nl-adamos-2', dt, X: series(record.X, 1, 0), Y: series(record.Y, 1, 0), Z: series(record.Z, LIFT_FACTOR, 1) };
}

/** Fichier LOAD : une série par direction, couples temps (s) – accélération (g). */
function loadText(record, title = 'NL-ADAMOS : ACCELERATIONS DES SUPPORTS (G), PAS DE 0.005 S') {
  const out = [`* ${title}`, '* COUPLES TEMPS (S) - VALEUR, QUATRE PAR LIGNE'];
  for (const [d, id] of Object.entries(SERIES)) {
    out.push(`TFUN   ${id}`);
    const pairs = record[d].map((x, i) => `${(i * record.dt).toFixed(3).padStart(8)} ${x.toFixed(5).padStart(9)}`);
    for (let i = 0; i < pairs.length; i += 4) out.push(pairs.slice(i, i + 4).join(' '));
    out.push('  -1.E11');
  }
  return `${out.join('\n')}\n`;
}

function readLoad(text) {
  const record = { name: 'nl-adamos', dt: 0 };
  let list = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('*') || !line.trim() || line.includes('-1.E11')) continue;
    if (line.startsWith('TFUN')) {
      const id = line.trim().split(/\s+/)[1];
      list = record[Object.keys(SERIES).find((d) => SERIES[d] === id)] = [];
      continue;
    }
    const f = line.trim().split(/\s+/).map(Number);
    for (let i = 0; i < f.length; i += 2) {
      if (list.length === 1) record.dt = f[i];
      list.push(f[i + 1]);
    }
  }
  return record;
}

const amplified = (record, k) => ({ ...record, name: `${record.name}-2`, Z: record.Z.map((x) => +(k * x).toFixed(5)) });

/** Fichier COMP : une ligne par direction, niveau de supports 1. */
const componentText = (title) => `${[
  '* NIVEAU  X  Y  Z   SERIE  DECALAGE  FACTEUR  TYPE (A = ACCELERATION)',
  '$THAC5     1     METERS     0.0     1.0',
  title,
  `1    1.0  0.0  0.0    ${SERIES.X}   0.0   1.0   A`,
  `1    0.0  1.0  0.0    ${SERIES.Y}   0.0   1.0   A`,
  `1    0.0  0.0  1.0    ${SERIES.Z}   0.0   1.0   A`,
].join('\n')}\n`;

const fhfileText = () => `${[
  '* A LANCER DEPUIS LE DOSSIER DES FICHIERS ; 80 CARACTERES PAR LIGNE AU PLUS',
  ...[['nl-adamos', 'PASSAGE 1'], ['nl-adamos-2', 'PASSAGE 2, 1 G PUIS SEISME']].flatMap(([name, title]) => [
    `FHFILECOMMAND  NL-ADAMOS ${title}`, `FILE_COMP  ${name}.comp`, `FILE_LOAD  ${name}.load`, `FILE_TAC   ${name}.tac`, 'END', '*']),
].join('\n')}\n`;
const pipestressText = () => `${[
  '* A LANCER DEPUIS LE DOSSIER DES FICHIERS',
  '* SELON LA VERSION, LE PREMIER MOT-CLE EST CONTROL AU LIEU DE PIPESTRESS',
  ...RUNS.flatMap(([name, signal]) => ['PIPESTRESS   1', 'USER_PATH    .\\', `DATA         ${name}.fre`, `THACC        ${signal}.tac`, 'END', '*']),
].join('\n')}\n`;

// ---------------------------------------------------------------------------------------
// Jeux de données
// ---------------------------------------------------------------------------------------

const num = (x, d = 3) => String(+x.toFixed(d)).replace(/^(-?\d+)$/, '$1.');

/** @param pass 0 : linéaire, sans butée ; 1 : butées à jeu ; 2 : appuis simples */
function deck(pass) {
  const linear = pass === 0, lift = pass === 2;
  const L = [];
  const p = (...s) => L.push(...s);
  const pacc = (title) => [`PACC CA=50 EV=1 TY=1 DP=${num(DAMPING)} AR=0 FR=${num(PACC_CUTOFF)}`, `     ${PACC_TOLERANCES}`, `     TI=/${title}/`];
  p(`IDEN JB=1 CD=8 IU=0 OU=0 GR=-Z VA=0 PL=/NL-ADAMOS${lift ? '-2' : linear ? '-0' : ''}/`, 'TITL CV=10 MD=1 HS=1 PR=0 BL=3', `* ${'='.repeat(68)}`);
  if (linear) {
    p('* NL-ADAMOS, PASSAGE 0 : CALCUL TEMPOREL LINEAIRE, BUTEES ABSENTES',
      '*  CAS 1  : POIDS (CONTROLE DU MODELE)',
      '*  CAS 40 : RACC : CONTROLE DES SIGNAUX ET DE L AMORTISSEMENT',
      '* (RACC et PACC sont refuses dans la meme execution : erreur 81)');
  } else if (!lift) {
    p('* NL-ADAMOS, PASSAGE 1 : BUTEES LATERALES A JEU SOUS SEISME',
      '*  CAS 1  : POIDS (CONTROLE DU MODELE)',
      '*  CAS 50 : PACC, METHODE ADAMOS, BUTEES ACTIVES');
  } else {
    p('* NL-ADAMOS, PASSAGE 2 : APPUIS SIMPLES QUI DECOLLENT, SANS BUTEE',
      '*  CAS 1   : CAS DE REFERENCE DE LA CARTE FREQ, SANS AUTRE USAGE (GAPR DE',
      '*            RAIDEUR NULLE : LIGNE TENUE PAR SES SEULS ANCRAGES)',
      '*  CAS 100 : POIDS (NCAS) : CONTROLE DU MODELE',
      '*  CAS 50  : PACC, METHODE ADAMOS : POIDS PAR 1 G VERTICAL, PUIS SEISME',
      '*            VERTICAL X 4 A PARTIR DE 2.5 S');
  }
  p('* FICHIER D ACCELERATIONS : MOT-CLE THACC DU FICHIER DE COMMANDES',
    '* VALEURS ATTENDUES : NL-ADAMOS-VALEURS-ATTENDUES.MD', `* ${'='.repeat(68)}`,
    '* ORDRE IMPOSE : FREQ, LCAS, NCAS, RACC, PACC',
    '* (la carte FREQ ignore les GAPR : raideur nulle en dynamique lineaire)',
    '* RF=1 : module du cas 1 (20 C), obligatoire avec MD=1 (erreur 173 sinon)',
    `FREQ RF=1 FR=${linear ? CUTOFF : PACC_CUTOFF} MP=400 RP=0 TI=/${lift ? 'MODES SANS APPUI VERTICAL' : 'MODES SANS BUTEE'}/`);
  if (linear) {
    p('LCAS CA=1 TY=3 EQ=2 TI=/POIDS + PRESSION/',
      '* FD=0 AR=0 1-9999 : enveloppe dans le temps sur toutes les lignes',
      `RACC CA=40 EV=1 TY=1 CO=0 FX=1 FY=1 FZ=1 SU=0 LO=0 DP=${num(DAMPING)}`,
      '     TI=/TEMPOREL SANS BUTEE/',
      '     FD=0 AR=0 1-9999');
  } else if (!lift) {
    p('LCAS CA=1 TY=3 EQ=2 TI=/POIDS + PRESSION/', ...pacc('ADAMOS BUTEES'));
  } else {
    p('LCAS CA=1 TY=3 EQ=2 TI=/REFERENCE SANS APPUI/',
      'NCAS CA=100 TY=3 EQ=2 TI=/POIDS + PRESSION/', ...pacc('ADAMOS APPUIS SIMPLES'));
  }
  p('', '*----------------------------MATERIAL',
    'MATH CD=100 EX=2 TY=4 TX=350.00 TA=20.00 AL=/P265GH/',
    'MATD TE=20.00     EH=203.00 EX=11.20  SH=118.00 SY=265.00',
    'MATD TE=100.00    EH=198.00 EX=11.70  SH=118.00 SY=226.00',
    'MATD TE=350.00    EH=180.00 EX=13.60  SH=116.00 SY=141.00',
    '', '*----------------------------SECTION',
    '* DN200 219.1 x 8.18, acier seul 42.549 kg par m, plein d eau',
    'CROS CD=1 OD=219.1 WT=8.18 MA=42.549 SO=1',
    '*----------------------------DESIGN AND OPERATING DATA',
    'MATL CD=100', 'DESN TE=20. PR=3', 'OPER CA=1 TE=20. PR=3', ...(lift ? ['OPER CA=100 TE=20. PR=3'] : []),
    '*----------------------------ANCHOR COORDINATES',
    'COOR PT=10 AX=0. AY=0. AZ=0.',
    '*----------------------------PIPING GEOMETRY', 'CROS CD=1', '');
  if (!lift) {
    p(`* appuis A1 A2 A3 : bilateraux verticaux, ${REST_STIFFNESS} kN par mm`);
    if (!linear) p(`* butees B1 B2 B3 : ${STOP_STIFFNESS} kN par mm ; D1 (negatif) et D2 (positif) : jeux en mm`,
      '* B2 dissymetrique (2 mm cote -X, 6 mm cote +X) : controle du sens');
  } else {
    p(`* appuis A1 A2 A3 : ${REST_STIFFNESS} kN par mm vers le bas (K1), libres vers le haut`,
      `* (course de ${REST_TRAVEL} mm, jamais atteinte)`,
      `* jeu de ${REST_GAP} mm au lieu de 0 : sans lui, le calcul ne converge pas a t = 0`);
  }
  p('ANCH PT=10');
  for (const [, node, dx, dy] of PIPES) {
    p(`TANG PT=${node} ${dx ? `DX=${num(dx / 1000)}` : `DY=${num(dy / 1000)}`}`);
    if (BENDS[node]) p(`BRAD PT=${BENDS[node]} RA=${num(RADIUS / 1000)}`);
    const rest = RESTS.find((s) => s[1] === node);
    if (rest) p(lift ? `GAPR PT=${node} DZ=1 D1=${num(-REST_GAP)} D2=${num(REST_TRAVEL)} K1=${num(REST_STIFFNESS)} K2=${num(REST_STIFFNESS)}` : `RSTN PT=${node} DZ=1 SP=${num(REST_STIFFNESS)}`);
    const stop = pass !== 1 ? null : STOPS.find((s) => s[1] === node);
    if (stop) p(`GAPR PT=${node} ${stop[2]}=1 D1=${num(-stop[3])} D2=${num(stop[4])} K1=${num(STOP_STIFFNESS)} K2=${num(STOP_STIFFNESS)}`);
  }
  p('ANCH PT=70', '', 'ENDP');
  return `${L.join('\n')}\n`;
}

// ---------------------------------------------------------------------------------------
// Calculs
// ---------------------------------------------------------------------------------------

/** Grandeurs comparées : repère, rang dans le vecteur des réponses suivies, unité (diviseur). */
function quantities({ mesh }) {
  const nodes = mesh.nodes.length * 6, elements = mesh.elements.length * 12;
  const out = [];
  for (const id of ['20', '40', '60']) {
    const i = mesh.nodes.findIndex((x) => x.label === id);
    for (let a = 0; a < 3; a++) out.push({ id: `${id} D${'XYZ'[a]}`, k: i * 6 + a, unit: 'mm', scale: 1 });
  }
  mesh.supports.forEach((s, i) => {
    const anchor = s.label.startsWith('PF');
    for (let a = 0; a < (anchor ? 6 : 3); a++) out.push({ id: `${s.label} ${a < 3 ? 'F' : 'M'}${'XYZ'[a % 3]}`, k: nodes + elements + i * 6 + a, unit: a < 3 ? 'kN' : 'kN·m', scale: a < 3 ? 1e3 : 1e6 });
  });
  return out;
}

/** Valeurs de l'application pour un modèle : { id → valeur }, avec le résultat complet. */
function solve(model) {
  const result = runAnalysis(model);
  const seismic = result.cases.find((c) => c.type === 'seismic');
  const list = quantities(result);
  const nodes = result.mesh.nodes.length * 6, elements = result.mesh.elements.length * 12;
  const read = (k) => Math.abs(k < nodes ? seismic.u[k] : seismic.supportLoads[k - nodes - elements]);
  return { model, result, seismic, list, values: Object.fromEntries(list.map((q) => [q.id, read(q.k) / q.scale])) };
}

function emulate(run, cutoff) {
  const e = emulateAdamos({ model: run.model, result: run.result, picks: run.list.map((q) => q.k), cutoff });
  return { ...e, values: Object.fromEntries(run.list.map((q, i) => [q.id, e.worst[i] / q.scale])) };
}

const NOTE = 'Modèle jumeau d’un jeu de données de docs/validation (cas « NL-ADAMOS »). Solveur temporel, accélérations importées. ';

function compute(record) {
  const strong = amplified(record, LIFT_FACTOR);
  const first = twin({ record, stops: STOPS, title: 'Cas « NL-ADAMOS » – butées à jeu sous séisme', notes: `${NOTE}Trois butées latérales à jeu, appuis verticaux bilatéraux.` });
  const second = twin({ record: strong, lift: true, title: 'Cas « NL-ADAMOS-2 » – appuis simples qui décollent', notes: `${NOTE}Trois appuis simples, sans butée, séisme vertical × ${LIFT_FACTOR}.` });
  const stops = solve(first), lift = solve(second);
  const free = solve(twin({ record })), bare = solve(twin({ record, rests: false }));
  const scaledGaps = (k) => solve(twin({ record, stops: STOPS.map(([a, b, c, g1, g2]) => [a, b, c, +(g1 * k).toFixed(3), +(g2 * k).toFixed(3)]) }));
  const weight = Object.fromEntries(stops.result.mesh.supports.map((s, i) => [s.label, -stops.result.cases.find((c) => c.type === 'weight').supportLoads[i * 6 + 2] / 1000]));
  return {
    stops, lift, free, bare, weight,
    near: { stops: [scaledGaps(0.99), scaledGaps(1.01)], lift: [0.99, 1.01].map((k) => solve(twin({ record: amplified(record, LIFT_FACTOR * k), lift: true }))) },
    emulated: { stops: [emulate(stops, CUTOFF), emulate(stops, Infinity)], lift: [emulate(lift, CUTOFF), emulate(lift, Infinity)] },
  };
}

// ---------------------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------------------

const fr = (x, d = 2) => x.toFixed(d).replace('.', ',').replace('-', '−');
const digits = (x) => (x >= 100 ? 1 : x >= 10 ? 2 : 3);

function table(run, near, emulated, p) {
  p('| Grandeur | Unité | Application | Émulation, modes ≤ 100 Hz | Émulation, tous les modes | Sensibilité (± 1 %) |', '|---|---|---|---|---|---|');
  for (const q of run.list) {
    const v = run.values[q.id], e = emulated.map((x) => x.values[q.id]);
    const top = Math.max(...run.list.filter((o) => o.unit === q.unit).map((o) => run.values[o.id]));
    if (Math.max(v, ...e) < 0.005 * top) continue;
    const spread = Math.max(...near.map((x) => Math.abs(x.values[q.id] / v - 1)));
    p(`| ${q.id} | ${q.unit} | ${fr(v, digits(v))} | ${e.map((x) => fr(x, digits(x))).join(' | ')} | ${fr(100 * spread, 1)} % |`);
  }
  p('');
}

/** Valeurs lues dans les listings du premier essai (22 décembre 2026). */
const READ = {
  stops: '1,94 ; 5,49 ; 10,46 ; 11,06 ; 12,24 ; 15,33 ; 33,26 ; 34,97',
  bare: '1,94 ; 1,96 ; 2,88 ; 10,46 ; 11,32 ; 12,24 ; 13,30 ; 15,33',
  weight: '0,678 | 4,652 | 6,022 | 4,652 | 0,678',
};

function sheet(c, record) {
  const out = [];
  const p = (...s) => out.push(...s);
  const peak = (a) => Math.max(...a.map(Math.abs));
  const changes = (x) => x.changes.join(' / ');
  const ownChanges = (run) => run.seismic.info.contacts.map((k) => k.changes ?? 0).join(' / ');
  p('# Cas « NL-ADAMOS » — valeurs attendues', '');
  p('Comparaison du solveur temporel de l’application avec la méthode ADAMOS de PIPESTRESS (carte `PACC`), sur les mêmes accélérations. Fiche et fichiers écrits par `valeurs-attendues-adamos.mjs`. **Calculs exécutés : résultats et conclusions dans [comparaison-adamos.md](comparaison-adamos.md).**', '');
  p('## 1. `THACC` ou `THAFF` ?', '');
  p('`THACC` : accélérations imposées aux supports, donc un séisme (cartes `RACC` et `PACC`). `THAFF` : forces appliquées en des points de la ligne, par exemple un coup de bélier (cartes `GCAS` et `PCAS`). Ici, `THACC`.', '');
  p('## 2. Lancer les calculs', '');
  p(`ADAMOS est la méthode de calcul de la carte \`PACC\`, pas un programme à installer. Tout se lance depuis un dossier de travail quelconque, où l’on copie les fichiers.`, '');
  p('| Étape | Fichiers | Résultat |', '|---|---|---|');
  p('| 1. Copier les fichiers dans un dossier sans espace dans son chemin, et y ouvrir une invite de commandes | tous | — |');
  p('| 2. Lancer FHFILE ; répondre `Y`, puis `nl-adamos-fhfile.cmd` | `nl-adamos-fhfile.cmd`, `nl-adamos.comp`, `nl-adamos-2.comp`, `nl-adamos.load`, `nl-adamos-2.load` | `nl-adamos.tac`, `nl-adamos-2.tac` (fichiers THACC, binaires) |');
  p('| 3. Lancer PIPESTRESS ; donner `nl-adamos-pipestress.cmd` | `nl-adamos-pipestress.cmd`, `nl-adamos-0.fre`, `nl-adamos.fre`, `nl-adamos-2.fre` | `.log`, `.err` et `.prx` des trois passages |', '');
  p('Les fichiers `.cmd` sont des fichiers de commandes de FHFILE et de PIPESTRESS, pas des scripts Windows : ne pas les ouvrir par un double-clic. Leurs noms de fichiers sont sans dossier : FHFILE coupe chaque ligne à 80 caractères (constaté, alors que l’aide en annonce 200), ce qui tronque un chemin long. Selon la version du logiciel, le premier mot-clé du fichier de commandes de PIPESTRESS est `CONTROL` au lieu de `PIPESTRESS`. Si PIPESTRESS est lancé depuis son interface, y indiquer le fichier `.tac` comme fichier THACC.', '');
  p('Il faut trois passages, car PIPESTRESS n’accepte qu’une carte `RACC` ou `PACC` par exécution. Une erreur dans un passage arrête aussi les suivants : dans ce cas, les lancer avec leur propre fichier de commandes. Sorties utiles : fréquences, poids, et rapports R-1, R-1.1, R-3 et R-6 des cas 40 et 50 (`.prr`).', '');
  p('**Constaté aux essais**', '');
  p('- `RACC` et `PACC` dans la même exécution : refusé (erreur 81, « more than 1 ADAMOS cases »), d’où le passage 0.');
  p('- `GAPR` avec des jeux nuls (passage 2) : pas de convergence. Appuis simples représentés par l’effort limite `L2` (réaction de poids) : pas de convergence non plus, même avec un jeu de 0,001 mm. Le poids est donc appliqué par une accélération verticale de 1 g établie en 2 s, avant le séisme, et les appuis sont à sens unique.');
  p('- Appuis simples : seule la coupure à 300 Hz avec des tolérances élargies converge ([comparaison-adamos.md](comparaison-adamos.md) § 5). Les mêmes réglages servent au passage 1.', '');
  p('## 3. Modèle', '');
  p('- Tube DN200 219,1 × 8,18 mm, P265GH, plein d’eau, sans calorifuge, 20 °C, 3 MPa ; pesanteur suivant −Z.');
  p('- Tracé horizontal : ancrage PF1 (point 10) ; 8 m suivant +X (appui au point 20, à 4 m) ; coude R = 305 mm ; 7 m suivant +Y (point 40, au milieu) ; coude ; 8 m suivant +X (point 60, au milieu) ; ancrage PF2 (point 70).');
  p(`- Passage 1 : appuis verticaux bilatéraux A1, A2, A3 (points 20, 40, 60 ; ${REST_STIFFNESS} kN/mm) et trois butées de ${STOP_STIFFNESS} kN/mm :`, '');
  p('| Butée | Point | Direction | Jeu côté − (mm) | Jeu côté + (mm) |', '|---|---|---|---|---|');
  for (const [id, node, d, a, b] of STOPS) p(`| ${id} | ${node} | ${d.slice(1)} | ${a} | ${b} |`);
  p('', `- Passage 2 : A1, A2, A3 deviennent des appuis simples, sans butée ; accélération verticale × ${LIFT_FACTOR} pour les faire décoller.`);
  p(`- Accélérations : ${fr((record.X.length - 1) * record.dt, 0)} s au pas de ${fr(record.dt * 1000, 0)} ms, maximum ${fr(peak(record.X), 3)} g (X), ${fr(peak(record.Y), 3)} g (Y), ${fr(peak(record.Z), 3)} g (Z) ; ${fr(LIFT_FACTOR * peak(record.Z), 3)} g en Z au passage 2.`);
  p(`- Amortissement ${DAMPING} % ; coupure ${CUTOFF} Hz dans l’application et au passage 0, ${PACC_CUTOFF} Hz aux passages 1 et 2.`);
  p('- Modèles jumeaux : `nl-adamos.json` et `nl-adamos-2.json` (bouton Ouvrir de l’application).', '');
  p('## 4. Contrôles avant de comparer les chocs', '');
  p('Si ces valeurs diffèrent, l’écart vient du modèle ou des signaux, pas de la méthode.', '');
  const freq = (run) => run.seismic.info.modalSets?.[0]?.modal?.modes ?? run.result.modalSets?.[0]?.modal?.modes ?? run.seismic.modalSets[0].modal.modes;
  const list = (run) => freq(run).slice(0, 8).map((x) => fr(x.freq, 2)).join(' ; ');
  p('| Fréquences (Hz) | |', '|---|---|', `| Passages 0 et 1, sans butée | ${list(c.stops)} |`, `| — PIPESTRESS | ${READ.stops} |`, `| Passage 2, carte \`FREQ\` (sans appui vertical) | ${list(c.bare)} |`, `| — PIPESTRESS | ${READ.bare} |`, '');
  p('| Poids, réaction verticale (kN) | PF1 | A1 | A2 | A3 | PF2 |', '|---|---|---|---|---|---|', `| Cas 1 et 100 | ${['PF1', 'A1', 'A2', 'A3', 'PF2'].map((s) => fr(c.weight[s], 3)).join(' | ')} |`, `| — PIPESTRESS (cas 100) | ${READ.weight} |`, '');
  p('Cas 40 (`RACC`), calcul temporel linéaire sans butée (passage 0) :', '', '| Grandeur | Unité | Application |', '|---|---|---|');
  for (const q of c.free.list) {
    const v = c.free.values[q.id], top = Math.max(...c.free.list.filter((o) => o.unit === q.unit).map((o) => c.free.values[o.id]));
    if (v >= 0.005 * top) p(`| ${q.id} | ${q.unit} | ${fr(v, digits(v))} |`);
  }
  p('', '## 5. Lire les tableaux', '');
  p('- **Application** : ce que donne le solveur temporel.');
  p('- **Émulation** : ce que devrait donner ADAMOS d’après sa description, avec les mêmes masses et raideurs (`emulation-adamos.mjs`). C’est une estimation, pas un résultat de PIPESTRESS ; les résultats sont dans [comparaison-adamos.md](comparaison-adamos.md). La première colonne garde les modes jusqu’à 100 Hz et traite les autres en statique, comme le champ `FR` ; la seconde garde tous les modes.');
  p('- **Sensibilité** : variation des valeurs de l’application pour ± 1 % sur les jeux (passage 1) ou sur le séisme vertical (passage 2). Un écart plus petit n’a pas de signification.');
  p('- Déplacements et efforts : maximum en valeur absolue, variation due au seul séisme.', '');
  p('**La différence attendue tient à l’amortissement.** ADAMOS applique les 5 % aux modes de la configuration du moment, contacts compris ; l’application, aux modes de la configuration de départ. Sans amortissement, l’application et l’émulation concordent (test automatique `tests/adamos.test.mjs`).', '');
  p('## 6. Passage 1 — butées à jeu', '');
  table(c.stops, c.near.stops, c.emulated.stops, p);
  p(`Changements d’état B1 / B2 / B3 : ${ownChanges(c.stops)} pour l’application (calcul prolongé de 3 s après le signal), ${changes(c.emulated.stops[0])} pour l’émulation.`, '');
  p('Les butées sont ouvertes au départ. Pendant un choc, l’émulation amortit aussi le contact : ses efforts de choc sont plus faibles. L’application est ici **majorante**.', '');
  p('## 7. Passage 2 — appuis simples', '');
  table(c.lift, c.near.lift, c.emulated.lift, p);
  p(`Changements d’état A1 / A2 / A3 : ${ownChanges(c.lift)} pour l’application, ${changes(c.emulated.lift[0])} pour l’émulation. Les efforts sur A1, A2 et A3 sont des variations : l’effort total sur l’appui s’obtient en ajoutant le poids.`, '');
  p('Les appuis sont fermés au départ, avec des modes verticaux plus rapides. Quand la ligne décolle, l’application garde l’amortissement de ces modes, trop fort pour la ligne en l’air. Le soulèvement et l’effort de retombée y sont plus faibles : l’application est ici **minorante**.', '');
  p('Les calculs l’ont confirmé : PIPESTRESS suit l’émulation ([comparaison-adamos.md](comparaison-adamos.md)). La convention d’amortissement du solveur temporel est à revoir (QUESTIONS § 3 bis, point 9).', '');
  return out.join('\n');
}

export { compute, deck, twin, readLoad, loadText, withWeight, componentText, STOPS, LIFT_FACTOR, amplified };

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  if (!fs.existsSync(LOAD_FILE)) fs.writeFileSync(LOAD_FILE, loadText(newRecord()));
  const record = readLoad(fs.readFileSync(LOAD_FILE, 'utf8'));
  const c = compute(record);
  const write = (name, text) => fs.writeFileSync(`${HERE}${name}`, text);
  const decks = [['nl-adamos-0', deck(0), c.free], ['nl-adamos', deck(1), c.stops], ['nl-adamos-2', deck(2), c.lift]];
  const checked = decks.map(([, text, run]) => checkDeck(text, run.model));
  for (const [name, text] of decks) write(`${name}.fre`, text);
  write('nl-adamos.comp', componentText('NL-ADAMOS PASSAGE 1 : SEISME X, Y, Z'));
  write('nl-adamos-2.comp', componentText('NL-ADAMOS PASSAGE 2 : 1 G PUIS SEISME, VERTICAL X 4'));
  write('nl-adamos-2.load', loadText(withWeight(record), 'NL-ADAMOS-2 : 1 G VERTICAL PROGRESSIF, PUIS SEISME A PARTIR DE 2.5 S'));
  write('nl-adamos-fhfile.cmd', fhfileText());
  write('nl-adamos-pipestress.cmd', pipestressText());
  for (const [name, run] of [['nl-adamos', c.stops], ['nl-adamos-2', c.lift]]) write(`${name}.json`, `${JSON.stringify(run.model)}\n`);
  write('nl-adamos-valeurs-attendues.md', sheet(c, record));
  console.log(`nl-adamos : jeux de données (${checked.join(' et ')} points contrôlés), accélérations, commandes, modèles et fiche`);
}
