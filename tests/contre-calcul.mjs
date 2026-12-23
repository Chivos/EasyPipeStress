// Contre-calcul des contraintes, indépendant de src/codes : formules réécrites d'après les textes,
// à partir du modèle saisi (sections, matériaux, composants), des coordonnées des nœuds et des
// efforts aux extrémités des éléments. N'importe AUCUN module de src/ : un même défaut ne peut donc
// pas se trouver des deux côtés. Utilisé par codes-independants.test.mjs.
//
// Domaine : ce que réunit la ligne de docs/validation/ligne-complexe.mjs (tubes, coudes, tés forgé,
// renforcé et non renforcé, réductions, corrosion non déduite, N ≤ 7000 cycles donc f = U = 1).

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((v) => v / Math.hypot(...a));

/** Valeur interpolée d'une colonne du matériau. */
function at(mat, T, key) {
  const tab = mat.table;
  if (T <= +tab[0].T) return +tab[0][key];
  for (let k = 1; k < tab.length; k++) {
    const [a, b] = [tab[k - 1], tab[k]];
    if (T <= +b.T) return +a[key] + ((+b[key] - +a[key]) * (T - +a.T)) / (+b.T - +a.T);
  }
  return +tab.at(-1)[key];
}

const tube = (D, t) => ({ D, t, r: (D - t) / 2, A: (Math.PI * (D ** 2 - (D - 2 * t) ** 2)) / 4, Ai: (Math.PI * (D - 2 * t) ** 2) / 4, Z: (Math.PI * (D ** 4 - (D - 2 * t) ** 4)) / (32 * D) });

/** i = 0,9/h^(2/3), au moins égal à 1. */
const iOf = (h, c = 0.9) => Math.max(1, c / h ** (2 / 3));

/** Caractéristique h d'un té, calculée avec la section du collecteur : { h } par code. */
function teeH(code, type, run, pad) {
  const { t, r } = run;
  if (type === 'unreinforced') return t / r;
  if (type === 'reinforced') return (t + pad / 2) ** 2.5 / (t ** 1.5 * r); // renfort ≤ 1,5·t ici (≤ t pour l'EN)
  return ((code === 'b31-3' ? 3.1 : 4.4) * t) / r; // té forgé B16.9
}

/** Correction de pression du facteur i d'un coude : diviseur 1 + 3,25·(P/E)·(r/t)^(5/2)·(R/r)^(2/3). */
const pressureDivisor = (P, E, { r, t }, R) => 1 + 3.25 * (P / E) * (r / t) ** 2.5 * (R / r) ** (2 / 3);

/** Points vérifiés d'un modèle : une entrée par extrémité d'élément. */
export function checkPoints(model, mesh) {
  const code = model.code.id;
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  const sections = byId(model.sections), materials = byId(model.materials);
  const pos = (label) => { const n = mesh.nodes[mesh.nodeIndex.get(label)]; return n && [n.x, n.y, n.z]; };
  const tees = new Map(model.components.filter((c) => c.type === 'tee').map((c) => [c.node, c]));
  const bends = new Map(model.components.filter((c) => c.type === 'bend').map((c) => [c.node, c]));
  const reducers = model.components.filter((c) => c.type === 'reducer');
  const lines = model.components.filter((c) => ['pipe', 'reducer', 'valve'].includes(c.type));
  const E0 = (e) => at(materials.get(e.matId), 20, 'E');

  // tés : collecteur (plus grand diamètre) et normale au plan, d'après les tubes saisis
  const teeData = new Map();
  for (const [node, c] of tees) {
    const arms = lines.filter((l) => l.n1 === node || l.n2 === node).map((l) => ({
      dir: unit([+l.dx, +l.dy, +l.dz].map((v) => (l.n1 === node ? v : -v))),
      sec: tube(...['od', 't'].map((k) => +sections.get(l.type === 'reducer' && l.n2 === node ? l.section2 : l.section)[k])),
    }));
    const branch = arms.find((a) => arms.every((b) => b === a || Math.abs(dot(a.dir, b.dir)) < 0.999));
    const run = arms.filter((a) => a !== branch).map((a) => a.sec).sort((a, b) => b.D - a.D)[0];
    teeData.set(node, { run, normal: unit(cross(arms.find((a) => a !== branch).dir, branch.dir)), h: teeH(code, c.teeType, run, +c.pad || 0) });
  }

  const out = [];
  mesh.elements.forEach((e, ie) => {
    if (e.kind === 'valve') return;
    const mat = materials.get(e.matId);
    const ends = [e.n1, e.n2].map((i) => mesh.nodes[i]);
    const chord = unit(sub([ends[1].x, ends[1].y, ends[1].z], [ends[0].x, ends[0].y, ends[0].z]));
    const reducer = e.kind === 'reducer' ? reducers.find((c) => e.label.includes(c.n1) && e.label.includes(c.n2)) : null;
    for (const end of [0, 1]) {
      const node = ends[end].label;
      const p = { ie, end, node, kind: e.kind, mat, T: e.Td, P: e.Pd, i: 1, ii: 1, io: 1, ia: null, normal: null, axis: chord, runSec: null };
      // section : celle du tube ; sur une réduction, interpolée entre les deux bouts
      p.sec = tube(e.sec.od, e.sec.t);
      if (e.kind === 'pipe') { const s = sections.get(e.secId); p.sec = tube(+s.od, +s.t); }
      if (reducer) {
        const [s1, s2] = [sections.get(reducer.section), sections.get(reducer.section2)];
        const [a, b] = [pos(reducer.n1), pos(reducer.n2)];
        const x = Math.hypot(...sub([ends[end].x, ends[end].y, ends[end].z], a)) / Math.hypot(...sub(b, a));
        p.sec = tube(+s1.od + (+s2.od - +s1.od) * x, +s1.t + (+s2.t - +s1.t) * x);
        const small = +s1.od < +s2.od ? s1 : s2;
        if (code !== 'b31-3') p.i = p.ii = p.io = Math.min(2, Math.max(1, 0.5 + 0.01 * +reducer.alpha * Math.sqrt(+small.od / +small.t)));
      }
      if (e.kind === 'bend') {
        const c = bends.get(e.bend.node);
        if (model.settings.bendInnerPoints === false && ![`${c.node}A`, `${c.node}B`].includes(node)) continue;
        const [inn, outg] = [lines.find((l) => l.n2 === c.node), lines.find((l) => l.n1 === c.node)].map((l) => unit([+l.dx, +l.dy, +l.dz]));
        p.normal = unit(cross(inn, outg));
        p.axis = node === `${c.node}A` ? inn : node === `${c.node}B` ? outg : chord; // tangente à l'arc
        const h = (p.sec.t * +c.radius) / p.sec.r ** 2;
        const d = model.code.params.pressureCorrection ? pressureDivisor(e.P1, E0(e), p.sec, +c.radius) : 1;
        p.ii = Math.max(1, iOf(h, 0.9) / d);
        p.io = Math.max(1, 0.75 / h ** (2 / 3) / d);
        p.i = p.ii;
        p.ia = 1;
      }
      const tee = teeData.get(node);
      if (tee && iOf(tee.h) >= p.i) {
        const io = iOf(tee.h);
        Object.assign(p, { i: io, io, ii: Math.max(1, 0.75 * io + 0.25), ia: io, normal: tee.normal, tee: true });
        if (p.sec.D < tee.run.D - 1e-6) p.runSec = tee.run;
      }
      // soudures bout à bout brutes aux bouts d'une réduction : i = 1,8 (sauf B31.3)
      if (code !== 'b31-3' && reducers.some((c) => c.weld !== 'flush' && (c.n1 === node || c.n2 === node)) && 1.8 > p.i) Object.assign(p, { i: 1.8, ii: 1.8, io: 1.8, weld: true });
      p.ia ??= p.io;
      out.push(p);
    }
  });
  return out;
}

/** Moment (vecteur) et effort normal (traction positive) du tube à une extrémité, dans le repère global. */
function endForces(mesh, c, { ie, end }) {
  const { R } = mesh.elements[ie];
  const f = Array.from(c.elemForces.slice(ie * 12 + end * 6, ie * 12 + end * 6 + 6));
  const glob = (a) => [0, 1, 2].map((k) => R[k] * a[0] + R[3 + k] * a[1] + R[6 + k] * a[2]);
  return { F: glob(f.slice(0, 3)), M: glob(f.slice(3)), N: (end ? 1 : -1) * f[0], local: f };
}

/**
 * Moments d'un cas au point p : { M résultant, Mt, Mi, Mo }. Cas signé : projection du vecteur sur
 * la tangente et sur la normale au plan du composant. Séisme (enveloppes sans signe) : résultant des
 * composantes ; Mi, Mo et Mt de l'application, dont le test contrôle l'invariant Mi² + Mo² + Mt² = M².
 */
export function moments(mesh, c, p) {
  const { M, N, local } = endForces(mesh, c, p);
  if (c.type === 'seismic') {
    const [Mi, Mo, Mt] = c.elemPlane.slice(p.ie * 6 + p.end * 3, p.ie * 6 + p.end * 3 + 3);
    return { M: Math.hypot(local[3], local[4], local[5]), Mt, Mi, Mo, N: Math.abs(local[0]) };
  }
  const Mt = dot(M, p.axis);
  const Mi = p.normal ? dot(M, p.normal) : 0;
  const Mo = Math.sqrt(Math.max(0, dot(M, M) - Mt ** 2 - Mi ** 2));
  return { M: Math.hypot(...M), Mt, Mi, Mo, N };
}

/**
 * Contraintes et admissibles attendus au point p : Map « équation|cas » → [contrainte, admissible].
 * `weight` : cas de poids, ou le poids dans une configuration de service (solveurs non linéaire et temporel).
 */
export function expected(model, r, p, weight) {
  const code = model.code.id;
  const cases = (type) => r.cases.filter((c) => c.type === type && c.fe !== false);
  const [T, S] = ['thermal', 'seismic'].map(cases);
  const W = [weight];
  const { sec, P, mat, i } = p;
  const Sc = at(mat, 20, 'S'), Sh = at(mat, p.T, 'S');
  const ratioE = at(mat, 20, 'E') / at(mat, p.T, 'E'); // E froid / E chaud
  const hot = (c) => c.info?.modulus === 'hot';
  const res = new Map();
  const put = (eq, id, stress, allow) => res.set(`${eq}|${id}`, [stress, allow]);
  const mW = W.map((c) => moments(r.mesh, c, p));
  if (code === 'b31-3') {
    // §319.4.4, éq. (17) à (21) ; §320.2, éq. (23a) à (23d) ; §302.3.5 (d) et §302.3.6
    const { ii, io, ia } = p;
    const Z = p.runSec ? Math.PI * sec.r ** 2 * Math.min(p.runSec.t, ii * sec.t) : sec.Z;
    const combine = (a, F, bi, Mi, bo, Mo, Mt) => Math.hypot((a * Math.abs(F)) / sec.A + Math.hypot(bi * Mi, bo * Mo) / Z, (2 * Mt) / (2 * sec.Z));
    const [Ii, Io] = [Math.max(1, 0.75 * ii), Math.max(1, 0.75 * io)];
    const w = mW[0];
    const SL = combine(1, w.N + P * sec.Ai, Ii, w.Mi, Io, w.Mo, w.Mt);
    put('SL', '', SL, Sh);
    const cap = (s) => Math.min(138, s);
    for (const c of T) {
      const m = moments(r.mesh, c, p), k = hot(c) ? ratioE : 1;
      const SE = k * combine(ia, m.N, ii, m.Mi, io, m.Mo, m.Mt);
      const SA = 1.25 * cap(Sc) + 0.25 * cap(Sh);
      put('SE', c.id, SE, SA);
      if (SE > SA && Sh > SL) put('SE1b', c.id, SE, 1.25 * (cap(Sc) + cap(Sh)) - SL);
    }
    for (const c of S) { const m = moments(r.mesh, c, p); put('OCC', c.id, SL + combine(1, m.N, Ii, m.Mi, Io, m.Mo, m.Mt), 1.33 * Sh); }
    return res;
  }
  // RCC-M C 3650, EN 13480-3 §12.3, CODETI C3.3 : même famille, à moments résultants
  const zFull = code === 'rccm-c' ? Math.PI * sec.r ** 2 * sec.t : sec.Z;
  const Z = p.runSec ? Math.PI * sec.r ** 2 * Math.min(p.runSec.t, i * sec.t) : zFull;
  const i75 = Math.max(1, 0.75 * i);
  const press = (P * sec.D) / (4 * sec.t);
  // méthode alternative (EN 13480-3 §12.3.8, CODETI) : flexions séparées, torsion non majorée
  const split = model.code.params.method === 'alternative';
  const primary = (m) => (split ? Math.hypot(Math.max(1, 0.75 * p.ii) * m.Mi, Math.max(1, 0.75 * p.io) * m.Mo, m.Mt) : i75 * m.M) / Z;
  const range = (m) => (split ? Math.hypot(p.ii * m.Mi, p.io * m.Mo, m.Mt) : i * m.M) / Z;
  const sA = mW.reduce((a, m) => a + primary(m), 0);
  const eq = { 'rccm-c': ['6', '7', '8', '10'], 'en13480-3': ['s1', 's3', 's4', 's2'], codeti: ['c1', 'c3', 'c4', 'c2'] }[code];
  const k = { 'rccm-c': { B: 1.2, C: 1.8, D: 2.4 }, 'en13480-3': { B: 1.2, C: 1.3, D: 1.8 }, codeti: { B: 1.2, C: 1.5, D: 1.8 } }[code];
  put(eq[0], '', press + sA, Sh);
  for (const c of T) {
    // étendue : au module à froid (RCC-M C 3672.3, CODETI) ou à chaud (EN), admissible réduit de E_h/E_c hors RCC-M
    const kM = hot(c) && code !== 'en13480-3' ? ratioE : 1;
    const sC = kM * range(moments(r.mesh, c, p));
    const SA = (1.25 * Sc + 0.25 * Sh) / (code === 'codeti' || (code === 'en13480-3' && hot(c)) ? ratioE : 1);
    put(eq[1], c.id, sC, SA);
    if (sC > SA) put(eq[2], c.id, press + sA + sC, Sh + SA);
  }
  for (const c of S) {
    const sB = primary(moments(r.mesh, c, p));
    put(`${eq[3]}${c.level}`, c.id, press + sA + sB, k[c.level] * Sh);
    if (code === 'rccm-c' && c.level === 'D') {
      if ((P * sec.D) / (2 * sec.t) <= Sh) put('10′D', c.id, sA + sB, 1.9 * Sh);
      put('10″D', '', (P * sec.D) / (2 * sec.t), 2 * Sh);
    }
  }
  return res;
}

/** Équations où le poids n'entre pas : une seule ligne, quelles que soient les configurations de service. */
const WITHOUT_WEIGHT = new Set(['7', 's3', 'c3', 'SE', '10″D']);

/** Cas de poids et second cas d'une ligne de résultats, dans la forme des clés de `compare`. */
const caseKey = (row, r) => {
  const ids = row.case.split('+');
  const of = (...types) => r.cases.find((c) => types.includes(c.type) && ids.includes(c.id))?.id;
  return `${WITHOUT_WEIGHT.has(row.eq) ? '' : of('weight', 'sustained')}|${row.eq}|${of('thermal', 'seismic') ?? ''}`;
};

/**
 * Compare toutes les lignes de vérification d'un résultat au contre-calcul.
 * Renvoie { rows, missing, extra, worst } : lignes comparées, lignes attendues absentes, lignes en
 * trop, et par équation l'écart relatif le plus grand sur la contrainte et sur l'admissible.
 */
export function compare(model, r) {
  const want = new Map();
  const weights = r.cases.filter((c) => c.type === 'weight' || c.type === 'sustained');
  for (const p of checkPoints(model, r.mesh)) {
    for (const w of weights) {
      for (const [key, v] of expected(model, r, p, w)) {
        const free = WITHOUT_WEIGHT.has(key.split('|')[0]);
        if (!free || w.type === 'weight') want.set(`${p.ie}|${p.end}|${free ? '' : w.id}|${key}`, v);
      }
    }
  }
  const extra = [], worst = {};
  const seen = new Set();
  for (const row of r.check.rows) {
    const key = `${row.ie}|${row.end}|${caseKey(row, r)}`;
    const v = want.get(key);
    if (!v) { extra.push(`${key} (${row.node})`); continue; }
    seen.add(key);
    const [s, a] = v;
    // écart de contrainte rapporté à la contrainte, sans amplifier les points presque nuls (1 MPa au moins)
    const ds = Math.abs(row.stress - s) / Math.max(1, Math.abs(s));
    const da = Math.abs(row.allow / a - 1);
    const b = (worst[row.eq] ??= { stress: 0, allow: 0, n: 0 });
    b.n++;
    if (ds > b.stress) Object.assign(b, { stress: ds, at: `${row.node} (${row.comp}) : ${row.stress.toFixed(3)} pour ${s.toFixed(3)}` });
    b.allow = Math.max(b.allow, da);
  }
  // une ligne de configuration de service identique à celle du poids propre n'est pas répétée par l'application
  const base = weights[0]?.id;
  const same = (k, id) => { const b = want.get(k.replace(`|${id}|`, `|${base}|`)); return b && want.get(k).every((x, i) => Math.abs(x - b[i]) <= 1e-6 * Math.abs(b[i])); };
  const missing = [...want.keys()].filter((k) => !seen.has(k) && !weights.slice(1).some((w) => k.includes(`|${w.id}|`) && same(k, w.id)));
  return { rows: seen.size, missing, extra, worst };
}
