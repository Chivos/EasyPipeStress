// Contrôles de validité des résultats : avertissements sur les situations où les
// hypothèses du calcul (linéaire, spectral) ne sont plus respectées ou conduisent
// à un résultat à interpréter avec prudence. Aucun résultat n'est modifié.

import { spectrumAt, zpa } from './fem/spectral.js';
import { spectrumFor } from './loads/seismic.js';
import { MATCH, SRP, averageCheck } from './fem/motion-checks.js';
import { PSD } from './fem/psd.js';
import { lowCountWarning, TRANSIENT } from './transient.js';
import { t } from './i18n.js';

const DIRS = ['X', 'Y', 'Z'];
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

/** Contrôles propres à un cas sismique spectral ou temporel (lc : données du cas, r : résultat). */
/**
 * Spectre que les accélérogrammes ne peuvent pas suivre, signalé dès la saisie (solveur temporel) :
 * d'après les jeux préparés en fond, dépassement de plus de 30 % (MATCH.maxRatio) sur la bande utile
 * du spectre — spectre moyen des jeux à partir de 4 jeux (SRP 3.7.1, option 2), pire signal sinon.
 * Ne dépend que du séisme : au calcul, le dépassement est jugé de nouveau sur la bande où la
 * tuyauterie répond (seismicDiagnostics).
 * @param sets contrôles des jeux préparés (pool.preparedFits)
 * @returns [{ dir, max, fAtMax, suite }] par direction en dépassement
 */
export function spectrumFitFindings(sets) {
  const suite = sets.length >= 4;
  const out = [];
  for (const d of ['X', 'Y', 'Z']) {
    const checks = sets.map((s) => s[d]).filter(Boolean);
    if (!checks.length) continue;
    const worst = suite ? averageCheck(checks, checks[0].fKeep ?? 0) : checks.reduce((a, c) => (c.max > a.max ? c : a));
    if (worst && worst.max > MATCH.maxRatio + 0.005) out.push({ dir: d, max: worst.max, fAtMax: worst.fAtMax, suite });
  }
  return out;
}

/** Texte de l'avertissement de spectrumFitFindings pour un cas sismique. */
export function spectrumFitWarning(name, findings) {
  if (!findings.length) return null;
  const list = findings.map((x) => t('{dir} : ×{value} vers {value2} Hz', { dir: x.dir, value: round(x.max, 2), value2: round(x.fAtMax, x.fAtMax < 10 ? 1 : 0) })).join(' ; ');
  return (
    t(findings[0].suite ? '{name} : ce spectre ne peut pas être suivi d’aussi près par des accélérogrammes : le spectre moyen des jeux préparés le dépasse de plus de {value} % ({list}), ' : '{name} : ce spectre ne peut pas être suivi d’aussi près par des accélérogrammes : le spectre des accélérogrammes préparés le dépasse de plus de {value} % ({list}), ', { name, value: Math.round(100 * (MATCH.maxRatio - 1)), list }) +
    t('limite de l’USNRC SRP 3.7.1. Le calcul temporel sera majoré à ces fréquences. Causes habituelles : pic étroit très au-dessus de l’accélération à période nulle, front raide, amortissement faible. ') +
    t('Pour un spectre de plancher, préférer l’import de l’accélération de plancher (champ « Accélérogrammes »).')
  );
}

export function seismicDiagnostics(lc, r, mesh) {
  const out = [];
  const history = r.info?.method === 'timeHistory';
  if ((r.info?.method !== 'spectral' && !history) || !r.modal) return out;
  const name = lc.label || lc.id;
  const cutoff = r.info.cutoff;
  const { modal } = r;
  if (history) {
    // calcul temporel : pas sans état de contact cohérent, chocs trop brefs pour le pas le plus fin
    const { unconverged, resolved, contacts, dt, substeps, energy } = r.info;
    if (unconverged > 0) out.push(t('{name} : {unconverged} pas de temps sans état de contact cohérent (contacts qui s’ouvrent et se ferment dans le même pas) ; efforts de choc à interpréter avec prudence.', { name, unconverged }));
    if (!resolved) {
      const shortest = Math.min(...contacts.map((c) => c.period));
      out.push(t('{name} : raideur de contact trop grande pour le pas de temps le plus fin (période de contact {value} µs, pas {value2} µs) ; les efforts de choc sont approchés. Donner aux supports concernés leur raideur réelle.', { name, value: round(1e6 * shortest, 0), value2: round((1e6 * dt) / substeps, 0) }));
    }
    if (energy > TRANSIENT.energyDefect) out.push(t('{name} : l’intégration des chocs a créé ou perdu {e} % de l’énergie maximale de la réponse (visé : {max} % au plus) ; efforts de choc à interpréter avec prudence.', { name, e: round(100 * energy, 1), max: round(100 * TRANSIENT.energyDefect, 1) }));
    // plage de vérification de l'EN 1998-1 § 3.2.3.1.2 (périodes de 0,2·T₁ à 2·T₁) : elle descend à la
    // moitié de la première fréquence propre. Les accélérogrammes ne dépendent que du séisme et n'ont
    // pas de contenu sous la plus basse fréquence des spectres : ce bas de plage doit être couvert.
    if (r.info.f1 > 0 && r.info.band && 0.5 * r.info.f1 < 0.95 * r.info.band[0]) {
      const below = r.info.f1 < 0.95 * r.info.band[0];
      out.push(
        `${name} : ` +
          (below
            ? t('la première fréquence propre ({f1} Hz) est sous la plus basse fréquence des spectres ({fmin} Hz).', { f1: round(r.info.f1, 2), fmin: round(r.info.band[0], 2) })
            : t('la moitié de la première fréquence propre ({f} Hz, soit deux fois la première période) est sous la plus basse fréquence des spectres ({fmin} Hz).', { f: round(0.5 * r.info.f1, 2), fmin: round(r.info.band[0], 2) })) +
          ' ' +
          (below
            ? t('Les accélérogrammes n’ont pas de contenu en dessous : la réponse de ce mode est sous-estimée. Prolonger les spectres vers les basses fréquences.')
            : t('Les accélérogrammes n’ont pas de contenu en dessous : la plage de vérification de l’EN 1998-1 (de 0,2·T₁ à 2·T₁) n’est pas couverte. Prolonger les spectres vers les basses fréquences.')),
      );
    }
    // nombre de jeux en dessous du minimum recommandé
    const few = lowCountWarning(r.info.accelerograms, r.info.contacts?.length ?? 0);
    if (few) out.push(`${name} : ${few}`);
    // densité spectrale de puissance des signaux sous 70 % de la densité cible (SRP 3.7.1, annexe B)
    // (critère porté par la moyenne des jeux, comme le SRP 3.7.1 l'admet avec plusieurs jeux)
    const thin = Object.entries(r.info.directions ?? {})
      .filter(([, v]) => v.psdMean != null && v.psdMean < PSD.ratio)
      .map(([d, v]) => t('{d} : {value} % vers {value2} Hz', { d, value: round(100 * v.psdMean, 0), value2: round(v.psdMeanAt, v.psdMeanAt < 10 ? 1 : 0) }));
    if (thin.length) {
      const n = Math.max(...Object.values(r.info.directions).map((v) => v.psdSets ?? 0));
      out.push(
        t('{name} : la densité spectrale de puissance des accélérogrammes, moyenne des {n} jeux, descend sous {value} % de la densité cible ({list}), critère de l’USNRC SRP 3.7.1 (annexe B). ', { name, n, value: Math.round(100 * PSD.ratio), list: thin.join(' ; ') }) +
          t('Les signaux manquent d’énergie dans cette bande, bien que leur spectre de réponse soit conforme : la réponse des modes voisins peut être sous-estimée.'),
      );
    }
    // critères de l'USNRC SRP 3.7.1 (c) : pas plus de 10 % sous le spectre demandé, pas plus de 9
    // fréquences de suite sous lui. Avec quatre jeux ou plus (option 2), sur le spectre moyen des jeux.
    // (Les signaux générés les tiennent par construction ; utile surtout pour les signaux importés.)
    const dirs = Object.entries(r.info.directions ?? {});
    const suite = r.info.accelerograms >= 4;
    const low = dirs
      .filter(([, v]) => v.checked !== false)
      .map(([d, v]) => [d, suite && v.average ? v.average : { min: v.ratioMin, run: v.ratioRun }])
      .filter(([, c]) => c.min < MATCH.minRatio - 0.005 || c.run > MATCH.window - 1)
      .map(([d, c]) => t('{d} : minimum {value}, {run} fréquence(s) de suite sous le spectre', { d, value: round(c.min, 2), run: c.run }));
    if (low.length) {
      out.push(
        t(suite ? '{name} : le spectre moyen des jeux d’accélérogrammes passe sous le spectre demandé au-delà des tolérances de l’USNRC SRP 3.7.1 (10 % au plus, {window} fréquences de suite au plus ; {list}). ' : '{name} : le spectre d’au moins un accélérogramme passe sous le spectre demandé au-delà des tolérances de l’USNRC SRP 3.7.1 (10 % au plus, {window} fréquences de suite au plus ; {list}). ', { name, window: MATCH.window - 1, list: low.join(' ; ') }) +
          t('La réponse des modes de ces fréquences peut être sous-estimée.'),
      );
    }
    const unchecked = dirs.filter(([, v]) => v.checked === false).map(([d]) => d);
    if (unchecked.length) out.push(t('{name} : accélérogrammes non contrôlés en {list} (pas de spectre dans cette direction).', { name, list: unchecked.join(', ') }));
    // phase forte (5 à 75 % de l'intensité d'Arias) : 6 s au moins ; durée totale 20 s au moins ;
    // fréquence de Nyquist 50 Hz au moins (SRP 3.7.1)
    const short = dirs.filter(([, v]) => v.strongMin != null && v.strongMin < SRP.minStrong - 0.05).map(([d, v]) => `${d} : ${round(v.strongMin, 1)} s`);
    if (short.length) out.push(t('{name} : phase forte des accélérogrammes (5 à 75 % de l’intensité d’Arias) plus courte que les {minStrong} s de l’USNRC SRP 3.7.1 ({list}).', { name, minStrong: SRP.minStrong, list: short.join(' ; ') }));
    const brief = dirs.filter(([, v]) => v.totalMin != null && v.totalMin < SRP.minDuration - 0.05).map(([d, v]) => `${d} : ${round(v.totalMin, 1)} s`);
    if (brief.length) out.push(t('{name} : durée totale des accélérogrammes inférieure aux {minDuration} s de l’USNRC SRP 3.7.1 ({list}).', { name, minDuration: SRP.minDuration, list: brief.join(' ; ') }));
    const coarse = dirs.filter(([, v]) => v.nyquistMin != null && v.nyquistMin < SRP.minNyquist - 0.05).map(([d, v]) => `${d} : ${round(v.nyquistMin, 0)} Hz`);
    if (coarse.length) out.push(t('{name} : pas de temps des accélérogrammes trop grand (fréquence de Nyquist sous {minNyquist} Hz, USNRC SRP 3.7.1 ; {list}).', { name, minNyquist: SRP.minNyquist, list: coarse.join(' ; ') }));
    if (r.info.source === 'imported' && r.info.correlation > MATCH.maxCorrelation + 0.005) {
      out.push(t('{name} : corrélation entre composantes des accélérogrammes importés de {value}, au-delà de {maxCorrelation} (composantes à considérer comme dépendantes).', { name, value: round(r.info.correlation, 2), maxCorrelation: MATCH.maxCorrelation }));
    }
    // spectre des signaux nettement au-dessus du spectre demandé dans la bande utile : résultats majorés
    // jugé à partir de la moitié de la première fréquence propre (en dessous, sans effet sur la tuyauterie) ;
    // les signaux ne dépendent pas de la tuyauterie : ce tri se fait ici
    // avec quatre jeux ou plus (SRP 3.7.1, option 2) : dépassement du spectre moyen des jeux
    const peak = (v) => (suite && v.average?.fAtMax != null ? [v.average.max, v.average.fAtMax] : v.ratioMaxPiping != null ? [v.ratioMaxPiping, v.ratioAtPiping] : [v.ratioMax, v.ratioAt]);
    const high = Object.entries(r.info.directions ?? {})
      .filter(([, v]) => v.checked !== false && peak(v)[0] > MATCH.maxRatio + 0.005)
      .map(([d, v]) => t('{d} : × {value} vers {value2} Hz', { d, value: round(peak(v)[0], 2), value2: round(peak(v)[1], peak(v)[1] < 10 ? 1 : 0) }));
    if (high.length) {
      out.push(
        t(suite ? '{name} : le spectre moyen des jeux d’accélérogrammes dépasse le spectre demandé de plus de {value} % ({list}). ' : '{name} : le spectre des accélérogrammes dépasse le spectre demandé de plus de {value} % ({list}). ', { name, value: Math.round(100 * (MATCH.maxRatio - 1)), list: high.join(' ; ') }) +
          t('Le spectre demandé ne peut pas être suivi de plus près à ces fréquences (accélération maximale du signal, front raide du spectre ou amortissement faible) ; les résultats des modes voisins sont majorés d’autant.'),
      );
    }
  }
  // 1. modes omis sous la coupure (contrôle de Sturm non corrigé)
  if (modal.sturm?.missing > 0 && !modal.sturm.corrected) {
    out.push(t('{name} : le contrôle de Sturm compte {expected} modes sous {cutoff} Hz, {found} ont été calculés ; résultat sismique non fiable (réduire la taille du modèle ou la fréquence de coupure).', { name, expected: modal.sturm.expected, cutoff, found: modal.sturm.found }));
  }
  // 2. coupure placée dans la zone amplifiée du spectre : la masse manquante, prise
  //    à l'accélération à période nulle, sous-estime la réponse des modes non retenus
  const vertical = DIRS[mesh.up.indexOf(1)];
  const amplified = [];
  for (const d of DIRS) {
    const sp = spectrumFor(lc, d, vertical);
    if (!sp?.points?.length || !+sp.factor) continue;
    const a0 = zpa(sp.points);
    const ac = spectrumAt(sp.points, cutoff, lc.interp);
    if (a0 > 0 && ac > 1.05 * a0) amplified.push(t('{d} : {value} g à {cutoff} Hz pour {value2} g à période nulle', { d, value: round(ac, 3), cutoff, value2: round(a0, 3) }));
  }
  if (amplified.length) {
    out.push(
      t('{name} : la fréquence de coupure ({cutoff} Hz) est dans la zone amplifiée du spectre ({list}). ', { name, cutoff, list: [...new Set(amplified)].join(' ; ') }) +
        (history ? t('Les modes non retenus ne sont représentés que par leur réponse statique : leur réponse est sous-estimée. ') : lc.missingMass !== false ? t('La masse manquante est calculée à l’accélération à période nulle : réponse des modes non retenus sous-estimée. ') : '') +
        t('Porter la coupure à la fréquence où le spectre rejoint l’accélération à période nulle.'),
    );
  }
  // 3. combinaison quadratique simple (SRSS) avec des modes de fréquences voisines
  const used = modal.modes.filter((m) => m.freq <= cutoff);
  if (lc.modal === 'SRSS' && !history) {
    const close = [];
    for (let k = 1; k < used.length; k++) if (used[k].freq <= 1.1 * used[k - 1].freq) close.push(t('{f1} et {f2} Hz', { f1: round(used[k - 1].freq, 2), f2: round(used[k].freq, 2) }));
    if (close.length) out.push(t('{name} : combinaison SRSS avec des modes de fréquences voisines (écart ≤ 10 % : {list}{more}) ; la combinaison CQC est recommandée dans ce cas.', { name, list: close.slice(0, 3).join(' ; '), more: close.length > 3 ? '…' : '' }));
  }
  // 4. maillage trop lâche pour les modes jusqu'à la coupure : moins de deux
  //    éléments par demi-onde de flexion, λ/2 = √(π/(2f))·(EI/m)^¼
  const coarse = [];
  for (const e of mesh.elements) {
    if (e.kind !== 'pipe' || e.rigid) continue;
    const mpl = e.mpl.metal + e.mpl.fluid + e.mpl.insul;
    if (!(mpl > 0)) continue;
    const half = Math.sqrt(Math.PI / (2 * cutoff)) * ((e.E * e.sec.I) / mpl) ** 0.25;
    if (e.L > half / 2) coarse.push({ e, half });
  }
  if (coarse.length) {
    const worst = coarse.reduce((a, b) => (b.e.L / b.half > a.e.L / a.half ? b : a));
    out.push(
      t('{name} : {n} élément(s) trop long(s) pour représenter les modes jusqu’à {cutoff} Hz (par ex. {label} : {value} mm pour une demi-onde de flexion de {value2} mm) ; ', { name, n: coarse.length, cutoff, label: worst.e.label, value: round(worst.e.L, 0), value2: round(worst.half, 0) }) +
        t('fréquences des modes élevés sous-estimées. Réduire la longueur maximale d’élément (onglet Projet).'),
    );
  }
  return out;
}

/**
 * État des contacts des supports dans les états statiques (poids, poids +
 * dilatation) et sous séisme, d'après le calcul linéaire :
 *  - 'liftoff'  appui simple dont l'effort est dirigé vers le haut ;
 *  - 'seismicLiftoff' appui simple dont l'effort sismique dépasse la charge portée ;
 *  - 'gap'      jeu rattrapé (la direction, libre dans le calcul statique, devrait porter) ;
 *  - 'oneWay'   butée à un seul sens, au contact, sollicitée dans le sens où elle est libre ;
 *  - 'travel' / 'seismicTravel' course d'un support à ressort dépassée (butée atteinte).
 * Chaque constat : { type, support, state, value, limit }. Ces constats alimentent
 * les avertissements ; ils désignent aussi les contacts qu'un calcul non linéaire
 * aurait à modifier (appui à retirer, jeu ou butée à activer).
 */
export function contactFindings({ mesh, cases, nonlinear = null }) {
  const W = cases.filter((c) => c.type === 'weight' && c.fe !== false);
  const T = cases.filter((c) => c.type === 'thermal');
  // séisme calculé dans le temps : les contacts y ont leur loi réelle, rien à contrôler après coup
  const S = cases.filter((c) => c.type === 'seismic' && c.info?.method !== 'timeHistory');
  const wName = W.map((c) => c.id).join('+');
  // états statiques : poids seul, puis poids + chaque cas de dilatation
  const states = [{ name: wName || '—', list: W }, ...T.map((t) => ({ name: `${wName}${wName ? '+' : ''}${t.id}`, list: [...W, t] }))];
  const sum = (list, f) => list.reduce((a, c) => a + f(c), 0);
  const along = (v, o, d) => v[o] * d[0] + v[o + 1] * d[1] + v[o + 2] * d[2];
  const up = mesh.up;
  const out = [];
  mesh.supports.forEach((sup, k) => {
    const springs = mesh.springs.filter((sp) => sp.support === k && !sp.rot);
    // solveur non linéaire : appui décollé dans un état calculé, compté actif (bilatéral) sous séisme
    const liftedIn = nonlinear ? nonlinear.states.filter((st) => st.contacts.some((cs, i) => cs.status === 'lifted' && nonlinear.contacts[i].support === k)) : [];
    if (liftedIn.length) {
      if (S.length) out.push({ type: 'seismicRestLifted', support: k, state: liftedIn.map((st) => st.name).join(', '), value: 0, limit: 0 });
    } else if (springs.some((sp) => sp.bearing)) {
      // appui simple : effort de la tuyauterie sur l'appui (positif vers le haut = soulèvement)
      const loads = states.map((st) => ({ st, f: sum(st.list, (c) => along(c.supportLoads, k * 6, up)) }));
      const worst = loads.reduce((a, b) => (b.f > a.f ? b : a));
      if (worst.f > 1) out.push({ type: 'liftoff', support: k, state: worst.st.name, value: worst.f, limit: 0 });
      else {
        // charge portée la plus faible, comparée à l'effort vertical sismique (enveloppe)
        const bearing = -worst.f;
        for (const sc of S) {
          const sv = Math.abs(along(sc.supportLoads, k * 6, up));
          if (sv > bearing + 1) out.push({ type: 'seismicLiftoff', support: k, state: `${worst.st.name}±${sc.id}`, value: sv, limit: bearing });
        }
      }
    }
    // jeux : déplacement libre suivant la direction, comparé au jeu du côté où il se fait
    // (solveur non linéaire : le jeu rattrapé est déjà porté par le support)
    for (const sp of springs) {
      if (!sp.gapped || nonlinear) continue;
      if (sp.oneWay) {
        // butée au contact d'un côté, prise dans les deux sens : effort de la tuyauterie sur la butée,
        // suivant sa direction ; elle ne tient que si la tuyauterie pousse du côté du contact
        const loads = states.map((st) => ({ st, f: sum(st.list, (c) => along(c.supportLoads, k * 6, sp.dir)) }));
        const worst = loads.reduce((a, b) => (b.f * sp.oneWay < a.f * sp.oneWay ? b : a));
        if (worst.f * sp.oneWay < -1) out.push({ type: 'oneWay', support: k, state: worst.st.name, value: Math.abs(worst.f), limit: 0, dir: sp.dir, side: -sp.oneWay });
        continue;
      }
      // dépassement le plus grand, d'un côté ou de l'autre
      const moves = states.map((st) => {
        const d = sum(st.list, (c) => along(c.u, sup.node * 6, sp.dir));
        const limit = d >= 0 ? sp.gapPlus : sp.gapMinus;
        return { st, d, limit, over: Math.abs(d) - limit };
      });
      const worst = moves.reduce((a, b) => (b.over > a.over ? b : a));
      if (worst.over > 1e-6) out.push({ type: 'gap', support: k, state: worst.st.name, value: Math.abs(worst.d), limit: worst.limit, dir: sp.dir, side: worst.d >= 0 ? 1 : -1, sided: sp.gapMinus !== sp.gapPlus });
    }
    // supports à ressort : course depuis la position de réglage
    if (sup.travelUp != null || sup.travelDown != null) {
      const over = (uz) => (sup.travelUp != null && uz > sup.travelUp + 1e-6 ? ['haute', uz, sup.travelUp] : sup.travelDown != null && -uz > sup.travelDown + 1e-6 ? ['basse', -uz, sup.travelDown] : null);
      const moves = states.map((st) => ({ st, uz: sum(st.list, (c) => along(c.u, sup.node * 6, up)) }));
      // solveur non linéaire : la butée est active, le déplacement s'y arrête
      const hit = nonlinear ? null : moves.map((m) => ({ ...m, o: over(m.uz) })).filter((m) => m.o).sort((a, b) => b.o[1] - b.o[2] - (a.o[1] - a.o[2]))[0];
      if (hit) out.push({ type: 'travel', support: k, state: hit.st.name, value: hit.o[1], limit: hit.o[2], side: hit.o[0] });
      else {
        for (const sc of S) {
          const su = Math.abs(along(sc.u, sup.node * 6, up));
          const o = moves.map((m) => over(m.uz + su) ?? over(m.uz - su)).filter(Boolean)[0];
          if (o) {
            out.push({ type: 'seismicTravel', support: k, state: `${states[states.length - 1].name}±${sc.id}`, value: o[1], limit: o[2], side: o[0] });
            break;
          }
        }
      }
    }
  });
  // solveur non linéaire : le séisme compte actifs des supports qui ne le sont pas en service
  if (nonlinear && S.length) {
    nonlinear.contacts.forEach((c, i) => {
      if (c.kind !== 'gap') return;
      const open = nonlinear.states.filter((st) => st.contacts[i].status === 'open');
      // jeu annoncé : le plus petit des deux côtés qui ont une butée
      const limit = Math.min(c.d2, -c.d1);
      if (open.length) out.push({ type: 'seismicGapOpen', support: c.support, state: open.map((st) => st.name).join(', '), value: Math.max(...open.map((st) => Math.abs(st.contacts[i].d))), limit, dir: c.dir, sides: c.d2 === -c.d1 ? null : [-c.d1, c.d2] });
    });
  }
  return out;
}

/** Contrôles sur l'ensemble des cas calculés. */
export function resultDiagnostics({ mesh, cases, contacts = contactFindings({ mesh, cases }) }) {
  const out = [];
  const W = cases.filter((c) => c.type === 'weight' && c.fe !== false);
  // 1. plusieurs cas de poids : cumulés dans M_A (éq. 6, 8, 10)
  if (W.length > 1) out.push(t('{n} cas de poids propre actifs ({list}) : leurs moments sont cumulés dans M_A (éq. 6, 8 et 10). N’activer qu’un seul cas de poids par calcul.', { n: W.length, list: W.map((c) => c.id).join(', ') }));
  // 2. contacts : le calcul est linéaire, les supports à contact sont contrôlés après coup
  const name = (c) => t('{support} (nœud {node})', { support: mesh.supports[c.support].label, node: mesh.nodes[mesh.supports[c.support].node].label });
  const of = (type) => contacts.filter((c) => c.type === type);
  const lifted = of('liftoff').map((c) => t('{name} : {value} N vers le haut sous {state}', { name: name(c), value: round(c.value, 0), state: c.state }));
  if (lifted.length) {
    out.push(
      t('Appui(s) soulevé(s) — {list}. Le calcul est linéaire : l’appui retient la tuyauterie vers le haut alors qu’un appui simple décollerait. ', { list: lifted.join(' ; ') }) +
        t('Résultats à confirmer en supprimant cet appui dans les cas concernés, ou en le remplaçant par un support adapté (bilatéral, variable).'),
    );
  }
  const seismicLift = of('seismicLiftoff').map((c) => t('{name} : effort sismique vertical {value} N pour {limit} N portés ({state})', { name: name(c), value: round(c.value, 0), limit: round(c.limit, 0), state: c.state }));
  if (seismicLift.length) out.push(t('Appui(s) simple(s) qui décollerai(en)t sous séisme — {list}. Le calcul sismique les prend bilatéraux.', { list: seismicLift.join(' ; ') }));
  const axis = (d) => ['X', 'Y', 'Z'].find((_, i) => Math.abs(Math.abs(d[i]) - 1) < 1e-6) ?? `(${d.map((x) => round(x, 2)).join(' ; ')})`;
  const sideName = (c) => `${c.side > 0 ? '+' : '−'}${axis(c.dir)}`;
  const gaps = of('gap').map((c) =>
    c.sided
      ? t('{support}, direction {axis} : déplacement {d} mm pour un jeu de {gap} mm côté {side} sous {state}', { support: name(c), axis: axis(c.dir), d: round(c.value, 2), gap: round(c.limit, 2), side: sideName(c), state: c.state })
      : t('{support}, direction {axis} : déplacement {d} mm pour un jeu de {gap} mm sous {state}', { support: name(c), axis: axis(c.dir), d: round(c.value, 2), gap: round(c.limit, 2), state: c.state }),
  );
  if (gaps.length) {
    out.push(
      t('Jeu(x) rattrapé(s) — {list}. Le calcul statique laisse cette direction libre : le support devrait porter, efforts et contraintes sont à confirmer en supprimant le jeu de ce support.', { list: gaps.join(' ; ') }),
    );
  }
  const oneWay = of('oneWay').map((c) => t('{name}, direction {axis} : {value} N vers {side} sous {state}', { name: name(c), axis: axis(c.dir), value: round(c.value, 0), side: sideName(c), state: c.state }));
  if (oneWay.length) {
    out.push(
      t('Butée(s) à un seul sens sollicitée(s) en sens inverse — {list}. Le calcul est linéaire : la butée retient la tuyauterie du côté où elle est libre. ', { list: oneWay.join(' ; ') }) +
        t('Résultats à confirmer avec le solveur non linéaire, ou en supprimant cette butée dans les cas concernés.'),
    );
  }
  const travel = of('travel').map((c) => t('{name} : butée {side}, déplacement {value} mm pour une course de {limit} mm sous {state}', { name: name(c), side: c.side, value: round(c.value, 2), limit: round(c.limit, 2), state: c.state }));
  if (travel.length) out.push(t('Course de support à ressort dépassée — {list}. Le calcul ne bloque pas le support sur sa butée : choisir un support de course suffisante ou revoir son réglage.', { list: travel.join(' ; ') }));
  const restLifted = of('seismicRestLifted').map((c) => t('{name} : décollé sous {state}', { name: name(c), state: c.state }));
  if (restLifted.length) out.push(t('Appui(s) décollé(s) en service, compté(s) actif(s) sous séisme — {list}. L’analyse sismique est linéaire : elle prend l’appui bilatéral.', { list: restLifted.join(' ; ') }));
  const gapSize = (c) => (c.sides ? `${c.sides.map((g, i) => (Number.isFinite(g) ? `${i ? '+' : '−'}${round(g, 2)}` : `${i ? '+' : '−'} ${t('libre')}`)).join(' / ')} mm` : `${round(c.limit, 2)} mm`);
  const gapOpen = of('seismicGapOpen').map((c) => t('{name}, direction {axis} : jeu de {gap} ouvert sous {state}', { name: name(c), axis: axis(c.dir), gap: gapSize(c), state: c.state }));
  if (gapOpen.length) out.push(t('Jeu(x) ouvert(s) en service, support(s) compté(s) actif(s) sous séisme — {list}. L’analyse sismique est linéaire : elle ignore le jeu.', { list: gapOpen.join(' ; ') }));
  const seismicTravel = of('seismicTravel').map((c) => t('{name} : butée {side}, {value} mm pour une course de {limit} mm ({state})', { name: name(c), side: c.side, value: round(c.value, 2), limit: round(c.limit, 2), state: c.state }));
  if (seismicTravel.length) out.push(t('Course de support à ressort dépassée sous séisme — {list}.', { list: seismicTravel.join(' ; ') }));
  return out;
}
