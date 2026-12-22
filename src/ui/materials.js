// Matériaux du projet (onglet Projet) : fiche de valeurs du code du projet, S saisie ou
// calculée par la règle du code (core/allowables.js), reprise des valeurs d'une autre fiche.

import { h, editableTable, fieldForm, fieldInput } from './dom.js';
import { openCatalogDialog } from './catalog.js';
import { codes } from '../codes/index.js';
import { computedS, missingText, hasS, familyOf, sheetsWithS, borrowS, clearS } from '../core/allowables.js';
import { FAMILIES, CODE_LABELS, materialFitsCode, sourceText } from '../core/catalog.js';
import { fmt } from '../core/units.js';
import { t } from '../i18n.js';

const label = (id) => CODE_LABELS[id] ?? id;
const note = (cls, ...content) => h('p', { class: cls, dataset: { keep: '' } }, ...content);

/** Après un changement de code : matériaux utilisés dont la contrainte admissible reste à donner ; '' s'il n'y en a pas. */
export function codeChangeMessage(model) {
  const code = codes.get(model.code.id);
  const used = new Set(model.components.map((c) => c.material).filter(Boolean));
  const todo = model.materials.filter((mat) => used.has(mat.id) && computedS(mat, code, model.code.params)?.rows.some((r) => r.S == null));
  if (!todo.length) return '';
  return t('Contrainte admissible S à donner pour {code} (onglet Projet, Matériaux) : {list}.', { code: label(code.id), list: todo.map((m) => m.id).join(', ') });
}

/** Provenance des valeurs de la fiche, et ce qui reste à vérifier. */
function sheetNotes(mat, code, update) {
  const out = [];
  const others = Object.keys(mat.sheets ?? {});
  const copied = mat.copiedFrom && !hasS(mat) ? ` ${t('E, α et résistances recopiés de la fiche {from}.', { from: label(mat.copiedFrom) })}` : '';
  out.push(note('muted', (others.length ? t('Fiche {code}. Autres fiches gardées : {list}.', { code: label(code.id), list: others.map(label).join(', ') }) : t('Fiche {code}.', { code: label(code.id) })) + copied));
  if (mat.origin) {
    const fits = materialFitsCode(mat, code.id);
    out.push(
      note(
        fits === false ? 'warn-text' : 'muted',
        t('Source : {source} — colonne S valable pour {codes}.', { source: sourceText(mat.origin), codes: (mat.origin.codes ?? []).map(label).join(', ') }),
        fits === false ? ` ${t('Le code du projet est {code} : contrainte admissible à vérifier.', { code: code.short ?? code.id })}` : '',
      ),
    );
  }
  if (mat.sFrom) {
    out.push(
      note(
        'warn-text',
        t('Valeurs S reprises de la fiche {from} : ce n’est pas la même contrainte admissible.', { from: label(mat.sFrom) }),
        ' ',
        h('button', { class: 'small', title: 'Retire cet avertissement : les valeurs S ont été contrôlées pour le code du projet', onclick: () => update((x) => (x.sFrom = null)) }, t('Valeurs vérifiées')),
      ),
    );
  }
  return out;
}

/** S calculée, ou ce qu'il manque pour la calculer, et les façons de la donner. */
function allowableNotes(mat, code, rule, update) {
  if (!rule) {
    const partial = mat.table.some((r) => r.S === '' || r.S == null);
    return [
      partial ? note('warn-text', t('S n’est pas saisie à toutes les températures : elle est interpolée entre les valeurs données, et constante au-delà.')) : null,
      code.allowable ? h('button', { class: 'small', title: 'Vide la colonne S : elle sera calculée à partir des résistances du matériau (Annuler pour revenir)', onclick: () => update(clearS) }, t('Calculer S par la règle du code')) : null,
    ];
  }
  const done = rule.rows.some((r) => r.S != null);
  const why = missingText(rule);
  return [
    done ? note('muted', t('S calculée (non saisie) : {formula} — {ref}.', { formula: rule.formula, ref: t(rule.ref) })) : null,
    why ? note('warn-text', done ? t('S incomplète : {why}. Les tubes concernés ne seront pas vérifiés.', { why }) : t('Pas de contrainte admissible : {why}. Les tubes de ce matériau ne seront pas vérifiés.', { why })) : null,
    ...sheetsWithS(mat).map((from) => h('button', { class: 'small', title: 'Recopie les valeurs S de cette fiche, avec un avertissement jusqu’à leur vérification', onclick: () => update((x) => borrowS(x, from, code.id)) }, t('Reprendre S de la fiche {from}', { from: label(from) }))),
  ];
}

export function materialEditor(app, code) {
  const m = app.state.model;
  const st = app.state;
  if (!m.materials.find((x) => x.id === st.matSel)) st.matSel = m.materials[0]?.id ?? null;
  const mat = m.materials.find((x) => x.id === st.matSel);
  const mi = m.materials.indexOf(mat);
  const update = (fn) => app.update((mm) => fn(mm.materials[mi]));
  const toolbar = h(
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
  );
  if (!mat) return toolbar;

  const rule = code ? computedS(mat, code, m.code.params) : null;
  const computed = new Map(rule?.rows.map((r) => [r.T, r.S]));
  // données du calcul de S : seulement s'il est à faire, ou si elles sont renseignées
  const filled = (k) => mat.table.some((r) => r[k] != null && r[k] !== '');
  const set = (k) => mat[k] != null && mat[k] !== '';
  const compute = Boolean(rule && code.allowable);
  const austenitic = familyOf(mat) === 'inox-austenitique';
  const fields = [
    { key: 'id', label: t('Repère'), type: 'text' },
    { key: 'name', label: t('Désignation'), type: 'text' },
    { key: 'density', label: t('Masse volumique'), unit: 'kg/m³', type: 'number' },
    { key: 'nu', label: t('Coefficient de Poisson'), type: 'number' },
    ...(compute || set('Re') || set('Rm') || set('A')
      ? [
          { key: 'family', label: t('Famille'), type: 'select', options: () => Object.keys(FAMILIES), optionLabel: (k) => FAMILIES[k], title: 'Détermine la règle de calcul de S' },
          { key: 'Re', label: t('Re minimale à l’ambiante'), unit: 'MPa', type: 'number', title: 'Limite d’élasticité minimale spécifiée ; vide : valeur Sy de la première ligne' },
          { key: 'Rm', label: t('Rm minimale à l’ambiante'), unit: 'MPa', type: 'number', title: 'Résistance à la traction minimale spécifiée ; vide : valeur Rm de la première ligne' },
          ...((compute && austenitic) || set('A') ? [{ key: 'A', label: t('Allongement à rupture A'), unit: '%', type: 'number', title: 'Demandé pour les inox austénitiques (EN 13480-3, CODETI)' }] : []),
        ]
      : []),
  ];
  const columns = [
    { key: 'T', label: t('T'), unit: '°C', type: 'number', width: 42 },
    { key: 'E', label: t('E'), unit: 'MPa', type: 'number', width: 60 },
    { key: 'alpha', label: t('α moy.'), unit: '10⁻⁶/°C', type: 'number' },
    { key: 'S', label: t('S'), unit: 'MPa', type: 'number', width: 52 },
    { key: 'Sy', label: t('Sy'), unit: 'MPa', type: 'number', title: t('Limite d’élasticité R_p0,2 à la température T') },
    ...((compute && austenitic) || filled('Rp1') ? [{ key: 'Rp1', label: t('Rp1,0'), unit: 'MPa', type: 'number', title: t('Limite d’élasticité à 1 % à la température T (inox austénitiques)') }] : []),
    ...((compute && code.allowable.hotTensile) || filled('Rm') ? [{ key: 'Rm', label: t('Rm'), unit: 'MPa', type: 'number', title: t('Résistance à la traction à la température T (S_u du RCC-M)') }] : []),
  ];
  // S calculée : affichée en grisé dans la cellule vide ; y écrire une valeur la remplace
  const sColumn = columns.find((c) => c.key === 'S');
  if (rule) {
    sColumn.title = t('En grisé : valeur calculée par la règle du code. Une saisie remplace toute la colonne');
    sColumn.render = (row, i, onEdit) =>
      fieldInput({ ...sColumn, placeholder: computed.get(+row.T) != null ? fmt(computed.get(+row.T), 1) : '—' }, row.S, (v) => onEdit(i, 'S', v), { model: m, focusKey: `mattab${mi}:${i}:S` });
  }
  return [
    toolbar,
    h(
      'div',
      {},
      code ? sheetNotes(mat, code, update) : null,
      fieldForm(
        fields,
        { ...mat, family: familyOf(mat) },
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
        columns,
        rows: mat.table,
        model: m,
        focusPrefix: `mattab${mi}`,
        onEdit: (i, k, v) => update((x) => (x.table[i][k] = v)),
        onDelete: (i) => update((x) => x.table.splice(i, 1)),
        onAdd: () => update((x) => { const last = x.table[x.table.length - 1]; x.table.push({ ...(last ?? { T: 20, E: 200000, alpha: 12, S: '', Sy: '' }), T: (last?.T ?? 0) + 50 }); }),
        addLabel: t('Ajouter une température'),
      }),
      code ? allowableNotes(mat, code, rule, update) : null,
    ),
  ];
}
