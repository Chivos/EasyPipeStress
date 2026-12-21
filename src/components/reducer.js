import { t, decimals } from '../i18n.js';
// Réduction concentrique ou excentrique entre deux nœuds : cône dont les
// extrémités ont les sections des tubes raccordés (De₁, e₁ côté « De », De₂, e₂
// côté « À »). Modélisée par des sous-éléments de poutre droits de diamètre et
// d'épaisseur interpolés linéairement (raideur, masse, poids, fluide) ; chaque
// extrémité est vérifiée avec sa propre section.
// RCC-M, figure C 3680.1, ligne « Réductions concentriques (ANSI B 16.9 ou MSS SP 43) » :
//   k = 1 ; i = 0,5 + 0,01·α·(D₂/t₂)^½, 2,0 au plus (et au moins 1, note 2),
//   α angle du cône (°), D₂, t₂ diamètre et épaisseur au petit bout ;
//   conditions (note 7) : α ≤ 60°, réduction concentrique, D/t ≤ 100 aux deux extrémités,
//   épaisseur du corps au moins égale à t₁ (t₂ dans la partie cylindrique du petit bout,
//   non contrôlée) ; à défaut, i = 2,0.
// Angle non saisi : i = 2,0 (valeur maximale de la formule), avec avertissement ; la formule
// n'est appliquée qu'avec un angle saisi (choix QUESTIONS § 7 bis, comme le logiciel de
// référence, qui prend alors α = 60°).
// Excentrique : non couverte par le tableau ; formule de la concentrique avec α
// angle de la génératrice inclinée (côté opposé au plat), avec avertissement ; l'excentricité de l'axe est à donner, si on veut la
// représenter, dans les composantes DX, DY, DZ (axe du tube : droite entre nœuds).

export const REDUCER_TYPES = {
  concentric: { label: t('Concentrique') },
  eccentric: { label: t('Excentrique') },
};

export const REDUCER_DIVISIONS = 6; // sous-éléments du cône

// Soudures bout à bout aux deux extrémités : brutes de soudage (i = 1,8, valeur par
// défaut, comme PIPESTRESS) ou arasées (i = 1,0) ; le facteur s'applique aux
// extrémités de tous les éléments qui aboutissent aux nœuds de la réduction.
// RCC-M, figure C 3680.1 : i = 1,0 dès que t_n > 4,75 mm et que le défaut d'alignement δ ne
// dépasse pas 0,1·t_n, même brute de soudage ; 1,8 pour une soudure brute si t_n ≤ 4,75 mm
// ou δ/t_n > 0,1. Le choix reste à l'utilisateur (δ n'est pas connu du modèle).
export const REDUCER_WELDS = {
  aswelded: { label: t('brutes (i = 1,8)'), i: 1.8 },
  flush: { label: t('arasées (i = 1,0)'), i: 1.0 },
};

/** Angle α du cône (°) déduit des diamètres et de la longueur (information ; l'indice i
 *  n'utilise que l'angle saisi). */
export function reducerAngle({ type, alpha }, D1, D2, L) {
  if (+alpha > 0) return +alpha;
  const dr = Math.abs(D1 - D2) / (type === 'eccentric' ? 1 : 2);
  return L > 0 ? (Math.atan(dr / L) * 180) / Math.PI : 0;
}

/** Facteur d'intensification de contraintes de la réduction (RCC-M C 3680). */
export function reducerSif({ alpha, D2, t2, D1, t1 }) {
  if (!(alpha > 0)) return { i: 2, ok: false, noAngle: true };
  const ok = alpha <= 60 && D1 / t1 <= 100 && D2 / t2 <= 100;
  const i = ok ? Math.min(2, Math.max(1, 0.5 + 0.01 * alpha * Math.sqrt(D2 / t2))) : 2;
  return { i, ok };
}

export const reducer = {
  id: 'reducer',
  label: t('Réduction'),
  phase: 'line',
  fields: [
    { key: 'n1', label: 'De', type: 'node', width: 52 },
    { key: 'n2', label: t('À'), type: 'node', width: 52 },
    { key: 'dx', label: 'DX', unit: 'mm', type: 'number', width: 70 },
    { key: 'dy', label: 'DY', unit: 'mm', type: 'number', width: 70 },
    { key: 'dz', label: 'DZ', unit: 'mm', type: 'number', width: 70 },
    { key: 'kind', label: t('Type'), type: 'select', options: () => Object.keys(REDUCER_TYPES), optionLabel: (v) => REDUCER_TYPES[v]?.label ?? v, width: 110 },
    { key: 'section', label: t('Section « De »'), type: 'select', options: (m) => m.sections.map((s) => s.id), width: 100 },
    { key: 'section2', label: t('Section « À »'), type: 'select', options: (m) => m.sections.map((s) => s.id), width: 100 },
    { key: 'weld', label: t('Soudures'), type: 'select', options: () => Object.keys(REDUCER_WELDS), optionLabel: (v) => REDUCER_WELDS[v]?.label ?? v, width: 120, title: t('Soudures bout à bout aux extrémités : brutes de soudage (i = 1,8) ou arasées (i = 1,0). RCC-M, figure C 3680.1 : une soudure brute garde i = 1,0 si l’épaisseur dépasse 4,75 mm et si le défaut d’alignement ne dépasse pas 0,1 fois l’épaisseur ; choisir alors « arasées (i = 1,0) ».') },
    { key: 'alpha', label: 'α', unit: '°', type: 'number', width: 52, placeholder: '—', title: t('Demi-angle du cône (génératrice inclinée pour une excentrique), à relever sur le plan ou la norme de la réduction. Vide : i = 2,0 (valeur maximale), avec un avertissement.') },
    { key: 'material', label: t('Matériau'), type: 'select', options: (m) => m.materials.map((s) => s.id), width: 100 },
    { key: 'T1', label: 'T', unit: '°C', type: 'number', width: 58 },
    { key: 'P1', label: 'P', unit: 'MPa', type: 'number', width: 58 },
  ],

  create(model, { from, to, dx = 0, dy = 0, dz = 0 } = {}) {
    const prev = [...model.components].reverse().find((c) => c.type === 'pipe');
    const s1 = prev?.section ?? model.sections[0]?.id;
    const s2 = model.sections.find((s) => s.id !== s1)?.id ?? s1;
    return { type: 'reducer', n1: from ?? '', n2: to ?? '', dx, dy, dz, kind: 'concentric', section: s1, section2: s2, weld: 'aswelded', alpha: '', material: prev?.material ?? model.materials[0]?.id, T1: prev?.T1 ?? 20, P1: prev?.P1 ?? 0 };
  },

  mesh(comp, ctx) {
    const a = String(comp.n1);
    const b = String(comp.n2);
    const pa = ctx.coord(a);
    const pb = ctx.coord(b);
    const s1 = ctx.section(comp.section);
    const s2 = ctx.section(comp.section2 || comp.section);
    const name = t('Réduction {a}-{b}', { a, b });
    if (!s1 || !s2) {
      ctx.error(t('{name} : section « {x} » introuvable.', { name, x: !s1 ? comp.section : comp.section2 }));
      return;
    }
    const L = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
    const [big, small] = +s1.od >= +s2.od ? [s1, s2] : [s2, s1];
    const alpha = +comp.alpha > 0 ? +comp.alpha : null;
    const { i, ok } = reducerSif({ alpha, D1: +big.od, t1: +big.t, D2: +small.od, t2: +small.t });
    // ASME B31.3 : i = 1 pour les réductions, l'angle n'y sert pas
    if (alpha == null && ctx.model?.code?.id !== 'b31-3') {
      ctx.warn(t('{name} : angle du cône α non saisi : i = 2,0 par défaut, valeur maximale de la formule du code (angle déduit de la géométrie : {a}°). Saisir l’angle pour appliquer la formule.', { name, a: decimals(reducerAngle({ type: comp.kind }, +big.od, +small.od, L).toFixed(1).replace('.', ',')) }));
    }
    if (alpha != null && comp.kind === 'eccentric') ctx.warn(t('{name} : réduction excentrique non couverte par le tableau des indices du RCC-M (C 3680) (réductions concentriques ASME B16.9 / MSS SP 43) ; formule de la concentrique appliquée avec l\'angle de la génératrice inclinée.', { name }));
    if (alpha != null && !ok) ctx.warn(t('{name} : hors du domaine de la formule du RCC-M (α ≤ 60°, D/t ≤ 100) : i = 2,0.', { name }));
    if (+s1.od === +s2.od) ctx.warn(t('{name} : sections de même diamètre.', { name }));
    const T = +comp.T1 || 0;
    const P = +comp.P1 || 0;
    ctx.addSegment({
      comp: comp.id,
      kind: 'reducer',
      a,
      b,
      pa,
      pb,
      nsub: REDUCER_DIVISIONS,
      props: {
        section: s1.id,
        taper: [s1, s2],
        material: comp.material,
        T1: T,
        P1: P,
        Td: T,
        Pd: P,
        reducer: { type: comp.kind === 'eccentric' ? 'eccentric' : 'concentric', alpha, i, ok, weld: (REDUCER_WELDS[comp.weld] ?? REDUCER_WELDS.aswelded).i, D1: +big.od, t1: +big.t, D2: +small.od, t2: +small.t, label: name },
      },
    });
  },
};
