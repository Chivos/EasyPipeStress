// Code_Aster SSLL106 (V3.01.106) — tuyau droit encastré, solution analytique (RDM) : six efforts
// élémentaires en bout, pesanteur, dilatation libre et fréquences propres. Validation interne du
// modèle de poutre : géométrie oblique (vecteur 4, 3, 0), passage repère local → global, efforts
// internes à l'encastrement, masses (modes de flexion et de traction).
// Écart assumé : les masses sont concentrées aux nœuds en translation seulement (pratique des
// logiciels de tuyauterie), sans inertie de rotation ; le mode de torsion du document (157 Hz)
// n'existe donc pas ici, ce que le dernier test vérifie explicitement.
// Données : L = 5 m, rayon extérieur a = 40 mm, épaisseur 8 mm, E = 2·10¹¹ Pa, ν = 0,3,
// ρ = 7 800 kg/m³, α = 10⁻⁵ /K. Le document prend g = 10 m/s² ; l'application prend g = 9,80665 :
// la référence de pesanteur est ramenée à ce g. Les déplacements du document sont donnés à trois
// chiffres : on les vérifie contre les formules, et le calcul contre les formules à 10⁻⁴ près.
// Poutre d'Euler-Bernoulli (cisaillement désactivé), comme la solution de référence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';
import { G_STD } from '../src/core/units.js';

const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} vs ${b}`);

// unités du document (m, N, Pa)
const L = 5, a = 0.04, b = 0.032, E = 2e11, nu = 0.3, rho = 7800, alpha = 1e-5;
const G = E / (2 * (1 + nu));
const S = Math.PI * (a * a - b * b);
const I = (Math.PI / 4) * (a ** 4 - b ** 4);
const J = 2 * I;
// repère local : x selon (4, 3, 0)/5, y = (−3, 4, 0)/5, z = Z
const ex = [0.8, 0.6, 0], ey = [-0.6, 0.8, 0], ez = [0, 0, 1];
const toGlobal = (v) => [0, 1, 2].map((i) => v[0] * ex[i] + v[1] * ey[i] + v[2] * ez[i]);

/** Six chargements élémentaires de 500 N ou 500 N·m en bout, repère local, et leur solution en B. */
const P = 500;
const CASES = [
  { id: 'C1', f: [P, 0, 0], m: [0, 0, 0], u: [(P * L) / (E * S), 0, 0], r: [0, 0, 0] },
  { id: 'C2', f: [0, P, 0], m: [0, 0, 0], u: [0, (P * L ** 3) / (3 * E * I), 0], r: [0, 0, (P * L * L) / (2 * E * I)] },
  { id: 'C3', f: [0, 0, P], m: [0, 0, 0], u: [0, 0, (P * L ** 3) / (3 * E * I)], r: [0, -(P * L * L) / (2 * E * I), 0] },
  { id: 'C4', f: [0, 0, 0], m: [P, 0, 0], u: [0, 0, 0], r: [(P * L) / (G * J), 0, 0] },
  { id: 'C5', f: [0, 0, 0], m: [0, P, 0], u: [0, 0, -(P * L * L) / (2 * E * I)], r: [0, (P * L) / (E * I), 0] },
  { id: 'C6', f: [0, 0, 0], m: [0, 0, P], u: [0, (P * L * L) / (2 * E * I), 0], r: [0, 0, (P * L) / (E * I)] },
];

function model() {
  const m = emptyModel();
  Object.assign(m.settings, { shear: false, meshMaxLength: 100, tRef: 20 });
  m.materials = [{ id: 'M', name: 'SSLL106', density: rho, nu, table: [{ T: 20, E: E / 1e6, alpha: alpha * 1e6, S: 100, Sy: 200 }, { T: 200, E: E / 1e6, alpha: alpha * 1e6, S: 100, Sy: 200 }] }];
  m.sections = [{ id: 'S', od: 2 * a * 1000, t: (a - b) * 1000, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.components = ensureIds({
    components: [
      { type: 'pipe', n1: 'O', n2: 'B', dx: 4000, dy: 3000, dz: 0, section: 'S', material: 'M', T1: 120, P1: 0 },
      { type: 'support', node: 'O', kind: 'anchor', stiffness: '', dofs: '', imposed: '', label: '' },
    ],
  }).components;
  m.loadCases = [
    ...CASES.map((c) => {
      const [FX, FY, FZ] = toGlobal(c.f), [MX, MY, MZ] = toGlobal(c.m);
      return { id: c.id, type: 'forces', label: c.id, enabled: true, forces: [{ node: 'B', FX, FY, FZ, MX, MY, MZ }] };
    }),
    { id: 'W', type: 'weight', label: 'Pesanteur', enabled: true, fluid: true, insulation: true },
    { id: 'T', type: 'thermal', label: 'Dilatation ΔT = 100 °C', enabled: true, imposed: true },
  ];
  return m;
}

const at = (r, id, node) => {
  const c = r.cases.find((x) => x.id === id);
  const i = r.mesh.nodeIndex.get(node) * 6;
  return Array.from(c.u.slice(i, i + 6));
};

test('SSLL106 — références du document retrouvées par les formules (contrôle de la transcription)', () => {
  near(S, 1.809557e-3, 1e-6, 'S');
  near(I, 1.18707e-6, 1e-5, 'I');
  near(J, 2.37414e-6, 1e-5, 'J');
  // valeurs du document (repère global, à trois chiffres)
  const g = (c) => [...toGlobal(c.u), ...toGlobal(c.r)];
  const doc = [
    ['C1', 0, 5.53e-6], ['C1', 1, 4.14e-6],
    ['C2', 5, 2.63e-2], ['C2', 0, -5.27e-2], ['C2', 1, 7.02e-2],
    ['C3', 3, 1.58e-2], ['C3', 4, -2.11e-2], ['C3', 2, 8.78e-2],
    ['C4', 3, 1.1e-2], ['C4', 4, 8.21e-3],
    ['C5', 3, -6.32e-3], ['C5', 4, 8.42e-3], ['C5', 2, -2.63e-2],
    ['C6', 5, 1.05e-2], ['C6', 0, -1.58e-2], ['C6', 1, 2.11e-2],
  ];
  for (const [id, k, v] of doc) near(g(CASES.find((c) => c.id === id))[k], v, 6e-3, `${id} composante ${k}`);
  near((rho * S * 10 * L ** 4) / (8 * E * I), 4.646e-2, 1e-3, 'flèche sous pesanteur (g = 10)');
  near((rho * S * 10 * L * L) / 2, 1764.3, 1e-4, 'moment d’encastrement sous pesanteur (g = 10)');
});

test('SSLL106 — six efforts élémentaires en bout : déplacements en B et efforts à l’encastrement', () => {
  const r = runAnalysis(model());
  for (const c of CASES) {
    const u = at(r, c.id, 'B');
    const ref = [...toGlobal(c.u).map((v) => v * 1000), ...toGlobal(c.r)];
    const scale = Math.max(...ref.map(Math.abs));
    for (let k = 0; k < 6; k++) assert.ok(Math.abs(u[k] - ref[k]) <= 1e-4 * scale, `${c.id} ddl ${k} : ${u[k]} vs ${ref[k]}`);
    // efforts transmis à l'encastrement : la résultante en O (moment de l'effort en bout compris)
    const sl = r.cases.find((x) => x.id === c.id).supportLoads;
    const F = toGlobal(c.f);
    const arm = [4, 3, 0]; // m, de O à B
    const M = toGlobal(c.m).map((v, i) => v + (arm[(i + 1) % 3] * F[(i + 2) % 3] - arm[(i + 2) % 3] * F[(i + 1) % 3]));
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(sl[k] - F[k]) <= 1e-6 * P, `${c.id} effort F${k} : ${sl[k]} vs ${F[k]}`);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(sl[3 + k] - M[k] * 1000) <= 1e-6 * P * 1000 * L, `${c.id} moment M${k} : ${sl[3 + k]} vs ${M[k] * 1000}`);
  }
});

test('SSLL106 — pesanteur : flèche pL⁴/8EI et moment pL²/2 (g de l’application)', () => {
  const r = runAnalysis(model());
  const p = rho * S * (G_STD / 1000); // G_STD en mm/s²
  near(at(r, 'W', 'B')[2], -((p * L ** 4) / (8 * E * I)) * 1000, 1e-4, 'flèche en B (mm)');
  const sl = r.cases.find((x) => x.id === 'W').supportLoads;
  near(Math.hypot(sl[3], sl[4]), ((p * L * L) / 2) * 1000, 1e-4, 'moment d’encastrement (N·mm)');
  near(Math.abs(sl[2]), p * L, 1e-6, 'effort vertical');
});

test('SSLL106 — dilatation libre ΔT = 100 °C : αLΔT = 5 mm selon l’axe, sans effort', () => {
  const r = runAnalysis(model());
  const u = at(r, 'T', 'B');
  near(u[0], 4, 1e-6, 'DX');
  near(u[1], 3, 1e-6, 'DY');
  assert.ok(Math.abs(u[2]) < 1e-9, 'DZ');
  const sl = r.cases.find((x) => x.id === 'T').supportLoads;
  assert.ok(sl.every((v) => Math.abs(v) < 1e-3), 'réactions nulles');
});

test('SSLL106 — fréquences propres : flexion (λᵢ²/2πL²·√(EI/ρS)) et traction ; pas de mode de torsion', () => {
  const m = model();
  m.loadCases = [{ id: 'S', type: 'seismic', enabled: true, method: 'spectral', cutoff: 300, maxModes: 20, modal: 'SRSS', directional: 'SRSS', missingMass: false, damping: 5, spectra: { Z: { factor: 1, points: [[0.1, 1], [300, 1]] } } }];
  const freqs = runAnalysis(m).modal.modes.map((md) => md.freq).filter((f) => f < 300);
  // flexion : chaque fréquence deux fois (deux plans) ; document : 2,9030234 ; 18,192937 ; 50,9407506 ; 99,8235399 ; 165,015464 ; 246,504532
  const bending = [1.87510407, 4.69409113, 7.85475744, 10.9955407, 14.1371684, 17.2787596].map((l) => ((l * l) / (2 * Math.PI * L * L)) * Math.sqrt((E * I) / (rho * S)));
  near(bending[0], 2.9030234, 1e-6, 'formule, mode 1');
  near(bending[5], 246.504532, 1e-6, 'formule, mode 6');
  const torsion = Math.sqrt(G / rho) / (4 * L); // document : 157,019 Hz
  const axial = Math.sqrt(E / rho) / (4 * L); // document : 253,185 Hz
  near(torsion, 157.019, 1e-5, 'formule, torsion');
  near(axial, 253.185, 1e-5, 'formule, traction');
  // masses concentrées en translation : pas d'inertie de torsion, donc pas de mode à 157 Hz
  const expected = [...bending.flatMap((f) => [f, f]), axial].sort((x, y) => x - y);
  assert.equal(freqs.length, expected.length, `nombre de modes sous 300 Hz : ${freqs.map((f) => f.toFixed(2)).join(' ')}`);
  assert.ok(!freqs.some((f) => Math.abs(f - torsion) < 2), 'mode de torsion absent');
  // écarts du document pour les éléments TUYAU : 0,001 % à 2 % ; ici 50 éléments, masses concentrées
  // (écart de −0,03 % sur le mode 1 à −0,23 % sur le mode 6)
  expected.forEach((f, k) => near(freqs[k], f, 3e-3, `mode ${k + 1}`));
});
