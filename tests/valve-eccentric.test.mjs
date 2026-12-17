// Robinet à centre de gravité excentré (réglage avancé, components/valve.js) : bras rigide sans
// masse du milieu du robinet au centre de gravité, masse excentrée concentrée au bout.
// Contrôles : poids (moment m·g·e selon l'orientation, effort vertical et flexion inchangés), masse
// conservée, orientation des robinets d'axe vertical, et fréquence propre analytique d'une console
// portant le robinet : flexion verticale et torsion couplées par l'excentrement,
// 1/ω² = m·(1/k_flexion + e²/k_torsion) quand le tube est sans masse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, normalizeModel } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';
import { buildMesh } from '../src/core/mesher.js';
import { elementNodalMasses } from '../src/fem/system.js';
import { G_STD } from '../src/core/units.js';

const near = (a, b, rel, msg, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${msg}: ${a} vs ${b}`);

/** Console : encastrement en O, tube O→A selon X (1 000 mm), robinet A→B (d mm selon l'axe donné). */
function model(valve = {}, { axis = [400, 0, 0], massless = false } = {}) {
  const m = emptyModel();
  Object.assign(m.settings, { shear: false });
  const E = 200000, nu = 0.3;
  m.materials = [{ id: 'M', name: 'essai', density: massless ? 0 : 7850, nu, table: [{ T: 20, E, alpha: 12, S: 100, Sy: 200 }, { T: 300, E, alpha: 12, S: 100, Sy: 200 }] }];
  m.sections = [{ id: 'S', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.components = ensureIds({
    components: [
      { type: 'pipe', n1: 'O', n2: 'A', dx: 1000, dy: 0, dz: 0, section: 'S', material: 'M', T1: 20, P1: 0 },
      { type: 'valve', n1: 'A', n2: 'B', dx: axis[0], dy: axis[1], dz: axis[2], mass: 200, stiffFactor: 10, section: 'S', label: 'V', ...valve },
      { type: 'support', node: 'O', kind: 'anchor', stiffness: '', dofs: '', imposed: '', label: '' },
    ],
  }).components;
  m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true, fluid: true, insulation: true }];
  return normalizeModel(m);
}
const anchor = (m) => Array.from(runAnalysis(m).cases.find((c) => c.id === 'W').supportLoads.slice(0, 6));

test('robinet excentré : moment de poids m·g·e selon l’orientation, effort vertical et flexion inchangés', () => {
  const W = 0.2 * G_STD; // N (masses en t, G_STD en mm/s²)
  const ref = anchor(model());
  near(ref[2], -(W + 7.85e-9 * ((Math.PI * (168.3 ** 2 - 154.08 ** 2)) / 4) * 1000 * G_STD), 1e-9, 'effort vertical (robinet + tube)');
  // tige horizontale (90°) : torsion à l'encastrement m·g·e, le reste inchangé
  const h = anchor(model({ ecc: 500, eccAngle: 90 }));
  near(Math.abs(h[3]), W * 500, 1e-6, 'torsion, tige horizontale');
  for (const k of [0, 1, 2, 4, 5]) near(h[k], ref[k], 1e-9, `composante ${k}`, 1e-6);
  // tige vers le haut (0°) ou vers le bas (180°) : pas de torsion ; 45° : m·g·e·sin 45°
  near(anchor(model({ ecc: 500, eccAngle: 0 }))[3], 0, 0, 'torsion, tige verticale', 1e-6);
  near(anchor(model({ ecc: 500, eccAngle: 180 }))[3], 0, 0, 'torsion, tige vers le bas', 1e-6);
  near(Math.abs(anchor(model({ ecc: 500, eccAngle: 45 }))[3]), W * 500 * Math.SQRT1_2, 1e-6, 'torsion, tige à 45°');
  // sens : +90° et −90° donnent des torsions opposées
  near(anchor(model({ ecc: 500, eccAngle: -90 }))[3], -h[3], 1e-9, 'torsion, −90°');
  // part excentrée seulement (actionneur de 120 kg) : moment 120·g·e, effort vertical inchangé
  const p = anchor(model({ ecc: 500, eccAngle: 90, eccMass: 120 }));
  near(Math.abs(p[3]), 0.12 * G_STD * 500, 1e-6, 'torsion, 120 kg excentrés');
  near(p[2], ref[2], 1e-9, 'effort vertical, 120 kg excentrés');
});

test('robinet excentré : masse conservée, réglages vides sans effet, robinet d’axe vertical', () => {
  const total = (m) => {
    const mesh = buildMesh(m);
    const nm = elementNodalMasses(mesh);
    let s = 0;
    for (let i = 0; i < nm.length; i += 6) s += nm[i];
    return s + mesh.pointMasses.reduce((a, pm) => a + pm.m, 0);
  };
  const ref = total(model());
  for (const v of [{ ecc: 300 }, { ecc: 300, eccMass: 50 }, { ecc: 300, eccMass: 999 }]) near(total(model(v)), ref, 1e-12, JSON.stringify(v));
  // réglages vides : même maillage qu'un robinet ordinaire
  const plain = buildMesh(model()), blank = buildMesh(model({ ecc: '', eccAngle: '', eccMass: '' }));
  assert.equal(blank.nodes.length, plain.nodes.length);
  assert.equal(blank.elements.length, plain.elements.length);
  // masse excentrée supérieure à la masse du robinet : limitée, avec avertissement
  assert.ok(buildMesh(model({ ecc: 300, eccMass: 999 })).warnings.some((w) => /masse excentrée .* limitée à 200 kg/.test(w)));
  // robinet d'axe vertical (tube horizontal puis robinet montant) : 0° vers +X
  const m = model({ ecc: 400, eccAngle: 0 }, { axis: [0, 0, 400] });
  const mesh = buildMesh(m);
  const g = mesh.nodes[mesh.nodeIndex.get('A>B.G')];
  const a = mesh.nodes[mesh.nodeIndex.get('A')];
  near(g.x - a.x, 400, 1e-9, 'centre de gravité vers +X');
  near(g.z - a.z, 200, 1e-9, 'au milieu du robinet');
  near(Math.abs(anchor(m)[4]) - Math.abs(anchor(model({}, { axis: [0, 0, 400] }))[4]), 0.2 * G_STD * 400, 1e-6, 'moment supplémentaire m·g·e');
});

test('robinet excentré : fréquence propre analytique (flexion et torsion couplées, tube sans masse)', () => {
  // tube sans masse, robinet court et très raide : console de longueur a = 1 000 mm, prolongement
  // rigide b jusqu'au milieu du robinet, masse m au bout d'un bras e horizontal (90°)
  const a = 1000, b = 10, e = 500, mass = 0.2; // t
  const m = model({ ecc: e, eccAngle: 90, stiffFactor: 1e4 }, { axis: [2 * b, 0, 0], massless: true });
  m.loadCases = [{ id: 'S', type: 'seismic', enabled: true, method: 'spectral', cutoff: 200, maxModes: 20, modal: 'SRSS', directional: 'SRSS', missingMass: false, damping: 5, spectra: { Z: { factor: 1, points: [[0.1, 1], [100, 1]] } } }];
  const freqs = runAnalysis(m).modal.modes.map((md) => md.freq);
  const E = 200000, G = E / 2.6;
  const I = (Math.PI / 64) * (168.3 ** 4 - 154.08 ** 4);
  const J = 2 * I;
  const flex = (a ** 3 / 3 + a * a * b + a * b * b) / (E * I); // flèche au milieu du robinet sous 1 N
  const tors = a / (G * J); // rotation de torsion sous 1 N·mm
  const f = 1 / (2 * Math.PI * Math.sqrt(mass * (flex + e * e * tors)));
  const centred = 1 / (2 * Math.PI * Math.sqrt(mass * flex));
  assert.ok(freqs.some((x) => Math.abs(x - f) < 0.005 * f), `${f.toFixed(2)} Hz attendu parmi ${freqs.map((x) => x.toFixed(2)).join(' ')}`);
  assert.ok(f < 0.9 * centred, 'l’excentrement abaisse nettement la fréquence');
});
