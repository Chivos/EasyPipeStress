// Langue de l'interface : français (langue de référence du code) ou anglais.
//
// Le texte français sert de clé : le code s'écrit et se lit en français,
// t('Ajouter la section') rend la traduction anglaise quand l'anglais est
// choisi (table i18n/en.js), le texte tel quel sinon. Variables entre
// accolades : t('Nœud {n}', { n }). Une phrase sans traduction s'affiche en
// français ; le test tests/i18n.test.mjs vérifie qu'il n'en manque aucune.
//
// Règles : des phrases entières, jamais des morceaux collés bout à bout ; les
// références aux codes (« éq. (10) », « C 3650 », « S_h ») ne se traduisent pas.
// Un mot court qui a deux sens prend un contexte devant « :: » :
// t('diamètre::De') affiche « De » en français et cherche la clé entière en anglais.
// Les libellés des définitions de champs (composants, cas de charge, codes) sont
// traduits à l'affichage par ui/dom.js : ils restent écrits en français.
//
// Ce module n'utilise pas le navigateur : le calcul et les tests (en français)
// l'importent comme l'interface.

import { EN } from './i18n/en.js';

export const LANGS = ['fr', 'en'];
let lang = 'fr';

export const getLang = () => lang;

export function setLang(l) {
  lang = l === 'en' ? 'en' : 'fr';
}

/** Langue de départ : choix retenu, sinon langue préférée du navigateur (anglais si ce n'est pas le français). */
export function detectLang(stored, languages = []) {
  if (LANGS.includes(stored)) return stored;
  return /^fr\b/i.test(languages[0] ?? '') ? 'fr' : 'en';
}

/** Formule écrite en français (virgule décimale) : point décimal en anglais. */
export function decimals(s) {
  return lang === 'en' && typeof s === 'string' ? s.replace(/(\d),(\d)/g, '$1.$2') : s;
}

/** Texte dans la langue courante, variables {nom} remplacées. */
export function t(text, vars) {
  if (typeof text !== 'string') return text;
  const sep = text.indexOf('::');
  let s = lang === 'en' ? (EN[text] ?? (sep >= 0 ? text.slice(sep + 2) : text)) : sep >= 0 ? text.slice(sep + 2) : text;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
