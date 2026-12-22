// Orchestration d'un calcul : maillage → système EF → cas de charge → code.
// Ce module ne dépend pas du navigateur : il est utilisé tel quel par les tests.

import { buildMesh } from './core/mesher.js';
import { FeSystem } from './fem/system.js';
import { loadTypes } from './loads/index.js';
import { codes } from './codes/index.js';
import { summarize, thicknessRows, verifiedLevels, setAsideUnverified } from './codes/common.js';
import { seismicLevels } from './loads/seismic.js';
import { localResponses, planeMoments } from './core/frames.js';
import { runNonlinearStatics } from './nonlinear.js';
import { runTimeHistory } from './transient.js';
import { seismicDiagnostics, resultDiagnostics, contactFindings } from './diagnostics.js';
import { equilibriumRows, equilibriumWarnings } from './equilibrium.js';
import { materialFitsCode, CODE_LABELS } from './core/catalog.js';
import { withAllowables, missingText } from './core/allowables.js';
import { t } from './i18n.js';

/**
 * @param options.history  { pending, results, record } : calcul temporel en deux temps (transient.js),
 *                         pour que l'application confie les jeux d'accélérogrammes à des tâches de fond
 * @param options.record   vrai : le mouvement sismique du premier jeu est enregistré (animation)
 */
export function runAnalysis(input, options = {}) {
  const t0 = Date.now();
  const code = codes.has(input.code?.id) ? codes.get(input.code.id) : null;
  // S non saisie : calculée par la règle du code
  const model = withAllowables(input, code);
  const mesh = buildMesh(model, { factors: code?.componentFactors });
  const sys = new FeSystem(mesh, { shear: model.settings.shear !== false });
  const warnings = [...mesh.warnings];
  const cases = [];
  const ctx = { model, mesh, sys };
  // solveur non linéaire (expérimental) : poids et dilatation calculés par états ;
  // solveur temporel : mêmes états statiques, et séisme intégré dans le temps (transient.js)
  const transient = model.settings.solver === 'transient';
  const nonlinear = model.settings.solver === 'nonlinear' || transient ? runNonlinearStatics(ctx) : null;
  // frottement : pris en compte par le solveur non linéaire seulement
  const rubbing = mesh.supports.filter((s) => s.mu > 0);
  if (!nonlinear && rubbing.length) {
    const list = rubbing.map((s) => t('{support}, nœud {node}', { support: s.label, node: mesh.nodes[s.node].label })).join(' ; ');
    warnings.push(t('Frottement saisi sur {n} support(s) ({list}) : ignoré par le solveur linéaire. Choisir le solveur non linéaire (onglet Projet) pour en tenir compte.', { n: rubbing.length, list }));
  }
  for (const lc of model.loadCases) {
    if (lc.enabled === false) continue;
    const type = loadTypes.get(lc.type);
    // séisme du solveur temporel : un calcul par coefficient de niveau (réponse non proportionnelle)
    const levels = lc.type === 'seismic' ? verifiedLevels(code, model, seismicLevels(lc)) : [];
    const factorOf = (lv) => (Number.isFinite(+lv.factor) && lv.factor !== '' ? +lv.factor : 1);
    const history = transient && lc.type === 'seismic' && lc.method !== 'static' ? timeHistoryRuns(ctx, lc, nonlinear, levels.map(({ lv }) => factorOf(lv)), { collector: options.history ?? null, record: options.history?.record ?? options.record ?? false }) : null;
    const run = history?.reference ?? nonlinear?.cases.get(lc.id) ?? type.run(ctx, lc);
    const caseName = t('Cas {id}', { id: lc.id }) + (lc.label ? ` (${lc.label})` : '');
    if (transient && lc.type === 'seismic' && !history) warnings.push(t('{case} : méthode statique équivalente, calculée en linéaire tous supports actifs ; le solveur temporel ne s’applique qu’à un séisme défini par ses spectres (méthode spectrale).', { case: caseName }));
    if (nonlinear?.contacts.length && lc.type === 'forces') warnings.push(t('{case} : forces nodales calculées en linéaire, hors des états du solveur non linéaire (appuis simples bilatéraux, jeux ouverts).', { case: caseName }));
    if (lc.type === 'forces' && code) warnings.push(t('{case} : forces nodales non attribuées à un chargement du code (poids, dilatation, séisme), sans effet sur les équations de {code}.', { case: caseName, code: t(code.label) }));
    // déplacements et efforts sur supports en repères locaux (déjà combinés pour le séisme)
    const r0 = run.uLocal ? run : { ...run, ...localResponses(run, mesh) };
    // moments dans le plan / hors plan des coudes et tés (codes à facteurs i séparés)
    const r = r0.elemPlane ? r0 : { ...r0, elemPlane: planeMoments(r0.elemForces, mesh) };
    if (lc.type === 'seismic') {
      // un cas par niveau de critère : même réponse, mise à l'échelle par le coefficient du niveau
      const used = new Set();
      for (const { lv, info } of levels) {
        const k = factorOf(lv);
        // repère du cas : nom du séisme s'il est donné (ex. S1-SMHV), sinon niveau (S1-B)
        const name = String(lv.name ?? '').trim();
        const suffix = name && !used.has(name) ? name : lv.level;
        used.add(suffix);
        // solveur temporel : réponse calculée pour ce coefficient, à reprendre telle quelle
        const rk = history ? history.at(k) : r;
        const scale = history ? (a) => a : (a) => a.map((v) => v * k);
        cases.push({
          ...rk,
          id: `${lc.id}-${suffix}`,
          label: `${lc.label || t(type.label)}${name ? ` ${name}` : ''} — ${code?.levels || code?.levelsFor || code?.singleLevel ? t(info.label) : t('niveau {level}', { level: lv.level })} (× ${k})`,
          levelName: name,
          type: lc.type,
          level: lv.level,
          factor: k,
          base: lc.id,
          fe: true,
          u: scale(rk.u),
          elemForces: scale(rk.elemForces),
          elemPlane: scale(rk.elemPlane),
          supportLoads: scale(rk.supportLoads),
          uLocal: scale(rk.uLocal),
          supportLoadsLocal: scale(rk.supportLoadsLocal),
        });
      }
    } else {
      cases.push({ id: lc.id, label: lc.label || type.label, type: lc.type, level: lc.level, fe: r.fe !== false, ...r });
    }
    if ((r.info?.method === 'spectral' || r.info?.method === 'timeHistory') && r.modal) {
      const last = r.modal.modes[r.modal.modes.length - 1];
      if (last && last.freq < (r.info.cutoff ?? 33) && r.modal.modes.length >= (+lc.maxModes || 60)) {
        warnings.push(t('{label} : le nombre maximal de modes ({x}) est atteint avant la fréquence de coupure ({f} Hz < {cutoff} Hz) ; augmenter le nombre de modes.', { label: lc.label, x: +lc.maxModes || 60, f: last.freq.toFixed(1), cutoff: r.info.cutoff }));
      }
    }
    if (lc.type === 'seismic') warnings.push(...seismicDiagnostics(lc, r, mesh));
  }
  // solveur non linéaire : poids recalculé dans chaque configuration de supportage de service qui
  // diffère de l'état froid (contacts figés, effets thermiques exclus)
  const configCases = [];
  for (const cf of nonlinear?.configurations ?? []) {
    const run = { signed: true, u: cf.u, elemForces: cf.elemForces, supportLoads: cf.supportLoads, info: { nonlinear: true, configuration: cf.states } };
    const r = { ...run, ...localResponses(run, mesh) };
    const c = { id: cf.id, label: t('Poids propre — configuration de service {list}', { list: cf.states.join(', ') }), type: 'sustained', fe: true, weight: cf.weight, ...r, elemPlane: planeMoments(r.elemForces, mesh) };
    cases.push(c);
    configCases.push(c);
  }
  if (nonlinear?.warnings.length) warnings.push(...nonlinear.warnings);
  // état des contacts (appuis simples, jeux, courses) d'après le calcul linéaire
  const contacts = contactFindings({ mesh, cases, nonlinear: nonlinear ? { contacts: nonlinear.contacts, states: nonlinear.states } : null });
  warnings.push(...resultDiagnostics({ mesh, cases, contacts }));
  // équilibre des charges appliquées et des réactions, cas statiques
  const equilibrium = equilibriumRows({ model, mesh, cases });
  warnings.push(...equilibriumWarnings(equilibrium));
  const modal = cases.find((c) => c.modal)?.modal ?? null;
  // solveur temporel : un jeu de modes par état de départ du séisme
  const modalSets = cases.find((c) => c.modalSets)?.modalSets ?? null;
  let check = code ? code.check({ model, mesh, cases }) : null;
  if (check?.warnings?.length) warnings.push(...check.warnings);
  // les équations où le poids intervient sont vérifiées aussi dans chaque configuration de service
  if (check && configCases.length) {
    const rows = [...check.rows, ...configCases.flatMap((cf) => configurationRows(code, { model, mesh, cases }, check.rows, cf))];
    check = { ...check, rows, summary: summarize(rows) };
  }
  // code dont l'implémentation n'a pas pu être contrôlée sur le texte : rappel à chaque calcul
  if (code?.caveat) warnings.push(`${code.short ?? code.label} : ${code.caveat}`);
  // matériau du catalogue établi pour un autre code : la colonne S n'est pas la même grandeur
  if (code) {
    for (const mat of new Set(mesh.elements.map((e) => e.mat))) {
      if (mat.sFrom) warnings.push(t('Matériau {id} : valeurs S reprises de la fiche {from}, pas établies pour {label} — à vérifier.', { id: mat.id, from: CODE_LABELS[mat.sFrom] ?? mat.sFrom, label: code.short ?? code.label }));
      if (mat.sRule?.rows.some((r) => r.S != null)) check?.notes.push(t('Matériau {id} : S non saisie, calculée — {formula} ({ref}).', { id: mat.id, formula: mat.sRule.formula, ref: t(mat.sRule.ref) }));
      if (materialFitsCode(mat, code.id) === false) {
        warnings.push(t('Matériau {id} : valeurs S établies pour {list} ({source}), pas pour {label} — contrainte admissible à vérifier.', { id: mat.id, list: mat.origin.codes.map((c) => CODE_LABELS[c] ?? c).join(', '), source: mat.origin.source, label: code.short ?? code.label }));
      }
    }
  }
  // épaisseur minimale (pression seule) : option du projet, formule fournie par le code
  if (check && model.settings.checkThickness === true) {
    if (code.thickness) {
      const rows = [...thicknessRows(code, { model, mesh }), ...check.rows];
      check = { ...check, rows, summary: summarize(rows) };
    } else {
      warnings.push(t('Le code « {label} » ne fournit pas de formule d’épaisseur minimale : vérification non faite.', { label: code.label }));
    }
  }
  // éléments sans contrainte admissible : non vérifiés, et signalés
  if (check) check = setAsideUnverified(check, mesh);
  for (const { mat, labels, T } of check?.unverified?.materials ?? []) {
    const why = missingText(mat.sRule) || t('température {T} °C au-delà des valeurs calculées', { T });
    warnings.push(t('Matériau {id} : pas de contrainte admissible S pour {label}, {n} élément(s) non vérifié(s) ({why}).', { id: mat.id, label: code.short ?? code.label, n: labels.length, why }));
  }
  const configurations = (nonlinear?.configurations ?? []).map(({ id, weight, states, thermal, changes }) => ({ id, weight, states, thermal, changes }));
  return { mesh, sys, dynSys: ctx.dynSys ?? sys, contacts, nonlinear: nonlinear ? { contacts: nonlinear.contacts, states: nonlinear.states, configurations } : null, cases, equilibrium, modal, modalSets, check, code, warnings, elapsed: Date.now() - t0 };
}

/**
 * Réponses sismiques temporelles d'un cas, une par coefficient de niveau. Avec des supports à
 * contact, la réponse n'est pas proportionnelle au séisme : chaque coefficient est calculé ; sans
 * contact, un seul calcul est mis à l'échelle. `reference` : calcul du plus grand coefficient.
 */
function timeHistoryRuns(ctx, lc, nonlinear, factors, { collector = null, record = false } = {}) {
  const list = [...new Set(factors.filter((k) => k > 0))].sort((a, b) => b - a);
  if (!list.length) list.push(1);
  const runs = new Map();
  const reference = runTimeHistory(ctx, lc, { nonlinear, factor: list[0], collector, record });
  runs.set(list[0], reference);
  const scaled = (k) => {
    const c = k / list[0];
    const scale = (a) => a.map((v) => v * c);
    // mouvement enregistré : le même, à rejouer multiplié par le rapport des coefficients
    const history = reference.history ? { history: { ...reference.history, gain: c } } : {};
    const all = (e) => Object.fromEntries(Object.entries(e).map(([key, a]) => [key, scale(a)]));
    const extremes = reference.extremes ? { extremes: reference.extremes.map((e) => ({ names: e.names, lo: all(e.lo), hi: all(e.hi) })) } : {};
    return { ...reference, ...history, ...extremes, u: scale(reference.u), elemForces: scale(reference.elemForces), elemPlane: scale(reference.elemPlane), supportLoads: scale(reference.supportLoads), uLocal: scale(reference.uLocal), supportLoadsLocal: scale(reference.supportLoadsLocal) };
  };
  const at = (k) => {
    if (!runs.has(k)) runs.set(k, reference.info.contacts.length && k > 0 ? runTimeHistory(ctx, lc, { nonlinear, factor: k, collector, record }) : scaled(k));
    return runs.get(k);
  };
  return { reference, at };
}

/**
 * Lignes de vérification propres à une configuration de service : les équations du code sont
 * rejouées avec le poids de cette configuration à la place du cas de poids, et seules les lignes
 * qui en dépendent (contrainte ou admissible différents du calcul de base) sont gardées.
 */
function configurationRows(code, { model, mesh, cases }, baseRows, cf) {
  const others = cases.filter((c) => c.type !== 'weight' && c.type !== 'sustained');
  const alt = code.check({ model, mesh, cases: [{ ...cf, type: 'weight' }, ...others] });
  const key = (r, name) => `${r.eq}|${r.ie}|${r.end}|${name}`;
  const base = new Map(baseRows.map((r) => [key(r, r.case), r]));
  const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b), 1e-9);
  return alt.rows
    .filter((r) => {
      const b = base.get(key(r, String(r.case).replace(cf.id, cf.weight)));
      return !b || !same(r.stress, b.stress) || !same(r.allow, b.allow);
    })
    .map((r) => ({ ...r, configuration: cf.id }));
}

/** Combinaison algébrique de cas signés (ex. état de service W + T1). */
export function combineSigned(cases, ids, label) {
  const list = ids.map((id) => cases.find((c) => c.id === id)).filter((c) => c && c.signed && c.fe);
  if (!list.length) return null;
  const add = (key) => {
    const out = new Float64Array(list[0][key].length);
    for (const c of list) for (let i = 0; i < out.length; i++) out[i] += c[key][i];
    return out;
  };
  return { id: list.map((c) => c.id).join('+'), label, type: 'combination', signed: true, fe: true, u: add('u'), elemForces: add('elemForces'), supportLoads: add('supportLoads'), uLocal: add('uLocal'), supportLoadsLocal: add('supportLoadsLocal') };
}
