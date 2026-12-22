// Solveur temporel : accélérogrammes artificiels compatibles avec un spectre, intégration dans le
// temps d'un système réduit à contacts, et calcul sismique complet (src/transient.js).
// Les contrôles s'appuient sur des solutions analytiques (oscillateur, choc sur une butée) et sur
// des recoupements : calcul spectral pour un modèle linéaire, support bilatéral pour un appui
// simple qui reste en contact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, normalizeModel } from '../src/core/model.js';
import { EXAMPLES } from '../src/core/examples.js';
import { runAnalysis } from '../src/analysis.js';
import { FeSystem } from '../src/fem/system.js';
import { spectrumAt } from '../src/fem/spectral.js';
import { seismic } from '../src/loads/seismic.js';
import { generateAccelerogram, accelerogramSets, usefulBandStart, GENERATOR } from '../src/fem/accelerogram.js';
import { exactStep, responseSpectrum, correlation, logFrequencies } from '../src/fem/signal.js';
import { MATCH } from '../src/fem/motion-checks.js';
import { targetPsd, psdCheck, PSD } from '../src/fem/psd.js';
import { reducedBasis, integrate } from '../src/fem/transient.js';
import { extremesSearch } from '../src/fem/extremes.js';
import { runTimeHistory, prepareTimeHistory, runSet, compressResponses, accelerogramCount, lowCountWarning, signalPlan, planSet, TRANSIENT } from '../src/transient.js';

const near = (a, b, rel, msg, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${msg}: ${a} vs ${b}`);
const example = (id, edit = () => {}) => {
  const m = normalizeModel(EXAMPLES.find((e) => e.id === id).build());
  edit(m);
  return m;
};
const SPECTRUM = [[0.5, 0.1], [1, 0.25], [2, 0.6], [3, 1], [8, 1], [15, 0.55], [33, 0.3], [50, 0.3]];
const target = (f) => spectrumAt(SPECTRUM, f, 'linear');

// ------------------------------------------------------------------ accélérogrammes
test('pas exact d’un oscillateur : vibration libre amortie', () => {
  const w = 2 * Math.PI * 4, xi = 0.05, dt = 0.01;
  const { A, B, A1, B1 } = exactStep(w, xi, dt);
  let u = 1, v = 0;
  for (let i = 0; i < 100; i++) [u, v] = [A * u + B * v, A1 * u + B1 * v];
  const wd = w * Math.sqrt(1 - xi * xi), t = 1;
  const exact = Math.exp(-xi * w * t) * (Math.cos(wd * t) + ((xi * w) / wd) * Math.sin(wd * t));
  near(u, exact, 1e-9, 'déplacement après 100 pas', 1e-12);
});

test('accélérogramme artificiel : spectre enveloppé, accélération maximale, durée de phase forte', () => {
  const g = generateAccelerogram({ target, fMin: 0.5, fMax: 33, dt: 0.003, seed: 7 });
  // critères de compatibilité : jamais sous 90 % du spectre, jamais plus de 9 fréquences de suite sous
  // le spectre, en moyenne au-dessus, dépassement limité à 30 %
  assert.ok(g.check.min >= MATCH.minRatio - 1e-9, `rapport minimal ${g.check.min}`);
  assert.ok(g.check.run < MATCH.window, `suite de fréquences sous le spectre ${g.check.run}`);
  assert.ok(g.check.mean >= 1 && g.check.mean <= 1.12, `rapport moyen ${g.check.mean}`);
  assert.ok(g.check.max <= MATCH.maxRatio, `rapport maximal ${g.check.max}`);
  assert.ok(g.check.fAtMax >= 0.5 && g.check.fAtMax <= 33);
  assert.equal(g.check.maxAll, g.check.max, 'bande utile = toute la bande par défaut');
  // contrôle indépendant, à des fréquences hors de la grille d'ajustement
  const freqs = Array.from({ length: 40 }, (_, i) => 0.6 * (30 / 0.6) ** ((i + 0.37) / 40));
  const ratios = responseSpectrum(g.a, g.dt, freqs, 0.05).map((s, i) => s / target(freqs[i]));
  assert.ok(Math.min(...ratios) > 0.85, `spectre hors grille : minimum ${Math.min(...ratios)}`);
  const mean = ratios.reduce((s, x) => s + x, 0) / ratios.length;
  assert.ok(mean > 0.97 && mean < 1.2, `spectre hors grille : moyenne ${mean}`);
  // accélération maximale proche de l'accélération à période nulle (0,3 g)
  assert.ok(g.pga >= 0.27 && g.pga <= 0.36, `accélération maximale ${g.pga}`);
  // signal nul aux extrémités, phase forte (5 à 75 % de l'intensité d'Arias) d'au moins 6 s
  assert.ok(Math.abs(g.a[0]) < 0.01 * g.pga && Math.abs(g.a.at(-1)) < 0.01 * g.pga);
  let total = 0;
  for (const a of g.a) total += a * a;
  let run = 0, t5 = 0, t75 = 0;
  g.a.forEach((a, i) => {
    run += a * a;
    if (!t5 && run >= 0.05 * total) t5 = i * g.dt;
    if (!t75 && run >= 0.75 * total) t75 = i * g.dt;
  });
  assert.ok(t75 - t5 >= 6, `phase forte ${t75 - t5} s`);
  near(g.duration, 20, 1e-12, 'durée');
});

test('accélérogrammes : critères tenus sur une série de tirages', () => {
  const N = 16;
  const freqs = Array.from(logFrequencies(0.5, 33, MATCH.perDecade));
  const off = Array.from({ length: 50 }, (_, i) => 0.55 * (32 / 0.55) ** ((i + 0.41) / 50));
  let within = 0;
  for (let seed = 101; seed < 101 + N; seed++) {
    const g = generateAccelerogram({ target, fMin: 0.5, fMax: 33, dt: 0.003, seed });
    // critères recalculés ici, sans se fier au contrôle du générateur
    const r = Array.from(responseSpectrum(g.a, g.dt, freqs, 0.05), (v, j) => v / target(freqs[j]));
    assert.ok(Math.min(...r) >= MATCH.minRatio - 1e-6, `tirage ${seed} : minimum ${Math.min(...r)}`);
    let run = 0, longest = 0;
    for (const x of r) {
      run = x < 1 - 1e-9 ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    assert.ok(longest < MATCH.window, `tirage ${seed} : ${longest} fréquences de suite sous le spectre`);
    const mean = r.reduce((a, x) => a + x, 0) / r.length;
    // les ondelettes laissent le spectre dans la bande [1,04 ; 1,2] fois la cible (wavelet.js)
    assert.ok(mean >= 1 - 1e-9 && mean <= 1.15, `tirage ${seed} : moyenne ${mean}`);
    const max = Math.max(...r);
    near(max, g.check.max, 1e-9, `tirage ${seed} : maximum annoncé`);
    assert.ok(max <= 1.4, `tirage ${seed} : maximum ${max}`);
    if (max <= MATCH.maxRatio) within++;
    assert.ok(g.check.attempts <= GENERATOR.attempts);
    // entre les fréquences de contrôle
    const ro = Array.from(responseSpectrum(g.a, g.dt, off, 0.05), (v, j) => v / target(off[j]));
    assert.ok(Math.min(...ro) > 0.87, `tirage ${seed} : minimum hors grille ${Math.min(...ro)}`);
    // accélération maximale : écrêtée à 1,1 fois l'accélération à période nulle
    assert.ok(g.pga >= 0.3 && g.pga <= 0.3 * 1.12, `tirage ${seed} : accélération maximale ${g.pga}`);
  }
  // le dépassement de 30 % est une valeur visée (un second tirage si besoin), tenue presque toujours
  assert.ok(within >= N - 1, `${within} tirages sur ${N} sous ${MATCH.maxRatio}`);
});

test('spectre de réponse : recoupement par un autre schéma d’intégration (Newmark)', () => {
  // accélération moyenne constante, pas divisé par 16 : pseudo-accélération ω²·|u|max
  const newmark = (a, dt, f, xi) => {
    const sub = 16, hs = dt / sub, w = 2 * Math.PI * f, k = w * w, c = 2 * xi * w;
    const keff = k + (2 * c) / hs + 4 / (hs * hs);
    let u = 0, v = 0, acc = -a[0], peak = 0;
    for (let i = 0; i < a.length - 1; i++) {
      for (let s = 1; s <= sub; s++) {
        const ag = a[i] + ((a[i + 1] - a[i]) * s) / sub;
        const un = (-ag + (4 / (hs * hs)) * u + (4 / hs) * v + acc + c * ((2 / hs) * u + v)) / keff;
        const vn = (2 / hs) * (un - u) - v;
        acc = (4 / (hs * hs)) * (un - u) - (4 / hs) * v - acc;
        u = un;
        v = vn;
        peak = Math.max(peak, Math.abs(u));
      }
    }
    return k * peak;
  };
  const g = generateAccelerogram({ target, fMin: 0.5, fMax: 33, dt: 0.003, seed: 3 });
  const fs = [0.7, 1.5, 3, 5, 8, 12, 20, 30];
  for (const xi of [0.02, 0.05]) {
    const exact = responseSpectrum(g.a, g.dt, fs, xi);
    fs.forEach((f, i) => {
      const ref = newmark(g.a, g.dt, f, xi);
      // le schéma exact ne lit le maximum qu'aux pas de temps : il ne peut être qu'un peu en dessous
      assert.ok(exact[i] <= ref * 1.001 && exact[i] >= ref * 0.985, `${f} Hz, ξ = ${xi} : ${exact[i]} pour ${ref}`);
    });
  }
});

test('bande utile : un spectre qui chute trop vite aux basses fréquences ne fausse pas les critères', () => {
  // spectre en f³ sous 2 Hz : aucun signal ne peut le suivre (un spectre ne décroît pas plus vite que f²)
  const steep = (f) => (f < 2 ? 1.5 * (f / 2) ** 3 : f < 8 ? 1.5 : f < 20 ? 1.5 - (f - 8) / 12 : 0.5);
  const args = { target: steep, fMin: 0.2, fMax: 33, dt: 0.003, seed: 5 };
  const all = generateAccelerogram(args), kept = generateAccelerogram({ ...args, fKeep: 2 });
  // sans bande utile : le dépassement des basses fréquences est compté, et la cible n'est pas atteignable
  assert.ok(all.check.max > 2, `sans bande utile : maximum ${all.check.max}`);
  // avec : dépassement jugé à partir de 2 Hz ; celui d'en dessous reste connu, avec sa fréquence
  near(kept.check.fKeep, 2, 0.03, 'début de la bande utile');
  assert.ok(kept.check.max <= 1.4, `bande utile : maximum ${kept.check.max}`);
  assert.ok(kept.check.maxAll > 2 && kept.check.fAtMaxAll < 2, `toute la bande : ${kept.check.maxAll} à ${kept.check.fAtMaxAll} Hz`);
  // dans la bande utile, le signal n'est pas déficitaire : moyenne au moins égale à 1, pas de plage sous le spectre
  const freqs = Array.from(logFrequencies(2, 33, MATCH.perDecade));
  const r = Array.from(responseSpectrum(kept.a, kept.dt, freqs, 0.05), (v, j) => v / steep(freqs[j]));
  assert.ok(r.reduce((a, x) => a + x, 0) / r.length >= 1 - 1e-3, 'moyenne sur la bande utile');
  assert.ok(kept.check.min >= MATCH.minRatio - 1e-9 && kept.check.run < MATCH.window);
});

test('bande utile déduite du spectre seul : zone qu’aucun signal ne peut suivre, pic étroit suivable', () => {
  // spectre plus raide que f² vers les basses fréquences (pente 3 entre 0,2 et 2 Hz) : non suivable en dessous de ~0,6 Hz
  const steep = (f) => (f < 2 ? 1.56 * (f / 2) ** 3 : f < 5 ? 1.56 + ((f - 2) / 3) * 1.2 : f < 33 ? 2.76 * (5 / f) ** 0.8 : 0.55);
  const k = usefulBandStart(steep, 0.2, 33);
  assert.ok(k > 0.4 && k < 0.8, `spectre raide : ${k}`);
  // spectre régulier (pente < 2) : suivable dès sa première fréquence
  assert.equal(usefulBandStart(target, 0.5, 33), 0.5);
  // pic étroit et raide (NUREG/CR-1677, problème 5) : pente forte seulement près du pic, en dessous suivable
  const peak = (f) => (f < 5 ? 0.05 + 0.02 * f : f < 5.3 ? 1.1 : f < 6.5 ? 1.1 : 0.3);
  assert.ok(usefulBandStart(peak, 1, 42) < 2, `pic étroit : ${usefulBandStart(peak, 1, 42)}`);
});

test('accélérogrammes indépendants de la tuyauterie : mêmes signaux quand on modifie supports et tubes', () => {
  const m = example('dn150', (mm) => (mm.settings.solver = 'transient'));
  const lc = m.loadCases.find((c) => c.type === 'seismic');
  const plan = signalPlan(lc, { vertical: 'Z', settings: m.settings });
  // bande des signaux jusqu'à 50 Hz (SRP 3.7.1 (b)), pas de temps fixé par la coupure (33 Hz)
  assert.deepEqual([plan.fMin, plan.fMax, plan.fFit, plan.count], [0.5, 33, 50, 5]);
  assert.deepEqual(plan.fKeep, { X: 0.5, Y: 0.5, Z: 0.5 });
  // tuyauterie modifiée : support retiré, tube rallongé — même plan, mêmes signaux
  const m2 = example('dn150', (mm) => {
    mm.settings.solver = 'transient';
    mm.components = mm.components.filter((c) => !(c.type === 'support' && c.kind !== 'anchor'));
    const p = mm.components.find((c) => c.type === 'pipe');
    p.dx = (+p.dx || 0) * 1.3;
  });
  const plan2 = signalPlan(m2.loadCases.find((c) => c.type === 'seismic'), { vertical: 'Z', settings: m2.settings });
  assert.equal(plan2.key, plan.key);
  // le calcul utilise exactement ce plan (même bande, même pas, mêmes signaux)
  for (const mm of [m, m2]) {
    const i = runAnalysis(mm).cases.find((c) => c.id === 'S1-C').info;
    assert.deepEqual(i.band, [plan.fMin, plan.fFit]);
    assert.deepEqual(i.usefulByDir, plan.fKeep);
  }
  const a = planSet(plan, 1), b = planSet(plan2, 1);
  assert.deepEqual(Array.from(b.X.a.slice(500, 520)), Array.from(a.X.a.slice(500, 520)));
  // séisme modifié : autre plan
  const lc3 = structuredClone(lc);
  lc3.spectra.X.points[3][1] = 1.2;
  assert.notEqual(signalPlan(lc3, { vertical: 'Z', settings: m.settings }).key, plan.key);
  // nombre de jeux : autre plan
  assert.notEqual(signalPlan(lc, { vertical: 'Z', settings: { ...m.settings, accelerograms: 7 } }).key, plan.key);
});

test('densité spectrale cible (SRP 3.7.1, annexe B) : compatible avec le spectre ; spectre non physique repéré', () => {
  const psd = targetPsd(target, { fMin: 0.5, fMax: 33, xi: 0.05 });
  // signaux tirés de la densité : spectre moyen à ±10 % du spectre cible dans la zone amplifiée
  psd.freqs.forEach((f, j) => {
    if (f > 0.7 && f < 20) assert.ok(Math.abs(psd.fitRatios[j] - 1) < 0.1, `${f.toFixed(2)} Hz : ${psd.fitRatios[j]}`);
  });
  assert.ok(psd.reliable(0.6, 24));
  // spectre à marche brutale (interpolation en période autour d'un pic étroit) : densité cible non établie
  const steps = (f) => (f < 5.2 ? 0.1 : f < 5.3 ? 0.1 + ((f - 5.2) / 0.1) * 1.0 : f < 6.4 ? 1.1 : f < 6.5 ? 0.8 : 0.3 * (6.5 / f) ** 0.3);
  assert.equal(targetPsd(steps, { fMin: 1, fMax: 42, xi: 0.02 }).reliable(1.2, 24), false);
});

test('contrôle de densité : signaux ajustés au spectre et à au moins 70 % de la densité cible', () => {
  const psd = { target: targetPsd(target, { fMin: 0.5, fMax: 33, xi: 0.05 }), fLo: 0.6, fHi: 24 };
  let pass = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const g = generateAccelerogram({ target, fMin: 0.5, fMax: 33, dt: 0.003, seed, psd });
    const c = g.check;
    // le spectre de réponse reste le critère principal
    assert.ok(c.min >= MATCH.minRatio - 1e-9 && c.run < MATCH.window && c.max <= 1.35, `tirage ${seed} : ${JSON.stringify({ min: c.min, run: c.run, max: c.max })}`);
    // contrôle recalculé hors du générateur
    const again = psdCheck(g.a, g.dt, psd.target, 0.6, 24);
    near(again.min, c.psd.min, 1e-9, `tirage ${seed} : densité annoncée`);
    assert.ok(again.duration > 6, `phase forte ${again.duration} s`);
    if (again.min >= PSD.ratio) pass++;
  }
  assert.ok(pass >= 7, `${pass} tirages sur 8 au-dessus de 70 %`);
});

test('jeux d’accélérogrammes : composantes indépendantes, tirages reproductibles', () => {
  const args = { spectra: { X: target, Y: target, Z: (f) => (2 / 3) * target(f) }, fMin: 0.5, fMax: 33, xi: 0.05, duration: 20, dt: 0.003, key: ['essai'] };
  const sets = accelerogramSets({ ...args, count: 3 });
  assert.equal(sets.length, 3);
  for (const s of sets) {
    assert.ok(s.correlation <= MATCH.maxCorrelation, `corrélation ${s.correlation}`);
    near(Math.abs(correlation(s.X.a, s.Y.a)), Math.abs(correlation(s.X.a, s.Y.a)), 0, 'corrélation définie');
    assert.ok(Math.abs(correlation(s.X.a, s.Z.a)) <= MATCH.maxCorrelation);
  }
  // deux jeux différents ; un jeu ne dépend pas du nombre demandé ni de la mémoire
  assert.ok(Math.abs(correlation(sets[0].X.a, sets[1].X.a)) < 0.3);
  const again = accelerogramSets({ ...args, count: 2, first: 1, key: null });
  assert.equal(again.length, 1);
  assert.deepEqual(Array.from(again[0].Y.a.slice(100, 110)), Array.from(sets[1].Y.a.slice(100, 110)));
});

// ------------------------------------------------------------------ intégration
/** Oscillateur à un degré de liberté (masse unité), accélération d'entraînement acc(t). */
const sdof = ({ f, xi = 0, acc, dt, steps, contacts = [], substeps = 1, onStep }) =>
  integrate({ omega: Float64Array.of(2 * Math.PI * f), xi: Float64Array.of(xi), gamma: [Float64Array.of(1), null, null], acc: [acc, null, null], contacts, dt, steps, substeps, onStep });

test('intégration : réponse harmonique établie d’un oscillateur amorti', () => {
  const f = 5, xi = 0.05, fe = 4, dt = 1 / (40 * f), steps = Math.round(8 / dt);
  const acc = Float64Array.from({ length: steps + 1 }, (_, i) => Math.sin(2 * Math.PI * fe * i * dt));
  // amplitude établie : 1 / (ω²·√((1−r²)² + (2ξr)²)), contrôlée sur la fin du signal
  const w = 2 * Math.PI * f, r = fe / f;
  const steady = 1 / (w * w * Math.hypot(1 - r * r, 2 * xi * r));
  let late = 0, n = 0;
  sdof({ f, xi, acc, dt, steps, onStep: (q) => (++n > 0.75 * steps ? (late = Math.max(late, Math.abs(q[0]))) : 0) });
  near(late, steady, 0.01, 'amplitude établie');
});

test('intégration : choc sur une butée raide, effort maximal analytique grâce au pas fin', () => {
  // masse unité poussée par une accélération constante a, libre sur un jeu g puis arrêtée par un
  // ressort k : conservation de l'énergie → écrasement x = (a + √(a² + 2·k·a·g))/k, effort k·x
  const a = 2000, g = 5, k = 4e6, f = 0.01;
  const dt = 0.002, steps = 60;
  const acc = new Float64Array(steps + 1).fill(-a); // chargement p = −γ·acc = +a
  const law = { d1: -Infinity, d2: g, k: [0, 0, 0, k] };
  const contact = () => [{ law, psi: Float64Array.of(1), d0: 0, f0: 0 }];
  const exact = a + Math.sqrt(a * a + 2 * k * a * g);
  const period = (2 * Math.PI) / Math.sqrt(k); // 3,1 ms : à peine plus que le pas courant
  const fine = sdof({ f, acc, dt, steps, contacts: contact(), substeps: Math.ceil((TRANSIENT.contactSteps * dt) / period) });
  near(fine.maxForce[0], exact, 0.02, 'effort de choc, pas fin');
  assert.ok(fine.refined > 0 && fine.fineSteps > 0 && fine.changes[0] >= 1);
  assert.equal(fine.unconverged, 0);
  // sans pas fin, le même calcul manque le choc de beaucoup : c'est ce que le pas adaptatif corrige
  const coarse = sdof({ f, acc, dt, steps, contacts: contact(), substeps: 1 });
  assert.ok(Math.abs(coarse.maxForce[0] / exact - 1) > 0.1, `pas courant seul : ${coarse.maxForce[0]} pour ${exact}`);
});

test('dépouillement : grandeurs identiques au signe près suivies une seule fois', () => {
  const rows = [Float64Array.of(1, 2, -1, 0, 3, 2), Float64Array.of(-4, 5, 4, 0, 1, 5)];
  const c = compressResponses(rows, 6);
  assert.equal(c.unique, 3); // colonnes 0 et 2 opposées, 1 et 5 égales, 3 nulle
  assert.deepEqual(Array.from(c.map), [0, 1, 0, -1, 2, 1]);
  assert.deepEqual(Array.from(c.sign), [1, 1, -1, 0, 1, 1]);
  const hist = Float64Array.of(1, 0, 0.5, -1, -2, 1);
  const search = extremesSearch(c.data, 2, c.unique);
  search.start();
  for (let t = 0; t < 3; t++) search.add(hist.subarray(2 * t, 2 * t + 1), hist.subarray(2 * t + 1, 2 * t + 2));
  const { lo, hi, records } = search.end();
  assert.equal(records, 3);
  // minimum et maximum de chaque grandeur, l'état de départ (zéro) compris ; une grandeur opposée
  // à la colonne suivie échange minimum et maximum
  const series = (k) => [0, ...[0, 1, 2].map((t) => hist[2 * t] * rows[0][k] + hist[2 * t + 1] * rows[1][k])];
  [0, 1, 2, 4, 5].forEach((k) => {
    const [a, b] = c.sign[k] < 0 ? [-hi[c.map[k]], -lo[c.map[k]]] : [lo[c.map[k]], hi[c.map[k]]];
    near(a, Math.min(...series(k)), 1e-12, `minimum de la grandeur ${k}`, 1e-12);
    near(b, Math.max(...series(k)), 1e-12, `maximum de la grandeur ${k}`, 1e-12);
  });
});

// ------------------------------------------------------------------ base réduite
test('base réduite : orthonormée, raideur diagonale, souplesse statique exacte au contact', () => {
  const r = runAnalysis(example('nonlinear'));
  const mesh = r.mesh;
  // système sans les supports à contact : ancrages et blocages seulement
  const sys = new FeSystem({ ...mesh, springs: mesh.springs.filter((s) => !s.bearing && !s.gapped) }, { shear: true, dynamic: true });
  const modal = sys.modal({ maxModes: 60, fmax: 33 });
  const node = mesh.springs.find((s) => s.bearing).node;
  const b = new Float64Array(sys.n);
  b[node * 6 + 2] = 1;
  const basis = reducedBasis(sys, modal.modes, [b], { more: (k, level) => level < 6 });
  assert.equal(basis.vectors.length, modal.modes.length + 6);
  const mass = sys.lumpedMass();
  const dot = (x, y) => x.reduce((s, v, i) => s + v * mass[i] * y[i], 0);
  basis.vectors.forEach((v, i) => basis.vectors.forEach((w, j) => near(dot(v, w), i === j ? 1 : 0, 0, `orthonormalité ${i},${j}`, 1e-8)));
  // souplesse statique au point de contact : Σ ψᵢ²/ωᵢ² = bᵀ·K⁻¹·b
  const flex = basis.vectors.reduce((s, v, i) => s + v[node * 6 + 2] ** 2 / basis.omega[i] ** 2, 0);
  near(flex, sys.chol.solve(b)[node * 6 + 2], 1e-8, 'souplesse statique');
  // la suite de Ritz apporte la masse du nœud de contact, que les modes seuls ne restituent pas
  const share = (vectors) => mass[node * 6 + 2] * vectors.reduce((s, v) => s + v[node * 6 + 2] ** 2, 0);
  assert.ok(share(modal.modes.map((md) => md.phi)) < 0.5 && share(basis.vectors) > 0.7, `part de masse ${share(basis.vectors)}`);
  // suites aussi longues que possible : la base s'arrête au nombre de masses du modèle et reste
  // orthonormée (sans second passage sur les modes, l'arrondi y ramenait des vecteurs déjà présents)
  const loads = mesh.springs.filter((sp) => sp.bearing).map((sp) => Float64Array.from({ length: sys.n }, (_, i) => (i === sp.node * 6 + 2 ? 1 : 0)));
  const rich = reducedBasis(sys, sys.modal({ maxModes: 400, fmax: 1600 }).modes, loads, { more: (k, level) => level < 80 });
  assert.ok(rich.vectors.length <= mass.filter((x) => x > 0).length, `${rich.vectors.length} vecteurs`);
  let worst = 0;
  rich.vectors.forEach((v, i) => rich.vectors.forEach((w, j) => i < j && (worst = Math.max(worst, Math.abs(dot(v, w))))));
  assert.ok(worst < 1e-5, `orthogonalité ${worst}`);
});

// ------------------------------------------------------------------ calcul complet
test('réglage du nombre de jeux : cinq par défaut, trois au minimum, moyenne à partir de sept, avertissement sous le minimum conseillé', () => {
  assert.equal(accelerogramCount({}), 5);
  assert.equal(accelerogramCount({ accelerograms: '' }), 5);
  assert.equal(accelerogramCount({ accelerograms: 2 }), 3);
  assert.equal(accelerogramCount({ accelerograms: '7' }), 7);
  assert.equal(TRANSIENT.meanFrom, 7);
  // USNRC SRP 3.7.1 : 4 au moins en linéaire, plus de 4 en non linéaire (supports à contact)
  assert.equal(lowCountWarning(4, 0), null);
  assert.equal(lowCountWarning(5, 3), null);
  const lin = lowCountWarning(3, 0), nl = lowCountWarning(4, 2);
  assert.match(lin, /3 jeu\(x\) d’accélérogrammes seulement/);
  assert.match(nl, /ici 2 contact\(s\) de support : 5 au moins conseillés/);
  // un seul jeu (signaux importés) : déconseillé, densité jugée sur ce seul signal
  assert.match(lowCountWarning(1, 0), /^Un seul jeu d’accélérogrammes : calcul déconseillé/);
  assert.doesNotMatch(lin, /Un seul jeu/);
  // la règle de dépouillement est rappelée
  for (const w of [lin, nl]) assert.match(w, /moins de 7 jeux, la valeur la plus défavorable des jeux est retenue ; à partir de 7, la moyenne des maxima/);
  // dans le calcul : avertissement avec 3 jeux, aucun avec 5 (modèle linéaire)
  const r3 = runAnalysis(example('dn150', (m) => Object.assign(m.settings, { solver: 'transient', accelerograms: 3 })));
  assert.ok(r3.warnings.some((w) => /3 jeu\(x\) d’accélérogrammes seulement/.test(w)));
});

test('modèle linéaire : le calcul temporel recoupe le calcul spectral', () => {
  const a = runAnalysis(example('dn150'));
  const b = runAnalysis(example('dn150', (m) => (m.settings.solver = 'transient')));
  // poids et dilatation : sans support à contact, résultats du solveur linéaire
  for (const id of ['W', 'T1']) {
    const ca = a.cases.find((c) => c.id === id), cb = b.cases.find((c) => c.id === id);
    ca.elemForces.forEach((v, k) => near(cb.elemForces[k], v, 1e-7, `${id} effort ${k}`, 1e-3));
  }
  const sa = a.cases.find((c) => c.id === 'S1-C'), sb = b.cases.find((c) => c.id === 'S1-C');
  const i = sb.info;
  assert.equal(i.method, 'timeHistory');
  assert.equal(i.accelerograms, 5);
  assert.equal(i.rule, 'max');
  assert.equal(i.contacts.length, 0);
  assert.equal(sb.signed, false);
  for (const d of ['X', 'Y', 'Z']) assert.ok(i.directions[d].ratioMin >= 0.9 - 1e-9 && i.directions[d].pga >= 0.95 * i.directions[d].zpa);
  // compatibilité : pas de plage sous le spectre ; dépassement limité à 30 % (sans avertissement), jugé sur
  // la bande utile, déduite du spectre seul : ce spectre est suivable dès sa première fréquence
  assert.deepEqual(i.band, [0.5, 50]);
  assert.deepEqual(i.useful, [0.5, 50]);
  assert.deepEqual(i.usefulByDir, { X: 0.5, Y: 0.5, Z: 0.5 });
  for (const d of ['X', 'Y', 'Z']) {
    const v = i.directions[d];
    // dépassement jugé là où la tuyauterie répond ; ailleurs, valeur visée à peine dépassée au plus
    assert.ok(v.ratioRun < MATCH.window && v.ratioMaxPiping <= MATCH.maxRatio + 1e-9 && v.ratioMax <= MATCH.maxRatio + 0.05 && v.ratioMean >= 1 - 1e-9, `${d} : ${JSON.stringify(v)}`);
    // densité spectrale de puissance : au moins 70 % de la densité cible (SRP 3.7.1, annexe B)
    // bande contrôlée : de 0,5 × 1,2 Hz jusqu'à 24 Hz au plus (annexe A), ou la fin de la zone amplifiée du spectre
    // critère sur la moyenne des jeux (SRP 3.7.1, option 2) ; pire signal donné pour information
    assert.ok(v.psdMean >= 0.7 && v.psdMean >= v.psdMin && v.psdSets === 5, `${d} : densité moyenne ${v.psdMean}, pire ${v.psdMin}`);
    assert.ok(Math.abs(v.psdBand[0] - 0.6) < 1e-9 && v.psdBand[1] > 20 && v.psdBand[1] <= 24, `${d} : bande ${v.psdBand}`);
    assert.ok(v.ratioAt >= i.useful[0] - 1e-9 && v.ratioMaxAll >= v.ratioMax);
  }
  assert.ok(!b.warnings.some((w) => /dépasse le spectre demandé/.test(w)));
  // enveloppe de cinq jeux : au-dessus du spectral en médiane, sans s'en écarter
  const ratios = [];
  const big = Math.max(...sa.elemForces.map(Math.abs));
  sa.elemForces.forEach((v, k) => Math.abs(v) > 0.1 * big && ratios.push(sb.elemForces[k] / Math.abs(v)));
  ratios.sort((x, y) => x - y);
  const median = ratios[ratios.length >> 1];
  assert.ok(median > 0.95 && median < 1.25, `médiane temporel / spectral ${median}`);
  assert.ok(ratios[0] > 0.75 && ratios.at(-1) < 1.6, `étendue ${ratios[0]} à ${ratios.at(-1)}`);
  // les trois niveaux ont le même coefficient : une seule réponse
  assert.deepEqual(Array.from(b.cases.find((c) => c.id === 'S1-D').u), Array.from(sb.u));
  // taux de travail de l'éq. (10) du même ordre
  const eq10 = (r) => r.check.summary.governing.find((g) => g.eq === '10C').ratio;
  assert.ok(eq10(b) / eq10(a) > 0.95 && eq10(b) / eq10(a) < 1.25, `éq. (10) ${eq10(b)} pour ${eq10(a)}`);
});

test('spectre qui ne peut pas être suivi : dépassement signalé, avec sa fréquence', () => {
  // palier dix fois plus haut que l'accélération à période nulle : le signal qui atteint le palier a
  // forcément une accélération maximale, donc un spectre aux hautes fréquences, bien au-dessus
  const r = runAnalysis(
    example('dn150', (m) => {
      m.settings.solver = 'transient';
      const lc = m.loadCases.find((c) => c.type === 'seismic');
      for (const d of ['X', 'Y', 'Z']) lc.spectra[d].points = [[0.5, 0.1], [3, 2], [10, 2], [20, 0.2], [50, 0.2]];
    }),
  );
  const i = r.cases.find((c) => c.id === 'S1-C').info;
  const v = i.directions.X;
  assert.ok(v.ratioMax > 1.5 && v.ratioAt > 15, `dépassement ${v.ratioMax} vers ${v.ratioAt} Hz`);
  // les critères de minimum restent tenus
  assert.ok(v.ratioMin >= MATCH.minRatio - 1e-9 && v.ratioRun < MATCH.window);
  const w = r.warnings.filter((x) => /dépasse le spectre demandé de plus de 30 %/.test(x));
  assert.equal(w.length, 1, r.warnings.join('\n'));
  assert.match(w[0], /X : × \d/);
  assert.match(w[0], /Hz/);
});

test('amortissement du cas sismique : toujours saisi avec le solveur temporel', () => {
  const keys = (lc, solver) => seismic.fields.filter((f) => !f.show || f.show(lc, { settings: { solver } })).map((f) => f.key).filter((k) => /^damp|^fLow|^fHigh/.test(k));
  // calcul spectral : l'amortissement ne sert qu'à la combinaison CQC
  assert.deepEqual(keys({ modal: 'CQC' }, 'linear'), ['dampingLaw', 'damping']);
  assert.deepEqual(keys({ modal: 'SRSS' }, 'linear'), []);
  // solveur temporel : amortissement des accélérogrammes et des modes, quelle que soit la combinaison
  assert.deepEqual(keys({ modal: 'SRSS' }, 'transient'), ['dampingLaw', 'damping']);
  assert.deepEqual(keys({ modal: 'SRSS', dampingLaw: 'variable' }, 'transient'), ['dampingLaw', 'dampLow', 'fLow', 'dampHigh', 'fHigh']);
  assert.match(seismic.fields.find((f) => f.key === 'dampingLaw').transient.title, /accélérogrammes/);
  // et il change bien le calcul : à spectre égal, moins d'amortissement modal ne change pas le spectre
  // des signaux (rendus compatibles au même amortissement), les réponses restent du même ordre
  const run = (damping) => runAnalysis(example('dn150', (m) => { m.settings.solver = 'transient'; m.loadCases.find((c) => c.type === 'seismic').damping = damping; }));
  const [a, b] = [run(5), run(2)];
  const sa = a.cases.find((c) => c.id === 'S1-C'), sb = b.cases.find((c) => c.id === 'S1-C');
  assert.ok(Array.from(sa.elemForces).some((v, k) => Math.abs(v - sb.elemForces[k]) > 1e-3 * Math.abs(v) + 1), 'l’amortissement saisi est utilisé');
  const big = Math.max(...sa.elemForces.map(Math.abs));
  const ratios = [];
  sa.elemForces.forEach((v, k) => Math.abs(v) > 0.2 * big && ratios.push(sb.elemForces[k] / v));
  ratios.sort((x, y) => x - y);
  assert.ok(ratios[ratios.length >> 1] > 0.8 && ratios[ratios.length >> 1] < 1.25, `médiane 2 % / 5 % : ${ratios[ratios.length >> 1]}`);
});

test('sept jeux : moyenne des maxima ; calcul en deux temps identique au calcul direct', () => {
  const model = example('nureg1677-2', (m) => Object.assign(m.settings, { solver: 'transient', accelerograms: 7 }));
  const direct = runAnalysis(model);
  const s = direct.cases.find((c) => c.type === 'seismic');
  assert.equal(s.info.accelerograms, 7);
  assert.equal(s.info.rule, 'mean');
  // premier passage : jeux à calculer relevés, réponse nulle en attente
  const history = { pending: [], results: new Map() };
  const first = runAnalysis(model, { history });
  assert.equal(history.pending.length, 1);
  assert.equal(history.pending[0].count, 7);
  const waiting = first.cases.find((c) => c.type === 'seismic');
  assert.ok(waiting.info.pending && waiting.u.every((v) => v === 0));
  // les jeux sont calculés à part (dans l'application : en tâches de fond), puis dépouillés
  const { key, count, shared } = history.pending[0];
  const results = Array.from({ length: count }, (_, k) => runSet(structuredClone(shared), k));
  history.results.set(key, results);
  history.pending.length = 0;
  const second = runAnalysis(model, { history });
  assert.equal(history.pending.length, 0);
  const t = second.cases.find((c) => c.type === 'seismic');
  assert.ok(!t.info.pending);
  assert.deepEqual(Array.from(t.elemForces), Array.from(s.elemForces));
  // moyenne des sept maxima : sous l'enveloppe, au-dessus du plus petit
  const most = Math.max(...results.map((r) => Math.max(...r.worst)));
  const least = Math.min(...results.map((r) => Math.max(...r.worst)));
  assert.ok(least < most);
  const top = Math.max(...t.u, ...t.elemForces, ...t.supportLoads);
  assert.ok(top <= most && top >= least);
});

// Tuyau DN150 de 6 m sur +X, ancré en 10, posé en 20 sur un appui simple (« rest ») ou tenu dans les deux sens (« clamp »).
function beam({ tip, zpa = 0.1, solver = 'transient', levels = [{ level: 'C', enabled: true, factor: 1 }] }) {
  const m = emptyModel();
  Object.assign(m.settings, { solver, meshMaxLength: 500 });
  m.materials = [{ id: 'M', name: 'test', density: 7850, nu: 0.3, table: [{ T: 20, E: 200000, alpha: 12, S: 100, Sy: 200 }, { T: 400, E: 200000, alpha: 12, S: 100, Sy: 200 }] }];
  m.sections = [{ id: 'S', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 1000, insulThk: 0, insulDensity: 0 }];
  const flat = [[1, zpa], [3, 2.5 * zpa], [10, 2.5 * zpa], [33, zpa], [50, zpa]];
  m.loadCases = [
    { id: 'W', type: 'weight', label: 'Poids', enabled: true, fluid: true, insulation: true },
    { id: 'S1', type: 'seismic', label: 'Séisme', enabled: true, levels, method: 'spectral', damping: 5, cutoff: 33, modal: 'CQC', directional: 'SRSS', missingMass: true, maxModes: 60, interp: 'linear', spectra: { X: { factor: 0, points: flat }, Y: { factor: 0, points: flat }, Z: { factor: 1, points: flat } } },
  ];
  m.components.push({ type: 'pipe', n1: '10', n2: '20', dx: 6000, dy: 0, dz: 0, section: 'S', material: 'M', T1: 20, P1: 0 });
  m.components.push({ type: 'support', node: '10', kind: 'anchor', stiffness: '', dofs: '', imposed: '', label: 'PF' });
  m.components.push({ type: 'support', node: '20', kind: tip, stiffness: '', dofs: '', imposed: '', label: 'A' });
  return normalizeModel(ensureIds(m));
}
const support = (r, label) => r.mesh.supports.findIndex((s) => s.label === label);

test('appui simple sous séisme vertical : petit séisme = support bilatéral, fort séisme = décollement', () => {
  // séisme faible : l'appui reste en contact, la réponse est celle du même tuyau tenu dans les deux sens
  const rest = runAnalysis(beam({ tip: 'rest', zpa: 0.1 }));
  const guide = runAnalysis(beam({ tip: 'clamp', zpa: 0.1 }));
  const sr = rest.cases.find((c) => c.type === 'seismic'), sg = guide.cases.find((c) => c.type === 'seismic');
  const contact = sr.info.contacts[0];
  assert.equal(sr.info.contacts.length, 1);
  assert.equal(contact.kind, 'rest');
  assert.equal(contact.changes, 0);
  assert.equal(sg.info.contacts.length, 0);
  const ka = support(rest, 'A'), kp = support(rest, 'PF');
  near(sr.supportLoads[ka * 6 + 2], sg.supportLoads[ka * 6 + 2], 2e-3, 'effort sismique sur l’appui');
  near(sr.supportLoads[kp * 6 + 4], sg.supportLoads[kp * 6 + 4], 2e-3, 'moment sismique à l’ancrage');
  const weight = Math.abs(rest.cases.find((c) => c.id === 'W').supportLoads[ka * 6 + 2]);
  assert.ok(sr.supportLoads[ka * 6 + 2] < weight, 'séisme faible : effort inférieur à la charge portée');
  near(contact.maxForce, weight + sr.supportLoads[ka * 6 + 2], 0.02, 'effort maximal = charge portée + séisme');
  // aucun avertissement de contrôle après coup : les contacts sont dans le calcul
  assert.ok(!rest.warnings.some((w) => /décoller|L’analyse sismique est linéaire|prend bilatéraux/.test(w)), rest.warnings.join('\n'));

  // séisme fort (accélération verticale jusqu'à 3,75 g) : l'appui décolle et retombe
  const strong = runAnalysis(beam({ tip: 'rest', zpa: 1.5 }));
  const ss = strong.cases.find((c) => c.type === 'seismic');
  assert.ok(ss.info.contacts[0].changes >= 2, `changements d’état ${ss.info.contacts[0].changes}`);
  assert.equal(ss.info.unconverged, 0);
  assert.ok(ss.info.substeps > 1 && ss.info.refined > 0);
  // l'effort sur l'appui ne peut pas descendre sous zéro : la variation vers le haut est bornée par la
  // charge portée, la retombée la dépasse ; le soulèvement de l'extrémité n'est plus nul
  const tipNode = strong.mesh.nodeIndex.get('20');
  assert.ok(ss.u[tipNode * 6 + 2] > 0.5, `soulèvement ${ss.u[tipNode * 6 + 2]} mm`);
  assert.ok(ss.info.contacts[0].maxForce > 1.5 * weight);
  // le solveur non linéaire (séisme spectral, appui bilatéral) signale le décollement sans le calculer
  const spectral = runAnalysis(beam({ tip: 'rest', zpa: 1.5, solver: 'nonlinear' }));
  assert.ok(spectral.warnings.some((w) => /décollerai/.test(w)));
  assert.ok(!strong.warnings.some((w) => /décollerai/.test(w)));
  assert.equal(spectral.cases.find((c) => c.type === 'seismic').u[tipNode * 6 + 2] < 0.01, true);
});

test('chocs : la base réduite donne les efforts d’une base contenant tous les modes', () => {
  const model = beam({ tip: 'rest', zpa: 1.5 });
  model.components[0].n2 = '15';
  model.components[0].dx = 3500;
  model.components.splice(1, 0, { ...model.components[0], id: 'suite', n1: '15', n2: '20', dx: 2500 });
  const r = runAnalysis(model);
  const lc = model.loadCases.find((c) => c.type === 'seismic');
  const run = (options) => {
    const job = prepareTimeHistory({ model, mesh: r.mesh, sys: r.sys }, lc, { nonlinear: r.nonlinear, factor: 1, options });
    return { size: job.shared.bases[0].omega.length, out: runSet(job.shared, 0) };
  };
  const reduced = run({}), full = run({ basisCutoff: 1e9, basisModes: 2000 });
  assert.ok(reduced.size < 0.6 * full.size, `${reduced.size} vecteurs pour ${full.size} modes`);
  assert.ok(full.out.changes[0] > 2);
  near(reduced.out.maxForce[0], full.out.maxForce[0], 0.01, 'effort de choc');
  // efforts et moments dans la tuyauterie : grandeurs d'au moins un dixième du maximum de leur famille
  const first = r.mesh.nodes.length * 6;
  for (const [name, limit, keep] of [['efforts', 0.05, (k) => k % 6 < 3], ['moments', 0.02, (k) => k % 6 >= 3]]) {
    const picks = Array.from({ length: r.mesh.elements.length * 12 }, (_, k) => k).filter(keep).map((k) => [reduced.out.worst[first + k], full.out.worst[first + k]]);
    const top = Math.max(...picks.map((x) => x[1]));
    for (const [x, y] of picks) if (y > 0.1 * top) near(x, y, limit, name);
  }
});

test('réactions des ancrages : pas d’effort fictif quand des appuis simples et une butée latérale agissent ensemble', () => {
  // ligne plane en L sur appuis simples, qu'une butée à jeu arrête sur le côté : les suites de vecteurs
  // des contacts sont longues, et leur partie approchée ne doit pas passer dans les supports rigides
  const m = emptyModel();
  m.sections = [{ id: 'DN200', name: 'DN200', od: 219.1, t: 8.18, millTol: 12.5, corrosion: 0, fluidDensity: 1000, insulThk: 0, insulDensity: 0 }];
  const pipe = { type: 'pipe', section: 'DN200', material: 'P265GH', T1: 20, P1: 1, dy: 0, dz: 0 };
  m.components.push(
    { ...pipe, n1: '10', n2: '20', dx: 4000 }, { ...pipe, n1: '20', n2: '30', dx: 4000 }, { ...pipe, n1: '30', n2: '40', dx: 0, dy: 4000 }, { ...pipe, n1: '40', n2: '50', dx: 0, dy: 4000 },
    { type: 'bend', node: '30', radiusType: '', radius: 305, t: '', divisions: '' },
    { type: 'support', node: '10', kind: 'anchor' }, { type: 'support', node: '50', kind: 'anchor' },
    { type: 'support', node: '20', kind: 'rest', stiffness: 5e4 }, { type: 'support', node: '40', kind: 'rest', stiffness: 5e4 },
    { type: 'support', node: '20', kind: 'custom', dofs: 'DY', gap: '1', stiffness: 2e4 },
  );
  const wave = (f, a) => Array.from({ length: 601 }, (_, i) => a * Math.sin(2 * Math.PI * f * i * 0.005) * Math.sin((Math.PI * i) / 600));
  m.loadCases = m.loadCases.filter((c) => c.type !== 'seismic');
  m.loadCases.push({ type: 'seismic', id: 'E1', label: 'E1', active: true, signals: 'imported', records: [{ name: 'essai', dt: 0.005, X: wave(5, 1), Y: wave(7, 2), Z: wave(9, 0.15) }], damping: 5, cutoff: 100 });
  m.settings.solver = 'transient';
  const model = ensureIds(normalizeModel(m));
  const r = runAnalysis(model);
  const lc = model.loadCases.find((c) => c.type === 'seismic');
  const run = (options) => runSet(prepareTimeHistory({ model, mesh: r.mesh, sys: r.sys }, lc, { nonlinear: r.nonlinear, factor: 1, options }).shared, 0);
  const reduced = run({}), full = run({ basisCutoff: 1e9, basisModes: 2000 });
  assert.ok(full.changes.some((n) => n > 4), 'la butée doit être touchée plusieurs fois');
  const first = r.mesh.nodes.length * 6 + r.mesh.elements.length * 12;
  const top = Math.max(...Array.from({ length: r.mesh.supports.length * 6 }, (_, k) => (k % 6 < 3 ? full.worst[first + k] : 0)));
  for (let k = 0; k < r.mesh.supports.length * 6; k++) if (k % 6 < 3) near(reduced.worst[first + k], full.worst[first + k], 0.02, `réaction ${k}`, 0.02 * top);
});

test('coefficients de niveau : proportionnels sans contact, recalculés avec contact', () => {
  const levels = [{ level: 'C', enabled: true, factor: 1 }, { level: 'D', enabled: true, factor: 2 }];
  const pick = (r, id, label, dof) => r.cases.find((c) => c.id === id).supportLoads[support(r, label) * 6 + dof];
  const guide = runAnalysis(beam({ tip: 'clamp', zpa: 1, levels }));
  near(pick(guide, 'S1-D', 'A', 2), 2 * pick(guide, 'S1-C', 'A', 2), 1e-12, 'modèle linéaire : niveau D = 2 × niveau C');
  const rest = runAnalysis(beam({ tip: 'rest', zpa: 1, levels }));
  assert.equal(rest.cases.find((c) => c.id === 'S1-D').info.factor, 2);
  assert.equal(rest.cases.find((c) => c.id === 'S1-C').info.factor, 1);
  const ratio = pick(rest, 'S1-D', 'PF', 4) / pick(rest, 'S1-C', 'PF', 4);
  assert.ok(Math.abs(ratio - 2) > 0.02, `avec décollement, la réponse n’est pas proportionnelle : ${ratio}`);
});

test('exemple à contacts : états statiques du solveur non linéaire, séisme temporel depuis chaque état', () => {
  const a = runAnalysis(example('nonlinear'));
  const b = runAnalysis(example('nonlinear', (m) => (m.settings.solver = 'transient')));
  for (const id of ['W', 'T1']) assert.deepEqual(Array.from(b.cases.find((c) => c.id === id).u), Array.from(a.cases.find((c) => c.id === id).u));
  assert.deepEqual(b.nonlinear.states.map((s) => s.contacts.map((c) => c.status)), a.nonlinear.states.map((s) => s.contacts.map((c) => c.status)));
  const s = b.cases.find((c) => c.type === 'seismic');
  assert.equal(s.info.contacts.length, 3);
  assert.equal(s.info.states.flat().length, 2);
  assert.ok(s.info.resolved);
  assert.ok(s.info.contacts.every((c) => c.completeness > 0.9 || 1 / c.period <= 33), JSON.stringify(s.info.contacts.map((c) => c.completeness)));
  // les avertissements « séisme linéaire » du solveur non linéaire n'ont plus lieu d'être
  assert.ok(a.warnings.some((w) => /L’analyse sismique est linéaire/.test(w)));
  assert.ok(!b.warnings.some((w) => /L’analyse sismique est linéaire/.test(w)));
  // direct ou préparé puis dépouillé : même réponse
  const lc = b.code ? example('nonlinear').loadCases.find((c) => c.type === 'seismic') : null;
  const ctx = { model: example('nonlinear', (m) => (m.settings.solver = 'transient')), mesh: b.mesh, sys: b.sys };
  const nl = { ...b.nonlinear };
  const job = prepareTimeHistory(ctx, lc, { nonlinear: nl, factor: 1 });
  const again = job.finish(Array.from({ length: job.count }, (_, k) => runSet(job.shared, k)));
  assert.deepEqual(Array.from(again.supportLoads), Array.from(runTimeHistory(ctx, lc, { nonlinear: nl, factor: 1 }).supportLoads));
  assert.deepEqual(Array.from(again.supportLoads), Array.from(s.supportLoads));
});

// ------------------------------------------------------------------ mouvement enregistré, lecteur
test('mouvement enregistré : images chronologiques, déplacement total cohérent avec les contacts', async () => {
  const { SeismicPlayer } = await import('../src/ui/player.js');
  const model = example('nonlinear', (m) => (m.settings.solver = 'transient'));
  // sans demande, rien n'est enregistré
  assert.equal(runAnalysis(model).cases.find((c) => c.type === 'seismic').history, undefined);
  const r = runAnalysis(model, { record: true });
  const s = r.cases.find((c) => c.type === 'seismic');
  const h = s.history;
  assert.equal(h.runs.length, 2);
  assert.deepEqual(h.runs.map((run) => run.names), [['W'], ['W+T1']]);
  assert.equal(h.contacts.length, 3);
  // même réponse qu'un calcul sans enregistrement
  assert.deepEqual(Array.from(s.elemForces), Array.from(runAnalysis(model).cases.find((c) => c.type === 'seismic').elemForces));
  for (const run of h.runs) {
    const { frames, stride, data, m } = run;
    assert.equal(stride, 1 + m + 3);
    assert.equal(data.length, frames * stride);
    assert.ok(frames > 1000);
    for (let f = 1; f < frames; f++) assert.ok(data[f * stride] > data[(f - 1) * stride], `images dans l’ordre du temps (${f})`);
    near(data[(frames - 1) * stride], h.duration, 1e-6, 'dernière image à la fin du séisme');
    assert.equal(run.vectors.length, m * r.sys.n);
  }
  // état de départ : déplacement de chaque contact égal à celui de l'état statique
  h.runs.forEach((run, k) => {
    h.contacts.forEach((c, i) => {
      const node = r.mesh.supports[c.support].node;
      const d = run.u0[node * 6] * c.dir[0] + run.u0[node * 6 + 1] * c.dir[1] + run.u0[node * 6 + 2] * c.dir[2];
      near(d, r.nonlinear.states[k].contacts[i].d, 1e-9, `contact ${i}, état ${k}`, 1e-9);
    });
  });

  // lecteur : à chaque instant, un appui simple est actif si et seulement si le tube est au niveau de l'appui
  const player = new SeismicPlayer(h, 0);
  assert.equal(player.duration, 20);
  assert.ok(player.umax > 0);
  const rest = h.contacts.findIndex((c) => c.kind === 'rest');
  const node = r.mesh.supports[h.contacts[rest].support].node;
  const { frames, stride, data } = player.run;
  for (let f = 5; f < frames; f += 97) {
    player.seek(data[f * stride]);
    const uz = player.u[node * 6 + 2];
    const active = player.contacts.some((c) => c.support === h.contacts[rest].support && c.kind === 'rest');
    assert.equal(active, uz < 0.01, `image ${f} : uz = ${uz} mm, appui ${active ? 'actif' : 'libre'}`);
    if (active) assert.ok(player.contacts.find((c) => c.kind === 'rest').force > 0);
  }
  // lecture : le temps avance à la vitesse choisie, s'arrête à la fin
  player.seek(1);
  player.speed = 0.25;
  player.play(true);
  player.update(1000);
  player.update(1040);
  near(player.t, 1.01, 1e-9, 'avance de 40 ms à ×1/4');
  let ended = false;
  player.onEnd = () => (ended = true);
  player.seek(19.999);
  player.play(true);
  player.update(5000);
  player.update(5100);
  assert.ok(ended && !player.playing && player.t === 20);
  // changement d'état de départ : autre enregistrement, autres déplacements de départ
  player.setRun(1);
  assert.equal(player.index, 1);
  player.seek(0);
  assert.deepEqual(Array.from(player.u.slice(0, 60)), Array.from(h.runs[1].u0.slice(0, 60)));
});

test('lecteur : saut au choc suivant, juste avant la fermeture du contact', async () => {
  const { SeismicPlayer } = await import('../src/ui/player.js');
  // deux coordonnées, un contact : libre, puis en contact de t = 0,5 à 0,6 s et à t = 1,2 s
  const times = [0.1, 0.4, 0.5, 0.6, 0.7, 1.2, 1.3];
  const force = [0, 0, -500, -800, 0, 300, 0];
  const data = new Float32Array(times.length * 4);
  times.forEach((t, f) => data.set([t, f, 0, force[f]], f * 4));
  const history = { duration: 2, set: 1, contacts: [{ support: 0, kind: 'gap', dir: [0, 1, 0] }], runs: [{ names: ['W'], frames: times.length, stride: 4, data, m: 2, vectors: Float32Array.of(0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), u0: Float64Array.of(0, 1, 0, 0, 0, 0) }] };
  const p = new SeismicPlayer(history);
  assert.deepEqual(p.impacts.map((t) => +t.toFixed(3)), [0.5, 1.2]);
  // interpolation entre deux images : q₁ = 1,5 à t = 0,45 s, donc uy = 1 + 1,5 × 2
  p.seek(0.45);
  near(p.u[1], 4, 1e-6, 'déplacement interpolé');
  assert.equal(p.contacts.length, 0);
  assert.ok(p.nextImpact());
  near(p.t, 0.496, 1e-6, 'placé 4 ms avant le choc');
  p.seek(0.55);
  assert.deepEqual(p.contacts.map((c) => [c.side, c.kind]), [[-1, 'gap']]);
  assert.ok(p.nextImpact());
  near(p.t, 1.196, 1e-6, 'second choc');
  assert.equal(p.nextImpact(), false);
  // avant la première image : départ au repos
  p.seek(0.05);
  near(p.u[1], 1, 1e-6, 'état de départ', 1e-6);
});

test('animation par niveau : enregistrement partagé à coefficient égal, mis à l’échelle sinon', async () => {
  const { SeismicPlayer } = await import('../src/ui/player.js');
  // trois niveaux de même coefficient : un seul mouvement, proposé pour chaque niveau
  const same = runAnalysis(example('dn150', (m) => (m.settings.solver = 'transient')), { record: true });
  const cases = same.cases.filter((c) => c.type === 'seismic');
  assert.deepEqual(cases.map((c) => c.id), ['S1-B', 'S1-C', 'S1-D']);
  assert.ok(cases.every((c) => c.history && c.history === cases[0].history));
  assert.ok(cases[0].info.timing.integration > 0 && cases[0].info.timing.signals >= 0);
  // modèle sans contact, coefficients 1 et 2 : le niveau C rejoue le mouvement du niveau D, divisé par deux
  const levels = [{ level: 'C', enabled: true, factor: 1 }, { level: 'D', enabled: true, factor: 2 }];
  const r = runAnalysis(beam({ tip: 'clamp', zpa: 1, levels }), { record: true });
  const c = r.cases.find((x) => x.id === 'S1-C'), d = r.cases.find((x) => x.id === 'S1-D');
  assert.equal(d.history.gain, undefined);
  assert.equal(c.history.gain, 0.5);
  assert.equal(c.history.runs, d.history.runs);
  const pc = new SeismicPlayer(c.history), pd = new SeismicPlayer(d.history);
  // déplacement vertical du nœud qui bouge le plus sous séisme (en travée)
  let mid = 2;
  for (let k = 2; k < d.u.length; k += 6) if (d.u[k] > d.u[mid]) mid = k;
  for (const t of [3.2, 7.75, 11.1]) {
    pc.seek(t);
    pd.seek(t);
    const u0 = d.history.runs[0].u0[mid];
    near(pc.u[mid] - u0, 0.5 * (pd.u[mid] - u0), 1e-9, `mouvement sismique à t = ${t} s`, 1e-12);
    assert.ok(Math.abs(pd.u[mid] - u0) > 0);
  }
});

test('efforts totaux sous séisme temporel : minimum et maximum réels depuis chaque état de départ', async () => {
  const { pointResults } = await import('../src/ui/results.js');
  // appui simple, séisme fort : l'appui décolle et retombe
  const r = runAnalysis(beam({ tip: 'rest', zpa: 1.5 }));
  const s = r.cases.find((c) => c.type === 'seismic');
  const k = support(r, 'A');
  const weight = r.cases.find((c) => c.id === 'W').supportLoads[k * 6 + 2]; // tuyauterie sur l'appui : vers le bas, négatif
  assert.ok(weight < 0);
  assert.equal(s.extremes.length, 1);
  const { lo, hi } = s.extremes[0];
  // l'enveloppe non signée du cas est le plus grand des deux écarts
  s.supportLoads.forEach((v, i) => near(v, Math.max(-lo.supportLoads[i], hi.supportLoads[i]), 1e-12, `enveloppe ${i}`, 1e-9));
  s.u.forEach((v, i) => near(v, Math.max(-lo.u[i], hi.u[i]), 1e-12, `enveloppe u ${i}`, 1e-12));
  // un appui simple ne tire pas : l'effort total reste dirigé vers le bas, et son maximum est l'effort de choc
  const top = weight + hi.supportLoads[k * 6 + 2], bottom = weight + lo.supportLoads[k * 6 + 2];
  near(top, 0, 0, 'appui décollé : effort total nul au plus', 1e-6);
  near(-bottom, s.info.contacts[0].maxForce, 0.02, 'effort total maximal = effort de choc du contact');
  // l'ancienne présentation, état ± enveloppe, annonçait une traction du même ordre que le choc
  assert.ok(weight + s.supportLoads[k * 6 + 2] > 1000);
  // tableau des efforts sur support : lignes min et max tirées du calcul dans le temps
  const table = pointResults(r, (c) => Array.from(c.supportLoads.slice(k * 6, k * 6 + 6)));
  const row = (label) => table.combos.find((x) => x.label === label);
  near(row('W+S1-C (max)').vals[2], top, 1e-12, 'ligne max', 1e-9);
  near(row('W+S1-C (min)').vals[2], bottom, 1e-12, 'ligne min');
  assert.ok(row('W+S1-C (min)').exact);
  near(table.env.vals[2], -bottom, 1e-12, 'enveloppe du tableau');
  // solveur non linéaire (séisme spectral) : présentation ± inchangée
  const nl = runAnalysis(beam({ tip: 'rest', zpa: 1.5, solver: 'nonlinear' }));
  const sn = nl.cases.find((c) => c.type === 'seismic');
  const tn = pointResults(nl, (c) => Array.from(c.supportLoads.slice(k * 6, k * 6 + 6)));
  assert.equal(sn.extremes, undefined);
  near(tn.combos.find((x) => x.label === 'W+S1-C (max)').vals[2], weight + sn.supportLoads[k * 6 + 2], 1e-12, 'spectral : état + enveloppe');

  // deux états de départ : chaque combinaison prend le séisme parti de son état
  const ex = runAnalysis(example('nonlinear', (m) => (m.settings.solver = 'transient')));
  const se = ex.cases.find((c) => c.id === 'S1-C');
  assert.deepEqual(se.extremes.map((e) => e.names), [['W'], ['W+T1']]);
  const lifted = ex.nonlinear.contacts.findIndex((c, i) => c.kind === 'rest' && ex.nonlinear.states[1].contacts[i].status === 'lifted');
  assert.ok(lifted >= 0);
  const ks = ex.nonlinear.contacts[lifted].support;
  const te = pointResults(ex, (c) => Array.from(c.supportLoads.slice(ks * 6, ks * 6 + 6)));
  const service = (suffix) => te.combos.find((x) => x.label === `W+P+T1+S1-C (${suffix})`).vals[2];
  // appui décollé en service et qui le reste pendant le séisme : aucun effort, là où l'enveloppe en annonçait
  const changes = se.info.contacts.find((c) => c.index === lifted).changes;
  if (se.extremes[1].lo.supportLoads[ks * 6 + 2] === 0) {
    near(service('min'), service('max'), 0, 'appui resté décollé en service', 1e-6);
    assert.ok(Math.abs(service('min')) < 1);
  }
  assert.ok(se.supportLoads[ks * 6 + 2] > 100 || changes === 0);
  // mise à l'échelle d'un niveau (modèle sans contact) : extrêmes proportionnels
  const levels = [{ level: 'C', enabled: true, factor: 1 }, { level: 'D', enabled: true, factor: 2 }];
  const g = runAnalysis(beam({ tip: 'clamp', zpa: 1, levels }));
  const c1 = g.cases.find((x) => x.id === 'S1-C'), d2 = g.cases.find((x) => x.id === 'S1-D');
  c1.extremes[0].hi.supportLoads.forEach((v, i) => near(v, 0.5 * d2.extremes[0].hi.supportLoads[i], 1e-12, `extrême ${i}`, 1e-12));
});

test('modes propres affichés : ceux du calcul, un jeu par état de départ du séisme', async () => {
  const { modalSetsOf } = await import('../src/ui/results.js');
  // solveur non linéaire (séisme spectral) : un seul jeu, tous supports à contact actifs
  const a = runAnalysis(example('nonlinear'));
  assert.equal(a.modalSets, null);
  assert.deepEqual(modalSetsOf(a).map((s) => [s.label, s.prefix]), [['', '']]);
  // solveur temporel : deux états de départ aux contacts différents, deux jeux de modes
  const b = runAnalysis(example('nonlinear', (m) => (m.settings.solver = 'transient')));
  assert.deepEqual(b.modalSets.map((s) => s.states), [['W'], ['W+T1']]);
  assert.equal(b.modal, b.modalSets[0].modal);
  assert.deepEqual(modalSetsOf(b).map((s) => [s.label, s.prefix]), [['séisme parti de W', '0.'], ['séisme parti de W+T1', '1.']]);
  const f1 = (modal) => modal.modes[0].freq;
  // à froid le jeu est ouvert, en service un appui est décollé : dans les deux cas la tuyauterie est
  // moins tenue qu'avec tous ses supports actifs, sa première fréquence est plus basse
  assert.ok(f1(b.modalSets[0].modal) < f1(a.modal) - 0.1 && f1(b.modalSets[1].modal) < f1(a.modal) - 0.1, `${f1(b.modalSets[0].modal)}, ${f1(b.modalSets[1].modal)} pour ${f1(a.modal)}`);
  assert.ok(Math.abs(f1(b.modalSets[0].modal) - f1(b.modalSets[1].modal)) > 0.1);
  // ce sont bien les modes du calcul : même nombre que la base de chaque départ
  const s = b.cases.find((c) => c.type === 'seismic');
  assert.deepEqual(b.modalSets.map((x) => x.modal.modes.filter((md) => md.freq <= s.info.cutoff).length), s.info.bases.map((x) => x.modes));
  // modèle sans support à contact : un seul jeu, identique à celui du solveur linéaire
  const lin = runAnalysis(example('dn150'));
  const th = runAnalysis(example('dn150', (m) => (m.settings.solver = 'transient')));
  assert.equal(th.modalSets.length, 1);
  assert.deepEqual(modalSetsOf(th).map((x) => x.prefix), ['']);
  th.modal.modes.forEach((md, k) => near(md.freq, lin.modal.modes[k].freq, 1e-9, `mode ${k + 1}`));
});

test('support à ressort avec fins de course : butée atteinte sous séisme temporel', async () => {
  const { supportPoint, pointResults } = await import('../src/ui/results.js');
  // tuyau de 6 m ancré en 10, tenu en 20 par un support variable réglé sur le poids porté, course de ±0,5 mm
  const model = (solver) => {
    const m = beam({ tip: 'clamp', zpa: 1, solver });
    const k = m.components.findIndex((c) => c.type === 'support' && c.label === 'A');
    m.components[k] = { ...m.components[k], kind: 'variable', stiffness: 50, preload: 1013, travelUp: 0.5, travelDown: 0.5 };
    return normalizeModel(ensureIds(m));
  };
  const r = runAnalysis(model('transient'));
  const k = support(r, 'A'), node = r.mesh.supports[k].node;
  const stop = r.nonlinear.contacts.findIndex((c) => c.kind === 'stop' && c.support === k);
  assert.ok(stop >= 0);
  assert.equal(r.nonlinear.states[0].contacts[stop].status, 'free');
  const W = r.cases.find((c) => c.id === 'W'), S = r.cases.find((c) => c.type === 'seismic');
  const info = S.info.contacts.find((c) => c.index === stop);
  assert.equal(info.kind, 'stop');
  assert.ok(info.changes >= 2, `butée atteinte et quittée (${info.changes} changements d’état)`);
  assert.ok(info.rigid && info.stiffness === TRANSIENT.contactStiffness);
  assert.ok(info.maxForce > 500, `effort sur la butée ${info.maxForce} N`);
  // le déplacement total s'arrête sur la butée, à l'écrasement de celle-ci près
  const { lo, hi } = S.extremes[0];
  const down = W.u[node * 6 + 2] + lo.u[node * 6 + 2], up = W.u[node * 6 + 2] + hi.u[node * 6 + 2];
  const crush = info.maxForce / TRANSIENT.contactStiffness;
  assert.ok(down < -0.5 && down > -0.5 - 1.02 * crush - 1e-9, `déplacement vers le bas ${down} mm pour une course de 0,5 mm`);
  assert.ok(up < 0.5 + 1.02 * crush + 1e-9, `déplacement vers le haut ${up} mm`);
  // effort total sur le support au moment du choc le plus fort : celui de la butée, plus (butée basse) ou
  // moins (butée haute) celui du ressort, qui reste voisin de sa précharge
  const heaviest = Math.max(-(W.supportLoads[k * 6 + 2] + lo.supportLoads[k * 6 + 2]), W.supportLoads[k * 6 + 2] + hi.supportLoads[k * 6 + 2]);
  assert.ok(Math.abs(heaviest - info.maxForce) < 1013 + 50 * 0.6 + 5, `effort total ${heaviest} N pour ${info.maxForce} N sur la butée`);
  const table = pointResults(r, supportPoint(r, k).values);
  near(table.combos.find((row) => row.label === 'W+S1-C (min)').vals[8], down, 1e-12, 'tableau : déplacement vertical minimal');
  // texte du support : le séisme temporel n'y est plus décrit comme « support compté actif »
  const text = supportPoint(r, k).subtitle;
  assert.match(text, /Sous séisme calculé dans le temps, chaque contact garde sa loi/);
  assert.match(text, /S1-C : butées \d+ changement\(s\) d’état, effort maximal du contact \d+ N \(raideur de contact 1750000 N\/mm\)/);
  assert.doesNotMatch(text, /compté actif/);
  // solveur non linéaire (séisme spectral) : la course est dépassée sans que la butée agisse, et c'est signalé
  const nl = runAnalysis(model('nonlinear'));
  const sn = nl.cases.find((c) => c.type === 'seismic');
  assert.ok(sn.u[node * 6 + 2] > 0.5 + 0.2, `déplacement sismique spectral ${sn.u[node * 6 + 2]} mm, butée ignorée`);
  assert.ok(nl.warnings.some((w) => /Course de support à ressort dépassée sous séisme/.test(w)));
  assert.match(supportPoint(nl, k).subtitle, /Sous séisme, le support est compté actif/);
  assert.ok(!r.warnings.some((w) => /Course de support à ressort dépassée sous séisme/.test(w)));
});

test('spectre qui ne descend pas jusqu’à la moitié de la première fréquence propre : signalé (EN 1998-1, 2·T₁)', () => {
  // spectre de la ligne DN150 commençant à 5 Hz : première fréquence propre ≈ 8 Hz, moitié ≈ 4 Hz sous le spectre
  const r = runAnalysis(
    example('dn150', (m) => {
      m.settings.solver = 'transient';
      const lc = m.loadCases.find((c) => c.type === 'seismic');
      for (const d of ['X', 'Y', 'Z']) lc.spectra[d].points = [[5, 1], [8, 1], [15, 0.55], [33, 0.3], [50, 0.3]];
    }),
  );
  const i = r.cases.find((c) => c.id === 'S1-C').info;
  assert.ok(i.f1 > 5 && 0.5 * i.f1 < 5, `f1 = ${i.f1}`);
  const w = r.warnings.filter((x) => /plus basse fréquence des spectres/.test(x));
  assert.equal(w.length, 1, r.warnings.join('\n'));
  assert.match(w[0], /moitié de la première fréquence propre/);
  assert.match(w[0], /EN 1998-1/);
  // spectre complet (dès 0,5 Hz) : rien à signaler
  assert.ok(!runAnalysis(example('dn150', (m) => (m.settings.solver = 'transient'))).warnings.some((x) => /plus basse fréquence des spectres/.test(x)));
});

// Avertissement dès la saisie (solveur temporel) : spectre que les accélérogrammes préparés ne
// peuvent pas suivre — spectre moyen des jeux à partir de 4 jeux, pire signal en dessous.
test('spectre non suivable : avertissement d’après les jeux préparés', async () => {
  const { spectrumFitFindings, spectrumFitWarning } = await import('../src/diagnostics.js');
  const freqs = Float32Array.from([1, 2, 4, 8]);
  const fit = (r) => ({ freqs, ratios: Float32Array.from(r), max: Math.max(...r.slice(1)), fAtMax: freqs[1 + r.slice(1).indexOf(Math.max(...r.slice(1)))], fKeep: 2 });
  // un signal sur quatre dépasse fortement : la moyenne reste sous 1,3, pas d'avertissement
  const ok = [fit([1, 1.1, 1.2, 1]), fit([1, 1.1, 1.2, 1]), fit([1, 1.1, 1.2, 1]), fit([1, 1.1, 1.5, 1])];
  assert.deepEqual(spectrumFitFindings(ok.map((X) => ({ X }))), []);
  // trois jeux : le pire signal compte
  const few = spectrumFitFindings(ok.slice(1).map((X) => ({ X })));
  assert.equal(few.length, 1);
  assert.equal(few[0].fAtMax, 4);
  // dépassement sous la bande utile (1 Hz) : ignoré ; au-dessus, moyenne des jeux au-delà de 1,3
  const bad = [fit([3, 1.5, 1.1, 1]), fit([3, 1.4, 1.1, 1]), fit([3, 1.4, 1.1, 1]), fit([3, 1.5, 1.1, 1])].map((X) => ({ X, Y: fit([1, 1, 1, 1]) }));
  const f = spectrumFitFindings(bad);
  assert.equal(f.length, 1);
  assert.equal(f[0].dir, 'X');
  assert.ok(Math.abs(f[0].max - 1.45) < 1e-6 && f[0].fAtMax === 2 && f[0].suite);
  assert.match(spectrumFitWarning('S1', f), /S1 : ce spectre ne peut pas être suivi.*X : ×1\.45 vers 2 Hz/);
  assert.equal(spectrumFitWarning('S1', []), null);
});
