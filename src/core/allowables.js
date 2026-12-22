// Contrainte admissible S des matériaux, propre à chaque code de vérification.
//
// Fiches : un matériau porte une fiche de valeurs par code. `mat.table` est toujours
// celle du code du projet ; les autres attendent dans `mat.sheets[code]` et sont échangées
// quand le code change (switchSheets). Le calcul ne connaît que `mat.table`.
//
// Valeur de S, dans cet ordre :
//  1. saisie dans la fiche : reprise telle quelle ;
//  2. colonne S vide : calculée à chaque température de la fiche par la règle du code
//     (`code.allowable`, voir codes/index.js) à partir de R_p0,2, R_p1,0 et R_m ;
//  3. données insuffisantes : pas de valeur, les éléments concernés ne sont pas vérifiés
//     (analysis.js). Jamais de valeur d'un autre code à la place, sauf reprise demandée.

import { t } from '../i18n.js';
import { interpTable } from './materials.js';

const given = (v) => v !== '' && v != null && Number.isFinite(+v);
const val = (v) => (given(v) && +v > 0 ? +v : NaN);

/** Température au plus de la ligne « à l'ambiante » d'une fiche (°C). */
const AMBIENT_MAX = 40;

/**
 * Température (°C) au-delà de laquelle S n'est pas calculée : les règles reprises ne
 * couvrent pas le fluage. Choix de l'application, prudent ; au-delà, S se saisit.
 */
export const CREEP_LIMIT = { 'inox-austenitique': 425, nickel: 425 };
export const CREEP_LIMIT_DEFAULT = 370;

/** Grandeurs demandées par les règles : clé → nom affiché. */
export const STRENGTH_LABELS = {
  famille: t('famille du matériau'),
  A: t('allongement A'),
  Rm: t('R_m minimale à l’ambiante'),
  Rmt: t('R_m à chaud'),
  Re: t('R_e minimale à l’ambiante'),
  Rp02: t('R_p0,2 à chaud'),
  Rp1: t('R_p1,0 à chaud'),
};

/** La colonne S de la fiche est-elle saisie (au moins une valeur) ? */
export const hasS = (mat) => (mat?.table ?? []).some((r) => given(r.S));

/** Famille du matériau : saisie, sinon celle de son origine dans le catalogue. */
export const familyOf = (mat) => mat?.family || mat?.origin?.famille || '';

/**
 * Plus petit des termes d'une règle, terms = [[grandeur, valeur], …] ({ S }) ; si une valeur
 * est inconnue, pas de résultat mais la liste des grandeurs absentes ({ missing }).
 */
export function lowest(terms) {
  const missing = terms.filter(([, v]) => Number.isNaN(v)).map(([key]) => key);
  return missing.length ? { missing } : { S: Math.min(...terms.map(([, v]) => v)) };
}

/**
 * Résistances à l'ambiante : valeurs minimales spécifiées du matériau (`Re`, `Rm`) ; à défaut,
 * celles de la première ligne de la fiche si elle est à l'ambiante.
 */
function ambient(mat, table) {
  const cold = table.length && +table[0].T <= AMBIENT_MAX ? table[0] : {};
  const first = (a, b) => (Number.isFinite(val(a)) ? val(a) : val(b));
  return { Re: first(mat.Re, cold.Sy), Rm: first(mat.Rm, cold.Rm) };
}

/**
 * S calculée par la règle du code pour une fiche dont la colonne S est vide ; null si S est
 * saisie. Rend { ref, formula, limit, Rm, rows: [{ T, S }], missing, why } : S vaut null aux
 * températures où elle n'a pas pu être calculée ; `missing` liste les grandeurs absentes et
 * `why` donne la raison en clair (null si tout est calculé).
 */
export function computedS(mat, code, params = {}) {
  if (hasS(mat)) return null;
  const table = [...(mat.table ?? [])].filter((r) => given(r.T)).sort((a, b) => a.T - b.T);
  const rule = code?.allowable;
  const none = (why, missing = []) => ({ ref: rule?.ref ?? null, formula: null, limit: null, Rm: NaN, rows: table.map((r) => ({ T: +r.T, S: null })), missing, why });
  if (!rule) return none(t('S n’est pas saisie, et l’application n’a pas la règle de calcul de ce code'));
  const family = familyOf(mat);
  if (!family) return none(null, ['famille']);
  const { Re, Rm } = ambient(mat, table);
  const limit = Math.min(CREEP_LIMIT[family] ?? CREEP_LIMIT_DEFAULT, rule.limit ?? Infinity);
  const missing = new Set();
  let out = { formula: null, ref: rule.ref };
  let hot = false;
  const rows = table.map((r) => {
    const T = +r.T;
    if (T > limit) {
      hot = true;
      return { T, S: null };
    }
    // à l'ambiante, une valeur « à la température T » non saisie est la valeur minimale spécifiée
    const at = (v, amb) => (given(v) || T > AMBIENT_MAX ? val(v) : amb);
    const res = rule.compute({ family, A: val(mat.A), params, Re, Rm, Rmt: at(r.Rm, Rm), Rp02: at(r.Sy, Re), Rp1: val(r.Rp1) });
    if (res.why) return (out = { ...out, why: res.why }), { T, S: null };
    out = { formula: res.formula, ref: res.ref ?? rule.ref };
    for (const k of res.missing ?? []) missing.add(k);
    return { T, S: res.S > 0 ? res.S : null };
  });
  const why = out.why ?? (hot && !missing.size ? t('S non calculée au-delà de {limit} °C (fluage)', { limit }) : null);
  return { ref: out.ref, formula: out.formula ?? null, limit, Rm, rows, missing: [...missing], why };
}

/** Pourquoi S manque (tout ou partie des températures), en une phrase ; '' si elle est complète. */
export function missingText(rule) {
  if (!rule) return '';
  if (rule.missing.length) return t('pour calculer S, il manque : {list}', { list: rule.missing.map((k) => t(STRENGTH_LABELS[k])).join(', ') });
  return rule.why ?? '';
}

/**
 * Modèle dont les matériaux sans S saisie portent la valeur calculée par la règle du code
 * (`mat.sRule` : trace du calcul, et interpolation sans extrapolation dans materialAt).
 * Le modèle lui-même est rendu si rien n'est à calculer.
 */
export function withAllowables(model, code) {
  if (!code || model.materials.every(hasS)) return model;
  const materials = model.materials.map((mat) => {
    const rule = computedS(mat, code, { ...(code.defaults ?? {}), ...(model.code?.params ?? {}) });
    if (!rule) return mat;
    const at = new Map(rule.rows.map((r) => [r.T, r.S]));
    return { ...mat, table: mat.table.map((r) => ({ ...r, S: at.get(+r.T) ?? null })), sRule: rule };
  });
  return { ...model, materials };
}

/** Partie d'un matériau propre à un code. */
const SHEET_KEYS = ['table', 'origin', 'sFrom', 'copiedFrom'];
const takeSheet = (mat) => Object.fromEntries(SHEET_KEYS.filter((k) => mat[k] !== undefined).map((k) => [k, mat[k]]));

/** Fiche sans S, tirée d'une autre : E, α et résistances ne dépendent pas du code. */
export const sheetWithoutS = (table, from) => ({ table: table.map((r) => ({ ...r, S: '' })), copiedFrom: from });

/**
 * Change la fiche active des matériaux (changement de code du projet). La fiche du code
 * quitté est rangée ; celle du nouveau code est reprise, ou créée sans S.
 */
export function switchSheets(materials, from, to) {
  if (from === to) return;
  for (const mat of materials) {
    const current = takeSheet(mat);
    const family = familyOf(mat);
    const sheets = { ...(mat.sheets ?? {}), [from]: current };
    // valeurs du catalogue établies aussi pour le nouveau code : même fiche
    const shared = current.origin?.codes?.includes(to) ? structuredClone(current) : null;
    const next = sheets[to] ?? shared ?? sheetWithoutS(current.table, from);
    delete sheets[to];
    for (const k of SHEET_KEYS) delete mat[k];
    Object.assign(mat, next, { sheets });
    if (family) mat.family = family;
  }
}

/** Codes dont la fiche rangée porte des valeurs de S (reprise possible). */
export const sheetsWithS = (mat) => Object.keys(mat?.sheets ?? {}).filter((id) => hasS(mat.sheets[id]));

/** Reprend, sur demande, dans la fiche du code `to`, les valeurs de S d'une autre fiche (signalé tant que ce n'est pas vérifié). */
export function borrowS(mat, from, to) {
  const src = mat.sheets?.[from];
  if (!src || !hasS(src)) return;
  const rows = src.table.filter((r) => given(r.S) && given(r.T)).map((r) => ({ T: +r.T, S: +r.S })).sort((a, b) => a.T - b.T);
  for (const r of mat.table) r.S = given(r.T) ? +interpTable(rows, +r.T, 'S').toFixed(2) : '';
  // valeurs déjà reprises d'un autre code : c'est lui qui reste cité, sauf si c'est celui de la fiche
  mat.sFrom = src.sFrom || from;
  if (mat.sFrom === to) delete mat.sFrom;
}

/** Vide la colonne S : elle sera calculée par la règle du code. */
export function clearS(mat) {
  for (const r of mat.table) r.S = '';
  delete mat.sFrom;
}
