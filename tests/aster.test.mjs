// Cœur du solveur temporel (src/fem/transient.js) contrôlé sur quatre cas de validation documentés
// de Code_Aster, résolus là-bas par recombinaison modale avec chocs — la méthode de ce solveur :
//  - SDND101 (V5.01.101) : lâcher d'un système masse-ressort avec choc, solution analytique ;
//  - SDND102 (V5.01.102) : réponse sismique d'un système masse-ressort à jeu, valeurs tabulées ;
//  - SDND121 (V5.01.121) : masse-ressort à butée raide sous effort sinusoïdal, 4 s et 70 chocs,
//    solution analytique par morceaux (instants d'entrée et de sortie du contact) ;
//  - SDNL111 (V5.02.111) : impact de deux poutres, solution analytique (ondes).
// Unités : m, kg, N, s. Les coordonnées modales sont normées à la masse : pour un oscillateur de
// masse m, q = u·√m et la projection du contact vaut 1/√m.
import test from 'node:test';
import assert from 'node:assert/strict';
import { integrate } from '../src/fem/transient.js';
import { TRANSIENT } from '../src/transient.js';

const near = (a, b, rel, msg, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${msg}: ${a} vs ${b}`);
/** Nombre de pas fins par pas courant, règle du solveur : TRANSIENT.contactSteps pas par période de contact. */
const substepsFor = (dt, stiffness, mass) => Math.max(1, Math.ceil((TRANSIENT.contactSteps * dt) / ((2 * Math.PI) / Math.sqrt(stiffness / mass))));
/** Chocs d'un historique [t, effort] : début, fin, effort maximal et son instant, impulsion. */
function shocks(frames) {
  const out = [];
  let cur = null, prev = [0, 0];
  for (const f of frames) {
    if (f[1] !== 0) {
      cur ??= { start: prev[0], impulse: 0, max: 0, at: 0 };
      cur.impulse += 0.5 * (Math.abs(f[1]) + Math.abs(prev[1])) * (f[0] - prev[0]);
      if (Math.abs(f[1]) > cur.max) [cur.max, cur.at] = [Math.abs(f[1]), f[0]];
      cur.end = f[0];
    } else if (cur) {
      cur.impulse += 0.5 * Math.abs(prev[1]) * (f[0] - prev[0]);
      out.push(cur);
      cur = null;
    }
    prev = f;
  }
  return out;
}

test('SDND101 — masse-ressort lancée contre une butée : effort, durée et impulsion du choc analytiques', () => {
  // m = 100 kg, k = 10⁴ N/m, butée 10⁶ N/m au contact (jeu nul), vitesse initiale 1 m/s vers la butée
  const m = 100, k = 1e4, Kc = 1e6, v0 = 1;
  const w0 = Math.sqrt(k / m), wc = Math.sqrt((k + Kc) / m);
  // pendant le choc u = (v₀/ω_c)·sin(ω_c·t), ω_c² = (k + K_c)/m ; puis demi-période libre à ω₀
  const ref = { at: Math.PI / (2 * wc), force: (Kc * v0) / wc, duration: Math.PI / wc, impulse: (2 * m * v0) / (1 + k / Kc), flight: Math.PI / w0 };
  // valeurs du document : 1,5630E-02 s ; 9,9500E+03 N ; 3,1260E-02 s ; second choc à 3,6100E-01 s
  near(ref.at, 1.563e-2, 1e-3, 'instant du maximum (document)');
  near(ref.force, 9.95e3, 1e-3, 'effort maximal (document)');
  near(ref.duration, 3.126e-2, 1e-3, 'durée du choc (document)');
  const run = (dt) => {
    const steps = Math.round(0.42 / dt);
    const frames = [];
    const out = integrate({
      omega: Float64Array.of(w0),
      xi: Float64Array.of(0),
      gamma: [Float64Array.of(0), null, null],
      acc: [new Float64Array(steps + 1), null, null],
      contacts: [{ law: { d1: -Infinity, d2: 0, k: [0, 0, 0, Kc] }, psi: Float64Array.of(1 / Math.sqrt(m)), d0: 0, f0: 0 }],
      dt,
      steps,
      substeps: substepsFor(dt, k + Kc, m),
      initial: { v: Float64Array.of(v0 * Math.sqrt(m)) },
      onFrame: (q, total, t) => frames.push([t, total[0]]),
    });
    return { out, list: shocks(frames) };
  };
  // pas du document (5·10⁻⁴ s), puis pas dix fois plus grand repris en pas fins pendant le choc
  for (const [dt, tol] of [[5e-4, 2e-3], [5e-3, 1e-2]]) {
    const { out, list } = run(dt);
    assert.equal(list.length, 2, `deux chocs en 0,42 s (pas ${dt})`);
    assert.equal(out.unconverged, 0);
    near(list[0].max, ref.force, tol, `effort maximal, pas ${dt}`);
    near(list[0].impulse, ref.impulse, 2 * tol, `impulsion, pas ${dt}`);
    near(list[0].end - list[0].start, ref.duration, 0, `durée du choc, pas ${dt}`, 1.1 * dt);
    near(list[0].at, ref.at, 0, `instant du maximum, pas ${dt}`, 1.1 * dt);
    // second choc : après le choc et une demi-période libre, même effort (système non amorti)
    near(list[1].at, ref.duration + ref.flight + ref.at, 0, `instant du second maximum, pas ${dt}`, 1.1 * dt);
    near(list[1].max, ref.force, 3 * tol, `second effort maximal, pas ${dt}`);
    near(out.maxForce[0], ref.force, 3 * tol, 'effort maximal rendu par le solveur');
  }
});

test('SDND102 — masse-ressort à jeu sous accélération d’appui sinusoïdale : déplacements tabulés', () => {
  // m = 25 kg, k = 98 696 N/m (10 Hz), paroi fixe à j = 0,5 mm, butée 5,76·10⁷ N/m, amortissement modal
  // de 7 %, accélération de l'ancrage sin(ωt) à ω = 20π (résonance). La paroi est fixe dans l'espace :
  // le contact porte sur le déplacement absolu u = relatif + entraînement, avec x_b = −sin(ωt)/ω².
  const m = 25, k = 98696, Kc = 5.76e7, gap = 5e-4, w = 20 * Math.PI, xi = 0.07;
  const w0 = Math.sqrt(k / m);
  const xb = (t) => -Math.sin(w * t) / (w * w), vb = (t) => -Math.cos(w * t) / w;
  // déplacement absolu du nœud de choc (m), document § 4.1
  const TABLE = [[0.05, -3.58082e-4], [0.156, -1.22321e-4], [0.25, -1.8876e-4], [0.4, -1.89772e-4], [0.5, -6.84454e-5], [0.8, -1.11982e-4], [0.9, -1.20103e-4], [1, -1.07178e-4]];
  const top = 3.58082e-4;
  for (const [dt, tol] of [[1e-3, 0.012], [2.5e-4, 0.01]]) {
    const steps = Math.round(1 / dt);
    // en déplacement absolu : ü + 2ξω₀u̇ + ω₀²u = 2ξω₀ẋ_b + ω₀²x_b − F/m ; le second membre est porté
    // par l'« accélérogramme » (participation √m)
    const acc = Float64Array.from({ length: steps + 1 }, (_, i) => -(2 * xi * w0 * vb(i * dt) + w0 * w0 * xb(i * dt)));
    const at = new Map();
    let reach = -Infinity;
    const out = integrate({
      omega: Float64Array.of(w0),
      xi: Float64Array.of(xi),
      gamma: [Float64Array.of(Math.sqrt(m)), null, null],
      acc: [acc, null, null],
      contacts: [{ law: { d1: -Infinity, d2: gap, k: [0, 0, 0, Kc] }, psi: Float64Array.of(1 / Math.sqrt(m)), d0: 0, f0: 0 }],
      dt,
      steps,
      substeps: substepsFor(dt, Kc, m),
      initial: { q: Float64Array.of(xb(0) * Math.sqrt(m)), v: Float64Array.of(vb(0) * Math.sqrt(m)) },
      onFrame(q, total, t) {
        const u = q[0] / Math.sqrt(m);
        reach = Math.max(reach, u);
        for (const [tr] of TABLE) if (Math.abs(t - tr) < 1e-9) at.set(tr, u);
      },
    });
    assert.equal(out.unconverged, 0);
    assert.ok(out.changes[0] >= 10, `chocs répétés sur la paroi (${out.changes[0]} changements d’état)`);
    for (const [t, u] of TABLE) near(at.get(t), u, 0, `déplacement absolu à t = ${t} s, pas ${dt}`, tol * top);
    // la paroi arrête la masse : dépassement du jeu limité à l'écrasement de la butée
    assert.ok(reach > gap && reach < gap + (1.02 * out.maxForce[0]) / Kc, `déplacement maximal ${reach}`);
  }
});

test('SDNL111 — barre libre lancée contre une barre encastrée : solution analytique des ondes', () => {
  // deux barres d'acier de 1 m et de section 2 cm × 2 cm ; AB libre à 1 m/s vers CD, encastrée en D
  const L = 1, side = 0.02, E = 2e11, rho = 7800, V0 = 1, K = 5e9;
  const S = side * side, mass = rho * S * L, c = Math.sqrt(E / rho), tau = L / c;
  // solution exacte : le point de choc A recule à V₀/2 pendant 2L/c, revient à V₀/2 pendant 2L/c, puis la
  // barre repart à V₀ ; effort de contact constant E·S·V₀/(2c) pendant 4L/c ; impulsion 2·m·V₀
  const exact = (t) => (t <= 2 * tau ? -0.5 * V0 * t : t <= 4 * tau ? -V0 * tau + 0.5 * V0 * (t - 2 * tau) : V0 * (t - 4 * tau));
  const force = (E * S * V0) / (2 * c);
  // base modale du document : 20 modes par barre. Barre libre : mode rigide et modes cos(nπx/L) ;
  // barre encastrée : modes en quart d'onde. Amplitudes au point de choc, normées à la masse.
  const N = 20;
  const omega = [1e-3], psi = [-1 / Math.sqrt(mass)], v0 = [-V0 * Math.sqrt(mass)];
  for (let n = 1; n < N; n++) omega.push((n * Math.PI * c) / L), psi.push(-Math.sqrt(2 / mass)), v0.push(0);
  for (let n = 1; n <= N; n++) omega.push(((2 * n - 1) * Math.PI * c) / (2 * L)), psi.push(Math.sqrt(2 / mass)), v0.push(0);
  const m = omega.length;
  const dt = 1e-6, steps = 1200; // pas du document
  const frames = [];
  const out = integrate({
    omega: Float64Array.from(omega),
    xi: new Float64Array(m).fill(0.001), // amortissement modal du document
    gamma: [new Float64Array(m), null, null],
    acc: [new Float64Array(steps + 1), null, null],
    // δ = u_C − u_A : contact dès que δ ≥ 0 (jeu nul, comme dans le document)
    contacts: [{ law: { d1: -Infinity, d2: 0, k: [0, 0, 0, K] }, psi: Float64Array.from(psi), d0: 0, f0: 0 }],
    dt,
    steps,
    substeps: 4,
    initial: { v: Float64Array.from(v0) },
    onFrame(q, total, t) {
      let uA = 0;
      for (let i = 0; i < N; i++) uA -= psi[i] * q[i];
      frames.push([t, total[0], uA]);
    },
  });
  assert.equal(out.unconverged, 0);
  const at = (t) => frames.reduce((b, f) => (Math.abs(f[0] - t) < Math.abs(b[0] - t) ? f : b))[2];
  // déplacement du point A aux instants du document, comparé à la solution exacte : 5 % de 2·10⁻⁴ m
  for (const t of [2e-4, 4e-4, 6e-4, 8e-4, 1e-3]) near(at(t), exact(t), 0, `déplacement de A à t = ${t} s`, 1e-5);
  // valeurs du document (arrondies avec L/c = 2·10⁻⁴ s) et ses tolérances, pour les trois premiers instants
  near(at(2e-4), -1e-4, 0.01, 'document, t = 2e-4 s');
  near(at(4e-4), -2e-4, 0.035, 'document, t = 4e-4 s');
  near(at(6e-4), -1e-4, 0.05, 'document, t = 6e-4 s');
  // à 8·10⁻⁴ s le document donne 0 à 1·10⁻⁵ m près (4L/c arrondi à 8·10⁻⁴ s) ; avec L/c exact, la barre est
  // déjà repartie de 1,006·10⁻⁵ m : la solution exacte sort elle-même de cette tolérance, élargie ici de 5 %.
  // À 10⁻³ s (2,10·10⁻⁴ m exact pour 2·10⁻⁴ m à 3,5 %), seule la solution exacte est contrôlée
  near(exact(8e-4), 1.006e-5, 1e-3, 'solution exacte, t = 8e-4 s');
  near(at(8e-4), -1e-9, 0, 'document, t = 8e-4 s', 1.05e-5);
  // choc : une seule phase de contact pour l'essentiel, de durée 4L/c, d'impulsion 2·m·V₀
  const contact = frames.filter((f) => f[1] !== 0);
  near(contact.at(-1)[0], 4 * tau, 0.01, 'fin du contact');
  let impulse = 0;
  for (let i = 1; i < frames.length; i++) impulse += 0.5 * (frames[i][1] + frames[i - 1][1]) * (frames[i][0] - frames[i - 1][0]);
  near(impulse, 2 * mass * V0, 0.01, 'impulsion du choc');
  // effort de contact : palier à E·S·V₀/(2c), à la troncature modale près (oscillations de Gibbs)
  const plateau = frames.filter((f) => f[0] > 0.5 * tau && f[0] < 3.5 * tau).map((f) => f[1]);
  near(plateau.reduce((s, x) => s + x, 0) / plateau.length, force, 0.05, 'effort moyen du palier');
});

test('SDND121 — masse-ressort à butée raide sous effort sinusoïdal : instants des chocs et bilan d’énergie', () => {
  // m = 156 kg, k = 2·10⁶ N/m, butée 10¹⁰ N/m à 1 mm, sans amortissement, repos initial,
  // effort F = 3 kN·sin(2π·5t) pendant 4 s. L'effort est porté par l'« accélérogramme » −F/m
  // (participation √m) : m·ü + k·u = F, comme dans le document.
  const m = 156, k = 2e6, Kc = 1e10, gap = 1e-3, Fa = 3e3, W = 10 * Math.PI, T = 4;
  const w0 = Math.sqrt(k / m);
  const force = (t) => Fa * Math.sin(W * t);
  // vol libre depuis le repos : u = Fa/(k − mΩ²)·(sin Ωt − (Ω/ω₀)·sin ω₀t) ; premier passage au jeu
  const flight = (t) => (Fa / (k - m * W * W)) * (Math.sin(W * t) - (W / w0) * Math.sin(w0 * t));
  let [lo, hi] = [0.02, 0.03];
  for (let i = 0; i < 60; i++) [lo, hi] = flight((lo + hi) / 2) < gap ? [(lo + hi) / 2, hi] : [lo, (lo + hi) / 2];
  // valeurs du document (§ 3.3.1), tolérance du document 1,2·10⁻⁵ s
  const REF = { firstIn: 2.4867876e-2, firstOut: 2.5260518e-2, lastIn: 3.886525493, lastOut: 3.886916559 };
  near(lo, REF.firstIn, 0, 'première entrée, vol libre analytique', 1e-9);
  const run = (dt, duration = T) => {
    const steps = Math.round(duration / dt);
    const acc = Float64Array.from({ length: steps + 1 }, (_, i) => -force(i * dt) / m);
    const frames = [];
    const out = integrate({
      omega: Float64Array.of(w0),
      xi: Float64Array.of(0),
      gamma: [Float64Array.of(Math.sqrt(m)), null, null],
      acc: [acc, null, null],
      contacts: [{ law: { d1: -Infinity, d2: gap, k: [0, 0, 0, Kc] }, psi: Float64Array.of(1 / Math.sqrt(m)), d0: 0, f0: 0 }],
      dt,
      steps,
      substeps: substepsFor(dt, Kc, m),
      onFrame: (q, total, t) => frames.push([t, q[0] / Math.sqrt(m)]),
    });
    // entrées et sorties : passage du déplacement au jeu, interpolé entre deux images
    const enter = [], leave = [];
    for (let i = 1; i < frames.length; i++) {
      const [ta, ua] = frames[i - 1], [tb, ub] = frames[i];
      if ((ua - gap) * (ub - gap) >= 0) continue;
      (ub > ua ? enter : leave).push(ta + ((gap - ua) / (ub - ua)) * (tb - ta));
    }
    return { out, frames, enter, leave };
  };
  // pas du document (4·10⁻⁶ s) : les quatre instants dans la tolérance du document
  const fine = run(4e-6);
  assert.equal(fine.out.unconverged, 0);
  assert.equal(fine.enter.length, 70, '70 chocs en 4 s');
  near(fine.enter[0], REF.firstIn, 0, 'première entrée', 1.2e-5);
  near(fine.leave[0], REF.firstOut, 0, 'première sortie', 1.2e-5);
  near(fine.enter.at(-1), REF.lastIn, 0, 'dernière entrée', 1.2e-5);
  near(fine.leave.at(-1), REF.lastOut, 0, 'dernière sortie', 1.2e-5);
  // bilan d'énergie : énergie cinétique + ressort + butée = travail de l'effort, à chaque image ; le
  // document admet 0,1 J d'écart (l'énergie du ressort au jeu vaut 1 J)
  let work = 0, worst = 0;
  const f = fine.frames;
  for (let i = 1; i < f.length - 1; i++) {
    work += force(0.5 * (f[i - 1][0] + f[i][0])) * (f[i][1] - f[i - 1][1]);
    const v = (f[i + 1][1] - f[i - 1][1]) / (f[i + 1][0] - f[i - 1][0]);
    const p = Math.max(0, f[i][1] - gap);
    worst = Math.max(worst, Math.abs(0.5 * m * v * v + 0.5 * k * f[i][1] ** 2 + 0.5 * Kc * p * p - work));
  }
  assert.ok(worst < 0.1, `écart du bilan d’énergie : ${worst} J`);
  // pas courant de 1 ms, repris en pas fins pendant les chocs (règle du solveur) : premier choc à 2·10⁻⁵ s
  // près, effort du premier choc à 1 % de celui du calcul au pas du document. La suite des chocs est
  // sensible (instant du dernier à 2·10⁻⁴ s près selon le pas) : elle n'est contrôlée qu'au pas du document.
  const coarse = run(1e-3);
  assert.equal(coarse.out.unconverged, 0);
  near(coarse.enter[0], REF.firstIn, 0, 'première entrée, pas de 1 ms', 2e-5);
  near(coarse.leave[0], REF.firstOut, 0, 'première sortie, pas de 1 ms', 2.5e-5);
  near(run(1e-3, 0.03).out.maxForce[0], run(4e-6, 0.03).out.maxForce[0], 0.01, 'effort du premier choc, pas de 1 ms');
});
