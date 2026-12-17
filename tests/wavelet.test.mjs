// Ajustement des accélérogrammes par ondelettes (src/fem/wavelet.js) et son effet sur les signaux
// générés : spectre resserré sur la cible, dépassement de 30 % tenu, pas de dérive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spectrumAt } from '../src/fem/spectral.js';
import { matchWavelets, oscillatorPeaks, solveDense, solveRidge, WAVELET } from '../src/fem/wavelet.js';
import { generateAccelerogram } from '../src/fem/accelerogram.js';
import { prng, responseSpectrum, logFrequencies } from '../src/fem/signal.js';
import { groundMotion, MATCH } from '../src/fem/motion-checks.js';

const SPECTRUM = [[0.5, 0.1], [1, 0.25], [2, 0.6], [3, 1], [8, 1], [15, 0.55], [33, 0.3], [50, 0.3]];
const target = (f) => spectrumAt(SPECTRUM, f, 'linear');

test('résolution dense : système connu ; moindres carrés régularisés proches de la solution exacte', () => {
  const C = [Float64Array.of(4, 1, 0), Float64Array.of(1, 3, 1), Float64Array.of(0, 1, 2)];
  const b = solveDense(C, Float64Array.of(5, 5, 3));
  [1, 1, 1].forEach((x, i) => assert.ok(Math.abs(b[i] - x) < 1e-12));
  const r = solveRidge(C, Float64Array.of(5, 5, 3), 1e-6);
  [1, 1, 1].forEach((x, i) => assert.ok(Math.abs(r[i] - x) < 1e-4));
});

test('maximum de l’oscillateur : même valeur que le spectre de réponse, signe et instant', () => {
  const dt = 0.005, rand = prng(5);
  const a = Float64Array.from({ length: 2000 }, (_, i) => (rand() - 0.5) * Math.sin((Math.PI * i) / 2000));
  const f = logFrequencies(1, 20, 10);
  const pk = oscillatorPeaks(a, dt, f, () => 0.05);
  const sa = responseSpectrum(a, dt, f, 0.05);
  f.forEach((_, j) => {
    assert.ok(Math.abs(Math.abs(pk.value[j]) - sa[j]) <= 1e-12 * sa[j]);
    assert.ok(pk.index[j] > 0 && pk.index[j] < a.length);
  });
});

test('ondelettes : bruit ramené dans la bande admise d\'un spectre plat, presque sans dérive', () => {
  const dt = 0.004, n = 5000, rand = prng(3);
  const a0 = Float64Array.from({ length: n }, (_, i) => 0.2 * (rand() - 0.5) * Math.sin((Math.PI * i) / n));
  const a = Float64Array.from(a0);
  const r = matchWavelets(a, dt, () => 0.3, { fLo: 1, fHi: 10, xi: 0.05 });
  assert.ok(r.start > 0.5, `écart de départ ${r.start}`);
  assert.ok(r.misfit < 0.1, `écart final ${r.misfit}`);
  const f = logFrequencies(1, 10, WAVELET.perDecade);
  const sa = responseSpectrum(a, dt, f, 0.05);
  // dans la bande admise [aim ; upper], à 10 % près (entre les fréquences ajustées)
  for (const v of sa) assert.ok(v / 0.3 > 0.9 * WAVELET.aim && v / 0.3 < 1.1 * WAVELET.upper, `rapport ${v / 0.3}`);
  // somme des ondelettes ajoutées : vitesse finale faible devant sa vitesse maximale
  const added = groundMotion(Float64Array.from(a, (x, i) => x - a0[i]), dt);
  assert.ok(Math.abs(added.vEnd) < 0.1 * added.pgv, `vitesse finale ${added.vEnd} / ${added.pgv}`);
});

test('signal généré avec ondelettes : dépassement de 30 % tenu, minimum, pas de dérive', () => {
  for (const seed of [1, 2, 3]) {
    const g = generateAccelerogram({ target, fMin: 0.5, fMax: 50, xi: 0.05, duration: 20, dt: 0.003, seed });
    const c = g.check;
    assert.ok(c.wavelets && c.wavelets.misfit < c.wavelets.start, 'ondelettes appliquées');
    assert.ok(c.max <= MATCH.maxRatio + 1e-9, `dépassement ${c.max} (tirage ${seed})`);
    assert.ok(c.min >= MATCH.minRatio - 1e-9, `minimum ${c.min}`);
    assert.ok(c.run <= MATCH.window - 1, `fréquences de suite sous la cible ${c.run}`);
    // vitesse et déplacement finaux nuls (correction de dérive après écrêtage et ondelettes)
    assert.ok(Math.abs(g.motion.dEnd) < 1e-6 && Math.abs(g.motion.vEnd) < 1e-6, `dérive ${g.motion.dEnd} m`);
  }
});

// Structure des modules des signaux (docs/ARCHITECTURE-TEMPOREL.md) : dépendances sans cycle, et
// contrôles indépendants du générateur (un signal importé est contrôlé sans lui).
test('modules des signaux : dépendances autorisées seulement', async () => {
  const { readFileSync } = await import('node:fs');
  const allowed = {
    'signal.js': [],
    'psd.js': ['signal.js'],
    'motion-checks.js': ['signal.js', 'psd.js'],
    'wavelet.js': ['signal.js'],
    'accelerogram.js': ['signal.js', 'psd.js', 'motion-checks.js', 'wavelet.js'],
  };
  for (const [file, ok] of Object.entries(allowed)) {
    const src = readFileSync(new URL(`../src/fem/${file}`, import.meta.url), 'utf8');
    const deps = [...src.matchAll(/^import[^'"]*['"]\.\/([^'"]+)['"]/gm)].map((m) => m[1]);
    for (const d of deps) assert.ok(ok.includes(d), `${file} ne doit pas importer ${d}`);
  }
});
