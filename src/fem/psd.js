// Densité spectrale de puissance des accélérogrammes : densité cible compatible avec un spectre,
// profil et contrôle de la densité d'un signal (USNRC SRP 3.7.1 rév. 4, annexe B).

import { prng, fft, responseSpectrum, logFrequencies } from './signal.js';

// --------------------------------------------------------------------------------------------
// Contrôle de densité spectrale de puissance (USNRC SRP 3.7.1 rév. 4, annexe B ; Nie, Xu et
// Braverman, ASME PVP2015-45243). Contrôle secondaire, qui détecte un manque d'énergie sur une
// bande de fréquences que les critères sur le spectre de réponse laisseraient passer.
//  - densité cible compatible avec le spectre : procédure itérative de l'annexe B. Des signaux
//    stationnaires sont tirés de la densité courante (phases aléatoires, transformée inverse ;
//    4096 points au pas de 5 ms), modulés par une enveloppe trapézoïdale (montée 1,4 s, phase
//    forte 10,24 s, décroissance 7 s), et la densité est corrigée fréquence par fréquence par
//    (spectre cible / spectre moyen)², sur dix itérations de 10, 20… 100 signaux ;
//  - densité d'un signal : unilatérale, S₀ = 2|F|²/(2π·T_D) sur la phase forte (5 à 75 % de
//    l'intensité d'Arias, extrémités adoucies), moyennée sur ±20 % autour de chaque fréquence ;
//  - critère : au moins 70 % de la densité cible, de 0,3 Hz (ou du début de la bande utile) à la
//    borne haute du contrôle.
// Unités : g²·s (densité en g², par unité de pulsation) des deux côtés.
// --------------------------------------------------------------------------------------------

/**
 * ratio : critère (70 % de la densité cible) ; redraw : en dessous, phases des raies de la bande tirées à
 * nouveau pendant l'ajustement ; iterationsWith, attempts : itérations et tirages du générateur quand le
 * contrôle est demandé ; lowest, highest : bornes de la bande contrôlée (Hz ; 0,3 à 24 Hz comme l'annexe A,
 * au-delà la densité est trop faible pour compter) ; fitTolerance : écart admis entre le spectre moyen des
 * signaux tirés de la densité cible et le spectre cible, sans quoi la densité cible n'est pas établie
 * (spectre non physique, Nie et al.) et le contrôle n'est pas fait ; n, dt, iterations,
 * signals, seed : procédure de la densité cible (annexe B).
 */
export const PSD = { ratio: 0.7, redraw: 0.8, iterationsWith: 40, attempts: 3, halfBand: 0.2, lowest: 0.3, highest: 24, fitTolerance: 0.2, perDecade: 30, n: 4096, dt: 0.005, iterations: 10, signals: 10, seed: 4242 };

/** Enveloppe de l'annexe B (fonction B du NUREG/CR-5347) : montée 1,4 s, phase forte 10,24 s, décroissance 7 s. */
const psdEnvelope = (t) => (t < 1.4 ? t / 1.4 : t < 11.64 ? 1 : t < 18.64 ? 1 - (t - 11.64) / 7 : 0);

const psdCache = new Map();

/**
 * Densité spectrale cible compatible avec un spectre de réponse (SRP 3.7.1, annexe B).
 * @param target spectre cible (g) en fonction de la fréquence (Hz), à l'amortissement xi
 * @param key    clé de mémorisation (le calcul prend une à deux secondes)
 * @returns {{ freqs: Float64Array, values: Float64Array, at(f), fit: { min, max }, fitRatios, reliable(fLo, fHi) }}
 *          densité en g²·s ; fit, fitRatios : spectre moyen des signaux tirés de la densité (avant la
 *          dernière correction) / spectre cible ; reliable : densité cible établie sur une bande
 */
export function targetPsd(target, { fMin, fMax, xi = 0.05, key = null }) {
  if (key && psdCache.has(key)) return psdCache.get(key);
  const { n, dt } = PSD;
  const T = n * dt;
  const df = 1 / T;
  const lo = Math.max(0.1, 0.8 * fMin);
  const hi = Math.min(0.4 / dt, Math.max(fMax, 1.25 * lo));
  const freqs = logFrequencies(lo, hi, PSD.perDecade);
  const xiOf = typeof xi === 'function' ? xi : () => xi;
  const want = Float64Array.from(freqs, (f) => target(f));
  // départ : densité d'un bruit blanc filtré qui donne à peu près le spectre (facteur de pic ≈ 2,5)
  const S = Float64Array.from(freqs, (f, j) => ((want[j] / 2.5) ** 2 * 4 * xiOf(f)) / (2 * Math.PI * f) / Math.PI);
  const lf = Float64Array.from(freqs, Math.log);
  const at = (f) => {
    if (f <= freqs[0]) return S[0];
    if (f >= freqs[freqs.length - 1]) return S[S.length - 1];
    const x = Math.log(f);
    let j = 0;
    while (j < freqs.length - 2 && lf[j + 1] < x) j++;
    const w = (x - lf[j]) / (lf[j + 1] - lf[j]);
    return Math.exp((1 - w) * Math.log(S[j]) + w * Math.log(S[j + 1]));
  };
  const env = Float64Array.from({ length: n }, (_, i) => psdEnvelope(i * dt));
  const rand = prng(PSD.seed);
  const re = new Float64Array(n), im = new Float64Array(n), a = new Float64Array(n);
  const draw = () => {
    re.fill(0);
    im.fill(0);
    for (let k = 1; k < n / 2; k++) {
      const f = k * df;
      if (f < lo || f > hi) continue;
      // |F| tel que S = 2|F|²/(2πT) ; amplitude du coefficient de la transformée discrète : |F|/dt
      const amp = Math.sqrt((at(f) * 2 * Math.PI * T) / 2) / dt;
      const ph = 2 * Math.PI * rand();
      re[k] = amp * Math.cos(ph);
      im[k] = amp * Math.sin(ph);
      re[n - k] = re[k];
      im[n - k] = -im[k];
    }
    fft(re, im, true);
    for (let i = 0; i < n; i++) a[i] = (re[i] / n) * env[i];
    return a;
  };
  let fit = null;
  let fitRatios = null;
  for (let it = 1; it <= PSD.iterations; it++) {
    const M = PSD.signals * it;
    const avg = new Float64Array(freqs.length);
    for (let m = 0; m < M; m++) {
      const rs = responseSpectrum(draw(), dt, freqs, xi);
      for (let j = 0; j < freqs.length; j++) avg[j] += rs[j] / M;
    }
    let mn = Infinity, mx = 0;
    for (let j = 0; j < freqs.length; j++) {
      const r = avg[j] / want[j];
      if (r < mn) mn = r;
      if (r > mx) mx = r;
      if (it < PSD.iterations) S[j] *= 1 / (r * r);
    }
    fit = { min: mn, max: mx };
    fitRatios = Float64Array.from(avg, (v, j) => v / want[j]);
  }
  /** La densité cible reproduit-elle le spectre entre fLo et fHi (à fitTolerance près) ? */
  const reliable = (fLo, fHi) => freqs.every((f, j) => f < fLo / (1 + PSD.halfBand) || f > fHi * (1 + PSD.halfBand) || Math.abs(fitRatios[j] - 1) <= PSD.fitTolerance);
  const out = { freqs, values: S, at, fit, fitRatios, reliable };
  if (key) {
    if (psdCache.size > 16) psdCache.clear();
    psdCache.set(key, out);
  }
  return out;
}

/**
 * Rapport densité du signal (moyennée sur ±20 %) / densité cible, aux fréquences `freqs`.
 * @returns {{ ratios: Float64Array, duration }} duration : durée de phase forte T_D (s)
 */
export function psdProfile(acc, dt, psd, freqs, scale = 1) {
  let tot = 0;
  for (const x of acc) tot += x * x;
  let run = 0, i5 = 0, i75 = acc.length - 1;
  for (let i = 0; i < acc.length; i++) {
    run += acc[i] * acc[i];
    if (!i5 && run >= 0.05 * tot) i5 = i;
    if (run >= 0.75 * tot) {
      i75 = i;
      break;
    }
  }
  const N0 = i75 - i5 + 1;
  const TD = N0 * dt;
  let n = 1;
  while (n < N0) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n);
  const taper = Math.max(1, Math.round(0.05 * N0)); // extrémités adoucies (demi-cosinus sur 5 %)
  for (let i = 0; i < N0; i++) {
    const w = i < taper ? 0.5 * (1 - Math.cos((Math.PI * i) / taper)) : i >= N0 - taper ? 0.5 * (1 - Math.cos((Math.PI * (N0 - 1 - i)) / taper)) : 1;
    re[i] = acc[i5 + i] * w * scale;
  }
  fft(re, im);
  const df = 1 / (n * dt);
  // densité unilatérale à chaque raie, S₀ = 2|F|²/(2π·T_D) avec F = dt·Σ a·e^(−iωt) ; sommes cumulées
  const cum = new Float64Array(n / 2 + 1);
  for (let k = 0; k < n / 2; k++) cum[k + 1] = cum[k] + (2 * (re[k] * re[k] + im[k] * im[k]) * dt * dt) / (2 * Math.PI * TD);
  const ratios = Float64Array.from(freqs, (f) => {
    const k0 = Math.max(1, Math.ceil(((1 - PSD.halfBand) * f) / df)), k1 = Math.min(n / 2 - 1, Math.floor(((1 + PSD.halfBand) * f) / df));
    return (cum[k1 + 1] - cum[k0]) / Math.max(1, k1 - k0 + 1) / psd.at(f);
  });
  return { ratios, duration: TD };
}

/**
 * Contrôle de densité d'un accélérogramme (g) par rapport à une densité cible (targetPsd).
 * @returns {{ min, fAtMin, below, points, fLo, fHi, duration, freqs, ratios }} min : plus petit rapport
 *          densité du signal (moyennée sur ±20 %) / densité cible entre fLo et fHi ; below : part des
 *          fréquences contrôlées sous 70 % ; duration : durée de phase forte T_D (s) ; freqs, ratios : profil
 */
export function psdCheck(acc, dt, psd, fLo, fHi) {
  const freqs = logFrequencies(fLo, fHi, PSD.perDecade);
  const { ratios, duration } = psdProfile(acc, dt, psd, freqs);
  let min = Infinity, fAtMin = fLo, below = 0;
  ratios.forEach((r, j) => {
    if (r < min) (min = r), (fAtMin = freqs[j]);
    if (r < PSD.ratio) below++;
  });
  // profil gardé (simple précision) : le critère porte sur la moyenne des jeux (SRP 3.7.1, option 2)
  return { min, fAtMin, below: below / freqs.length, points: freqs.length, fLo, fHi, duration, freqs: Float32Array.from(freqs), ratios: Float32Array.from(ratios) };
}
