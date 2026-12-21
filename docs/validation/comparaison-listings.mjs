// Comparaison complète d'un listing du logiciel de référence avec l'application.
//
// Les valeurs de référence sont les fichiers listings/*.json, produits par lire-listing.mjs à
// partir des sorties du logiciel de référence. Chaque valeur du listing (déplacements de tous les
// points, action de tous les supports, état des supports non linéaires, moments et contraintes
// à chaque extrémité d'élément, fréquences) est mise en regard de deux calculs :
//   - « application » : le modèle tel qu'il est livré, poids réparti ;
//   - « même discrétisation » : le même modèle, recoupé aux points de masse du listing, avec le
//     poids et les masses concentrés en ces points (réglage bodyLoads = 'lumped', option par
//     défaut du logiciel de référence). Ce second calcul sépare l'effet de la discrétisation de
//     tout autre écart.
//
// Usage : node docs/validation/comparaison-listings.mjs
//         (réécrit comparaison-collecteur.md, comparaison-jeux-seisme.md et comparaison-essais.md)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeModel } from '../../src/core/model.js';
import { nonlinearHeader } from '../../src/core/examples.js';
import { runAnalysis } from '../../src/analysis.js';
import { buildContacts } from '../../src/fem/contact.js';
import { solveContactState } from '../../src/fem/nonlinear.js';
import { weightLoads, applyPreload } from '../../src/loads/weight.js';
import { thermalLoads, hotMesh } from '../../src/loads/thermal.js';
import { essaisModel, SEISMS, REDUCERS } from './valeurs-attendues-essais.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const listing = (name) => JSON.parse(fs.readFileSync(`${HERE}listings/${name}.json`, 'utf8'));
const E_HOT = 184000;

// ---------------------------------------------------------------------------------------
// Modèle recoupé aux points du listing
// ---------------------------------------------------------------------------------------

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Coordonnées (mm) des nœuds du modèle : cumul des tubes et robinets depuis les nœuds fixés. */
function modelNodes(model) {
  const pos = new Map((model.nodeCoords ?? [{ node: '10', x: 0, y: 0, z: 0 }]).map((n) => [String(n.node), [n.x, n.y, n.z]]));
  let pending = model.components.filter((c) => ['pipe', 'valve', 'reducer'].includes(c.type));
  for (let guard = 0; pending.length && guard < 1000; guard++) {
    pending = pending.filter((c) => {
      const a = pos.get(String(c.n1)), b = pos.get(String(c.n2));
      if (a && !b) pos.set(String(c.n2), [a[0] + +c.dx, a[1] + +c.dy, a[2] + +c.dz]);
      else if (b && !a) pos.set(String(c.n1), [b[0] - +c.dx, b[1] - +c.dy, b[2] - +c.dz]);
      return !pos.has(String(c.n1)) || !pos.has(String(c.n2));
    });
  }
  return pos;
}

/**
 * Positions exactes (mm) des points du listing : nœuds du maillage de l'application quand ils
 * existent, coordonnées du listing pour les autres points repérés, répartition le long de la
 * chaîne d'éléments pour les points de masse ajoutés (Z…), dont les incréments sont arrondis.
 */
function exactPoints(L, mesh, map) {
  const out = new Map();
  const inMesh = (p) => {
    const i = mesh.nodeIndex.get(map[p] ?? p);
    return i == null ? null : [mesh.nodes[i].x, mesh.nodes[i].y, mesh.nodes[i].z];
  };
  let chain = [];
  for (const e of L.elements) {
    if (!out.has(e.from)) out.set(e.from, inMesh(e.from) ?? L.points[e.from].map((v) => Math.round(v * 1000)));
    let to = inMesh(e.to);
    // point repéré sans nœud dans l'application (fin d'une carte BRAN, milieu d'un robinet) : son
    // incrément, saisi au millimètre, est ajouté à la position exacte du point précédent
    if (!to && !/^Z\d+$/.test(e.to) && !/ELBOW|BEND/.test(e.type)) {
      to = chain.length ? L.points[e.to].map((v) => Math.round(v * 1000)) : out.get(e.from).map((v, d) => v + Math.round(e.d[d] * 1000));
    }
    if (!to || /ELBOW|BEND/.test(e.type)) {
      if (to) out.set(e.to, to);
      else chain.push(e);
      if (/ELBOW|BEND/.test(e.type)) chain = [];
      continue;
    }
    // fin d'une chaîne de points ajoutés : répartition au prorata des incréments imprimés
    chain.push(e);
    const a = out.get(chain[0].from);
    const len = chain.map((c) => norm(c.d));
    const total = len.reduce((s, v) => s + v, 0);
    let run = 0;
    chain.forEach((c, k) => {
      run += len[k];
      out.set(c.to, k === chain.length - 1 ? to : a.map((v, d) => v + ((to[d] - v) * run) / total));
    });
    chain = [];
  }
  return out;
}

/**
 * Modèle de l'application recoupé aux points du listing, poids et masses concentrés en ces points.
 * @param model modèle brut (non normalisé)
 * @param L     listing lu
 * @param map   point du listing → nœud du maillage de l'application, quand les repères diffèrent
 */
export function refine(model, L, map, baseMesh) {
  const pts = exactPoints(L, baseMesh, map);
  const nodes = modelNodes(model);
  const elbowEnds = new Set(L.elements.filter((e) => /ELBOW|BEND/.test(e.type)).flatMap((e) => [e.from, e.to]));
  const lumps = new Map(L.masses.map((m) => [m.point, m.kg]));
  const out = [];
  const extra = [];
  for (const c of model.components) {
    if (c.type !== 'pipe' && c.type !== 'valve') {
      out.push(c);
      continue;
    }
    const a = nodes.get(String(c.n1)), b = nodes.get(String(c.n2));
    const ab = sub(b, a);
    const len = norm(ab);
    const inside = [];
    for (const [p, q] of pts) {
      if (!q || elbowEnds.has(p) || nodes.has(p)) continue;
      const t = dot(sub(q, a), ab) / len;
      const off = norm(sub(q, a.map((v, d) => v + (ab[d] * t) / len)));
      if (off < 0.5 && t > 1 && t < len - 1) inside.push({ p, t, q });
    }
    if (!inside.length) {
      out.push(c);
      continue;
    }
    inside.sort((x, y) => x.t - y.t);
    const stops = [{ p: String(c.n1), q: a, t: 0 }, ...inside, { p: String(c.n2), q: b, t: len }];
    // robinet : la masse est portée par le point du listing où elle est concentrée, s'il existe
    const lump = c.type === 'valve' ? inside.find((s) => lumps.has(s.p)) : null;
    if (lump) extra.push({ type: 'mass', node: lump.p, mass: +c.mass, label: c.label });
    for (let k = 0; k < stops.length - 1; k++) {
      const d = sub(stops[k + 1].q, stops[k].q);
      const piece = { ...c, id: undefined, n1: stops[k].p, n2: stops[k + 1].p, dx: d[0], dy: d[1], dz: d[2] };
      if (c.type === 'valve') piece.mass = lump ? 0 : (+c.mass * (stops[k + 1].t - stops[k].t)) / len;
      out.push(piece);
    }
  }
  // robinets : le logiciel de référence prend un tube de même rayon moyen et d'épaisseur multipliée
  // par le facteur ; son inertie de flexion n'est multipliée par le facteur qu'en paroi mince
  for (const c of out) {
    if (c.type !== 'valve') continue;
    const sec = model.sections.find((x) => x.id === c.section);
    const k = +c.stiffFactor || 10;
    const rm = (sec.od - sec.t) / 2;
    const inertia = (t) => (Math.PI / 64) * ((2 * rm + t) ** 4 - Math.max(0, 2 * rm - t) ** 4);
    c.stiffFactor = inertia(k * sec.t) / inertia(sec.t);
  }
  return { ...model, components: [...out, ...extra], settings: { ...model.settings, meshMaxLength: 1e7, bendDivisionAngle: 2, bodyLoads: 'lumped' } };
}

// ---------------------------------------------------------------------------------------
// Accès aux résultats de l'application
// ---------------------------------------------------------------------------------------

/** Résultats d'un calcul, avec de quoi retrouver une extrémité d'élément du listing. */
class Run {
  constructor(model, L, map) {
    this.model = normalizeModel(model);
    this.r = runAnalysis(this.model);
    this.mesh = this.r.mesh;
    this.L = L;
    this.map = map;
    this.cases = Object.fromEntries(this.r.cases.map((c) => [c.id, c]));
    if (this.r.nonlinear) {
      // état de service réel (poids + dilatation au module à chaud) et étendue 101 − 100 du jeu de
      // données. Le cas de dilatation de l'application est l'état de service moins le poids seul
      // calculé au même module : sa somme avec le cas de poids à froid n'est pas l'état de service.
      const service = serviceState(this.model, this.r);
      this.cases['W+T1'] = service;
      const d = (k) => service[k].map((v, i) => v - this.cases.W[k][i]);
      this.cases['Δ'] = { u: d('u'), elemForces: d('elemForces'), supportLoads: d('supportLoads') };
    }
    this.rows = new Map();
    for (const x of this.r.check.rows) if (!x.configuration) this.rows.set(`${x.ie}:${x.end}:${x.eq}`, x);
  }
  node(p) {
    return this.mesh.nodeIndex.get(this.map[p] ?? p);
  }
  /** Extrémité de l'élément (a → b) du listing située au point p : { ie, end } ou null. */
  end(a, b, p) {
    const i = this.node(p);
    if (i == null) return null;
    const q = p === a ? b : a;
    const v = sub(this.L.points[q], this.L.points[p]);
    let best = null;
    for (const e of this.mesh.nodeElems[i]) {
      const j = e.n1 === i ? e.n2 : e.n1;
      const w = sub([this.mesh.nodes[j].x, this.mesh.nodes[j].y, this.mesh.nodes[j].z], [this.mesh.nodes[i].x, this.mesh.nodes[i].y, this.mesh.nodes[i].z]);
      const c = dot(v, w) / (norm(v) * norm(w));
      if (!best || c > best.c) best = { c, ie: e.index, end: e.n1 === i ? 0 : 1 };
    }
    return best && best.c > 0.5 ? best : null;
  }
  /** Moment résultant (N·m) à une extrémité, pour un état ou une somme d'états. */
  moment(states, at) {
    const o = at.ie * 12 + (at.end ? 9 : 3);
    return Math.hypot(...[0, 1, 2].map((k) => states.reduce((s, st) => s + st.elemForces[o + k], 0))) / 1e3;
  }
  row(at, eq) {
    return this.rows.get(`${at.ie}:${at.end}:${eq}`);
  }
  support(label) {
    return this.mesh.supports.findIndex((s) => s.label === label);
  }
}

/** État de service du solveur non linéaire : poids + dilatation, calculé comme le fait l'application. */
export function serviceState(model, r) {
  const { mesh, sys } = r;
  const wc = model.loadCases.find((c) => c.type === 'weight' && c.enabled !== false);
  const tc = model.loadCases.find((c) => c.type === 'thermal' && c.enabled !== false);
  const { contacts, baseSprings } = buildContacts(mesh);
  const wl = weightLoads(sys, wc);
  const add = (a, b) => a.map((fa, i) => (fa && b[i] ? fa.map((v, k) => v + b[i][k]) : fa ?? b[i]));
  const solve = (m, loads, name, guess) => {
    const st = solveContactState({ mesh: m, shear: model.settings.shear !== false, loads, contacts, baseSprings, guess, name });
    applyPreload(st.supportLoads, mesh);
    return st;
  };
  const cold = solve(mesh, wl, 'W');
  const mh = model.settings.thermalModulus !== 'cold' ? hotMesh(mesh) : mesh;
  const tl = thermalLoads(mh, model, tc);
  return solve(mh, { F: wl.F, elemEq: add(wl.elemEq, tl.elemEq), imposed: tl.imposed }, 'W+T1', cold.zones);
}

// ---------------------------------------------------------------------------------------
// Comparaison
// ---------------------------------------------------------------------------------------

/**
 * Définition d'un cas du listing : états de l'application dont la somme lui correspond, et ce
 * que ses rapports contiennent.
 * @typedef {{ id: string, run: string, states: string[], unsigned?: boolean, title: string,
 *             stress?: (ctx) => number|null, report?: string, momentOnly?: boolean }} CaseDef
 */

/** Lignes de comparaison d'un jeu de données : { group, kind, label, unit, ref, app, conc }. */
export function compare({ L, runs, cases, supports, contacts, frequencies }) {
  const out = [];
  const both = (f) => ({ app: f(runs.app), conc: f(runs.conc) });
  const push = (group, kind, label, unit, ref, f, extra = {}) => {
    const v = both(f);
    if (v.app == null && v.conc == null) return;
    out.push({ group, kind, label, unit, ref, ...v, ...extra });
  };
  for (const cd of cases) {
    const C = L.cases[cd.id];
    const group = `Cas ${cd.id} — ${cd.title}`;
    const states = (set) => cd.states.map((s) => set[cd.run].cases[s]);
    const val = (v) => (cd.unsigned ? Math.abs(v) : v);
    // déplacements de tous les points
    for (const [p, d] of Object.entries(cd.stressOnly ? {} : C.disp ?? {})) {
      for (let k = 0; k < 3; k++) {
        push(group, 'déplacement', `point ${p} D${'XYZ'[k]}`, 'mm', d[k], (set) => {
          const i = set[cd.run].node(p);
          return i == null ? null : val(states(set).reduce((s, st) => s + st.u[i * 6 + k], 0));
        });
      }
    }
    // action des supports sur la tuyauterie
    (cd.stressOnly ? [] : C.supports ?? []).forEach((row, n) => {
      const label = supports[n];
      for (let k = 0; k < (row.M ? 6 : 3); k++) {
        const ref = k < 3 ? row.F[k] : row.M[k - 3];
        push(group, 'support', `${label} ${k < 3 ? 'F' : 'M'}${'XYZ'[k % 3]}`, k < 3 ? 'N' : 'N·m', ref, (set) => {
          const i = set[cd.run].support(label);
          const v = states(set).reduce((s, st) => s + st.supportLoads[i * 6 + k], 0) / (k < 3 ? 1 : 1e3);
          return cd.unsigned ? Math.abs(v) : -v;
        });
      }
    });
    // supports non linéaires : zone, effort, frottement
    if (C.nonlinear) {
      const name = cd.states[0] === 'W+T1' ? 'W+T1' : 'W';
      C.nonlinear.forEach((row, n) => {
        const label = contacts[n];
        const find = (set) => {
          const R = set[cd.run].r;
          const st = R.nonlinear.states.find((s) => s.name === name);
          const k = R.nonlinear.contacts.findIndex((c) => R.mesh.supports[c.support].label === label);
          return { c: st.contacts[k], f: st.friction.find((x) => R.mesh.supports[x.support].label === label) };
        };
        // zones : 1 en deçà de d1 (contact côté −), 2 et 3 dans le jeu, 4 au-delà de d2 (contact côté +)
        const zone = (c, row0) => (Math.abs(c.force) < 1e-6 ? (row0.zone === 1 || row0.zone === 4 ? (c.d > 0 ? 4 : 1) : row0.zone) : c.force < 0 ? 1 : 4);
        const active = row.k > 0;
        push(group, 'contact', `${label} actif (1) ou non (0)`, '', active ? 1 : 0, (set) => (Math.abs(find(set).c.force) > 1e-6 ? 1 : 0), { exact: true });
        if (active) push(group, 'contact', `${label} zone`, '', row.zone, (set) => zone(find(set).c, row), { exact: true });
        push(group, 'contact', `${label} effort`, 'N', row.force, (set) => find(set).c.force);
        if (row.friction && row.mu > 0) {
          const sliding = row.muCalc != null && row.muCalc > 0.999 * row.mu;
          // la force de frottement du listing est celle de la tuyauterie sur le support
          push(group, 'frottement', `${label} résultante`, 'N', row.frictionRes, (set) => find(set).f?.force ?? 0, { indicatif: !sliding && row.frictionRes > 0 });
          if (sliding) for (let k = 0; k < 3; k++) push(group, 'frottement', `${label} F${'XYZ'[k]}`, 'N', row.friction[k], (set) => { const f = find(set).f; return f.force * f.dir[k]; });
        }
      });
    }
    // moments et contraintes à chaque extrémité d'élément
    const rep = C.reports?.[cd.report];
    if (rep) {
      for (const e of rep) {
        for (const [p, values] of [[e.a, e.A], [e.b, e.B]]) {
          const where = `${e.type.toLowerCase()} ${e.a}–${e.b}, point ${p}`;
          const at = (set) => set[cd.run].end(e.a, e.b, p);
          const ctx = (set) => ({ run: set[cd.run], at: at(set), states: states(set), set });
          const mref = cd.moment?.(values);
          if (mref != null) push(group, 'moment', where, 'N·m', mref, (set) => (at(set) ? cd.momentOf(ctx(set)) : null));
          const sref = cd.stressRef?.(values);
          if (sref != null) push(group, 'contrainte', where, 'MPa', sref, (set) => (at(set) ? cd.stress(ctx(set)) : null));
        }
      }
    }
  }
  if (frequencies) {
    L.frequencies.forEach((f, k) => push('Fréquences propres', 'fréquence', `mode ${k + 1}`, 'Hz', f, (set) => set[frequencies].r.modal.modes[k]?.freq ?? null));
  }
  return out;
}

/** Écart admis entre le listing (valeurs arrondies) et le calcul « même discrétisation ». */
export function tolerance(row, rel = 0.003) {
  const a = Math.abs(row.ref);
  if (row.exact) return 0;
  if (row.unit === 'mm') return 0.003 + rel * a;
  if (row.unit === 'Hz') return 0.02 + rel * a;
  if (row.unit === 'MPa') return 0.03 + rel * a;
  return 4 + rel * a; // N, N·m
}

/** Synthèse par cas et par nature de grandeur : nombre de valeurs, plus grand écart. */
export function summary(rows) {
  const out = new Map();
  for (const r of rows) {
    if (r.indicatif) continue;
    const key = `${r.group}|${r.kind}`;
    const s = out.get(key) ?? { group: r.group, kind: r.kind, unit: r.unit, n: 0, nApp: 0, max: 0, app: { abs: 0, rel: 0, where: '' }, conc: { abs: 0, rel: 0, where: '' } };
    s.n++;
    s.max = Math.max(s.max, Math.abs(r.ref));
    for (const k of ['app', 'conc']) {
      if (r[k] == null) continue;
      if (k === 'app') s.nApp++;
      const d = Math.abs(r[k] - r.ref);
      if (d > s[k].abs) Object.assign(s[k], { abs: d, where: r.label });
    }
    out.set(key, s);
  }
  // écart relatif : rapporté à la plus grande valeur du groupe (les petites valeurs n'ont pas de sens en relatif)
  for (const s of out.values()) for (const k of ['app', 'conc']) s[k].rel = s.max > 0 ? s[k].abs / s.max : 0;
  return [...out.values()];
}

// ---------------------------------------------------------------------------------------
// Cas « NL-COLLECTEUR »
// ---------------------------------------------------------------------------------------

const res = (v) => Math.hypot(v[3], v[4], v[5]);
/** Définitions communes des cas statiques, sismique et combinés. */
export function caseDefs({ seismic }) {
  return {
    weight: (id, run, title) => ({ id, run, title, states: ['W'], report: 'R-3b.1', moment: res, momentOf: (c) => c.run.moment(c.states, c.at), stressRef: (v) => v[9] ?? null, stress: (c) => c.run.row(c.at, '6')?.stress ?? null }),
    thermal: (id, run, title) => ({ id, run, title, states: ['T1'], report: 'R-3a.1', moment: res, momentOf: (c) => c.run.moment(c.states, c.at), stressRef: (v) => v[7] ?? null, stress: (c) => c.run.row(c.at, '7')?.stress ?? null }),
    service: (id, run, title) => ({ id, run, title, states: ['W+T1'], report: 'R-3b.1', moment: res, momentOf: (c) => c.run.moment(c.states, c.at) }),
    seismic: (id, run, title) => ({
      id, run, title, states: [seismic], unsigned: true, report: 'R-3b.1', moment: res,
      momentOf: (c) => Math.hypot(...[0, 1, 2].map((k) => c.states[0].elemForces[c.at.ie * 12 + (c.at.end ? 9 : 3) + k])) / 1e3,
    }),
    // étendue du jeu de données : état 101 moins état 100, sans le facteur E_froid/E_chaud
    range: (id, run, title) => ({
      id, run, title, states: ['Δ'], report: 'R-3g.1', moment: (v) => Math.hypot(v[0], v[1], v[2]), momentOf: (c) => c.run.moment(c.states, c.at),
      stressRef: (v) => v[4] ?? null, stress: (c) => { const x = c.run.row(c.at, '7'); return x ? (x.detail.i * c.run.moment(c.states, c.at) * 1e3) / x.detail.Z : null; },
    }),
    sustainedPlusRange: (id, run, title) => ({
      id, run, title, states: ['Δ'], report: 'R-3.2a', stressOnly: true, stressRef: (v) => v[6] ?? null,
      stress: (c) => { const a = c.run.row(c.at, '6'), b = c.run.row(c.at, '7'); return a && b ? a.stress + (b.detail.i * c.run.moment(c.states, c.at) * 1e3) / b.detail.Z : null; },
    }),
    occasional: (id, run, title, eq) => ({ id, run, title, states: ['W', seismic], report: 'R-3.2a', stressOnly: true, stressRef: (v) => v[6] ?? null, stress: (c) => c.run.row(c.at, eq)?.stress ?? null }),
  };
}

export const bilateral = (model) => {
  const m = structuredClone(model);
  m.settings.solver = 'linear';
  for (const c of m.components) {
    if (c.type !== 'support') continue;
    if (c.kind === 'rest') c.kind = 'clamp';
    c.gap = '';
    c.friction = '';
  }
  return m;
};

/** Les deux calculs (application, même discrétisation) d'un modèle, en non linéaire et en linéaire bilatéral. */
export function runsOf(build, L, map, variants) {
  const base = new Run(build(), L, map);
  const out = { app: {}, conc: {} };
  for (const [name, change] of Object.entries(variants)) {
    out.app[name] = name === 'nl' ? base : new Run(change(build()), L, map);
    out.conc[name] = new Run(change(refine(build(), L, map, base.mesh)), L, map);
  }
  return out;
}

export const HEADER_MAP = { 70: '70A', 71: '70B', 90: '90A', 91: '90B', 100: '100A', 101: '100B', 35: '35A', 36: '35B', 52: '52A', 53: '52B', 55: '55A', 56: '55B' };
export const HEADER_SUPPORTS = ['PF1', 'PF2', 'PF3', 'PF4', 'A1', 'V1', 'SN1', 'A2', 'G2', 'V2', 'SN3', 'G1', 'A3', 'C1', 'SN2'];
export const HEADER_CONTACTS = ['A1', 'A2', 'G2', 'G1', 'A3'];

/** Amortissement par défaut du cumul CQC du logiciel de référence (Code Case N-411-1), dans l'application. */
export const N411 = { dampingLaw: 'variable', dampLow: 5, fLow: 10, dampHigh: 2, fHigh: 20 };

export function compareHeader(name = 'nl-collecteur') {
  const L = listing(name);
  // variante « piquage » : la purge DN80 (té T3, point 80) en piquage de la figure C 3680.2
  const model = () => {
    const m = nonlinearHeader();
    if (name === 'nl-collecteur-piquage') m.components.find((c) => c.type === 'tee' && String(c.node) === '80').teeType = 'branch';
    // le jeu de données ne donne pas d'amortissement (champ BT de la carte SPEC) : le logiciel de
    // référence prend alors celui du Code Case N-411-1, 5 % jusqu'à 10 Hz, 2 % à partir de 20 Hz
    Object.assign(m.loadCases.find((c) => c.type === 'seismic'), N411);
    return m;
  };
  const runs = runsOf(model, L, HEADER_MAP, { nl: (m) => m, lin: bilateral });
  const D = caseDefs({ seismic: 'S1-C' });
  const cases = [
    D.weight('1', 'lin', 'poids, supports bilatéraux'),
    D.thermal('2', 'lin', 'dilatation, supports bilatéraux'),
    D.weight('100', 'nl', 'poids seul à froid, non linéaire'),
    D.service('101', 'nl', 'poids + dilatation à 300 °C, non linéaire'),
    D.seismic('70', 'nl', 'séisme spectral'),
    D.range('200', 'nl', 'étendue 101 − 100'),
    D.sustainedPlusRange('400', 'nl', 'éq. (8), poids + pression + étendue'),
    D.occasional('500', 'lin', 'éq. (10) niveau C, poids du cas 1', '10C'),
    D.occasional('510', 'nl', 'éq. (10) niveau C, poids du cas 100', '10C'),
  ];
  return { L, runs, rows: compare({ L, runs, cases, supports: HEADER_SUPPORTS, contacts: HEADER_CONTACTS, frequencies: 'nl' }) };
}

// ---------------------------------------------------------------------------------------
// Cas « NL-JEUX-SEISME »
// ---------------------------------------------------------------------------------------

const GAPS_MAP = { 20: '20A', 21: '20B', 40: '40A', 41: '40B' };
const GAPS_SUPPORTS = ['PF1', 'PF2', 'B1', 'B2', 'B3', 'B4'];
const GAPS_CONTACTS = ['B1', 'B2', 'B3', 'B4'];

export function compareGaps() {
  const L = listing('nl-jeux-seisme');
  const twin = () => JSON.parse(fs.readFileSync(`${HERE}nl-jeux-seisme.json`, 'utf8'));
  // le modal et le séisme du jeu de données sont calculés au module à 300 °C (carte FREQ RF=2)
  const hot = (m) => {
    for (const mat of m.materials) for (const row of mat.table) row.E = E_HOT;
    return m;
  };
  const runs = runsOf(twin, L, GAPS_MAP, { nl: (m) => m, lin: bilateral, hot });
  // équation (10) : poids non linéaire à froid + séisme au module à chaud
  for (const set of [runs.app, runs.conc]) {
    set.mix = Object.create(set.nl);
    set.mix.cases = { ...set.nl.cases, ...Object.fromEntries(Object.entries(set.hot.cases).filter(([k]) => k.startsWith('S'))) };
    set.mix.rows = new Map(set.nl.rows);
    for (const [k, x] of set.nl.rows) {
      if (!/^\d+:\d:10[BCD]$/.test(k)) continue;
      const h = set.hot.rows.get(k);
      set.mix.rows.set(k, { ...x, stress: x.stress + (x.detail.i75 * (h.detail.MB - x.detail.MB)) / x.detail.Z });
    }
  }
  const level = (k) => Object.keys(runs.app.hot.cases).find((id) => id.startsWith('S') && id.endsWith(k));
  const D = caseDefs({ seismic: level('B') });
  const cases = [
    D.weight('1', 'lin', 'poids, supports bilatéraux'),
    D.thermal('2', 'lin', 'dilatation, supports bilatéraux'),
    D.weight('100', 'nl', 'poids seul à froid, non linéaire'),
    D.service('101', 'nl', 'poids + dilatation à 300 °C, non linéaire'),
    D.seismic('30', 'hot', 'séisme spectral, module à 300 °C'),
    D.range('200', 'nl', 'étendue 101 − 100'),
    D.sustainedPlusRange('400', 'nl', 'éq. (8), poids + pression + étendue'),
    D.occasional('410', 'mix', 'éq. (10) niveau B', '10B'),
    D.occasional('411', 'mix', 'éq. (10) niveau C', '10C'),
    D.occasional('412', 'mix', 'éq. (10) niveau D', '10D'),
  ];
  return { L, runs, rows: compare({ L, runs, cases, supports: GAPS_SUPPORTS, contacts: GAPS_CONTACTS, frequencies: 'hot' }) };
}

// ---------------------------------------------------------------------------------------
// Cas « NL-ESSAIS » (deux passages : collecteur, puis ligne des réductions)
// ---------------------------------------------------------------------------------------

/**
 * Séisme seul d'un listing dont les cas sismiques ne sont imprimés que combinés au poids :
 * les combinaisons CSTR ME=3 sont la somme des valeurs absolues du poids (cas `weight`) et du
 * séisme, d'où le séisme = |combinaison| − |poids|, composante par composante.
 */
function seismicFromCombination(L, pairs, weight = '1') {
  const W = L.cases[weight];
  const minus = (a, b) => a?.map((v, k) => Math.abs(v) - Math.abs(b[k]));
  for (const [ca, cs] of pairs) {
    const C = L.cases[cs];
    L.cases[ca] = {
      supports: C.supports.map((row, n) => ({ ...row, F: minus(row.F, W.supports[n].F), M: minus(row.M, W.supports[n].M) })),
      disp: Object.fromEntries(Object.entries(C.disp).map(([p, d]) => [p, minus(d, W.disp[p])])),
    };
  }
  return L;
}

/**
 * Le logiciel de référence calcule les modes jusqu'au premier au-delà de la fréquence `FR` de la
 * carte FREQ et le garde dans le cumul (113,2 Hz et 115,2 Hz pour FR=100). L'application est
 * rejouée avec une coupure juste au-dessus du dernier mode du listing. Sauf pour la méthode de
 * Gupta : l'application déduit f₂ de sa coupure, et le jeu de données donne f₂ calculé avec
 * 100 Hz ; au-delà de f₂, un mode est de toute façon entièrement rigide.
 */
const cutoffOf = (L, seism) => (SEISMS[seism].gupta ? 100 : Math.ceil(Math.max(...L.frequencies)) + 1);

/** Poids réparti en statique (TITL BL=3) : le réglage par défaut de l'application. */
const uniform = (m) => ({ ...m, settings: { ...m.settings, bodyLoads: undefined } });

const ESSAIS_SEISMS = [['70', '500', 0], ['71', '520', 1], ['72', '530', 2]];
const LINE_MAP = { 230: '230A', 231: '230B' };
const LINE_SUPPORTS = ['PF5', 'PF6', 'B1', 'B2', 'B3', 'B4'];

export function compareEssais() {
  const D = caseDefs({ seismic: 'S1-C' });
  const titles = { 70: 'séisme, CQC amortissement N-411-1', 71: 'séisme, CQC 5 %', 72: 'séisme, CQC 5 % Gupta' };
  // passage 1 : collecteur, cartes d'analyse du jeu de données (BL=3, FREQ RF=2, RCAS 70 à 72)
  const L1 = seismicFromCombination(listing('nl-essais-collecteur'), ESSAIS_SEISMS);
  const header = (seism) => () => {
    const m = nonlinearHeader();
    m.settings.modalModulus = 'hot';
    Object.assign(m.loadCases.find((c) => c.type === 'seismic'), SEISMS[seism].set, { cutoff: cutoffOf(L1, seism) });
    return m;
  };
  const rows1 = [];
  for (const [ca, cs, k] of ESSAIS_SEISMS) {
    const R = runsOf(header(k), L1, HEADER_MAP, k === 1
      ? { nlU: uniform, lin: bilateral, linU: (m) => uniform(bilateral(m)) }
      : { lin: bilateral });
    const statics = k === 1 ? [
      D.weight('1', 'linU', 'poids, supports bilatéraux'), D.thermal('2', 'linU', 'dilatation, supports bilatéraux'),
      D.weight('100', 'nlU', 'poids seul à froid, non linéaire'), D.service('101', 'nlU', 'poids + dilatation à 300 °C, non linéaire'),
    ] : [];
    rows1.push(...compare({ L: L1, runs: R, supports: HEADER_SUPPORTS, contacts: k === 1 ? HEADER_CONTACTS : [], frequencies: k === 1 ? 'lin' : undefined, cases: [
      ...statics, D.seismic(ca, 'lin', titles[ca]), D.occasional(cs, 'lin', `éq. (10) niveau C, ${titles[ca]}`, '10C'),
    ] }));
  }
  // passage 2 : ligne des réductions seule
  const L2 = seismicFromCombination(listing('nl-essais-reductions'), ESSAIS_SEISMS);
  const nodes = new Set(['200', ...REDUCERS.flatMap((r) => [r.n1, r.n2]), '230', '270']);
  const line = (seism) => () => {
    const m = essaisModel(SEISMS[seism]);
    m.components = m.components.filter((c) => nodes.has(String(c.n1 ?? c.node)) || nodes.has(String(c.n2)));
    m.nodeCoords = [{ node: '200', x: 0, y: -6000, z: 0 }];
    m.loadCases.find((c) => c.type === 'seismic').cutoff = cutoffOf(L2, seism);
    return m;
  };
  const rows2 = [];
  let lineRuns = null;
  for (const [ca, cs, k] of ESSAIS_SEISMS) {
    const R = runsOf(line(k), L2, LINE_MAP, k === 1 ? { lin: bilateral, linU: (m) => uniform(bilateral(m)) } : { lin: bilateral });
    if (k === 1) lineRuns = R;
    const statics = k === 1 ? [D.weight('1', 'linU', 'poids'), D.thermal('2', 'linU', 'dilatation')] : [];
    rows2.push(...compare({ L: L2, runs: R, supports: LINE_SUPPORTS, contacts: [], frequencies: k === 1 ? 'lin' : undefined, cases: [
      ...statics, D.seismic(ca, 'lin', titles[ca]), D.occasional(cs, 'lin', `éq. (10) niveau C, ${titles[ca]}`, '10C'),
    ] }));
  }
  return { L1, rows1, L2, rows2, reducers: reducerIndices(L2, lineRuns.app.linU) };
}

/**
 * Indices de contrainte i (éq. 7, cas de dilatation) aux deux extrémités de chaque réduction et
 * sur les tubes voisins : listing (rapport R-3a.1) et application.
 */
function reducerIndices(L, run) {
  const rep = L.cases['2'].reports['R-3a.1'];
  const appI = (a, b, p) => {
    const at = run.end(a, b, p);
    return at ? run.row(at, '7')?.detail.i ?? null : null;
  };
  return REDUCERS.map((r) => {
    const red = rep.find((e) => e.type === 'REDUCER' && e.a === r.n1);
    const before = rep.find((e) => e.b === r.n1 && e.type !== 'REDUCER');
    const after = rep.find((e) => e.a === r.n2 && e.type !== 'REDUCER');
    return {
      ...r,
      ref: { before: before.B[6], start: red.A[6], end: red.B[6], after: after.A[6] },
      app: { before: appI(before.a, r.n1, r.n1), start: appI(r.n1, r.n2, r.n1), end: appI(r.n1, r.n2, r.n2), after: appI(r.n2, after.b, r.n2) },
    };
  });
}

// ---------------------------------------------------------------------------------------
// Fiches
// ---------------------------------------------------------------------------------------

const n = (v, d) => {
  if (v == null) return '–';
  const s = v.toFixed(d);
  return /^-0\.?0*$/.test(s) ? s.slice(1) : s;
};
const digits = (unit) => (unit === 'mm' ? 3 : unit === 'Hz' || unit === 'MPa' ? 2 : 0);

function summaryTable(rows) {
  const out = ['| Cas | Grandeur | Valeurs | Plus grande valeur | Écart max, application | | Écart max, même discrétisation | |', '|---|---|---:|---:|---:|---:|---:|---:|'];
  for (const s of summary(rows)) {
    if (!s.unit) continue;
    const d = digits(s.unit);
    const cell = (k) => `${n(s[k].abs, d)} ${s.unit} | ${n(s[k].rel * 100, 2)} %`;
    out.push(`| ${s.group} | ${s.kind} | ${s.n} | ${n(s.max, d)} ${s.unit} | ${cell('app')} | ${cell('conc')} |`);
  }
  return out;
}

function detailTable(rows, filter) {
  const out = ['| Grandeur | Unité | Référence | Application | Même discrétisation |', '|---|---|---:|---:|---:|'];
  for (const r of rows.filter(filter)) {
    const d = r.unit ? digits(r.unit) : 0;
    out.push(`| ${r.label}${r.indicatif ? ' *' : ''} | ${r.unit} | ${n(r.ref, d)} | ${n(r.app, d)} | ${n(r.conc, d)} |`);
  }
  return out;
}

const INTRO = [
  '- **Référence** : valeur du listing, relevée par `lire-listing.mjs` (fichiers `listings/*.json`).',
  '- **Application** : calcul normal de l’application, poids réparti le long des éléments.',
  '- **Même discrétisation** : même modèle, recoupé aux points de masse du listing, poids et masses concentrés en ces points (un coude compté pour moitié à chaque extrémité), coudes maillés à 2°. C’est le réglage par défaut du logiciel de référence (`LOAD MODEL : LUMPED BODY LOADS` dans son rapport P-1).',
  '- Efforts : action du support sur la tuyauterie, repère global. Séisme : valeurs maximales sans signe.',
  '- L’écart relatif d’un groupe est rapporté à sa plus grande valeur : rapporter une différence de 2 N à une réaction de 5 N n’aurait pas de sens.',
];

function sheet(title, deck, { L, rows }, { notes, groups }) {
  const out = [`# ${title}`, '', `Fiche produite par \`comparaison-listings.mjs\` à partir du listing du jeu de données \`${deck}\` (${Object.keys(L.points).length} points, ${L.elements.length} éléments, ${rows.length} valeurs comparées).`, '', ...INTRO, '', '## 1. Ce que montre la comparaison', '', ...notes, '', '## 2. Synthèse par cas', '', ...summaryTable(rows), ''];
  let k = 3;
  for (const [heading, filter, text] of groups) {
    out.push(`## ${k++}. ${heading}`, '');
    if (text) out.push(text, '');
    out.push(...detailTable(rows, filter), '');
  }
  return out.join('\n');
}

/** Indices et modules relevés au point 80 du listing : [0,75 i, i] du collecteur et de la dérivation. */
export function teeIndices(L, point = '80') {
  const tee = L.tees.find((t) => t.point === point);
  const at = (rep, branch) => {
    const e = L.cases[rep === 'R-3b.1' ? 1 : 2].reports[rep].find((x) => (branch ? x.a === point && x.b === tee.branch : x.b === point && x.a === tee.run[0]));
    return (branch ? e.A : e.B)[6];
  };
  return { type: tee.type, zRun: tee.zRun, zBranch: tee.zBranch, run: { i75: at('R-3b.1', false), i: at('R-3a.1', false) }, branch: { i75: at('R-3b.1', true), i: at('R-3a.1', true) } };
}

const sup = (id) => (r) => r.group.startsWith(`Cas ${id} `) && r.kind === 'support';
const nl = (id) => (r) => r.group.startsWith(`Cas ${id} `) && (r.kind === 'contact' || r.kind === 'frottement');
const tees = (id, points) => (r) => r.group.startsWith(`Cas ${id} `) && r.kind === 'contrainte' && new RegExp(`^tangent \\S*\\b(${points})\\b\\S*, point (${points})$`).test(r.label);

function headerSheet() {
  const H = compareHeader();
  const T3 = teeIndices(H.L), TP = teeIndices(listing('nl-collecteur-piquage'));
  const f = (v, d = 3) => v.toFixed(d).replace('.', ',');
  const notes = [
    '1. **États de contact identiques.** À froid, A1, A2 et A3 portent, G1 et G2 sont ouverts ; en service, A3 décolle, G2 se ferme du côté − (jeu de 3 mm) et G1 du côté + (jeu de 10 mm). Les efforts concordent à 0,1 % près dans le calcul normal et à l’arrondi du listing dans la même discrétisation.',
    '2. **Frottement.** Les quatre supports en contact glissent en service : mêmes forces (μ·R à 4 N près sur 3 263 N), mêmes directions. Même les forces d’adhérence à froid, pourtant sensibles à la raideur d’adhérence, sont retrouvées (17, 133 et 86 N).',
    '3. **Supports à ressort.** Le support variable V2 descend de 11,8 mm et passe de 5 832 à 7 008 N (7 009 N dans l’application) ; le support constant C1 garde ses 1 180 N. Dans un cas non linéaire de poids, précharge et raideur agissent donc comme dans l’application.',
    '4. **Dispositifs auto-bloquants.** Sans effort dans les cas 1, 2, 100 et 101, chargés dans le cas sismique.',
    `5. **Dérivations.** Mêmes indices et mêmes modules : 0,75 i = 1,382 (té forgé), 1,911 (piquage renforcé) et ${f(T3.run.i75)} (piquage non renforcé), appliqués aux trois branches ; module de la dérivation réduite Z = π·r′ₘ²·tₛ. Les contraintes des éq. (6), (7), (8) et (10) aux trois dérivations suivent.`,
    '6. **Poids concentré.** Avec `MP=400` (points de masse tous les 0,35 à 0,5 m), l’écart du calcul normal sur le poids tombe à 0,2 à 0,6 %, contre 2 % avec `MP=100` sur le cas « NL-APPUI-JEU ». Dans la même discrétisation il disparaît (0,05 %). L’option `BL=3` de la carte `TITL` du logiciel de référence répartit le poids en statique, comme l’application, mais ne compte alors la dérivation d’un té qu’à partir de la paroi du collecteur (cas « NL-ESSAIS », [comparaison-essais.md](comparaison-essais.md)).',
    '7. **Étendue.** Le cas 200 (étendue entre les deux états non linéaires) n’est pas ramené au module à froid, comme constaté sur le cas « NL-APPUI-JEU » : ses contraintes sont retrouvées sans le facteur E_froid/E_chaud. Le cas de dilatation linéaire (cas 2) le porte, avec un module à froid pris à 21,1 °C (202 931 MPa) : 0,03 % de moins que dans l’application.',
    '8. **Robinets.** Le logiciel de référence modélise un robinet par un tube de même rayon moyen et d’épaisseur multipliée par le facteur `TH` ; son inertie de flexion est alors multipliée par 11,9 (DN150) ou 14,3 (DN80) pour `TH=10`, et non par 10 comme la « rigidité × tube » de l’application. C’est l’origine des 0,1 à 0,2 % d’écart du cas de dilatation dans le calcul normal ; la même discrétisation reprend ces facteurs. Il concentre aussi la masse du robinet en son milieu, quand l’application la répartit sur sa longueur : d’où l’écart de 2,7 % sur le mode 28 du calcul normal.',
    '9. **Analyse modale.** 36 modes des deux côtés. Dans la même discrétisation, les 36 fréquences concordent à 0,06 Hz près.',
    '10. **Séisme : amortissement par défaut du logiciel.** Le jeu de données ne donne pas d’amortissement (champ `BT` de la carte `SPEC`) : le logiciel de référence prend alors celui du Code Case N-411-1, 5 % jusqu’à 10 Hz, 2 % à partir de 20 Hz, variation linéaire entre les deux. L’application est rejouée avec cette loi (réglage « amortissement variable » du cas sismique ; l’exemple livré garde 5 % constant). Le cumul CQC et la correction de masse manquante concordent alors à 0,04 % dans la même discrétisation, éq. (10) comprise. Avec 5 % constant, l’écart atteignait 1,5 % sur les réactions (3,6 % sur la réaction axiale de PF1).',
    `11. **Variante « piquage » (figure C 3680.2).** Le jeu de données \`nl-collecteur-piquage.fre\` (\`TE=0\` au point 80) donne exactement les mêmes déplacements, efforts et moments ; seules changent les contraintes au point 80. Indices retenus par le logiciel de référence : i = ${f(TP.run.i, 1)} pour le collecteur (0,75 i = ${f(TP.run.i75)}) et i = ${f(TP.branch.i)} pour la dérivation (0,75 i = ${f(TP.branch.i75)}), module de la dérivation ${f(TP.zBranch / 1e3, 0)} × 10³ mm³ = π·r′ₘ²·T′_b. Ce sont les valeurs de la figure, calculées d’avance dans la fiche des valeurs attendues (1,5 et 3,266). Le type « Piquage » de l’application les retrouve : le jeu de données y est rejoué en entier, sans écart hors tolérance.`,
  ];
  return sheet('Cas « NL-COLLECTEUR » — comparaison avec le logiciel de référence', 'nl-collecteur.fre', H, {
    notes,
    groups: [
      ['Supports non linéaires, cas 100 (poids seul à froid)', nl(100), 'Effort : celui de la tuyauterie sur le support, suivant la direction du support. Les grandeurs marquées * sont des forces d’adhérence.'],
      ['Supports non linéaires, cas 101 (poids + dilatation)', nl(101), 'Zone 1 : contact du côté −, zone 4 : contact du côté +. Frottement : force de la tuyauterie sur le support.'],
      ['Action des supports, cas 100', sup(100)],
      ['Action des supports, cas 101', sup(101)],
      ['Efforts sismiques dans les supports, cas 70', sup(70)],
      ['Contraintes aux dérivations, cas 100 : éq. (6)', tees(100, '30|50|80'), 'Points 30 (té forgé), 50 (piquage renforcé), 80 (piquage non renforcé) ; les deux premières lignes de chaque point sont le collecteur, la troisième la dérivation.'],
      ['Contraintes aux dérivations, cas 200 : éq. (7) sans E_froid/E_chaud', tees(200, '30|50|80')],
      ['Contraintes aux dérivations, cas 510 : éq. (10) niveau C', tees(510, '30|50|80')],
      ['Fréquences propres', (r) => r.kind === 'fréquence'],
    ],
  });
}

function gapsSheet() {
  const G = compareGaps();
  const notes = [
    '1. **Essai 1 — jeux différents de chaque côté.** La convention des côtés est confirmée : le côté − (`D1`) et le côté + (`D2`) d’une carte `NRST` suivent le sens de sa direction, comme la saisie « − / + » de l’application. À froid seul B1 porte ; en service B1 est bridé à +2 mm (zone 4), B2 bute à +4 mm, B3, placé 3 mm sous le tube, est atteint (zone 1), B4 bute à +8 mm et non à 2 mm. Efforts à 0,5 % près dans le calcul normal, à 1 N près dans la même discrétisation.',
    '2. **Essai 2 — séisme sur le modèle à supports non linéaires.** En dynamique, les quatre supports agissent dans les deux sens et sans jeu, quel que soit leur état en statique : déplacements, réactions et moments sismiques concordent à 0,4 % près (0,1 % dans la même discrétisation), et l’éq. (10) aux niveaux B, C et D à 0,02 %. Le cumul du poids d’un cas non linéaire et du séisme (`CSTR ME=3`) fonctionne.',
    '3. **Essai 3 — module de l’analyse modale.** Avec `FREQ RF=2`, le modal et le séisme sont bien calculés au module à 300 °C : fréquences à 0,06 Hz près dans la même discrétisation. L’application calcule toujours le modal au module à froid ; la colonne « application » est obtenue ici en lui donnant 184 GPa à toute température (point 2 de QUESTIONS.md).',
    '4. **Poids concentré.** Ce jeu de données garde `MP=100` (un point de masse par mètre) : l’écart du calcul normal sur le poids atteint 2 à 3 %, comme sur le cas « NL-APPUI-JEU », et disparaît dans la même discrétisation.',
  ];
  return sheet('Cas « NL-JEUX-SEISME » — comparaison avec le logiciel de référence', 'nl-jeux-seisme.fre', G, {
    notes,
    groups: [
      ['Supports non linéaires, cas 100 (poids seul à froid)', nl(100), 'Effort : celui de la tuyauterie sur le support, suivant la direction du support.'],
      ['Supports non linéaires, cas 101 (poids + dilatation)', nl(101), 'Zone 1 : contact du côté −, zone 4 : contact du côté +.'],
      ['Action des supports, cas 100', sup(100)],
      ['Action des supports, cas 101', sup(101)],
      ['Efforts sismiques dans les supports, cas 30', sup(30)],
      ['Fréquences propres (module à 300 °C)', (r) => r.kind === 'fréquence'],
    ],
  });
}

/**
 * Poids des éléments de dérivation des tés dans le cas de poids du listing (rapport R-3b.1, somme
 * des efforts verticaux aux deux extrémités) et poids de la même longueur de tube : avec `BL=3`,
 * le logiciel de référence ne compte la dérivation qu'à partir de la paroi du collecteur.
 */
export function branchWeights(L, branches = [['30', '31', 'Z036'], ['50', '51', 'Z045'], ['80', '81', 'Z063']]) {
  const rep = L.cases['1'].reports['R-3b.1'];
  const len = (a, b) => Math.hypot(...[0, 1, 2].map((k) => L.points[b][k] - L.points[a][k]));
  const weight = (e) => -(e.A[2] + e.B[2]);
  return branches.map(([run, start, next]) => {
    const e = rep.find((x) => x.a === run && x.b === start);
    const n = rep.find((x) => x.a === start && x.b === next);
    const tee = L.tees.find((t) => t.point === run);
    const perMetre = weight(n) / len(start, next);
    return { point: run, length: len(run, start), runOd: tee.runOd, listing: weight(e), full: perMetre * len(run, start), outside: perMetre * (len(run, start) - tee.runOd / 2000) };
  });
}

function essaisSheet() {
  const E = compareEssais();
  const f = (v, d = 2) => n(v, d).replace('.', ',');
  const worst = (rows, re, k = 'conc', kind = 'support') => Math.max(...summary(rows).filter((s) => re.test(s.group) && (!kind || s.kind === kind)).map((s) => s[k].rel)) * 100;
  const B = branchWeights(E.L1);
  const total = B.reduce((a, b) => a + b.full - b.listing, 0);
  const freq = (L) => L.frequencies.at(-1);
  const notes = [
    `1. **Poids réparti (\`TITL BL=3\`).** Le logiciel de référence répartit bien le poids, mais ne compte la dérivation d’un té qu’à partir de la paroi du collecteur : sur les 0,3 m de l’élément de dérivation, il retire la moitié du diamètre extérieur du collecteur (109,6 mm). Points 30, 50 et 80 : ${B.map((b) => `${f(b.listing, 0)} N au lieu de ${f(b.full, 0)} N`).join(', ')}, soit ${f(total, 0)} N de moins sur 23 973 N. L’application compte toute la longueur, comme ce même logiciel en poids concentré (\`BL=0\`) et comme les deux matrices de masse (2 444,5 kg des deux côtés). L’écart reste local : ${f(worst(E.rows1, /^Cas 1 /, 'app'), 1)} % sur les réactions (A1 : 3 909 N contre 3 988 N), ${f(worst(E.rows1, /^Cas 1 /, 'app', 'moment'), 1)} % sur les moments du collecteur près du point 20. Les états qui contiennent le poids en héritent (cas 100, 101, éq. 10). Choix à faire : QUESTIONS § 13 ter.`,
    '2. **Réponses mode par mode (`TITL GC=1`).** Le listing imprime la réponse de chaque mode et des solutions rigides (cas 901 à 914 du second passage). Les séismes concordant à moins de 0,1 %, elles n’ont pas servi ; elles restent disponibles pour isoler un mode si un écart apparaît.',
    `3. **Modes au module à chaud (\`FREQ RF=2\`).** Les ${E.L1.frequencies.length} fréquences concordent à ${f(worst(E.rows1, /^Fréquences/, 'conc', 'fréquence'))} % près dans la même discrétisation avec l’option « à chaud » de l’application (QUESTIONS § 2). Dans le calcul normal, l’écart de 4 % porte sur le mode local du robinet DN80 (mode 32), déjà connu (masse du robinet concentrée en son milieu par le logiciel de référence).`,
    `4. **Même séisme, trois cumuls.** Dans la même discrétisation : amortissement par défaut (N-411-1) ${f(worst(E.rows1, /^Cas 70 /), 2)} %, 5 % constant ${f(worst(E.rows1, /^Cas 71 /), 2)} %, méthode de Gupta ${f(worst(E.rows1, /^Cas 72 /), 2)} % sur les réactions. C’est la première comparaison de la méthode de Gupta : la part rigide des modes et ses fréquences f₁ et f₂ sont celles du logiciel de référence. Les séismes ne sont imprimés que cumulés au poids (\`CSTR ME=3\`) : le séisme seul est obtenu en retranchant le poids du cas 1, composante par composante. Le cumul quadratique (cas 73) n’est pas comparé : ses résultats sont écrits dans le fichier \`.prr\`, absent des sorties transmises.`,
    `5. **Modes retenus au-delà de la coupure.** Avec \`FR=100\`, le logiciel de référence calcule les modes jusqu’au premier au-delà de 100 Hz (${f(freq(E.L1), 1)} Hz pour le collecteur, ${f(freq(E.L2), 1)} Hz pour la ligne des réductions) et le garde dans le cumul. L’application s’arrête à la coupure et compte le reste en masse manquante. Rejouée avec une coupure juste au-dessus du dernier mode, elle retrouve le listing ; à 100 Hz, l’écart atteignait 0,2 % sur le collecteur et 10 % sur la réaction axiale de l’ancrage PF6 de la ligne (388 N dans l’application contre 351 N). Pour la méthode de Gupta, la comparaison garde 100 Hz : l’application déduit f₂ de sa coupure, et le jeu de données donne f₂ calculé avec 100 Hz. Choix à faire : QUESTIONS § 1 bis.`,
    `6. **Réductions : efforts et moments.** Ligne seule (second passage) : réactions à ${f(worst(E.rows2, /^Cas 1 /), 2)} % en poids, ${f(worst(E.rows2, /^Cas 2 /), 2)} % en dilatation, ${f(Math.max(worst(E.rows2, /^Cas 7[012] /)), 1)} % au plus en séisme. L’écart restant vient de la modélisation du cône (six tronçons de section variable dans l’application). Le module de flexion pris à chaque extrémité est celui de la section qui s’y raccorde, des deux côtés.`,
    '7. **Réductions : indices de contrainte (RCC-M, figure C 3680.1).** Le tableau du § 4 les donne extrémité par extrémité. Quatre règles du logiciel de référence apparaissent :',
    '   - **angle non donné** (`AN` absent) : angle pris à 60°, d’où i = 2,0 sur le corps (R2, R3, R5). L’application déduit l’angle des diamètres et de la longueur (10,9° pour R2) et trouve i = 1,0 sur le corps ;',
    '   - **soudure d’extrémité** (`EW`) : déclarée pour l’extrémité de sortie seulement. À l’entrée, sans soudure déclarée (avertissement 377 du listing), le logiciel garde l’indice du corps (1,0 pour R1, 1,199 pour R4) et 1,0 sur le tube amont. L’application met une soudure aux deux extrémités ;',
    '   - **soudure brute** : 1,8 sans défaut d’alignement déclaré, même au-delà de 4,75 mm (R1, t = 7,11 mm) ; 1,0 avec un défaut déclaré ≤ 0,1·t (R2, `MM=0.5`). C’est la règle de la figure C 3680.1, appliquée seulement quand le défaut est donné ;',
    '   - **réduction excentrique** (R4) : même formule que la réduction concentrique, i = 1,199 sur le corps, comme l’application.',
    '   Ces différences expliquent tous les écarts de contrainte de la ligne (jusqu’à 82 % là où l’application met 1,8 et le logiciel 1,0). Choix à faire : QUESTIONS § 7 bis.',
  ];
  const red = ['| Réduction | Question | Tube amont | Entrée | Sortie | Tube aval |', '|---|---|---:|---:|---:|---:|'];
  const cell = (a, b) => (a === b ? f(a, 3) : `${f(a, 3)} / ${f(b, 3)}`);
  for (const r of E.reducers) red.push(`| ${r.id} (${r.n1}–${r.n2}) | ${r.q} | ${cell(r.ref.before, r.app.before)} | ${cell(r.ref.start, r.app.start)} | ${cell(r.ref.end, r.app.end)} | ${cell(r.ref.after, r.app.after)} |`);
  const out = [
    '# Cas « NL-ESSAIS » — comparaison avec le logiciel de référence', '',
    `Fiche produite par \`comparaison-listings.mjs\` à partir des deux listings du jeu de données \`nl-essais.fre\`, exécuté en deux passages : le collecteur (${Object.keys(E.L1.points).length} points, ${E.rows1.length} valeurs comparées), puis la ligne des réductions seule (${Object.keys(E.L2.points).length} points, ${E.rows2.length} valeurs). Les deux structures, sans lien entre elles dans le jeu de données, arrêtaient le logiciel en un seul passage.`, '',
    ...INTRO, '',
    '- Les deux calculs de l’application reprennent les cartes d’analyse du jeu de données : poids réparti, modes au module à chaud, amortissement N-411-1 pour le cas 70, méthode de Gupta pour le cas 72, coupure juste au-dessus du dernier mode du listing (point 5).', '',
    '## 1. Ce que montre la comparaison', '', ...notes, '',
    '## 2. Synthèse, collecteur', '', ...summaryTable(E.rows1), '',
    '## 3. Synthèse, ligne des réductions', '', ...summaryTable(E.rows2), '',
    '## 4. Indices de contrainte des réductions (éq. 7, cas de dilatation)', '',
    'Indice i aux deux extrémités de chaque réduction et sur les tubes qui s’y raccordent : logiciel de référence / application (une seule valeur quand elles sont égales).', '',
    ...red, '',
    '## 5. Poids des éléments de dérivation, cas 1', '',
    '| Té | Longueur | Ø collecteur | Listing | Toute la longueur | Hors du collecteur |', '|---|---:|---:|---:|---:|---:|',
    ...B.map((b) => `| ${b.point} | ${f(b.length * 1000, 0)} mm | ${f(b.runOd, 1)} mm | ${f(b.listing, 0)} N | ${f(b.full, 0)} N | ${f(b.outside, 0)} N |`), '',
    '## 6. Efforts sismiques dans les supports, collecteur', '',
    ...detailTable(E.rows1, (r) => /^Cas 7[012] /.test(r.group) && r.kind === 'support'), '',
    '## 7. Efforts sismiques dans les supports, ligne des réductions', '',
    ...detailTable(E.rows2, (r) => /^Cas 7[012] /.test(r.group) && r.kind === 'support'), '',
    '## 8. Fréquences propres (module à chaud), collecteur', '',
    ...detailTable(E.rows1, (r) => r.kind === 'fréquence'), '',
    '## 9. Fréquences propres (module à chaud), ligne des réductions', '',
    ...detailTable(E.rows2, (r) => r.kind === 'fréquence'), '',
  ];
  return out.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  fs.writeFileSync(`${HERE}comparaison-collecteur.md`, headerSheet());
  fs.writeFileSync(`${HERE}comparaison-jeux-seisme.md`, gapsSheet());
  fs.writeFileSync(`${HERE}comparaison-essais.md`, essaisSheet());
  console.log('comparaison-collecteur.md, comparaison-jeux-seisme.md, comparaison-essais.md');
}
