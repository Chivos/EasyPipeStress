// Mailleur : transforme le modèle utilisateur en maillage de calcul
// (nœuds, éléments de poutre, ressorts de support, masses ponctuelles).
//
// Étapes :
//  1. coordonnées des nœuds utilisateur (parcours des DX/DY/DZ) ;
//  2. composants 'line'   → segments droits ;
//  3. composants 'corner' → remplacement des sommets par des arcs (coudes) ;
//  4. discrétisation des segments, renumérotation Cuthill-McKee inverse ;
//  5. caractéristiques des éléments (section, matériau, facteurs k / i / B fournis
//     par le code de vérification) ;
//  6. composants 'point'  → masses, supports.

import { components } from '../components/index.js';
import { generatedLabelError, resolveCoordinates } from './model.js';
import { pipeSection } from './sections.js';
import { materialAt, refTemperature } from './materials.js';
import { densityToInternal, kgToT, AXES } from './units.js';
import { vec } from './linalg.js';
import { elementFrame } from '../fem/beam3d.js';
import { pipeAxisAtNode } from './frames.js';
import { t } from '../i18n.js';

export class ModelError extends Error {
  constructor(errors, warnings = []) {
    super(errors.join('\n'));
    this.errors = errors;
    this.warnings = warnings;
  }
}

const RIGID_FACTOR = 1000; // raideur d'un tronçon rigide (× tube), assez grande sans dégrader le conditionnement
const genericFactors = ({ kind }) => ({ k: 1, i: 1, B1: 0.5, B2: 1, note: kind });

/**
 * Normale unitaire au plan d'une jonction en té : plan du collecteur (les deux
 * éléments les plus alignés) et du piquage. null si la jonction n'a pas trois
 * branches ou si elles sont alignées.
 */
function junctionNormal(elems, node) {
  const dirs = elems.map((e) => (e.n1 === node ? e.R.slice(0, 3) : vec.scale(e.R.slice(0, 3), -1)));
  if (dirs.length < 3) return null;
  let best = null;
  for (let a = 0; a < dirs.length; a++) for (let b = a + 1; b < dirs.length; b++) if (!best || vec.dot(dirs[a], dirs[b]) < best.d) best = { a, b, d: vec.dot(dirs[a], dirs[b]) };
  const runAxis = vec.unit(vec.sub(dirs[best.a], dirs[best.b]));
  for (let k = 0; k < dirs.length; k++) {
    if (k === best.a || k === best.b) continue;
    const n = vec.cross(runAxis, dirs[k]);
    if (vec.norm(n) > 1e-6) return vec.unit(n);
  }
  return null;
}

/**
 * Dérivation d'une jonction en té : l'élément qui n'appartient pas à la paire la plus
 * opposée au nœud (le collecteur). null si la jonction n'a pas trois branches.
 */
function branchElement(elems, node) {
  if (elems.length < 3) return null;
  const dirs = elems.map((e) => (e.n1 === node ? e.R.slice(0, 3) : vec.scale(e.R.slice(0, 3), -1)));
  let best = null;
  for (let a = 0; a < dirs.length; a++) for (let b = a + 1; b < dirs.length; b++) if (!best || vec.dot(dirs[a], dirs[b]) < best.d) best = { a, b, d: vec.dot(dirs[a], dirs[b]) };
  return elems.find((_, k) => k !== best.a && k !== best.b);
}

/** Piquage de la figure C 3680.2 : type propre au RCC-M, conditions d'emploi de la note (6). */
function branchWarnings(node, run, branch, codeId, warnings) {
  if (codeId && codeId !== 'rccm-c') {
    warnings.push(t('Té {node} : le piquage de la figure C 3680.2 est un type du RCC-M ; avec ce code, il est calculé comme un té de fabrication non renforcé.', { node }));
    return;
  }
  if (!branch) return; // jonction incomplète : signalée par le composant té
  const Rm = run.sec.rm, Tr = run.sec.t, rm = branch.sec.rm;
  if (Rm / Tr > 50) warnings.push(t('Té {node} : piquage hors du domaine de la figure C 3680.2 (R_m/T_r = {value} > 50).', { node, value: (Rm / Tr).toFixed(1) }));
  if (rm / Rm > 0.5) warnings.push(t('Té {node} : piquage hors du domaine de la figure C 3680.2 (r′_m/R_m = {value} > 0,5).', { node, value: (rm / Rm).toFixed(2) }));
}

/**
 * @param model modèle utilisateur
 * @param opts.factors (elemDescriptor) → { k, i, B1, B2 } (fourni par le code)
 * @param opts.tolerant si vrai, ne lève pas d'exception (aperçu géométrique)
 */
export function buildMesh(model, { factors = genericFactors, tolerant = false } = {}) {
  const errors = [];
  const warnings = [];
  const settings = model.settings ?? {};
  const up = AXES[settings.vertical ?? 'Z'];
  const sections = new Map(model.sections.map((s) => [s.id, s]));
  const materials = new Map(model.materials.map((m) => [m.id, m]));

  const lineTypes = components.list().filter((d) => d.phase === 'line').map((d) => d.id);
  const { coords, errors: geoErr } = resolveCoordinates(model, lineTypes);
  errors.push(...geoErr);

  const segments = [];
  const corners = new Map();
  const byPhase = (phase) => model.components.filter((c) => components.has(c.type) && components.get(c.type).phase === phase);

  const ctxBase = {
    up,
    settings,
    model,
    error: (m) => errors.push(m),
    warn: (m) => warnings.push(m),
    section: (id) => sections.get(id),
    material: (id) => materials.get(id),
    coord: (label) => coords.get(String(label)) ?? corners.get(String(label))?.point,
  };

  // --- 2. segments
  const lineCtx = {
    ...ctxBase,
    addSegment(seg) {
      segments.push({ subdivide: true, nodeKinds: ['user', 'user'], trimmedA: 0, trimmedB: 0, ...seg });
    },
  };
  for (const c of byPhase('line')) {
    if (!lineCtx.coord(c.n1) || !lineCtx.coord(c.n2)) continue;
    components.get(c.type).mesh(c, lineCtx);
  }

  // --- 3. sommets
  const cornerCtx = {
    ...lineCtx,
    segmentsAt: (label) => segments.filter((s) => s.a === label || s.b === label),
    replaceEnd(seg, oldLabel, newLabel, newPos, trim) {
      if (seg.a === oldLabel) {
        seg.a = newLabel;
        seg.pa = newPos;
        seg.nodeKinds[0] = 'bend';
      } else {
        seg.b = newLabel;
        seg.pb = newPos;
        seg.nodeKinds[1] = 'bend';
      }
      seg.trimmed = (seg.trimmed ?? 0) + trim;
    },
    markCorner: (label, info) => corners.set(label, info),
  };
  for (const c of byPhase('corner')) components.get(c.type).mesh(c, cornerCtx);

  // --- 3 bis. tés : tronçon rigide au départ de chaque dérivation, de l'axe du
  // collecteur jusqu'à sa paroi (De/2 du collecteur), comme PIPESTRESS (option)
  if (settings.teeRigidBranch !== false) {
    for (const tee of model.components.filter((c) => c.type === 'tee')) {
      const node = String(tee.node ?? '').trim();
      const at = segments.filter((s) => s.a === node || s.b === node);
      if (at.length < 3) continue; // signalé par le composant té
      const away = (s) => vec.unit(s.a === node ? vec.sub(s.pb, s.pa) : vec.sub(s.pa, s.pb));
      // collecteur : paire de segments la plus opposée au nœud
      let run = [0, 1];
      let best = Infinity;
      for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
        const c = vec.dot(away(at[i]), away(at[j]));
        if (c < best) [best, run] = [c, [i, j]];
      }
      const runOd = Math.max(...run.map((k) => +sections.get(at[k].props.section)?.od || 0));
      at.forEach((s, k) => {
        if (run.includes(k)) return;
        const d = runOd / 2;
        const L = vec.norm(vec.sub(s.pb, s.pa));
        if (s.kind !== 'pipe' || !(d > 0)) return;
        if (L <= d + 1) {
          warnings.push(t('Té {node} : dérivation trop courte pour le tronçon rigide ({value} mm ≤ De/2 du collecteur) ; tronçon rigide ignoré.', { node, value: L.toFixed(0) }));
          return;
        }
        const label = `${node}P${k > 2 ? k - 1 : ''}`;
        const fromA = s.a === node;
        const pNode = fromA ? s.pa : s.pb;
        const p = vec.add(pNode, vec.scale(away(s), d));
        const rigid = { ...s, nodeKinds: [fromA ? s.nodeKinds[0] : 'internal', fromA ? 'internal' : s.nodeKinds[1]], subdivide: false, nsub: 1, props: { ...s.props, rigid: true } };
        if (fromA) {
          Object.assign(rigid, { b: label, pb: p });
          Object.assign(s, { a: label, pa: p });
          s.nodeKinds = ['internal', s.nodeKinds[1]];
        } else {
          Object.assign(rigid, { a: label, pa: p });
          Object.assign(s, { b: label, pb: p });
          s.nodeKinds = [s.nodeKinds[0], 'internal'];
        }
        segments.push(rigid);
      });
    }
  }

  // --- 4. nœuds et éléments
  // Segments de longueur nulle (coude soudé directement sur un piquage, coudes
  // bout à bout) : leurs deux extrémités sont un seul et même nœud, connu sous
  // les deux repères (le repère utilisateur est conservé comme repère principal).
  const parent = new Map();
  const find = (l) => {
    while (parent.has(l) && parent.get(l) !== l) l = parent.get(l);
    return l;
  };
  const kindOf = new Map();
  for (const s of segments) {
    kindOf.set(s.a, s.nodeKinds[0]);
    kindOf.set(s.b, s.nodeKinds[1]);
  }
  for (const s of segments) {
    if (vec.norm(vec.sub(s.pb, s.pa)) >= 1) continue;
    const ra = find(s.a);
    const rb = find(s.b);
    if (ra === rb) continue;
    if (kindOf.get(rb) === 'user' && kindOf.get(ra) !== 'user') parent.set(ra, rb);
    else parent.set(rb, ra);
  }
  const nodeMap = new Map();
  const rawNodes = [];
  // un même repère ne peut pas désigner deux points distincts (nœud saisi « 20P » et point du té 20…)
  const placed = new Map();
  const getNode = (label0, p, kind0) => {
    const seen = placed.get(label0);
    if (!seen) placed.set(label0, p);
    else if (vec.norm(vec.sub(p, seen)) > 1) {
      const message = generatedLabelError(label0);
      if (!errors.includes(message)) errors.push(message);
    }
    const label = find(label0);
    const kind = kindOf.get(label) ?? kind0;
    if (nodeMap.has(label)) return nodeMap.get(label);
    const i = rawNodes.length;
    rawNodes.push({ label, x: p[0], y: p[1], z: p[2], kind });
    nodeMap.set(label, i);
    return i;
  };
  const rawElems = [];
  const maxLen = +settings.meshMaxLength > 0 ? +settings.meshMaxLength : 1e12;
  for (const s of segments) {
    const L = vec.norm(vec.sub(s.pb, s.pa));
    if (L < 1) continue; // extrémités fusionnées ci-dessus
    const nsub = s.nsub ?? (s.subdivide ? Math.max(1, Math.ceil(L / maxLen - 1e-9)) : 1);
    let prev = getNode(s.a, s.pa, s.nodeKinds[0]);
    const end = getNode(s.b, s.pb, s.nodeKinds[1]);
    for (let k = 1; k <= nsub; k++) {
      const cur = k === nsub ? end : getNode(`${s.a}>${s.b}.${k}`, vec.add(s.pa, vec.scale(vec.sub(s.pb, s.pa), k / nsub)), 'internal');
      rawElems.push({ seg: s, n1: prev, n2: cur, massLength: s.massLength != null ? s.massLength : L / nsub, frac: [(k - 1) / nsub, k / nsub] });
      prev = cur;
    }
  }

  // Renumérotation Cuthill-McKee inverse (réduit le profil de la matrice).
  const perm = reverseCuthillMcKee(rawNodes.length, rawElems);
  const inv = new Int32Array(rawNodes.length);
  perm.forEach((old, nw) => (inv[old] = nw));
  const nodes = perm.map((old) => rawNodes[old]);
  const nodeIndex = new Map(nodes.map((n, i) => [n.label, i]));
  for (const l of parent.keys()) if (!nodeIndex.has(l) && nodeIndex.has(find(l))) nodeIndex.set(l, nodeIndex.get(find(l)));

  // --- 5. caractéristiques des éléments
  const tRef = refTemperature(settings);
  const elements = [];
  for (const re of rawElems) {
    const { seg } = re;
    const p = seg.props;
    // réduction : section interpolée au milieu du sous-élément (raideur, masse),
    // sections exactes de ses extrémités pour la vérification du code
    const taperAt = (x) => {
      const [s1, s2] = p.taper;
      return { ...s1, id: `${s1.id}→${s2.id}`, od: +s1.od + (+s2.od - +s1.od) * x, t: +s1.t + (+s2.t - +s1.t) * x };
    };
    const sec = p.taper ? taperAt((re.frac[0] + re.frac[1]) / 2) : sections.get(p.section);
    const mat = materials.get(p.material);
    if (!sec) {
      errors.push(t('Élément {a}-{b} : section « {section} » introuvable.', { a: seg.a, b: seg.b, section: p.section }));
      continue;
    }
    if (!mat) {
      errors.push(t('Élément {a}-{b} : matériau « {material} » introuvable.', { a: seg.a, b: seg.b, material: p.material }));
      continue;
    }
    let sp;
    try {
      sp = pipeSection(sec, p.tOverride);
    } catch (e) {
      errors.push(e.message);
      continue;
    }
    const n1 = inv[re.n1];
    const n2 = inv[re.n2];
    const p1 = xyz(nodes[n1]);
    const p2 = xyz(nodes[n2]);
    const { L, R } = elementFrame(p1, p2, up);
    const cold = materialAt(mat, tRef);
    const hot = materialAt(mat, p.T1);
    if (hot.outOfRange) warnings.push(t('Matériau {id} : température {T1} °C hors de la table (extrapolation constante).', { id: mat.id, T1: p.T1 }));
    const f = factors({ kind: seg.kind, sec: sp, bend: p.bend, reducer: p.reducer, P: p.P1, Ec: cold.E, params: model.code?.params ?? {} });
    const valve = p.valve ?? null;
    // robinet : masse totale répartie sur la longueur, sans fluide ni calorifuge
    // (robinet excentré : corps en deux moitiés, la masse répartie sur toute sa longueur ;
    // bras rigide jusqu'au centre de gravité sans masse, voir components/valve.js)
    const metal = p.massless ? 0 : valve ? kgToT(valve.mass) / (valve.length ?? L) : densityToInternal(mat.density) * sp.A;
    // robinet : le fluide contenu (alésage ≈ tube raccordé) s'ajoute à la masse
    // donnée du corps ; le calorifuge n'est pas compté (inclus dans la masse donnée)
    const fluid = p.massless ? 0 : densityToInternal(+sec.fluidDensity || 0) * sp.Ai;
    const insul = valve ? 0 : densityToInternal(+sec.insulDensity || 0) * sp.Ains;
    elements.push({
      index: elements.length,
      n1,
      n2,
      kind: seg.kind,
      comp: seg.comp,
      label: `${nodes[n1].label}-${nodes[n2].label}`,
      L,
      R,
      sec: sp,
      secId: sec.id,
      secDef: sec,
      matId: mat.id,
      mat,
      nu: +mat.nu || 0.3,
      E: cold.E * (valve ? valve.stiffFactor : p.rigid ? RIGID_FACTOR : 1), // robinet : raideur = facteur × tube
      Eh: hot.E * (valve ? valve.stiffFactor : p.rigid ? RIGID_FACTOR : 1), // module à chaud (dilatation, option du projet)
      rigid: !!p.rigid, // tronçon rigide de départ de piquage
      T1: p.T1,
      P1: p.P1,
      Td: p.Td,
      Pd: p.Pd,
      bend: p.bend ?? null,
      valve,
      reducer: p.reducer ?? null,
      endSec: p.taper ? re.frac.map((x) => pipeSection(taperAt(x))) : null, // sections des extrémités (réduction)
      factors: f,
      endFactors: [null, null], // facteurs locaux d'extrémité (té), prioritaires sur `factors`
      massLength: re.massLength,
      mpl: { metal, fluid, insul }, // masse linéique (t/mm)
    });
  }

  // --- 5 bis. soudures bout à bout brutes de soudage aux extrémités des réductions :
  // facteur i (1,8 par défaut) appliqué aux extrémités de tous les éléments qui y aboutissent
  for (const s of segments) {
    const w = s.props?.reducer?.weld;
    if (!(w > 1)) continue;
    for (const label of [s.a, s.b]) {
      const i = nodeIndex.get(find(label));
      if (i === undefined) continue;
      for (const e of elements) {
        if (e.n1 === i) e.weldI = [Math.max(e.weldI?.[0] ?? 1, w), e.weldI?.[1] ?? 1];
        if (e.n2 === i) e.weldI = [e.weldI?.[0] ?? 1, Math.max(e.weldI?.[1] ?? 1, w)];
      }
    }
  }

  // --- 6. masses et supports
  const springs = [];
  const supports = [];
  const pointMasses = [];
  // robinet excentré : masse au centre de gravité, au bout du bras rigide
  for (const e of elements) if (e.valve?.part === 'arm' && e.valve.cgMass > 0) pointMasses.push({ node: e.n2, m: kgToT(e.valve.cgMass), comp: e.comp, label: e.valve.label, valveCg: true });
  const tees = [];
  const nodeElems = nodes.map(() => []);
  for (const e of elements) {
    nodeElems[e.n1].push(e);
    nodeElems[e.n2].push(e);
  }
  const pointCtx = {
    ...ctxBase,
    nodeIndex(label, what) {
      const l = String(label ?? '').trim();
      if (nodeIndex.has(l)) return nodeIndex.get(l);
      if (corners.has(l)) errors.push(t('{what} : le nœud {l} est le sommet d\'un coude ; utiliser {l}A, {l}M ou {l}B.', { what, l }));
      else errors.push(t('{what} : nœud « {l} » inexistant.', { what, l }));
      return -1;
    },
    pipeAxisAt: (i) => pipeAxisAtNode(nodeElems[i], i),
    addSpring: (s) => springs.push(s),
    addSupport: (s) => supports.push(s) - 1,
    addPointMass: (m) => pointMasses.push(m),
    elementsAt: (i) => nodeElems[i],
    /** Facteurs locaux (té…) appliqués aux extrémités des éléments aboutissant au nœud. */
    addNodeFactors(i, desc) {
      // le SIF d'un té se calcule avec les dimensions du collecteur (tube principal :
      // plus grand diamètre, puis plus grande épaisseur) et s'applique aux trois branches
      const run = [...nodeElems[i]].sort((a, b) => b.sec.od - a.sec.od || b.sec.t - a.sec.t)[0];
      const plane = junctionNormal(nodeElems[i], i);
      // piquage de la figure C 3680.2 : indices distincts pour le collecteur (paire d'éléments la
      // plus opposée au nœud) et pour la dérivation (élément restant), calculés avec les deux sections
      const branch = desc.teeType === 'branch' ? branchElement(nodeElems[i], i) : null;
      if (desc.teeType === 'branch') branchWarnings(nodes[i].label, run, branch, model.code?.id, warnings);
      for (const e of nodeElems[i]) {
        const end = e.n1 === i ? 0 : 1;
        const d = branch ? { ...desc, role: e === branch ? 'branch' : 'run', branchSec: branch.sec, branchCorrosion: +branch.secDef?.corrosion || 0 } : desc;
        e.endFactors[end] = factors({ ...d, sec: run.sec, P: run.P1, Ec: run.E, params: model.code?.params ?? {} });
        e.endFactors[end].component = desc.kind;
        e.endFactors[end].runSec = run.sec; // collecteur (module Z des piquages réduits)
        e.endFactors[end].plane = plane; // normale au plan du té (moments dans le plan / hors plan)
        e.endFactors[end].desc = d; // description du té (recalcul des facteurs par le code)
        e.endFactors[end].runCorrosion = +run.secDef?.corrosion || 0;
      }
      tees.push({ node: i, ...desc });
    },
  };
  for (const c of byPhase('point')) components.get(c.type).mesh(c, pointCtx);
  // jonctions sans té : la majoration de contrainte du piquage n'y est pas comptée
  const withTee = new Set(tees.map((x) => x.node));
  const openJunctions = nodes.filter((n, i) => n.kind !== 'internal' && nodeElems[i].length >= 3 && !withTee.has(i)).map((n) => n.label);
  if (openJunctions.length) {
    warnings.push(t('Jonction de trois tubes ou plus sans té déclaré (nœud(s) {nodes}) : la majoration de contrainte du piquage n’est pas comptée. Ajouter un té (onglet Géométrie, Tés).', { nodes: openJunctions.join(', ') }));
  }
  for (const c of model.components) if (!components.has(c.type)) warnings.push(t('Composant de type inconnu « {type} » ignoré.', { type: c.type }));

  if (!elements.length) errors.push(t('Le modèle ne contient aucun élément de tuyauterie.'));
  // charges de volume concentrées aux nœuds (réglage de comparaison, voir loads/common.js)
  const lumpedLoads = model.settings?.bodyLoads === 'lumped';
  const mesh = { nodes, nodeIndex, elements, springs, supports, pointMasses, tees, openJunctions, corners, up, nodeElems, lumpedLoads, errors, warnings };
  if (errors.length && !tolerant) throw new ModelError(errors, warnings);
  return mesh;
}

export const xyz = (n) => [n.x, n.y, n.z];

function reverseCuthillMcKee(n, elems) {
  const adj = Array.from({ length: n }, () => new Set());
  for (const e of elems) {
    adj[e.n1].add(e.n2);
    adj[e.n2].add(e.n1);
  }
  const visited = new Uint8Array(n);
  const order = [];
  const deg = (i) => adj[i].size;
  while (order.length < n) {
    // départ : nœud non visité de degré minimal (extrémité de ligne)
    let start = -1;
    for (let i = 0; i < n; i++) if (!visited[i] && (start < 0 || deg(i) < deg(start))) start = i;
    const queue = [start];
    visited[start] = 1;
    while (queue.length) {
      const v = queue.shift();
      order.push(v);
      const nb = [...adj[v]].filter((w) => !visited[w]).sort((a, b) => deg(a) - deg(b));
      for (const w of nb) {
        visited[w] = 1;
        queue.push(w);
      }
    }
  }
  return order.reverse();
}
