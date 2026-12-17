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
// Modules voisins : signal.js (transformée de Fourier, spectre de réponse…), motion-checks.js
// (critères MATCH, exigences SRP, contrôles), psd.js (densité spectrale de puissance). Seuils et
// provenance : docs/THEORIE.md § 8.1.2.

import { prng, fft, responseSpectrum, logFrequencies, correlation, baseline } from './signal.js';
import { MATCH, extendCheck, groundMotion } from './motion-checks.js';
import { PSD, psdProfile, psdCheck } from './psd.js';
import { matchWavelets } from './wavelet.js';

/**
 * Réglages du générateur, sans source normative (ils ne changent que la convergence et le tirage) :
 *  - attempts : tirages faits au plus (PSD.attempts avec le contrôle de densité), un nouveau tirage
 *    étant fait si le dépassement passe MATCH.maxRatio, sauf si le premier dépasse retryBelow : la
 *    cible n'est alors pas atteignable (accélération maximale du signal, front raide du spectre) et
 *    un autre tirage n'y changerait rien ;
 *  - goodEnough, closeEnough : arrêt des itérations quand le maximum et la moyenne des rapports
 *    passent sous ces valeurs ; iterations : itérations au plus (PSD.iterationsWith avec la densité) ;
 *  - clip : pics écrêtés à ce multiple de l'accélération à période nulle ;
 *  - lowEdge : les harmoniques commencent à ce multiple de la plus basse fréquence contrôlée ;
 *  - waveletRigid : l'ajustement par ondelettes s'arrête où le spectre retombe à ce multiple de
 *    l'accélération à période nulle (début de la zone rigide) ;
 *  - waveletClip : pendant et après l'ajustement par ondelettes, accélération maximale bornée à ce
 *    multiple de l'accélération à période nulle (zone rigide du spectre au niveau visé, sans plus).
 */
export const GENERATOR = { attempts: 2, retryBelow: 1.5, goodEnough: 1.15, closeEnough: 1.01, iterations: 20, clip: 1.1, lowEdge: 0.75, waveletRigid: 1.2, waveletClip: 1.04 };

/** Enveloppe d'intensité : montée parabolique, phase forte, décroissance exponentielle (5 % à la fin). */
export function intensityEnvelope(t, duration) {
  const t1 = 0.1 * duration, t2 = 0.6 * duration;
  if (t <= 0 || t >= duration) return 0;
  if (t < t1) return (t / t1) ** 2;
  if (t <= t2) return 1;
  return Math.exp((-Math.log(20) * (t - t2)) / (duration - t2));
}

/**
 * Début de la zone rigide d'un spectre : première fréquence, après le maximum du spectre, où il
 * retombe à `level` fois l'accélération à période nulle (valeur à fMax). Au-delà, la réponse d'un
 * oscillateur ne dépend plus que de l'accélération maximale du signal.
 */
export function rigidRangeStart(target, fMin, fMax, level) {
  const f = logFrequencies(fMin, fMax, 50);
  let jPeak = 0;
  f.forEach((x, j) => target(x) > target(f[jPeak]) && (jPeak = j));
  const zpa = target(fMax);
  for (let j = jPeak; j < f.length; j++) if (target(f[j]) <= level * zpa) return f[j];
  return fMax;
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
  const attempts = options.psd ? PSD.attempts : GENERATOR.attempts;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const g = drawAccelerogram({ ...options, seed: (options.seed ?? 1) + 15485863 * attempt });
    // défaut : dépassement au-delà de la valeur visée, densité sous 70 % de la cible
    // le spectre de réponse prime, la densité départage
    const rs = (x) => Math.max(0, x.check.max - MATCH.maxRatio);
    const ps = (x) => (x.check.psd ? Math.max(0, PSD.ratio - x.check.psd.min) : 0);
    const better = (x, y) => (Math.abs(rs(x) - rs(y)) > 0.02 ? rs(x) < rs(y) : ps(x) !== ps(y) ? ps(x) < ps(y) : x.check.max < y.check.max);
    if (!best || better(g, best)) best = g;
    best.check.attempts = attempt + 1;
    if ((rs(g) === 0 && ps(g) === 0) || (attempt === 0 && g.check.max > GENERATOR.retryBelow)) break;
  }
  return best;
}

/**
 * Un tirage, en six étapes :
 *  1. grille (harmonicGrid) : harmoniques de la transformée de Fourier, enveloppe, fréquences de contrôle ;
 *  2. ajustement en fréquence (fitSpectrum) : phases aléatoires, amplitudes corrigées par itérations,
 *     meilleur signal gardé ;
 *  3. écrêtage des pics isolés (clipPeaks) ;
 *  4. ajustement par ondelettes (matchWavelets, wavelet.js) sur la zone amplifiée du spectre, puis
 *     nouvel écrêtage : le spectre du signal est resserré sur la cible, fréquence par fréquence ;
 *  5. correction de dérive (l'écrêtage et les ondelettes la font réapparaître) et mise à l'échelle sur
 *     les critères de minimum (rescale) ; si le dépassement passe MATCH.maxRatio et que le signal
 *     d'avant les ondelettes dépassait moins, c'est lui qui est gardé (check.wavelets.kept = false) ;
 *  6. contrôle final (finalCheck) : rapports au spectre, densité, prolongement jusqu'à 50 Hz, caractéristiques.
 * `wavelets` faux : étape 4 omise (essais, comparaison).
 */
function drawAccelerogram({ target, fMin, fMax, fKeep = fMin, xi = 0.05, duration = 20, dt, seed = 1, psd = null, iterations = psd ? PSD.iterationsWith : GENERATOR.iterations, clip = GENERATOR.clip, wavelets = true }) {
  const g = harmonicGrid({ target, fMin, fMax, fKeep, duration, dt });
  const rand = prng(seed);
  for (let k = g.k0; k <= g.k1; k++) g.phase[k] = 2 * Math.PI * rand();
  const best = fitSpectrum(g, { xi, psd, iterations, rand });
  const out = best.a;
  for (let i = 0; i < g.nT; i++) out[i] *= best.q.scale;
  const level = clip * target(g.hi);
  clipPeaks(g, out, best.q, best.got, { level, clip, xi });
  let matched = null;
  let { q, got } = { q: null, got: null };
  if (wavelets) {
    const before = Float64Array.from(out);
    // bande ajustée : de la bande utile au début de la zone rigide, où le spectre du signal ne dépend
    // plus que de son accélération maximale (fixée par l'écrêtage)
    const fLo = g.ctrl[g.jKeep], fHi = rigidRangeStart(target, fLo, g.hi, GENERATOR.waveletRigid);
    if (fHi > 1.5 * fLo) matched = { ...matchWavelets(out, dt, target, { fLo, fHi, xi, limit: GENERATOR.waveletClip * target(g.hi) }), fLo, fHi };
    // second écrêtage, plus serré : il fixe le spectre de la zone rigide au niveau visé
    clipPeaks(g, out, best.q, best.got, { level: GENERATOR.waveletClip * target(g.hi), clip, xi });
    ({ q, got } = rescale(g, out, xi, { down: !matched }));
    // garde : sur un spectre que le signal ne peut pas suivre, les ondelettes peuvent creuser un
    // fréquence en en gonflant une autre ; le signal d'avant est repris s'il dépassait moins la cible
    if (matched && q.max > MATCH.maxRatio) {
      const prev = rescale(g, before, xi);
      if (prev.q.max < q.max) {
        out.set(before);
        ({ q, got } = prev);
        matched = { ...matched, kept: false };
      }
    }
  } else ({ q, got } = rescale(g, out, xi));
  const check = finalCheck(g, out, q, got, { fMin, iterations: best.it });
  check.wavelets = matched;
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
  const k0 = Math.max(1, Math.ceil((GENERATOR.lowEdge * fMin) / df)), k1 = Math.min(n / 2 - 1, Math.floor(hi / df));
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
    if ((q.max <= GENERATOR.goodEnough && q.mean <= GENERATOR.closeEnough && (!psd || q.psdMin >= PSD.ratio + 0.05)) || it === iterations) break;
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
 * Correction de dérive (vitesse et déplacement finaux nuls), puis mise à l'échelle qui fait envelopper
 * la cible : minimum, fréquences de suite sous la cible et moyenne (assess). `out` est modifié en place.
 * @returns {{ q, got }} rapports (échelle déjà appliquée : q.scale = 1) et spectre du signal final
 */
function rescale(g, out, xi, { down = true } = {}) {
  baseline(out, g.dt);
  const got = responseSpectrum(out, g.dt, g.ctrl, xi);
  const q = assess(g, got);
  // signal ajusté par ondelettes : déjà au niveau visé, il n'est pas réduit (son énergie, donc sa
  // densité spectrale, resterait sinon au plus juste)
  if (!down && q.scale < 1) {
    for (const k of ['min', 'max', 'mean', 'maxAll']) q[k] /= q.scale;
    q.scale = 1;
  }
  for (let i = 0; i < g.nT; i++) out[i] *= q.scale;
  for (let j = 0; j < got.length; j++) got[j] *= q.scale;
  q.scale = 1;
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
