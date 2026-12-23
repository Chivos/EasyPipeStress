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
  // f₁ par défaut, f₂ au choix dans l'onglet Code
  assert.equal(codes.get('codeti').defaults.nominal, 'f1');
  assert.deepEqual(S(carbon, 'codeti'), S(carbon, 'codeti', { nominal: 'f1' }));
  assert.ok(codes.get('codeti').params.find((p) => p.key === 'nominal').options().includes('f2'));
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

test('S calculée : RCC-M Z III 310, aciers ferritiques et austénitiques', () => {
  // ferritique : min(420/3,5 = 120 ; R_m(T)/3,5 ; 2/3·240 = 160 ; 2/3·R_p0,2(T))
  [120, 405 / 3.5, 390 / 3.5, 100].forEach((v, i) => near(S(carbon, 'rccm-c')[i], v));
  assert.equal(S({ ...carbon, family: 'faiblement-allie' }, 'rccm-c')[3], 100);
  // austénitique : 90 % de S_y(T) ; 2/3·210 = 140, 420/3,5 = 120, 360/3,5 = 102,9
  [140, 120, 360 / 3.5].forEach((v, i) => near(S(austenitic(''), 'rccm-c')[i], v));
  const weak = austenitic('');
  weak.table[2].Sy = 110; // 0,9·110 = 99 : S_y(T) gouverne
  near(S(weak, 'rccm-c')[2], 99);
  // familles que la règle ne cite pas, et 370 °C au plus même pour un austénitique
  assert.deepEqual(S({ ...carbon, family: 'nickel' }, 'rccm-c'), [null, null, null, null]);
  const hot = { ...austenitic(''), table: [...austenitic('').table, row(370, 120, 350, ''), row(371, 120, 350, '')] };
  assert.deepEqual(S(hot, 'rccm-c').slice(-2).map((v) => v != null), [true, false]);
});

test('S calculée : valeurs minimales spécifiées à l’ambiante, distinctes de la première ligne', () => {
  // R_e et R_m saisies pour le matériau : elles priment sur la première ligne, à l'ambiante seulement
  const mat = { ...structuredClone(carbon), Re: 171, Rm: 350 };
  near(S(mat, 'codeti', { nominal: 'f2' })[0], 350 / 2.7);
  near(S(mat, 'b31-3')[0], (2 / 3) * 171);
  near(S(mat, 'rccm-c')[0], 100); // 350/3,5
  // sans première ligne à l'ambiante : le calcul reste possible
  const late = { ...mat, table: mat.table.slice(1) };
  assert.ok(S(late, 'codeti', { nominal: 'f2' }).every((v) => v > 0));
});

test('Bibliothèque : P265GH-RCCM (tube M 1143) et Z2CN18-10-RCCM (tube M 3304), valeurs S du RCC-M conformes au Z III 310', () => {
  const lib = (id) => DEFAULT_MATERIALS.find((x) => x.id === id);
  const at = (id, T) => materialAt(lib(id), T).S;
  assert.deepEqual([20, 50, 100, 150, 200, 250, 300].map((T) => at('P265GH-RCCM', T)), [117, 117, 117, 117, 117, 113, 99]);
  assert.equal(lib('P265GH-RCCM').table.at(-1).T, 300, 'le tableau s’arrête à 300 °C');
  assert.deepEqual([20, 50, 100, 150, 200, 250, 300, 340, 350, 360, 370].map((T) => at('Z2CN18-10-RCCM', T)), [117, 117, 117, 117, 109, 102, 97, 94, 94, 93, 92]);
  // la règle, appliquée aux S_y et S_u des tableaux, redonne S à chaque température, à l'arrondi près
  for (const id of ['P265GH-RCCM', 'Z2CN18-10-RCCM']) {
    const mat = lib(id);
    assert.deepEqual(mat.origin.codes, ['rccm-c']);
    const again = S({ ...mat, table: mat.table.map((r) => ({ ...r, S: '' })) }, 'rccm-c');
    mat.table.forEach((r, i) => {
      if (r.Sy === '') assert.equal(again[i], null, `${id} : S_y absente du tableau à ${r.T} °C, pas de valeur devinée`);
      else assert.ok(Math.abs(again[i] - r.S) <= 0.5 + 1e-9, `${id} à ${r.T} °C : ${again[i]} pour ${r.S}`);
    });
  }
  assert.deepEqual(lib('P265GH-RCCM').table.filter((r) => r.Sy === '').map((r) => r.T), [50, 100]);
  // E et α moyen : valeurs des tableaux Z I 8.0 et 7.0, et interpolation entre 300, 350 et 400 °C
  const c = materialAt(lib('P265GH-RCCM'), 250), i = lib('Z2CN18-10-RCCM');
  assert.deepEqual([c.E, +(c.alpha * 1e6).toFixed(2)], [189000, 12.57]);
  assert.deepEqual([materialAt(i, 250).E, +(materialAt(i, 250).alpha * 1e6).toFixed(2)], [180000, 17.5]);
  const mix = (T, [t0, v0], [t1, v1]) => v0 + ((T - t0) / (t1 - t0)) * (v1 - v0);
  for (const [T, e0, e1, a0, a1] of [[340, [300, 176500], [350, 172000], [300, 17.7], [350, 17.9]], [360, [350, 172000], [400, 168000], [350, 17.9], [400, 18.1]], [370, [350, 172000], [400, 168000], [350, 17.9], [400, 18.1]]]) {
    near(materialAt(i, T).E, mix(T, e0, e1));
    near(materialAt(i, T).alpha * 1e6, mix(T, a0, a1));
  }
});

test('S calculée : données manquantes, fluage et familles hors règle — jamais de valeur devinée', () => {
  const without = (mat, k) => ({ ...mat, table: mat.table.map((r) => ({ ...r, [k]: '' })) });
  const why = (mat, code, params) => missingText(computedS(mat, codes.get(code), params));
  assert.match(why({ ...carbon, family: '' }, 'codeti'), /il manque : famille du matériau$/);
  assert.match(why(without(carbon, 'Rm'), 'codeti'), /il manque : R_m minimale à l’ambiante$/);
  assert.match(why(without(carbon, 'Sy'), 'en13480-3'), /il manque : R_p0,2 à chaud$/);
  assert.match(why(without(austenitic(45), 'Rp1'), 'en13480-3'), /il manque : R_p1,0 à chaud$/);
  assert.match(why(austenitic(''), 'codeti'), /il manque : allongement A$/);
  assert.match(why({ ...carbon, family: 'nickel' }, 'rccm-c'), /non couverte par le Z III 310/);
  assert.match(missingText(computedS(carbon, { id: 'sans' })), /n’a pas la règle de calcul de ce code/);
  assert.match(why({ ...carbon, family: 'autre' }, 'b31-3'), /famille « autre »/);
  // R_m à chaud absente à 200 et 300 °C : B31.3 calculé jusqu'à 100 °C seulement
  const partial = structuredClone(carbon);
  partial.table[2].Rm = partial.table[3].Rm = '';
  assert.deepEqual(S(partial, 'b31-3').map((v) => v != null), [true, true, false, false]);
  // première ligne à 100 °C : pas de valeur à l'ambiante
  assert.match(why({ ...carbon, table: carbon.table.slice(1) }, 'codeti'), /R_m minimale à l’ambiante/);
  // fluage : 370 °C, 425 °C pour les inox austénitiques et le nickel
  const hot = (mat, T) => ({ ...mat, table: [...mat.table, row(T, 120, 340, 150)] });
  assert.equal(S(hot(carbon, 370), 'codeti').at(-1), 80); // 120/1,5
  assert.equal(S(hot(carbon, 371), 'codeti').at(-1), null);
  assert.match(why(hot(carbon, 371), 'codeti'), /au-delà de 370 °C \(fluage\)/);
  assert.equal(S(hot(austenitic(45), 425), 'codeti').at(-1), 150 / 1.5);
  assert.equal(S(hot(austenitic(45), 426), 'codeti').at(-1), null);
});

test('S saisie : reprise telle quelle, modèle rendu sans copie ; S calculée jamais prolongée', () => {
  const m = emptyModel();
  for (const c of codes.list()) assert.equal(withAllowables(m, c), m, c.id);
  assert.equal(computedS(m.materials[0], codes.get('codeti')), null);
  m.materials = [structuredClone(carbon)];
  const mat = withAllowables(m, codes.get('codeti')).materials[0];
  assert.equal(m.materials[0].table[0].S, '', 'le modèle du projet n’est pas modifié');
  near(materialAt(mat, 100).S, 140);
  near(materialAt(mat, 150).S, (140 + 120) / 2);
  near(materialAt(mat, 5).S, 160);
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
  for (const [code, params] of [['rccm-c', {}], ['codeti', { nominal: 'f1' }], ['codeti', { nominal: 'f2' }], ['b31-3', {}], ['en13480-3', {}]]) {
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
    const LIB = DEFAULT_MATERIALS.filter((x) => !x.origin); // les valeurs indicatives des anciens projets
    old.materials = structuredClone(LIB);
    const m = normalizeModel(JSON.parse(JSON.stringify(old)));
    assert.deepEqual(m.materials.map((x) => x.table), LIB.map((x) => x.table));
    assert.deepEqual(m.materials.map((x) => x.sFrom), LIB.map(() => (code === 'rccm-c' ? undefined : 'rccm-c')));
    // passage au RCC-M : les valeurs de la bibliothèque sont les siennes
    changeCode(m, 'rccm-c');
    assert.deepEqual(m.materials.map((x) => [x.table, x.sFrom]), LIB.map((x) => [x.table, undefined]));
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
  near(computedS(mat, codes.get('codeti'), m.code.params).rows[1].S, 128); // 192/1,5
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
