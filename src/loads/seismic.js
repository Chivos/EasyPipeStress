// Séisme (effets d'inertie). Deux méthodes :
//  - 'spectral' : analyse modale spectrale, combinaison SRSS/CQC, masse
//    manquante, combinaison directionnelle SRSS ou 100-40-40 ;
//  - 'static'   : méthode statique équivalente (accélérations uniformes par
//    direction, typiquement 1,5 × pic du spectre), combinaison directionnelle.
// Les niveaux de critère (B, C, D) servent au dépouillement (éq. 10B, 10C, 10D).
// Évolutions prévues : mouvements différentiels des ancrages (SAM, éq. 10a),
// spectres multiples (supports à excitations différentes), méthode de Gupta /
// Lindley-Yow pour la réponse rigide.

import { G_STD } from '../core/units.js';
import { bodyForceLoads, pack, unpack } from './common.js';
import { FeSystem } from '../fem/system.js';
import { hotMesh } from './thermal.js';
import { spectrumAt, zpa, combineModal, combineDirectional, srss2, guptaAlpha } from '../fem/spectral.js';
import { t } from '../i18n.js';

const DIRS = ['X', 'Y', 'Z'];

/** Module d'Young des analyses dynamiques (modes propres, séisme) : 'cold' (Ec, défaut) ou 'hot' (Eh). */
export const modalAtHot = (model) => model?.settings?.modalModulus === 'hot';

/** Maillage des analyses dynamiques : celui du calcul, ou le même au module à chaud. */
export const dynamicMesh = (model, mesh) => (modalAtHot(model) ? hotMesh(mesh) : mesh);

function dynamicSystem(ctx) {
  const mesh = ctx.sys.mesh;
  const hot = modalAtHot(ctx.model);
  if (!hot && !mesh.springs.some((s) => s.dynamicOnly)) return ctx.sys;
  return new FeSystem(hot ? hotMesh(mesh) : mesh, { shear: ctx.sys.shear, dynamic: true });
}

/**
 * Niveaux de critère vérifiés pour ce séisme : même spectre d'entrée, un
 * coefficient multiplicateur par niveau. La réponse étant linéaire vis-à-vis
 * du spectre, le calcul est fait une fois et mis à l'échelle par niveau.
 * Compatibilité : un ancien cas à niveau unique (`level`) donne un seul niveau.
 */
export const LEVELS = ['B', 'C', 'D'];
export function seismicLevels(lc) {
  if (Array.isArray(lc.levels) && lc.levels.length) return lc.levels;
  return [{ level: lc.level ?? 'D', enabled: true, factor: 1 }];
}
export const defaultLevels = () => LEVELS.map((level) => ({ level, enabled: true, factor: 1 }));

/** Directions horizontales et verticale, selon l'axe vertical du projet. */
export function seismicAxes(vertical = 'Z') {
  const v = DIRS.includes(vertical) ? vertical : 'Z';
  return { horizontal: DIRS.filter((d) => d !== v), vertical: v };
}

/**
 * Spectre appliqué dans la direction d. Par défaut (sameHorizontal ≠ false), les
 * deux directions horizontales partagent le spectre (et le facteur) de la
 * première d'entre elles : une seule saisie pour l'horizontal.
 */
export function spectrumFor(lc, d, vertical = 'Z') {
  const { horizontal } = seismicAxes(vertical);
  const key = lc.sameHorizontal !== false && horizontal.includes(d) ? horizontal[0] : d;
  return lc.spectra?.[key];
}

/** L'amortissement est-il utilisé ? Combinaison CQC du calcul spectral, ou solveur temporel (m : modèle). */
const damped = (lc, m) => lc.modal !== 'SRSS' || m?.settings?.solver === 'transient';

export const seismic = {
  id: 'seismic',
  label: t('Séisme'),
  description: t('Effets d’inertie du séisme, par analyse spectrale (recommandée) ou statique équivalente.'),
  fields: [
    { key: 'method', label: t('Méthode'), type: 'select', options: () => ['spectral', 'static'], optionLabel: (v) => (v === 'spectral' ? 'Spectrale (modale)' : t('Statique équivalente')) },
    {
      key: 'dampingLaw',
      label: t('Amortissement (combinaison CQC)'),
      type: 'select',
      options: () => ['constant', 'variable'],
      default: 'constant',
      optionLabel: (v) => (v === 'variable' ? 'Variable selon la fréquence' : t('Constant')),
      title: t('Amortissement associé au spectre saisi. Il ne modifie pas les accélérations (le spectre saisi les fixe) : il sert aux coefficients de corrélation de la combinaison CQC, mode par mode.'),
      // solveur temporel : l'amortissement sert toujours, quelle que soit la combinaison modale
      transient: {
        label: t('Amortissement'),
        title: t('Amortissement associé au spectre saisi. Solveur temporel : les accélérogrammes sont rendus compatibles avec le spectre à cet amortissement, et chaque mode est calculé avec lui.'),
      },
      show: damped,
    },
    {
      key: 'damping',
      label: t('Amortissement du spectre'),
      unit: '%',
      type: 'number',
      // solveur temporel : amortissement de chaque mode, et du spectre sauf si « spectres donnés à un autre amortissement »
      transient: { label: t('Amortissement des modes (et du spectre)') },
      show: (lc, m) => damped(lc, m) && lc.dampingLaw !== 'variable',
    },
    { key: 'dampLow', label: t('Amortissement ξ₁ (basses fréquences)'), unit: '%', type: 'number', placeholder: '5', show: (lc, m) => damped(lc, m) && lc.dampingLaw === 'variable' },
    { key: 'fLow', label: t('jusqu’à f₁'), unit: 'Hz', type: 'number', placeholder: '10', show: (lc, m) => damped(lc, m) && lc.dampingLaw === 'variable' },
    { key: 'dampHigh', label: t('Amortissement ξ₂ (hautes fréquences)'), unit: '%', type: 'number', placeholder: '2', show: (lc, m) => damped(lc, m) && lc.dampingLaw === 'variable' },
    { key: 'fHigh', label: t('à partir de f₂ (variation linéaire entre f₁ et f₂)'), unit: 'Hz', type: 'number', placeholder: '20', show: (lc, m) => damped(lc, m) && lc.dampingLaw === 'variable' },
    // solveur temporel : origine des accélérogrammes et amortissement auquel les spectres sont donnés
    {
      key: 'signals',
      label: t('Accélérogrammes'),
      type: 'select',
      options: () => ['generated', 'imported'],
      default: 'generated',
      optionLabel: (v) => (v === 'imported' ? 'Importés (fichiers texte ou CSV)' : t('Générés, compatibles avec les spectres')),
      title: t('Générés : jeux artificiels rendus compatibles avec les spectres du cas (USNRC SRP 3.7.1), préparés dès la saisie. Importés : accélérogrammes fournis (génie civil, enregistrements recalés), un jeu par fichier ou plusieurs jeux par fichier ; ils sont contrôlés par rapport aux spectres du cas, s’ils sont donnés.'),
      show: (lc, m) => m?.settings?.solver === 'transient',
    },
    {
      key: 'fitDamping',
      label: t('Spectres saisis donnés à un autre amortissement'),
      unit: '%',
      type: 'number',
      placeholder: t('celui du cas'),
      title: t('Solveur temporel : amortissement auquel les spectres saisis sont donnés, s’il diffère de celui de la tuyauterie (USNRC SRP 3.7.1 : signaux ajustés au spectre à 5 %, structure calculée avec son propre amortissement). Les accélérogrammes sont ajustés et contrôlés à cet amortissement ; chaque mode est calculé avec l’amortissement du cas. Vide : celui du cas.'),
      show: (lc, m) => m?.settings?.solver === 'transient',
    },
    { key: 'cutoff', label: t('Fréquence de coupure'), unit: 'Hz', type: 'number' },
    { key: 'maxModes', label: t('Nombre maximal de modes'), type: 'number' },
    { key: 'modal', label: t('Combinaison modale'), type: 'select', options: () => ['CQC', 'SRSS'] },
    { key: 'directional', label: t('Combinaison directionnelle'), type: 'select', options: () => ['SRSS', '100-40-40'] },
    { key: 'rigid', label: t('Réponse rigide des modes'), type: 'select', options: () => ['gupta', 'none'],
      default: 'gupta', optionLabel: (v) => (v === 'gupta' ? 'Méthode de Gupta (RG 1.92 rév. 3)' : t('Aucune (tous les modes périodiques)')), title: t('Part rigide des modes entre f1 et f_ZPA, cumulée algébriquement avec la masse manquante') },
    {
      key: 'interp',
      label: t('Interpolation du spectre'),
      type: 'select',
      options: () => ['loglog', 'linear', 'period'],
      default: 'loglog',
      optionLabel: (v) => (v === 'linear' ? 'Linéaire (fréquence, accélération)' : v === 'period' ? 'Linéaire (période, accélération)' : 'Log-log'),
      title: t('Interpolation de l’accélération entre deux points du spectre : log-log (usuelle), linéaire en fréquence et en accélération, ou linéaire en période et en accélération (spectres tabulés en période).'),
    },
    { key: 'sameHorizontal', label: t('Même spectre pour les deux directions horizontales'), type: 'checkbox', default: true },
    { key: 'missingMass', label: t('Correction de masse manquante (ZPA)'), type: 'checkbox', default: true },
  ],
  create: () => ({ type: 'seismic', label: t('Séisme'), enabled: true, rigid: 'gupta', levels: defaultLevels() }),

  run(ctx, lc) {
    // système dynamique : avec les dispositifs auto-bloquants et les directions à jeu (fermées), au
    // module à froid (défaut) ou au module à chaud de chaque tube (réglage modalModulus)
    const sys = (ctx.dynSys ??= dynamicSystem(ctx));
    if (lc.method === 'static') return runStatic(sys, lc);
    return runSpectral(sys, lc);
  },
};

function runStatic(sys, lc) {
  const perDir = {};
  const vectors = [];
  for (const d of DIRS) {
    const g = +(lc.staticAcc?.[d] ?? 0);
    if (!g) continue;
    const a = [0, 0, 0];
    a[DIRS.indexOf(d)] = g * G_STD;
    const r = sys.solveStatic(bodyForceLoads(sys, a));
    const v = pack(r, sys).map(Math.abs);
    perDir[d] = v;
    vectors.push(v);
  }
  if (!vectors.length) throw new Error(t('Séisme « {label} » : aucune accélération statique définie.', { label: lc.label }));
  const comb = combineDirectional(vectors, lc.directional);
  return { signed: false, ...unpack(comb, sys), info: { method: 'static', directions: Object.keys(perDir) } };
}

/**
 * Amortissement réduit d'un mode de fréquence f : constant, ou variable (ξ₁ jusqu'à
 * f₁, ξ₂ au-delà de f₂, interpolation linéaire en fréquence entre les deux, par ex.
 * 5 % → 2 % entre 10 et 20 Hz). Le spectre saisi doit être le spectre composite
 * correspondant (construit par l'utilisateur à partir des spectres à ξ₁ et ξ₂).
 */
export function dampingOf(lc, f) {
  const num = (v, d) => (v === '' || v == null || !Number.isFinite(+v) ? d : +v);
  if (lc.dampingLaw !== 'variable') return num(lc.damping, 5) / 100;
  const x1 = num(lc.dampLow, 5);
  const x2 = num(lc.dampHigh, 2);
  const f1 = num(lc.fLow, 10);
  const f2 = Math.max(f1, num(lc.fHigh, 20));
  if (f <= f1) return x1 / 100;
  if (f >= f2) return x2 / 100;
  return (x1 + ((x2 - x1) * (f - f1)) / (f2 - f1)) / 100;
}

/** Fréquences (Hz) où le taux d'amortissement change de pente : aucune pour un taux constant. */
export function dampingBends(lc) {
  if (lc.dampingLaw !== 'variable') return [];
  const at = (v, d) => (v === '' || v == null || !Number.isFinite(+v) ? d : +v);
  const f1 = at(lc.fLow, 10);
  return [f1, Math.max(f1, at(lc.fHigh, 20))].filter((f) => f > 0);
}

function runSpectral(sys, lc) {
  const maxModes = Math.max(1, +lc.maxModes || 60);
  const cutoff = +lc.cutoff > 0 ? +lc.cutoff : 33;
  const modal = sys.modal({ maxModes, fmax: cutoff });
  const used = modal.modes.filter((m) => m.freq <= cutoff);
  const { mass } = modal;
  const n = sys.n;
  const dirResults = [];
  const dirInfo = {};
  for (const d of DIRS) {
    const sp = spectrumFor(lc, d, DIRS[sys.mesh.up.indexOf(1)]);
    const factor = +(sp?.factor ?? 0);
    if (!sp || !factor || !sp.points?.length) continue;
    const di = DIRS.indexOf(d);
    const modeVectors = [];
    const omegas = [];
    const gupta = lc.rigid !== 'none';
    const alphaOf = gupta ? guptaAlpha(sp.points, cutoff) : () => 0;
    let rigidSum = null; // Σ αᵢ·Rᵢ (signé) + masse manquante
    const residual = new Float64Array(n); // M·r − Σ Γ·M·φ
    for (let node = 0; node < sys.mesh.nodes.length; node++) residual[node * 6 + di] = mass[node * 6 + di];
    for (const m of used) {
      const sa = factor * spectrumAt(sp.points, m.freq, lc.interp) * G_STD;
      const q = (m.gamma[di] * sa) / (m.omega * m.omega);
      const u = m.phi.map((v) => v * q);
      const v = pack({ u, ...sys.responses(u) }, sys);
      const alpha = alphaOf(m.freq);
      if (alpha > 0) {
        rigidSum ??= new Float64Array(v.length);
        for (let k = 0; k < v.length; k++) rigidSum[k] += alpha * v[k];
      }
      const per = Math.sqrt(Math.max(0, 1 - alpha * alpha));
      modeVectors.push(per === 1 ? v : v.map((x) => x * per));
      omegas.push(m.omega);
      for (let i = 0; i < n; i++) residual[i] -= m.gamma[di] * mass[i] * m.phi[i];
    }
    const xis = used.map((m) => dampingOf(lc, m.freq));
    let resp = modeVectors.length ? combineModal(modeVectors, omegas, lc.modal, xis) : null;
    let massMissingFrac = 0;
    const total = modal.totalMass[di];
    const captured = used.reduce((s, m) => s + m.effMass[di], 0);
    massMissingFrac = total > 0 ? Math.max(0, 1 - captured / total) : 0;
    if (lc.missingMass !== false) {
      const a0 = factor * zpa(sp.points) * G_STD;
      const F = residual.map((v) => v * a0);
      const mm = pack(sys.solveStatic({ F }), sys);
      if (rigidSum) for (let k = 0; k < mm.length; k++) rigidSum[k] += mm[k];
      else rigidSum = mm;
    }
    if (rigidSum) {
      const rigid = rigidSum.map(Math.abs);
      resp = resp ? srss2(resp, rigid) : rigid;
    }
    if (!resp) continue;
    dirResults.push(resp);
    dirInfo[d] = { modes: used.length, captured: total > 0 ? captured / total : 0, missing: massMissingFrac };
  }
  if (!dirResults.length) throw new Error(t('Séisme « {label} » : aucun spectre défini.', { label: lc.label }));
  const comb = combineDirectional(dirResults, lc.directional);
  return {
    signed: false,
    ...unpack(comb, sys),
    info: { method: 'spectral', cutoff, modesUsed: used.length, modesComputed: modal.modes.length, directions: dirInfo },
    modal,
  };
}
