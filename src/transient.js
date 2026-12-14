// Analyse sismique temporelle : troisième solveur, au choix du projet.
//
// Le poids et la dilatation sont calculés par états, comme dans le solveur non linéaire
// (nonlinear.js). Le séisme, lui, n'est plus une analyse spectrale : la réponse est intégrée
// dans le temps sous des accélérogrammes artificiels compatibles avec les spectres saisis
// (fem/accelerogram.js), les supports à contact gardant leur loi réelle — appui simple qui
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
// Organisation : prepareTimeHistory construit le modèle réduit (données simples, transmissibles),
// runSet calcule un jeu d'accélérogrammes (génération, intégration depuis chaque état de départ,
// maxima), finish dépouille les jeux. Les jeux sont indépendants : l'application les confie à des
// tâches de fond (ui/pool.js) pour ne pas figer la page ; hors navigateur, ils s'enchaînent.

import { FeSystem } from './fem/system.js';
import { buildContacts, branch, contactForce, contactStatus, zoneOf } from './fem/contact.js';
import { reducedBasis, integrate } from './fem/transient.js';
import { accelerogramSets, usefulBandStart, targetPsd, logFrequencies, PSD } from './fem/accelerogram.js';
import { spectrumAt, zpa } from './fem/spectral.js';
import { spectrumFor, dampingOf, dynamicMesh } from './loads/seismic.js';
import { pack, unpack } from './loads/common.js';
import { G_STD } from './core/units.js';
import { RIGID_T } from './components/support.js';

const DIRS = ['X', 'Y', 'Z'];
/** Réglages du solveur temporel (valeurs par défaut, modifiables dans les réglages du projet). */
export const TRANSIENT = {
  count: 5, // jeux d'accélérogrammes (USNRC SRP 3.7.1 : 4 au moins en linéaire, plus de 4 en non linéaire)
  minCount: 3, // EN 1998-1 : 3 au moins
  advised: { linear: 4, contacts: 5 }, // en dessous : avertissement
  meanFrom: 7, // à partir de ce nombre de jeux : moyenne des maxima
  duration: 20, // durée d'un accélérogramme (s), dont la moitié de phase forte
  stepsPerPeriod: 10, // pas de temps = période de coupure / 10
  contactSteps: 20, // pas fin pendant les chocs = période de contact / 20…
  maxSubsteps: 256, // … sans dépasser ce nombre de pas fins par pas courant
  completeness: 0.97, // part de la masse du nœud de contact que la base doit restituer…
  maxContactVectors: 12, // … avec au plus ce nombre de vecteurs de Ritz par contact
  contactStiffness: 1.75e6, // raideur de contact d'un support rigide sous séisme (N/mm) : 10⁷ lb/in
  frameStep: 0.002, // enregistrement du mouvement : pas des images hors chocs (s)
  softFrames: 60000, // … et nombre d'images au-delà duquel les chocs ne sont plus détaillés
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
  return (
    `${count} jeu(x) d’accélérogrammes seulement : l’USNRC SRP 3.7.1 en demande ${TRANSIENT.advised.linear} au moins pour un calcul linéaire et plus de ${TRANSIENT.advised.linear} pour un calcul non linéaire` +
    `${contacts === true ? ` (le modèle a des supports à contact : ${advised} au moins conseillés)` : contacts > 0 ? ` (ici ${contacts} contact(s) de support : ${advised} au moins conseillés)` : ''}. ` +
    `Règle de dépouillement (EN 1998-1 § 4.3.3.4.3, SRP 3.7.1) : avec moins de ${TRANSIENT.meanFrom} jeux, la valeur la plus défavorable des jeux est retenue ; à partir de ${TRANSIENT.meanFrom}, la moyenne des maxima.`
  );
}

/** Accélérogramme (g) ramené au pas d'intégration par interpolation linéaire, en mm/s². */
function resample(acc, steps, dt, scale) {
  const out = new Float64Array(steps + 1);
  const r = dt / acc.dt;
  const last = acc.a.length - 1;
  for (let i = 0; i <= steps; i++) {
    const x = i * r;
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
 * Minimum et maximum, sur tous les pas, de Σᵢ hᵢ(t)·Rᵢ pour chaque grandeur suivie.
 * @param hist    historique (steps × nr) des coordonnées et des variations d'effort des contacts
 * @param data    matrice des réponses unitaires (nr × unique)
 * @param lo, hi  extrêmes, mis à jour en place ; partant de zéro, ils comptent l'état de départ (variation nulle)
 */
export function responseExtremes(hist, steps, nr, data, unique, lo, hi) {
  const tmp = new Float64Array(unique);
  for (let t = 0; t < steps; t++) {
    const o = t * nr;
    let i = 0;
    tmp.fill(0);
    // quatre lignes à la fois : même somme, deux fois moins d'accès mémoire
    for (; i + 4 <= nr; i += 4) {
      const q0 = hist[o + i], q1 = hist[o + i + 1], q2 = hist[o + i + 2], q3 = hist[o + i + 3];
      if (q0 === 0 && q1 === 0 && q2 === 0 && q3 === 0) continue;
      const a0 = i * unique, a1 = a0 + unique, a2 = a1 + unique, a3 = a2 + unique;
      for (let k = 0; k < unique; k++) tmp[k] += q0 * data[a0 + k] + q1 * data[a1 + k] + q2 * data[a2 + k] + q3 * data[a3 + k];
    }
    for (; i < nr; i++) {
      const qi = hist[o + i];
      if (qi === 0) continue;
      const a = i * unique;
      for (let k = 0; k < unique; k++) tmp[k] += qi * data[a + k];
    }
    for (let k = 0; k < unique; k++) {
      const v = tmp[k];
      if (v < lo[k]) lo[k] = v;
      else if (v > hi[k]) hi[k] = v;
    }
  }
}

/**
 * Densité spectrale des signaux d'une direction, tous jeux : moyenne des profils (critère) et pire signal.
 * @returns {{ psdMean, psdMeanAt, psdMin, psdAt, psdSets }} rapports à la densité cible ; null si non contrôlée
 */
function psdSummary(checks) {
  const list = checks.filter((c) => c.psd?.ratios);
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
  const dirs = DIRS.filter((d) => spectra[d]);
  if (!dirs.length) throw new Error(`Séisme « ${lc.label} » : aucun spectre défini.`);
  const cutoff = +lc.cutoff > 0 ? +lc.cutoff : 33;
  const first = (d) => Math.min(...spectra[d].points.map((q) => q[0]).filter((f) => f > 0));
  const lastF = Math.max(...dirs.map((d) => Math.max(...spectra[d].points.map((q) => q[0]))));
  const fMin = Math.max(0.1, Math.min(...dirs.map(first)));
  const fMax = Math.max(cutoff, Math.min(33, lastF));
  const fKeep = Object.fromEntries(dirs.map((d) => [d, usefulBandStart(targetOf(spectra[d], lc.interp), fMin, fMax)]));
  const dtGen = TRANSIENT.duration / Math.ceil(TRANSIENT.duration * TRANSIENT.stepsPerPeriod * fMax);
  const damping = { dampingLaw: lc.dampingLaw, damping: lc.damping, dampLow: lc.dampLow, dampHigh: lc.dampHigh, fLow: lc.fLow, fHigh: lc.fHigh };
  const n = count ?? accelerogramCount(settings);
  // contrôle de densité spectrale (SRP 3.7.1, annexe B) : de 0,3 Hz (ou du début de la bande utile) à 40 Hz au plus
  // (la moyenne sur ±20 % ne doit pas sortir de la bande des signaux : bornes resserrées d'autant ; au-delà
  // de la zone amplifiée, où le spectre retombe à 1,3 fois l'accélération à période nulle, la réponse ne
  // dépend plus que de l'accélération maximale et la densité ne compte plus)
  const rigidFrom = (d) => {
    const T = targetOf(spectra[d], lc.interp);
    const f = logFrequencies(fMin, fMax, 50);
    let jPeak = 0;
    f.forEach((x, j) => T(x) > T(f[jPeak]) && (jPeak = j));
    const zpa = T(fMax);
    for (let j = jPeak; j < f.length; j++) if (T(f[j]) <= 1.3 * zpa) return f[j];
    return fMax;
  };
  const psdBand = Object.fromEntries(
    dirs.map((d) => [d, [Math.max(PSD.lowest, fKeep[d]) * (1 + PSD.halfBand), Math.min(fMax / (1 + PSD.halfBand), PSD.highest, rigidFrom(d))]]).filter(([, b]) => b[1] > 1.5 * b[0]),
  );
  return { spectra, dirs, interp: lc.interp, damping, fMin, fMax, fKeep, psdBand, duration: TRANSIENT.duration, dtGen, count: n, key: JSON.stringify([spectra, lc.interp ?? null, damping, fMin, fMax, fKeep, psdBand, dtGen, n]) };
}

/** Accélérogrammes du jeu s d'un plan (signalPlan ou données partagées d'un calcul) : mis en mémoire. */
export function planSet(plan, s) {
  const { spectra, interp, damping, fMin, fMax, fKeep, psdBand = {}, duration, dtGen } = plan;
  const targets = Object.fromEntries(Object.entries(spectra).map(([d, sp]) => [d, targetOf(sp, interp)]));
  // les spectres sont définis à l'amortissement du cas : les accélérogrammes y sont comparés au même
  const xiSpec = damping.dampingLaw === 'variable' ? (f) => dampingOf(damping, f) : dampingOf(damping, 1);
  // densité cible compatible avec chaque spectre (gardée en mémoire : calculée une fois par spectre)
  // (densité cible non établie, spectre non physique : contrôle non fait pour cette direction)
  const psd = Object.fromEntries(
    Object.entries(psdBand)
      .map(([d, [fLo, fHi]]) => [d, { target: targetPsd(targets[d], { fMin, fMax, xi: xiSpec, key: JSON.stringify([spectra[d], interp ?? null, damping, fMin, fMax]) }), fLo, fHi }])
      .filter(([, p]) => p.target.reliable(p.fLo, p.fHi)),
  );
  return accelerogramSets({ spectra: targets, count: s + 1, first: s, fMin, fMax, fKeep, xi: xiSpec, duration, dt: dtGen, key: [spectra, interp ?? null, damping], psd })[0];
}

/**
 * Modèle réduit d'un cas sismique temporel.
 * @param ctx       { model, mesh, sys } du calcul en cours
 * @param lc        cas de charge sismique (spectres, coupure, amortissement)
 * @param nonlinear résultat de runNonlinearStatics : contacts et états statiques de départ
 * @param factor    coefficient du niveau de critère, appliqué aux accélérogrammes
 * @param options   réglages d'essai : { count, stepsPerPeriod (pas d'intégration plus fin), substeps, alpha, depth, basisCutoff, basisModes }
 * @param record    vrai : le mouvement du premier jeu est enregistré, pour être rejoué (`history`)
 * @returns {{ key, count, shared, finish }} shared : données d'un jeu pour runSet ;
 *          finish(résultats des jeux, ou null si le calcul est en attente) → réponse du cas
 */
export function prepareTimeHistory(ctx, lc, { nonlinear = null, factor = 1, options = {}, record = false } = {}) {
  const { mesh, model } = ctx;
  // modes de la base réduite au module à froid (défaut) ou à chaud (réglage modalModulus)
  const dynMesh = dynamicMesh(model, mesh);
  const shear = ctx.sys.shear;
  const vertical = DIRS[mesh.up.indexOf(1)];
  const cutoff = +lc.cutoff > 0 ? +lc.cutoff : 33;
  const maxModes = Math.max(1, +lc.maxModes || 60);
  const count = options.count ?? accelerogramCount(model.settings);
  // options.basisCutoff (essais) : modes retenus au-delà de la coupure, sans changer le chargement
  const basisCutoff = options.basisCutoff ?? cutoff;

  // --- spectres cibles (g), directions excitées et accélérogrammes : propres au cas, pas à la tuyauterie
  const plan = signalPlan(lc, { vertical, count });
  const { spectra, dirs } = plan;

  // --- supports : linéaires et dispositifs auto-bloquants d'un côté, contacts de l'autre
  const { contacts: all, baseSprings } = buildContacts(mesh);
  // un blocage bilatéral frottant est un contact « fixe » en statique : ressort ordinaire ici
  const fixed = all.filter((c) => c.kind === 'fixed').map((c) => ({ node: c.node, rot: false, dir: c.dir, k: c.k[0], support: c.support }));
  const snubbers = mesh.springs.filter((s) => s.dynamicOnly && !s.gapped && !s.bearing && !s.rot);
  const idx = all.map((c, i) => (c.kind === 'fixed' ? -1 : i)).filter((i) => i >= 0);
  const contacts = idx.map((i) => all[i]);
  const nc = contacts.length;
  // loi de chaque contact sous séisme. Un support « rigide » est une pénalité numérique (≥ 10¹⁰ N/mm) :
  // un choc y durerait quelques microsecondes. Il reçoit la raideur usuelle d'un support rigide.
  const stiff = contacts.map((c) => c.k.some((k) => k >= RIGID_T));
  const laws = contacts.map((c) => ({ d1: c.d1, d2: c.d2, k: c.k.map((k) => (k >= RIGID_T ? TRANSIENT.contactStiffness : k)) }));
  // point de départ sur cette loi : même effort que dans l'état statique (même déplacement si le contact est libre)
  const startOf = (k, d) => {
    const z = zoneOf(contacts[k], d);
    const br = branch(laws[k], z);
    return br.k > 0 && br.k !== branch(contacts[k], z).k ? (contactForce(contacts[k], d) - br.f0) / br.k : d;
  };

  // --- états statiques de départ : déplacement de chaque contact (l'effort suit de sa loi). Ils
  // sont regroupés par configuration : mêmes contacts actifs, donc même système de base.
  const groups = [];
  const states = nonlinear && nc ? nonlinear.states.map((st, j) => ({ name: st.name, index: j, d0: Float64Array.from(idx, (i, k) => startOf(k, st.contacts[i].d)) })) : [{ name: null, index: 0, d0: new Float64Array(nc) }];
  for (const st of states) {
    const k0 = Float64Array.from(laws, (c, k) => branch(c, zoneOf(c, st.d0[k])).k);
    let g = groups.find((o) => o.k0.every((v, k) => v === k0[k]));
    if (!g) groups.push((g = { k0, starts: [] }));
    // deux états qui laissent chaque contact au même point donnent le même calcul
    const twin = g.starts.find((o) => o.d0.every((d, k) => Math.abs(d - st.d0[k]) <= 1e-9 * Math.max(1, Math.abs(d))));
    if (twin) twin.names.push(st.name);
    else g.starts.push({ names: st.name ? [st.name] : (nonlinear?.states.map((x) => x.name) ?? []), d0: st.d0, state: st.index });
  }

  let L = 0;
  let sysRef = null;
  const along = (c, v) => v[c.node * 6] * c.dir[0] + v[c.node * 6 + 1] * c.dir[1] + v[c.node * 6 + 2] * c.dir[2];
  /** Modèle réduit d'une configuration de départ : système de base, base réduite, réponses unitaires. */
  const reduce = (g) => {
    // système de base : supports linéaires, auto-bloquants, et contacts dans leur état de départ.
    // C'est le système réel avant séisme : ses modes portent l'amortissement modal du cas, et tant
    // qu'aucun contact ne change d'état le calcul est exactement linéaire.
    const closed = contacts.map((c, k) => ({ node: c.node, rot: false, dir: c.dir, k: g.k0[k], support: c.support })).filter((sp) => sp.k > 0);
    let sysB;
    try {
      sysB = new FeSystem({ ...dynMesh, springs: [...baseSprings, ...fixed, ...snubbers, ...closed] }, { shear, dynamic: true });
    } catch (err) {
      throw new Error(`Solveur temporel : la tuyauterie n'est pas retenue dans son état de départ (${g.starts.flatMap((st) => st.names).join(', ') || 'montage'}). ${err.message}`);
    }
    sysRef ??= sysB;
    const modalB = sysB.modal({ maxModes: options.basisModes ?? maxModes, fmax: basisCutoff });
    const used = modalB.modes.filter((md) => md.freq <= basisCutoff);
    const mass = modalB.mass;
    const n = sysB.n;
    // vecteurs de correction : une charge par direction d'excitation (M·r), une par contact (force unité)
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
    // contacts : suite de vecteurs de Ritz, pour représenter la réponse locale aux chocs. Un choc
    // sur un contact raide est bien plus bref que la période de coupure : la suite est allongée
    // jusqu'à ce que la base restitue la masse du nœud de contact (limite des hautes fréquences).
    const nodeMass = contacts.map((c) => c.dir.reduce((sum, x, a) => sum + x * x * mass[c.node * 6 + a], 0));
    const depths = contacts.map(() => options.depth ?? 1);
    let basis, psi, periods, completeness;
    for (;;) {
      basis = reducedBasis(sysB, used, loads, (k) => (k < dirs.length ? 1 : depths[k - dirs.length]));
      psi = contacts.map((c) => Float64Array.from(basis.vectors, (v) => along(c, v)));
      // période de contact : raideur du contact sur la masse qu'il met en jeu dans la base
      const s2 = psi.map((p) => p.reduce((sum, x) => sum + x * x, 0));
      periods = laws.map((c, k) => (Math.max(...c.k) > 0 && s2[k] > 0 ? (2 * Math.PI) / Math.sqrt(Math.max(...c.k) * s2[k]) : Infinity));
      completeness = contacts.map((c, k) => (nodeMass[k] > 0 ? nodeMass[k] * s2[k] : 1));
      if (options.depth) break;
      let grown = false;
      contacts.forEach((c, k) => {
        if (depths[k] >= TRANSIENT.maxContactVectors || completeness[k] >= TRANSIENT.completeness || 1 / periods[k] <= basisCutoff) return;
        depths[k]++;
        grown = true;
      });
      if (!grown) break;
    }
    const m = basis.vectors.length;
    const xi = Float64Array.from(basis.omega, (w) => dampingOf(lc, w / (2 * Math.PI)));
    const gamma = DIRS.map((d, di) => {
      if (!spectra[d]) return null;
      return Float64Array.from(basis.vectors, (v) => {
        let sum = 0;
        for (let node = 0; node < mesh.nodes.length; node++) sum += mass[node * 6 + di] * v[node * 6 + di];
        return sum;
      });
    });
    // réponses unitaires : de chaque vecteur de la base (déplacements, efforts d'éléments, efforts
    // sur supports, repères locaux), puis de l'écart d'effort de chaque contact sur son support
    const zeros = sysB.responses(new Float64Array(n));
    const rows = basis.vectors.map((v) => pack({ u: v, ...sysB.responses(v) }, sysB));
    for (const c of contacts) {
      const supportLoads = new Float64Array(zeros.supportLoads.length);
      for (let a = 0; a < 3; a++) supportLoads[c.support * 6 + a] = c.dir[a];
      rows.push(pack({ u: new Float64Array(n), elemForces: zeros.elemForces, supportLoads }, sysB));
    }
    L = rows[0].length;
    const resp = compressResponses(rows, L);
    const total = modalB.totalMass;
    const captured = Object.fromEntries(dirs.map((d) => [d, total[DIRS.indexOf(d)] > 0 ? used.reduce((sum, md) => sum + md.effMass[DIRS.indexOf(d)], 0) / total[DIRS.indexOf(d)] : 0]));
    return { modes: used.length, computed: modalB.modes.length, corrections: m - used.length, f1: used[0]?.freq ?? cutoff, captured, periods, depths, completeness, omega: basis.omega, xi, gamma, psi, resp, vectors: basis.vectors, modal: modalB };
  };
  const bases = groups.map(reduce);

  // --- accélérogrammes (signalPlan) : bande et pas de temps fixés par le cas sismique seul
  const { fMin, fMax, fKeep, dtGen } = plan;
  // pas d'intégration : celui des accélérogrammes, ou plus fin (étude de convergence)
  const steps = Math.round(TRANSIENT.duration / dtGen) * Math.max(1, Math.round((options.stepsPerPeriod ?? TRANSIENT.stepsPerPeriod) / TRANSIENT.stepsPerPeriod));
  const dt = TRANSIENT.duration / steps;
  // pas fin des chocs : vingt pas par période de contact, dans la limite de maxSubsteps
  const periods = contacts.map((c, k) => Math.min(...bases.map((b) => b.periods[k])));
  const wanted = Math.max(1, ...periods.map((T) => Math.ceil((TRANSIENT.contactSteps * dt) / T)));
  const substeps = options.substeps ?? Math.min(TRANSIENT.maxSubsteps, wanted);

  const shared = {
    spectra,
    interp: plan.interp,
    damping: plan.damping,
    fMin,
    fMax,
    fKeep,
    psdBand: plan.psdBand,
    duration: TRANSIENT.duration,
    dtGen,
    dt,
    steps,
    scale: factor * G_STD,
    substeps,
    alpha: options.alpha,
    responses: L,
    // enregistrement du mouvement du premier jeu : une image toutes les 2 ms environ, plus serrées pendant les chocs
    record,
    frameStride: Math.max(1, Math.round(TRANSIENT.frameStep / dt)),
    // une entrée par configuration de départ : modèle réduit et états qui en partent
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

  /** Dépouillement des jeux : enveloppe, ou moyenne à partir de sept. `results` nul : calcul en attente. */
  const finish = (results) => {
    const pending = !results;
    const list = results ?? [];
    const rule = count >= TRANSIENT.meanFrom ? 'mean' : 'max';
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
    const modal = modalSets[0].modal;
    const sum = (f) => list.reduce((s, r) => s + f(r), 0);
    const starts = groups.flatMap((g) => g.starts);
    const directions = Object.fromEntries(
      dirs.map((d) => {
        const checks = list.map((r) => r.checks[d]);
        const captured = Math.min(...bases.map((b) => b.captured[d]));
        // plus grand dépassement du spectre demandé : sur la bande utile, et sur toute la bande contrôlée
        const top = checks.reduce((a, c) => (!a || c.max > a.max ? c : a), null);
        const topAll = checks.reduce((a, c) => (!a || c.maxAll > a.maxAll ? c : a), null);
        // dépassement là où la tuyauterie répond : à partir de la moitié de sa première fréquence propre
        const from = Math.max(fKeep[d] ?? fMin, 0.5 * Math.min(...bases.map((b) => b.f1)));
        let pipeMax = 0, pipeAt = null;
        for (const c of checks) {
          if (!c.ratios) continue;
          for (let j = 0; j < c.ratios.length; j++) if (c.freqs[j] >= from * (1 - 1e-6) && c.ratios[j] > pipeMax) (pipeMax = c.ratios[j]), (pipeAt = c.freqs[j]);
        }
        return [
          d,
          {
            modes: bases[0].modes,
            captured,
            missing: Math.max(0, 1 - captured),
            zpa: spectra[d].factor * factor * zpa(spectra[d].points),
            pga: Math.max(0, ...checks.map((c) => c.pga)) * factor,
            ratioMin: Math.min(...checks.map((c) => c.min)),
            ratioMax: Math.max(...checks.map((c) => c.max)),
            ratioMean: sum((r) => r.checks[d].mean) / Math.max(1, list.length),
            ratioAt: top?.fAtMax ?? null,
            ratioMaxAll: topAll?.maxAll ?? null,
            ratioAtAll: topAll?.fAtMaxAll ?? null,
            ratioRun: Math.max(0, ...checks.map((c) => c.run)),
            // densité spectrale : plus petit rapport à la densité cible, tous jeux confondus (SRP 3.7.1, annexe B)
            // (critère : moyenne des jeux, que l'USNRC SRP 3.7.1 admet avec plusieurs jeux — option 2 ;
            // le pire signal est donné pour information)
            ...psdSummary(checks),
            psdBand: plan.psdBand[d] ?? null,
            ratioMaxPiping: pipeAt != null ? pipeMax : null,
            ratioAtPiping: pipeAt,
            pipingFrom: from,
          },
        ];
      }),
    );
    // variations extrêmes signées depuis chaque état de départ, dépouillées comme les maxima : elles
    // donnent le minimum et le maximum réels d'une grandeur totale (état statique + séisme)
    const startList = groups.flatMap((g, j) => g.starts.map((st, i) => ({ st, j, i })));
    const extremes = list.length
      ? startList.map(({ st, j, i }) => {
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
        })
      : null;
    // mouvement enregistré (premier jeu, chaque état de départ) : coordonnées de la base dans le
    // temps, vecteurs de la base et déplacements de l'état de départ, pour rejouer le séisme à l'écran
    const recorded = list[0]?.history;
    const history = recorded
      ? {
          set: 1,
          duration: TRANSIENT.duration,
          contacts: contacts.map((c) => ({ support: c.support, kind: c.kind, dir: [...c.dir] })),
          runs: recorded.map((h) => {
            const b = bases[h.base], st = groups[h.base].starts[h.start];
            const m = b.omega.length, n = sysRef.n;
            const vectors = new Float32Array(m * n);
            b.vectors.forEach((v, i) => vectors.set(v, i * n));
            return { names: st.names, frames: h.frames, stride: h.stride, data: h.data, m, vectors, u0: nonlinear?.displacements?.[st.state] ?? new Float64Array(n) };
          }),
        }
      : null;
    return {
      signed: false,
      ...unpack(comb, sysRef),
      ...(history ? { history } : {}),
      ...(extremes ? { extremes } : {}),
      info: {
        method: 'timeHistory',
        pending,
        cutoff,
        modesUsed: Math.max(...bases.map((b) => b.modes)),
        modesComputed: Math.max(...bases.map((b) => b.computed)),
        corrections: Math.max(...bases.map((b) => b.corrections)),
        bases: bases.map((b, j) => ({ states: groups[j].starts.flatMap((st) => st.names), modes: b.modes, corrections: b.corrections })),
        directions,
        accelerograms: count,
        rule,
        duration: TRANSIENT.duration,
        dt,
        steps,
        band: [fMin, fMax],
        useful: [Math.min(...dirs.map((d) => fKeep[d])), fMax],
        usefulByDir: { ...fKeep },
        // première fréquence propre (états de départ) : sous la bande des signaux, ce mode est peu excité
        f1: Math.min(...bases.map((b) => b.f1)),
        correlation: Math.max(0, ...list.map((r) => r.correlation)),
        states: starts.map((st) => st.names),
        contacts: contacts.map((c, k) => ({
          support: c.support,
          kind: c.kind,
          index: idx[k],
          period: periods[k],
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
        substeps,
        resolved: wanted <= substeps,
        refined: sum((r) => r.refined),
        fineSteps: sum((r) => r.fineSteps),
        records: sum((r) => r.records),
        unconverged: sum((r) => r.unconverged),
        iterations: sum((r) => r.iterations),
        // temps de calcul cumulé des jeux (ms) ; menés de front, l'attente réelle est moindre
        timing: { signals: sum((r) => r.ms?.signals ?? 0), integration: sum((r) => r.ms?.integration ?? 0) },
        factor,
      },
      modal,
      modalSets,
    };
  };
  return { key: `${lc.id}|${factor}`, count, shared, finish };
}

/**
 * Enregistreur d'images du mouvement : par image, l'instant, les m coordonnées de la base et
 * l'effort total des nc contacts (simple précision). Au-delà de `softFrames` images, seules les
 * images espacées d'au moins `gap` secondes sont gardées (les chocs ne sont plus détaillés).
 */
function frameRecorder(m, nc, gap) {
  const stride = 1 + m + nc;
  const BLOCK = 2048;
  const blocks = [];
  let cur = null, fill = BLOCK, frames = 0, last = -Infinity;
  return {
    add(q, total, t) {
      if (frames >= TRANSIENT.softFrames && (t - last < gap || frames >= 2 * TRANSIENT.softFrames)) return;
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
  const { spectra, dt, steps, scale, substeps, alpha, responses, bases } = shared;
  const recording = shared.record && s === 0;
  const clock = () => globalThis.performance?.now() ?? Date.now();
  const t0 = clock();
  const set = planSet(shared, s);
  const t1 = clock();
  const acc = DIRS.map((d) => (set[d] ? resample(set[d], steps, dt, scale) : null));
  const nc = bases[0].contacts.length;
  // worst : plus grande variation en valeur absolue, tous états de départ confondus ;
  // extremes : variations minimale et maximale (signées) depuis chaque état de départ
  const out = { worst: new Float64Array(responses), extremes: [], changes: new Array(nc).fill(0), maxForce: new Array(nc).fill(0), unconverged: 0, iterations: 0, fineSteps: 0, refined: 0, records: 0 };
  const CHUNK = 1024;
  if (recording) out.history = [];
  bases.forEach((base, j) => {
    const { omega, xi, gamma, contacts, data, unique, map, sign } = base;
    const m = omega.length, nr = m + nc;
    const buf = new Float64Array(CHUNK * nr);
    base.starts.forEach((d0, i) => {
      const film = recording ? frameRecorder(m, nc, 0.9 * shared.frameStride * dt) : null;
      const lo = new Float64Array(unique), hi = new Float64Array(unique);
      let fill = 0;
      const flush = () => {
        if (fill) responseExtremes(buf, fill, nr, data, unique, lo, hi);
        out.records += fill;
        fill = 0;
      };
      const run = integrate({
        omega,
        xi,
        gamma,
        acc,
        contacts: contacts.map((c, k) => ({ law: c.law, psi: c.psi, k0: c.k0, d0: d0[k], f0: contactForce(c.law, d0[k]) })),
        dt,
        steps,
        substeps,
        alpha,
        onStep(q, dP) {
          const o = fill * nr;
          buf.set(q, o);
          if (nc) buf.set(dP, o + m);
          if (++fill === CHUNK) flush();
        },
        onFrame: film?.add,
        frameStride: shared.frameStride,
      });
      flush();
      if (film) out.history.push({ base: j, start: i, ...film.close() });
      run.changes.forEach((v, c) => (out.changes[c] += v));
      run.maxForce.forEach((v, c) => (out.maxForce[c] = Math.max(out.maxForce[c], v)));
      for (const key of ['unconverged', 'iterations', 'fineSteps', 'refined']) out[key] += run[key];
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
    Object.keys(spectra).map((d) => {
      const c = set[d].check;
      return [d, { min: c.min, max: c.max, mean: c.mean, fAtMax: c.fAtMax, maxAll: c.maxAll, fAtMaxAll: c.fAtMaxAll, run: c.run, attempts: c.attempts, pga: set[d].pga, freqs: c.freqs, ratios: c.ratios, psd: c.psd ?? null }];
    }),
  );
  out.correlation = set.correlation;
  // temps passé (ms) : accélérogrammes (nul s'ils étaient en mémoire), intégration et dépouillement
  out.ms = { signals: t1 - t0, integration: clock() - t1 };
  return out;
}

/**
 * Réponse sismique temporelle d'un cas de séisme (paramètres : voir prepareTimeHistory).
 * @param collector  { pending: [], results: Map, record } : calcul en deux temps de l'application.
 *                   Les jeux déjà calculés (results, par clé) sont dépouillés ; sinon le cas est
 *                   inscrit dans pending et une réponse nulle, marquée `info.pending`, est rendue.
 * @param record     vrai : mouvement du premier jeu enregistré (`history` de la réponse)
 */
export function runTimeHistory(ctx, lc, { nonlinear = null, factor = 1, options = {}, collector = null, record = collector?.record ?? false } = {}) {
  const job = prepareTimeHistory(ctx, lc, { nonlinear, factor, options, record });
  if (collector) {
    const done = collector.results.get(job.key);
    if (done) return job.finish(done);
    collector.pending.push({ key: job.key, count: job.count, shared: job.shared });
    return job.finish(null);
  }
  return job.finish(Array.from({ length: job.count }, (_, s) => runSet(job.shared, s)));
}
