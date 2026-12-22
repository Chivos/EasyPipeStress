// Cas « NL-ADAMOS » : solveur temporel et émulation d'ADAMOS face aux valeurs relevées dans les sorties
// de PIPESTRESS (docs/validation/listings/nl-adamos.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, listing, median } from '../docs/validation/comparaison-adamos.mjs';

const listed = listing();
const deviation = (r, key) => 100 * (r[key] / r.reference - 1);
const of = (rows, id) => rows.find((r) => r.id === id);
const within = (rows, ids, key, lo, hi) => {
  for (const id of ids) {
    const d = deviation(of(rows, id), key);
    assert.ok(d >= lo && d <= hi, `${id}, ${key} : écart de ${d.toFixed(1)} %, attendu de ${lo} à ${hi} %`);
  }
};

test('NL-ADAMOS, sans contact : l’application retrouve PIPESTRESS', () => {
  const rows = compare('linear', { listed, emulate: false });
  assert.ok(rows.length > 20);
  within(rows, rows.map((r) => r.id), 'app', -1.1, 1.1);
});

test('NL-ADAMOS, butées à jeu : l’application et l’émulation retrouvent PIPESTRESS', () => {
  const rows = compare('stops', { listed });
  for (const key of ['app', 'emulated']) {
    within(rows, ['B1 FY', 'B2 FX', 'B3 FY', '20 DY', '40 DX', '40 DY', '60 DY'], key, -2, 2);
    assert.ok(median(rows.map((r) => Math.abs(deviation(r, key)))) < 1.5);
  }
});

test('NL-ADAMOS, appuis qui décollent : l’application et l’émulation retrouvent PIPESTRESS', () => {
  const rows = compare('rests', { listed });
  // l'amortissement des modes « appuis fermés », gardé en l'air, donnerait −26 à −36 % (THEORIE § 8.3)
  for (const key of ['app', 'emulated']) {
    within(rows, ['A1 FZ', 'A2 FZ', 'A3 FZ', '20 DZ', '40 DZ'], key, -3, 3);
    assert.ok(median(rows.map((r) => Math.abs(deviation(r, key)))) < 1.5);
  }
});
