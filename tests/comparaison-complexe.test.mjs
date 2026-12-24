// Ligne « COMPLEXE » : l'application face aux listings du logiciel de référence. Constats figés de
// docs/validation/comparaison-complexe.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DONE, EQUATIONS, TIME_RUNS, compareForces, compareStresses, compareTime, gaps, nearStops, programRules, spread, stopForces } from '../docs/validation/comparaison-complexe.mjs';
import { summary } from '../docs/validation/comparaison-listings.mjs';

const below = (value, max, label) => assert.ok(value < max, `${label} : écart de ${(100 * value).toFixed(2)} %, plus de ${100 * max} %`);

test('ligne complexe : efforts du poids, de la dilatation et du séisme à trois spectres', () => {
  const rows = summary(compareForces().rows);
  assert.equal(rows.length, 10, 'trois cas de trois grandeurs, et les fréquences');
  for (const s of rows) {
    // poids : tronçon des dérivations à l'intérieur du collecteur (QUESTIONS § 13 ter)
    const max = /poids/.test(s.group) ? 0.013 : /dilatation/.test(s.group) ? 0.001 : /spectral/.test(s.group) ? 0.005 : 0.015;
    below(s.app.rel, max, `${s.group}, ${s.kind}`);
  }
});

for (const codeId of DONE) {
  test(`ligne complexe : contraintes et taux de toutes les équations, ${codeId}`, () => {
    const groups = Map.groupBy(compareStresses(codeId).rows, (r) => r.group);
    assert.equal(groups.size, 2 * EQUATIONS[codeId].length);
    for (const [title, rows] of groups) {
      const g = gaps(rows);
      // seuls les points de masse ajoutés par le logiciel (Z…) n'ont pas d'équivalent dans l'application
      for (const r of rows) assert.ok(r.app != null || /point Z\d+$/.test(r.label), `${title}, ${r.label} : pas de contrainte`);
      below(g.median, 0.0025, `${title}, médiane`);
      // taux imprimés à trois décimales : jusqu'à 1,2 % d'arrondi sur les plus petits
      below(Math.abs(g.worst.gap), /taux$/.test(title) ? 0.0125 : 0.0105, `${title}, ${g.worst.label}`);
      // soudure d'entrée de la réduction (point 90) : l'application la compte toujours, jamais du côté faible
      if (g.weld != null) assert.ok(g.weld > -0.003, `${title}, point 90`);
    }
  });
}

test('ligne complexe : calcul temporel linéaire, sur les mêmes accélérations', () => {
  const { rows, bends } = compareTime('linear');
  for (const [kind, max] of [['déplacement', 0.03], ['support', 0.03], ['moment', 0.065]]) {
    const s = spread(rows, kind);
    below(s.median, 0.007, `${kind}, médiane`);
    below(s.max, max, kind);
  }
  const g = gaps(rows.filter((r) => r.kind === 'contrainte'));
  below(g.median, 0.004, 'éq. (10), médiane');
  below(Math.abs(g.worst.gap), 0.04, `éq. (10), ${g.worst.label}`);
  // l'écart des coudes vient des axes où les maxima sont pris : il disparaît dans le plan du coude
  assert.equal(bends.length, 24);
  for (const b of bends) {
    below(Math.abs(b.plane), 0.015, `coude, point ${b.point}, plan du coude`);
    assert.ok(b.tube > -0.02, `coude, point ${b.point} : application du côté faible`);
  }
});

test('EN 13480-3 et CODETI : règles du logiciel de référence appliquées aux contraintes de l’application', () => {
  // σ₃ : S_c = 150, S_h = 110 MPa, E_chaud/E_froid = 0,9
  const range = (eq) => ({ eq, stress: 200, allow: 0.9 * (1.25 * 150 + 0.25 * 110), detail: { Sh: 110 } });
  const weight = (eq) => ({ eq, stress: 80, allow: 1.5 * 110, detail: { S: 110 } });
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} au lieu de ${b}`);
  // EN 13480-3 : f plafonnée à 100 MPa par la valeur en fluage du jeu de données, étendue inchangée
  const s3 = range('s3');
  near(programRules('en13480-3', s3, s3).stress, 200);
  near(programRules('en13480-3', s3, s3).allow, 0.9 * (1.25 * 150 + 0.25 * 100));
  near(programRules('en13480-3', weight('s1'), null).allow, 1.5 * 100);
  // CODETI : f à la température du cas de poids (20 °C), étendue laissée au module à chaud
  const c3 = range('c3');
  near(programRules('codeti', c3, c3).stress, 200 * 0.9);
  near(programRules('codeti', c3, c3).allow, 0.9 * (1.25 * 150 + 0.25 * 110));
  near(programRules('codeti', weight('c1'), null).allow, 1.5 * 150);
});

// butées à jeu : écarts médians, efforts des butées, et les réactions isolées connues (comparaison-complexe.md § 8)
const ISOLATED = { four: ['PF2 FY', 'PF4 FY'], four900: ['PF1 FX', 'PF2 FY'], soft: ['PF2 FY'], two: ['PF2 FX'], one: ['PF3 FZ', 'SN2 FY'] };
for (const [name, { title, cutoff, stops }] of Object.entries(TIME_RUNS).filter(([, x]) => x.stops.length)) {
  test(`ligne complexe, solveur temporel : ${title}, coupure du logiciel à ${cutoff} Hz`, () => {
    const { rows } = compareTime(name);
    for (const [kind, max] of [['déplacement', 0.01], ['support', 0.017], ['moment', 0.013]]) below(spread(rows, kind).median, max, `${kind}, médiane`);
    below(spread(rows, 'déplacement').max, 0.04, 'déplacement');
    const g = gaps(rows.filter((r) => r.kind === 'contrainte'));
    below(g.median, 0.005, 'éq. (10), médiane');
    below(Math.abs(g.app / g.ref - 1), 0.04, 'éq. (10), contrainte la plus forte');
    const forces = stopForces(rows);
    assert.equal(forces.stops.length, stops.length);
    for (const b of forces.stops) below(Math.abs(b.gap), 0.036, `effort de ${b.label}`);
    assert.deepEqual(forces.isolated.map((r) => r.label).sort(), ISOLATED[name], 'réactions isolées à plus de 5 % d’écart');
  });
}

test('ligne complexe : les écarts voisins des butées viennent de la coupure du logiciel et de la masse des robinets', () => {
  // même coupure et masse des robinets en leur milieu : l'émulation retrouve le logiciel, pas l'application
  const point = (name, p) => nearStops(name, compareTime(name).rows).find((x) => x.point === p);
  const near60 = point('one', '60');
  assert.ok(near60.app > 2 * near60.ref, 'point 60 : application du côté prudent');
  below(Math.abs(near60.emulated / near60.ref - 1), 0.03, 'point 60, émulation');
  const near102 = point('two', '102');
  assert.ok(near102.app > 1.15 * near102.ref);
  below(Math.abs(near102.emulated / near102.ref - 1), 0.04, 'point 102, émulation');
});
