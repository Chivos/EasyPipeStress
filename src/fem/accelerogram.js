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
//  - mise à l'échelle finale pour que le spectre du signal enveloppe la cible, sur 100
//    fréquences par décade : jamais plus de 10 % en dessous, jamais plus de 9 fréquences de
//    suite en dessous (pas de plage déficitaire), moyenne des rapports au moins égale à 1 ;
//  - dépassement de la cible jugé sur la bande utile de la structure (à partir de `fKeep`) : la
//    correction n'étant pas monotone, le signal gardé est celui dont le spectre est en moyenne le
//    plus près de la cible, et un second tirage est fait si le dépassement passe 30 % alors
//    qu'il paraît évitable ;
//  - composantes d'un même jeu tirées indépendamment, corrélation contrôlée (≤ 0,16).
// Les tirages sont pseudo-aléatoires à graine fixe : un même modèle redonne les mêmes signaux.
//
// Contrôles (USNRC SRP 3.7.1 rév. 4, voir le bloc SRP plus bas) : minimum prolongé jusqu'à 50 Hz
// (extendCheck), densité spectrale de puissance (targetPsd, psdCheck), caractéristiques des signaux
// (groundMotion), spectre moyen des jeux (averageCheck) ; un signal importé reçoit les mêmes
// contrôles (recordCheck). Seuils et provenance : docs/THEORIE.md § 8.1.2.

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

/**
 * Début de la bande utile d'un spectre cible, déduit du spectre seul (sans la tuyauterie).
 * Un signal qui atteint le spectre à une fréquence g donne, à une fréquence f bien plus basse, une
 * réponse quasi statique de l'ordre de S(g)·(f/g)²/3 au moins (déplacement du sol). Un spectre qui
 * décroît plus vite que f² vers les basses fréquences ne peut donc pas y être suivi : une fréquence f
 * est hors de la bande utile si S(f) < (1/3)·f²·max S(g)/g² pour g ≥ 2f, et si le spectre y est plus
 * raide que f² (pente log-log > 2 sur ±10 %). La bande utile commence au-dessus de la plus haute de
 * ces fréquences. En dessous, les critères de minimum restent contrôlés, mais un dépassement du
 * spectre par les signaux n'est pas compté (il est inévitable).
 * @returns fréquence (Hz), fMin si tout le spectre est suivable
 */
export function usefulBandStart(target, fMin, fMax) {
  const f = Array.from(logFrequencies(fMin, fMax, MATCH.perDecade));
  const q = f.map((x) => target(x) / x ** 2);
  const best = new Float64Array(f.length + 1); // max de S/g² à partir de l'indice i
  for (let i = f.length - 1; i >= 0; i--) best[i] = Math.max(best[i + 1], q[i]);
  let i2 = f.length; // premier indice où g ≥ 2f
  for (let j = f.length - 1; j >= 0; j--) {
    while (i2 > j && f[i2 - 1] >= 2 * f[j]) i2--;
    const S = target(f[j]);
    const slope = Math.log(target(f[j] * 1.1) / target(f[j] / 1.1)) / Math.log(1.21);
    if (S < f[j] ** 2 * best[i2] / 3 && slope > 2) return f[Math.min(f.length - 1, j + 1)];
  }
  return fMin;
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

/** Les harmoniques du signal commencent à LOW_EDGE fois la plus basse fréquence contrôlée. */
const LOW_EDGE = 0.75;

/**
 * Critères de compatibilité avec le spectre cible, contrôlés sur 100 fréquences par décade.
 *  - minRatio : rapport minimal spectre du signal / cible, à toute fréquence ;
 *  - window : sur `window` fréquences consécutives (±12 % en fréquence), une au moins atteint la
 *    cible — pas de plage déficitaire, même si le signal dépasse la cible ailleurs ;
 *  - meanRatio : moyenne minimale des rapports sur la bande utile ;
 *  - maxRatio : dépassement visé sur la bande utile ; au-delà, un nouveau tirage (attempts en tout),
 *    sauf si le premier dépasse retryBelow : la cible n'est alors pas atteignable (accélération
 *    maximale du signal, front raide du spectre) et un autre tirage n'y changerait rien.
 */
export const MATCH = { minRatio: 0.9, meanRatio: 1.0, perDecade: 100, window: 10, maxRatio: 1.3, retryBelow: 1.5, attempts: 2, maxCorrelation: 0.16, goodEnough: 1.15, closeEnough: 1.01 };

/**
 * Accélérogramme compatible avec un spectre.
 * @param target   fonction f (Hz) → accélération spectrale cible (g), à l'amortissement ξ
 * @param fMin,fMax bande de fréquences à respecter (Hz)
 * @param fKeep    début de la bande utile (Hz, fMin par défaut) : en dessous, les critères de
 *                 minimum restent contrôlés, mais un dépassement de la cible n'est pas compté
 * @param duration durée totale (s) ; phase forte = la moitié
 * @param dt       pas de temps (s)
 * @param seed     graine du tirage des phases
 * @returns {{ a: Float64Array, dt, duration, pga, check }}
 *   a en g ; check : rapport spectre du signal / spectre cible aux fréquences de contrôle —
 *   { min, run (plus longue suite de fréquences sous la cible), below, points } sur toute la bande,
 *   { mean, max, fAtMax } sur la bande utile, { maxAll, fAtMaxAll } sur toute la bande,
 *   attempts (tirages faits), iterations
 */
export function generateAccelerogram(options) {
  let best = null;
  const attempts = options.psd ? PSD.attempts : MATCH.attempts;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const g = drawAccelerogram({ ...options, seed: (options.seed ?? 1) + 15485863 * attempt });
    // défaut : dépassement au-delà de la valeur visée, densité sous 70 % de la cible
    // le spectre de réponse prime, la densité départage
    const rs = (x) => Math.max(0, x.check.max - MATCH.maxRatio);
    const ps = (x) => (x.check.psd ? Math.max(0, PSD.ratio - x.check.psd.min) : 0);
    const better = (x, y) => (Math.abs(rs(x) - rs(y)) > 0.02 ? rs(x) < rs(y) : ps(x) !== ps(y) ? ps(x) < ps(y) : x.check.max < y.check.max);
    if (!best || better(g, best)) best = g;
    best.check.attempts = attempt + 1;
    if ((rs(g) === 0 && ps(g) === 0) || (attempt === 0 && g.check.max > MATCH.retryBelow)) break;
  }
  return best;
}

/**
 * Un tirage, en quatre étapes :
 *  1. grille (harmonicGrid) : harmoniques de la transformée de Fourier, enveloppe, fréquences de contrôle ;
 *  2. ajustement (fitSpectrum) : phases aléatoires, amplitudes corrigées par itérations, meilleur signal gardé ;
 *  3. écrêtage des pics isolés (clipPeaks), puis remise à l'échelle ;
 *  4. contrôle final (finalCheck) : rapports au spectre, densité, prolongement jusqu'à 50 Hz, caractéristiques.
 */
function drawAccelerogram({ target, fMin, fMax, fKeep = fMin, xi = 0.05, duration = 20, dt, seed = 1, psd = null, iterations = psd ? PSD.iterationsWith : 20, clip = 1.1 }) {
  const g = harmonicGrid({ target, fMin, fMax, fKeep, duration, dt });
  const rand = prng(seed);
  for (let k = g.k0; k <= g.k1; k++) g.phase[k] = 2 * Math.PI * rand();
  const best = fitSpectrum(g, { xi, psd, iterations, rand });
  const out = best.a;
  for (let i = 0; i < g.nT; i++) out[i] *= best.q.scale;
  const { q, got } = clipPeaks(g, out, best.q, best.got, { level: clip * target(g.hi), clip, xi });
  const check = finalCheck(g, out, q, got, { fMin, iterations: best.it });
  // contrôle de densité sur le signal final (après écrêtage)
  if (psd) check.psd = psdCheck(out, dt, psd.target, psd.fLo, psd.fHi);
  // minimum contrôlé jusqu'à 50 Hz (SRP 3.7.1 (b)), au-delà de la bande d'ajustement ; sans effet sur le signal
  extendCheck(check, out, dt, target, xi);
  let pga = 0;
  for (let i = 0; i < g.nT; i++) if (Math.abs(out[i]) > pga) pga = Math.abs(out[i]);
  return { a: out, dt, duration, pga, check, motion: groundMotion(out, dt) };
}

/**
 * Grille d'un tirage : nT instants, n raies (puissance de 2) de pas df ; harmoniques k0…k1, un peu
 * en deçà de fMin (elles alimentent la réponse aux premières fréquences contrôlées) et en deçà de la
 * fréquence de Nyquist ; amplitudes de départ égales à la cible ; enveloppe d'intensité ; fréquences
 * de contrôle (100 par décade, ajustement et contrôle sur la même grille) et début de la bande utile.
 */
function harmonicGrid({ target, fMin, fMax, fKeep, duration, dt }) {
  const nT = Math.round(duration / dt) + 1;
  let n = 1;
  while (n < nT) n <<= 1;
  const df = 1 / (n * dt);
  const hi = Math.min(fMax, 0.4 / dt); // en deçà de la fréquence de Nyquist
  const k0 = Math.max(1, Math.ceil((LOW_EDGE * fMin) / df)), k1 = Math.min(n / 2 - 1, Math.floor(hi / df));
  const amp = new Float64Array(n / 2);
  for (let k = k0; k <= k1; k++) amp[k] = target(k * df);
  const env = Float64Array.from({ length: nT }, (_, i) => intensityEnvelope(i * dt, duration));
  const ctrl = logFrequencies(fMin, hi, MATCH.perDecade);
  const want = Float64Array.from(ctrl, (f) => target(f));
  const logCtrl = Float64Array.from(ctrl, Math.log);
  const nc = ctrl.length;
  // bande utile : à partir de fKeep (deux fréquences de contrôle au moins)
  let jKeep = 0;
  while (jKeep < nc - 2 && ctrl[jKeep] < fKeep * (1 - 1e-9)) jKeep++;
  return { nT, n, df, dt, hi, k0, k1, amp, phase: new Float64Array(n / 2), env, ctrl, want, logCtrl, nc, jKeep, ratio: new Float64Array(nc), re: new Float64Array(n), im: new Float64Array(n), a: new Float64Array(nT) };
}

/** Signal de la grille (dans g.a) : somme des harmoniques (transformée inverse), enveloppe, correction de dérive. */
function synthesize(g) {
  const { n, nT, k0, k1, amp, phase, re, im, env, a, dt } = g;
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
}

/**
 * Rapports spectre du signal / cible (dans g.ratio), et facteur d'échelle qui fait envelopper la
 * cible : minimum et fenêtre glissante sur toute la bande, moyenne et maximum sur la bande utile.
 * @returns {{ scale, min, max, mean, fAtMax, maxAll, fAtMaxAll }} rapports une fois l'échelle appliquée
 */
function assess(g, got) {
  const { nc, want, ratio, jKeep, ctrl } = g;
  let min = Infinity, max = 0, mean = 0, jMax = jKeep, maxAll = 0, jAll = 0;
  for (let j = 0; j < nc; j++) {
    const r = got[j] / want[j];
    ratio[j] = r;
    if (r < min) min = r;
    if (r > maxAll) {
      maxAll = r;
      jAll = j;
    }
    if (j < jKeep) continue;
    mean += r;
    if (r > max) {
      max = r;
      jMax = j;
    }
  }
  mean /= nc - jKeep;
  // plus petit des maxima pris sur `window` fréquences consécutives : il doit atteindre la cible
  const W = Math.min(MATCH.window, nc);
  let low = Infinity;
  for (let j = 0; j + W <= nc; j++) {
    let top = 0;
    for (let k = j; k < j + W; k++) if (ratio[k] > top) top = ratio[k];
    if (top < low) low = top;
  }
  const scale = Math.max(MATCH.meanRatio / mean, MATCH.minRatio / min, (1 + 1e-12) / low);
  return { scale, min: min * scale, max: max * scale, mean: mean * scale, fAtMax: ctrl[jMax], maxAll: maxAll * scale, fAtMaxAll: ctrl[jAll] };
}

/**
 * Ajustement itératif des amplitudes au spectre cible (et, si `psd`, des phases aux creux de densité).
 * La correction n'est pas monotone : le meilleur signal rencontré est gardé. Meilleur : d'abord le
 * plus petit dépassement au-delà de la valeur visée (le spectre de réponse prime), puis le plus
 * petit manque de densité sous 70 % de la cible (la densité départage), puis le spectre le plus près
 * de la cible en moyenne (le moins majoré une fois les critères de minimum tenus).
 * @returns {{ q, a, got, it }} q : rapports (assess) ; a : signal avant mise à l'échelle ; got : son spectre
 */
function fitSpectrum(g, { xi, psd, iterations, rand }) {
  const { ctrl, want, k0, k1, amp, dt, a } = g;
  // contrôle de densité (facultatif) : rapport minimal de la densité du signal à la densité cible,
  // sur la bande psd.fLo–psd.fHi
  const pFreq = psd ? logFrequencies(psd.fLo, psd.fHi, PSD.perDecade) : null;
  let pRatio = null;
  const psdMin = (sig, scale) => {
    pRatio = psdProfile(sig, dt, psd.target, pFreq, scale).ratios;
    return Math.min(...pRatio);
  };
  const rsDefect = (x) => Math.max(0, x.max - MATCH.maxRatio);
  const psdDefect = (x) => (psd ? Math.max(0, PSD.ratio - x.psdMin) : 0);
  const better = (x, y) => {
    const p = rsDefect(x), r = rsDefect(y);
    if (Math.abs(p - r) > 0.02) return p < r;
    const c = psdDefect(x), d = psdDefect(y);
    if (c !== d) return c < d;
    return p !== r ? p < r : x.mean < y.mean;
  };
  let best = null;
  for (let it = 0; it <= iterations; it++) {
    synthesize(g);
    const got = responseSpectrum(a, dt, ctrl, xi);
    if (it === 0) {
      // première mise à l'échelle globale
      let s = 0;
      for (let j = 0; j < ctrl.length; j++) s += want[j] / got[j];
      s /= ctrl.length;
      for (let k = k0; k <= k1; k++) amp[k] *= s;
      continue;
    }
    const q = assess(g, got);
    if (psd) q.psdMin = psdMin(a, q.scale);
    if (!best || better(q, best.q)) best = { q, a: Float64Array.from(a), got: Float64Array.from(got), it };
    if ((q.max <= MATCH.goodEnough && q.mean <= MATCH.closeEnough && (!psd || q.psdMin >= PSD.ratio + 0.05)) || it === iterations) break;
    correctAmplitudes(g, got);
    if (psd) redrawPsdGaps(g, pRatio, pFreq, rand);
  }
  return best;
}

/** Correction des amplitudes par le rapport cible / obtenu, interpolé en log f, bornée à ×3 par itération. */
function correctAmplitudes(g, got) {
  const { k0, k1, df, logCtrl, ctrl, want, amp } = g;
  let j = 0;
  for (let k = k0; k <= k1; k++) {
    const lf = Math.log(k * df);
    while (j < ctrl.length - 2 && logCtrl[j + 1] < lf) j++;
    const w = Math.min(1, Math.max(0, (lf - logCtrl[j]) / (logCtrl[j + 1] - logCtrl[j])));
    const r = (1 - w) * (want[j] / got[j]) + w * (want[j + 1] / got[j + 1]);
    amp[k] *= Math.min(3, Math.max(1 / 3, r));
  }
}

/**
 * Creux de densité : un creux vient du tirage des phases (énergie qui tombe hors de la phase forte),
 * pas des amplitudes, réglées sur le spectre de réponse. Les phases des raies de la bande en creux
 * (±20 % autour de la fréquence) sont donc tirées à nouveau ; les amplitudes ne changent pas.
 */
function redrawPsdGaps(g, pRatio, pFreq, rand) {
  const { k0, k1, df, phase } = g;
  const redo = new Uint8Array(k1 + 1);
  pRatio.forEach((r, j) => {
    if (r >= PSD.redraw) return;
    const a0 = Math.max(k0, Math.ceil(((1 - PSD.halfBand) * pFreq[j]) / df)), a1 = Math.min(k1, Math.floor(((1 + PSD.halfBand) * pFreq[j]) / df));
    for (let k = a0; k <= a1; k++) redo[k] = 1;
  });
  for (let k = k0; k <= k1; k++) if (redo[k]) phase[k] = 2 * Math.PI * rand();
}

/**
 * Écrêtage : quelques pics isolés fixent l'accélération maximale du signal, donc son spectre aux
 * hautes fréquences, où la cible vaut l'accélération à période nulle. Ils sont ramenés à `level`
 * (`clip` fois cette valeur), puis le signal est remis à l'échelle sur les critères d'enveloppe
 * (quatre passes au plus). `out` est modifié en place.
 * @returns {{ q, got }} rapports et spectre après écrêtage (inchangés s'il n'y a rien à écrêter)
 */
function clipPeaks(g, out, q, got, { level, clip, xi }) {
  const { nT, dt, ctrl } = g;
  for (let pass = 0; clip > 0 && pass < 4; pass++) {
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
    q = assess(g, got);
    for (let i = 0; i < nT; i++) out[i] *= q.scale;
    for (let j = 0; j < ctrl.length; j++) got[j] *= q.scale;
    q.scale = 1;
  }
  return { q, got };
}

/**
 * Contrôle du signal final sur la grille d'ajustement : rapports au spectre cible à chaque fréquence
 * (pour juger le dépassement là où la structure répond), fréquences sous la cible et plus longue
 * suite de fréquences sous la cible.
 */
function finalCheck(g, out, q, got, { fMin, iterations }) {
  const { nc, want, ctrl, hi, jKeep } = g;
  let below = 0, run = 0, cur = 0;
  for (let j = 0; j < nc; j++) {
    cur = (got[j] / want[j]) * q.scale < 1 - 1e-9 ? cur + 1 : 0;
    if (cur) below++;
    if (cur > run) run = cur;
  }
  const freqs = Float32Array.from(ctrl);
  const ratios = Float32Array.from(got, (v, j) => (v / want[j]) * q.scale);
  return { min: q.min, max: q.max, mean: q.mean, fAtMax: q.fAtMax, maxAll: q.maxAll, fAtMaxAll: q.fAtMaxAll, below, run, points: nc, fMin, fMax: hi, fKeep: ctrl[jKeep], iterations, attempts: 1, freqs, ratios };
}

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
 * @param fKeep    début de la bande utile : un nombre, ou un par direction { X, Y, Z }
 * @param psd      contrôle de densité par direction { X: { target, fLo, fHi } … } (targetPsd), ou null
 * @param key      clé de mémorisation décrivant les spectres (les signaux sont réutilisés d'un calcul à l'autre)
 * @returns jeux [{ X, Y, Z, correlation }] ; chaque composante : résultat de generateAccelerogram, ou null
 */
export function accelerogramSets({ spectra, count, first = 0, fMin, fMax, fKeep = fMin, xi, duration, dt, seed = 20240, key = null, psd = null }) {
  const dirs = ['X', 'Y', 'Z'].filter((d) => spectra[d]);
  const sets = [];
  for (let s = first; s < count; s++) {
    // un jeu ne dépend pas du nombre demandé : passer de 3 à 7 jeux garde les trois premiers
    const psdKey = psd ? Object.fromEntries(Object.entries(psd).map(([d, p]) => [d, p && [p.fLo, p.fHi]])) : null;
    const id = key ? JSON.stringify([key, fMin, fMax, fKeep, typeof xi === 'number' ? xi : null, duration, dt, seed, s, psdKey]) : null;
    if (id && cache.has(id)) {
      sets.push(cache.get(id));
      continue;
    }
    let best = null;
    // composantes retirées si leur corrélation dépasse la limite (rare avec des phases indépendantes)
    for (let attempt = 0; attempt < 6; attempt++) {
      const set = {};
      dirs.forEach((d, i) => {
        const keep = typeof fKeep === 'object' && fKeep ? fKeep[d] ?? fMin : fKeep;
        set[d] = generateAccelerogram({ target: spectra[d], fMin, fMax, fKeep: keep, xi, duration, dt, seed: seed + 7919 * s + 104729 * attempt + 31 * (i + 1), psd: psd?.[d] ?? null });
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
