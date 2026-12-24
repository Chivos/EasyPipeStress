// Ligne « COMPLEXE » (ligne-complexe.mjs) : l'application face aux listings du logiciel de référence.
//
//   - efforts : poids, dilatation, séisme spectral à trois spectres différents (jeu cx-rccm) ;
//   - contraintes et taux de toutes les équations, de chaque côté de tous les points de la ligne, code par code ;
//   - calcul temporel linéaire, sans butée (jeu cx-adamos-0), sur les mêmes accélérations.
//
// Usage : node docs/validation/comparaison-complexe.mjs (réécrit comparaison-complexe.md)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { caseDefs, compare, runsOf, summary } from './comparaison-listings.mjs';
import { CODES, complexModel } from './ligne-complexe.mjs';
import { savedRecord, twin } from './valeurs-attendues-complexe-adamos.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const listing = (name) => JSON.parse(fs.readFileSync(`${HERE}listings/${name}.json`, 'utf8'));

/** Codes dont le listing est disponible. */
export const DONE = ['rccm-c', 'b31-3'];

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
};

/** Deux lignes par équation : contrainte, puis taux (admissible compris). */
const stressCases = (codeId, run) => EQUATIONS[codeId].flatMap(([id, report, eq, title, stress, ratio]) => {
  const def = (name, column, read) => ({ id, run, title: `${title}${name}`, states: ['W'], report, stressOnly: true, stressRef: (v) => v[column] ?? null, stress: (c) => { const row = c.run.row(c.at, eq); return row ? read(row) : null; } });
  return [def('', stress, (r) => r.stress), def(' : taux', ratio, (r) => r.ratio)];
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
  const runs = runsOf(model('rccm-c'), L, MAP, VARIANTS);
  const cases = [DEFS.weight('1', 'linU', 'poids'), DEFS.thermal('2', 'linU', 'dilatation et déplacements d’ancrage'), DEFS.seismic('40', 'lin', 'séisme spectral')];
  return { L, rows: compare({ L, runs, supports: SUPPORTS, contacts: [], cases, frequencies: 'lin' }).filter((r) => r.kind !== 'contrainte') };
}

/** Contraintes et taux d'un code. */
export function compareStresses(codeId) {
  const L = listing(CODES[codeId].file);
  const runs = runsOf(model(codeId), L, MAP, { linU: VARIANTS.linU });
  return { L, rows: compare({ L, runs, supports: SUPPORTS, contacts: [], cases: stressCases(codeId, 'linU') }) };
}

/** Calcul temporel linéaire, à 20 °C : efforts et éq. (10). */
export function compareLinearTime() {
  const L = listing('cx-adamos-0');
  const runs = runsOf(() => twin(savedRecord(), []), L, MAP, { lin: (m) => m });
  const stress = stressCases('rccm-c', 'lin').find((c) => c.id === '500');
  return { L, rows: compare({ L, runs, supports: SUPPORTS, contacts: [], cases: [DEFS.seismic('40', 'lin', 'séisme temporel'), stress] }), bends: bendMoments(L, runs.app.lin) };
}

/**
 * Moment sismique aux extrémités des coudes, déduit de la contrainte dynamique du listing (cas 40), face à la
 * résultante des maxima de l'application pris dans les axes du tube (ceux de ses contraintes) et dans le plan
 * du coude : écarts relatifs, extrémité par extrémité.
 */
function bendMoments(L, run) {
  const { elemForces, elemPlane } = run.cases['S1-B'];
  const norm = (f, o) => Math.hypot(f[o], f[o + 1], f[o + 2]);
  return BENDS.flatMap(([a, b]) => {
    // un cintre long est coupé en plusieurs éléments par le logiciel : premier et dernier
    const elements = L.cases[40].reports['R-3b.1'].filter((x) => /ELBOW|BEND/.test(x.type));
    const first = elements.find((x) => x.a === `${a}`), last = elements.find((x) => x.b === `${b}`);
    return [[a, first, first.A], [b, last, last.B]].map(([point, e, v]) => {
      const at = run.end(e.a, e.b, `${point}`), end = at.ie * 2 + at.end;
      const reference = (v[7] * run.row(at, '10B').detail.Z) / v[6];
      return { point, tube: norm(elemForces, end * 6 + 3) / reference - 1, plane: norm(elemPlane, end * 3) / reference - 1 };
    });
  });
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

function sheet() {
  const F = compareForces(), T = compareLinearTime();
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
    `1. **RCC-M et ASME B31.3 : le dépouillement concorde.** ${values} valeurs comparées, contraintes et taux, sur toutes les équations, de chaque côté de tous les points de la ligne (les points de masse ajoutés par le logiciel n’ont pas d’équivalent dans l’application). Hors soudure d’entrée de la réduction (point 3), le plus fort écart est de ${pc(worst('rccm-c'), 1)} en RCC-M et ${pc(worst('b31-3'), 1)} en B31.3. Les taux comprennent les contraintes admissibles, prises à la température de chaque zone.`,
    '2. **ASME B31.3 : première comparaison avec un autre logiciel.** Elle confirme la part de torsion aux extrémités des coudes, corrigée en décembre 2026 : avant la correction, l’écart atteignait 2,5 % sur S_L et 2,2 % sur l’occasionnel aux points de coude. Elle confirme aussi le plafond de 138 MPa sur S_c et S_h et l’effort axial F_a/A, que le logiciel compte comme l’application.',
    '3. **Seule différence de règle : la soudure d’entrée de la réduction concentrique (point 90).** L’application met une soudure aux deux extrémités (i = 1,8) ; le logiciel ne la compte à l’entrée que si elle est déclarée. L’application est plus sévère en ce point (QUESTIONS § 7 bis).',
    `4. **Efforts.** Dilatation à ${pc(Math.max(...summary(F.rows).filter((s) => /dilatation/.test(s.group)).map((s) => s.app.rel)))} près, séisme à trois spectres différents à ${pc(Math.max(...summary(F.rows).filter((s) => /spectral/.test(s.group)).map((s) => s.app.rel)))} près. Poids : ${pc(Math.max(...summary(F.rows).filter((s) => /poids/.test(s.group)).map((s) => s.app.rel)), 1)} au plus, à cause du poids des dérivations dans le collecteur (QUESTIONS § 13 ter).`,
    `5. **Calcul temporel linéaire**, mêmes accélérations : écart médian ${pc(time[0].median, 1)} sur les déplacements, ${pc(time[1].median, 1)} sur les réactions, ${pc(time[2].median, 1)} sur les moments et ${pc(timeStress.median, 1)} sur l’éq. (10). Les plus forts, ${pc(time[2].max, 1)} sur un moment et ${pc(Math.abs(timeStress.worst.gap), 1)} sur une contrainte, sont au coude incliné (points 80 et 81). Ils viennent des axes où chacun prend les maxima des trois composantes du moment, avant d’en faire la résultante : le logiciel imprime les moments dans le repère global et calcule la contrainte d’un coude dans son plan ; l’application utilise les axes du tube. Aux extrémités des coudes, le moment sismique de l’application diffère de ${pc(bend('tube'), 1)} au plus de celui du logiciel ; pris lui aussi dans le plan du coude, de ${pc(bend('plane'), 1)}. L’application est du côté prudent ou à ${pc(-Math.min(...T.bends.map((b) => b.tube)), 1)} près.`,
    '6. **Pas encore comparés.** EN 13480-3 et CODETI : les jeux de données déclaraient une soudure arasée (`EW=1`) que le logiciel refuse avec ces codes ; ils sont corrigés, à relancer. Butées à jeu : la méthode ADAMOS n’a pas convergé avec les quatre réglages essayés (arrêt à 1,004 s sur la butée B4 pour 100 Hz, à 2,006 s sur B1 pour 300 Hz) ; d’autres réglages sont à essayer.', '',
    '## 2. Efforts (RCC-M)', '', ...forceTable(F.rows), '',
    ...DONE.flatMap((c, i) => [`## ${3 + i}. Contraintes : ${CODES[c].name}`, '', 'Écart relatif de chaque valeur, point 90 à part.', '', ...stressTable(S[c].rows), '']),
    `## ${3 + DONE.length}. Calcul temporel linéaire`, '',
    ...forceTable(T.rows.filter((r) => r.kind !== 'contrainte')), '', ...stressTable(T.rows.filter((r) => r.kind === 'contrainte')),
  ].join('\n')}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  fs.writeFileSync(`${HERE}comparaison-complexe.md`, sheet());
  console.log('comparaison-complexe.md');
}
