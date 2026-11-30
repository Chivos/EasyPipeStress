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
// Intégration : schéma implicite HHT-α (Hilber, Hughes & Taylor 1977), inconditionnellement
// stable, précis au second ordre, avec un léger amortissement numérique des hautes fréquences
// (α = −0,05) recommandé pour les problèmes de choc. Les contacts sont des ressorts linéaires
// par morceaux (fem/contact.js) ; à chaque pas, la zone de chaque contact est supposée, le
// système linéaire correspondant est résolu (formule de Woodbury sur les contacts actifs) et
// l'hypothèse est contrôlée, jusqu'à cohérence.

import { symmetricEigen, DenseLU } from '../core/linalg.js';
import { branch, zoneOf } from './contact.js';

const dotM = (a, b, m) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) if (m[i] !== 0) s += a[i] * m[i] * b[i];
  return s;
};

/**
 * Base réduite : modes propres et vecteurs de correction orthonormés.
 * @param sys    système de base (FeSystem) : raideur des supports linéaires, sans contact
 * @param modes  modes retenus [{ omega, phi }] (φ normés à la masse)
 * @param loads  charges des vecteurs de correction (Float64Array n) : M·r par direction, force unité par contact
 * @param depth  nombre de vecteurs par charge (défaut 1 : correction statique seule). Au-delà, suite
 *               de Ritz dépendant du chargement (Wilson) : w₁ = K⁻¹·b, wⱼ₊₁ = K⁻¹·M·wⱼ, qui étend
 *               vers les hautes fréquences la réponse à une force appliquée en ce point (chocs)
 * @returns {{ vectors: Float64Array[], omega: Float64Array, modal: number }} modal = nombre de modes propres
 */
export function reducedBasis(sys, modes, loads, depth = () => 1) {
  const mass = sys.lumpedMass();
  const n = sys.n;
  // chaque vecteur de correction w est suivi de K·w, connu sans assembler K :
  // w = K⁻¹·b − Σ cᵢ·φᵢ  ⇒  K·w = b − Σ cᵢ·ωᵢ²·M·φᵢ
  const ritz = [];
  // charges traitées niveau par niveau : les corrections statiques d'abord, puis leurs suites
  let queue = loads.map((b, k) => ({ b, left: Math.max(1, depth(k)) - 1 }));
  while (queue.length) {
    const next = [];
    for (const { b, left } of queue) {
      const w = sys.chol.solve(b);
      const kw = Float64Array.from(b);
      for (const md of modes) {
        const c = dotM(md.phi, w, mass);
        if (c === 0) continue;
        const w2 = md.omega * md.omega;
        for (let i = 0; i < n; i++) {
          w[i] -= c * md.phi[i];
          kw[i] -= c * w2 * mass[i] * md.phi[i];
        }
      }
      // orthogonalisation (Gram-Schmidt modifié, par rapport à la masse) aux vecteurs déjà retenus,
      // faite deux fois : les vecteurs d'une suite de Ritz sont presque colinéaires
      const norm0 = Math.sqrt(dotM(w, w, mass));
      for (let pass = 0; pass < 2; pass++) {
        for (const r of ritz) {
          const c = dotM(r.w, w, mass);
          for (let i = 0; i < n; i++) {
            w[i] -= c * r.w[i];
            kw[i] -= c * r.kw[i];
          }
        }
      }
      const norm = Math.sqrt(dotM(w, w, mass));
      // vecteur déjà représenté par les précédents (charges dépendantes) : écarté
      if (!(norm > 1e-9 * norm0) || !(norm > 0)) continue;
      for (let i = 0; i < n; i++) {
        w[i] /= norm;
        kw[i] /= norm;
      }
      ritz.push({ w, kw });
      if (left > 0) next.push({ b: Float64Array.from(w, (x, i) => mass[i] * x), left: left - 1 });
    }
    queue = next;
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

/** Coefficient α du schéma HHT : amortissement numérique des hautes fréquences. */
export const HHT_ALPHA = -0.05;
/** Intervalles encore intégrés à pas fin après le dernier changement d'état d'un contact. */
const SETTLE = 2;
/** Enregistrements réguliers par intervalle intégré à pas fin (en plus des pics d'effort de contact). */
const RECORDS = 4;

/**
 * Intégration du système réduit  q̈ᵢ + 2ξᵢωᵢ·q̇ᵢ + ωᵢ²·qᵢ + Σ_c ψ_cᵢ·ΔF_c = pᵢ(t).
 *
 * Pas adaptatif : le pas courant dt convient tant qu'aucun contact ne change d'état. Un choc sur
 * une butée raide dure bien moins qu'un pas ; l'intervalle où un contact change d'état, et les
 * suivants tant que le choc résonne, sont donc repris en `substeps` pas fins (choisis par
 * l'appelant pour résoudre la période de contact), le chargement étant interpolé linéairement.
 *
 * @param omega,xi   pulsations et amortissements réduits des m coordonnées
 * @param gamma      [3] Float64Array m : facteurs de participation par direction (φᵀ·M·r)
 * @param acc        [3] accélérogrammes (mm/s², Float64Array, pas dt) ou null
 * @param contacts   [{ law, psi: Float64Array m, d0, f0, k0 }] : loi (fem/contact.js), projection de
 *                   la direction du contact sur la base, déplacement et effort de l'état de départ,
 *                   raideur du contact déjà comptée dans le système de base (0 par défaut). Seul
 *                   l'écart à ce ressort linéaire est appliqué en effort : ΔP = F(d) − F₀ − k₀·(d − d₀)
 * @param substeps   nombre de pas fins par pas courant pendant les changements d'état
 * @param onStep     (q, dP) appelée à chaque état enregistré (coordonnées, écarts d'effort ΔP des
 *                   contacts) : fin de chaque pas courant, points réguliers des intervalles à pas
 *                   fin, instant du pic d'effort de chaque contact
 * @param initial    { q, v } facultatif : coordonnées et vitesses à t = 0 (défaut : repos). L'accélération
 *                   initiale est alors celle qui équilibre l'état donné.
 * @param onFrame    (q, total, t) facultative, pour rejouer le mouvement : coordonnées et effort
 *                   total de chaque contact à l'instant t, tous les `frameStride` pas courants et
 *                   un pas fin sur deux pendant les changements d'état (ordre chronologique)
 * @returns {{ steps, fineSteps, refined, iterations, unconverged, changes: number[], maxForce: number[] }}
 *          changes : changements d'état par contact ; maxForce : plus grand effort total par contact
 */
export function integrate({ omega, xi, gamma, acc, contacts, dt, steps, substeps = 1, alpha = HHT_ALPHA, onStep, onFrame = null, frameStride = 1, initial = null }) {
  const m = omega.length;
  const nc = contacts.length;
  const gam = 0.5 - alpha, beta = ((1 - alpha) * (1 - alpha)) / 4;
  const a1 = 1 + alpha;
  const kk = Float64Array.from(omega, (w) => w * w);
  const cc = Float64Array.from(omega, (w, i) => 2 * xi[i] * w);
  const psi = contacts.map((c) => c.psi);
  // lois des contacts : raideur et terme constant de chaque zone (1 à 4)
  const bk = new Float64Array(nc * 5), bf = new Float64Array(nc * 5);
  contacts.forEach((c, i) => {
    for (let z = 1; z <= 4; z++) {
      const br = branch(c.law, z);
      bk[i * 5 + z] = br.k;
      bf[i * 5 + z] = br.f0;
    }
  });
  // matrice dynamique diagonale d'un pas h : D = 1/(β·h²) + (1+α)·(c·γ/(β·h) + k), et
  // souplesse dynamique vue des contacts G = Ψ·D⁻¹·Ψᵀ
  const scheme = (h) => {
    const ib = 1 / (beta * h * h), gb = gam / (beta * h);
    const Dinv = Float64Array.from(kk, (k, i) => 1 / (ib + a1 * (cc[i] * gb + k)));
    const G = Array.from({ length: nc }, () => new Float64Array(nc));
    for (let a = 0; a < nc; a++) {
      for (let b = 0; b <= a; b++) {
        let s = 0;
        for (let i = 0; i < m; i++) s += psi[a][i] * Dinv[i] * psi[b][i];
        G[a][b] = s;
        G[b][a] = s;
      }
    }
    return { h, ib, gb, Dinv, G, factors: new Map() }; // factorisation du petit système par ensemble de contacts actifs
  };
  const n = nc ? Math.max(1, Math.round(substeps)) : 1;
  const coarse = scheme(dt);
  const fine = n > 1 ? scheme(dt / n) : coarse;

  const q = new Float64Array(m), v = new Float64Array(m), acl = new Float64Array(m);
  const rhs = new Float64Array(m), ut = new Float64Array(m), vt = new Float64Array(m), sol = new Float64Array(m);
  const zone = Int8Array.from(contacts, (c) => zoneOf(c.law, c.d0));
  const zone0 = new Int8Array(nc);
  const k0 = Float64Array.from(contacts, (c) => c.k0 ?? 0); // raideur déjà dans le système de base
  const dF = new Float64Array(nc); // écart d'effort ΔP de chaque contact au ressort du système de base
  const total = Float64Array.from(contacts, (c) => c.f0); // effort total de chaque contact
  const fc = new Float64Array(m); // Ψᵀ·ΔP à l'instant courant
  const pOld = new Float64Array(m); // chargement à l'instant courant
  const gz = new Float64Array(nc), kz = new Float64Array(nc);
  const changes = new Array(nc).fill(0);
  const maxForce = contacts.map((c) => Math.abs(c.f0));
  let iterations = 0, unconverged = 0, fineSteps = 0, refined = 0;

  /** Un pas de taille S.h vers le chargement pNew ; renvoie 1 si un contact a changé d'état, 2 sans convergence. */
  const advance = (S, pNew) => {
    const h = S.h, { ib, gb, Dinv } = S;
    // second membre : chargement pondéré, termes de l'instant précédent, prédicteurs de Newmark
    for (let i = 0; i < m; i++) {
      const u = q[i] + h * v[i] + h * h * (0.5 - beta) * acl[i];
      const w = v[i] + h * (1 - gam) * acl[i];
      rhs[i] = a1 * pNew[i] - alpha * pOld[i] + alpha * (cc[i] * v[i] + kk[i] * q[i] + fc[i]) + ib * u + a1 * cc[i] * (gb * u - w);
      ut[i] = u;
      vt[i] = w;
    }
    let ok = nc === 0;
    if (ok) for (let i = 0; i < m; i++) sol[i] = rhs[i] * Dinv[i];
    else zone0.set(zone);
    // recherche de l'état des contacts à la fin du pas : zones supposées, résolution, contrôle
    for (let it = 0; it < 30 && !ok; it++) {
      iterations++;
      let na = 0, key = '';
      for (let c = 0; c < nc; c++) {
        const o = c * 5 + zone[c];
        // écart au ressort de base : ΔP = (k_z − k₀)·(d − d₀) + g_z, nul dans la zone de départ
        kz[c] = bk[o] - k0[c];
        gz[c] = bk[o] * contacts[c].d0 + bf[o] - contacts[c].f0;
        if (kz[c] !== 0) {
          na++;
          key += `${c}:${zone[c]},`;
        }
      }
      // (D + (1+α)·Ψᵀ·K′_z·Ψ)·q = rhs − (1+α)·Ψᵀ·g_z
      for (let i = 0; i < m; i++) {
        let s = rhs[i];
        for (let c = 0; c < nc; c++) if (gz[c] !== 0) s -= a1 * psi[c][i] * gz[c];
        sol[i] = s * Dinv[i];
      }
      if (na) {
        // formule de Woodbury sur les contacts actifs
        let lu = S.factors.get(key);
        if (!lu) {
          const act = [];
          for (let c = 0; c < nc; c++) if (kz[c] !== 0) act.push(c);
          const M = new Float64Array(na * na);
          for (let a = 0; a < na; a++) for (let b = 0; b < na; b++) M[a * na + b] = S.G[act[a]][act[b]] + (a === b ? 1 / (a1 * kz[act[a]]) : 0);
          lu = { lu: new DenseLU(M, na), act, t: new Float64Array(na) };
          S.factors.set(key, lu);
        }
        const { act, t } = lu;
        for (let a = 0; a < na; a++) {
          let s = 0;
          const pc = psi[act[a]];
          for (let i = 0; i < m; i++) s += pc[i] * sol[i];
          t[a] = s;
        }
        const lam = lu.lu.solve(t);
        for (let a = 0; a < na; a++) {
          const pc = psi[act[a]], l = lam[a];
          for (let i = 0; i < m; i++) sol[i] -= Dinv[i] * pc[i] * l;
        }
      }
      // contrôle des zones supposées ; deux zones de même raideur et de même terme constant
      // sont équivalentes (zones 2 et 3 d'un jeu)
      ok = true;
      for (let c = 0; c < nc; c++) {
        const pc = psi[c];
        let d = contacts[c].d0;
        for (let i = 0; i < m; i++) d += pc[i] * sol[i];
        const z = zoneOf(contacts[c].law, d);
        if (z !== zone[c]) {
          if (bk[c * 5 + z] !== bk[c * 5 + zone[c]] || bf[c * 5 + z] !== bf[c * 5 + zone[c]]) ok = false;
          zone[c] = z;
        }
      }
    }
    if (!ok) unconverged++;
    // efforts des contacts cohérents avec les zones finales
    let changed = ok ? 0 : 2;
    if (nc) {
      fc.fill(0);
      for (let c = 0; c < nc; c++) {
        const pc = psi[c];
        let d = contacts[c].d0;
        for (let i = 0; i < m; i++) d += pc[i] * sol[i];
        const o = c * 5 + zone[c], o0 = c * 5 + zone0[c];
        total[c] = bk[o] * d + bf[o];
        dF[c] = total[c] - contacts[c].f0 - k0[c] * (d - contacts[c].d0);
        // dans la zone du système de base, l'écart est nul par construction (pas d'arrondi résiduel)
        if (bk[o] === k0[c] && bk[o] * contacts[c].d0 + bf[o] === contacts[c].f0) dF[c] = 0;
        if (dF[c] !== 0) for (let i = 0; i < m; i++) fc[i] += pc[i] * dF[c];
        if (bk[o] !== bk[o0] || bf[o] !== bf[o0]) changed ||= 1;
      }
    }
    for (let i = 0; i < m; i++) {
      const an = (sol[i] - ut[i]) * ib;
      v[i] = vt[i] + gam * h * an;
      acl[i] = an;
      q[i] = sol[i];
    }
    pOld.set(pNew);
    return changed;
  };
  const count = () => {
    for (let c = 0; c < nc; c++) {
      const o = c * 5 + zone[c], o0 = c * 5 + zone0[c];
      if (bk[o] !== bk[o0] || bf[o] !== bf[o0]) changes[c]++;
      const a = Math.abs(total[c]);
      if (a > maxForce[c]) maxForce[c] = a;
    }
  };

  // chargement modal aux instants des accélérogrammes
  const pA = new Float64Array(m), pB = new Float64Array(m), pj = new Float64Array(m);
  const load = (step, out) => {
    out.fill(0);
    for (let d = 0; d < 3; d++) {
      if (!acc[d]) continue;
      const a = acc[d][step], g = gamma[d];
      for (let i = 0; i < m; i++) out[i] -= g[i] * a;
    }
  };
  load(0, pA);
  pOld.set(pA);
  if (initial) {
    // départ hors du repos : état des contacts et accélération cohérents avec q₀ et q̇₀
    if (initial.q) q.set(initial.q);
    if (initial.v) v.set(initial.v);
    for (let c = 0; c < nc; c++) {
      let d = contacts[c].d0;
      for (let i = 0; i < m; i++) d += psi[c][i] * q[i];
      zone[c] = zoneOf(contacts[c].law, d);
      const o = c * 5 + zone[c];
      total[c] = bk[o] * d + bf[o];
      dF[c] = total[c] - contacts[c].f0 - k0[c] * (d - contacts[c].d0);
      if (dF[c] !== 0) for (let i = 0; i < m; i++) fc[i] += psi[c][i] * dF[c];
      maxForce[c] = Math.max(maxForce[c], Math.abs(total[c]));
    }
    for (let i = 0; i < m; i++) acl[i] = pA[i] - cc[i] * v[i] - kk[i] * q[i] - fc[i];
  }
  // sauvegarde de l'état avant un pas courant, pour le reprendre à pas fin
  const keep = { q: new Float64Array(m), v: new Float64Array(m), acl: new Float64Array(m), fc: new Float64Array(m), dF: new Float64Array(nc), total: new Float64Array(nc), zone: new Int8Array(nc) };
  const save = () => (keep.q.set(q), keep.v.set(v), keep.acl.set(acl), keep.fc.set(fc), keep.dF.set(dF), keep.total.set(total), keep.zone.set(zone));
  const restore = () => (q.set(keep.q), v.set(keep.v), acl.set(keep.acl), fc.set(keep.fc), dF.set(keep.dF), total.set(keep.total), zone.set(keep.zone), pOld.set(pA));
  // état au pic d'effort de chaque contact dans l'intervalle en cours
  const peak = new Float64Array(nc), peakAt = new Int32Array(nc);
  const snap = contacts.map(() => ({ q: new Float64Array(m), dF: new Float64Array(nc) }));
  const stride = Math.max(1, Math.ceil(n / RECORDS));
  let hot = 0;
  for (let step = 1; step <= steps; step++) {
    load(step, pB);
    let refine = n > 1 && hot > 0;
    if (!refine) {
      if (n > 1) save();
      const changed = advance(coarse, pB);
      if (changed && n > 1) {
        restore();
        refine = true;
      } else {
        count();
        onStep?.(q, dF);
        if (onFrame && step % frameStride === 0) onFrame(q, total, step * dt);
      }
    }
    if (refine) {
      refined++;
      let any = false;
      for (let c = 0; c < nc; c++) {
        peak[c] = Math.abs(total[c]);
        peakAt[c] = 0;
      }
      for (let j = 1; j <= n; j++) {
        const w = j / n;
        for (let i = 0; i < m; i++) pj[i] = pA[i] + w * (pB[i] - pA[i]);
        if (advance(fine, j === n ? pB : pj)) any = true;
        fineSteps++;
        count();
        const rec = j % stride === 0 || j === n;
        for (let c = 0; c < nc; c++) {
          const a = Math.abs(total[c]);
          if (a > peak[c]) {
            peak[c] = a;
            peakAt[c] = rec ? 0 : j;
            if (!rec) {
              snap[c].q.set(q);
              snap[c].dF.set(dF);
            }
          }
        }
        if (rec) onStep?.(q, dF);
        if (onFrame && (j % 2 === 0 || j === n)) onFrame(q, total, (step - 1 + j / n) * dt);
      }
      for (let c = 0; c < nc; c++) if (peakAt[c] > 0) onStep?.(snap[c].q, snap[c].dF);
      hot = any ? SETTLE : hot - 1;
    }
    pA.set(pB);
  }
  return { steps, fineSteps, refined, iterations, unconverged, changes, maxForce };
}
