// Cas de validation analytiques (référence : théorie des poutres, Timoshenko ;
// Blevins, « Formulas for Natural Frequency and Mode Shape »).
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, exampleModel, normalizeModel } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';
import { pipeSection } from '../src/core/sections.js';
import { componentFactors, rangeReductionFactor } from '../src/codes/rccm-c.js';
import { symmetricEigen, ProfileCholesky } from '../src/core/linalg.js';
import { spectrumAt, cqcRho, guptaAlpha } from '../src/fem/spectral.js';

const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} vs ${b}`);

/** Matériau à propriétés constantes. */
function setup({ density = 0, alpha = 12, E = 200000, shear = false, maxLen = 100 } = {}) {
  const m = emptyModel();
  m.settings.shear = shear;
  m.settings.meshMaxLength = maxLen;
  m.materials = [{ id: 'M', name: 'test', density, nu: 0.3, table: [{ T: 20, E, alpha, S: 100, Sy: 200 }, { T: 400, E, alpha, S: 100, Sy: 200 }] }];
  m.sections = [{ id: 'S', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.loadCases = [];
  return m;
}
const pipe = (n1, n2, dx, dy, dz, extra = {}) => ({ type: 'pipe', n1, n2, dx, dy, dz, section: 'S', material: 'M', T1: 20, P1: 0, ...extra });
const sup = (node, kind, extra = {}) => ({ type: 'support', node, kind, stiffness: '', dofs: '', imposed: '', label: '', ...extra });
const nodeDisp = (r, caseId, label) => {
  const c = r.cases.find((x) => x.id === caseId);
  const i = r.mesh.nodeIndex.get(label) * 6;
  return Array.from(c.u.slice(i, i + 6));
};

test('Cholesky profil : résolution d’un système SPD', () => {
  const A = new Float64Array([4, 1, 0, 1, 3, 1, 0, 1, 2]);
  const ch = new ProfileCholesky(Float64Array.from(A), 3);
  const x = ch.solve([1, 2, 3]);
  for (let i = 0; i < 3; i++) {
    let s = 0;
    for (let j = 0; j < 3; j++) s += A[i * 3 + j] * x[j];
    near(s, [1, 2, 3][i], 1e-12, 'résidu');
  }
});

test('Valeurs propres symétriques (tred2/tql2)', () => {
  const { values, vectors } = symmetricEigen([[2, -1, 0], [-1, 2, -1], [0, -1, 2]]);
  const exact = [2 - Math.SQRT2, 2, 2 + Math.SQRT2];
  values.forEach((v, k) => near(v, exact[k], 1e-12, `λ${k}`));
  near(Math.abs(vectors[1][0]), Math.SQRT1_2, 1e-10, 'vecteur propre');
});

test('Console sous charge ponctuelle : flèche PL³/3EI (+ cisaillement)', () => {
  for (const shear of [false, true]) {
    const m = setup({ shear, maxLen: 500 });
    m.components = ensureIds({ components: [pipe('1', '2', 3000, 0, 0), sup('1', 'anchor'), { type: 'mass', node: '2', mass: 1000, label: '' }] }).components;
    m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
    const r = runAnalysis(m);
    const sp = pipeSection(m.sections[0]);
    const P = 1 * 9806.65; // 1 t
    const G = 200000 / 2.6;
    const exact = (P * 3000 ** 3) / (3 * 200000 * sp.I) + (shear ? (P * 3000) / (G * sp.As) : 0);
    near(-nodeDisp(r, 'W', '2')[2], exact, 1e-3, `flèche (cisaillement ${shear})`);
    const reac = r.cases[0].supportLoads;
    near(-reac[2], P, 1e-6, 'réaction verticale');
    near(Math.abs(reac[4]), P * 3000, 1e-6, 'moment d’encastrement');
  }
});

test('Console sous poids propre réparti : flèche wL⁴/8EI', () => {
  const m = setup({ density: 7850, maxLen: 250 });
  m.components = ensureIds({ components: [pipe('1', '2', 0, 4000, 0), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  const r = runAnalysis(m);
  const sp = pipeSection(m.sections[0]);
  const w = 7850e-12 * sp.A * 9806.65;
  near(-nodeDisp(r, 'W', '2')[2], (w * 4000 ** 4) / (8 * 200000 * sp.I), 1e-4, 'flèche'); // ancrage par pénalité
});

test('Tube bridé entre deux ancrages : effort thermique EAαΔT', () => {
  const m = setup({ alpha: 12 });
  m.components = ensureIds({ components: [pipe('1', '2', 5000, 0, 0, { T1: 220 }), sup('1', 'anchor'), sup('2', 'anchor')] }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  const sp = pipeSection(m.sections[0]);
  const N = 200000 * sp.A * 12e-6 * 200;
  const s = r.cases[0].supportLoads;
  near(Math.abs(s[0]), N, 1e-4, 'effort axial ancrage 1'); // ancrages par pénalité
  near(s[0] + s[6], 0, 1e-6 * N, 'équilibre');
});

test('Dilatation libre : déplacement αΔT·L et efforts nuls', () => {
  const m = setup({ alpha: 12 });
  m.components = ensureIds({ components: [pipe('1', '2', 3000, 0, 0, { T1: 120 }), pipe('2', '3', 0, 2000, 0, { T1: 120 }), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  const u = nodeDisp(r, 'T1', '3');
  near(u[0], 12e-6 * 100 * 3000, 1e-6, 'ux');
  near(u[1], 12e-6 * 100 * 2000, 1e-6, 'uy');
  assert.ok(Math.max(...Array.from(r.cases[0].supportLoads).map(Math.abs)) < 1e-3);
});

test('Système en L entre ancrages : équilibre global des réactions thermiques', () => {
  const m = setup({ alpha: 16 });
  m.components = ensureIds({
    components: [pipe('1', '2', 4000, 0, 0, { T1: 300 }), pipe('2', '3', 0, 3000, 0, { T1: 300 }), { type: 'bend', node: '2', radius: 229 }, sup('1', 'anchor'), sup('3', 'anchor')],
  }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  const s = r.cases[0].supportLoads;
  for (let d = 0; d < 3; d++) assert.ok(Math.abs(s[d] + s[6 + d]) < 1e-6 * (Math.abs(s[d]) + 1), `ΣF${d}`);
  assert.ok(Math.abs(s[0]) > 100, 'effort non trivial');
});

test('Coude : facteurs k = 1,65/h et i = 0,9/h^(2/3)', () => {
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const f = componentFactors({ kind: 'bend', sec, bend: { radius: 228.6 } });
  const h = (7.11 * 228.6) / sec.rm ** 2;
  near(f.k, 1.65 / h, 1e-12, 'k');
  near(f.i, 0.9 / h ** (2 / 3), 1e-12, 'i');
  assert.equal(f.B1, undefined, 'pas d’indices B1/B2 en classe 2');
  assert.equal(rangeReductionFactor(7000), 1);
  assert.equal(rangeReductionFactor(20000), 0.8);
  assert.equal(rangeReductionFactor(1e6), 0.5);
});

test('Coude 90° en console : la flexibilité du coude augmente la flèche', () => {
  const run = (b2Method) => {
    const m = setup({ maxLen: 200 });
    m.code.params.b2Method = b2Method;
    m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0), pipe('2', '3', 0, 2000, 0), { type: 'bend', node: '2', radius: 229 }, sup('1', 'anchor'), { type: 'mass', node: '3', mass: 500 }] }).components;
    m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
    return runAnalysis(m);
  };
  const r = run('indices');
  const bendEl = r.mesh.elements.find((e) => e.kind === 'bend');
  assert.ok(bendEl.factors.k > 5, 'k du coude DN150 grand rayon ≈ 6,6');
  assert.ok(r.mesh.nodeIndex.has('2A') && r.mesh.nodeIndex.has('2M') && r.mesh.nodeIndex.has('2B'));
  const dz = -nodeDisp(r, 'W', '3')[2];
  assert.ok(dz > 0);
});

test('Fréquence propre d’une console : f₁ = 1,875²/(2π)·√(EI/mL⁴)', () => {
  const m = setup({ density: 7850, maxLen: 100 });
  m.components = ensureIds({ components: [pipe('1', '2', 3000, 0, 0), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'S', type: 'seismic', enabled: true, method: 'spectral', cutoff: 1000, maxModes: 6, modal: 'SRSS', directional: 'SRSS', missingMass: false, damping: 5, spectra: { Z: { factor: 1, points: [[0.1, 1], [100, 1]] } } }];
  const r = runAnalysis(m);
  const sp = pipeSection(m.sections[0]);
  const mL = 7850e-12 * sp.A;
  const f1 = (1.875104 ** 2 / (2 * Math.PI)) * Math.sqrt((200000 * sp.I) / (mL * 3000 ** 4));
  near(r.modal.modes[0].freq, f1, 5e-3, 'f1');
  near(r.modal.modes[1].freq, f1, 5e-3, 'f1 (plan perpendiculaire)');
});

test('Spectre plat sur oscillateur simple : moment de base m·Sa·L', () => {
  const m = setup({ density: 0, maxLen: 500 });
  m.components = ensureIds({ components: [pipe('1', '2', 0, 0, 2000), sup('1', 'anchor'), { type: 'mass', node: '2', mass: 1000 }] }).components;
  for (const missingMass of [false, true]) {
    m.loadCases = [{ id: 'S', type: 'seismic', enabled: true, method: 'spectral', cutoff: 1000, maxModes: 10, modal: 'CQC', directional: 'SRSS', missingMass, damping: 5, spectra: { X: { factor: 1, points: [[0.1, 0.5], [100, 0.5]] } } }];
    const r = runAnalysis(m);
    const s = r.cases[0].supportLoads;
    near(s[0], 0.5 * 9806.65, 1e-4, 'effort tranchant');
    near(s[4], 0.5 * 9806.65 * 2000, 1e-4, 'moment');
  }
});

test('Masse manquante : modes tronqués → réponse rigide retrouvée', () => {
  const m = setup({ density: 7850, maxLen: 200 });
  m.components = ensureIds({ components: [pipe('1', '2', 0, 2000, 0), sup('1', 'anchor'), sup('2', 'anchor')] }).components;
  const lc = (missingMass) => ({ id: 'S', type: 'seismic', enabled: true, method: 'spectral', cutoff: 1, maxModes: 10, modal: 'SRSS', directional: 'SRSS', missingMass, damping: 5, spectra: { Z: { factor: 1, points: [[0.1, 1], [100, 1]] } } });
  // aucun mode sous 1 Hz : sans correction la réponse est nulle, avec correction
  // elle doit égaler la réponse statique à 1 g
  m.loadCases = [lc(true), { id: 'Q', type: 'seismic', enabled: true, method: 'static', directional: 'SRSS', staticAcc: { Z: 1 } }];
  const r = runAnalysis(m);
  const [a, b] = r.cases;
  near(a.supportLoads[2], b.supportLoads[2], 1e-6, 'réaction');
  near(a.supportLoads[4], b.supportLoads[4], 1e-6, 'moment');
});

test('CQC et interpolation de spectre', () => {
  near(cqcRho(10, 10, 0.05), 1, 1e-12, 'ρ modes confondus');
  assert.ok(cqcRho(10, 20, 0.05) < 0.02);
  near(spectrumAt([[1, 1], [10, 10]], Math.sqrt(10)), Math.sqrt(10), 1e-12, 'log-log');
});

test('Mécanisme détecté', () => {
  const m = setup();
  m.components = ensureIds({ components: [pipe('1', '2', 1000, 0, 0), sup('1', 'rest')] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  assert.throws(() => runAnalysis(m), /instable/);
});

test('RCC-M C : équations (6), (7), (8), (10) sur une console', () => {
  const m = setup({ density: 0, maxLen: 500 });
    m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0, { P1: 5, T1: 150 }), sup('1', 'anchor'), { type: 'mass', node: '2', mass: 1000 }] }).components;
  m.loadCases = [
    { id: 'W', type: 'weight', enabled: true },
    { id: 'T1', type: 'thermal', enabled: true },
    { id: 'S1', type: 'seismic', enabled: true, level: 'D', method: 'static', directional: 'SRSS', staticAcc: { Z: 1 } },
  ];
  const r = runAnalysis(m);
  const eqs = new Set(r.check.rows.map((x) => x.eq));
  for (const q of ['6', '7', '10D']) assert.ok(eqs.has(q), `éq. (${q}) présente`);
  assert.ok(!eqs.has('9') && !eqs.has('11'));
  const sp = pipeSection(m.sections[0]);
  const MA = 9806.65 * 2000;
  const row6 = r.check.rows.find((x) => x.eq === '6' && x.node === '1');
  near(row6.stress, (5 * 168.3) / (4 * 7.11) + MA / (Math.PI * sp.rm ** 2 * sp.t), 1e-3, 'éq. (6)');
  near(row6.allow, 100, 1e-12, 'admissible (6) = Sh');
  const row10 = r.check.rows.find((x) => x.eq === '10D' && x.node === '1');
  near(row10.stress, (5 * 168.3) / (4 * 7.11) + (2 * MA) / (Math.PI * sp.rm ** 2 * sp.t), 1e-3, 'éq. (10)');
  near(row10.allow, 2.4 * 100, 1e-12, 'admissible niveau D');
});

test('Té : SIF forgé 0,9/h^(2/3) (h = 4,4 e/r) appliqué aux trois branches', () => {
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const f = componentFactors({ kind: 'tee', teeType: 'welding', sec });
  near(f.i, 0.9 / ((4.4 * 7.11) / sec.rm) ** (2 / 3), 1e-12, 'i forgé');
  near(componentFactors({ kind: 'tee', teeType: 'unreinforced', sec }).i, 0.9 / (7.11 / sec.rm) ** (2 / 3), 1e-12, 'i non renforcé');
  assert.equal(componentFactors({ kind: 'tee', teeType: 'user', sif: 2.5, sec }).i, 2.5);

  const m = setup({ alpha: 12, maxLen: 500 });
  m.components = ensureIds({
    components: [
      pipe('1', '2', 2000, 0, 0, { T1: 200 }),
      pipe('2', '3', 2000, 0, 0, { T1: 200 }),
      pipe('2', '4', 0, 1500, 0, { T1: 200 }),
      { type: 'tee', node: '2', teeType: 'unreinforced' },
      sup('1', 'anchor'),
      sup('3', 'anchor'),
      sup('4', 'anchor'),
    ],
  }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  assert.equal(r.mesh.tees.length, 1);
  const rows7 = r.check.rows.filter((x) => x.eq === '7' && x.node === '2');
  assert.equal(rows7.length, 3, 'trois extrémités au nœud du té');
  for (const row of rows7) {
    assert.equal(row.comp, 'Té 2');
    near(row.detail.i, componentFactors({ kind: 'tee', teeType: 'unreinforced', sec }).i, 1e-12, 'i appliqué');
  }
  assert.ok(r.check.rows.filter((x) => x.eq === '7' && x.node === '1').every((x) => x.detail.i === 1));
});

test('Épaisseur minimale : désactivée par défaut, activable dans le projet', () => {
  const m = setup();
  m.components = ensureIds({ components: [pipe('1', '2', 1000, 0, 0, { P1: 5 }), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  assert.ok(!runAnalysis(m).check.rows.some((x) => x.eq === 'e'));
  m.settings.checkThickness = true;
  const row = runAnalysis(m).check.rows.find((x) => x.eq === 'e');
  near(row.stress, (5 * 168.3) / (2 * (100 + 0.4 * 5)), 1e-12, 'e_m');
});

test('RCC-M C 3641.1 et C 3642 : y des tuyaux épais, majoration à l’intrados des cintres et coudes', () => {
  // coude DN150 de rayon 229 mm : K = R / rayon intérieur, épaisseur du tuyau droit × (K − 0,5)/(K − 1)
  const m = setup();
  m.settings.checkThickness = true;
  m.sections[0].corrosion = 1;
  m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0, { P1: 5 }), pipe('2', '3', 0, 2000, 0, { P1: 5 }), { type: 'bend', node: '2', radius: 229 }, sup('1', 'anchor'), sup('3', 'anchor')] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  const straight = (5 * 168.3) / (2 * (100 + 0.4 * 5));
  const K = 229 / (168.3 / 2 - 7.11);
  const I = (K - 0.5) / (K - 1);
  let rows = runAnalysis(m).check.rows.filter((x) => x.eq === 'e');
  const tube = rows.find((x) => x.kind !== 'bend');
  const bend = rows.find((x) => x.kind === 'bend');
  near(tube.stress, straight, 1e-12, 'tuyau droit, formule (1)');
  near(bend.stress, I * straight, 1e-12, 'intrados du coude');
  near(bend.detail.K, K, 1e-12, 'K = R / rayon intérieur');
  assert.ok(I > 1 && I < (4 * 229 / 168.3 - 1) / (4 * 229 / 168.3 - 2), 'moins sévère qu’avec le rayon extérieur');
  // avec la surépaisseur : la majoration porte sur l'épaisseur de la formule (1), surépaisseur comprise
  m.settings.allowances = true;
  rows = runAnalysis(m).check.rows.filter((x) => x.eq === 'e');
  near(rows.find((x) => x.kind === 'bend').stress, I * (straight + 1), 1e-12, 'coude avec surépaisseur');

  // tuyau épais : D_o/t_m < 6 → y = d/(d + D_o), formule (4)
  const thick = setup();
  thick.settings.checkThickness = true;
  thick.sections[0].od = 60.3;
  thick.sections[0].t = 11.07;
  thick.components = ensureIds({ components: [pipe('1', '2', 1000, 0, 0, { P1: 50 }), sup('1', 'anchor')] }).components;
  thick.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  const t04 = (50 * 60.3) / (2 * (100 + 0.4 * 50));
  assert.ok(60.3 / t04 < 6, 'cas d’un tuyau épais');
  const d = 60.3 - 2 * 11.07;
  const y = d / (d + 60.3);
  const row = runAnalysis(thick).check.rows.find((x) => x.eq === 'e');
  near(row.detail.y, y, 1e-12, 'y de la formule (4)');
  near(row.stress, (50 * 60.3) / (2 * (100 + y * 50)), 1e-12, 't_m avec y = d/(d + D_o)');
  assert.ok(y < 0.4 && row.stress > t04, 'plus sévère que y = 0,4');
});

test('Séisme : spectre horizontal commun aux deux directions horizontales', () => {
  const m = setup({ density: 0, maxLen: 500 });
  m.components = ensureIds({ components: [pipe('1', '2', 0, 0, 2000), sup('1', 'anchor'), { type: 'mass', node: '2', mass: 1000 }] }).components;
  const flat = (a) => ({ factor: 1, points: [[0.1, a], [100, a]] });
  const lc = (same) => ({ id: 'S', type: 'seismic', enabled: true, method: 'spectral', cutoff: 1000, maxModes: 10, modal: 'SRSS', directional: 'SRSS', missingMass: true, damping: 5, sameHorizontal: same, spectra: { X: flat(0.5), Y: flat(0.2), Z: flat(0) } });
  m.loadCases = [lc(true)];
  let s = runAnalysis(m).cases[0].supportLoads;
  near(Math.abs(s[1]), 0.5 * 9806.65, 1e-4, 'Y reçoit le spectre horizontal (celui de X)');
  m.loadCases = [lc(false)];
  s = runAnalysis(m).cases[0].supportLoads;
  near(Math.abs(s[1]), 0.2 * 9806.65, 1e-4, 'Y propre si l’option est décochée');
});

test('Séisme : niveaux 10B, 10C, 10D, même spectre et coefficients propres', () => {
  const m = setup({ density: 0, maxLen: 500 });
  m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0, { P1: 0 }), sup('1', 'anchor'), { type: 'mass', node: '2', mass: 1000 }] }).components;
  m.loadCases = [
    {
      id: 'S1', type: 'seismic', enabled: true, method: 'static', directional: 'SRSS', staticAcc: { Z: 1 },
      levels: [{ level: 'B', enabled: true, factor: 0.5 }, { level: 'C', enabled: false, factor: 1 }, { level: 'D', enabled: true, factor: 1 }],
    },
  ];
  const r = runAnalysis(m);
  assert.deepEqual(r.cases.map((c) => c.id), ['S1-B', 'S1-D']);
  near(r.cases[0].supportLoads[2], 0.5 * r.cases[1].supportLoads[2], 1e-12, 'mise à l’échelle du niveau B');
  const sp = pipeSection(m.sections[0]);
  const MB = 9806.65 * 2000;
  const b = r.check.rows.find((x) => x.eq === '10B' && x.node === '1');
  const d = r.check.rows.find((x) => x.eq === '10D' && x.node === '1');
  const Zc = Math.PI * sp.rm ** 2 * sp.t; // C 3658 b
  near(b.stress, (0.5 * MB) / Zc, 1e-3, 'éq. (10B)');
  near(d.stress, MB / Zc, 1e-3, 'éq. (10D)');
  near(b.allow, 1.2 * 100, 1e-12, 'admissible B');
  near(d.allow, 2.4 * 100, 1e-12, 'admissible D');
  assert.ok(!r.check.rows.some((x) => x.eq === '10C'));
  const comb = r.code.combinations({ model: m }).map((c) => c.eq);
  assert.deepEqual(comb, ['(6)', '(10B)', '(10D)', '(10′D)', '(10″D)']);
});

test('RCC-M C 3656 et C 3657 : (10′) moments seuls et (10″) pression au niveau D, (11) en situation d’essai', () => {
  const De = 168.3;
  const t = 7.11;
  const build = (P, params = {}) => {
    const m = setup({ density: 0, maxLen: 500 });
    m.code = { id: 'rccm-c', params };
    m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0, { P1: P }), sup('1', 'anchor'), { type: 'mass', node: '2', mass: 1000 }] }).components;
    m.loadCases = [
      { id: 'S1', type: 'seismic', enabled: true, method: 'static', directional: 'SRSS', staticAcc: { Z: 1 }, levels: [{ level: 'B', enabled: true, factor: 1 }, { level: 'D', enabled: true, factor: 1 }] },
    ];
    return runAnalysis(m);
  };
  const sp = pipeSection({ od: De, t });
  const Z = Math.PI * sp.rm ** 2 * sp.t;
  const MB = 9806.65 * 2000;
  const at = (r, eq) => r.check.rows.find((x) => x.eq === eq && x.node === '1');

  // pression faible : P·D_o/(2t_n) = 59,2 MPa ≤ S_h = 100 MPa
  const low = build(5);
  const hoop = (5 * De) / (2 * t);
  assert.ok(hoop <= 100);
  near(at(low, '10D').stress, hoop / 2 + MB / Z, 1e-3, '(10) niveau D');
  near(at(low, '10D').allow, 240, 1e-12, 'admissible (10) niveau D');
  near(at(low, '10′D').stress, MB / Z, 1e-3, '(10′) : moments seuls, 0,75i = 1');
  near(at(low, '10′D').allow, 190, 1e-12, 'admissible (10′) = 1,9 S_h');
  assert.equal(at(low, '10′D').case, 'S1-D');
  near(at(low, '10″D').stress, hoop, 1e-12, '(10″) : P·D_o/(2t_n)');
  near(at(low, '10″D').allow, 200, 1e-12, 'admissible (10″) = 2 S_h');
  // ici le moment domine (plus de 3,8 fois le terme de pression) : (10′) est la plus chargée des deux
  assert.ok(at(low, '10′D').ratio > at(low, '10D').ratio);
  // rien de tel aux autres niveaux
  assert.ok(!low.check.rows.some((x) => x.eq === '10′B' || x.eq === '10″B'));
  assert.ok(!low.check.rows.some((x) => x.eq === '11'), 'pas de pression d’essai : (11) non vérifiée');

  // pression forte : P·D_o/(2t_n) = 118 MPa > S_h → (10′) sans objet, (10″) reste due
  const high = build(10);
  assert.ok((10 * De) / (2 * t) > 100);
  assert.ok(!high.check.rows.some((x) => x.eq === '10′D'));
  near(at(high, '10″D').stress, (10 * De) / (2 * t), 1e-12, '(10″) pression forte');
  assert.ok(at(high, '10D'));

  // sans pression : (10′) due, (10″) sans objet
  const none = build(0);
  near(at(none, '10′D').stress, MB / Z, 1e-3, '(10′) sans pression');
  assert.ok(!none.check.rows.some((x) => x.eq === '10″D'));

  // situation d'essai : P_e·D_o/(2t_n) ≤ 0,95 S_y (S_y = 200 MPa à 20 °C)
  const test11 = build(5, { testPressure: 7.5 });
  near(at(test11, '11').stress, (7.5 * De) / (2 * t), 1e-12, '(11) contrainte');
  near(at(test11, '11').allow, 0.95 * 200, 1e-12, '(11) admissible');
  assert.equal(at(test11, '11').case, 'Pe');
  const comb = test11.code.combinations({ model: normalizeModel({ ...emptyModel(), code: { id: 'rccm-c', params: { testPressure: 7.5 } } }) }).map((c) => c.eq);
  assert.ok(comb.includes('(11)'));
});

// ---------------------------------------------------------------- audit

test('Coude 90° : flexibilité vs Castigliano (flexion I/k + torsion), discrétisation par défaut', () => {
  const R = 1000;
  const m = setup({ maxLen: 50 });
  m.components = ensureIds({ components: [pipe('1', '2', R, 0, 0), pipe('2', '3', 0, R, 0), { type: 'bend', node: '2', radius: R }, sup('1', 'anchor'), { type: 'mass', node: '3', mass: 1000 }] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  const r = runAnalysis(m);
  assert.ok(r.mesh.nodeIndex.has('1') && r.mesh.nodeIndex.has('2A'), 'coude soudé directement sur l’ancrage : nœuds fusionnés');
  assert.equal(r.mesh.nodeIndex.get('1'), r.mesh.nodeIndex.get('2A'));
  const sp = pipeSection(m.sections[0]);
  const k = r.mesh.elements.find((e) => e.kind === 'bend').factors.k;
  const E = 200000;
  const G = E / 2.6;
  const P = 9806.65;
  // quart de cercle, ancrage en φ = 0, charge P (–Z) en φ = π/2
  let s = 0;
  const N = 20000;
  for (let n = 0; n < N; n++) {
    const ph = ((n + 0.5) / N) * (Math.PI / 2);
    const ex = R - R * Math.sin(ph);
    const ey = R - R * (1 - Math.cos(ph));
    const Mx = -P * ey;
    const My = P * ex;
    const Mt = Mx * Math.cos(ph) + My * Math.sin(ph);
    const Mb = -Mx * Math.sin(ph) + My * Math.cos(ph);
    s += ((Mb * Mb * k) / (E * sp.I) + (Mt * Mt) / (G * sp.J)) * ((R * Math.PI) / 2 / N);
  }
  const dz = -nodeDisp(r, 'W', '3')[2];
  near(dz, s / P, 5e-3, 'flèche du coude');
});

test('Dilatation : coefficient moyen depuis 20 °C et température de référence ≠ 20 °C', () => {
  const m = setup();
  m.materials[0].table = [
    { T: 20, E: 200000, alpha: 12, S: 100, Sy: 200 },
    { T: 300, E: 200000, alpha: 13.4, S: 100, Sy: 200 },
  ];
  m.settings.tRef = 50;
  m.components = ensureIds({ components: [pipe('1', '2', 1000, 0, 0, { T1: 300 }), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  const a50 = 12 + (1.4 * 30) / 280;
  near(nodeDisp(r, 'T1', '2')[0], (13.4e-6 * 280 - a50 * 1e-6 * 30) * 1000, 1e-9, 'ΔL');
});

test('Té : SIF calculé avec les dimensions du collecteur, appliqué à la dérivation', () => {
  const m = setup({ maxLen: 500 });
  m.sections.push({ id: 'B', od: 60.3, t: 3.91, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 });
  m.components = ensureIds({
    components: [pipe('1', '2', 1000, 0, 0), pipe('2', '3', 1000, 0, 0), pipe('2', '4', 0, 800, 0, { section: 'B' }), { type: 'tee', node: '2', teeType: 'welding' }, sup('1', 'anchor'), sup('3', 'anchor'), sup('4', 'anchor')],
  }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  const r = runAnalysis(m);
  const run = pipeSection(m.sections[0]);
  const iRun = 0.9 / ((4.4 * run.t) / run.rm) ** (2 / 3);
  for (const e of r.mesh.nodeElems[r.mesh.nodeIndex.get('2')]) near(e.endFactors[e.n1 === r.mesh.nodeIndex.get('2') ? 0 : 1].i, Math.max(1, iRun), 1e-12, 'i du té');
});

test('Gupta (RG 1.92 rév. 3) : coefficients α et invariance pour un oscillateur simple', () => {
  const pts = [[1, 0.2], [3, 1], [8, 1], [33, 0.3], [50, 0.3]];
  const a = guptaAlpha(pts, 33);
  const svMax = Math.max(...pts.map((p) => p[1] / (2 * Math.PI * p[0])));
  const f1 = 1 / (2 * Math.PI * svMax);
  const f2 = (f1 + 66) / 3;
  assert.equal(a(f1 * 0.99), 0);
  assert.equal(a(f2 * 1.01), 1);
  near(a(Math.sqrt(f1 * f2)), 0.5, 1e-12, 'α au milieu (log)');
  // oscillateur simple : part rigide + part périodique = réponse totale
  const m = setup({ density: 0, maxLen: 500 });
  m.components = ensureIds({ components: [pipe('1', '2', 0, 0, 1500), sup('1', 'anchor'), { type: 'mass', node: '2', mass: 300 }] }).components;
  const lc = (rigid) => ({ id: 'S', type: 'seismic', enabled: true, method: 'spectral', cutoff: 33, maxModes: 10, modal: 'CQC', directional: 'SRSS', missingMass: true, rigid, damping: 5, spectra: { X: { factor: 1, points: pts } } });
  m.loadCases = [lc('none')];
  const base = runAnalysis(m).cases[0].supportLoads[4];
  m.loadCases = [lc('gupta')];
  near(runAnalysis(m).cases[0].supportLoads[4], base, 1e-9, 'moment de base');
});

test('RCC-M C : S_A = f(1,25 Sc + 0,25 Sh), admissibles fixes (anciens paramètres ignorés)', () => {
  const m = setup({ alpha: 12 });
  m.code.params = { ...m.code.params, cycles: 1e6, shMinusSL: true, k6: 2, levelD_kS: 9 };
  m.components = ensureIds({ components: [pipe('1', '2', 3000, 0, 0, { T1: 100 }), pipe('2', '3', 0, 2000, 0, { T1: 100 }), sup('1', 'anchor'), sup('3', 'anchor')] }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  const row = r.check.rows.find((x) => x.eq === '7');
  near(row.allow, 0.5 * (1.25 * 100 + 0.25 * 100), 1e-12, 'S_A');
  near(r.check.rows.find((x) => x.eq === '6').allow, 100, 1e-12, 'éq. (6) : 1,0·Sh');
});

test('Tube : une seule température T et une seule pression P', () => {
  const m = setup();
  m.components = ensureIds({ components: [pipe('1', '2', 1000, 0, 0, { T1: 180, P1: 3, Td: 999, Pd: 99 }), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  const e = runAnalysis(m).mesh.elements[0];
  assert.deepEqual([e.T1, e.Td, e.P1, e.Pd], [180, 180, 3, 3], 'Td/Pd anciens ignorés');
});

test('Robinet : masse répartie, raideur × facteur, dilatation, pas de vérification du corps', () => {
  const m = setup({ density: 0, alpha: 12, maxLen: 250 });
  m.components = ensureIds({
    components: [
      pipe('1', '2', 1000, 0, 0, { T1: 120 }),
      { type: 'valve', n1: '2', n2: '3', dx: 400, dy: 0, dz: 0, mass: 200, stiffFactor: 10, section: 'S' },
      pipe('3', '4', 1000, 0, 0, { T1: 120 }),
      sup('1', 'anchor'),
    ],
  }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }, { id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  const v = r.mesh.elements.find((e) => e.kind === 'valve');
  near(v.mpl.metal * v.massLength * 1000, 200, 1e-9, 'masse du robinet (kg)');
  near(v.E, 10 * 200000, 1e-12, 'raideur × 10');
  near(-r.cases[0].supportLoads[2], 0.2 * 9806.65, 1e-6, 'réaction = poids du robinet');
  near(nodeDisp(r, 'T1', '4')[0], 12e-6 * 100 * 2400, 1e-6, 'dilatation libre (robinet compris)');
  assert.ok(!r.check.rows.some((x) => x.kind === 'valve'), 'corps du robinet non vérifié');
  // fluide contenu dans le robinet : section intérieure du tube × longueur
  m.sections[0].fluidDensity = 1000;
  const rf = runAnalysis(m);
  const vf = rf.mesh.elements.find((e) => e.kind === 'valve');
  const pf = rf.mesh.elements.find((e) => e.kind !== 'valve');
  assert.ok(vf.mpl.fluid > 0, 'fluide compté dans le robinet');
  near(vf.mpl.fluid, pf.mpl.fluid, 1e-12, 'même masse linéique de fluide que le tube');
  near(-rf.cases[0].supportLoads[2], (0.2 + pf.mpl.fluid * 2400) * 9806.65, 1e-6, 'réaction = robinet + fluide sur 2,4 m');
  m.components.push({ id: 'cb', type: 'bend', node: '2', radius: 200 });
  m.components.find((c) => c.n1 === '2' && c.type === 'valve').dy = 400;
  m.components.find((c) => c.n1 === '2' && c.type === 'valve').dx = 0;
  assert.throws(() => runAnalysis(m), /robinet/);
});

test('Tolérance de fabrication et corrosion : option du projet', () => {
  const m = setup();
  m.sections[0].millTol = 12.5;
  m.sections[0].corrosion = 1;
  m.settings.checkThickness = true;
  m.components = ensureIds({ components: [pipe('1', '2', 1000, 0, 0, { P1: 5 }), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
  const tp = (5 * 168.3) / (2 * (100 + 0.4 * 5));
  let row = runAnalysis(m).check.rows.find((x) => x.eq === 'e');
  near(row.stress, tp, 1e-12, 'sans surépaisseurs');
  near(row.allow, 7.11, 1e-12, 'épaisseur nominale');
  m.settings.allowances = true;
  row = runAnalysis(m).check.rows.find((x) => x.eq === 'e');
  near(row.stress, tp + 1, 1e-12, 'avec corrosion');
  near(row.allow, 7.11 * 0.875, 1e-12, 'avec tolérance');
  assert.ok(row.calc.items.length > 3);
});

test('Séisme : nom des niveaux repris dans le bilan, détail de calcul complet', () => {
  const m = setup({ density: 0, maxLen: 500 });
  m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0), sup('1', 'anchor'), { type: 'mass', node: '2', mass: 1000 }] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }, { id: 'S1', type: 'seismic', enabled: true, method: 'static', directional: 'SRSS', staticAcc: { Z: 1 }, levels: [{ level: 'D', enabled: true, factor: 1, name: 'SMS' }] }];
  const r = runAnalysis(m);
  const row = r.check.rows.find((x) => x.eq === '10D' && x.node === '1');
  assert.equal(row.eqLabel, 'Éq. (10) niveau D', 'critère = équation + niveau');
  assert.match(row.case, /\+S1-SMS$/, 'nom du séisme dans le cas');
  assert.ok(r.cases.some((c) => c.id === 'S1-SMS'));
  const names = row.calc.moments.map((mo) => mo.name);
  assert.ok(names.some((n) => n.startsWith('M_A')) && names.some((n) => n.startsWith('M_B')));
  near(row.calc.moments.find((mo) => mo.name.startsWith('M_B')).res, 9806.65 * 2, 1e-6, 'M_B en N·m');
  assert.ok(row.calc.items.some(([k]) => /effet de fond/.test(k)));
});

test('Analyse modale : Lanczos identique à la résolution complète', async () => {
  const { exampleModel } = await import('../src/core/model.js');
  const { buildMesh } = await import('../src/core/mesher.js');
  const { FeSystem } = await import('../src/fem/system.js');
  const mesh = buildMesh(exampleModel());
  const d = new FeSystem(mesh).modal({ maxModes: 30, method: 'dense' });
  const l = new FeSystem(mesh).modal({ maxModes: 30, method: 'lanczos' });
  assert.equal(l.modes.length, 30);
  d.modes.forEach((md, k) => {
    near(l.modes[k].freq, md.freq, 1e-9, `f${k + 1}`);
    md.effMass.forEach((e, dd) => assert.ok(Math.abs(l.modes[k].effMass[dd] - e) <= 1e-9 * d.totalMass[dd]));
  });
  // arrêt à la fréquence de coupure : premier mode au-delà conservé
  const c = new FeSystem(mesh).modal({ maxModes: 60, method: 'lanczos', fmax: 15 });
  assert.ok(c.modes.length < 30 && c.modes[c.modes.length - 1].freq > 15 && c.modes[c.modes.length - 2].freq <= 15);
});

// Références : méthode des forces indépendante (intégration des énergies de
// flexion EI/k, torsion GJ et effort normal EA le long de la fibre moyenne, coudes
// sur l'arc exact), ligne encastrée aux deux extrémités, ΔT = 200 °C, α = 12e-6.
function thermalFrame(withBends) {
  const m = setup({ alpha: 12, maxLen: 250 });
  m.components = ensureIds({
    components: [
      pipe('1', '2', 4000, 0, 0, { T1: 220 }),
      pipe('2', '3', 0, 3000, 0, { T1: 220 }),
      pipe('3', '4', 0, 0, 2500, { T1: 220 }),
      ...(withBends ? [{ type: 'bend', node: '2', radiusType: 'LR' }, { type: 'bend', node: '3', radiusType: 'LR' }] : []),
      sup('1', 'anchor'),
      sup('4', 'anchor'),
    ],
  }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  const T = r.cases[0];
  return (lab) => {
    const ni = r.mesh.nodeIndex.get(lab);
    let mx = 0;
    r.mesh.elements.forEach((e, ie) => {
      for (const end of [0, 1]) if ((end ? e.n2 : e.n1) === ni) mx = Math.max(mx, Math.hypot(...T.elemForces.slice(ie * 12 + end * 6 + 3, ie * 12 + end * 6 + 6)));
    });
    return mx;
  };
}

test('Dilatation, cadre 3D bi-encastré : moments = méthode des forces (flexion + torsion)', () => {
  const M = thermalFrame(false);
  const ref = { 1: 5566793, 2: 5443025, 3: 3558930, 4: 5926494 };
  for (const [n, v] of Object.entries(ref)) near(M(n), v, 2e-3, `M nœud ${n}`);
});

test('Dilatation, cadre 3D avec coudes LR : moments = méthode des forces sur l’arc (k = 1,65/h)', () => {
  const M = thermalFrame(true);
  const ref = { 1: 4497883, '2A': 2920531, '2M': 3120691, '2B': 2991377, '3A': 2162906, '3M': 2274956, '3B': 2114218, 4: 4457442 };
  for (const [n, v] of Object.entries(ref)) near(M(n), v, 2e-3, `M nœud ${n}`);
});

test('RCC-M C 3658 : Z = π·r²·eₙ, piquage réduit π·r′ₘ²·tₛ (tₛ = min(Tᵣ, i·T_b)), points des coudes', () => {
  const m = setup({ alpha: 12, maxLen: 500 });
  m.sections.push({ id: 'B', od: 60.3, t: 3.91, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 });
  m.components = ensureIds({
    components: [
      pipe('1', '2', 2000, 0, 0, { T1: 200 }),
      pipe('2', '3', 2000, 0, 0, { T1: 200 }),
      pipe('2', '4', 0, 1500, 0, { T1: 200, section: 'B' }),
      pipe('4', '5', 0, 0, 1500, { T1: 200, section: 'B' }),
      { type: 'tee', node: '2', teeType: 'welding' },
      { type: 'bend', node: '4', radiusType: 'LR' },
      sup('1', 'anchor'), sup('3', 'anchor'), sup('5', 'anchor'),
    ],
  }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  let r = runAnalysis(m);
  const run = pipeSection(m.sections[0]);
  const br = pipeSection(m.sections[1]);
  const rows = r.check.rows.filter((x) => x.eq === '7');
  const zOf = (x) => x.detail.Z;
  // tube principal au té et tube droit courant
  near(zOf(rows.find((x) => x.node === '1')), Math.PI * run.rm ** 2 * run.t, 1e-12, 'Z tube');
  // tronçon réduit au té
  const brRow = rows.find((x) => x.node === '2' && r.mesh.elements[x.ie].sec.od < 100);
  const i = brRow.detail.i;
  near(zOf(brRow), Math.PI * br.rm ** 2 * Math.min(run.t, i * br.t), 1e-12, 'Z piquage réduit');
  // coudes : points intérieurs (option du projet)
  const inner = (rs) => rs.filter((x) => x.eq === '7' && x.comp === 'Coude 4' && !['4A', '4B'].includes(x.node)).length;
  assert.ok(inner(r.check.rows) > 0, 'points intérieurs vérifiés par défaut');
  m.settings.bendInnerPoints = false;
  r = runAnalysis(m);
  assert.equal(inner(r.check.rows), 0, 'extrémités seulement');
  assert.ok(r.check.rows.some((x) => x.comp === 'Coude 4' && x.node === '4A'));
});

test('Amortissement : loi constante ou variable (5 % → 2 % entre 10 et 20 Hz), CQC à amortissements différents', async () => {
  const { dampingOf } = await import('../src/loads/seismic.js');
  const v = { dampingLaw: 'variable', dampLow: 5, fLow: 10, dampHigh: 2, fHigh: 20 };
  near(dampingOf(v, 5), 0.05, 1e-12, 'ξ sous f₁');
  near(dampingOf(v, 15), 0.035, 1e-12, 'ξ interpolé');
  near(dampingOf(v, 30), 0.02, 1e-12, 'ξ au-delà de f₂');
  near(dampingOf({ damping: 4 }, 30), 0.04, 1e-12, 'constant');
  // formule générale : ξᵢ = ξⱼ redonne la formule à amortissement commun
  const r = 1.1;
  const xi = 0.05;
  const ref = (8 * xi * xi * (1 + r) * r ** 1.5) / ((1 - r * r) ** 2 + 4 * xi * xi * r * (1 + r) ** 2);
  near(cqcRho(1, r, xi, xi), ref, 1e-12, 'ρ commun');
  assert.ok(cqcRho(1, r, 0.05, 0.02) < ref && cqcRho(1, r, 0.05, 0.02) > cqcRho(1, r, 0.02, 0.02), 'ρ entre les deux amortissements');
  // calcul complet : loi variable à ξ₁ = ξ₂ = 5 % identique à 5 % constant
  const m = exampleModel();
  const s = m.loadCases.find((c) => c.type === 'seismic');
  const base = runAnalysis(m).cases.find((c) => c.type === 'seismic').supportLoads;
  Object.assign(s, { dampingLaw: 'variable', dampLow: 5, dampHigh: 5 });
  const same = runAnalysis(m).cases.find((c) => c.type === 'seismic').supportLoads;
  for (let k = 0; k < base.length; k++) near(same[k], base[k], 1e-9, `réaction ${k}`);
});

test('Supports variable et constant : précharge (poids) et raideur (dilatation)', () => {
  // console horizontale de longueur L sous son poids w, support constant en bout
  // de précharge 3wL/8 : flèche nulle en bout (poutre console-appuyée)
  const L = 3000;
  const m = setup({ density: 7850, maxLen: 100 });
  const sp = pipeSection(m.sections[0]);
  const w = sp.A * 7850e-9 * 1e-3 * 9806.65; // N/mm (masse en t/mm³ × g en mm/s²)
  m.components = ensureIds({ components: [pipe('1', '2', L, 0, 0), sup('1', 'anchor'), sup('2', 'constant', { preload: (3 * w * L) / 8 })] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true, fluid: false, insulation: false }];
  let r = runAnalysis(m);
  const uz = nodeDisp(r, 'W', '2')[2];
  assert.ok(Math.abs(uz) < 1e-3, `flèche nulle (${uz})`);
  const k2 = r.mesh.supports.findIndex((s) => s.kind === 'constant');
  near(r.cases[0].supportLoads[k2 * 6 + 2], (-3 * w * L) / 8, 1e-9, 'effort sur le support constant');
  // support variable : effort sous poids = P − k·u_z ; dilatation verticale contre le ressort
  const k = 50; // N/mm
  const m2 = setup({ density: 0, alpha: 12, maxLen: 500 });
  m2.components = ensureIds({ components: [pipe('1', '2', 0, 0, 2000, { T1: 220 }), sup('1', 'anchor'), sup('2', 'variable', { stiffness: k, preload: 1000 })] }).components;
  m2.loadCases = [{ id: 'W', type: 'weight', enabled: true }, { id: 'T1', type: 'thermal', enabled: true }];
  r = runAnalysis(m2);
  const kv = r.mesh.supports.findIndex((s) => s.kind === 'variable');
  const W = r.cases.find((c) => c.id === 'W');
  const T = r.cases.find((c) => c.id === 'T1');
  const delta = 12e-6 * 200 * 2000;
  const EA = 200000 * sp.A;
  near(-T.supportLoads[kv * 6 + 2], (-k * delta) / (1 + (k * 2000) / EA), 1e-6, 'ΔF thermique = −k·αΔT·L/(1 + kL/EA)');
  const uW = nodeDisp(r, 'W', '2')[2];
  near(-W.supportLoads[kv * 6 + 2], 1000 - k * uW, 1e-6, 'effort sous poids = P − k·u_z');
  // ancien type « ressort » relu comme support variable
  const old = JSON.parse(JSON.stringify(m2));
  old.components.find((c) => c.kind === 'variable').kind = 'spring';
  assert.equal(normalizeModel(old).components.find((c) => c.type === 'support' && c.node === '2').kind, 'variable');
});

test('Spectre : interpolation log-log ou linéaire', () => {
  const pts = [[8, 1], [15, 0.55]];
  near(spectrumAt(pts, 13.2, 'linear'), 1 - (5.2 / 7) * 0.45, 1e-12, 'linéaire');
  near(spectrumAt(pts, 13.2), Math.exp(Math.log(0.55) * (Math.log(13.2 / 8) / Math.log(15 / 8))), 1e-12, 'log-log');
});

test('Repère local U, V, W : axes, projection et séisme projeté avant combinaison', async () => {
  const { localAxes } = await import('../src/core/frames.js');
  const { bodyForceLoads } = await import('../src/loads/common.js');
  const close = (a, b, msg) => a.forEach((v, i) => near(v, b[i], 1e-12, `${msg}[${i}]`));
  // tube horizontal suivant +X, Z vertical : U = +Y, V = +Z, W = +X
  let f = localAxes([1, 0, 0], [0, 0, 1]);
  close(f.U, [0, 1, 0], 'U');
  close(f.V, [0, 0, 1], 'V');
  // tube vertical : U = X, V = W × U
  f = localAxes([0, 0, 1], [0, 0, 1]);
  close(f.U, [1, 0, 0], 'U vertical');
  close(f.V, [0, 1, 0], 'V vertical');
  // vertical Y (convention de l'autre logiciel) : tube suivant X → U = −Z, V = Y
  f = localAxes([1, 0, 0], [0, 1, 0]);
  close(f.U, [0, 0, -1], 'U (Y vertical)');
  // ligne biaise à 45° dans le plan horizontal, encastrée en 1
  const m = setup({ density: 7850, maxLen: 500 });
  m.components = ensureIds({ components: [pipe('1', '2', 2000, 2000, 0, { T1: 150 }), pipe('2', '3', 0, 0, 1500, { T1: 150 }), sup('1', 'anchor'), sup('3', 'guide')] }).components;
  m.loadCases = [
    { id: 'T1', type: 'thermal', enabled: true },
    { id: 'S1', type: 'seismic', enabled: true, method: 'static', directional: 'SRSS', staticAcc: { X: 1, Y: 0.5 }, levels: [{ level: 'C', enabled: true, factor: 1 }] },
  ];
  const r = runAnalysis(m);
  const fr = r.mesh.frames;
  const k1 = r.mesh.nodeIndex.get('1');
  const s2 = Math.SQRT1_2;
  close(fr[k1].W, [s2, s2, 0], 'W au nœud 1');
  close(fr[k1].U, [-s2, s2, 0], 'U au nœud 1');
  const dot = (a, v, o) => a[0] * v[o] + a[1] * v[o + 1] + a[2] * v[o + 2];
  const T = r.cases.find((c) => c.id === 'T1');
  const loc = (frm, v, o) => [frm.U, frm.V, frm.W].map((a) => dot(a, v, o));
  near(T.supportLoadsLocal[2], loc(fr[k1], T.supportLoads, 0)[2], 1e-9, 'effort axial W (thermique)');
  const i2 = r.mesh.nodeIndex.get('2');
  close(Array.from(T.uLocal.slice(i2 * 6, i2 * 6 + 3)), loc(fr[i2], T.u, i2 * 6), 'déplacement local (thermique)');
  // séisme : réponses directionnelles signées projetées, puis SRSS
  const dirs = [[9806.65, 0, 0], [0, 0.5 * 9806.65, 0]].map((a) => r.sys.solveStatic(bodyForceLoads(r.sys, a)));
  const S = r.cases.find((c) => c.base === 'S1');
  for (let d = 0; d < 3; d++) {
    const exp = Math.hypot(...dirs.map((x) => loc(fr[k1], x.supportLoads, 0)[d]));
    near(S.supportLoadsLocal[d], exp, 1e-6, `effort sismique local ${'UVW'[d]}`);
  }
  // la projection de l'enveloppe globale ne donnerait pas le même résultat
  const wrong = Math.abs(loc(fr[k1], S.supportLoads, 0)[2]);
  assert.ok(Math.abs(wrong - S.supportLoadsLocal[2]) > 1, 'projection avant combinaison');
});

test('Forces nodales : console chargée en bout (flèche PL³/3EI, moment M·L/EI)', () => {
  const m = setup({ maxLen: 250 });
  m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'F1', type: 'forces', enabled: true, forces: [{ node: '2', FX: 0, FY: 0, FZ: -1000, MX: 0, MY: 0, MZ: 0 }, { node: '2', FX: 0, FY: 0, FZ: 0, MX: 0, MY: 0, MZ: 500 }] }];
  const r = runAnalysis(m);
  const I = r.mesh.elements[0].sec.I;
  const u = nodeDisp(r, 'F1', '2');
  near(u[2], (-1000 * 2000 ** 3) / (3 * 200000 * I), 1e-4, 'flèche (encastrement par pénalité)');
  near(u[5], (500e3 * 2000) / (200000 * I), 1e-4, 'rotation sous MZ');
  m.loadCases[0].forces[0].node = 'X';
  assert.throws(() => runAnalysis(m), /inexistant/);
});

test('Forces nodales : avertissement (hors équations du code)', () => {
  const m = setup();
  m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'F1', type: 'forces', label: 'Efforts', enabled: true, forces: [{ node: '2', FZ: -100 }] }];
  const r = runAnalysis(m);
  assert.ok(r.warnings.some((w) => /F1.*sans effet sur les équations/.test(w)), r.warnings.join(' | '));
});

test('Réduction concentrique / excentrique : sections interpolées, i du RCC-M C 3673, sections des extrémités', async () => {
  const { reducerSif } = await import('../src/components/reducer.js');
  const m = setup({ density: 7850, maxLen: 500 });
  m.sections.push({ id: 'B', od: 114.3, t: 6.02, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 });
  const red = { type: 'reducer', n1: '2', n2: '3', dx: 152, dy: 0, dz: 0, kind: 'eccentric', section: 'S', section2: 'B', weld: 'flush', alpha: '', material: 'M', T1: 150, P1: 0 };
  m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0, { T1: 150 }), red, pipe('3', '4', 0, 2000, 0, { section: 'B', T1: 150 }), sup('1', 'anchor'), sup('4', 'anchor')] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }, { id: 'T1', type: 'thermal', enabled: true }];
  let r = runAnalysis(m);
  // angle non saisi : i = 2,0 (valeur maximale) et avertissement (QUESTIONS § 7 bis)
  assert.ok(r.mesh.elements.filter((e) => e.kind === 'reducer').every((e) => e.factors.i === 2 && e.reducer.alpha == null));
  assert.ok(r.warnings.some((w) => /angle du cône α non saisi : i = 2,0 par défaut.*19,6°/.test(w)), r.warnings.join(' | '));
  // excentrique, angle saisi : i = 0,5 + 0,01·α·√(D₂/t₂)
  const alpha = (Math.atan((168.3 - 114.3) / 152) * 180) / Math.PI;
  m.components.find((c) => c.type === 'reducer').alpha = alpha;
  r = runAnalysis(m);
  assert.ok(!r.warnings.some((w) => /non saisi/.test(w)));
  const els = r.mesh.elements.filter((e) => e.kind === 'reducer');
  assert.equal(els.length, 6);
  near(els[0].reducer.alpha, alpha, 1e-9, 'α excentrique');
  near(els[0].factors.i, 0.5 + 0.01 * alpha * Math.sqrt(114.3 / 6.02), 1e-9, 'i');
  assert.equal(els[0].factors.k, 1);
  // continuité des sections et extrémités exactes
  const ends = els.flatMap((e) => e.endSec.map((s) => s.od)).sort((a, b) => b - a);
  near(ends[0], 168.3, 1e-9, 'gros bout');
  near(ends[ends.length - 1], 114.3, 1e-9, 'petit bout');
  // poids : masse du cône = ρ·∫A(x)dx (A quadratique en x : Simpson exact ; 6 sous-éléments au point milieu)
  const mass = els.reduce((s, e) => s + e.mpl.metal * e.massLength, 0) * 1000;
  const A = (D, t) => (Math.PI / 4) * (D * D - (D - 2 * t) ** 2);
  near(mass, (7850e-9 * (A(168.3, 7.11) + 4 * A((168.3 + 114.3) / 2, (7.11 + 6.02) / 2) + A(114.3, 6.02)) * 152) / 6, 0.002, 'masse du cône (kg)');
  // vérification : la ligne du petit bout utilise D₂, t₂
  const row = r.check.rows.find((x) => x.eq === '7' && x.node === '3' && x.kind === 'reducer');
  near(row.detail.Z, Math.PI * ((114.3 - 6.02) / 2) ** 2 * 6.02, 1e-9, 'Z au petit bout');
  near(row.detail.i, els[0].factors.i, 1e-12, 'i à l’extrémité');
  // soudures brutes de soudage (défaut) : i = 1,8 aux extrémités, sur la réduction et les tubes voisins
  m.components.find((c) => c.type === 'reducer').weld = 'aswelded';
  const rw = runAnalysis(m);
  for (const n of ['2', '3']) for (const x of rw.check.rows.filter((y) => y.eq === '7' && y.node === n)) near(x.detail.i, 1.8, 1e-12, `soudure au nœud ${n} (${x.elem})`);
  assert.ok(rw.check.rows.filter((y) => y.eq === '7' && y.node === '2>3.3').every((x) => x.detail.i < 1.8), 'pas de soudure dans le cône');
  // concentrique : angle déduit donné pour information dans l'avertissement (demi-angle), domaine de validité
  Object.assign(m.components.find((c) => c.type === 'reducer'), { kind: 'concentric', alpha: '' });
  r = runAnalysis(m);
  assert.ok(r.warnings.some((w) => /non saisi.*10,1°/.test(w)), r.warnings.join(' | '));
  // ASME B31.3 : i = 1 sur les réductions, pas d'avertissement
  m.code = { id: 'b31-3', params: {} };
  assert.ok(!runAnalysis(normalizeModel(m)).warnings.some((w) => /non saisi/.test(w)));
  m.code = { id: 'rccm-c', params: {} };
  assert.equal(reducerSif({ alpha: 70, D1: 168.3, t1: 7.11, D2: 114.3, t2: 6.02 }).i, 2, 'α > 60° : i = 2');
  assert.equal(reducerSif({ alpha: 5, D1: 168.3, t1: 7.11, D2: 114.3, t2: 6.02 }).i, 1, 'i ≥ 1');
  // coude contre une réduction : refusé
  m.components.push({ type: 'bend', node: '3', id: 'b3' });
  assert.throws(() => runAnalysis(m), /réduction/);
});

test('Dilatation au module à chaud (défaut) : réactions à Eh, étendue de moments ramenée à Ec', () => {
  const m = setup({ maxLen: 250 });
  m.materials[0].table = [{ T: 20, E: 200000, alpha: 12, S: 100, Sy: 200 }, { T: 400, E: 160000, alpha: 12, S: 100, Sy: 200 }];
  m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0, { T1: 400 }), pipe('2', '3', 0, 1500, 0, { T1: 400 }), sup('1', 'anchor'), sup('3', 'anchor')] }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const hot = runAnalysis(m);
  m.settings.thermalModulus = 'cold';
  const cold = runAnalysis(m);
  const Eh = 160000; // E à 400 °C
  // ligne de module uniforme : réactions ∝ E, déplacements identiques
  for (let d = 0; d < 6; d++) near(hot.cases[0].supportLoads[d], (cold.cases[0].supportLoads[d] * Eh) / 200000, 1e-4, `réaction ${d} (ancrages par pénalité)`);
  near(nodeDisp(hot, 'T1', '2')[0], nodeDisp(cold, 'T1', '2')[0], 1e-6, 'déplacement');
  // éq. (7) : mêmes contraintes (moments × Ec/Eh)
  const s7 = (r) => r.check.rows.filter((x) => x.eq === '7').map((x) => x.stress);
  s7(hot).forEach((v, k) => near(v, s7(cold)[k], 1e-4, `éq. (7) ${k}`));
  assert.equal(hot.check.rows.find((x) => x.eq === '7').detail.kE, 200000 / Eh);
});

test('Té : tronçon rigide au départ de la dérivation (De/2 du collecteur), vérifiée au nœud du té', () => {
  const m = setup({ density: 7850, maxLen: 200 });
  m.sections.push({ id: 'B', od: 114.3, t: 6.02, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 });
  m.components = ensureIds({
    components: [
      pipe('1', '2', 2000, 0, 0, { T1: 200 }), pipe('2', '3', 2000, 0, 0, { T1: 200 }), pipe('2', '4', 0, 1000, 0, { section: 'B', T1: 200 }),
      { type: 'tee', node: '2', teeType: 'welding' }, sup('1', 'anchor'), sup('3', 'anchor'), sup('4', 'anchor'),
    ],
  }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  const r = runAnalysis(m);
  const rig = r.mesh.elements.filter((e) => e.rigid);
  assert.equal(rig.length, 1);
  near(rig[0].L, 168.3 / 2, 1e-9, 'longueur = De/2 du collecteur');
  assert.equal(rig[0].sec.od, 114.3, 'section de la dérivation');
  // vérification de la dérivation au nœud du té, avec le facteur du té
  const row = r.check.rows.find((x) => x.eq === '7' && x.node === '2' && x.ie === rig[0].index);
  assert.ok(row && row.comp.startsWith('Té'), 'dérivation vérifiée au té');
  // sans l'option : pas de tronçon rigide, dérivation plus souple → moment plus faible
  m.settings.teeRigidBranch = false;
  const r0 = runAnalysis(m);
  assert.equal(r0.mesh.elements.filter((e) => e.rigid).length, 0);
  const anchor = (rr) => Math.abs(rr.cases[0].supportLoads[2 * 6 + 1]);
  assert.ok(anchor(r) > anchor(r0), 'dérivation raidie');
});

test('Division d’un tube : parties égales ou longueurs saisies, géométrie et résultats inchangés', async () => {
  const { splitPipe, proposeLabels } = await import('../src/core/edit.js');
  const m = setup({ density: 7850, maxLen: 100 });
  m.components = ensureIds({ components: [pipe('10', '20', 3000, 0, 0, { T1: 150 }), pipe('20', '30', 0, 2000, 0, { T1: 150 }), sup('10', 'anchor'), sup('30', 'anchor')] }).components;
  m.loadCases = [{ id: 'W', type: 'weight', enabled: true }, { id: 'T1', type: 'thermal', enabled: true }];
  const before = runAnalysis(structuredClone(m));
  const id = m.components[0].id;
  assert.deepEqual(proposeLabels(m, m.components[0], 2), ['11', '12']);
  const names = splitPipe(m, id, { parts: 3 });
  assert.deepEqual(names, ['11', '12']);
  const pipes = m.components.filter((c) => c.type === 'pipe');
  assert.deepEqual(pipes.slice(0, 3).map((c) => [c.n1, c.n2, c.dx]), [['10', '11', 1000], ['11', '12', 1000], ['12', '20', 1000]]);
  assert.equal(new Set(m.components.map((c) => c.id)).size, m.components.length, 'identifiants uniques');
  const after = runAnalysis(m);
  for (let k = 0; k < 12; k++) near(after.cases[1].supportLoads[k], before.cases[1].supportLoads[k], 1e-6, `réaction ${k}`);
  // longueurs saisies : la dernière partie prend le reste ; repères imposés
  splitPipe(m, pipes[3].id, { lengths: [500, 300], labels: ['21', 'V'] });
  assert.deepEqual(m.components.filter((c) => c.type === 'pipe').slice(3).map((c) => [c.n1, c.n2, c.dy]), [['20', '21', 500], ['21', 'V', 300], ['V', '30', 1200]]);
  assert.throws(() => splitPipe(m, pipes[3].id, { lengths: [3000] }), /dépassement/);
  // somme égale à la longueur : pas de partie ajoutée
  const last = m.components.filter((c) => c.type === 'pipe').find((c) => c.n1 === 'V');
  assert.deepEqual(splitPipe(m, last.id, { lengths: [1000, 200] }), ['V_1']);
  assert.deepEqual(m.components.filter((c) => c.type === 'pipe').filter((c) => ['V', 'V_1'].includes(c.n1)).map((c) => c.dy), [1000, 200]);
  assert.throws(() => splitPipe(m, pipes[0].id, { parts: 2, labels: ['12'] }), /déjà utilisé/);
});

test('Température de référence 0 °C prise en compte (et non remplacée par 20 °C)', () => {
  const m = setup({ alpha: 12 });
  m.settings.tRef = 0;
  m.settings.thermalModulus = 'cold';
  m.components = ensureIds({ components: [pipe('1', '2', 1000, 0, 0, { T1: 100 }), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'T1', type: 'thermal', enabled: true }];
  // dilatation libre de 0 à 100 °C : ᾱ·(100 − 20) + ᾱ·(20 − 0) = ᾱ·100
  near(nodeDisp(runAnalysis(m), 'T1', '2')[0], 12e-6 * 100 * 1000, 1e-6, 'allongement depuis 0 °C');
  m.settings.tRef = '';
  near(nodeDisp(runAnalysis(m), 'T1', '2')[0], 12e-6 * 80 * 1000, 1e-6, 'saisie vide : 20 °C');
});

test('RCC-M, figure C 3680.1 : piquage renforcé, h = 4,05 t_n/r au-delà de t_e = 1,5 t_n (note 5)', () => {
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const f = (pad) => componentFactors({ kind: 'tee', teeType: 'reinforced', pad, sec });
  near(f(7.11).i, 0.9 / ((7.11 * 1.5) ** 2.5 / (7.11 ** 1.5 * sec.rm)) ** (2 / 3), 1e-12, 'renfort = t_n');
  near(f(1.5 * 7.11).h, (1.75 ** 2.5 * 7.11) / sec.rm, 1e-12, 't_e = 1,5 t_n : formule générale');
  near(f(30).h, (4.05 * 7.11) / sec.rm, 1e-12, 't_e > 1,5 t_n : h = 4,05 t_n/r');
  // la valeur de la note prolonge la formule générale (1,75^2,5 = 4,051)
  near(f(30).i, f(1.5 * 7.11).i, 3e-4, 'continuité au seuil');
  // tés à souder ANSI B16.9 et piquages non renforcés
  near(componentFactors({ kind: 'tee', teeType: 'welding', sec }).h, (4.4 * 7.11) / sec.rm, 1e-12, 'té à souder');
  near(componentFactors({ kind: 'tee', teeType: 'unreinforced', sec }).h, 7.11 / sec.rm, 1e-12, 'piquage non renforcé');
});

test('RCC-M, figure C 3680.2 : piquage, indices distincts pour le collecteur et la dérivation', () => {
  // collecteur DN200 (219,1 × 8,18), dérivation DN80 (88,9 × 5,49) : valeurs retenues par le logiciel de
  // référence sur la variante « piquage » du cas NL-COLLECTEUR (docs/validation)
  const run = pipeSection({ od: 219.1, t: 8.18 });
  const br = pipeSection({ od: 88.9, t: 5.49 });
  const f = (role) => componentFactors({ kind: 'tee', teeType: 'branch', sec: run, branchSec: br, role });
  const a = (run.rm / run.t) ** (2 / 3);
  near(0.4 * a * (br.rm / run.rm), 0.8696, 1e-3, 'collecteur : formule sous le minimum');
  assert.equal(f('run').i, 1.5, 'collecteur : i ≥ 1,5');
  near(f('branch').i, 1.5 * a * Math.sqrt(br.rm / run.rm) * (br.t / run.t) * (br.rm / (br.od / 2)), 1e-12, 'dérivation : formule');
  near(f('branch').i, 3.266, 2e-4, 'dérivation : valeur du logiciel de référence');
  // sur un modèle : rôles des trois extrémités, module propre de la dérivation, conditions d'emploi
  const build = (branchOd, branchT, code) => {
    const m = emptyModel();
    m.materials = [{ id: 'M', name: 'm', density: 7850, nu: 0.3, table: [{ T: 20, E: 200000, alpha: 12, S: 120, Sy: 240 }, { T: 300, E: 190000, alpha: 13, S: 120, Sy: 200 }] }];
    m.sections = [{ id: 'R', od: 219.1, t: 8.18, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }, { id: 'B', od: branchOd, t: branchT, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
    m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true }];
    m.settings.teeRigidBranch = false;
    const pipe = (n1, n2, dx, dy, section) => ({ type: 'pipe', n1, n2, dx, dy, dz: 0, section, material: 'M', T1: 20, P1: 1 });
    m.components.push(pipe('10', '20', 2000, 0, 'R'), pipe('20', '30', 2000, 0, 'R'), pipe('20', '40', 0, 1500, 'B'));
    m.components.push({ type: 'tee', node: '20', teeType: 'branch', pad: '', sif: '', label: 'P' });
    for (const n of ['10', '30', '40']) m.components.push({ type: 'support', node: n, kind: 'anchor', stiffness: '', dofs: '', imposed: '', label: `A${n}` });
    if (code) m.code = { ...m.code, id: code };
    return runAnalysis(normalizeModel(ensureIds(m)));
  };
  const r = build(88.9, 5.49);
  const at20 = r.check.rows.filter((x) => x.node === '20' && x.eq === '6');
  assert.equal(at20.length, 3);
  const branchRow = at20.find((x) => x.elem.includes('40'));
  near(branchRow.detail.i, f('branch').i, 1e-12, 'indice de la dérivation');
  near(branchRow.detail.Z, Math.PI * br.rm ** 2 * br.t, 1e-12, 'Z = π·r′ₘ²·T′_b');
  for (const x of at20.filter((x) => x !== branchRow)) {
    assert.equal(x.detail.i, 1.5, `indice du collecteur (${x.elem})`);
    near(x.detail.Z, Math.PI * run.rm ** 2 * run.t, 1e-12, `Z = π·R_m²·T_r (${x.elem})`);
  }
  assert.ok(!r.warnings.some((w) => w.includes('C 3680.2')), 'dans le domaine');
  // r′_m/R_m > 0,5 : avertissement ; autre code : calculé comme un té de fabrication non renforcé
  assert.ok(build(168.3, 7.11).warnings.some((w) => w.includes('C 3680.2') && w.includes('0,5')));
  const b31 = build(88.9, 5.49, 'b31-3');
  assert.ok(b31.warnings.some((w) => w.includes('C 3680.2') && w.includes('non renforcé')));
});

test('RCC-M, figure C 3680.1 : domaine D_o/t_n ≤ 100 signalé', () => {
  const build = (t) => {
    const m = setup({ density: 7850, maxLen: 500 });
    m.sections[0].od = 508;
    m.sections[0].t = t;
    m.components = ensureIds({ components: [pipe('1', '2', 2000, 0, 0), sup('1', 'anchor')] }).components;
    m.loadCases = [{ id: 'W', type: 'weight', enabled: true }];
    return runAnalysis(m);
  };
  assert.ok(!build(6.35).warnings.some((w) => /figure C 3680\.1/.test(w)), 'D_o/t_n = 80');
  const thin = build(4.78);
  assert.ok(508 / 4.78 > 100);
  assert.ok(thin.warnings.some((w) => /Dₒ\/tₙ > 100.*figure C 3680\.1/.test(w)), 'D_o/t_n = 106');
});

test('Contrôle de Sturm : nombre de modes sous une fréquence, modes doubles compris', async () => {
  const { buildMesh } = await import('../src/core/mesher.js');
  const { FeSystem } = await import('../src/fem/system.js');
  // colonne verticale encastrée : modes de flexion doubles (symétrie de révolution)
  const m = setup({ density: 7850, maxLen: 60 });
  m.components = ensureIds({ components: [pipe('1', '2', 0, 0, 6000), sup('1', 'anchor')] }).components;
  const sys = new FeSystem(buildMesh(m));
  const dense = sys.modal({ maxModes: 30, method: 'dense' }).modes.map((x) => x.freq);
  near(dense[0], dense[1], 1e-6, 'premier mode double');
  for (const f of [0.5 * dense[0], 0.5 * (dense[1] + dense[2]), 0.5 * (dense[5] + dense[6]), 1.01 * dense[9]]) {
    assert.equal(sys.sturmCount(f), dense.filter((x) => x < f).length, `Sturm à ${f.toFixed(1)} Hz`);
  }
  // Lanczos : mêmes modes que la résolution complète, contrôle de Sturm satisfait
  const sys2 = new FeSystem(buildMesh(m));
  const lz = sys2.modal({ maxModes: 30, method: 'lanczos', fmax: dense[6] * 1.05 });
  assert.equal(lz.sturm.missing, 0);
  assert.equal(lz.sturm.expected, dense.filter((x) => x < dense[6] * 1.05).length);
  lz.modes.forEach((x, k) => near(x.freq, dense[k], 1e-7, `mode ${k + 1}`));
});

test('Avertissements de validité : poids cumulés, appui soulevé, coupure en zone amplifiée, SRSS et modes voisins, maillage lâche', () => {
  const m = setup({ density: 7850, maxLen: 3000 });
  m.components = ensureIds({
    components: [pipe('1', '2', 3000, 0, 0, { T1: 200 }), pipe('2', '3', 0, 0, 3000, { T1: 200 }), pipe('3', '4', 3000, 0, 0, { T1: 200 }), sup('1', 'anchor'), sup('3', 'rest', { label: 'R1' }), sup('4', 'anchor')],
  }).components;
  const spectrum = { factor: 1, points: [[1, 0.2], [5, 1], [20, 1], [40, 0.3], [100, 0.3]] };
  m.loadCases = [
    { id: 'W', type: 'weight', enabled: true },
    { id: 'W2', type: 'weight', enabled: true, fluid: false },
    { id: 'T1', type: 'thermal', enabled: true },
    { id: 'S1', type: 'seismic', enabled: true, method: 'spectral', cutoff: 25, modal: 'SRSS', directional: 'SRSS', rigid: 'none', missingMass: true, levels: [{ level: 'C', enabled: true, factor: 1 }], spectra: { X: spectrum, Y: spectrum, Z: spectrum } },
  ];
  const w = runAnalysis(m).warnings.join('\n');
  assert.match(w, /2 cas de poids propre actifs/);
  assert.match(w, /Appui\(s\) soulevé\(s\) — R1 \(nœud 3\)/);
  assert.match(w, /zone amplifiée du spectre/);
  assert.match(w, /trop long\(s\)/);
  // modèle sain : aucun avertissement
  m.settings.meshMaxLength = 300;
  m.loadCases = [m.loadCases[0], { ...m.loadCases[3], cutoff: 40, modal: 'CQC' }];
  m.components = m.components.filter((c) => c.kind !== 'rest');
  assert.deepEqual(runAnalysis(m).warnings, []);
});

test('Ancrage rigide devant le tube retenu : console de gros diamètre (flèche PL³/3EI à 0,1 % près)', () => {
  const m = setup({ maxLen: 250 });
  m.sections = [{ id: 'S', od: 1219, t: 25.4, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.components = ensureIds({ components: [pipe('1', '2', 1500, 0, 0), sup('1', 'anchor')] }).components;
  m.loadCases = [{ id: 'F1', type: 'forces', enabled: true, forces: [{ node: '2', FZ: -10000 }] }];
  const r = runAnalysis(m);
  near(nodeDisp(r, 'F1', '2')[2], (-10000 * 1500 ** 3) / (3 * 200000 * r.mesh.elements[0].sec.I), 1e-3, 'flèche');
});

test('Dispositif auto-bloquant : libre en poids et en dilatation, bloqué en modal et en séisme', () => {
  const m = setup({ density: 7850, maxLen: 250 });
  const spectrum = { factor: 1, points: [[1, 0.5], [100, 0.5]] };
  const seismic = { id: 'S1', type: 'seismic', enabled: true, method: 'spectral', cutoff: 60, modal: 'CQC', directional: 'SRSS', rigid: 'none', missingMass: true, levels: [{ level: 'C', enabled: true, factor: 1 }], spectra: { X: spectrum, Y: spectrum, Z: spectrum } };
  const build = (extra) => {
    m.components = ensureIds({ components: [pipe('1', '2', 4000, 0, 0, { T1: 150 }), sup('1', 'anchor'), ...extra] }).components;
    m.loadCases = [{ id: 'W', type: 'weight', enabled: true }, { id: 'T1', type: 'thermal', enabled: true }, seismic];
    return runAnalysis(m);
  };
  const free = build([]);
  const snub = build([sup('2', 'snubber', { dir: 'vertical', label: 'DAB' })]);
  const rest = build([sup('2', 'clamp')]);
  const k = snub.mesh.supports.findIndex((s) => s.label === 'DAB');
  // statique : comme sans support (flèche de la console, aucun effort)
  near(nodeDisp(snub, 'W', '2')[2], nodeDisp(free, 'W', '2')[2], 1e-12, 'flèche de poids');
  near(nodeDisp(snub, 'T1', '2')[0], nodeDisp(free, 'T1', '2')[0], 1e-12, 'dilatation libre');
  assert.equal(snub.cases.find((c) => c.id === 'W').supportLoads[k * 6 + 2], 0);
  // dynamique : comme un appui bilatéral (première fréquence, effort sismique)
  near(snub.modal.modes[0].freq, rest.modal.modes[0].freq, 1e-9, 'fréquence');
  // la flexion horizontale reste libre (mode 1 inchangé) ; la flexion verticale est celle d'une poutre
  // encastrée-appuyée (15,42/3,516 = 4,39 fois la fréquence de la console)
  near(snub.modal.modes[0].freq, free.modal.modes[0].freq, 1e-6, 'mode horizontal inchangé');
  near(snub.modal.modes[1].freq / free.modal.modes[0].freq, 15.418 / 3.516, 0.01, 'mode vertical encastré-appuyé');
  const sS = snub.cases.find((c) => c.type === 'seismic');
  const rS = rest.cases.find((c) => c.type === 'seismic');
  assert.ok(sS.supportLoads[k * 6 + 2] > 0);
  near(sS.supportLoads[k * 6 + 2], rS.supportLoads[rest.mesh.supports.findIndex((s) => s.kind === 'clamp') * 6 + 2], 1e-9, 'effort sismique');
  assert.equal(snub.dynSys.dynamic, true);
  assert.equal(free.dynSys, free.sys, 'pas de second système sans support dynamique');
});

test('Jeux et courses : contrôle après calcul linéaire (jeu rattrapé, butée de support à ressort, appui décollant sous séisme)', () => {
  const m = setup({ density: 7850, maxLen: 250 });
  m.settings.vertical = 'Z';
  const spectrum = { factor: 1, points: [[1, 3], [100, 3]] };
  const seismic = { id: 'S1', type: 'seismic', enabled: true, method: 'spectral', cutoff: 60, modal: 'CQC', directional: 'SRSS', rigid: 'none', missingMass: true, levels: [{ level: 'C', enabled: true, factor: 1 }], spectra: { X: spectrum, Y: spectrum, Z: spectrum } };
  const run = (supports, cases = [{ id: 'W', type: 'weight', enabled: true }, { id: 'T1', type: 'thermal', enabled: true }]) => {
    m.components = ensureIds({ components: [pipe('1', '2', 3000, 0, 0, { T1: 220 }), pipe('2', '3', 0, 3000, 0, { T1: 220 }), sup('1', 'anchor'), ...supports] }).components;
    m.loadCases = cases;
    return runAnalysis(m);
  };
  // guide à jeu au coude : la dilatation du premier tube (≈ 7,9 mm suivant X) rattrape un jeu de 2 mm, pas un jeu de 20 mm
  const tight = run([sup('3', 'guide', { gap: '2', label: 'G' })]);
  const g = tight.contacts.find((c) => c.type === 'gap');
  assert.ok(g && g.limit === 2 && g.value > 7 && g.value < 9, JSON.stringify(g));
  assert.match(tight.warnings.join('\n'), /Jeu\(x\) rattrapé\(s\) — G \(nœud 3\)/);
  // direction à jeu : libre en statique (aucun effort), bloquée en dynamique
  assert.equal(tight.mesh.springs.find((s) => s.gapped).dynamicOnly, true);
  assert.ok(Array.from(tight.cases[1].supportLoads.slice(6, 12)).every((v) => v === 0));
  const loose = run([sup('3', 'guide', { gap: '20', label: 'G' })]);
  assert.deepEqual(loose.contacts, []);
  assert.deepEqual(loose.warnings, []);
  // support variable : course vers le haut dépassée en dilatation ? non (tube horizontal) ; course vers le bas sous poids, oui
  const hanger = run([sup('3', 'variable', { stiffness: 20, preload: 100, travelDown: 5, travelUp: 5, label: 'V' })]);
  const t = hanger.contacts.find((c) => c.type === 'travel');
  assert.ok(t && t.side === 'basse' && t.value > 5, JSON.stringify(t));
  assert.match(hanger.warnings.join('\n'), /Course de support à ressort dépassée — V \(nœud 3\) : butée basse/);
  const wide = run([sup('3', 'variable', { stiffness: 20, preload: 100, travelDown: 5000, travelUp: 5000, label: 'V' })]);
  assert.deepEqual(wide.contacts, []);
  // appui simple porteur, mais effort sismique vertical supérieur à la charge portée
  const posed = run([sup('3', 'rest', { label: 'R' })], [{ id: 'W', type: 'weight', enabled: true }, seismic]);
  const s = posed.contacts.find((c) => c.type === 'seismicLiftoff');
  assert.ok(s && s.value > s.limit && s.limit > 0, JSON.stringify(s));
  assert.match(posed.warnings.join('\n'), /décollerai\(en\)t sous séisme — R \(nœud 3\)/);
  // appui bilatéral : aucun contrôle de soulèvement
  assert.deepEqual(run([sup('3', 'clamp')], [{ id: 'W', type: 'weight', enabled: true }, seismic]).contacts, []);
});

test('Support à un té : directions axiale et latérale prises sur le collecteur, pas sur le piquage', async () => {
  const { buildMesh } = await import('../src/core/mesher.js');
  const m = setup();
  m.components.push(pipe('10', '20', 1000, 0, 0), pipe('20', '30', 1000, 0, 0), pipe('20', '40', 0, 800, 0), { type: 'tee', node: '20', teeType: 'welding', pad: '', sif: '', label: '' });
  m.components.push(sup('10', 'anchor'), sup('20', 'axial'), sup('20', 'guide'), { type: 'support', node: '20', kind: 'snubber', dir: 'axial', stiffness: '', label: 'DAB' });
  const mesh = buildMesh(normalizeModel(ensureIds(m)));
  const at = (kind) => mesh.springs.filter((s) => mesh.supports[s.support].kind === kind).map((s) => s.dir.map((v) => Math.abs(v)));
  const close = (d, ref) => d.every((v, k) => Math.abs(v - ref[k]) < 1e-9);
  assert.ok(close(at('axial')[0], [1, 0, 0]), 'butée axiale suivant le collecteur');
  assert.ok(close(at('snubber')[0], [1, 0, 0]), 'dispositif auto-bloquant axial suivant le collecteur');
  assert.ok(close(at('guide')[0], [0, 1, 0]), 'guide latéral perpendiculaire au collecteur');
});
