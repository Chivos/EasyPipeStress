// Amortissement des modes de la configuration du moment (src/fem/contact-damping.js) : loi ajustée,
// amortissement d'une configuration quelconque, puis oscillation libre dans l'intégration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitDamping, contactDamping } from '../src/fem/contact-damping.js';
import { integrate } from '../src/fem/transient.js';
import { symmetricEigen } from '../src/core/linalg.js';
import { dampingOf, dampingBends } from '../src/loads/seismic.js';
import { prng } from '../src/fem/signal.js';

const HZ = 2 * Math.PI;
/** Taux d'amortissement rendu par la loi ajustée à la fréquence f. */
const fitted = (fit, f) => fit.reduce((s, { s2, a }) => s + (a * (HZ * f) ** 2) / ((HZ * f) ** 2 + s2), 0) / (2 * HZ * f);

test('loi d’amortissement ajustée : 1,6 % près pour un taux constant, 15 % autour des changements de pente', () => {
  const worst = (fit, ratio) => Math.max(...Array.from({ length: 200 }, (_, i) => 0.2 * 1e4 ** (i / 199)).map((f) => Math.abs(fitted(fit, f) / ratio(f) - 1)));
  for (const xi of [0.005, 0.05]) assert.ok(worst(fitDamping(() => xi), () => xi) < 0.016);
  const lc = { dampingLaw: 'variable', dampLow: 5, dampHigh: 2, fLow: 10, fHigh: 20 };
  assert.deepEqual(dampingBends(lc), [10, 20]);
  const ratio = (f) => dampingOf(lc, f), fit = fitDamping(ratio, dampingBends(lc));
  assert.ok(worst(fit, ratio) < 0.15, `${worst(fit, ratio)}`);
  assert.deepEqual(dampingBends({ damping: 5 }), []);
  assert.deepEqual(fitDamping(() => 0), [], 'sans amortissement');
});

test('amortissement d’une configuration : chaque mode de la nouvelle configuration reçoit son taux', () => {
  const rand = prng(11), m = 14, nc = 3, xi = 0.05, fit = fitDamping(() => xi);
  for (let trial = 0; trial < 20; trial++) {
    const omega = Float64Array.from({ length: m }, () => HZ * 300 ** rand());
    const psi = Float64Array.from({ length: nc * m }, () => rand() - 0.5);
    // un contact qui se ferme (raideur ajoutée), un qui s'ouvre (raideur retirée, dans la limite de ce que porte le système), un inchangé
    const flexibility = omega.reduce((s, w, i) => s + (psi[m + i] / w) ** 2, 0);
    const kappa = [1e5 * 10 ** (2 * rand()), -0.7 / flexibility, 0];
    const damper = contactDamping({ omega, fit, psi, nc, kappa: (c, z) => (z === 1 ? kappa[c] : 0) });
    assert.equal(damper.at(Int8Array.of(2, 2, 1)), null, 'configuration de départ');
    const current = damper.at(Int8Array.of(1, 1, 1));
    const K = Array.from({ length: m }, (_, i) => Float64Array.from({ length: m }, (_, j) => (i === j ? omega[i] ** 2 : 0) + kappa.reduce((s, k, c) => s + k * psi[c * m + i] * psi[c * m + j], 0)));
    const { values, vectors } = symmetricEigen(K);
    const out = new Float64Array(m);
    vectors.forEach((v, k) => {
      damper.apply(current, v, out);
      const w = Math.sqrt(values[k]);
      vectors.forEach((u, j) => {
        const c = u.reduce((s, x, i) => s + x * out[i], 0), scale = 2 * xi * Math.sqrt(w * Math.sqrt(values[j]));
        assert.ok(Math.abs(c - (j === k ? 2 * xi * w : 0)) < 0.016 * scale, `modes ${j} et ${k} (${(w / HZ).toFixed(1)} Hz) : ${c / scale}`);
      });
    });
  }
});

test('aucun contact ne change d’état : la règle d’amortissement est sans effet, au bit près', () => {
  const rand = prng(3), m = 10, steps = 800, xi = 0.05;
  const omega = Float64Array.from({ length: m }, () => HZ * 60 ** rand());
  const system = {
    omega, xi: new Float64Array(m).fill(xi), dt: 0.002, steps, substeps: 8,
    gamma: [Float64Array.from({ length: m }, () => rand() - 0.5), null, null],
    acc: [Float64Array.from({ length: steps + 1 }, () => 2000 * (rand() - 0.5)), null, null],
  };
  const psi = () => Float64Array.from({ length: m }, () => rand() - 0.5);
  const contacts = (gap, start) => [
    { law: { d1: -gap, d2: gap, k: [1e6, 0, 0, 1e6] }, psi: psiOpen, d0: 0, f0: 0, k0: 0 }, // jeu ouvert
    { law: { d1: -Infinity, d2: Infinity, k: [0, 500, 0, 0] }, psi: psiClosed, d0: start, f0: 500 * start, k0: 500 }, // appui chargé
  ];
  const psiOpen = psi(), psiClosed = psi();
  const run = (list, damping) => {
    const states = [], r = integrate({ ...system, contacts: list, damping, onStep: (q) => states.push(Float64Array.from(q)) });
    return { states, changes: r.changes };
  };
  const fit = fitDamping(() => xi);
  const still = run(contacts(1e6, -1e6), fit);
  assert.deepEqual(still.changes, [0, 0]);
  assert.deepEqual(still.states, run(contacts(1e6, -1e6), null).states);
  // contre-épreuve : dès que les contacts travaillent, la règle change la réponse
  const working = run(contacts(0.02, -0.02), fit);
  assert.ok(working.changes.every((n) => n > 4), `${working.changes}`);
  assert.notDeepEqual(working.states, run(contacts(0.02, -0.02), null).states);
});

test('tuyauterie décollée de son appui : elle oscille avec le taux saisi, pas avec l’amortissement de la ligne posée', () => {
  // une masse unité : 30 Hz posée sur son appui, 2 Hz en l'air. Une accélération constante la tient en l'air ;
  // écartée de 10 mm, elle doit perdre exp(−2πξ/√(1−ξ²)) par cycle
  const xi = 0.05, air = (HZ * 2) ** 2, closed = (HZ * 30) ** 2, up = 100;
  const amplitude = (damping) => {
    const dt = 0.001, steps = 3000, trace = [];
    integrate({
      omega: Float64Array.of(Math.sqrt(closed)), xi: Float64Array.of(xi), gamma: [Float64Array.of(1), null, null],
      acc: [new Float64Array(steps + 1).fill(-up * air), null, null],
      contacts: [{ law: { d1: -Infinity, d2: Infinity, k: [0, closed - air, 0, 0] }, psi: Float64Array.of(1), d0: 0, f0: 0, k0: closed - air }],
      dt, steps, substeps: 4, damping, initial: { q: Float64Array.of(up + 10) }, onStep: (q) => trace.push(q[0] - up),
    });
    const late = trace.slice(-Math.floor(trace.length / 6)); // dernière demi-seconde : un cycle
    return Math.max(...late);
  };
  const cycles = 5, expected = 10 * Math.exp((-HZ * xi * cycles) / Math.sqrt(1 - xi * xi));
  const now = amplitude(fitDamping(() => xi));
  assert.ok(Math.abs(now / expected - 1) < 0.03, `${now} au lieu de ${expected}`);
  assert.ok(amplitude(null) < 0.01 * expected, 'avec l’amortissement de la ligne posée, le mouvement s’éteindrait aussitôt');
});
