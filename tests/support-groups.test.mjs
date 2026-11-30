// Plusieurs supports au même nœud : bilan du nœud dans les tableaux, et frottement.
// Un appui simple et un guide peuvent être saisis en un support combiné ou en deux supports ; le
// calcul traite chaque support frottant à part (force μ·|R| dans le plan que ce support laisse libre).
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, normalizeModel } from '../src/core/model.js';
import { EXAMPLES } from '../src/core/examples.js';
import { runAnalysis } from '../src/analysis.js';
import { supportGroups, nodeSupportsPoint, supportPoint, pointResults } from '../src/ui/results.js';

const near = (a, b, rel, msg, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${msg}: ${a} vs ${b}`);

test('tableau des supports : bilan d’un nœud qui porte plusieurs supports', () => {
  const r = runAnalysis(normalizeModel(EXAMPLES.find((e) => e.id === 'nl-collecteur').build()));
  const groups = supportGroups(r.mesh);
  // chaque support figure une fois, les nœuds dans l'ordre du modèle
  assert.deepEqual(groups.flatMap((g) => g.ks).sort((a, b) => a - b), r.mesh.supports.map((_, k) => k));
  const label = (k) => r.mesh.supports[k].label;
  const multi = groups.filter((g) => g.ks.length > 1).map((g) => [r.mesh.nodes[g.node].label, g.ks.map(label)]);
  // nœud 60 : appui simple A2 et guide à jeu G2 ; nœud 40 : support variable V1 et auto-bloquant SN1 ; etc.
  assert.ok(multi.some(([n, list]) => n === '60' && list.join('+') === 'A2+G2'), JSON.stringify(multi));
  const ks = groups.find((g) => r.mesh.nodes[g.node].label === '60').ks;
  const bilan = nodeSupportsPoint(r, ks);
  assert.equal(bilan.title, 'Supports A2 + G2 — nœud 60 (bilan)');
  assert.match(bilan.subtitle, /Bilan des 2 supports du nœud/);
  assert.match(bilan.subtitle, /A2 : Appui simple/);
  assert.match(bilan.subtitle, /G2 : /);
  // somme des efforts, déplacement du nœud, pour chaque cas
  const [a2, g2] = ks.map((k) => supportPoint(r, k));
  for (const c of r.cases.filter((x) => x.fe !== false)) {
    const s = bilan.values(c), va = a2.values(c), vg = g2.values(c);
    for (let d = 0; d < 6; d++) near(s[d], va[d] + vg[d], 1e-12, `${c.id}, composante ${d}`, 1e-9);
    for (let d = 6; d < 9; d++) assert.equal(s[d], va[d]);
  }
  // en service : l'appui porte en Z, le guide fermé en Y, et les deux frottent suivant X
  const service = (def) => pointResults(r, def.values).combos.find((row) => row.label === 'W+P+T1').vals;
  const [sb, sa, sg] = [bilan, a2, g2].map(service);
  // (le frottement de chaque support a aussi une petite composante dans la direction que l'autre bloque)
  assert.ok(Math.abs(sa[2]) > 1000 && Math.abs(sg[1]) > 1000, `appui ${sa[2]} N en Z, guide ${sg[1]} N en Y`);
  assert.ok(Math.abs(sg[2]) < 0.01 * Math.abs(sa[2]) && Math.abs(sa[1]) < 0.1 * Math.abs(sg[1]), `guide ${sg[2]} N en Z, appui ${sa[1]} N en Y`);
  near(sb[2], sa[2] + sg[2], 1e-12, 'bilan : effort vertical');
  near(sb[1], sa[1] + sg[1], 1e-12, 'bilan : effort latéral');
  near(sb[0], sa[0] + sg[0], 1e-12, 'bilan : frottement axial des deux supports');
  assert.ok(Math.abs(sa[0]) > 100 && Math.abs(sg[0]) > 100);
});

/** Ligne en L à 200 °C : ancrages en 10 et 40, appui simple et guide frottants (μ = 0,3) au nœud 20. */
function line(entry, { gap = '', T = 200 } = {}) {
  const m = emptyModel();
  Object.assign(m.settings, { solver: 'nonlinear', meshMaxLength: 500 });
  m.materials = [{ id: 'M', name: 'acier', density: 7850, nu: 0.3, table: [{ T: 20, E: 200000, alpha: 12, S: 100, Sy: 200 }, { T: 400, E: 190000, alpha: 13, S: 100, Sy: 200 }] }];
  m.sections = [{ id: 'S', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 1000, insulThk: 0, insulDensity: 0 }];
  m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true, fluid: true, insulation: true }, { id: 'T1', type: 'thermal', label: 'Dilatation', enabled: true }];
  m.nodeCoords = [{ node: '10', x: 0, y: 0, z: 0 }];
  const pipe = (n1, n2, dx, dy) => m.components.push({ type: 'pipe', n1, n2, dx, dy, dz: 0, section: 'S', material: 'M', T1: T, P1: 0 });
  pipe('10', '20', 6000, 0);
  pipe('20', '30', 4000, 0);
  m.components.push({ type: 'bend', node: '30', radius: 229 });
  pipe('30', '40', 0, 5000);
  const sup = (node, kind, label, extra = {}) => m.components.push({ type: 'support', node, kind, stiffness: '', dofs: '', imposed: '', label, ...extra });
  sup('10', 'anchor', 'PF1');
  sup('40', 'anchor', 'PF2');
  if (entry === 'combined') sup('20', 'restguide', 'AG', { friction: 0.3, gap });
  else {
    sup('20', 'rest', 'A', { friction: 0.3 });
    sup('20', 'guide', 'G', { friction: 0.3, gap });
  }
  return runAnalysis(normalizeModel(ensureIds(m)));
}
const loads = (r, label, id) => {
  const k = r.mesh.supports.findIndex((s) => s.label === label);
  return [0, 1, 2].map((d) => r.cases.find((c) => c.id === id).supportLoads[k * 6 + d]);
};

test('frottement : appui simple + guide, un support combiné ou deux supports séparés donnent le même calcul', () => {
  const one = line('combined'), two = line('separate');
  // guide sans jeu : mêmes réactions d'ancrage, même déplacement du nœud, dans chaque cas
  for (const id of ['W', 'T1']) {
    for (const label of ['PF1', 'PF2']) loads(one, label, id).forEach((v, d) => near(loads(two, label, id)[d], v, 1e-6, `${id}, ${label}, composante ${d}`, 1e-3));
    const n = one.mesh.nodeIndex.get('20');
    for (let d = 0; d < 3; d++) near(two.cases.find((c) => c.id === id).u[n * 6 + d], one.cases.find((c) => c.id === id).u[n * 6 + d], 1e-6, `${id}, déplacement ${d}`, 1e-6);
  }
  // les deux supports frottent chacun de μ fois sa réaction ; le support combiné, de μ fois leur somme
  const f1 = one.nonlinear.states.at(-1).friction, f2 = two.nonlinear.states.at(-1).friction;
  assert.equal(f1.length, 1);
  assert.equal(f2.length, 2);
  assert.ok(f1[0].slip && f2.every((f) => f.slip));
  near(f2[0].limit + f2[1].limit, f1[0].limit, 1e-6, 'limite de frottement');
  near(Math.abs(f2[0].force) + Math.abs(f2[1].force), Math.abs(f1[0].force), 1e-6, 'force de frottement');
  // bilan du nœud 20 des deux supports séparés = effort du support combiné
  const ks = supportGroups(two.mesh).find((g) => two.mesh.nodes[g.node].label === '20').ks;
  const bilan = nodeSupportsPoint(two, ks), single = supportPoint(one, one.mesh.supports.findIndex((s) => s.label === 'AG'));
  for (const id of ['W', 'T1']) {
    const a = bilan.values(two.cases.find((c) => c.id === id)), b = single.values(one.cases.find((c) => c.id === id));
    for (let d = 0; d < 3; d++) near(a[d], b[d], 1e-6, `${id}, bilan du nœud, composante ${d}`, 1e-3);
  }
});

test('frottement d’un appui simple à côté d’un guide à jeu : la force s’oppose au glissement réel', () => {
  // le tube glisse de 13 mm le long de son axe et de 2 mm en travers avant de toucher le guide : le
  // frottement de l'appui, μ·|R|, est porté par ce déplacement — il a une composante transversale
  const r = line('separate', { gap: '2' });
  const st = r.nonlinear.states.at(-1);
  const n = r.mesh.nodeIndex.get('20');
  const u = [0, 1].map((d) => r.cases.find((c) => c.id === 'W').u[n * 6 + d] + r.cases.find((c) => c.id === 'T1').u[n * 6 + d]);
  near(u[1], -2, 1e-3, 'jeu du guide rattrapé');
  assert.ok(u[0] > 10);
  const fa = st.friction.find((f) => r.mesh.supports[f.support].label === 'A');
  assert.ok(fa.slip);
  near(Math.abs(fa.force), 0.3 * Math.abs(loads(r, 'A', 'W')[2] + loads(r, 'A', 'T1')[2]), 1e-6, 'frottement de l’appui = μ × réaction');
  // effort de la tuyauterie sur l'appui, en service : même direction que le glissement
  const F = [0, 1].map((d) => loads(r, 'A', 'W')[d] + loads(r, 'A', 'T1')[d]);
  near(Math.hypot(F[0], F[1]), Math.abs(fa.force), 1e-4, 'résultante horizontale sur l’appui');
  near(F[1] / F[0], u[1] / u[0], 1e-3, 'direction du frottement = direction du glissement');
});
