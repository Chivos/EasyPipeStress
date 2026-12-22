// Cas « NL-ADAMOS » : solveur temporel de l'application face à la méthode ADAMOS de PIPESTRESS (carte PACC).
//
// Trois calculs sont mis en regard, grandeur par grandeur :
//   - PIPESTRESS : listings/nl-adamos.json, relevé des sorties par lire-listing.mjs ;
//   - application : modèles jumeaux nl-adamos.json et nl-adamos-2.json ;
//   - émulation : emulation-adamos.mjs, avec les masses et raideurs de l'application, mais une autre
//     méthode de calcul (modes recalculés). Elle sépare l'effet du modèle de celui de la méthode.
//
// Usage : node docs/validation/comparaison-adamos.mjs (réécrit comparaison-adamos.md)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runAnalysis } from '../../src/analysis.js';
import { emulateAdamos } from './emulation-adamos.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const load = (name) => JSON.parse(fs.readFileSync(`${HERE}${name}`, 'utf8'));
export const listing = () => load('listings/nl-adamos.json');

/** Calculs comparés : modèle, relevé, amortissement (%), coupure de l'émulation (Hz). */
export const RUNS = {
  linear: { model: 'nl-adamos.json', run: 'lineaire', damping: 5, cutoff: 100, stops: false },
  stops: { model: 'nl-adamos.json', run: 'butees', damping: 5, cutoff: 300 },
  stops100: { model: 'nl-adamos.json', run: 'butees-100hz', damping: 5, cutoff: 100 },
  lowDamping: { model: 'nl-adamos.json', run: 'butees-100hz-amortissement-0.5', damping: 0.5, cutoff: 100 },
  rests: { model: 'nl-adamos-2.json', run: 'appuis', damping: 5, cutoff: 300, weight: true },
};

/** Points comparés : numéro dans le jeu de données → nœud du maillage de l'application. */
const POINTS = { 10: '10', 20: '20', 30: '30A', 31: '30B', 40: '40', 50: '50A', 51: '50B', 60: '60', 70: '70' };
const SUPPORTS = { 10: 'PF1', 70: 'PF2', 20: ['A1', 'B1'], 40: ['A2', 'B2'], 60: ['A3', 'B3'] };

/** Grandeurs relevées : { id, group, unit, reference, k: rangs dans le vecteur des réponses, scale }. */
function quantities(result, reference, rests) {
  const { nodes, elements, supports } = result.mesh;
  const node = (label) => nodes.findIndex((n) => n.label === label);
  const firstElement = nodes.length * 6, firstSupport = firstElement + elements.length * 12;
  const out = [];
  for (const p of ['20', '31', '40', '51', '60']) {
    reference.disp[p].slice(0, 3).forEach((v, a) => out.push({ id: `${p} D${'XYZ'[a]}`, group: 'D', unit: 'mm', reference: v, k: [node(POINTS[p]) * 6 + a], scale: 1 }));
  }
  for (const s of reference.supports) {
    const label = s.type === 'ANCHOR' ? SUPPORTS[s.point] : SUPPORTS[s.point][s.type === 'GAP-RSTNT.' && !rests ? 1 : 0];
    const k = firstSupport + supports.findIndex((x) => x.label === label) * 6;
    s.F.forEach((v, a) => v && out.push({ id: `${label} F${'XYZ'[a]}`, group: 'F', unit: 'kN', reference: v / 1e3, k: [k + a], scale: 1e3 }));
    s.M?.forEach((v, a) => v && out.push({ id: `${label} M${'XYZ'[a]}`, group: 'M', unit: 'kN·m', reference: v / 1e3, k: [k + 3 + a], scale: 1e6 }));
  }
  const seen = new Set();
  for (const e of reference.reports['R-3b.1']) {
    for (const [p, v] of [[e.a, e.A], [e.b, e.B]]) {
      if (!POINTS[p] || seen.has(p)) continue;
      seen.add(p);
      const n = node(POINTS[p]), i = elements.findIndex((x) => x.n1 === n || x.n2 === n), side = elements[i].n1 === n ? 0 : 1;
      out.push({ id: `Moment en ${p}`, group: 'M', unit: 'kN·m', reference: Math.hypot(...v.slice(3, 6)) / 1e3, k: [3, 4, 5].map((a) => firstElement + i * 12 + side * 6 + a), scale: 1e6 });
    }
  }
  return out;
}

/** Une ligne par grandeur : référence, application et émulation, dans la même unité ; les valeurs négligeables sont écartées. */
export function compare(name, { emulate = true, listed = listing() } = {}) {
  const { model: file, run, damping, cutoff, stops = true, weight = false } = RUNS[name];
  const model = load(file);
  if (!stops) model.components = model.components.filter((c) => !(c.type === 'support' && c.gap));
  model.loadCases.find((c) => c.type === 'seismic').damping = damping;
  const result = runAnalysis(model);
  const seismic = result.cases.find((c) => c.type === 'seismic'), dead = result.cases.find((c) => c.type === 'weight');
  const rows = quantities(result, listed.runs[run], weight);
  const picks = rows.flatMap((r) => r.k);
  const nodes = result.mesh.nodes.length * 6, elements = result.mesh.elements.length * 12;
  const read = (c, k) => (k < nodes ? c.u[k] : k < nodes + elements ? c.elemForces[k - nodes] : c.supportLoads[k - nodes - elements]);
  // avec le poids, la référence est le total : le poids s'ajoute aux variations extrêmes, avec son signe
  const start = (k) => (weight ? read(dead, k) : 0);
  const total = (k, lo, hi) => Math.max(Math.abs(start(k) + lo), Math.abs(start(k) + hi));
  const signed = seismic.extremes?.[0];
  const app = (k) => (signed ? total(k, read(signed.lo, k), read(signed.hi, k)) : Math.abs(read(seismic, k)));
  const e = emulate ? emulateAdamos({ model, result, picks, cutoff }) : null;
  const byPick = new Map(picks.map((k, i) => [k, i]));
  const emulated = (k) => total(k, ...e.range[byPick.get(k)]);
  const top = {};
  for (const r of rows) top[r.group] = Math.max(top[r.group] ?? 0, r.reference);
  return rows.filter((r) => r.reference > 0.03 * top[r.group]).map(({ id, group, unit, reference, k, scale }) => ({
    id, group, unit, reference,
    app: Math.hypot(...k.map(app)) / scale,
    emulated: e ? Math.hypot(...k.map(emulated)) / scale : null,
  }));
}

export const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

// ---------------------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------------------

const fr = (x, d) => x.toFixed(d).replace('.', ',').replace('-', '−');
const digits = (x) => (x >= 100 ? 1 : x >= 10 ? 2 : 3);
const gap = (a, b) => {
  const s = fr(100 * (a / b - 1), 1);
  return `${/^−?0,0$/.test(s) ? '0,0' : s[0] === '−' ? s : `+${s}`} %`;
};

function table(rows) {
  return ['| Grandeur | Unité | PIPESTRESS | Application | Écart | Émulation | Écart |', '|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.id} | ${r.unit} | ${fr(r.reference, digits(r.reference))} | ${fr(r.app, digits(r.app))} | ${gap(r.app, r.reference)} | ${fr(r.emulated, digits(r.emulated))} | ${gap(r.emulated, r.reference)} |`), ''].join('\n');
}

function sheet(results, listed) {
  const of = (name, id) => results[name].find((r) => r.id === id);
  const span = (name, ids, key = 'app') => {
    const g = ids.map((id) => 100 * (of(name, id)[key] / of(name, id).reference - 1)).sort((a, b) => a - b);
    const s = (x) => (Math.abs(x) < 0.5 ? '0' : `${x > 0 ? '+' : ''}${fr(x, 0)}`);
    return s(g[0]) === s(g.at(-1)) ? `${s(g[0])} %` : `${s(g[0])} à ${s(g.at(-1))} %`;
  };
  const middle = (name, key) => `${fr(median(results[name].map((r) => 100 * Math.abs(r[key] / r.reference - 1))), 1)} %`;
  const line = (label, name, ids) => `| ${label} | ${span(name, ids)} | ${span(name, ids, 'emulated')} |`;
  const all = (name) => `| Écart médian, toutes grandeurs | ${middle(name, 'app')} | ${middle(name, 'emulated')} |`;
  const failures = listed.failures.map((f) => `| ${f.stiffness} | ${f.weight === '1 g' ? 'accélération de 1 g' : 'effort limite `L2`'} | ${f.settings.replace(/\b(IT|HD|ID)=([\d.]+)/g, '`$1=$2`')} | ${fr(f.stopped, f.stopped < 1 ? 3 : 1)} |`);
  return `# Cas « NL-ADAMOS » — comparaison avec la méthode ADAMOS

Solveur temporel de l’application face à la carte \`PACC\` de PIPESTRESS, sur les mêmes accélérations. Modèle, jeux de données et marche à suivre : [nl-adamos-valeurs-attendues.md](nl-adamos-valeurs-attendues.md). Fiche écrite par \`comparaison-adamos.mjs\` à partir de \`listings/nl-adamos.json\`.

- **Application** : solveur temporel.
- **Émulation** : méthode ADAMOS programmée d’après sa description (\`emulation-adamos.mjs\`), avec les masses et raideurs de l’application.

Dans les trois calculs, le taux d’amortissement s’applique aux modes de la configuration du moment, contacts compris. Jusqu’en décembre 2026, l’application l’appliquait aux modes de la configuration de départ ; c’est cette comparaison qui a fait changer la règle (THEORIE § 8.3).

## 1. Conclusions

**Sans contact, l’application est validée** : ${middle('linear', 'app')} d’écart médian sur les déplacements, réactions et moments.

**Avec contacts, l’application est validée à 5 % d’amortissement** : ${middle('stops', 'app')} d’écart médian sur les butées à jeu et ${middle('rests', 'app')} sur les appuis simples qui décollent. L’émulation, par une méthode différente, donne les mêmes valeurs.

| Butées à jeu, 5 % | Application | Émulation |
|---|---|---|
${line('Efforts sur les butées B1, B2, B3', 'stops', ['B1 FY', 'B2 FX', 'B3 FY'])}
${line('Efforts horizontaux aux ancrages', 'stops', ['PF1 FX', 'PF1 FY', 'PF2 FX', 'PF2 FY'])}
${line('Déplacements horizontaux', 'stops', ['20 DY', '40 DX', '40 DY', '51 DY', '60 DY'])}
${all('stops')}

| Appuis simples qui décollent, 5 % | Application | Émulation |
|---|---|---|
${line('Effort total sur les appuis A1, A2, A3', 'rests', ['A1 FZ', 'A2 FZ', 'A3 FZ'])}
${line('Soulèvement au point 40', 'rests', ['40 DZ'])}
${line('Effort vertical aux ancrages', 'rests', ['PF1 FZ', 'PF2 FZ'])}
${all('rests')}

1. **Effet de la nouvelle règle d’amortissement.** Avec l’ancienne, l’application majorait les efforts de choc sur les butées (+14 à +19 %) et minorait les appuis qui décollent : effort total −26 à −36 %, soulèvement −29 %, effort vertical aux ancrages −61 %.
2. **Moments au droit des supports à contact** : l’application dépasse PIPESTRESS de ${span('stops', ['Moment en 20', 'Moment en 60'])} aux points 20 et 60 avec les modes jusqu’à 300 Hz, et de ${span('stops100', ['Moment en 20', 'Moment en 60'])} jusqu’à 100 Hz ; l’émulation aussi. L’écart diminue quand PIPESTRESS garde plus de modes : il vient vraisemblablement de sa troncature modale, qui arrondit la pointe de moment sous un effort concentré. Même constat aux trois appuis simples (${span('rests', ['Moment en 20', 'Moment en 40', 'Moment en 60'])}). Aux autres points, les moments de l’application concordent à 2 % près.
3. **Petits efforts verticaux aux ancrages** : ${span('rests', ['PF1 FZ', 'PF2 FZ'])} au passage 2, et leur moment MY. L’émulation s’en écarte dans le même sens (${span('rests', ['PF1 FZ', 'PF2 FZ'], 'emulated')}).
4. **À 0,5 % d’amortissement, un seul signal ne permet pas de comparer.** L’application s’écarte de ${span('lowDamping', ['B1 FY', 'B2 FX', 'B3 FY'])} sur les butées, l’émulation de ${span('lowDamping', ['B1 FY', 'B2 FX', 'B3 FY'], 'emulated')}. Les chocs répétés sont alors chaotiques : multiplier le séisme par 1,0001 fait passer l’effort sur B1 de 25 à 34 kN, et pour des variations de 0,5 % au plus il va de 25 à 43 kN (24 à 48 kN avec l’ancienne règle). À 5 %, il varie de moins de 1 %. D’où l’intérêt de plusieurs jeux d’accélérogrammes.

## 2. Passage 0 — linéaire, sans butée

${table(results.linear)}
## 3. Passage 1 — butées à jeu

PIPESTRESS : modes jusqu’à 300 Hz, tolérances élargies.

${table(results.stops)}
Avec les modes jusqu’à 100 Hz seulement :

${table(results.stops100)}
Amortissement de 0,5 %, modes jusqu’à 100 Hz :

${table(results.lowDamping)}
## 4. Passage 2 — appuis simples

PIPESTRESS : poids appliqué par 1 g vertical, puis séisme ; modes jusqu’à 300 Hz, tolérances élargies. Les valeurs sont des totaux, poids compris. Dans l’application et l’émulation, le poids est ajouté aux variations extrêmes avec son signe.

${table(results.rests)}
## 5. Convergence de la carte \`PACC\`

- **Butées à jeu** : tous les réglages aboutissent, sauf 300 Hz avec les tolérances par défaut (arrêt à 3,8 s). Élargir les tolérances à 100 Hz ne change les efforts que de 0,1 % au plus.
- **Appuis simples** : seuls deux réglages sur ${failures.length + 2} aboutissent, tous deux avec des appuis de 50 kN/mm, le poids appliqué par 1 g, les modes jusqu’à 300 Hz et des tolérances élargies (\`IT=999 E1=0.001 E2=1. E3=.00001 E4=10000.\`), sans ou avec \`HD=150.\`. Le second donne des efforts d’appui de 2 à 4 % plus grands.

| Raideur des appuis (kN/mm) | Poids | Réglages | Arrêt à (s) |
|---|---|---|---|
${failures.join('\n')}
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const listed = listing();
  const results = Object.fromEntries(Object.keys(RUNS).map((name) => [name, compare(name, { listed })]));
  fs.writeFileSync(`${HERE}comparaison-adamos.md`, sheet(results, listed));
  console.log('comparaison-adamos.md');
}
