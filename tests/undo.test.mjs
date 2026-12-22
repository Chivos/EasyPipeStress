// Annuler / rétablir : historique du modèle (src/core/undo.js).

import test from 'node:test';
import assert from 'node:assert/strict';
import { UndoStack, replaceModel, changedTabs } from '../src/core/undo.js';
import { exampleModel } from '../src/core/model.js';

const text = (m) => JSON.stringify(m);

test('Annuler et rétablir : le modèle revient exactement à chacun de ses états', () => {
  const m = exampleModel();
  const edits = new UndoStack(text(m));
  assert.ok(!edits.canUndo && !edits.canRedo && edits.undo() === null);
  const states = [text(m)];
  const step = (fn) => (fn(m), edits.record(text(m)), states.push(text(m)));
  step((x) => x.components.splice(2, 1));
  step((x) => x.sections.push({ ...x.sections[0], id: 'S2' }));
  step((x) => (x.settings.solver = 'nonlinear'));
  const kept = m;
  for (const s of states.slice(0, -1).reverse()) assert.equal(text(replaceModel(m, edits.undo())), s);
  assert.ok(!edits.canUndo);
  for (const s of states.slice(1)) assert.equal(text(replaceModel(m, edits.redo())), s);
  assert.ok(!edits.canRedo);
  assert.equal(m, kept, 'même objet : l’interface en garde la référence');
});

test('Annuler : une nouvelle modification efface ce qui restait à rétablir, une saisie sans effet ne compte pas', () => {
  const edits = new UndoStack('1');
  edits.record('2');
  edits.record('2');
  assert.equal(edits.undo(), 1);
  assert.ok(!edits.canUndo && edits.canRedo);
  edits.record('3');
  assert.ok(!edits.canRedo);
  assert.equal(edits.undo(), 1);
});

test('Annuler : historique borné en nombre et en taille, la dernière modification reste annulable', () => {
  const edits = new UndoStack('0', { limit: 3 });
  for (let k = 1; k <= 10; k++) edits.record(String(k));
  assert.deepEqual([edits.undo(), edits.undo(), edits.undo(), edits.undo()], [9, 8, 7, null]);
  const big = new UndoStack(text('a'.repeat(50)), { maxChars: 60 });
  big.record(text('b'.repeat(50)));
  big.record(text('c'.repeat(50)));
  assert.equal(big.undo(), 'b'.repeat(50));
  assert.equal(big.undo(), null);
});

test('Annuler : l’onglet où la modification se voit est retrouvé', () => {
  const a = exampleModel();
  const changed = (fn) => {
    const b = structuredClone(a);
    fn(b);
    return changedTabs(a, b);
  };
  const first = (m, type) => m.components.findIndex((c) => c.type === type);
  assert.deepEqual(changed(() => {}), []);
  assert.deepEqual(changed((m) => m.components.splice(first(m, 'pipe'), 1)), ['geometry']);
  assert.deepEqual(changed((m) => m.components.splice(first(m, 'support'), 1)), ['supports']);
  assert.deepEqual(changed((m) => (m.components[first(m, 'support')].node = 'x')), ['supports']);
  assert.deepEqual(changed((m) => m.loadCases.pop()), ['loads']);
  assert.deepEqual(changed((m) => (m.code.id = 'b313')), ['code']);
  assert.deepEqual(changed((m) => (m.materials[0].density = 1)), ['project']);
});
