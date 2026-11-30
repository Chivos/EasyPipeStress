// Accélérogrammes artificiels compatibles avec un spectre de réponse, pour l'analyse
// sismique temporelle (solveur temporel, fem/transient.js).
//
// Méthode (Gasparini & Vanmarcke, SIMQKE, 1976 ; pratique de l'USNRC SRP 3.7.1 et de
// l'ASCE 4-16 § 2.6) :
//  - signal stationnaire somme de sinusoïdes à phases aléatoires, construit par transformée
//    de Fourier inverse, puis modulé par une enveloppe trapézoïdale (montée, phase forte,
//    décroissance) et corrigé de sa dérive ;
//  - amplitudes de Fourier corrigées par itérations du rapport spectre cible / spectre du
//    signal, le spectre du signal étant calculé par l'intégration exacte de Nigam & Jennings
//    (1969) pour une excitation linéaire par morceaux ;
//  - mise à l'échelle finale pour que le spectre du signal enveloppe la cible : jamais plus de
//    10 % en dessous, moyenne des rapports au moins égale à 1, sur 100 fréquences par décade ;
//    la correction n'étant pas monotone, le signal qui dépasse le moins la cible est gardé ;
//  - composantes d'un même jeu tirées indépendamment, corrélation contrôlée (≤ 0,16).
// Les tirages sont pseudo-aléatoires à graine fixe : un même modèle redonne les mêmes signaux.

/** Générateur pseudo-aléatoire à graine (mulberry32) : nombres uniformes sur [0, 1[. */
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Transformée de Fourier rapide en place (n puissance de 2) ; inverse non normalisée si `inverse`. */
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/**
 * Coefficients de l'intégration exacte d'un oscillateur ü + 2ξω·u̇ + ω²·u = p(t) sur un pas dt,
 * p variant linéairement sur le pas (Nigam & Jennings 1969 ; Chopra, tableau 5.2.1) :
 *   u₁ = A·u₀ + B·v₀ + C·p₀ + D·p₁,  v₁ = A′·u₀ + B′·v₀ + C′·p₀ + D′·p₁.
 */
export function exactStep(omega, xi, dt) {
  const k = omega * omega;
  const r = Math.sqrt(1 - xi * xi);
  const wd = omega * r;
  const e = Math.exp(-xi * omega * dt);
  const s = Math.sin(wd * dt), c = Math.cos(wd * dt);
  const z = xi / r;
  return {
    A: e * (z * s + c),
    B: (e * s) / wd,
    C: ((2 * xi) / (omega * dt) + e * (((1 - 2 * xi * xi) / (wd * dt) - z) * s - (1 + (2 * xi) / (omega * dt)) * c)) / k,
    D: (1 - (2 * xi) / (omega * dt) + e * (((2 * xi * xi - 1) / (wd * dt)) * s + ((2 * xi) / (omega * dt)) * c)) / k,
    A1: (-e * omega * s) / r,
    B1: e * (c - z * s),
    C1: (-1 / dt + e * ((omega / r + z / dt) * s + c / dt)) / k,
    D1: (1 - e * (z * s + c)) / (k * dt),
  };
}

/**
 * Spectre de réponse d'un accélérogramme : pseudo-accélération ω²·max|u| de l'oscillateur
 * d'amortissement réduit ξ (nombre, ou fonction de la fréquence), pour chaque fréquence (Hz).
 * Même unité que l'accélérogramme.
 */
export function responseSpectrum(acc, dt, freqs, xi = 0.05) {
  const out = new Float64Array(freqs.length);
  const n = acc.length;
  for (let j = 0; j < freqs.length; j++) {
    const w = 2 * Math.PI * freqs[j];
    const { A, B, C, D, A1, B1, C1, D1 } = exactStep(w, typeof xi === 'function' ? xi(freqs[j]) : xi, dt);
    let u = 0, v = 0, umax = 0;
    for (let i = 0; i < n - 1; i++) {
      const p0 = -acc[i], p1 = -acc[i + 1];
      const un = A * u + B * v + C * p0 + D * p1;
      v = A1 * u + B1 * v + C1 * p0 + D1 * p1;
      u = un;
      const a = u < 0 ? -u : u;
      if (a > umax) umax = a;
    }
    out[j] = w * w * umax;
  }
  return out;
}

/** Fréquences réparties en progression géométrique, `perDecade` par décade, bornes comprises. */
export function logFrequencies(fMin, fMax, perDecade) {
  const n = Math.max(2, Math.ceil(Math.log10(fMax / fMin) * perDecade) + 1);
  return Float64Array.from({ length: n }, (_, i) => fMin * (fMax / fMin) ** (i / (n - 1)));
}

/** Enveloppe d'intensité : montée parabolique, phase forte, décroissance exponentielle (5 % à la fin). */
export function intensityEnvelope(t, duration) {
  const t1 = 0.1 * duration, t2 = 0.6 * duration;
  if (t <= 0 || t >= duration) return 0;
  if (t < t1) return (t / t1) ** 2;
  if (t <= t2) return 1;
  return Math.exp((-Math.log(20) * (t - t2)) / (duration - t2));
}

/** Coefficient de corrélation de deux signaux de même longueur. */
export function correlation(a, b) {
  const n = Math.min(a.length, b.length);
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    sab += x * y;
    saa += x * x;
    sbb += y * y;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}

/** Critères d'enveloppe du spectre cible, contrôlés sur 100 fréquences par décade. */
export const MATCH = { minRatio: 0.9, meanRatio: 1.0, perDecade: 100, maxCorrelation: 0.16, goodEnough: 1.15 };

/**
 * Accélérogramme compatible avec un spectre.
 * @param target   fonction f (Hz) → accélération spectrale cible (g), à l'amortissement ξ
 * @param fMin,fMax bande de fréquences à respecter (Hz)
 * @param duration durée totale (s) ; phase forte = la moitié
 * @param dt       pas de temps (s)
 * @param seed     graine du tirage des phases
 * @returns {{ a: Float64Array, dt, duration, pga, check: { min, max, mean, below, points } }}
 *   a en g ; check : rapport spectre du signal / spectre cible aux fréquences de contrôle
 */
export function generateAccelerogram({ target, fMin, fMax, xi = 0.05, duration = 20, dt, seed = 1, iterations = 20, clip = 1.1 }) {
  const nT = Math.round(duration / dt) + 1;
  let n = 1;
  while (n < nT) n <<= 1;
  const df = 1 / (n * dt);
  const hi = Math.min(fMax, 0.4 / dt); // en deçà de la fréquence de Nyquist
  const k0 = Math.max(1, Math.ceil(fMin / df)), k1 = Math.min(n / 2 - 1, Math.floor(hi / df));
  const rand = prng(seed);
  const phase = new Float64Array(n / 2);
  const amp = new Float64Array(n / 2);
  for (let k = k0; k <= k1; k++) amp[k] = target(k * df);
  const env = Float64Array.from({ length: nT }, (_, i) => intensityEnvelope(i * dt, duration));
  // ajustement et contrôle sur la même grille : 100 fréquences par décade
  const ctrl = logFrequencies(fMin, hi, MATCH.perDecade);
  const want = Float64Array.from(ctrl, (f) => target(f));
  const logCtrl = Float64Array.from(ctrl, Math.log);
  const re = new Float64Array(n), im = new Float64Array(n);
  const a = new Float64Array(nT);
  const synth = () => {
    re.fill(0);
    im.fill(0);
    for (let k = k0; k <= k1; k++) {
      const x = amp[k] * Math.cos(phase[k]), y = amp[k] * Math.sin(phase[k]);
      re[k] = x;
      im[k] = y;
      re[n - k] = x;
      im[n - k] = -y;
    }
    fft(re, im, true);
    for (let i = 0; i < nT; i++) a[i] = re[i] * env[i];
    baseline(a, dt);
  };
  for (let k = k0; k <= k1; k++) phase[k] = 2 * Math.PI * rand();
  /** Rapports spectre du signal / cible, et facteur d'échelle qui fait envelopper la cible. */
  const assess = (got) => {
    let min = Infinity, max = 0, mean = 0;
    for (let j = 0; j < ctrl.length; j++) {
      const r = got[j] / want[j];
      if (r < min) min = r;
      if (r > max) max = r;
      mean += r;
    }
    mean /= ctrl.length;
    const scale = Math.max(MATCH.meanRatio / mean, MATCH.minRatio / min);
    return { scale, min: min * scale, max: max * scale, mean: mean * scale };
  };
  // la correction itérative n'est pas monotone : le meilleur signal rencontré est gardé
  let best = null;
  for (let it = 0; it <= iterations; it++) {
    synth();
    const got = responseSpectrum(a, dt, ctrl, xi);
    if (it === 0) {
      // première mise à l'échelle globale
      let s = 0;
      for (let j = 0; j < ctrl.length; j++) s += want[j] / got[j];
      s /= ctrl.length;
      for (let k = k0; k <= k1; k++) amp[k] *= s;
      continue;
    }
    const q = assess(got);
    if (!best || q.max < best.q.max) best = { q, a: Float64Array.from(a), got: Float64Array.from(got), it };
    if (q.max <= MATCH.goodEnough || it === iterations) break;
    // correction des amplitudes par le rapport cible / obtenu, interpolé en log f, bornée par itération
    let j = 0;
    for (let k = k0; k <= k1; k++) {
      const lf = Math.log(k * df);
      while (j < ctrl.length - 2 && logCtrl[j + 1] < lf) j++;
      const w = Math.min(1, Math.max(0, (lf - logCtrl[j]) / (logCtrl[j + 1] - logCtrl[j])));
      const r = (1 - w) * (want[j] / got[j]) + w * (want[j + 1] / got[j + 1]);
      amp[k] *= Math.min(3, Math.max(1 / 3, r));
    }
  }
  let { q, got } = best;
  const out = best.a;
  for (let i = 0; i < nT; i++) out[i] *= q.scale;
  // Écrêtage : quelques pics isolés fixent l'accélération maximale du signal, donc son spectre aux
  // hautes fréquences, où la cible vaut l'accélération à période nulle. Ils sont ramenés à
  // `clip` fois cette valeur, puis le signal est remis à l'échelle sur les critères d'enveloppe.
  const zpaTarget = target(hi);
  for (let pass = 0; clip > 0 && pass < 4; pass++) {
    const level = clip * zpaTarget;
    let cut = 0;
    for (let i = 0; i < nT; i++) {
      if (out[i] > level) {
        out[i] = level;
        cut++;
      } else if (out[i] < -level) {
        out[i] = -level;
        cut++;
      }
    }
    if (!cut) break;
    got = responseSpectrum(out, dt, ctrl, xi);
    q = assess(got);
    for (let i = 0; i < nT; i++) out[i] *= q.scale;
    for (let j = 0; j < ctrl.length; j++) got[j] *= q.scale;
    q.scale = 1;
  }
  let pga = 0, below = 0;
  for (let i = 0; i < nT; i++) if (Math.abs(out[i]) > pga) pga = Math.abs(out[i]);
  for (let j = 0; j < ctrl.length; j++) if ((got[j] / want[j]) * q.scale < 1) below++;
  return { a: out, dt, duration, pga, check: { min: q.min, max: q.max, mean: q.mean, below, points: ctrl.length, fMin, fMax: hi, iterations: best.it } };
}

/** Correction de dérive : terme linéaire retiré pour annuler la vitesse et le déplacement finaux. */
function baseline(a, dt) {
  const n = a.length;
  const T = (n - 1) * dt;
  let v = 0, d = 0;
  for (let i = 1; i < n; i++) {
    const vn = v + 0.5 * dt * (a[i - 1] + a[i]);
    d += 0.5 * dt * (v + vn);
    v = vn;
  }
  // a(t) − (c0 + c1·t) : vitesse finale v − c0·T − c1·T²/2 = 0, déplacement final d − c0·T²/2 − c1·T³/6 = 0
  const c1 = (12 * (0.5 * v * T - d)) / T ** 3;
  const c0 = v / T - (c1 * T) / 2;
  for (let i = 0; i < n; i++) a[i] -= c0 + c1 * i * dt;
}

const cache = new Map();

/**
 * Jeux d'accélérogrammes à trois composantes indépendantes.
 * @param spectra  { X, Y, Z } : fonction cible (g) de chaque direction, ou null si la direction n'est pas excitée
 * @param count    nombre de jeux
 * @param key      clé de mémorisation décrivant les spectres (les signaux sont réutilisés d'un calcul à l'autre)
 * @returns jeux [{ X, Y, Z, correlation }] ; chaque composante : résultat de generateAccelerogram, ou null
 */
export function accelerogramSets({ spectra, count, first = 0, fMin, fMax, xi, duration, dt, seed = 20240, key = null }) {
  const dirs = ['X', 'Y', 'Z'].filter((d) => spectra[d]);
  const sets = [];
  for (let s = first; s < count; s++) {
    // un jeu ne dépend pas du nombre demandé : passer de 3 à 7 jeux garde les trois premiers
    const id = key ? JSON.stringify([key, fMin, fMax, typeof xi === 'number' ? xi : null, duration, dt, seed, s]) : null;
    if (id && cache.has(id)) {
      sets.push(cache.get(id));
      continue;
    }
    let best = null;
    // composantes retirées si leur corrélation dépasse la limite (rare avec des phases indépendantes)
    for (let attempt = 0; attempt < 6; attempt++) {
      const set = {};
      dirs.forEach((d, i) => {
        set[d] = generateAccelerogram({ target: spectra[d], fMin, fMax, xi, duration, dt, seed: seed + 7919 * s + 104729 * attempt + 31 * (i + 1) });
      });
      let rho = 0;
      for (let i = 0; i < dirs.length; i++) for (let j = i + 1; j < dirs.length; j++) rho = Math.max(rho, Math.abs(correlation(set[dirs[i]].a, set[dirs[j]].a)));
      set.correlation = rho;
      if (!best || rho < best.correlation) best = set;
      if (rho <= MATCH.maxCorrelation) break;
    }
    if (id) {
      if (cache.size > 64) cache.clear();
      cache.set(id, best);
    }
    sets.push(best);
  }
  return sets;
}
