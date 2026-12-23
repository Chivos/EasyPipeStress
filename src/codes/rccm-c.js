// RCC-M, volume C (matériels de niveau 2) — tuyauteries, C 3650.
// Texte suivi : édition 2012, modificatif 2015 (C 3641, C 3642, C 3651 à C 3658, C 3672,
// C 3673 et C 3680 relus sur le texte ; suivi paragraphe par paragraphe dans docs/codes/RCC-M.md). Notations du code :
// D_o diamètre extérieur, t_n épaisseur nominale, i indice de contrainte (C 3680).
//
// Inéquations implémentées (coefficients des admissibles fixés par le code) :
//  niveau 0, C 3652      (6)   S_SL = P·D_o/(4t_n) + 0,75i·M_A/Z ≤ S_h
//  niveau A, C 3653.2 a  (7)   S_E = i·M_c/Z ≤ S_A = f(1,25 S_c + 0,25 S_h)
//  niveau A, C 3653.2 b  (8)   S_TE = P·D_o/(4t_n) + 0,75i·M_A/Z + i·M_c/Z ≤ S_h + S_A,
//                              règle alternative à (7), évaluée où (7) n'est pas satisfaite
//  niveau B, C 3654      (10)  S_a = P_max·D_o/(4t_n) + 0,75i·(M_A + M_B)/Z ≤ 1,2·S_h
//  niveau C, C 3655      (10)  même inéquation, limite 1,8·S_h
//  niveau D, C 3656      (10)  même inéquation, limite 2,4·S_h, et :
//                        (10′) 0,75i·(M_A + M_B)/Z ≤ 1,9·S_h si P_max·D_o/(2t_n) ≤ S_h
//                        (10″) P_max·D_o/(2t_n) ≤ 2·S_h
//  essai, C 3657         (11)  P_e·D_o/(2t_n) ≤ 0,95·S_y, si la pression d'essai est saisie
//  avec 0,75i ≥ 1. Un cas séisme est vérifié à chaque niveau demandé (même spectre,
//  coefficient propre au niveau).
// Non traités : (9) déplacement d'ancrage non répétitif i·M_D/Z ≤ 3 S_c (C 3653.2 c) ; terme
//  de pression alternatif P·d²/(D_o² − d²) (C 3651 d) ; déplacements d'ancrage sismiques ;
//  amincissement des cintres dans t_n (C 3652) ; réduction de M_B à sa part primaire,
//  τ = √(0,1ξ) pour 2 % ≤ ξ ≤ 5 % (C 3654 : M_B est pris égal au moment calculé, ce qui est
//  permis et conservatif) ; P_max est la pression P du tube.
// Moments : moment résultant √(Mx²+My²+Mz²) aux extrémités (C 3658 a). Module Z (C 3658 b,
//  d) : Z = π·r²·t_n (r rayon moyen) pour les parties droites, cintrées, coudes, tés et
//  piquages égaux ; pour le tronçon réduit d'un té ou piquage réduit, Z = π·r'ₘ²·tₛ avec
//  tₛ = min(Tᵣ, i·T_b).
// Épaisseur minimale (méthode `thickness`, si l'option du projet est cochée) :
//            C 3641.1 (1)  t_m = P·D_o / (2(S + y·P)) + A, y = 0,4 (formule (4) si D_o/t_m < 6) ;
//            C 3642        cintres et coudes : t_m × (K − 0,5)/(K − 1) à l'intrados, K = R/r_i
// Indices de contrainte i et facteurs de flexibilité k : figure C 3680.1 (domaine
// D_o/t_n ≤ 100, signalé au-delà), i et k jamais inférieurs à 1 (note 2).
//  coudes à souder ou tuyauteries cintrées : h = t_n·R/r², k = 1,65/h, i = 0,9/h^(2/3) ;
//  tés à souder ANSI B16.9 : h = 4,4t_n/r ; piquages renforcés : h = (t_n + t_e/2)^(5/2)/(r·t_n^(3/2)),
//   et h = 4,05t_n/r quand t_e > 1,5t_n (note 5) ; piquages non renforcés : h = t_n/r ;
//   k = 1, i = 0,9/h^(2/3), appliqué aux extrémités des trois éléments qui aboutissent au nœud ;
//  réductions concentriques ANSI B16.9 ou MSS SP 43 : k = 1, i = 0,5 + 0,01·α·(D₂/t₂)^½, 2,0 au
//   plus, si α ≤ 60° et D/t ≤ 100 aux deux bouts (note 7), sinon 2,0 ; chaque extrémité est
//   vérifiée avec sa propre section ;
//  soudures bout à bout des réductions : 1,8 (brutes de soudage) ou 1,0, au choix de l'utilisateur.
// Lignes de la figure non reprises : coudes à secteurs, piquages de la figure C 3680.2 (indices
//  distincts pour la tuyauterie principale et la tuyauterie raccordée), liaisons par soudure
//  d'angle, brasure ou filetage, joints à raccordement progressif, tuyauteries plissées ;
//  correction c = h^(1/6) ou h^(1/3) des coudes à brides (note 3).
// Correction de pression des coudes (option, hors figure C 3680.1 : formule des codes ASME) :
// k/[1 + 6(P/E)(r/t)^(7/3)(R/r)^(1/3)], i/[1 + 3,25(P/E)(r/t)^(5/2)(R/r)^(2/3)].

import { materialAt, refTemperature } from '../core/materials.js';
import { summarize } from './common.js';
import { seismicLevels } from '../loads/seismic.js';
import { lowest } from '../core/allowables.js';
import { t } from '../i18n.js';

export const DEFAULT_PARAMS = {
  cycles: 7000,
  pressureCorrection: false,
  testPressure: '',
};

/** Coefficients des admissibles fixés par le code : éq. (6) et éq. (10) par niveau. */
export const K6 = 1.0;
export const LEVEL_K = { B: 1.2, C: 1.8, D: 2.4 };
/** Niveau D (C 3656) : limite des moments seuls (10′) et de la contrainte de pression (10″), en S_h. */
export const K10_MOMENTS = 1.9;
export const K10_PRESSURE = 2.0;
/** Situation d'essai (C 3657) : limite de la contrainte de pression (11), en S_y. */
export const K11 = 0.95;

/** Facteur de réduction f en fonction du nombre de cycles thermiques équivalents. */
export function rangeReductionFactor(N) {
  const table = [
    [7000, 1.0],
    [14000, 0.9],
    [22000, 0.8],
    [45000, 0.7],
    [100000, 0.6],
  ];
  for (const [n, f] of table) if (N <= n) return f;
  return 0.5;
}

/**
 * Piquage de la figure C 3680.2 : sec est la tuyauterie principale (R_m, T_r), branchSec la
 * tuyauterie raccordée (r′_m, T′_b, r_p rayon extérieur), role l'extrémité vérifiée.
 *   principale : i = 0,4·(R_m/T_r)^(2/3)·(r′_m/R_m) ≥ 1,5
 *   raccordée  : i = 1,5·(R_m/T_r)^(2/3)·(r′_m/R_m)^(1/2)·(T′_b/T_r)·(r′_m/r_p), au moins 1
 * Le module de chaque extrémité est celui de son tube (Z = π·R_m²·T_r et π·r′_m²·T′_b).
 */
export function branchFactors(sec, branchSec, role) {
  const Rm = sec.rm, Tr = sec.t, rm = branchSec.rm, Tb = branchSec.t, rp = branchSec.od / 2;
  const a = (Rm / Tr) ** (2 / 3);
  const i = role === 'branch' ? Math.max(1, 1.5 * a * Math.sqrt(rm / Rm) * (Tb / Tr) * (rm / rp)) : Math.max(1.5, 0.4 * a * (rm / Rm));
  return { k: 1, i, h: null, piquage: { role: role === 'branch' ? 'branch' : 'run', Rm, Tr, rm, Tb, rp } };
}

/** Détail du calcul des indices d'un piquage de la figure C 3680.2. */
function piquageItems({ role, Rm, Tr, rm, Tb, rp }) {
  return [
    [t('Rayon moyen de la tuyauterie principale R_m'), Rm, 'mm'],
    [t('Épaisseur de la tuyauterie principale T_r'), Tr, 'mm'],
    [t('Rayon moyen de la tuyauterie raccordée r′_m'), rm, 'mm'],
    ...(role === 'branch'
      ? [
          [t('Épaisseur de la tuyauterie raccordée T′_b'), Tb, 'mm'],
          [t('Rayon extérieur de la tuyauterie raccordée r_p'), rp, 'mm'],
          [t('Piquage, tuyauterie raccordée (C 3680.2) : i = 1,5·(R_m/T_r)^(2/3)·(r′_m/R_m)^(1/2)·(T′_b/T_r)·(r′_m/r_p)'), 1.5 * (Rm / Tr) ** (2 / 3) * Math.sqrt(rm / Rm) * (Tb / Tr) * (rm / rp), ''],
        ]
      : [[t('Piquage, tuyauterie principale (C 3680.2) : i = 0,4·(R_m/T_r)^(2/3)·(r′_m/R_m) ≥ 1,5'), 0.4 * (Rm / Tr) ** (2 / 3) * (rm / Rm), '']]),
  ];
}

/** Facteurs de flexibilité k et d'intensification i d'un élément (appelé par le mailleur). */
export function componentFactors({ kind, sec, bend, reducer, P = 0, Ec, params = {}, teeType, pad = 0, sif = null, role, branchSec }) {
  // réduction (C 3680) : k = 1, i calculé par le composant (0,5 + 0,01·α·√(D₂/t₂), 1 ≤ i ≤ 2)
  if (kind === 'reducer' && reducer) return { k: 1, i: reducer.i, h: null };
  if (kind === 'tee' && teeType === 'branch' && branchSec) return branchFactors(sec, branchSec, role);
  if (kind === 'tee') {
    const T = sec.t;
    const r = sec.rm;
    let h;
    // piquage renforcé : au-delà de t_e = 1,5·t_n, h = 4,05·t_n/r (figure C 3680.1, note 5)
    if (teeType === 'reinforced') h = pad > 1.5 * T ? (4.05 * T) / r : (T + pad / 2) ** 2.5 / (T ** 1.5 * r);
    else if (teeType === 'unreinforced') h = T / r;
    else h = (4.4 * T) / r;
    const i = teeType === 'user' && sif >= 1 ? sif : Math.max(1, 0.9 / h ** (2 / 3));
    return { k: 1, i, h: teeType === 'user' ? null : h };
  }
  if (kind !== 'bend' || !bend) return { k: 1, i: 1, h: null };
  const r = sec.rm;
  const thk = sec.t;
  const R = bend.radius;
  const h = (thk * R) / (r * r);
  let k = Math.max(1, 1.65 / h);
  let i = Math.max(1, 0.9 / h ** (2 / 3));
  if (params.pressureCorrection && P > 0 && Ec > 0) {
    k = Math.max(1, k / (1 + 6 * (P / Ec) * (r / thk) ** (7 / 3) * (R / r) ** (1 / 3)));
    i = Math.max(1, i / (1 + 3.25 * (P / Ec) * (r / thk) ** (5 / 2) * (R / r) ** (2 / 3)));
  }
  return { k, i, h };
}

/**
 * Module Z du C 3658 : π·r²·tₙ (rayon moyen, épaisseur nominale) ; pour le tronçon
 * réduit d'un té ou piquage réduit, π·r'ₘ²·tₛ, tₛ = min(Tᵣ, i·T_b).
 */
export function sectionModulus(e, local, sec = e.sec) {
  const { rm, t: tn } = sec;
  const run = local?.runSec;
  // piquage de la figure C 3680.2 : module propre à chaque tube (π·r′ₘ²·T′_b pour la dérivation)
  if (run && sec.od < run.od - 1e-6 && !local.piquage) {
    const ts = Math.min(run.t, local.i * tn);
    const Z = Math.PI * rm * rm * ts;
    return {
      Z,
      zItems: [
        [t('Rayon moyen du piquage r′ₘ'), rm, 'mm'],
        [t('Épaisseur effective tₛ = min(Tᵣ, i·T_b)'), ts, 'mm'],
        [t('Module Z = π·r′ₘ²·tₛ (piquage réduit, C 3658 d)'), Z, 'mm³'],
      ],
    };
  }
  const Z = Math.PI * rm * rm * tn;
  return { Z, zItems: [[t('Rayon moyen r'), rm, 'mm'], [t('Module Z = π·r²·tₙ (C 3658 b)'), Z, 'mm³']] };
}

/** Composantes locales du moment à une extrémité (torsion, flexions) et résultant, en N·m. */
function moment(name, c, ie, end, k = 1) {
  const o = ie * 12 + (end === 0 ? 3 : 9);
  const f = c.elemForces;
  return { name, signed: c.signed !== false, mt: (k * f[o]) / 1000, my: (k * f[o + 1]) / 1000, mz: (k * f[o + 2]) / 1000, res: (k * Math.hypot(f[o], f[o + 1], f[o + 2])) / 1000 };
}

/** Cas de dilatation calculé au module à chaud : étendue de moments ramenée à Ec, module imposé pour S_E (C 3672.3). */
const ecOverEh = (tc, e) => (tc.info?.modulus === 'hot' && e.Eh > 0 ? e.E / e.Eh : 1);

function resultant(f, ie, end) {
  const o = ie * 12 + (end === 0 ? 3 : 9);
  return Math.hypot(f[o], f[o + 1], f[o + 2]);
}

const num = (v, d) => (v === '' || v == null || !Number.isFinite(+v) ? d : +v);
/** Nombre écrit avec la virgule décimale. */
const fr = (v) => String(v).replace('.', ',');

export function levelLimits(level) {
  return { kS: LEVEL_K[level] ?? LEVEL_K.D };
}

/**
 * Contrainte admissible de base S des niveaux 2 et 3 (Z III 310, hors boulonnerie) : a) aciers
 * ferritiques, b) aciers austénitiques. Les tableaux de l'annexe Z I s'arrêtent à 370 °C.
 */
const FERRITIC = ['carbone', 'faiblement-allie', 'inox-ferritique'];
const allowable = {
  ref: 'RCC-M 2012, Z III 310',
  hotTensile: true,
  limit: 370,
  compute({ family, Re, Rm, Rmt, Rp02 }) {
    const aus = family === 'inox-austenitique';
    if (!aus && !FERRITIC.includes(family)) return { why: t('famille non couverte par le Z III 310 (aciers ferritiques et austénitiques) : S est à saisir') };
    return {
      ...lowest([['Rm', Rm / 3.5], ['Rmt', Rmt / 3.5], ['Re', (2 / 3) * Re], ['Rp02', (aus ? 0.9 : 2 / 3) * Rp02]]),
      formula: aus
        ? t('S = min(R_m / 3,5 ; S_u / 3,5 ; 2/3·R_e ; 0,9·S_y), S_u et S_y à la température T')
        : t('S = min(R_m / 3,5 ; S_u / 3,5 ; 2/3·R_e ; 2/3·S_y), S_u et S_y à la température T'),
    };
  },
};

export const rccmC = {
  id: 'rccm-c',
  label: t('RCC-M classe 2 (C 3650) — tuyauteries'),
  short: 'RCC-M C 3650',
  reference: t('RCC-M édition 2012, modificatif 2015 — volume C (niveau 2), C 3650 : inéquations (6), (7), (8), (10)'),
  defaults: DEFAULT_PARAMS,
  materialHelp: t('Matériaux dont le repère finit par RCCM : valeurs de l’Annexe Z I, édition 2012. Les autres valeurs par défaut sont indicatives. À remplacer par celles de l’édition du RCC-M applicable. Une colonne S vide est calculée d’après le Z III 310, jusqu’à 370 °C.'),
  allowable,
  /** Niveaux de critère sismique : éq. (10) par niveau, coefficient k fixé par le code. */
  levels: { B: { label: '10B', k: LEVEL_K.B }, C: { label: '10C', k: LEVEL_K.C }, D: { label: '10D', k: LEVEL_K.D } },
  levelsTitle: t('Niveaux de critère vérifiés (éq. 10)'),
  levelsHelp: t('Les admissibles par niveau sont fixés par le code (onglet Code).'),
  /** Équations affichées dans l'onglet Code. */
  // formula : écriture en ligne (texte) ; math, where : mêmes formules dans la notation de ui/math.js
  equations: [
    {
      ref: '(6)',
      name: t('Niveau 0 : pression de calcul, poids et autres charges permanentes'),
      formula: 'S_SL = P·Dₒ/(4tₙ) + 0,75i·M_A/Z ≤ S_h   (0,75i ≥ 1)',
      math: [String.raw`S_{SL} = \frac{P D_o}{4 t_n} + 0,75 i \frac{M_A}{Z} \le S_h`],
      where: [String.raw`0,75 i \ge 1`],
    },
    {
      ref: '(7)',
      name: t('Niveau A : amplitude de variation des contraintes de dilatation'),
      formula: 'S_E = i·M_c/Z ≤ S_A = f(1,25 S_c + 0,25 S_h)',
      math: [String.raw`S_E = \frac{i M_c}{Z} \le S_A`],
      where: [String.raw`S_A = f (1,25 S_c + 0,25 S_h)`],
      note: t('$S_c$ à la température ambiante, $S_h$ à la température maximale ; $f$ selon le nombre de cycles équivalents $N$ (1 jusqu’à 7 000 cycles, 0,5 au-delà de 100 000).'),
    },
    {
      ref: '(8)',
      name: t('Niveau A : règle alternative, vérifiée si (7) n’est pas satisfaite'),
      formula: 'S_TE = P·Dₒ/(4tₙ) + 0,75i·M_A/Z + i·M_c/Z ≤ S_h + S_A',
      math: [String.raw`S_{TE} = \frac{P D_o}{4 t_n} + 0,75 i \frac{M_A}{Z} + \frac{i M_c}{Z} \le S_h + S_A`],
    },
    {
      ref: '(10)',
      name: t('Niveaux B, C, D : pression, poids et charges occasionnelles (séisme)'),
      formula: t('S_a = P_max·Dₒ/(4tₙ) + 0,75i·(M_A + M_B)/Z ≤ k·S_h  (B : 1,2 — C : 1,8 — D : 2,4) ; M_B = séisme × coefficient du niveau'),
      math: [String.raw`S_a = \frac{P_{max} D_o}{4 t_n} + 0,75 i \frac{M_A + M_B}{Z} \le k S_h`],
      where: [String.raw`k = 1,2 \text{ (B)} \quad 1,8 \text{ (C)} \quad 2,4 \text{ (D)}`],
      note: t('$M_B$ : part inertielle du séisme (simple amplitude), multipliée par le coefficient du niveau et prise égale au moment calculé. $P_{max}$ : pression $P$ du tube.'),
    },
    {
      ref: '(10′) (10″)',
      name: t('Niveau D : moments seuls si la contrainte de pression est faible, et contrainte de pression'),
      formula: '(10′) 0,75i·(M_A + M_B)/Z ≤ 1,9·S_h si P_max·Dₒ/(2tₙ) ≤ S_h ; (10″) P_max·Dₒ/(2tₙ) ≤ 2·S_h',
      math: [String.raw`0,75 i \frac{M_A + M_B}{Z} \le 1,9 S_h \quad \text{si } \frac{P_{max} D_o}{2 t_n} \le S_h`, String.raw`\frac{P_{max} D_o}{2 t_n} \le 2 S_h`],
    },
    {
      ref: '(11)',
      name: t('Situation d’essai, si la pression d’essai est saisie'),
      formula: 'P_e·Dₒ/(2tₙ) ≤ 0,95·S_y',
      math: [String.raw`\frac{P_e D_o}{2 t_n} \le 0,95 S_y`],
      note: t('$P_e$ : pression d’essai ; $S_y$ : limite d’élasticité à la température d’essai, prise à la température de référence du projet.'),
    },
  ],
  help: [
    t('Texte suivi : RCC-M édition 2012, modificatif 2015. Notations du code : Dₒ diamètre extérieur, tₙ épaisseur nominale, i indice de contrainte (C 3680).'),
    t('Module Z (C 3658) : π·r²·tₙ (r rayon moyen) ; tronçon réduit d’un té ou piquage réduit : π·r′ₘ²·tₛ, tₛ = min(Tᵣ, i·T_b). Moments résultants √(Mx² + My² + Mz²) à la jonction, branche par branche.'),
    t('Indices i et facteurs k de la figure C 3680.1 (Dₒ/tₙ ≤ 100 ; i et k au moins égaux à 1). Coudes à souder et tuyauteries cintrées : h = tₙR/r², k = 1,65/h, i = 0,9/h^⅔. Tés et piquages : k = 1, i = 0,9/h^⅔ avec h = 4,4tₙ/r (té à souder ANSI B16.9), (tₙ + tₑ/2)^(5/2)/(r·tₙ^(3/2)) (piquage renforcé ; 4,05tₙ/r si tₑ > 1,5tₙ), tₙ/r (piquage non renforcé). Réductions concentriques : i = 0,5 + 0,01·α·√(D₂/t₂), 2,0 au plus.'),
    t('Non traités : inéquation (9) du déplacement d’ancrage non répétitif (tassement), i·M_D/Z ≤ 3 S_c ; terme de pression alternatif P·d²/(Dₒ² − d²) du C 3651 d) ; déplacements d’ancrage d’origine sismique ; amincissement des cintres dans tₙ ; coudes à secteurs, coudes à brides (facteur c), piquages de la figure C 3680.2, liaisons par soudure d’angle ou filetage.'),
  ],
  params: [
    { key: 'cycles', label: t('Nombre de cycles thermiques équivalents N'), type: 'number', title: t('Détermine le facteur de réduction f de SA') },
    { key: 'pressureCorrection', label: t('Correction de pression sur k et i des coudes'), type: 'checkbox', title: t('Divise k et i des coudes par un terme fonction de la pression. Cette correction ne figure pas dans la figure C 3680.1 du RCC-M (édition 2012) : elle vient des codes ASME. Décochée par défaut.') },
    { key: 'testPressure', label: t('Pression d’essai Pₑ'), unit: 'MPa', type: 'number', placeholder: t('non vérifiée'), title: t('Situation d’essai (C 3657) : inéquation (11), Pₑ·Dₒ/(2tₙ) ≤ 0,95·S_y, vérifiée sur tous les tubes si une pression est saisie. Vide : non vérifiée.') },
  ],
  componentFactors,

  /**
   * Épaisseur minimale par tenue à la pression seule.
   * Tuyau droit, C 3641.1, formule (1) : t_m = P·D_o / (2(S + y·P)) + A, avec y = 0,4, ou
   * y = d/(d + D_o) (formule 4) quand D_o/t_m < 6 ; A : surépaisseur (ici la surépaisseur
   * de corrosion de la section).
   * Cintres et coudes, C 3642 : cette épaisseur est majorée à l'intrados du coefficient
   * (K − 0,5)/(K − 1), K rapport du rayon de courbure au rayon intérieur du tuyau. La
   * minoration de l'extrados, (K + 0,5)/(K + 1), n'est pas exploitée.
   * L'épaisseur requise est comparée à l'épaisseur nominale diminuée de la tolérance de
   * fabrication.
   */
  thickness: {
    ref: 'RCC-M C 3641',
    formula: t('tₘ = P·Dₒ / [2(S + y·P)] + A ≤ tₙ(1 − tol), y = 0,4 ; cintres et coudes : tₘ majorée à l’intrados de (K − 0,5)/(K − 1), K = R/rᵢ'),
    math: [String.raw`t_m = \frac{P D_o}{2 (S + y P)} + A \le t_n (1 - \text{tol})`],
    where: [
      String.raw`y = 0,4`,
      String.raw`y = \frac{d}{d + D_o} \text{ si } D_o / t_m < 6`,
      String.raw`\text{cintres et coudes : } t_m \times \frac{K - 0,5}{K - 1} \text{ à l’intrados}`,
      String.raw`K = R / r_i`,
    ],
    note: t('$A$ : surépaisseur (corrosion) ; $d$ : diamètre intérieur ; $R$ : rayon de courbure ; $r_i$ : rayon intérieur du tuyau.'),
    compute(e, model) {
      const Do = e.sec.od;
      const S = materialAt(e.mat, e.Td).S;
      // tolérance de fabrication et surépaisseur de corrosion : option du projet
      const allow = model?.settings?.allowances === true;
      const A = allow ? +(e.secDef.corrosion || 0) : 0;
      const tol = allow ? +(e.secDef.millTol ?? 0) || 0 : 0;
      const tAvail = e.sec.t * (1 - tol / 100);
      // tuyau droit, formule (1) ; tuyau épais (D_o/t_m < 6) : y de la formule (4), avec le
      // diamètre intérieur maximal compte tenu de la tolérance
      const pressure = (y) => (e.Pd * Do) / (2 * (S + y * e.Pd));
      let y = 0.4;
      if (Do / (pressure(y) + A) < 6) {
        const d = Math.max(0, Do - 2 * tAvail);
        y = d / (d + Do);
      }
      const tp = pressure(y);
      const straight = tp + A;
      // cintres et coudes : majoration à l'intrados, K = R / rayon intérieur (C 3642.1 a, C 3642.2)
      let I = 1;
      let K = null;
      if (e.kind === 'bend') {
        K = e.bend.radius / (Do / 2 - e.sec.t);
        I = (K - 0.5) / (K - 1);
      }
      const tm = I * straight;
      return {
        tm,
        tAvail,
        detail: { I, P: e.Pd, S, c: A, y, K },
        calc: {
          formula: K == null ? 'tₘ = P·Dₒ / [2(S + y·P)] + A ≤ tₙ·(1 − tol)' : t('tₘ = (K − 0,5)/(K − 1) × { P·Dₒ / [2(S + y·P)] + A } ≤ tₙ·(1 − tol)'),
          items: [
            [t('Diamètre extérieur Dₒ'), Do, 'mm'],
            [t('Pression P'), e.Pd, 'MPa'],
            [t('S à T'), S, 'MPa'],
            [y === 0.4 ? 'Coefficient y' : t('Coefficient y = d/(d + Dₒ) (Dₒ/tₘ < 6)'), y, ''],
            [t('Épaisseur de pression P·Dₒ/[2(S + y·P)]'), tp, 'mm'],
            [t('Surépaisseur A (corrosion)'), A, 'mm'],
            ...(K == null
              ? []
              : [
                  [t('Épaisseur du tuyau droit, formule (1)'), straight, 'mm'],
                  [t('K = rayon de courbure / rayon intérieur'), K, ''],
                  [t('Coefficient d’intrados (K − 0,5)/(K − 1)'), I, ''],
                ]),
            [t('Épaisseur minimale requise tₘ'), tm, 'mm'],
          ],
          allow: [
            [t('Épaisseur nominale tₙ'), e.sec.t, 'mm'],
            [t('Tolérance de fabrication'), tol, '%'],
            [t('Épaisseur disponible tₙ·(1 − tol)'), tAvail, 'mm'],
          ],
          note: allow ? null : t('Tolérance de fabrication et corrosion non prises en compte (option du projet désactivée).'),
        },
      };
    },
  },

  /**
   * @returns { rows, summary, notes }
   * rows : { eq, eqLabel, node, elem, comp, case, stress, allow, ratio, detail }
   */
  check({ model, mesh, cases }) {
    const params = { ...DEFAULT_PARAMS, ...(model.code?.params ?? {}) };
    const tRef = refTemperature(model.settings);
    const f = rangeReductionFactor(+params.cycles || 7000);
    const weightCases = cases.filter((c) => c.type === 'weight' && c.fe !== false);
    const thermalCases = cases.filter((c) => c.type === 'thermal');
    const seismicCases = cases.filter((c) => c.type === 'seismic');
    const wId = weightCases.map((c) => c.id).join('+');
    const rows = [];
    const notes = [t('Facteur de réduction f = {f} (N = {cycles} cycles).', { f, cycles: params.cycles || 7000 })];
    const Pe = +params.testPressure > 0 ? +params.testPressure : 0;
    const levelD = seismicCases.some((c) => (c.level ?? 'D') === 'D');
    let thin = 0; // points hors du domaine de la figure C 3680.1 (D_o/t_n > 100)
    if (!weightCases.length) notes.push(t('Aucun cas de poids propre actif : MA = 0.'));

    const noSy = new Set();
    mesh.elements.forEach((e, ie) => {
      if (e.kind === 'valve') return; // corps de robinet rigide : vérifié par le fabricant, pas par le code
      const { mat } = e;
      const atD = materialAt(mat, e.Td);
      const atH = materialAt(mat, Math.max(e.T1, e.Td));
      const atC = materialAt(mat, tRef);
      const Sh = atD.S;
      const Sy = atD.Sy;
      for (const end of [0, 1]) {
        // section de l'extrémité (réduction : section exacte du bout, sinon celle de l'élément)
        const sec = e.endSec?.[end] ?? e.sec;
        const { od: De, t: tn } = sec;
        // facteurs de l'extrémité : le plus pénalisant entre l'élément et un té au nœud
        const local = e.endFactors?.[end];
        const fac0 = local && local.i >= e.factors.i ? local : e.factors;
        // soudure bout à bout brute de soudage (extrémités de réduction) : i = max(composant, soudure)
        const weld = e.weldI?.[end] ?? 1;
        const fac = weld > fac0.i ? { ...fac0, i: weld, weld: true } : fac0;
        const i75 = Math.max(1, 0.75 * fac.i);
        const pTerm = (P) => (P * De) / (4 * tn);
        const hoop = (P) => (P * De) / (2 * tn);
        if (De / tn > 100) thin++;
        const node = mesh.nodes[end === 0 ? e.n1 : e.n2].label;
        const compLabel = fac.weld ? t('Soudure réduction {node}', { node }) : fac === local ? t('Té {node}', { node }) : e.kind === 'bend' ? t('Coude {node}', { node: e.bend.node }) : e.kind === 'reducer' ? `${e.reducer.type === 'eccentric' ? 'Réduction exc.' : t('Réduction')} ${e.reducer.label.replace('Réduction ', '')}` : t('Tube');
        const base = { node, elem: e.label, ie, end, comp: compLabel, kind: fac === local ? 'tee' : e.kind };
        // coudes : points intérieurs vérifiés ou non (option du projet)
        if (e.kind === 'bend' && model.settings?.bendInnerPoints === false && node !== `${e.bend.node}A` && node !== `${e.bend.node}B`) continue;
        const { Z, zItems } = sectionModulus(e, local, sec);
        const MA = weightCases.reduce((s, c) => s + resultant(c.elemForces, ie, end), 0);
        // éléments communs au détail de calcul
        const geom = [
          [t('Diamètre extérieur Dₒ'), De, 'mm'],
          [t('Épaisseur nominale tₙ'), tn, 'mm'],
          ...zItems,
          [t('Indice de contrainte i'), fac.i, ''],
          ...(fac.h != null && !fac.weld ? [[t('Caractéristique h'), fac.h, '']] : []),
          ...(fac.piquage && !fac.weld ? piquageItems(fac.piquage) : []),
          ...(fac.weld ? [[t('Soudure bout à bout brute de soudage (extrémité de réduction)'), weld, '']] : []),
          ...(e.kind === 'reducer' && fac0 !== local && !fac.weld
            ? [
                ...(e.reducer.alpha != null ? [[t('Angle du cône α'), e.reducer.alpha, '°']] : []),
                [t('Petit bout D₂ / t₂'), e.reducer.D2 / e.reducer.t2, ''],
                [e.reducer.alpha == null ? t('i = 2,0 (angle du cône non saisi : valeur maximale)') : e.reducer.ok ? 'i = 0,5 + 0,01·α·√(D₂/t₂), 1 ≤ i ≤ 2 (C 3680)' : t('i = 2,0 (hors domaine : α > 60° ou D/tn > 100)'), e.reducer.i, ''],
              ]
            : []),
        ];
        const momA = weightCases.map((c) => moment(`M_A — ${c.id}`, c, ie, end));
        const pItems = (P) => [
          [t('Pression P'), P, 'MPa'],
          [t('Contrainte de pression (effet de fond) P·Dₒ/(4tₙ)'), pTerm(P), 'MPa'],
        ];
        // éq. (6) poids propre + pression
        const SL = pTerm(e.Pd) + (i75 * MA) / Z;
        rows.push({
          ...base, eq: '6', eqLabel: t('Éq. (6) poids propre + pression'), case: wId ? `${wId}+P` : 'P', stress: SL, allow: K6 * Sh, ratio: SL / (K6 * Sh),
          detail: { i: fac.i, i75, P: e.Pd, MA, Z, S: Sh },
          calc: {
            formula: 'S_SL = P·Dₒ/(4tₙ) + 0,75i·M_A/Z ≤ S_h',
            items: [...geom, ['0,75i (≥ 1)', i75, ''], ...pItems(e.Pd), [t('Moment résultant M_A'), MA / 1000, 'N·m'], [t('Contrainte de moment 0,75i·M_A/Z'), (i75 * MA) / Z, 'MPa']],
            moments: momA,
            allow: [[t('Température T'), e.Td, '°C'], [t('S à T'), Sh, 'MPa'], [t('Admissible S_h'), K6 * Sh, 'MPa']],
          },
        });
        // éq. (7) / (8) par cas thermique
        const SA = f * (1.25 * atC.S + 0.25 * atH.S);
        const saItems = [[t('Facteur de réduction f'), f, ''], [t('S_c (à T_réf)'), atC.S, 'MPa'], [t('S_h (à T)'), atH.S, 'MPa'], ['S_A', SA, 'MPa']];
        for (const tc of thermalCases) {
          const kE = ecOverEh(tc, e);
          const MC = kE * resultant(tc.elemForces, ie, end);
          const SE = (fac.i * MC) / Z;
          const ecItems = kE !== 1 ? [[t('Rapport Ec/Eh (moments calculés à chaud, ramenés à Ec)'), kE, '']] : [];
          rows.push({
            ...base, eq: '7', eqLabel: t('Éq. (7) dilatation thermique'), case: tc.id, stress: SE, allow: SA, ratio: SE / SA,
            detail: { i: fac.i, MC, Z, SA, f, Sc: atC.S, Sh: atH.S, kE },
            calc: {
              formula: 'S_E = i·M_c/Z ≤ S_A = f(1,25 S_c + 0,25 S_h)',
              items: [...geom, ...ecItems, [t('Moment résultant M_c (à Ec)'), MC / 1000, 'N·m'], [t('Contrainte S_E = i·M_c/Z'), SE, 'MPa']],
              moments: [moment(`M_c — ${tc.id}${kE !== 1 ? ' (× Ec/Eh)' : ''}`, tc, ie, end, kE)],
              allow: saItems,
            },
          });
          if (SE > SA) {
            const s8 = pTerm(e.Pd) + (i75 * MA) / Z + SE; // (6) + (7) : même pression que (6)
            const allow8 = atH.S + SA;
            rows.push({
              ...base, eq: '8', eqLabel: t('Éq. (8) = (6) + (7)'), case: `${wId ? `${wId}+P+` : 'P+'}${tc.id}`, thermalCase: tc.id, stress: s8, allow: allow8, ratio: s8 / allow8,
              detail: { i: fac.i, i75, MA, MC, Z },
              calc: {
                formula: 'S_TE = P·Dₒ/(4tₙ) + 0,75i·M_A/Z + i·M_c/Z ≤ S_h + S_A',
                items: [...geom, ...ecItems, ['0,75i (≥ 1)', i75, ''], ...pItems(e.Pd), [t('Contrainte 0,75i·M_A/Z'), (i75 * MA) / Z, 'MPa'], [t('Contrainte i·M_c/Z'), SE, 'MPa']],
                moments: [...momA, moment(`M_c — ${tc.id}${kE !== 1 ? ' (× Ec/Eh)' : ''}`, tc, ie, end, kE)],
                allow: [...saItems, [t('Admissible S_h + S_A'), allow8, 'MPa']],
              },
            });
          }
        }
        // éq. (10) séisme, par niveau
        for (const sc of seismicCases) {
          const lim = levelLimits(sc.level);
          const MB = resultant(sc.elemForces, ie, end);
          const s10 = pTerm(e.P1) + (i75 * (MA + MB)) / Z;
          const allow = lim.kS * Sh;
          const L = sc.level ?? 'D';
          rows.push({
            ...base, eq: `10${L}`, eqLabel: t('Éq. (10) niveau {L}', { L }), case: `${wId ? `${wId}+P+` : 'P+'}${sc.id}`, stress: s10, allow, ratio: s10 / allow,
            detail: { i: fac.i, i75, P: e.P1, MA, MB, Z, S: Sh, Sy, factor: sc.factor },
            calc: {
              formula: 'S_a = P_max·Dₒ/(4tₙ) + 0,75i·(M_A + M_B)/Z ≤ k·S_h',
              items: [
                ...geom, ['0,75i (≥ 1)', i75, ''], ...pItems(e.P1),
                [t('Moment résultant M_A'), MA / 1000, 'N·m'], [t('Moment résultant M_B (part inertielle du séisme × coefficient)'), MB / 1000, 'N·m'],
                [t('Coefficient du niveau sur le séisme'), sc.factor ?? 1, ''], [t('Contrainte 0,75i·(M_A + M_B)/Z'), (i75 * (MA + MB)) / Z, 'MPa'],
              ],
              moments: [...momA, moment(`M_B — ${sc.id} (enveloppe)`, sc, ie, end)],
              allow: [[t('Température T'), e.Td, '°C'], [t('S à T'), Sh, 'MPa'], [t('k niveau {L}', { L }), lim.kS, ''], [t('Admissible k·S_h'), allow, 'MPa']],
            },
          });
          // niveau D (C 3656) : si la contrainte de pression est faible, P_max·D_o/(2t_n) ≤ S_h,
          // les moments seuls sont limités à 1,9·S_h — inéquation (10′). Elle borne les moments
          // plus bas que (10) dès que le terme de pression de (10) est inférieur à 0,5·S_h.
          if (L === 'D' && hoop(e.P1) <= Sh) {
            const s10m = (i75 * (MA + MB)) / Z;
            const allowM = K10_MOMENTS * Sh;
            rows.push({
              ...base, eq: '10′D', eqLabel: t('Éq. (10′) niveau D'), case: `${wId ? `${wId}+` : ''}${sc.id}`, stress: s10m, allow: allowM, ratio: s10m / allowM,
              detail: { i: fac.i, i75, P: e.P1, MA, MB, Z, S: Sh, factor: sc.factor },
              calc: {
                formula: '0,75i·(M_A + M_B)/Z ≤ 1,9·S_h   (si P_max·Dₒ/(2tₙ) ≤ S_h)',
                items: [
                  ...geom, ['0,75i (≥ 1)', i75, ''], [t('Pression P'), e.P1, 'MPa'], [t('Contrainte de pression P_max·Dₒ/(2tₙ) (≤ S_h : inéquation applicable)'), hoop(e.P1), 'MPa'],
                  [t('Moment résultant M_A'), MA / 1000, 'N·m'], [t('Moment résultant M_B (part inertielle du séisme × coefficient)'), MB / 1000, 'N·m'],
                  [t('Coefficient du niveau sur le séisme'), sc.factor ?? 1, ''], [t('Contrainte 0,75i·(M_A + M_B)/Z'), s10m, 'MPa'],
                ],
                moments: [...momA, moment(`M_B — ${sc.id} (enveloppe)`, sc, ie, end)],
                allow: [[t('Température T'), e.Td, '°C'], [t('S à T'), Sh, 'MPa'], [t('Admissible 1,9·S_h'), allowM, 'MPa']],
              },
            });
          }
        }
        // niveau D (C 3656) : contrainte de pression limitée à 2·S_h — inéquation (10″)
        if (levelD && e.P1 > 0) {
          const allowP = K10_PRESSURE * Sh;
          rows.push({
            ...base, eq: '10″D', eqLabel: t('Éq. (10″) niveau D'), case: 'P', stress: hoop(e.P1), allow: allowP, ratio: hoop(e.P1) / allowP,
            detail: { P: e.P1, S: Sh },
            calc: {
              formula: 'P_max·Dₒ/(2tₙ) ≤ 2·S_h',
              items: [[t('Diamètre extérieur Dₒ'), De, 'mm'], [t('Épaisseur nominale tₙ'), tn, 'mm'], [t('Pression P'), e.P1, 'MPa'], [t('Contrainte de pression P_max·Dₒ/(2tₙ)'), hoop(e.P1), 'MPa']],
              allow: [[t('Température T'), e.Td, '°C'], [t('S à T'), Sh, 'MPa'], [t('Admissible 2·S_h'), allowP, 'MPa']],
            },
          });
        }
        // situation d'essai (C 3657) : P_e·D_o/(2t_n) ≤ 0,95·S_y, S_y à la température d'essai
        if (Pe > 0 && !(atC.Sy > 0)) noSy.add(mat.id);
        if (Pe > 0 && atC.Sy > 0) {
          const allowE = K11 * atC.Sy;
          rows.push({
            ...base, eq: '11', eqLabel: t('Éq. (11) situation d’essai'), case: 'Pe', stress: hoop(Pe), allow: allowE, ratio: hoop(Pe) / allowE,
            detail: { P: Pe, Sy: atC.Sy },
            calc: {
              formula: 'P_e·Dₒ/(2tₙ) ≤ 0,95·S_y',
              items: [[t('Diamètre extérieur Dₒ'), De, 'mm'], [t('Épaisseur nominale tₙ'), tn, 'mm'], [t('Pression d’essai P_e'), Pe, 'MPa'], [t('Contrainte de pression P_e·Dₒ/(2tₙ)'), hoop(Pe), 'MPa']],
              allow: [[t('Température d’essai (référence du projet)'), tRef, '°C'], [t('S_y à la température d’essai'), atC.Sy, 'MPa'], [t('Admissible 0,95·S_y'), allowE, 'MPa']],
            },
          });
        }
      }
    });

    // éq. (7) satisfaite via (8) : un point est acceptable si (7) OU (8) l'est
    const ok8 = new Set(rows.filter((r) => r.eq === '8' && r.ratio <= 1).map((r) => `${r.ie}:${r.end}:${r.thermalCase}`));
    for (const r of rows) if (r.eq === '7' && r.ratio > 1 && ok8.has(`${r.ie}:${r.end}:${r.case}`)) r.coveredBy = '8';

    const summary = summarize(rows);
    notes.push(t('Moments résultants aux extrémités des éléments ; SIF du coude appliqué sur les éléments du coude.'));
    notes.push(t('Éq. (8) évaluée seulement aux points où l’éq. (7) n’est pas satisfaite.'));
    if (levelD) notes.push(t('Niveau D : éq. (10′) évaluée aux points où la contrainte de pression P·Dₒ/(2tₙ) ne dépasse pas S_h ; éq. (10″) partout où le tube est sous pression.'));
    if (Pe > 0) notes.push(t('Situation d’essai : éq. (11) avec P_e = {x} MPa et S_y à {x2} °C.', { x: fr(Pe), x2: fr(tRef) }));
    // matériaux sans origine RCC-M connue (bibliothèque par défaut, saisie libre)
    const used = new Set(mesh.elements.map((e) => e.mat));
    if ([...used].some((mt) => !mt?.origin?.codes?.includes('rccm-c'))) notes.push(t('Valeurs matériaux indicatives à confirmer dans l’édition RCC-M applicable.'));
    const warnings = thin ? [t('RCC-M : {thin} point(s) avec Dₒ/tₙ > 100, hors du domaine des indices de contrainte et facteurs de flexibilité de la figure C 3680.1.', { thin })] : [];
    if (thin) notes.push(warnings[0]);
    if (noSy.size) warnings.push(t('RCC-M : S_y non renseignée pour {list} — éq. (11) de la situation d’essai non vérifiée sur ces matériaux.', { list: [...noSy].join(', ') }));
    return { rows, summary, notes, warnings, f };
  },

  /** Description des cumuls de chargements utilisés par chaque équation. */
  combinations({ model }) {
    const kS = (k) => (k === 1 ? 'S_h' : `${fr(k)} S_h`);
    const active = model.loadCases.filter((c) => c.enabled !== false);
    const W = active.filter((c) => c.type === 'weight').map((c) => c.id);
    const T = active.filter((c) => c.type === 'thermal').map((c) => c.id);
    const S = active.filter((c) => c.type === 'seismic');
    const w = W.join(' + ') || t('(aucun poids)');
    let levelD = false;
    const out = [
      { eq: '(6)', name: t('Poids propre + pression'), loads: t('{w} ; pression P', { w }), rule: t('M_A = moment résultant du poids propre ; terme de pression P·Dₒ/(4tₙ), P pression de calcul'), allow: 'S_h', allowMath: kS(K6) },
    ];
    for (const tc of T) {
      out.push({ eq: '(7)', name: t('Dilatation thermique'), loads: t('{tc} (étendue depuis l’état froid, déplacements imposés compris)', { tc }), rule: t('M_c = moment résultant de l’amplitude de variation de la dilatation, sans poids ni pression'), allow: 'S_A = f(1,25 S_c + 0,25 S_h)', allowMath: 'S_A = f (1,25 S_c + 0,25 S_h)' });
      out.push({ eq: '(8)', name: t('(6) + (7), si (7) non satisfaite'), loads: `${w} + P + ${tc}`, rule: t('contraintes de (6) et de (7) additionnées'), allow: 'S_h + S_A', allowMath: 'S_h + S_A' });
    }
    for (const s of S) {
      for (const lv of seismicLevels(s).filter((x) => x.enabled !== false)) {
        const lim = levelLimits(lv.level);
        out.push({
          eq: `(10${lv.level})`,
          name: t('Séisme niveau {level}', { level: lv.level }),
          loads: t('{w} + P + {id}-{x} (= {factor} × {id})', { w, id: s.id, x: String(lv.name ?? '').trim() || lv.level, factor: num(lv.factor, 1) }),
          rule: `${t('M_A + M_B (somme des moments résultants) ; M_B =')} ${t(s.method === 'static' ? 'réponse sismique statique équivalente, directions {dirs}, × {factor}' : 'réponse sismique spectrale {modal}, directions {dirs}, × {factor}', { modal: s.modal ?? 'CQC', dirs: s.directional ?? 'SRSS', factor: num(lv.factor, 1) })}`,
          allow: `${fr(lim.kS)}·S_h`,
          allowMath: kS(lim.kS),
        });
        if (lv.level === 'D') {
          levelD = true;
          out.push({
            eq: '(10′D)',
            name: t('Séisme niveau D, moments seuls'),
            loads: `${w} + ${s.id}-${String(lv.name ?? '').trim() || lv.level}`,
            rule: t('aux points où la contrainte de pression P·Dₒ/(2tₙ) ne dépasse pas S_h : 0,75i·(M_A + M_B)/Z, sans terme de pression'),
            allow: `${fr(K10_MOMENTS)}·S_h`,
            allowMath: kS(K10_MOMENTS),
          });
        }
      }
    }
    if (levelD) out.push({ eq: '(10″D)', name: t('Niveau D, contrainte de pression'), loads: t('pression P'), rule: t('contrainte de pression P_max·Dₒ/(2tₙ), P_max étant la pression P du tube'), allow: `${fr(K10_PRESSURE)}·S_h`, allowMath: kS(K10_PRESSURE) });
    const Pe = +(model.code?.params?.testPressure ?? 0);
    if (Pe > 0) out.push({ eq: '(11)', name: t('Situation d’essai'), loads: t('pression d’essai P_e = {x} MPa', { x: fr(Pe) }), rule: t('contrainte de pression P_e·Dₒ/(2tₙ) ; S_y à la température de référence du projet'), allow: `${fr(K11)}·S_y`, allowMath: `${fr(K11)} S_y` });
    return out;
  },
};
