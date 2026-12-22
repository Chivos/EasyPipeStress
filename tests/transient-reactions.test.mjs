// Réactions du solveur temporel : base réduite (celle du calcul) comparée à tous les modes du maillage,
// sur chaque exemple livré.
//
// Pourquoi ce contrôle : en décembre 2026, des réactions d'ancrage ont été surestimées de 3 à 10 fois
// sur l'exemple du collecteur, alors que les efforts dans les tubes et les taux restaient justes. Un
// déplacement infime et faux à un support très raide suffit ; aucun contrôle des tubes ne le voit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EXAMPLES } from '../src/core/examples.js';
import { normalizeModel } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';
import { prepareTimeHistory, runSet } from '../src/transient.js';
import { readLoad, twin, STOPS } from '../docs/validation/valeurs-attendues-adamos.mjs';

const SECONDS = 3;
const signal = readLoad(fs.readFileSync(new URL('../docs/validation/nl-adamos.load', import.meta.url), 'utf8'));
/** Début des accélérations du cas « NL-ADAMOS », multipliées par k (et la verticale par kz). */
const record = (k = 1, kz = 1) => ({
  name: 'essai', dt: signal.dt,
  ...Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, signal[d].slice(0, SECONDS / signal.dt + 1).map((x) => x * k * (d === 'Z' ? kz : 1))])),
});

/** Plus grand écart sur les réactions, rapporté à la plus grande : { force, moment, changes }. */
function reactionError(model) {
  const lc = model.loadCases.find((c) => c.type === 'seismic');
  model.loadCases = model.loadCases.filter((c) => c.type !== 'seismic' || c === lc);
  model.settings.solver = 'transient';
  // une coupure sous le contenu des signaux est un choix du cas (17 Hz pour BM3), pas une erreur de base
  lc.cutoff = Math.max(Number(lc.cutoff) || 0, 50);
  const r = runAnalysis(model);
  const run = (options) => {
    const { shared } = prepareTimeHistory({ model, mesh: r.mesh, sys: r.sys }, lc, { nonlinear: r.nonlinear, factor: 1, options });
    shared.steps = Math.round(SECONDS / shared.dt);
    return runSet(shared, 0);
  };
  const reduced = run({}), full = run({ basisCutoff: 1e9, basisModes: 5000 });
  const first = r.mesh.nodes.length * 6 + r.mesh.elements.length * 12;
  const error = (wanted) => {
    let top = 0, gap = 0;
    for (let i = 0; i < r.mesh.supports.length * 6; i++) {
      if (i % 6 < 3 !== wanted) continue;
      top = Math.max(top, full.worst[first + i]);
      gap = Math.max(gap, Math.abs(reduced.worst[first + i] - full.worst[first + i]));
    }
    return top ? gap / top : 0;
  };
  return { force: error(true), moment: error(false), changes: Array.from(full.changes) };
}

const check = (name, { force, moment }, limit = 0.01) => {
  assert.ok(force < limit, `${name} : écart de ${(100 * force).toFixed(2)} % sur les réactions`);
  assert.ok(moment < limit, `${name} : écart de ${(100 * moment).toFixed(2)} % sur les moments aux ancrages`);
};

// facteur sur le séisme : le cas « nonlinear » ne touche ses butées qu'avec des accélérations plus fortes
const FACTORS = { nonlinear: 4 };
const WITH_CONTACTS = ['nonlinear', 'nl-collecteur'];
for (const example of EXAMPLES) {
  const model = normalizeModel(JSON.parse(JSON.stringify(example.build())));
  const lc = model.loadCases.find((c) => c.type === 'seismic' && c.active !== false);
  if (!lc) continue;
  test(`réactions du solveur temporel, base réduite et tous les modes : ${example.id}`, () => {
    model.loadCases = model.loadCases.filter((c) => c.type !== 'seismic' || c === lc);
    Object.assign(lc, { signals: 'imported', records: [record(FACTORS[example.id])] });
    const e = reactionError(model);
    if (WITH_CONTACTS.includes(example.id)) assert.ok(e.changes.some((n) => n > 4), `des contacts doivent changer d’état (${e.changes})`);
    check(example.id, e);
  });
}

test('réactions du solveur temporel, base réduite et tous les modes : butées à jeu et appuis simples ensemble', () => {
  const e = reactionError(twin({ record: record(1, 4), stops: STOPS, lift: true }));
  assert.ok(e.changes.filter((n) => n > 1).length >= 4, `butées et appuis doivent travailler ensemble (${e.changes})`);
  // mesuré : 3 % sur l'effort axial d'un ancrage (7,7 kN au lieu de 7,3) et 2 % sur un moment, que les chocs
  // propagent à haute fréquence. C'est la limite connue de la base réduite (THEORIE § 8.7), pas le défaut
  // visé (296 % sur ce cas).
  check('NL-ADAMOS', e, 0.05);
});
