// Analyse sismique temporelle : troisième solveur, au choix du projet.
//
// Le poids et la dilatation sont calculés par états, comme dans le solveur non linéaire
// (nonlinear.js). Le séisme, lui, n'est plus une analyse spectrale : la réponse est intégrée
// dans le temps sous des jeux d'accélérogrammes, artificiels compatibles avec les spectres saisis
// (fem/accelerogram.js) ou importés (core/records.js), les supports à contact gardant leur loi réelle — appui simple qui
// décolle, jeu qui se ferme et se rouvre, support à ressort qui atteint sa fin de course.
// Sans frottement : comme dans les deux autres solveurs, le frottement n'agit pas en séisme.
//
// Modèle dynamique : la tuyauterie dans son état statique de départ (supports linéaires,
// dispositifs auto-bloquants, contacts dans leur état : appui en contact, jeu ouvert…), projetée
// sur ses modes et sur des vecteurs de correction (fem/transient.js). Tant qu'aucun contact ne
// change d'état, le calcul est exactement linéaire ; un contact qui change d'état agit par
// l'écart de son effort au ressort linéaire de départ. Amortissement modal, celui du spectre.
//
// Règles suivies (EN 1998-1 § 3.2.3.1.2 et 4.3.3.4.3, ASCE 4-16 § 2.6) :
//  - au moins trois jeux d'accélérogrammes, à trois composantes indépendantes appliquées
//    simultanément (pas de cumul des directions) ;
//  - dépouillement : valeur la plus défavorable des jeux s'il y en a moins de sept, moyenne
//    des maxima à partir de sept ;
//  - le séisme part de chaque état statique calculé (à froid, en service) ; l'enveloppe est gardée.
// Le résultat est la variation maximale de chaque grandeur autour de l'état de départ, sans
// signe : il se cumule au poids dans les équations du code comme la réponse spectrale.
//
// Organisation (détail : docs/ARCHITECTURE-TEMPOREL.md) :
//  - signalPlan / planSet : accélérogrammes d'un cas sismique, indépendants de la tuyauterie ;
//  - prepareTimeHistory : modèle réduit (splitSupports, startingGroups, reduceConfiguration,
//    timeSteps, sharedData), données simples transmissibles à une tâche de fond ;
//  - runSet : calcul d'un jeu (signaux, intégration depuis chaque état de départ, maxima) ;
//  - finishTimeHistory : dépouillement des jeux (directionSummary, signedExtremes,
//    recordedHistory, timeHistoryInfo).
// Les jeux sont indépendants : l'application les confie à des tâches de fond (ui/pool.js) pour ne
// pas figer la page ; hors navigateur, ils s'enchaînent.

import { FeSystem } from './fem/system.js';
import { buildContacts, branch, contactForce, contactStatus, zoneOf } from './fem/contact.js';
import { reducedBasis, integrate } from './fem/transient.js';
import { extremesSearch } from './fem/extremes.js';
import { accelerogramSets, usefulBandStart, rigidRangeStart } from './fem/accelerogram.js';
import { correlation } from './fem/signal.js';
import { recordCheck, groundMotion, averageCheck, SRP } from './fem/motion-checks.js';
import { targetPsd, PSD } from './fem/psd.js';
import { recordsHash } from './core/records.js';
import { spectrumAt, zpa } from './fem/spectral.js';
import { spectrumFor, dampingOf, dampingBends, dynamicMesh } from './loads/seismic.js';
import { fitDamping } from './fem/contact-damping.js';
import { pack, unpack } from './loads/common.js';
import { G_STD } from './core/units.js';
import { RIGID_T } from './components/support.js';
import { t } from './i18n.js';

const DIRS = ['X', 'Y', 'Z'];
/** Réglages du solveur temporel (valeurs par défaut, modifiables dans les réglages du projet). */
export const TRANSIENT = {
  count: 5, // jeux d'accélérogrammes (USNRC SRP 3.7.1 : 4 au moins en linéaire, plus de 4 en non linéaire)
  minCount: 3, // EN 1998-1 : 3 au moins
  advised: { linear: 4, contacts: 5 }, // en dessous : avertissement
  meanFrom: 7, // à partir de ce nombre de jeux : moyenne des maxima
  duration: 20, // durée d'un accélérogramme (s), dont la moitié de phase forte
  tail: 3, // accélérogrammes importés : secondes de sol immobile ajoutées après le plus long signal
  signalSteps: 10, // pas des accélérogrammes = période de coupure / 10
  stepsPerPeriod: 20, // pas de temps = période de coupure / 20 : un pic lu entre deux pas est manqué de 1,2 % au plus
  contactSteps: 40, // pas fin pendant les chocs = période de contact / 40…
  maxSubsteps: 256, // … sans dépasser ce nombre de pas fins par pas courant
  energyDefect: 0.02, // énergie créée ou perdue par l'intégration des chocs (part du maximum de la réponse) au-delà de laquelle elle est signalée
  shockBand: 6, // la base représente les fréquences jusqu'à ce multiple de la fréquence de contact (choc)…
  maxContactVectors: 32, // … avec au plus ce nombre de vecteurs de Ritz par contact
  contactStiffness: 1.75e6, // raideur de contact d'un support rigide sous séisme (N/mm) : 10⁷ lb/in
  frameStep: 0.002, // enregistrement du mouvement : pas des images hors chocs (s)
  frameValues: 5e6, // … et taille (nombres enregistrés, 4 octets chacun) au-delà de laquelle les chocs ne sont plus détaillés
};

/** Nombre de jeux d'accélérogrammes demandé par le projet. */
export const accelerogramCount = (settings) => {
  const v = settings?.accelerograms;
  const n = Math.round(+v);
  if (v === '' || v == null || !Number.isFinite(n) || n <= 0) return TRANSIENT.count;
  return Math.min(30, Math.max(TRANSIENT.minCount, n));
};

/**
 * Nombre de jeux en dessous du minimum recommandé (USNRC SRP 3.7.1 rév. 4, option 2 : 4 au moins
 * pour un calcul linéaire, plus de 4 pour un calcul non linéaire, ici avec supports à contact) :
 * texte de l'avertissement, qui rappelle la règle de dépouillement ; null sinon.
 */
export function lowCountWarning(count, contacts) {
  const advised = contacts > 0 ? TRANSIENT.advised.contacts : TRANSIENT.advised.linear;
  if (count >= advised) return null;
  // un seul jeu (seulement possible avec des signaux importés) : déconseillé, voir QUESTIONS § 3 bis (B)
  const single =
    count === 1
      ? t('Un seul jeu d’accélérogrammes : calcul déconseillé. Le résultat dépend d’un seul signal par direction, sans moyenne ni enveloppe sur plusieurs jeux. ') +
        t('L’USNRC SRP 3.7.1 (option 1) ne l’admet que si ce signal tient à lui seul tous les critères, densité spectrale comprise : la densité n’est alors contrôlée que sur ce seul signal, sans la compensation entre jeux dont bénéficie le critère sur la moyenne, et elle ne l’est pas du tout quand la densité cible ne peut pas être établie (tiret dans le tableau). ')
      : '';
  return (
    single +
    t('{count} jeu(x) d’accélérogrammes seulement : l’USNRC SRP 3.7.1 en demande {linear} au moins pour un calcul linéaire et plus de {linear} pour un calcul non linéaire', { count, linear: TRANSIENT.advised.linear }) +
    `${contacts === true ? t(' (le modèle a des supports à contact : {advised} au moins conseillés)', { advised }) : contacts > 0 ? t(' (ici {contacts} contact(s) de support : {advised} au moins conseillés)', { contacts, advised }) : ''}. ` +
    t('Règle de dépouillement (EN 1998-1 § 4.3.3.4.3, SRP 3.7.1) : avec moins de {meanFrom} jeux, la valeur la plus défavorable des jeux est retenue ; à partir de {meanFrom}, la moyenne des maxima.', { meanFrom: TRANSIENT.meanFrom })
  );
}

/** Accélérogramme (g) ramené au pas d'intégration par interpolation linéaire, en mm/s². */
function resample(acc, steps, dt, scale) {
  const out = new Float64Array(steps + 1);
  const r = dt / acc.dt;
  const last = acc.a.length - 1;
  for (let i = 0; i <= steps; i++) {
    const x = i * r;
    // au-delà de la fin du signal (accélérogramme importé plus court que le calcul) : sol immobile
    if (x > last) break;
    const k = Math.min(last - 1, Math.floor(x));
    const w = Math.min(1, x - k);
    out[i] = ((1 - w) * acc.a[k] + w * acc.a[k + 1]) * scale;
  }
  return out;
}

/**
 * Matrice des réponses unitaires, compressée : les grandeurs nulles sont écartées et celles qui
 * ne diffèrent que par le signe (effort normal aux deux extrémités d'un élément, moment de part
 * et d'autre d'un nœud, déplacement local égal au déplacement global…) ne sont suivies qu'une
 * fois. Le dépouillement, qui domine le temps de calcul, en est allégé d'un tiers environ.
 * @param rows lignes (Float64Array L) : réponse de chaque coordonnée, puis de chaque contact
 * @returns {{ data: Float64Array (rows × unique), unique: number, map: Int32Array L, sign: Int8Array L }}
 *          map : colonne suivie, ou −1 ; sign : +1 si la grandeur est égale à la colonne suivie, −1 si elle lui est opposée
 */
export function compressResponses(rows, L) {
  const nr = rows.length;
  const map = new Int32Array(L).fill(-1);
  const sign = new Int8Array(L);
  const seen = new Map();
  const cols = [];
  const leads = [];
  for (let k = 0; k < L; k++) {
    let big = 0, lead = 0;
    for (let i = 0; i < nr; i++) {
      const a = Math.abs(rows[i][k]);
      if (a > big) big = a;
    }
    if (big === 0) continue;
    // signature : valeurs rapportées à la plus grande, signe ramené à celui du premier terme notable
    for (let i = 0; i < nr && lead === 0; i++) if (Math.abs(rows[i][k]) > 1e-6 * big) lead = Math.sign(rows[i][k]);
    let key = big.toPrecision(9);
    for (let i = 0; i < nr; i++) key += `,${Math.round(((lead * rows[i][k]) / big) * 1e9)}`;
    let c = seen.get(key);
    if (c === undefined) {
      c = cols.length;
      cols.push(k);
      leads.push(lead);
      seen.set(key, c);
    }
    map[k] = c;
    sign[k] = lead * leads[c];
  }
  const unique = cols.length;
  const data = new Float64Array(nr * unique);
  for (let i = 0; i < nr; i++) for (let c = 0; c < unique; c++) data[i * unique + c] = rows[i][cols[c]];
  return { data, unique, map, sign };
}

/**
 * Densité spectrale des signaux d'une direction, tous jeux : moyenne des profils (critère) et pire signal.
 * @returns {{ psdMean, psdMeanAt, psdMin, psdAt, psdSets }} rapports à la densité cible ; null si non contrôlée
 */
function psdSummary(checks) {
  const list = checks.filter((c) => c?.psd?.ratios);
  if (!list.length) return { psdMean: null, psdMeanAt: null, psdMin: null, psdAt: null, psdSets: 0 };
  const { freqs } = list[0].psd;
  let mean = Infinity, at = null;
  for (let j = 0; j < freqs.length; j++) {
    const v = list.reduce((s, c) => s + c.psd.ratios[j], 0) / list.length;
    if (v < mean) (mean = v), (at = freqs[j]);
  }
  const worst = list.reduce((a, c) => (!a || c.psd.min < a.min ? c.psd : a), null);
  return { psdMean: mean, psdMeanAt: at, psdMin: worst.min, psdAt: worst.fAtMin, psdSets: list.length };
}

/**
 * Caractéristiques des signaux d'une direction (SRP 3.7.1) : phase forte la plus courte, plages des
 * rapports V/A (m/s par g) et AD/V², plus grand déplacement en fin de signal (dérive), durée totale
 * et fréquence de Nyquist les plus faibles.
 */
function motionSummary(motions) {
  if (!motions.length) return {};
  const lo = (k) => Math.min(...motions.map((m) => m[k])), hi = (k) => Math.max(...motions.map((m) => m[k]));
  return {
    strongMin: lo('strong'),
    strongMax: hi('strong'),
    va: [lo('va'), hi('va')],
    adv2: [lo('adv2'), hi('adv2')],
    pgv: hi('pgv'),
    pgd: hi('pgd'),
    drift: Math.max(...motions.map((m) => Math.abs(m.dEnd))),
    totalMin: lo('duration'),
    nyquistMin: lo('nyquist'),
  };
}

/** Spectre cible (g) d'une direction, à partir de ses données : (f) → accélération. */
const targetOf = (sp, interp) => (f) => sp.factor * spectrumAt(sp.points, f, interp);

/**
 * Données des accélérogrammes d'un cas sismique : elles ne dépendent que du cas (spectres,
 * interpolation, amortissement, coupure) et du nombre de jeux, jamais de la tuyauterie. Les mêmes
 * signaux servent donc tant que le séisme n'est pas modifié, et peuvent être préparés dès sa saisie
 * (comme dans la pratique industrielle, où les accélérogrammes sont une donnée d'entrée).
 *  - bande générée : de la plus basse fréquence des spectres (0,1 Hz au moins) à la coupure (au moins
 *    33 Hz si les spectres vont jusque-là) ; pas de temps d'un dixième de la plus courte période ;
 *  - bande utile, par direction : déduite de la forme du spectre (usefulBandStart).
 * @param vertical axe vertical du projet ('X', 'Y' ou 'Z')
 * @returns {{ spectra, dirs, interp, damping, fMin, fMax, fKeep, duration, dtGen, count, key }}
 */
export function signalPlan(lc, { vertical = 'Z', settings = {}, count = null } = {}) {
  const spectra = {};
  for (const d of DIRS) {
    const sp = spectrumFor(lc, d, vertical);
    const k = +(sp?.factor ?? 0);
    if (!sp || !k || !sp.points?.length) continue;
    spectra[d] = { factor: k, points: sp.points.map((q) => [+q[0], +q[1]]) };
  }
  // accélérogrammes importés : directions excitées données par les jeux, spectres servant au contrôle
  const records = importedRecords(lc);
  const withSpectrum = DIRS.filter((d) => spectra[d]);
  const dirs = records ? DIRS.filter((d) => records.some((r) => r[d])) : withSpectrum;
  if (records && !records.length) throw new Error(t('Séisme « {label} » : aucun accélérogramme importé.', { label: lc.label }));
  if (!dirs.length) throw new Error(t('Séisme « {label} » : aucun spectre défini.', { label: lc.label }));
  const cutoff = +lc.cutoff > 0 ? +lc.cutoff : 33;
  const first = (d) => Math.min(...spectra[d].points.map((q) => q[0]).filter((f) => f > 0));
  const lastF = withSpectrum.length ? Math.max(...withSpectrum.map((d) => Math.max(...spectra[d].points.map((q) => q[0])))) : cutoff;
  const fMin = Math.max(0.1, withSpectrum.length ? Math.min(...withSpectrum.map(first)) : 0.1);
  const fMax = Math.max(cutoff, Math.min(33, lastF));
  const fKeep = Object.fromEntries(withSpectrum.map((d) => [d, usefulBandStart(targetOf(spectra[d], lc.interp), fMin, fMax)]));
  // bande d'ajustement et de contrôle des signaux : jusqu'à 50 Hz au moins (SRP 3.7.1 (b)), au-delà
  // de la coupure ; le pas d'intégration reste fixé par la coupure
  const fFit = Math.max(fMax, SRP.fTop);
  // durée du calcul : celle des signaux générés, ou du plus long signal importé suivi de quelques
  // secondes de sol immobile (oscillations libres)
  const duration = records ? Math.max(...records.map(recordLength)) + TRANSIENT.tail : TRANSIENT.duration;
  const dtGen = duration / Math.ceil(duration * TRANSIENT.signalSteps * fMax);
  const damping = { dampingLaw: lc.dampingLaw, damping: lc.damping, dampLow: lc.dampLow, dampHigh: lc.dampHigh, fLow: lc.fLow, fHigh: lc.fHigh };
  // amortissement auquel les spectres sont donnés, s'il diffère de celui de la tuyauterie (SRP 3.7.1 :
  // signaux ajustés au spectre à 5 %, structure calculée avec son propre amortissement)
  const fit = +lc.fitDamping > 0 ? +lc.fitDamping : null;
  const n = records ? records.length : count ?? accelerogramCount(settings);
  // contrôle de densité spectrale (SRP 3.7.1, annexe B) : de 0,3 Hz (ou du début de la bande utile) à 40 Hz au plus
  // (la moyenne sur ±20 % ne doit pas sortir de la bande des signaux : bornes resserrées d'autant ; au-delà
  // de la zone amplifiée, où le spectre retombe à 1,3 fois l'accélération à période nulle, la réponse ne
  // dépend plus que de l'accélération maximale et la densité ne compte plus)
  const rigidFrom = (d) => rigidRangeStart(targetOf(spectra[d], lc.interp), fMin, fMax, 1.3);
  const psdBand = Object.fromEntries(
    withSpectrum.map((d) => [d, [Math.max(PSD.lowest, fKeep[d]) * (1 + PSD.halfBand), Math.min(fMax / (1 + PSD.halfBand), PSD.highest, rigidFrom(d))]]).filter(([, b]) => b[1] > 1.5 * b[0]),
  );
  // clé : inchangée pour des signaux générés sans amortissement d'ajustement (mêmes signaux qu'avant)
  const key = JSON.stringify([spectra, lc.interp ?? null, damping, fMin, fMax, fFit, fKeep, psdBand, dtGen, n, ...(fit ? [fit] : []), ...(records ? ['importés', recordsHash(records)] : [])]);
  return { spectra, dirs, interp: lc.interp, damping, fit, fMin, fMax, fFit, fKeep, psdBand, duration, dtGen, count: n, records, source: records ? 'imported' : 'generated', key };
}

/** Durée d'un jeu importé (s) : celle de sa plus longue composante. */
const recordLength = (r) => Math.max(...DIRS.map((d) => (r[d]?.length ?? 1) - 1)) * r.dt;

/** Jeux importés d'un cas sismique (`lc.records`) quand il les utilise, sinon null. */
export function importedRecords(lc) {
  if (lc.signals !== 'imported') return null;
  return (lc.records ?? []).filter((r) => r && +r.dt > 0 && DIRS.some((d) => r[d]?.length > 1));
}

/** Amortissement auquel les spectres sont comparés : celui d'ajustement s'il est donné, sinon celui du cas. */
function spectrumDamping(plan) {
  if (plan.fit) return plan.fit / 100;
  const damping = plan.damping;
  return damping.dampingLaw === 'variable' ? (f) => dampingOf(damping, f) : dampingOf(damping, 1);
}

/** Accélérogrammes du jeu s d'un plan (signalPlan ou données partagées d'un calcul) : mis en mémoire. */
export function planSet(plan, s) {
  const { spectra, interp, damping, fMin, fMax, fKeep, psdBand = {}, duration, dtGen } = plan;
  const fFit = plan.fFit ?? fMax;
  const targets = Object.fromEntries(Object.entries(spectra).map(([d, sp]) => [d, targetOf(sp, interp)]));
  // les spectres sont définis à l'amortissement du cas (ou à l'amortissement d'ajustement, s'il est
  // donné) : les accélérogrammes y sont comparés au même
  const xiSpec = spectrumDamping(plan);
  // densité cible compatible avec chaque spectre (gardée en mémoire : calculée une fois par spectre)
  // (densité cible non établie, spectre non physique : contrôle non fait pour cette direction)
  const psd = Object.fromEntries(
    Object.entries(psdBand)
      .map(([d, [fLo, fHi]]) => [d, { target: targetPsd(targets[d], { fMin, fMax, xi: xiSpec, key: JSON.stringify([spectra[d], interp ?? null, damping, fMin, fMax]) }), fLo, fHi }])
      .filter(([, p]) => p.target.reliable(p.fLo, p.fHi)),
  );
  if (plan.records) return recordSet(plan, s, targets, xiSpec, psd);
  return accelerogramSets({ spectra: targets, count: s + 1, first: s, fMin, fMax: fFit, fKeep, xi: xiSpec, duration, dt: dtGen, key: [spectra, interp ?? null, damping, ...(plan.fit ? [plan.fit] : [])], psd })[0];
}

/** Jeu importé s : composantes contrôlées par rapport aux spectres du cas (s'ils sont donnés). */
function recordSet(plan, s, targets, xi, psd) {
  const r = plan.records[s];
  const set = {};
  const present = [];
  for (const d of plan.dirs) {
    if (!r[d]?.length) {
      set[d] = null;
      continue;
    }
    const a = Float64Array.from(r[d]);
    present.push(d);
    set[d] = targets[d]
      ? recordCheck(a, r.dt, { target: targets[d], fMin: plan.fMin, fMax: plan.fFit ?? plan.fMax, fKeep: plan.fKeep[d] ?? plan.fMin, xi, psd: psd[d] ?? null })
      : { a, dt: r.dt, duration: (a.length - 1) * r.dt, pga: Math.max(...a.map(Math.abs)), check: null, motion: groundMotion(a, r.dt) };
  }
  let rho = 0;
  for (let i = 0; i < present.length; i++) for (let j = i + 1; j < present.length; j++) rho = Math.max(rho, Math.abs(correlation(set[present[i]].a, set[present[j]].a)));
  set.correlation = rho;
  set.name = r.name ?? t('jeu {x}', { x: s + 1 });
  return set;
}

/** Clé d'un calcul temporel dans un modèle : cas sismique et coefficient du niveau. */
const historyKey = (lc, factor) => `${lc.id}|${factor}`;

/**
 * Modèle réduit d'un cas sismique temporel, en cinq étapes :
 *  1. accélérogrammes (signalPlan) : ne dépendent que du cas sismique ;
 *  2. supports (splitSupports) : linéaires d'un côté, contacts et leur loi sous séisme de l'autre ;
 *  3. états de départ (startingGroups) : regroupés par configuration des contacts ;
 *  4. modèle réduit de chaque configuration (reduceConfiguration) : modes, vecteurs de correction,
 *     réponses unitaires ;
 *  5. pas de temps (timeSteps), puis données d'un jeu (sharedData), transmissibles à une tâche de fond.
 * Le dépouillement des jeux calculés est fait par `finish` (finishTimeHistory).
 * @param ctx       { model, mesh, sys } du calcul en cours
 * @param lc        cas de charge sismique (spectres, coupure, amortissement)
 * @param nonlinear résultat de runNonlinearStatics : contacts et états statiques de départ
 * @param factor    coefficient du niveau de critère, appliqué aux accélérogrammes
 * @param options   réglages d'essai : { count, stepsPerPeriod (pas d'intégration), substeps, depth
 *   (vecteurs par contact), reach (remplace TRANSIENT.shockBand), basisCutoff, basisModes }
 * @param record    vrai : le mouvement du premier jeu est enregistré, pour être rejoué (`history`)
 * @returns {{ key, count, shared, finish }} shared : données d'un jeu pour runSet ;
 *          finish(résultats des jeux, ou null si le calcul est en attente) → réponse du cas
 */
export function prepareTimeHistory(ctx, lc, { nonlinear = null, factor = 1, options = {}, record = false } = {}) {
  const { mesh, model } = ctx;
  const cutoff = +lc.cutoff > 0 ? +lc.cutoff : 33;
  // 1. spectres cibles (g), directions excitées et accélérogrammes : propres au cas, pas à la tuyauterie ;
  //    nombre de jeux : celui du projet (ou de l'essai), ou celui des jeux importés
  const plan = signalPlan(lc, { vertical: DIRS[mesh.up.indexOf(1)], count: options.count ?? accelerogramCount(model.settings) });
  // 2. supports
  const sup = splitSupports(mesh);
  // 3. états statiques de départ
  const groups = startingGroups(sup, nonlinear);
  // 4. modèle réduit de chaque configuration de départ. Modes au module à froid (défaut) ou à chaud
  //    (réglage modalModulus) ; options.basisCutoff (essais) : modes retenus au-delà de la coupure,
  //    sans changer le chargement
  const setup = {
    mesh,
    dynMesh: dynamicMesh(model, mesh),
    shear: ctx.sys.shear,
    dirs: plan.dirs,
    lc,
    cutoff,
    maxModes: Math.max(1, +lc.maxModes || 60),
    basisCutoff: options.basisCutoff ?? cutoff,
    options,
  };
  const bases = groups.map((g) => reduceConfiguration(setup, sup, g));
  // système de référence (première configuration) : sert à rendre les grandeurs suivies lisibles
  const sysRef = bases[0].sys;
  const L = bases[bases.length - 1].L;
  // 5. pas de temps, puis données d'un jeu
  const time = timeSteps(plan, options, bases, sup.contacts);
  const shared = sharedData({ plan, time, bases, groups, laws: sup.laws, factor, record, L, dampingFit: fitDamping((f) => dampingOf(lc, f), dampingBends(lc)) });
  const finish = (results) => finishTimeHistory({ results, plan, sup, groups, bases, time, sysRef, L, nonlinear, factor, cutoff });
  return { key: historyKey(lc, factor), count: plan.count, shared, finish };
}

/**
 * Supports d'un modèle, vus par le solveur temporel :
 *  - ressorts linéaires (baseSprings), blocages bilatéraux frottants (fixed : contact « fixe » en
 *    statique, ressort ordinaire ici) et dispositifs auto-bloquants (snubbers) : linéaires ;
 *  - contacts (appui qui décolle, jeu, fin de course) : loi réelle sous séisme (laws). Un support
 *    « rigide » est une pénalité numérique (≥ 10¹⁰ N/mm) : un choc y durerait quelques
 *    microsecondes. Il reçoit la raideur usuelle d'un support rigide (TRANSIENT.contactStiffness).
 * @returns {{ baseSprings, fixed, snubbers, idx, contacts, stiff, laws, startOf }}
 *          idx : rang de chaque contact parmi ceux de buildContacts ; startOf(k, d) : point de départ
 *          du contact k sur sa loi sous séisme, pour un déplacement statique d
 */
function splitSupports(mesh) {
  const { contacts: all, baseSprings } = buildContacts(mesh);
  const fixed = all.filter((c) => c.kind === 'fixed').map((c) => ({ node: c.node, rot: false, dir: c.dir, k: c.k[0], support: c.support }));
  const snubbers = mesh.springs.filter((s) => s.dynamicOnly && !s.gapped && !s.bearing && !s.rot);
  const idx = all.map((c, i) => (c.kind === 'fixed' ? -1 : i)).filter((i) => i >= 0);
  const contacts = idx.map((i) => all[i]);
  const stiff = contacts.map((c) => c.k.some((k) => k >= RIGID_T));
  const laws = contacts.map((c) => ({ d1: c.d1, d2: c.d2, k: c.k.map((k) => (k >= RIGID_T ? TRANSIENT.contactStiffness : k)) }));
  // point de départ sur la loi sous séisme : même effort que dans l'état statique (même déplacement si le contact est libre)
  const startOf = (k, d) => {
    const z = zoneOf(contacts[k], d);
    const br = branch(laws[k], z);
    return br.k > 0 && br.k !== branch(contacts[k], z).k ? (contactForce(contacts[k], d) - br.f0) / br.k : d;
  };
  return { baseSprings, fixed, snubbers, idx, contacts, stiff, laws, startOf };
}

/**
 * États statiques de départ (à froid, en service… du solveur non linéaire ; un seul état sans
 * contact), décrits par le déplacement de chaque contact. Ils sont regroupés par configuration
 * (mêmes contacts actifs, donc même système de base) ; deux états qui laissent chaque contact au
 * même point donnent le même calcul et n'en font qu'un.
 * @returns {Array<{ k0: Float64Array, starts: Array<{ names, d0, state }> }>} k0 : raideur de départ de chaque contact
 */
function startingGroups({ contacts, idx, laws, startOf }, nonlinear) {
  const nc = contacts.length;
  const groups = [];
  const states = nonlinear && nc ? nonlinear.states.map((st, j) => ({ name: st.name, index: j, d0: Float64Array.from(idx, (i, k) => startOf(k, st.contacts[i].d)) })) : [{ name: null, index: 0, d0: new Float64Array(nc) }];
  for (const st of states) {
    const k0 = Float64Array.from(laws, (c, k) => branch(c, zoneOf(c, st.d0[k])).k);
    let g = groups.find((o) => o.k0.every((v, k) => v === k0[k]));
    if (!g) groups.push((g = { k0, starts: [] }));
    const twin = g.starts.find((o) => o.d0.every((d, k) => Math.abs(d - st.d0[k]) <= 1e-9 * Math.max(1, Math.abs(d))));
    if (twin) twin.names.push(st.name);
    else g.starts.push({ names: st.name ? [st.name] : (nonlinear?.states.map((x) => x.name) ?? []), d0: st.d0, state: st.index });
  }
  return groups;
}

/** Composante d'un vecteur de déplacement au nœud d'un contact, dans la direction du contact. */
const along = (c, v) => v[c.node * 6] * c.dir[0] + v[c.node * 6 + 1] * c.dir[1] + v[c.node * 6 + 2] * c.dir[2];

/**
 * Modèle réduit d'une configuration de départ.
 *  - système de base : supports linéaires, auto-bloquants, et contacts dans leur état de départ.
 *    C'est le système réel avant séisme : ses modes portent l'amortissement modal du cas, et tant
 *    qu'aucun contact ne change d'état le calcul est exactement linéaire (ensuite, l'amortissement
 *    suit la configuration du moment : fem/contact-damping.js) ;
 *  - base réduite : modes jusqu'à la coupure, vecteurs de correction statique (une charge M·r par
 *    direction excitée, une force unité par contact), et pour chaque contact une suite de vecteurs
 *    de Ritz allongée jusqu'à restituer la masse du nœud de contact (un choc sur un contact raide
 *    est bien plus bref que la période de coupure) ;
 *  - réponses unitaires de chaque vecteur et de l'écart d'effort de chaque contact, compressées.
 * @param setup { mesh, dynMesh, shear, dirs, lc, cutoff, maxModes, basisCutoff, options }
 * @param sup   supports (splitSupports)
 * @param g     configuration de départ (startingGroups)
 */
function reduceConfiguration({ mesh, dynMesh, shear, dirs, lc, cutoff, maxModes, basisCutoff, options }, { baseSprings, fixed, snubbers, contacts, laws }, g) {
  const closed = contacts.map((c, k) => ({ node: c.node, rot: false, dir: c.dir, k: g.k0[k], support: c.support })).filter((sp) => sp.k > 0);
  let sysB;
  try {
    sysB = new FeSystem({ ...dynMesh, springs: [...baseSprings, ...fixed, ...snubbers, ...closed] }, { shear, dynamic: true });
  } catch (err) {
    throw new Error(t('Solveur temporel : la tuyauterie n\'est pas retenue dans son état de départ ({list}). {message}', { list: g.starts.flatMap((st) => st.names).join(', ') || t('montage'), message: err.message }));
  }
  const modalB = sysB.modal({ maxModes: options.basisModes ?? maxModes, fmax: basisCutoff });
  const used = modalB.modes.filter((md) => md.freq <= basisCutoff);
  const mass = modalB.mass;
  const n = sysB.n;
  // charges des vecteurs de correction : une par direction d'excitation (M·r), une par contact (force unité)
  const loads = [];
  for (const d of dirs) {
    const b = new Float64Array(n);
    const di = DIRS.indexOf(d);
    for (let node = 0; node < mesh.nodes.length; node++) b[node * 6 + di] = mass[node * 6 + di];
    loads.push(b);
  }
  for (const c of contacts) {
    const b = new Float64Array(n);
    for (let a = 0; a < 3; a++) b[c.node * 6 + a] = c.dir[a];
    loads.push(b);
  }
  // suite de Ritz de chaque contact plus raide que la coupure : allongée jusqu'à ce que ses vecteurs
  // couvrent `shockBand` fois la fréquence de contact, ou jusqu'au nombre maximal de vecteurs ;
  // s2 : inverse de la masse que chaque contact met en jeu dans la base
  const nodeMass = contacts.map((c) => c.dir.reduce((sum, x, a) => sum + x * x * mass[c.node * 6 + a], 0));
  const stiffest = laws.map((c) => Math.max(...c.k));
  const s2 = contacts.map((c) => used.reduce((sum, md) => sum + along(c, md.phi) ** 2, 0));
  const period = (k) => (stiffest[k] > 0 && s2[k] > 0 ? (2 * Math.PI) / Math.sqrt(stiffest[k] * s2[k]) : Infinity);
  const restored = (k) => (nodeMass[k] > 0 ? nodeMass[k] * s2[k] : 1);
  const depths = contacts.map(() => 0);
  const reach = contacts.map(() => 0); // plus haute fréquence représentée par la suite de chaque contact
  const basis = reducedBasis(sysB, used, loads, {
    added(w, load, pulsation) {
      contacts.forEach((c, k) => (s2[k] += along(c, w) ** 2));
      const k = load - dirs.length;
      if (k < 0) return;
      reach[k] = Math.max(reach[k], pulsation / (2 * Math.PI));
      depths[k]++;
    },
    more(load, depth) {
      const k = load - dirs.length;
      if (k < 0) return false;
      if (options.depth) return depth < options.depth;
      return depth < TRANSIENT.maxContactVectors && 1 / period(k) > basisCutoff && reach[k] < (options.reach ?? TRANSIENT.shockBand) / period(k);
    },
  });
  const psi = contacts.map((c) => Float64Array.from(basis.vectors, (v) => along(c, v)));
  const periods = contacts.map((c, k) => period(k));
  const completeness = contacts.map((c, k) => restored(k));
  const m = basis.vectors.length;
  const xi = Float64Array.from(basis.omega, (w) => dampingOf(lc, w / (2 * Math.PI)));
  // facteurs de participation de chaque vecteur, par direction excitée
  const gamma = DIRS.map((d, di) => {
    if (!dirs.includes(d)) return null;
    return Float64Array.from(basis.vectors, (v) => {
      let sum = 0;
      for (let node = 0; node < mesh.nodes.length; node++) sum += mass[node * 6 + di] * v[node * 6 + di];
      return sum;
    });
  });
  const rows = unitRows({ sys: sysB, basis, contacts, k0: g.k0, loads, participation: [...dirs.map((d) => gamma[DIRS.indexOf(d)]), ...psi] });
  const L = rows[0].length;
  const resp = compressResponses(rows, L);
  const total = modalB.totalMass;
  const captured = Object.fromEntries(dirs.map((d) => [d, total[DIRS.indexOf(d)] > 0 ? used.reduce((sum, md) => sum + md.effMass[DIRS.indexOf(d)], 0) / total[DIRS.indexOf(d)] : 0]));
  return { sys: sysB, L, modes: used.length, computed: modalB.modes.length, corrections: m - used.length, f1: used[0]?.freq ?? cutoff, captured, periods, depths, completeness, omega: basis.omega, xi, gamma, psi, resp, vectors: basis.vectors, modal: modalB };
}

/**
 * Réponses unitaires (déplacements, efforts d'éléments, efforts sur supports, repères locaux) de
 * chaque coordonnée suivie : vecteurs de la base, écart d'effort de chaque contact, accélération du
 * sol dans chaque direction excitée.
 *
 * Les déplacements sont ceux de la base. Les efforts viennent de l'équilibre : la tuyauterie est
 * chargée par le sol, les contacts et ses propres forces d'inertie et d'amortissement,
 *     K·u = P − Σᵢ M·vᵢ·(pᵢ − ωᵢ²·qᵢ),   pᵢ = vᵢᵀ·P
 * soit la solution statique sous ωᵢ²·M·vᵢ pour chaque coordonnée qᵢ, et sous b − M·Σᵢ vᵢ·(vᵢᵀ·b) pour
 * chaque charge b de P. Pour un mode propre c'est la même chose ; pour un vecteur de correction, qui
 * n'est qu'une approximation, un écart de 10⁻⁶ mm sur un support rigide (10¹⁰ N/mm) ferait 10 kN.
 * @param loads          charges : M·r par direction excitée, puis force unité par contact
 * @param participation  vᵢᵀ·b de chacune de ces charges
 */
function unitRows({ sys, basis, contacts, k0, loads, participation }) {
  const n = sys.n, { mass, vectors, omega } = basis;
  const nd = loads.length - contacts.length;
  /** Réponse de déplacements u et d'efforts tirés de w ; l'effort des contacts reste celui de leur loi. */
  const row = (u, w, direct = null) => {
    const { elemForces, supportLoads } = sys.responses(w);
    contacts.forEach((c, k) => {
      const f = k0[k] * (along(c, u) - along(c, w)) + (direct === k ? 1 : 0);
      for (let a = 0; a < 3; a++) supportLoads[c.support * 6 + a] += f * c.dir[a];
    });
    return pack({ u, elemForces, supportLoads }, sys);
  };
  const still = new Float64Array(n);
  /** Part d'une charge que la base ne met pas en mouvement, appliquée en statique (sens de −b). */
  const residual = (j) => {
    const b = Float64Array.from(loads[j], (x) => -x);
    vectors.forEach((v, i) => {
      const p = participation[j][i];
      for (let a = 0; a < n; a++) b[a] += p * mass[a] * v[a];
    });
    return sys.chol.solve(b);
  };
  return [
    ...vectors.map((v, i) => row(v, sys.chol.solve(Float64Array.from(v, (x, a) => omega[i] * omega[i] * mass[a] * x)))),
    ...contacts.map((c, k) => row(still, residual(nd + k), k)),
    ...loads.slice(0, nd).map((b, j) => row(still, residual(j))),
  ];
}

/**
 * Pas de temps : un vingtième de la période de coupure (options.stepsPerPeriod : étude de
 * convergence), sous-multiple du pas des accélérogrammes, que l'intégration lit ainsi exactement ;
 * pas fin des chocs : quarante pas par période de contact, dans la limite de TRANSIENT.maxSubsteps.
 * @returns {{ steps, dt, periods, wanted, substeps }} wanted : pas fins nécessaires (> substeps : chocs mal résolus)
 */
function timeSteps(plan, options, bases, contacts) {
  const steps = Math.round(plan.duration / plan.dtGen) * Math.max(1, Math.round((options.stepsPerPeriod ?? TRANSIENT.stepsPerPeriod) / TRANSIENT.signalSteps));
  const dt = plan.duration / steps;
  const periods = contacts.map((c, k) => Math.min(...bases.map((b) => b.periods[k])));
  const wanted = Math.max(1, ...periods.map((T) => Math.ceil((TRANSIENT.contactSteps * dt) / T)));
  const substeps = options.substeps ?? Math.min(TRANSIENT.maxSubsteps, wanted);
  return { steps, dt, periods, wanted, substeps };
}

/**
 * Données d'un jeu pour runSet : données simples (nombres, tableaux typés), transmissibles à une
 * tâche de fond. Elles portent le plan des accélérogrammes (pour les générer ou les lire) et, par
 * configuration de départ, le modèle réduit et les états qui en partent.
 */
function sharedData({ plan, time, bases, groups, laws, factor, record, L, dampingFit }) {
  const { dt, steps, substeps } = time;
  return {
    spectra: plan.spectra,
    interp: plan.interp,
    damping: plan.damping,
    fMin: plan.fMin,
    fMax: plan.fMax,
    fKeep: plan.fKeep,
    psdBand: plan.psdBand,
    fFit: plan.fFit,
    fit: plan.fit,
    records: plan.records,
    dirs: plan.dirs,
    source: plan.source,
    duration: plan.duration,
    dtGen: plan.dtGen,
    dt,
    steps,
    scale: factor * G_STD,
    substeps,
    dampingFit,
    responses: L,
    // enregistrement du mouvement du premier jeu : une image toutes les 2 ms environ, plus serrées pendant les chocs
    record,
    frameStride: Math.max(1, Math.round(TRANSIENT.frameStep / dt)),
    bases: bases.map((b, j) => ({
      omega: b.omega,
      xi: b.xi,
      gamma: b.gamma,
      contacts: laws.map((law, k) => ({ law, psi: b.psi[k], k0: groups[j].k0[k] })),
      starts: groups[j].starts.map((st) => st.d0),
      data: b.resp.data,
      unique: b.resp.unique,
      map: b.resp.map,
      sign: b.resp.sign,
    })),
  };
}

/**
 * Dépouillement des jeux (sortie de runSet) : maxima combinés (valeur la plus défavorable, ou
 * moyenne à partir de TRANSIENT.meanFrom jeux), contrôles des accélérogrammes par direction,
 * variations signées depuis chaque état de départ, mouvement enregistré, informations de calcul.
 * `results` nul : calcul en attente (réponse nulle, marquée info.pending).
 */
function finishTimeHistory({ results, plan, sup, groups, bases, time, sysRef, L, nonlinear, factor, cutoff }) {
  const list = results ?? [];
  const rule = plan.count >= TRANSIENT.meanFrom ? 'mean' : 'max';
  const comb = new Float64Array(L);
  for (let k = 0; k < L && list.length; k++) {
    let v = 0;
    for (const r of list) v = rule === 'mean' ? v + r.worst[k] / list.length : Math.max(v, r.worst[k]);
    comb[k] = v;
  }
  // analyse modale affichée : celle du calcul, un jeu de modes par configuration de départ (la
  // tuyauterie avec ses contacts dans leur état statique). Les modes « tous contacts actifs » du
  // calcul spectral n'interviennent pas ici.
  const modalSets = bases.map((b, j) => ({ states: groups[j].starts.flatMap((st) => st.names), modal: b.modal }));
  const directions = Object.fromEntries(plan.dirs.map((d) => [d, directionSummary(d, { list, plan, bases, factor })]));
  const extremes = list.length ? signedExtremes(list, groups, rule, L, sysRef) : null;
  const history = list[0]?.history ? recordedHistory(list[0].history, { plan, contacts: sup.contacts, bases, groups, sysRef, nonlinear }) : null;
  return {
    signed: false,
    ...unpack(comb, sysRef),
    ...(history ? { history } : {}),
    ...(extremes ? { extremes } : {}),
    info: timeHistoryInfo({ pending: !results, list, plan, sup, groups, bases, time, directions, rule, L, factor, cutoff }),
    modal: modalSets[0].modal,
    modalSets,
  };
}

/**
 * Contrôles des accélérogrammes d'une direction, tous jeux : rapports au spectre demandé (signal
 * par signal, et spectre moyen des jeux), dépassement là où la tuyauterie répond, densité
 * spectrale, caractéristiques des signaux. Direction sans spectre (jeux importés) : non contrôlée.
 */
function directionSummary(d, { list, plan, bases, factor }) {
  // signaux de la direction (un par jeu ; un jeu importé peut ne pas l'exciter) et leurs contrôles
  const motions = list.map((r) => r.motions?.[d]).filter(Boolean);
  const checks = list.map((r) => r.checks[d]).filter(Boolean);
  const captured = Math.min(...bases.map((b) => b.captured[d]));
  const ground = motionSummary(motions);
  if (!checks.length) return { modes: bases[0].modes, captured, missing: Math.max(0, 1 - captured), zpa: null, pga: Math.max(0, ...motions.map((mo) => mo.pga)) * factor, checked: false, ...ground };
  const sp = plan.spectra[d];
  // plus grand dépassement du spectre demandé : sur la bande utile, et sur toute la bande contrôlée
  const top = checks.reduce((a, c) => (!a || c.max > a.max ? c : a), null);
  const topAll = checks.reduce((a, c) => (!a || c.maxAll > a.maxAll ? c : a), null);
  // dépassement là où la tuyauterie répond : à partir de la moitié de sa première fréquence propre
  const from = Math.max(plan.fKeep[d] ?? plan.fMin, 0.5 * Math.min(...bases.map((b) => b.f1)));
  let pipeMax = 0, pipeAt = null;
  for (const c of checks) {
    if (!c.ratios) continue;
    for (let j = 0; j < c.ratios.length; j++) if (c.freqs[j] >= from * (1 - 1e-6) && c.ratios[j] > pipeMax) (pipeMax = c.ratios[j]), (pipeAt = c.freqs[j]);
  }
  return {
    modes: bases[0].modes,
    captured,
    missing: Math.max(0, 1 - captured),
    checked: true,
    zpa: sp.factor * factor * zpa(sp.points),
    pga: Math.max(0, ...checks.map((c) => c.pga)) * factor,
    ratioMin: Math.min(...checks.map((c) => c.min)),
    ratioMax: Math.max(...checks.map((c) => c.max)),
    ratioMean: checks.reduce((s, c) => s + c.mean, 0) / checks.length,
    ratioAt: top?.fAtMax ?? null,
    ratioMaxAll: topAll?.maxAll ?? null,
    ratioAtAll: topAll?.fAtMaxAll ?? null,
    ratioRun: Math.max(0, ...checks.map((c) => c.run)),
    // contrôle prolongé jusqu'à 50 Hz (SRP 3.7.1 (b)) : borne haute atteinte
    fTop: Math.max(0, ...checks.map((c) => c.fTop ?? c.fMax ?? 0)),
    // spectre moyen des jeux (SRP 3.7.1, option 2 : critères (c) et (d) sur la moyenne)
    average: averageCheck(checks, from),
    ...ground,
    // densité spectrale (SRP 3.7.1, annexe B) : critère sur la moyenne des jeux (option 2), pire signal pour information
    ...psdSummary(checks),
    psdBand: plan.psdBand[d] ?? null,
    ratioMaxPiping: pipeAt != null ? pipeMax : null,
    ratioAtPiping: pipeAt,
    pipingFrom: from,
  };
}

/**
 * Variations extrêmes signées depuis chaque état de départ, dépouillées comme les maxima : elles
 * donnent le minimum et le maximum réels d'une grandeur totale (état statique + séisme).
 */
function signedExtremes(list, groups, rule, L, sysRef) {
  const startList = groups.flatMap((g, j) => g.starts.map((st, i) => ({ st, j, i })));
  return startList.map(({ st, j, i }) => {
    const per = list.map((r) => r.extremes.find((e) => e.base === j && e.start === i));
    const lo = new Float64Array(L), hi = new Float64Array(L);
    for (let k = 0; k < L; k++) {
      let a = 0, b = 0;
      for (const e of per) {
        a = rule === 'mean' ? a + e.lo[k] / per.length : Math.min(a, e.lo[k]);
        b = rule === 'mean' ? b + e.hi[k] / per.length : Math.max(b, e.hi[k]);
      }
      lo[k] = a;
      hi[k] = b;
    }
    return { names: st.names, lo: unpack(lo, sysRef), hi: unpack(hi, sysRef) };
  });
}

/**
 * Mouvement enregistré (premier jeu, chaque état de départ) : coordonnées de la base dans le temps,
 * vecteurs de la base et déplacements de l'état de départ, pour rejouer le séisme à l'écran.
 */
function recordedHistory(recorded, { plan, contacts, bases, groups, sysRef, nonlinear }) {
  return {
    set: 1,
    duration: plan.duration,
    contacts: contacts.map((c) => ({ support: c.support, kind: c.kind, dir: [...c.dir] })),
    runs: recorded.map((h) => {
      const b = bases[h.base], st = groups[h.base].starts[h.start];
      const m = b.omega.length, n = sysRef.n;
      const vectors = new Float32Array(m * n);
      b.vectors.forEach((v, i) => vectors.set(v, i * n));
      return { names: st.names, frames: h.frames, stride: h.stride, data: h.data, m, vectors, u0: nonlinear?.displacements?.[st.state] ?? new Float64Array(n) };
    }),
  };
}

/** Informations du calcul temporel (`info` de la réponse) : affichées dans la carte du calcul et la note. */
function timeHistoryInfo({ pending, list, plan, sup, groups, bases, time, directions, rule, L, factor, cutoff }) {
  const { contacts, idx, laws, stiff } = sup;
  const sum = (f) => list.reduce((s, r) => s + f(r), 0);
  const starts = groups.flatMap((g) => g.starts);
  const fKeep = plan.fKeep;
  return {
    method: 'timeHistory',
    pending,
    cutoff,
    modesUsed: Math.max(...bases.map((b) => b.modes)),
    modesComputed: Math.max(...bases.map((b) => b.computed)),
    corrections: Math.max(...bases.map((b) => b.corrections)),
    bases: bases.map((b, j) => ({ states: groups[j].starts.flatMap((st) => st.names), modes: b.modes, corrections: b.corrections })),
    directions,
    accelerograms: plan.count,
    rule,
    duration: plan.duration,
    source: plan.source,
    names: plan.records ? plan.records.map((r, i) => r.name ?? t('jeu {x}', { x: i + 1 })) : null,
    fitDamping: plan.fit,
    dt: time.dt,
    steps: time.steps,
    // bande des signaux (ajustement et contrôle, jusqu'à 50 Hz au moins) et bande utile
    band: [plan.fMin, plan.fFit],
    useful: [Math.min(...plan.dirs.filter((d) => fKeep[d] != null).map((d) => fKeep[d])), plan.fFit],
    usefulByDir: { ...fKeep },
    // première fréquence propre (états de départ) : sous la bande des signaux, ce mode est peu excité
    f1: Math.min(...bases.map((b) => b.f1)),
    correlation: Math.max(0, ...list.map((r) => r.correlation)),
    states: starts.map((st) => st.names),
    contacts: contacts.map((c, k) => ({
      support: c.support,
      kind: c.kind,
      index: idx[k],
      period: time.periods[k],
      stiffness: Math.max(...laws[k].k),
      rigid: stiff[k],
      vectors: Math.max(...bases.map((b) => b.depths[k])),
      completeness: Math.min(...bases.map((b) => b.completeness[k])),
      status0: starts.map((st) => contactStatus(c, zoneOf(laws[k], st.d0[k]))),
      changes: sum((r) => r.changes[k]),
      maxForce: Math.max(0, ...list.map((r) => r.maxForce[k])),
    })),
    tracked: Math.max(...bases.map((b) => b.resp.unique)),
    responses: L,
    substeps: time.substeps,
    resolved: time.wanted <= time.substeps,
    refined: sum((r) => r.refined),
    fineSteps: sum((r) => r.fineSteps),
    records: sum((r) => r.records),
    unconverged: sum((r) => r.unconverged),
    // énergie créée ou perdue par le calcul des chocs, rapportée à la plus grande énergie de la réponse (pire jeu)
    energy: Math.max(0, ...list.map((r) => r.energy)),
    iterations: sum((r) => r.iterations),
    // temps de calcul cumulé des jeux (ms) ; menés de front, l'attente réelle est moindre
    timing: { signals: sum((r) => r.ms?.signals ?? 0), integration: sum((r) => r.ms?.integration ?? 0) },
    factor,
  };
}

/**
 * Enregistreur d'images du mouvement : par image, l'instant, les m coordonnées de la base et
 * l'effort total des nc contacts (simple précision). Au-delà de `TRANSIENT.frameValues` nombres,
 * seules les images espacées d'au moins `gap` secondes sont gardées (les chocs ne sont plus détaillés).
 */
function frameRecorder(m, nc, gap) {
  const stride = 1 + m + nc;
  const BLOCK = 2048;
  const blocks = [];
  let cur = null, fill = BLOCK, frames = 0, last = -Infinity;
  return {
    add(q, total, t) {
      if (frames * stride >= TRANSIENT.frameValues && t - last < gap) return;
      if (fill === BLOCK) {
        cur = new Float32Array(BLOCK * stride);
        blocks.push(cur);
        fill = 0;
      }
      const o = fill * stride;
      cur[o] = t;
      cur.set(q, o + 1);
      if (nc) cur.set(total, o + 1 + m);
      fill++;
      frames++;
      last = t;
    },
    close() {
      const data = new Float32Array(frames * stride);
      blocks.forEach((b, k) => data.set(k === blocks.length - 1 ? b.subarray(0, fill * stride) : b, k * BLOCK * stride));
      return { frames, stride, data };
    },
  };
}

/**
 * Calcul d'un jeu d'accélérogrammes : génération des trois composantes, intégration depuis chaque
 * état de départ, maxima de chaque grandeur (enveloppe des états de départ).
 * Ne dépend que de données simples : exécutable dans une tâche de fond.
 * @param shared données du modèle réduit (prepareTimeHistory)
 * @param s      numéro du jeu (0, 1, 2…)
 */
export function runSet(shared, s) {
  const { spectra, dt, steps, scale, substeps, responses, bases } = shared;
  const recording = shared.record && s === 0;
  const clock = () => globalThis.performance?.now() ?? Date.now();
  const t0 = clock();
  const set = planSet(shared, s);
  const t1 = clock();
  const acc = DIRS.map((d) => (set[d] ? resample(set[d], steps, dt, scale) : null));
  const nc = bases[0].contacts.length;
  // worst : plus grande variation en valeur absolue, tous états de départ confondus ;
  // extremes : variations minimale et maximale (signées) depuis chaque état de départ
  const out = { worst: new Float64Array(responses), extremes: [], changes: new Array(nc).fill(0), maxForce: new Array(nc).fill(0), unconverged: 0, iterations: 0, fineSteps: 0, refined: 0, records: 0, energy: 0 };
  if (recording) out.history = [];
  bases.forEach((base, j) => {
    const { omega, xi, gamma, contacts, data, unique, map, sign } = base;
    const m = omega.length, nr = m + nc + gamma.filter(Boolean).length;
    const search = extremesSearch(data, nr, unique);
    base.starts.forEach((d0, i) => {
      const film = recording ? frameRecorder(m, nc, 0.9 * shared.frameStride * dt) : null;
      search.start();
      const run = integrate({
        omega,
        xi,
        gamma,
        acc,
        contacts: contacts.map((c, k) => ({ law: c.law, psi: c.psi, k0: c.k0, d0: d0[k], f0: contactForce(c.law, d0[k]) })),
        dt,
        steps,
        substeps,
        damping: shared.dampingFit,
        onStep: search.add,
        onFrame: film?.add,
        frameStride: shared.frameStride,
      });
      const { lo, hi, records } = search.end();
      out.records += records;
      if (film) out.history.push({ base: j, start: i, ...film.close() });
      run.changes.forEach((v, c) => (out.changes[c] += v));
      run.maxForce.forEach((v, c) => (out.maxForce[c] = Math.max(out.maxForce[c], v)));
      for (const key of ['unconverged', 'iterations', 'fineSteps', 'refined']) out[key] += run[key];
      if (run.energy.peak > 0) out.energy = Math.max(out.energy, run.energy.defect / run.energy.peak);
      // retour à toutes les grandeurs : une grandeur opposée à la colonne suivie échange minimum et maximum
      const ext = { base: j, start: i, lo: new Float64Array(responses), hi: new Float64Array(responses) };
      for (let k = 0; k < responses; k++) {
        const c = map[k];
        if (c < 0) continue;
        ext.lo[k] = sign[k] < 0 ? -hi[c] : lo[c];
        ext.hi[k] = sign[k] < 0 ? -lo[c] : hi[c];
        const a = Math.max(-ext.lo[k], ext.hi[k]);
        if (a > out.worst[k]) out.worst[k] = a;
      }
      out.extremes.push(ext);
    });
  });
  out.checks = Object.fromEntries(
    Object.keys(spectra)
      .filter((d) => set[d]?.check)
      .map((d) => {
        const c = set[d].check;
        return [d, { min: c.min, max: c.max, mean: c.mean, fAtMax: c.fAtMax, maxAll: c.maxAll, fAtMaxAll: c.fAtMaxAll, run: c.run, attempts: c.attempts, pga: set[d].pga, freqs: c.freqs, ratios: c.ratios, ext: c.ext ?? null, fTop: c.fTop ?? null, fMax: c.fMax, psd: c.psd ?? null }];
      }),
  );
  // caractéristiques des signaux (vitesse, déplacement, phase forte…), contrôlés ou non
  out.motions = Object.fromEntries(DIRS.filter((d) => set[d]).map((d) => [d, set[d].motion ?? groundMotion(set[d].a, set[d].dt)]));
  out.correlation = set.correlation;
  // temps passé (ms) : accélérogrammes (nul s'ils étaient en mémoire), intégration et dépouillement
  out.ms = { signals: t1 - t0, integration: clock() - t1 };
  return out;
}

/**
 * Réponse sismique temporelle d'un cas de séisme (paramètres : voir prepareTimeHistory).
 * @param collector  { pending: [], results: Map, record } : calcul en deux temps de l'application.
 *                   Les jeux déjà calculés (results, par clé) sont dépouillés, avec le modèle réduit
 *                   du premier passage (jobs) ; sinon le cas est inscrit dans pending et une réponse
 *                   nulle, marquée `info.pending`, est rendue. Un collecteur ne sert qu'à un modèle.
 * @param record     vrai : mouvement du premier jeu enregistré (`history` de la réponse)
 */
export function runTimeHistory(ctx, lc, { nonlinear = null, factor = 1, options = {}, collector = null, record = collector?.record ?? false } = {}) {
  const jobs = collector ? (collector.jobs ??= new Map()) : null;
  const key = historyKey(lc, factor);
  const done = collector?.results.get(key);
  if (done && jobs.has(key)) return jobs.get(key).finish(done);
  const job = prepareTimeHistory(ctx, lc, { nonlinear, factor, options, record });
  if (collector) {
    if (done) return job.finish(done);
    jobs.set(key, job);
    collector.pending.push({ key: job.key, count: job.count, shared: job.shared });
    return job.finish(null);
  }
  return job.finish(Array.from({ length: job.count }, (_, s) => runSet(job.shared, s)));
}
