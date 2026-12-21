// Amplification de la déformée quand des jeux sont dessinés (issue 108).
import test from 'node:test';
import assert from 'node:assert/strict';
import { totalScale } from '../src/ui/results.js';

const mesh = (springs) => ({
  nodes: [{ x: 0, y: 0, z: 0 }, { x: 10000, y: 0, z: 0 }],
  nodeElems: [[], [{ kind: 'pipe', sec: { od: 200 } }]],
  springs,
});
const gap = (gapMinus, gapPlus) => ({ node: 1, gapped: true, gapMinus, gapPlus });

test('amplification : limitée par le plus grand jeu, sans descendre sous 1/5', () => {
  const free = (0.05 * 10000) / 20; // ×25 sans jeu
  assert.equal(totalScale(mesh([]), 20, 0.05), free);
  assert.equal(totalScale(mesh([gap(2, 5)]), 20, 0.05), free, 'petit jeu : inchangée');
  assert.equal(totalScale(mesh([gap(3, 10)]), 20, 0.05), 15, 'jeu de 10 mm dessiné à 0,75 De');
  assert.equal(totalScale(mesh([gap(100, 100)]), 20, 0.05), free / 5, 'plancher');
  assert.equal(totalScale(mesh([gap(0, Infinity)]), 20, 0.05), free, 'côté sans butée ignoré');
  assert.equal(totalScale(mesh([gap(3, 10)]), 0, 0.05), 0);
});
