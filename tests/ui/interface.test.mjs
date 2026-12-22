// Tests de l'interface dans un vrai navigateur : l'application s'ouvre, se saisit, calcule, et
// affiche les résultats du calcul. Les valeurs elles-mêmes sont contrôlées par les autres tests.
// Lancement : npm run test:ui (Playwright requis, voir README).

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startBrowser } from './browser.mjs';
import { runAnalysis } from '../../src/analysis.js';
import { fmt } from '../../src/core/units.js';

let ui;
before(async () => (ui = await startBrowser()));
after(() => ui?.close());

const FR = ['Projet', 'Géométrie', 'Supports & masses', 'Chargements', 'Code', 'Résultats'];
const EN = ['Project', 'Geometry', 'Supports & masses', 'Loads', 'Code', 'Results'];

test('Interface : ouverture dans la langue du navigateur, tous les onglets s’affichent, bascule FR / EN', async () => {
  const visit = async (page, d, names) => {
    assert.deepEqual(await page.locator('#tabs button').allTextContents(), names);
    for (const name of names) {
      await d.tab(name);
      assert.equal(await d.activeTab(), name);
      assert.ok((await page.locator('#panel-body').innerText()).length > 40, `onglet ${name} vide`);
    }
  };
  await ui.app(async (page, d) => {
    await visit(page, d, FR);
    await page.click('#lang button:has-text("EN")');
    await visit(page, d, EN);
    assert.equal(await page.textContent('#btn-report'), 'Calculation report');
    await page.reload();
    assert.equal(await page.locator('#tabs button').first().textContent(), 'Project', 'langue retenue');
  });
  await ui.app((page, d) => visit(page, d, EN), { locale: 'de-DE' });
});

test('Interface : calcul linéaire, les résultats affichés sont ceux du calcul', async () => {
  await ui.app(async (page, d) => {
    await d.example('Ligne DN150 inox');
    assert.match(await d.status(), /Résultats non calculés/);
    await d.calculate();
    await d.tab('Résultats');
    const r = runAnalysis(await d.model());
    const text = await page.locator('#panel-body').innerText();
    assert.ok(text.includes(`taux maximal ${fmt(r.check.summary.maxRatio, 2)}`), 'taux maximal');
    assert.match(text, /Équilibre des charges et des réactions : vérifié/);
    for (const g of r.check.summary.governing) assert.ok(text.includes(fmt(g.stress, 1)), `contrainte ${g.eqLabel}`);
    // tous les affichages de la vue et tous les onglets du bas, sans erreur
    const modes = await page.locator('#view-toolbar select').first().locator('option').evaluateAll((o) => o.map((x) => x.value));
    assert.ok(modes.length > 20);
    for (const mode of modes) {
      await page.locator('#view-toolbar select').first().selectOption(mode);
      await d.settle();
    }
    for (const b of await page.locator('#bottom-tabs button:not(.icon)').all()) {
      await b.click();
      await d.settle();
      assert.ok((await page.locator('#bottom-body').innerText()).length > 50, 'tableau vide');
    }
    // équilibre : détail par cas
    await page.click('#panel-body button.link');
    assert.equal(await page.locator('.modal tbody tr').count(), r.equilibrium.length);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.modal').count(), 0);
  });
});

test('Interface : saisie d’un tube, d’un coude, annulation et rétablissement', async () => {
  await ui.app(async (page, d) => {
    page.on('dialog', (x) => x.accept());
    await d.example('Ligne DN150 inox');
    const before = await d.modelText();
    await page.click('#btn-new');
    await d.settle();
    assert.equal((await d.model()).components.length, 0);
    const add = async (axis, value) => {
      for (const k of ['dx', 'dy', 'dz']) await page.fill(`[data-focus="quick:${k}"]`, k === axis ? value : '');
      await page.click('button:has-text("Ajouter le tube")');
      await d.settle();
    };
    await add('dx', '1500');
    await add('dz', '800');
    const types = async () => (await d.model()).components.map((c) => c.type);
    assert.deepEqual(await types(), ['pipe', 'pipe', 'bend'], 'coude inséré au changement de direction');
    const full = await d.modelText();
    // annulation au clavier puis au bouton, jusqu'à l'étude d'avant « Nouveau »
    await d.press('Control+z');
    assert.deepEqual(await types(), ['pipe']);
    await page.click('#btn-undo');
    await d.settle();
    assert.deepEqual(await types(), []);
    await d.press('Control+z');
    assert.equal(await d.modelText(), before);
    assert.ok(await page.isDisabled('#btn-undo'), 'exemple identique au modèle de départ : rien de plus à annuler');
    for (const keys of ['Control+y', 'Control+Shift+z', 'Control+y']) await d.press(keys);
    assert.equal(await d.modelText(), full);
    assert.ok(await page.isDisabled('#btn-redo'));
    // la saisie reprend au bout de la ligne
    assert.equal(await page.inputValue('[data-focus="quick:from"]'), '30');
  });
});

test('Interface : Ctrl+Z dans un champ, frappe en cours puis valeur validée ; onglet de la modification annulée', async () => {
  await ui.app(async (page, d) => {
    await d.example('Ligne DN150 inox');
    const before = await d.modelText();
    await d.tab('Géométrie');
    const cell = page.locator('#panel-body table.grid input.num').first();
    const value = await cell.inputValue();
    await cell.click();
    await page.keyboard.press('End');
    await page.keyboard.type('7');
    await d.press('Control+z');
    assert.equal(await cell.inputValue(), value, 'frappe annulée par le navigateur');
    assert.equal(await d.modelText(), before);
    await page.keyboard.press('End');
    await page.keyboard.type('7');
    await d.press('Tab');
    assert.notEqual(await d.modelText(), before);
    await d.tab('Chargements');
    await d.press('Control+z');
    assert.equal(await d.modelText(), before);
    assert.equal(await d.activeTab(), 'Géométrie');
    assert.equal(await cell.inputValue(), value);
  });
});

test('Interface : modèle incomplet signalé, calcul refusé avec un message', async () => {
  await ui.app(async (page, d) => {
    await d.example('Ligne DN150 inox');
    await d.tab('Supports & masses');
    // sans aucun support, la ligne n'est pas retenue
    while ((await d.model()).components.some((c) => c.type === 'support')) {
      await page.locator('#panel-body table.grid button.danger').first().click();
      await d.settle();
    }
    await d.calculate();
    await d.tab('Résultats');
    assert.match(await page.locator('#panel-body .alert.error').innerText(), /Calcul impossible[\s\S]*Modèle instable/);
  }, { expected: /Modèle instable/ });
});

test('Interface : note de calcul, export Excel, enregistrement et réouverture', async () => {
  await ui.app(async (page, d, context) => {
    await d.example('Cas test – collecteur DN200');
    await d.calculate();
    const [report] = await Promise.all([context.waitForEvent('page'), page.click('#btn-report')]);
    await report.waitForSelector('h2');
    const text = await report.innerText('body');
    for (const x of ['Hypothèses', 'Équilibre des charges et des réactions', 'Efforts sur supports', 'Dépouillement']) assert.ok(text.includes(x), `note : ${x}`);
    await report.close();
    await page.click('#btn-xlsx');
    const [xlsx] = await Promise.all([page.waitForEvent('download'), page.locator('.modal button.primary').click()]);
    assert.match(xlsx.suggestedFilename(), /^Cas_test.*\.xlsx$/);
    assert.equal((await readFile(await xlsx.path())).subarray(0, 2).toString(), 'PK');
    const saved = await d.modelText();
    const [json] = await Promise.all([page.waitForEvent('download'), page.click('#btn-save')]);
    const file = { name: json.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await json.path()) };
    await d.example('Ligne DN100');
    assert.notEqual(await d.modelText(), saved);
    await page.setInputFiles('#file-open', file);
    await page.waitForSelector('.toast:has-text("chargée")');
    assert.deepEqual(await d.model(), JSON.parse(saved));
    await page.reload();
    assert.deepEqual(await d.model(), JSON.parse(saved), 'étude retrouvée après rechargement');
  });
});

test('Interface : solveurs non linéaire et temporel, calcul en tâches de fond', async () => {
  await ui.app(async (page, d) => {
    await d.example('Ligne DN100');
    const solver = async (value) => {
      await d.tab('Projet');
      await page.selectOption('select[data-focus$=":solver"]', value);
      await d.settle();
      assert.equal((await d.model()).settings.solver, value);
    };
    await solver('nonlinear');
    await d.calculate();
    await d.tab('Résultats');
    assert.match(await page.locator('#panel-body').innerText(), /contact/i);
    await solver('transient');
    await page.fill('input[data-focus$=":accelerograms"]', '3');
    await page.keyboard.press('Tab');
    await d.settle();
    await page.click('#btn-run');
    await page.waitForFunction(() => document.body.classList.contains('calculating'));
    assert.ok(await page.isDisabled('#btn-run'), 'bouton inactif pendant le calcul');
    await page.waitForFunction(() => /Résultats à jour/.test(document.querySelector('#status').textContent), null, { timeout: 90_000 });
    await d.tab('Résultats');
    const text = await page.locator('#panel-body').innerText();
    assert.match(text, /3 jeu\(x\).*tâche\(s\) de fond/);
    const seismic = await page.locator('#view-toolbar select').first().locator('option').evaluateAll((o) => o.map((x) => x.value).filter((v) => v.startsWith('seismic:')));
    await page.locator('#view-toolbar select').first().selectOption(seismic[0]);
    await page.waitForSelector('#view-toolbar input.timeline');
  });
});

test('Interface : changement de code, S calculée, reprise d’une autre fiche, tubes non vérifiés', async () => {
  await ui.app(async (page, d) => {
    await d.example('Ligne DN150 inox');
    const before = (await d.model()).materials;
    const setCode = async (id) => {
      await d.tab('Code');
      await page.locator('#panel-body select').first().selectOption(id);
      await d.settle();
      await d.tab('Projet');
    };
    const card = page.locator('#panel-body section.card', { hasText: 'Matériaux' }).first();
    const cell = (r, c) => card.locator('tbody tr').nth(r).locator('input').nth(c);
    const fill = async (input, v) => (await input.fill(String(v)), await input.press('Tab'), d.settle());
    const conclusion = async () => (await d.calculate(), await d.tab('Résultats'), page.locator('.verdict').innerText());

    // fiche du nouveau code créée sans S : rien n'est vérifié, et c'est dit
    await setCode('codeti');
    assert.equal(await cell(0, 3).inputValue(), '');
    assert.match(await card.innerText(), /Pas de contrainte admissible/);
    assert.match(await conclusion(), /Vérification incomplète/);

    // résistances saisies : S calculée, affichée en grisé dans sa colonne
    await d.tab('Projet');
    await fill(card.locator('label', { hasText: 'Allongement' }).locator('input'), 45);
    const rows = await card.locator('tbody tr').count();
    for (let i = 0; i < rows; i++) await fill(cell(i, 5), 208 - 10 * i);
    assert.equal(await cell(0, 3).getAttribute('placeholder'), fmt(208 / 1.5, 1)); // f₁, par défaut
    assert.equal(await cell(0, 3).inputValue(), '');
    assert.match(await conclusion(), /taux maximal/);
    assert.doesNotMatch(await page.locator('.verdict').innerText(), /incomplète/);

    // reprise des valeurs du RCC-M : signalée jusqu'à vérification
    await d.tab('Projet');
    await card.locator('button', { hasText: 'Reprendre S de la fiche RCC-M' }).click();
    await d.settle();
    assert.equal(await cell(0, 3).inputValue(), String(before[0].table[0].S));
    await card.locator('button', { hasText: 'Valeurs vérifiées' }).click();
    await d.settle();
    assert.equal(await card.locator('.warn-text').count(), 0);

    // retour au RCC-M : fiche d'origine
    await setCode('rccm-c');
    assert.deepEqual((await d.model()).materials.map((m) => m.table), before.map((m) => m.table));
  });
});
