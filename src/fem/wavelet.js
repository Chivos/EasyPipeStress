// Ajustement d'un accélérogramme à un spectre de réponse par ondelettes, dans le domaine temporel.
//
// Méthode de Lilhanand et Tseng (1988), reprise par Abrahamson (1992, programme RSPMATCH) puis par
// Hancock et al. (2006) et Al Atik et Abrahamson (2010, ondelette « cosinus amortie corrigée »).
// À chaque itération :
//  - pour chaque fréquence ajustée j, l'oscillateur atteint sa réponse maximale R_j (pseudo-
//    accélération signée ω²u) à l'instant t_j ; l'écart est δR_j = Q_j·signe(R_j) − R_j, où Q_j est
//    |R_j| ramené dans la bande admise [1,04 ; 1,2] fois la cible (δR_j = 0 dans la bande) ;
//  - une ondelette f_j est placée de sorte que la réponse de l'oscillateur j y soit maximale en t_j :
//      f_j(t) = cos(ω′_j·τ)·exp(−(τ/γ_j)²),  τ = t − t_j + Δt_j,
//      ω′_j = ω_j·√(1−ξ²),  γ_j = 1,178·f_j^(−0,93) s (Al Atik et Abrahamson 2010) ;
//    le retard Δt_j de la réponse sur le centre de l'ondelette est calculé numériquement
//    (waveletLag) plutôt que par la formule approchée de ces auteurs, qui le sous-estime ;
//  - la réponse de l'oscillateur i en t_i à l'ondelette j forme la matrice C ; les amplitudes b
//    résolvent C·b ≈ δR par moindres carrés régularisés (Tikhonov), et le signal devient
//    a + Σ b_j·f_j, puis est écrêté à l'accélération maximale admise ;
//  - les ondelettes apportent un peu de vitesse et de déplacement résiduels : la correction de
//    ligne de base est refaite après l'ajustement (accelerogram.js, étape rescale).
// Les ondelettes étant brèves et placées aux instants des maxima, le signal garde sa phase forte,
// son caractère non stationnaire et l'essentiel de son contenu en fréquence ; seule l'enveloppe de
// son spectre est resserrée sur la cible. Les itérations s'arrêtent quand chaque rapport ajusté est
// dans la tolérance, ou quand l'écart ne diminue plus ; le meilleur signal rencontré est gardé.

import { exactStep, logFrequencies } from './signal.js';

/**
 * Réglages de l'ajustement par ondelettes (choix EasyPipeStress, d'après Al Atik et Abrahamson 2010) :
 *  - perDecade : fréquences ajustées par décade (le contrôle, lui, porte sur 100 par décade) ;
 *  - aim, upper : bande admise, en fraction de la cible. Sous aim (un peu au-dessus de 1 : entre deux
 *    fréquences ajustées, le spectre ne doit pas repasser sous la cible), la réponse est remontée à
 *    aim ; au-dessus de upper, elle est ramenée à upper ; entre les deux, elle n'est pas touchée.
 *    Ramener tout le spectre sur une seule valeur retirerait de l'énergie sans nécessité, et creusait
 *    la densité spectrale là où le signal dépassait un peu la cible (ligne BM3, vers 0,4 Hz) ;
 *  - tolerance : écart relatif admis hors de la bande, à chaque fréquence ajustée ;
 *  - iterations : itérations au plus ;
 *  - width : demi-largeur de l'ondelette prise en compte, en multiples de γ (exp(−16) au-delà) ;
 *  - ridge : régularisation de Tikhonov, en fraction du carré moyen de la diagonale de C (avec 50
 *    fréquences par décade, les ondelettes voisines sont presque identiques et C est mal conditionnée).
 */
export const WAVELET = { perDecade: 50, aim: 1.04, upper: 1.2, tolerance: 0.03, iterations: 20, width: 4, ridge: 0.02 };

/**
 * Réponse maximale de chaque oscillateur : pseudo-accélération signée ω²u au maximum de |u|, et
 * instant de ce maximum (indice du pas). Même intégration exacte que responseSpectrum.
 */
export function oscillatorPeaks(acc, dt, freqs, xiOf) {
  const n = acc.length;
  const value = new Float64Array(freqs.length);
  const index = new Int32Array(freqs.length);
  for (let j = 0; j < freqs.length; j++) {
    const w = 2 * Math.PI * freqs[j];
    const { A, B, C, D, A1, B1, C1, D1 } = exactStep(w, xiOf(freqs[j]), dt);
    let u = 0, v = 0, umax = 0, at = 0, sign = 1;
    for (let i = 0; i < n - 1; i++) {
      const p0 = -acc[i], p1 = -acc[i + 1];
      const un = A * u + B * v + C * p0 + D * p1;
      v = A1 * u + B1 * v + C1 * p0 + D1 * p1;
      u = un;
      const a = u < 0 ? -u : u;
      if (a > umax) (umax = a), (at = i + 1), (sign = u < 0 ? -1 : 1);
    }
    value[j] = sign * w * w * umax;
    index[j] = at;
  }
  return { value, index };
}

/**
 * Retard de la réponse maximale de l'oscillateur (f, ξ) sur le centre de son ondelette : la réponse
 * à un paquet d'ondes résonant croît pendant plusieurs cycles et culmine après le centre. L'ondelette
 * est centrée de ce retard avant l'instant visé, pour que la réponse qu'elle ajoute y soit maximale.
 */
function waveletLag(f, xi, dt) {
  const w = 2 * Math.PI * f, wd = w * Math.sqrt(1 - xi * xi);
  const gamma = 1.178 * f ** -0.93;
  const half = WAVELET.width * gamma;
  const n0 = Math.ceil(half / dt);
  const n = 2 * n0 + Math.ceil(2 / (xi * w * dt)) + 1; // ondelette, puis deux constantes de temps de décroissance
  const { A, B, C, D, A1, B1, C1, D1 } = exactStep(w, xi, dt);
  const p = (i) => {
    const tau = (i - n0) * dt;
    return Math.abs(tau) > half ? 0 : -Math.cos(wd * tau) * Math.exp(-((tau / gamma) ** 2));
  };
  let u = 0, v = 0, umax = 0, at = n0;
  for (let i = 0; i < n - 1; i++) {
    const un = A * u + B * v + C * p(i) + D * p(i + 1);
    v = A1 * u + B1 * v + C1 * p(i) + D1 * p(i + 1);
    u = un;
    if (Math.abs(u) > umax) (umax = Math.abs(u)), (at = i + 1);
  }
  return (at - n0) * dt;
}

/** Ondelette j : forme et étendue (indices), centrée pour que la réponse de l'oscillateur culmine au pas `peak`. */
function waveletOf(f, xi, peak, dt, n, lag) {
  const wd = 2 * Math.PI * f * Math.sqrt(1 - xi * xi);
  const gamma = 1.178 * f ** -0.93;
  const tc = peak * dt - lag; // centre de l'ondelette
  const half = WAVELET.width * gamma;
  const s0 = Math.max(0, Math.floor((tc - half) / dt)), s1 = Math.min(n - 1, Math.ceil((tc + half) / dt));
  const shape = new Float64Array(Math.max(0, s1 - s0 + 1));
  for (let i = s0; i <= s1; i++) {
    const tau = i * dt - tc;
    shape[i - s0] = Math.cos(wd * tau) * Math.exp(-((tau / gamma) ** 2));
  }
  return { s0, s1, shape };
}

/**
 * Matrice C : C[i][j] = pseudo-accélération ω_i²·u_i de l'oscillateur i, à l'instant de son maximum
 * t_i, sous l'ondelette j seule (oscillateur au repos au début de l'ondelette).
 */
function responseMatrix(waves, peaks, freqs, xiOf, steps, dt) {
  const N = freqs.length;
  const C = Array.from({ length: N }, () => new Float64Array(N));
  for (let j = 0; j < N; j++) {
    const { s0, s1, shape } = waves[j];
    for (let i = 0; i < N; i++) {
      const ti = peaks.index[i];
      if (ti <= s0) continue;
      const w = 2 * Math.PI * freqs[i];
      const { A, B, C: Cc, D, A1, B1, C1, D1 } = steps[i];
      const end = Math.min(ti, s1);
      let u = 0, v = 0;
      for (let k = s0; k < end; k++) {
        const p0 = -shape[k - s0], p1 = -shape[k + 1 - s0];
        const un = A * u + B * v + Cc * p0 + D * p1;
        v = A1 * u + B1 * v + C1 * p0 + D1 * p1;
        u = un;
      }
      if (ti > end) {
        const fr = exactStep(w, xiOf(freqs[i]), (ti - end) * dt); // oscillations libres jusqu'à t_i
        u = fr.A * u + fr.B * v;
      }
      C[i][j] = w * w * u;
    }
  }
  return C;
}

/** Résolution de C·b = r (élimination de Gauss à pivot partiel) ; null si la matrice est singulière. */
export function solveDense(C, r) {
  const N = r.length;
  const M = C.map((row) => Float64Array.from(row));
  const b = Float64Array.from(r);
  for (let k = 0; k < N; k++) {
    let p = k;
    for (let i = k + 1; i < N; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
    if (!(Math.abs(M[p][k]) > 1e-300)) return null;
    if (p !== k) {
      [M[p], M[k]] = [M[k], M[p]];
      [b[p], b[k]] = [b[k], b[p]];
    }
    for (let i = k + 1; i < N; i++) {
      const m = M[i][k] / M[k][k];
      if (m === 0) continue;
      for (let c = k; c < N; c++) M[i][c] -= m * M[k][c];
      b[i] -= m * b[k];
    }
  }
  for (let k = N - 1; k >= 0; k--) {
    let s = b[k];
    for (let c = k + 1; c < N; c++) s -= M[k][c] * b[c];
    b[k] = s / M[k][k];
  }
  return b;
}

/** Résout min |C·b − r|² + λ·m·|b|², m étant la moyenne des carrés de la diagonale de C. */
export function solveRidge(C, r, lambda) {
  const N = r.length;
  let m = 0;
  for (let i = 0; i < N; i++) m += C[i][i] * C[i][i] / N;
  const M = Array.from({ length: N }, () => new Float64Array(N));
  const y = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      let s = 0;
      for (let k = 0; k < N; k++) s += C[k][i] * C[k][j];
      M[i][j] = s;
    }
    M[i][i] += lambda * m;
    let s = 0;
    for (let k = 0; k < N; k++) s += C[k][i] * r[k];
    y[i] = s;
  }
  return solveDense(M, y);
}

/**
 * Ajuste un accélérogramme au spectre cible par ondelettes, en place.
 * @param acc    accélérogramme (g), modifié
 * @param dt     pas de temps (s)
 * @param target fonction f (Hz) → accélération spectrale cible (g)
 * @param fLo, fHi bande ajustée (Hz) : de la bande utile à la borne haute du contrôle
 * @param xi     amortissement (nombre, ou fonction de la fréquence)
 * @param limit  accélération maximale admise (g) : le signal est écrêté à chaque itération
 * @returns {{ iterations, misfit, start }} misfit : plus grand écart à la bande admise aux fréquences
 *          ajustées (rapporté au bas de la bande), au départ (start) et à la fin ; iterations : itérations faites
 */
export function matchWavelets(acc, dt, target, { fLo, fHi, xi = 0.05, limit = Infinity }) {
  const xiOf = typeof xi === 'function' ? xi : () => xi;
  const freqs = logFrequencies(fLo, fHi, WAVELET.perDecade);
  const N = freqs.length;
  const lo = Float64Array.from(freqs, (f) => WAVELET.aim * target(f));
  const hi = Float64Array.from(freqs, (f) => WAVELET.upper * target(f));
  // réponse voulue : ramenée dans la bande admise [lo, hi], inchangée si elle y est déjà
  const want = (R, j) => Math.min(hi[j], Math.max(lo[j], Math.abs(R)));
  const steps = Array.from(freqs, (f) => exactStep(2 * Math.PI * f, xiOf(f), dt));
  const lags = Array.from(freqs, (f) => waveletLag(f, xiOf(f), dt));
  const misfitOf = (pk) => {
    let m = 0;
    for (let j = 0; j < N; j++) m = Math.max(m, Math.abs(want(pk.value[j], j) - Math.abs(pk.value[j])) / lo[j]);
    return m;
  };
  let peaks = oscillatorPeaks(acc, dt, freqs, xiOf);
  const start = misfitOf(peaks);
  let best = { misfit: start, a: Float64Array.from(acc), it: 0 };
  let worse = 0;
  for (let it = 1; it <= WAVELET.iterations && best.misfit > WAVELET.tolerance; it++) {
    const waves = Array.from(freqs, (f, j) => waveletOf(f, xiOf(f), peaks.index[j], dt, acc.length, lags[j]));
    const C = responseMatrix(waves, peaks, freqs, xiOf, steps, dt);
    const dR = Float64Array.from(peaks.value, (R, j) => (R < 0 ? -1 : 1) * want(R, j) - R);
    // moindres carrés régularisés (Tikhonov) : deux fréquences voisines ont des ondelettes et des
    // instants de maximum presque identiques, et C est alors mal conditionnée
    const b = solveRidge(C, dR, WAVELET.ridge);
    if (!b) break;
    for (let j = 0; j < N; j++) {
      const { s0, shape } = waves[j];
      for (let k = 0; k < shape.length; k++) acc[s0 + k] += b[j] * shape[k];
    }
    // accélération maximale bornée (écrêtage) : l'itération suivante corrige ce que l'écrêtage retire
    for (let i = 0; i < acc.length; i++) acc[i] = Math.max(-limit, Math.min(limit, acc[i]));
    peaks = oscillatorPeaks(acc, dt, freqs, xiOf);
    const misfit = misfitOf(peaks);
    if (misfit < best.misfit) {
      best = { misfit, a: Float64Array.from(acc), it };
      worse = 0;
    } else if (++worse >= 3) break; // l'écart ne diminue plus : arrêt, meilleur signal gardé
  }
  acc.set(best.a);
  return { iterations: best.it, misfit: best.misfit, start, frequencies: N };
}
