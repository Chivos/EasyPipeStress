// Ligne « COMPLEXE » (ligne-complexe.mjs) : l'application face aux listings du logiciel de référence.
//
//   - efforts : poids, dilatation, séisme spectral à trois spectres différents (jeu cx-rccm) ;
//   - contraintes et taux de toutes les équations, de chaque côté de tous les points de la ligne, code par code ;
//   - calcul temporel sur les mêmes accélérations, sans butée (jeu cx-adamos-0) puis avec des butées à jeu
//     (cinq passages : nombre et raideur des butées, coupure du logiciel).
//
// Usage : node docs/validation/comparaison-complexe.mjs (réécrit comparaison-complexe.md)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appRunsOf, caseDefs, compare, summary } from './comparaison-listings.mjs';
import { CODES, MATERIAL, complexModel } from './ligne-complexe.mjs';
import { STOPS, savedRecord, twin } from './valeurs-attendues-complexe-adamos.mjs';
import { emulateAdamos } from './emulation-adamos.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const listing = (name) => JSON.parse(fs.readFileSync(`${HERE}listings/${name}.json`, 'utf8'));

/** Codes dont le listing est disponible. */
export const DONE = ['rccm-c', 'en13480-3', 'b31-3', 'codeti'];
const SHORT = { 'rccm-c': 'RCC-M', 'en13480-3': 'EN 13480-3', 'b31-3': 'ASME B31.3', codeti: 'CODETI' };

/** Points d'entrée et de sortie des coudes : numéros du listing → nœuds de l'application. */
const BENDS = [[40, 41], [50, 51], [70, 71], [80, 81], [110, 111], [120, 121], [150, 151], [33, 34], [35, 36], [62, 63], [66, 67], [104, 105]];
const MAP = Object.fromEntries(BENDS.flatMap(([a, b]) => [[a, `${a}A`], [b, `${a}B`]]));
/** Supports, dans l'ordre du rapport R-6a. */
const SUPPORTS = ['PF1', 'PF2', 'PF3', 'PF4', 'A1', 'G1', 'V1', 'A2', 'SN1', 'A3', 'A4', 'G2', 'A5', 'C1', 'SN2'];
/** Séisme : cas de l'application au niveau B ; les niveaux C et D ont les mêmes efforts. */
const DEFS = caseDefs({ seismic: 'S1-B' });

/**
 * Coupure relevée de 100 à 105 Hz : le logiciel de référence garde dans le cumul le premier mode au-delà
 * de la coupure (103,7 Hz), que l'application compte en masse manquante (QUESTIONS § 1 bis).
 */
const model = (codeId) => () => {
  const m = complexModel(codeId);
  m.loadCases.find((c) => c.type === 'seismic').cutoff = 105;
  return m;
};
/** Poids réparti, comme le jeu de données (BL=3). */
const VARIANTS = { lin: (m) => m, linU: (m) => ({ ...m, settings: { ...m.settings, bodyLoads: undefined } }) };

/** Équations de l'EN 13480-3 et du CODETI : mêmes cas et mêmes colonnes, repères des équations différents. */
const family = (id) => [
  ['1', 'R-3b.1', `${id}1`, 'σ₁, charges permanentes', 9, 10], ['2', 'R-3a.1', `${id}3`, 'σ₃, étendue de dilatation', 7, 8], ['400', 'R-3.2a', `${id}4`, 'σ₄, permanentes + dilatation', 6, 7],
  ['500', 'R-3.2a', `${id}2B`, 'σ₂, niveau B', 6, 7], ['501', 'R-3.2a', `${id}2C`, 'σ₂, niveau C', 6, 7], ['502', 'R-3.2a', `${id}2D`, 'σ₂, niveau D', 6, 7],
];

/** Équations relevées : cas et rapport du listing, équation de l'application, colonnes de la contrainte et du taux. */
export const EQUATIONS = {
  'rccm-c': [
    ['1', 'R-3b.1', '6', 'éq. (6), poids + pression', 9, 10], ['2', 'R-3a.1', '7', 'éq. (7), dilatation', 7, 8], ['400', 'R-3.2a', '8', 'éq. (8), poids + dilatation', 6, 7],
    ['500', 'R-3.2a', '10B', 'éq. (10), niveau B', 6, 7], ['501', 'R-3.2a', '10C', 'éq. (10), niveau C', 6, 7], ['502', 'R-3.2a', '10D', 'éq. (10), niveau D', 6, 7],
  ],
  'b31-3': [
    ['1', 'R-3h.1', 'SL', 'S_L, poids + pression', 11, 12], ['2', 'R-3h.1', 'SE', 'S_E, dilatation', 11, 12],
    ['400', 'R-3.2d', 'SE1b', 'S_E, admissible (1b)', 2, 4], ['500', 'R-3.2c', 'OCC', 'occasionnel, poids + séisme', 5, 6],
  ],
  'en13480-3': family('s'),
  codeti: family('c'),
};

/**
 * EN 13480-3 et CODETI : le logiciel ne prend pas les mêmes admissibles que l'application, ni le même module
 * pour l'étendue du CODETI. Contrainte et admissible de l'application ramenés à ses règles :
 *  - σ₁, σ₂ et σ₄ : f à la température du cas de poids (20 °C ici), f_a sans E_chaud/E_froid dans σ₄ ;
 *  - EN 13480-3 : f plafonnée partout par la valeur en fluage du jeu de données (FL = 100 MPa) ;
 *  - CODETI 2013 : étendue de dilatation laissée au module à chaud (l'application la ramène à froid).
 */
const FC = MATERIAL[0][3];
export const PROGRAM_RULES = { 'en13480-3': { creep: 100, hotRange: false }, codeti: { creep: Infinity, hotRange: true } };
export function programRules(codeId, row, range) {
  const { creep, hotRange } = PROGRAM_RULES[codeId];
  const f = (x) => Math.min(x, creep), fa = (hot) => 1.25 * FC + 0.25 * f(hot);
  // rapport E_chaud/E_froid, déduit de l'admissible de l'étendue (U = 1)
  const { Sh } = range?.detail ?? {}, modulus = range && range.allow / (1.25 * FC + 0.25 * Math.min(FC, Sh));
  const excess = range && hotRange ? range.stress * (1 - modulus) : 0;
  if (row === range) return { stress: row.stress - excess, allow: fa(Sh) * modulus };
  if (/4$/.test(row.eq)) return { stress: row.stress - excess, allow: f(FC) + fa(FC) };
  return { stress: row.stress, allow: (row.allow / row.detail.S) * f(FC) };
}

/** Deux lignes par équation : contrainte, puis taux (admissible compris). */
const stressCases = (codeId, run) => EQUATIONS[codeId].flatMap(([id, report, eq, title, stress, ratio]) => {
  const read = (c) => {
    const row = c.run.row(c.at, eq);
    return row && codeId in PROGRAM_RULES ? programRules(codeId, row, /[34]$/.test(eq) ? c.run.row(c.at, `${eq[0]}3`) : null) : row;
  };
  const def = (name, column, value) => ({ id, run, title: `${title}${name}`, states: ['W'], report, stressOnly: true, stressRef: (v) => v[column] ?? null, stress: (c) => { const row = read(c); return row ? value(row) : null; } });
  return [def('', stress, (r) => r.stress), def(' : taux', ratio, (r) => r.stress / r.allow)];
});

/** Soudure d'entrée de la réduction concentrique : comptée par l'application, pas par le logiciel (QUESTIONS § 7 bis). */
export const startWeld = (row) => /point 90$/.test(row.label);

export const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

/**
 * Écarts d'un groupe de contraintes ou de taux, soudure d'entrée à part : nombre de valeurs, plus grandes
 * valeurs, écart relatif médian et le plus fort (valeurs d'au moins 1 % de la plus grande).
 */
export function gaps(rows) {
  const all = rows.filter((r) => r.app != null), kept = all.filter((r) => !startWeld(r));
  const top = Math.max(...kept.map((r) => r.ref));
  const rel = kept.filter((r) => r.ref >= 0.01 * top).map((r) => ({ label: r.label, gap: r.app / r.ref - 1 }));
  const worst = rel.reduce((a, b) => (Math.abs(b.gap) > Math.abs(a.gap) ? b : a));
  return { n: all.length, ref: top, app: Math.max(...kept.map((r) => r.app)), median: median(rel.map((r) => Math.abs(r.gap))), worst, weld: all.some(startWeld) ? Math.max(...all.filter(startWeld).map((r) => r.app / r.ref - 1)) : null };
}

const grouped = (rows) => Map.groupBy(rows, (r) => r.group.replace(/^Cas \d+ — /, ''));

/** Efforts (RCC-M) : poids, dilatation, séisme et fréquences. */
export function compareForces() {
  const L = listing(CODES['rccm-c'].file);
  const runs = appRunsOf(model('rccm-c'), L, MAP, VARIANTS);
  const cases = [DEFS.weight('1', 'linU', 'poids'), DEFS.thermal('2', 'linU', 'dilatation et déplacements d’ancrage'), DEFS.seismic('40', 'lin', 'séisme spectral')];
  return { L, rows: compare({ L, runs, supports: SUPPORTS, contacts: [], cases, frequencies: 'lin' }).filter((r) => r.kind !== 'contrainte') };
}

/** Contraintes et taux d'un code. */
export function compareStresses(codeId) {
  const L = listing(CODES[codeId].file);
  const runs = appRunsOf(model(codeId), L, MAP, { linU: VARIANTS.linU });
  return { L, rows: compare({ L, runs, supports: SUPPORTS, contacts: [], cases: stressCases(codeId, 'linU') }) };
}

/** Calculs temporels : relevé, butées du modèle jumeau, coupure (Hz) du logiciel. Aucune butée : temporel linéaire. */
export const TIME_RUNS = {
  linear: { file: 'cx-adamos-0', stops: [], title: 'Sans butée (temporel linéaire)', cutoff: 100 },
  four: { file: 'cx-adamos-600', stops: STOPS, title: 'Quatre butées, 20 kN/mm', cutoff: 600 },
  four900: { file: 'cx-adamos-900', stops: STOPS, title: 'Quatre butées, 20 kN/mm', cutoff: 900 },
  soft: { file: 'cx-adamos-souple', stops: STOPS.map((b) => ({ ...b, stiffness: 5 })), title: 'Quatre butées, 5 kN/mm', cutoff: 900 },
  two: { file: 'cx-adamos-b2-b3', stops: STOPS.slice(1, 3), title: 'Butées B2 et B3, 20 kN/mm', cutoff: 300 },
  one: { file: 'cx-adamos-b1', stops: STOPS.slice(0, 1), title: 'Butée B1, 20 kN/mm', cutoff: 300 },
};

/** Supports du rapport R-6a avec des butées : celles-ci suivent les autres supports du même point ou de la même dérivation. */
function supportsWith(stops) {
  const has = (label) => stops.some((b) => b.label === label);
  return ['PF1', 'PF2', 'PF3', 'PF4', 'A1', 'G1', 'V1', 'A2', 'SN1', 'B2', 'A3', 'B4', 'A4', 'G2', 'A5', 'B1', 'C1', 'SN2', 'B3']
    .filter((label) => (label[0] === 'B' ? has(label) : label !== 'G2' || !has('B4')));
}

/** Calcul temporel à 20 °C, avec ou sans butées : efforts et éq. (10). */
export function compareTime(name) {
  const { file, stops } = TIME_RUNS[name];
  const L = listing(file);
  const runs = appRunsOf(() => twin(savedRecord(), stops), L, MAP, { lin: (m) => m });
  const stress = stressCases('rccm-c', 'lin').find((c) => c.id === '500');
  const id = stops.length ? '50' : '40';
  const rows = compare({ L, runs, supports: supportsWith(stops), contacts: [], cases: [DEFS.seismic(id, 'lin', 'séisme temporel'), stress] });
  return { L, rows, bends: bendMoments(L, runs.app.lin, id) };
}

/**
 * Moment sismique aux extrémités des coudes, déduit de la contrainte dynamique du listing, face à la
 * résultante des maxima de l'application pris dans les axes du tube (ceux de ses contraintes) et dans le plan
 * du coude : écarts relatifs, extrémité par extrémité.
 */
function bendMoments(L, run, id) {
  const { elemForces, elemPlane } = run.cases['S1-B'];
  const norm = (f, o) => Math.hypot(f[o], f[o + 1], f[o + 2]);
  return BENDS.flatMap(([a, b]) => {
    // un cintre long est coupé en plusieurs éléments par le logiciel : premier et dernier
    const elements = L.cases[id].reports['R-3b.1'].filter((x) => /ELBOW|BEND/.test(x.type));
    const first = elements.find((x) => x.a === `${a}`), last = elements.find((x) => x.b === `${b}`);
    return [[a, first, first.A], [b, last, last.B]].map(([point, e, v]) => {
      const at = run.end(e.a, e.b, `${point}`), end = at.ie * 2 + at.end;
      const reference = (v[7] * run.row(at, '10B').detail.Z) / v[6];
      return { point, tube: norm(elemForces, end * 6 + 3) / reference - 1, plane: norm(elemPlane, end * 3) / reference - 1 };
    });
  });
}

/** Robinets coupés en leur milieu, qui porte toute leur masse : la règle du logiciel (l'application en met la moitié à chaque bout). */
const centredValves = (model) => ({
  ...model,
  components: model.components.flatMap((c) => {
    if (c.type !== 'valve') return [c];
    const middle = `${c.n2}V`, half = { ...c, id: undefined, mass: 0, dx: c.dx / 2, dy: c.dy / 2, dz: c.dz / 2 };
    return [{ ...half, n2: middle }, { ...half, n1: middle }, { type: 'mass', node: middle, mass: c.mass, label: c.label }];
  }),
});

/** Moments voisins d'une butée, les seuls à s'écarter nettement : élément et point du listing. */
const NEAR_STOPS = [['60', '61', '60'], ['Z063', '102', '102'], ['103', '104', '103']];

/**
 * Ces moments d'après l'émulation, qui prend d'abord les deux règles du logiciel : les seuls modes jusqu'à
 * sa coupure et la masse des robinets en leur milieu.
 * @param rows  lignes de compareTime(name)
 */
export function nearStops(name, rows) {
  const { file, stops } = TIME_RUNS[name], L = listing(file);
  const run = appRunsOf(() => centredValves(twin(savedRecord(), stops)), L, MAP, { lin: (m) => m }).app.lin;
  const picks = NEAR_STOPS.flatMap(([a, b, p]) => {
    const at = run.end(a, b, p);
    return [3, 4, 5].map((c) => run.mesh.nodes.length * 6 + at.ie * 12 + at.end * 6 + c);
  });
  const { worst } = emulateAdamos({ model: run.model, result: run.r, picks, step: 1e-4, basisCutoff: Math.max(...L.frequencies) + 0.5, modesOnly: true });
  return NEAR_STOPS.map(([a, b, p], i) => {
    const row = rows.find((r) => r.kind === 'moment' && r.label === `tangent ${a}–${b}, point ${p}`);
    return { point: p, ref: row.ref, app: row.app, emulated: Math.hypot(...worst.slice(3 * i, 3 * i + 3)) / 1e3 };
  });
}

/** Réactions d'un calcul temporel : efforts des butées, puis réactions isolées à plus de 5 % d'écart. */
export function stopForces(rows) {
  const kept = rows.filter((r) => r.kind === 'support');
  const top = Math.max(...kept.map((r) => r.ref));
  const gap = (r) => r.app / r.ref - 1;
  return {
    stops: kept.filter((r) => /^B\d/.test(r.label) && r.ref > 0).map((r) => ({ label: r.label, ref: r.ref, app: r.app, gap: gap(r) })),
    isolated: kept.filter((r) => !/^B\d/.test(r.label) && r.ref >= 0.05 * top && Math.abs(gap(r)) > 0.05).map((r) => ({ label: r.label, ref: r.ref, app: r.app, gap: gap(r) })),
  };
}

// ---------------------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------------------

const fr = (x, d) => x.toFixed(d).replace(/^-(?=[0.]*$)/, '').replace('.', ',').replace('-', '−');
const pc = (x, d = 2) => `${fr(100 * x, d)} %`;
const signed = (x) => `${x > 0 ? '+' : ''}${pc(x, 1)}`;

/** Écarts médian et le plus fort des grandeurs d'un même genre, à partir de 5 % de la plus grande. */
export function spread(rows, kind) {
  const all = rows.filter((r) => r.kind === kind && r.app != null);
  const top = Math.max(...all.map((r) => Math.abs(r.ref)));
  const rel = all.filter((r) => Math.abs(r.ref) >= 0.05 * top).map((r) => Math.abs(r.app / r.ref - 1));
  return { n: rel.length, median: median(rel), max: Math.max(...rel) };
}

function forceTable(rows) {
  const digits = { mm: 2, Hz: 2 };
  return ['| Cas | Grandeur | Valeurs | Plus grande valeur | Plus grand écart | Rapporté à la plus grande valeur |', '|---|---|---:|---:|---:|---:|',
    ...summary(rows).map((s) => `| ${s.group.replace(/^Cas (\d+) — (.*)$/, '$2 (cas $1)')} | ${s.kind} | ${s.n} | ${fr(s.max, digits[s.unit] ?? 0)} ${s.unit} | ${fr(s.app.abs, digits[s.unit] ?? 0)} ${s.unit} | ${pc(s.app.rel)} |`)];
}

function stressTable(rows) {
  const out = ['| Équation | Valeurs | Plus forte, référence | Plus forte, application | Écart médian | Plus fort écart | Au point | Soudure d’entrée 90 |', '|---|---:|---:|---:|---:|---:|---|---:|'];
  for (const [title, list] of grouped(rows)) {
    const g = gaps(list), ratio = title.endsWith('taux');
    const v = (x) => (ratio ? fr(x, 3) : `${fr(x, 1)} MPa`);
    out.push(`| ${title} | ${g.n} | ${v(g.ref)} | ${v(g.app)} | ${pc(g.median)} | ${signed(g.worst.gap)} | ${g.worst.label.replace(/^.*point /, '')} | ${g.weld == null ? '–' : signed(g.weld)} |`);
  }
  return out;
}

/** Calculs avec butées : une ligne par passage. */
function runsTable(runs) {
  const med = (rows, kind) => pc(spread(rows, kind).median, 1);
  const stress = (rows) => gaps(rows.filter((r) => r.kind === 'contrainte'));
  return ['| Passage | Coupure du logiciel | Déplacements | Réactions | Moments | Éq. (10) | Éq. (10) la plus forte, référence → application |', '|---|---:|---:|---:|---:|---:|---:|',
    ...runs.map(({ title, cutoff, rows }) => `| ${title} | ${cutoff} Hz | ${med(rows, 'déplacement')} | ${med(rows, 'support')} | ${med(rows, 'moment')} | ${pc(stress(rows).median, 1)} | ${fr(stress(rows).ref, 1)} → ${fr(stress(rows).app, 1)} MPa |`)];
}
const force = (x) => `${fr(x.ref / 1e3, 2)} → ${fr(x.app / 1e3, 2)} (${signed(x.gap)})`;
function stopTable(runs) {
  const labels = STOPS.map((b) => b.label);
  return [`| Passage | Coupure du logiciel | ${labels.join(' | ')} |`, `|---|---:|${labels.map(() => '---:|').join('')}`,
    ...runs.map(({ title, cutoff, forces }) => `| ${title} | ${cutoff} Hz | ${labels.map((l) => { const x = forces.stops.find((o) => o.label.startsWith(l)); return x ? force(x) : '–'; }).join(' | ')} |`)];
}
function nearTable(runs) {
  const cell = (x) => `${fr(x.ref, 0)} / ${fr(x.app, 0)} / ${fr(x.emulated, 0)}`;
  return [`| Passage | Coupure du logiciel | ${NEAR_STOPS.map(([, , p]) => `Point ${p}`).join(' | ')} |`, '|---|---:|---:|---:|---:|',
    ...runs.map(({ title, cutoff, near }) => `| ${title} | ${cutoff} Hz | ${near.map(cell).join(' | ')} |`)];
}

function sheet() {
  const F = compareForces(), T = compareTime('linear');
  const runs = Object.entries(TIME_RUNS).filter(([, x]) => x.stops.length).map(([name, x]) => {
    const { rows } = compareTime(name);
    return { name, ...x, rows, forces: stopForces(rows), near: nearStops(name, rows) };
  });
  const range = (list) => `${pc(Math.min(...list), 1).replace(' %', '')} à ${pc(Math.max(...list), 1)}`;
  const medians = (kind) => range(runs.map((x) => spread(x.rows, kind).median));
  const stressMedians = range(runs.map((x) => gaps(x.rows.filter((r) => r.kind === 'contrainte')).median));
  const stopGaps = runs.flatMap((x) => x.forces.stops.map((o) => Math.abs(o.gap)));
  // points 102 et 103, voisins de la butée B3 et du robinet : passages où B3 est active
  const valve = runs.filter((x) => x.name !== 'one').flatMap((x) => x.near.slice(1).map((o) => Math.abs(o.emulated / o.ref - 1)));
  // point 60, voisin de la butée B1 : passages à 600 et 900 Hz
  const cut60 = runs.filter((x) => x.cutoff > 300).map((x) => Math.abs(x.near[0].emulated / x.near[0].ref - 1));
  const one = runs.find((x) => x.name === 'one').near[0], isolated = runs.flatMap((x) => x.forces.isolated.map((o) => ({ ...o, run: x })));
  const S = Object.fromEntries(DONE.map((c) => [c, compareStresses(c)]));
  const worst = (codeId) => Math.max(...[...grouped(S[codeId].rows).values()].map((r) => Math.abs(gaps(r).worst.gap)));
  const values = Object.values(S).reduce((a, s) => a + s.rows.filter((r) => r.app != null).length, 0);
  const bend = (k) => Math.max(...T.bends.map((b) => Math.abs(b[k])));
  const time = ['déplacement', 'support', 'moment'].map((k) => spread(T.rows, k)), timeStress = gaps(T.rows.filter((r) => r.kind === 'contrainte' && !r.group.endsWith('taux')));
  return `${[
    '# Ligne « COMPLEXE » — comparaison avec le logiciel de référence', '',
    'Fiche produite par `comparaison-complexe.mjs`, à ne pas modifier à la main. Modèle et jeux de données : [cx-valeurs-attendues.md](cx-valeurs-attendues.md) et [cx-adamos-valeurs-attendues.md](cx-adamos-valeurs-attendues.md). Calculs exécutés en décembre 2026.', '',
    '- **Référence** : valeurs relevées par `lire-listing.mjs` (`listings/cx-*.json`, nombres et repères de points seulement).',
    '- **Application** : calcul normal, sans adapter le modèle au maillage du logiciel ; seule la coupure du séisme spectral passe de 100 à 105 Hz (QUESTIONS § 1 bis).', '',
    '## 1. Conclusions', '',
    `1. **Le dépouillement des quatre codes concorde.** ${values} valeurs comparées, contraintes et taux, sur toutes les équations, de chaque côté de tous les points de la ligne (les points de masse ajoutés par le logiciel n’ont pas d’équivalent dans l’application). Hors soudure d’entrée de la réduction (point 3), le plus fort écart est de ${DONE.map((c) => `${pc(worst(c), 1)} en ${SHORT[c]}`).join(', ')}. C’est la première comparaison des contraintes ASME B31.3, EN 13480-3 et CODETI avec un autre logiciel. En B31.3, elle confirme la part de torsion aux extrémités des coudes, corrigée en décembre 2026, le plafond de 138 MPa sur S_c et S_h et l’effort axial F_a/A.`,
    '2. **EN 13480-3 et CODETI : mêmes formules, mais des admissibles et un module choisis autrement.** Les écarts du point 1 sont obtenus après avoir ramené l’application aux trois règles du logiciel (`programRules`) :',
    '   - *température de f* : le logiciel prend f à la température déclarée pour le cas de charge (20 °C pour le poids, dans nos jeux de données) ; l’application la prend à la température de calcul du tube, ce qui est plus sévère pour un matériau dont f baisse à chaud ;',
    '   - *résistance au fluage* : en EN 13480-3, le logiciel plafonne f partout par la valeur `FL` du matériau. Nos jeux de données donnent 100 MPa, valeur sans objet ici : elle abaisse ses admissibles, ce n’est pas un défaut de l’application ;',
    '   - *étendue de dilatation du CODETI* : calculé ici selon l’édition 2013, le logiciel la laisse au module à chaud. L’application est établie sur l’édition 2006, dont la section C3 ne précise pas ce module : elle ramène l’étendue au module à froid (E_froid/E_chaud), comme le logiciel l’annonce pour les éditions antérieures à 2013 (QUESTIONS § 4). Cela donne 5 à 10 % de plus ici.',
    '3. **Seule différence de règle : la soudure d’entrée de la réduction concentrique (point 90).** L’application met une soudure aux deux extrémités (i = 1,8) ; le logiciel ne la compte à l’entrée que si elle est déclarée. L’application est plus sévère en ce point (QUESTIONS § 7 bis).',
    `4. **Efforts.** Dilatation à ${pc(Math.max(...summary(F.rows).filter((s) => /dilatation/.test(s.group)).map((s) => s.app.rel)))} près, séisme à trois spectres différents à ${pc(Math.max(...summary(F.rows).filter((s) => /spectral/.test(s.group)).map((s) => s.app.rel)))} près. Poids : ${pc(Math.max(...summary(F.rows).filter((s) => /poids/.test(s.group)).map((s) => s.app.rel)), 1)} au plus, à cause du poids des dérivations dans le collecteur (QUESTIONS § 13 ter).`,
    `5. **Calcul temporel linéaire**, mêmes accélérations : écart médian ${pc(time[0].median, 1)} sur les déplacements, ${pc(time[1].median, 1)} sur les réactions, ${pc(time[2].median, 1)} sur les moments et ${pc(timeStress.median, 1)} sur l’éq. (10). Les plus forts, ${pc(time[2].max, 1)} sur un moment et ${pc(Math.abs(timeStress.worst.gap), 1)} sur une contrainte, sont au coude incliné (points 80 et 81). Ils viennent des axes où chacun prend les maxima des trois composantes du moment, avant d’en faire la résultante : le logiciel imprime les moments dans le repère global et calcule la contrainte d’un coude dans son plan ; l’application utilise les axes du tube. Aux extrémités des coudes, le moment sismique de l’application diffère de ${pc(bend('tube'), 1)} au plus de celui du logiciel ; pris lui aussi dans le plan du coude, de ${pc(bend('plane'), 1)}. L’application est du côté prudent ou à ${pc(-Math.min(...T.bends.map((b) => b.tube)), 1)} près.`,
    `6. **Butées à jeu : le solveur temporel concorde avec la méthode ADAMOS.** Cinq passages, de une à quatre butées. Écarts médians : ${medians('déplacement')} sur les déplacements, ${medians('support')} sur les réactions, ${medians('moment')} sur les moments, ${stressMedians} sur l’éq. (10). Efforts des butées à ${pc(Math.max(...stopGaps), 1)} près au plus.`,
    `7. **Écarts localisés près des butées, expliqués.** Deux règles du logiciel jouent sur les moments au droit d’une butée : d’après l’émulation, il ne garde que les modes sous sa coupure, sans correction pour les efforts de choc ; et il place la masse d’un robinet en son milieu (l’application en met la moitié à chaque bout). Au point 60, à 300 mm de B1, il donne ${fr(one.ref, 0)} N·m avec 300 Hz ; l’émulation limitée aux mêmes modes donne ${fr(one.emulated, 0)}, et avec tous les modes elle rejoint l’application (${fr(one.app, 0)}). À 600 et 900 Hz, le logiciel se rapproche de l’application et l’émulation le suit à ${pc(Math.max(...cut60), 0)} près. L’application est donc du côté prudent. Aux points 102 et 103, de part et d’autre du robinet voisin de B3, l’émulation avec ces deux règles retrouve le logiciel à ${pc(Math.max(...valve), 1)} près. L’application y donne plus au point 102 et moins au point 103.`,
    `8. **Réactions isolées, non expliquées.** ${isolated.length} réactions d’ancrage ou d’amortisseur sur l’ensemble des passages s’écartent de plus de 5 % (tableau du § ${3 + DONE.length + 1}). Deux sont plus faibles dans l’application, toutes deux suivant X : PF1 dans un passage, où le logiciel lui-même change de 14 % entre 600 et 900 Hz, et surtout PF2 avec les seules butées B2 et B3. L’émulation limitée à 300 Hz donne 2,3 kN pour ce dernier, contre 1,9 avec tous les modes : la coupure n’explique qu’une partie de l’écart. Le même passage à 600 et 900 Hz permettrait de conclure ; il n’a pas été lancé.`, '',
    '## 2. Efforts (RCC-M)', '', ...forceTable(F.rows), '',
    ...DONE.flatMap((c, i) => [`## ${3 + i}. Contraintes : ${CODES[c].name}`, '', `Écart relatif de chaque valeur, point 90 à part.${c in PROGRAM_RULES ? ' Contraintes et admissibles de l’application ramenés aux règles du logiciel (conclusion 2).' : ''}`, '', ...stressTable(S[c].rows), '']),
    `## ${3 + DONE.length}. Calcul temporel linéaire`, '',
    ...forceTable(T.rows.filter((r) => r.kind !== 'contrainte')), '', ...stressTable(T.rows.filter((r) => r.kind === 'contrainte')), '',
    `## ${4 + DONE.length}. Calcul temporel avec butées à jeu`, '',
    'Mêmes accélérations, méthode ADAMOS (carte PACC) du côté du logiciel. L’application garde sa coupure de 100 Hz et corrige l’effet des modes plus élevés sur les chocs ; elle donne donc le même résultat face aux passages à 600 et 900 Hz.', '',
    '**Écarts médians**, grandeurs d’au moins 5 % de la plus grande :', '', ...runsTable(runs), '',
    '**Effort maximal des butées** (kN), référence → application :', '', ...stopTable(runs), '',
    '**Moments voisins des butées** (N·m), référence / application / émulation avec les modes du logiciel et la masse des robinets en leur milieu :', '', ...nearTable(runs), '',
    '**Réactions isolées à plus de 5 % d’écart** (kN), butées à part, à partir de 5 % de la plus grande :', '',
    '| Passage | Coupure du logiciel | Réaction | Référence → application |', '|---|---:|---|---:|',
    ...isolated.map((o) => `| ${o.run.title} | ${o.run.cutoff} Hz | ${o.label} | ${force(o)} |`),
  ].join('\n')}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  fs.writeFileSync(`${HERE}comparaison-complexe.md`, sheet());
  console.log('comparaison-complexe.md');
}
