// Dépouillement d'un calcul dans le temps : minimum et maximum de chaque grandeur suivie, sans la
// calculer à tous les instants. Module de calcul pur, appelé par src/transient.js (runSet).
import { dotRange } from '../core/linalg.js';

/**
 * chunk : états gardés avant d'être traités ; block, part : états d'un bloc, puis d'une partie de
 * bloc ; sample : un état sur `sample` est lu en entier d'abord. Réglés sur le temps de calcul des
 * exemples ; sans effet sur les résultats.
 */
const SEARCH = { chunk: 4096, block: 32, part: 8, sample: 64 };
/** Marge des intervalles : les arrondis ne doivent pas écarter un extrême. */
const ROUNDING = 1e-12;

/**
 * Minimum et maximum, sur tous les états enregistrés, de Σᵢ hᵢ(t)·Rᵢ pour chaque grandeur suivie
 * (hᵢ : coordonnées de la base, écarts d'effort des contacts, accélérations du sol ; Rᵢ : réponses
 * unitaires).
 * Presque toutes les grandeurs peuvent être écartées sans calcul : sur un bloc d'états voisins,
 * chaque hᵢ reste dans un intervalle cᵢ ± rᵢ, donc la grandeur reste dans Σ cᵢ·Rᵢ ± Σ rᵢ·|Rᵢ| ; si
 * cet intervalle ne dépasse pas les extrêmes déjà trouvés, aucun instant du bloc ne peut les changer.
 * Le même test est refait sur chaque partie du bloc pour les grandeurs restantes, et seules celles
 * qui restent encore sont calculées. Les extrêmes rendus sont ceux du calcul complet.
 * @param data matrice des réponses unitaires (nr × unique)
 * @returns {{ start(), add(q, dF, ground), end() }} end() → { lo, hi, records } ; partant de zéro, les
 *          extrêmes comptent l'état de départ (variation nulle)
 */
export function extremesSearch(data, nr, unique) {
  const { chunk, block, part, sample } = SEARCH;
  const buf = new Float64Array(chunk * nr);
  // même matrice, rangée par grandeur : une grandeur retenue se lit d'un trait
  const byQuantity = new Float64Array(unique * nr);
  for (let i = 0; i < nr; i++) for (let k = 0; k < unique; k++) byQuantity[k * nr + i] = data[i * unique + k];
  const mid = new Float64Array(unique), radius = new Float64Array(unique);
  const centre = new Float64Array(nr), half = new Float64Array(nr);
  const parts = Math.ceil(block / part), centres = new Float64Array(parts * nr), halves = new Float64Array(parts * nr);
  let lo, hi, fill = 0, records = 0;

  /** Toutes les grandeurs à l'état t (dans `mid`), extrêmes mis à jour. */
  const readState = (t) => {
    const o = t * nr;
    mid.fill(0);
    let i = 0;
    // quatre lignes à la fois : même somme, moins d'accès mémoire
    for (; i + 4 <= nr; i += 4) {
      const q0 = buf[o + i], q1 = buf[o + i + 1], q2 = buf[o + i + 2], q3 = buf[o + i + 3];
      const a0 = i * unique, a1 = a0 + unique, a2 = a1 + unique, a3 = a2 + unique;
      for (let k = 0; k < unique; k++) mid[k] += q0 * data[a0 + k] + q1 * data[a1 + k] + q2 * data[a2 + k] + q3 * data[a3 + k];
    }
    for (; i < nr; i++) for (let k = 0, a = i * unique, qi = buf[o + i]; k < unique; k++) mid[k] += qi * data[a + k];
    for (let k = 0; k < unique; k++) {
      if (mid[k] < lo[k]) lo[k] = mid[k];
      else if (mid[k] > hi[k]) hi[k] = mid[k];
    }
  };
  /** Intervalle de chaque coordonnée sur les états from…to − 1 : c ± h, rangés à partir de `at`. */
  const boundStates = (from, to, c, h, at) => {
    for (let i = 0; i < nr; i++) {
      let least = Infinity, most = -Infinity;
      for (let t = from; t < to; t++) {
        const x = buf[t * nr + i];
        if (x < least) least = x;
        if (x > most) most = x;
      }
      c[at + i] = 0.5 * (least + most);
      h[at + i] = 0.5 * (most - least);
    }
  };
  /** Intervalle de chaque grandeur sur les états from…to − 1 : mid ± radius. */
  const boundBlock = (from, to) => {
    boundStates(from, to, centre, half, 0);
    mid.fill(0);
    radius.fill(0);
    let i = 0;
    for (; i + 4 <= nr; i += 4) {
      const c0 = centre[i], c1 = centre[i + 1], c2 = centre[i + 2], c3 = centre[i + 3];
      const h0 = half[i], h1 = half[i + 1], h2 = half[i + 2], h3 = half[i + 3];
      const a0 = i * unique, a1 = a0 + unique, a2 = a1 + unique, a3 = a2 + unique;
      for (let k = 0; k < unique; k++) {
        const x = data[a0 + k], y = data[a1 + k], z = data[a2 + k], w = data[a3 + k];
        mid[k] += c0 * x + c1 * y + c2 * z + c3 * w;
        radius[k] += Math.abs(h0 * x) + Math.abs(h1 * y) + Math.abs(h2 * z) + Math.abs(h3 * w);
      }
    }
    for (; i < nr; i++) {
      for (let k = 0, a = i * unique; k < unique; k++) {
        mid[k] += centre[i] * data[a + k];
        radius[k] += Math.abs(half[i] * data[a + k]);
      }
    }
  };
  /** Même test que sur le bloc, pour la grandeur k et une partie du bloc : peut-elle dépasser les extrêmes ? */
  const canMove = (at, k) => {
    const c = dotRange(centres, at, byQuantity, k * nr, nr);
    const b = k * nr;
    let r = ROUNDING * Math.abs(c), r1 = 0, i = 0;
    for (; i + 4 <= nr; i += 4) {
      r += Math.abs(halves[at + i] * byQuantity[b + i]) + Math.abs(halves[at + i + 1] * byQuantity[b + i + 1]);
      r1 += Math.abs(halves[at + i + 2] * byQuantity[b + i + 2]) + Math.abs(halves[at + i + 3] * byQuantity[b + i + 3]);
    }
    for (; i < nr; i++) r += Math.abs(halves[at + i] * byQuantity[b + i]);
    r += r1;
    return c + r > hi[k] || c - r < lo[k];
  };
  const flush = () => {
    for (let t = sample >> 1; t < fill; t += sample) readState(t);
    for (let from = 0; from < fill; from += block) {
      const to = Math.min(fill, from + block);
      boundBlock(from, to);
      let split = false;
      for (let k = 0; k < unique; k++) {
        const r = radius[k] + ROUNDING * Math.abs(mid[k]);
        if (mid[k] + r <= hi[k] && mid[k] - r >= lo[k]) continue;
        if (!split) {
          for (let j = 0; j * part < to - from; j++) boundStates(from + j * part, Math.min(to, from + (j + 1) * part), centres, halves, j * nr);
          split = true;
        }
        for (let j = 0, t0 = from; t0 < to; j++, t0 += part) {
          if (!canMove(j * nr, k)) continue;
          for (let t = t0; t < Math.min(to, t0 + part); t++) {
            const s = dotRange(buf, t * nr, byQuantity, k * nr, nr);
            if (s < lo[k]) lo[k] = s;
            else if (s > hi[k]) hi[k] = s;
          }
        }
      }
    }
    records += fill;
    fill = 0;
  };
  return {
    start() {
      lo = new Float64Array(unique);
      hi = new Float64Array(unique);
      fill = records = 0;
    },
    add(q, dF, ground = []) {
      buf.set(q, fill * nr);
      if (dF.length) buf.set(dF, fill * nr + q.length);
      if (ground.length) buf.set(ground, fill * nr + q.length + dF.length);
      if (++fill === chunk) flush();
    },
    end() {
      flush();
      return { lo, hi, records };
    },
  };
}
