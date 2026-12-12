// Tracé des tubes en volume (vue 3D, src/ui/viewer.js) : chaque tronçon d'une ligne est peint.
// Issue 86 : après la correction des coudes vus dans l'axe (issue 81), des tronçons presque dans
// l'axe de vue n'étaient plus peints (déformée affichée : tubes droits découpés en petits tronçons).
import test from 'node:test';
import assert from 'node:assert/strict';

// le module n'utilise le document que pour lire une couleur
globalThis.document ??= { createElement: () => ({ getContext: () => ({ fillStyle: '#000' }) }) };
const { Viewer } = await import('../src/ui/viewer.js');

/** Contexte de dessin qui enregistre les chemins remplis et les découpes. */
function recorder() {
  const ops = [];
  let path = [];
  let clip = null;
  const stack = [];
  return {
    ops,
    set fillStyle(v) {},
    beginPath: () => (path = []),
    moveTo: (x, y) => path.push([x, y]),
    lineTo: (x, y) => path.push([x, y]),
    closePath: () => {},
    fill: () => ops.push({ poly: path.slice(), clip }),
    clip: () => (clip = path.slice()),
    save: () => stack.push(clip),
    restore: () => (clip = stack.pop() ?? null),
  };
}
const inside = (p, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** Points (x, y, profondeur) : tronçon long à l'écran, puis `run` tronçons presque dans l'axe de vue. */
function line(run, arc) {
  const scr = [[0, 0, 0], [400, 0, 0]];
  for (let k = 1; k <= run; k++) scr.push([400 + 10 * k, 4 * k, 30 * k]); // |cos| ≈ 0,94 sur l'axe de vue
  const arcSeg = scr.slice(1).map((_, k) => k > 0 && arc);
  return { scr, colors: scr.slice(1).map(() => '#556677'), arcSeg };
}

function check(name, { scr, colors, arcSeg }) {
  const prims = Viewer.prototype.chainPrims.call({ frame: { s: 1 } }, scr, colors, 100, arcSeg);
  assert.equal(prims.length, scr.length - 1, `${name} : une primitive par tronçon`);
  let clipped = 0;
  prims.forEach((p, k) => {
    const ctx = recorder();
    p.draw(ctx);
    assert.ok(ctx.ops.length > 0, `${name}, tronçon ${k} : rien n'est rempli`);
    const clip = ctx.ops[0].clip;
    if (!clip) return;
    clipped++;
    // tronçon ombré par les bandes d'un voisin, dans son contour : tout le contour est peint
    const c = clip.reduce((a, q) => [a[0] + q[0] / clip.length, a[1] + q[1] / clip.length], [0, 0]);
    for (const q of clip) {
      const r = [c[0] + 0.95 * (q[0] - c[0]), c[1] + 0.95 * (q[1] - c[1])];
      assert.ok(ctx.ops.some((o) => inside(r, o.poly)), `${name}, tronçon ${k} : point ${r.map(Math.round)} du contour non peint`);
    }
  });
  return clipped;
}

test('tube droit découpé, presque dans l’axe de vue (déformée) : ombré dans sa propre direction, peint', () => {
  // issue 86 : 40 tronçons droits vus presque en bout, loin de leur voisin non vu en bout
  assert.equal(check('tube droit', line(40, false)), 0);
});

test('arc de coude presque dans l’axe de vue : bandes du voisin, contour entièrement peint même loin de lui', () => {
  // longue suite de tronçons d'arc vus en bout : leurs bandes sont celles du tronçon voisin,
  // tracées autour de chacun d'eux (avant correction, seulement autour du voisin)
  assert.equal(check('arc', line(40, true)), 40);
});
