// Tubes raccordés à un point créé par un coude (55A, 55M, 55B…) : position, calcul, garde-fous.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, normalizeModel } from '../src/core/model.js';
import { buildMesh } from '../src/core/mesher.js';
import { runAnalysis } from '../src/analysis.js';

const R = 300;
const pipe = (n1, n2, [dx, dy, dz], extra = {}) => ({ type: 'pipe', n1, n2, dx, dy, dz, section: '', material: '', T1: 150, P1: 1, ...extra });

/** Ligne 10 → coude 20 → 30 (Z vertical), complétée par les composants `more`. */
function line(more = [], { first = false, coords = [], second = [0, 1500, 0] } = {}) {
  const m = emptyModel();
  const base = [pipe('10', '20', [2000, 0, 0]), pipe('20', '30', second)];
  m.components = [...(first ? more : []), ...base, { type: 'bend', node: '20', radiusType: 'manual', radius: R, t: '', divisions: '' }, ...(first ? [] : more)];
  for (const c of m.components) if (c.type === 'pipe') Object.assign(c, { section: m.sections[0].id, material: m.materials[0].id });
  m.components.push({ type: 'support', node: '10', kind: 'anchor' }, { type: 'support', node: '30', kind: 'anchor' });
  m.nodeCoords = coords;
  return normalizeModel(m);
}
const at = (mesh, label) => { const n = mesh.nodes[mesh.nodeIndex.get(label)]; return [n.x, n.y, n.z]; };
const near = (p, q, what) => p.forEach((v, k) => assert.ok(Math.abs(v - q[k]) < 1e-6, `${what} : ${p} au lieu de ${q}`));
const HERE = [2000 + R * (Math.SQRT1_2 - 1), R * (1 - Math.SQRT1_2), 0]; // milieu de l'arc

test('un tube partant d’un point de coude est placé d’après la position de ce point', () => {
  for (const [label, p] of [['20A', [2000 - R, 0, 0]], ['20M', HERE], ['20B', [2000, R, 0]]]) {
    const end = [p[0], p[1], p[2] + 800];
    // tube saisi dans un sens ou dans l'autre
    near(at(buildMesh(line([pipe(label, '40', [0, 0, 800])])), '40'), end, `${label} → 40`);
    near(at(buildMesh(line([pipe('40', label, [0, 0, -800])])), '40'), end, `40 → ${label}`);
    // saisi avant la ligne : il fixe l'origine, la position relative reste juste
    const mesh = buildMesh(line([pipe(label, '40', [0, 0, 800])], { first: true }));
    near(at(mesh, '40').map((v, k) => v - at(mesh, '10')[k]), end, `${label} saisi en premier`);
  }
  // la ligne est placée à partir d'une coordonnée imposée au bout du tube raccordé
  near(at(buildMesh(line([pipe('20B', '40', [0, 0, 800])], { coords: [{ node: '40', x: 100, y: 200, z: 300 }] })), '10'), [100 - 2000, 200 - R, 300 - 800], '10');
  // en chaîne : tube partant d'un second coude, lui-même relié au premier par 20B
  const chain = [pipe('20B', '40', [0, 0, 800]), pipe('40', '50', [900, 0, 0]), { type: 'bend', node: '40', radiusType: 'manual', radius: 200, t: '', divisions: '' }, pipe('40B', '60', [0, 700, 0])];
  near(at(buildMesh(line(chain)), '60'), [2200, R + 700, 800], '60');
});

test('tube partant de 20B : même calcul qu’avec un nœud ordinaire à la sortie du coude', () => {
  const branch = (from) => [pipe(from, '40', [0, 0, 800]), { type: 'support', node: '40', kind: 'anchor' }];
  const a = runAnalysis(line(branch('20B')));
  const ref = line([pipe('25', '30', [0, 1500 - R, 0]), ...branch('25')], { second: [0, R, 0] });
  ref.components.find((c) => c.n1 === '20').n2 = '25';
  const b = runAnalysis(ref);
  const u = (r, node) => r.cases.map((c) => Array.from(c.u.slice(r.mesh.nodeIndex.get(node) * 6, r.mesh.nodeIndex.get(node) * 6 + 6)));
  const scale = Math.max(...u(b, '25').flat().map(Math.abs));
  assert.ok(scale > 0.1, 'le nœud se déplace');
  u(a, '20B').flat().forEach((v, k) => assert.ok(Math.abs(v - u(b, '25').flat()[k]) < 1e-8 * scale, `déplacement ${k}`));
});

test('repère d’un point créé par l’application à une autre position : erreur explicite', () => {
  const errors = (m) => buildMesh(m, { tolerant: true }).errors;
  // boucle entre 30 et 20B : juste, puis fausse de 50 mm
  const loop = (dy) => line([pipe('30', '40', [0, 0, 800]), pipe('40', '41', [0, dy, 0]), pipe('41', '20B', [0, 0, -800])]);
  assert.deepEqual(errors(loop(R - 1500)), []);
  assert.match(errors(loop(R - 1450)).join('\n'), /Nœud 20B : ce repère est aussi celui d’un point créé/);
  // nœud ordinaire nommé comme le point du tronçon rigide d'un té
  const tee = (name) => line([pipe('10', '15', [0, 1000, 0]), pipe('10', '16', [-1000, 0, 0]), pipe('15', name, [0, 0, 500]), { type: 'tee', node: '10', teeType: 'welding' }]);
  assert.deepEqual(errors(tee('17')), []);
  assert.deepEqual(errors(tee('10P')), ['Nœud 10P : ce repère est aussi celui d’un point créé par l’application (coude ou té), à une autre position. Corriger les longueurs des tubes, ou donner un autre repère à ce nœud.']);
});
