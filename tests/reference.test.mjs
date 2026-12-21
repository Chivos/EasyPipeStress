// Cas de validation de la littérature (src/core/examples-validation.js) :
// comparaison aux valeurs publiées.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeModel } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';
import { spectrumAt } from '../src/fem/spectral.js';
import { nureg1677p1, nureg1677p2, nureg1677p3, nureg1677p5, nureg1677p7, bm3, sdll14 } from '../src/core/examples-validation.js';

const run = (m) => runAnalysis(normalizeModel(JSON.parse(JSON.stringify(m))));
const within = (v, ref, tol, msg) => assert.ok(Math.abs(v / ref - 1) < tol, `${msg} : ${v} / ${ref}`);
const IN = 25.4;
const LBF = 4.4482216;
const INLB = 112.9848; // N·mm par in·lb

test('Spectre : interpolation linéaire en période', () => {
  const pts = [[10, 1], [40, 0.4]];
  // T = 0,05 s entre 0,1 s (1 g) et 0,025 s (0,4 g) : 1 − (0,05/0,075)·0,6 = 0,6
  assert.ok(Math.abs(spectrumAt(pts, 20, 'period') - 0.6) < 1e-12);
  assert.ok(Math.abs(spectrumAt(pts, 20, 'linear') - 0.8) < 1e-12);
});

test('NUREG/CR-1677 vol. 1, problème 1 : fréquences, déplacements et réactions aux ancrages', () => {
  const r = run(nureg1677p1());
  [28.53, 55.77, 81.5, 141.7, 162.8].forEach((f, k) => within(r.modal.modes[k].freq, f, 0.001, `mode ${k + 1}`));
  assert.equal(r.modal.modes.filter((x) => x.freq < 180).length, 5, 'cinq modes retenus');
  const S = r.cases[0];
  const u = (n, d) => S.u[r.mesh.nodeIndex.get(n) * 6 + d];
  // déplacements (in) et rotations (rad) du rapport : UX(5), UY(7), UZ(4), ROTX(3), ROTY(7), ROTZ(3)
  for (const [n, d, v] of [['C1B', 0, 7.84967e-3 * IN], ['C2A', 1, 2.49629e-3 * IN], ['C1M', 2, 1.74471e-2 * IN], ['C1A', 3, 1.8413e-4], ['C2A', 4, 2.12142e-4], ['C1A', 5, 7.01236e-5]]) {
    within(u(n, d), v, 0.002, `déplacement ${n} ${d}`);
  }
  // efforts aux ancrages du rapport (lb, in·lb), ramenés aux axes globaux
  const reac = { A1: [17.88, 4.958, 36.43, 3227, 629.6, 1394], A11: [34.78, 7.472, 24.02, 774.5, 2477, 113.0] };
  for (const [lab, v] of Object.entries(reac)) {
    const k = r.mesh.supports.findIndex((s) => s.label === lab);
    v.forEach((x, d) => within(S.supportLoads[k * 6 + d] / (d < 3 ? LBF : INLB), x, 0.003, `${lab} composante ${d}`));
  }
});

test('NUREG/CR-1677 vol. 1, problème 2 : fréquences, double symétrie, déplacements, modes voisins', () => {
  const m = nureg1677p2();
  const r = run(m);
  [8.712, 8.8062, 17.5079, 40.3668, 41.6264].forEach((f, k) => within(r.modal.modes[k].freq, f, 0.0002, `mode ${k + 1}`));
  const S = r.cases[0];
  assert.equal(S.info.modesUsed, 5, 'cinq modes retenus (le sixième est à 42,4 Hz)');
  assert.ok(r.modal.modes[5].freq > 42 && r.modal.modes[5].freq < 43);
  const at = (n) => r.mesh.nodeIndex.get(n) * 6;
  const u = (n, d) => S.u[at(n) + d] / IN;
  // déplacements du rapport (in, trois chiffres) : composantes horizontales des nœuds 1 et 7
  for (const [n, d, v] of [['1', 0, 2.3e-1], ['1', 2, 2.25e-1], ['7', 0, 4.61e-1], ['7', 2, 4.46e-1]]) within(u(n, d), v, 0.003, `déplacement ${n} ${'XYZ'[d]}`);
  // double symétrie : mêmes déplacements aux quatre mi-hauteurs, aux quatre angles, et aux nœuds homologues du cadre
  for (const group of [['1', '2', '3', '4'], ['7', '10', '12', '5'], ['8', '9', '13', '14'], ['6', '11']]) {
    for (const n of group.slice(1)) for (const d of [0, 1, 2]) within(u(n, d), u(group[0], d), 1e-6, `symétrie ${group[0]} / ${n} ${'XYZ'[d]}`);
  }
  // mêmes efforts aux quatre encastrements
  for (let k = 1; k < 4; k++) for (let d = 0; d < 6; d++) within(S.supportLoads[k * 6 + d], S.supportLoads[d], 1e-6, `réaction ${k} ${d}`);

  // Composante verticale. Elle vient de deux modes voisins (8,71 Hz, excité suivant X, et 8,81 Hz,
  // excité suivant Z). La SRSS de l'application donne 9,26e-4 et 1,83e-3 in (le manuel de vérification
  // de ROHR2 trouve de même 0,91e-3 et 1,79e-3). Le rapport regroupe les modes distants de moins de
  // 10 % et les ajoute en valeur absolue : 1,27e-3 et 2,52e-3 in, retrouvés ici à partir des modes.
  within(u('1', 1), 0.91e-3, 0.03, 'vertical nœud 1, SRSS');
  within(u('7', 1), 1.79e-3, 0.03, 'vertical nœud 7, SRSS');
  const sp = m.loadCases[0].spectra;
  const modes = r.modal.modes.slice(0, 5);
  const modal = (n, d) => modes.map((mo) => Math.hypot(...['X', 'Y', 'Z'].map((dir, k) => (mo.gamma[k] * sp[dir].factor * spectrumAt(sp[dir].points, mo.freq, 'period') * 9806.65) / mo.omega ** 2 * mo.phi[at(n) + d])) / IN);
  const groups = [];
  modes.forEach((mo, k) => (groups.length && mo.freq <= 1.1 * modes[groups.at(-1)[0]].freq ? groups.at(-1).push(k) : groups.push([k])));
  assert.deepEqual(groups, [[0, 1], [2], [3, 4]], 'modes voisins');
  const srss = (v) => Math.hypot(...v);
  const grouped = (v) => Math.hypot(...groups.map((g) => g.reduce((s, k) => s + v[k], 0)));
  within(srss(modal('1', 1)), u('1', 1), 1e-6, 'recomposition modale');
  within(grouped(modal('1', 1)), 1.27e-3, 0.01, 'vertical nœud 1, modes regroupés');
  within(grouped(modal('7', 1)), 2.52e-3, 0.01, 'vertical nœud 7, modes regroupés');
  // les composantes horizontales ne dépendent que d'un mode : le regroupement ne les change pas
  within(grouped(modal('7', 0)), u('7', 0), 1e-3, 'horizontal inchangé');
});

test('NUREG/CR-1677 vol. 1, problème 3 : piquage, coudes sous pression, appui incliné', () => {
  const r = run(nureg1677p3());
  // fréquences du jeu de vérification ANSYS vm-nr1677-1-3a (ressorts suivant Y)
  [9.36, 12.71, 15.38, 17.8, 21.6, 25.1, 32.03, 38.07, 40.29, 48.9].forEach((f, k) => within(r.modal.modes[k].freq, f, 0.001, `mode ${k + 1}`));
  const S = r.cases[0];
  assert.equal(S.info.modesUsed, 10, 'dix modes retenus');
  // déplacements (in) et rotations (rad) du rapport, nœuds 3, 7, 10, 14, 15 et 18
  const nrc = {
    B3A: [8.47772e-2, 1.31246e-4, 2.03664e-1, 2.71028e-3, 2.40035e-3, 1.15789e-3],
    B7A: [1.25294e-1, 8.65619e-2, 1.85498e-5, 1.63618e-3, 4.9938e-3, 1.14563e-3],
    10: [2.89916e-2, 6.26359e-2, 1.66533e-1, 9.25098e-4, 1.36094e-3, 8.76265e-4],
    B14A: [2.2413e-1, 2.15424e-2, 1.67543e-1, 4.41202e-4, 2.36092e-3, 1.34865e-3],
    15: [2.35546e-1, 4.24471e-4, 1.68424e-1, 7.29864e-4, 2.29732e-3, 1.90095e-3],
    18: [7.68156e-2, 7.87802e-2, 1.11073e-1, 4.75351e-4, 1.58059e-3, 5.55182e-4],
  };
  for (const [n, v] of Object.entries(nrc)) v.forEach((x, d) => within(S.u[r.mesh.nodeIndex.get(n) * 6 + d] / (d < 3 ? IN : 1), x, 0.005, `déplacement ${n} ${d}`));
  // réactions du rapport (lb, in·lb)
  const load = (lab) => S.supportLoads.slice(r.mesh.supports.findIndex((s) => s.label === lab) * 6).slice(0, 6).map((x, d) => x / (d < 3 ? LBF : INLB));
  [209.2, 154.4, 463.3, 43130, 13490, 18060].forEach((x, d) => within(load('A1')[d], x, 0.003, `A1 composante ${d}`));
  for (const [lab, d, x] of [['R7', 2, 1855], ['R9', 0, 1135], ['R11', 1, 513.2], ['R13', 1, 406.2]]) within(load(lab)[d], x, 0.003, lab);
  within(Math.hypot(...load('A29').slice(0, 3)), 966.8, 0.003, 'appui incliné');

  // Les fréquences imprimées dans le rapport viennent d'un calcul où les ressorts des nœuds 11 et 13
  // sont couchés suivant Z (nœuds 27 et 28 échangés dans la table « generated nodal data »).
  const swapped = nureg1677p3();
  for (const c of swapped.components) if (['R11', 'R13'].includes(c.label)) c.dofs = 'DZ';
  const z = run(swapped).modal.modes;
  [7.118, 12.65, 15.8, 17.19, 21.39, 25.01, 28.59, 36.41, 40.67, 48.73].forEach((f, k) => within(z[k].freq, f, 0.002, `mode ${k + 1}, ressorts suivant Z`));
  // sans le raidissement des coudes par la pression, les fréquences baissent de 2 % au plus
  const soft = nureg1677p3();
  soft.code.params.pressureCorrection = false;
  const f0 = run(soft).modal.modes[0].freq;
  assert.ok(f0 > 0.975 * 9.36 && f0 < 0.985 * 9.36, `mode 1 sans correction de pression : ${f0}`);
});

test('NUREG/CR-1677 vol. 1, problème 5 : onze fréquences et déplacements d’une ligne à deux robinets', () => {
  const r = run(nureg1677p5());
  const f = r.modal.modes.map((x) => x.freq);
  // fréquences du rapport (EPIPE)
  [4.036, 4.257, 9.116, 11.19, 17.11, 18.17, 22.38, 27.19, 28.01, 37.98, 40.97].forEach((v, k) => within(f[k], v, 0.0025, `mode ${k + 1}`));
  const S = r.cases[0];
  assert.equal(S.info.modesUsed, 11, 'onze modes retenus (le douzième est à 49,6 Hz)');
  assert.ok(f[11] > 49 && f[11] < 50);
  // tube sans masse : la masse du modèle est celle des quatorze masses ponctuelles (38,3508 lb·s²/in)
  within(r.modal.totalMass[0], 38.35081 * 0.17512684, 1e-5, 'masse totale (t)');
  // déplacements (in) et rotations (rad) du rapport aux nœuds 8 (B7B), 10 (B9B), 15, 23 et 25
  const nrc = {
    B7B: [8.93296e-2, 9.11604e-3, 4.58765e-2, 3.75297e-4, 2.91741e-4, 1.95557e-4],
    B9B: [8.12776e-2, 4.31106e-2, 4.65745e-2, 4.14824e-4, 6.51676e-5, 1.66397e-4],
    15: [4.87774e-2, 3.14926e-2, 2.80468e-2, 4.28556e-4, 5.40307e-4, 6.61742e-5],
    23: [2.87394e-3, 4.48458e-3, 9.58944e-3, 1.40334e-4, 4.39334e-5, 4.94977e-5],
    25: [1.78012e-3, 3.24128e-3, 5.68741e-3, 1.20501e-4, 5.29035e-5, 4.73357e-5],
  };
  for (const [n, v] of Object.entries(nrc)) v.forEach((x, d) => within(S.u[r.mesh.nodeIndex.get(n) * 6 + d] / (d < 3 ? IN : 1), x, 0.005, `déplacement ${n} ${d}`));
  // les coudes B6 et B7 se suivent sans partie droite : un seul nœud au raccord, qui porte masse et appui
  assert.ok(r.mesh.nodes.some((n) => n.label === 'B6B') && !r.mesh.nodes.some((n) => n.label === 'B7A'));
  assert.equal(r.mesh.nodeIndex.get('B7A') ?? r.mesh.nodeIndex.get('B6B'), r.mesh.nodeIndex.get('B6B'));
});

test('NUREG/CR-1677 vol. 1, problème 7 : vingt-deux modes, regroupement des modes voisins (solutions 7a et 7b)', () => {
  const m = nureg1677p7();
  const r = run(m);
  const nrcF = [5.034, 7.813, 8.193, 8.977, 9.312, 9.895, 13.22, 14.96, 15.07, 17.75, 18.21, 22.9, 25.02, 25.85, 26.94, 28.13, 30.3, 35.22, 37.1, 42.61, 44.42, 48.09];
  nrcF.forEach((f, k) => within(r.modal.modes[k].freq, f, 0.0005, `mode ${k + 1}`));
  const S = r.cases[0];
  assert.equal(S.info.modesUsed, 22, 'vingt-deux modes retenus');
  const at = (n) => r.mesh.nodeIndex.get(n) * 6;
  const unit = (d) => (d < 3 ? IN : 1);
  const u = (n, d) => S.u[at(n) + d] / unit(d);
  // solution 7a du rapport (in, rad) ; aux nœuds 8, 11, 15, 25 et 35, le regroupement des modes est sans effet
  const a = {
    B6B: [5.56728e-2, 2.43834e-1, 4.25286e-2, 5.62345e-3, 1.11966e-3, 6.28901e-4],
    B11A: [8.482e-2, 2.43879e-1, 3.11549e-1, 5.47786e-3, 1.27868e-3, 6.02891e-4],
    15: [5.49671e-2, 1.34255e-1, 3.42747e-1, 4.24573e-3, 1.43853e-3, 4.08731e-4],
    25: [5.23602e-5, 6.60185e-3, 2.34972e-1, 2.43411e-3, 2.11064e-3, 1.28069e-4],
    35: [4.24359e-2, 3.51292e-2, 7.80624e-2, 2.75541e-4, 7.69832e-5, 3.54258e-4],
  };
  for (const [n, v] of Object.entries(a)) v.forEach((x, d) => within(u(n, d), x, 0.002, `SRSS ${n} ${d}`));

  // Ailleurs, le rapport ajoute en valeur absolue les modes distants de moins de 10 % : le
  // déplacement Z du nœud 80 est de 1,036·10⁻² in contre 8,77·10⁻³ en SRSS. Les deux solutions du
  // rapport sont recomposées à partir des modes : directions puis modes (7a), modes puis directions (7b).
  within(u('80', 2), 0.846 * 1.03641e-2, 0.002, 'SRSS sans regroupement, nœud 80');
  const sp = m.loadCases[0].spectra;
  const modes = r.modal.modes.slice(0, 22);
  const groups = [];
  modes.forEach((mo, k) => (groups.length && mo.freq <= 1.1 * modes[groups.at(-1)[0]].freq ? groups.at(-1).push(k) : groups.push([k])));
  assert.deepEqual(groups.map((g) => g.length), [1, 2, 2, 1, 1, 2, 2, 2, 3, 1, 2, 2, 1], 'groupes de modes voisins');
  const DIRS = ['X', 'Y', 'Z'];
  const part = (n, d, mo, k) => (mo.gamma[k] * sp[DIRS[k]].factor * spectrumAt(sp[DIRS[k]].points, mo.freq, 'period') * 9806.65) / mo.omega ** 2 * mo.phi[at(n) + d] / unit(d);
  const grouped = (v) => Math.hypot(...groups.map((g) => g.reduce((s, k) => s + Math.abs(v[k]), 0)));
  const solA = (n, d) => grouped(modes.map((mo) => Math.hypot(...DIRS.map((_, k) => part(n, d, mo, k)))));
  const solB = (n, d) => Math.hypot(...DIRS.map((_, k) => grouped(modes.map((mo) => part(n, d, mo, k)))));
  Object.assign(a, {
    70: [1.76031e-5, 5.89875e-3, 6.62747e-3, 1.71538e-4, 2.71135e-4, 2.34993e-4],
    75: [4.41899e-3, 2.63046e-2, 1.03672e-2, 3.49443e-4, 1.00662e-4, 5.32264e-4],
    80: [5.43412e-3, 3.54243e-2, 1.03641e-2, 1.77746e-4, 7.68328e-5, 6.99805e-4],
    85: [6.37808e-3, 2.21678e-2, 7.20069e-3, 6.82598e-5, 1.92937e-4, 8.4779e-4],
  });
  for (const [n, v] of Object.entries(a)) v.forEach((x, d) => within(solA(n, d), x, 0.004, `7a ${n} ${d}`));
  const b = {
    70: [1.73174e-5, 5.77948e-3, 6.51146e-3, 1.71361e-4, 2.66325e-4, 2.30211e-4],
    75: [4.35571e-3, 2.61843e-2, 1.01823e-2, 3.49682e-4, 1.00064e-4, 5.29422e-4],
  };
  for (const [n, v] of Object.entries(b)) v.forEach((x, d) => within(solB(n, d), x, 0.004, `7b ${n} ${d}`));
});

test('NUREG/CR-6645, ligne BM3 : 14 fréquences et réactions (SRSS + masse manquante)', () => {
  const r = run(bm3());
  const fref = [2.91, 4.39, 5.52, 5.7, 6.98, 7.34, 7.88, 10.3, 11.06, 11.23, 11.5, 12.43, 13.88, 16.12];
  fref.forEach((f, k) => within(r.modal.modes[k].freq, f, 0.005, `mode ${k + 1}`));
  assert.equal(r.modal.modes.filter((x) => x.freq < 17).length, 14, '14 modes retenus');
  // cibles du manuel de vérification ANSYS (valeur NRC × rapport publié, lb)
  const ref = {
    A1: [43.71 * 1.1, 4.36 * 1.26, 1.6 * 4.74], R4: [116.79 * 0.8, null, 20.01 * 3.77], R7: [null, 13.27 * 1.2, null], R11Y: [null, 13.31 * 1.48, null], R11Z: [null, null, 81.34 * 0.99],
    R15: [731.47 * 0.6, null, null], R17Y: [null, 25.6 * 1.91, null], R17Z: [null, null, 65.36 * 1.22], R36Y: [null, 46.69 * 1.93, null], R36Z: [null, null, 42.12 * 2.02],
    A38: [732.18 * 0.89, 43.44 * 1.21, 29.95 * 1.4], R23X: [259.59 * 1.02, null, null], R23Y: [null, 26.08 * 4.04, null], A31: [55.05 * 0.92, 14.17 * 1.75, 16.08 * 1.97],
  };
  const S = r.cases[0];
  let count = 0;
  for (const [lab, v] of Object.entries(ref)) {
    const k = r.mesh.supports.findIndex((s) => s.label === lab);
    assert.ok(k >= 0, lab);
    v.forEach((x, d) => {
      if (x == null) return;
      count++;
      within(S.supportLoads[k * 6 + d] / LBF, x, 0.03, `${lab} ${'XYZ'[d]}`);
    });
  }
  assert.equal(count, 21);
});

test('SDLL14 (VPCS) : modes d’un coude mince, trois longueurs de bras', () => {
  // [AFNOR, PIPESTRESS] d'après Code_Aster V2.02.014
  const refs = {
    2000: [[17.9, 24.8, 25.3, 27.0], [17.64, 24.386, 24.885, 26.631]],
    600: [[33.4, 94, 100, 180], [33.168, 93.989, 98.785, 181.979]],
    0: [[44.23, 119, 125, 227], [44.076, 119.028, 125.448, 224.426]],
  };
  for (const [l, [afnor, ps]] of Object.entries(refs)) {
    const r = run(sdll14({ l: +l }));
    assert.deepEqual(r.warnings, [], `l = ${l}`);
    for (let k = 0; k < 4; k++) {
      within(r.modal.modes[k].freq, ps[k], 0.003, `l = ${l}, mode ${k + 1} (PIPESTRESS)`);
      within(r.modal.modes[k].freq, afnor[k], 0.02, `l = ${l}, mode ${k + 1} (AFNOR)`);
    }
  }
});

test('supports non linéaires : listings du logiciel de référence (docs/validation/comparaison.mjs)', async () => {
  const { compare, compareSeismicTwin, tolerance } = await import('../docs/validation/comparaison.mjs');
  const free = compare(''), rub = compare(0.3), modal = compareSeismicTwin();
  const all = [...free.map((r) => ['sans frottement', r]), ...rub.map((r) => ['frottement', r]), ...modal.map((r) => ['jeux-séisme', r])];
  assert.ok(all.length > 200);
  // poids et masses concentrés comme dans le logiciel de référence : le listing est retrouvé à l'arrondi près
  for (const [deck, r] of all) {
    if (r.indicatif) continue;
    assert.ok(Math.abs(r.conc - r.ref) <= tolerance(r), `${deck}, ${r.group}, ${r.label} : ${r.conc} / ${r.ref}`);
  }
  // calcul normal (poids réparti) : grandeurs gouvernées par la dilatation et les contacts à 0,2 % près
  const get = (list, label) => list.find((r) => r.label === label);
  for (const [list, labels] of [
    [free, ['cas 2 PF1 FX', 'cas 2 G1 FX', 'cas 101 DZ point 30', 'cas 101 DX point 50', 'cas 101 G1 FX', 'cas 101 PF1 MY', 'moment résultant point 10', 'moment résultant point 50']],
    [rub, ['cas 101 G1 FX', 'cas 101 G1 FY', 'cas 101 PF2 FY', 'cas 101 PF1 MY', 'moment résultant point 10']],
  ]) {
    for (const label of labels) {
      const r = get(list, label);
      within(r.app, r.ref, 0.002, label);
    }
  }
  // frottement de glissement : force = μ·R dans le listing comme dans l'application
  const f = (l) => get(rub, l);
  within(Math.hypot(f('cas 101 A2 FX').ref, f('cas 101 A2 FY').ref), 0.3 * f('cas 101 A2 FZ').ref, 0.001, 'A2, listing');
  within(Math.hypot(f('cas 101 A2 FX').app, f('cas 101 A2 FY').app), 0.3 * f('cas 101 A2 FZ').app, 1e-5, 'A2, application');
  // le poids réparti (exact) s'écarte du poids concentré de 2 % sur les flèches de poids
  const sag = get(free, 'cas 1 DZ point 40');
  assert.ok(sag.app / sag.ref > 0.975 && sag.app / sag.ref < 0.985, `flèche : ${sag.app} / ${sag.ref}`);
});

test('supports non linéaires : listings complets (comparaison-listings.mjs), collecteur et jeux dissymétriques', async () => {
  const { compareHeader, compareGaps, tolerance, summary, teeIndices, listing } = await import('../docs/validation/comparaison-listings.mjs');
  const within = (rows, filter, what) => {
    const list = rows.filter((r) => !r.indicatif && r.conc != null && filter(r));
    assert.ok(list.length > 0, what);
    for (const r of list) assert.ok(Math.abs(r.conc - r.ref) <= tolerance(r), `${what}, ${r.group}, ${r.label} : ${r.conc} / ${r.ref}`);
    return list.length;
  };
  // jeux dissymétriques, séisme au module à chaud : tout le listing est retrouvé dans la même discrétisation
  const G = compareGaps();
  assert.equal(within(G.rows, () => true, 'NL-JEUX-SEISME'), G.rows.filter((r) => !r.indicatif).length);
  assert.ok(G.rows.length > 850);
  // le calcul normal (poids réparti) s'en écarte de 2 à 3 % sur le poids, les points de masse étant espacés d'un mètre
  const worst = (rows, filter, k) => Math.max(...summary(rows).filter(filter).map((s) => s[k].rel));
  assert.ok(worst(G.rows, () => true, 'app') < 0.035);
  // collecteur : tous les cas statiques et les 36 fréquences dans la même discrétisation
  const H = compareHeader();
  const dynamic = (r) => /^Cas (70|500|510) /.test(r.group);
  assert.ok(within(H.rows, (r) => !dynamic(r), 'NL-COLLECTEUR') > 3300);
  assert.equal(H.rows.filter((r) => r.kind === 'fréquence').length, 36);
  // séisme CQC avec masse manquante : écart résiduel connu (docs/validation/comparaison-collecteur.md, point 10)
  assert.ok(worst(H.rows, (s) => /^Cas (70|500|510) /.test(s.group), 'conc') < 0.02);
  assert.ok(worst(H.rows, (s) => /^Cas (70|500|510) /.test(s.group), 'app') < 0.02);
  // calcul normal : points de masse resserrés (MP=400), statique à moins de 1 %
  assert.ok(worst(H.rows, (s) => !/^Cas (70|500|510) |Fréquences/.test(s.group), 'app') < 0.01);
  // états de contact identiques dans les deux calculs
  for (const r of [...G.rows, ...H.rows].filter((x) => x.exact)) assert.equal(r.app, r.ref, `${r.group}, ${r.label}`);
  // variante « piquage » de la figure C 3680.2 : indices retenus par le logiciel de référence
  const T = teeIndices(listing('nl-collecteur-piquage'));
  assert.equal(T.type, 'BRANCH CONN');
  assert.deepEqual([T.run.i, T.run.i75, T.branch.i, T.branch.i75], [1.5, 1.125, 3.266, 2.449]);
  // la même variante dans l'application (type « piquage » au point 80) : tout le listing statique est
  // retrouvé dans la même discrétisation, contraintes du point 80 comprises
  const P = compareHeader('nl-collecteur-piquage');
  assert.ok(within(P.rows, (r) => !dynamic(r), 'NL-COLLECTEUR-PIQUAGE') > 3300);
  assert.ok(within(P.rows, (r) => !dynamic(r) && /point 80$/.test(r.label), 'piquage, point 80') >= 30);
});

test('cas « NL-ESSAIS » (comparaison-listings.mjs) : module à chaud, quatre cumuls sismiques, réductions, poids des dérivations', async () => {
  const { compareEssais, branchWeights, summary } = await import('../docs/validation/comparaison-listings.mjs');
  const E = compareEssais();
  const worst = (rows, re, kind, k = 'conc') => Math.max(...summary(rows).filter((s) => re.test(s.group) && s.kind === kind).map((s) => s[k].rel));
  // modes au module à chaud (FREQ RF=2 / option « à chaud ») : 37 fréquences
  assert.equal(E.rows1.filter((r) => r.kind === 'fréquence').length, 37);
  assert.ok(worst(E.rows1, /^Fréquences/, 'fréquence') < 0.001);
  // amortissement N-411-1, 5 % constant, méthode de Gupta, cumul quadratique : réactions, moments et déplacements
  for (const ca of ['70', '71', '72', '73']) {
    assert.ok(worst(E.rows1, new RegExp(`^Cas ${ca} `), 'moment') < 0.001, `collecteur, cas ${ca}`);
    assert.ok(worst(E.rows1, new RegExp(`^Cas ${ca} `), 'support') < 0.001, `collecteur, cas ${ca}`);
    assert.ok(worst(E.rows1, new RegExp(`^Cas ${ca} `), 'déplacement') < 0.001, `collecteur, cas ${ca}`);
    assert.ok(worst(E.rows2, new RegExp(`^Cas ${ca} `), 'support') < 0.01, `ligne des réductions, cas ${ca}`);
  }
  // dilatation : même discrétisation ; ligne des réductions : modélisation du cône
  assert.ok(worst(E.rows1, /^Cas 2 /, 'support') < 0.001);
  assert.ok(worst(E.rows2, /^Cas [12] /, 'support') < 0.01);
  // poids réparti (BL=3) : la dérivation d'un té n'est comptée qu'à partir de la paroi du collecteur
  for (const b of branchWeights(E.L1)) {
    assert.ok(Math.abs(b.listing - b.outside) < 2, `té ${b.point} : ${b.listing} / ${b.outside}`);
    assert.ok(b.full - b.listing > 15, `té ${b.point}`);
  }
  assert.ok(worst(E.rows1, /^Cas 1 /, 'support', 'app') < 0.015);
  // indices des réductions : règles relevées dans le listing (QUESTIONS § 7 bis)
  const R = Object.fromEntries(E.reducers.map((r) => [r.id, r]));
  assert.deepEqual(R.R1.ref, { before: 1, start: 1, end: 1.8, after: 1.8 }); // soudure de sortie seulement
  assert.deepEqual(R.R2.ref, { before: 1, start: 2, end: 2, after: 1 }); // angle absent : 60° ; défaut déclaré : 1,0
  assert.deepEqual(R.R3.ref, { before: 1, start: 2, end: 2, after: 1 });
  assert.deepEqual(R.R4.ref, { before: 1, start: 1.199, end: 1.8, after: 1.8 }); // excentrique : même formule
  assert.deepEqual(R.R5.ref, { before: 1, start: 2, end: 2, after: 1 });
  assert.equal(R.R4.app.start, 1.8);
  // angle absent : i = 2,0 dans l'application aussi (QUESTIONS § 7 bis)
  assert.deepEqual(R.R3.app, R.R3.ref);
  for (const id of ['R2', 'R5']) assert.deepEqual([R[id].app.start, R[id].app.end], [2, 2], id);
});
