// Contre-calcul des contraintes de la ligne « COMPLEXE » (docs/validation/ligne-complexe.mjs) pour
// les quatre codes et les trois solveurs : chaque ligne de vérification est retrouvée par des
// formules réécrites d'après les textes, sans aucun module de src/ (tests/contre-calcul.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { runAnalysis } from '../src/analysis.js';
import { normalizeModel } from '../src/core/model.js';
import { complexModel, CODES } from '../docs/validation/ligne-complexe.mjs';
import { checkPoints, compare } from './contre-calcul.mjs';

/** Appuis simples et butées à jeu, pour les solveurs non linéaire et temporel. */
const STOPS = [['61', 'DX', '2', 'J1'], ['130', 'DX', '3', 'J2'], ['102', 'DX', '2', 'J3']];
function withContacts(codeId, solver) {
  const m = complexModel(codeId, { extraSupports: STOPS.map(([node, dofs, gap, label]) => ({ node, kind: 'custom', dofs, stiffness: 1e6, gap, label })) });
  m.settings.solver = solver;
  for (const c of m.components) if (['A2', 'A3', 'A5'].includes(c.label)) Object.assign(c, { kind: 'rest', dofs: '' });
  return m;
}

/** Toutes les lignes de vérification sont retrouvées, à l'arrondi près ; aucune ne manque ni n'est en trop. */
function agrees(m, least) {
  const model = normalizeModel(m);
  const r = runAnalysis(model);
  const c = compare(model, r);
  assert.deepEqual(c.missing, [], 'lignes attendues, absentes de l’application');
  assert.deepEqual(c.extra, [], 'lignes de l’application, non retrouvées');
  assert.equal(c.rows, r.check.rows.length);
  assert.ok(c.rows >= least, `${c.rows} lignes`);
  for (const [eq, w] of Object.entries(c.worst)) {
    assert.ok(w.stress < 1e-9, `${eq} : contrainte, ${w.at}`);
    assert.ok(w.allow < 1e-9, `${eq} : admissible, écart ${w.allow}`);
  }
  return { model, r, worst: c.worst };
}

test('ligne complexe : les cas délicats sont bien présents parmi les points vérifiés', () => {
  const model = normalizeModel(complexModel('en13480-3'));
  const pts = checkPoints(model, runAnalysis(model).mesh);
  const some = (f, what) => assert.ok(pts.some(f), what);
  some((p) => p.runSec && p.tee, 'piquage réduit');
  some((p) => p.weld, 'soudure brute de réduction');
  some((p) => p.kind === 'reducer' && p.i > 1 && p.i < 1.8, 'réduction excentrique, i calculé');
  some((p) => p.kind === 'bend' && p.axis.filter((x) => Math.abs(x) > 0.1).length === 3, 'coude en biais');
  assert.ok(new Set(pts.map((p) => p.T)).size === 2, 'deux températures');
});

for (const codeId of Object.keys(CODES)) {
  test(`contre-calcul indépendant, ${codeId} : solveurs linéaire et non linéaire`, () => {
    agrees(complexModel(codeId), 600);
    const { r, worst } = agrees(withContacts(codeId, 'nonlinear'), 1000);
    // l'étendue admissible est dépassée : l'équation combinée est contrôlée aussi
    assert.ok(worst[{ 'rccm-c': '8', 'en13480-3': 's4', 'b31-3': 'SE1b', codeti: 'c4' }[codeId]].n > 0);
    assert.ok(r.cases.some((c) => c.type === 'sustained'), 'poids en configuration de service');
  });
}

for (const codeId of ['en13480-3', 'codeti']) {
  test(`contre-calcul indépendant, ${codeId} : moments séparés (méthode alternative)`, () => {
    const m = complexModel(codeId);
    m.code.params.method = 'alternative';
    agrees(m, 600);
  });
}

test('contre-calcul indépendant : solveur temporel avec chocs, RCC-M et B31.3', () => {
  // séisme importé, court : une seconde et demie d'une sinusoïde par direction
  const dt = 0.005;
  const wave = (f, a) => Array.from({ length: 300 }, (_, i) => a * Math.sin(2 * Math.PI * f * i * dt) * Math.sin((Math.PI * i) / 300));
  for (const codeId of ['rccm-c', 'b31-3']) {
    const m = withContacts(codeId, 'transient');
    Object.assign(m.loadCases.find((c) => c.type === 'seismic'), { signals: 'imported', cutoff: 50, records: [{ name: 'court', dt, X: wave(3.4, 0.4), Y: wave(5, 0.4), Z: wave(7.4, 0.3) }] });
    const { r } = agrees(m, 1000);
    const seismic = r.cases.find((c) => c.type === 'seismic');
    assert.equal(seismic.info.method, 'timeHistory');
    assert.ok(seismic.info.contacts.filter((c) => c.changes > 0).length >= 3, 'plusieurs supports à choc');
  }
});

test('séisme : le résultant des moments ne dépend pas du repère de projection', () => {
  const r = runAnalysis(normalizeModel(complexModel('b31-3')));
  const c = r.cases.find((x) => x.type === 'seismic');
  r.mesh.elements.forEach((e, ie) => {
    for (const end of [0, 1]) {
      const plane = Math.hypot(...c.elemPlane.slice(ie * 6 + end * 3, ie * 6 + end * 3 + 3));
      const local = Math.hypot(...c.elemForces.slice(ie * 12 + end * 6 + 3, ie * 12 + end * 6 + 6));
      assert.ok(Math.abs(plane - local) <= 1e-9 * local + 1e-6, e.label);
    }
  });
});

test('bout d’un coude : torsion et flexions égales à celles du tube droit qui suit', () => {
  // même section, même moment : la torsion suivant la tangente à l'arc est celle du tube attenant
  const r = runAnalysis(normalizeModel(complexModel('b31-3')));
  let n = 0;
  for (const c of r.cases.filter((x) => x.type === 'thermal' || x.type === 'seismic')) {
    r.mesh.elements.forEach((e, ie) => {
      if (e.kind !== 'bend') return;
      for (const end of [0, 1]) {
        const node = end ? e.n2 : e.n1;
        const pipe = r.mesh.nodeElems[node].find((x) => x.kind === 'pipe');
        if (!pipe || r.mesh.nodeElems[node].length !== 2) continue;
        const torsion = Math.abs(c.elemForces[pipe.index * 12 + (pipe.n1 === node ? 3 : 9)]);
        const got = Math.abs(c.elemPlane[ie * 6 + end * 3 + 2]);
        const all = Math.hypot(...c.elemForces.slice(ie * 12 + end * 6 + 3, ie * 12 + end * 6 + 6));
        assert.ok(Math.abs(got - torsion) < 1e-6 * all + 1, `${e.label}, ${c.id} : ${got} pour ${torsion}`);
        n++;
      }
    });
  }
  assert.ok(n >= 40, `${n} bouts`);
});
