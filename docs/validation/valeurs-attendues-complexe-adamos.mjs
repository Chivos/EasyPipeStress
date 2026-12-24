// Cas « COMPLEXE », solveur temporel : la ligne de ligne-complexe.mjs, à 20 °C, avec quatre butées à jeu,
// comparée à la méthode ADAMOS du logiciel de référence (carte PACC) sur les mêmes accélérations.
//   node docs/validation/valeurs-attendues-complexe-adamos.mjs
//
// Deux passages (une seule carte RACC ou PACC par exécution) :
//   0. cx-adamos-0.fre   calcul temporel linéaire (RACC), sans butée : contrôle du modèle et des signaux ;
//   1. cx-adamos.fre     quatre butées à jeu (PACC).
// Contraintes comprises : la carte CSTR combine le poids et le séisme temporel dans l'équation (10).
//
// Jeux : ADAMOS part du repos, sans le poids ; l'application part de la ligne posée. Les jeux du jeu de
// données sont donc mesurés depuis la position sous le poids, calculée par l'application.
//
// Les accélérations de cx-adamos.load font foi : elles sont relues si le fichier existe.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeModel } from '../../src/core/model.js';
import { accelerogramSets } from '../../src/fem/accelerogram.js';
import { spectrumAt } from '../../src/fem/spectral.js';
import { runAnalysis } from '../../src/analysis.js';
import { DAMPING, SPECTRA, complexModel, complexTimeDeck } from './ligne-complexe.mjs';
import { pointName } from './valeurs-attendues-complexe.mjs';
import { componentText, loadText, readLoad } from './valeurs-attendues-adamos.mjs';
import { checkDeck } from './valeurs-attendues-collecteur.mjs';
import { emulateAdamos } from './emulation-adamos.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const NAME = 'cx-adamos';
const LOAD_FILE = `${HERE}${NAME}.load`;

/** Butées : jeux côté − et côté + (mm) du modèle, donc avant la pose du poids ; raideur en kN/mm. */
export const STOPS = [
  { label: 'B1', node: '61', dir: 'Y', gap: [4, 2], stiffness: 20 },
  { label: 'B2', node: '130', dir: 'X', gap: [10, 2], stiffness: 20 },
  { label: 'B3', node: '102', dir: 'X', gap: [3.5, 4.5], stiffness: 20 },
  { label: 'B4', node: '160', dir: 'Y', gap: [1.5, 2], stiffness: 20 },
];
/** Points dont les déplacements sont comparés. */
const POINTS = ['61', '64', '65', '102', '106', '130', '141', '160'];
/** Modes gardés par l'émulation pour décrire les configurations : au-delà, plus aucun effet sur le résultat. */
const BASIS = 1500; // Hz

/** Accélérations du cas, 10 s au pas de 5 ms, compatibles avec les trois spectres de la ligne. */
function newRecord() {
  const dt = 0.005;
  const spectra = Object.fromEntries(Object.entries(SPECTRA).map(([d, points]) => [d, (f) => spectrumAt(points, f, 'linlin')]));
  const [set] = accelerogramSets({ spectra, count: 1, fMin: 0.5, fMax: 50, xi: DAMPING / 100, duration: 10, dt });
  return { dt, ...Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, Array.from(set[d].a, (x, i) => (i === 0 ? 0 : +x.toFixed(5)))])) };
}
export const savedRecord = () => ({ ...readLoad(fs.readFileSync(LOAD_FILE, 'utf8')), name: NAME });

/** Modèle jumeau ; `scale` multiplie les jeux (sensibilité). */
export function twin(record, stops = STOPS, scale = 1) {
  const m = complexModel('rccm-c', { cold: true, stops: stops.map((b) => ({ ...b, gap: b.gap.map((g) => +(g * scale).toFixed(4)) })) });
  m.meta.title = `Ligne complexe – solveur temporel${stops.length ? ', butées à jeu' : ', sans butée'}`;
  m.settings.solver = 'transient';
  Object.assign(m.loadCases.find((c) => c.type === 'seismic'), { signals: 'imported', records: [record], interp: 'linlin', label: 'Séisme (accélérations importées)' });
  return normalizeModel(m);
}

const nodeOf = (result, label) => result.mesh.nodes.findIndex((n) => n.label === label);

/** Butées avec les jeux restants une fois la ligne posée : ceux du jeu de données. */
export function clearances(result, stops = STOPS) {
  const weight = result.cases.find((c) => c.type === 'weight');
  return stops.map((b) => {
    const w = weight.u[nodeOf(result, b.node) * 6 + 'XYZ'.indexOf(b.dir)];
    return { ...b, gap: [+(b.gap[0] + w).toFixed(3), +(b.gap[1] - w).toFixed(3)] };
  });
}

/** Grandeurs comparées : repère, rang dans le vecteur des réponses suivies, unité. */
export function quantities({ mesh }) {
  const nodes = mesh.nodes.length * 6, elements = mesh.elements.length * 12;
  const out = [];
  for (const id of POINTS) for (let a = 0; a < 3; a++) out.push({ id: `${id} D${'XYZ'[a]}`, k: nodeOf({ mesh }, id) * 6 + a, unit: 'mm', scale: 1 });
  mesh.supports.forEach((s, i) => {
    for (let a = 0; a < (s.label.startsWith('PF') ? 6 : 3); a++) out.push({ id: `${s.label} ${a < 3 ? 'F' : 'M'}${'XYZ'[a % 3]}`, k: nodes + elements + i * 6 + a, unit: a < 3 ? 'kN' : 'kN·m', scale: a < 3 ? 1e3 : 1e6 });
  });
  return out;
}

export function solve(model) {
  const result = runAnalysis(model);
  const seismic = result.cases.find((c) => c.type === 'seismic');
  const list = quantities(result);
  const shift = result.mesh.nodes.length * 6 + result.mesh.elements.length * 12;
  const read = (k) => Math.abs(k < shift ? seismic.u[k] : seismic.supportLoads[k - shift]);
  return { model, result, seismic, list, values: Object.fromEntries(list.map((q) => [q.id, read(q.k) / q.scale])) };
}

export function emulate(run, cutoff) {
  const e = emulateAdamos({ model: run.model, result: run.result, picks: run.list.map((q) => q.k), cutoff, step: 1e-4, basisCutoff: BASIS });
  return { ...e, values: Object.fromEntries(run.list.map((q, i) => [q.id, e.worst[i] / q.scale])) };
}

// ---------------------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------------------

const fr = (x, d = 2) => x.toFixed(d).replace(/^-(?=[0.]*$)/, '').replace('.', ',').replace('-', '−');
const digits = (x) => (x >= 100 ? 1 : x >= 10 ? 2 : 3);

/** Grandeurs qui comptent : au moins 2 % de la plus grande de même unité. */
const kept = (run) => run.list.filter((q) => run.values[q.id] >= 0.02 * Math.max(...run.list.filter((o) => o.unit === q.unit).map((o) => run.values[o.id])));

/** Équation (10), niveau B : contrainte la plus forte de chaque point. */
function stresses(result) {
  const out = new Map();
  for (const row of result.check.rows) {
    const node = pointName(row.node);
    if (row.eq === '10B' && /^\d+$/.test(node) && row.stress > (out.get(node)?.stress ?? 0)) out.set(node, row);
  }
  return out;
}

function sheet({ free, stops, near, emulated, gaps }, record) {
  const out = [];
  const p = (...s) => out.push(...s);
  const modes = free.result.cases.find((c) => c.type === 'seismic').info.modalSets?.[0]?.modal?.modes ?? free.result.modalSets?.[0]?.modal?.modes ?? free.result.modal.modes;
  p('# Ligne « COMPLEXE », solveur temporel : valeurs attendues', '');
  p('Fiche produite par `valeurs-attendues-complexe-adamos.mjs`, à ne pas modifier à la main. La ligne de `cx-valeurs-attendues.md`, à 20 °C, avec quatre butées à jeu. Les résultats du logiciel, avec et sans butées, sont comparés dans [comparaison-complexe.md](comparaison-complexe.md).', '');
  p('## 1. Lancer les calculs', '');
  p('| Étape | Fichiers | Résultat |', '|---|---|---|');
  p(`| 1. FHFILE, avec \`${NAME}-fhfile.cmd\` | \`${NAME}.comp\`, \`${NAME}.load\` | \`${NAME}.tac\` (fichier THACC) |`);
  p(`| 2. PIPESTRESS, avec \`${NAME}-pipestress.cmd\` | \`${NAME}-0.fre\`, \`${NAME}.fre\` | \`.prr\`, \`.prd\` et \`.pri\` des deux passages |`, '');
  p('Même façon de faire que pour le cas « NL-ADAMOS » (`nl-adamos-valeurs-attendues.md` § 2). Si une erreur arrête le passage 0, le passage 1 ne part pas : les lancer alors séparément.', '');
  p('**Convergence du passage 1.** Elle dépend de `FR`, qui a la même valeur sur les cartes `FREQ` et `PACC`. Un arrêt survient lors d’un changement d’état d’une butée.', '');
  p('| Butées | `FR` | Tolérances | Résultat |', '|---|---:|---|---|');
  p('| B1 à B4, 20 kN/mm | 100 Hz | celles du jeu de données, ou `IT=999` seul | arrêt à 1,004 s (B4) |');
  p('| B1 à B4, 20 kN/mm | 300 Hz | celles du jeu de données, avec ou sans `HD=150.` | arrêt à 2,006 s (B1) |');
  p('| B1 à B4, 20 kN/mm | **600 Hz** | celles du jeu de données ci-joint | **abouti** |');
  p('| B1 à B4, 20 kN/mm | 900 Hz | les mêmes | abouti |');
  p('| B1 à B4, 5 kN/mm | 300 et 600 Hz | les mêmes | arrêt à 1,045 s (B3) |');
  p('| B1 à B4, 5 kN/mm | 900 Hz | les mêmes, `E1` et `E2` dix fois plus grands | abouti |');
  p('| B2 et B3 seules, ou B1 seule, 20 kN/mm | 300 Hz | les mêmes | abouti |', '');
  p('La carte `CSTR` donne l’avertissement 256 avec le cas 50 (cumul d’un cas non linéaire) ; les contraintes imprimées avec le cas `PACC` suffisent.', '');
  p('## 2. Modèle', '');
  p('- Ligne, sections et matériau de `cx-valeurs-attendues.md` ; 20 °C partout, sans dilatation ni déplacement d’ancrage.');
  p(`- Accélérations : ${fr((record.X.length - 1) * record.dt, 0)} s au pas de ${fr(record.dt * 1000, 0)} ms, compatibles avec les trois spectres ; maxima ${['X', 'Y', 'Z'].map((d) => `${fr(Math.max(...record[d].map(Math.abs)), 2)} g (${d})`).join(', ')}.`);
  p(`- Amortissement ${DAMPING} % ; coupure 100 Hz dans l’application et au passage 0, 600 Hz au passage 1.`);
  p('- Au passage 1, la butée B4 remplace le guide G2.', '');
  p('| Butée | Point | Direction | Raideur (kN/mm) | Jeux du modèle, − / + (mm) | Jeux une fois la ligne posée, − / + (mm) |', '|---|---|---|---:|---:|---:|');
  STOPS.forEach((b, i) => p(`| ${b.label} | ${b.node} | ${b.dir} | ${b.stiffness} | ${b.gap.map((g) => fr(g, 1)).join(' / ')} | ${gaps[i].gap.map((g) => fr(g, 3)).join(' / ')} |`));
  p('', 'ADAMOS part du repos, sans le poids. Le jeu de données contient donc les jeux de la dernière colonne.', '');
  p('## 3. Passage 0 : temporel linéaire, sans butée', '');
  p(`Premières fréquences (Hz) : ${modes.slice(0, 10).map((x) => fr(x.freq, 2)).join(' ; ')}. Si les valeurs de ce passage diffèrent, l’écart vient du modèle ou des signaux, pas des contacts.`, '');
  p('| Grandeur | Unité | Application |', '|---|---|---:|');
  for (const q of kept(free)) p(`| ${q.id} | ${q.unit} | ${fr(free.values[q.id], digits(free.values[q.id]))} |`);
  p('', '## 4. Passage 1 : butées à jeu', '');
  p('- **Émulation** : ce que devrait donner ADAMOS d’après sa description (`emulation-adamos.mjs`), avec les masses et raideurs de l’application. C’est une estimation, pas un résultat du logiciel.');
  p('- **Sensibilité** : variation des valeurs de l’application pour ± 1 % sur les jeux.');
  p('- Maxima en valeur absolue, variation due au seul séisme.', '');
  p('| Grandeur | Unité | Application | Émulation, modes ≤ 600 Hz | Écart | Sensibilité (± 1 %) |', '|---|---|---:|---:|---:|---:|');
  for (const q of kept(stops)) {
    const v = stops.values[q.id], e = emulated.values[q.id];
    p(`| ${q.id} | ${q.unit} | ${fr(v, digits(v))} | ${fr(e, digits(e))} | ${fr(100 * (v / e - 1), 1)} % | ${fr(100 * Math.max(...near.map((x) => Math.abs(x.values[q.id] / v - 1))), 1)} % |`);
  }
  p('', `Changements d’état ${STOPS.map((b) => b.label).join(' / ')} : ${stops.seismic.info.contacts.map((c) => c.changes).join(' / ')} pour l’application (calcul prolongé après le signal), ${emulated.changes.join(' / ')} pour l’émulation.`, '');
  p('## 5. Contraintes : équation (10) du RCC-M', '');
  p('Poids, pression et séisme temporel, contrainte la plus forte au point (MPa).', '');
  const a = stresses(free.result), b = stresses(stops.result);
  p('| Point | Passage 0 | Passage 1 |', '|---|---:|---:|');
  for (const node of [...b.keys()].sort((x, y) => +x - +y)) p(`| ${node} | ${fr(a.get(node).stress, 1)} | ${fr(b.get(node).stress, 1)} |`);
  return `${out.join('\n')}\n`;
}

const fhfileText = () => `${[
  '* A LANCER DEPUIS LE DOSSIER DES FICHIERS ; 80 CARACTERES PAR LIGNE AU PLUS',
  'FHFILECOMMAND  LIGNE COMPLEXE', `FILE_COMP  ${NAME}.comp`, `FILE_LOAD  ${NAME}.load`, `FILE_TAC   ${NAME}.tac`, 'END', '*',
].join('\n')}\n`;
const pipestressText = () => `${[
  '* A LANCER DEPUIS LE DOSSIER DES FICHIERS',
  '* SELON LA VERSION, LE PREMIER MOT-CLE EST CONTROL AU LIEU DE PIPESTRESS',
  ...[`${NAME}-0`, NAME].flatMap((name) => ['PIPESTRESS   1', 'USER_PATH    .\\', `DATA         ${name}.fre`, `THACC        ${NAME}.tac`, 'END', '*']),
].join('\n')}\n`;

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  if (!fs.existsSync(LOAD_FILE)) fs.writeFileSync(LOAD_FILE, loadText(newRecord(), 'LIGNE COMPLEXE : ACCELERATIONS DES SUPPORTS (G), PAS DE 0.005 S'));
  const record = savedRecord();
  const free = solve(twin(record, [])), stops = solve(twin(record));
  const gaps = clearances(stops.result);
  const run = { free, stops, gaps, near: [0.99, 1.01].map((k) => solve(twin(record, STOPS, k))), emulated: emulate(stops, 600) };
  const write = (name, text) => fs.writeFileSync(`${HERE}${name}`, text);
  const decks = [[`${NAME}-0`, complexTimeDeck(), free], [NAME, complexTimeDeck(gaps), stops]];
  const checked = decks.map(([, text, r]) => checkDeck(text, r.model));
  for (const [name, text] of decks) write(`${name}.fre`, text);
  write(`${NAME}.comp`, componentText('LIGNE COMPLEXE : SEISME X, Y, Z'));
  write(`${NAME}-fhfile.cmd`, fhfileText());
  write(`${NAME}-pipestress.cmd`, pipestressText());
  write(`${NAME}.json`, `${JSON.stringify(stops.model)}\n`);
  write(`${NAME}-valeurs-attendues.md`, sheet(run, record));
  console.log(`${NAME} : jeux de données (${checked.join(' et ')} points contrôlés), accélérations, commandes, modèle et fiche`);
}
