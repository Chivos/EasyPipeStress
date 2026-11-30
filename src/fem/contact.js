// Contacts des supports pour le solveur non linéaire : raideur par zones.
//
// Chaque contact agit suivant une direction `dir` au nœud du support. Le
// déplacement d de la tuyauterie le long de cette direction (déplacement imposé
// du support déduit) est découpé en quatre zones par d₁ ≤ 0 ≤ d₂, chacune avec sa
// raideur :
//     zone 1 : d < d₁        raideur k₁
//     zone 2 : d₁ ≤ d < 0    raideur k₂
//     zone 3 : 0 ≤ d < d₂    raideur k₃
//     zone 4 : d₂ ≤ d        raideur k₄
// L'effort exercé par la tuyauterie sur le support, F(d), est continu, nul en
// d = 0 et de pente k dans chaque zone : le problème reste linéaire par morceaux.
// C'est le modèle des supports non linéaires du logiciel de comparaison.
//
//   appui simple (tuyauterie posée)   d₁ = 0        k₁ rigide : n'agit que contre la descente
//   jeu de part et d'autre            d₁ = −j₋, d₂ = +j₊   k₁ = k₄ rigides, k₂ = k₃ = 0
//                                     (jeux différents de chaque côté ; un côté sans butée : raideur nulle)
//   butées d'un support à ressort     courses basse et haute, k₁ = k₄ rigides
//                                     (le ressort lui-même reste un ressort linéaire)
//   blocage dans les deux sens        k₁ = k₂ = k₃ = k₄ : linéaire ; contact seulement
//                                     s'il frotte (sinon il reste un ressort ordinaire)
//
// Frottement (coefficient μ du support) : chaque contact frotte pour son compte, de
// μ fois sa propre réaction quand il glisse, dans le plan perpendiculaire à sa
// direction (le plan horizontal pour un appui simple). La force s'oppose au
// glissement de la tuyauterie sur le contact, compté depuis la position de montage.
// Quand d'autres contacts du même nœud agissent (le guide d'un appui guidé, ou un
// autre support saisi au même nœud), le glissement ne se fait plus que dans les
// directions qu'ils laissent libres, plus le jeu qu'ils ont laissé parcourir avant
// de se fermer : leur déformation élastique n'est pas un glissement. Un support à
// deux directions frotte ainsi comme deux supports saisis séparément au même nœud,
// et les deux frottements s'ajoutent suivant l'axe du tube. La force est produite
// par une raideur ajoutée dans les directions libres, ajustée par le solveur
// (fem/nonlinear.js, fem/friction.js).

import { rigidStiffness } from '../components/support.js';
import { vec, DenseLU } from '../core/linalg.js';

// Frottement : critère de convergence et raideur d'adhérence.
//  - ratio : écart relatif admis entre la force de frottement calculée et sa limite μ·|R| ;
//  - kMax : raideur (N/mm) d'un contact qui adhère : il ne glisse pas tant que la force
//    reste sous la limite. Valeur du logiciel de comparaison (10⁷ lb/in), pour des
//    résultats comparables en adhérence.
export const FRICTION = { ratio: 1e-6, kMax: 1.75e6 };

/**
 * Base orthonormée des directions laissées libres par des blocages de directions
 * `normals` (unitaires, quelconques) : 2 vecteurs pour une direction bloquée, 1 pour
 * deux, aucun pour trois.
 */
export function freeBasis(normals) {
  // base des directions bloquées (Gram-Schmidt)
  const q = [];
  for (const n of normals) {
    let v = [...n];
    for (const e of q) v = vec.sub(v, vec.scale(e, vec.dot(v, e)));
    if (vec.norm(v) > 1e-8) q.push(vec.unit(v));
  }
  if (q.length >= 3) return [];
  if (q.length === 2) return [vec.unit(vec.cross(q[0], q[1]))];
  if (q.length === 0) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const a = Math.abs(q[0][0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const t1 = vec.unit(vec.cross(q[0], a));
  return [t1, vec.cross(q[0], t1)];
}

/** Contacts frottants, un par contact : { support, node, mu, contact, contacts: [contact] }. */
export function frictionUnits(contacts) {
  const units = [];
  contacts.forEach((c, i) => {
    if (c.mu > 0) units.push({ support: c.support, node: c.node, mu: c.mu, contact: i, contacts: [i] });
  });
  return units;
}

/** Position d'appui d'un contact actif dans la zone z : déplacement où son effort s'annule (jeu parcouru). */
const seat = (c, z) => {
  const d = z === 1 ? c.d1 : z === 4 ? c.d2 : 0;
  return Number.isFinite(d) ? d : 0;
};

/**
 * Glissement possible sur le contact `own` quand les contacts `act` du même nœud agissent
 * (`own` compris, zones `zones`) : `free`, base des directions que tous laissent libres, et
 * `offset`, glissement déjà fait dans les directions que les autres bloquent — le jeu parcouru
 * avant leur fermeture, sans leur déformation élastique. Le glissement vaut alors
 * free·(déplacement) + offset.
 */
export function slipFrame(contacts, zones, own, act) {
  const order = [own, ...act.filter((i) => i !== own)];
  const normals = order.map((i) => contacts[i].dir);
  const free = freeBasis(normals);
  const offset = [0, 0, 0];
  if (order.length > 1 && order.some((i) => i !== own && seat(contacts[i], zones[i]) !== 0)) {
    // déplacement v, dans les directions bloquées, qui met chaque contact à sa position d'appui
    // (moindres carrés si les directions ne sont pas perpendiculaires), puis sa part dans le plan du contact
    const q = [];
    for (const n of normals) {
      let v = [...n];
      for (const e of q) v = vec.sub(v, vec.scale(e, vec.dot(v, e)));
      if (vec.norm(v) > 1e-8) q.push(vec.unit(v));
    }
    const r = q.length;
    const A = new Float64Array(r * r);
    const b = new Float64Array(r);
    order.forEach((i, m) => {
      const row = q.map((e) => vec.dot(normals[m], e));
      const s = seat(contacts[i], zones[i]);
      for (let x = 0; x < r; x++) {
        b[x] += row[x] * s;
        for (let y = 0; y < r; y++) A[x * r + y] += row[x] * row[y];
      }
    });
    const y = new DenseLU(A, r).solve(b);
    let v = [0, 0, 0];
    q.forEach((e, x) => (v = vec.add(v, vec.scale(e, y[x]))));
    const n0 = normals[0];
    const p = vec.sub(v, vec.scale(n0, vec.dot(v, n0)));
    for (let a = 0; a < 3; a++) offset[a] = p[a];
  }
  return { free, offset };
}

/** Zone (1 à 4) du déplacement d pour le contact c. */
export function zoneOf(c, d) {
  if (d < c.d1) return 1;
  if (d < 0) return 2;
  if (d < c.d2) return 3;
  return 4;
}

/** Branche linéaire de la zone z : F(d) = k·d + f0. */
export function branch(c, z) {
  const [k1, k2, k3, k4] = c.k;
  // un côté sans butée (d infini) n'est jamais atteint
  if (z === 1) return { k: k1, f0: Number.isFinite(c.d1) ? (k2 - k1) * c.d1 : 0 };
  if (z === 2) return { k: k2, f0: 0 };
  if (z === 3) return { k: k3, f0: 0 };
  return { k: k4, f0: Number.isFinite(c.d2) ? (k3 - k4) * c.d2 : 0 };
}

/** Effort de la tuyauterie sur le support pour le déplacement d (linéaire par morceaux, continu). */
export function contactForce(c, d) {
  const { k, f0 } = branch(c, zoneOf(c, d));
  return k * d + f0;
}

/**
 * Contacts du maillage et ressorts qui restent linéaires en statique.
 * @returns {{ contacts: object[], baseSprings: object[] }}
 *   contacts : { kind: 'rest' | 'gap' | 'stop' | 'fixed', support, node, dir, d1, d2, k: [k1..k4], zone0, mu }
 *     mu : coefficient de frottement du contact (0 = sans frottement)
 *   baseSprings : ressorts du système statique hors contacts
 */
export function buildContacts(mesh) {
  const contacts = [];
  const baseSprings = [];
  for (const s of mesh.springs) {
    const mu = mesh.supports[s.support]?.mu > 0 ? mesh.supports[s.support].mu : 0;
    if (s.rot) {
      if (!s.dynamicOnly) baseSprings.push(s);
    } else if (s.bearing) {
      // tuyauterie posée : l'appui ne retient pas vers le haut ; supposé en contact au départ
      contacts.push({ kind: 'rest', support: s.support, node: s.node, dir: s.dir, d1: 0, d2: Infinity, k: [s.k, 0, 0, 0], zone0: 1, mu });
    } else if (s.gapped) {
      // jeu de part et d'autre de la position de montage, éventuellement différent de chaque côté ;
      // supposé ouvert au départ, ou au contact du côté où le jeu est nul
      const d1 = s.gapMinus === Infinity ? -Infinity : -s.gapMinus;
      const d2 = s.gapPlus;
      contacts.push({ kind: 'gap', support: s.support, node: s.node, dir: s.dir, d1, d2, k: [Number.isFinite(d1) ? s.k : 0, 0, 0, Number.isFinite(d2) ? s.k : 0], zone0: s.gapMinus === 0 ? 1 : s.gapPlus === 0 ? 4 : 3, mu });
    } else if (!s.dynamicOnly) {
      // blocage dans les deux sens : ressort ordinaire, sauf s'il frotte (sa réaction donne la force de frottement)
      if (mu > 0) contacts.push({ kind: 'fixed', support: s.support, node: s.node, dir: s.dir, d1: 0, d2: 0, k: [s.k, s.k, s.k, s.k], zone0: 4, mu });
      else baseSprings.push(s);
    }
    // dispositifs auto-bloquants (dynamicOnly sans jeu) : libres en statique
  }
  mesh.supports.forEach((sup, k) => {
    if (sup.travelUp == null && sup.travelDown == null) return;
    // butées rigides aux fins de course d'un support variable ou constant
    const ks = rigidStiffness(mesh.nodeElems?.[sup.node]).kt;
    contacts.push({ kind: 'stop', support: k, node: sup.node, dir: sup.dir ?? mesh.up, d1: sup.travelDown != null ? -sup.travelDown : -Infinity, d2: sup.travelUp != null ? sup.travelUp : Infinity, k: [ks, 0, 0, ks], zone0: 3, mu: 0 });
  });
  return { contacts, baseSprings };
}

/** État d'un contact d'après sa zone : appui en contact ou décollé, jeu ouvert ou fermé, butée libre ou atteinte, blocage actif. */
export function contactStatus(c, zone) {
  if (c.kind === 'fixed') return 'held';
  if (c.kind === 'rest') return zone === 1 ? 'contact' : 'lifted';
  if (c.kind === 'gap') return zone === 1 ? 'closedMinus' : zone === 4 ? 'closedPlus' : 'open';
  return zone === 1 ? 'stopLow' : zone === 4 ? 'stopHigh' : 'free';
}
