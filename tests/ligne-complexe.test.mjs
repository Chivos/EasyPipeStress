// Ligne « COMPLEXE » de docs/validation : les fichiers livrés suivent leur description, et le solveur
// temporel, avec quatre butées à jeu sur cette ligne, donne le résultat d'une intégration indépendante.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CODES, complexDeck, complexTimeDeck, normalized } from '../docs/validation/ligne-complexe.mjs';
import { STOPS, clearances, emulate, savedRecord, solve, twin } from '../docs/validation/valeurs-attendues-complexe-adamos.mjs';
import { checkDeck } from '../docs/validation/valeurs-attendues-collecteur.mjs';

const read = (name) => fs.readFileSync(new URL(`../docs/validation/${name}`, import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

test('Ligne complexe : jeux de données des quatre codes à jour, coordonnées conformes au modèle', () => {
  for (const [codeId, { file }] of Object.entries(CODES)) {
    const text = complexDeck(codeId);
    assert.equal(text, read(`${file}.fre`), `${file}.fre : relancer valeurs-attendues-complexe.mjs`);
    assert.ok(checkDeck(text, normalized(codeId)) >= 35, codeId);
  }
  assert.deepEqual(JSON.parse(read('cx-rccm.json')), plain(normalized('rccm-c')));
});

test('Ligne complexe, solveur temporel : quatre butées à jeu, mêmes chocs et mêmes efforts que l’émulation d’ADAMOS', () => {
  const run = solve(twin(savedRecord()));
  assert.equal(complexTimeDeck(), read('cx-adamos-0.fre'));
  assert.equal(complexTimeDeck(clearances(run.result)), read('cx-adamos.fre'), 'cx-adamos.fre : relancer valeurs-attendues-complexe-adamos.mjs');
  assert.deepEqual(JSON.parse(read('cx-adamos.json')), plain(run.model));
  const ref = emulate(run, 600);
  const changes = run.seismic.info.contacts.map((c) => c.changes);
  assert.equal(changes.length, STOPS.length);
  assert.ok(changes.every((n) => n >= 20), `chocs répétés sur chaque butée : ${changes}`);
  const top = {};
  for (const q of run.list) top[q.unit] = Math.max(top[q.unit] ?? 0, ref.values[q.id]);
  let compared = 0;
  for (const q of run.list) {
    const a = run.values[q.id], b = ref.values[q.id];
    if (b < 0.05 * top[q.unit]) continue;
    compared++;
    assert.ok(Math.abs(a / b - 1) < 0.03, `${q.id} : ${a.toPrecision(4)} contre ${b.toPrecision(4)} ${q.unit}`);
  }
  assert.ok(compared > 45, `${compared} grandeurs comparées`);
});
