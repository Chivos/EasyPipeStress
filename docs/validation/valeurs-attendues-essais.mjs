// Cas « NL-ESSAIS » : un seul passage du logiciel de référence pour plusieurs questions à la fois.
//
// Le jeu de données reprend nl-collecteur.fre (même collecteur, mêmes cas) et y ajoute :
//   - TITL BL=3 GC=1   poids réparti en statique (comme l'application), réponses modales imprimées ;
//   - FREQ RF=2 LO=1   modes au module à chaud (cas 2, 300 °C), vecteurs de masse manquante imprimés ;
//   - RCAS 70 à 73     même séisme, quatre façons de le combiner : amortissement par défaut
//                      (Code Case N-411-1), 5 % constant, méthode de Gupta, cumul quadratique ;
//   - une ligne séparée à cinq réductions (concentriques, excentrique, élargissement), soudures
//                      d'extrémité brutes, arasées ou non déclarées, angle donné ou non.
// Le script écrit :
//   - nl-essais.fre                       jeu de données ;
//   - nl-essais-valeurs-attendues.md      questions posées et valeurs de l'application.
// Avant d'écrire, il contrôle l'ordre des cartes, la longueur des lignes et les coordonnées.
//
// Usage : node docs/validation/valeurs-attendues-essais.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeModel, ensureIds } from '../../src/core/model.js';
import { nonlinearHeader } from '../../src/core/examples.js';
import { pipeSection } from '../../src/core/sections.js';
import { runAnalysis } from '../../src/analysis.js';
import { deck as headerDeck, checkDeck } from './valeurs-attendues-collecteur.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));

// ---------------------------------------------------------------------------------------
// Ligne des réductions
// ---------------------------------------------------------------------------------------

/** Origine de la ligne (point 200), en mm : à l'écart du collecteur, sans lien avec lui. */
const ORIGIN = [0, -6000, 0];

/**
 * Réductions : repère, point d'entrée, point de sortie, longueur (mm) et sens (axe, signe),
 * sections d'entrée et de sortie, type, angle donné au logiciel (° ; vide = déduit), soudures
 * d'extrémité (champ EW : '' non déclaré, 1 arasées, 2 brutes), défaut d'alignement (MM, mm),
 * question posée.
 */
const REDUCERS = [
  { id: 'R1', n1: '210', n2: '211', L: 152, axis: 'x', sign: 1, from: 'DN200', to: 'DN150', kind: 'concentric', an: 9.5, ew: 2, mm: '',
    q: 'angle donné, soudures brutes, t = 7,11 mm > 4,75 mm' },
  { id: 'R2', n1: '220', n2: '221', L: 140, axis: 'x', sign: 1, from: 'DN150', to: 'DN100', kind: 'concentric', an: '', ew: 2, mm: 0.5,
    q: 'angle non donné, soudures brutes, défaut d’alignement 0,5 mm ≤ 0,1·t' },
  { id: 'R3', n1: '240', n2: '241', L: 102, axis: 'y', sign: -1, from: 'DN100', to: 'DN80', kind: 'concentric', an: '', ew: 1, mm: '',
    q: 'angle non donné, soudures arasées' },
  { id: 'R4', n1: '250', n2: '251', L: 89, axis: 'y', sign: -1, from: 'DN80', to: 'DN50', kind: 'eccentric', an: 17.8, ew: 2, mm: '',
    q: 'excentrique, soudures brutes, t = 3,91 mm ≤ 4,75 mm' },
  { id: 'R5', n1: '260', n2: '261', L: 89, axis: 'y', sign: -1, from: 'DN50', to: 'DN80', kind: 'concentric', an: '', ew: '', mm: '',
    q: 'élargissement (petit bout en premier), ni angle ni soudure déclarés' },
];

/** Tubes droits de la ligne : point de départ, point d'arrivée, longueur (mm), axe, signe, section. */
const LINE_PIPES = [
  ['200', '210', 1500, 'x', 1, 'DN200'],
  ['211', '220', 1500, 'x', 1, 'DN150'],
  ['221', '230', 1500, 'x', 1, 'DN100'],
  ['230', '240', 2000, 'y', -1, 'DN100'],
  ['241', '250', 1500, 'y', -1, 'DN80'],
  ['251', '260', 1500, 'y', -1, 'DN50'],
  ['261', '270', 1000, 'y', -1, 'DN80'],
];

/** Appuis bilatéraux verticaux de la ligne (RSTN DZ) et ancrages. */
const LINE_SUPPORTS = [['220', 'B1'], ['240', 'B2'], ['250', 'B3'], ['260', 'B4']];
const LINE_ANCHORS = [['200', 'PF5'], ['270', 'PF6']];

const vec = (L, axis, sign) => ({ dx: axis === 'x' ? sign * L : 0, dy: axis === 'y' ? sign * L : 0, dz: axis === 'z' ? sign * L : 0 });

/**
 * Séismes du jeu de données : carte RCAS, événement SPEC, réglage équivalent de l'application.
 * Le cas 70 n'a pas d'amortissement sur la carte SPEC : le logiciel prend alors celui du Code
 * Case N-411-1 (5 % jusqu'à 10 Hz, 2 % à partir de 20 Hz, variation linéaire entre les deux).
 */
const SEISMS = [
  { ca: 70, ev: 1, lo: '0', su: 'C', bt: '', gupta: false, title: 'CQC AMORT. N-411-1',
    label: 'CQC, amortissement par défaut du logiciel (Code Case N-411-1)',
    set: { dampingLaw: 'variable', dampLow: 5, fLow: 10, dampHigh: 2, fHigh: 20 } },
  { ca: 71, ev: 2, lo: '0', su: 'C', bt: '5.', gupta: false, title: 'CQC 5 POUR CENT',
    label: 'CQC, amortissement de 5 % constant (réglage de l’application)', set: {} },
  { ca: 72, ev: 3, lo: 'B', su: 'C', bt: '5.', gupta: true, title: 'CQC 5 POUR CENT GUPTA',
    label: 'CQC à 5 %, part rigide des modes par la méthode de Gupta', set: { rigid: 'gupta' } },
  { ca: 73, ev: 2, lo: '0', su: '3', bt: '5.', gupta: false, title: 'SRSS DES MODES',
    label: 'cumul quadratique des modes (indépendant de l’amortissement)', set: { modal: 'SRSS' } },
];

/** Fréquences f₁ et f₂ de la méthode de Gupta, même formule que l'application (guptaAlpha, src/fem/spectral.js). */
function guptaFrequencies(points, cutoff) {
  const p = points.filter((x) => x[0] > 0);
  const saMax = Math.max(...p.map((x) => x[1]));
  const svMax = Math.max(...p.map((x) => x[1] / (2 * Math.PI * x[0])));
  const f1 = saMax / (2 * Math.PI * svMax);
  return { f1, f2: (f1 + 2 * cutoff) / 3 };
}

// ---------------------------------------------------------------------------------------
// Modèle de l'application
// ---------------------------------------------------------------------------------------

/** Collecteur de l'exemple, plus la ligne des réductions ; `seism` : cas du tableau SEISMS. */
export function essaisModel(seism = SEISMS[0]) {
  const m = nonlinearHeader();
  // FREQ RF=2 : modes au module à chaud ; BL=3 : poids réparti (réglage par défaut de l'application)
  m.settings.modalModulus = 'hot';
  const ref = m.sections.find((s) => s.id === 'DN80');
  m.sections.push({ ...ref, id: 'DN50', name: 'DN50 (60,3 × 3,91)', od: 60.3, t: 3.91 });
  const cond = { material: 'P265GH', T1: 300, P1: 3 };
  for (const [n1, n2, L, axis, sign, section] of LINE_PIPES) m.components.push({ type: 'pipe', n1, n2, ...vec(L, axis, sign), section, ...cond });
  for (const r of REDUCERS) {
    m.components.push({
      type: 'reducer', n1: r.n1, n2: r.n2, ...vec(r.L, r.axis, r.sign), kind: r.kind, section: r.from, section2: r.to,
      // l'application n'a que deux choix : arasées (1,0) ou brutes (1,8, par défaut)
      weld: r.ew === 1 ? 'flush' : 'aswelded', alpha: r.an, ...cond,
    });
  }
  m.components.push({ type: 'bend', node: '230', radiusType: '', radius: 152, t: '', divisions: '' });
  for (const [node, label] of LINE_ANCHORS) m.components.push({ type: 'support', node, kind: 'anchor', label });
  for (const [node, label] of LINE_SUPPORTS) m.components.push({ type: 'support', node, kind: 'custom', dofs: 'DZ', stiffness: 1e6, label });
  Object.assign(m.loadCases.find((c) => c.type === 'seismic'), seism.set);
  return ensureIds(m);
}

// ---------------------------------------------------------------------------------------
// Jeu de données
// ---------------------------------------------------------------------------------------

const HEADER_COMMENT = `* ====================================================================
* NL-ESSAIS : PLUSIEURS QUESTIONS EN UN SEUL PASSAGE
*  1. TITL BL=3 : poids reparti en statique (comme l application)
*  2. TITL GC=1 : reponses modales et solutions rigides imprimees
*  3. FREQ RF=2 : modes au module a chaud (cas 2, 300 C) ; LO=1 : masse
*     manquante imprimee
*  4. RCAS 70 a 73 : meme seisme ; 70 amortissement par defaut (pas de
*     BT), 71 BT=5, 72 BT=5 et methode de Gupta, 73 SRSS des modes
*  5. LIGNE 200-270, SEPAREE DU COLLECTEUR : CINQ REDUCTIONS (CRED, ERED)
* COLLECTEUR INCHANGE : VOIR NL-COLLECTEUR.FRE
* VALEURS ATTENDUES : NL-ESSAIS-VALEURS-ATTENDUES.MD
* ====================================================================
`;

/** Texte du jeu de données : celui du collecteur, transformé carte par carte. */
export function deck(model) {
  const sp = model.loadCases.find((c) => c.type === 'seismic');
  const { f1, f2 } = guptaFrequencies(sp.spectra.X.points, +sp.cutoff);
  const mat = model.materials.find((x) => x.id === 'P265GH');
  const ma = (id) => (pipeSection(model.sections.find((s) => s.id === id)).A * mat.density * 1e-6).toFixed(3);
  const m = (x) => (x / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '.0');
  let text = headerDeck(model);
  const swap = (a, b) => {
    if (text.split(a).length !== 2) throw new Error(`jeu de données du collecteur : « ${a.trim()} » introuvable ou répété`);
    text = text.replace(a, b);
  };
  // en-tête
  swap('PL=/NL-COLLECTEUR/', 'PL=/NL-ESSAIS/');
  swap('TITL CV=10 MD=1 HS=1 PR=0', 'TITL CV=10 MD=1 HS=1 PR=0 BL=3 GC=1');
  const a = text.indexOf('* ===='), b = text.indexOf('* ORDRE IMPOSE');
  text = text.slice(0, a) + HEADER_COMMENT + text.slice(b);
  // analyse modale
  swap(
    '* MP=400 : points de masse deux fois plus serres qu avec MP=100\n* (le poids est concentre en ces points, en statique aussi)\nFREQ RF=1 FR=100 MP=400 RP=0 TI=/ANALYSE MODALE/',
    '* MP=400 : points de masse deux fois plus serres qu avec MP=100\n* (BL=3 : le poids reste reparti en statique)\n* RF=2 : module a chaud du cas 2 (300 C), LO=1 : masse manquante\nFREQ RF=2 FR=100 MP=400 LO=1 RP=0 TI=/MODES A CHAUD/',
  );
  // séismes
  const rcas = SEISMS.map((s) => `RCAS CA=${s.ca} EV=${s.ev} TY=1 LO=${s.lo} SU=${s.su} FX=1 FY=1 FZ=0.6667 TI=/${s.title}/`);
  swap(
    '* CQC, SRSS des directions, correction de masse manquante, Z = 2/3\nRCAS CA=70 EV=1 TY=1 LO=0 SU=C FX=1 FY=1 FZ=0.6667 TI=/SEISME SPECTRAL/',
    ['* SRSS des directions, Z = 2/3 ; LO=0 : masse manquante en SRSS',
      '* 70 : CQC, pas de BT sur SPEC EV=1 (amortissement N-411-1)',
      '* 71 : CQC, BT=5 sur SPEC EV=2',
      `* 72 : CQC, BT=5 sur SPEC EV=3, Gupta (LO=B) f1=${f1.toFixed(3)} f2=${f2.toFixed(3)}`,
      '* 73 : SRSS des modes (SU=3), spectre EV=2', ...rcas].join('\n'),
  );
  swap(
    'CSTR CA=510 RF=100 ME=3 EQ=4 MA=100 MB=70 TI=/EQ 10C - POIDS CAS 100/',
    'CSTR CA=510 RF=100 ME=3 EQ=4 MA=100 MB=70 TI=/EQ 10C - POIDS CAS 100/\n'
      + 'CSTR CA=520 RF=1 ME=3 EQ=4 MA=1 MB=71 TI=/EQ 10C - SEISME 71/\n'
      + 'CSTR CA=530 RF=1 ME=3 EQ=4 MA=1 MB=72 TI=/EQ 10C - SEISME 72/',
  );
  // spectres : EV=1 inchangé, EV=2 et EV=3 à 5 %, f1 et f2 de Gupta sur chaque direction de EV=3
  const s0 = text.indexOf('\nSPEC EV=1') + 1, s1 = text.indexOf('\n\n', s0);
  const ev1 = text.slice(s0, s1);
  const ev2 = ev1.replace('SPEC EV=1', 'SPEC EV=2 BT=5.');
  const ev3 = ev1.replace('SPEC EV=1', 'SPEC EV=3 BT=5.').replace(/DI=([XYZ])/g, `DI=$1 F1=${f1.toFixed(3)} F2=${f2.toFixed(3)}`);
  text = `${text.slice(0, s1)}\n* EV=2 : meme spectre, amortissement de 5 %\n${ev2}\n* EV=3 : idem, avec f1 et f2 de la methode de Gupta\n${ev3}${text.slice(s1)}`;
  // section DN50 et coordonnées de la ligne
  swap('CROS CD=4 OD=88.9 WT=5.49 MA=11.293 SO=1', `CROS CD=4 OD=88.9 WT=5.49 MA=11.293 SO=1\nCROS CD=5 OD=60.3 WT=3.91 MA=${ma('DN50')} SO=1`);
  swap('COOR PT=10 AX=0. AY=0. AZ=0.', `COOR PT=10 AX=0. AY=0. AZ=0.\nCOOR PT=200 AX=${m(ORIGIN[0])} AY=${m(ORIGIN[1])} AZ=${m(ORIGIN[2])}`);
  // ligne des réductions, avant ENDP
  const cd = { DN200: 1, DN150: 2, DN100: 3, DN80: 4, DN50: 5 };
  const d = (L, axis, sign) => `D${axis.toUpperCase()}=${m(sign * L)}`;
  const line = [
    '* ==================== LIGNE DES REDUCTIONS, SEPAREE DU COLLECTEUR',
    '* une reduction est une carte CRED ou ERED suivie de la section de sortie',
    '* EW : soudures d extremite (1 arasees, 2 brutes) ; MM : defaut',
    '* d alignement (mm) ; AN : angle du cone (deg)',
    'CROS CD=1',
    'ANCH PT=200',
    'JUNC PT=200',
  ];
  const pipe = (id) => LINE_PIPES.find((p) => p[1] === id);
  const tang = (id) => { const [, n2, L, axis, sign] = pipe(id); line.push(`TANG PT=${n2} ${d(L, axis, sign)}`); };
  const red = (r) => {
    const f = [`PT=${r.n2}`, r.ew !== '' ? `EW=${r.ew}` : '', d(r.L, r.axis, r.sign), r.an !== '' ? `AN=${r.an}` : '', r.mm !== '' ? `MM=${r.mm}` : ''].filter(Boolean);
    line.push(`* ${r.id} : ${r.from} -> ${r.to}`, `${r.kind === 'eccentric' ? 'ERED' : 'CRED'} ${f.join(' ')}`, `CROS CD=${cd[r.to]}`);
  };
  const rstn = (node) => line.push(`RSTN PT=${node} DZ=1 SP=1000.`);
  tang('210'); red(REDUCERS[0]);
  tang('220'); rstn('220'); red(REDUCERS[1]);
  tang('230'); line.push('BRAD PT=231 RA=0.152');
  tang('240'); rstn('240'); red(REDUCERS[2]);
  tang('250'); rstn('250'); red(REDUCERS[3]);
  tang('260'); rstn('260'); red(REDUCERS[4]);
  tang('270'); line.push('ANCH PT=270', '');
  swap('\nENDP', `\n${line.join('\n')}\nENDP`);
  return text;
}

// ---------------------------------------------------------------------------------------
// Calculs et fiche
// ---------------------------------------------------------------------------------------

const fr = (v, d = 2) => {
  const s = v.toFixed(d);
  return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('.', ',');
};

function compute() {
  return SEISMS.map((s) => {
    const model = essaisModel(s);
    return { s, model, r: runAnalysis(normalizeModel(model)) };
  });
}

function sheet(runs) {
  const out = [];
  const p = (...a) => out.push(...a);
  const { model, r } = runs[1]; // 5 % constant : statique et modes identiques pour les quatre
  const mesh = r.mesh;
  const sp = model.loadCases.find((c) => c.type === 'seismic');
  const { f1, f2 } = guptaFrequencies(sp.spectra.X.points, +sp.cutoff);
  const supIdx = (label) => mesh.supports.findIndex((x) => x.label === label);
  const load = (res, label, k) => res.supportLoads[supIdx(label) * 6 + k];
  const W = r.cases.find((c) => c.id === 'W'), T = r.cases.find((c) => c.id === 'T1');

  p('# NL-ESSAIS : valeurs attendues', '');
  p('Fiche produite par `valeurs-attendues-essais.mjs`, à ne pas modifier à la main. Jeu de données : `nl-essais.fre`.', '');
  p('Le jeu de données reprend `nl-collecteur.fre` sans changer le collecteur, et pose cinq questions en un seul passage du logiciel de référence. Les valeurs ci-dessous sont celles de l’application dans sa discrétisation par défaut : la comparaison fine se fera, comme pour le collecteur, dans la discrétisation du listing (`comparaison-listings.mjs`). Un écart de quelques dixièmes de pour-cent sur les efforts est donc normal à ce stade.', '');

  p('## Questions posées', '');
  p('| N° | Carte | Question | Réglage de l’application comparé |', '|---|---|---|---|');
  p('| 1 | `TITL BL=3` | Le poids réparti du logiciel donne-t-il les réactions de l’application sans concentrer le poids aux points de masse ? | poids réparti (par défaut) |');
  p('| 2 | `TITL GC=1` | Réponses mode par mode et solutions rigides imprimées : contrôle terme à terme du cumul. | — |');
  p('| 3 | `FREQ RF=2 LO=1` | Modes au module à chaud : l’option « à chaud » de l’application donne-t-elle les mêmes fréquences ? | module des modes « à chaud » |');
  p('| 4 | `RCAS` 70 à 73 | Amortissement par défaut du cumul CQC, 5 % constant, méthode de Gupta, cumul quadratique. | voir § 4 |');
  p('| 5 | `CRED`, `ERED` | Indice de contrainte des réductions et de leurs soudures d’extrémité en RCC-M classe 2. | réductions, soudures brutes ou arasées |', '');
  p('Variante possible, en changeant une seule ligne : `BL=8` au lieu de `BL=3` ajoute l’inertie de rotation des masses (question 13 bis de QUESTIONS.md) ; à comparer aux fréquences de la question 3.', '');

  // ----------------------------------------------------------------- poids
  p('## 1. Poids réparti (`BL=3`) : réactions du cas 1', '');
  p('Cas 1 (`LCAS CA=1`, poids + pression, supports bilatéraux) dans l’application : supports non linéaires remplacés par des appuis bilatéraux, comme le fait le logiciel dans les cas `LCAS`. Réactions verticales (N, vers le haut positif) :', '');
  const lm = essaisModel(SEISMS[1]);
  lm.settings.solver = 'linear';
  for (const c of lm.components) if (c.type === 'support') { if (c.kind === 'rest') c.kind = 'clamp'; c.gap = ''; c.friction = ''; }
  const lin = runAnalysis(normalizeModel(lm));
  const LW = lin.cases.find((c) => c.id === 'W');
  const linIdx = (label) => lin.mesh.supports.findIndex((x) => x.label === label);
  const labels = lin.mesh.supports.filter((x) => !/^SN/.test(x.label)).map((x) => x.label);
  p('| Support | ' + labels.join(' | ') + ' |', '|---|' + labels.map(() => '---:|').join(''));
  p('| F_Z (N) | ' + labels.map((l) => fr(-LW.supportLoads[linIdx(l) * 6 + 2], 0)).join(' | ') + ' |', '');
  p(`Poids total repris : ${fr(labels.reduce((a, l) => a - LW.supportLoads[linIdx(l) * 6 + 2], 0), 0)} N. Avec \`BL=0\` (jeu de données du collecteur), le poids concentré aux points de masse déplaçait ces réactions de quelques pour-cent près des ancrages.`, '');

  p('## 2. Réponses modales imprimées (`GC=1`)', '');
  p('Rien à calculer d’avance : le listing imprime les cas internes du logiciel (réponse de chaque mode, solution rigide, masse manquante). Ils servent à comparer terme à terme si l’un des séismes du § 4 s’écarte de l’application.', '');

  // ----------------------------------------------------------------- modes
  p('## 3. Modes au module à chaud (`FREQ RF=2`)', '');
  const modes = r.modal.modes;
  p(`L’application calcule ${modes.length} modes jusqu’à 100 Hz avec E à 300 °C (184 GPa) au lieu de E à 20 °C. Le collecteur et la ligne des réductions sont indépendants : leurs modes alternent dans la liste. Dix premières fréquences (Hz) :`, '');
  p('| Mode | ' + modes.slice(0, 10).map((_, i) => i + 1).join(' | ') + ' |', '|---|' + modes.slice(0, 10).map(() => '---:|').join(''));
  p('| f (Hz) | ' + modes.slice(0, 10).map((x) => fr(x.freq, 3)).join(' | ') + ' |', '');
  p(`Rapport attendu avec le module à froid : √(184/203) = ${fr(Math.sqrt(184 / 203), 4)} sur chaque fréquence, l’ancien jeu de données ayant \`RF=1\` (cas 1 à 20 °C). La règle du logiciel est déjà confirmée sur le cas « NL-JEUX-SEISME » avec un module saisi à la main ; ici, c’est l’option « à chaud » de l’application qui est comparée.`, '');

  // ----------------------------------------------------------------- séismes
  p('## 4. Séisme : quatre combinaisons du même spectre', '');
  p(`Méthode de Gupta : f₁ = SA_max/(2π·SV_max) = ${fr(f1, 3)} Hz, f₂ = (f₁ + 2·f_ZPA)/3 = ${fr(f2, 3)} Hz avec f_ZPA = 100 Hz (coupure). Ces valeurs sont données au logiciel sur la carte \`SPEC EV=3\` (\`F1\`, \`F2\` après chaque \`DI\`) ; sans elles, il considérerait chaque mode comme entièrement périodique ou rigide.`, '');
  p('| Cas | Combinaison | Réglage de l’application |', '|---|---|---|');
  for (const { s } of runs) p(`| ${s.ca} | ${s.label} | ${Object.entries(s.set).map(([k, v]) => `\`${k}: ${JSON.stringify(v)}\``).join(', ') || 'par défaut (5 %)'} |`);
  p('', 'Réactions sismiques (valeurs maximales sans signe, N et N·m) :', '');
  const Q = [['PF1', 0], ['PF1', 1], ['PF1', 2], ['PF1', 5], ['PF2', 0], ['PF3', 2], ['A1', 2], ['A2', 2], ['G1', 0], ['SN1', 2], ['SN3', 1], ['PF5', 0], ['PF5', 4], ['PF6', 1], ['B2', 2], ['B4', 2]];
  const comp = 'FX FY FZ MX MY MZ'.split(' ');
  p('| Support | ' + runs.map(({ s }) => `cas ${s.ca}`).join(' | ') + ' |', '|---|' + runs.map(() => '---:|').join(''));
  for (const [label, k] of Q) {
    p(`| ${label} ${comp[k]} | ` + runs.map(({ r: rr }) => {
      const S = rr.cases.find((c) => c.type === 'seismic');
      const i = rr.mesh.supports.findIndex((x) => x.label === label);
      return fr(Math.abs(S.supportLoads[i * 6 + k]) / (k > 2 ? 1e3 : 1), 0);
    }).join(' | ') + ' |');
  }
  p('', 'Le cas 70 reprend le constat de la comparaison du collecteur (QUESTIONS § 3 ter) : sans `BT`, le logiciel prend l’amortissement du Code Case N-411-1, et l’application rejouée avec cette loi concorde à 0,04 %. Le cas 71 vérifie l’autre sens : avec `BT=5.`, il doit concorder avec le réglage par défaut de l’application. Le cas 72 compare la méthode de Gupta, jamais comparée jusqu’ici ; le cas 73 le cumul quadratique avec masse manquante.', '');

  // ----------------------------------------------------------------- réductions
  p('## 5. Réductions en RCC-M classe 2', '');
  p('Le logiciel modélise une réduction par un élément droit dont la section change à mi-longueur ; l’application la découpe en six tronçons de section variable. Les contraintes sont donc comparées aux extrémités, en indice et en contrainte.', '');
  p('Règles de l’application (figure C 3680.1) : corps i = 0,5 + 0,01·α·√(D₂/t₂), borné à [1 ; 2], avec l’angle saisi ; 2,0 sans angle saisi (avec un avertissement) et hors domaine (α > 60° ou D/t > 100) ; soudures d’extrémité i = 1,8 brutes (par défaut) ou 1,0 arasées. La figure donne aussi i = 1,0 à une soudure brute si t > 4,75 mm et si le défaut d’alignement reste sous 0,1·t (QUESTIONS § 7 bis) : les réductions R1 et R2 posent cette question.', '');
  p('| Réduction | Points | Sections | Carte | Question | α application (°) | i corps | i soudures (application) |', '|---|---|---|---|---|---:|---:|---:|');
  for (const red of REDUCERS) {
    const comp = model.components.find((c) => c.type === 'reducer' && c.n1 === red.n1);
    const info = mesh.elements.find((x) => x.comp === comp.id && x.reducer)?.reducer;
    if (!info) throw new Error(`réduction ${red.id} introuvable dans le maillage`);
    const card = `${red.kind === 'eccentric' ? 'ERED' : 'CRED'}${red.ew !== '' ? ` EW=${red.ew}` : ''}${red.an !== '' ? ` AN=${red.an}` : ''}${red.mm !== '' ? ` MM=${red.mm}` : ''}`;
    p(`| ${red.id} | ${red.n1} → ${red.n2} | ${red.from} → ${red.to} | \`${card}\` | ${red.q} | ${info.alpha == null ? 'non saisi' : fr(info.alpha, 1)} | ${fr(info.i, 3)} | ${fr(info.weld, 1)} |`);
  }
  p('', 'Contraintes aux extrémités des réductions (MPa) : éq. (6) poids + pression (cas 1), éq. (7) dilatation (cas 2), éq. (10) niveau C avec le séisme 71 (cas 520). Pour chaque point, la valeur la plus forte des éléments qui y aboutissent :', '');
  p('| Point | Côté | i | Éq. (6) | Éq. (7) | Éq. (10) C |', '|---|---|---:|---:|---:|---:|');
  const rows = (eq) => r.check.rows.filter((x) => x.eq === eq && !x.configuration);
  const linRows = (eq) => lin.check.rows.filter((x) => x.eq === eq && !x.configuration);
  for (const red of REDUCERS) {
    for (const node of [red.n1, red.n2]) {
      const pick = (list) => list.filter((x) => x.node === node).reduce((a, x) => (!a || x.stress > a.stress ? x : a), null);
      const r6 = pick(linRows('6')), r7 = pick(linRows('7')), r10 = pick(rows('10C'));
      const side = node === red.n1 ? `entrée ${red.id}` : `sortie ${red.id}`;
      const i = Math.max(...r.check.rows.filter((x) => x.node === node && x.eq === '7').map((x) => x.detail?.i ?? 0));
      p(`| ${node} | ${side} | ${i > 0 ? fr(i, 3) : '–'} | ${r6 ? fr(r6.stress) : '–'} | ${r7 ? fr(r7.stress) : '–'} | ${r10 ? fr(r10.stress) : '–'} |`);
    }
  }
  p('', 'Ce qu’il faut relever dans le listing, pour chaque réduction : l’indice i imprimé aux deux extrémités (corps et soudure), l’angle retenu quand `AN` est absent (R2, R3, R5), le petit bout retenu pour l’élargissement R5, et l’effet de `EW` absent (R5) ou arasé (R3).', '');

  p('## Avant de lancer', '');
  p('- La ligne des réductions commence par `JUNC PT=200` sur un point défini par `COOR` et n’est pas reliée au collecteur. Si le logiciel refuse une structure en deux parties, supprimer le bloc « LIGNE DES REDUCTIONS » et le relancer seul avec l’en-tête du jeu de données : les questions 1 à 4 ne dépendent pas de la ligne.');
  p('- L’emplacement de `F1` et `F2` (juste après `DI=`) suit l’aide en ligne de la carte `SPEC` ; à vérifier sur le premier passage.');
  p('- `GC=1` allonge nettement le listing (réponses de chaque mode pour quatre séismes).', '');
  return out.join('\n');
}

export { compute, sheet, SEISMS, REDUCERS };

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const runs = compute();
  const model = runs[1].model;
  const text = deck(model);
  const checked = checkDeck(text, model, { '200': ORIGIN });
  fs.writeFileSync(`${HERE}nl-essais.fre`, text);
  fs.writeFileSync(`${HERE}nl-essais-valeurs-attendues.md`, sheet(runs));
  console.log(`nl-essais.fre (${checked} points contrôlés), nl-essais-valeurs-attendues.md`);
}
