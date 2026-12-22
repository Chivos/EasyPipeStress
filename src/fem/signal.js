// Outils de traitement du signal communs aux accélérogrammes : tirage pseudo-aléatoire,
// transformée de Fourier, spectre de réponse (intégration exacte de Nigam & Jennings), grille de
// fréquences, corrélation, correction de dérive. Aucun choix propre au séisme ici : les critères sont
// dans motion-checks.js, la génération dans accelerogram.js, la densité spectrale dans psd.js.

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
 * Réponse maximale de chaque oscillateur sous un accélérogramme : pseudo-accélération signée ω²·u au
 * maximum de |u|, et instant de ce maximum (indice du pas). Intégration exacte (exactStep).
 * Les oscillateurs sont menés deux par deux dans la même boucle : mêmes opérations, donc mêmes
 * résultats au bit près, en deux fois moins de temps (le processeur les calcule de front).
 * @param xi amortissement réduit : nombre, ou fonction de la fréquence
 */
export function oscillatorPeaks(acc, dt, freqs, xi) {
  const n = acc.length, count = freqs.length;
  const value = new Float64Array(count), index = new Int32Array(count);
  const step = (j) => exactStep(2 * Math.PI * freqs[j], typeof xi === 'function' ? xi(freqs[j]) : xi, dt);
  const store = (j, u, at) => {
    const w = 2 * Math.PI * freqs[j];
    value[j] = w * w * u;
    index[j] = at;
  };
  for (let j = 0; j < count; j += 2) {
    const l = Math.min(j + 1, count - 1); // nombre impair : le dernier est mené deux fois
    const { A, B, C, D, A1, B1, C1, D1 } = step(j);
    const { A: E, B: F, C: G, D: H, A1: E1, B1: F1, C1: G1, D1: H1 } = step(l);
    let u = 0, v = 0, top = 0, uTop = 0, at = 0;
    let x = 0, y = 0, max = 0, xMax = 0, when = 0;
    let p0 = -acc[0];
    for (let i = 1; i < n; i++) {
      const p1 = -acc[i];
      const un = A * u + B * v + C * p0 + D * p1;
      v = A1 * u + B1 * v + C1 * p0 + D1 * p1;
      u = un;
      const xn = E * x + F * y + G * p0 + H * p1;
      y = E1 * x + F1 * y + G1 * p0 + H1 * p1;
      x = xn;
      const a = Math.abs(u), b = Math.abs(x);
      if (a > top) (top = a), (uTop = u), (at = i);
      if (b > max) (max = b), (xMax = x), (when = i);
      p0 = p1;
    }
    store(j, uTop, at);
    store(l, xMax, when);
  }
  return { value, index };
}

/**
 * Spectre de réponse d'un accélérogramme : pseudo-accélération ω²·max|u| de l'oscillateur
 * d'amortissement réduit ξ (nombre, ou fonction de la fréquence), pour chaque fréquence (Hz).
 * Même unité que l'accélérogramme.
 */
export function responseSpectrum(acc, dt, freqs, xi = 0.05) {
  return oscillatorPeaks(acc, dt, freqs, xi).value.map(Math.abs);
}

/** Fréquences réparties en progression géométrique, `perDecade` par décade, bornes comprises. */
export function logFrequencies(fMin, fMax, perDecade) {
  const n = Math.max(2, Math.ceil(Math.log10(fMax / fMin) * perDecade) + 1);
  return Float64Array.from({ length: n }, (_, i) => fMin * (fMax / fMin) ** (i / (n - 1)));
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

/** Correction de dérive : terme linéaire retiré pour annuler la vitesse et le déplacement finaux. */
export function baseline(a, dt) {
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
