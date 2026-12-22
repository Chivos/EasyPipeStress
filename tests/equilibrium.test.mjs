// Contrôle d'équilibre des charges et des réactions (src/equilibrium.js).

import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES } from '../src/core/examples.js';
import { runAnalysis } from '../src/analysis.js';
import { equilibriumRows, equilibriumWarnings, EQUILIBRIUM } from '../src/equilibrium.js';
import { emptyModel } from '../src/core/model.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg} : ${a} au lieu de ${b}`);
const staticOnly = (m) => (m.loadCases = m.loadCases.filter((c) => c.type !== 'seismic'), m);

/** Console de 2 m en DN100, avec une masse au bout. */
function cantilever() {
  const m = staticOnly(emptyModel());
  const s = m.sections[0];
  Object.assign(s, { od: 114.3, t: 6.02, fluidDensity: 1000, insulThk: 0 });
  const mat = m.materials[0];
  m.components = [
    { id: 'c1', type: 'pipe', n1: '10', n2: '20', dx: 2000, dy: 0, dz: 0, section: s.id, material: mat.id, T1: 120, P: 1 },
    { id: 'c2', type: 'support', node: '10', kind: 'anchor' },
    { id: 'c3', type: 'mass', node: '20', mass: 50 },
  ];
  const di = 114.3 - 2 * 6.02;
  const kg = ((Math.PI / 4) * ((114.3 ** 2 - di ** 2) * mat.density + di ** 2 * 1000) * 2000) / 1e9;
  return { m, tube: kg * 9.80665, mass: 50 * 9.80665 };
}

test('Équilibre : le poids recalculé est celui du calcul à la main, l’ancrage le reprend', () => {
  const { m, tube, mass } = cantilever();
  const r = runAnalysis(m);
  const w = r.equilibrium.find((x) => x.id === 'W');
  near(w.applied[2], -(tube + mass), 1e-6 * tube, 'poids total');
  near(w.reactions[2], tube + mass, 1e-3, 'réaction');
  // moments au centre de la ligne (1 m de l'ancrage) : le poids du tube y passe, celui de la masse est à 1 m
  near(w.applied[4], mass * 1000, 1e-3, 'moment');
  assert.ok(w.ok && w.ratio < 1e-9);
  // dilatation libre : aucune réaction, le bruit de calcul n'est pas pris pour un écart
  const T = r.equilibrium.find((x) => x.id === 'T1');
  assert.ok(T.ok && T.ratio < 1e-9, `T1 : ${T.ratio}`);
});

test('Équilibre : options du poids (fluide exclu, charges concentrées) et forces nodales', () => {
  const { m } = cantilever();
  m.settings.bodyLoads = 'lumped';
  m.loadCases.find((c) => c.type === 'weight').fluid = false;
  m.loadCases.push({ id: 'F1', type: 'forces', label: 'F', enabled: true, forces: [{ node: '20', FX: 100, FY: -250, MZ: 40 }] });
  const r = runAnalysis(m);
  assert.deepEqual(r.equilibrium.map((x) => x.id), ['W', 'T1', 'F1']);
  for (const x of r.equilibrium) assert.ok(x.ratio < 1e-9, `${x.id} : ${x.ratio}`);
  const f = r.equilibrium.at(-1);
  assert.deepEqual(f.applied.slice(0, 3), [100, -250, 0]);
  near(f.applied[5], -250 * 1000 + 40 * 1000, 1e-6, 'moment au centre');
});

test('Équilibre : exemples, solveurs linéaire et non linéaire (frottement, ressorts, déplacements imposés)', () => {
  let n = 0;
  for (const ex of EXAMPLES) {
    for (const solver of ['linear', 'nonlinear']) {
      const m = staticOnly(ex.build());
      m.settings.solver = solver;
      const r = runAnalysis(m);
      for (const x of r.equilibrium) {
        assert.ok(x.ratio < 1e-8, `${ex.title} (${solver}), ${x.id} : ${x.ratio}`);
        n++;
      }
    }
  }
  assert.ok(n > 30, `${n} cas contrôlés`);
});

test('Équilibre : une réaction ou une charge fausse est signalée', () => {
  const m = staticOnly(EXAMPLES[0].build());
  const r = runAnalysis(m);
  assert.deepEqual(equilibriumWarnings(r.equilibrium), []);
  const altered = (fn) => {
    const cases = r.cases.map((c) => ({ ...c, supportLoads: Float64Array.from(c.supportLoads) }));
    fn(cases.find((c) => c.type === 'weight'));
    return equilibriumRows({ model: m, mesh: r.mesh, cases });
  };
  // réaction verticale d'un support fausse de 5 %
  const k = r.mesh.supports.findIndex((s, i) => Math.abs(r.cases[0].supportLoads[i * 6 + 2]) > 1000);
  const rows = altered((c) => (c.supportLoads[k * 6 + 2] *= 1.05));
  assert.ok(!rows[0].ok && rows[0].ratio > EQUILIBRIUM.limit);
  assert.match(equilibriumWarnings(rows)[0], /^Cas W : les réactions n’équilibrent pas/);
  // moment d'ancrage oublié : les forces s'équilibrent, pas les moments
  const a = r.mesh.supports.findIndex((s, i) => Math.hypot(...r.cases[0].supportLoads.subarray(i * 6 + 3, i * 6 + 6)) > 3e5);
  const [w] = altered((c) => c.supportLoads.fill(0, a * 6 + 3, a * 6 + 6));
  near(Math.hypot(...w.gap.slice(0, 3)), 0, 1e-3, 'forces');
  assert.ok(!w.ok, `moment oublié : ${w.ratio}`);
});
