// Opérations d'édition du modèle indépendantes de l'interface (testables).

import { newId } from './model.js';
import { tee } from '../components/tee.js';
import { t } from '../i18n.js';

/** Repères de nœuds déjà utilisés par le modèle. */
export function usedLabels(model) {
  const set = new Set(model.nodeCoords.map((n) => String(n.node)));
  for (const c of model.components) for (const k of ['n1', 'n2', 'node']) if (c[k] != null && c[k] !== '') set.add(String(c[k]));
  return set;
}

/**
 * Repères proposés pour k nouveaux nœuds d'un tube n1 → n2 : entiers suivant n1
 * (41, 42… après 40) s'ils sont libres, sinon n1_1, n1_2…
 */
export function proposeLabels(model, pipe, k) {
  const used = usedLabels(model);
  const out = [];
  const a = String(pipe.n1);
  if (/^\d+$/.test(a)) {
    for (let x = +a + 1; out.length < k && x < +a + 1000; x++) if (!used.has(String(x))) out.push(String(x));
  }
  for (let j = 1; out.length < k; j++) {
    const l = `${a}_${j}`;
    if (!used.has(l)) out.push(l);
  }
  return out;
}

/**
 * Divise un tube droit en plusieurs tubes de mêmes caractéristiques.
 * @param pipeId identifiant du tube
 * @param opts.parts nombre de parties égales (≥ 2), ou
 * @param opts.lengths longueurs successives (mm) des parties ; s'il reste une
 *   longueur, elle forme la dernière partie (somme égale à la longueur du tube :
 *   pas de partie ajoutée)
 * @param opts.labels repères des nouveaux nœuds (sinon proposés)
 * @returns repères des nœuds créés ; les nouveaux tubes suivent l'original dans la liste
 */
/** Écart de longueur (mm) en deçà duquel la somme saisie est égale à la longueur du tube. */
export const SPLIT_TOL = 0.05;
const round1 = (x) => Math.round(x * 10) / 10;

export function splitPipe(model, pipeId, { parts, lengths, labels } = {}) {
  const i = model.components.findIndex((c) => c.id === pipeId);
  const p = model.components[i];
  if (!p || p.type !== 'pipe') throw new Error(t('Tube introuvable.'));
  const d = [+p.dx || 0, +p.dy || 0, +p.dz || 0];
  const L = Math.hypot(...d);
  if (!(L > 0)) throw new Error(t('Tube de longueur nulle.'));
  let fr;
  if (lengths?.length) {
    const ls = lengths.map(Number);
    if (ls.some((x) => !(x > 0))) throw new Error(t('Les longueurs doivent être positives.'));
    const sum = ls.reduce((s, x) => s + x, 0);
    const rest = L - sum;
    if (rest < -SPLIT_TOL) throw new Error(t('Somme des longueurs {x} mm : dépassement de {x2} mm sur la longueur du tube ({x3} mm).', { x: round1(sum), x2: round1(-rest), x3: round1(L) }));
    fr = (rest > SPLIT_TOL ? [...ls, rest] : ls).map((x) => x / L);
    if (fr.length < 2) throw new Error(t('Saisir au moins deux longueurs, ou une longueur inférieure à celle du tube.'));
  } else {
    const n = Math.round(+parts);
    if (!(n >= 2)) throw new Error(t('Nombre de parties : au moins 2.'));
    fr = Array.from({ length: n }, () => 1 / n);
  }
  const k = fr.length - 1;
  const names = (labels?.length ? labels.map((x) => String(x).trim()) : proposeLabels(model, p, k)).slice(0, k);
  if (names.length < k || names.some((x) => !x)) throw new Error(t('Il faut {k} repère(s) de nœud.', { k }));
  const used = usedLabels(model);
  const clash = names.find((x) => used.has(x));
  if (clash) throw new Error(t('Le repère « {clash} » est déjà utilisé.', { clash }));
  if (new Set(names).size !== names.length) throw new Error(t('Repères en double.'));
  const round = (x) => Math.round(x * 1000) / 1000;
  const nodes = [String(p.n1), ...names, String(p.n2)];
  // composantes arrondies ; la dernière partie absorbe l'arrondi (géométrie inchangée)
  let acc = [0, 0, 0];
  const pieces = fr.map((f, j) => {
    const v = j < fr.length - 1 ? d.map((x) => round(x * f)) : d.map((x, a) => round(x - acc[a]));
    acc = acc.map((x, a) => x + v[a]);
    return { ...p, id: j === 0 ? p.id : `__split${j}`, n1: nodes[j], n2: nodes[j + 1], dx: v[0], dy: v[1], dz: v[2] };
  });
  model.components.splice(i, 1, ...pieces);
  for (const q of pieces.slice(1)) q.id = newId(model);
  return names;
}

/**
 * Transforme un tube droit en réduction ou en robinet, au même emplacement (mêmes nœuds, même
 * vecteur DX, DY, DZ, même rang dans la liste des composants).
 *  - réduction : section « De », matériau, T et P du tube ; section « À » donnée (par défaut celle
 *    d'un autre tube raccordé au nœud d'arrivée, ou la première autre section du projet) ;
 *  - robinet : section de raccordement du tube, masse donnée (kg), raideur 10 × tube.
 * Refusée si un coude est placé à l'un des nœuds du tube (un coude ne peut pas toucher un robinet
 * ni une réduction) : diviser d'abord le tube.
 * @returns le composant créé
 */
export function convertPipe(model, pipeId, kind, opts = {}) {
  const i = model.components.findIndex((c) => c.id === pipeId);
  const p = model.components[i];
  if (!p || p.type !== 'pipe') throw new Error(t('Tube introuvable.'));
  const blocked = conversionBlockers(model, p);
  if (blocked) throw new Error(blocked);
  const base = { id: p.id, n1: p.n1, n2: p.n2, dx: p.dx, dy: p.dy, dz: p.dz };
  let c;
  if (kind === 'reducer') {
    const section2 = opts.section2 ?? defaultReducerEnd(model, p);
    if (!model.sections.some((s) => s.id === section2)) throw new Error(t('Section « À » de la réduction introuvable.'));
    c = { type: 'reducer', ...base, kind: opts.kind === 'eccentric' ? 'eccentric' : 'concentric', section: p.section, section2, weld: 'aswelded', alpha: '', material: p.material, T1: p.T1, P1: p.P1 };
  } else if (kind === 'valve') {
    const mass = opts.mass === '' || opts.mass == null ? 100 : +opts.mass;
    if (!(mass >= 0)) throw new Error(t('Masse du robinet : valeur positive attendue.'));
    c = { type: 'valve', ...base, mass, stiffFactor: 10, section: p.section, label: opts.label ?? '' };
  } else throw new Error(t('Transformation inconnue : {kind}.', { kind }));
  model.components.splice(i, 1, c);
  return c;
}

/** Raison pour laquelle un tube ne peut pas être transformé (coude à l'un de ses nœuds), ou null. */
export function conversionBlockers(model, p) {
  const ends = [String(p.n1), String(p.n2)];
  const bends = model.components.filter((c) => c.type === 'bend' && ends.includes(String(c.node))).map((c) => String(c.node));
  if (!bends.length) return null;
  return bends.length > 1
    ? t('Un coude est placé aux nœuds {a} et {b} : il ne peut pas toucher un robinet ni une réduction. Diviser d’abord le tube, puis transformer la partie qui ne touche pas le coude.', { a: bends[0], b: bends[1] })
    : t('Un coude est placé au nœud {node} : il ne peut pas toucher un robinet ni une réduction. Diviser d’abord le tube, puis transformer la partie qui ne touche pas le coude.', { node: bends[0] });
}

/** Section « À » proposée pour une réduction remplaçant le tube p. */
export function defaultReducerEnd(model, p) {
  const n2 = String(p.n2);
  const next = model.components.find((c) => c !== p && (c.type === 'pipe' || c.type === 'valve') && (String(c.n1) === n2 || String(c.n2) === n2) && c.section !== p.section);
  return next?.section ?? model.sections.find((s) => s.id !== p.section)?.id ?? p.section;
}

/**
 * Crée un té du type donné à chacun des nœuds (jonctions sans té déclaré), sauf là où il y en a déjà un.
 * @returns nombre de tés créés
 */
export function addTees(model, nodes, teeType = 'welding') {
  let n = 0;
  for (const node of nodes) {
    if (model.components.some((c) => c.type === 'tee' && String(c.node).trim() === node)) continue;
    model.components.push({ ...tee.create(model, { node }), teeType, id: newId(model) });
    n++;
  }
  return n;
}
