// Cas « NL-ADAMOS » (docs/validation) : fichiers destinés à PIPESTRESS, valeurs attendues, et contrôle
// du solveur temporel par une méthode indépendante (modes recalculés à chaque configuration de contacts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runAnalysis } from '../src/analysis.js';
import { prepareTimeHistory, runSet } from '../src/transient.js';
import { deck, twin, readLoad, loadText, withWeight, amplified, STOPS, LIFT_FACTOR } from '../docs/validation/valeurs-attendues-adamos.mjs';
import { checkDeck } from '../docs/validation/valeurs-attendues-collecteur.mjs';
import { emulateAdamos } from '../docs/validation/emulation-adamos.mjs';

const read = (name) => fs.readFileSync(new URL(`../docs/validation/${name}`, import.meta.url), 'utf8');
const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg} : ${a} au lieu de ${b}`);
const record = readLoad(read('nl-adamos.load'));

test('NL-ADAMOS : fichiers PIPESTRESS à jour et cohérents avec les modèles jumeaux', () => {
  assert.equal(loadText(record), read('nl-adamos.load'), 'accélérations relues puis réécrites');
  assert.equal(record.dt, 0.005);
  assert.ok(['X', 'Y', 'Z'].every((d) => record[d].length === 2001));
  const first = JSON.parse(read('nl-adamos.json')), second = JSON.parse(read('nl-adamos-2.json'));
  assert.equal(deck(0), read('nl-adamos-0.fre'));
  assert.equal(deck(1), read('nl-adamos.fre'));
  assert.equal(deck(2), read('nl-adamos-2.fre'));
  assert.equal(checkDeck(read('nl-adamos-0.fre'), first), 6);
  assert.equal(checkDeck(read('nl-adamos.fre'), first), 6);
  assert.equal(checkDeck(read('nl-adamos-2.fre'), second), 6);
  // second passage : 1 g vertical progressif, puis le même séisme, la verticale multipliée
  const seismic = (m) => m.loadCases.find((c) => c.type === 'seismic');
  assert.deepEqual(seismic(first).records[0].Z, record.Z);
  assert.deepEqual(seismic(second).records[0].Z, amplified(record, LIFT_FACTOR).Z);
  const loaded = readLoad(read('nl-adamos-2.load')), start = 500;
  assert.deepEqual([loaded.X, loaded.Y, loaded.Z], ['X', 'Y', 'Z'].map((d) => withWeight(record)[d]));
  assert.equal(loaded.Z[0], 0);
  assert.ok(loaded.Z.slice(400, start).every((z) => z === 1) && loaded.X.slice(0, start).every((x) => x === 0));
  seismic(second).records[0].Z.forEach((z, i) => near(loaded.Z[start + i], 1 + z, 2e-5, `Z[${i}]`));
});

/** Efforts sismiques sur un support (N) dans les résultats de l'application. */
const supportForce = (r, label, axis) => {
  const i = r.mesh.supports.findIndex((s) => s.label === label);
  return r.cases.find((c) => c.type === 'seismic').supportLoads[i * 6 + axis];
};

test('NL-ADAMOS : valeurs de l’application dans la fiche', () => {
  const stops = runAnalysis(JSON.parse(read('nl-adamos.json')));
  for (const [label, axis, value] of [['B1', 1, 14157], ['B2', 0, 16540], ['B3', 1, 12418], ['PF1', 2, 401], ['A2', 2, 2479]]) near(supportForce(stops, label, axis), value, 0.01, label);
  const lift = runAnalysis(JSON.parse(read('nl-adamos-2.json')));
  for (const [label, axis, value] of [['A1', 2, 11740], ['A2', 2, 14330], ['PF1', 0, 3017]]) near(supportForce(lift, label, axis), value, 0.01, label);
});

test('solveur temporel : même réponse qu’une méthode à modes recalculés', () => {
  const seconds = 2;
  const short = (r) => ({ ...r, ...Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, r[d].slice(0, seconds / r.dt + 1)])) });
  const cases = [
    ['butées à jeu', twin({ record: short(record), stops: STOPS }), [['B1', 1], ['B2', 0], ['B3', 1]], [['20', 1], ['40', 0], ['40', 1], ['60', 1]]],
    ['appuis qui décollent', twin({ record: short(amplified(record, LIFT_FACTOR)), lift: true }), [], [['20', 2], ['40', 2], ['60', 2]]],
  ];
  // presque sans amortissement : contacts et intégration seuls ; à 5 % : règle d'amortissement en plus ;
  // taux variable : la loi ajustée doit suivre celle du cas, à l'écart admis près (THEORIE § 8.3)
  const laws = [
    ['0,01 %', { damping: 0.01 }, 0.03, 0.01],
    ['5 %', { damping: 5 }, 0.03, 0.01],
    ['5 à 2 % entre 10 et 20 Hz', { dampingLaw: 'variable', dampLow: 5, fLow: 10, dampHigh: 2, fHigh: 20 }, 0.03, 0.02],
  ];
  for (const [law, damping, onForces, onMoves] of laws) for (const [name, model, forces, moves] of cases) {
    const lc = model.loadCases.find((c) => c.type === 'seismic');
    Object.assign(lc, damping);
    const result = runAnalysis(model);
    const { nodes, elements, supports } = result.mesh;
    const first = nodes.length * 6 + elements.length * 12;
    const picks = [
      ...forces.map(([label, a]) => first + supports.findIndex((s) => s.label === label) * 6 + a),
      ...moves.map(([label, a]) => nodes.findIndex((x) => x.label === label) * 6 + a),
    ];
    const { shared } = prepareTimeHistory({ model, mesh: result.mesh, sys: result.sys }, lc, { nonlinear: result.nonlinear, options: { basisCutoff: 1e9, basisModes: 5000 } });
    shared.steps = Math.round(seconds / shared.dt); // sans les secondes de sol immobile ajoutées après le signal
    const app = runSet(shared, 0);
    const ref = emulateAdamos({ model, result, picks });
    assert.ok(ref.changes.some((n) => n > 5), `${name} : trop peu de chocs (${ref.changes})`);
    picks.forEach((k, i) => near(app.worst[k], ref.worst[i], i < forces.length ? onForces : onMoves, `${name}, ${law}, ${[...forces, ...moves][i]}`));
  }
});
