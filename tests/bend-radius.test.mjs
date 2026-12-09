// Rayon des coudes (issue 83) : rayon retenu d'après le type, type Manuel quand un rayon est saisi,
// reprise des anciens projets (rayon saisi prioritaire sur le type).
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, normalizeModel } from '../src/core/model.js';
import { buildMesh } from '../src/core/mesher.js';
import { bend, bendRadius, bendPipeOD } from '../src/components/bend.js';
import { BEND_RADIUS_TYPES } from '../src/core/pipeCatalog.js';
import { SUPPORT_KINDS } from '../src/components/support.js';

function line(bendComp) {
  const m = emptyModel();
  m.sections = [{ id: 'S', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.nodeCoords = [{ node: '10', x: 0, y: 0, z: 0 }];
  const pipe = (n1, n2, dx, dy) => ({ type: 'pipe', n1, n2, dx, dy, dz: 0, section: 'S', material: m.materials[0].id, T1: 20, P1: 0 });
  m.components.push(pipe('10', '20', 2000, 0), pipe('20', '30', 0, 2000), { type: 'bend', node: '20', t: '', divisions: '', ...bendComp });
  return normalizeModel(ensureIds(m));
}
const meshRadius = (m) => buildMesh(m).corners.get('20').radius;

test('rayon d’un coude : type normalisé, Manuel, et repli à 1,5 De signalé', () => {
  assert.equal(BEND_RADIUS_TYPES.manual, 'Manuel');
  // DN150 (De 168,3) : LR 229 mm, SR 152, 3D 457, 5D cintré 5 × 6 po, 1,5 De par défaut
  for (const [type, R] of [['LR', 229], ['SR', 152], ['3D', 457], ['5D', Math.round(5 * 6 * 25.4)], ['', Math.round(1.5 * 168.3)]]) {
    assert.deepEqual(bendRadius({ radiusType: type, radius: '' }, 168.3), { R, manual: false }, type);
    assert.equal(meshRadius(line({ radiusType: type, radius: '' })), R, `maillage ${type}`);
  }
  assert.deepEqual(bendRadius({ radiusType: 'manual', radius: 300 }, 168.3), { R: 300, manual: true });
  assert.equal(meshRadius(line({ radiusType: 'manual', radius: 300 })), 300);
  // Manuel sans rayon, ou type absent du catalogue : 1,5 De, avec la raison
  const empty = bendRadius({ radiusType: 'manual', radius: '' }, 168.3);
  assert.equal(empty.R, 252);
  assert.match(empty.warning, /Manuel sans rayon saisi/);
  assert.match(bendRadius({ radiusType: 'LR', radius: '' }, 150).warning, /absent du catalogue/);
  // diamètre du tube qui porte le coude, pour l'affichage du rayon dans le tableau
  const m = line({ radiusType: 'LR', radius: '' });
  assert.equal(bendPipeOD(m, m.components.find((c) => c.type === 'bend')), 168.3);
  assert.equal(bendPipeOD(m, { node: '99' }), null);
});

test('rayon saisi : type Manuel à la création et à la reprise d’un ancien projet, résultats inchangés', () => {
  assert.equal(bend.create(emptyModel(), { node: '20', radius: 400 }).radiusType, 'manual');
  assert.deepEqual([bend.create(emptyModel(), { node: '20' }).radiusType, bend.create(emptyModel(), { node: '20' }).radius], ['', '']);
  // ancien projet : rayon saisi avec un type normalisé (le rayon l'emportait) → type Manuel, même rayon
  const old = line({ radiusType: 'LR', radius: 400 });
  const b = old.components.find((c) => c.type === 'bend');
  assert.deepEqual([b.radiusType, b.radius], ['manual', 400]);
  assert.equal(meshRadius(old), 400);
  // sans rayon saisi : type conservé
  assert.equal(line({ radiusType: 'SR', radius: '' }).components.find((c) => c.type === 'bend').radiusType, 'SR');
});

test('appui vertical bilatéral : libellé sans « étrier » (issue 82)', () => {
  assert.equal(SUPPORT_KINDS.clamp.label, 'Appui vertical bilatéral');
  assert.ok(!Object.values(SUPPORT_KINDS).some((k) => /étrier/i.test(k.label)));
});
