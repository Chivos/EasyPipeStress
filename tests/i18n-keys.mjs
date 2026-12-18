// Collecte des phrases à traduire (utilisée par tests/i18n.test.mjs et pour
// lister celles qui manquent : node tests/i18n-keys.mjs).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { components } from '../src/components/index.js';
import { loadTypes } from '../src/loads/index.js';
import { codes } from '../src/codes/index.js';
import { SUPPORT_FAMILIES, SUPPORT_KINDS } from '../src/components/support.js';
import { FAMILIES } from '../src/core/catalog.js';
import { emptyModel } from '../src/core/model.js';
import { BOTTOM_TABS, PROPERTY_MODES } from '../src/ui/results.js';
import { EXAMPLES } from '../src/core/examples.js';
import { EN } from '../src/i18n/en.js';

const ROOT = new URL('..', import.meta.url).pathname;

function jsFiles(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? jsFiles(p) : p.endsWith('.js') ? [p] : [];
  });
}

/** Phrases écrites t('…'), help('…'), title: '…' ou placeholder: '…' dans le code. */
export function calledKeys() {
  const keys = new Set();
  const re = /(?:(?<![\w.$])(?:t|help)\(\s*|\b(?:title|placeholder): )'((?:[^'\\]|\\.)*)'/g;
  // phrase choisie par une condition : t(cond ? '…' : '…'), t(x ?? '…')
  const choice = /(?<![\w.$])t\((?!\s*')([^()`]*?(?:\?|\?\?)\s*'(?:[^'\\]|\\.)*'(?:\s*:\s*'(?:[^'\\]|\\.)*')?)/g;
  const branch = /(?:\?\??|:)\s*'((?:[^'\\]|\\.)*)'/g;
  for (const f of jsFiles(join(ROOT, 'src'))) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(re)) if (m[1].trim()) keys.add(m[1].replace(/\\'/g, "'"));
    for (const m of src.matchAll(choice)) for (const b of m[1].matchAll(branch)) if (b[1].trim()) keys.add(b[1].replace(/\\'/g, "'"));
  }
  return keys;
}

/** Libellés des définitions, traduits à l'affichage (ui/dom.js, panneaux). */
export function definitionLabels() {
  const m = emptyModel();
  const out = new Set();
  const add = (s) => typeof s === 'string' && /[A-Za-zÀ-ÿ]/.test(s) && out.add(s);
  const fields = (list) => {
    for (const f of list ?? []) {
      add(f.label);
      add(f.placeholder);
      add(f.title);
      if (f.optionLabel && f.options) for (const o of f.options(m)) add(f.optionLabel(o));
    }
  };
  for (const d of components.list()) {
    add(d.label);
    add(d.advancedLabel);
    fields(d.fields);
    fields(d.advanced);
  }
  for (const d of loadTypes.list()) {
    add(d.label);
    add(d.description);
    fields(d.fields);
  }
  for (const d of codes.list()) {
    for (const k of ['label', 'short', 'reference', 'caveat', 'materialHelp', 'levelsTitle', 'levelsHelp']) add(d[k]);
    for (const x of d.help ?? []) add(x);
    for (const q of [...(d.equations ?? []), ...(d.thickness ? [d.thickness] : [])]) {
      add(q.name);
      add(q.note);
      // formules : seulement celles qui contiennent du texte
      for (const f of [q.formula, ...(q.where ?? []), ...(q.math ?? [])]) if (/[à-ÿ’]|(?<!\\)\b(?:avec|si|pour|des|du|de|la|le|les|et|ou|comme|calculée?)\b/.test(f ?? '')) add(f);
    }
    fields(d.params);
  }
  for (const f of SUPPORT_FAMILIES) {
    add(f.label);
    add(f.help);
    add(f.addLabel);
    fields(f.fields);
    fields(f.advanced);
  }
  for (const k of Object.values(SUPPORT_KINDS)) add(k.label);
  for (const v of Object.values(FAMILIES)) add(v);
  for (const [, label] of [...BOTTOM_TABS, ...PROPERTY_MODES]) add(label);
  for (const ex of EXAMPLES) {
    add(ex.title);
    add(ex.description);
  }
  return out;
}

/** Textes de index.html marqués data-i18n (premier texte de l'élément) et data-i18n-title. */
export function pageTexts() {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const out = new Set();
  for (const m of html.matchAll(/<\w+(?:\s[^>]*)?\sdata-i18n(?:\s[^>]*)?>([^<]*)/g)) if (m[1].trim()) out.add(m[1]);
  for (const m of html.matchAll(/<\w+[^>]*\stitle="([^"]*)"[^>]*\sdata-i18n-title/g)) out.add(m[1]);
  return out;
}

/** Toutes les phrases à traduire. */
export const allKeys = () => new Set([...calledKeys(), ...definitionLabels(), ...pageTexts()]);

// node tests/i18n-keys.mjs : phrases sans traduction, une par ligne (JSON)
if (process.argv[1]?.endsWith('i18n-keys.mjs')) for (const k of allKeys()) if (!(k in EN)) console.log(JSON.stringify(k));
