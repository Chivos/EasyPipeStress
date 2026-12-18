// Robinet (ou tout équipement en ligne rigide : bride, clapet…) modélisé par
// un élément de poutre « rigide » entre deux nœuds :
//  - longueur et orientation données par DX, DY, DZ (face à face du robinet) ;
//  - masse totale répartie sur sa longueur (poids propre et inertie sismique),
//    plus le fluide contenu (section intérieure du tube raccordé × longueur),
//    comme PIPESTRESS ; le calorifuge éventuel est à inclure dans la masse ;
//  - raideur = facteur × raideur du tube de raccordement (10 par défaut, comme
//    dans la pratique des logiciels de flexibilité : assez raide pour ne pas
//    fléchir, sans dégrader le conditionnement numérique qu'une raideur
//    « infinie » provoquerait) ;
//  - dilatation thermique à la température du tube raccordé ;
//  - pas de vérification de contraintes du code sur le corps du robinet (les
//    extrémités des tubes raccordés sont vérifiées).
//
// Réglage avancé : centre de gravité excentré (actionneur, volant, chapeau décalés de l'axe).
// Le corps est coupé en deux au milieu, d'où part un bras rigide sans masse, perpendiculaire à
// l'axe, jusqu'au centre de gravité ; la masse excentrée (toute la masse du robinet par défaut)
// y est concentrée, le reste demeure réparti sur le corps. C'est la modélisation usuelle des
// logiciels de tuyauterie (élément rigide jusqu'au centre de gravité de l'actionneur) : le poids
// donne le moment m·g·e, et le séisme l'inertie de rotation m·e² et le couplage flexion-torsion.
// Orientation : angle de la direction du centre de gravité autour de l'axe du robinet (sens De → À,
// règle de la main droite), 0° vers le haut ; robinet d'axe vertical : 0° vers +X (vers +Y s'il est
// selon X), repère local des éléments (fem/beam3d.js, elementFrame).

import { refTemperature } from '../core/materials.js';
import { elementFrame } from '../fem/beam3d.js';
import { vec } from '../core/linalg.js';
import { t } from '../i18n.js';

/** Excentrement saisi (mm), null si le robinet est centré. */
export const valveEccentricity = (comp) => (+comp.ecc > 0 ? +comp.ecc : null);

export const valve = {
  id: 'valve',
  label: t('Robinet'),
  phase: 'line',
  fields: [
    { key: 'n1', label: 'De', type: 'node', width: 52 },
    { key: 'n2', label: t('À'), type: 'node', width: 52 },
    { key: 'dx', label: 'DX', unit: 'mm', type: 'number', width: 70 },
    { key: 'dy', label: 'DY', unit: 'mm', type: 'number', width: 70 },
    { key: 'dz', label: 'DZ', unit: 'mm', type: 'number', width: 70 },
    { key: 'mass', label: t('Masse'), unit: 'kg', type: 'number', width: 70, title: t('Masse du robinet vide (corps, chapeau, actionneur, calorifuge), répartie sur sa longueur ; le fluide contenu est ajouté automatiquement') },
    { key: 'stiffFactor', label: t('Rigidité'), unit: t('× tube'), type: 'number', width: 64, placeholder: '10', title: t('Raideur du robinet en multiple de celle du tube raccordé (10 recommandé)') },
    { key: 'section', label: t('Raccord.'), type: 'select', options: (m) => m.sections.map((s) => s.id), width: 100, title: t('Section du tube de raccordement (base de la raideur)') },
    { key: 'label', label: t('Repère'), type: 'text', width: 90 },
  ],
  // réglages avancés (affichés à la demande, d'office dès qu'une ligne en utilise un)
  advancedLabel: t('centre de gravité excentré'),
  advanced: [
    { key: 'ecc', label: t('Excentr.'), unit: 'mm', type: 'number', width: 70, placeholder: '—', title: t('Distance de l’axe du robinet à son centre de gravité (actionneur, volant décalés), mesurée au milieu du robinet ; vide = centre de gravité sur l’axe') },
    { key: 'eccAngle', label: t('Angle'), unit: '°', type: 'number', width: 56, placeholder: '0', title: t('Direction du centre de gravité autour de l’axe du robinet : 0° vers le haut, 90° horizontal, 180° vers le bas ; sens positif autour de l’axe De → À (main droite). Robinet d’axe vertical : 0° vers +X (vers +Y si son axe est X)') },
    { key: 'eccMass', label: t('Masse exc.'), unit: 'kg', type: 'number', width: 70, placeholder: 'toute', title: t('Part de la masse placée au centre de gravité excentré (actionneur seul, par exemple) ; le reste est réparti sur le corps. Vide = toute la masse') },
  ],

  create(model, { from, to, dx = 0, dy = 0, dz = 0, mass = 100 } = {}) {
    const prev = [...model.components].reverse().find((c) => c.type === 'pipe');
    return { type: 'valve', n1: from ?? '', n2: to ?? '', dx, dy, dz, mass, stiffFactor: 10, section: prev?.section ?? model.sections[0]?.id, label: '' };
  },

  mesh(comp, ctx) {
    const a = String(comp.n1);
    const b = String(comp.n2);
    // conditions (matériau, T, P) reprises du tube raccordé
    const adj = ctx.model.components.find((c) => c.type === 'pipe' && [String(c.n1), String(c.n2)].some((n) => n === a || n === b));
    if (!adj) ctx.warn(t('Robinet {valve} : aucun tube raccordé, matériau et température par défaut.', { valve: comp.label || `${a}-${b}` }));
    // température du tube raccordé (0 °C valide), sinon température de référence
    const T = adj && Number.isFinite(+adj.T1) && adj.T1 !== '' ? +adj.T1 : refTemperature(ctx.model.settings);
    const P = +adj?.P1 || 0;
    const props = {
      section: comp.section || adj?.section,
      material: adj?.material ?? ctx.model.materials[0]?.id,
      T1: T,
      P1: P,
      Td: T,
      Pd: P,
    };
    const mass = Math.max(0, +comp.mass || 0);
    const stiffFactor = +comp.stiffFactor > 0 ? +comp.stiffFactor : 10;
    const ecc = valveEccentricity(comp);
    const pa = ctx.coord(a);
    const pb = ctx.coord(b);
    if (ecc) {
      const L = vec.norm(vec.sub(pb, pa));
      if (!(L >= 2)) return ctx.error(t('Robinet {valve} : longueur nulle, excentrement impossible.', { valve: comp.label || `${a}-${b}` }));
      const { R } = elementFrame(pa, pb, ctx.up);
      const th = ((+comp.eccAngle || 0) * Math.PI) / 180;
      const dir = vec.add(vec.scale(R.slice(3, 6), Math.cos(th)), vec.scale(R.slice(6, 9), Math.sin(th)));
      const pm = vec.scale(vec.add(pa, pb), 0.5);
      const pg = vec.add(pm, vec.scale(dir, ecc));
      const m = `${a}>${b}.c`; // milieu du robinet
      const g = `${a}>${b}.G`; // centre de gravité
      const given = String(comp.eccMass ?? '').trim() !== '' && Number.isFinite(+comp.eccMass);
      const cgMass = given ? Math.min(mass, Math.max(0, +comp.eccMass)) : mass;
      if (given && +comp.eccMass > mass) ctx.warn(t('Robinet {valve} : masse excentrée ({ecc} kg) supérieure à la masse du robinet ; limitée à {mass} kg.', { valve: comp.label || `${a}-${b}`, ecc: +comp.eccMass, mass }));
      // corps en deux moitiés : la masse restante répartie sur toute la longueur
      const body = { mass: mass - cgMass, length: L, stiffFactor, label: comp.label };
      const half = (x, y, px, py, kinds) => ctx.addSegment({ comp: comp.id, kind: 'valve', a: x, b: y, pa: px, pb: py, subdivide: false, nodeKinds: kinds, props: { ...props, valve: { ...body, part: 'body' } } });
      half(a, m, pa, pm, ['user', 'internal']);
      half(m, b, pm, pb, ['internal', 'user']);
      // bras rigide sans masse, sans pression : du milieu au centre de gravité
      ctx.addSegment({
        comp: comp.id,
        kind: 'valve',
        a: m,
        b: g,
        pa: pm,
        pb: pg,
        subdivide: false,
        nodeKinds: ['internal', 'internal'],
        props: { ...props, P1: 0, Pd: 0, massless: true, valve: { mass: 0, cgMass, stiffFactor, label: comp.label, part: 'arm' } },
      });
      return;
    }
    ctx.addSegment({
      comp: comp.id,
      kind: 'valve',
      a,
      b,
      pa,
      pb,
      subdivide: false,
      props: { ...props, valve: { mass, stiffFactor, label: comp.label } },
    });
  },
};
