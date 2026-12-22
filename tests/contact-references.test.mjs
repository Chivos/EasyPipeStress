// Supports à contact : trois références publiées, rejouées sur des modèles de poutres de l'application.
//  - Salmon, Verma & Youtsos, « Elastic analysis of beam-support impact », J. Pressure Vessel
//    Technology 107, 1985 : poutre encastrée qui heurte un appui élastique à mi-portée (solution exacte) ;
//  - console à butées à jeu sous accélération du sol, problème d'essai de la méthode des pseudo-forces
//    (Molnar, Vashi & Gay 1976 ; BNL-NUREG-27834), tel que repris par Bezler, Simos & Wang, BNL-66292 ;
//  - Bosten et al., « A beam contact benchmark with analytic solution », ZAMM 103, 2023 : console
//    plaquée sur un support rigide par une charge répartie (statique, solution exacte).
// Les deux premières contrôlent le solveur temporel avec sa vraie base réduite (modes de la poutre
// et suites de vecteurs de Ritz au contact) ; la troisième, le solveur statique non linéaire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, normalizeModel } from '../src/core/model.js';
import { buildMesh } from '../src/core/mesher.js';
import { runAnalysis } from '../src/analysis.js';
import { FeSystem } from '../src/fem/system.js';
import { reducedBasis, integrate } from '../src/fem/transient.js';
import { TRANSIENT } from '../src/transient.js';

const near = (a, b, rel, msg, abs = 0) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + abs, `${msg}: ${a} vs ${b}`);
const STEEL = { density: 7850, E: 200000 };
const DN150 = { od: 168.3, t: 7.11 };

/**
 * Poutre droite le long de X, de n tronçons égaux, nœuds nommés 1000, 1001… ; `extra(i)` rend les
 * supports du nœud i. Sans cisaillement (Euler-Bernoulli), comme les références.
 */
function beamModel({ L, n, section = DN150, material = STEEL, solver = 'linear', extra = () => [] }) {
  const m = emptyModel();
  Object.assign(m.settings, { shear: false, meshMaxLength: L / n, solver });
  m.materials = [{ id: 'M', name: 'essai', density: material.density, nu: 0.3, table: [{ T: 20, E: material.E, alpha: 12, S: 100, Sy: 200 }, { T: 400, E: material.E, alpha: 12, S: 100, Sy: 200 }] }];
  m.sections = [{ id: 'S', od: section.od, t: section.t, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true }];
  m.nodeCoords = [{ node: '1000', x: 0, y: 0, z: 0 }];
  for (let i = 0; i < n; i++) m.components.push({ type: 'pipe', n1: String(1000 + i), n2: String(1001 + i), dx: L / n, dy: 0, dz: 0, section: 'S', material: 'M', T1: 20, P1: 0 });
  for (let i = 0; i <= n; i++) for (const s of extra(i)) m.components.push({ type: 'support', node: String(1000 + i), stiffness: '', dofs: '', imposed: '', label: `${s.kind}${i}`, ...s });
  return normalizeModel(ensureIds(m));
}
/**
 * Système dynamique d'une poutre tenue dans son plan de flexion X–Z : un blocage latéral à chaque nœud
 * écarte les modes de flexion de l'autre plan, de mêmes fréquences pour un tube.
 */
function planeBeam({ L, n, ends, section, material }) {
  const anchor = (i) => (i === 0 || (ends === 'both' && i === n) ? [{ kind: 'anchor' }] : [{ kind: 'custom', dofs: 'DY' }]);
  const mesh = buildMesh(beamModel({ L, n, section, material, extra: anchor }), {});
  const sys = new FeSystem(mesh, { shear: false, dynamic: true });
  const e = mesh.elements[0];
  const node = (i) => mesh.nodeIndex.get(String(1000 + i));
  return { mesh, sys, mass: sys.lumpedMass(), node, EI: e.E * e.sec.I, rho: e.mpl.metal + e.mpl.fluid + e.mpl.insul };
}
/** Force unité verticale au nœud, et masse participante verticale d'un vecteur. */
const unitZ = (sys, node) => {
  const b = new Float64Array(sys.n);
  b[node * 6 + 2] = 1;
  return b;
};

test('Salmon 1985 — poutre encastrée heurtant un appui élastique à mi-portée : effort et moment de choc', () => {
  // Grandeurs sans dimension de l'article : t = ω·t̄ avec ω² = EI/(L⁴ρ), k = k̄L³/EI, F = F̄L²/EI,
  // M = M̄L/EI, v₀ = v̄₀/(ωL). La poutre vibre sur son premier mode et rencontre l'appui (jeu nul) avec
  // la vitesse v̄₀ à mi-portée. Résultats de l'article : effort maximal F = 1,761·v₀·k^0,33 (éq. 19),
  // moment au point de choc M/v₀ = 1,088 pour k = 10⁴ et 1,29 pour k = 10⁶ (fig. 5).
  const L = 4000, n = 60;
  const { mesh, sys, node, EI, rho } = planeBeam({ L, n, ends: 'both' });
  const w = Math.sqrt(EI / (L ** 4 * rho));
  const mid = node(n / 2), dof = mid * 6 + 2;
  // modes de flexion symétriques (les seuls que le choc à mi-portée excite), tous ceux du maillage
  const all = sys.modal({ maxModes: 400, fmax: 1e12 }).modes;
  const sym = all.filter((md) => Math.abs(md.phi[dof]) > 1e-6 * Math.abs(all[0].phi[dof]));
  near(all[0].freq, (22.3733 * w) / (2 * Math.PI), 2e-3, 'première fréquence de la poutre encastrée');
  // moment de flexion à mi-portée d'un vecteur : extrémité de l'élément qui arrive au nœud
  const ie = mesh.elements.findIndex((e) => e.n2 === mid);
  const ref = sys.responses(sys.chol.solve(unitZ(sys, mid))).elemForces;
  const comp = Math.abs(ref[ie * 12 + 10]) > Math.abs(ref[ie * 12 + 11]) ? 10 : 11;
  const v0bar = 1000, v0 = v0bar / (w * L);
  /**
   * Choc calculé sur la base donnée : effort maximal et moment maximal avant la séparation, sans
   * dimension. depth : vecteurs de Ritz du contact (0 : modes seuls), ou 'solveur' : règle du solveur,
   * suite allongée jusqu'à couvrir TRANSIENT.shockBand fois la fréquence de contact.
   */
  const impact = (k, modes, depth) => {
    const kbar = (k * EI) / L ** 3;
    let s2 = modes.reduce((s, md) => s + md.phi[dof] ** 2, 0), reach = 0;
    const rule = {
      added: (w, k, pulsation) => ((s2 += w[dof] ** 2), (reach = Math.max(reach, pulsation))),
      more: (k, level) => level < TRANSIENT.maxContactVectors && reach < TRANSIENT.shockBand * Math.sqrt(kbar * s2),
    };
    const basis = depth ? reducedBasis(sys, modes, [unitZ(sys, mid)], depth === 'solveur' ? rule : { more: (k, level) => level < depth }) : { vectors: modes.map((md) => md.phi), omega: Float64Array.from(modes, (md) => md.omega) };
    const m = basis.vectors.length;
    const sign = Math.sign(modes[0].phi[dof]);
    const psi = Float64Array.from(basis.vectors, (v) => sign * v[dof]);
    const moment = basis.vectors.map((v) => sys.responses(v).elemForces[ie * 12 + comp]);
    // vitesse initiale : premier mode seul, v̄₀ à mi-portée
    const v = new Float64Array(m);
    v[0] = v0bar / Math.abs(modes[0].phi[dof]);
    const dt = (2 * Math.PI) / Math.sqrt(kbar * psi.reduce((s, x) => s + x * x, 0)) / 40;
    const steps = Math.ceil((k > 1e5 ? 0.0012 : 0.03) / w / dt);
    let force = 0, bending = 0, apart = false;
    integrate({
      omega: basis.omega,
      xi: new Float64Array(m),
      gamma: [new Float64Array(m), null, null],
      acc: [new Float64Array(steps + 1), null, null],
      contacts: [{ law: { d1: -Infinity, d2: 0, k: [0, 0, 0, kbar] }, psi, d0: 0, f0: 0 }],
      dt,
      steps,
      initial: { v },
      onFrame(q, total, t) {
        // la solution de l'article vaut jusqu'à la séparation
        if (apart || (total[0] === 0 && t > 2 * dt)) return void (apart = true);
        force = Math.max(force, total[0]);
        let s = 0;
        for (let i = 0; i < m; i++) s += q[i] * moment[i];
        bending = Math.max(bending, Math.abs(s));
      },
    });
    return { F: (force * L * L) / EI / v0, M: (bending * L) / EI / v0, vectors: m };
  };
  const law = (k) => 1.761 * k ** 0.33;

  // k = 10⁴ : tous les modes du maillage, puis trois modes et une suite de huit vecteurs de Ritz
  const full4 = impact(1e4, sym, 0), ritz4 = impact(1e4, sym.slice(0, 3), 8);
  near(full4.F, law(1e4), 0.01, 'k = 10⁴, tous les modes : effort maximal');
  near(full4.M, 1.088, 0.01, 'k = 10⁴, tous les modes : moment au point de choc');
  near(ritz4.F, law(1e4), 0.01, 'k = 10⁴, 3 modes + Ritz : effort maximal');
  near(ritz4.M, 1.088, 0.015, 'k = 10⁴, 3 modes + Ritz : moment au point de choc');
  assert.ok(ritz4.vectors <= 11 && full4.vectors >= 25);
  // peu de modes sans vecteur de Ritz : l'effort de choc n'est pas convergé (constat de l'article)
  assert.ok(impact(1e4, sym.slice(0, 2), 0).F > 1.2 * law(1e4));

  // k = 10⁶ (appui très raide, vingt fois un contact de support rigide) : la base complète retrouve
  // l'article ; la suite de vecteurs allongée selon la règle du solveur aussi. Une suite courte
  // surestime le moment au point de choc, l'effort étant déjà juste
  const full6 = impact(1e6, sym, 0), short6 = impact(1e6, sym.slice(0, 3), 12), ritz6 = impact(1e6, sym.slice(0, 3), 'solveur');
  near(full6.F, law(1e6), 0.035, 'k = 10⁶, tous les modes : effort maximal');
  near(full6.M, 1.29, 0.015, 'k = 10⁶, tous les modes : moment au point de choc');
  near(ritz6.F, law(1e6), 0.035, 'k = 10⁶, 3 modes + Ritz : effort maximal');
  near(ritz6.M, 1.29, 0.015, 'k = 10⁶, 3 modes + Ritz : moment au point de choc');
  assert.ok(short6.M > 1.05 * ritz6.M, `suite courte : moment ${short6.M}`);
  // raideurs intermédiaires (5·10⁴ : contact d'un support rigide sur ce tube) : règle du solveur
  for (const k of [1e4, 5e4, 1e5]) {
    const all = impact(k, sym, 0), ritz = impact(k, sym.slice(0, 3), 'solveur');
    near(ritz.F, all.F, 0.005, `k = ${k}, règle du solveur : effort maximal`);
    near(ritz.M, all.M, 0.01, `k = ${k}, règle du solveur : moment au point de choc`);
  }
  assert.ok(impact(1e6, sym.slice(0, 10), 0).F > 1.2 * law(1e6));
});

test('console à butées à jeu sous accélération du sol (méthode des pseudo-forces, BNL-66292 fig. 22 à 24)', () => {
  // Barre de 20 in en 20 éléments, E = 30·10⁶ psi, I = 2 in⁴, 0,0042 lb·s²/in² ; en bout, une butée de
  // chaque côté : jeu 0,5·10⁻⁵ in, raideur 2·10⁵ lb/in. Accélération du sol : nulle jusqu'à 1 ms, rampe
  // jusqu'à +10 in/s² à 11 ms, puis jusqu'à −10 in/s² à 16 ms. Référence : déplacement relatif des
  // nœuds 21 (bout) et 10, relevé sur la figure 24 (lecture à ±0,05·10⁻⁵ in près).
  const IN = 25.4, LBF = 4.4482216;
  const L = 20 * IN, E = (30e6 * LBF) / IN ** 2, I = 2 * IN ** 4;
  const gap = 0.5e-5 * IN, K = (2e5 * LBF) / IN;
  // tube de même inertie, masse volumique ajustée à la masse linéique de la barre
  const od = 80, id = (od ** 4 - (64 * I) / Math.PI) ** 0.25;
  const area = (Math.PI / 4) * (od * od - id * id);
  const density = ((0.0042 * LBF) / IN ** 2 / area) * 1e12;
  const { mesh, sys, mass, node, EI, rho } = planeBeam({ L, n: 20, ends: 'one', section: { od, t: (od - id) / 2 }, material: { density, E } });
  const tip = node(20), mid = node(9); // nœuds 21 et 10 de la référence
  // le modèle a bien la raideur et la masse de la barre de la référence (unités : N, mm, t)
  near(EI, E * I, 1e-9, 'rigidité de flexion');
  near(rho, (0.0042 * LBF) / IN ** 2, 1e-9, 'masse linéique');
  const modes = sys.modal({ maxModes: 200, fmax: 1e12 }).modes;
  near(modes[0].freq, (3.516 / (2 * Math.PI)) * Math.sqrt(EI / (rho * L ** 4)), 5e-3, 'première fréquence de la console');
  const dt = 3.125e-5, steps = 512; // pas de la référence
  const ground = (t) => (t <= 0.001 ? 0 : t <= 0.011 ? (10 * (t - 0.001)) / 0.01 : 10 - (20 * (t - 0.011)) / 0.005);
  const acc = Float64Array.from({ length: steps + 1 }, (_, i) => ground(i * dt) * IN);
  const weight = new Float64Array(sys.n);
  for (let k = 0; k < mesh.nodes.length; k++) weight[k * 6 + 2] = mass[k * 6 + 2];
  /** Déplacements relatifs (10⁻⁵ in) des nœuds 21 et 10 dans le temps. */
  const run = (used, depth) => {
    const basis = depth ? reducedBasis(sys, used, [weight, unitZ(sys, tip)], { more: (k, level) => k > 0 && level < depth }) : { vectors: used.map((md) => md.phi), omega: Float64Array.from(used, (md) => md.omega) };
    const m = basis.vectors.length;
    const gamma = Float64Array.from(basis.vectors, (v) => v.reduce((s, x, i) => (i % 6 === 2 ? s + mass[i] * x : s), 0));
    const psi = Float64Array.from(basis.vectors, (v) => v[tip * 6 + 2]);
    const period = (2 * Math.PI) / Math.sqrt(K * psi.reduce((s, x) => s + x * x, 0));
    const hist = [];
    const out = integrate({
      omega: basis.omega,
      xi: new Float64Array(m),
      gamma: [gamma, null, null],
      acc: [acc, null, null],
      contacts: [{ law: { d1: -gap, d2: gap, k: [K, 0, 0, K] }, psi, d0: 0, f0: 0 }],
      dt,
      steps,
      substeps: Math.max(1, Math.ceil((TRANSIENT.contactSteps * dt) / period)),
      onFrame(q, total, t) {
        const at = (k) => (basis.vectors.reduce((s, v, i) => s + q[i] * v[k * 6 + 2], 0) / IN) * 1e5;
        hist.push({ t, tip: at(tip), mid: at(mid), force: total[0] });
      },
    });
    assert.equal(out.unconverged, 0);
    return hist;
  };
  const check = (hist, label) => {
    const at = (ms) => hist.reduce((p, h) => (Math.abs(h.t - ms / 1000) < Math.abs(p.t - ms / 1000) ? h : p));
    const between = (a, b) => hist.filter((h) => h.t >= a / 1000 && h.t <= b / 1000);
    // la butée arrête le bout : premier creux à −0,56 vers 4,8 ms, puis le bout reste entre −0,66 et −0,38
    near(at(4.8).tip, -0.56, 0, `${label} : premier creux du bout`, 0.05);
    const held = between(4.5, 12.5).map((h) => h.tip);
    assert.ok(Math.min(...held) > -0.72 && Math.min(...held) < -0.58 && Math.max(...held) < -0.33 && Math.max(...held) > -0.47, `${label} : bout tenu entre ${Math.min(...held)} et ${Math.max(...held)}`);
    // valeurs relevées sur la figure, nœud 21
    for (const [ms, u] of [[3.2, -0.2], [6.4, -0.42], [8, -0.6], [8.8, -0.5], [11.2, -0.52], [12, -0.6], [16, 0.52]]) near(at(ms).tip, u, 0, `${label} : bout à ${ms} ms`, 0.06);
    // l'accélération s'inverse : passage par zéro vers 14 ms, butée opposée atteinte vers 15,5 ms
    const zero = hist.find((h) => h.t > 0.012 && h.tip >= 0).t;
    near(zero, 0.014, 0, `${label} : passage par zéro`, 4e-4);
    const top = between(14.5, 16).reduce((p, h) => (h.tip > p.tip ? h : p));
    near(top.tip, 0.62, 0, `${label} : maximum final du bout`, 0.1);
    near(top.t, 0.0155, 0, `${label} : instant du maximum final`, 6e-4);
    // nœud 10 : −0,20 vers 4,5 ms, entre −0,28 et −0,12 ensuite, +0,22 à la fin
    const half = between(4.5, 12.5).map((h) => h.mid);
    assert.ok(Math.min(...half) > -0.3 && Math.max(...half) < -0.08, `${label} : nœud 10 entre ${Math.min(...half)} et ${Math.max(...half)}`);
    near(Math.max(...between(14.5, 16).map((h) => h.mid)), 0.22, 0, `${label} : maximum final du nœud 10`, 0.07);
    // le bout dépasse le jeu de l'écrasement de la butée
    const deep = Math.max(...hist.map((h) => Math.abs(h.tip)));
    near(Math.max(...hist.map((h) => Math.abs(h.force))), K * ((deep * 1e-5 * IN) - gap), 1e-6, `${label} : effort de la butée`);
  };
  const full = run(modes, 0);
  check(full, 'tous les modes');
  // base réduite du solveur : le premier mode, la correction statique et une suite de Ritz en bout
  const reduced = run(modes.filter((md) => md.freq < 200), 8);
  check(reduced, 'un mode + vecteurs de Ritz');
  const worst = Math.max(...full.map((h, i) => Math.abs(h.tip - reduced[i].tip)));
  assert.ok(full.length === reduced.length && worst < 0.01, `écart entre les deux bases : ${worst}`);
});

test('Bosten 2023 — console plaquée sur un support rigide par son poids : solution exacte (statique)', () => {
  // Euler-Bernoulli : longueur libre d = (72·g·EI/p)^¼ ; à l'encastrement, effort tranchant 2·p·d/3 et
  // moment √(2·p·g·EI) ; au-delà du premier contact, la poutre repose et chaque butée porte p·h.
  const g = 5, h = 125, n = 120;
  const butee = (i) => (i === 0 ? [{ kind: 'anchor' }] : [{ kind: 'clamp', gap: `${g}/-` }]);
  const r = runAnalysis(beamModel({ L: n * h, n, solver: 'nonlinear', extra: butee }));
  const e = r.mesh.elements[0];
  const EI = e.E * e.sec.I, p = (e.mpl.metal + e.mpl.fluid + e.mpl.insul) * 9806.65;
  const d = ((72 * g * EI) / p) ** 0.25;
  assert.ok(d > 20 * h && d < (n - 20) * h, `longueur libre ${d} mm dans le modèle`);
  const W = r.cases.find((c) => c.id === 'W');
  const anchor = r.mesh.supports.findIndex((s) => s.kind === 'anchor');
  near(Math.abs(W.supportLoads[anchor * 6 + 2]), (2 * p * d) / 3, 1e-3, 'effort tranchant à l’encastrement');
  near(Math.hypot(W.supportLoads[anchor * 6 + 3], W.supportLoads[anchor * 6 + 4], W.supportLoads[anchor * 6 + 5]), Math.sqrt(2 * p * g * EI), 1e-3, 'moment d’encastrement');
  // état des 120 butées : ouvertes sur la longueur libre, fermées au-delà
  const { contacts, states } = r.nonlinear;
  assert.equal(contacts.length, n);
  const x = (i) => r.mesh.nodes[r.mesh.supports[contacts[i].support].node].x;
  const closed = states[0].contacts.map((c, i) => ({ c, x: x(i) })).filter((o) => o.c.status !== 'open');
  near(closed[0].x, d, 0, 'abscisse du premier contact', h);
  // butées ouvertes sur la longueur libre, fermées au-delà (à deux pas près de la frontière)
  states[0].contacts.forEach((c, i) => {
    if (x(i) < d - h) assert.equal(c.status, 'open', `butée à x = ${x(i)}`);
    if (x(i) > d + 2 * h) assert.notEqual(c.status, 'open', `butée à x = ${x(i)}`);
  });
  // loin de la frontière, chaque butée porte le poids d'un pas ; la flèche vaut le jeu
  const far = closed.filter((o) => o.x > d + 15 * h && o.x < (n - 5) * h);
  for (const o of far) near(Math.abs(o.c.force), p * h, 0.02, `réaction de la butée à x = ${o.x}`);
  near(W.u[r.mesh.nodeIndex.get(String(1000 + n - 10)) * 6 + 2], -g, 1e-6, 'flèche de la partie posée');
  // réaction concentrée à la frontière du contact : un tiers de la charge de la partie libre, répartie
  // ici sur les premières butées fermées
  const edge = closed.filter((o) => o.x <= d + 3 * h).reduce((s, o) => s + Math.abs(o.c.force), 0);
  near(edge, (p * d) / 3 + p * (closed[0].x + 3.5 * h - d), 0.03, 'réaction à la frontière du contact');
});
