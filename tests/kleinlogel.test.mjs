// Portiques de Kleinlogel (A. Kleinlogel, « Rahmenformeln », 11e éd., Darmstadt 1947), formes 1 et 99,
// tels que repris par le manuel de vérification de ROHR2 (chapitres 14 et 15) : moments aux angles et
// réactions d'appui de portiques plans articulés aux deux pieds, sous dilatation, charge répartie et
// charge ponctuelle. Validation interne du modèle de poutre sur des cadres à angles vifs.
//
// La référence est recalculée ici par la méthode des forces (une inconnue : la poussée horizontale),
// d'abord comme Kleinlogel (flexion seule) — elle retrouve alors toutes les valeurs publiées —, puis
// avec la souplesse axiale, que l'application prend en compte : le calcul doit la retrouver à 10⁻⁵ près.
// Cisaillement désactivé, comme dans les formules. La charge répartie est le poids propre de la seule
// traverse chargée (masse volumique choisie pour 10 kN/m, nulle ailleurs).
//
// Coquille du manuel de ROHR2 (tableau 15.2) : M_C = M_D vaut −0,210 kN·m en dilatation, pas −2,10
// (M_C = −X et M_B = −α·X avec α = 1/2, M_B = −0,105 kN·m).
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';
import { G_STD } from '../src/core/units.js';

const near = (a, b, rel, msg, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${msg}: ${a} vs ${b}`);

// unités : N, mm
const E = 207000, ALPHA = 12.5e-6, DT = 80, Q = 10; // Q en N/mm (10 kN/m)
const section = (od, id) => ({ od, t: (od - id) / 2, A: (Math.PI / 4) * (od * od - id * id), I: (Math.PI / 64) * (od ** 4 - id ** 4) });

/**
 * Portique plan (x horizontal, y vertical) articulé à ses deux extrémités P0 et Pn, EI et EA constants.
 * Système de base : articulation en P0, appui glissant horizontal en Pn ; inconnue X = réaction
 * horizontale en Pn. Charges : réparties verticales {seg, w} (vers le bas, par unité de longueur),
 * ponctuelles {node, f: [fx, fy]}, dilatation uniforme α·ΔT.
 * Rend les moments aux nœuds et les réactions (efforts exercés sur le portique).
 */
function forceMethod(pts, { EI, EA = Infinity, q = [], P = [], alphaDT = 0 }) {
  const n = pts.length - 1, [x0, y0] = pts[0], [xn, yn] = pts[n], dx = xn - x0, dy = yn - y0;
  const len = (k) => Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
  const cross = (r, f) => r[0] * f[1] - r[1] * f[0];
  // charges situées au-delà de la section (segment k, abscisse relative u)
  const loadsAfter = (k, u) => [
    ...q.filter((c) => c.seg >= k).map(({ seg, w }) => {
      const [a, b] = [pts[seg], pts[seg + 1]], t0 = seg === k ? u : 0, m = (1 + t0) / 2;
      return { p: [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m], f: [0, -w * len(seg) * (1 - t0)] };
    }),
    ...P.filter((c) => c.node > k).map(({ node, f }) => ({ p: pts[node], f })),
  ];
  const all = loadsAfter(0, 0);
  const Vn0 = -all.reduce((s, { p, f }) => s + cross([p[0] - x0, p[1] - y0], f), 0) / dx;
  // moment et effort normal à la section, sous les charges (X = 0) ou sous X = 1
  const at = (k, u, unit) => {
    const [a, b] = [pts[k], pts[k + 1]], L = len(k), tg = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const s = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    const F = unit ? [{ p: pts[n], f: [1, dy / dx] }] : [...loadsAfter(k, u), { p: pts[n], f: [0, Vn0] }];
    let M = 0, R = [0, 0];
    for (const { p, f } of F) { M += cross([p[0] - s[0], p[1] - s[1]], f); R[0] += f[0]; R[1] += f[1]; }
    return { M, N: R[0] * tg[0] + R[1] * tg[1] };
  };
  // intégrales de Mohr (Simpson : exact pour des moments au plus quadratiques)
  const mohr = (fn) => {
    let s = 0;
    for (let k = 0; k < n; k++) for (let i = 0, m = 20; i <= m; i++) s += ((i === 0 || i === m ? 1 : i % 2 ? 4 : 2) * len(k)) / (3 * m) * fn(k, i / m);
    return s;
  };
  const d11 = mohr((k, u) => { const s1 = at(k, u, true); return s1.M ** 2 / EI + s1.N ** 2 / EA; });
  const d10 = mohr((k, u) => { const s0 = at(k, u), s1 = at(k, u, true); return (s0.M * s1.M) / EI + (s0.N * s1.N) / EA; })
    + (alphaDT * (dx * dx + dy * dy)) / dx; // déplacement libre de Pn le long de l'appui glissant
  const X = -d10 / d11;
  const M = pts.map((_, i) => (i === 0 || i === n ? 0 : at(i - 1, 1).M + X * at(i - 1, 1, true).M));
  const sum = all.reduce((s, { f }) => [s[0] + f[0], s[1] + f[1]], [0, 0]);
  const Vn = Vn0 + (X * dy) / dx;
  return { M, H0: -(sum[0] + X), V0: -(sum[1] + Vn), Hn: X, Vn };
}

/**
 * Modèle de l'application : portique dans le plan XZ (Z vertical), nœuds 'P0'…'Pn', angles vifs.
 * Pieds articulés (DX DY DZ bloqués ; rotations hors plan bloquées au premier pied pour tenir le
 * portique hors de son plan, sans effet sur la réponse plane). `loaded` : tronçon portant la charge
 * répartie Q (poids propre de ce seul tronçon).
 */
function model(pts, sec, { loaded = null, P = [] } = {}) {
  const m = emptyModel();
  Object.assign(m.settings, { shear: false, meshMaxLength: 50, tRef: 20 });
  const mat = (id, density) => ({ id, name: id, density, nu: 0.3, table: [{ T: 20, E, alpha: ALPHA * 1e6, S: 100, Sy: 200 }, { T: 200, E, alpha: ALPHA * 1e6, S: 100, Sy: 200 }] });
  m.materials = [mat('Q', (Q * 1e3) / (sec.A * 1e-6 * (G_STD / 1000))), mat('M', 0)]; // ρ·A·g = Q (kg/m³, m², m/s²)
  m.sections = [{ id: 'S', od: sec.od, t: sec.t, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  const n = pts.length - 1;
  const pipes = pts.slice(1).map((p, k) => ({
    type: 'pipe', n1: `P${k}`, n2: `P${k + 1}`, dx: p[0] - pts[k][0], dy: 0, dz: p[1] - pts[k][1],
    section: 'S', material: k === loaded ? 'Q' : 'M', T1: 20 + DT, P1: 0,
  }));
  m.components = ensureIds({
    components: [
      ...pipes,
      { type: 'support', node: 'P0', kind: 'custom', dofs: 'DX DY DZ RX RZ', stiffness: '', imposed: '', label: '' },
      { type: 'support', node: `P${n}`, kind: 'custom', dofs: 'DX DY DZ', stiffness: '', imposed: '', label: '' },
    ],
  }).components;
  m.loadCases = [
    { id: 'T', type: 'thermal', label: 'Dilatation', enabled: true, imposed: true },
    { id: 'W', type: 'weight', label: 'Charge répartie', enabled: true, fluid: true, insulation: true },
    { id: 'F', type: 'forces', label: 'Charge ponctuelle', enabled: true, forces: P.map(({ node, f }) => ({ node: `P${node}`, FX: f[0], FY: 0, FZ: f[1], MX: 0, MY: 0, MZ: 0 })) },
  ];
  return m;
}

/** Moment de flexion au nœud (N·mm, valeur absolue) et réactions aux pieds (efforts sur le portique). */
function results(r, id, pts) {
  const c = r.cases.find((x) => x.id === id), mesh = r.mesh;
  const M = pts.map((_, i) => {
    const ni = mesh.nodeIndex.get(`P${i}`);
    let mx = 0;
    mesh.elements.forEach((e, ie) => {
      for (const end of [0, 1]) if ((end ? e.n2 : e.n1) === ni) mx = Math.max(mx, Math.hypot(...c.elemForces.slice(ie * 12 + end * 6 + 3, ie * 12 + end * 6 + 6)));
    });
    return mx;
  });
  // supportLoads : effort de la tuyauterie sur le support ; réaction sur le portique = opposé
  const reac = (i) => { const k = mesh.supports.findIndex((s) => s.node === mesh.nodeIndex.get(`P${i}`)); return [-c.supportLoads[k * 6], -c.supportLoads[k * 6 + 2]]; };
  const [H0, V0] = reac(0), [Hn, Vn] = reac(pts.length - 1);
  return { M, H0, V0, Hn, Vn };
}

/** Compare le calcul à la méthode des forces avec souplesse axiale (10⁻⁵ de l'effort le plus grand). */
function compare(app, ref, scaleM, scaleF, msg) {
  ref.M.forEach((v, i) => near(app.M[i], Math.abs(v), 0, `${msg} : |M| au nœud P${i}`, 1e-5 * scaleM));
  for (const k of ['H0', 'V0', 'Hn', 'Vn']) near(app[k], ref[k], 0, `${msg} : ${k}`, 1e-5 * scaleF);
}

// ---------------------------------------------------------------- forme 1 : portique en L
// A (pied du poteau) — B (angle) — C (bout de la traverse), h = 1 000 mm, l = 2 000 mm, 114,3 × 5,6.
const F1 = { pts: [[0, 0], [0, 1000], [2000, 1000]], sec: section(114.3, 103.1) };

test('Kleinlogel, forme 1 — la méthode des forces retrouve les valeurs publiées (flexion seule)', () => {
  const { pts, sec } = F1, EI = E * sec.I;
  const w = forceMethod(pts, { EI, q: [{ seg: 1, w: Q }] });
  // formules de Kleinlogel : k = h/l, N = k + 1, M_B = −ql²/8N
  const h = 1000, l = 2000, N = h / l + 1;
  near(w.M[1], -(Q * l * l) / (8 * N), 1e-9, 'M_B, formule');
  near(w.M[1] / 1e6, -3.33, 2e-3, 'M_B (kN·m)');
  near(w.Hn / 1e3, -3.33, 2e-3, 'H_C (kN)');
  near(w.V0 / 1e3, 11.67, 1e-3, 'V_A (kN)');
  near(w.Vn / 1e3, 8.33, 1e-3, 'V_C (kN)');
  const t = forceMethod(pts, { EI, alphaDT: ALPHA * DT });
  near(t.M[1], -((3 * EI * ALPHA * DT) / (h * N)) * ((l * l + h * h) / (l * l)), 1e-9, 'M_B dilatation, formule');
  near(t.M[1] / 1e6, -1.47, 4e-3, 'M_B dilatation (kN·m)');
  near(Math.abs(t.Hn) / 1e3, 1.47, 4e-3, 'H dilatation (kN)');
  near(Math.abs(t.V0) / 1e3, 0.73, 5e-3, 'V dilatation (kN)');
});

test('Kleinlogel, forme 1 — charge répartie et dilatation retrouvées par le calcul', () => {
  const { pts, sec } = F1, EI = E * sec.I, EA = E * sec.A;
  const r = runAnalysis(model(pts, sec, { loaded: 1 }));
  const q = forceMethod(pts, { EI, EA, q: [{ seg: 1, w: Q }] });
  compare(results(r, 'W', pts), q, 3.33e6, 2e4, 'charge répartie');
  const t = forceMethod(pts, { EI, EA, alphaDT: ALPHA * DT });
  compare(results(r, 'T', pts), t, 1.47e6, 1.5e3, 'dilatation');
  // écart à Kleinlogel, qui néglige la souplesse axiale : 0,55 % (charge) et 0,33 % (dilatation) ;
  // ROHR2 trouve de même 3,32 et 1,46 kN·m pour 3,33 et 1,47
  near(results(r, 'W', pts).M[1], Math.abs(forceMethod(pts, { EI, q: [{ seg: 1, w: Q }] }).M[1]), 7e-3, 'M_B, écart à la flexion seule');
  near(results(r, 'T', pts).M[1], Math.abs(forceMethod(pts, { EI, alphaDT: ALPHA * DT }).M[1]), 5e-3, 'M_B dilatation, écart à la flexion seule');
});

// ---------------------------------------------------------------- forme 99 : portique à six côtés
// A — B (poteau a = 1 000) — C (arbalétrier, 1 000 × 1 000) — D (traverse d = 1 500) — E — F,
// l = 3 500, h = 2 000, 114,3 × 3,6. Charge répartie sur C–D, charge ponctuelle horizontale en B.
const F99 = { pts: [[0, 0], [0, 1000], [1000, 2000], [2500, 2000], [3500, 1000], [3500, 0]], sec: section(114.3, 107.1) };
const P99 = [{ node: 1, f: [10000, 0] }];

test('Kleinlogel, forme 99 — la méthode des forces retrouve les valeurs publiées (flexion seule)', () => {
  const { pts, sec } = F99, EI = E * sec.I;
  const kNm = (v) => v / 1e6, kN = (v) => v / 1e3;
  const t = forceMethod(pts, { EI, alphaDT: ALPHA * DT });
  near(kNm(t.M[1]), -0.105, 5e-3, 'dilatation, M_B');
  near(kNm(t.M[4]), -0.105, 5e-3, 'dilatation, M_E');
  near(kNm(t.M[2]), -0.21, 5e-3, 'dilatation, M_C (−2,10 dans le manuel : coquille)');
  near(kNm(t.M[3]), -0.21, 5e-3, 'dilatation, M_D');
  near(kN(t.H0), 0.105, 5e-3, 'dilatation, H_A');
  const w = forceMethod(pts, { EI, q: [{ seg: 2, w: Q }] });
  near(kNm(w.M[1]), -3.453, 3e-4, 'charge répartie, M_B');
  near(kNm(w.M[4]), -3.453, 3e-4, 'charge répartie, M_E');
  near(kNm(w.M[2]), 0.595, 1e-3, 'charge répartie, M_C');
  near(kNm(w.M[3]), 0.595, 1e-3, 'charge répartie, M_D');
  near(kN(w.H0), 3.453, 3e-4, 'charge répartie, H_A');
  near(kN(w.V0), 7.5, 1e-9, 'charge répartie, V_A');
  near(kN(w.Vn), 7.5, 1e-9, 'charge répartie, V_F');
  const p = forceMethod(pts, { EI, P: P99 });
  near(kNm(p.M[1]), 7.019, 2e-4, 'charge ponctuelle, M_B');
  near(kNm(p.M[4]), -2.981, 2e-4, 'charge ponctuelle, M_E');
  near(kNm(p.M[2]), 1.181, 5e-4, 'charge ponctuelle, M_C');
  near(kNm(p.M[3]), -3.105, 2e-4, 'charge ponctuelle, M_D');
  near(kN(p.V0), -2.857, 2e-4, 'charge ponctuelle, V_A');
  near(kN(p.Vn), 2.857, 2e-4, 'charge ponctuelle, V_F');
  near(kN(p.Hn), -2.981, 2e-4, 'charge ponctuelle, H_F');
  near(kN(p.H0), -7.019, 2e-4, 'charge ponctuelle, H_A');
});

test('Kleinlogel, forme 99 — dilatation, charge répartie et charge ponctuelle retrouvées par le calcul', () => {
  const { pts, sec } = F99, EI = E * sec.I, EA = E * sec.A;
  const r = runAnalysis(model(pts, sec, { loaded: 2, P: P99 }));
  compare(results(r, 'T', pts), forceMethod(pts, { EI, EA, alphaDT: ALPHA * DT }), 0.21e6, 0.105e3, 'dilatation');
  compare(results(r, 'W', pts), forceMethod(pts, { EI, EA, q: [{ seg: 2, w: Q }] }), 3.45e6, 7.5e3, 'charge répartie');
  compare(results(r, 'F', pts), forceMethod(pts, { EI, EA, P: P99 }), 7.02e6, 7.02e3, 'charge ponctuelle');
  // écart à Kleinlogel (souplesse axiale négligée)
  near(results(r, 'W', pts).M[1], 3.453e6, 2e-3, 'charge répartie, M_B, écart à la valeur publiée');
  near(results(r, 'F', pts).M[1], 7.019e6, 2e-3, 'charge ponctuelle, M_B, écart à la valeur publiée');
});
