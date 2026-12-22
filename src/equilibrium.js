// Contrôle d'équilibre : dans chaque cas statique, les efforts des supports sur la tuyauterie
// doivent équilibrer les charges appliquées, en force et en moment. Les charges sont recalculées ici
// à partir des masses et des forces saisies, sans passer par le système d'équations : l'écart mesure
// donc à la fois la précision de la résolution, l'assemblage des charges et le calcul des réactions.
// Les cas sismiques n'en relèvent pas : leurs réactions sont des enveloppes, sans signe.

import { G_STD } from './core/units.js';
import { COMPONENTS } from './loads/forces.js';
import { t } from './i18n.js';

/**
 * Écart relatif au-delà duquel un cas est signalé, et échelle minimale à laquelle il est rapporté
 * (N et N·m) : une ligne qui se dilate librement a des réactions nulles, au bruit de calcul près.
 */
export const EQUILIBRIUM = { limit: 1e-3, minScale: 1000 };

/**
 * @returns [{ id, applied, reactions, gap, ratio, ok }] pour chaque cas statique calculé :
 *   applied = charges sur la tuyauterie, reactions = efforts des supports sur la tuyauterie,
 *   gap = somme des deux ; [FX, FY, FZ (N), MX, MY, MZ (N·mm)], moments au centre des nœuds ;
 *   ratio = écart rapporté à la somme des intensités des charges ou, si elle est plus grande, des
 *   réactions (pour les moments : cette somme × demi-diagonale de l'encombrement).
 */
export function equilibriumRows({ model, mesh, cases }) {
  const { center, size } = extent(mesh);
  const rows = [];
  for (const c of cases) {
    const loads = c.fe !== false && c.signed ? appliedLoads(c, model, mesh) : null;
    if (!loads) continue;
    const reactions = mesh.supports.map((s, k) => {
      // supportLoads : effort de la tuyauterie sur le support, donc de signe opposé
      const f = Array.from(c.supportLoads.subarray(k * 6, k * 6 + 6), (v) => 0 - v);
      return { node: s.node, f: f.slice(0, 3), m: f.slice(3) };
    });
    const at = (list) => resultant(list, mesh, center);
    const [a, r] = [at(loads), at(reactions)];
    const gap = a.sum.map((v, d) => v + r.sum[d]);
    const force = Math.max(a.force, r.force, EQUILIBRIUM.minScale);
    const moment = Math.max(force * size, a.moment, r.moment, EQUILIBRIUM.minScale * 1000);
    const ratio = Math.max(norm(gap.slice(0, 3)) / force, norm(gap.slice(3)) / moment);
    rows.push({ id: c.id, applied: a.sum, reactions: r.sum, gap, ratio, ok: ratio <= EQUILIBRIUM.limit });
  }
  return rows;
}

/** Un avertissement par cas dont l'écart dépasse la limite. */
export function equilibriumWarnings(rows) {
  return rows
    .filter((x) => !x.ok)
    .map((x) => t('Cas {id} : les réactions n’équilibrent pas les charges appliquées (écart {pct} %, limite {limit} %). Résultats de ce cas à ne pas utiliser. Cause habituelle : partie de la ligne presque pas retenue, qui prend des déplacements démesurés.', { id: x.id, pct: balanceText(x.ratio), limit: EQUILIBRIUM.limit * 100 }));
}

/** Écart relatif en %, pour l'affichage. */
export const balanceText = (ratio) => (ratio < 1e-5 ? '< 0.001' : (ratio * 100).toFixed(3));

const norm = (v) => Math.hypot(...v);

/** Charges d'un cas [{ node | at, f, m }], ou null si le cas n'est pas contrôlable. */
function appliedLoads(c, model, mesh) {
  const lc = model.loadCases.find((x) => x.id === (c.weight ?? c.id));
  switch (lc?.type) {
    case 'weight':
      return weightForces(lc, mesh);
    case 'thermal':
      return []; // dilatation et déplacements imposés : réactions en équilibre entre elles
    case 'forces':
      return (lc.forces ?? [])
        .map((row) => ({ node: mesh.nodeIndex.get(String(row.node ?? '').trim()), v: COMPONENTS.map((k) => +row[k] || 0) }))
        .filter((x) => x.node !== undefined)
        .map(({ node, v }) => ({ node, f: v.slice(0, 3), m: v.slice(3).map((x) => x * 1000) }));
    default:
      return null;
  }
}

/** Poids de chaque élément, au milieu de sa corde, et de chaque masse ponctuelle. */
function weightForces(lc, mesh) {
  const weight = (m) => mesh.up.map((v) => -v * m * G_STD);
  const xyz = (i) => [mesh.nodes[i].x, mesh.nodes[i].y, mesh.nodes[i].z];
  const tubes = mesh.elements.map((e) => {
    const [a, b] = [xyz(e.n1), xyz(e.n2)];
    const mpl = e.mpl.metal + (lc.fluid !== false ? e.mpl.fluid : 0) + (lc.insulation !== false ? e.mpl.insul : 0);
    return { at: a.map((v, d) => (v + b[d]) / 2), f: weight(mpl * e.massLength) };
  });
  return [...tubes, ...mesh.pointMasses.map((p) => ({ node: p.node, f: weight(p.m) }))];
}

/** Résultante au centre, et sommes des intensités (échelle de l'écart relatif). */
function resultant(list, mesh, center) {
  const sum = [0, 0, 0, 0, 0, 0];
  let force = 0;
  let moment = 0;
  for (const { node, at, f, m = [0, 0, 0] } of list) {
    const n = node === undefined ? null : mesh.nodes[node];
    const p = n ? [n.x, n.y, n.z] : at;
    const d = p.map((v, k) => v - center[k]);
    for (let k = 0; k < 3; k++) {
      const [i, j] = [(k + 1) % 3, (k + 2) % 3];
      sum[k] += f[k];
      sum[k + 3] += m[k] + d[i] * f[j] - d[j] * f[i];
    }
    force += norm(f);
    moment += norm(m);
  }
  return { sum, force, moment };
}

/** Centre de l'encombrement des nœuds et demi-diagonale. */
function extent(mesh) {
  const range = ['x', 'y', 'z'].map((d) => {
    const v = mesh.nodes.map((n) => n[d]);
    return [v.reduce((a, b) => Math.min(a, b), Infinity), v.reduce((a, b) => Math.max(a, b), -Infinity)];
  });
  return { center: range.map(([a, b]) => (a + b) / 2), size: norm(range.map(([a, b]) => (b - a) / 2)) };
}
