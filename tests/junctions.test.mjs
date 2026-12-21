// Jonctions de trois tubes sans té déclaré (issue 112) : signalées, té créé à la demande.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, normalizeModel } from '../src/core/model.js';
import { buildMesh } from '../src/core/mesher.js';
import { addTees } from '../src/core/edit.js';
import { runAnalysis } from '../src/analysis.js';

const pipe = (n1, n2, dx, dy, dz) => ({ type: 'pipe', n1, n2, dx, dy, dz, T1: 150, P1: 1 });

/** Ligne 10 → 20 → coude 30 → 40, dérivations en 20 et à la sortie du coude (30B). */
function model({ branches = true } = {}) {
  const m = emptyModel();
  m.components = [
    pipe('10', '20', 2000, 0, 0), pipe('20', '30', 2000, 0, 0), pipe('30', '40', 0, 2000, 0),
    ...(branches ? [pipe('20', '50', 0, 0, 1000), pipe('30B', '60', 0, 0, 1000)] : []),
  ];
  for (const c of m.components) Object.assign(c, { section: m.sections[0].id, material: m.materials[0].id });
  m.components.push({ type: 'bend', node: '30', radiusType: 'manual', radius: 300, t: '', divisions: '' });
  for (const node of ['10', '40', ...(branches ? ['50', '60'] : [])]) m.components.push({ type: 'support', node, kind: 'anchor' });
  return normalizeModel(m);
}
const teeWarning = (r) => r.warnings.filter((w) => /sans té déclaré/.test(w));

test('jonction sans té : signalée une seule fois, avec ses nœuds', () => {
  assert.deepEqual(buildMesh(model({ branches: false })).openJunctions, []);
  assert.equal(teeWarning(runAnalysis(model({ branches: false }))).length, 0);
  const r = runAnalysis(model());
  assert.deepEqual([...r.mesh.openJunctions].sort(), ['20', '30B']);
  assert.equal(teeWarning(r).length, 1);
  assert.match(teeWarning(r)[0], /20/);
  assert.match(teeWarning(r)[0], /30B/);
});

test('créer les tés manquants : type choisi, majoration comptée, avertissement levé', () => {
  const m = model();
  assert.equal(addTees(m, ['20', '30B'], 'unreinforced'), 2);
  assert.equal(addTees(m, ['20'], 'welding'), 0, 'pas de second té au même nœud');
  assert.deepEqual(m.components.filter((c) => c.type === 'tee').map((c) => [c.node, c.teeType]), [['20', 'unreinforced'], ['30B', 'unreinforced']]);
  assert.equal(new Set(m.components.map((c) => c.id)).size, m.components.length, 'identifiants distincts');
  const r = runAnalysis(m);
  assert.deepEqual(r.mesh.openJunctions, []);
  assert.equal(teeWarning(r).length, 0);
  // l'éq. (7) au nœud 20 compte maintenant l'indice du té
  const worst = (x) => Math.max(...x.check.rows.filter((row) => row.eq === '7' && row.node === '20').map((row) => row.stress));
  assert.ok(worst(r) > 1.2 * worst(runAnalysis(model())), 'contrainte majorée au piquage');
});
