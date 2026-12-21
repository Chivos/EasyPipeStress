// Jonctions de trois tubes ou plus sans té déclaré : proposition de créer les tés manquants
// (onglets Géométrie et Résultats). Le type reste choisi par l'utilisateur, car il fixe le
// facteur d'intensification.

import { h } from './dom.js';
import { TEE_TYPES } from '../components/tee.js';
import { addTees } from '../core/edit.js';
import { fmt } from '../core/units.js';
import { t } from '../i18n.js';

/** Carte de proposition, ou null si toutes les jonctions du modèle ont leur té. */
export function missingTees(app) {
  const mesh = app.state.preview;
  const nodes = mesh?.openJunctions ?? [];
  if (!nodes.length) return null;
  const q = app.state.quick;
  // type « SIF imposé » écarté : il demande une valeur, à saisir dans le tableau des tés
  const types = Object.keys(TEE_TYPES).filter((k) => k !== 'user');
  const diameters = (label) => {
    const ods = mesh.nodeElems[mesh.nodeIndex.get(label)].map((e) => +e.sec.od);
    return [...new Set(ods)].sort((a, b) => b - a).map((d) => fmt(d, 1)).join(' / ');
  };
  const create = (list) => {
    app.update((m) => addTees(m, list, q.teeType));
    app.toast(list.length > 1 ? t('{n} tés créés.', { n: list.length }) : t('Té créé au nœud {node}.', { node: list[0] }));
  };
  return h(
    'div',
    { class: 'alert warn junctions' },
    h('b', {}, t('Jonctions sans té déclaré')),
    h('p', {}, t('La majoration de contrainte du piquage n’y est pas comptée. Choisir le type de té, puis le créer.')),
    h(
      'div',
      { class: 'toolbar' },
      h('select', { title: t('Type de té à créer'), onchange: (e) => (q.teeType = e.target.value) }, types.map((k) => h('option', { value: k, selected: k === (q.teeType ?? 'welding') }, t(TEE_TYPES[k])))),
      nodes.length > 1 ? h('button', { class: 'small primary', onclick: () => create(nodes) }, t('Créer les {n} tés', { n: nodes.length })) : null,
    ),
    h(
      'div',
      { class: 'toolbar' },
      nodes.map((n) => h('button', { class: 'small', title: t('Diamètres raccordés : {d} mm', { d: diameters(n) }), onclick: () => create([n]) }, t('Té au nœud {node}', { node: n }))),
    ),
  );
}
