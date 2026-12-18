// Coude placé au sommet (point d'intersection des tangentes) de deux tubes
// droits. Le sommet est remplacé par un arc de rayon R discrétisé en éléments
// courbes approchés par des cordes. Les nœuds créés sont nommés <nœud>A (début),
// <nœud>M (milieu) et <nœud>B (fin), comme dans les logiciels de flexibilité.
// Les facteurs de flexibilité k et d'intensification i sont fournis par le code
// de vérification actif (cf. src/codes).

import { vec } from '../core/linalg.js';
import { BEND_RADIUS_TYPES, elbowRadius } from '../core/pipeCatalog.js';
import { t } from '../i18n.js';

/**
 * Rayon de cintrage retenu pour un coude sur un tube de diamètre extérieur od.
 * Un rayon saisi (type Manuel, ou ancien projet sans type) est prioritaire ; sinon, rayon du type.
 * @returns { R, manual, warning } — warning : rayon de repli (1,5 De) et sa raison
 */
export function bendRadius(comp, od) {
  const typed = +comp.radius;
  if (typed > 0) return { R: typed, manual: true };
  if (comp.radiusType === 'manual') {
    const R = Math.round(1.5 * od);
    return { R, manual: true, warning: t('type de rayon Manuel sans rayon saisi ; rayon pris égal à 1,5 De = {R} mm', { R }) };
  }
  const std = elbowRadius(comp.radiusType ?? '', od);
  if (std.R) return { R: std.R, manual: false };
  const R = Math.round(1.5 * od);
  return { R, manual: false, warning: t('{reason} ; rayon pris égal à 1,5 De = {R} mm', { reason: std.reason, R }) };
}

/**
 * Diamètre extérieur du tube qui porte le coude dans le modèle (premier tube du sommet, comme le
 * maillage), ou null si le sommet ne relie aucun tube de section connue.
 */
export function bendPipeOD(model, comp) {
  const node = String(comp.node ?? '');
  const pipe = model.components.find((c) => c.type === 'pipe' && (String(c.n1) === node || String(c.n2) === node));
  return model.sections.find((s) => s.id === pipe?.section)?.od ?? null;
}

export const bend = {
  id: 'bend',
  label: t('Coude'),
  phase: 'corner',
  fields: [
    { key: 'node', label: t('Sommet'), type: 'node', width: 60 },
    {
      key: 'radiusType',
      label: t('Type de rayon'),
      type: 'select',
      width: 130,
      options: () => Object.keys(BEND_RADIUS_TYPES),
      optionLabel: (o) => BEND_RADIUS_TYPES[o],
      title: t('Rayon de cintrage : 1,5 De, ou coude normalisé ASME B16.9 d’après le NPS du tube (SR petit rayon 1D, LR grand rayon 1,5D, 3D), ou coude cintré 5D, ou Manuel : rayon saisi. Saisir un rayon fait passer le type à Manuel.'),
    },
    { key: 'radius', label: t('Rayon'), unit: 'mm', type: 'number', width: 70, placeholder: t('selon type'), title: t('Rayon de cintrage retenu. Avec un type normalisé, il est calculé d’après le diamètre du tube et affiché ici ; le modifier fait passer le type à Manuel.') },
    { key: 't', label: t('Épaisseur'), unit: 'mm', type: 'number', width: 70, placeholder: 'tube', title: t('Épaisseur nominale du coude (vide = celle du tube)') },
    { key: 'divisions', label: t('Divisions'), type: 'number', width: 60, placeholder: 'auto' },
  ],

  create(model, { node, radius } = {}) {
    const manual = +radius > 0;
    return { type: 'bend', node: node ?? '', radiusType: manual ? 'manual' : '', radius: manual ? +radius : '', t: '', divisions: '' };
  },

  mesh(comp, ctx) {
    const B = String(comp.node);
    const segs = ctx.segmentsAt(B);
    if (segs.some((s) => s.kind === 'valve')) {
      ctx.error(t('Coude au nœud {B} : un coude ne peut pas être placé directement contre un robinet (ajouter un tube entre les deux).', { B }));
      return;
    }
    if (segs.some((s) => s.kind === 'reducer')) {
      ctx.error(t('Coude au nœud {B} : un coude ne peut pas être placé directement contre une réduction (ajouter un tube entre les deux).', { B }));
      return;
    }
    if (segs.length !== 2) {
      ctx.error(t('Coude au nœud {B} : le sommet doit relier exactement deux tubes (trouvé {n}).', { B, n: segs.length }));
      return;
    }
    const pB = ctx.coord(B);
    const ends = segs.map((s) => ({ seg: s, other: s.a === B ? s.pb : s.pa }));
    const e1 = vec.unit(vec.sub(ends[0].other, pB));
    const e2 = vec.unit(vec.sub(ends[1].other, pB));
    const d1 = vec.scale(e1, -1); // direction d'arrivée au sommet
    const d2 = e2; // direction de départ
    const cosT = Math.max(-1, Math.min(1, vec.dot(d1, d2)));
    const theta = Math.acos(cosT);
    if (theta < 1e-3) {
      ctx.warn(t('Coude au nœud {B} : tubes alignés, coude ignoré.', { B }));
      return;
    }
    if (theta > Math.PI - 1e-3) {
      ctx.error(t('Coude au nœud {B} : demi-tour (180°) impossible.', { B }));
      return;
    }
    const props = { ...ends[0].seg.props };
    const sec = ctx.section(props.section);
    const { R, warning } = bendRadius(comp, sec?.od ?? 100);
    if (warning) ctx.warn(t('Coude au nœud {B} : {warning}.', { B, warning }));
    const Lt = R * Math.tan(theta / 2);
    for (const { seg, other } of ends) {
      const avail = vec.norm(vec.sub(other, pB)); // extrémité opposée déjà rognée si coude
      if (Lt > avail + 1e-6) {
        ctx.error(t('Coude au nœud {B} : longueur de tangente {value} mm supérieure à la longueur disponible du tube {a}-{b} ({value2} mm).', { B, value: Lt.toFixed(0), a: seg.a, b: seg.b, value2: avail.toFixed(0) }));
        return;
      }
    }
    const P1 = vec.add(pB, vec.scale(e1, Lt));
    const P2 = vec.add(pB, vec.scale(e2, Lt));
    const labA = `${B}A`;
    const labB = `${B}B`;
    ctx.replaceEnd(ends[0].seg, B, labA, P1, Lt);
    ctx.replaceEnd(ends[1].seg, B, labB, P2, Lt);

    const n = vec.unit(vec.sub(d2, vec.scale(d1, vec.dot(d2, d1))));
    const C = vec.add(P1, vec.scale(n, R));
    let nd = +comp.divisions > 0 ? Math.round(+comp.divisions) : Math.max(2, Math.ceil(theta / ((ctx.settings.bendDivisionAngle ?? 10) * Math.PI / 180)));
    if (nd % 2) nd += 1; // nombre pair : un nœud au milieu de l'arc
    const pts = [];
    for (let k = 0; k <= nd; k++) {
      const phi = (theta * k) / nd;
      pts.push(vec.add(C, vec.add(vec.scale(n, -R * Math.cos(phi)), vec.scale(d1, R * Math.sin(phi)))));
    }
    const labels = pts.map((_, k) => (k === 0 ? labA : k === nd ? labB : k === nd / 2 ? `${B}M` : `${B}.${k}`));
    if (comp.t !== '' && comp.t != null && +comp.t > 0) props.tOverride = +comp.t;
    const bendInfo = { node: B, radius: R, angle: theta, normal: vec.cross(d1, d2) };
    for (let k = 0; k < nd; k++) {
      ctx.addSegment({
        comp: comp.id,
        kind: 'bend',
        a: labels[k],
        b: labels[k + 1],
        pa: pts[k],
        pb: pts[k + 1],
        nodeKinds: ['bend', 'bend'],
        subdivide: false,
        massLength: (R * theta) / nd,
        props: { ...props, bend: bendInfo },
      });
    }
    ctx.markCorner(B, { point: pB, start: P1, end: P2, radius: R, angle: theta });
  },
};
