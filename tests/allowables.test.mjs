// Contraintes admissibles par code (core/allowables.js) : règle de chaque code sur des valeurs
// calculées à la main, fiches échangées au changement de code, éléments non vérifiés quand S
// manque, projets existants inchangés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computedS, missingText, withAllowables, borrowS, clearS, hasS, sheetsWithS } from '../src/core/allowables.js';
import { materialAt, DEFAULT_MATERIALS } from '../src/core/materials.js';
import { emptyModel, normalizeModel, changeCode } from '../src/core/model.js';
import { addCatalogMaterial, parseCatalog, catalogToCsv } from '../src/core/catalog.js';
import { codes } from '../src/codes/index.js';
import { verdict } from '../src/codes/common.js';
import { EXAMPLES } from '../src/core/examples.js';
import { runAnalysis } from '../src/analysis.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
const row = (T, Sy, Rm, Rp1) => ({ T, E: 200000 - 50 * T, alpha: 12, S: '', Sy, Rp1: Rp1 ?? '', Rm: Rm ?? '' });
// aciers fictifs : valeurs rondes, qui ne sont celles d'aucune norme
const carbon = { id: 'C', family: 'carbone', density: 7850, nu: 0.3, table: [row(20, 240, 420, ''), row(100, 210, 405, ''), row(200, 180, 390, ''), row(300, 150, 375, '')] };
const austenitic = (A) => ({ id: 'I', family: 'inox-austenitique', A, density: 7900, nu: 0.3, table: [row(20, 210, 510, 240), row(100, 160, 420, 192), row(200, 125, 360, 156)] });
const S = (mat, code, params) => computedS(mat, codes.get(code), params).rows.map((r) => r.S);

test('S calculée : CODETI, tableau GA4.6.1-1, colonnes f₁ et f₂', () => {
  // f₂ = min(R_p0,2/1,6 ; 420/2,7 = 155,56)
  [150, 131.25, 112.5, 93.75].forEach((v, i) => near(S(carbon, 'codeti', { nominal: 'f2' })[i], v));
  // f₁ = min(R_p0,2/1,5 ; 420/2,4 = 175)
  [160, 140, 120, 100].forEach((v, i) => near(S(carbon, 'codeti', { nominal: 'f1' })[i], v));
  // R_m gouverne : 300/2,7 et 300/2,4
  const soft = { ...carbon, table: carbon.table.map((r) => ({ ...r, Rm: 300 })) };
  near(S(soft, 'codeti', { nominal: 'f2' })[0], 300 / 2.7);
  near(S(soft, 'codeti', { nominal: 'f1' })[0], 125);
  // austénitique : R_p1,0/1,6 et /1,5, sans R_m ; A ≤ 30 % non couvert
  [150, 120, 97.5].forEach((v, i) => near(S(austenitic(45), 'codeti', { nominal: 'f2' })[i], v));
  [160, 128, 104].forEach((v, i) => near(S(austenitic(45), 'codeti', { nominal: 'f1' })[i], v));
  assert.deepEqual(S(austenitic(30), 'codeti', {}), [null, null, null]);
  // nickel : f₁ seulement
  assert.deepEqual(S({ ...carbon, family: 'nickel' }, 'codeti', { nominal: 'f2' }), [null, null, null, null]);
  near(S({ ...carbon, family: 'nickel' }, 'codeti', { nominal: 'f1' })[3], 100);
  // la plus prudente par défaut
  assert.equal(codes.get('codeti').defaults.nominal, 'f2');
});

test('S calculée : EN 13480-3 §5.2, selon la famille et l’allongement', () => {
  [160, 140, 120, 100].forEach((v, i) => near(S(carbon, 'en13480-3')[i], v));
  [160, 128, 104].forEach((v, i) => near(S(austenitic(40), 'en13480-3')[i], v)); // R_p1,0/1,5
  const low = austenitic(32);
  low.table[0].Rm = 360; // 360/2,4 = 150 < 160
  [150, 128, 104].forEach((v, i) => near(S(low, 'en13480-3')[i], v));
  near(S(austenitic(25), 'en13480-3')[0], 140); // R_p0,2/1,5
  assert.deepEqual(S({ ...carbon, family: 'nickel' }, 'en13480-3'), [null, null, null, null]);
});

test('S calculée : ASME B31.3 §302.3.2(d), critères 1 à 3', () => {
  // min(420/3 = 140 ; R_m(T)/3 ; 2/3·240 = 160 ; 2/3·R_p0,2(T))
  [140, 135, 120, 100].forEach((v, i) => near(S(carbon, 'b31-3')[i], v));
  // austénitique : 90 % à chaud ; 510/3 = 170, 2/3·210 = 140, 0,9·160 = 144, 0,9·125 = 112,5
  [140, 140, 112.5].forEach((v, i) => near(S(austenitic(45), 'b31-3')[i], v));
});

test('S calculée : données manquantes, fluage et code sans règle — jamais de valeur devinée', () => {
  const without = (mat, k) => ({ ...mat, table: mat.table.map((r) => ({ ...r, [k]: '' })) });
  const why = (mat, code, params) => missingText(computedS(mat, codes.get(code), params));
  assert.match(why({ ...carbon, family: '' }, 'codeti'), /il manque : famille du matériau$/);
  assert.match(why(without(carbon, 'Rm'), 'codeti'), /il manque : R_m à l’ambiante$/);
  assert.match(why(without(carbon, 'Sy'), 'en13480-3'), /il manque : R_p0,2 à chaud$/);
  assert.match(why(without(austenitic(45), 'Rp1'), 'en13480-3'), /il manque : R_p1,0 à chaud$/);
  assert.match(why(austenitic(''), 'codeti'), /il manque : allongement A$/);
  assert.match(why(carbon, 'rccm-c'), /n’a pas la règle de calcul de ce code/);
  assert.match(why({ ...carbon, family: 'autre' }, 'b31-3'), /famille « autre »/);
  // R_m à chaud absente à 200 et 300 °C : B31.3 calculé jusqu'à 100 °C seulement
  const partial = structuredClone(carbon);
  partial.table[2].Rm = partial.table[3].Rm = '';
  assert.deepEqual(S(partial, 'b31-3').map((v) => v != null), [true, true, false, false]);
  // première ligne à 100 °C : pas de valeur à l'ambiante
  assert.match(why({ ...carbon, table: carbon.table.slice(1) }, 'codeti'), /R_m à l’ambiante/);
  // fluage : 370 °C, 425 °C pour les inox austénitiques et le nickel
  const hot = (mat, T) => ({ ...mat, table: [...mat.table, row(T, 120, 340, 150)] });
  assert.equal(S(hot(carbon, 370), 'codeti').at(-1), 75);
  assert.equal(S(hot(carbon, 371), 'codeti').at(-1), null);
  assert.match(why(hot(carbon, 371), 'codeti'), /au-delà de 370 °C \(fluage\)/);
  assert.equal(S(hot(austenitic(45), 425), 'codeti').at(-1), 150 / 1.6);
  assert.equal(S(hot(austenitic(45), 426), 'codeti').at(-1), null);
});

test('S saisie : reprise telle quelle, modèle rendu sans copie ; S calculée jamais prolongée', () => {
  const m = emptyModel();
  for (const c of codes.list()) assert.equal(withAllowables(m, c), m, c.id);
  assert.equal(computedS(m.materials[0], codes.get('codeti')), null);
  m.materials = [structuredClone(carbon)];
  const mat = withAllowables(m, codes.get('codeti')).materials[0];
  assert.equal(m.materials[0].table[0].S, '', 'le modèle du projet n’est pas modifié');
  near(materialAt(mat, 100).S, 131.25);
  near(materialAt(mat, 150).S, (131.25 + 112.5) / 2);
  near(materialAt(mat, 5).S, 150);
  assert.ok(Number.isNaN(materialAt(mat, 301).S), 'au-delà de la dernière température');
  // saisie : prolongée, comme avant
  const typed = { ...carbon, table: carbon.table.map((r) => ({ ...r, S: 100 })) };
  assert.equal(materialAt(typed, 400).S, 100);
});

/** Inox fictif jusqu'à 350 °C, pour couvrir la température de l'exemple. */
const hotAustenitic = (A) => ({ ...austenitic(A), table: [...austenitic(A).table, row(350, 100, 330, 129)] });

/** Exemple DN150 inox, matériau remplacé par un matériau fictif à S vide. */
function line(code, mat, params = {}) {
  const m = normalizeModel(EXAMPLES.find((e) => e.id === 'dn150').build());
  m.settings.solver = 'linear';
  m.code = { id: code, params: { ...codes.get(code).defaults, ...params } };
  for (const c of m.components) if (c.material) c.material = 'TEST';
  m.materials = [{ ...structuredClone(mat), id: 'TEST' }];
  return m;
}

test('Calcul : une S calculée donne les mêmes contraintes que la même S saisie', () => {
  for (const [code, params] of [['codeti', { nominal: 'f1' }], ['codeti', { nominal: 'f2' }], ['b31-3', {}], ['en13480-3', {}]]) {
    const m = line(code, hotAustenitic(45), params);
    const r = runAnalysis(m);
    assert.ok(r.check.rows.length > 50);
    assert.equal(r.check.unverified, undefined);
    assert.ok(r.check.notes.some((n) => /S non saisie, calculée/.test(n)));
    const typed = structuredClone(m);
    const values = S(m.materials[0], code, m.code.params);
    typed.materials[0].table.forEach((x, i) => (x.S = values[i]));
    // EN 13480-3 : f_c plafonnée à R_m/3 = 170, ici sans effet (f = 160 à 20 °C)
    assert.deepEqual(runAnalysis(typed).check.rows, r.check.rows, code);
  }
});

test('Calcul : EN 13480-3, f_c d’une S calculée plafonnée à R_m/3', () => {
  const mat = hotAustenitic(45);
  mat.table[0].Rm = 390; // R_m/3 = 130 < f = 160
  const rows = runAnalysis(line('en13480-3', mat)).check.rows.filter((r) => Number.isFinite(r.detail?.Sc));
  assert.ok(rows.length > 0);
  for (const r of rows) near(r.detail.Sc, 130);
});

test('Calcul : sans contrainte admissible, les éléments sont non vérifiés et la conclusion le dit', () => {
  // un seul matériau sur deux sans S : l'autre reste vérifié
  const m = normalizeModel(EXAMPLES.find((e) => e.id === 'dn150').build());
  m.settings.solver = 'linear';
  const full = runAnalysis(m);
  assert.equal(verdict(full.check).text, full.check.summary.ok ? 'Critères satisfaits' : 'Critère(s) non satisfait(s)');
  const pipes = m.components.filter((c) => c.material);
  const other = { ...structuredClone(m.materials.find((x) => x.id === pipes[0].material)), id: 'SANS-S' };
  clearS(other);
  m.materials.push(other);
  pipes[0].material = 'SANS-S';
  const r = runAnalysis(m);
  assert.ok(r.check.unverified.labels.length >= 1);
  const bad = new Set(r.check.unverified.elements);
  assert.ok(r.check.rows.length > 0 && r.check.rows.every((x) => !bad.has(x.ie) && Number.isFinite(x.ratio)));
  assert.deepEqual(r.check.rows, full.check.rows.filter((x) => !bad.has(x.ie)), 'les autres éléments ne changent pas');
  assert.equal(verdict(r.check).ok, false);
  assert.ok(r.warnings.some((w) => /Matériau SANS-S : pas de contrainte admissible S pour RCC-M/.test(w)));
  assert.deepEqual([...r.cases[0].u], [...full.cases[0].u], 'les déplacements ne dépendent pas de S');
  // plus aucun élément vérifiable
  m.materials.forEach(clearS);
  const none = runAnalysis(m);
  assert.equal(none.check.rows.length, 0);
  assert.equal(verdict(none.check).ok, false);
  assert.equal(verdict(none.check).text, 'Vérification incomplète');
});

test('Changement de code : une fiche par code, rangée et reprise ; S jamais transmise en silence', () => {
  const m = emptyModel();
  const before = structuredClone(m.materials);
  changeCode(m, 'b31-3');
  assert.deepEqual(m.code.params, codes.get('b31-3').defaults);
  for (const [i, mat] of m.materials.entries()) {
    assert.equal(hasS(mat), false);
    assert.equal(mat.copiedFrom, 'rccm-c');
    assert.deepEqual(mat.table.map((r) => [r.T, r.E, r.alpha, r.Sy]), before[i].table.map((r) => [r.T, r.E, r.alpha, r.Sy]));
    assert.deepEqual(sheetsWithS(mat), ['rccm-c']);
  }
  m.materials[0].table.forEach((r) => (r.S = 111));
  changeCode(m, 'codeti');
  assert.deepEqual(sheetsWithS(m.materials[0]), ['rccm-c', 'b31-3']);
  changeCode(m, 'rccm-c');
  assert.deepEqual(m.materials.map((x) => x.table), before.map((x) => x.table), 'fiche d’origine retrouvée');
  changeCode(m, 'b31-3');
  assert.ok(m.materials[0].table.every((r) => r.S === 111), 'fiche B31.3 retrouvée');
  // enregistrement et relecture
  assert.deepEqual(normalizeModel(JSON.parse(JSON.stringify(m))).materials, m.materials);
});

test('Reprise demandée des valeurs d’une autre fiche : signalée jusqu’à leur vérification', () => {
  const m = normalizeModel(EXAMPLES.find((e) => e.id === 'dn150').build());
  m.settings.solver = 'linear';
  const id = m.components.find((c) => c.material).material;
  const S0 = m.materials.find((x) => x.id === id).table.map((r) => r.S);
  changeCode(m, 'codeti');
  const mat = m.materials.find((x) => x.id === id);
  borrowS(mat, 'rccm-c', 'codeti');
  assert.deepEqual(mat.table.map((r) => r.S), S0);
  const warned = (x) => runAnalysis(x).warnings.some((w) => /valeurs S reprises de la fiche RCC-M/.test(w));
  assert.ok(warned(m));
  // reprise en chaîne : c'est toujours le code d'origine qui est cité
  changeCode(m, 'b31-3');
  borrowS(mat, 'codeti', 'b31-3');
  assert.equal(mat.sFrom, 'rccm-c');
  mat.sFrom = null;
  assert.equal(warned(m), false);
  assert.equal(warned(normalizeModel(JSON.parse(JSON.stringify(m)))), false, 'choix gardé à la relecture');
  // de retour dans sa propre fiche, la valeur n'est plus une reprise
  changeCode(m, 'rccm-c');
  clearS(mat);
  borrowS(mat, 'codeti', 'rccm-c');
  assert.deepEqual([mat.table.map((r) => r.S), mat.sFrom], [S0, undefined]);
});

test('Projets existants : mêmes résultats ; valeurs S de la bibliothèque signalées hors RCC-M', () => {
  for (const code of ['rccm-c', 'codeti', 'b31-3', 'en13480-3']) {
    const old = EXAMPLES.find((e) => e.id === 'dn150').build();
    old.code = { id: code, params: {} };
    old.materials = structuredClone(DEFAULT_MATERIALS);
    const m = normalizeModel(JSON.parse(JSON.stringify(old)));
    assert.deepEqual(m.materials.map((x) => x.table), DEFAULT_MATERIALS.map((x) => x.table));
    assert.deepEqual(m.materials.map((x) => x.sFrom), DEFAULT_MATERIALS.map(() => (code === 'rccm-c' ? undefined : 'rccm-c')));
    // passage au RCC-M : les valeurs de la bibliothèque sont les siennes
    changeCode(m, 'rccm-c');
    assert.deepEqual(m.materials.map((x) => [x.table, x.sFrom]), DEFAULT_MATERIALS.map((x) => [x.table, undefined]));
    // valeurs modifiées par l'utilisateur : rien n'est signalé
    old.materials[0].table[0].S = 99;
    assert.equal(normalizeModel(JSON.parse(JSON.stringify(old))).materials[0].sFrom, undefined);
  }
});

const HEAD = 'repere;designation;famille;source;codes;masse_volumique;allongement;T;E;alpha;S;Sy;Rp1;Rm';

test('Catalogue : résistances sans S, et une fiche par code pour un même repère', () => {
  const r = parseCatalog([HEAD, 'X;inox;inox-austenitique;Norme;en13480 codeti;7900;45;20;195000;15;;210;240;510', ';;;;;;;100;191000;16;;160;192;420'].join('\n').replace('\n;', '\nX;'), 'x.csv');
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const e = r.entries[0];
  assert.equal(e.A, 45);
  const m = emptyModel();
  changeCode(m, 'codeti');
  const mat = addCatalogMaterial(m, e);
  near(computedS(mat, codes.get('codeti'), m.code.params).rows[1].S, 120);
  assert.deepEqual(Object.keys(mat.sheets), ['en13480-3']);
  // aller-retour par l'export
  const back = parseCatalog(catalogToCsv([e]), 'x.csv');
  assert.deepEqual(back.errors, []);
  assert.deepEqual(back.entries[0].table, e.table);
  assert.equal(back.entries[0].A, 45);
  // même repère, autre code : la fiche du code du projet ne bouge pas
  const b = parseCatalog([HEAD, 'X;inox;inox-austenitique;ASME B31.3;b313;7900;;20;195000;15;138;;;'].join('\n'), 'b.csv').entries[0];
  addCatalogMaterial(m, b);
  const x = m.materials.find((y) => y.id === 'X');
  assert.equal(x.table.length, 2);
  assert.deepEqual(sheetsWithS(x), ['b31-3']);
  changeCode(m, 'b31-3');
  assert.deepEqual(x.table.map((y) => y.S), [138]);
  assert.equal(x.origin.source, 'ASME B31.3');
  // entrée d'un autre code, repère nouveau : fiche du projet créée sans S
  const n = addCatalogMaterial(m, { ...e, repere: 'Y' });
  assert.equal(hasS(n), false);
  assert.equal(n.origin, undefined);
  // S vide sans de quoi la calculer : refusé
  assert.match(parseCatalog([HEAD, 'Z;z;carbone;N;codeti;7850;;20;200000;12;;;;410'].join('\n'), 'z.csv').errors[0], /S vide/);
  assert.match(parseCatalog([HEAD, 'Z;z;carbone;N;codeti;7850;;20;200000;12;;240;;'].join('\n'), 'z.csv').errors[0], /valeur S manquante/);
});
