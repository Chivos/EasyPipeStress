// Accélérogrammes importés et exportés, caractéristiques des signaux et exigences de l'USNRC SRP 3.7.1
// (rév. 4) reprises pour le solveur temporel : contrôle jusqu'à 50 Hz, spectre moyen des jeux (option 2),
// phase forte, rapports V/A et AD/V², amortissement d'ajustement distinct de celui de la tuyauterie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeModel } from '../src/core/model.js';
import { EXAMPLES } from '../src/core/examples.js';
import { runAnalysis } from '../src/analysis.js';
import { parseRecords, recordsFromFile, recordsToText, RECORD_UNITS } from '../src/core/records.js';
import { groundMotion, recordCheck, averageCheck, SRP } from '../src/fem/motion-checks.js';
import { responseSpectrum, logFrequencies } from '../src/fem/signal.js';
import { signalPlan, planSet, importedRecords } from '../src/transient.js';
import { spectrumAt } from '../src/fem/spectral.js';

const near = (a, b, rel, msg, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${msg}: ${a} vs ${b}`);
const example = (id, edit = () => {}) => {
  const m = normalizeModel(EXAMPLES.find((e) => e.id === id).build());
  edit(m);
  return m;
};

test('fichier d’accélérogrammes : en-tête à plusieurs jeux, virgule décimale, unités, sans en-tête', () => {
  const text = ['# essai', 't;X1;Y1;X2;Y2', '0;0,1;0;0;9,80665', '0,01;0,2;0;0;0', '0,02;0,3;0;0;-9,80665'].join('\n');
  const p = parseRecords(text, { unit: 'm/s2' });
  near(p.dt, 0.01, 1e-12, 'pas');
  assert.equal(p.sets.length, 2);
  near(p.sets[1].Y[0], 1, 1e-12, 'm/s² → g');
  near(p.sets[0].X[2], 0.3 / 9.80665, 1e-12, 'X1');
  assert.equal(p.sets[0].Z, undefined);
  // sans en-tête : t, X, Y, Z
  const q = parseRecords('0 1 2 3\n0.005 1 2 3\n0.01 1 2 3\n', { unit: 'g' });
  assert.deepEqual([q.sets.length, q.sets[0].Z[1], q.points], [1, 3, 3]);
  // noms de colonnes « jeu1_X »
  assert.equal(parseRecords('t,jeu1_X,jeu2_X\n0,1,2\n0.1,1,2\n0.2,1,2').sets.length, 2);
  // erreurs explicites
  assert.throws(() => parseRecords('0 1\n0.01 1\n0.03 1\n0.04 1'), /Pas de temps non constant/);
  assert.throws(() => parseRecords('t;A;B\n0;1;2\n1;1;2\n2;1;2'), /Colonne « A »/);
  assert.throws(() => parseRecords('t;X1;Y\n0;1;2\n1;1;2\n2;1;2'), /numéroter/);
  assert.throws(() => parseRecords('0 1', { unit: 'g' }), /trois instants/);
  assert.equal(Object.keys(RECORD_UNITS).length, 4);
});

test('export puis import : mêmes jeux (format ré-importable), arrondi à 6 chiffres', () => {
  const dt = 0.005;
  const sig = (f, ph) => ({ a: Float64Array.from({ length: 801 }, (_, i) => 0.3 * Math.sin(2 * Math.PI * f * i * dt + ph)), dt });
  const sets = [{ X: sig(2, 0), Y: sig(3, 1), Z: sig(5, 2) }, { X: sig(4, 0.5), Y: sig(6, 1.5) }];
  const text = recordsToText(sets, 'titre\nseconde ligne');
  assert.ok(text.startsWith('# titre\n# seconde ligne\n# unité : g'));
  const back = recordsFromFile(parseRecords(text, { unit: 'g' }), 'export.csv');
  assert.equal(back.length, 2);
  assert.equal(back[1].name, 'export.csv — jeu 2');
  assert.equal(back[1].Z, undefined);
  near(back[0].dt, dt, 1e-9, 'pas');
  for (const [k, s] of sets.entries()) for (const d of ['X', 'Y', 'Z']) if (s[d]) s[d].a.forEach((v, i) => assert.ok(Math.abs(back[k][d][i] - v) < 1e-6, `${k}${d}${i}`));
});

test('caractéristiques d’un signal : vitesse et déplacement maximaux, phase forte (Arias 5–75 %)', () => {
  // sinusoïde de 2 Hz, 0,2 g, 10 s, démarrage en cosinus (vitesse et déplacement sans dérive)
  const dt = 0.002, f = 2, w = 2 * Math.PI * f, A = 0.2;
  const a = Float64Array.from({ length: 5001 }, (_, i) => A * Math.cos(w * i * dt));
  const m = groundMotion(a, dt);
  near(m.pga, A, 1e-12, 'PGA');
  near(m.pgv, (A * 9.80665) / w, 1e-3, 'PGV = A·g/ω');
  near(m.pgd, (2 * A * 9.80665) / w ** 2, 2e-3, 'PGD = 2·A·g/ω² (déplacement de 0 à 2A·g/ω²)');
  near(m.va, 9.80665 / w, 1e-3, 'V/A');
  // intensité d'Arias uniforme : de 5 à 75 %, soit 70 % de la durée
  near(m.strong, 0.7 * 10, 2e-3, 'phase forte');
  near(m.nyquist, 250, 1e-12, 'Nyquist');
  near(m.duration, 10, 1e-12, 'durée');
});

test('contrôle d’un accélérogramme donné et spectre moyen de plusieurs jeux', () => {
  // signal de bruit filtré : contrôle sur la grille 0,5–50 Hz (100 points par décade)
  const dt = 0.005, n = 4001;
  let x = 12345;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
  const signal = () => Float64Array.from({ length: n }, (_, i) => 0.1 * rnd() * Math.sin((Math.PI * i) / (n - 1)));
  const sigs = [signal(), signal(), signal(), signal()];
  const target = () => 0.2;
  const checks = sigs.map((a) => recordCheck(a, dt, { target, fMin: 0.5, fMax: 50, xi: 0.05 }).check);
  for (const c of checks) {
    assert.equal(c.freqs.length, logFrequencies(0.5, 50, 100).length);
    assert.equal(c.ext, undefined); // grille déjà jusqu'à 50 Hz
    const rs = responseSpectrum(sigs[0], dt, [c.freqs[50]], 0.05)[0];
    if (c === checks[0]) near(c.ratios[50], rs / 0.2, 1e-5, 'rapport au spectre cible');
    assert.ok(c.min <= c.mean && c.mean <= c.max + 1e-9);
  }
  // moyenne : fréquence par fréquence
  const avg = averageCheck(checks);
  const mean0 = checks.reduce((s, c) => s + c.ratios[0], 0) / 4;
  assert.ok(avg.min <= mean0 + 1e-6 && avg.sets === 4);
  near(avg.max, Math.max(...checks[0].ratios.map((_, j) => checks.reduce((s, c) => s + c.ratios[j], 0) / 4)), 1e-6, 'maximum du spectre moyen');
  // grille courte (signal ajusté jusqu'à 33 Hz) : prolongée au même pas jusqu'à 50 Hz
  const short = recordCheck(sigs[0], dt, { target, fMin: 0.5, fMax: 33, xi: 0.05 }).check;
  assert.ok(short.ext && short.ext.freqs[short.ext.freqs.length - 1] <= SRP.fTop * (1 + 1e-6) && short.ext.freqs[short.ext.freqs.length - 1] > 49);
  assert.equal(short.points, short.freqs.length + short.ext.freqs.length);
});

test('amortissement des spectres saisis : signaux ajustés à 5 %, tuyauterie calculée à 2 %', () => {
  const m = example('dn150', (mm) => (mm.settings.solver = 'transient'));
  const lc = m.loadCases.find((c) => c.type === 'seismic');
  const plain = signalPlan(lc, { vertical: 'Z', settings: m.settings });
  assert.equal(plain.fit, null);
  const lc2 = { ...structuredClone(lc), damping: 2, fitDamping: 5 };
  const plan = signalPlan(lc2, { vertical: 'Z', settings: m.settings, count: 1 });
  assert.equal(plan.fit, 5);
  assert.notEqual(plan.key, signalPlan({ ...lc2, fitDamping: '' }, { vertical: 'Z', settings: m.settings, count: 1 }).key);
  const set = planSet(plan, 0);
  // le spectre du signal à 5 % est celui du contrôle (et non le spectre à 2 %)
  const sp = lc.spectra.X ?? lc.spectra[Object.keys(lc.spectra)[0]];
  const c = set.X.check;
  const j = c.freqs.findIndex((f) => f > 5);
  const at5 = responseSpectrum(set.X.a, set.X.dt, [c.freqs[j]], 0.05)[0] / (sp.factor * spectrumAt(sp.points, c.freqs[j], lc.interp));
  near(c.ratios[j], at5, 1e-4, 'rapport à 5 %');
  assert.ok(c.min >= 0.9 - 1e-6);
});

test('accélérogrammes importés : signaux générés exportés puis réimportés, même calcul', () => {
  const m = example('dn150', (mm) => Object.assign(mm.settings, { solver: 'transient', accelerograms: 4 }));
  const lc = m.loadCases.find((c) => c.type === 'seismic');
  const plan = signalPlan(lc, { vertical: 'Z', settings: m.settings });
  const sets = Array.from({ length: plan.count }, (_, s) => planSet(plan, s));
  const records = recordsFromFile(parseRecords(recordsToText(sets), { unit: 'g' }), 'jeux.csv');
  const mi = structuredClone(m);
  const li = mi.loadCases.find((c) => c.type === 'seismic');
  Object.assign(li, { signals: 'imported', records });
  assert.equal(importedRecords(li).length, 4);
  const ip = signalPlan(li, { vertical: 'Z', settings: mi.settings });
  assert.equal(ip.source, 'imported');
  assert.equal(ip.count, 4);
  near(ip.duration, 20 + 3, 1e-6, 'durée : signal + 3 s de sol immobile');
  assert.equal(ip.dtGen <= plan.dtGen * 1.001, true);
  const a = runAnalysis(m), b = runAnalysis(mi);
  const ca = a.cases.find((c) => c.id === 'S1-C'), cb = b.cases.find((c) => c.id === 'S1-C');
  assert.equal(cb.info.source, 'imported');
  assert.deepEqual(cb.info.names, ['jeux.csv — jeu 1', 'jeux.csv — jeu 2', 'jeux.csv — jeu 3', 'jeux.csv — jeu 4']);
  // mêmes contrôles de compatibilité (signaux arrondis à 6 chiffres)
  for (const d of ['X', 'Y', 'Z']) {
    const va = ca.info.directions[d], vb = cb.info.directions[d];
    near(vb.ratioMin, va.ratioMin, 1e-3, `${d} minimum`);
    near(vb.average.max, va.average.max, 1e-3, `${d} spectre moyen`);
    near(vb.strongMin, va.strongMin, 1e-3, `${d} phase forte`);
    assert.ok(vb.strongMin >= SRP.minStrong && vb.totalMin >= SRP.minDuration - 1e-6 && vb.nyquistMin >= SRP.minNyquist, JSON.stringify([vb.strongMin, vb.totalMin, vb.nyquistMin]));
  }
  // efforts : mêmes à quelques millièmes près (3 s d'oscillations libres en plus, interpolation)
  const big = Math.max(...ca.elemForces.map(Math.abs));
  ca.elemForces.forEach((v, k) => near(cb.elemForces[k], v, 0.01, `effort ${k}`, 0.005 * big));
  // jeux importés sans spectre dans une direction : non contrôlée, signalée
  const mz = structuredClone(mi);
  const lz = mz.loadCases.find((c) => c.type === 'seismic');
  lz.spectra.Z = { factor: 0, points: [] };
  const rz = runAnalysis(mz);
  assert.equal(rz.cases.find((c) => c.id === 'S1-C').info.directions.Z.checked, false);
  assert.ok(rz.warnings.some((w) => /non contrôlés en Z/.test(w)));
});

test('un seul jeu importé : calcul déconseillé, densité contrôlée sur ce seul signal', () => {
  const m = example('dn150', (mm) => Object.assign(mm.settings, { solver: 'transient', accelerograms: 3 }));
  const lc = m.loadCases.find((c) => c.type === 'seismic');
  const plan = signalPlan(lc, { vertical: 'Z', settings: m.settings });
  Object.assign(lc, { signals: 'imported', records: recordsFromFile(parseRecords(recordsToText([planSet(plan, 0)]), { unit: 'g' }), 'un.csv') });
  const r = runAnalysis(m);
  const c = r.cases.find((x) => x.info?.method === 'timeHistory');
  assert.equal(c.info.accelerograms, 1);
  // la densité est jugée sur l'unique signal (moyenne = ce signal)
  for (const d of ['X', 'Y', 'Z']) {
    const v = c.info.directions[d];
    assert.equal(v.psdSets, 1);
    near(v.psdMean, v.psdMin, 1e-6, `${d} densité : moyenne = signal`);
  }
  const w = r.warnings.find((x) => /Un seul jeu d’accélérogrammes : calcul déconseillé/.test(x));
  assert.ok(w, r.warnings.join('\n'));
  assert.match(w, /densité n’est alors contrôlée que sur ce seul signal/);
  assert.match(w, /SRP 3\.7\.1 \(option 1\)/);
});

test('accélérogrammes importés trop courts et trop grossiers : avertissements du SRP 3.7.1', () => {
  const m = example('dn150', (mm) => (mm.settings.solver = 'transient'));
  const lc = m.loadCases.find((c) => c.type === 'seismic');
  // 8 s au pas de 20 ms (Nyquist 25 Hz), phase forte courte : sinus amorti
  const dt = 0.02;
  const a = (f) => Array.from({ length: 401 }, (_, i) => 0.3 * Math.sin(2 * Math.PI * f * i * dt) * Math.exp(-0.6 * i * dt));
  Object.assign(lc, { signals: 'imported', records: [{ name: 'court', dt, X: a(2), Y: a(3), Z: a(5) }] });
  const r = runAnalysis(m);
  const w = r.warnings.join('\n');
  assert.match(w, /phase forte des accélérogrammes/);
  assert.match(w, /durée totale des accélérogrammes inférieure aux 20 s/);
  assert.match(w, /fréquence de Nyquist sous 50 Hz/);
  assert.match(w, /passe sous le spectre demandé/);
  assert.match(w, /1 jeu/); // nombre de jeux sous le minimum
});

test('accélérogrammes importés : un jeu sans une des directions (spectre donné) se calcule', () => {
  const m = example('dn150', (mm) => (mm.settings.solver = 'transient'));
  const lc = m.loadCases.find((c) => c.type === 'seismic');
  const dt = 0.005;
  const a = (f, k) => Array.from({ length: 4001 }, (_, i) => 0.2 * Math.sin(2 * Math.PI * f * i * dt + k) * Math.sin((Math.PI * i) / 4000));
  // le second jeu n'a pas de composante Y : la moyenne des rapports en Y ne porte que sur le premier
  Object.assign(lc, { signals: 'imported', records: [{ name: 'complet', dt, X: a(3, 0), Y: a(4, 1), Z: a(6, 2) }, { name: 'sans Y', dt, X: a(3.5, 3), Z: a(5, 4) }] });
  const r = runAnalysis(m);
  const c = r.cases.find((x) => x.info?.method === 'timeHistory');
  const { X, Y } = c.info.directions;
  assert.ok(Y.checked && X.checked);
  assert.ok(Number.isFinite(Y.ratioMean) && Number.isFinite(X.ratioMean));
  assert.ok(c.elemForces.every(Number.isFinite));
});
