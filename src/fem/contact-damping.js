// Amortissement modal de la configuration du moment (contacts ouverts ou fermés).
//
// Le taux d'amortissement saisi s'entend sur les modes de la tuyauterie telle qu'elle est tenue. Quand un
// contact s'ouvre ou se ferme, ces modes changent, donc la matrice d'amortissement aussi. En coordonnées de
// la base réduite (masse unité, raideur diagonale Ω² dans la configuration de départ) :
//     K = Ω² + Σ_c κ_c·ψ_c·ψ_cᵀ,    C = f(K),    f(ω²) = 2·ξ(ω)·ω
// f(K) a les mêmes modes que K, chacun avec son amortissement 2ξω. La méthode ADAMOS (modes recalculés à
// chaque configuration) revient au même ; ici, aucun mode n'est recalculé.
//
// f est représentée par une somme de quelques fractions (fitDamping) :  f(x) ≈ Σ_p a_p·x/(x + s_p²).
// Chacune se calcule exactement pour toute configuration (formule de Woodbury) :
//     K/(K + s²) = Ω²/(Ω² + s²) + s²·Z·(diag(1/κ) + Ψᵀ·Z)⁻¹·Zᵀ,    Z = (Ω² + s²)⁻¹·Ψ
// soit un petit système par configuration, à autant d'inconnues que de contacts ayant changé d'état.

import { DenseLU, dotRange } from '../core/linalg.js';

/** Fréquences (Hz) des fractions : assez pour un taux constant, à 1,5 % près de 0,2 à 2000 Hz. */
const POLES = 7, LOWEST = 0.12, HIGHEST = 3000;
/** Bande où la loi d'amortissement est ajustée (Hz), et nombre de points. */
const BAND = [0.2, 2000], SAMPLES = 300;
/** Configurations gardées en mémoire. */
const KEPT = 4096;

const spaced = (lo, hi, n) => Array.from({ length: n }, (_, i) => lo * (hi / lo) ** (i / (n - 1)));

/**
 * Ajuste 2·ξ(f)·ω par Σ a_p·ω²/(ω² + s_p²), aux moindres carrés sur l'erreur relative.
 * @param ratio  taux d'amortissement (0,05 pour 5 %) à la fréquence f (Hz)
 * @param bends  fréquences où le taux change de pente (Hz) : la somme y est plus dense
 * @returns {{ s2: number, a: number }[]}
 */
export function fitDamping(ratio, bends = []) {
  const freqs = [...spaced(LOWEST, HIGHEST, POLES), ...bends.flatMap((f) => [0.8 * f, 1.2 * f])].sort((a, b) => a - b);
  const s2 = freqs.map((f) => (2 * Math.PI * f) ** 2), n = s2.length;
  const N = new Float64Array(n * n), b = new Float64Array(n);
  for (const f of spaced(...BAND, SAMPLES)) {
    const w = 2 * Math.PI * f, target = 2 * ratio(f) * w;
    if (!(target > 0)) continue;
    const row = s2.map((s) => ((w * w) / (w * w + s)) * (Math.sqrt(s) / target));
    for (let i = 0; i < n; i++) {
      b[i] += row[i];
      for (let j = 0; j < n; j++) N[i * n + j] += row[i] * row[j];
    }
  }
  const size = Math.max(...N);
  if (!(size > 0)) return [];
  for (let i = 0; i < n; i++) N[i * n + i] += 1e-10 * size; // fractions voisines presque semblables
  const x = new DenseLU(N, n).solve(b);
  return s2.map((s, i) => ({ s2: s, a: x[i] * Math.sqrt(s) }));
}

/**
 * Amortissement C = f(K) des configurations autres que celle de départ.
 * @param omega     pulsations des m coordonnées (configuration de départ)
 * @param fit       loi d'amortissement ajustée (fitDamping)
 * @param psi       projection des contacts sur la base (Float64Array nc × m)
 * @param kappa     (contact, zone) → écart de raideur du contact à la configuration de départ
 * @returns {{ at(zones), apply(configuration, speed, out) }} at : configuration, ou null si c'est celle de
 *          départ ; apply : out = C·speed
 */
export function contactDamping({ omega, fit, psi, nc, kappa }) {
  const m = omega.length, P = fit.length;
  const Z = new Float64Array(P * nc * m), G = new Float64Array(P * nc * nc);
  const own = Float64Array.from(omega, (w) => fit.reduce((sum, { s2, a }) => sum + (a * w * w) / (w * w + s2), 0)); // f(Ω²)
  fit.forEach(({ s2 }, p) => {
    for (let c = 0; c < nc; c++) for (let i = 0; i < m; i++) Z[(p * nc + c) * m + i] = psi[c * m + i] / (omega[i] * omega[i] + s2);
    for (let c = 0; c < nc; c++) {
      for (let d = 0; d < nc; d++) {
        let sum = 0;
        for (let i = 0; i < m; i++) sum += psi[c * m + i] * Z[(p * nc + d) * m + i];
        G[(p * nc + c) * nc + d] = sum;
      }
    }
  });
  const build = (zones) => {
    const act = [];
    for (let c = 0; c < nc; c++) if (kappa(c, zones[c]) !== 0) act.push(c);
    const n = act.length;
    if (!n) return null;
    const M = new Float64Array(P * n * n);
    fit.forEach(({ s2, a }, p) => {
      const A = new Float64Array(n * n);
      act.forEach((c, i) => act.forEach((d, j) => (A[i * n + j] = G[(p * nc + c) * nc + d] + (i === j ? 1 / kappa(c, zones[c]) : 0))));
      const lu = new DenseLU(A, n);
      for (let j = 0; j < n; j++) {
        const x = lu.solve(Float64Array.from({ length: n }, (_, i) => (i === j ? a * s2 : 0)));
        for (let i = 0; i < n; i++) M[(p * n + i) * n + j] = x[i];
      }
    });
    return { act, M };
  };
  const known = new Map();
  let zones = null, last = null;
  const at = (zone) => {
    if (zones && zones.every((z, c) => z === zone[c])) return last;
    zones = Int8Array.from(zone);
    const key = String.fromCharCode(...zone.map((z) => 48 + z));
    if (!known.has(key)) {
      if (known.size >= KEPT) known.clear();
      known.set(key, build(zone));
    }
    return (last = known.get(key));
  };
  const seen = new Float64Array(nc);
  const apply = ({ act, M }, speed, out) => {
    const n = act.length;
    for (let i = 0; i < m; i++) out[i] = own[i] * speed[i];
    for (let p = 0; p < P; p++) {
      for (let j = 0; j < n; j++) {
        seen[j] = dotRange(Z, (p * nc + act[j]) * m, speed, 0, m);
      }
      for (let k = 0; k < n; k++) {
        const o = (p * nc + act[k]) * m;
        let f = 0;
        for (let j = 0; j < n; j++) f += M[(p * n + k) * n + j] * seen[j];
        for (let i = 0; i < m; i++) out[i] += Z[o + i] * f;
      }
    }
  };
  return { at, apply };
}
