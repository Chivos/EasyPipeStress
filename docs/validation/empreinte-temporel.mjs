// Empreinte exacte des résultats du solveur temporel, pour vérifier qu'une modification du code ne
// change aucun résultat (refactorisation, nettoyage) ou pour voir lesquels elle change.
//
//   node docs/validation/empreinte-temporel.mjs [dépôt] [exemples séparés par des virgules] > empreinte.txt
//
// Lancer sur les deux versions (par exemple main dans un `git worktree`, puis la branche), puis
// comparer les deux fichiers avec `diff`. Une ligne par exemple (et par variante : amortissement des
// spectres séparé, 7 jeux, module à chaud) : empreinte de tous les cas de charge, de la vérification
// et des avertissements, nombres à 17 chiffres, temps de calcul exclus. Les tirages étant à graine
// fixe, deux versions équivalentes donnent les mêmes empreintes, au bit près. Compter quelques
// minutes : chaque exemple est calculé avec le solveur temporel.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(process.argv[2] ?? '.');
const only = process.argv[3]?.split(',');
const load = (p) => import(pathToFileURL(`${root}/src/${p}`).href);
const [{ normalizeModel }, { runAnalysis }, { EXAMPLES }] = await Promise.all([load('core/model.js'), load('analysis.js'), load('core/examples.js')]);

/** Valeur sérialisable et stable : clés triées, nombres à 17 chiffres, tableaux typés hachés. */
const stable = (v, depth = 0) => {
  if (v == null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v.toPrecision(17) : String(v);
  if (typeof v === 'function') return 'fn';
  if (ArrayBuffer.isView(v)) return createHash('sha1').update(Buffer.from(v.buffer, v.byteOffset, v.byteLength)).digest('hex');
  if (Array.isArray(v)) return v.map((x) => stable(x, depth + 1));
  if (depth > 12) return '…';
  const o = {};
  for (const k of Object.keys(v).sort()) if (k !== 'timing' && k !== 'ms') o[k] = stable(v[k], depth + 1);
  return o;
};

const seismic = (m, f) => m.loadCases.filter((lc) => lc.type === 'seismic').forEach(f);
const variants = [
  ...EXAMPLES.map((e) => [e.id, (m) => m]),
  ['dn150+amortissement-spectres-5', (m) => (seismic(m, (lc) => ((lc.damping = 2), (lc.fitDamping = 5))), m)],
  ['dn150+7-jeux', (m) => ((m.settings.accelerograms = 7), m)],
  ['dn150+module-chaud', (m) => ((m.settings.modalModulus = 'hot'), m)],
];

for (const [id, tweak] of variants) {
  const ex = EXAMPLES.find((e) => e.id === id.split('+')[0]);
  if (only && !only.includes(id) && !only.includes(ex.id)) continue;
  const m = tweak(normalizeModel(ex.build()));
  if (!m.loadCases.some((lc) => lc.type === 'seismic')) continue;
  m.settings.solver = 'transient';
  let line;
  try {
    const r = runAnalysis(m);
    const all = stable({ cases: r.cases.map((c) => ({ ...c, modal: undefined, modalSets: undefined })), check: r.check, warnings: r.warnings });
    line = createHash('sha1').update(JSON.stringify(all)).digest('hex');
  } catch (e) {
    line = `erreur : ${e.message}`;
  }
  console.log(`${id.padEnd(32)} ${line}`);
}
