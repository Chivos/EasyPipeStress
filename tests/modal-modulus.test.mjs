// Module d'Young des analyses dynamiques (réglage modalModulus) : à froid Ec par défaut, ou à chaud
// Eh à la température de chaque tube. La raideur seule change : fréquences × √(Eh/Ec), déplacements
// statiques équivalents × Ec/Eh ; les autres cas de charge ne sont pas touchés. Tolérance 1e-5 :
// la raideur de l'ancrage (ressort très raide) ne change pas avec le module.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, normalizeModel } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';

const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} vs ${b}`);
const Ec = 200000, Eh = 160000;

/** Console de 3 m en acier fictif : Ec = 200 GPa à 20 °C, Eh = 160 GPa à 400 °C, tube à 400 °C. */
function cantilever(settings = {}, lc = {}) {
  const m = emptyModel();
  Object.assign(m.settings, { shear: false, meshMaxLength: 100, ...settings });
  m.materials = [{ id: 'M', name: 'test', density: 7850, nu: 0.3, table: [{ T: 20, E: Ec, alpha: 12, S: 100, Sy: 200 }, { T: 400, E: Eh, alpha: 12, S: 100, Sy: 200 }] }];
  m.sections = [{ id: 'S', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.components = ensureIds({
    components: [
      { type: 'pipe', n1: '1', n2: '2', dx: 3000, dy: 0, dz: 0, section: 'S', material: 'M', T1: 400, P1: 0 },
      { type: 'support', node: '1', kind: 'anchor', stiffness: '', dofs: '', imposed: '', label: '' },
    ],
  }).components;
  m.loadCases = [{ id: 'S', type: 'seismic', enabled: true, method: 'spectral', cutoff: 100, maxModes: 6, modal: 'SRSS', directional: 'SRSS', missingMass: false, damping: 5, spectra: { Z: { factor: 1, points: [[0.1, 1], [100, 1]] } }, ...lc }];
  return m;
}
const tip = (r, id = 'S') => {
  const c = r.cases.find((x) => x.id === id || x.base === id);
  return c.u[r.mesh.nodeIndex.get('2') * 6 + 2];
};

test('Module des modes propres : à froid par défaut, y compris pour un ancien projet sans le réglage', () => {
  assert.equal(emptyModel().settings.modalModulus, 'cold');
  const old = cantilever();
  delete old.settings.modalModulus;
  assert.equal(normalizeModel(JSON.parse(JSON.stringify(old))).settings.modalModulus, 'cold');
});

test('Module des modes propres à chaud : fréquences × √(Eh/Ec), masses et autres cas inchangés', () => {
  const cold = runAnalysis(cantilever());
  const hot = runAnalysis(cantilever({ modalModulus: 'hot' }));
  assert.ok(cold.modal.modes.length >= 2);
  for (let k = 0; k < cold.modal.modes.length; k++) near(hot.modal.modes[k].freq, cold.modal.modes[k].freq * Math.sqrt(Eh / Ec), 1e-5, `mode ${k + 1}`);
  // spectre plat : le moment d'encastrement ne dépend que des masses modales, donc pas du module
  const sl = (r) => r.cases.find((c) => c.base === 'S' || c.id === 'S').supportLoads[4];
  near(sl(hot), sl(cold), 1e-5, 'moment d’encastrement');
});

test('Module des modes propres à chaud : statique équivalent, déplacement × Ec/Eh', () => {
  const lc = { method: 'static', staticAcc: { X: 0, Y: 0, Z: 1 } };
  const cold = runAnalysis(cantilever({}, lc));
  const hot = runAnalysis(cantilever({ modalModulus: 'hot' }, lc));
  assert.ok(Math.abs(tip(cold)) > 0, 'déplacement non nul');
  near(tip(hot), tip(cold) * (Ec / Eh), 1e-5, 'flèche');
});

test('Module des modes propres à chaud : base modale du solveur temporel', () => {
  const run = (modalModulus) => runAnalysis(cantilever({ modalModulus, solver: 'transient', accelerograms: 3 }, { cutoff: 33 }));
  const cold = run('cold');
  const hot = run('hot');
  assert.equal(hot.cases.find((c) => c.base === 'S').info.method, 'timeHistory');
  near(hot.modal.modes[0].freq, cold.modal.modes[0].freq * Math.sqrt(Eh / Ec), 1e-5, 'f1 de la base');
});
