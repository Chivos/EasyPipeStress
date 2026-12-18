// Langue de l'interface : la table anglaise couvre toutes les phrases affichées
// par t('…'), les libellés des définitions (composants, cas de charge, codes,
// supports, catalogue) et les textes de index.html ; elle ne garde aucune
// traduction inutilisée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { t, setLang, getLang, detectLang } from '../src/i18n.js';
import { EN } from '../src/i18n/en.js';
import { components } from '../src/components/index.js';
import { loadTypes } from '../src/loads/index.js';
import { codes } from '../src/codes/index.js';
import { SUPPORT_FAMILIES, SUPPORT_KINDS } from '../src/components/support.js';
import { FAMILIES } from '../src/core/catalog.js';
import { emptyModel } from '../src/core/model.js';
import { BOTTOM_TABS, PROPERTY_MODES } from '../src/ui/results.js';

const ROOT = new URL('..', import.meta.url).pathname;

function jsFiles(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? jsFiles(p) : p.endsWith('.js') ? [p] : [];
  });
}

/** Phrases écrites t('…') dans le code. */
function calledKeys() {
  const keys = new Set();
  const re = /(?<![\w.$])t\(\s*'((?:[^'\\]|\\.)*)'/g;
  for (const f of jsFiles(join(ROOT, 'src'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(re)) keys.add(m[1].replace(/\\'/g, "'"));
  }
  return keys;
}

/** Libellés des définitions, traduits à l'affichage (ui/dom.js, panneaux). */
function definitionLabels() {
  const m = emptyModel();
  const out = new Set();
  const add = (s) => typeof s === 'string' && /[A-Za-zÀ-ÿ]/.test(s) && out.add(s);
  const fields = (list) => {
    for (const f of list ?? []) {
      add(f.label);
      add(f.placeholder);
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
    fields(d.fields);
  }
  for (const d of codes.list()) {
    add(d.label);
    add(d.levelsTitle);
    fields(d.params);
  }
  for (const f of SUPPORT_FAMILIES) {
    add(f.label);
    add(f.addLabel);
    fields(f.fields);
    fields(f.advanced);
  }
  for (const k of Object.values(SUPPORT_KINDS)) add(k.label);
  for (const v of Object.values(FAMILIES)) add(v);
  for (const [, label] of [...BOTTOM_TABS, ...PROPERTY_MODES]) add(label);
  return out;
}

/** Textes de index.html marqués data-i18n (premier texte de l'élément) et data-i18n-title. */
function pageTexts() {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const out = new Set();
  for (const m of html.matchAll(/<\w+(?:\s[^>]*)?\sdata-i18n(?:\s[^>]*)?>([^<]*)/g)) if (m[1].trim()) out.add(m[1]);
  for (const m of html.matchAll(/<\w+[^>]*\stitle="([^"]*)"[^>]*\sdata-i18n-title/g)) out.add(m[1]);
  return out;
}

test('i18n : toute phrase affichée a sa traduction anglaise', () => {
  const missing = [...calledKeys(), ...definitionLabels(), ...pageTexts()].filter((k) => !(k in EN));
  assert.deepEqual([...new Set(missing)], []);
});

test('i18n : aucune traduction inutilisée', () => {
  const used = new Set([...calledKeys(), ...definitionLabels(), ...pageTexts()]);
  assert.deepEqual(Object.keys(EN).filter((k) => !used.has(k)), []);
});

test('i18n : variables gardées dans la traduction', () => {
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  const bad = Object.entries(EN).filter(([fr, en]) => vars(fr) !== vars(en));
  assert.deepEqual(bad, []);
});

test('i18n : t, contexte « :: » et langue de départ', () => {
  const before = getLang();
  try {
    setLang('fr');
    assert.equal(t('Ajouter la section'), 'Ajouter la section');
    assert.equal(t('diamètre::De'), 'De');
    assert.equal(t('Phrase absente {n}', { n: 3 }), 'Phrase absente 3');
    setLang('en');
    assert.equal(t('Ajouter la section'), 'Add section');
    assert.equal(t('diamètre::De'), 'OD');
    assert.equal(t('De'), 'From');
    assert.equal(t('Bilan de {n} supports', { n: 2 }), 'Total of 2 supports');
    assert.equal(t('Phrase absente'), 'Phrase absente');
  } finally {
    setLang(before);
  }
  assert.equal(detectLang(null, ['fr-FR', 'en']), 'fr');
  assert.equal(detectLang(null, ['en-US']), 'en');
  assert.equal(detectLang(null, ['de-DE', 'fr']), 'en');
  assert.equal(detectLang(null, []), 'en');
  assert.equal(detectLang('fr', ['en-US']), 'fr');
  assert.equal(detectLang('xx', ['fr-CA']), 'fr');
});
