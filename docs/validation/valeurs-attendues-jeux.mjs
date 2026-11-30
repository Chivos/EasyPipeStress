// Fiche des valeurs attendues du cas de comparaison « NL-JEUX-SEISME » (nl-jeux-seisme.fre).
//
// Trois essais dans un seul jeu de données, sur la géométrie du cas « NL-APPUI-JEU » :
//  1. jeux différents de chaque côté, butée à un seul sens, appui placé sous le tube, bridage ;
//  2. séisme spectral sur le modèle à supports non linéaires (supports comptés actifs, sans jeu) ;
//  3. analyse modale au module du cas de référence à 300 °C (carte FREQ, champ RF).
// Le modèle jumeau est construit ici à partir de l'exemple « Cas non linéaire » de l'application ;
// il est aussi écrit dans nl-jeux-seisme.json, à ouvrir dans l'application (bouton Ouvrir).
//
// Usage : node docs/validation/valeurs-attendues-jeux.mjs   (réécrit la fiche .md et le modèle .json)
import fs from 'node:fs';
import { normalizeModel } from '../../src/core/model.js';
import { nonlinearSupports } from '../../src/core/examples.js';
import { runAnalysis } from '../../src/analysis.js';
import { buildContacts } from '../../src/fem/contact.js';
import { solveContactState } from '../../src/fem/nonlinear.js';
import { weightLoads } from '../../src/loads/weight.js';
import { thermalLoads, hotMesh } from '../../src/loads/thermal.js';

// points du jeu de données ↔ nœuds de l'application
const POINTS = [
  ['10', '10', 'ancrage PF1'],
  ['20', '20A', 'début du coude 1'],
  ['21', '20B', 'fin du coude 1'],
  ['30', '30', 'supports B1 et B2'],
  ['40', '40A', 'début du coude 2'],
  ['41', '40B', 'fin du coude 2'],
  ['50', '50', 'supports B3 et B4'],
  ['60', '60', 'ancrage PF2'],
];
// supports : repère, nœud, direction, jeu « côté − / côté + » (mm), description
const SUPPORTS = [
  ['B1', '30', 'DZ', '0/2', 'appui sous le tube (jeu nul) et bridage à 2 mm au-dessus'],
  ['B2', '30', 'DX', '-/4', 'butée du seul côté +X, à 4 mm ; libre vers −X'],
  ['B3', '50', 'DZ', '3/-', 'appui placé 3 mm sous le tube ; libre vers le haut'],
  ['B4', '50', 'DX', '2/8', 'butée suivant X : jeu de 2 mm côté −X, de 8 mm côté +X'],
];
// spectre de l'essai : fréquence (Hz), accélération (g), interpolation linéaire, les trois directions
const SPECTRUM = [[0.5, 0.1], [3, 0.6], [12, 0.6], [25, 0.25], [33, 0.2], [100, 0.2]];
const E_COLD = 203000;
const E_HOT = 184000; // P265GH à 300 °C
const K_E = E_COLD / E_HOT;
const n = (v, d = 3) => {
  const s = v.toFixed(d);
  return /^-0\.?0*$/.test(s) ? s.slice(1) : s;
};

/**
 * Modèle jumeau.
 * @param swap     côtés − et + de tous les jeux échangés (ce que donnerait une convention inversée)
 * @param only     ne garder que ces supports intermédiaires
 * @param bilateral supports sans jeu, solveur linéaire (cas LCAS, modal)
 * @param hot      module à 300 °C à toute température (modal et séisme au module à chaud)
 */
function twin({ swap = false, only = null, bilateral = false, hot = false } = {}) {
  const m = nonlinearSupports({ friction: 0 });
  m.meta.title = 'Cas « NL-JEUX-SEISME » – jeux dissymétriques, butées à un seul sens, séisme';
  m.meta.notes =
    'Modèle jumeau du jeu de données docs/validation/nl-jeux-seisme.fre. Solveur non linéaire. P265GH, 300 °C, 3 MPa, eau, sans calorifuge. ' +
    'Supports de raideur 1000 kN/mm : B1 appui et bridage (0/2), B2 butée du côté +X (−/4), B3 appui 3 mm sous le tube (3/−), B4 butée X à jeux 2/8. ' +
    'Séisme : spectre d’essai identique dans les trois directions, SRSS, sans masse manquante, modes jusqu’à 100 Hz.';
  m.components = m.components.filter((c) => c.type !== 'support' || c.kind === 'anchor');
  for (const [label, node, dofs, gap] of SUPPORTS) {
    if (only && !only.includes(label)) continue;
    const g = swap ? gap.split('/').reverse().join('/') : gap;
    m.components.push({ type: 'support', node, kind: 'custom', dofs, stiffness: 1e6, gap: bilateral ? '' : g, preload: '', imposed: '', friction: '', label });
  }
  const seis = m.loadCases.find((c) => c.type === 'seismic');
  Object.assign(seis, {
    method: 'spectral', dampingLaw: 'constant', damping: 5, cutoff: 100, maxModes: 300, modal: 'SRSS', directional: 'SRSS', rigid: 'none', interp: 'linear', sameHorizontal: true, missingMass: false,
    levels: ['B', 'C', 'D'].map((level) => ({ level, enabled: true, factor: 1 })),
    spectra: Object.fromEntries(['X', 'Y', 'Z'].map((d) => [d, { factor: 1, points: SPECTRUM.map((q) => [...q]) }])),
  });
  if (bilateral) m.settings.solver = 'linear';
  if (hot) for (const mat of m.materials) for (const row of mat.table) row.E = E_HOT;
  return m;
}

/** États réels : poids seul à froid (cas 100), poids + dilatation au module à chaud (cas 101). */
function compute(opt = {}) {
  const model = normalizeModel(twin(opt));
  const r = runAnalysis(model);
  const { mesh, sys } = r;
  const wl = weightLoads(sys, model.loadCases.find((c) => c.type === 'weight'));
  const mh = hotMesh(mesh);
  const tl = thermalLoads(mh, model, model.loadCases.find((c) => c.type === 'thermal'));
  const add = (a, b) => a.map((fa, i) => (fa && b[i] ? fa.map((v, k) => v + b[i][k]) : fa ?? b[i]));
  const { contacts, baseSprings } = buildContacts(mesh);
  const cold = solveContactState({ mesh, loads: wl, contacts, baseSprings, name: 'W' });
  const service = solveContactState({ mesh: mh, loads: { F: wl.F, elemEq: add(wl.elemEq, tl.elemEq), imposed: tl.imposed }, contacts, baseSprings, guess: cold.zones, name: 'W+T1' });
  return { model, r, mesh, contacts, cold, service };
}

function sheet() {
  const S = compute();
  const X = compute({ swap: true }); // convention des côtés inversée
  const hot = runAnalysis(normalizeModel(twin({ hot: true }))); // modal et séisme au module à chaud
  const lin = runAnalysis(normalizeModel(twin({ bilateral: true })));
  const linHotB1 = runAnalysis(normalizeModel(twin({ bilateral: true, hot: true, only: ['B1'] }))); // supports dans leur état à froid
  const out = [];
  const p = (...a) => out.push(...a);
  const idx = (mesh, l) => mesh.nodeIndex.get(l);
  const end = (mesh, l) => {
    const nd = idx(mesh, l);
    const ie = mesh.elements.findIndex((e) => e.n1 === nd || e.n2 === nd);
    return ie * 12 + (mesh.elements[ie].n1 === nd ? 0 : 6);
  };
  const moment = (st, o) => Math.hypot(st.elemForces[o + 3], st.elemForces[o + 4], st.elemForces[o + 5]) / 1e6;
  const dispTable = (mesh, list, digits = 3) => {
    p(`| Point | ${list.map(([t]) => `${t} DX | DY | DZ`).join(' | ')} |`, `|---|${list.map(() => '---:|---:|---:|').join('')}`);
    for (const [ps, l] of POINTS) p(`| ${ps} | ${list.map(([, st]) => [0, 1, 2].map((k) => n(st.u[idx(mesh, l) * 6 + k], digits)).join(' | ')).join(' | ')} |`);
    p('');
  };
  const supTable = (mesh, list) => {
    for (const [t, st] of list) {
      p(`${t} :`, '', '| Support | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |', '|---|---:|---:|---:|---:|---:|---:|');
      mesh.supports.forEach((s, k) => {
        const point = POINTS.find((x) => x[1] === mesh.nodes[s.node].label)[0];
        p(`| ${s.label} (point ${point}) | ${[0, 1, 2].map((d) => n(st.supportLoads[k * 6 + d] / 1e3)).join(' | ')} | ${[3, 4, 5].map((d) => (s.kind === 'anchor' ? n(st.supportLoads[k * 6 + d] / 1e6) : '–')).join(' | ')} |`);
      });
      p('');
    }
  };
  /** État d'un contact : déplacement suivant sa direction, effort de la tuyauterie sur le support. */
  const contactOf = (T, st, label) => {
    const k = T.contacts.findIndex((c) => T.mesh.supports[c.support].label === label);
    const c = T.contacts[k];
    const d = [0, 1, 2].reduce((s, a) => s + c.dir[a] * st.u[c.node * 6 + a], 0);
    return { d, force: st.states[k].force, axis: 'XYZ'[c.dir.findIndex((v) => Math.abs(v) > 0.5)] };
  };
  const stateText = (T, st, label) => {
    const { d, force, axis } = contactOf(T, st, label);
    if (Math.abs(force) < 1) return `ouvert (D${axis} = ${n(d, 2)} mm), effort nul`;
    return `**en contact côté ${d < 0 ? '−' : '+'}${axis}** (D${axis} = ${n(d, 2)} mm), ${n(Math.abs(force) / 1e3)} kN`;
  };

  p('# Cas « NL-JEUX-SEISME » — valeurs attendues', '');
  p('Valeurs calculées par EasyPipeStress (solveur non linéaire, RCC-M, module à chaud pour la dilatation) sur le modèle jumeau du jeu de données `nl-jeux-seisme.fre`. Le modèle est fourni dans `nl-jeux-seisme.json` (bouton Ouvrir de l’application).', '');
  p('Le jeu de données regroupe trois essais :', '');
  p('1. **Jeux dissymétriques** (§ 2 et 3) : la convention des côtés − et + d’un jeu, qui n’a encore été comparée à rien.');
  p('2. **Séisme sur le modèle à supports non linéaires** (§ 6) : en dynamique, les supports sont-ils tous comptés actifs et sans jeu ?');
  p('3. **Module de l’analyse modale** (§ 5) : la carte `FREQ` désigne le cas 2, à 300 °C ; les fréquences suivent-elles le module à chaud ?', '');

  p('## 1. Modèle', '');
  p('- Tube DN200 219,1 × 8,18 mm, P265GH, plein d’eau, sans calorifuge ; 300 °C, 3 MPa ; pesanteur suivant −Z.');
  p('- Tracé identique à celui du cas « NL-APPUI-JEU » : ancrage PF1 (0 ; 0 ; 0), montée de 3 m suivant +Z, coude R = 305 mm, 6 m suivant +X, coude R = 305 mm, 5 m suivant +Y, ancrage PF2.');
  p('- Quatre supports de raideur 1000 kN/mm, sans frottement :', '');
  p('| Support | Point | Direction | Jeu côté − / côté + (mm) | Rôle | Carte du jeu de données |', '|---|---|---|---|---|---|');
  const cards = { B1: 'NRST PT=30 DZ=1 … D1=0. K1=1000. D2=2. K4=1000.', B2: 'NRST PT=30 DX=1 … D1=0. K1=0. D2=4. K4=1000.', B3: 'NRST PT=50 DZ=1 … D1=-3. K1=1000.', B4: 'NRST PT=50 DX=1 … D1=-2. K1=1000. D2=8. K4=1000.' };
  for (const [label, node, dofs, gap, role] of SUPPORTS) p(`| ${label} | ${node} | ${dofs.slice(1)} | ${gap.replace('-', '−').replace('/', ' / ')} | ${role} | \`${cards[label]}\` |`);
  p('', 'Dans l’application, ces jeux se saisissent dans la colonne « Jeu » des réglages avancés : `0/2`, `-/4`, `3/-`, `2/8`. Le côté + est celui des coordonnées globales croissantes.', '');
  p('| Point du jeu de données | Nœud EasyPipeStress | Position |', '|---|---|---|');
  for (const [ps, l, d] of POINTS) p(`| ${ps} | ${l} | ${d} |`);
  p('', 'Conventions : déplacements en mm dans le repère global ; efforts exercés **par la tuyauterie sur le support**, repère global.', '');

  p('## 2. Essai 1 — ce que les jeux doivent montrer', '');
  p('Chaque support change d’état entre le poids seul et le service :', '');
  p('| Support | Cas 100 (poids seul, 20 °C) | Cas 101 (poids + dilatation, 300 °C) |', '|---|---|---|');
  for (const [label] of SUPPORTS) p(`| ${label} | ${stateText(S, S.cold, label)} | ${stateText(S, S.service, label)} |`);
  p('', `Itérations (calculs complets) : ${S.cold.iterations} pour le cas 100, ${S.service.iterations} pour le cas 101.`, '');
  p('Pour reconnaître une convention de côtés inversée, voici ce que donnerait le même calcul en échangeant les côtés − et + de chaque jeu (2/0, 4/−, −/3, 8/2) :', '');
  p('| Support | Cas 100, côtés échangés | Cas 101, côtés échangés |', '|---|---|---|');
  for (const [label] of SUPPORTS) p(`| ${label} | ${stateText(X, X.cold, label)} | ${stateText(X, X.service, label)} |`);
  p('', 'Les deux tableaux diffèrent nettement sur chaque support : une inversion se verrait dès la lecture des réactions du cas 101.', '');

  p('## 3. Cas non linéaires 100 et 101', '', '### Déplacements (mm)', '');
  dispTable(S.mesh, [['100', S.cold], ['101', S.service]]);
  p('### Efforts sur les supports', '');
  supTable(S.mesh, [['Cas 100 — poids seul', S.cold], ['Cas 101 — poids + dilatation', S.service]]);
  p(`Somme des efforts verticaux dans les deux cas : ${n(S.mesh.supports.reduce((a, s, k) => a + S.service.supportLoads[k * 6 + 2], 0) / 1e3)} kN (poids total).`, '');
  p('### Moments résultants √(MX² + MY² + MZ²) et étendue (kN·m)', '');
  p('| Point | Cas 100 | Cas 101 | Étendue 101 − 100 (cas 200) |', '|---|---:|---:|---:|');
  for (const [ps, l] of POINTS) {
    const o = end(S.mesh, l);
    const d = [3, 4, 5].map((k) => S.service.elemForces[o + k] - S.cold.elemForces[o + k]);
    p(`| ${ps} | ${n(moment(S.cold, o))} | ${n(moment(S.service, o))} | ${n(Math.hypot(...d) / 1e6)} |`);
  }
  p('', 'L’étendue est le module de la différence des moments, composante par composante.', '');

  p('## 4. Contraintes RCC-M des cas statiques (MPa)', '');
  const rowsAt = (r, l) => r.check.rows.filter((x) => x.node === l);
  const max = (rows, eq, configuration = null) => {
    const v = rows.filter((x) => x.eq === eq && (x.configuration ?? null) === configuration).map((x) => x.stress);
    return v.length ? Math.max(...v) : NaN;
  };
  p('| Point | Éq. (6), cas 100 | Éq. (7) EasyPipeStress | Éq. (7) sans le facteur E_froid/E_chaud |', '|---|---:|---:|---:|');
  for (const [ps, l] of POINTS) {
    const at = rowsAt(S.r, l);
    p(`| ${ps} | ${n(max(at, '6'), 2)} | ${n(max(at, '7'), 2)} | ${n(max(at, '7') / K_E, 2)} |`);
  }
  p('', `EasyPipeStress ramène l’étendue au module à froid : éq. (7) = i·M_c·(E_froid/E_chaud)/Z, avec E_froid/E_chaud = 203/184 = ${n(K_E, 4)}. Si le cas 200 du logiciel de référence ne porte pas ce facteur, comparer à la dernière colonne.`, '');
  p('Admissibles : S_h = 118 MPa pour l’éq. (6), S_A = 177 MPa pour l’éq. (7).', '');

  // ---------------------------------------------------------------- modal
  const freqs = (r, k = 8) => r.modal.modes.slice(0, k).map((m) => m.freq);
  const fHot = freqs(hot);
  const fCold = freqs(S.r);
  const fState = freqs(linHotB1);
  p('## 5. Essai 3 — analyse modale : module du cas de référence', '');
  p('La carte `FREQ RF=2` désigne le cas 2, dont les conditions (`OPER CA=2`) sont à 300 °C. D’après l’aide en ligne, le modal est alors calculé avec le module à 300 °C (184 GPa) ; avec la carte `FREQ RF=1` du cas « NL-APPUI-JEU », il l’était à 20 °C (203 GPa).', '');
  p(`| Mode | ${fHot.map((_, i) => i + 1).join(' | ')} |`, `|---|${fHot.map(() => '---:|').join('')}`);
  p(`| Module à chaud, 184 GPa (attendu) | ${fHot.map((f) => n(f, 2)).join(' | ')} |`);
  p(`| Module à froid, 203 GPa | ${fCold.map((f) => n(f, 2)).join(' | ')} |`);
  p(`| Rapport | ${fHot.map((f, i) => n(f / fCold[i], 4)).join(' | ')} |`, '');
  p(`Le rapport théorique est √(184/203) = ${n(Math.sqrt(E_HOT / E_COLD), 4)} : les fréquences au module à chaud sont plus basses de ${n((1 - Math.sqrt(E_HOT / E_COLD)) * 100, 1)} %. L’application calcule toujours le modal au module à froid (deuxième ligne) ; la première ligne est obtenue en lui donnant 184 GPa à toute température.`, '');
  p('Dans ces deux lignes, les quatre supports sont actifs dans les deux sens et sans jeu, comme le prévoit l’aide en ligne pour les cartes `NRST` en dynamique.', '');

  // ---------------------------------------------------------------- séisme
  p('## 6. Essai 2 — séisme sur le modèle à supports non linéaires', '');
  p('Cas 30 : spectre d’essai identique suivant X, Y et Z, interpolation linéaire en fréquence, combinaison des modes et des directions en racine de la somme des carrés (`SU=3`), sans correction de masse manquante (`LO=1`), modes jusqu’à 100 Hz.', '');
  p('| Fréquence (Hz) | ' + SPECTRUM.map((q) => n(q[0], 1)).join(' | ') + ' |', '|---|' + SPECTRUM.map(() => '---:|').join(''));
  p('| Accélération (g) | ' + SPECTRUM.map((q) => n(q[1], 2)).join(' | ') + ' |', '');
  p('### Les supports sont-ils actifs ?', '');
  p('Hypothèse de l’application, tirée de l’aide en ligne : en dynamique, un support non linéaire agit comme un blocage ordinaire de raideur `SP`, quel que soit son état en statique. Si le logiciel de référence ne retenait que les supports en contact à froid (B1 seul), les fréquences seraient celles de la dernière ligne :', '');
  p(`| Mode | ${fHot.slice(0, 6).map((_, i) => i + 1).join(' | ')} |`, `|---|${fHot.slice(0, 6).map(() => '---:|').join('')}`);
  p(`| Quatre supports actifs (attendu) | ${fHot.slice(0, 6).map((f) => n(f, 2)).join(' | ')} |`);
  p(`| B1 seul actif | ${fState.slice(0, 6).map((f) => n(f, 2)).join(' | ')} |`, '');
  p('Les deux lignes sont au module à chaud. L’écart sur le premier mode suffit à trancher.', '');

  const seis = (r) => r.cases.find((c) => c.type === 'seismic' && c.level === 'B') ?? r.cases.find((c) => c.type === 'seismic');
  const sh = seis(hot);
  const sc = seis(S.r);
  p('### Déplacements sismiques (mm, valeurs maximales sans signe)', '');
  dispTable(hot.mesh, [['Module à chaud', sh], ['Module à froid', sc]]);
  p('### Efforts sismiques sur les supports (valeurs maximales sans signe)', '');
  supTable(hot.mesh, [['Module à chaud (attendu)', sh], ['Module à froid', sc]]);

  p('### Équation (10) : poids du cas 100 + pression + séisme (MPa)', '');
  p('Le même séisme est vérifié aux niveaux B, C et D (cas 410, 411, 412) ; seul l’admissible change. La contrainte est P·D_o/(4t_n) + 0,75i·(M_A + M_B)/Z, avec M_A du cas 100 et M_B du cas 30.', '');
  p('| Point | M_B, module à chaud (kN·m) | Éq. (10), module à chaud | M_B, module à froid (kN·m) | Éq. (10), module à froid |', '|---|---:|---:|---:|---:|');
  for (const [ps, l] of POINTS) {
    const cold10 = rowsAt(S.r, l).filter((x) => x.eq === '10B' && !x.configuration);
    const best = cold10.reduce((a, x) => {
      const h = hot.check.rows.find((y) => y.eq === '10B' && !y.configuration && y.ie === x.ie && y.end === x.end);
      const stressHot = x.stress + (x.detail.i75 * (h.detail.MB - x.detail.MB)) / x.detail.Z;
      return !a || stressHot > a.stressHot ? { x, h, stressHot } : a;
    }, null);
    p(`| ${ps} | ${n(best.h.detail.MB / 1e6)} | ${n(best.stressHot, 2)} | ${n(best.x.detail.MB / 1e6)} | ${n(best.x.stress, 2)} |`);
  }
  p('', 'Admissibles : 1,2·S_h = 141,6 MPa (niveau B), 1,8·S_h = 212,4 MPa (niveau C), 2,4·S_h = 283,2 MPa (niveau D).', '');
  p('### Niveau D : à relever dans la sortie du cas 412', '');
  const d1 = S.r.check.rows.filter((x) => x.eq === '10′D' && !x.configuration);
  const d2 = S.r.check.rows.filter((x) => x.eq === '10″D');
  const worst = (rows) => rows.reduce((a, x) => (x.ratio > a.ratio ? x : a));
  p('Le RCC-M (édition 2012, C 3656) ajoute au niveau D deux inéquations que l’application vérifie depuis peu. Il serait utile de noter si le logiciel de référence les imprime, et avec quels admissibles :', '');
  p(`- (10′) moments seuls, 0,75i·(M_A + M_B)/Z ≤ 1,9·S_h = 224,2 MPa, quand P·D_o/(2t_n) ≤ S_h : l’application trouve au plus ${n(worst(d1).stress, 2)} MPa (module à froid), au point ${POINTS.find((q) => q[1] === worst(d1).node)?.[0] ?? worst(d1).node} ;`);
  p(`- (10″) contrainte de pression, P·D_o/(2t_n) ≤ 2·S_h = 236 MPa : ${n(worst(d2).stress, 2)} MPa partout (tube unique).`, '');

  p('## 7. Base linéaire (cas 1 et 2)', '');
  p('Dans ces cas, les quatre supports sont des blocages ordinaires, dans les deux sens et sans jeu. Ils servent à contrôler que les deux modèles sont identiques avant de regarder le reste.', '');
  const lw = lin.cases.find((c) => c.type === 'weight');
  const lt = lin.cases.find((c) => c.type === 'thermal');
  p('### Déplacements (mm)', '');
  dispTable(lin.mesh, [['Cas 1', lw], ['Cas 2', lt]]);
  p('### Efforts sur les supports', '');
  supTable(lin.mesh, [['Cas 1 — poids', lw], ['Cas 2 — dilatation, efforts au module à chaud', lt]]);
  p(`Si le logiciel de référence imprime les efforts du cas 2 ramenés au module à froid, les multiplier par ${n(K_E, 4)}. Les butées B2 et B4 bloquent ici la dilatation suivant X dans les deux sens : les efforts du cas 2 sont grands, c’est attendu.`, '');
  return out.join('\n');
}

const here = new URL('.', import.meta.url);
fs.writeFileSync(new URL('nl-jeux-seisme-valeurs-attendues.md', here), sheet());
fs.writeFileSync(new URL('nl-jeux-seisme.json', here), `${JSON.stringify(normalizeModel(twin()), null, 1)}\n`);
console.log('nl-jeux-seisme-valeurs-attendues.md, nl-jeux-seisme.json');
