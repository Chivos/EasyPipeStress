// Catalogue privé de matériaux (core/catalog.js) : lecture du fichier CSV (séparateurs,
// virgule décimale, commentaires, champs entre guillemets, encodage Excel), refus des
// matériaux mal saisis, avertissements d'unité, aller-retour par l'export, et effets
// dans le calcul (Sy facultative, matériau établi pour un autre code).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCatalog, mergeCatalog, catalogToCsv, catalogMaterial, decodeCatalogBytes, materialFitsCode } from '../src/core/catalog.js';
import { materialAt } from '../src/core/materials.js';
import { emptyModel, ensureIds, normalizeModel } from '../src/core/model.js';
import { runAnalysis } from '../src/analysis.js';

const HEAD = 'repere;designation;famille;source;edition;reference;codes;masse_volumique;poisson;T;E;alpha;S;Sy;note';
const csv = (...rows) => [HEAD, ...rows].join('\n');

test('catalogue : le modèle fourni se lit sans erreur', () => {
  const text = decodeCatalogBytes(readFileSync(new URL('../docs/catalogue/modele-catalogue.csv', import.meta.url)));
  const r = parseCatalog(text, 'modele-catalogue.csv');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.entries.length, 1);
  const e = r.entries[0];
  assert.equal(e.repere, 'EXEMPLE-304L');
  assert.equal(e.famille, 'inox-austenitique');
  assert.deepEqual(e.codes, ['rccm-c']);
  assert.equal(e.table.length, 7);
  assert.deepEqual(e.table[1], { T: 100, E: 191000, alpha: 16, S: 115, Sy: 145 });
});

test('catalogue : séparateurs, virgule décimale, commentaires, guillemets, lignes dans le désordre', () => {
  const semi = csv(
    '# commentaire',
    'A;"Nuance ; avec point-virgule";Carbone;RCC-M;2012;Z I;rccm b313;7850;;100;198000;11,7;118;226;',
    '',
    'B;inox;inox-austenitique;ASME B31.3;2012;A-1M;b313;7900;0,29;20;195000;15,5;138;;',
    'A;;;;;;;;;20;203000;11,2;118;265;',
  );
  const r = parseCatalog(semi, 'f.csv');
  assert.deepEqual(r.errors, []);
  const a = r.entries.find((e) => e.repere === 'A');
  assert.equal(a.designation, 'Nuance ; avec point-virgule');
  assert.equal(a.famille, 'carbone');
  assert.deepEqual(a.codes, ['rccm-c', 'b31-3']);
  assert.equal(a.nu, 0.3);
  assert.deepEqual(a.table.map((t) => t.T), [20, 100]);
  assert.equal(a.table[1].alpha, 11.7);
  const b = r.entries.find((e) => e.repere === 'B');
  assert.equal(b.nu, 0.29);
  assert.equal(b.table[0].Sy, null);

  const comma = HEAD.replaceAll(';', ',') + '\nC,x,carbone,EN 10216-2,,,en13480,7850,0.3,20,210000,11.5,147,,';
  const c = parseCatalog(comma, 'c.csv');
  assert.deepEqual(c.errors, []);
  assert.equal(c.entries[0].table[0].alpha, 11.5);
  assert.deepEqual(c.entries[0].codes, ['en13480-3']);

  const tab = HEAD.replaceAll(';', '\t') + '\nD\tx\tnickel\tX\t\t\tcodeti\t8400\t\t20\t200000\t13,3\t150\t\t';
  assert.deepEqual(parseCatalog(tab, 't.csv').errors, []);
});

test('catalogue : matériaux mal saisis refusés avec leur ligne, les autres chargés', () => {
  const r = parseCatalog(
    csv(
      'OK;x;carbone;S;;;rccm;7850;;20;200000;12;100;;',
      'FAM;x;acier;S;;;rccm;7850;;20;200000;12;100;;',
      'COD;x;carbone;S;;;asme;7850;;20;200000;12;100;;',
      'DUP;x;carbone;S;;;rccm;7850;;20;200000;12;100;;',
      'DUP;;;;;;;;;20;200000;12;100;;',
      'MISS;x;carbone;S;;;rccm;7850;;20;200000;12;;;',
      'CONF;x;carbone;S;;;rccm;7850;;20;200000;12;100;;',
      'CONF;y;;;;;;;;100;200000;12;100;;',
      'NOSRC;x;carbone;;;;rccm;7850;;20;200000;12;100;;',
      'NOCODE;x;carbone;S;;;;7850;;20;200000;12;100;;',
      'NEG;x;carbone;S;;;rccm;7850;;20;200000;12;-5;;',
    ),
    'f.csv',
  );
  assert.deepEqual(r.entries.map((e) => e.repere), ['OK']);
  const has = (re) => assert.ok(r.errors.some((x) => re.test(x)), `${re} dans ${r.errors.join(' | ')}`);
  has(/FAM : famille « acier » inconnue/);
  has(/COD : code « asme » inconnu/);
  has(/DUP : température 20 °C en double/);
  has(/ligne 7 : MISS, valeur S manquante/);
  has(/ligne 9 : « designation » de CONF différent/);
  has(/NOSRC : source manquante/);
  has(/NOCODE : colonne « codes » vide/);
  has(/NEG : valeur nulle ou négative/);
  assert.match(parseCatalog('repere;T;E;alpha\nA;20;1;1', 'g.csv').errors[0], /colonne « S » absente/);
});

test('catalogue : ordres de grandeur suspects signalés (erreur d’unité)', () => {
  const r = parseCatalog(csv('G;x;carbone;S;;;rccm;7,85;;20;200;12;100;;'), 'f.csv');
  assert.equal(r.entries.length, 1);
  assert.ok(r.warnings.some((w) => /E hors de 50000–300000 MPa/.test(w)));
  assert.ok(r.warnings.some((w) => /masse volumique 7.85 kg\/m³/.test(w)));
});

test('catalogue : export puis relecture identiques, fusion par repère, source et édition', () => {
  const r = parseCatalog(
    csv('A;"Nuance « A » ; x";carbone;RCC-M;2012;Z I 1.2;rccm b313;7850;0,3;20;203000;11,2;118;265;"note ""citée"""', 'A;;;;;;;;;100;198000;11,7;118;;'),
    'f.csv',
  );
  assert.deepEqual(r.errors, []);
  assert.equal(r.entries[0].designation, 'Nuance « A » ; x');
  assert.equal(r.entries[0].note, 'note "citée"');
  const back = parseCatalog(catalogToCsv(r.entries), 'export.csv');
  assert.deepEqual(back.errors, []);
  const strip = (e) => ({ ...e, file: undefined });
  assert.deepEqual(back.entries.map(strip), r.entries.map(strip));

  const v2 = parseCatalog(csv('A;autre;carbone;RCC-M;2012;;rccm;7850;;20;203000;11,2;120;;'), 'g.csv').entries;
  const v3 = parseCatalog(csv('A;autre;carbone;RCC-M;2018;;rccm;7850;;20;203000;11,2;121;;'), 'h.csv').entries;
  let m = mergeCatalog(r.entries, v2);
  assert.equal(m.replaced, 1);
  assert.equal(m.entries.length, 1);
  assert.equal(m.entries[0].table[0].S, 120);
  m = mergeCatalog(m.entries, v3);
  assert.equal(m.replaced, 0);
  assert.equal(m.entries.length, 2);
});

test('catalogue : fichier enregistré par Excel en Windows-1252 lu avec ses accents', () => {
  const text = `${HEAD}\nX;Acier allié;faiblement-allié;EN;;;en13480;7850;;20;200000;12;100;;`;
  const bytes = Uint8Array.from(text, (ch) => ({ é: 0xe9 })[ch] ?? ch.charCodeAt(0));
  const decoded = decodeCatalogBytes(bytes);
  assert.equal(decoded, text);
  const r = parseCatalog(decoded, 'excel.csv');
  assert.deepEqual(r.errors, []);
  assert.equal(r.entries[0].famille, 'faiblement-allie');
});

test('catalogue : Sy facultative, cellules vides ignorées par l’interpolation', () => {
  const e = parseCatalog(csv('P;x;carbone;S;;;b313;7850;;20;200000;11;138;241;', 'P;;;;;;;;;200;190000;12;138;;'), 'f.csv').entries[0];
  const mat = catalogMaterial(e);
  assert.equal(mat.table[1].Sy, '');
  assert.deepEqual(mat.origin.codes, ['b31-3']);
  const at = materialAt(mat, 100);
  assert.equal(at.E, 200000 - (10000 * 80) / 180);
  assert.equal(at.Sy, 241); // seule valeur donnée : constante
  assert.ok(Number.isNaN(materialAt({ table: [{ T: 20, E: 1, alpha: 1, S: 1, Sy: '' }] }, 20).Sy));
  assert.equal(materialFitsCode(mat, 'b31-3'), true);
  assert.equal(materialFitsCode(mat, 'rccm-c'), false);
  assert.equal(materialFitsCode({ id: 'libre' }, 'rccm-c'), null);
});

/** Console de 1 m, encastrée, sous poids, au code donné. */
function pipeModel(material, { code = 'rccm-c', testPressure = '' } = {}) {
  const m = emptyModel();
  m.code = { id: code, params: { ...(m.code.id === code ? m.code.params : {}), ...(code === 'rccm-c' ? { testPressure } : {}) } };
  m.materials = [material];
  m.sections = [{ id: 'S', od: 168.3, t: 7.11, millTol: 0, corrosion: 0, fluidDensity: 0, insulThk: 0, insulDensity: 0 }];
  m.components = ensureIds({
    components: [
      { type: 'pipe', n1: 'O', n2: 'A', dx: 1000, dy: 0, dz: 0, section: 'S', material: material.id, T1: 20, P1: 1 },
      { type: 'support', node: 'O', kind: 'anchor', stiffness: '', dofs: '', imposed: '', label: '' },
    ],
  }).components;
  m.loadCases = [{ id: 'W', type: 'weight', label: 'Poids', enabled: true, fluid: true, insulation: true }];
  return normalizeModel(m);
}

test('catalogue : matériau établi pour un autre code signalé ; Sy absente au RCC-M signalée', () => {
  const e = parseCatalog(csv('P;x;carbone;ASME B31.3;2012;A-1M;b313;7850;;20;200000;11;138;;', 'P;;;;;;;;;300;190000;12;130;;'), 'f.csv').entries[0];
  const rccm = runAnalysis(pipeModel(catalogMaterial(e), { testPressure: 2 }));
  assert.ok(rccm.warnings.some((w) => /Matériau P : valeurs S établies pour ASME B31.3 \(ASME B31.3\), pas pour RCC-M/.test(w)), rccm.warnings.join(' | '));
  assert.ok(rccm.warnings.some((w) => /S_y non renseignée pour P — éq. \(11\)/.test(w)));
  assert.ok(!rccm.check.rows.some((r) => r.eq === '11'));
  const b31 = runAnalysis(pipeModel(catalogMaterial(e), { code: 'b31-3' }));
  assert.ok(!b31.warnings.some((w) => /valeurs S établies/.test(w)), b31.warnings.join(' | '));
  // matériau RCC-M du catalogue : plus de note « valeurs indicatives », éq. (11) vérifiée avec Sy
  const r = parseCatalog(csv('R;x;carbone;RCC-M;2012;Z I;rccm;7850;;20;200000;11;118;265;', 'R;;;;;;;;;300;190000;12;118;154;'), 'f.csv').entries[0];
  const ok = runAnalysis(pipeModel(catalogMaterial(r), { testPressure: 2 }));
  assert.ok(!ok.warnings.some((w) => /valeurs S établies|S_y non renseignée/.test(w)));
  assert.ok(!ok.check.notes.some((n) => /indicatives/.test(n)));
  assert.ok(ok.check.rows.some((x) => x.eq === '11'));
});
