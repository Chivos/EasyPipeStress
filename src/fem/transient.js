// Intégration temporelle d'un système à contacts sur une base réduite.
//
// Base (méthode de superposition modale avec vecteurs de Ritz, Wilson, Yuan & Dickens 1982) :
//  - modes propres du système « de base » (supports linéaires, et contacts dans leur état de
//    départ : un appui en contact y est un ressort, un jeu ouvert n'y est pas) jusqu'à la
//    fréquence de coupure ;
//  - vecteurs de correction statique, un par direction d'excitation et un par contact : réponse
//    statique à la charge correspondante, privée de sa part modale. Ils restituent exactement la
//    réponse quasi statique des modes non retenus (l'équivalent de la masse manquante) et la
//    souplesse locale de la tuyauterie à chaque contact.
//  La base est orthonormée par rapport à la masse et découple la raideur : le système réduit
//  est diagonal, de pulsations ωᵢ ; seuls les contacts le couplent.
//
// Intégration : exacte pour la partie linéaire (chaque coordonnée est un oscillateur sous un
// chargement linéaire par pas : Nigam & Jennings 1969, analyse modale rapide de Wilson), l'écart
// d'effort des contacts étant appliqué à sa valeur moyenne sur le pas (schéma qui conserve
// l'énergie). Les contacts sont des ressorts linéaires par morceaux (fem/contact.js) ; à chaque pas
// leur état est cherché dans un petit système, à autant d'inconnues que de contacts (integrate).

import { symmetricEigen, DenseLU, dotRange } from '../core/linalg.js';
import { branch, zoneOf } from './contact.js';
import { contactDamping } from './contact-damping.js';

const dotM = (a, b, m) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) if (m[i] !== 0) s += a[i] * m[i] * b[i];
  return s;
};

/** Part d'un vecteur de correction, une fois orthogonalisé, sous laquelle il n'apporte plus rien. */
const NEGLIGIBLE = 1e-7;

/**
 * Base réduite : modes propres et vecteurs de correction orthonormés.
 * @param sys    système de base (FeSystem) : raideur des supports linéaires, sans contact
 * @param modes  modes retenus [{ omega, phi }] (φ normés à la masse)
 * @param loads  charges des vecteurs de correction (Float64Array n) : M·r par direction, force unité par contact
 * @param more   (rang de la charge, nombre de vecteurs qu'elle a déjà) → faut-il allonger sa suite ?
 *               Par défaut un vecteur par charge (correction statique seule). Au-delà, suite de Ritz
 *               dépendant du chargement (Wilson) : w₁ = K⁻¹·b, wⱼ₊₁ = K⁻¹·M·wⱼ, qui étend vers les
 *               hautes fréquences la réponse à une force appliquée en ce point (chocs)
 * @param added  (vecteur, rang de sa charge, pulsation) appelée à chaque vecteur de correction retenu ;
 *               pulsation : celle qu'aurait la tuyauterie vibrant selon ce vecteur (quotient de Rayleigh)
 * @returns {{ vectors: Float64Array[], omega: Float64Array, modal: number }} modal = nombre de modes propres
 */
export function reducedBasis(sys, modes, loads, { more = () => false, added = null } = {}) {
  const mass = sys.lumpedMass();
  const n = sys.n;
  // chaque vecteur de correction w est suivi de K·w, connu sans assembler K :
  // w = K⁻¹·b − Σ cᵢ·φᵢ  ⇒  K·w = b − Σ cᵢ·ωᵢ²·M·φᵢ
  const ritz = [];
  /** Vecteur de correction de la charge b, orthonormé aux précédents ; null s'ils le représentent déjà. */
  const correction = (b, k) => {
    const w = sys.chol.solve(b);
    const kw = Float64Array.from(b);
    // orthogonalisation par rapport à la masse (Gram-Schmidt modifié) aux modes et aux vecteurs déjà
    // retenus, faite deux fois : les vecteurs d'une suite de Ritz sont presque colinéaires
    const norm0 = Math.sqrt(dotM(w, w, mass));
    for (let pass = 0; pass < 2; pass++) {
      for (const md of modes) {
        const c = dotM(md.phi, w, mass);
        if (c === 0) continue;
        const w2 = md.omega * md.omega;
        for (let i = 0; i < n; i++) {
          w[i] -= c * md.phi[i];
          kw[i] -= c * w2 * mass[i] * md.phi[i];
        }
      }
      for (const r of ritz) {
        const c = dotM(r.w, w, mass);
        for (let i = 0; i < n; i++) {
          w[i] -= c * r.w[i];
          kw[i] -= c * r.kw[i];
        }
      }
    }
    // reste négligeable : la charge est déjà représentée, ce qui reste n'est que de l'arrondi
    const norm = Math.sqrt(dotM(w, w, mass));
    if (!(norm > NEGLIGIBLE * norm0)) return null;
    for (let i = 0; i < n; i++) {
      w[i] /= norm;
      kw[i] /= norm;
    }
    let stiffness = 0;
    for (let i = 0; i < n; i++) stiffness += w[i] * kw[i];
    ritz.push({ w, kw });
    added?.(w, k, Math.sqrt(Math.max(0, stiffness)));
    return w;
  };
  // niveau par niveau : les corrections statiques de toutes les charges d'abord, puis leurs suites
  let live = loads.map((b, k) => ({ k, depth: 1, last: correction(b, k) })).filter((s) => s.last);
  for (;;) {
    const grown = live.filter((s) => more(s.k, s.depth));
    if (!grown.length) break;
    for (const s of grown) {
      s.last = correction(s.last.map((x, i) => mass[i] * x), s.k);
      s.depth++;
    }
    live = live.filter((s) => s.last);
  }
  const vectors = modes.map((md) => md.phi);
  const omega = modes.map((md) => md.omega);
  if (ritz.length) {
    // raideur réduite des vecteurs de correction, puis pseudo-modes qui la diagonalisent
    const p = ritz.length;
    const Kr = Array.from({ length: p }, () => new Float64Array(p));
    for (let a = 0; a < p; a++) {
      for (let b = 0; b <= a; b++) {
        let s = 0;
        for (let i = 0; i < n; i++) s += ritz[a].w[i] * ritz[b].kw[i];
        Kr[a][b] = s;
        Kr[b][a] = s;
      }
    }
    const { values, vectors: Y } = symmetricEigen(Kr);
    for (let k = 0; k < p; k++) {
      if (!(values[k] > 0)) continue;
      const v = new Float64Array(n);
      for (let a = 0; a < p; a++) {
        const c = Y[k][a];
        if (c === 0) continue;
        const wa = ritz[a].w;
        for (let i = 0; i < n; i++) v[i] += c * wa[i];
      }
      vectors.push(v);
      omega.push(Math.sqrt(values[k]));
    }
  }
  return { vectors, omega: Float64Array.from(omega), modal: modes.length, mass };
}

/** Intervalles encore dépouillés à pas fin après le retour de tous les contacts à leur état de départ. */
const SETTLE = 2;
/** Enregistrements réguliers par intervalle intégré à pas fin (en plus des pics d'effort de contact). */
const RECORDS = 8;
/** Recherche de l'état des contacts : itérations simultanées, puis un seul contact modifié à la fois (jusqu'à la limite). */
const TOGETHER = 8, MAX_ITERATIONS = 200;
/** Pas fins entre deux images du mouvement rejoué : dix images par période de contact, à quarante pas par période. */
const FRAME_EVERY = 4;
/** Petits systèmes de contact gardés factorisés (un par ensemble de zones rencontré). */
const KEPT_SYSTEMS = 2048;

/**
 * Réponse exacte, sur un pas h, de l'oscillateur ü + 2ξω·u̇ + ω²·u = p, au repos au départ :
 *  - g, dg : déplacement et vitesse après une impulsion unité ;
 *  - s     : déplacement sous un effort unité constant (sa vitesse est g) ;
 *  - r     : déplacement sous un effort qui croît de 0 à 1 sur le pas (sa vitesse est s/h).
 * L'état à la fin d'un pas où l'effort varie linéairement de p₀ à p₁ s'en déduit :
 *   u₁ = (1 − ω²·s)·u₀ + g·v₀ + (s − r)·p₀ + r·p₁ ;  v₁ = −ω²·g·u₀ + dg·v₀ + (g − s/h)·p₀ + (s/h)·p₁
 * (mêmes coefficients que l'intégration de Nigam & Jennings, exactStep de signal.js, écrits pour rester
 * justes quand ω·h est très petit : coordonnée presque rigide, pas très fin).
 */
export function unitResponses(omega, xi, h) {
  const k = omega * omega;
  const z = Math.min(xi, 0.9999); // au-delà de l'amortissement critique, les formules changent de forme
  const a = 2 * z * omega;
  if (omega * h < 0.1) {
    // développement en puissances de h : g = Σ cₙ·hⁿ, cₙ₊₂ = −(a·(n+1)·cₙ₊₁ + k·cₙ)/((n+1)(n+2))
    let c0 = 0, c1 = 1, pow = 1; // cₙ, cₙ₊₁ et hⁿ
    let g = 0, dg = 0, s = 0, r = 0;
    for (let n = 0; n < 14; n++) {
      g += c0 * pow;
      dg += (n + 1) * c1 * pow;
      s += (c0 * pow * h) / (n + 1);
      r += (c0 * pow * h) / ((n + 1) * (n + 2));
      const c2 = -(a * (n + 1) * c1 + k * c0) / ((n + 1) * (n + 2));
      c0 = c1;
      c1 = c2;
      pow *= h;
    }
    return { g, dg, s, r };
  }
  const q = Math.sqrt(1 - z * z);
  const e = Math.exp(-z * omega * h), sn = Math.sin(omega * q * h), cs = Math.cos(omega * q * h);
  const g = (e * sn) / (omega * q);
  const dg = e * (cs - (z / q) * sn);
  const s = (1 - dg - a * g) / k;
  return { g, dg, s, r: (h - g - a * s) / (k * h) };
}

/**
 * Intégration du système réduit  q̈ᵢ + 2ξᵢωᵢ·q̇ᵢ + ωᵢ²·qᵢ + Σ_c ψ_cᵢ·ΔF_c = pᵢ(t).
 *
 * Partie linéaire : exacte (unitResponses), l'accélérogramme variant linéairement sur le pas. Il n'y
 * a ni amortissement numérique ni allongement des périodes, quel que soit le pas.
 * Contacts : l'écart ΔF au ressort du système de base est appliqué à sa valeur moyenne sur le pas,
 * F̄ = (ΔF₀ + ΔF₁)/2. Son travail F̄·(x₁ − x₀) est alors exactement l'énergie prise ou rendue par le
 * ressort tant que le contact reste sur la même branche de sa loi : le schéma ne crée pas d'énergie
 * et reste stable pour toute raideur de contact.
 *
 * Amortissement : ξᵢ est celui des modes de la configuration de départ, compris dans la partie exacte.
 * Quand un contact en sort, les modes de la tuyauterie changent et le taux doit s'appliquer aux nouveaux
 * (`damping`, contact-damping.js). La partie exacte est alors prise sans amortissement, et C·q̇ appliqué
 * en effort constant sur le pas, à la vitesse moyenne (q₁ − q₀)/h prévue avec les efforts de contact du
 * début du pas. Essais de vibration libre : stable dès 4 pas par période de contact jusqu'à 50 %
 * d'amortissement ; l'application en prend 40. Garder les ξᵢ et n'appliquer que l'écart serait imprécis :
 * l'amortissement d'une ligne en l'air serait la petite différence de deux grands termes.
 *
 * Un pas se résout dans l'espace des contacts : x₁ = x_p − S·F̄, où x_p est le déplacement des
 * contacts sans écart d'effort et S = Ψ·diag(s)·Ψᵀ leur souplesse sur le pas ; la zone de chaque
 * contact est supposée, ΔF₁ en est déduit, et l'hypothèse est contrôlée jusqu'à cohérence.
 *
 * Pas adaptatif : dans l'état de départ (ΔF nul) le pas courant dt est exact. Un choc sur une butée
 * raide dure bien moins qu'un pas : tout intervalle où un contact quitte son état de départ est repris
 * en `substeps` pas fins (choisis par l'appelant pour résoudre la période de contact), et le pas reste
 * fin tant qu'un contact est hors de cet état, puis pendant SETTLE intervalles.
 *
 * @param omega,xi   pulsations et amortissements réduits des m coordonnées
 * @param gamma      [3] Float64Array m : facteurs de participation par direction (φᵀ·M·r)
 * @param acc        [3] accélérogrammes (mm/s², Float64Array, pas dt) ou null
 * @param contacts   [{ law, psi: Float64Array m, d0, f0, k0 }] : loi (fem/contact.js), projection de
 *                   la direction du contact sur la base, déplacement et effort de l'état de départ,
 *                   raideur du contact déjà comptée dans le système de base (0 par défaut). Seul
 *                   l'écart à ce ressort linéaire est appliqué en effort : ΔF = F(d) − f0 − k0·(d − d0)
 * @param substeps   nombre de pas fins par pas courant quand un contact n'est pas dans son état de départ
 * @param damping    loi d'amortissement (fitDamping) : le taux suit alors les modes de la configuration du
 *                   moment ; absente, l'amortissement reste celui de la configuration de départ
 * @param onStep     (q, dF, ground) appelée à chaque état enregistré (coordonnées, écarts d'effort ΔF
 *                   des contacts, accélération du sol dans chaque direction excitée) : fin de chaque
 *                   pas courant, points réguliers des intervalles à pas fin, instant du pic d'effort
 *                   de chaque contact
 * @param initial    { q, v } facultatif : coordonnées et vitesses à t = 0 (défaut : repos)
 * @param onFrame    (q, total, t) facultative, pour rejouer le mouvement : coordonnées et effort
 *                   total de chaque contact à l'instant t, tous les `frameStride` pas courants et
 *                   un pas fin sur quatre dans les intervalles à pas fin (ordre chronologique)
 * @returns {{ steps, fineSteps, refined, iterations, unconverged, changes: number[], maxForce: number[], energy }}
 *          changes : changements d'état par contact ; maxForce : plus grand effort total par contact ;
 *          energy : { defect, peak } : énergie créée ou perdue par le calcul aux changements de
 *          branche des contacts (somme des écarts), et plus grande énergie mécanique de la réponse
 */
export function integrate({ omega, xi, gamma, acc, contacts, dt, steps, substeps = 1, damping = null, onStep, onFrame = null, frameStride = 1, initial = null }) {
  const m = omega.length, nc = contacts.length;
  const n = nc ? Math.max(1, Math.round(substeps)) : 1;
  const laws = contacts.map(relativeLaw);
  const psi = new Float64Array(nc * m);
  contacts.forEach((c, k) => psi.set(c.psi, k * m));
  const coarse = stepScheme(omega, xi, psi, nc, dt);
  const fine = n > 1 ? stepScheme(omega, xi, psi, nc, dt / n) : coarse;
  const damper = damping?.length && nc ? contactDamping({ omega, fit: damping, psi, nc, kappa: (c, z) => laws[c].kappa[z] }) : null;
  if (damper) for (const S of new Set([coarse, fine])) S.free = stepScheme(omega, new Float64Array(m), psi, nc, S.h);

  // état courant et état à la fin du pas essayé : coordonnées, vitesses ; par contact, variation de
  // déplacement x depuis l'état de départ, écart d'effort ΔF, branche de la loi ; push : Ψᵀ·ΔF
  const state = () => ({ q: new Float64Array(m), v: new Float64Array(m), x: new Float64Array(nc), dF: new Float64Array(nc), push: new Float64Array(m), zone: Int8Array.from(laws, (l) => l.zone0) });
  let now = state(), next = state();
  const total = Float64Array.from(contacts, (c) => c.f0); // effort total de chaque contact
  const free = new Float64Array(nc); // déplacement des contacts à la fin du pas, sans effort nouveau
  const mean = new Float64Array(nc); // effort moyen F̄ de chaque contact sur le pas
  const speed = new Float64Array(m), drag = new Float64Array(m); // amortissement hors de l'état de départ : vitesse moyenne du pas, effort
  const solver = contactSolver(laws);
  const changes = new Array(nc).fill(0);
  const maxForce = contacts.map((c) => Math.abs(c.f0));
  let fineSteps = 0, refined = 0, unconverged = 0, defect = 0, peakEnergy = 0;

  /** Efforts des contacts projetés sur la base : Ψᵀ·ΔF. */
  const project = (dF, out) => {
    out.fill(0);
    for (let c = 0; c < nc; c++) {
      const f = dF[c];
      if (f !== 0) for (let i = 0, o = c * m; i < m; i++) out[i] += psi[o + i] * f;
    }
  };
  /** Pas de `now` vers `next` sous un chargement modal allant linéairement de p0 à p1. */
  const advance = (scheme, p0, p1) => {
    const current = damper?.at(now.zone); // configuration des contacts, si ce n'est plus celle de départ
    const S = current ? scheme.free : scheme;
    const { A, B, C, D, Av, Bv, Cv, Dv } = S;
    const { q, v, x, dF } = now, { q: q1, v: v1, x: x1, dF: dF1 } = next;
    for (let i = 0; i < m; i++) {
      const u = q[i], w = v[i], a = p0[i], b = p1[i];
      q1[i] = A[i] * u + B[i] * w + C[i] * a + D[i] * b;
      v1[i] = Av[i] * u + Bv[i] * w + Cv[i] * a + Dv[i] * b;
    }
    if (!nc) return;
    if (current) {
      // vitesse moyenne du pas, prévue avec les efforts de contact du début du pas
      for (let i = 0; i < m; i++) speed[i] = (q1[i] - S.s[i] * now.push[i] - q[i]) / S.h;
      damper.apply(current, speed, drag);
      for (let i = 0; i < m; i++) {
        q1[i] -= S.s[i] * drag[i];
        v1[i] -= S.g[i] * drag[i];
      }
    }
    for (let c = 0; c < nc; c++) {
      let s = dotRange(psi, c * m, q1, 0, m);
      for (let b = 0; b < nc; b++) if (dF[b] !== 0) s -= S.half[c * nc + b] * dF[b];
      free[c] = s;
    }
    next.zone.set(now.zone);
    if (!solver.solve(S, free, next)) unconverged++;
    project(dF1, next.push);
    let acting = false;
    for (let c = 0; c < nc; c++) {
      mean[c] = 0.5 * (dF[c] + dF1[c]);
      if (dF[c] !== 0 || dF1[c] !== 0) acting = true;
    }
    if (!acting) return;
    for (let i = 0; i < m; i++) {
      const f = 0.5 * (now.push[i] + next.push[i]);
      q1[i] -= S.s[i] * f;
      v1[i] -= S.g[i] * f;
    }
  };
  /** Le pas essayé est retenu : changements d'état, efforts maximaux, bilan d'énergie. */
  const accept = () => {
    for (let c = 0; c < nc; c++) {
      const l = laws[c], z0 = now.zone[c], z1 = next.zone[c];
      if (!l.same(z0, z1)) {
        changes[c]++;
        defect += Math.abs(mean[c] * (next.x[c] - now.x[c]) - (l.energy(z1, next.x[c]) - l.energy(z0, now.x[c])));
      }
      total[c] = l.force(z1, next.x[c]);
      const a = Math.abs(total[c]);
      if (a > maxForce[c]) maxForce[c] = a;
    }
    [now, next] = [next, now];
  };
  /** Un contact au moins s'écarte-t-il du ressort du système de base ? Sinon le pas courant est exact. */
  const away = (st) => laws.some((l, c) => !l.linear[st.zone[c]]);

  // chargement modal aux instants des accélérogrammes
  let pA = new Float64Array(m), pB = new Float64Array(m), pj = new Float64Array(m), pk = new Float64Array(m);
  const load = (step, out) => {
    out.fill(0);
    for (let d = 0; d < 3; d++) {
      if (!acc[d]) continue;
      const a = acc[d][step], g = gamma[d];
      for (let i = 0; i < m; i++) out[i] -= g[i] * a;
    }
  };
  // accélération du sol dans les directions excitées, à la fraction w du pas courant
  const shaken = [0, 1, 2].filter((d) => gamma[d]);
  const ground = new Float64Array(shaken.length);
  const groundAt = (step, w) => {
    shaken.forEach((d, i) => (ground[i] = acc[d] ? acc[d][step - 1] + w * (acc[d][step] - acc[d][step - 1]) : 0));
    return ground;
  };
  load(0, pA);
  if (initial) {
    // départ hors du repos : état des contacts cohérent avec les coordonnées données
    if (initial.q) now.q.set(initial.q);
    if (initial.v) now.v.set(initial.v);
    laws.forEach((l, c) => {
      let x = 0;
      for (let i = 0; i < m; i++) x += psi[c * m + i] * now.q[i];
      const z = l.zoneAt(x);
      now.x[c] = x;
      now.zone[c] = z;
      now.dF[c] = l.gap(z, x);
      total[c] = l.force(z, x);
      maxForce[c] = Math.max(maxForce[c], Math.abs(total[c]));
    });
    project(now.dF, now.push);
  }
  // état au pic d'effort de chaque contact dans l'intervalle en cours
  const peak = new Float64Array(nc), peakAt = new Int32Array(nc);
  const snap = contacts.map(() => ({ q: new Float64Array(m), dF: new Float64Array(nc) }));
  const stride = Math.max(1, Math.ceil(n / RECORDS));
  let hot = n > 1 && away(now) ? 1 : 0;
  for (let step = 1; step <= steps; step++) {
    load(step, pB);
    let refine = hot > 0;
    if (!refine) {
      advance(coarse, pA, pB);
      refine = n > 1 && away(next);
      if (!refine) {
        accept();
        onStep?.(now.q, now.dF, groundAt(step, 1));
        if (onFrame && step % frameStride === 0) onFrame(now.q, total, step * dt);
      }
    }
    if (refine) {
      refined++;
      for (let c = 0; c < nc; c++) {
        peak[c] = Math.abs(total[c]);
        peakAt[c] = 0;
      }
      let left = false; // un contact hors de son état de départ pendant l'intervalle
      pj.set(pA);
      for (let j = 1; j <= n; j++) {
        const w = j / n;
        for (let i = 0; i < m; i++) pk[i] = pA[i] + w * (pB[i] - pA[i]);
        advance(fine, pj, pk);
        accept();
        [pj, pk] = [pk, pj];
        fineSteps++;
        if (!left) left = away(now);
        const rec = j % stride === 0 || j === n;
        for (let c = 0; c < nc; c++) {
          const a = Math.abs(total[c]);
          if (a <= peak[c]) continue;
          peak[c] = a;
          peakAt[c] = rec ? 0 : j;
          if (!rec) {
            snap[c].q.set(now.q);
            snap[c].dF.set(now.dF);
          }
        }
        if (rec) onStep?.(now.q, now.dF, groundAt(step, w));
        if (onFrame && (j % FRAME_EVERY === 0 || j === n)) onFrame(now.q, total, (step - 1 + w) * dt);
      }
      for (let c = 0; c < nc; c++) if (peakAt[c] > 0) onStep?.(snap[c].q, snap[c].dF, groundAt(step, peakAt[c] / n));
      hot = left ? SETTLE : hot - 1;
    }
    if (nc) {
      let e = 0;
      for (let i = 0; i < m; i++) e += now.v[i] * now.v[i] + omega[i] * omega[i] * now.q[i] * now.q[i];
      e *= 0.5;
      for (let c = 0; c < nc; c++) e += laws[c].energy(now.zone[c], now.x[c]);
      if (e > peakEnergy) peakEnergy = e;
    }
    [pA, pB] = [pB, pA];
  }
  return { steps, fineSteps, refined, iterations: solver.count(), unconverged, changes, maxForce, energy: { defect, peak: peakEnergy } };
}

/**
 * Loi d'un contact rapportée à son état de départ : x = d − d0 (variation de déplacement) et écart
 * d'effort au ressort du système de base, ΔF = κ_z·x + c_z dans chaque zone z (1 à 4). ΔF est nul
 * dans la zone de départ (et dans une zone de même raideur et de même terme constant).
 */
function relativeLaw({ law, d0, f0, k0 = 0 }) {
  const zoneAt = (x) => zoneOf(law, d0 + x);
  const kz = new Float64Array(5), kappa = new Float64Array(5), shift = new Float64Array(5), f = new Float64Array(5), e = new Float64Array(5);
  for (let z = 1; z <= 4; z++) {
    const br = branch(law, z);
    kz[z] = br.k;
    f[z] = br.f0;
    kappa[z] = br.k - k0;
    shift[z] = br.k * d0 + br.f0 - f0;
  }
  const zone0 = zoneAt(0);
  // énergie du contact (primitive de ΔF, nulle au départ) : constante de chaque zone, par continuité
  const primitive = (z, x) => 0.5 * kappa[z] * x * x + shift[z] * x + e[z];
  const limits = [law.d1, 0, law.d2]; // entre les zones 1-2, 2-3 et 3-4
  const join = (from, to) => {
    const x = limits[Math.min(from, to) - 1] - d0;
    if (Number.isFinite(x)) e[to] = primitive(from, x) - primitive(to, x);
  };
  for (let z = zone0; z < 4; z++) join(z, z + 1);
  for (let z = zone0; z > 1; z--) join(z, z - 1);
  return {
    zone0,
    kappa,
    shift,
    zoneAt,
    same: (a, b) => a === b || (kz[a] === kz[b] && f[a] === f[b]),
    linear: kappa.map((k, z) => (k === 0 && shift[z] === 0 ? 1 : 0)), // zones où ΔF est nul
    gap: (z, x) => kappa[z] * x + shift[z],
    force: (z, x) => kz[z] * (d0 + x) + f[z],
    energy: primitive,
  };
}

/** Coefficients d'un pas h : partie linéaire (exacte) et moitié de la souplesse S des contacts. */
function stepScheme(omega, xi, psi, nc, h) {
  const m = omega.length;
  const names = ['A', 'B', 'C', 'D', 'Av', 'Bv', 'Cv', 'Dv', 's', 'g'];
  const S = Object.fromEntries(names.map((k) => [k, new Float64Array(m)]));
  for (let i = 0; i < m; i++) {
    const k = omega[i] * omega[i];
    const { g, dg, s, r } = unitResponses(omega[i], xi[i], h);
    S.A[i] = 1 - k * s;
    S.B[i] = g;
    S.C[i] = s - r;
    S.D[i] = r;
    S.Av[i] = -k * g;
    S.Bv[i] = dg;
    S.Cv[i] = g - s / h;
    S.Dv[i] = s / h;
    S.s[i] = s;
    S.g[i] = g;
  }
  S.h = h;
  S.half = new Float64Array(nc * nc);
  for (let a = 0; a < nc; a++) {
    for (let b = 0; b <= a; b++) {
      let sum = 0;
      for (let i = 0; i < m; i++) sum += psi[a * m + i] * S.s[i] * psi[b * m + i];
      S.half[a * nc + b] = S.half[b * nc + a] = 0.5 * sum;
    }
  }
  S.factors = new Map(); // petits systèmes factorisés, par ensemble de zones
  S.last = null;
  return S;
}

/**
 * État des contacts à la fin d'un pas : zones, déplacements x et écarts d'effort ΔF vérifiant
 * x = y − ½S·ΔF et ΔF = κ_z·x + c_z, chaque x étant dans la zone supposée. Les zones sont d'abord
 * corrigées toutes à la fois ; si cela tourne en rond, une seule l'est à chaque itération, la première
 * incohérente (règle de Murty : pas de cycle quand la solution est unique, ce qui est le cas ici,
 * l'effort de chaque contact ne diminuant jamais quand il s'enfonce).
 */
function contactSolver(laws) {
  const nc = laws.length;
  let iterations = 0;
  /** Petit système des contacts dont l'écart dépend du déplacement (κ ≠ 0), pour les zones supposées. */
  const factorize = (S, zone) => {
    const same = S.last && S.last.zone.every((z, c) => z === zone[c]);
    if (same) return S.last;
    const key = String.fromCharCode(...zone.map((z) => 48 + z));
    let f = S.factors.get(key);
    if (!f) {
      const act = [];
      for (let c = 0; c < nc; c++) if (laws[c].kappa[zone[c]] !== 0) act.push(c);
      const na = act.length;
      const M = new Float64Array(na * na);
      for (let a = 0; a < na; a++) for (let b = 0; b < na; b++) M[a * na + b] = S.half[act[a] * nc + act[b]] + (a === b ? 1 / laws[act[a]].kappa[zone[act[a]]] : 0);
      const fixed = laws.map((l, c) => c).filter((c) => laws[c].kappa[zone[c]] === 0 && laws[c].shift[zone[c]] !== 0); // écart constant
      f = { zone: Int8Array.from(zone), act, fixed, lu: na ? new DenseLU(M, na) : null, t: new Float64Array(na) };
      if (S.factors.size >= KEPT_SYSTEMS) S.factors.clear();
      S.factors.set(key, f);
    }
    S.last = f;
    return f;
  };
  const solve = (S, y, { x, dF, zone }) => {
    for (let it = 0; it < MAX_ITERATIONS; it++) {
      iterations++;
      const { act, fixed, lu, t } = factorize(S, zone);
      dF.fill(0);
      for (const c of fixed) dF[c] = laws[c].shift[zone[c]];
      if (lu) {
        for (let a = 0; a < act.length; a++) {
          const c = act[a], z = zone[c];
          let s = y[c] + laws[c].shift[z] / laws[c].kappa[z];
          for (const b of fixed) s -= S.half[c * nc + b] * dF[b];
          t[a] = s;
        }
        const sol = lu.solve(t);
        for (let a = 0; a < act.length; a++) dF[act[a]] = sol[a];
      }
      // contrôle des zones supposées ; deux zones de même loi (zones 2 et 3 d'un jeu) sont équivalentes
      let ok = true;
      for (let c = 0; c < nc; c++) {
        let s = y[c];
        for (let b = 0; b < nc; b++) if (dF[b] !== 0) s -= S.half[c * nc + b] * dF[b];
        x[c] = s;
        if (!ok && it >= TOGETHER) continue;
        const z = laws[c].zoneAt(s);
        if (z === zone[c]) continue;
        if (!laws[c].same(z, zone[c])) ok = false;
        zone[c] = z;
      }
      if (ok) return true;
    }
    return false;
  };
  return { solve, count: () => iterations };
}
