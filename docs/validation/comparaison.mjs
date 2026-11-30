// Comparaison des cas à supports non linéaires avec le logiciel de référence.
//
// Les valeurs de référence (REFERENCE) sont relevées dans les listings du logiciel de
// référence pour les jeux de données nl-appui-jeu.fre, nl-appui-jeu-frottement.fre et
// nl-jeux-seisme.fre (exécution du 30/11/2026). Chaque valeur est mise en regard de deux
// calculs de l'application :
//   - « application » : le calcul normal, poids réparti le long des éléments ;
//   - « poids concentré » : le même modèle, mais le poids et les masses concentrés aux
//     points de masse du logiciel de référence (un point tous les mètres au plus sur les
//     parties droites, le coude compté pour moitié à chacune de ses extrémités). C'est
//     ce que fait le logiciel de référence, en statique comme en dynamique ; ce second
//     calcul sépare donc l'effet de cette discrétisation de tout autre écart. Les coudes
//     y sont maillés à 2° (au lieu de 10°), pour approcher l'élément courbe de la référence.
//
// Usage : node docs/validation/comparaison.mjs   (réécrit comparaison.md)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeModel } from '../../src/core/model.js';
import { nonlinearSupports } from '../../src/core/examples.js';
import { G_STD } from '../../src/core/units.js';
import { runAnalysis } from '../../src/analysis.js';
import { FeSystem } from '../../src/fem/system.js';
import { buildContacts } from '../../src/fem/contact.js';
import { solveContactState } from '../../src/fem/nonlinear.js';
import { weightLoads } from '../../src/loads/weight.js';
import { thermalLoads, hotMesh } from '../../src/loads/thermal.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const E_HOT = 184000; // P265GH à 300 °C (MPa)
const K_E = 203 / 184; // E à 20 °C / E à 300 °C
/** Pas maximal des points de masse du logiciel de référence sur les parties droites (mm). */
const MASS_POINT_SPACING = 1000;

// ---------------------------------------------------------------------------------------
// Poids et masses concentrés aux points de masse
// ---------------------------------------------------------------------------------------

/**
 * Masses nodales (translations) : chaque élément droit pour moitié à ses deux nœuds,
 * chaque coude pour moitié à ses deux extrémités (points de tangence).
 */
export function concentratedMass(mesh, { points = true } = {}) {
  const m = new Float64Array(mesh.nodes.length * 6);
  const ends = new Map(); // coude → [premier nœud, dernier nœud]
  for (const e of mesh.elements) {
    if (!e.bend) continue;
    const v = ends.get(e.bend);
    if (v) v[1] = e.n2;
    else ends.set(e.bend, [e.n1, e.n2]);
  }
  for (const e of mesh.elements) {
    const me = (e.mpl.metal + e.mpl.fluid + e.mpl.insul) * e.massLength;
    for (const node of e.bend ? ends.get(e.bend) : [e.n1, e.n2]) for (let d = 0; d < 3; d++) m[node * 6 + d] += me / 2;
  }
  if (points) for (const pm of mesh.pointMasses) for (let d = 0; d < 3; d++) m[pm.node * 6 + d] += pm.m;
  return m;
}

/** Charges de poids propre concentrées aux points de masse (aucune charge répartie). */
export function concentratedWeight(sys, lc) {
  const exact = weightLoads(sys, lc); // masses ponctuelles et précharges : déjà nodales
  const F = Float64Array.from(exact.F);
  const m = concentratedMass(sys.mesh, { points: false });
  for (let i = 0; i < sys.mesh.nodes.length; i++) for (let d = 0; d < 3; d++) F[i * 6 + d] -= m[i * 6 + d] * G_STD * sys.mesh.up[d];
  return { F, elemEq: exact.elemEq.map((fe) => fe && fe.map(() => 0)) };
}

// ---------------------------------------------------------------------------------------
// Calculs
// ---------------------------------------------------------------------------------------

/** Modèle à supports bilatéraux sans jeu ni frottement (cas linéaires 1 et 2, modal). */
function bilateral(model) {
  model.settings.solver = 'linear';
  for (const c of model.components) {
    if (c.type !== 'support') continue;
    if (c.kind === 'rest') c.kind = 'clamp';
    c.gap = '';
    c.friction = '';
  }
  return model;
}
function prepare(model, concentrated) {
  if (concentrated) Object.assign(model.settings, { meshMaxLength: MASS_POINT_SPACING, bendDivisionAngle: 2 });
  const seis = model.loadCases.find((c) => c.type === 'seismic');
  if (seis) Object.assign(seis, { cutoff: 100, maxModes: 300 });
  return normalizeModel(model);
}
const frequencies = (r, concentrated) => {
  if (!concentrated) return r.modal.modes.map((md) => md.freq);
  const sys = new FeSystem(r.mesh, { shear: true, dynamic: true });
  sys.lumpedMass = () => concentratedMass(r.mesh);
  return sys.modal({ maxModes: 300, fmax: 100 }).modes.map((md) => md.freq);
};

/**
 * Tous les états d'un jeu de données : base linéaire (cas 1 et 2, modal) et états non
 * linéaires 100 (poids seul à froid) et 101 (poids + dilatation, module à chaud).
 */
export function compute({ friction, concentrated }) {
  const wOf = (sys, model) => {
    const lc = model.loadCases.find((c) => c.type === 'weight');
    return concentrated ? concentratedWeight(sys, lc) : weightLoads(sys, lc);
  };
  // base linéaire
  const lm = prepare(bilateral(nonlinearSupports({ friction: '' })), concentrated);
  const lr = runAnalysis(lm);
  const W = lr.sys.solveStatic(wOf(lr.sys, lm));
  const T = lr.cases.find((c) => c.type === 'thermal');
  // états non linéaires
  const model = prepare(nonlinearSupports({ friction }), concentrated);
  const r = runAnalysis(model);
  const { mesh, sys } = r;
  const wl = wOf(sys, model);
  const mh = hotMesh(mesh);
  const tl = thermalLoads(mh, model, model.loadCases.find((c) => c.type === 'thermal'));
  const add = (a, b) => a.map((fa, i) => (fa && b[i] ? fa.map((v, k) => v + b[i][k]) : fa ?? b[i]));
  const { contacts, baseSprings } = buildContacts(mesh);
  const cold = solveContactState({ mesh, loads: wl, contacts, baseSprings, name: 'W' });
  const service = solveContactState({ mesh: mh, loads: { F: wl.F, elemEq: add(wl.elemEq, tl.elemEq), imposed: tl.imposed }, contacts, baseSprings, guess: cold.zones, name: 'W+T1' });
  return { lin: { mesh: lr.mesh, W, T, freqs: frequencies(lr, concentrated) }, nl: { mesh, cold, service } };
}

/** Fréquences propres du cas « NL-JEUX-SEISME » : quatre supports bilatéraux, module à 300 °C. */
export function seismicTwinFrequencies(concentrated) {
  const m = JSON.parse(fs.readFileSync(HERE + 'nl-jeux-seisme.json', 'utf8'));
  for (const mat of m.materials) for (const row of mat.table) row.E = E_HOT;
  const r = runAnalysis(prepare(bilateral(m), concentrated));
  return frequencies(r, concentrated);
}

// ---------------------------------------------------------------------------------------
// Grandeurs comparées
// ---------------------------------------------------------------------------------------

// point du jeu de données → nœud de l'application
const NODE = { 10: '10', 20: '20A', 21: '20B', 30: '30', 40: '40A', 41: '40B', 50: '50', 60: '60' };
const DOF = { DX: 0, DY: 1, DZ: 2, FX: 0, FY: 1, FZ: 2, MX: 3, MY: 4, MZ: 5 };
/** Déplacement (mm). */
const U = (mesh, st, pt, c) => st.u[mesh.nodeIndex.get(NODE[pt]) * 6 + DOF[c]];
/** Action du support sur la tuyauterie (N, N·m) : convention du logiciel de référence. */
const S = (mesh, st, label, c) => {
  const v = -st.supportLoads[mesh.supports.findIndex((s) => s.label === label) * 6 + DOF[c]];
  return DOF[c] > 2 ? v / 1e3 : v;
};
/** Extrémité d'élément au point pt (côté coude si demandé) : { e, o } avec o = position dans elemForces. */
const endAt = (mesh, pt, bend) => {
  const nd = mesh.nodeIndex.get(NODE[pt]);
  const ie = mesh.elements.findIndex((e) => (e.n1 === nd || e.n2 === nd) && !!e.bend === !!bend);
  const e = mesh.elements[ie];
  return { e, o: ie * 12 + (e.n1 === nd ? 0 : 6) };
};
/** Moment résultant (N·m) d'un état, ou de la différence de deux états, au point pt. */
const M = (mesh, pt, a, b = null, bend = false) => {
  const { o } = endAt(mesh, pt, bend);
  return Math.hypot(...[3, 4, 5].map((k) => a.elemForces[o + k] - (b ? b.elemForces[o + k] : 0))) / 1e3;
};
const modulus = (e) => Math.PI * e.sec.rm ** 2 * e.sec.t; // Z = π·r²·tₙ
/** Éq. (7) : i·M/Z (MPa), M en N·m. */
const eq7 = (mesh, pt, bend, m, k = 1) => {
  const { e } = endAt(mesh, pt, bend);
  return (e.factors.i * m * 1e3 * k) / modulus(e);
};
/** Éq. (6) : P·Dₒ/(4tₙ) + 0,75i·M/Z (MPa), M en N·m. */
const eq6 = (mesh, pt, bend, m) => {
  const { e } = endAt(mesh, pt, bend);
  return (e.P1 * e.sec.od) / (4 * e.sec.t) + (Math.max(0.75 * e.factors.i, 1) * m * 1e3) / modulus(e);
};

/**
 * Valeurs de référence : [groupe, grandeur, unité, valeur du listing, fonction de calcul, options].
 * Option `indicatif` : grandeur hors comparaison stricte (force d'adhérence à froid, qui
 * dépend de la raideur d'adhérence, différente dans les deux logiciels).
 */
function rows(friction) {
  const F = !!friction;
  const lin = (c) => c.lin, nl = (c) => c.nl;
  const out = [];
  const add = (group, label, unit, ref, get, opt = {}) => out.push({ group, label, unit, ref, get, ...opt });
  const u = (g, st, name, pt, c, ref) => add(g, `${name} ${c} point ${pt}`, 'mm', ref, (x) => U(st(x).mesh, st(x)[name === 'cas 1' ? 'W' : name === 'cas 2' ? 'T' : name === 'cas 100' ? 'cold' : 'service'], pt, c));
  const s = (g, st, key, name, sup, c, ref, opt) => add(g, `${name} ${sup} ${c}`, DOF[c] > 2 ? 'N·m' : 'N', ref, (x) => S(st(x).mesh, st(x)[key], sup, c), opt);

  // --- base linéaire (identique dans les deux jeux de données)
  let g = 'Cas 1 — poids, supports bilatéraux';
  u(g, lin, 'cas 1', 20, 'DY', -0.131);
  u(g, lin, 'cas 1', 40, 'DZ', -0.915);
  u(g, lin, 'cas 1', 41, 'DZ', -0.802);
  for (const [sup, c, ref] of [['PF1', 'FZ', 2300], ['PF1', 'MX', -205], ['PF1', 'MZ', -65], ['A1', 'FZ', 3459], ['A2', 'FZ', 4210], ['G1', 'FX', 33], ['PF2', 'FZ', 111], ['PF2', 'MX', 475], ['PF2', 'MY', -118]]) s(g, lin, 'W', 'cas 1', sup, c, ref);
  add(g, 'éq. (6) point 30', 'MPa', 26.23, (x) => eq6(x.lin.mesh, 30, false, M(x.lin.mesh, 30, x.lin.W)));
  add(g, 'éq. (6) point 50', 'MPa', 28.82, (x) => eq6(x.lin.mesh, 50, false, M(x.lin.mesh, 50, x.lin.W)));

  g = 'Cas 2 — dilatation, supports bilatéraux';
  for (const [pt, c, ref] of [[20, 'DX', -11.691], [20, 'DY', -3.317], [20, 'DZ', 10.003], [30, 'DX', -2.97], [30, 'DY', -12.805], [40, 'DZ', -4.201], [50, 'DY', -11.165]]) u(g, lin, 'cas 2', pt, c, ref);
  for (const [sup, c, ref] of [['PF1', 'FX', 16540], ['PF1', 'FY', 2378], ['PF1', 'FZ', 12278], ['PF1', 'MX', -7158], ['PF1', 'MY', 32384], ['PF1', 'MZ', 3487], ['A1', 'FZ', -16183], ['A2', 'FZ', 7755], ['G1', 'FX', -27567], ['PF2', 'FX', 11027], ['PF2', 'FZ', -3850], ['PF2', 'MZ', 10780]]) s(g, lin, 'T', 'cas 2', sup, c, ref);
  add(g, 'éq. (7) point 10, avec E_froid/E_chaud', 'MPa', 128.69, (x) => eq7(x.lin.mesh, 10, false, M(x.lin.mesh, 10, x.lin.T), K_E));
  add(g, 'éq. (7) coude, point 21, avec E_froid/E_chaud', 'MPa', 129.53, (x) => eq7(x.lin.mesh, 21, true, M(x.lin.mesh, 21, x.lin.T, null, true), K_E));

  g = 'Fréquences propres — module à froid, supports bilatéraux';
  [9.02, 11.66, 18.13, 22.91, 55.5, 58.31, 79.3, 84.12, 86.83, 90.39].forEach((ref, i) => add(g, `mode ${i + 1}`, 'Hz', ref, (x) => x.lin.freqs[i]));

  // --- états non linéaires
  g = 'Cas 100 — poids seul à froid';
  for (const [pt, c, ref] of [[20, 'DY', F ? -0.057 : -0.131], [40, 'DZ', F ? -0.906 : -0.915], [41, 'DZ', F ? -0.796 : -0.803], [50, 'DX', F ? 0 : -0.012]]) u(g, nl, 'cas 100', pt, c, ref);
  for (const [sup, c, ref, opt] of [
    ['A1', 'FZ', F ? 3449 : 3453], ['A2', 'FZ', F ? 4208 : 4211], ['G1', 'FX', 0],
    ...(F ? [['A1', 'FX', 39], ['A1', 'FY', 131], ['A2', 'FX', -17], ['A2', 'FY', -43, { indicatif: true }]] : []),
    ['PF1', 'FX', F ? -25 : -15], ['PF1', 'FY', F ? -88 : -18], ['PF1', 'FZ', 2305], ['PF1', 'MX', F ? -20 : -206], ['PF1', 'MZ', F ? -89 : -64],
    ['PF2', 'FZ', F ? 118 : 111], ['PF2', 'MX', F ? 469 : 476], ['PF2', 'MY', F ? -113 : -118],
  ]) s(g, nl, 'cold', 'cas 100', sup, c, ref, opt);
  add(g, 'éq. (6) point 50', 'MPa', F ? 28.77 : 28.82, (x) => eq6(x.nl.mesh, 50, false, M(x.nl.mesh, 50, x.nl.cold)));

  g = 'Cas 101 — poids + dilatation à 300 °C';
  for (const [pt, c, ref] of [[20, 'DX', F ? -7.835 : -7.836], [20, 'DY', -2.489], [21, 'DZ', 11.401], [30, 'DY', F ? -11.589 : -11.595], [30, 'DZ', 7.048], [40, 'DX', 12.681], [40, 'DZ', -0.874], [41, 'DZ', -1.146], [50, 'DX', F ? 5.011 : 5.012], [50, 'DY', F ? -11.152 : -11.166]]) u(g, nl, 'cas 101', pt, c, ref);
  for (const [sup, c, ref] of [
    ['A1', 'FZ', 0], ['A2', 'FZ', F ? 4196 : 4197], ['G1', 'FX', F ? -11220 : -11735],
    ...(F ? [['A2', 'FX', -516], ['A2', 'FY', 1148], ['G1', 'FY', 3366]] : []),
    ['PF1', 'FX', F ? 9728 : 9729], ['PF1', 'FY', F ? 2116 : 2117], ['PF1', 'FZ', 6001], ['PF1', 'MX', F ? -5662 : -5663], ['PF1', 'MY', 20515], ['PF1', 'MZ', F ? 3477 : 3479],
    ['PF2', 'FX', F ? 2007 : 2006], ['PF2', 'FY', F ? -6630 : -2117], ['PF2', 'FZ', -118], ['PF2', 'MX', 701], ['PF2', 'MY', -1497], ['PF2', 'MZ', F ? -4217 : -4219],
  ]) s(g, nl, 'service', 'cas 101', sup, c, ref);

  g = 'Cas 200 — étendue 101 − 100';
  const range = F
    ? { 10: [5642, 20543, 3566], 21: [969, 7591, 2894], 30: [969, 521, 1943], 40: [969, 1308, 8565], 50: [476, 1384, 10232], 60: [232, 1384, 4220] }
    : { 10: [5457, 20520, 3543], 21: [947, 7584, 2892], 30: [947, 529, 1794], 40: [947, 1305, 8614], 50: [461, 1379, 10222], 60: [225, 1379, 4250] };
  for (const [pt, v] of Object.entries(range)) add(g, `moment résultant point ${pt}`, 'N·m', Math.hypot(...v), (x) => M(x.nl.mesh, +pt, x.nl.service, x.nl.cold));
  for (const [pt, bend, ref] of [[10, false, F ? 75.57 : 75.32], [21, true, F ? 69.78 : 69.7], [40, true, F ? 74.36 : 74.75], [50, false, F ? 36.16 : 36.13]]) {
    add(g, `éq. (7) ${bend ? 'coude, ' : ''}point ${pt}, sans E_froid/E_chaud`, 'MPa', ref, (x) => eq7(x.nl.mesh, pt, bend, M(x.nl.mesh, pt, x.nl.service, x.nl.cold, bend)));
  }
  return out;
}

/** Écart admis entre le listing (valeurs arrondies) et le calcul « poids concentré ». */
export function tolerance(row) {
  const a = Math.abs(row.ref);
  if (row.unit === 'mm') return 0.0015 + 0.001 * a;
  if (row.unit === 'Hz') return 0.06;
  if (row.unit === 'MPa') return 0.02 + 0.0015 * a;
  return 1.5 + 0.0015 * a; // N, N·m
}

/** Tableau de comparaison d'un jeu de données : référence, application, poids concentré. */
export function compare(friction) {
  const app = compute({ friction, concentrated: false });
  const conc = compute({ friction, concentrated: true });
  return rows(friction).map((r) => ({ ...r, app: r.get(app), conc: r.get(conc) }));
}

/** Fréquences du cas « NL-JEUX-SEISME » (le modal a tourné avant l'arrêt du calcul). */
export function compareSeismicTwin() {
  const ref = [9.07, 17.24, 21.7, 52.83, 55.51, 73.96, 79.37, 82.45, 86.06, 97.59];
  const app = seismicTwinFrequencies(false), conc = seismicTwinFrequencies(true);
  return ref.map((v, i) => ({ group: 'Fréquences propres — module à 300 °C, quatre supports bilatéraux', label: `mode ${i + 1}`, unit: 'Hz', ref: v, app: app[i], conc: conc[i] }));
}

// ---------------------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------------------

function table(list) {
  const digits = (r) => (r.unit === 'mm' ? 3 : r.unit === 'Hz' || r.unit === 'MPa' ? 2 : 0);
  const n = (v, d) => {
    const s = v.toFixed(d);
    return /^-0\.?0*$/.test(s) ? s.slice(1) : s;
  };
  const gap = (v, r) => {
    if (Math.abs(r.ref) < (r.unit === 'mm' ? 0.05 : r.unit === 'Hz' || r.unit === 'MPa' ? 0.5 : 50)) return `${n(v - r.ref, digits(r))} ${r.unit}`;
    return `${n((v / r.ref - 1) * 100, 2)} %`;
  };
  const out = [];
  let group = null;
  for (const r of list) {
    if (r.group !== group) {
      group = r.group;
      out.push('', `### ${group}`, '', '| Grandeur | Unité | Référence | Application | Écart | Poids concentré | Écart |', '|---|---|---:|---:|---:|---:|---:|');
    }
    const d = digits(r);
    out.push(`| ${r.label}${r.indicatif ? ' *' : ''} | ${r.unit} | ${n(r.ref, d)} | ${n(r.app, d)} | ${gap(r.app, r)} | ${n(r.conc, d)} | ${gap(r.conc, r)} |`);
  }
  return out;
}

function sheet() {
  const out = [];
  const p = (...a) => out.push(...a);
  p('# Cas à supports non linéaires — comparaison avec le logiciel de référence', '');
  p('Fiche produite par `comparaison.mjs`. Les valeurs de référence sont relevées dans les listings du logiciel de référence (exécution du 30/11/2026 des jeux de données de ce dossier).', '');
  p('- **Référence** : valeur imprimée, arrondie comme dans le listing.');
  p('- **Application** : calcul normal de l’application, poids réparti le long des éléments.');
  p('- **Poids concentré** : même modèle, poids et masses concentrés aux points de masse du logiciel de référence (un point par mètre au plus sur les parties droites, le coude pour moitié à chaque extrémité), coudes maillés à 2° au lieu de 10°. Ce calcul n’existe que dans ce script, pour séparer l’effet de la discrétisation.');
  p('- Efforts : action du support sur la tuyauterie, repère global (convention du logiciel de référence, signe opposé à celui des fiches de valeurs attendues).', '');
  p('## 1. Ce que montre la comparaison', '');
  p('1. **Raideur identique.** Le cas de dilatation linéaire (cas 2), qui ne dépend pas du poids, concorde à 0,1 % près avec le maillage par défaut, et à 0,01 % près avec des coudes maillés à 2° : poutres avec cisaillement, coefficient de flexibilité des coudes, raideur des supports et module à chaud sont les mêmes.');
  p('2. **Solveur non linéaire confirmé.** Mêmes états de contact (A1 décolle de 7,05 mm, G1 rattrape son jeu de 5 mm du côté +X), mêmes efforts ; avec frottement, mêmes forces de glissement (μ·R) et même direction.');
  p('3. **Le seul écart systématique vient du poids.** Le logiciel de référence concentre le poids aux points de masse ; l’application le répartit, ce qui est le calcul exact. L’écart atteint 2 % sur les flèches de poids, 0,5 % sur les appuis, et davantage sur les petites valeurs (réaction et moment de l’ancrage PF2). En concentrant le poids de la même façon, l’application retrouve le listing à son arrondi près (colonne « Poids concentré »).');
  p('4. **Même constat en dynamique.** Avec les masses concentrées aux mêmes points, les dix premières fréquences concordent à 0,05 Hz près (moins de 0,1 %) ; l’écart du calcul normal (jusqu’à 1,2 %) vient du pas des masses, plus fin dans l’application.');
  p('5. **Étendue entre deux états non linéaires.** Le logiciel de référence ne ramène pas cette étendue au module à froid (les cas 100 et 101 sont des cas de poids) : l’éq. (7) du cas 200 est i·M/Z sans le facteur E_froid/E_chaud = 1,103, alors que ce facteur est bien appliqué au cas de dilatation linéaire (cas 2). L’application l’applique dans les deux situations (RCC-M C 3672.3) : ses contraintes d’étendue sont donc supérieures de 10,3 % à celles du cas 200.');
  p('6. **Hypothèses de saisie vérifiées.** Un cas de poids (`TY=3`) dont la carte `OPER` est à 300 °C contient bien le poids et la dilatation ; dans les cas linéaires et en modal, les supports non linéaires agissent comme des blocages bilatéraux sans jeu ; le modal de `FREQ RF=2` prend le module du cas 2 (300 °C).', '');
  p('Les grandeurs marquées * sont des forces d’adhérence à froid : elles dépendent de la raideur d’adhérence, différente dans les deux logiciels, et ne sont données que pour l’ordre de grandeur.', '');
  p('## 2. Jeu de données `nl-appui-jeu.fre` (sans frottement)');
  p(...table(compare('')), '');
  p('## 3. Jeu de données `nl-appui-jeu-frottement.fre` (μ = 0,3)', '');
  p('La base linéaire (cas 1, cas 2, modal) est celle du § 2 : seuls les états non linéaires sont repris.');
  p(...table(compare(0.3).filter((r) => /^Cas (100|101|200)/.test(r.group))), '');
  p('## 4. Jeu de données `nl-jeux-seisme.fre`', '');
  p('Le calcul s’est arrêté sur une erreur d’ordre des cartes d’analyse (ordre imposé : `FREQ`, `LCAS`, `NCAS`, `RCAS`, `CCAS`, `CSTR`, puis `SPEC` ; jeu de données corrigé depuis). L’analyse modale avait déjà tourné : elle confirme l’essai 3 de la fiche (module à 300 °C, quatre supports actifs dans les deux sens). Les essais 1 et 2 restent à comparer.');
  p(...table(compareSeismicTwin()), '');
  return out.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  fs.writeFileSync(HERE + 'comparaison.md', sheet());
  console.log('écrit : docs/validation/comparaison.md');
}
