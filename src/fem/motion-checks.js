// Contrôles des accélérogrammes, générés ou importés, par rapport aux spectres : critères de
// compatibilité (MATCH), exigences de l'USNRC SRP 3.7.1 rév. 4 (SRP), prolongement du contrôle
// jusqu'à 50 Hz, caractéristiques des signaux, contrôle d'un signal importé, spectre moyen des jeux.

import { responseSpectrum, logFrequencies } from './signal.js';
import { psdCheck } from './psd.js';

/**
 * Critères de compatibilité avec le spectre cible, contrôlés sur `perDecade` fréquences par décade
 * (SRP 3.7.1 rév. 4 ; provenance de chaque seuil : docs/THEORIE.md § 8.1.2).
 *  - minRatio : rapport minimal spectre du signal / cible, à toute fréquence ;
 *  - window : sur `window` fréquences consécutives (±12 % en fréquence), une au moins atteint la
 *    cible — au plus 9 fréquences de suite sous elle ;
 *  - meanRatio : moyenne minimale des rapports sur la bande utile (choix EasyPipeStress) ;
 *  - maxRatio : dépassement admis sur la bande utile ;
 *  - maxCorrelation : corrélation maximale entre les composantes d'un jeu.
 */
export const MATCH = { minRatio: 0.9, meanRatio: 1.0, perDecade: 100, window: 10, maxRatio: 1.3, maxCorrelation: 0.16 };

// --------------------------------------------------------------------------------------------
// Exigences de l'USNRC SRP 3.7.1 rév. 4 (§ II.1.B, option 1 approche 2, et option 2) reprises ici :
//  (a) fréquence de Nyquist d'au moins 50 Hz, durée totale d'au moins 20 s ;
//  (b) spectre calculé sur 100 fréquences par décade de 0,1 Hz à 50 Hz ;
//  (c) jamais plus de 10 % sous la cible, au plus 9 fréquences de suite sous elle ;
//  (d) au plus 30 % au-dessus dans la bande d'intérêt, et pas de manque d'énergie (densité) ;
//  phase forte (5 à 75 % de l'intensité d'Arias) de 6 s au moins ; rapports V/A et AD/V² à comparer
//  aux valeurs caractéristiques des séismes de contrôle (RG 1.208, annexe D) ; pas de dérive de la
//  ligne de base. Avec plusieurs jeux (option 2), (c) et (d) peuvent porter sur le spectre moyen.
// --------------------------------------------------------------------------------------------
export const SRP = { fTop: 50, minNyquist: 50, minDuration: 20, minStrong: 6 };

/** Fréquences prolongeant une grille géométrique (même pas) au-delà de sa dernière fréquence, jusqu'à 50 Hz. */
export function extensionGrid(grid) {
  const n = grid.length;
  if (n < 2) return new Float64Array(0);
  const r = grid[n - 1] / grid[n - 2];
  const out = [];
  for (let f = grid[n - 1] * r; f <= SRP.fTop * (1 + 1e-9); f *= r) out.push(f);
  return Float64Array.from(out);
}

/**
 * Minimum du spectre prolongé jusqu'à 50 Hz (SRP 3.7.1 (b), (c)). Au-delà de la coupure, la
 * tuyauterie répond de façon quasi statique : le rapport n'y entre que dans le minimum et dans la
 * plus longue suite de fréquences sous la cible, pas dans le dépassement. check.min, run, below et
 * points sont mis à jour ; check.ext = { freqs, ratios, min }.
 */
export function extendCheck(check, a, dt, target, xi) {
  const freqs = extensionGrid(check.freqs);
  if (!freqs.length) return check;
  const got = responseSpectrum(a, dt, freqs, xi);
  const ratios = Float32Array.from(got, (g, j) => g / target(freqs[j]));
  let min = Infinity;
  for (const r of ratios) min = Math.min(min, r);
  check.ext = { freqs: Float32Array.from(freqs), ratios, min };
  check.min = Math.min(check.min, min);
  // plus longue suite sous la cible, sur la grille complète
  let run = 0, cur = 0, below = 0;
  for (const r of [...check.ratios, ...ratios]) {
    cur = r < 1 - 1e-6 ? cur + 1 : 0;
    if (cur) below++;
    if (cur > run) run = cur;
  }
  check.run = run;
  check.below = below;
  check.points = check.ratios.length + ratios.length;
  check.fTop = freqs[freqs.length - 1];
  return check;
}

/**
 * Caractéristiques d'un accélérogramme (g) : accélération, vitesse et déplacement maximaux (PGA en g,
 * PGV en m/s, PGD en m, intégration par trapèzes), rapports V/A (m/s par g) et AD/V² (sans unité),
 * phase forte de 5 à 75 % de l'intensité d'Arias (début, fin, durée, s), déplacement et vitesse en fin
 * de signal (dérive de la ligne de base), durée totale et fréquence de Nyquist.
 */
export function groundMotion(a, dt) {
  const g = 9.80665;
  let v = 0, d = 0, pga = 0, pgv = 0, pgd = 0, ia = 0;
  const n = a.length;
  const cum = new Float64Array(n);
  for (let i = 0; i < n; i++) pga = Math.max(pga, Math.abs(a[i]));
  for (let i = 1; i < n; i++) {
    const vn = v + 0.5 * dt * g * (a[i - 1] + a[i]);
    d += 0.5 * dt * (v + vn);
    v = vn;
    if (Math.abs(v) > pgv) pgv = Math.abs(v);
    if (Math.abs(d) > pgd) pgd = Math.abs(d);
    ia += 0.5 * dt * (a[i - 1] * a[i - 1] + a[i] * a[i]);
    cum[i] = ia;
  }
  const at = (p) => {
    const x = p * ia;
    let i = 1;
    while (i < n - 1 && cum[i] < x) i++;
    return (i - 1 + (cum[i] > cum[i - 1] ? (x - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0)) * dt;
  };
  const t5 = ia > 0 ? at(0.05) : 0, t75 = ia > 0 ? at(0.75) : 0;
  return { pga, pgv, pgd, va: pga > 0 ? pgv / pga : 0, adv2: pgv > 0 ? (pga * g * pgd) / (pgv * pgv) : 0, t5, t75, strong: t75 - t5, dEnd: d, vEnd: v, duration: (n - 1) * dt, nyquist: 1 / (2 * dt) };
}

/**
 * Contrôle d'un accélérogramme donné (importé) par rapport au spectre cible, sur la même grille que
 * les signaux générés : 100 fréquences par décade de fMin à fMax, prolongée jusqu'à 50 Hz.
 * @param a      accélération (g) ; dt pas de temps (s)
 * @param target fonction f (Hz) → accélération spectrale cible (g) ; xi amortissement (nombre ou fonction)
 * @param fKeep  début de la bande utile ; psd contrôle de densité { target, fLo, fHi } ou null
 * @returns même forme que generateAccelerogram : { a, dt, duration, pga, check, motion }
 */
export function recordCheck(a, dt, { target, fMin, fMax, fKeep = fMin, xi = 0.05, psd = null }) {
  const ctrl = logFrequencies(fMin, fMax, MATCH.perDecade);
  const got = responseSpectrum(a, dt, ctrl, xi);
  const ratios = Float32Array.from(got, (g, j) => g / target(ctrl[j]));
  const nc = ctrl.length;
  let jKeep = 0;
  while (jKeep < nc - 2 && ctrl[jKeep] < fKeep * (1 - 1e-9)) jKeep++;
  let min = Infinity, max = 0, mean = 0, jMax = jKeep, maxAll = 0, jAll = 0;
  for (let j = 0; j < nc; j++) {
    const r = ratios[j];
    min = Math.min(min, r);
    if (r > maxAll) (maxAll = r), (jAll = j);
    if (j < jKeep) continue;
    mean += r / (nc - jKeep);
    if (r > max) (max = r), (jMax = j);
  }
  const check = { min, max, mean, fAtMax: ctrl[jMax], maxAll, fAtMaxAll: ctrl[jAll], below: 0, run: 0, points: nc, fMin, fMax, fKeep: ctrl[jKeep], iterations: 0, attempts: 0, freqs: Float32Array.from(ctrl), ratios };
  extendCheck(check, a, dt, target, xi);
  if (!check.ext) {
    let run = 0, cur = 0;
    for (const r of ratios) {
      cur = r < 1 - 1e-6 ? cur + 1 : 0;
      if (cur) check.below++;
      run = Math.max(run, cur);
    }
    check.run = run;
  }
  if (psd) check.psd = psdCheck(a, dt, psd.target, psd.fLo, psd.fHi);
  let pga = 0;
  for (const x of a) pga = Math.max(pga, Math.abs(x));
  return { a, dt, duration: (a.length - 1) * dt, pga, check, motion: groundMotion(a, dt) };
}

/**
 * Spectre moyen d'un jeu de signaux d'une direction (SRP 3.7.1, option 2 : avec plusieurs jeux, les
 * critères (c) et (d) peuvent porter sur la moyenne) : rapports moyens fréquence par fréquence.
 * @param checks contrôles des signaux (même grille) ; from début du dépassement compté (bande utile)
 * @returns {{ min, run, max, fAtMax, mean, ext }} ou null si les grilles diffèrent
 */
export function averageCheck(checks, from = 0) {
  const list = checks.filter((c) => c?.ratios);
  if (!list.length) return null;
  const n = list[0].ratios.length, ne = list[0].ext?.ratios.length ?? 0;
  if (list.some((c) => c.ratios.length !== n || (c.ext?.ratios.length ?? 0) !== ne)) return null;
  const avg = new Float64Array(n + ne);
  for (const c of list) {
    for (let j = 0; j < n; j++) avg[j] += c.ratios[j] / list.length;
    for (let j = 0; j < ne; j++) avg[n + j] += c.ext.ratios[j] / list.length;
  }
  const freqs = [...list[0].freqs, ...(list[0].ext?.freqs ?? [])];
  let min = Infinity, run = 0, cur = 0, max = 0, fAtMax = null, mean = 0, nm = 0;
  for (let j = 0; j < avg.length; j++) {
    min = Math.min(min, avg[j]);
    cur = avg[j] < 1 - 1e-6 ? cur + 1 : 0;
    run = Math.max(run, cur);
    // dépassement et moyenne : bande utile, jusqu'à la coupure (pas dans le prolongement à 50 Hz)
    if (j < n && freqs[j] >= from * (1 - 1e-6)) {
      mean += avg[j];
      nm++;
      if (avg[j] > max) (max = avg[j]), (fAtMax = freqs[j]);
    }
  }
  return { min, run, max, fAtMax, mean: nm ? mean / nm : null, sets: list.length };
}
