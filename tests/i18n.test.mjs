// Langue de l'interface : la table anglaise couvre toutes les phrases affichées
// (collectées par tests/i18n-keys.mjs) et ne garde aucune traduction inutilisée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t, setLang, getLang, detectLang, decimals } from '../src/i18n.js';
import { EN } from '../src/i18n/en.js';
import { allKeys } from './i18n-keys.mjs';

test('i18n : toute phrase affichée a sa traduction anglaise', () => {
  const missing = [...allKeys()].filter((k) => !(k in EN));
  assert.deepEqual(missing, [], `${missing.length} phrase(s) sans traduction (liste : node tests/i18n-keys.mjs)`);
});

test('i18n : aucune traduction inutilisée', () => {
  const used = allKeys();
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
    assert.equal(decimals('0,75 i \\le 1,9 S_h ; f(a, b)'), '0.75 i \\le 1.9 S_h ; f(a, b)');
    setLang('fr');
    assert.equal(decimals('0,75 i'), '0,75 i');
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
