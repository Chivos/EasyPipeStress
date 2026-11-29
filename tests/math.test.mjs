// Formules de l'onglet Code : rendu HTML de la notation de type TeX (src/ui/math.js) et
// présence d'une écriture mathématique pour chaque équation et chaque cumul des codes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mathHTML, mathTextHTML } from '../src/ui/math.js';
import { codes } from '../src/codes/index.js';
import { exampleModel } from '../src/core/model.js';

const inner = (src, opts) => mathHTML(src, opts).replace(/^<span class="math[^"]*">/, '').replace(/<\/span>$/, '');

test('formule : variables en italique, nombres à virgule, relations', () => {
  assert.equal(inner('0,75 i \\ge 1'), '<span class="mn">0,75</span><i>i</i><span class="mo rel">≥</span><span class="mn">1</span>');
  assert.equal(inner('a - b'), '<i>a</i><span class="mo bin">−</span><i>b</i>');
  assert.match(mathHTML('x'), /^<span class="math display">/);
  assert.match(mathHTML('x', { display: false }), /^<span class="math">/);
});

test('formule : indices, exposants, repères de plusieurs lettres', () => {
  assert.equal(inner('S_h'), '<i>S</i><sub><i>h</i></sub>');
  assert.equal(inner('f_{chaud}'), '<i>f</i><sub><span class="mt">chaud</span></sub>');
  assert.equal(inner('x^2'), '<i>x</i><sup><span class="mn">2</span></sup>');
  // indice et exposant sur la même base : superposés
  assert.equal(inner('S_t^2'), '<i>S</i><span class="ss"><sup><span class="mn">2</span></sup><sub><i>t</i></sub></span>');
  assert.equal(inner('\\sigma_3'), '<i>σ</i><sub><span class="mn">3</span></sub>');
});

test('formule : fractions, racines, groupes entre parenthèses', () => {
  assert.equal(
    inner('\\frac{P D_e}{4 e_n}'),
    '<span class="frac"><span class="num"><i>P</i><i>D</i><sub><i>e</i></sub></span><span class="den"><span class="mn">4</span><i>e</i><sub><i>n</i></sub></span></span>',
  );
  const root = inner('\\sqrt{a^2 + b^2}');
  assert.match(root, /^<span class="sqrt"><svg class="rad"/);
  assert.match(root, /<span class="radicand"><i>a<\/i><sup>.*<\/sup><span class="mo bin">\+<\/span><i>b<\/i><sup>.*<\/sup><\/span><\/span>$/);
  // l'exposant placé après une parenthèse s'applique au groupe
  assert.equal(inner('(a + b)^2'), '<span class="mg"><span class="mf">(</span><i>a</i><span class="mo bin">+</span><i>b</i><span class="mf">)</span></span><sup><span class="mn">2</span></sup>');
  // parenthèses hautes autour d'une fraction
  assert.match(inner('(\\frac{a}{b})'), /^<span class="mg"><span class="mf tall">\(<\/span>/);
});

test('formule : texte droit, fonctions, caractères protégés', () => {
  assert.equal(inner('\\text{à l’intrados des coudes}'), '<span class="mt">à l’intrados des coudes</span>');
  assert.equal(inner('\\max(1 ; 2)'), '<span class="mt fn">max</span><span class="mg"><span class="mf">(</span><span class="mn">1</span><span class="mo sep">;</span><span class="mn">2</span><span class="mf">)</span></span>');
  assert.equal(inner('a < b'), '<i>a</i><span class="mo rel">&lt;</span><i>b</i>');
  assert.equal(inner('\\text{<b>}'), '<span class="mt">&lt;b&gt;</span>');
});

test('texte avec formules entre $ … $', () => {
  assert.equal(mathTextHTML('$M_B$ : moment <du> séisme'), '<span class="math"><i>M</i><sub><i>B</i></sub></span> : moment &lt;du&gt; séisme');
  assert.equal(mathTextHTML('sans formule'), 'sans formule');
});

test('codes : chaque équation, épaisseur et cumul a son écriture mathématique', () => {
  const clean = (html, what) => {
    // rien de la notation ne doit subsister dans le rendu : commande inconnue, accolade, indice non traité
    assert.doesNotMatch(html, /[\\{}_^$]/, `${what} : ${html}`);
  };
  for (const code of codes.list()) {
    assert.ok(code.equations?.length, `${code.id} : équations`);
    for (const q of code.equations) {
      assert.ok(Array.isArray(q.math) && q.math.length, `${code.id} ${q.ref} : formule`);
      assert.ok(q.formula, `${code.id} ${q.ref} : formule en texte (note de calcul)`);
      for (const f of q.math) clean(mathHTML(f), `${code.id} ${q.ref}`);
      for (const f of q.where ?? []) clean(mathHTML(f, { display: false }), `${code.id} ${q.ref} (avec)`);
      clean(mathTextHTML(q.name), `${code.id} ${q.ref} (intitulé)`);
      if (q.note) clean(mathTextHTML(q.note), `${code.id} ${q.ref} (note)`);
    }
    if (code.thickness) {
      assert.ok(code.thickness.math?.length, `${code.id} : épaisseur`);
      for (const f of [...code.thickness.math, ...(code.thickness.where ?? [])]) clean(mathHTML(f), `${code.id} épaisseur`);
    }
    const model = exampleModel();
    model.code = { ...model.code, id: code.id };
    const rows = code.combinations({ model });
    assert.ok(rows.length >= 3, `${code.id} : cumuls`);
    for (const r of rows) {
      assert.ok(r.allowMath, `${code.id} ${r.eq} : admissible`);
      assert.ok(r.allow && r.loads, `${code.id} ${r.eq} : texte (note de calcul)`);
      clean(mathHTML(`\\le ${r.allowMath}`, { display: false }), `${code.id} ${r.eq} (admissible)`);
      if (r.loadsMath) clean(mathTextHTML(r.loadsMath), `${code.id} ${r.eq} (chargements)`);
    }
  }
});
