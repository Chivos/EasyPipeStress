// Transformer un tube en réduction ou en robinet (issue 87) : mêmes nœuds, même vecteur, même rang ;
// réduction avec la section « De » et les conditions du tube ; refus si un coude touche le tube.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, normalizeModel } from '../src/core/model.js';
import { EXAMPLES } from '../src/core/examples.js';
import { runAnalysis } from '../src/analysis.js';
import { convertPipe, conversionBlockers, defaultReducerEnd } from '../src/core/edit.js';

function model() {
  const m = emptyModel();
  m.sections = [
    { id: 'DN150', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 1000, insulThk: 0, insulDensity: 0 },
    { id: 'DN100', od: 114.3, t: 6.02, millTol: 0, corrosion: 0, fluidDensity: 1000, insulThk: 0, insulDensity: 0 },
  ];
  m.nodeCoords = [{ node: '10', x: 0, y: 0, z: 0 }];
  const pipe = (n1, n2, dx, dy, section) => ({ type: 'pipe', n1, n2, dx, dy, dz: 0, section, material: m.materials[0].id, T1: 150, P1: 2 });
  m.components.push(pipe('10', '20', 2000, 0, 'DN150'), pipe('20', '30', 300, 0, 'DN150'), pipe('30', '40', 2000, 0, 'DN100'), pipe('40', '50', 0, 2000, 'DN100'));
  m.components.push({ type: 'bend', node: '40', radiusType: 'LR', radius: '', t: '', divisions: '' });
  m.components.push({ type: 'support', node: '10', kind: 'anchor', stiffness: '', dofs: '', imposed: '', label: 'A' }, { type: 'support', node: '50', kind: 'anchor', stiffness: '', dofs: '', imposed: '', label: 'B' });
  return normalizeModel(ensureIds(m));
}
const at = (m, n1) => m.components.find((c) => String(c.n1) === n1 && c.type !== 'support');

test('tube transformé en réduction : mêmes nœuds et rang, section « À » du tube aval, calcul possible', () => {
  const m = model();
  const p = at(m, '20');
  const rank = m.components.indexOf(p);
  assert.equal(defaultReducerEnd(m, p), 'DN100', 'section « À » proposée : celle du tube aval');
  const r = convertPipe(m, p.id, 'reducer', { kind: 'eccentric' });
  assert.equal(m.components.indexOf(r), rank);
  assert.deepEqual(
    [r.type, r.id, r.n1, r.n2, r.dx, r.dy, r.dz, r.kind, r.section, r.section2, r.material, r.T1, r.P1],
    ['reducer', p.id, '20', '30', 300, 0, 0, 'eccentric', 'DN150', 'DN100', p.material, 150, 2],
  );
  const res = runAnalysis(m);
  assert.ok(res.mesh.elements.some((e) => e.kind === 'reducer'));
});

test('tube transformé en robinet : masse et repère, raccordé à la section du tube', () => {
  const m = model();
  const p = at(m, '20');
  const v = convertPipe(m, p.id, 'valve', { mass: 85, label: 'V1' });
  assert.deepEqual([v.type, v.n1, v.n2, v.dx, v.mass, v.stiffFactor, v.section, v.label], ['valve', '20', '30', 300, 85, 10, 'DN150', 'V1']);
  assert.ok(runAnalysis(m).mesh.elements.some((e) => e.kind === 'valve'));
  assert.throws(() => convertPipe(model(), at(model(), '20').id, 'valve', { mass: -1 }), /Masse/);
});

test('tube touchant un coude : transformation refusée, modèle inchangé ; tube introuvable : erreur', () => {
  const m = model();
  const p = at(m, '30'); // 30 → 40, coude au nœud 40
  assert.match(conversionBlockers(m, p), /coude est placé au nœud 40/);
  const before = JSON.stringify(m);
  assert.throws(() => convertPipe(m, p.id, 'reducer'), /Diviser d’abord le tube/);
  assert.equal(JSON.stringify(m), before);
  assert.throws(() => convertPipe(m, 'nope', 'valve'), /introuvable/);
  assert.equal(conversionBlockers(m, at(m, '10')), null);
});

test('exemple livré : un tube droit sans coude transformé en robinet se calcule', () => {
  const m = normalizeModel(EXAMPLES.find((e) => e.id === 'dn150').build());
  const p = m.components.find((c) => c.type === 'pipe' && !conversionBlockers(m, c));
  convertPipe(m, p.id, 'valve', { mass: 50 });
  const r = runAnalysis(m);
  assert.ok(r.cases.length > 0 && r.mesh.elements.some((e) => e.kind === 'valve' && e.comp === p.id));
});
