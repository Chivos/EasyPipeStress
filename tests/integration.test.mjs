// Schéma d'intégration du solveur temporel (src/fem/transient.js) et recherche des extrêmes
// (src/transient.js) : propriétés exactes, contrôlées sans modèle de tuyauterie.
//  - partie linéaire : exacte quel que soit le pas, sans amortissement ni allongement de période ;
//  - contacts : énergie conservée et schéma stable pour toute raideur, état toujours trouvé ;
//  - dépouillement : les grandeurs écartées sans calcul ne changent aucun extrême.
import test from 'node:test';
import assert from 'node:assert/strict';
import { integrate, unitResponses } from '../src/fem/transient.js';
import { exactStep, prng } from '../src/fem/signal.js';
import { contactForce } from '../src/fem/contact.js';
import { extremesSearch } from '../src/fem/extremes.js';

const near = (a, b, rel, msg, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${msg}: ${a} vs ${b}`);
/** Système réduit tiré au hasard : m coordonnées de 1 à 300 Hz, trois directions de séisme. */
function randomSystem(rand, m) {
  const omega = Float64Array.from({ length: m }, () => 2 * Math.PI * 300 ** rand());
  return { omega, xi: Float64Array.from({ length: m }, () => 0.1 * rand()), gamma: [0, 1, 2].map(() => Float64Array.from({ length: m }, () => 2 * rand() - 1)) };
}

test('pas exact : mêmes coefficients que Nigam & Jennings, justes aussi pour une coordonnée presque rigide', () => {
  for (const [f, xi, h] of [[1, 0.05, 1e-3], [5, 0.02, 0.01], [33, 0.1, 0.02], [400, 0.05, 0.005], [16, 0, 0.001]]) {
    const w = 2 * Math.PI * f, e = exactStep(w, xi, h), { g, dg, s, r } = unitResponses(w, xi, h);
    const pairs = { A: 1 - w * w * s, B: g, C: s - r, D: r, A1: -w * w * g, B1: dg, C1: g - s / h, D1: s / h };
    for (const k in pairs) near(pairs[k], e[k], 1e-9, `${k} à ${f} Hz`, 1e-9 * Math.abs(e.D) * (k.endsWith('1') ? w : 1));
  }
  // presque rigide (ω·h ~ 1e-9, où les formules fermées perdent toute précision) : u = p·h²/2, h²/6
  const h = 1e-6, { g, dg, s, r } = unitResponses(1e-3, 0.02, h);
  near(g, h, 1e-9, 'g');
  near(dg, 1, 1e-9, 'g′');
  near(s, (h * h) / 2, 1e-9, 's');
  near(r, (h * h) / 6, 1e-9, 'r');
  // continuité au passage du développement en série aux formules fermées (ω·h = 0,1)
  const a = unitResponses(0.1 * (1 - 1e-12), 0.05, 1), b = unitResponses(0.1 * (1 + 1e-12), 0.05, 1);
  for (const k of ['g', 'dg', 's', 'r']) near(a[k], b[k], 1e-10, `continuité de ${k}`);
});

test('partie linéaire exacte : le résultat ne dépend pas du pas de temps', () => {
  const rand = prng(7), sys = randomSystem(rand, 12), steps = 400, dt = 0.004;
  const acc = [0, 1, 2].map(() => Float64Array.from({ length: steps + 1 }, () => 2000 * (rand() - 0.5)));
  const split = 8; // même signal (linéaire entre ses points), pas huit fois plus fin
  const finer = acc.map((a) => Float64Array.from({ length: steps * split + 1 }, (_, i) => {
    const k = Math.min(steps - 1, Math.floor(i / split)), w = i / split - k;
    return (1 - w) * a[k] + w * a[k + 1];
  }));
  const run = (a, h, n, every) => {
    const out = [];
    let i = 0;
    integrate({ ...sys, acc: a, contacts: [], dt: h, steps: n, onStep: (q) => ++i % every === 0 && out.push(Float64Array.from(q)) });
    return out;
  };
  const one = run(acc, dt, steps, 1), many = run(finer, dt / split, steps * split, split);
  assert.equal(one.length, many.length);
  let top = 0, gap = 0;
  one.forEach((q, t) => q.forEach((x, i) => ((top = Math.max(top, Math.abs(x))), (gap = Math.max(gap, Math.abs(x - many[t][i]))))));
  assert.ok(gap < 1e-9 * top, `écart ${gap} pour ${top}`);
});

test('contact fermé : énergie conservée et schéma stable, même quand le pas ne résout pas la raideur', () => {
  // ressort de contact linéaire hors du système de base, sans amortissement ni séisme, vitesse initiale :
  // l'énergie de l'état final doit être celle du départ, après 20 000 pas, jusqu'à ω_c·h ≈ 600
  const m = 6, dt = 0.002, steps = 20000;
  const rand = prng(11), { omega } = randomSystem(rand, m);
  const psi = Float64Array.from({ length: m }, () => rand() - 0.5), v0 = Float64Array.from({ length: m }, () => 100 * (rand() - 0.5));
  for (const K of [1e2, 1e6, 1e11]) {
    let last = 0, most = 0, n = 0;
    const energy0 = 0.5 * v0.reduce((s, v) => s + v * v, 0);
    const law = { d1: 0, d2: 0, k: [K, K, K, K] };
    integrate({ omega, xi: new Float64Array(m), gamma: [new Float64Array(m), null, null], acc: [new Float64Array(steps + 1), null, null], contacts: [{ law, psi, d0: 0, f0: 0 }], dt, steps, initial: { v: v0 },
      onStep(q, dF) {
        // énergie élastique de la base et du contact : jamais au-dessus de l'énergie totale
        const x = q.reduce((s, qi, i) => s + psi[i] * qi, 0);
        near(dF[0], K * x, 1e-6, 'effort du contact', 1e-6 * Math.sqrt(2 * K * energy0));
        const e = q.reduce((s, qi, i) => s + 0.5 * (omega[i] * qi) ** 2, 0.5 * K * x * x);
        most = Math.max(most, e);
        if (++n > steps - 2000) last = Math.max(last, e);
      },
    });
    assert.ok(n === steps && most <= energy0 * (1 + 1e-6), `raideur ${K} : énergie élastique ${most} pour ${energy0} au départ`);
    // ni gain, ni perte : l'énergie élastique revient, à la fin, près de son plus haut
    assert.ok(last > 0.9 * most, `raideur ${K} : ${last} en fin de calcul pour ${most} au plus`);
  }
});

test('état des contacts toujours trouvé, efforts sur leur loi (systèmes tirés au hasard)', () => {
  const rand = prng(3);
  for (let trial = 0; trial < 60; trial++) {
    const m = 8 + Math.floor(rand() * 12), nc = 2 + Math.floor(rand() * 7), dt = 0.002, steps = 300;
    const sys = randomSystem(rand, m);
    const acc = [0, 1, 2].map(() => Float64Array.from({ length: steps + 1 }, () => 40000 * (rand() - 0.5)));
    const contacts = Array.from({ length: nc }, () => {
      const K = 10 ** (2 + 5 * rand()), kind = Math.floor(rand() * 3);
      const law = kind === 0 ? { d1: 0, d2: Infinity, k: [K, 0, 0, 0] } : { d1: kind === 1 ? -0.2 * rand() : -Infinity, d2: 0.2 * rand(), k: [kind === 1 ? K : 0, 0, 0, K] };
      return { law, psi: Float64Array.from({ length: m }, () => rand() - 0.5), d0: 0.05 * (rand() - 0.5), k0: 0 };
    }).map((c) => ({ ...c, f0: contactForce(c.law, c.d0) }));
    const out = integrate({ ...sys, acc, contacts, dt, steps, substeps: 1 + Math.floor(6 * rand()),
      onStep(q, dF) {
        contacts.forEach((c, k) => {
          const d = c.d0 + q.reduce((s, x, i) => s + c.psi[i] * x, 0), F = contactForce(c.law, d);
          near(dF[k] + c.f0, F, 1e-6, `essai ${trial}, contact ${k}`, 1e-6 * Math.max(...c.law.k) * 0.1);
        });
      },
    });
    assert.equal(out.unconverged, 0, `essai ${trial}`);
    assert.ok(Number.isFinite(out.energy.defect) && out.energy.peak > 0);
  }
});

test('bilan d’énergie des chocs : l’écart se réduit avec le pas fin', () => {
  // masse lancée entre deux butées raides : écart aux seuls changements de branche, du second ordre
  const steps = 2000, dt = 1e-3, K = 1e6;
  const gapWith = (substeps) => {
    const { energy, changes } = integrate({ omega: Float64Array.of(5), xi: Float64Array.of(0), gamma: [Float64Array.of(1), null, null], acc: [new Float64Array(steps + 1), null, null], contacts: [{ law: { d1: -1, d2: 1, k: [K, 0, 0, K] }, psi: Float64Array.of(1), d0: 0, f0: 0 }], dt, steps, substeps, initial: { v: Float64Array.of(100) } });
    assert.ok(changes[0] > 40);
    return energy.defect / energy.peak / changes[0];
  };
  const coarse = gapWith(6), fine = gapWith(24);
  assert.ok(fine < coarse / 8, `écart moyen par changement d’état : ${coarse} puis ${fine}`);
  assert.ok(fine < 1e-3);
});

test('recherche des extrêmes : identique au calcul complet, états et grandeurs quelconques', () => {
  const rand = prng(5);
  for (const [nr, unique, states] of [[5, 40, 9000], [18, 120, 5000], [3, 7, 20], [6, 10, 4096]]) {
    const data = Float64Array.from({ length: nr * unique }, () => rand() - 0.5);
    const search = extremesSearch(data, nr, unique);
    const f = Array.from({ length: nr }, () => 0.02 + 0.6 * rand());
    for (let pass = 0; pass < 2; pass++) {
      const lo = new Float64Array(unique), hi = new Float64Array(unique);
      search.start(); // deux passages : le second repart de zéro
      for (let t = 0; t < states; t++) {
        const env = Math.sin((Math.PI * t) / states);
        const h = Float64Array.from(f, (w, i) => env * Math.sin(w * t + i + pass) + (rand() < 0.001 ? 3 * rand() : 0));
        search.add(h.subarray(0, nr - 1), h.subarray(nr - 1));
        for (let k = 0; k < unique; k++) {
          let s = 0;
          for (let i = 0; i < nr; i++) s += h[i] * data[i * unique + k];
          lo[k] = Math.min(lo[k], s);
          hi[k] = Math.max(hi[k], s);
        }
      }
      const got = search.end();
      assert.equal(got.records, states);
      for (let k = 0; k < unique; k++) {
        near(got.lo[k], lo[k], 1e-12, `minimum ${k}`, 1e-13);
        near(got.hi[k], hi[k], 1e-12, `maximum ${k}`, 1e-13);
      }
    }
  }
});
