// Export des résultats vers Excel : une feuille par donnée (une par équation du
// code, une par support, une par cas pour les déplacements et efforts internes,
// modes propres), au choix de l'utilisateur.

import { eqName, verdict } from '../codes/common.js';
import { h, download } from './dom.js';
import { buildXlsx } from '../core/xlsx.js';
import { displayCases, pointResults, supportPoint, supportGroups, nodeSupportsPoint, forcePoint, modalSums, modalSetsOf, showModal, frameAxes, LOCAL_FRAME_HELP } from './results.js';
import { SUPPORT_KINDS } from '../components/support.js';
import { t, getLang, decimals } from '../i18n.js';

/** Contenus exportables : [clé, libellé, disponible ?] */
export function exportChoices(r) {
  return [
    ['summary', t('Synthèse (projet, taux maximaux par critère, avertissements)'), true],
    ['code', t('Vérification du code : contraintes et taux (une feuille par équation)'), !!r.check?.rows.length],
    ['supports', t('Efforts sur supports : une feuille par support (cas, combinaisons, enveloppe)'), r.mesh.supports.length > 0],
    ['supportsCases', t('Efforts sur supports : une feuille par cas (tous les supports)'), r.mesh.supports.length > 0],
    ['disp', t('Déplacements : une feuille par cas'), true],
    ['forces', t('Efforts internes : une feuille par cas'), true],
    ['modes', t('Modes propres et masses modales'), !!r.modal],
  ];
}

const r3 = (v, d = 3) => (Number.isFinite(v) ? +v.toFixed(d) : v);

function summarySheet(state, r) {
  const m = state.model;
  const rows = [
    [t('Rubrique'), t('Valeur')],
    [t('Étude'), m.meta.title],
    [t('Auteur'), m.meta.author],
    [t('Code'), t(r.code?.label ?? m.code.id)],
    [t('Date d’export'), new Date().toLocaleString(getLang() === 'en' ? 'en-GB' : 'fr-FR')],
    [t('Nœuds / éléments'), `${r.mesh.nodes.length} / ${r.mesh.elements.length}`],
    [],
    [t('Critère'), t('Cas'), t('Nœud'), t('Élément'), t('Composant'), 'σ (MPa)', t('Admissible (MPa)'), t('Taux')],
  ];
  for (const g of r.check?.summary.governing ?? []) rows.push([g.eqLabel, g.case, g.node, g.elem, g.comp, r3(g.stress, 2), r3(g.allow, 2), r3(g.ratio)]);
  const v = r.check ? verdict(r.check) : null;
  if (v) rows.push([], [t('Conclusion'), [v.text, v.detail].filter(Boolean).join(' — '), '', '', '', '', t('Taux max'), r.check.rows.length ? r3(r.check.summary.maxRatio) : '']);
  if (r.warnings.length) rows.push([], [t('Avertissements')], ...r.warnings.map((w) => [w]));
  return { name: t('feuille::Synthèse'), rows, header: 1, widths: [34, 30, 10, 18, 16, 12, 16, 10] };
}

function codeSheets(r) {
  const groups = new Map();
  for (const x of r.check.rows) (groups.get(x.eq) ?? groups.set(x.eq, []).get(x.eq)).push(x);
  return [...groups].map(([eq, list]) => {
    const thick = eq === 'e';
    const head = thick
      ? [t('Nœud'), t('Élément'), t('Composant'), t('Épaisseur requise (mm)'), t('Épaisseur disponible (mm)'), t('Taux'), 'P (MPa)', 'S (MPa)', 'I']
      : [t('Critère'), t('Cas'), t('Nœud'), t('Élément'), t('Composant'), 'σ (MPa)', t('Admissible (MPa)'), t('Taux'), t('Couvert par'), 'i', decimals('0,75i'), 'Z (mm³)', 'P (MPa)', 'M_A (N·m)', 'M_B (N·m)', 'M_C (N·m)', 'S_A (MPa)'];
    const rows = [head];
    for (const x of list) {
      const d = x.detail ?? {};
      rows.push(
        thick
          ? [x.node, x.elem, x.comp, r3(x.stress), r3(x.allow), r3(x.ratio), d.P, d.S, d.I]
          : [x.eqLabel, x.case, x.node, x.elem, x.comp, r3(x.stress, 2), r3(x.allow, 2), r3(x.ratio), x.coveredBy ? eqName(r.code, x.coveredBy) : '', r3(d.i), r3(d.i75), r3(d.Z, 0), d.P, d.MA != null ? r3(d.MA / 1000, 1) : null, d.MB != null ? r3(d.MB / 1000, 1) : null, d.MC != null ? r3(d.MC / 1000, 1) : null, d.SA != null ? r3(d.SA, 2) : null],
      );
    }
    // nom de feuille : sans caractères interdits par Excel, 31 caractères au plus
    return { name: thick ? t('feuille::Épaisseur') : eqName(r.code, eq).replace(/[()[\]:*?/\\.]/g, '').replace(/\s+/g, ' ').trim().slice(0, 31), rows };
  });
}

/** Tableau complet en un point (cas, combinaisons ± séisme, enveloppe). */
function pointRows(r, def) {
  const { elementary, combos, env } = pointResults(r, def.values, def.derived);
  const heads = [t('Cas / combinaison'), ...def.columns, ...def.derived.map(([l]) => l)];
  const line = (row) => [row.label, ...row.vals.map((v, j) => r3(v, def.digits[j])), ...def.derived.map((_, j) => (row.der?.[j] == null ? null : r3(row.der[j], def.digits[def.columns.length + j])))];
  return [
    heads,
    [t('Cas élémentaires (séisme : enveloppe ±)')],
    ...elementary.map(line),
    [t('Combinaisons')],
    ...combos.map(line),
    line(env),
  ];
}

function supportSheets(r, local) {
  const sheet = (name, def) => ({ name, rows: [[def.title], [def.subtitle], ...pointRows(r, def)], header: 3 });
  // un nœud à plusieurs supports : feuille de bilan (somme), puis une feuille par support
  return supportGroups(r.mesh).flatMap(({ node, ks }) => [
    ...(ks.length > 1 ? [sheet(t('feuille::Bilan nœud {node}', { node: r.mesh.nodes[node].label }), nodeSupportsPoint(r, ks, local))] : []),
    ...ks.map((k) => sheet(t('feuille::Sup {support} ({node})', { support: r.mesh.supports[k].label || k + 1, node: r.mesh.nodes[node].label }), supportPoint(r, k, local))),
  ]);
}

// Repère local : cosinus directeurs des axes U, V, W de chaque nœud, en fin de ligne.
const frameHeads = () => [t('Élément réf.'), ...['U', 'V', 'W'].flatMap((a) => ['X', 'Y', 'Z'].map((g) => `${a}${g.toLowerCase()}`))];
const frameCells = (r, node) => {
  const f = r.mesh.frames?.[node];
  return f ? [r.mesh.elements[f.elem].label, ...[f.U, f.V, f.W].flatMap((a) => a.map((x) => r3(x, 4)))] : [];
};

function supportCaseSheets(r, local) {
  const ax = frameAxes(local);
  return displayCases(r).map((c) => {
    const s6 = local ? c.supportLoadsLocal : c.supportLoads;
    const u = local ? c.uLocal : c.u;
    return {
      name: t('feuille::Supports {id}', { id: c.id }),
      rows: [
        [t('Nœud'), t('Repère'), t('Type'), ...ax.map((a) => `F${a} (N)`), ...ax.map((a) => `M${a} (N·m)`), ...ax.map((a) => `D${a} (mm)`), ...(local ? frameHeads() : [])],
        ...r.mesh.supports.map((s, k) => [
          r.mesh.nodes[s.node].label,
          s.label,
          t(SUPPORT_KINDS[s.kind]?.label ?? s.kind),
          ...[0, 1, 2].map((d) => r3(s6[k * 6 + d], 0)),
          ...[3, 4, 5].map((d) => r3(s6[k * 6 + d] / 1000, 1)),
          ...[0, 1, 2].map((d) => r3(u[s.node * 6 + d], 3)),
          ...(local ? frameCells(r, s.node) : []),
        ]),
      ],
    };
  });
}

function dispSheets(r, local) {
  const ax = frameAxes(local);
  return displayCases(r).map((c) => {
    const u = local ? c.uLocal : c.u;
    return {
      name: t('feuille::Dépl {id}', { id: c.id }),
      rows: [
        [t('Nœud'), ...ax.map((a) => `D${a} (mm)`), ...ax.map((a) => `R${a} (°)`), t('D total (mm)'), ...(local ? frameHeads() : [])],
        ...r.mesh.nodes.map((n, i) => [
          n.label,
          ...[0, 1, 2].map((d) => r3(u[i * 6 + d], 3)),
          ...[3, 4, 5].map((d) => r3((u[i * 6 + d] * 180) / Math.PI, 4)),
          r3(Math.hypot(u[i * 6], u[i * 6 + 1], u[i * 6 + 2]), 3),
          ...(local ? frameCells(r, i) : []),
        ]),
      ],
    };
  });
}

function forceSheets(r) {
  return displayCases(r).map((c) => ({
    name: t('feuille::Efforts {id}', { id: c.id }),
    rows: [
      [t('Élément'), t('Nœud'), 'N (N)', 'Vy (N)', 'Vz (N)', 'Mt (N·m)', 'My (N·m)', 'Mz (N·m)', 'Mf (N·m)', t('M rés. (N·m)')],
      ...r.mesh.elements.flatMap((e, ie) =>
        [0, 1].map((end) => {
          const v = forcePoint(r, ie, end).values(c);
          return [e.label, r.mesh.nodes[end ? e.n2 : e.n1].label, ...v.map((x, d) => r3(x, d < 3 ? 0 : 1)), r3(Math.hypot(v[4], v[5]), 1), r3(Math.hypot(v[3], v[4], v[5]), 1)];
        }),
      ),
    ],
  }));
}

function modeSheet(r) {
  const tot = r.modal.totalMass;
  const rows = [];
  // un tableau par jeu de modes (solveur temporel : un par état de départ du séisme)
  for (const set of modalSetsOf(r)) {
    const md = set.modal;
    const pct = (v, d) => r3((100 * v) / (md.totalMass[d] || 1), 2);
    const cum = [0, 0, 0];
    const sums = modalSums(md);
    if (set.label) rows.push([t('Modes — {label}', { label: set.label })]);
    rows.push(
      [t('Mode'), 'f (Hz)', 'T (s)', 'Γx', 'Γy', 'Γz', '%X', '%Y', '%Z', 'ΣX %', 'ΣY %', 'ΣZ %'],
      ...md.modes.map((m, k) => {
        m.effMass.forEach((v, d) => (cum[d] += v));
        return [k + 1, r3(m.freq, 4), r3(1 / m.freq, 5), ...m.gamma.map((g) => r3(g, 5)), ...m.effMass.map(pct), ...cum.map(pct)];
      }),
      ['Σ', null, null, null, null, null, ...sums.eff.map(pct), ...sums.eff.map(pct)],
      [t('Supports rigides'), null, null, null, null, null, ...sums.supported.map(pct)],
      [],
    );
  }
  rows.push([t('Masse globale (kg)'), r3(tot[0] * 1000, 1)]);
  return { name: t('feuille::Modes propres'), rows };
}

/** Feuilles du classeur pour les contenus choisis. */
export function exportSheets(state, keys, { local = false } = {}) {
  const r = state.result;
  const sel = new Set(keys);
  const sheets = [];
  if (sel.has('summary')) sheets.push(summarySheet(state, r));
  if (sel.has('code') && r.check) sheets.push(...codeSheets(r));
  if (sel.has('supports')) sheets.push(...supportSheets(r, local));
  if (sel.has('supportsCases')) sheets.push(...supportCaseSheets(r, local));
  if (sel.has('disp')) sheets.push(...dispSheets(r, local));
  if (sel.has('forces')) sheets.push(...forceSheets(r));
  if (sel.has('modes') && r.modal) sheets.push(modeSheet(r));
  return sheets;
}

const PREF_KEY = 'easypipestress:export';

/** Fenêtre de choix des contenus, puis téléchargement du classeur. */
export function openExportDialog(state) {
  const r = state.result;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(PREF_KEY) ?? 'null');
  } catch {
    /* préférences indisponibles */
  }
  const boxes = exportChoices(r).map(([key, label, ok]) => {
    const input = h('input', { type: 'checkbox', checked: ok && (saved ? saved.includes(key) : key !== 'forces'), disabled: !ok });
    return { key, input, el: h('label', { class: `check block${ok ? '' : ' muted'}` }, input, ' ', label) };
  });
  const frameBox = h('input', { type: 'checkbox', checked: state.filter?.frame === 'local' });
  const go = () => {
    const keys = boxes.filter((b) => b.input.checked && !b.input.disabled).map((b) => b.key);
    if (!keys.length) return;
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(keys));
    } catch {
      /* préférences non mémorisées */
    }
    const data = buildXlsx(exportSheets(state, keys, { local: frameBox.checked }));
    const base = (state.model.meta.title || 'resultats').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60);
    download(`${base}.xlsx`, data, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    document.querySelector('.modal-backdrop')?.remove();
  };
  const all = (v) => boxes.forEach((b) => !b.input.disabled && (b.input.checked = v));
  showModal(
    t('Export Excel des résultats'),
    [
      h('p', { class: 'muted' }, t('Choisir les résultats à exporter : chaque donnée est placée dans une feuille du classeur (.xlsx).')),
      h('div', { class: 'export-list' }, boxes.map((b) => b.el)),
      h('label', { class: 'check block', title: LOCAL_FRAME_HELP }, frameBox, ` ${t('Déplacements et efforts sur supports en repère local (U, V, W) des nœuds')}`),
      h(
        'div',
        { class: 'toolbar' },
        h('button', { class: 'small ghost', onclick: () => all(true) }, t('Tout cocher')),
        h('button', { class: 'small ghost', onclick: () => all(false) }, t('Tout décocher')),
        h('span', { style: { flex: 1 } }),
        h('button', { class: 'primary', onclick: go }, t('Exporter (.xlsx)')),
      ),
    ],
    { label: t('Export Excel') },
  );
}
