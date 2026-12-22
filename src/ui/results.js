// Restitution des résultats : synthèse, tableaux détaillés et données de
// coloration de la vue 3D.

import { eqName, coveredText, verdict } from '../codes/common.js';
import { h } from './dom.js';
import { missingTees } from './junctions.js';
import { fmt } from '../core/units.js';
import { combineSigned } from '../analysis.js';
import { SUPPORT_KINDS } from '../components/support.js';
import { EQUILIBRIUM, balanceText } from '../equilibrium.js';
import { t } from '../i18n.js';
import { MATCH } from '../fem/motion-checks.js';
import { PSD } from '../fem/psd.js';

// Échelle « 4 plages » des taux de travail
const BANDS = [
  [0.5, '#2f9e44', t('< 0,5')],
  [0.8, '#d4a017', t('0,5 – 0,8')],
  [1.0, '#e8590c', t('0,8 – 1,0')],
  [Infinity, '#c2185b', t('> 1,0 (non conforme)')], // traduit à l'affichage (RATIO_LEGEND)
];
export function ratioColor(r) {
  if (!Number.isFinite(r)) return '#888';
  return BANDS.find(([max]) => r <= max)[1];
}

/** Échelle continue « jet » (bleu → cyan → vert → jaune → rouge) sur [0, 1]. */
export function jetColor(u) {
  const x = Math.max(0, Math.min(1, u));
  const c = (v) => Math.round(255 * Math.max(0, Math.min(1, v)));
  return `rgb(${c(1.5 - Math.abs(4 * x - 3))},${c(1.5 - Math.abs(4 * x - 2))},${c(1.5 - Math.abs(4 * x - 1))})`;
}
const ratioJet = (r) => (r > 1 ? '#c2185b' : jetColor(r));

// légendes recréées à chaque affichage : elles suivent la langue choisie
const RATIO_LEGEND = () => ({ title: t('Taux de travail'), items: BANDS.map(([, color, text]) => [color, t(text)]) });
const RATIO_JET_LEGEND = () => ({ title: t('Taux de travail'), gradient: { max: 1, unit: '', colorOf: jetColor, digits: 2 }, notes: [t('> 1,0 : magenta (non conforme)')] });

/** Cas affichables (cas EF + combinaison de service W + T). */
export function displayCases(result) {
  if (!result) return [];
  const list = result.cases.filter((c) => c.fe !== false);
  const w = result.cases.find((c) => c.type === 'weight');
  for (const tc of result.cases.filter((c) => c.type === 'thermal')) {
    if (w) {
      const ope = combineSigned(result.cases, [w.id, tc.id], t('Service ({w} + {t})', { w: w.id, t: tc.id }));
      if (ope) list.push(ope);
    }
  }
  return list;
}

/** Élément(s) ou nœud du composant en cours d'édition, à mettre en évidence. */
function highlightOf(state, mesh) {
  const id = state.highlight;
  if (!id || !mesh) return null;
  // ligne de tableau de résultats : élément(s) et nœud désignés directement
  if (typeof id === 'object') {
    const node = id.node != null ? mesh.nodeIndex.get(String(id.node)) : undefined;
    // repère local choisi : trièdre U, V, W du nœud survolé
    const frame = id.frame && node != null ? mesh.frames?.[node] : null;
    return { elems: new Set(id.elems ?? []), node, keepColor: true, frame };
  }
  const comp = state.model.components.find((c) => c.id === id);
  if (!comp) return null;
  if (comp.node != null && comp.n1 == null) {
    const i = mesh.nodeIndex.get(String(comp.node).trim());
    return i === undefined ? null : { node: i };
  }
  return { comp: id };
}

/** Description de la scène 3D selon le mode d'affichage choisi. */
export function buildScene(state) {
  const { result, preview, display } = state;
  const mesh = result?.mesh ?? preview;
  const scene = { mesh, selected: state.selected, labels: display.labels, showAllNodes: display.showAll, render: display.render, highlight: highlightOf(state, mesh) };
  const [kind, arg] = display.mode.split(':');
  // paramètres de modélisation (matériau, section, T, P) : disponibles sans calcul
  if (kind === 'prop' && mesh) {
    Object.assign(scene, propertyColors(mesh, arg));
    return scene;
  }
  if (!result || !mesh) return scene;
  const size = modelSize(mesh);
  if (kind === 'case') {
    const c = displayCases(result).find((x) => x.id === arg);
    if (c) {
      const umax = maxDisp(c.u);
      const at = maxDispNode(mesh, c.u);
      const digits = umax >= 10 ? 1 : 2;
      if (c.signed) {
        // état de poids : déplacement total, les jeux sont dessinés à la même amplification
        const base = c.type === 'weight' ? totalScale(mesh, umax, 0.06) : umax > 0 ? (0.06 * size) / umax : 0;
        const scale = base * display.scale;
        scene.displacement = { u: c.u, signed: true, physical: c.type === 'weight', scale, colorOf: dispColor, colorMax: umax };
        scene.legend = {
          title: t('Déplacement total — {id}', { id: c.id }),
          gradient: { max: umax, unit: 'mm', colorOf: dispColor, digits },
          notes: [t('max {v} mm au nœud {n}', { v: fmt(umax, digits), n: at }), t('déformée amplifiée ×{s}', { s: fmtScale(scale) })],
        };
      } else {
        scene.elementColors = mesh.elements.map((e) => dispColor(Math.max(nodeDisp(c.u, e.n1), nodeDisp(c.u, e.n2)) / (umax || 1)));
        scene.legend = {
          title: t('Enveloppe |u| — {id}', { id: c.id }),
          gradient: { max: umax, unit: 'mm', colorOf: dispColor, digits },
          notes: [t('max {v} mm au nœud {n}', { v: fmt(umax, digits), n: at }), t('valeurs non signées : pas de déformée')],
        };
      }
    }
  } else if (kind === 'seismic' && state.player) {
    // séisme rejoué (solveur temporel) : déplacement total à l'instant courant, tenu à jour par le lecteur
    const player = state.player;
    const umax = player.umax;
    const scale = totalScale(mesh, umax, 0.05) * display.scale;
    scene.displacement = { u: player.u, signed: true, physical: true, scale, colorOf: dispColor, colorMax: umax };
    scene.timeline = player;
    scene.animate = player.playing;
    scene.legend = {
      title: t('Séisme {id} — départ {from}', { id: arg, from: player.run.names.join(', ') || t('montage') }),
      gradient: { max: umax, unit: 'mm', colorOf: dispColor, digits: umax >= 10 ? 1 : 2 },
      notes: player.notes,
      scaleNote: t('jeu {n} · déformée et jeux ×{s}', { n: player.history.set, s: fmtScale(scale) }),
    };
  } else if (kind === 'mode' && result.modal) {
    // « mode:k », ou « mode:j.k » quand il y a plusieurs jeux de modes (solveur temporel)
    const sets = modalSetsOf(result);
    const [j, k] = arg.includes('.') ? arg.split('.').map(Number) : [0, +arg];
    const set = sets[j];
    const md = set?.modal.modes[k];
    if (md) {
      const umax = maxDisp(md.phi);
      scene.displacement = { u: md.phi, signed: true, scale: ((0.08 * size) / (umax || 1)) * display.scale, colorOf: dispColor, colorMax: umax };
      scene.animate = display.animate;
      scene.legend = {
        title: `Mode ${k + 1} — ${fmt(md.freq, 2)} Hz`,
        gradient: { max: 1, unit: '', colorOf: dispColor, digits: 2 },
        notes: [...(set.label ? [set.label] : []), t('amplitude relative (mode normé)'), t('maximum au nœud {n}', { n: maxDispNode(mesh, md.phi) })],
      };
    }
  } else if (kind === 'ratio' && result.check) {
    const per = new Float64Array(mesh.elements.length);
    const checked = new Set();
    for (const r of result.check.rows) {
      if (r.eq !== arg) continue;
      checked.add(r.ie);
      if (r.ratio > per[r.ie]) per[r.ie] = r.ratio;
    }
    // coudes vérifiés à leurs seules extrémités (option du projet) : le taux le
    // plus élevé des extrémités A et B s'applique à tout le coude
    const bendMax = new Map();
    mesh.elements.forEach((e, ie) => e.bend && checked.has(ie) && bendMax.set(e.bend.node, Math.max(bendMax.get(e.bend.node) ?? 0, per[ie])));
    mesh.elements.forEach((e, ie) => {
      if (e.bend && !checked.has(ie) && bendMax.has(e.bend.node)) per[ie] = bendMax.get(e.bend.node);
    });
    // éléments sans contrainte admissible : gris, pas la couleur d'un taux nul
    const unverified = new Set(result.check.unverified?.elements);
    const jet = display.ratioMap === 'jet';
    scene.elementColors = Array.from(per, (v, ie) => (mesh.elements[ie].kind === 'valve' || unverified.has(ie) ? null : jet ? ratioJet(v) : ratioColor(v)));
    scene.legend = jet ? RATIO_JET_LEGEND() : RATIO_LEGEND();
  }
  return scene;
}

function maxDispNode(mesh, u) {
  let best = 0;
  let label = '–';
  mesh.nodes.forEach((n, i) => {
    const v = nodeDisp(u, i);
    if (v > best) {
      best = v;
      label = n.label;
    }
  });
  return label;
}
const fmtScale = (s) => (s >= 100 ? Math.round(s).toString() : s >= 1 ? s.toFixed(1) : s.toPrecision(2));
const nodeDisp = (u, i) => Math.hypot(u[i * 6], u[i * 6 + 1], u[i * 6 + 2]);
function maxDisp(u) {
  let m = 0;
  for (let i = 0; i < u.length; i += 6) m = Math.max(m, Math.hypot(u[i], u[i + 1], u[i + 2]));
  return m;
}
function modelSize(mesh) {
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (const n of mesh.nodes) [n.x, n.y, n.z].forEach((v, d) => ((mn[d] = Math.min(mn[d], v)), (mx[d] = Math.max(mx[d], v))));
  return Math.max(...mx.map((v, d) => v - mn[d]), 1000);
}
/**
 * Amplification de base d'une déformée totale (poids, séisme animé). Les jeux sont dessinés à la
 * même amplification que les déplacements : elle est limitée pour que le plus grand jeu reste
 * de l'ordre du diamètre du tube, sans descendre sous 1/5 de l'amplification normale.
 */
export function totalScale(mesh, umax, share) {
  if (!(umax > 0)) return 0;
  const free = (share * modelSize(mesh)) / umax;
  let cap = Infinity;
  for (const s of mesh.springs) {
    if (!s.gapped) continue;
    const od = Math.max(0, ...mesh.nodeElems[s.node].filter((e) => e.kind !== 'valve').map((e) => e.sec.od));
    for (const g of [s.gapMinus, s.gapPlus]) if (g > 0 && Number.isFinite(g) && od > 0) cap = Math.min(cap, (GAP_SHARE * od) / g);
  }
  return Math.min(free, Math.max(cap, free / 5));
}
const GAP_SHARE = 0.75; // plus grand jeu dessiné, en part du diamètre du tube

// Couleurs de catégories (matériaux, sections) : teintes bien distinctes
const CATEGORY_COLORS = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#17becf', '#bcbd22', '#7f7f7f'];

/** Paramètres de modélisation affichables dans la vue : matériau, section, température, pression. */
export const PROPERTY_MODES = [
  ['material', 'Matériaux'],
  ['section', 'Sections'],
  ['T', 'Température T'],
  ['P', 'Pression P'],
];

/**
 * Couleur de chaque élément selon un paramètre de modélisation, et légende.
 * Matériau et section : une couleur par valeur (robinets en couleur propre, leur
 * corps n'ayant ni matériau ni section de tube). T et P : couleur graduée du plus
 * froid / plus faible (bleu) au plus chaud / plus fort (rouge), une ligne de
 * légende par valeur distincte.
 */
function propertyColors(mesh, prop) {
  const elems = mesh.elements;
  if (prop === 'material' || prop === 'section') {
    const name = (e) => {
      if (prop === 'material') return e.matId;
      if (e.kind === 'reducer' && e.reducer) return e.secId.split('→').length === 2 ? `${e.secId} (réduction)` : e.secId;
      return e.secId;
    };
    const keys = [...new Set(elems.filter((e) => e.kind !== 'valve').map(name))];
    const color = new Map(keys.map((k, i) => [k, CATEGORY_COLORS[i % CATEGORY_COLORS.length]]));
    return {
      elementColors: elems.map((e) => (e.kind === 'valve' ? null : color.get(name(e)))),
      legend: { title: prop === 'material' ? t('Matériaux') : t('Sections'), items: keys.map((k) => [color.get(k), k]) },
    };
  }
  const val = (e) => (prop === 'T' ? e.T1 : e.P1);
  const unit = prop === 'T' ? '°C' : 'MPa';
  const values = [...new Set(elems.map(val))].sort((a, b) => a - b);
  const lo = values[0] ?? 0;
  const hi = values[values.length - 1] ?? 0;
  const colorOf = (v) => (hi > lo ? dispColor((v - lo) / (hi - lo)) : dispColor(0.5));
  const shown = values.length > 10 ? [lo, ...values.slice(1, -1).filter((_, i, a) => i % Math.ceil(a.length / 8) === 0), hi] : values;
  return {
    elementColors: elems.map((e) => colorOf(val(e))),
    legend: { title: prop === 'T' ? t('Température T') : t('Pression P'), items: shown.slice().reverse().map((v) => [colorOf(v), `${fmt(v, prop === 'T' ? 0 : 2)} ${unit}`]) },
  };
}

const dispColor = (x) => `hsl(${(220 - 220 * Math.min(1, x)).toFixed(0)}, 70%, 45%)`;

// ------------------------------------------------------------ panneau latéral
export function renderResultsPanel(app) {
  const st = app.state;
  const r = st.result;
  const out = [];
  out.push(
    h(
      'section',
      { class: 'card' },
      h('h3', {}, t('Calcul')),
      h('button', { class: 'primary wide run-button', disabled: st.busy, onclick: () => app.run() }, h('span', { class: 'run-icon', 'aria-hidden': 'true' }, '▶'), r ? t('Relancer le calcul') : t('Lancer le calcul')),
      st.runError ? h('div', { class: 'alert error' }, h('b', {}, t('Calcul impossible')), h('pre', {}, st.runError)) : null,
      r ? h('p', { class: 'muted' }, t('{nodes} nœuds, {elems} éléments, {dof} DDL — {ms} ms', { nodes: r.mesh.nodes.length, elems: r.mesh.elements.length, dof: r.sys.n, ms: r.elapsed })) : h('p', { class: 'muted' }, t('Aucun résultat : modifiez le modèle puis lancez le calcul.')),
      r && timingText(r) ? h('p', { class: 'muted' }, timingText(r)) : null,
      r?.equilibrium.length ? equilibriumLine(r) : null,
      r?.warnings?.length ? h('div', { class: 'alert warn' }, h('ul', {}, r.warnings.map((w) => h('li', {}, w)))) : null,
      r ? missingTees(app) : null,
    ),
  );
  if (!r) return h('div', {}, out);
  if (r.nonlinear) out.push(contactCard(r));
  for (const c of r.cases) if (c.info?.method === 'timeHistory') out.push(timeHistoryCard(r, c, app));
  if (r.check) {
    const s = r.check.summary;
    const v = verdict(r.check);
    out.push(
      h(
        'section',
        { class: 'card' },
        h('h3', {}, t('Dépouillement — {code}', { code: t(r.code.label) })),
        h('div', { class: `verdict ${v.ok ? 'ok' : 'ko'}` }, `${v.ok ? '✔' : '✘'} ${v.text}`, h('small', {}, `${r.check.rows.length ? ` — ${t('taux maximal {r}', { r: fmt(s.maxRatio, 2) })}${s.covered ? ` (${coveredText(r.code, s)})` : ''}` : ''}${v.detail ? ` — ${v.detail}` : ''}`)),
        s.governing.length > 0 &&
        h(
          'table',
          { class: 'grid compact' },
          h('thead', {}, h('tr', {}, th(t('Critère')), th(t('Cas')), th(t('Nœud')), th('σ', true), th(t('Adm.'), true), th(t('Taux'), true))),
          h(
            'tbody',
            {},
            s.governing.map((g) =>
              h(
                'tr',
                {
                  class: `clickable${st.display.mode === `ratio:${g.eq}` ? ' sel' : ''}`,
                  title: 'Afficher cette équation dans la vue et dans « Vérification code »',
                  // équation affichée dans la vue et le tableau du bas ; le détail du calcul reste dans « Vérification code »
                  onclick: () =>
                    app.setUi((s0) => {
                      s0.display.mode = `ratio:${g.eq}`;
                      s0.filter.eq = g.eq;
                      s0.bottomTab = 'code';
                      s0.bottomOpen = true;
                      s0.selected = g.node;
                    }),
                  onmouseenter: () => app.highlight(rowHighlight(g)),
                  onmouseleave: () => app.highlight(null),
                },
                h('td', {}, g.eqLabel),
                h('td', {}, g.case),
                h('td', {}, g.node),
                h('td', { class: 'num' }, fmt(g.stress, g.unit === 'mm' ? 2 : 1)),
                h('td', { class: 'num' }, fmt(g.allow, g.unit === 'mm' ? 2 : 1)),
                h('td', { class: 'num' }, h('span', { class: 'pill', style: { background: ratioColor(g.ratio) } }, fmt(g.ratio, 2))),
              ),
            ),
          ),
        ),
      ),
    );
  }
  if (r.modal) {
    const sets = modalSetsOf(r);
    const tot = r.modal.totalMass;
    const seis = r.cases.find((c) => c.info?.method === 'spectral');
    const tableOf = ({ modal, prefix }) => {
      const sums = modalSums(modal);
      const shown = modal.modes.slice(0, 12);
      const pct = (v, d) => fmt((100 * v) / (modal.totalMass[d] || 1), 1);
      return h(
        'table',
        { class: 'grid compact' },
        h('thead', {}, h('tr', {}, th(t('Mode')), th('f (Hz)', true), th('%X', true), th('%Y', true), th('%Z', true), th(''))),
        h(
          'tbody',
          {},
          shown.map((md, k) =>
            h(
              'tr',
              {},
              h('td', {}, k + 1),
              h('td', { class: 'num' }, fmt(md.freq, 2)),
              [0, 1, 2].map((d) => h('td', { class: 'num' }, pct(md.effMass[d], d))),
              h('td', {}, h('button', { class: 'small ghost', onclick: () => app.setDisplay(`mode:${prefix}${k}`) }, t('voir'))),
            ),
          ),
          modal.modes.length > shown.length ? h('tr', {}, h('td', { colspan: 6, class: 'muted' }, t('… {n} autres modes (onglet « Modes propres »)', { n: modal.modes.length - shown.length }))) : null,
          h('tr', { class: 'total' }, h('td', {}, t('Σ {n} modes', { n: modal.modes.length })), h('td', {}), [0, 1, 2].map((d) => h('td', { class: 'num' }, pct(sums.eff[d], d))), h('td', {})),
          h('tr', { class: 'muted' }, h('td', { colspan: 2 }, t('Masse sur supports rigides')), [0, 1, 2].map((d) => h('td', { class: 'num' }, pct(sums.supported[d], d))), h('td', {})),
        ),
      );
    };
    out.push(
      h(
        'section',
        { class: 'card' },
        h('h3', {}, t('Analyse modale')),
        h('p', {}, h('b', {}, t('Masse globale du système : {m} kg', { m: fmt(tot[0] * 1000, 0) })), h('small', { class: 'muted' }, ` ${t('(tube, fluide, calorifuge et masses ponctuelles)')}`)),
        h('p', { class: 'muted' }, t('Les % sont les masses modales effectives (masses participantes) de chaque mode, rapportées à la masse globale, pour chaque direction d’excitation.')),
        seis ? h('p', { class: 'muted' }, t('{n} mode(s) sous {f} Hz retenus ; {dirs}.', { n: seis.info.modesUsed, f: seis.info.cutoff, dirs: Object.entries(seis.info.directions).map(([d, v]) => t('{d} : {p} % de masse modale', { d, p: fmt(100 * v.captured, 0) })).join(', ') })) : null,
        r.modalSets ? h('p', { class: 'help' }, t(TRANSIENT_MODES_HELP)) : null,
        sets.flatMap((set) => [set.label ? h('p', {}, h('b', {}, t('Modes — {set}', { set: set.label }))) : null, tableOf(set)]),
      ),
    );
  }
  return h('div', {}, out);
}

// ------------------------------------------------------------ tableaux du bas
export const BOTTOM_TABS = [
  ['code', 'Vérification code'],
  ['disp', 'Déplacements'],
  ['supports', 'Efforts sur supports'],
  ['forces', 'Efforts internes'],
  ['modes', 'Modes propres'],
];

export function renderBottom(app) {
  const st = app.state;
  const r = st.result;
  if (!r) return h('p', { class: 'muted pad' }, t('Les tableaux de résultats apparaîtront ici après le calcul.'));
  const f = st.filter;
  const cases = displayCases(r);
  if (!cases.find((c) => c.id === f.case)) f.case = cases[0]?.id;
  const c = cases.find((x) => x.id === f.case);
  const caseSel = h(
    'select',
    { onchange: (e) => app.setUi(() => (f.case = e.target.value)) },
    cases.map((x) => h('option', { value: x.id, selected: x.id === f.case }, `${x.id} — ${x.label}${x.signed ? '' : ` ${t('(enveloppe)')}`}`)),
  );
  const internalChk = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.internal, onchange: (e) => app.setUi(() => (f.internal = e.target.checked)) }), ` ${t('nœuds internes')}`);
  // repère de présentation des déplacements et efforts sur supports
  const local = f.frame === 'local';
  const ax = frameAxes(local);
  const cu = c && (local ? c.uLocal : c.u);
  const cs = c && (local ? c.supportLoadsLocal : c.supportLoads);
  const frameSel = h(
    'select',
    { title: LOCAL_FRAME_HELP, onchange: (e) => app.setUi(() => (f.frame = e.target.value)) },
    h('option', { value: 'global', selected: !local }, t('Repère global (X, Y, Z)')),
    h('option', { value: 'local', selected: local }, t('Repère local (U, V, W)')),
  );
  const nodeOk = (label) => {
    const n = r.mesh.nodes[r.mesh.nodeIndex.get(label)];
    return f.internal || n?.kind !== 'internal';
  };
  switch (st.bottomTab) {
    case 'code':
      return codeTable(app, r, nodeOk, internalChk);
    case 'disp':
      return h(
        'div',
        {},
        h('div', { class: 'toolbar' }, caseSel, internalChk, frameSel, c && !c.signed ? h('span', { class: 'muted' }, t('Valeurs enveloppes (non signées).')) : null),
        simpleTable(
          [t('Nœud'), ...ax.map((a) => `D${a} (mm)`), ...ax.map((a) => `R${a} (°)`)],
          r.mesh.nodes
            .map((n, i) => ({ n, i }))
            .filter(({ n }) => nodeOk(n.label))
            .map(({ n, i }) => [n.label, ...[0, 1, 2].map((d) => fmt(cu[i * 6 + d], 2)), ...[3, 4, 5].map((d) => fmt((cu[i * 6 + d] * 180) / Math.PI, 3))]),
          (row) => app.select(row[0]),
          undefined,
          (row) => app.highlight(row ? { node: row[0], frame: local } : null),
        ),
      );
    case 'supports':
      return h(
        'div',
        {},
        h(
          'div',
          { class: 'toolbar' },
          caseSel,
          frameSel,
          h('span', { class: 'muted' }, local ? t('Efforts exercés par la tuyauterie sur le support (repère local U, V, W du nœud). Clic sur une ligne : tous les cas et combinaisons.') : t('Efforts exercés par la tuyauterie sur le support (repère global). Clic sur une ligne : tous les cas et combinaisons.')),
        ),
        simpleTable(
          [t('Nœud'), t('Repère'), t('Type'), ...ax.map((a) => `F${a} (N)`), ...ax.map((a) => `M${a} (N·m)`)],
          // un nœud à plusieurs supports : ligne de bilan (somme), puis une ligne par support
          supportGroups(r.mesh).flatMap(({ node, ks }) => {
            const label = r.mesh.nodes[node].label;
            const cells = (v) => [...[0, 1, 2].map((d) => fmt(v[d], 0)), ...[3, 4, 5].map((d) => fmt(v[d] / 1000, 0))];
            const one = (k, sub) => {
              const s = r.mesh.supports[k];
              return Object.assign([sub ? '' : label, sub ? `↳ ${s.label}` : s.label, (SUPPORT_KINDS[s.kind] ? t(SUPPORT_KINDS[s.kind].label) : s.kind), ...cells(cs.slice(k * 6, k * 6 + 6))], { k, node: label, cls: sub ? 'sub' : '' });
            };
            if (ks.length === 1) return [one(ks[0], false)];
            const sum = [0, 1, 2, 3, 4, 5].map((d) => ks.reduce((acc, k) => acc + cs[k * 6 + d], 0));
            const total = Object.assign([label, ks.map((k) => r.mesh.supports[k].label).join(' + '), t('Bilan de {n} supports', { n: ks.length }), ...cells(sum)], { ks, node: label, cls: 'group' });
            return [total, ...ks.map((k) => one(k, true))];
          }),
          (row) => {
            app.select(row.node);
            if (row.ks) openNodeSupports(r, row.ks, local);
            else openSupportResults(r, row.k, local);
          },
          undefined,
          (row) => app.highlight(row ? { node: row.node, frame: local } : null),
        ),
      );
    case 'forces':
      return h(
        'div',
        {},
        h('div', { class: 'toolbar' }, caseSel, internalChk, h('span', { class: 'muted' }, t('Repère local : N axial (+ traction), Mt torsion, Mf flexion, M résultant. Clic sur une ligne : tous les cas et combinaisons.'))),
        simpleTable(
          [t('Élément'), t('Nœud'), 'N (N)', 'Vy (N)', 'Vz (N)', 'Mt (N·m)', 'Mf (N·m)', t('M rés. (N·m)')],
          r.mesh.elements.flatMap((e, ie) =>
            [0, 1]
              .filter((end) => nodeOk(r.mesh.nodes[end ? e.n2 : e.n1].label))
              .map((end) => {
                const o = ie * 12 + end * 6;
                const sg = c.signed ? (end ? 1 : -1) : 1;
                const v = Array.from(c.elemForces.slice(o, o + 6), (x) => sg * x);
                return Object.assign([e.label, r.mesh.nodes[end ? e.n2 : e.n1].label, fmt(v[0], 0), fmt(v[1], 0), fmt(v[2], 0), fmt(v[3] / 1000, 1), fmt(Math.hypot(v[4], v[5]) / 1000, 1), fmt(Math.hypot(v[3], v[4], v[5]) / 1000, 1)], { ie, end });
              }),
          ),
          (row) => {
            app.select(row[1]);
            openForceResults(r, row.ie, row.end);
          },
          undefined,
          (row) => app.highlight(row ? { elems: [row.ie], node: row[1] } : null),
        ),
      );
    case 'modes': {
      if (!r.modal) return h('p', { class: 'muted pad' }, t('Pas d’analyse modale (aucun cas sismique spectral actif).'));
      const tot = r.modal.totalMass;
      const tableOf = ({ modal, prefix }) => {
        const cum = [0, 0, 0];
        const sums = modalSums(modal);
        const pct = (v, d) => fmt((100 * v) / (modal.totalMass[d] || 1), 1);
        const totalRow = ['Σ', '', '', '', '', '', ...sums.eff.map(pct), ...sums.eff.map(pct)];
        totalRow.total = true;
        const supRow = [t('Supports rigides'), '', '', '', '', '', ...sums.supported.map(pct), '', '', ''];
        supRow.total = true;
        return simpleTable(
          [t('Mode'), 'f (Hz)', 'T (s)', 'Γx', 'Γy', 'Γz', '%X', '%Y', '%Z', 'ΣX %', 'ΣY %', 'ΣZ %'],
          modal.modes.map((md, k) => {
            md.effMass.forEach((v, d) => (cum[d] += v));
            return [k + 1, fmt(md.freq, 3), fmt(1 / md.freq, 4), ...md.gamma.map((g) => fmt(g, 4)), ...md.effMass.map(pct), ...cum.map(pct)];
          }).concat([totalRow, supRow]),
          (row) => !row.total && app.setDisplay(`mode:${prefix}${row[0] - 1}`),
        );
      };
      return h(
        'div',
        {},
        h('p', {}, h('b', {}, t('Masse globale du système : {m} kg', { m: fmt(tot[0] * 1000, 0) })), h('span', { class: 'muted' }, ` — ${t(MODES_NOTE)}`)),
        r.modalSets ? h('p', { class: 'help' }, t(TRANSIENT_MODES_HELP)) : null,
        modalSetsOf(r).flatMap((set) => [set.label ? h('p', {}, h('b', {}, t('Modes — {set}', { set: set.label }))) : null, tableOf(set)]),
      );
    }
    default:
      return h('div');
  }
}

/** Libellé de l'état d'un contact calculé par le solveur non linéaire. */
export function contactStateText(c, st) {
  const mm = (v) => `${fmt(Math.abs(v), 2)} mm`;
  const N = (v) => `${fmt(Math.abs(v), 0)} N`;
  switch (st.status) {
    case 'contact':
      return t('en contact ({f})', { f: N(st.force) });
    case 'lifted':
      return t('décollé ({d})', { d: mm(st.d) });
    case 'open': {
      // jeu du côté où se fait le déplacement ; un côté sans butée reste libre
      const limit = st.d >= 0 ? c.d2 : -c.d1;
      if (!Number.isFinite(limit)) return t('libre de ce côté ({d})', { d: mm(st.d) });
      return c.d2 === -c.d1 ? t('ouvert ({d} sur {lim})', { d: mm(st.d), lim: mm(limit) }) : t('ouvert ({d} sur {lim} côté {side})', { d: mm(st.d), lim: mm(limit), side: st.d >= 0 ? '+' : '−' });
    }
    case 'closedPlus':
      return t('fermé côté + ({f})', { f: N(st.force) });
    case 'closedMinus':
      return t('fermé côté − ({f})', { f: N(st.force) });
    case 'stopHigh':
      return t('butée haute ({f})', { f: N(st.force) });
    case 'stopLow':
      return t('butée basse ({f})', { f: N(st.force) });
    case 'held':
      return t('actif ({f})', { f: N(st.force) });
    default:
      return t('libre ({d})', { d: mm(st.d) });
  }
}

/** Libellé du frottement d'un support dans un état calculé : glissement (force à la limite) ou adhérence. */
export function frictionStateText(f) {
  const N = (v) => `${fmt(Math.abs(v), 0)} N`;
  if (!f.active) return t('sans objet (contact inactif)');
  if (!(f.limit > 1e-6)) return t('nul (support déchargé)');
  return f.slip ? t('glisse ({f}, {d} mm)', { f: N(f.force), d: fmt(f.delta, 2) }) : t('adhère ({f} pour {lim} admis)', { f: N(f.force), lim: N(f.limit) });
}

// libellés traduits à l'affichage (contactKindText)
const CONTACT_KINDS = { rest: t('appui simple'), gap: t('jeu'), stop: t('butées du ressort'), fixed: t('blocage') };
const axisName = (d) => ['X', 'Y', 'Z'].find((_, i) => Math.abs(Math.abs(d[i]) - 1) < 1e-6) ?? t('biais');
/** Jeux d'une direction, côté − puis côté + (mm) : « 5 » s'ils sont égaux, « −2 / +5 », « − libre / +3 ». */
export function gapText(minus, plus) {
  if (minus === plus) return `${fmt(minus, 2)} mm`;
  const side = (g, sign) => (Number.isFinite(g) ? `${sign}${fmt(g, 2)}` : `${sign} ${t('libre')}`);
  return `${side(minus, '−')} / ${side(plus, '+')} mm`;
}
/** Nature d'un contact pour les tableaux : type, direction, et jeux s'ils diffèrent d'un côté à l'autre. */
function contactKindText(c, kinds = CONTACT_KINDS) {
  if (c.kind !== 'gap' && c.kind !== 'fixed') return t(kinds[c.kind]);
  return `${t(kinds[c.kind])} ${axisName(c.dir)}${c.kind === 'gap' && c.d2 !== -c.d1 ? ` (${gapText(-c.d1, c.d2)})` : ''}`;
}

/**
 * Lignes du tableau d'état des contacts : [support, nature, état par état calculé…],
 * contacts puis frottement des supports frottants. `changed` (non énumérable dans le
 * tableau rendu) signale les lignes à mettre en valeur.
 */
export function contactRows(r) {
  const { contacts, states } = r.nonlinear;
  const name = (k) => `${r.mesh.supports[k].label} (${r.mesh.nodes[r.mesh.supports[k].node].label})`;
  const rows = contacts.map((c, i) => {
    const row = [name(c.support), contactKindText(c), ...states.map((st) => contactStateText(c, st.contacts[i]))];
    const st = states.map((x) => x.contacts[i].status);
    row.changed = new Set(st).size > 1 || st.some((x) => ['lifted', 'closedPlus', 'closedMinus', 'stopHigh', 'stopLow'].includes(x));
    return row;
  });
  // un frottement par contact frottant : la nature du contact est précisée quand le support en a plusieurs
  const several = (f) => states[0].friction.filter((x) => x.support === f.support).length > 1;
  (states[0]?.friction ?? []).forEach((f0, j) => {
    const row = [name(f0.support), `${t('frottement')} μ = ${fmt(f0.mu, 2)}${several(f0) ? ` — ${contactKindText(contacts[f0.contact])}` : ''}`, ...states.map((st) => frictionStateText(st.friction[j]))];
    row.changed = states.some((st) => st.friction[j].active && st.friction[j].slip && st.friction[j].limit > 1e-6);
    rows.push(row);
  });
  return rows;
}

/**
 * Configurations de service où le poids est vérifié à part (solveur non linéaire) : une phrase par
 * configuration, avec les contacts dont l'état diffère de l'état froid.
 */
export function configurationTexts(r) {
  const { contacts, configurations = [] } = r.nonlinear ?? {};
  const name = (c) => `${r.mesh.supports[c.support].label}${c.kind === 'gap' || c.kind === 'fixed' ? ` ${axisName(c.dir)}` : ''}`;
  const change = ({ contact, to }) => {
    const c = contacts[contact];
    switch (to) {
      case 'lifted':
        return t('{s} retiré (décollé)', { s: name(c) });
      case 'open':
        return t('{s} retiré (jeu ouvert)', { s: name(c) });
      case 'closedPlus':
      case 'closedMinus':
        return t('{s} actif (jeu fermé)', { s: name(c) });
      case 'contact':
        return t('{s} actif (en contact)', { s: name(c) });
      case 'stopHigh':
        return t('{s} en butée haute', { s: name(c) });
      case 'stopLow':
        return t('{s} en butée basse', { s: name(c) });
      default:
        return t('{s} hors butée', { s: name(c) });
    }
  };
  return configurations.map((cf) => t('{id} : poids seul, supports dans leur état de {states} — {changes}', { id: cf.id, states: cf.states.join(', '), changes: cf.changes.map(change).join(', ') }));
}

/**
 * Solveur temporel : où est passé le temps de calcul, et comment les jeux d'accélérogrammes ont été
 * calculés (tâches de fond menées de front, ou sur la page quand elles ne sont pas disponibles).
 */
export function timingText(r) {
  const runs = [...new Set(r.cases.filter((c) => c.info?.method === 'timeHistory' && c.info.timing).map((c) => c.info))];
  if (!runs.length) return '';
  const s = (ms) => `${fmt(ms / 1000, 1)} s`;
  const sets = runs.reduce((n, i) => n + i.accelerograms, 0);
  const work = t('Solveur temporel : {n} jeu(x), {gen} de génération des accélérogrammes et {int} d’intégration (temps cumulés des jeux)', { n: sets, gen: s(runs.reduce((acc, i) => acc + i.timing.signals, 0)), int: s(runs.reduce((acc, i) => acc + i.timing.integration, 0)) });
  const b = r.background;
  if (!b) return `${work}.`;
  return b.tasks > 0
    ? `${work} ; ${t('{n} tâche(s) de fond menée(s) de front, {cores} cœur(s) annoncé(s) par le navigateur.', { n: b.tasks, cores: b.cores || '?' })}`
    : `${work} ; ${t('calculés sur la page, les tâches de fond n’étant pas disponibles dans ce navigateur.')}`;
}

/**
 * Résumé d'un cas sismique calculé dans le temps (solveur temporel), commun à l'écran et à la
 * note : phrases, tableau de compatibilité des accélérogrammes, tableau des contacts.
 */
export function timeHistorySummary(r, c) {
  const i = c.info;
  const name = (k) => `${r.mesh.supports[k].label} (${r.mesh.nodes[r.mesh.supports[k].node].label})`;
  const n = i.accelerograms;
  const states = i.states.flat();
  const imported = i.source === 'imported';
  const factor = i.factor !== 1 ? fmt(i.factor, 3) : null;
  const origin = imported
    ? t(factor ? '{n} jeu(x) d’accélérogrammes importés ({names}), composantes appliquées ensemble (corrélation ≤ {corr}), multipliés par {factor}, calcul sur {dur} s (le plus long signal suivi de quelques secondes de sol immobile).' : '{n} jeu(x) d’accélérogrammes importés ({names}), composantes appliquées ensemble (corrélation ≤ {corr}), calcul sur {dur} s (le plus long signal suivi de quelques secondes de sol immobile).', { n, names: (i.names ?? []).join(' ; '), corr: fmt(i.correlation, 2), factor, dur: fmt(i.duration, 1) })
    : t(factor ? '{n} jeux d’accélérogrammes artificiels de {dur} s, à trois composantes indépendantes appliquées ensemble (corrélation ≤ {corr}), compatibles avec les spectres du cas multipliés par {factor}.' : '{n} jeux d’accélérogrammes artificiels de {dur} s, à trois composantes indépendantes appliquées ensemble (corrélation ≤ {corr}), compatibles avec les spectres du cas.', { n, dur: fmt(i.duration, 0), corr: fmt(i.correlation, 2), factor });
  const fit = i.fitDamping
    ? ` ${t(imported ? 'Spectres donnés à {xi} % d’amortissement : signaux contrôlés à cet amortissement, modes calculés avec celui du cas.' : 'Spectres donnés à {xi} % d’amortissement : signaux ajustés et contrôlés à cet amortissement, modes calculés avec celui du cas.', { xi: fmt(i.fitDamping, 1) })}`
    : '';
  const result = t(i.rule === 'mean' ? 'Résultat : moyenne des maxima des {n} jeux' : 'Résultat : valeur la plus défavorable des {n} jeux', { n });
  const text =
    `${t('Expérimental.')} ${origin}${fit} ${result}` +
    (states.length > 1 ? t(', enveloppe des séismes partant de chaque état statique ({states})', { states: states.join(', ') }) : '') +
    t('. C’est la variation maximale autour de l’état de départ, sans signe : elle se cumule au poids comme une réponse spectrale. Sans frottement.');
  const base =
    t('Base de calcul : {modes} mode(s) sous {cutoff} Hz de la tuyauterie dans son état de départ (contacts dans leur état statique) et {corr} vecteur(s) de correction (réponse statique des modes non retenus, réponse locale aux chocs) ; amortissement modal du cas ; pas de temps {dt} ms', { modes: i.modesUsed, cutoff: fmt(i.cutoff, 0), corr: i.corrections, dt: fmt(1000 * i.dt, 2) }) +
    (i.substeps > 1 ? t(', {n} fois plus fin tant qu’un contact est hors de son état de départ ({k} intervalle(s) repris) ; énergie créée ou perdue par l’intégration des chocs : {e} % du maximum de la réponse.', { n: i.substeps, k: i.refined, e: fmt(100 * i.energy, 2) }) : '.') +
    (i.contacts.some((s) => s.rigid) ? ` ${t('Support à contact rigide (sans raideur saisie) : raideur de contact de {k} N/mm sous séisme.', { k: fmt(Math.max(...i.contacts.filter((s) => s.rigid).map((s) => s.stiffness)), 0) })}` : '');
  // rapport maximal : sa fréquence est donnée quand il dépasse la valeur visée
  const hz = (f) => `${fmt(f, f < 10 ? 1 : 0)} Hz`;
  const directions = Object.entries(i.directions).map(([d, v]) =>
    v.checked === false
      ? [d, `${fmt(100 * v.captured, 0)} %`, '—', fmt(v.pga, 3), t('non contrôlé (pas de spectre)'), '—', '—']
      : [
          d,
          `${fmt(100 * v.captured, 0)} %`,
          fmt(v.zpa, 3),
          fmt(v.pga, 3),
          `${fmt(v.ratioMin, 2)} / ${fmt(v.ratioMean, 2)} / ${fmt(v.ratioMax, 2)}${v.ratioMax > MATCH.maxRatio + 0.005 && v.ratioAt ? ` ${t('(vers {f})', { f: hz(v.ratioAt) })}` : ''}`,
          v.average ? `${fmt(v.average.min, 2)} / ${fmt(v.average.max, 2)}${v.average.run > MATCH.window - 1 ? ` ${t('({n} fréq. de suite sous le spectre)', { n: v.average.run })}` : ''}` : '—',
          v.psdMean != null ? `${fmt(v.psdMean, 2)}${v.psdMean < PSD.ratio ? ` ${t('(vers {f})', { f: hz(v.psdMeanAt) })}` : ''} — ${t('pire signal {r}', { r: fmt(v.psdMin, 2) })}` : '—',
        ],
  );
  // caractéristiques des signaux (SRP 3.7.1) : phase forte, rapports V/A et AD/V², vitesse et déplacement
  const range = (x, dec) => (x ? (Math.abs(x[1] - x[0]) < 0.5 * 10 ** -dec ? fmt(x[0], dec) : t('{a} à {b}', { a: fmt(x[0], dec), b: fmt(x[1], dec) })) : '—');
  const motions = Object.entries(i.directions)
    .filter(([, v]) => v.strongMin != null)
    .map(([d, v]) => [
      d,
      range([v.strongMin, v.strongMax], 1),
      range(v.va && [100 * v.va[0], 100 * v.va[1]], 0),
      range(v.adv2, 1),
      fmt(100 * v.pgv * i.factor, 1),
      fmt(100 * v.pgd * i.factor, 1),
      `${fmt(v.totalMin, 1)} s / ${fmt(v.nyquistMin, 0)} Hz`,
    ]);
  // sous la bande utile (déduite de la forme du spectre), le spectre demandé peut être très dépassé :
  // il y décroît plus vite qu'un signal ne peut le suivre ; signalé à part
  const byDir = i.usefulByDir ?? Object.fromEntries(Object.keys(i.directions).map((d) => [d, (i.useful ?? i.band)[0]]));
  const cut = Object.entries(byDir).filter(([, f]) => f > i.band[0] * 1.001);
  const outside = Object.entries(i.directions).filter(([d, v]) => v.ratioMaxAll > Math.max(MATCH.maxRatio, v.ratioMax) + 0.005 && v.ratioAtAll < (byDir[d] ?? i.band[0]));
  const bandNote = cut.length
    ? ` ${t('Minimum : de {a} à {b} Hz. Moyenne et maximum : sur la bande utile, à partir de {from} : en dessous, le spectre demandé décroît plus vite qu’un signal ne peut le suivre.', { a: fmt(i.band[0], 1), b: fmt(i.band[1], 0), from: cut.map(([d, f]) => t('{f} en {d}', { f: hz(f), d })).join(', ') })}` +
      (outside.length ? ` ${t('Il y est dépassé jusqu’à {r} fois.', { r: fmt(Math.max(...outside.map(([, v]) => v.ratioMaxAll)), 1) })}` : '')
    : ` ${t('De {a} à {b} Hz.', { a: fmt(i.band[0], 1), b: fmt(i.band[1], 0) })}`;
  const contacts = i.contacts.map((s) => {
    const law = r.nonlinear?.contacts[s.index];
    return [name(s.support), law ? contactKindText(law) : t(CONTACT_KINDS[s.kind]), [...new Set(s.status0.map((st) => (STATUS_TEXT[st] ? t(STATUS_TEXT[st]) : st)))].join(' / '), s.changes ? String(s.changes) : t('aucun'), `${fmt(s.maxForce, 0)} N`];
  });
  return {
    title: t('Séisme {id} — calcul temporel', { id: c.id }),
    text,
    base,
    directionHead: [t('Dir.'), t('Masse modale'), 'ZPA (g)', 'Max. (g)', t('Spectre obtenu / demandé, par signal'), t('Spectre moyen des jeux / demandé (min. / max.)'), t('Densité / cible (min., moyenne des jeux)')],
    motionHead: [t('Dir.'), t('Phase forte (s)'), t('V/A (cm/s par g)'), 'AD/V²', t('Vitesse max. (cm/s)'), t('Déplacement max. (cm)'), t('Durée / Nyquist (min.)')],
    motions,
    motionNote: t('Caractéristiques des signaux (USNRC SRP 3.7.1) : phase forte, de 5 à 75 % de l’intensité d’Arias (6 s au moins) ; rapports V/A et AD/V² (A, V, D : accélération, vitesse et déplacement maximaux du sol), à comparer aux valeurs caractéristiques des séismes de contrôle (RG 1.208, annexe D) ; durée totale (20 s au moins) et fréquence de Nyquist (50 Hz au moins) des signaux. Le calcul n’utilise que l’accélération : vitesse et déplacement sont donnés pour contrôle.'),
    directionNote:
      t('ZPA : accélération à période nulle du spectre demandé. Max. : plus grande accélération des signaux. Spectre obtenu / demandé : spectre de réponse des signaux rapporté au spectre demandé (minimum / moyenne / maximum), contrôlé sur 100 fréquences par décade ;') +
      ' ' +
      (imported
        ? t('critères : jamais plus de 10 % sous le spectre demandé, ni sous lui sur plus de {n} fréquences de suite, au plus {p} % au-dessus.', { n: MATCH.window - 1, p: Math.round(100 * (MATCH.maxRatio - 1)) })
        : t('le spectre des signaux n’est jamais plus de 10 % sous le spectre demandé, ni sous lui sur plus de {n} fréquences de suite.', { n: MATCH.window - 1 })) +
      bandNote +
      ` ${t('Spectre moyen des jeux : moyenne, fréquence par fréquence, des spectres des signaux ; avec quatre jeux ou plus, ces critères peuvent porter sur lui (USNRC SRP 3.7.1, option 2) ; maximum compté là où la tuyauterie répond.')}` +
      ` ${t('Densité / cible : plus petit rapport de la densité spectrale de puissance des signaux (phase forte, moyenne sur ±20 % en fréquence) à une densité cible compatible avec le spectre, de {band}, pour la moyenne des jeux ; {p} % au moins demandés (USNRC SRP 3.7.1, annexe B ; avec plusieurs jeux, le critère porte sur leur moyenne, option 2). Le pire signal est donné pour information.', { band: psdBandText(i), p: Math.round(100 * PSD.ratio) })}`,
    directions,
    contactHead: [t('Support'), t('Contact'), t('Au départ'), t('Changements d’état'), t('Effort max. (statique + séisme)')],
    contacts,
  };
}

/** Bande du contrôle de densité, par direction si elle diffère. */
function psdBandText(i) {
  const bands = Object.entries(i.directions).filter(([, v]) => v.psdBand).map(([d, v]) => [d, t('{a} à {b} Hz', { a: fmt(v.psdBand[0], 1), b: fmt(v.psdBand[1], 0) })]);
  const same = new Set(bands.map(([, txt]) => txt)).size <= 1;
  return same ? bands[0]?.[1] ?? '—' : bands.map(([d, txt]) => t('{f} en {d}', { f: txt, d })).join(', ');
}

// traduit à l'affichage
const STATUS_TEXT = { contact: t('en contact'), lifted: t('décollé'), open: t('ouvert'), closedPlus: t('fermé côté +'), closedMinus: t('fermé côté −'), free: t('hors butée'), stopHigh: t('en butée haute'), stopLow: t('en butée basse'), held: t('actif') };

/** Carte d'un cas sismique du solveur temporel. */
function timeHistoryCard(r, c, app) {
  const s = timeHistorySummary(r, c);
  const grid = (head, rows) => h('table', { class: 'grid compact' }, h('thead', {}, h('tr', {}, head.map((x) => th(x)))), h('tbody', {}, rows.map((row) => h('tr', {}, row.map((v) => h('td', {}, v))))));
  return h(
    'section',
    { class: 'card' },
    h('h3', {}, s.title),
    h('p', { class: 'help' }, s.text),
    grid(s.directionHead, s.directions),
    h('p', { class: 'help' }, s.directionNote),
    s.motions.length ? grid(s.motionHead, s.motions) : null,
    s.motions.length ? h('p', { class: 'help' }, s.motionNote) : null,
    app && c.info.source !== 'imported' ? h('div', { class: 'toolbar' }, h('button', { onclick: () => app.exportSignals?.(c.base) }, t('⇩ exporter les accélérogrammes (CSV)'))) : null,
    h('p', { class: 'help' }, s.base),
    s.contacts.length ? grid(s.contactHead, s.contacts) : h('p', { class: 'muted' }, t('Aucun support à contact : réponse linéaire, à comparer au calcul spectral du solveur linéaire.')),
  );
}

/** Carte « État des contacts » des solveurs non linéaire et temporel : un état par colonne. */
function contactCard(r) {
  const { contacts, states } = r.nonlinear;
  const rubbing = (states[0]?.friction ?? []).length > 0;
  // solveur temporel : le séisme part de ces états, chaque contact gardant sa loi
  const history = r.cases.some((c) => c.info?.method === 'timeHistory');
  const seismic = history ? t('séisme calculé dans le temps à partir de ces états (carte suivante), sans frottement') : rubbing ? t('séisme linéaire, tous supports actifs, sans frottement') : t('séisme linéaire, tous supports actifs');
  return h(
    'section',
    { class: 'card' },
    h('h3', {}, history ? t('État des contacts avant séisme — solveur temporel') : t('État des contacts — solveur non linéaire')),
    h(
      'p',
      { class: 'help' },
      t('Expérimental. États calculés : {states}.', { states: states.map((st) => t(st.iterations > 1 ? '{name} ({n} itérations)' : '{name} ({n} itération)', { name: st.name, n: st.iterations })).join(', ') }) +
        ' ' +
        (rubbing ? t('Frottement : force opposée au déplacement depuis la position de montage, μ fois la réaction du support quand il glisse ; {seismic}.', { seismic }) : t('Sans frottement ; {seismic}.', { seismic })),
    ),
    contacts.length
      ? h(
          'table',
          { class: 'grid compact' },
          h('thead', {}, h('tr', {}, th(t('Support')), th(t('Contact')), ...states.map((st) => th(st.name)))),
          h('tbody', {}, contactRows(r).map((row) => h('tr', { class: row.changed ? 'sel' : '' }, row.map((v) => h('td', {}, v))))),
        )
      : h('p', { class: 'muted' }, t('Aucun support à contact (appui simple, jeu, butée de support à ressort, frottement) : résultats identiques à ceux du solveur linéaire.')),
    ...(configurationTexts(r).length
      ? [
          h(
            'p',
            { class: 'help' },
            t('Le supportage change entre l’état froid et le service : les équations du code où le poids intervient sont vérifiées aussi avec le poids recalculé dans la configuration de service (contacts figés, effets thermiques exclus, sans frottement).'),
          ),
          h('ul', { class: 'help' }, configurationTexts(r).map((x) => h('li', {}, x))),
        ]
      : []),
  );
}

const MAX_ROWS = 200; // lignes affichées par défaut (les plus chargées si tri par taux)

function codeTable(app, r, nodeOk, internalChk) {
  if (!r.check) return h('p', { class: 'muted pad' }, t('Aucun code sélectionné.'));
  const f = app.state.filter;
  const eqs = [...new Set(r.check.rows.map((x) => x.eq))];
  if (!eqs.includes(f.eq)) f.eq = eqs[0];
  const rows = r.check.rows.filter((x) => x.eq === f.eq && nodeOk(x.node) && (!f.failOnly || x.ratio > 1));
  if (f.sort) rows.sort((a, b) => b.ratio - a.ratio);
  return h(
    'div',
    {},
    h(
      'div',
      { class: 'toolbar' },
      h('select', { onchange: (e) => app.setUi(() => (f.eq = e.target.value)) }, eqs.map((q) => h('option', { value: q, selected: q === f.eq }, eqName(r.code, q)))),
      internalChk,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.sort, onchange: (e) => app.setUi(() => (f.sort = e.target.checked)) }), ` ${t('trier par taux')}`),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.failOnly, onchange: (e) => app.setUi(() => (f.failOnly = e.target.checked)) }), ` ${t('non conformes seulement')}`),
      // nombre de lignes du tableau : à droite, à l'écart de la case « non conformes seulement »
      h(
        'span',
        { class: 'toolbar-end' },
        h('span', { class: 'muted', title: t('Nombre de lignes du tableau pour le critère et les filtres choisis') }, t('{n} ligne(s)', { n: rows.length })),
        rows.length > MAX_ROWS && !f.all
          ? h('button', { class: 'small ghost', onclick: () => app.setUi(() => (f.all = true)) }, t('Afficher les {n} lignes', { n: rows.length }))
          : null,
      ),
    ),
    simpleTable(
      [t('Critère'), t('Cas'), t('Nœud'), t('Élément'), t('Composant'), 'σ (MPa)', t('Admissible'), t('Taux'), t('Détail')],
      rows.slice(0, f.all ? rows.length : MAX_ROWS).map((x) => Object.assign([x.eqLabel, x.case, x.node, x.elem, x.comp, fmt(x.stress, x.unit === 'mm' ? 2 : 1) + (x.unit === 'mm' ? ' mm' : ''), fmt(x.allow, x.unit === 'mm' ? 2 : 1), { ratio: x.ratio }, detailText(x)], { src: x })),
      (row) => {
        app.select(row[2]);
        openRowDetail(row.src);
      },
      (cell) => (cell && typeof cell === 'object' && 'ratio' in cell ? h('span', { class: 'pill', style: { background: ratioColor(cell.ratio) } }, fmt(cell.ratio, 2)) : cell),
      (row) => app.highlight(row ? rowHighlight(row.src) : null),
    ),
  );
}

/** Mise en évidence d'une ligne de vérification : élément et nœud du point vérifié. */
const rowHighlight = (x) => ({ elems: x.ie != null ? [x.ie] : [], node: x.node });

function detailText(x) {
  const d = x.detail ?? {};
  const parts = [];
  if (d.ii !== undefined && d.io !== undefined) parts.push(`i_i ${fmt(d.ii, 3)} · i_o ${fmt(d.io, 3)}`);
  else if (d.i !== undefined) parts.push(`i ${fmt(d.i, 3)}`);
  if (d.i75 !== undefined) parts.push(`0,75i ${fmt(d.i75, 3)}`);
  if (d.factor !== undefined && d.factor !== 1) parts.push(t('séisme × {f}', { f: fmt(d.factor, 2) }));
  if (d.MA !== undefined) parts.push(`MA ${fmt(d.MA / 1000, 0)} N·m`);
  if (d.MB !== undefined) parts.push(`MB ${fmt(d.MB / 1000, 0)} N·m`);
  if (d.MC !== undefined) parts.push(`MC ${fmt(d.MC / 1000, 0)} N·m`);
  if (d.I !== undefined && d.I !== 1) parts.push(`I ${fmt(d.I, 3)}`);
  return parts.join(' · ');
}

const MODES_NOTE = t('%X, %Y, %Z : masse modale effective (participante) de chaque mode rapportée à la masse globale ; ΣX… : cumul. La masse portée par les supports rigides ne participe à aucun mode : elle est prise en compte par la correction de masse manquante.');

/**
 * Jeux de modes propres à afficher : [{ label, prefix, modal }]. Un seul en général ; avec le solveur
 * temporel, un par configuration de départ du séisme (`prefix` distingue leurs modes : « mode:1.3 »).
 */
export function modalSetsOf(r) {
  if (!r?.modal) return [];
  if (!r.modalSets) return [{ label: '', prefix: '', modal: r.modal }];
  const many = r.modalSets.length > 1;
  return r.modalSets.map((s, j) => ({ label: s.states.length ? t('séisme parti de {states}', { states: s.states.join(', ') }) : '', states: s.states, prefix: many ? `${j}.` : '', modal: s.modal }));
}
/** Texte d'accompagnement des modes du solveur temporel. */
export const TRANSIENT_MODES_HELP = t(
  'Solveur temporel : modes de la tuyauterie dans chaque état d’où part le séisme, contacts dans leur état statique (appui en contact ou décollé, jeu ouvert ou fermé). Ce sont les modes utilisés par le calcul. Quand un contact change d’état pendant le séisme, les modes ne sont pas recalculés : le contact agit par son effort.',
);

/** Sommes des masses modales effectives (tous modes calculés) et masse sur supports rigides. */
export function modalSums(modal) {
  const eff = [0, 0, 0];
  for (const md of modal.modes) md.effMass.forEach((v, d) => (eff[d] += v));
  return { eff, supported: modal.supportedMass ?? [0, 0, 0] };
}

/** Fenêtre de détail d'une ligne de vérification : données, termes, moments, admissible. */
export function openRowDetail(row) {
  const c = row.calc;
  const num = (v, unit) => (typeof v === 'number' ? fmt(v, Math.abs(v) >= 1000 || unit === 'mm³' ? 0 : unit === '' ? 3 : 2) : v);
  const kv = (items) =>
    h('table', { class: 'grid compact kv' }, h('tbody', {}, items.map(([k, v, u]) => h('tr', {}, h('td', {}, k), h('td', { class: 'num' }, num(v, u)), h('td', { class: 'muted' }, u)))));
  const ok = row.ratio <= 1;
  showModal(
    row.eqLabel,
    [
      h('p', { class: 'muted' }, t('Nœud {node} — élément {elem} — {comp} — cas {case}', { node: row.node, elem: row.elem, comp: row.comp, case: row.case })),
      c?.formula ? h('p', {}, h('code', {}, c.formula)) : null,
      c?.items ? [h('h4', {}, t('Données et termes du calcul')), kv(c.items)] : null,
      c?.moments?.length
        ? [
            h('h4', {}, c.momentTitle ? t(c.momentTitle) : t('Moments à l’extrémité de l’élément (repère local, N·m)')),
            h(
              'table',
              { class: 'grid compact' },
              h('thead', {}, h('tr', {}, th(t('Cas')), ...(c.momentCols ?? [t('Mt (torsion)'), 'Mf,y', 'Mf,z', t('Résultant')]).map((col) => th(t(col), true)))),
              h('tbody', {}, c.moments.map((mo) => h('tr', {}, h('td', {}, mo.name), [mo.mt, mo.my, mo.mz, mo.res].map((v) => h('td', { class: 'num' }, fmt(v, 1)))))),
            ),
            c.moments.some((mo) => !mo.signed) ? h('p', { class: 'help' }, t('Séisme : composantes enveloppes (non signées) après combinaisons modale et directionnelle ; résultant calculé sur ces composantes.')) : null,
          ]
        : null,
      c?.allow ? [h('h4', {}, t('Admissible')), kv(c.allow)] : null,
      c?.note ? h('p', { class: 'help' }, c.note) : null,
      h(
        'div',
        { class: `verdict ${ok ? 'ok' : 'ko'}` },
        t('{what} = {s} {unit} ; admissible {a} {unit} ; taux {r}', { what: row.unit === 'mm' ? t('Épaisseur requise') : 'σ', s: fmt(row.stress, 2), a: fmt(row.allow, 2), unit: row.unit ?? 'MPa', r: fmt(row.ratio, 3) }),
        row.coveredBy ? ` — ${t('{eq} satisfaite en ce point', { eq: row.coveredName ?? `éq. (${row.coveredBy})` })}` : '',
      ),
    ],
    { label: t('Détail du calcul') },
  );
}

/** Contrôle d'équilibre { title, verdict, ok, head, rows, note }, commun à l'écran et à la note de calcul. */
export function equilibriumSummary(r) {
  const worst = r.equilibrium.reduce((a, b) => (b.ratio > a.ratio ? b : a));
  const forces = (v) => v.slice(0, 3).map((x) => fmt(x, 0));
  return {
    title: t('Équilibre des charges et des réactions'),
    ok: worst.ok,
    verdict: worst.ok ? t('vérifié, écart {pct} %', { pct: balanceText(worst.ratio) }) : t('non vérifié, écart {pct} %', { pct: balanceText(worst.ratio) }),
    head: [t('Cas'), ...['X', 'Y', 'Z'].map((d) => t('Charges {d} (N)', { d })), ...['X', 'Y', 'Z'].map((d) => t('Réactions {d} (N)', { d })), t('Écart (N)'), t('Écart (N·m)'), t('Écart (%)')],
    rows: r.equilibrium.map((x) => [x.id, ...forces(x.applied), ...forces(x.reactions), fmt(Math.hypot(...x.gap.slice(0, 3)), 2), fmt(Math.hypot(...x.gap.slice(3)) / 1000, 2), balanceText(x.ratio)]),
    note: t('Sommes sur toute la ligne : charges appliquées à la tuyauterie, recalculées à partir des masses et des forces saisies, et efforts des supports sur la tuyauterie. L’écart en % est rapporté à la somme des intensités ; au-delà de {limit} %, un avertissement est donné. La dilatation n’applique aucune charge : ses réactions s’équilibrent entre elles. Les cas sismiques ne sont pas concernés : leurs réactions sont des enveloppes, sans signe.', { limit: EQUILIBRIUM.limit * 100 }),
  };
}

/** Résultat du contrôle d'équilibre sur une ligne ; un clic ouvre le tableau par cas. */
function equilibriumLine(r) {
  const e = equilibriumSummary(r);
  const open = () =>
    showModal(
      e.title,
      [
        h(
          'table',
          { class: 'grid compact' },
          h('thead', {}, h('tr', {}, e.head.map((x, k) => th(x, k > 0)))),
          h('tbody', {}, e.rows.map((row) => h('tr', {}, row.map((x, k) => h('td', { class: k ? 'num' : '' }, x))))),
        ),
        h('p', { class: 'help' }, e.note),
      ],
      { wide: true },
    );
  return h('p', { class: 'muted' }, `${e.title} : `, h('button', { class: `link ${e.ok ? 'ok' : 'err'}`, title: 'Voir le détail par cas', onclick: open }, e.verdict));
}

/** Fenêtre modale (fermeture : bouton, Échap ou clic hors de la fenêtre). */
export function showModal(title, body, { label = title, wide = false } = {}) {
  document.querySelector('.modal-backdrop')?.remove();
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  const backdrop = h(
    'div',
    { class: 'modal-backdrop', onclick: (e) => e.target === backdrop && close() },
    h(
      'div',
      { class: `modal${wide ? ' wide' : ''}`, role: 'dialog', 'aria-label': label },
      h('div', { class: 'modal-head' }, h('h3', {}, title), h('button', { class: 'icon', title: t('Fermer (Échap)'), onclick: close }, '✕')),
      body,
    ),
  );
  document.body.append(backdrop);
  document.addEventListener('keydown', onKey);
}

/**
 * Résultats complets en un point (support ou extrémité d'élément) : cas
 * élémentaires, combinaisons poids + pression, + thermique, puis ± séisme
 * (valeurs min et max selon le signe du séisme) et enveloppe en valeur absolue.
 * `values(c)` rend les composantes du cas c (signées, ou enveloppe ≥ 0 pour un
 * séisme) ; `derived` : résultantes [libellé, indices des composantes].
 * Séisme du solveur temporel : le minimum et le maximum de chaque total sont ceux
 * du calcul dans le temps parti de l'état combiné (`extremes` du cas), et non
 * l'état ± l'enveloppe — un appui simple ne tire pas, un jeu ouvert à froid ne
 * reçoit pas en service le choc qu'il reçoit à froid.
 */
export function pointResults(r, values, derived = []) {
  const fe = r.cases.filter((c) => c.fe !== false);
  const W = fe.filter((c) => c.signed && c.type === 'weight');
  const T = fe.filter((c) => c.signed && c.type === 'thermal');
  const S = fe.filter((c) => !c.signed);
  const n = fe.length ? values(fe[0]).length : 0;
  const zero = () => new Array(n).fill(0);
  const add = (a, b, k = 1) => a.map((v, i) => v + k * b[i]);
  const res = (v) => derived.map(([, idx]) => Math.hypot(...idx.map((i) => v[i])));
  const vals = new Map(fe.map((c) => [c, Array.from(values(c), (v) => (c.signed ? v : Math.abs(v)))]));
  const elementary = fe.map((c) => ({ label: c.id, title: c.label, vals: vals.get(c), pm: !c.signed, der: res(vals.get(c)) }));
  const hasP = r.cases.some((c) => c.type === 'pressure');
  const wLabel = [W.map((c) => c.id).join('+'), hasP ? 'P' : ''].filter(Boolean).join('+');
  const w = W.reduce((a, c) => add(a, vals.get(c)), zero());
  // état statique de chaque base, tel que le solveur le nomme : poids seul, poids + dilatation
  const wName = W.map((c) => c.id).join('+');
  const bases = [{ label: wLabel || t('(aucun poids)'), vals: w, state: wName }, ...T.map((tc) => ({ label: `${wLabel ? `${wLabel}+` : ''}${tc.id}`, vals: add(w, vals.get(tc)), state: `${wName}${wName ? '+' : ''}${tc.id}` }))];
  const combos = bases.map((b) => ({ label: b.label, vals: b.vals, der: res(b.vals) }));
  for (const b of bases) {
    for (const s of S) {
      const sv = vals.get(s);
      const label = `${b.label}+${s.id}`;
      // solveur temporel : variations extrêmes signées du séisme parti de cet état
      const ext = s.extremes?.find((e) => e.names.includes(b.state)) ?? (s.extremes?.length === 1 ? s.extremes[0] : null);
      if (ext) {
        const lo = add(b.vals, Array.from(values(ext.lo)));
        const hi = add(b.vals, Array.from(values(ext.hi)));
        const upper = res(lo.map((v, i) => Math.max(Math.abs(v), Math.abs(hi[i]))));
        combos.push({ label: `${label} (min)`, vals: lo, der: null, seismic: true, exact: true });
        combos.push({ label: `${label} (max)`, vals: hi, der: upper, seismic: true, exact: true });
        continue;
      }
      // borne haute des résultantes : composantes cumulées en valeur absolue
      const upper = res(b.vals.map((v, i) => Math.abs(v) + sv[i]));
      combos.push({ label: `${label} (min)`, vals: add(b.vals, sv, -1), der: null, seismic: true });
      combos.push({ label: `${label} (max)`, vals: add(b.vals, sv), der: upper, seismic: true });
    }
  }
  const env = {
    label: t('Enveloppe |max|'),
    vals: zero().map((_, i) => Math.max(...combos.map((c) => Math.abs(c.vals[i])))),
    der: derived.map((_, j) => Math.max(...combos.map((c) => c.der?.[j] ?? 0))),
  };
  return { elementary, combos, env };
}

function openPointResults(title, subtitle, r, columns, values, derived, digits) {
  const { elementary, combos, env } = pointResults(r, values, derived);
  const heads = [...columns, ...derived.map(([l]) => l)];
  const cell = (v, j, pm) => h('td', { class: 'num' }, v == null ? '' : `${pm && Math.abs(v) >= 0.5 * 10 ** -digits[j] ? '±' : ''}${fmt(v, digits[j])}`);
  const line = (row, cls = '') =>
    h('tr', { class: cls, title: row.title ?? '' }, h('td', {}, row.label), row.vals.map((v, j) => cell(v, j, row.pm)), derived.map((_, j) => cell(row.der?.[j], columns.length + j, row.pm)));
  const section = (text) => h('tr', { class: 'section' }, h('td', { colspan: heads.length + 1 }, text));
  showModal(
    title,
    [
      h('p', { class: 'muted' }, subtitle),
      h(
        'div',
        { class: 'grid-wrap' },
        h(
          'table',
          { class: 'grid compact result' },
          h('thead', {}, h('tr', {}, th(t('Cas / combinaison')), heads.map((col) => th(col, true)))),
          h(
            'tbody',
            {},
            section(t('Cas élémentaires')),
            elementary.map((row) => line(row)),
            section(t('Combinaisons')),
            combos.map((row) => line(row, row.seismic ? 'seismic' : '')),
            line(env, 'total'),
          ),
        ),
      ),
      h(
        'p',
        { class: 'help' },
        combos.some((row) => row.exact)
          ? t('Séisme calculé dans le temps : la ligne du cas élémentaire est l’enveloppe non signée (±), tous états de départ confondus ; pour chaque combinaison, min et max sont les valeurs extrêmes du total pendant le séisme parti de cet état (poids seul, ou poids + dilatation), composante par composante.')
          : t('Séisme : réponse enveloppe non signée (±). Pour chaque combinaison avec séisme, min = combinaison − |séisme| et max = combinaison + |séisme|, composante par composante.'),
        ' ',
        derived.length ? `${t('Résultantes avec séisme : borne haute obtenue en cumulant les composantes en valeur absolue (affichée sur la ligne max).')} ` : '',
        t('La pression ne crée pas d’effort dans le modèle de poutre (pas d’effet de fond).'),
      ),
    ],
    { label: t('Résultats au nœud'), wide: true },
  );
}

/**
 * Support variable ou constant : précharge, raideur et variabilité thermique
 * |ΔF| / P (effort vertical dû à la dilatation rapporté à la précharge).
 */
export function hangerInfo(r, k) {
  const sup = r.mesh.supports[k];
  if (sup.kind !== 'variable' && sup.kind !== 'constant') return null;
  const vert = (c) => -(c.supportLoads[k * 6] * sup.dir[0] + c.supportLoads[k * 6 + 1] * sup.dir[1] + c.supportLoads[k * 6 + 2] * sup.dir[2]);
  const thermal = r.cases.filter((c) => c.type === 'thermal').map((c) => ({ id: c.id, dF: vert(c), v: sup.preload > 0 ? Math.abs(vert(c)) / sup.preload : null }));
  const w = r.cases.find((c) => c.type === 'weight');
  return { preload: sup.preload, k: sup.k, cold: w ? vert(w) : null, thermal };
}

function hangerText(r, k) {
  const h = hangerInfo(r, k);
  if (!h) return '';
  const sup = r.mesh.supports[k];
  const parts = [` ${t('Précharge P = {p} N', { p: fmt(h.preload, 0) })}`];
  if (sup.kind === 'variable') parts.push(t('raideur k = {k} N/mm', { k: fmt(h.k, 1) }));
  if (h.cold != null) parts.push(t('effort vertical sous poids propre {f} N', { f: fmt(h.cold, 0) }));
  for (const tc of h.thermal) parts.push(tc.v != null ? t('{id} : ΔF = {f} N, variabilité {v} %', { id: tc.id, f: fmt(tc.dF, 0), v: fmt(100 * tc.v, 1) }) : t('{id} : ΔF = {f} N', { id: tc.id, f: fmt(tc.dF, 0) }));
  const travel = [sup.travelUp != null ? t('{d} mm vers le haut', { d: fmt(sup.travelUp, 1) }) : null, sup.travelDown != null ? t('{d} mm vers le bas', { d: fmt(sup.travelDown, 1) }) : null].filter(Boolean);
  if (travel.length) parts.push(t('course disponible {travel}', { travel: travel.join(', ') }));
  return ` ${parts.join(' ; ')}.`;
}

/**
 * Supports à contact (dispositif auto-bloquant, jeu) : déplacement statique
 * suivant chaque direction libre en poids et en dilatation, bloquée en séisme
 * (course d'un auto-bloquant, jeu restant).
 */
function contactText(r, k) {
  // solveur non linéaire : état calculé de chaque contact du support, état par état
  if (r.nonlinear) {
    const mine = r.nonlinear.contacts.map((c, i) => ({ c, i })).filter(({ c }) => c.support === k);
    const snub = r.mesh.springs.some((s) => s.support === k && s.dynamicOnly && !s.gapped);
    if (!mine.length) return snub ? ` ${t('Libre en poids et en dilatation, bloqué en séisme.')}` : '';
    const kinds = { ...CONTACT_KINDS, stop: t('butées') };
    const rubs = (r.nonlinear.states[0]?.friction ?? []).map((f, n) => ({ f, n })).filter(({ f }) => f.support === k);
    const rub = rubs
      .map(({ f, n }) => ` ; ${t('frottement')}${rubs.length > 1 ? ` (${contactKindText(r.nonlinear.contacts[f.contact], kinds)})` : ''} μ = ${fmt(f.mu, 2)} : ${r.nonlinear.states.map((st) => t('{state} sous {name}', { state: frictionStateText(st.friction[n]), name: st.name })).join(', ')}`)
      .join('');
    const statics = `${mine.map(({ c, i }) => `${contactKindText(c, kinds)} : ${r.nonlinear.states.map((st) => t('{state} sous {name}', { state: contactStateText(c, st.contacts[i]), name: st.name })).join(', ')}`).join(' ; ')}${rub}`;
    // solveur temporel : sous séisme, chaque contact garde sa loi (butée atteinte, jeu fermé, appui décollé)
    const runs = [...new Set(r.cases.filter((c) => c.info?.method === 'timeHistory').map((c) => c.info))];
    if (runs.length) {
      // un calcul par coefficient de niveau : les niveaux de même coefficient sont cités ensemble
      const seismic = runs.map((info) => {
        const ids = r.cases.filter((c) => c.info === info).map((c) => c.id).join(', ');
        const what = info.contacts
          .filter((x) => mine.some(({ i }) => i === x.index))
          .map((x) => `${t(kinds[x.kind])} ${x.changes ? t('{n} changement(s) d’état', { n: x.changes }) : t('sans changement d’état')}, ${t('effort maximal du contact {f} N', { f: fmt(x.maxForce, 0) })}${x.rigid ? ` ${t('(raideur de contact {k} N/mm)', { k: fmt(x.stiffness, 0) })}` : ''}`);
        return `${ids} : ${what.join(' ; ')}`;
      });
      return ` ${t('États statiques — {statics}. Sous séisme calculé dans le temps, chaque contact garde sa loi, sans frottement — {seismic}.', { statics, seismic: seismic.join(' ; ') })}`;
    }
    return ` ${t(rubs.length ? 'Solveur non linéaire — {statics}. Sous séisme, le support est compté actif, sans frottement.' : 'Solveur non linéaire — {statics}. Sous séisme, le support est compté actif.', { statics })}`;
  }
  const sup = r.mesh.supports[k];
  const springs = r.mesh.springs.filter((s) => s.support === k && s.dynamicOnly);
  if (!springs.length) return '';
  const W = r.cases.filter((c) => c.type === 'weight' && c.fe !== false);
  const T = r.cases.filter((c) => c.type === 'thermal');
  const along = (list, d) => list.reduce((a, c) => a + c.u[sup.node * 6] * d[0] + c.u[sup.node * 6 + 1] * d[1] + c.u[sup.node * 6 + 2] * d[2], 0);
  const dirName = (d) => `(${d.map((x) => fmt(Math.abs(x) < 5e-4 ? 0 : x, 2)).join(' ; ')})`;
  const parts = springs.map((s) => {
    const moves = [[t('poids'), along(W, s.dir)], ...T.map((tc) => [t('poids + {id}', { id: tc.id }), along([...W, tc], s.dir)])];
    const text = moves.map(([n, d]) => t('{d} mm sous {name}', { d: fmt(d, 2), name: n })).join(', ');
    return s.gapped ? t('direction {dir}, jeu {gap} : déplacement libre {text}', { dir: dirName(s.dir), gap: gapText(s.gapMinus, s.gapPlus), text }) : t('direction {dir} : déplacement libre (course) {text}', { dir: dirName(s.dir), text });
  });
  return ` ${t('Libre en poids et en dilatation, bloqué en séisme — {parts}.', { parts: parts.join(' ; ') })}`;
}

export const LOCAL_FRAME_HELP = t(
  'Repère local (U, V, W) d’un nœud : W suivant l’axe du tube qui y arrive (tube droit de préférence), V dans le plan (W, verticale) au plus près de la verticale, U = V × W. Tube vertical : U suivant X (Y si X est vertical).',
);

/** Noms des axes du repère de présentation. */
export const frameAxes = (local) => (local ? ['U', 'V', 'W'] : ['X', 'Y', 'Z']);

/** Description du repère local d'un nœud (élément de référence et cosinus directeurs). */
export function frameText(r, node) {
  const f = r.mesh.frames?.[node];
  if (!f) return t('Repère local indisponible (nœud isolé) : repère global.');
  const v = (a) => `(${a.map((x) => fmt(Math.abs(x) < 5e-4 ? 0 : x, 3)).join(' ; ')})`;
  return t('Repère local : W suivant l’élément {e} ; U = {U}, V = {V}, W = {W} dans le repère global.', { e: r.mesh.elements[f.elem].label, U: v(f.U), V: v(f.V), W: v(f.W) });
}

/** Définition des résultats complets d'un support (repère global ou local du nœud). */
export function supportPoint(r, k, local = false) {
  const sup = r.mesh.supports[k];
  const kind = SUPPORT_KINDS[sup.kind] ? t(SUPPORT_KINDS[sup.kind].label) : sup.kind;
  const ax = frameAxes(local);
  const loads = (c) => (local ? c.supportLoadsLocal : c.supportLoads);
  const disp = (c) => (local ? c.uLocal : c.u);
  return {
    title: t('Support {label} — nœud {node}', { label: sup.label || '', node: r.mesh.nodes[sup.node].label }).replace('  ', ' '),
    subtitle: `${kind} — ${t('efforts exercés par la tuyauterie sur le support et déplacements du nœud,')} ${local ? frameText(r, sup.node).replace(/^R/, 'r') : t('repère global.')}${hangerText(r, k)}${contactText(r, k)}`,
    columns: [...ax.map((a) => `F${a} (N)`), ...ax.map((a) => `M${a} (N·m)`), ...ax.map((a) => `D${a} (mm)`)],
    values: (c) => [
      ...Array.from({ length: 6 }, (_, d) => loads(c)[k * 6 + d] / (d < 3 ? 1 : 1000)),
      ...[0, 1, 2].map((d) => disp(c)[sup.node * 6 + d]),
    ],
    derived: [[t('F rés. (N)'), [0, 1, 2]], [t('M rés. (N·m)'), [3, 4, 5]], [t('D rés. (mm)'), [6, 7, 8]]],
    digits: [0, 0, 0, 0, 0, 0, 2, 2, 2, 0, 0, 2],
  };
}

/** Définition des résultats complets à une extrémité d'élément (repère local). */
export function forcePoint(r, ie, end) {
  const e = r.mesh.elements[ie];
  return {
    title: t('Efforts internes — élément {elem}, nœud {node}', { elem: e.label, node: r.mesh.nodes[end ? e.n2 : e.n1].label }),
    subtitle: t('Repère local de l’élément : N axial (+ traction), Vy, Vz tranchants, Mt torsion, My, Mz flexion.'),
    columns: ['N (N)', 'Vy (N)', 'Vz (N)', 'Mt (N·m)', 'My (N·m)', 'Mz (N·m)'],
    values: (c) => {
      const o = ie * 12 + end * 6;
      const sg = c.signed ? (end ? 1 : -1) : 1;
      return Array.from({ length: 6 }, (_, d) => (sg * c.elemForces[o + d]) / (d < 3 ? 1 : 1000));
    },
    derived: [['Mf (N·m)', [4, 5]], [t('M rés. (N·m)'), [3, 4, 5]]],
    digits: [0, 0, 0, 1, 1, 1, 1, 1],
  };
}

const openPoint = (r, d) => openPointResults(d.title, d.subtitle, r, d.columns, d.values, d.derived, d.digits);

/** Efforts sur un support, tous cas et combinaisons (repère global ou local). */
export const openSupportResults = (r, k, local = false) => openPoint(r, supportPoint(r, k, local));

/** Supports regroupés par nœud, dans l'ordre du modèle : [{ node, ks: indices des supports }]. */
export function supportGroups(mesh) {
  const groups = new Map();
  mesh.supports.forEach((s, k) => (groups.get(s.node) ?? groups.set(s.node, []).get(s.node)).push(k));
  return [...groups].map(([node, ks]) => ({ node, ks }));
}

/**
 * Bilan des supports d'un même nœud (appui simple et guide saisis séparément, par exemple) : somme
 * des efforts de la tuyauterie sur ces supports, déplacements du nœud. Même forme que supportPoint.
 */
export function nodeSupportsPoint(r, ks, local = false) {
  const each = ks.map((k) => supportPoint(r, k, local));
  const sups = ks.map((k) => r.mesh.supports[k]);
  const node = sups[0].node;
  const detail = sups.map((s, j) => `${s.label} : ${SUPPORT_KINDS[s.kind] ? t(SUPPORT_KINDS[s.kind].label) : s.kind}.${hangerText(r, ks[j])}${contactText(r, ks[j])}`).join(' ');
  const seismic = r.cases.some((c) => !c.signed && c.fe !== false) ? ` ${t('Sous séisme, la somme porte sur les valeurs extrêmes de chaque support : elle majore l’effort total quand deux supports du nœud agissent dans la même direction.')}` : '';
  return {
    ...each[0],
    title: t('Supports {labels} — nœud {node} (bilan)', { labels: sups.map((s) => s.label).join(' + '), node: r.mesh.nodes[node].label }),
    subtitle: `${t('Bilan des {n} supports du nœud : somme des efforts exercés par la tuyauterie sur ces supports et déplacements du nœud,', { n: ks.length })} ${local ? frameText(r, node).replace(/^R/, 'r') : t('repère global.')} ${detail}${seismic}`,
    values: (c) => {
      const list = each.map((p) => p.values(c));
      return list[0].map((v, d) => (d < 6 ? list.reduce((acc, x) => acc + x[d], 0) : v));
    },
  };
}
export const openNodeSupports = (r, ks, local = false) => openPoint(r, nodeSupportsPoint(r, ks, local));

/** Efforts internes à une extrémité d'élément, tous cas et combinaisons (repère local). */
export const openForceResults = (r, ie, end) => openPoint(r, forcePoint(r, ie, end));

// Colonnes de repères (toujours alignées à gauche, même si le repère est numérique) ; en-têtes reconnus aussi traduits.
const LABEL_COLUMNS = new Set(['Nœud', 'Élément', 'Repère', 'Type', 'Cas', 'Critère', 'Composant', 'Détail', 'Mode']);
const NUMERIC = /^-?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?( mm)?$/i;

/** Une colonne est numérique si toutes ses cellules non vides le sont : en-tête et valeurs alignés à droite. */
function numericColumns(headers, rows) {
  return headers.map((head, j) => {
    if (LABEL_COLUMNS.has(head) || [...LABEL_COLUMNS].some((x) => t(x) === head)) return false;
    let seen = false;
    for (const row of rows) {
      const c = row[j];
      if (c === '' || c == null) continue;
      if (typeof c === 'object' && 'ratio' in c) return true;
      if (!(typeof c === 'number' || (typeof c === 'string' && NUMERIC.test(c.trim())))) return false;
      seen = true;
    }
    return seen;
  });
}

export function simpleTable(headers, rows, onRowClick, renderCell = (c) => c, onHover = null) {
  const num = numericColumns(headers, rows);
  return h(
    'div',
    { class: 'grid-wrap' },
    h(
      'table',
      { class: 'grid result' },
      h('thead', {}, h('tr', {}, headers.map((head, j) => h('th', { class: num[j] ? 'num' : '' }, head)))),
      h(
        'tbody',
        {},
        rows.map((row) =>
          h(
            'tr',
            {
              class: `${row.total ? 'total' : onRowClick ? 'clickable' : ''}${row.cls ? ` ${row.cls}` : ''}`,
              onclick: onRowClick ? () => onRowClick(row) : undefined,
              onmouseenter: onHover ? () => onHover(row) : undefined,
              onmouseleave: onHover ? () => onHover(null) : undefined,
            },
            row.map((cell, j) => h('td', { class: num[j] ? 'num' : '' }, renderCell(cell))),
          ),
        ),
      ),
    ),
  );
}

/** En-tête de tableau ; `num` aligne à droite (colonnes de valeurs). */
export const th = (label, num = false) => h('th', { class: num ? 'num' : '' }, label);
