// Ligne « COMPLEXE » : l'application face aux listings du logiciel de référence. Constats figés de
// docs/validation/comparaison-complexe.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DONE, EQUATIONS, compareForces, compareLinearTime, compareStresses, gaps, spread } from '../docs/validation/comparaison-complexe.mjs';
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
      below(Math.abs(g.worst.gap), 0.0105, `${title}, ${g.worst.label}`);
      // soudure d'entrée de la réduction (point 90) : l'application la compte toujours, jamais du côté faible
      if (g.weld != null) assert.ok(g.weld > -0.003, `${title}, point 90`);
    }
  });
}

test('ligne complexe : calcul temporel linéaire, sur les mêmes accélérations', () => {
  const { rows, bends } = compareLinearTime();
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
