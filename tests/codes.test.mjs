// Codes de vérification autres que le RCC-M classe 2 : ASME B31.3, EN 13480-3,
// CODETI. Formules contrôlées sur des cas calculables à la main ; le RCC-M reste
// le code par défaut et ses résultats ne dépendent pas des autres codes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyModel, ensureIds, exampleModel, normalizeModel } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';
import { pipeSection } from '../src/core/sections.js';
import { codes } from '../src/codes/index.js';
import { eqName } from '../src/codes/common.js';
import { b313, componentFactors as b313Factors, rangeFactor } from '../src/codes/b31-3.js';
import { EXAMPLES } from '../src/core/examples.js';
const fullBenchmark = () => EXAMPLES.find((x) => x.id === 'benchmark').build();

const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b) + 1e-9, `${msg}: ${a} vs ${b}`);
const G = 9806.65; // mm/s²

/** Matériau à propriétés constantes, section DN150, sans cas de charge. */
function setup(code, { density = 7850, S = 100 } = {}) {
  const m = emptyModel();
  m.settings.shear = false;
  m.settings.meshMaxLength = 250;
  m.materials = [{ id: 'M', name: 'test', density, nu: 0.3, table: [{ T: 20, E: 200000, alpha: 12, S, Sy: 200 }, { T: 400, E: 200000, alpha: 12, S, Sy: 200 }] }];
  m.sections = [{ id: 'S', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true }];
  m.code = { id: code, params: {} };
  return m;
}
const pipe = (n1, n2, dx, dy, dz, extra = {}) => ({ type: 'pipe', n1, n2, dx, dy, dz, section: 'S', material: 'M', T1: 20, P1: 0, ...extra });
const sup = (node, kind, extra = {}) => ({ type: 'support', node, kind, stiffness: '', dofs: '', imposed: '', label: '', ...extra });
const run = (m) => runAnalysis(normalizeModel(ensureIds(m)));
const rowAt = (r, eq, node, elemHas = '') => r.check.rows.find((x) => x.eq === eq && x.node === node && x.elem.includes(elemHas));

test('RCC-M classe 2 : code par défaut, premier de la liste', () => {
  assert.equal(emptyModel().code.id, 'rccm-c');
  assert.equal(codes.list()[0].id, 'rccm-c');
  assert.equal(exampleModel().code.id, 'rccm-c');
  for (const id of ['b31-3', 'en13480-3', 'codeti']) assert.ok(codes.has(id), `code ${id} inscrit`);
});

test('changement de code : paramètres par défaut du code choisi', () => {
  const m = normalizeModel({ ...emptyModel(), code: { id: 'b31-3', params: { cycles: 20000, obsolete: 1 } } });
  assert.equal(m.code.params.cycles, 20000);
  assert.ok(!('obsolete' in m.code.params));
  assert.ok('pressureCorrection' in m.code.params);
});

test('B31.3 : facteurs du tableau D300 (coude, tés)', () => {
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const R = 228.6;
  const h = (sec.t * R) / sec.rm ** 2;
  const b = b313Factors({ kind: 'bend', sec, bend: { radius: R } });
  near(b.k, 1.65 / h, 1e-12, 'k');
  near(b.ii, 0.9 / h ** (2 / 3), 1e-12, 'i_i');
  near(b.io, 0.75 / h ** (2 / 3), 1e-12, 'i_o');
  const t = b313Factors({ kind: 'tee', sec, teeType: 'welding' });
  const ht = (3.1 * sec.t) / sec.rm;
  near(t.io, 0.9 / ht ** (2 / 3), 1e-12, 'té forgé i_o');
  near(t.ii, 0.75 * t.io + 0.25, 1e-12, 'té forgé i_i');
  near(b313Factors({ kind: 'tee', sec, teeType: 'unreinforced' }).io, 0.9 / (sec.t / sec.rm) ** (2 / 3), 1e-12, 'té non renforcé');
  // té renforcé : h = (T + T_r/2)^2,5/(T^1,5·r₂) ; note 10 : h = 4T/r₂ si T_r > 1,5T
  near(b313Factors({ kind: 'tee', sec, teeType: 'reinforced', pad: 8 }).h, (sec.t + 4) ** 2.5 / (sec.t ** 1.5 * sec.rm), 1e-12, 'té renforcé');
  near(b313Factors({ kind: 'tee', sec, teeType: 'reinforced', pad: 30 }).h, (4 * sec.t) / sec.rm, 1e-12, 'note 10');
  // réduction : i = 1,0
  assert.equal(b313Factors({ kind: 'reducer', sec, reducer: { i: 1.7 } }).i, 1);
  near(rangeFactor(7000), 1, 1e-12, 'f(7000)');
  near(rangeFactor(100000), 6 * 100000 ** -0.2, 1e-12, 'f(1e5)');
  assert.equal(rangeFactor(1e12), 0.15);
});

test('B31.3 : S_L d’une console sous poids propre et pression (23a)', () => {
  const m = setup('b31-3');
  const L = 3000;
  const P = 5;
  m.components.push(pipe('10', '20', L, 0, 0, { P1: P }), sup('10', 'anchor'));
  const r = run(m);
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const w = 7850e-12 * sec.A * G; // N/mm
  const Sb = (w * L * L) / 2 / sec.Z;
  const Sa = (P * sec.Ai) / sec.A; // effet de fond
  const row = rowAt(r, 'SL', '10');
  near(row.stress, Sa + Sb, 1e-6, 'S_L à l’encastrement');
  assert.equal(row.allow, 100);
  assert.equal(eqName(b313, 'SL'), 'S_L (23a)');
});

test('B31.3 : flexion dans le plan / hors plan d’un coude', () => {
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  // coude dans le plan vertical XZ : le poids fléchit dans le plan
  const a = setup('b31-3');
  a.components.push(pipe('10', '20', 2000, 0, 0), pipe('20', '30', 0, 0, -2000), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'));
  const ra = run(a);
  const wa = ra.cases.find((c) => c.id === 'W');
  // coude dans le plan horizontal XY : le poids fléchit hors plan et tord
  const b = setup('b31-3');
  b.components.push(pipe('10', '20', 2000, 0, 0), pipe('20', '30', 0, 2000, 0), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'));
  const rb = run(b);
  const wb = rb.cases.find((c) => c.id === 'W');
  let seen = 0;
  for (const [r, w, inPlane] of [[ra, wa, true], [rb, wb, false]]) {
    r.mesh.elements.forEach((e, ie) => {
      if (e.kind !== 'bend') return;
      for (const end of [0, 1]) {
        const o = ie * 12 + (end === 0 ? 3 : 9);
        const [Mi, Mo] = [w.elemPlane[ie * 4 + end * 2], w.elemPlane[ie * 4 + end * 2 + 1]];
        const bending = Math.hypot(w.elemForces[o + 1], w.elemForces[o + 2]);
        near(Math.hypot(Mi, Mo), bending, 1e-9, 'norme conservée');
        if (bending > 1) assert.ok(Math.abs(inPlane ? Mo : Mi) < 1e-6 * bending, `composante nulle (${inPlane ? 'hors plan' : 'plan'})`);
        // contrainte de la ligne S_L recalculée à partir des efforts
        const node = r.mesh.nodes[end === 0 ? e.n1 : e.n2].label;
        const row = r.check.rows.find((x) => x.eq === 'SL' && x.ie === ie && x.end === end);
        const f = e.factors;
        const [Ii, Io] = [Math.max(1, 0.75 * f.ii), Math.max(1, 0.75 * f.io)];
        const Sa = Math.abs(w.elemForces[ie * 12 + (end === 0 ? 0 : 6)]) / sec.A;
        const exp = Math.hypot(Sa + Math.hypot(Ii * Mi, Io * Mo) / sec.Z, Math.abs(w.elemForces[o]) / sec.Z);
        near(row.stress, exp, 1e-9, `S_L au nœud ${node}`);
        seen++;
      }
    });
  }
  assert.ok(seen > 8);
  // i_i > i_o : à moment égal, le coude est plus sollicité dans son plan
  const f = ra.mesh.elements.find((e) => e.kind === 'bend').factors;
  assert.ok(f.ii > f.io && f.i === f.ii);
});

test('B31.3 : séisme, projection plan / hors plan faite avant les combinaisons', () => {
  const m = exampleModel();
  m.code = { id: 'b31-3', params: {} };
  const r = run(m);
  const sc = r.cases.find((c) => c.type === 'seismic');
  // un seul critère occasionnel : le niveau B du cas
  assert.equal(r.cases.filter((c) => c.type === 'seismic').length, 1);
  // SRSS / CQC : la somme des carrés des deux flexions est invariante par rotation du repère de section
  r.mesh.elements.forEach((e, ie) => {
    for (const end of [0, 1]) {
      const o = ie * 12 + (end === 0 ? 3 : 9);
      near(Math.hypot(sc.elemPlane[ie * 4 + end * 2], sc.elemPlane[ie * 4 + end * 2 + 1]), Math.hypot(sc.elemForces[o + 1], sc.elemForces[o + 2]), 1e-6, `élément ${e.label}`);
    }
  });
  const occ = r.check.rows.filter((x) => x.eq === 'OCC');
  assert.ok(occ.length > 0);
  for (const x of occ) near(x.allow, 1.33 * x.detail.S, 1e-12, 'admissible occasionnel');
  // la contrainte occasionnelle dépasse S_L de la même extrémité (S_L + S_occ)
  for (const x of occ.slice(0, 20)) {
    const sl = r.check.rows.find((y) => y.eq === 'SL' && y.ie === x.ie && y.end === x.end);
    assert.ok(x.stress >= sl.stress - 1e-9);
  }
});

test('B31.3-2012 : édition, plafond de 138 MPa dans S_A, domaine D/T ≤ 100, torsion d’un piquage réduit', () => {
  assert.match(b313.label, /2012/);
  assert.match(b313.reference, /B31\.3-2012/);
  // S_c = 160, S_h = 150 saisis : S_A = f(1,25·138 + 0,25·138), S_h du critère permanent non plafonné
  const m = setup('b31-3', { S: 150 });
  m.materials[0].table[0].S = 160;
  m.loadCases.push({ id: 'T1', type: 'thermal', label: 'Dilatation', enabled: true, imposed: true });
  m.components.push(pipe('10', '20', 3000, 0, 0, { T1: 400 }), pipe('20', '30', 0, 3000, 0, { T1: 400 }), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'), sup('30', 'anchor'));
  const r = run(m);
  near(r.check.summary.governing.find((g) => g.eq === 'SE').allow, 1.25 * 138 + 0.25 * 138, 1e-12, 'S_A plafonné');
  assert.equal(r.check.summary.governing.find((g) => g.eq === 'SL').allow, 150);
  assert.ok(!r.warnings.some((w) => w.includes('D/T')));
  // tube mince : D/T > 100 signalé
  const thin = setup('b31-3');
  thin.sections[0].t = 1.5;
  thin.components.push(pipe('10', '20', 2000, 0, 0), sup('10', 'anchor'));
  assert.ok(run(thin).warnings.some((w) => w.includes('D/T > 100')));
  // piquage réduit : flexion sur Z_e, torsion sur le module du tube
  const b = fullBenchmark();
  b.code = { id: 'b31-3', params: {} };
  const rb = run(b);
  const row = rb.check.rows.find((x) => x.eq === 'SE' && x.kind === 'tee' && x.calc.items.some((i) => String(i[0]).startsWith('Module Z_e')));
  const val = (label) => row.calc.items.find((i) => String(i[0]).startsWith(label))[1];
  const tc = rb.cases.find((c) => c.id === row.case);
  const o = row.ie * 12 + (row.end === 0 ? 3 : 9);
  const kE = row.detail.kE;
  near(val('S_t'), (kE * Math.abs(tc.elemForces[o])) / (2 * val('Module du tube')), 1e-9, 'S_t = M_t/(2Z) avec Z du tube');
  assert.ok(Math.abs(val('Module Z_e') - val('Module du tube')) > 1, 'Z_e distinct de Z');
});

test('B31.3 : étendue de dilatation, admissible (1a) puis (1b)', () => {
  const m = fullBenchmark();
  m.code = { id: 'b31-3', params: {} };
  const r = run(m);
  const se = r.check.rows.filter((x) => x.eq === 'SE');
  const over = se.filter((x) => x.ratio > 1);
  assert.ok(over.length > 0, 'des points dépassent (1a)');
  for (const x of over) {
    const b = r.check.rows.find((y) => y.eq === 'SE1b' && y.ie === x.ie && y.end === x.end);
    assert.ok(b, 'ligne (1b) présente');
    assert.equal(b.stress, x.stress);
    assert.ok(b.allow > x.allow, 'admissible (1b) supérieur à (1a)');
    assert.equal(x.coveredBy === 'SE1b', b.ratio <= 1);
  }
  // (1b) n'est jouée qu'aux points dépassant (1a)
  assert.equal(r.check.rows.filter((x) => x.eq === 'SE1b').length, over.length);
  // critère occasionnel unique : le premier niveau coché du séisme (ici le niveau C) est vérifié
  assert.ok(r.check.rows.some((x) => x.eq === 'OCC'), 'séisme vérifié');
  assert.equal(r.cases.filter((c) => c.type === 'seismic').length, 1);
  // le facteur i d'un té réduit s'applique avec Z_e = π·r₂²·T_s
  const br = r.check.rows.find((x) => x.eq === 'SE' && x.kind === 'tee' && x.calc.items.some((i) => String(i[0]).startsWith('Module Z_e')));
  assert.ok(br, 'piquage réduit vérifié avec Z_e');
});

// ---------------------------------------------------------------- EN 13480-3, CODETI
import { en13480, levelsFor } from '../src/codes/en13480.js';
import { codeti, componentFactors as codetiFactors, levelsFor as codetiLevels } from '../src/codes/codeti.js';
import { componentFactors as rccmFactors } from '../src/codes/rccm-c.js';

test('EN 13480-3 : σ₁ d’une console sous poids propre et pression (12.3.2-1)', () => {
  const m = setup('en13480-3');
  const L = 3000;
  const P = 5;
  m.components.push(pipe('10', '20', L, 0, 0, { P1: P }), sup('10', 'anchor'));
  const r = run(m);
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const w = 7850e-12 * sec.A * G;
  const row = rowAt(r, 's1', '10');
  // tube droit : i = 1, 0,75i ramené à 1 ; module exact π(d_o⁴ − d_i⁴)/(32d_o)
  near(row.stress, (P * 168.3) / (4 * 7.11) + (w * L * L) / 2 / sec.Z, 1e-6, 'σ₁');
  assert.equal(row.allow, 100);
  assert.equal(eqName(en13480, 's1'), 'σ₁');
});

test('EN 13480-3 : f_a avec E_h/E_c, taux indépendant du module de calcul', () => {
  const build = (modulus) => {
    const m = setup('en13480-3');
    // module et admissible variables avec la température
    m.materials[0].table = [{ T: 20, E: 200000, alpha: 12, S: 120, Sy: 200 }, { T: 300, E: 170000, alpha: 13, S: 90, Sy: 150 }];
    m.settings.thermalModulus = modulus;
    m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true }, { id: 'T1', type: 'thermal', label: 'Dilatation', enabled: true, imposed: true }];
    m.components.push(
      pipe('10', '20', 3000, 0, 0, { T1: 300 }),
      pipe('20', '30', 0, 3000, 0, { T1: 300 }),
      { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' },
      sup('10', 'anchor'),
      sup('30', 'anchor'),
    );
    return run(m);
  };
  const hot = build('hot');
  const cold = build('cold');
  const s3h = hot.check.summary.governing.find((g) => g.eq === 's3');
  const s3c = cold.check.summary.governing.find((g) => g.eq === 's3');
  // admissible : U(1,25 f_c + 0,25 f_h)·E_h/E_c à chaud, sans le rapport à froid
  near(s3h.allow, (1.25 * 120 + 0.25 * 90) * (170000 / 200000), 1e-9, 'f_a à chaud');
  near(s3c.allow, 1.25 * 120 + 0.25 * 90, 1e-9, 'f_a (moments à froid)');
  // même étendue de déformation : même taux quel que soit le module du calcul
  near(s3h.ratio, s3c.ratio, 1e-5, 'taux σ₃'); // à la raideur de pénalité des ancrages près
  near(s3c.stress / s3h.stress, 200000 / 170000, 1e-5, 'σ₃ froid / chaud');
  // tableau H.1 : mêmes expressions que le RCC-M classe 2 pour le coude et le té forgé
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const dm = 168.3 - 7.11;
  const bend = en13480.componentFactors({ kind: 'bend', sec, bend: { radius: 228.6 } });
  const hb = (4 * 228.6 * 7.11) / dm ** 2;
  near(bend.k, 1.65 / hb, 1e-12, 'k_B');
  near(bend.i, 0.9 / hb ** (2 / 3), 1e-12, 'i coude');
  assert.equal(en13480.componentFactors({ kind: 'tee', sec, teeType: 'welding' }).i, rccmFactors({ kind: 'tee', sec, teeType: 'welding' }).i);
  // tableau H.3 : coude i_o = 0,75/h^(2/3), i_i = i ; tés i_o = i, i_i = 0,75·i_o + 0,25
  near(bend.io, 0.75 / hb ** (2 / 3), 1e-12, 'i_o coude');
  assert.equal(bend.ii, bend.i);
  const teeF = en13480.componentFactors({ kind: 'tee', sec, teeType: 'welding' });
  assert.equal(teeF.io, teeF.i);
  near(teeF.ii, 0.75 * teeF.io + 0.25, 1e-12, 'i_i té');
  near(en13480.componentFactors({ kind: 'tee', sec, teeType: 'welding' }).h, (8.8 * 7.11) / dm, 1e-12, 'té forgé');
  near(en13480.componentFactors({ kind: 'tee', sec, teeType: 'unreinforced' }).h, (2 * 7.11) / dm, 1e-12, 'tubulure posée');
  // ligne 7 : anneau de renfort compté jusqu'à e_pl = e_n (1,5·e au RCC-M)
  const hr = (epl) => (2 * (7.11 + 0.5 * epl) ** 2.5) / (dm * 7.11 ** 1.5);
  near(en13480.componentFactors({ kind: 'tee', sec, teeType: 'reinforced', pad: 5 }).h, hr(5), 1e-12, 'renfort 5 mm');
  near(en13480.componentFactors({ kind: 'tee', sec, teeType: 'reinforced', pad: 10 }).h, hr(7.11), 1e-12, 'renfort plafonné à e_n');
  assert.ok(rccmFactors({ kind: 'tee', sec, teeType: 'reinforced', pad: 10 }).h > hr(7.11));
  // notes h, i : correction de pression (option), i et k_B diminués
  const pc = en13480.componentFactors({ kind: 'bend', sec, bend: { radius: 228.6 }, P: 5, Ec: 200000, params: { pressureCorrection: true } });
  near(pc.i, bend.i / (1 + 3.25 * (5 / 200000) * (dm / (2 * 7.11)) ** 2.5 * ((2 * 228.6) / dm) ** (2 / 3)), 1e-12, 'i corrigé');
  near(pc.k, bend.k / (1 + 6 * (5 / 200000) * (dm / (2 * 7.11)) ** (7 / 3) * ((2 * 228.6) / dm) ** (1 / 3)), 1e-12, 'k_B corrigé');
});

test('EN 13480-3 : f_h = min(f_c ; f), corrosion (§12.3.1) et autre méthode (§12.3.8)', () => {
  // f_h plafonnée par f_c (12.1.3-3) : admissible à chaud saisi supérieur à celui à froid
  const m = setup('en13480-3');
  m.materials[0].table = [{ T: 20, E: 200000, alpha: 12, S: 100, Sy: 200 }, { T: 300, E: 200000, alpha: 13, S: 130, Sy: 150 }];
  m.loadCases.push({ id: 'T1', type: 'thermal', label: 'Dilatation', enabled: true, imposed: true });
  m.components.push(pipe('10', '20', 3000, 0, 0, { T1: 300 }), pipe('20', '30', 0, 3000, 0, { T1: 300 }), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'), sup('30', 'anchor'));
  near(run(m).check.summary.governing.find((g) => g.eq === 's3').allow, 1.25 * 100 + 0.25 * 100, 1e-9, 'f_a avec f_h = f_c');

  // corrosion : contraintes et coefficient i avec e_n − c₀, poids en épaisseur nominale
  const build = (allowances) => {
    const c = setup('en13480-3');
    c.sections[0].corrosion = 1;
    c.settings.allowances = allowances;
    c.components.push(pipe('10', '20', 2000, 0, 0, { P1: 2 }), pipe('20', '30', 0, 0, -2000, { P1: 2 }), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'));
    return run(c);
  };
  const [nom, cor] = [build(false), build(true)];
  const sc = pipeSection({ od: 168.3, t: 6.11 });
  const at = (r, node) => rowAt(r, 's1', node);
  near(at(cor, '10').stress - (2 * 168.3) / (4 * 6.11), ((at(nom, '10').stress - (2 * 168.3) / (4 * 7.11)) * pipeSection({ od: 168.3, t: 7.11 }).Z) / sc.Z, 1e-9, 'tube droit : Z corrodé');
  const iNom = nom.check.rows.find((x) => x.eq === 's1' && x.kind === 'bend').detail.i;
  const iCor = cor.check.rows.find((x) => x.eq === 's1' && x.kind === 'bend').detail.i;
  const Rc = cor.mesh.elements.find((e) => e.kind === 'bend').bend.radius;
  near(iCor, 0.9 / ((4 * Rc * 6.11) / (168.3 - 6.11) ** 2) ** (2 / 3), 1e-9, 'i du coude avec e_n − c₀');
  assert.ok(iCor > iNom);
  // même flexibilité (épaisseur nominale) : mêmes efforts dans les deux calculs
  assert.deepEqual(Array.from(cor.cases[0].elemForces), Array.from(nom.cases[0].elemForces));

  // autre méthode (12.3.8-1) : σ = √[(i_i·M_i)² + (i_o·M_o)² + M_t²]/Z
  const alt = (method) => {
    const a = setup('en13480-3');
    a.code.params = { method };
    a.components.push(pipe('10', '20', 2000, 0, 0), pipe('20', '30', 0, 2000, 0), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'));
    return run(a);
  };
  const [g, a] = [alt('general'), alt('alternative')];
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const wc = a.cases.find((c) => c.id === 'W');
  near(rowAt(a, 's1', '10').stress, rowAt(g, 's1', '10').stress, 1e-9, 'tube droit : méthodes identiques');
  let n = 0;
  a.mesh.elements.forEach((e, ie) => {
    if (e.kind !== 'bend') return;
    for (const end of [0, 1]) {
      const o = ie * 12 + (end === 0 ? 3 : 9);
      const [Mi, Mo] = [wc.elemPlane[ie * 4 + end * 2], wc.elemPlane[ie * 4 + end * 2 + 1]];
      const exp = Math.hypot(Math.max(1, 0.75 * e.factors.ii) * Mi, Math.max(1, 0.75 * e.factors.io) * Mo, wc.elemForces[o]) / sec.Z;
      near(a.check.rows.find((x) => x.eq === 's1' && x.ie === ie && x.end === end).stress, exp, 1e-9, 'σ₁ (12.3.8-1)');
      n++;
    }
  });
  assert.ok(n > 4);
});

test('EN 13480-3 : coefficients k par niveau sismique et équation σ₄', () => {
  assert.deepEqual(Object.values(levelsFor({})).map((x) => x.k), [1.2, 1.3, 1.8]);
  assert.equal(levelsFor({ kB: 1.15, kC: '1', kD: 7 }).B.k, 1.15);
  assert.equal(levelsFor({ kC: '1' }).C.k, 1);
  assert.equal(levelsFor({ kD: 7 }).D.k, 1.8); // valeur hors liste : défaut
  const m = fullBenchmark();
  m.code = { id: 'en13480-3', params: { kC: 1.2 } };
  const r = run(m);
  const occ = r.check.rows.filter((x) => x.eq.startsWith('s2'));
  assert.ok(occ.length > 0);
  for (const x of occ) near(x.allow, 1.2 * x.detail.S, 1e-12, 'k·f_f');
  // σ₃ dépassée : σ₄ = σ₁ + σ₃ ≤ f_h + f_a au même point
  const over = r.check.rows.filter((x) => x.eq === 's3' && x.ratio > 1);
  assert.ok(over.length > 0);
  for (const x of over) {
    const s4 = r.check.rows.find((y) => y.eq === 's4' && y.ie === x.ie && y.end === x.end);
    const s1 = r.check.rows.find((y) => y.eq === 's1' && y.ie === x.ie && y.end === x.end);
    near(s4.stress, s1.stress + x.stress, 1e-9, 'σ₄ = σ₁ + σ₃');
    near(s4.allow, x.detail.Sh + x.allow, 1e-9, 'f_h + f_a');
  }
  assert.ok(r.check.summary.coveredPairs.every((p) => p.eq === 's3' && p.by === 's4'));
});

test('CODETI 2006 : coefficients du tableau C3.2.6-1', () => {
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  const Dm = 168.3 - 7.11;
  const R = 228.6;
  const h = (4 * 7.11 * R) / Dm ** 2;
  const b = codetiFactors({ kind: 'bend', sec, bend: { radius: R, angle: Math.PI / 2 } });
  near(b.h, h, 1e-12, 'h = 4e_f·R_c/D_m²');
  near(b.k, 1.65 / h, 1e-12, 'k');
  near(b.i, 0.9 / h ** (2 / 3), 1e-12, 'i');
  near(b.ii, 0.9 / h ** (2 / 3), 1e-12, 'i_i');
  near(b.io, 0.75 / h ** (2 / 3), 1e-12, 'i_o');
  // C3.2.6.1 : k = 1 sous 15° d'ouverture, interpolé entre 15° et 45° ; i inchangé
  const rad = (d) => (d * Math.PI) / 180;
  assert.equal(codetiFactors({ kind: 'bend', sec, bend: { radius: R, angle: rad(10) } }).k, 1);
  near(codetiFactors({ kind: 'bend', sec, bend: { radius: R, angle: rad(30) } }).k, 1 + 0.5 * (1.65 / h - 1), 1e-12, 'k à 30°');
  near(codetiFactors({ kind: 'bend', sec, bend: { radius: R, angle: rad(45) } }).k, 1.65 / h, 1e-12, 'k à 45°');
  near(codetiFactors({ kind: 'bend', sec, bend: { radius: R, angle: rad(10) } }).i, b.i, 1e-12, 'i à 10°');
  // tés : i = i_o = 0,9/h^(2/3), i_i = 0,75·i_o + 0,25
  const tee = (teeType, pad = 0) => codetiFactors({ kind: 'tee', sec, teeType, pad });
  const io = (hh) => 0.9 / hh ** (2 / 3);
  near(tee('welding').io, io((8.8 * 7.11) / Dm), 1e-12, 'té forgé');
  near(tee('welding').ii, 0.75 * tee('welding').io + 0.25, 1e-12, 'té forgé i_i');
  assert.equal(tee('welding').i, tee('welding').io);
  near(tee('unreinforced').io, io((2 * 7.11) / Dm), 1e-12, 'té non renforcé');
  near(tee('reinforced', 8).io, io((2 * (7.11 + 4) ** 2.5) / (7.11 ** 1.5 * Dm)), 1e-12, 'té renforcé');
  near(tee('reinforced', 12).h, (8 * 7.11) / Dm, 1e-12, 'e_r > 1,5·e_f : h = 8e_f/D_m');
  assert.equal(codetiFactors({ kind: 'reducer', sec, reducer: { i: 1.4 } }).i, 1.4);
});

test('CODETI 2006 : équations de la méthode directe et coefficients k', () => {
  const a = fullBenchmark();
  a.code = { id: 'en13480-3', params: {} };
  const b = fullBenchmark();
  b.code = { id: 'codeti', params: {} };
  const ra = run(a);
  const rb = run(b);
  // même équation que l'EN 13480-3 pour σ₁ (coudes à 90°, té forgé, épaisseur nominale)
  const of = (r, eq) => r.check.rows.filter((x) => x.eq === eq);
  assert.ok(of(ra, 's1').length > 0 && of(ra, 's1').length === of(rb, 'c1').length);
  of(ra, 's1').forEach((x, k) => {
    near(of(rb, 'c1')[k].stress, x.stress, 1e-12, 'σ₁ contrainte');
    near(of(rb, 'c1')[k].allow, x.allow, 1e-12, 'σ₁ admissible');
  });
  // σ₃ : l'étendue est ramenée au module à froid (× E_froid/E_chaud), f_a porte E_chaud/E_froid
  // comme pour l'EN : critère plus sévère que l'EN de E_froid/E_chaud
  assert.equal(of(ra, 's3').length, of(rb, 'c3').length);
  of(ra, 's3').forEach((x, k) => {
    const e = rb.mesh.elements[x.ie];
    near(of(rb, 'c3')[k].stress, (x.stress * e.E) / e.Eh, 1e-12, 'σ₃ = σ₃(EN) × E_froid/E_chaud');
    near(of(rb, 'c3')[k].allow, x.allow, 1e-12, 'f_a');
    assert.ok(of(rb, 'c3')[k].ratio > x.ratio);
  });
  // σ₄ = σ₁ + σ₃ aux points où σ₃ dépasse f_a
  for (const x of of(rb, 'c3').filter((y) => y.ratio > 1)) {
    const s4 = of(rb, 'c4').find((y) => y.ie === x.ie && y.end === x.end);
    const s1 = of(rb, 'c1').find((y) => y.ie === x.ie && y.end === x.end);
    near(s4.stress, s1.stress + x.stress, 1e-9, 'σ₄ = σ₁ + σ₃');
  }
  // séisme du cas test : 2ᵉ niveau, k = 1,5 (SMHV) par défaut au CODETI
  const occ = rb.check.rows.filter((x) => x.eq === 'c2C');
  assert.ok(occ.length > 0);
  for (const x of occ) near(x.allow, 1.5 * x.detail.S, 1e-12, 'k·f_chaud');
  assert.deepEqual(Object.values(codetiLevels({})).map((x) => x.k), [1.2, 1.5, 1.8]);
  assert.equal(codetiLevels({ kB: 1.4 }).B.k, 1.4);
  // texte du code disponible : plus d'avertissement de non-validation ; pas de formule d'épaisseur (hors section C3)
  assert.equal(codeti.caveat, undefined);
  assert.ok(!rb.warnings.some((w) => w.includes('non consulté')));
  assert.equal(codeti.thickness, undefined);
  assert.equal(eqName(codeti, 'c2C'), 'σ₂ niveau 2');
});

test('CODETI 2006 : M_C ramené au module à froid, f_a avec E_chaud/E_froid dans les deux modes de calcul', () => {
  const build = (modulus) => {
    const m = setup('codeti');
    m.materials[0].table = [{ T: 20, E: 200000, alpha: 12, S: 120, Sy: 200 }, { T: 300, E: 170000, alpha: 13, S: 90, Sy: 150 }];
    m.settings.thermalModulus = modulus;
    m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true }, { id: 'T1', type: 'thermal', label: 'Dilatation', enabled: true, imposed: true }];
    m.components.push(pipe('10', '20', 3000, 0, 0, { T1: 300 }), pipe('20', '30', 0, 3000, 0, { T1: 300 }), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'), sup('30', 'anchor'));
    return run(m).check.summary.governing.find((g) => g.eq === 'c3');
  };
  const hot = build('hot');
  const cold = build('cold');
  // admissible : toujours U(1,25 f_froid + 0,25 f_chaud)·E_chaud/E_froid
  for (const g of [hot, cold]) near(g.allow, (1.25 * 120 + 0.25 * 90) * (170000 / 200000), 1e-9, 'f_a');
  // contrainte : celle du module à froid, que la dilatation soit calculée à chaud ou à froid
  near(hot.stress, cold.stress, 1e-5, 'σ₃ au module à froid');
  near(hot.ratio, cold.ratio, 1e-5, 'taux');
  // même modèle à l'EN 13480-3 : taux plus faible de E_chaud/E_froid
  const m = setup('en13480-3');
  m.materials[0].table = [{ T: 20, E: 200000, alpha: 12, S: 120, Sy: 200 }, { T: 300, E: 170000, alpha: 13, S: 90, Sy: 150 }];
  m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true }, { id: 'T1', type: 'thermal', label: 'Dilatation', enabled: true, imposed: true }];
  m.components.push(pipe('10', '20', 3000, 0, 0, { T1: 300 }), pipe('20', '30', 0, 3000, 0, { T1: 300 }), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'), sup('30', 'anchor'));
  const en = run(m).check.summary.governing.find((g) => g.eq === 's3');
  near(hot.ratio / en.ratio, 200000 / 170000, 1e-9, 'CODETI 2006 / EN 13480-3');
});

test('CODETI 2006 : épaisseur de référence e_f et domaine D_m/e_f < 100', () => {
  const build = (allowances, t = 7.11) => {
    const m = setup('codeti');
    m.sections[0].t = t;
    m.sections[0].corrosion = 1;
    m.settings.allowances = allowances;
    m.components.push(pipe('10', '20', 3000, 0, 0, { P1: 2 }), sup('10', 'anchor'));
    return run(m);
  };
  const w = (t) => 7850e-12 * pipeSection({ od: 168.3, t }).A * G;
  const nominal = build(false);
  const corroded = build(true);
  const sn = pipeSection({ od: 168.3, t: 7.11 });
  const sc = pipeSection({ od: 168.3, t: 6.11 });
  near(rowAt(nominal, 'c1', '10').stress, (2 * 168.3) / (4 * 7.11) + (w(7.11) * 3000 ** 2) / 2 / sn.Z, 1e-6, 'σ₁ nominal');
  // corrosion déduite : contraintes avec e_f = e_n − c, poids toujours calculé en nominal
  near(rowAt(corroded, 'c1', '10').stress, (2 * 168.3) / (4 * 6.11) + (w(7.11) * 3000 ** 2) / 2 / sc.Z, 1e-6, 'σ₁ avec e_f');
  assert.ok(!nominal.warnings.some((x) => x.includes('D_m/e')));
  // tube mince : D_m/e_f ≥ 100 signalé
  assert.ok(build(false, 1.6).warnings.some((x) => x.includes('D_m/e')), 'avertissement de domaine');
});

test('CODETI 2006 : méthode alternative (dans le plan / hors plan)', () => {
  const build = (method, dy) => {
    const m = setup('codeti');
    m.code.params = { method };
    m.components.push(pipe('10', '20', 2000, 0, 0), pipe('20', '30', 0, dy, dy ? 0 : -2000), { type: 'bend', node: '20', radiusType: 'LR', radius: '', t: '', divisions: '' }, sup('10', 'anchor'));
    return run(m);
  };
  const sec = pipeSection({ od: 168.3, t: 7.11 });
  for (const dy of [0, 2000]) {
    const d = build('direct', dy);
    const a = build('alternative', dy);
    const wc = a.cases.find((c) => c.id === 'W');
    // tube droit (i = 1) : les deux méthodes coïncident
    near(rowAt(a, 'c1', '10').stress, rowAt(d, 'c1', '10').stress, 1e-9, 'tube droit');
    a.mesh.elements.forEach((e, ie) => {
      if (e.kind !== 'bend') return;
      for (const end of [0, 1]) {
        const ra = a.check.rows.find((x) => x.eq === 'c1' && x.ie === ie && x.end === end);
        const rd = d.check.rows.find((x) => x.eq === 'c1' && x.ie === ie && x.end === end);
        const o = ie * 12 + (end === 0 ? 3 : 9);
        const [Mi, Mo] = [wc.elemPlane[ie * 4 + end * 2], wc.elemPlane[ie * 4 + end * 2 + 1]];
        const f = e.factors;
        const exp = Math.hypot(Math.max(1, 0.75 * f.ii) * Mi, Math.max(1, 0.75 * f.io) * Mo, wc.elemForces[o]) / sec.Z;
        near(ra.stress, exp, 1e-9, 'σ₁ méthode alternative');
        // i_o < i = i_i et torsion non intensifiée : jamais plus sévère que la méthode directe
        assert.ok(ra.stress <= rd.stress + 1e-9);
      }
    });
    // flexion dans le plan seule (coude vertical) : égalité ; hors plan + torsion : gain
    const max = (r) => Math.max(...r.check.rows.filter((x) => x.eq === 'c1' && x.kind === 'bend').map((x) => x.stress));
    if (dy === 0) near(max(a), max(d), 1e-9, 'coude chargé dans son plan');
    else assert.ok(max(a) < 0.95 * max(d), 'coude chargé hors plan');
  }
});

test('tous les codes : synthèse ordonnée, cumuls décrits, RCC-M inchangé par la présence des autres', () => {
  for (const code of codes.list()) {
    const m = exampleModel();
    m.code = { id: code.id, params: {} };
    m.settings.checkThickness = true;
    const r = run(m);
    const eqs = r.check.summary.governing.map((g) => g.eq);
    assert.ok(eqs.length >= 3, `${code.id} : équations vérifiées`);
    for (const g of r.check.summary.governing) assert.ok(Number.isFinite(g.ratio) && g.ratio > 0, `${code.id} ${g.eq}`);
    assert.ok(code.combinations({ model: normalizeModel(m) }).length >= 3, `${code.id} : cumuls`);
    assert.ok(code.equations.length >= 4 && code.help.length >= 2);
    // noms d'équations distincts (listes déroulantes, feuilles Excel)
    const names = [...new Set(r.check.rows.map((x) => x.eq))].map((q) => eqName(code, q));
    assert.equal(new Set(names).size, names.length, `${code.id} : noms uniques`);
  }
  const r = run(exampleModel());
  // niveau D : inéquations (10′) (moments seuls) et (10″) (contrainte de pression) du C 3656
  assert.deepEqual(r.check.summary.governing.map((g) => g.eq), ['6', '7', '10B', '10C', '10D', '10′D', '10″D']);
});
