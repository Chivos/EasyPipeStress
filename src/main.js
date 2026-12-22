// Point d'entrée de l'interface : état de l'application, onglets, liaison
// entre panneaux de saisie, vue 3D, calcul et résultats.

import { h, download } from './ui/dom.js';
import { Viewer } from './ui/viewer.js';
import { renderProject, renderGeometry, renderSupports, renderLoads, renderCode } from './ui/panels.js';
import { renderResultsPanel, renderBottom, BOTTOM_TABS, buildScene, displayCases, showModal, PROPERTY_MODES, modalSetsOf } from './ui/results.js';
import { buildReport } from './ui/report.js';
import { exampleModel, emptyModel, normalizeModel } from './core/model.js';
import { initSplitters, initGridKeys } from './ui/layout.js';
import { EXAMPLES } from './core/examples.js';
import { openExportDialog } from './ui/export.js';
import { buildMesh } from './core/mesher.js';
import { runAnalysis } from './analysis.js';
import { runSets, prepareSignals, fetchSignals, preparedFits } from './ui/pool.js';
import { spectrumFitFindings, spectrumFitWarning } from './diagnostics.js';
import { signalPlan, planSet } from './transient.js';
import { recordsToText } from './core/records.js';
import { UndoStack, replaceModel, changedTabs } from './core/undo.js';
import { SeismicPlayer } from './ui/player.js';
import { codes } from './codes/index.js';
import { t, getLang, setLang, detectLang } from './i18n.js';
import { eqName, verdict } from './codes/common.js';

const STORAGE_KEY = 'easypipestress:model';
const LANG_KEY = 'easypipestress:lang';

// libellés écrits avec t() pour le contrôle des traductions, traduits à l'affichage
const TABS = [
  ['project', t('Projet'), renderProject],
  ['geometry', t('Géométrie'), renderGeometry],
  ['supports', t('Supports & masses'), renderSupports],
  ['loads', t('Chargements'), renderLoads],
  ['code', t('Code'), renderCode],
  ['results', t('Résultats'), renderResultsPanel],
];

function loadInitialModel() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeModel(JSON.parse(raw));
  } catch {
    /* stockage indisponible ou contenu invalide */
  }
  return exampleModel();
}

const state = {
  model: loadInitialModel(),
  result: null,
  runError: null,
  preview: null,
  previewErrors: [],
  tab: 'geometry',
  bottomTab: 'code',
  bottomOpen: true,
  selected: null,
  matSel: null,
  quick: { from: '', to: '', dx: '', dy: '', dz: '', bend: true, tee: true, radius: '', len: '1000' },
  display: { mode: 'geom', scale: 1, labels: true, showAll: false, animate: true, render: '3d', ratioMap: 'bands' },
  highlight: null,
  filter: { eq: null, internal: false, sort: true, failOnly: false, case: null, all: false, frame: 'global' },
};

const $ = (sel) => document.querySelector(sel);
let viewer;
let renderQueued = false;
const edits = new UndoStack(JSON.stringify(state.model));

const app = {
  state,
  /** Modification du modèle : invalide les résultats, sauvegarde, rafraîchit. */
  update(fn) {
    fn(state.model);
    edits.record(modelChanged());
  },
  /** Modification de l'état d'interface seulement. */
  setUi(fn) {
    fn(state);
    queueRender();
  },
  select(label) {
    state.selected = label;
    state.lastPipe = null; // nœud choisi dans la vue : il prime sur le dernier tube saisi
    if (label && state.tab === 'geometry') state.quick.from = label;
    queueRender();
  },
  /** Mise en évidence d'un composant dans la vue (sans reconstruire les panneaux). */
  highlight(id) {
    if (state.highlight === id) return;
    state.highlight = id;
    viewer.setScene(buildScene(state));
  },
  setDisplay(mode) {
    state.display.mode = mode;
    queueRender();
  },
  toast,
  run,
  exportSignals,
};

/**
 * Export des accélérogrammes générés d'un cas sismique (solveur temporel), au format d'import :
 * t;X1;Y1;Z1;X2… en g. Les signaux sont ceux du séisme tel qu'il est saisi (mêmes que le calcul tant
 * qu'il n'est pas modifié) ; demandés aux tâches de fond, ou générés sur la page à défaut.
 */
async function exportSignals(id) {
  const m = state.model;
  const lc = m.loadCases.find((x) => x.id === id && x.type === 'seismic');
  if (!lc) return toast(t('Séisme « {id} » introuvable.', { id }));
  let plan;
  try {
    plan = signalPlan(lc, { vertical: m.settings.vertical ?? 'Z', settings: m.settings });
  } catch (err) {
    return toast(err.message);
  }
  toast(t('Accélérogrammes du séisme « {name} » : préparation de l’export ({n} jeux)…', { name: lc.label || lc.id, n: plan.count }));
  let sets;
  try {
    sets = await fetchSignals(plan);
  } catch {
    sets = Array.from({ length: plan.count }, (_, s) => planSet(plan, s));
  }
  const head = t('EasyPipeStress — accélérogrammes du séisme « {name} » ({title})', { name: lc.label || lc.id, title: m.meta?.title ?? '' });
  const body = plan.fit
    ? t('{n} jeux générés, compatibles avec les spectres du cas donnés à {xi} % d’amortissement ; directions du repère global ; ré-importables tels quels', { n: plan.count, xi: plan.fit })
    : t('{n} jeux générés, compatibles avec les spectres du cas ; directions du repère global ; ré-importables tels quels', { n: plan.count });
  const title = `${head}\n${body}`;
  download(`accelerogrammes-${lc.id}.csv`, recordsToText(sets, title), 'text/csv');
}

/** Suites d'un changement du modèle : résultats effacés, sauvegarde, affichage. Rend le modèle en texte. */
function modelChanged() {
  state.result = null;
  state.runError = null;
  // affichage des données de modélisation conservé pendant la saisie ; résultats effacés
  if (state.display.mode !== 'geom' && !state.display.mode.startsWith('prop:')) state.display.mode = 'geom';
  const text = JSON.stringify(state.model);
  try {
    localStorage.setItem(STORAGE_KEY, text);
  } catch {
    /* quota ou navigation privée : sans conséquence */
  }
  refreshPreview();
  scheduleSignals();
  queueRender();
  return text;
}

/** Annule (`redo` vrai : rétablit) la dernière modification et ouvre l'onglet où elle se voit. */
function undo(redo = false) {
  const content = redo ? edits.redo() : edits.undo();
  if (!content) return;
  const tabs = changedTabs(state.model, content);
  replaceModel(state.model, content);
  modelChanged();
  if (tabs.length && !tabs.includes(state.tab)) state.tab = tabs[0];
  if (tabs.length > 2) viewer.setView('iso'); // étude entière remplacée (nouveau, exemple, ouverture)
  // la saisie rapide repart du bout de la ligne ; un nœud disparu n'est plus sélectionné
  if (tabs.includes('geometry')) state.quick.from = '';
  const node = String(state.selected ?? '');
  if (node && !state.preview?.nodeIndex.has(node) && !state.preview?.corners.has(node)) state.selected = null;
}

/** Texte en cours de frappe, pas encore validé : Ctrl+Z y garde son sens habituel. */
let typed = { el: null, value: '' };
const typing = () => typed.el === document.activeElement && typed.el?.value !== typed.value;

/**
 * Solveur temporel : accélérogrammes préparés en fond dès la saisie du séisme. Ils ne dépendent que
 * des cas sismiques (signalPlan) : une modification de la tuyauterie ne les relance pas, une
 * modification du séisme ou du nombre de jeux, si (après une seconde sans saisie).
 */
let signalTimer = null;
function scheduleSignals() {
  clearTimeout(signalTimer);
  signalTimer = setTimeout(() => {
    const m = state.model;
    if (m.settings.solver !== 'transient' || typeof Worker === 'undefined') {
      state.signals = null;
      setSignalFit(new Map());
      return;
    }
    const plans = [];
    const cases = new Map(); // clé du plan → cas sismique
    for (const lc of m.loadCases) {
      if (lc.enabled === false || lc.type !== 'seismic' || lc.method === 'static') continue;
      try {
        const p = signalPlan(lc, { vertical: m.settings.vertical ?? 'Z', settings: m.settings });
        plans.push(p);
        cases.set(p.key, lc);
      } catch {
        // séisme incomplet (aucun spectre) : rien à préparer
      }
    }
    setSignalFit(new Map());
    prepareSignals(plans, (done, total) => {
      const was = state.signals;
      state.signals = total ? { done, total } : null;
      if (!was || was.done !== done || was.total !== total) renderStatus();
      // jeux tous préparés : spectres que les accélérogrammes ne peuvent pas suivre (avertissement dès la saisie)
      if (done === total) {
        const fit = new Map();
        for (const p of plans) {
          const sets = preparedFits(p);
          const lc = cases.get(p.key);
          const text = sets && spectrumFitWarning(lc.label || lc.id, spectrumFitFindings(sets));
          if (text) fit.set(lc.id, text);
        }
        setSignalFit(fit);
      }
    });
  }, 1000);
}

/**
 * Avertissements « spectre non suivable » (id du cas → texte). Le panneau n'est redessiné que s'ils
 * changent, et pas pendant une saisie (texte d'un champ pas encore validé) : après elle.
 */
function setSignalFit(fit) {
  const key = (x) => JSON.stringify([...(x ?? new Map())]);
  if (key(fit) === key(state.signalFit)) return;
  state.signalFit = fit;
  const el = document.activeElement;
  if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) el.addEventListener('blur', () => queueRender(), { once: true });
  else queueRender();
}

function refreshPreview() {
  const code = codes.has(state.model.code?.id) ? codes.get(state.model.code.id) : null;
  try {
    const mesh = buildMesh(state.model, { factors: code?.componentFactors, tolerant: true });
    state.preview = mesh;
    state.previewErrors = mesh.errors;
  } catch (e) {
    state.preview = null;
    state.previewErrors = [e.message];
  }
}

/**
 * Lance le calcul. Le solveur temporel dure de quelques secondes à quelques dizaines de secondes :
 * ses jeux d'accélérogrammes sont calculés en tâches de fond, la page restant utilisable
 * (`wait` faux : calcul immédiat sur la page, pour un appelant qui attend le résultat).
 */
function run(wait = true) {
  if (wait !== true) compute(() => runAnalysis(state.model));
  else if (state.busy) return;
  else if (state.model.settings.solver === 'transient') runInBackground();
  else runOnPage();
}

/** Laisse l'écran s'afficher ; sans attendre l'affichage si l'onglet est masqué. */
const paint = () => new Promise((resolve) => (requestAnimationFrame(() => setTimeout(resolve, 20)), setTimeout(resolve, 200)));

/** Calcul en cours : roue animée sur les deux boutons de calcul, inactifs jusqu'à la fin. */
function setBusy(on) {
  state.busy = on;
  document.body.classList.toggle('calculating', on);
  for (const b of document.querySelectorAll('.run-button')) {
    b.disabled = on;
    b.setAttribute('aria-busy', String(on));
  }
}

/** Solveurs linéaire et non linéaire : calcul sur la page, une fois la roue affichée. */
async function runOnPage() {
  setBusy(true);
  await paint();
  try {
    compute(() => runAnalysis(state.model));
  } finally {
    setBusy(false);
  }
}

/** Calcul et affichage du résultat ; `analyse` rend le résultat ou lève l'erreur du modèle. */
function compute(analyse) {
  state.runError = null;
  try {
    state.result = analyse();
    state.filter.all = false;
    // affichage initial : première équation du code (l'épaisseur minimale, si vérifiée, vient après)
    const govs = state.result.check?.summary.governing ?? [];
    const gov = govs.find((g) => g.eq !== 'e') ?? govs[0];
    state.display.mode = gov ? `ratio:${gov.eq}` : 'geom';
    if (gov) state.filter.eq = gov.eq;
  } catch (e) {
    state.result = null;
    state.runError = e.errors ? e.errors.join('\n') : e.message;
    console.error(e);
  }
  state.tab = 'results';
  state.bottomOpen = true;
  queueRender();
}

/**
 * Solveur temporel : un premier passage prépare le calcul et relève les jeux d'accélérogrammes à
 * calculer, les tâches de fond les calculent ensemble, un second passage dépouille. Le modèle est
 * figé au lancement : s'il est modifié entre-temps, le résultat est abandonné.
 */
async function runInBackground() {
  setBusy(true);
  const say = (text) => $('#status').replaceChildren(h('span', { class: 'busy' }, text));
  const started = performance.now();
  let background = null;
  const stamp = JSON.stringify(state.model);
  const model = JSON.parse(stamp);
  let result = null, error = null;
  try {
    say(t('Calcul temporel : préparation…'));
    await paint();
    // record : le mouvement du premier jeu est gardé, pour l'animation du séisme
    const history = { pending: [], results: new Map(), record: true };
    result = runAnalysis(model, { history });
    if (history.pending.length) {
      try {
        const total = history.pending.reduce((n, p) => n + p.count, 0);
        say(t('Calcul temporel : {total} jeux d’accélérogrammes en cours…', { total }));
        background = await runSets(history, (done) => say(t('Calcul temporel : {done} / {total} jeux d’accélérogrammes calculés…', { done, total })));
        result = runAnalysis(model, { history });
      } catch (e) {
        // tâches de fond indisponibles (navigateur ancien, page ouverte hors serveur) : calcul sur la page
        console.warn('Tâches de fond indisponibles, calcul sur la page.', e);
        say(t('Calcul temporel en cours : la page ne répond pas pendant le calcul…'));
        await paint();
        result = runAnalysis(model, { record: true });
      }
    }
  } catch (e) {
    error = e;
  }
  setBusy(false);
  if (JSON.stringify(state.model) !== stamp) {
    toast(t('Modèle modifié pendant le calcul : résultat abandonné, relancer le calcul.'));
    renderStatus();
    return;
  }
  compute(() => {
    if (error) throw error;
    // durée réelle du calcul, et façon dont les jeux d'accélérogrammes ont été calculés
    result.elapsed = Math.round(performance.now() - started);
    result.background = background ?? { tasks: 0, cores: navigator.hardwareConcurrency || 0 };
    return result;
  });
}

function queueRender() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(() => {
    renderQueued = false;
    render();
  }, 0);
}

function render() {
  const focusKey = document.activeElement?.dataset?.focus;
  const selStart = document.activeElement?.selectionStart;
  const allSelected = selStart === 0 && document.activeElement?.selectionEnd > 0 && document.activeElement?.selectionEnd === document.activeElement?.value?.length;
  const panel = $('#panel-body');
  const scroll = panel.scrollTop;
  const bottomBody = $('#bottom-body');
  const bscroll = bottomBody.scrollTop;

  $('#btn-undo').disabled = !edits.canUndo;
  $('#btn-redo').disabled = !edits.canRedo;

  // Onglets
  $('#tabs').replaceChildren(...TABS.map(([id, label]) => h('button', { class: state.tab === id ? 'active' : '', onclick: () => app.setUi(() => (state.tab = id)) }, t(label), id === 'results' && state.result?.check ? h('span', { class: `dot ${verdict(state.result.check).ok ? 'ok' : 'ko'}` }) : null)));
  const tab = TABS.find((t) => t[0] === state.tab);
  panel.replaceChildren(tab[2](app));
  panel.scrollTop = scroll;

  // Bandeau du bas
  $('#bottom').classList.toggle('closed', !state.bottomOpen);
  $('#bottom-tabs').replaceChildren(
    ...BOTTOM_TABS.map(([id, label]) => h('button', { class: state.bottomTab === id ? 'active' : '', onclick: () => app.setUi(() => ((state.bottomTab = id), (state.bottomOpen = true))) }, t(label))),
    h('button', { class: 'icon', title: state.bottomOpen ? t('Réduire') : t('Déplier'), onclick: () => app.setUi(() => (state.bottomOpen = !state.bottomOpen)) }, state.bottomOpen ? '▾' : '▴'),
  );
  if (state.bottomOpen) {
    bottomBody.replaceChildren(renderBottom(app));
    bottomBody.scrollTop = bscroll;
  }

  renderViewToolbar();
  viewer.setScene(buildScene(state));
  renderStatus();

  if (focusKey) {
    const el = document.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`);
    if (el) {
      el.focus();
      if (selStart != null && el.setSelectionRange && el.type === 'text') {
        try {
          if (allSelected) el.select(); // navigation au clavier : texte entièrement sélectionné
          else el.setSelectionRange(el.value.length, el.value.length);
        } catch {
          /* type de champ sans sélection */
        }
      }
    }
  }
}

function renderViewToolbar() {
  const r = state.result;
  const opts = [['geom', t('Géométrie')], ...PROPERTY_MODES.map(([k, l]) => [`prop:${k}`, t('Données : {name}', { name: t(l) })])];
  if (r) {
    for (const c of displayCases(r)) opts.push([`case:${c.id}`, (c.signed ? t('Déformée {id} – {label}', { id: c.id, label: c.label }) : t('Enveloppe {id} – {label}', { id: c.id, label: c.label }))]);
    if (r.check) {
      for (const eq of [...new Set(r.check.rows.map((x) => x.eq))]) opts.push([`ratio:${eq}`, eq === 'e' ? t('Taux : épaisseur') : t('Taux : {eq}', { eq: eqName(r.code, eq) })]);
    }
    // modes propres : un jeu, ou un par état de départ du séisme (solveur temporel)
    const sets = modalSetsOf(r);
    for (const set of sets) {
      const tag = sets.length > 1 ? ` (${t('départ {states}', { states: set.states.join(', ') })})` : '';
      set.modal.modes.slice(0, sets.length > 1 ? 20 : 30).forEach((m, k) => opts.push([`mode:${set.prefix}${k}`, t('Mode {n}{tag} – {f} Hz', { n: k + 1, tag, f: m.freq.toFixed(2) })]));
    }
    // solveur temporel : séisme rejoué, pour chaque niveau (deux niveaux de même coefficient ont le même mouvement)
    for (const c of r.cases) if (c.history) opts.push([`seismic:${c.id}`, t('Séisme animé {id} – {label}', { id: c.id, label: c.label })]);
  }
  if (!opts.find((o) => o[0] === state.display.mode)) state.display.mode = 'geom';
  syncPlayer();
  const d = state.display;
  $('#view-toolbar').replaceChildren(
    ...[
    h('select', { onchange: (e) => app.setDisplay(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: v === d.mode }, l))),
    /^(case|mode|seismic)/.test(d.mode)
      ? h('label', { class: 'check', title: t('Amplification de la déformée') }, '×', h('input', { type: 'range', min: -1.5, max: 1.5, step: 0.1, value: Math.log10(d.scale), oninput: (e) => { d.scale = 10 ** +e.target.value; viewer.setScene(buildScene(state)); } }))
      : null,
    d.mode.startsWith('mode') ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: d.animate, onchange: (e) => app.setUi(() => (d.animate = e.target.checked)) }), ` ${t('animer')}`) : null,
    d.mode.startsWith('ratio')
      ? h(
          'select',
          { title: t('Échelle de couleur des taux'), onchange: (e) => app.setUi(() => (d.ratioMap = e.target.value)) },
          h('option', { value: 'bands', selected: d.ratioMap !== 'jet' }, t('4 plages')),
          h('option', { value: 'jet', selected: d.ratioMap === 'jet' }, t('Continue (jet)')),
        )
      : null,
    h('label', { class: 'check', title: t('Rendu volumique (décoché : filaire)') }, h('input', { type: 'checkbox', checked: d.render !== 'wire', onchange: (e) => app.setUi(() => (d.render = e.target.checked ? '3d' : 'wire')) }), ' 3D'),
    h('span', { class: 'sep' }),
    ...[
      ['iso', t('Iso')],
      ['top', t('Dessus')],
      ['front', t('Face')],
      ['side', t('Côté')],
    ].map(([v, l]) => h('button', { class: 'small ghost', onclick: () => viewer.setView(v) }, l)),
    h('button', { class: 'small ghost', title: t('Recentrer'), onclick: () => viewer.fit() }, '⤢'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: d.labels, onchange: (e) => app.setUi(() => (d.labels = e.target.checked)) }), ` ${t('repères')}`),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: d.showAll, onchange: (e) => app.setUi(() => (d.showAll = e.target.checked)) }), ` ${t('tous nœuds')}`),
    // séisme animé : commandes de lecture sur leur propre ligne
    ...(state.player ? [h('span', { class: 'break' }), ...playerControls(state.player)] : []),
    ].filter(Boolean),
  );
}

/** Lecteur du séisme animé : créé quand ce mode d'affichage est choisi, abandonné sinon. */
function syncPlayer() {
  const [kind, id] = state.display.mode.split(':');
  const c = kind === 'seismic' ? state.result?.cases.find((x) => x.id === id && x.history) : null;
  if (!c) {
    state.player = null;
    return;
  }
  if (state.player?.history !== c.history) {
    state.player = new SeismicPlayer(c.history, 0);
    // premier affichage : placé juste avant le premier choc s'il y en a un, lecture au ralenti
    if (state.player.impacts.length) {
      state.player.speed = 0.02;
      state.player.nextImpact();
    }
    state.player.onEnd = () => queueRender();
  }
}

/** Commandes du séisme animé : état de départ, lecture, temps, vitesse, choc suivant. */
function playerControls(p) {
  const redraw = () => viewer.setScene(buildScene(state));
  const slider = h('input', { type: 'range', class: 'timeline', min: 0, max: p.duration, step: 0.001, value: p.t, title: t('Temps (s)'), oninput: (e) => { p.seek(+e.target.value); redraw(); } });
  p.onTick = (t) => (slider.value = t);
  const speeds = [[1, '×1'], [0.25, '×1/4'], [0.05, '×1/20'], [0.02, '×1/50'], [0.005, '×1/200']];
  return [
    p.history.runs.length > 1
      ? h('select', { title: t('État statique d’où part le séisme'), onchange: (e) => app.setUi(() => p.setRun(+e.target.value)) }, p.history.runs.map((run, k) => h('option', { value: k, selected: k === p.index }, t('départ {states}', { states: run.names.join(', ') }))))
      : null,
    h('button', { class: 'small', title: p.playing ? t('Pause') : t('Lecture'), onclick: () => app.setUi(() => p.play()) }, p.playing ? '⏸' : '▶'),
    slider,
    h('select', { title: t('Vitesse de lecture (ralenti)'), onchange: (e) => app.setUi(() => (p.speed = +e.target.value)) }, speeds.map(([v, l]) => h('option', { value: v, selected: v === p.speed }, l))),
    h('button', { class: 'small ghost', title: t('Aller au choc suivant (contact qui se ferme)'), disabled: !p.impacts.some((t) => t > p.t + 0.024), onclick: () => app.setUi(() => { if (p.nextImpact() && p.speed > 0.05) p.speed = 0.02; }) }, t('choc ⏭')),
  ].filter(Boolean);
}

function renderStatus() {
  const p = state.preview;
  const errs = state.previewErrors ?? [];
  const parts = [];
  if (p) parts.push(h('span', {}, t('{n} nœuds · {e} éléments · {s} supports', { n: p.nodes.length, e: p.elements.length, s: p.supports.length })));
  // erreurs et avertissements : un clic ouvre la liste complète
  const list = (title, items, cls) =>
    showModal(title, h('ul', { class: `msg-list ${cls}` }, items.map((x) => h('li', {}, x))), { label: t('Messages du modèle') });
  const warns = [...new Set([...(p?.warnings ?? []), ...(state.signalFit?.values() ?? []), ...(state.result?.warnings ?? [])])];
  if (errs.length) parts.push(h('button', { class: 'status-link err', title: t('Voir toutes les erreurs'), onclick: () => list(t('Erreurs de modèle ({n})', { n: errs.length }), errs, 'err') }, t('⚠ {n} erreur(s) de modèle : {first}', { n: errs.length, first: errs[0] })));
  if (warns.length) parts.push(h('button', { class: 'status-link warn', title: t('Voir tous les avertissements'), onclick: () => list(t('Avertissements ({n})', { n: warns.length }), warns, 'warn') }, t('{n} avertissement(s)', { n: warns.length })));
  if (state.selected) {
    const info = nodeInfo(state.selected);
    parts.push(h('span', { class: 'sel' }, t('Nœud {id}{info}', { id: state.selected, info })));
  }
  // solveur temporel : accélérogrammes préparés en fond
  const sg = state.signals;
  if (sg && !state.busy)
    parts.push(
      h(
        'span',
        { class: sg.done < sg.total ? 'muted' : 'ok', title: 'Accélérogrammes du solveur temporel, préparés en fond dès la saisie du séisme : ils ne dépendent que des cas sismiques.' },
        sg.done < sg.total ? t('Accélérogrammes : {done} / {total} jeux préparés…', { done: sg.done, total: sg.total }) : t('Accélérogrammes prêts ({total} jeux)', { total: sg.total }),
      ),
    );
  parts.push(h('span', { class: state.result ? 'ok' : 'muted' }, state.result ? t('Résultats à jour') : t('Résultats non calculés')));
  $('#status').replaceChildren(...parts);
}

function nodeInfo(label) {
  const mesh = state.result?.mesh ?? state.preview;
  const i = mesh?.nodeIndex.get(label);
  if (i === undefined) return mesh?.corners.has(label) ? t(' (sommet de coude)') : '';
  const n = mesh.nodes[i];
  return ` : (${n.x.toFixed(0)} ; ${n.y.toFixed(0)} ; ${n.z.toFixed(0)}) mm`;
}

function toast(msg) {
  const el = h('div', { class: 'toast' }, msg);
  document.body.append(el);
  setTimeout(() => el.remove(), 3500);
}

/** Choix d'un modèle d'exemple (fenêtre) ; le modèle courant est remplacé. */
function openExamples() {
  const load = (ex) => {
    document.querySelector('.modal-backdrop')?.remove();
    state.quick.from = '';
    app.update((m) => replaceModel(m, ex.build()));
    viewer.setView('iso');
  };
  showModal(
    t('Modèles d’exemple'),
    [
      h('p', { class: 'muted' }, t('Le modèle choisi remplace le modèle courant (pensez à l’enregistrer).')),
      h(
        'div',
        { class: 'example-list' },
        EXAMPLES.map((ex) =>
          h('div', { class: 'example' }, h('div', {}, h('b', {}, t(ex.title)), h('p', { class: 'help' }, t(ex.description))), h('button', { class: 'primary', onclick: () => load(ex) }, t('Charger'))),
        ),
      ),
    ],
    { label: t('Modèles d’exemple') },
  );
}

function openReport() {
  const html = buildReport(state, viewer.snapshot());
  const w = window.open('', '_blank');
  if (!w) {
    download(`${slug(state.model.meta.title)}-note.html`, html, 'text/html');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
}

const slug = (s) => String(s || 'etude').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

/**
 * Textes fixes de index.html (attributs data-i18n, data-i18n-title) : le texte français
 * d'origine est gardé dans l'élément, la traduction affichée selon la langue.
 */
function applyStaticTexts() {
  document.documentElement.lang = getLang();
  for (const el of document.querySelectorAll('[data-i18n]')) {
    // seul le premier nœud texte est traduit (le bouton « Ouvrir » contient aussi le champ fichier)
    const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (!node) continue;
    el.dataset.fr ??= node.textContent;
    node.textContent = t(el.dataset.fr);
  }
  for (const el of document.querySelectorAll('[data-i18n-title]')) {
    el.dataset.frTitle ??= el.title;
    el.title = t(el.dataset.frTitle);
    if (el.hasAttribute('aria-label')) el.setAttribute('aria-label', el.title); // bouton sans texte
  }
  $('#lang').replaceChildren(
    ...['fr', 'en'].map((l) =>
      h('button', { class: `small ghost${l === getLang() ? ' active' : ''}`, title: l === 'fr' ? 'Français' : 'English', onclick: () => changeLang(l) }, l.toUpperCase()),
    ),
  );
}

function changeLang(l) {
  if (l === getLang()) return;
  setLang(l);
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* stockage indisponible : choix valable pour cette visite */
  }
  applyStaticTexts();
  render();
  // avertissements, détails et contenus calculés : écrits dans la langue du calcul
  if (state.result) toast(t('Les messages du calcul restent dans la langue du dernier calcul : relancez-le pour les traduire.'));
}

function initLang() {
  let stored = null;
  try {
    stored = localStorage.getItem(LANG_KEY);
  } catch {
    /* stockage indisponible */
  }
  setLang(detectLang(stored, navigator.languages?.length ? navigator.languages : [navigator.language ?? '']));
  applyStaticTexts();
}

function init() {
  initLang();
  // modèle de départ construit dans la langue choisie (exemple par défaut à la première visite)
  state.model = loadInitialModel();
  edits.reset(JSON.stringify(state.model));
  viewer = new Viewer($('#view'), { onPick: (label) => app.select(label) });
  $('#btn-new').addEventListener('click', () => {
    if (!confirm(t('Créer une nouvelle étude vide ? Le modèle courant sera remplacé (pensez à l’enregistrer).'))) return;
    state.selected = null;
    state.quick.from = '';
    app.update((m) => Object.assign(m, emptyModel()));
    state.tab = 'geometry';
    viewer.fit();
  });
  $('#btn-example').addEventListener('click', openExamples);
  $('#btn-save').addEventListener('click', () => download(`${slug(state.model.meta.title)}.eps.json`, JSON.stringify(state.model, null, 2)));
  $('#file-open').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const m = normalizeModel(JSON.parse(await file.text()));
      state.quick.from = '';
      app.update((cur) => replaceModel(cur, m));
      viewer.setView('iso');
      toast(t('Étude « {title} » chargée.', { title: m.meta.title }));
    } catch (err) {
      toast(t('Fichier illisible : {msg}', { msg: err.message }));
    }
    e.target.value = '';
  });
  $('#btn-run').addEventListener('click', () => run());
  $('#btn-report').addEventListener('click', openReport);
  $('#btn-xlsx').addEventListener('click', () => {
    if (!state.result) run(false); // calcul préalable si nécessaire
    if (state.result) openExportDialog(state);
    else toast(t('Calcul impossible : voir les erreurs du modèle.'));
  });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'enter') run();
    // Ctrl+Z ; Ctrl+Y ou Ctrl+Maj+Z. Fenêtre ouverte ou texte en cours de frappe : raccourci laissé au navigateur
    if ((key !== 'z' && key !== 'y') || typing() || document.querySelector('.modal-backdrop')) return;
    e.preventDefault();
    undo(key === 'y' || e.shiftKey);
  });
  document.addEventListener('focusin', (e) => (typed = { el: e.target, value: e.target.value }));
  $('#btn-undo').addEventListener('click', () => undo());
  $('#btn-redo').addEventListener('click', () => undo(true));
  initSplitters();
  initGridKeys();
  refreshPreview();
  scheduleSignals();
  render();
  viewer.setView('iso');
}

init();
