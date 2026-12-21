// Panneaux de saisie du modèle. Les tableaux de composants, les paramètres des
// cas de charge et ceux des codes sont générés à partir des descripteurs `fields`
// des registres : un nouveau composant / chargement / code apparaît sans
// modification de ce fichier.

import { h, editableTable, fieldForm, fieldInput, parseNumber } from './dom.js';
import { components } from '../components/index.js';
import { bendRadius, bendPipeOD } from '../components/bend.js';
import { SUPPORT_FAMILIES, hasAdvanced } from '../components/support.js';
import { loadTypes } from '../loads/index.js';
import { codes } from '../codes/index.js';
import { codeLevels } from '../codes/common.js';
import { newId } from '../core/model.js';
import { DEFAULT_SPECTRUM } from '../core/model.js';
import { seismicAxes, seismicLevels, defaultLevels, LEVELS } from '../loads/seismic.js';
import { parseRecords, recordsFromFile } from '../core/records.js';
import { COMPONENTS } from '../loads/forces.js';
import { PIPE_SIZES, schedulesOf } from '../core/pipeCatalog.js';
import { fmt } from '../core/units.js';
import { splitPipe, proposeLabels, SPLIT_TOL, convertPipe, conversionBlockers, defaultReducerEnd } from '../core/edit.js';
import { showModal } from './results.js';
import { mathNode, mathTextNode } from './math.js';
import { TRANSIENT, accelerogramCount, lowCountWarning } from '../transient.js';
import { openCatalogDialog } from './catalog.js';
import { missingTees } from './junctions.js';
import { t, decimals } from '../i18n.js';
import { materialFitsCode, sourceText, CODE_LABELS } from '../core/catalog.js';

const section = (title, ...content) => h('section', { class: 'card' }, h('h3', {}, title), ...content);
// Texte d'aide : masqué par défaut, affiché par le bouton (i) du titre qui le précède (tuckHelp).
// `keep` : texte toujours visible.
/** Paragraphe d'aide ; les textes sont traduits à l'affichage. */
const help = (...parts) => h('p', { class: 'help' }, ...parts.map((x) => (typeof x === 'string' ? t(x) : x)));

// État d'interface des volets repliables et des aides, hors de l'étude : les volets sont
// mémorisés dans le navigateur, les aides restent ouvertes le temps de la session.
const FOLD_KEY = 'easypipestress:folds';
const folds = (() => {
  try {
    return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}');
  } catch {
    return {};
  }
})();
const openHelp = new Set();

/** Carte repliable, repliée par défaut. Ses textes d'aide se lisent une fois le volet ouvert, sans bouton (i). */
function fold(key, title, ...content) {
  const onToggle = (e) => {
    folds[key] = e.currentTarget.open;
    try {
      localStorage.setItem(FOLD_KEY, JSON.stringify(folds));
    } catch {
      /* stockage indisponible : état non mémorisé */
    }
  };
  return h('details', { class: 'card fold', open: folds[key] === true, ontoggle: onToggle }, h('summary', {}, h('h3', {}, title)), ...content);
}

/**
 * Masque les textes d'aide d'un panneau et place un bouton (i) dans le titre qui les précède
 * (titre de carte, sous-titre, en-tête de cas de charge). Le bouton affiche ou masque l'aide ;
 * son infobulle en donne le texte. Restent visibles les aides marquées `data-keep` et celles
 * d'un volet repliable : déjà replié par défaut, il montre tout son contenu à l'ouverture.
 */
function tuckHelp(root, scope) {
  const groups = new Map();
  for (const p of root.querySelectorAll('.help')) {
    if (p.dataset.keep !== undefined || p.closest('details.fold')) continue;
    // titre le plus proche : parmi les éléments qui précèdent, en remontant d'un niveau à la fois
    let head = null;
    for (let el = p; el && el !== root && !head; el = el.parentElement) {
      for (let sib = el.previousElementSibling; sib && !head; sib = sib.previousElementSibling) {
        if (sib.matches('h3, h4, summary, .card-head')) head = sib;
      }
    }
    if (!head) continue;
    if (!groups.has(head)) groups.set(head, []);
    groups.get(head).push(p);
  }
  let n = 0;
  for (const [head, list] of groups) {
    const key = `${scope}|${n++}|${head.textContent.slice(0, 40)}`;
    const show = (open) => {
      for (const p of list) p.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      btn.classList.toggle('on', open);
    };
    const btn = h(
      'button',
      {
        class: 'info',
        type: 'button',
        title: list.map((p) => p.textContent).join('\n\n'),
        'aria-label': t('Aide'),
        onclick: (e) => {
          // dans le titre d'un volet repliable : ne pas replier le volet
          e.preventDefault();
          e.stopPropagation();
          const open = !openHelp.has(key);
          if (open) openHelp.add(key);
          else openHelp.delete(key);
          show(open);
        },
      },
      'i',
    );
    // dans le titre lui-même (h3 d'un volet repliable compris) ; avant le bouton de suppression d'un en-tête de cas
    const host = head.matches('summary') ? head.querySelector('h3') ?? head : head;
    if (head.matches('.card-head')) host.insertBefore(btn, host.lastElementChild);
    else host.append(btn);
    show(openHelp.has(key));
  }
  return root;
}

// ---------------------------------------------------------------- Projet
function projectPanel(app) {
  const m = app.state.model;
  const set = (fn) => app.update(fn);
  const settingsFields = [
    { key: 'vertical', label: t('Axe vertical (pesanteur vers –)'), type: 'select', options: () => ['Z', 'Y', 'X'] },
    { key: 'tRef', label: t('Température de référence (montage)'), unit: '°C', type: 'number' },
    { key: 'meshMaxLength', label: t('Longueur maximale d’élément'), unit: 'mm', type: 'number', title: 'Discrétisation des tubes droits (précision du poids réparti et de l’analyse modale)' },
    { key: 'bendDivisionAngle', label: t('Angle maximal par élément de coude'), unit: '°', type: 'number' },
    { key: 'shear', label: t('Déformation d’effort tranchant (Timoshenko)'), type: 'checkbox', default: true },
    {
      key: 'solver',
      label: t('Solveur'),
      type: 'select',
      options: () => ['linear', 'nonlinear', 'transient'],
      optionLabel: (v) => (v === 'nonlinear' ? t('non linéaire — expérimental (appuis posés, jeux, butées, frottement)') : v === 'transient' ? t('temporel — expérimental (non linéaire, séisme par accélérogrammes)') : t('linéaire (par défaut)')),
      title: 'Linéaire : les supports à contact reçoivent une hypothèse, contrôlée après calcul et signalée si elle est en défaut. Non linéaire (expérimental) : le poids et la dilatation sont calculés par états, avec recherche de l’état des contacts — appui simple qui décolle, jeu qui se ferme, butée d’un support à ressort. Le frottement des supports (coefficient μ, réglages avancés des supports) n’est pris en compte que par ce solveur. Le séisme reste linéaire, tous supports actifs, sans frottement. Temporel (expérimental) : poids et dilatation comme le solveur non linéaire ; le séisme n’est plus spectral, il est intégré dans le temps sous des accélérogrammes artificiels compatibles avec les spectres saisis, chaque support à contact gardant son comportement réel (appui qui décolle, jeu qui se ferme, butée de support à ressort), sans frottement. Calcul nettement plus long.',
    },
    // nombre de jeux d'accélérogrammes : demandé seulement avec le solveur temporel
    ...(m.settings.solver === 'transient'
      ? [
          {
            key: 'accelerograms',
            label: t('Nombre de jeux d’accélérogrammes'),
            type: 'number',
            placeholder: String(TRANSIENT.count),
            title: t('Chaque jeu comprend trois accélérogrammes indépendants (un par direction), appliqués ensemble. {count} par défaut, {min} au minimum. USNRC SRP 3.7.1 : {linear} au moins en linéaire, plus de {linear} en non linéaire (supports à contact). Moins de {mean} jeux : la valeur la plus défavorable est retenue ; {mean} ou plus : la moyenne des maxima.', { count: TRANSIENT.count, min: TRANSIENT.minCount, linear: TRANSIENT.advised.linear, mean: TRANSIENT.meanFrom }),
          },
        ]
      : []),
    {
      key: 'thermalModulus',
      label: t('Module d’Young de la dilatation'),
      type: 'select',
      options: () => ['hot', 'cold'],
      optionLabel: (v) => (v === 'cold' ? t('à froid Ec (contraintes et réactions à Ec)') : t('à chaud Eh (réactions à chaud ; éq. 7 et 8 ramenées à Ec)')),
      title: 'À chaud (défaut) : la dilatation est calculée avec le module à la température de chaque tube ; déplacements et réactions sont ceux de l’état chaud, et l’étendue de moments des éq. (7) et (8) est multipliée par Ec/Eh (RCC-M C 3672.3 : S_E se calcule avec le module à froid). À froid : calcul direct avec Ec (réactions majorées de Ec/Eh).',
    },
    {
      key: 'modalModulus',
      label: t('Module d’Young des modes propres et du séisme'),
      type: 'select',
      options: () => ['cold', 'hot'],
      optionLabel: (v) => (v === 'hot' ? t('à chaud Eh (module à la température de chaque tube)') : t('à froid Ec (défaut)')),
      title: 'Module d’Young de la raideur des analyses dynamiques : modes propres, séisme spectral, statique équivalent et temporel. À froid (défaut, pratique usuelle) : Ec. À chaud : Eh à la température de chaque tube ; les fréquences baissent de √(Eh/Ec), d’environ 3 % à 200 °C pour un acier au carbone, ce qui peut rapprocher la tuyauterie du pic du spectre. Les masses sont inchangées.',
    },
    { key: 'teeRigidBranch', label: t('Tés : tronçon rigide au départ de la dérivation (De/2 du collecteur)'), type: 'checkbox', default: true, title: 'Coché : la dérivation est rigide de l’axe du collecteur jusqu’à sa paroi ; elle est vérifiée au nœud du té avec le facteur i du té.' },
    { key: 'bendInnerPoints', label: t('Coudes : vérifier aussi les nœuds intérieurs (sinon extrémités A et B seulement)'), type: 'checkbox', default: true, title: 'Coché : contraintes vérifiées à tous les nœuds du coude (A, intermédiaires, M, B). Décoché : aux seules extrémités du coude, comme certains logiciels.' },
    { key: 'checkThickness', label: t('Vérifier l’épaisseur minimale (tenue à la pression seule)'), type: 'checkbox', default: false },
    { key: 'allowances', label: t('Prendre en compte la tolérance de fabrication et la surépaisseur de corrosion'), type: 'checkbox', default: false, title: 'Ajoute les colonnes « Tol. » et « Corr. » aux sections ; utilisées dans la vérification d’épaisseur minimale. Les contraintes des équations du code restent calculées avec l’épaisseur nominale.' },
  ];
  return h(
    'div',
    {},
    section(
      t('Étude'),
      fieldForm(
        [
          { key: 'title', label: t('Titre'), type: 'text' },
          { key: 'author', label: t('Auteur'), type: 'text' },
          { key: 'notes', label: t('Notes'), type: 'text' },
        ],
        m.meta,
        (k, v) => set((mm) => (mm.meta[k] = v)),
        { focusPrefix: 'meta' },
      ),
    ),
    section(
      t('Paramètres de calcul'),
      fieldForm(settingsFields, { ...m.settings, accelerograms: m.settings.accelerograms ?? TRANSIENT.count }, (k, v) => set((mm) => (mm.settings[k] = v)), { model: m, focusPrefix: 'settings' }),
      // solveur temporel : nombre de jeux bas signalé dès la saisie, avec la règle de dépouillement
      m.settings.solver === 'transient' ? setsHint(m) : null,
    ),
    section(
      t('Coordonnées imposées'),
      help('Les coordonnées des autres nœuds sont déduites des DX, DY, DZ des tubes. Un nœud de chaque réseau non connexe doit être positionné (à défaut, il est placé à l’origine).'),
      editableTable({
        columns: [
          { key: 'node', label: t('Nœud'), type: 'text', width: 60 },
          { key: 'x', label: t('X'), unit: 'mm', type: 'number' },
          { key: 'y', label: t('Y'), unit: 'mm', type: 'number' },
          { key: 'z', label: t('Z'), unit: 'mm', type: 'number' },
        ],
        rows: m.nodeCoords,
        model: m,
        focusPrefix: 'coords',
        onEdit: (i, k, v) => set((mm) => (mm.nodeCoords[i][k] = v)),
        onDelete: (i) => set((mm) => mm.nodeCoords.splice(i, 1)),
        onAdd: () => set((mm) => mm.nodeCoords.push({ node: '', x: 0, y: 0, z: 0 })),
      }),
    ),
    renderSections(app),
    renderMaterials(app),
  );
}

function renderSections(app) {
  const m = app.state.model;
  return section(
    t('Sections'),
    editableTable({
      columns: [
        { key: 'id', label: t('Repère'), type: 'text', width: 90 },
        { key: 'od', label: t('diamètre::De'), unit: 'mm', type: 'number' },
        { key: 't', label: t('e nom.'), unit: 'mm', type: 'number' },
        ...(m.settings.allowances
          ? [
              { key: 'millTol', label: t('Tol.'), unit: '%', type: 'number', title: 'Tolérance négative de fabrication (épaisseur minimale)' },
              { key: 'corrosion', label: t('Corr.'), unit: 'mm', type: 'number', title: 'Surépaisseur de corrosion (épaisseur minimale)' },
            ]
          : []),
        { key: 'fluidDensity', label: t('ρ fluide'), unit: 'kg/m³', type: 'number' },
        { key: 'insulThk', label: t('Calorifuge'), unit: 'mm', type: 'number' },
        { key: 'insulDensity', label: t('ρ calo.'), unit: 'kg/m³', type: 'number' },
      ],
      rows: m.sections,
      model: m,
      focusPrefix: 'sec',
      onEdit: (i, k, v) =>
        app.update((mm) => {
          const old = mm.sections[i].id;
          mm.sections[i][k] = v;
          if (k === 'id') for (const c of mm.components) if (c.section === old) c.section = v;
        }),
      onDelete: (i) => app.update((mm) => mm.sections.splice(i, 1)),
      onAdd: () => app.update((mm) => mm.sections.push({ ...structuredClone(mm.sections[mm.sections.length - 1] ?? SECTION_DEFAULTS), id: `SEC${mm.sections.length + 1}` })),
    }),
    catalogPicker(app),
  );
}

const SECTION_DEFAULTS = { od: 114.3, t: 6.02, millTol: 12.5, corrosion: 0, fluidDensity: 1000, insulThk: 0, insulDensity: 0 };

/** Ajout d'une section normalisée ASME B36.10M (acier carbone) ou B36.19M (inoxydable). */
function catalogPicker(app) {
  const cat = (app.state.pipeCatalog ??= { std: 'B36.10M', nps: '6', sch: '40' });
  const size = PIPE_SIZES.find((x) => x.nps === cat.nps) ?? PIPE_SIZES[0];
  const scheds = schedulesOf(cat.std, size);
  if (!scheds.some(([k]) => k === cat.sch)) cat.sch = (scheds.find(([k]) => k === 'STD' || k === '40S') ?? scheds[0])?.[0];
  const thk = scheds.find(([k]) => k === cat.sch)?.[1];
  const set = (k) => (e) => app.setUi(() => (cat[k] = e.target.value));
  const add = () =>
    app.update((mm) => {
      const label = cat.std === 'B36.19M' ? cat.sch : `Sch${cat.sch}`;
      let id = `DN${size.dn}-${label}`;
      for (let k = 2; mm.sections.some((x) => x.id === id); k++) id = `DN${size.dn}-${label}-${k}`;
      const last = mm.sections[mm.sections.length - 1] ?? SECTION_DEFAULTS;
      mm.sections.push({
        ...structuredClone(SECTION_DEFAULTS),
        // fluide, calorifuge, tolérances : repris de la dernière section
        ...Object.fromEntries(['millTol', 'corrosion', 'fluidDensity', 'insulThk', 'insulDensity'].map((k) => [k, last[k] ?? SECTION_DEFAULTS[k]])),
        id,
        name: `DN${size.dn} (NPS ${size.nps}) ${cat.std === 'B36.19M' ? cat.sch : `Sch ${cat.sch}`} — ASME ${cat.std} (${fmt(size.od, 1)} × ${fmt(thk, 2)})`,
        od: size.od,
        t: thk,
      });
    });
  return h(
    'div',
    { class: 'toolbar catalog' },
    h('span', { class: 'muted' }, t('Catalogue :')),
    h('select', { title: t('Norme'), onchange: set('std') }, ['B36.10M', 'B36.19M'].map((x) => h('option', { value: x, selected: x === cat.std }, x === 'B36.10M' ? t('ASME B36.10M (acier carbone)') : t('ASME B36.19M (inoxydable)')))),
    h('select', { title: t('Diamètre nominal'), onchange: set('nps') }, PIPE_SIZES.map((x) => h('option', { value: x.nps, selected: x.nps === size.nps }, `DN${x.dn} — NPS ${x.nps} (${fmt(x.od, 1)})`))),
    h('select', { title: t('Schedule (épaisseur)'), onchange: set('sch') }, scheds.map(([k, e]) => h('option', { value: k, selected: k === cat.sch }, `${cat.std === 'B36.19M' ? k : `Sch ${k}`} — ${fmt(e, 2)} mm`))),
    h('button', { class: 'small', onclick: add, disabled: !(thk > 0) }, t('Ajouter la section')),
  );
}

/** Origine d'un matériau tiré du catalogue, et avertissement s'il n'est pas établi pour le code du projet. */
function originNote(mat, m) {
  if (!mat.origin) return null;
  const fits = materialFitsCode(mat, m.code?.id);
  const valid = (mat.origin.codes ?? []).map((c) => CODE_LABELS[c] ?? c).join(', ');
  return h(
    'p',
    { class: fits === false ? 'warn-text' : 'muted', dataset: { keep: '' } },
    t('Source : {source} (catalogue) — colonne S valable pour {codes}.', { source: sourceText(mat.origin), codes: valid }),
    fits === false ? ` ${t('Le code du projet est {code} : contrainte admissible à vérifier.', { code: codes.get(m.code.id)?.short ?? m.code.id })}` : '',
  );
}

function renderMaterials(app) {
  const m = app.state.model;
  const st = app.state;
  if (!m.materials.find((x) => x.id === st.matSel)) st.matSel = m.materials[0]?.id ?? null;
  const mat = m.materials.find((x) => x.id === st.matSel);
  const mi = m.materials.indexOf(mat);
  return section(
    t('Matériaux'),
    help(codes.has(m.code?.id) && codes.get(m.code.id).materialHelp ? codes.get(m.code.id).materialHelp : t('Valeurs par défaut indicatives : à remplacer par celles de l’édition du code applicable.'), ' ', t('α est le coefficient moyen de dilatation entre 20 °C et T.')),
    h(
      'div',
      { class: 'toolbar' },
      h(
        'select',
        { onchange: (e) => app.setUi(() => (st.matSel = e.target.value)) },
        m.materials.map((x) => h('option', { value: x.id, selected: x.id === st.matSel }, x.id)),
      ),
      h('button', { class: 'small', onclick: () => app.update((mm) => { const c = structuredClone(mat ?? mm.materials[0]); c.id = `${c.id}-copie`; mm.materials.push(c); st.matSel = c.id; }) }, t('Dupliquer')),
      h('button', { class: 'small', title: t('Catalogue privé de matériaux chargé depuis vos fichiers CSV'), onclick: () => openCatalogDialog(app) }, t('Catalogue…')),
      mat && m.materials.length > 1 ? h('button', { class: 'small danger', onclick: () => app.update((mm) => mm.materials.splice(mi, 1)) }, t('Supprimer')) : null,
    ),
    mat
      ? h(
          'div',
          {},
          originNote(mat, m),
          fieldForm(
            [
              { key: 'id', label: t('Repère'), type: 'text' },
              { key: 'name', label: t('Désignation'), type: 'text' },
              { key: 'density', label: t('Masse volumique'), unit: 'kg/m³', type: 'number' },
              { key: 'nu', label: t('Coefficient de Poisson'), type: 'number' },
            ],
            mat,
            (k, v) =>
              app.update((mm) => {
                const old = mm.materials[mi].id;
                mm.materials[mi][k] = v;
                if (k === 'id') {
                  for (const c of mm.components) if (c.material === old) c.material = v;
                  st.matSel = v;
                }
              }),
            { focusPrefix: `mat${mi}` },
          ),
          editableTable({
            columns: [
              { key: 'T', label: t('T'), unit: '°C', type: 'number' },
              { key: 'E', label: t('E'), unit: 'MPa', type: 'number' },
              { key: 'alpha', label: t('α moy.'), unit: '10⁻⁶/°C', type: 'number' },
              { key: 'S', label: t('S'), unit: 'MPa', type: 'number' },
              { key: 'Sy', label: t('Sy'), unit: 'MPa', type: 'number' },
            ],
            rows: mat.table,
            model: m,
            focusPrefix: `mattab${mi}`,
            onEdit: (i, k, v) => app.update((mm) => (mm.materials[mi].table[i][k] = v)),
            onDelete: (i) => app.update((mm) => mm.materials[mi].table.splice(i, 1)),
            onAdd: () => app.update((mm) => { const t = mm.materials[mi].table; t.push({ ...(t[t.length - 1] ?? { T: 20, E: 200000, alpha: 12, S: 100, Sy: 200 }), T: (t[t.length - 1]?.T ?? 0) + 50 }); }),
            addLabel: t('Ajouter une température'),
          }),
        )
      : null,
  );
}

// ---------------------------------------------------------------- Géométrie
/** Champs des tubes reportés sur les lignes suivantes identiques lors d'une modification. */
const CASCADE_KEYS = ['section', 'material', 'T1', 'P1'];

export function componentTable(app, type, { emptyText } = {}) {
  const def = components.get(type);
  const m = app.state.model;
  const rows = m.components.filter((c) => c.type === type);
  const sel = app.state.selected;
  // réglages avancés du composant (robinet : centre de gravité excentré) : à la demande, comme
  // pour les supports, et d'office dès qu'une ligne en utilise un
  let toggle = null;
  let columns = type === 'bend' ? bendColumns(def.fields, m) : def.fields;
  if (def.advanced?.length) {
    const adv = (app.state.quick.adv ??= {});
    const forced = rows.some((c) => def.advanced.some((f) => c[f.key] != null && String(c[f.key]).trim() !== ''));
    const open = forced || adv[type] === true;
    toggle = h(
      'label',
      { class: `check${forced ? ' muted' : ''}`, title: forced ? t('Affichés parce qu’une ligne les utilise') : t('Afficher les colonnes des réglages avancés') },
      h('input', { type: 'checkbox', checked: open, disabled: forced, onchange: (e) => app.setUi(() => (adv[type] = e.target.checked)) }),
      ` ${t('réglages avancés ({what})', { what: def.advancedLabel ? t(def.advancedLabel) : def.advanced.map((f) => t(f.label).toLowerCase()).join(', ') })}`,
    );
    if (open) columns = [...columns.slice(0, -1), ...def.advanced, columns[columns.length - 1]];
  }
  const table = editableTable({
    columns,
    rows,
    model: m,
    focusPrefix: type,
    empty: emptyText,
    rowAttrs: (row) => ({
      class: sel && (row.node === sel || row.n1 === sel || row.n2 === sel) ? 'sel' : '',
      // saisie dans la ligne : mise en évidence du composant dans la vue ; le dernier tube saisi est
      // retenu pour « Diviser un tube » (la mise en évidence s'efface quand on clique le bouton)
      onfocusin: () => {
        if (type === 'pipe') app.state.lastPipe = row.id;
        app.highlight(row.id);
      },
      onfocusout: (e) => !e.currentTarget.contains(e.relatedTarget) && app.highlight(null),
    }),
    onEdit: (i, k, v) =>
      app.update((mm) => {
        const c = mm.components.find((x) => x.id === rows[i].id);
        const old = c[k];
        c[k] = v;
        // coudes : un rayon saisi fait passer le type à Manuel ; un type normalisé efface le rayon saisi,
        // le type Manuel part du rayon retenu jusque-là
        if (type === 'bend' && k === 'radius') c.radiusType = +v > 0 ? 'manual' : old > 0 && c.radiusType === 'manual' ? '' : c.radiusType;
        if (type === 'bend' && k === 'radiusType') {
          const od = bendPipeOD(mm, c);
          if (v !== 'manual') c.radius = '';
          else if (!(+c.radius > 0) && od) c.radius = bendRadius({ ...c, radiusType: old, radius: '' }, od).R;
        }
        // tubes : la nouvelle valeur (section, matériau, T, P) est reportée sur les
        // lignes suivantes du tableau qui avaient la même valeur, jusqu'à la première différente
        if (type === 'pipe' && CASCADE_KEYS.includes(k) && app.state.quick.cascade !== false) {
          const same = (x) => String(x ?? '') === String(old ?? '');
          const list = mm.components.filter((x) => x.type === 'pipe');
          const changed = [c];
          for (const next of list.slice(list.indexOf(c) + 1)) {
            if (!same(next[k])) break;
            next[k] = v;
            changed.push(next);
          }
          // réductions raccordées à un tube modifié : matériau, T, P suivent ; pour la
          // section, seule l'extrémité raccordée à ce tube (section « De » ou « À ») suit
          const touches = (node) => changed.some((p) => String(p.n1) === String(node) || String(p.n2) === String(node));
          for (const r of mm.components.filter((x) => x.type === 'reducer')) {
            if (k === 'section') {
              if (touches(r.n1) && same(r.section)) r.section = v;
              if (touches(r.n2) && same(r.section2)) r.section2 = v;
            } else if (same(r[k]) && (touches(r.n1) || touches(r.n2))) r[k] = v;
          }
        }
      }),
    onDelete: (i) => app.update((mm) => mm.components.splice(mm.components.findIndex((x) => x.id === rows[i].id), 1)),
    onAdd: () =>
      app.update((mm) => {
        const c = def.create(mm, { node: sel ?? '', from: sel ?? '' });
        c.id = newId(mm);
        mm.components.push(c);
      }),
    addLabel: t(def.label).toLowerCase(),
    extraButtons:
      type === 'pipe'
        ? [
            h('button', { class: 'small', title: t('Découper un tube en plusieurs tubes (nouveaux nœuds), par exemple pour insérer un robinet ou un support'), onclick: () => openSplitDialog(app) }, t('✂ diviser un tube')),
            h('button', { class: 'small', title: t('Remplacer un tube par une réduction ou un robinet, aux mêmes nœuds'), onclick: () => openConvertDialog(app) }, t('⇄ transformer un tube')),
          ]
        : [],
  });
  return toggle ? h('div', {}, toggle, table) : table;
}

/**
 * Colonnes du tableau des coudes : la case Rayon affiche le rayon retenu. Avec un type normalisé, il
 * est calculé d'après le diamètre du tube (en gris) ; le modifier fait passer le type à Manuel.
 */
function bendColumns(fields, m) {
  return fields.map((f) =>
    f.key !== 'radius'
      ? f
      : {
          ...f,
          render: (row, i, onEdit) => {
            const od = bendPipeOD(m, row);
            const manual = row.radiusType === 'manual' || +row.radius > 0;
            const r = od ? bendRadius(row, od) : null;
            const shown = manual ? row.radius : r ? r.R : '';
            const title = manual
              ? t('Rayon saisi (type Manuel). Le vider ramène au type 1,5 De.')
              : r
                ? r.warning
                  ? t('Rayon retenu d’après le type et le tube (De {od} mm) : {warning}. Le modifier fait passer le type à Manuel.', { od: fmt(od, 1), warning: r.warning })
                  : t('Rayon retenu d’après le type et le tube (De {od} mm). Le modifier fait passer le type à Manuel.', { od: fmt(od, 1) })
                : t('Rayon calculé d’après le type, une fois le coude raccordé à un tube de section connue.');
            return h('input', {
              type: 'text',
              inputmode: 'decimal',
              class: manual ? 'num' : 'num derived',
              value: shown ?? '',
              placeholder: manual ? t('à saisir') : t('selon type'),
              title,
              dataset: { focus: `bend:${row.id ?? i}:radius` },
              onchange: (e) => onEdit(i, 'radius', parseNumber(e.target.value)),
            });
          },
        },
  );
}

/** Le modèle a des supports à contact (appuis posés, jeux, fins de course) : la règle « non linéaire » s'applique. */
function hasContacts(m) {
  return m.components.some((c) => c.type === 'support' && (['rest', 'restguide'].includes(c.kind) || (c.gap != null && String(c.gap).trim() !== '') || c.travelUp || c.travelDown));
}

/** Rappel sous le nombre de jeux d'accélérogrammes : avertissement s'il est bas, règle moyenne / maximum. */
function setsHint(m) {
  const n = accelerogramCount(m.settings);
  const low = lowCountWarning(n, hasContacts(m) || 0);
  const rule = n >= TRANSIENT.meanFrom ? t('{n} jeux : la moyenne des maxima des jeux est retenue.', { n }) : t('{n} jeux : la valeur la plus défavorable des jeux est retenue (moyenne des maxima à partir de {from} jeux).', { n, from: TRANSIENT.meanFrom });
  // l'avertissement reste visible quand les aides sont repliées
  return low ? h('p', { class: 'help warn-text', dataset: { keep: '' } }, `⚠ ${low}`) : h('p', { class: 'help' }, rule);
}

/** Tube proposé dans une fenêtre : le dernier tube saisi dans le tableau, sinon un tube du nœud sélectionné, sinon le premier. */
function proposedPipe(app, pipes) {
  const sel = app.state.selected;
  return pipes.find((p) => p.id === app.state.lastPipe) ?? pipes.find((p) => String(p.n1) === sel || String(p.n2) === sel) ?? pipes[0];
}

/** Fenêtre « Transformer un tube » : réduction ou robinet aux mêmes nœuds. */
function openConvertDialog(app) {
  const m = app.state.model;
  const pipes = m.components.filter((c) => c.type === 'pipe');
  if (!pipes.length) return app.toast(t('Aucun tube à transformer.'));
  const len = (p) => Math.hypot(+p.dx || 0, +p.dy || 0, +p.dz || 0);
  const first = proposedPipe(app, pipes);
  const st = { id: first.id, kind: 'reducer', rkind: 'concentric', section2: defaultReducerEnd(m, first), mass: 100, label: '' };
  const body = h('div', { class: 'split-dialog' });
  const render = () => {
    const p = pipes.find((x) => x.id === st.id);
    const blocked = conversionBlockers(m, p);
    const row = (label, input, title) => h('div', { class: 'row' }, h('label', { title }, label), input);
    body.replaceChildren(
      h('p', { class: 'help' }, t('Le tube est remplacé, aux mêmes nœuds et avec la même longueur, par une réduction (section « De » et matériau, T, P du tube) ou par un robinet (raccordé à la section du tube).')),
      row(t('Tube'), h('select', { onchange: (e) => ((st.id = e.target.value), (st.section2 = defaultReducerEnd(m, pipes.find((x) => x.id === st.id))), render()) }, pipes.map((x) => h('option', { value: x.id, selected: x.id === st.id }, `${x.n1} → ${x.n2} (${fmt(len(x), 0)} mm, ${x.section})`)))),
      row(t('Transformer en'), h('select', { onchange: (e) => ((st.kind = e.target.value), render()) }, h('option', { value: 'reducer', selected: st.kind === 'reducer' }, t('réduction')), h('option', { value: 'valve', selected: st.kind === 'valve' }, t('robinet')))),
      ...(st.kind === 'reducer'
        ? [
            row(t('Type'), h('select', { onchange: (e) => (st.rkind = e.target.value) }, h('option', { value: 'concentric', selected: st.rkind === 'concentric' }, t('concentrique')), h('option', { value: 'eccentric', selected: st.rkind === 'eccentric' }, t('excentrique')))),
            row(t('Section « De »'), h('span', {}, p.section)),
            row(t('Section « À »'), h('select', { onchange: (e) => (st.section2 = e.target.value) }, m.sections.map((x) => h('option', { value: x.id, selected: x.id === st.section2 }, x.name || x.id))), t('Section au nœud d’arrivée du tube')),
          ]
        : [
            row(t('Masse'), h('input', { type: 'text', inputmode: 'decimal', class: 'num', value: st.mass, oninput: (e) => (st.mass = parseNumber(e.target.value)) }), t('Masse du robinet vide (kg) ; le fluide contenu est ajouté automatiquement')),
            row(t('Repère'), h('input', { type: 'text', value: st.label, oninput: (e) => (st.label = e.target.value) })),
          ]),
      blocked ? h('p', { class: 'err' }, blocked) : null,
      h(
        'div',
        { class: 'toolbar' },
        h(
          'button',
          {
            class: 'primary',
            disabled: !!blocked,
            onclick: () => {
              const opts = st.kind === 'reducer' ? { kind: st.rkind, section2: st.section2 } : { mass: st.mass, label: st.label.trim() };
              try {
                convertPipe(structuredClone(m), st.id, st.kind, opts);
              } catch (err) {
                return app.toast(err.message);
              }
              app.update((mm) => convertPipe(mm, st.id, st.kind, opts));
              document.querySelector('.modal-backdrop')?.remove();
              app.toast(st.kind === 'reducer' ? t('Tube {a} → {b} transformé en réduction.', { a: p.n1, b: p.n2 }) : t('Tube {a} → {b} transformé en robinet.', { a: p.n1, b: p.n2 }));
            },
          },
          t('Transformer'),
        ),
      ),
    );
  };
  render();
  showModal(t('Transformer un tube'), body, { label: t('Transformer un tube') });
}

/** Fenêtre « Diviser un tube » : parties égales ou longueurs saisies, repères des nouveaux nœuds. */
function openSplitDialog(app) {
  const m = app.state.model;
  const pipes = m.components.filter((c) => c.type === 'pipe');
  if (!pipes.length) return app.toast(t('Aucun tube à diviser.'));
  const len = (p) => Math.hypot(+p.dx || 0, +p.dy || 0, +p.dz || 0);
  const st = { id: proposedPipe(app, pipes).id, mode: 'equal', parts: 2, lengths: '', labels: '' };
  const body = h('div', { class: 'split-dialog' });
  const render = () => {
    const p = pipes.find((x) => x.id === st.id);
    const L = len(p);
    const ls = String(st.lengths).split(/[;\s]+/).filter(Boolean).map(parseNumber);
    const sum = ls.reduce((s, x) => s + (x || 0), 0);
    const rest = L - sum;
    // nombre de nouveaux nœuds : parties − 1 (le reste éventuel forme une partie de plus)
    const k = st.mode === 'equal' ? Math.max(1, Math.round(+st.parts || 2) - 1) : Math.max(1, ls.length - (Math.abs(rest) <= SPLIT_TOL ? 1 : 0));
    const auto = proposeLabels(m, p, k).join(' ; ');
    const preview = (() => {
      const n = Math.round(+st.parts || 0);
      if (st.mode === 'equal') return n >= 2 ? t('{n} tubes de {l} mm', { n, l: fmt(L / n, 1) }) : '';
      if (!ls.length) return '';
      const head = t('Somme {s} mm sur {l} mm', { s: fmt(sum, 1), l: fmt(L, 1) });
      if (Math.abs(rest) <= SPLIT_TOL) return t('{head} : longueur complète, {n} tubes.', { head, n: ls.length });
      if (rest > 0) return t('{head} : reste {r} mm, affecté à une dernière partie ({n} tubes).', { head, r: fmt(rest, 1), n: ls.length + 1 });
      return t('{head} : dépassement de {r} mm.', { head, r: fmt(-rest, 1) });
    })();
    const over = st.mode === 'lengths' && rest < -SPLIT_TOL;
    body.replaceChildren(
      h('p', { class: 'help' }, t('Le tube est remplacé par plusieurs tubes de mêmes section, matériau, T et P, reliés par de nouveaux nœuds (pour y placer un robinet, un support, une masse…).')),
      h(
        'div',
        { class: 'row' },
        h('label', {}, t('Tube')),
        h('select', { onchange: (e) => ((st.id = e.target.value), (st.labels = ''), render()) }, pipes.map((x) => h('option', { value: x.id, selected: x.id === st.id }, `${x.n1} → ${x.n2} (${fmt(len(x), 1)} mm)`))),
      ),
      h(
        'div',
        { class: 'row' },
        h('label', {}, t('Découpage')),
        h(
          'select',
          { onchange: (e) => ((st.mode = e.target.value), (st.labels = ''), render()) },
          h('option', { value: 'equal', selected: st.mode === 'equal' }, t('en parties égales')),
          h('option', { value: 'lengths', selected: st.mode === 'lengths' }, 'longueurs saisies'),
        ),
      ),
      st.mode === 'equal'
        ? h('div', { class: 'row' }, h('label', {}, t('Nombre de parties')), h('input', { type: 'number', min: 2, step: 1, value: st.parts, class: 'num', oninput: (e) => ((st.parts = e.target.value), (st.labels = ''), refresh()) }))
        : h(
            'div',
            { class: 'row' },
            h('label', { title: 'Longueurs successives depuis le nœud de départ, séparées par « ; » ; s’il reste une longueur, elle forme une dernière partie' }, t('Longueurs (mm)')),
            h('input', { type: 'text', placeholder: t('ex. 500 ; 400'), value: st.lengths, oninput: (e) => ((st.lengths = e.target.value), (st.labels = ''), refresh()) }),
          ),
      h('div', { class: 'row' }, h('label', { title: 'Repères des nouveaux nœuds, dans l’ordre depuis le nœud de départ, séparés par « ; »' }, t('Nouveaux nœuds')), h('input', { type: 'text', placeholder: auto, value: st.labels, oninput: (e) => (st.labels = e.target.value) })),
      h('p', { class: over ? 'err' : 'muted' }, preview),
      h(
        'div',
        { class: 'toolbar' },
        h(
          'button',
          {
            class: 'primary',
            onclick: () => {
              const labelInput = String(st.labels);
              const opts = {
                parts: st.mode === 'equal' ? +st.parts : undefined,
                lengths: st.mode === 'lengths' ? String(st.lengths).split(/[;\s]+/).filter(Boolean).map(parseNumber) : undefined,
                labels: labelInput.trim() ? labelInput.split(/[;,\s]+/).filter(Boolean) : undefined,
              };
              try {
                // essai sur une copie, puis application (une seule mise à jour du modèle)
                splitPipe(structuredClone(m), st.id, opts);
              } catch (err) {
                return app.toast(err.message);
              }
              let names = [];
              app.update((mm) => (names = splitPipe(mm, st.id, opts)));
              document.querySelector('.modal-backdrop')?.remove();
              app.toast(t('Tube divisé : nouveaux nœuds {names}.', { names: names.join(', ') }));
            },
          },
          t('Diviser'),
        ),
      ),
    );
  };
  // mise à jour de l'aperçu et des repères proposés sans perdre le focus du champ saisi
  const refresh = () => {
    const active = document.activeElement;
    const pos = active?.selectionStart;
    const idx = [...body.querySelectorAll('input')].indexOf(active);
    render();
    const again = body.querySelectorAll('input')[idx];
    if (again) {
      again.focus();
      if (pos != null && again.setSelectionRange && again.type === 'text') again.setSelectionRange(pos, pos);
    }
  };
  render();
  showModal(t('Diviser un tube'), body, { label: t('Diviser un tube') });
}

function nextNodeId(model, from) {
  const ids = [from, ...model.nodeCoords.map((n) => n.node)];
  for (const c of model.components) for (const k of ['n1', 'n2', 'node']) ids.push(c[k]);
  let max = 0;
  for (const id of ids) if (/^\d+$/.test(String(id ?? '').trim())) max = Math.max(max, +id);
  return String(Math.floor(max / 10) * 10 + 10);
}

function geometryPanel(app) {
  const m = app.state.model;
  const q = app.state.quick;
  const LINE_TYPES = ['pipe', 'valve', 'reducer'];
  const pipes = m.components.filter((c) => LINE_TYPES.includes(c.type));
  const isValve = q.kind === 'valve';
  const isReducer = q.kind === 'reducer';
  if (!q.from) q.from = pipes.length ? String(pipes[pipes.length - 1].n2) : String(m.nodeCoords[0]?.node ?? '10');
  const add = () => {
    const d = [parseNumber(q.dx) || 0, parseNumber(q.dy) || 0, parseNumber(q.dz) || 0];
    if (Math.hypot(...d) === 0) return app.toast(t('Saisir au moins une composante DX, DY ou DZ non nulle.'));
    app.update((mm) => {
      const from = String(q.from).trim();
      const to = String(q.to || '').trim() || nextNodeId(mm, from);
      if (to === from) return app.toast(t('Nœuds de départ et d’arrivée identiques.'));
      const incoming = mm.components.filter((c) => LINE_TYPES.includes(c.type) && (String(c.n1) === from || String(c.n2) === from));
      let c;
      if (isValve) c = components.get('valve').create(mm, { from, to, dx: d[0], dy: d[1], dz: d[2], mass: parseNumber(q.vmass) || 100 });
      else if (isReducer) {
        c = components.get('reducer').create(mm, { from, to, dx: d[0], dy: d[1], dz: d[2] });
        c.kind = q.rkind === 'eccentric' ? 'eccentric' : 'concentric';
        if (q.rsec && mm.sections.some((x) => x.id === q.rsec)) c.section2 = q.rsec;
      } else c = components.get('pipe').create(mm, { from, to, dx: d[0], dy: d[1], dz: d[2] });
      c.id = newId(mm);
      mm.components.push(c);
      if (q.tee && incoming.length === 2 && !mm.components.some((x) => x.type === 'tee' && String(x.node) === from)) {
        const t = components.get('tee').create(mm, { node: from });
        t.id = newId(mm);
        mm.components.push(t);
      }
      if (q.bend && !isValve && !isReducer && incoming.length === 1 && incoming[0].type === 'pipe' && !mm.components.some((x) => x.type === 'bend' && x.node === from)) {
        const prev = incoming[0];
        const dp = prev.n2 === from ? [prev.dx, prev.dy, prev.dz] : [-prev.dx, -prev.dy, -prev.dz];
        const cross = Math.hypot(dp[1] * d[2] - dp[2] * d[1], dp[2] * d[0] - dp[0] * d[2], dp[0] * d[1] - dp[1] * d[0]);
        if (cross > 1e-6 * Math.hypot(...dp) * Math.hypot(...d)) {
          const b = components.get('bend').create(mm, { node: from, radius: parseNumber(q.radius) || '' });
          b.id = newId(mm);
          mm.components.push(b);
        }
      }
      q.from = to;
      q.to = '';
      app.state.selected = to;
    });
  };
  const inp = (key, attrs = {}) =>
    h('input', { type: 'text', value: q[key] ?? '', class: 'num', dataset: { focus: `quick:${key}` }, oninput: (e) => (q[key] = e.target.value), onkeydown: (e) => e.key === 'Enter' && add(), ...attrs });
  const dirBtn = (label, dx, dy, dz) =>
    h('button', { class: 'small ghost', title: t('Pré-remplir la direction'), onclick: () => app.setUi(() => Object.assign(q, { dx: dx || '', dy: dy || '', dz: dz || '' })) }, label);
  const L = parseNumber(q.len) || 1000;
  return h(
    'div',
    {},
    section(
      t('Ajout rapide'),
      help('L’élément part du nœud « De » (cliquer un nœud dans la vue pour le choisir). Pour un tube, si la direction change, un coude est inséré au nœud de départ. Pour un robinet, DX, DY, DZ donnent sa longueur (face à face) et son orientation.'),
      h(
        'div',
        { class: 'toolbar' },
        h('span', { class: 'muted' }, t('Élément :')),
        h(
          'select',
          { onchange: (e) => app.setUi(() => (q.kind = e.target.value)) },
          h('option', { value: 'pipe', selected: !isValve && !isReducer }, t('Tube droit')),
          h('option', { value: 'reducer', selected: isReducer }, t('Réduction')),
          h('option', { value: 'valve', selected: isValve }, t('Robinet')),
        ),
        isReducer
          ? h(
              'select',
              { title: t('Type de réduction'), onchange: (e) => (q.rkind = e.target.value) },
              h('option', { value: 'concentric', selected: q.rkind !== 'eccentric' }, 'concentrique'),
              h('option', { value: 'eccentric', selected: q.rkind === 'eccentric' }, 'excentrique'),
            )
          : null,
        isReducer ? h('span', { class: 'muted' }, 'vers') : null,
        isReducer ? h('select', { title: t('Section à l’extrémité « À »'), onchange: (e) => (q.rsec = e.target.value) }, m.sections.map((x) => h('option', { value: x.id, selected: x.id === q.rsec }, x.id))) : null,
        isValve ? h('span', { class: 'muted' }, 'masse') : null,
        isValve ? h('input', { type: 'text', class: 'num tiny', value: q.vmass ?? '100', oninput: (e) => (q.vmass = e.target.value) }) : null,
        isValve ? h('small', {}, 'kg') : null,
      ),
      h(
        'div',
        { class: 'quick' },
        h('label', {}, t('De'), inp('from', { class: '' })),
        h('label', {}, t('À'), inp('to', { placeholder: 'auto', class: '' })),
        h('label', {}, 'DX', inp('dx')),
        h('label', {}, 'DY', inp('dy')),
        h('label', {}, 'DZ', inp('dz')),
      ),
      h(
        'div',
        { class: 'toolbar' },
        h('span', { class: 'muted' }, t('Direction :')),
        h('input', { type: 'text', class: 'num tiny', value: q.len ?? '1000', title: t('Longueur pour les boutons de direction'), oninput: (e) => (q.len = e.target.value) }),
        dirBtn('+X', L, 0, 0),
        dirBtn('−X', -L, 0, 0),
        dirBtn('+Y', 0, L, 0),
        dirBtn('−Y', 0, -L, 0),
        dirBtn('+Z', 0, 0, L),
        dirBtn('−Z', 0, 0, -L),
      ),
      h(
        'div',
        { class: 'toolbar' },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: q.bend, onchange: (e) => (q.bend = e.target.checked) }), t(' coude au changement de direction, R =')),
        h('input', { type: 'text', class: 'num tiny', placeholder: t('1,5 De'), value: q.radius ?? '', oninput: (e) => (q.radius = e.target.value) }),
        h('small', {}, 'mm'),
        h('button', { class: 'primary', onclick: add }, isValve ? t('Ajouter le robinet') : isReducer ? t('Ajouter la réduction') : t('Ajouter le tube')),
      ),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: q.tee !== false, onchange: (e) => (q.tee = e.target.checked) }), t(' té automatique quand un troisième tube part d’un nœud')),
    ),
    section(
      t('Tubes droits'),
      help('T et P : température et pression intérieure du tube, utilisées pour la dilatation, les contraintes admissibles et les termes de pression du code. Vue 3D, menu « Données » : couleur par matériau, section, température ou pression, pour contrôler leur répartition.'),
      h(
        'label',
        { class: 'check', title: 'Une modification de section, de matériau, de T ou de P est reportée sur les lignes suivantes qui avaient la même valeur, jusqu’à la première ligne différente, et sur les réductions raccordées à ces tubes (pour la section : l’extrémité raccordée).' },
        h('input', { type: 'checkbox', checked: q.cascade !== false, onchange: (e) => (q.cascade = e.target.checked) }),
        t(' report sur les lignes suivantes identiques et les réductions raccordées (section, matériau, T, P)'),
      ),
      componentTable(app, 'pipe'),
    ),
    section(
      t('Réductions'),
      help('Cône entre deux sections (« De » côté nœud de départ, « À » côté arrivée), DX, DY, DZ donnant sa longueur et son orientation. Raideur et masse : sous-éléments de section interpolée ; chaque extrémité est vérifiée avec sa propre section. RCC-M C 3680 : k = 1, i = 0,5 + 0,01·α·√(D₂/t₂) borné entre 1 et 2 (D₂, t₂ au petit bout ; α ≤ 60°, D/t ≤ 100, sinon i = 2). α : demi-angle du cône, déduit de la géométrie si vide (excentrique : angle de la génératrice inclinée). Soudures bout à bout aux deux extrémités : brutes de soudage par défaut (i = 1,8 sur tous les éléments qui y aboutissent), ou arasées (i = 1,0), colonne « Soudures ».'),
      componentTable(app, 'reducer'),
    ),
    section(
      t('Robinets'),
      help('Élément rigide entre deux nœuds : longueur (DX, DY, DZ), masse totale répartie, raideur égale à « Rigidité » × celle du tube de raccordement (10 recommandé). Matériau, température et pression repris du tube raccordé ; pas de vérification de contraintes sur le corps du robinet. Réglages avancés : centre de gravité excentré (actionneur, volant décalés de l’axe), relié au milieu du robinet par un bras rigide sans masse ; toute la masse ou la part indiquée y est placée.'),
      componentTable(app, 'valve'),
    ),
    section(t('Coudes'), help('Un coude se place au sommet de deux tubes. Ses nœuds A (début), M (milieu), B (fin) peuvent recevoir supports et masses.'), componentTable(app, 'bend')),
    section(
      t('Tés'),
      help('Un té se place au nœud de jonction de trois tubes (créer la dérivation en ajoutant un tube depuis un nœud qui en relie déjà deux). Son facteur d’intensification i s’applique aux extrémités des trois branches au nœud.'),
      missingTees(app),
      componentTable(app, 'tee'),
    ),
  );
}

/** Tableau d'une famille de supports : colonnes de base, réglages avancés à la demande. */
function supportFamilyTable(app, family) {
  const m = app.state.model;
  const rows = m.components.filter((c) => c.type === 'support' && family.kinds.includes(c.kind));
  const sel = app.state.selected;
  const adv = (app.state.quick.adv ??= {});
  // réglages avancés : à la demande, et d'office dès qu'une ligne en utilise un
  const forced = rows.some((c) => hasAdvanced(family, c));
  const open = forced || adv[family.id] === true;
  const toggle = h(
    'label',
    { class: `check${forced ? ' muted' : ''}`, title: forced ? t('Affichés parce qu’une ligne les utilise') : t('Afficher les colonnes des réglages avancés de cette famille') },
    h('input', { type: 'checkbox', checked: open, disabled: forced, onchange: (e) => app.setUi(() => (adv[family.id] = e.target.checked)) }),
    ` ${t('réglages avancés ({what})', { what: family.advanced.map((f) => t(f.label).toLowerCase()).join(', ') })}`,
  );
  const def = components.get('support');
  return [
    toggle,
    editableTable({
      columns: open ? [...family.fields.slice(0, -1), ...family.advanced, family.fields[family.fields.length - 1]] : family.fields,
      rows,
      model: m,
      focusPrefix: `support-${family.id}`,
      empty: t('Aucun.'),
      rowAttrs: (row) => ({
        class: sel && row.node === sel ? 'sel' : '',
        onfocusin: () => app.highlight(row.id),
        onfocusout: (e) => !e.currentTarget.contains(e.relatedTarget) && app.highlight(null),
      }),
      onEdit: (i, k, v) => app.update((mm) => (mm.components.find((x) => x.id === rows[i].id)[k] = v)),
      onDelete: (i) => app.update((mm) => mm.components.splice(mm.components.findIndex((x) => x.id === rows[i].id), 1)),
      onAdd: () =>
        app.update((mm) => {
          const c = def.create(mm, { node: sel ?? '', kind: family.kinds[0] });
          c.id = newId(mm);
          mm.components.push(c);
        }),
      addLabel: t(family.addLabel),
    }),
  ];
}

function supportsPanel(app) {
  return h(
    'div',
    {},
    ...SUPPORT_FAMILIES.map((family) => section(t(family.label), help(family.help), ...supportFamilyTable(app, family))),
    section(t('Masses ponctuelles'), help('Robinets, brides, instruments… Prises en compte en poids propre et en séisme.'), componentTable(app, 'mass')),
  );
}

// ---------------------------------------------------------------- Chargements
function loadsPanel(app) {
  const m = app.state.model;
  const cards = m.loadCases.map((lc, li) => {
    const type = loadTypes.has(lc.type) ? loadTypes.get(lc.type) : null;
    const set = (k, v) => app.update((mm) => (mm.loadCases[li][k] = v));
    return h(
      'section',
      { class: `card ${lc.enabled === false ? 'disabled' : ''}` },
      h(
        'div',
        { class: 'card-head' },
        h('input', { type: 'checkbox', checked: lc.enabled !== false, title: t('Actif'), onchange: (e) => set('enabled', e.target.checked) }),
        h('input', { type: 'text', class: 'tiny', value: lc.id, title: t('Identifiant'), dataset: { focus: `lc${li}:id` }, onchange: (e) => set('id', e.target.value.trim() || lc.id) }),
        h('input', { type: 'text', value: lc.label ?? '', dataset: { focus: `lc${li}:label` }, onchange: (e) => set('label', e.target.value) }),
        h('span', { class: 'badge' }, type ? t(type.label) : lc.type),
        h('button', { class: 'icon danger', title: t('Supprimer le cas'), onclick: () => app.update((mm) => mm.loadCases.splice(li, 1)) }, '✕'),
      ),
      type?.description ? help(type.description) : null,
      type ? fieldForm(type.fields.filter((f) => (!f.show || f.show(lc, m)) && !(lc.type === 'seismic' && lc.method === 'static' && ['damping', 'dampingLaw', 'dampLow', 'fLow', 'dampHigh', 'fHigh', 'cutoff', 'maxModes', 'modal', 'missingMass', 'rigid', 'signals', 'fitDamping'].includes(f.key))).map((f) => (f.transient && m.settings.solver === 'transient' ? { ...f, ...f.transient } : f)), lc, set, { model: m, focusPrefix: `lc${li}` }) : null,
      lc.type === 'seismic' ? seismicEditor(app, lc, li) : null,
      lc.type === 'forces' ? forcesEditor(app, lc, li) : null,
    );
  });
  const typeSel = h('select', {}, loadTypes.list().map((d) => h('option', { value: d.id }, t(d.label))));
  return h(
    'div',
    {},
    ...cards,
    h(
      'div',
      { class: 'toolbar' },
      typeSel,
      h(
        'button',
        {
          class: 'small',
          onclick: () =>
            app.update((mm) => {
              const def = loadTypes.get(typeSel.value);
              const lc = def.create();
              if (lc.type === 'seismic') Object.assign(lc, structuredClone(mm.loadCases.find((x) => x.type === 'seismic') ?? defaultSeismic()));
              let k = 1;
              while (mm.loadCases.some((x) => x.id === `${typeSel.value[0].toUpperCase()}${k}`)) k++;
              lc.id = `${typeSel.value[0].toUpperCase()}${k}`;
              mm.loadCases.push(lc);
            }),
        },
        t('+ Ajouter un cas'),
      ),
    ),
  );
}

/** Forces nodales : une ligne par nœud chargé (N, N·m, repère global). */
function forcesEditor(app, lc, li) {
  const edit = (fn) => app.update((mm) => fn((mm.loadCases[li].forces ??= [])));
  return editableTable({
    columns: [
      { key: 'node', label: t('Nœud'), type: 'text', width: 60, title: 'Repère du nœud (sommet de coude : nA, nM ou nB)' },
      ...COMPONENTS.map((c) => ({ key: c, label: c, unit: c[0] === 'F' ? 'N' : 'N·m', type: 'number', width: 70 })),
    ],
    rows: lc.forces ?? [],
    model: app.state.model,
    onEdit: (i, k, v) => edit((rows) => (rows[i][k] = v)),
    onDelete: (i) => edit((rows) => rows.splice(i, 1)),
    onAdd: () => edit((rows) => rows.push({ node: '', FX: 0, FY: 0, FZ: 0, MX: 0, MY: 0, MZ: 0 })),
    addLabel: t('Ajouter un effort'),
    focusPrefix: `lc${li}:forces`,
    empty: t('Aucun effort.'),
  });
}

function defaultSeismic() {
  return { levels: defaultLevels(), method: 'spectral', damping: 5, cutoff: 33, modal: 'CQC', directional: 'SRSS', missingMass: true, rigid: 'gupta', maxModes: 60, spectra: { X: { factor: 1, points: DEFAULT_SPECTRUM }, Y: { factor: 1, points: DEFAULT_SPECTRUM }, Z: { factor: 2 / 3, points: DEFAULT_SPECTRUM } }, staticAcc: { X: 1.5, Y: 1.5, Z: 1 } };
}

function seismicEditor(app, lc, li) {
  const imported = app.state.model.settings.solver === 'transient' && lc.method !== 'static' && lc.signals === 'imported';
  return h('div', {}, levelsEditor(app, lc, li), seismicInputEditor(app, lc, li), imported ? recordsEditor(app, lc, li) : null);
}

/**
 * Accélérogrammes importés d'un cas sismique (solveur temporel) : fichiers texte ou CSV, un ou
 * plusieurs jeux par fichier (format : core/records.js). Les jeux sont rangés dans le cas (fichier
 * de projet) ; leur nombre remplace le nombre de jeux du projet.
 */
function recordsEditor(app, lc, li) {
  const list = lc.records ?? [];
  const unit = lc.recordUnit ?? 'g';
  const units = { g: 'g', 'm/s2': 'm/s²', 'cm/s2': 'cm/s²', 'mm/s2': 'mm/s²' };
  const read = async (files) => {
    const added = [];
    for (const file of files) {
      try {
        added.push(...recordsFromFile(parseRecords(await file.text(), { unit }), file.name));
      } catch (err) {
        return app.toast(`${file.name} : ${err.message}`);
      }
    }
    if (added.length) {
      app.update((mm) => (mm.loadCases[li].records = [...(mm.loadCases[li].records ?? []), ...added]));
      app.toast(t('{n} jeu(x) importé(s).', { n: added.length }));
    }
  };
  const input = h('input', { type: 'file', accept: '.csv,.txt,.dat,.acc,text/plain,text/csv', multiple: true, style: 'display:none', onchange: (e) => read([...e.target.files]) });
  const rows = list.map((r, k) => {
    const dirs = ['X', 'Y', 'Z'].filter((d) => r[d]?.length);
    const n = Math.max(...dirs.map((d) => r[d].length));
    const pga = dirs.map((d) => `${d} ${round(Math.max(...r[d].map(Math.abs)), 3)}`).join(' · ');
    return h(
      'tr',
      {},
      h('td', {}, String(k + 1)),
      h('td', {}, r.name ?? ''),
      h('td', {}, `${round(1000 * r.dt, 3)} ms`),
      h('td', {}, `${round((n - 1) * r.dt, 1)} s`),
      h('td', {}, pga),
      h('td', {}, h('button', { class: 'icon danger', title: 'Retirer ce jeu', onclick: () => app.update((mm) => mm.loadCases[li].records.splice(k, 1)) }, '✕')),
    );
  });
  return h(
    'div',
    {},
    h('h4', {}, t('Accélérogrammes importés')),
    help(
      'Un fichier texte ou CSV par jeu, ou plusieurs jeux par fichier : une colonne de temps à pas constant, puis une colonne par direction (repère global du projet). En-tête facultatif : t;X;Y;Z pour un jeu, t;X1;Y1;Z1;X2;… pour plusieurs (format de l’export des accélérogrammes générés). Les signaux sont appliqués tels quels, multipliés par le coefficient de chaque niveau ; ils sont contrôlés par rapport aux spectres du cas (USNRC SRP 3.7.1). Le nombre de jeux importés remplace celui du projet.',
    ),
    h(
      'div',
      { class: 'toolbar' },
      h('label', {}, t('Unité des fichiers '), h('select', { onchange: (e) => app.update((mm) => (mm.loadCases[li].recordUnit = e.target.value)) }, Object.entries(units).map(([v, t]) => h('option', { value: v, selected: v === unit }, t)))),
      input,
      h('button', { onclick: () => input.click() }, t('＋ importer des fichiers')),
      list.length ? h('button', { class: 'danger', onclick: () => app.update((mm) => (mm.loadCases[li].records = [])) }, t('Tout retirer')) : null,
    ),
    list.length
      ? h('table', { class: 'grid compact' }, h('thead', {}, h('tr', {}, [t('accélérogrammes::Jeu'), t('Fichier'), t('Pas'), t('Durée'), t('Accélération max. (g)'), ''].map((x) => h('th', {}, x)))), h('tbody', {}, rows))
      : h('p', { class: 'muted' }, t('Aucun jeu importé : le calcul temporel demande au moins un jeu.')),
    list.length ? importedCountHint(app.state.model, list.length) : null,
  );
}

/** Avertissement sous les jeux importés quand ils sont trop peu nombreux (un seul : déconseillé). */
function importedCountHint(m, n) {
  const low = lowCountWarning(n, hasContacts(m) || 0);
  return low ? h('p', { class: 'help warn-text', dataset: { keep: '' } }, `⚠ ${low}`) : null;
}

/** Niveaux de critère vérifiés (éq. 10B, 10C, 10D) : coefficient sur le spectre par niveau. */
function levelsEditor(app, lc, li) {
  const current = seismicLevels(lc);
  const code = codes.has(app.state.model.code?.id) ? codes.get(app.state.model.code.id) : null;
  const lv = codeLevels(code, app.state.model);
  // tous les niveaux sont conservés dans le cas ; seuls ceux du code sont affichés et vérifiés
  const all = LEVELS.map((L) => current.find((x) => x.level === L) ?? { level: L, enabled: false, factor: 1 });
  // code à critère occasionnel unique : seul le premier niveau coché est vérifié
  const first = all.find((r) => r.enabled !== false) ?? all[0];
  const rows = code?.singleLevel ? [first] : all.filter((r) => lv[r.level]);
  const rowLabel = (r) => (code?.singleLevel ? code.singleLevel.label : lv[r.level].label);
  const set = (L, key, v) =>
    app.update((mm) => {
      const c = mm.loadCases[li];
      c.levels = all.map((r) => ({ ...r }));
      c.levels.find((x) => x.level === L)[key] = v;
      delete c.level;
    });
  return h(
    'div',
    {},
    h('h4', {}, code?.levelsTitle ? t(code.levelsTitle) : t('Niveaux de critère vérifiés (éq. 10)')),
    help('Même spectre d’entrée pour tous les niveaux : cocher les niveaux à vérifier, leur donner un nom (repris dans le bilan et la note de calcul) et le coefficient appliqué au séisme calculé.', ' ', code?.levelsHelp ?? t('Les admissibles par niveau sont fixés par le code (onglet Code).')),
    h(
      'table',
      { class: 'grid compact levels' },
      h('thead', {}, h('tr', {}, h('th', {}, t('Niveau')), h('th', {}, t('Vérifié')), h('th', {}, t('Nom (bilan, rapport)')), h('th', {}, t('Coefficient sur le séisme')))),
      h(
        'tbody',
        {},
        rows.map((r) =>
          h(
            'tr',
            {},
            h('td', {}, h('b', {}, rowLabel(r))),
            h('td', {}, h('input', { type: 'checkbox', checked: r.enabled !== false, onchange: (e) => set(r.level, 'enabled', e.target.checked) })),
            h('td', {}, fieldInput({ type: 'text', placeholder: t('ex. SMHV') }, r.name ?? '', (v) => set(r.level, 'name', v), { focusKey: `lc${li}:lvlname${r.level}` })),
            h('td', {}, fieldInput({ type: 'number' }, r.factor, (v) => set(r.level, 'factor', v === '' ? 1 : v), { focusKey: `lc${li}:lvl${r.level}` })),
          ),
        ),
      ),
    ),
  );
}

function seismicInputEditor(app, lc, li) {
  if (lc.method === 'static') {
    lc.staticAcc ??= { X: 0, Y: 0, Z: 0 };
    return h(
      'div',
      {},
      h('h4', {}, t('Accélérations statiques équivalentes (g)')),
      help('Usuellement 1,5 × la valeur de pic du spectre de plancher (méthode statique équivalente).'),
      h(
        'div',
        { class: 'quick' },
        ['X', 'Y', 'Z'].map((d) =>
          h('label', {}, d, fieldInput({ type: 'number' }, lc.staticAcc[d], (v) => app.update((mm) => (mm.loadCases[li].staticAcc[d] = v)), { focusKey: `lc${li}:acc${d}` })),
        ),
      ),
    );
  }
  lc.spectra ??= {};
  // solveur temporel : spectre que les accélérogrammes préparés en fond ne peuvent pas suivre
  const fit = app.state.model.settings.solver === 'transient' ? app.state.signalFit?.get(lc.id) : null;
  return h(
    'div',
    {},
    h('h4', {}, t('Spectres d’accélération (fréquence Hz – accélération g)')),
    fit ? h('div', { class: 'alert warn' }, `⚠ ${fit}`) : null,
    help('Une ligne par point « f a ». Interpolation log-log ; au-delà du dernier point, l’accélération à période nulle (ZPA) est conservée. Facteur 0 = direction ignorée.'),
    h(
      'div',
      { class: 'spectra' },
      spectrumBlocks(lc, app.state.model.settings.vertical).map(({ title, dirs }) => {
        const d = dirs[0];
        const sp = lc.spectra[d] ?? { factor: 0, points: [] };
        // une saisie partagée est recopiée dans toutes les directions du bloc
        const write = (mm, val) => dirs.forEach((x) => (mm.loadCases[li].spectra[x] = structuredClone(val)));
        return h(
          'div',
          { class: 'spectrum' },
          h('div', { class: 'toolbar' }, h('b', {}, title), h('span', { class: 'muted' }, t('× facteur')), fieldInput({ type: 'number' }, round(sp.factor, 4), (v) => app.update((mm) => write(mm, { ...sp, factor: v === '' ? 0 : v })), { focusKey: `lc${li}:fac${d}` })),
          h('textarea', {
            rows: 6,
            dataset: { focus: `lc${li}:sp${d}` },
            value: (sp.points ?? []).map((p) => `${p[0]} ${p[1]}`).join('\n'),
            onchange: (e) =>
              app.update((mm) => {
                const pts = e.target.value
                  .split('\n')
                  .map((l) => l.trim().replace(/,/g, '.').split(/[\s;\t]+/).map(Number))
                  .filter((p) => p.length >= 2 && p.every(Number.isFinite));
                write(mm, { ...sp, points: pts });
              }),
          }),
          spectrumSvg(sp.points ?? []),
        );
      }),
    ),
  );
}

function spectrumBlocks(lc, vertical) {
  const { horizontal, vertical: v } = seismicAxes(vertical);
  if (lc.sameHorizontal === false) return ['X', 'Y', 'Z'].map((d) => ({ title: t('Direction {d}', { d }), dirs: [d] }));
  return [
    { title: t('Horizontal ({a} et {b})', { a: horizontal[0], b: horizontal[1] }), dirs: horizontal },
    { title: t('Vertical ({d})', { d: v }), dirs: [v] },
  ];
}

const round = (v, d) => (typeof v === 'number' ? +v.toFixed(d) : v);

function spectrumSvg(points) {
  const p = [...points].filter((x) => x[0] > 0).sort((a, b) => a[0] - b[0]);
  const W = 180;
  const H = 70;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'spark');
  if (p.length < 2) return svg;
  const fx = (f) => 4 + ((Math.log10(f) - Math.log10(p[0][0])) / (Math.log10(p[p.length - 1][0]) - Math.log10(p[0][0]) || 1)) * (W - 8);
  const amax = Math.max(...p.map((x) => x[1])) || 1;
  const fy = (a) => H - 4 - (a / amax) * (H - 14);
  const path = document.createElementNS(svg.namespaceURI, 'polyline');
  path.setAttribute('points', p.map((x) => `${fx(x[0]).toFixed(1)},${fy(x[1]).toFixed(1)}`).join(' '));
  svg.append(path);
  const t = document.createElementNS(svg.namespaceURI, 'text');
  t.setAttribute('x', 4);
  t.setAttribute('y', 10);
  t.textContent = `max ${amax} g`;
  svg.append(t);
  return svg;
}

// ---------------------------------------------------------------- Code
function codePanel(app) {
  const m = app.state.model;
  const code = codes.has(m.code.id) ? codes.get(m.code.id) : null;
  return h(
    'div',
    {},
    section(
      t('Code de vérification'),
      h(
        'select',
        // changement de code : paramètres du nouveau code remis à leurs valeurs par défaut
        { style: { maxWidth: '100%' }, onchange: (e) => app.update((mm) => (mm.code = { id: e.target.value, params: { ...(codes.get(e.target.value).defaults ?? {}) } })) },
        codes.list().map((c) => h('option', { value: c.id, selected: c.id === m.code.id }, t(c.label))),
      ),
      code ? h('p', { class: 'help', dataset: { keep: '' } }, t(code.reference)) : null,
      code?.caveat ? h('div', { class: 'alert warn' }, t(code.caveat)) : null,
      code ? fieldForm(code.params, m.code.params, (k, v) => app.update((mm) => (mm.code.params[k] = v)), { model: m, focusPrefix: 'code' }) : null,
    ),
    code?.equations
      ? fold(
          'equations',
          t('Équations vérifiées ({code})', { code: t(code.short ?? code.label) }),
          h('div', { class: 'eqs' }, code.thickness ? equationBlock({ ...code.thickness, name: t('Épaisseur minimale — tenue à la pression seule (option de l’onglet Projet)') }) : null, code.equations.map(equationBlock)),
          (code.help ?? []).map((txt) => help(txt)),
        )
      : null,
    combinationsSection(code, m),
  );
}

function combinationsSection(code, model) {
  if (!code?.combinations) return null;
  const rows = code.combinations({ model });
  return fold(
    'combinations',
    t('Cumul des chargements'),
    help('Chargements élémentaires combinés dans chaque équation, d’après les cas actifs de l’onglet Chargements.'),
    // une ligne par cumul, écrite comme une inégalité : chargements cumulés ≤ admissible
    h(
      'div',
      { class: 'cumuls' },
      rows.map((r) =>
        h(
          'div',
          { class: 'cumul' },
          h('div', { class: 'eq-head' }, h('span', { class: 'eq-ref' }, r.eq), h('span', {}, r.name)),
          h(
            'div',
            { class: 'cumul-body' },
            r.loadsMath ? mathTextNode(r.loadsMath, { class: 'loads' }) : h('div', { class: 'loads' }, r.loads),
            h('div', { class: 'allow' }, r.allowMath ? mathNode(String.raw`\le ${r.allowMath}`, { display: false }) : `≤ ${r.allow}`),
          ),
          h('p', { class: 'help' }, r.rule),
        ),
      ),
    ),
    help('Déplacements et efforts sur supports : cas élémentaires, combinaison de service poids + dilatation (somme algébrique) et séisme par niveau (enveloppe).'),
  );
}

/** Une équation du code : repère, intitulé, formule, puis définitions (« avec ») et remarque. */
function equationBlock(q) {
  return h(
    'div',
    { class: 'eq' },
    h('div', { class: 'eq-head' }, h('span', { class: 'eq-ref' }, q.ref), mathTextNode(t(q.name), { class: 'eq-name' }, 'span')),
    q.math ? q.math.map((f) => h('div', { class: 'eq-main' }, mathNode(t(f)))) : h('div', { class: 'eq-main' }, h('code', {}, decimals(t(q.formula)))),
    q.where?.length ? h('div', { class: 'eq-where' }, h('span', { class: 'muted' }, t('avec')), h('div', { class: 'eq-terms' }, q.where.map((f) => mathNode(t(f), { display: false })))) : null,
    q.note ? mathTextNode(t(q.note), { class: 'eq-note muted' }) : null,
  );
}

export const renderProject = (app) => tuckHelp(projectPanel(app), 'project');
export const renderGeometry = (app) => tuckHelp(geometryPanel(app), 'geometry');
export const renderSupports = (app) => tuckHelp(supportsPanel(app), 'supports');
export const renderLoads = (app) => tuckHelp(loadsPanel(app), 'loads');
export const renderCode = (app) => tuckHelp(codePanel(app), 'code');
