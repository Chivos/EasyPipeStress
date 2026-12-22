// Cas « NL-ADAMOS » (docs/validation) : fichiers destinés à PIPESTRESS, valeurs attendues, et contrôle
// du solveur temporel par une méthode indépendante (modes recalculés à chaque configuration de contacts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runAnalysis } from '../src/analysis.js';
import { prepareTimeHistory, runSet } from '../src/transient.js';
import { deck, twin, readLoad, loadText, componentText, amplified, STOPS, LIFT_FACTOR } from '../docs/validation/valeurs-attendues-adamos.mjs';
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
  assert.equal(deck(), read('nl-adamos.fre'));
  assert.equal(deck({ linear: true }), read('nl-adamos-0.fre'));
  assert.equal(checkDeck(read('nl-adamos-0.fre'), first), 6);
  assert.equal(checkDeck(read('nl-adamos.fre'), first), 6);
  assert.equal(checkDeck(read('nl-adamos-2.fre'), second), 6);
  // le second passage lit les mêmes séries, la verticale multipliée dans le fichier COMP
  const seismic = (m) => m.loadCases.find((c) => c.type === 'seismic');
  assert.deepEqual(seismic(first).records[0].Z, record.Z);
  assert.deepEqual(seismic(second).records[0].Z, amplified(record, LIFT_FACTOR).Z);
  assert.ok(componentText('X', LIFT_FACTOR).split('\n')[5].includes('ACCZ   0.0   4.0'));
  assert.equal(read('nl-adamos-2.comp').split('\n')[5], componentText('X', LIFT_FACTOR).split('\n')[5]);
});

/** Efforts sismiques sur un support (N) dans les résultats de l'application. */
const supportForce = (r, label, axis) => {
  const i = r.mesh.supports.findIndex((s) => s.label === label);
  return r.cases.find((c) => c.type === 'seismic').supportLoads[i * 6 + axis];
};

test('NL-ADAMOS : valeurs de l’application dans la fiche', () => {
  const stops = runAnalysis(JSON.parse(read('nl-adamos.json')));
  for (const [label, axis, value] of [['B1', 1, 16715], ['B2', 0, 18954], ['B3', 1, 14742], ['PF1', 2, 401], ['A2', 2, 2478]]) near(supportForce(stops, label, axis), value, 0.01, label);
  const lift = runAnalysis(JSON.parse(read('nl-adamos-2.json')));
  for (const [label, axis, value] of [['A1', 2, 6085], ['A2', 2, 9320], ['PF1', 0, 3016]]) near(supportForce(lift, label, axis), value, 0.01, label);
});

test('solveur temporel : même réponse qu’une méthode à modes recalculés, sans amortissement', () => {
  const seconds = 2;
  const short = (r) => ({ ...r, ...Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, r[d].slice(0, seconds / r.dt + 1)])) });
  const cases = [
    ['butées à jeu', twin({ record: short(record), stops: STOPS }), [['B1', 1], ['B2', 0], ['B3', 1]], [['20', 1], ['40', 0], ['40', 1], ['60', 1]]],
    ['appuis qui décollent', twin({ record: short(amplified(record, LIFT_FACTOR)), lift: true }), [], [['20', 2], ['40', 2], ['60', 2]]],
  ];
  for (const [name, model, forces, moves] of cases) {
    const lc = model.loadCases.find((c) => c.type === 'seismic');
    lc.damping = 0.01; // les deux méthodes n'amortissent pas les mêmes modes : comparaison presque sans amortissement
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
    picks.forEach((k, i) => near(app.worst[k], ref.worst[i], i < forces.length ? 0.03 : 0.01, `${name}, ${[...forces, ...moves][i]}`));
  }
});
