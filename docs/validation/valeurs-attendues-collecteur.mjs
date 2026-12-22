// Cas « NL-COLLECTEUR » : jeux de données pour le logiciel de référence et fiche des valeurs attendues.
//
// Le modèle est l'exemple « Cas non linéaire – collecteur à trois dérivations, ressorts,
// auto-bloquants » (src/core/examples.js). Le script écrit :
//   - nl-collecteur.fre           jeu de données complet (statique non linéaire, modal, séisme) ;
//   - nl-collecteur-piquage.fre   même jeu, la purge DN80 déclarée en piquage de la figure
//                                 C 3680.2 (TE=0) au lieu de piquage non renforcé (TE=3) ;
//   - nl-collecteur-valeurs-attendues.md   ce que le logiciel de référence doit imprimer.
// Avant d'écrire, il contrôle que les coordonnées du jeu de données sont celles du modèle.
//
// Usage : node docs/validation/valeurs-attendues-collecteur.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeModel } from '../../src/core/model.js';
import { nonlinearHeader } from '../../src/core/examples.js';
import { pipeSection } from '../../src/core/sections.js';
import { runAnalysis } from '../../src/analysis.js';
import { serviceState } from './comparaison-listings.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const K_E = 203 / 184; // E à 20 °C / E à 300 °C (P265GH)

// point du jeu de données, nœud de l'application, position
const POINTS = [
  ['10', '10', 'ancrage PF1'],
  ['20', '20', 'appui A1'],
  ['30', '30', 'té forgé T1'],
  ['40', '40', 'support variable V1, auto-bloquant SN1'],
  ['50', '50', 'piquage renforcé T2'],
  ['60', '60', 'appui A2, butée G2'],
  ['70', '70A', 'début du coude'],
  ['71', '70B', 'fin du coude'],
  ['80', '80', 'piquage non renforcé T3'],
  ['85', '85', 'support variable V2'],
  ['90', '90A', 'début du coude'],
  ['91', '90B', 'fin du coude'],
  ['95', '95', 'auto-bloquant SN3'],
  ['100', '100A', 'début du coude'],
  ['101', '100B', 'fin du coude'],
  ['110', '110', 'ancrage PF2'],
  ['32', '32', 'dérivation 1 : butée G1, entrée du robinet'],
  ['33', '33', 'sortie du robinet'],
  ['34', '34', 'appui A3'],
  ['35', '35A', 'début du coude'],
  ['36', '35B', 'fin du coude'],
  ['37', '37', 'ancrage PF3'],
  ['52', '52A', 'dérivation 2 : début du coude'],
  ['53', '52B', 'fin du coude'],
  ['54', '54', 'support constant C1, auto-bloquant SN2'],
  ['55', '55A', 'début du coude'],
  ['56', '55B', 'fin du coude'],
  ['57', '57', 'ancrage PF4'],
  ['82', '82', 'dérivation 3 : entrée du robinet de purge'],
  ['83', '83', 'sortie du robinet de purge'],
  ['84', '84', 'extrémité libre'],
];
const pointOf = (label) => POINTS.find((q) => q[1] === label)?.[0] ?? label;

// supports : repère, point, carte(s) du jeu de données
const SUPPORT_CARDS = {
  PF1: 'ANCH PT=10',
  PF2: 'ANCH PT=110',
  PF3: 'ANCH PT=37',
  PF4: 'ANCH PT=57',
  A1: 'NRST PT=20 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3',
  A2: 'NRST PT=60 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3',
  G2: 'NRST PT=60 DY=1 SP=1000. D1=-3. K1=1000. D2=8. K4=1000. MU=0.3',
  A3: 'NRST PT=34 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3',
  G1: 'NRST PT=32 DX=1 SP=1000. D1=-10. K1=1000. D2=10. K4=1000. MU=0.3',
  V1: 'VSUP PT=40 DZ=1 FO=… SP=0.150',
  V2: 'VSUP PT=85 DZ=1 FO=… SP=0.100',
  C1: 'CSUP PT=54 DZ=1 FO=…',
  SN1: 'SNUB PT=40 DZ=1 SP=100.',
  SN2: 'SNUB PT=54 DX=1 SP=100.',
  SN3: 'SNUB PT=95 DY=1 SP=100.',
};
const ROLES = {
  A1: 'appui simple frottant', A2: 'appui simple frottant', G2: 'butée Y, jeu de 3 mm côté − et de 8 mm côté +, frottante', A3: 'appui simple frottant', G1: 'butée X, jeu de 10 mm de chaque côté, frottante',
  V1: 'support variable, 150 N/mm', V2: 'support variable, 100 N/mm', C1: 'support constant', SN1: 'auto-bloquant vertical', SN2: 'auto-bloquant suivant X', SN3: 'auto-bloquant suivant Y',
};

const n = (v, d = 3) => {
  const s = v.toFixed(d);
  return /^-0\.?0*$/.test(s) ? s.slice(1) : s;
};

// ---------------------------------------------------------------------------------------
// Jeu de données
// ---------------------------------------------------------------------------------------

/** Texte du jeu de données. `branch` : type de la dérivation de purge (3 non renforcé, 0 piquage C 3680.2). */
function deck(model, { branch = 3 } = {}) {
  const mat = model.materials.find((m) => m.id === 'P265GH');
  const ma = (id) => (pipeSection(model.sections.find((s) => s.id === id)).A * mat.density * 1e-6).toFixed(3); // acier seul, kg/m
  const sup = Object.fromEntries(model.components.filter((c) => c.type === 'support').map((c) => [c.label, c]));
  const kN = (v) => (v / 1000).toFixed(3);
  const spectrum = model.loadCases.find((c) => c.type === 'seismic').spectra.X.points;
  const specLines = [];
  for (let i = 0; i < spectrum.length; i += 3) specLines.push(`     ${spectrum.slice(i, i + 3).map(([f, a]) => `FR=${f.toFixed(5)} AC=${a.toFixed(5)}`).join(' ')}`);
  const name = branch === 0 ? 'NL-COLLECTEUR-PIQUAGE' : 'NL-COLLECTEUR';
  return `IDEN JB=1 CD=8 IU=0 OU=0 GR=-Z VA=0 PL=/${name}/
TITL CV=10 MD=1 HS=1 PR=0
* ====================================================================
* COLLECTEUR DN200 A TROIS DERIVATIONS, SUPPORTS NON LINEAIRES
*  T1 (POINT 30) TE FORGE DN200 X DN150
*  T2 (POINT 50) PIQUAGE RENFORCE DN200 X DN100, RENFORT DE 8 MM
*  T3 (POINT 80) ${branch === 0 ? 'PIQUAGE (FIGURE C 3680.2) DN200 X DN80' : 'PIQUAGE NON RENFORCE DN200 X DN80'}
*  APPUIS FROTTANTS, JEUX, SUPPORTS VARIABLES ET CONSTANT, AUTO-BLOQUANTS
* VALEURS ATTENDUES : NL-COLLECTEUR-VALEURS-ATTENDUES.MD
* ====================================================================
* ORDRE IMPOSE DES CARTES D ANALYSE : FREQ, LCAS, NCAS, RCAS, CCAS,
* CSTR, PUIS SPEC
* -------------------- ANALYSE MODALE
* MP=400 : points de masse deux fois plus serres qu avec MP=100
* (le poids est concentre en ces points, en statique aussi)
FREQ RF=1 FR=100 MP=400 RP=0 TI=/ANALYSE MODALE/
* -------------------- CAS LINEAIRES DE REFERENCE
* (dans les cas LCAS et en dynamique, les NRST agissent comme des RSTN :
*  blocage dans les deux sens, sans jeu ; les SNUB n agissent qu en
*  dynamique)
LCAS CA=1 TY=3 EQ=2 TI=/PP+P LINEAIRE/
LCAS CA=2 TY=0 EQ=7 TI=/THERMIQUE LINEAIRE/
* -------------------- CAS NON LINEAIRES (NRST CALCULES PAR ZONES)
* cas 100 : poids seul a 20 C
* cas 101 : poids + dilatation a 300 C (la temperature vient de OPER CA=101)
NCAS CA=100 TY=3 EQ=2 TI=/PP SEUL A FROID - MA/
NCAS CA=101 TY=3 EQ=2 TI=/PP + DILATATION 300C/
* -------------------- SEISME SPECTRAL
* CQC, SRSS des directions, correction de masse manquante, Z = 2/3
RCAS CA=70 EV=1 TY=1 LO=0 SU=C FX=1 FY=1 FZ=0.6667 TI=/SEISME SPECTRAL/
* -------------------- COMBINAISONS
* etendue de dilatation = difference entre les deux etats non lineaires
CCAS CA=200 RF=100 ME=9 EQ=7 OP=6 C1=100 C2=101 TI=/ETENDUE 100-101 - MC/
CSTR CA=400 RF=100 ME=0 EQ=8 OP=6 MA=100 MC=200 TI=/PP + P + ETENDUE/
* seisme, equation 10 niveau C : poids lineaire, puis poids du cas 100
CSTR CA=500 RF=1 ME=3 EQ=4 MA=1 MB=70 TI=/EQ 10C - POIDS CAS 1/
CSTR CA=510 RF=100 ME=3 EQ=4 MA=100 MB=70 TI=/EQ 10C - POIDS CAS 100/
* -------------------- SPECTRE DE REPONSE
* frequence (Hz) / acceleration (g), meme spectre suivant X, Y et Z
SPEC EV=1
     LV=1
${['X', 'Y', 'Z'].map((d) => `     DI=${d}\n${specLines.join('\n')}`).join('\n')}

*----------------------------MATERIAL
MATH CD=100 EX=2 TY=4 TX=350.00 TA=20.00 AL=/P265GH/
${mat.table.map((r) => `MATD TE=${r.T.toFixed(2).padEnd(9)} EH=${(r.E / 1000).toFixed(2)} EX=${r.alpha.toFixed(2)}  SH=${r.S.toFixed(2)} SY=${r.Sy.toFixed(2)}`).join('\n')}

*----------------------------SECTION
* acier seul (kg par m), plein d eau, sans calorifuge
CROS CD=1 OD=219.1 WT=8.18 MA=${ma('DN200')} SO=1
CROS CD=2 OD=168.3 WT=7.11 MA=${ma('DN150')} SO=1
CROS CD=3 OD=114.3 WT=6.02 MA=${ma('DN100')} SO=1
CROS CD=4 OD=88.9 WT=5.49 MA=${ma('DN80')} SO=1
*----------------------------DESIGN AND OPERATING DATA
MATL CD=100
DESN TE=300. PR=3
OPER CA=1   TE=20.  PR=3
OPER CA=2   TE=300. PR=3
OPER CA=100 TE=20.  PR=3
OPER CA=101 TE=300. PR=3
*----------------------------ANCHOR COORDINATES
COOR PT=10 AX=0. AY=0. AZ=0.
*----------------------------PIPING GEOMETRY
* ==================== COLLECTEUR DN200
CROS CD=1

ANCH PT=10
TANG PT=20 DX=2.0
* A1 : appui simple frottant
NRST PT=20 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3
TANG PT=30 DX=2.0
TANG PT=40 DX=2.5
* V1 : support variable 150 N par mm ; SN1 : auto-bloquant vertical
VSUP PT=40 DZ=1 FO=${kN(sup.V1.preload)} SP=${kN(sup.V1.stiffness)}
SNUB PT=40 DZ=1 SP=${(sup.SN1.stiffness / 1000).toFixed(0)}.
TANG PT=50 DX=2.5
TANG PT=60 DX=2.0
* A2 : appui simple frottant ; G2 : butee Y, jeu -3 / +8 mm, frottante
NRST PT=60 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3
NRST PT=60 DY=1 SP=1000. D1=-3. K1=1000. D2=8. K4=1000. MU=0.3
TANG PT=70 DX=2.0
BRAD PT=71 RA=0.305
TANG PT=80 DY=3.0
TANG PT=85 DY=1.0
* V2 : support variable 100 N par mm
VSUP PT=85 DZ=1 FO=${kN(sup.V2.preload)} SP=${kN(sup.V2.stiffness)}
TANG PT=90 DY=1.0
BRAD PT=91 RA=0.305
TANG PT=95 DZ=1.5
* SN3 : auto-bloquant suivant Y
SNUB PT=95 DY=1 SP=${(sup.SN3.stiffness / 1000).toFixed(0)}.
TANG PT=100 DZ=1.5
BRAD PT=101 RA=0.305
TANG PT=110 DX=2.5
ANCH PT=110

* ==================== DERIVATION 1 : TE FORGE T1, DN150
JUNC PT=30
CROS CD=2
BRAN PT=31 TE=1 DY=0.3
TANG PT=32 DY=1.2
* G1 : butee X, jeu de 10 mm de chaque cote, frottante
NRST PT=32 DX=1 SP=1000. D1=-10. K1=1000. D2=10. K4=1000. MU=0.3
VALV PT=33 DY=0.4 MA=0.15 PB=32B TH=10
TANG PT=34 DY=1.1
* A3 : appui simple frottant
NRST PT=34 DZ=1 SP=1000. D1=0. K1=1000. MU=0.3
TANG PT=35 DY=1.0
BRAD PT=36 RA=0.229
TANG PT=37 DZ=-2.5
ANCH PT=37

* ==================== DERIVATION 2 : PIQUAGE RENFORCE T2, DN100
JUNC PT=50
CROS CD=3
BRAN PT=51 TE=3 PD=8. DZ=0.3
TANG PT=52 DZ=0.9
BRAD PT=53 RA=0.152
TANG PT=54 DY=2.5
* C1 : support constant ; SN2 : auto-bloquant suivant X
CSUP PT=54 DZ=1 FO=${kN(sup.C1.preload)}
SNUB PT=54 DX=1 SP=${(sup.SN2.stiffness / 1000).toFixed(0)}.
TANG PT=55 DY=2.5
BRAD PT=56 RA=0.152
TANG PT=57 DX=-3.0
ANCH PT=57

* ==================== DERIVATION 3 : PURGE DN80, EXTREMITE LIBRE
JUNC PT=80
CROS CD=4
BRAN PT=81 TE=${branch} DZ=-0.3
TANG PT=82 DZ=-0.4
VALV PT=83 DZ=-0.25 MA=0.04 PB=82B TH=10
TANG PT=84 DZ=-0.25

ENDP
`;
}

/** Ordre imposé des cartes d'analyse par le logiciel de référence (erreur 2 sinon). */
export const ANALYSIS_ORDER = ['IDEN', 'TITL', 'INCL', 'FREQ', 'LCAS', 'NCAS', 'TCAS', 'RCAS', 'RSEC', 'DCAS', 'DSEC', 'RACC', 'GCAS', 'PACC', 'PCAS', 'CCAS', 'CSTR', 'LSET', 'FATG', 'SPEC'];

/**
 * Contrôle de l'ordre des cartes d'analyse d'un jeu de données (aide en ligne, début du chapitre
 * « Analysis Cards ») : une carte RCAS placée avant une carte LCAS ou NCAS, ou une carte SPEC
 * avant la dernière carte CSTR, arrête le calcul.
 */
export function checkAnalysisOrder(text) {
  let rank = 0;
  text.split('\n').forEach((line, i) => {
    const k = ANALYSIS_ORDER.indexOf(line.slice(0, 4));
    if (k < 0 || line[4] > ' ') return;
    if (k < rank) throw new Error(`jeu de données, ligne ${i + 1} : carte ${ANALYSIS_ORDER[k]} après une carte ${ANALYSIS_ORDER[rank]}`);
    rank = k;
  });
  return true;
}

/**
 * Contrôle du cas de référence de la carte FREQ : avec le module à chaud (TITL MD=1), le champ RF est
 * obligatoire et cite un cas LCAS qui a sa carte OPER (erreur 173 sinon, qui arrête le calcul).
 */
export function checkReferenceCase(text) {
  const cards = (id) => text.split('\n').filter((l) => l.startsWith(`${id} `));
  if (!cards('TITL').some((l) => / MD=1\b/.test(l))) return true;
  for (const card of cards('FREQ')) {
    const rf = card.match(/ RF=(\d+)/)?.[1];
    if (!rf) throw new Error('jeu de données : carte FREQ sans RF alors que MD=1');
    for (const id of ['LCAS', 'OPER']) if (!cards(id).some((l) => new RegExp(` CA=${rf}\\b`).test(l))) throw new Error(`jeu de données : cas de référence ${rf} de la carte FREQ sans carte ${id}`);
  }
  return true;
}

/**
 * Contrôle des calculs temporels avec jeux (cartes PACC, PCAS) : seuls dans leur exécution (erreur 81 avec une
 * carte RACC ou GCAS), et sans jeu nul (pas de convergence dès le premier pas).
 */
export function checkGappedDynamics(text) {
  const lines = text.split('\n');
  const count = (re) => lines.filter((l) => re.test(l)).length;
  if (!count(/^(PACC|PCAS) /)) return true;
  if (count(/^(PACC|PCAS|RACC|GCAS) /) > 1) throw new Error('jeu de données : PACC ou PCAS avec un autre calcul temporel (erreur 81)');
  if (count(/^GAPR .*\bD1=-?0*\.?0* .*\bD2=0*\.?0*( |$)/)) throw new Error('jeu de données : carte GAPR à jeux nuls dans un calcul PACC ou PCAS');
  return true;
}

/**
 * Contrôle du jeu de données : ordre des cartes d'analyse, cas de référence de la carte FREQ, calculs temporels avec jeux, coordonnées des points (cumul des cartes TANG, BRAN, VALV, CRED,
 * ERED depuis les ancrages et jonctions) égales à celles des nœuds du modèle, lignes de 80 caractères au plus. `origins` :
 * points de départ des parties du modèle (mm).
 */
function checkDeck(text, model, origins = {}) {
  const nodes = new Map([['10', [0, 0, 0]], ...Object.entries(origins)]);
  let pending = model.components.filter((c) => c.type === 'pipe' || c.type === 'valve' || c.type === 'reducer');
  for (let guard = 0; pending.length && guard < 100; guard++) {
    pending = pending.filter((c) => {
      const a = nodes.get(c.n1);
      if (!a) return true;
      nodes.set(c.n2, [a[0] + c.dx, a[1] + c.dy, a[2] + c.dz]);
      return false;
    });
  }
  checkAnalysisOrder(text);
  checkReferenceCase(text);
  checkGappedDynamics(text);
  let pos = null;
  let checked = 0;
  const seen = new Map();
  text.split('\n').forEach((line, i) => {
    if (line.length > 80) throw new Error(`jeu de données, ligne ${i + 1} : ${line.length} caractères`);
    const card = line.slice(0, 4);
    const f = Object.fromEntries([...line.matchAll(/\b([A-Z][A-Z0-9])=(\S+)/g)].map((q) => [q[1], q[2]]));
    if (card === 'COOR') seen.set(f.PT, [+f.AX, +f.AY, +f.AZ].map((v) => v * 1000));
    if (card === 'ANCH' || card === 'JUNC') {
      if (card === 'JUNC' || !pos) pos = seen.get(f.PT);
      if (!pos) throw new Error(`jeu de données, ligne ${i + 1} : point ${f.PT} inconnu`);
    }
    if (['TANG', 'BRAN', 'VALV', 'CRED', 'ERED'].includes(card)) {
      pos = [pos[0] + (+f.DX || 0) * 1000, pos[1] + (+f.DY || 0) * 1000, pos[2] + (+f.DZ || 0) * 1000];
      seen.set(f.PT, pos);
      const ref = nodes.get(f.PT);
      if (ref) {
        checked++;
        if (ref.some((v, k) => Math.abs(v - pos[k]) > 1e-6)) throw new Error(`point ${f.PT} : jeu de données (${pos}) ≠ modèle (${ref})`);
      }
    }
  });
  const free = nodes.size - 1 - Object.keys(origins).length;
  if (checked !== free) throw new Error(`points contrôlés : ${checked} sur ${free}`);
  return checked;
}

// ---------------------------------------------------------------------------------------
// Calculs
// ---------------------------------------------------------------------------------------

function compute() {
  const model = normalizeModel(nonlinearHeader());
  const r = runAnalysis(model);
  const cases = Object.fromEntries(r.cases.map((c) => [c.id, c]));
  const cold = cases.W;
  // état de service réel : poids + dilatation au module à chaud. Le cas de dilatation de
  // l'application est cet état moins le poids seul calculé au même module ; l'ajouter au cas de
  // poids à froid ne redonnerait pas les déplacements de service.
  const service = serviceState(model, r);
  // base linéaire : supports bilatéraux sans jeu ni frottement (cas LCAS)
  const lm = nonlinearHeader({ friction: '' });
  lm.settings.solver = 'linear';
  for (const c of lm.components) {
    if (c.type !== 'support') continue;
    if (c.kind === 'rest') c.kind = 'clamp';
    c.gap = '';
  }
  const lin = runAnalysis(normalizeModel(lm));
  return { model, r, mesh: r.mesh, cold, service, seismic: cases['S1-C'], lin, linCases: Object.fromEntries(lin.cases.map((c) => [c.id, c])) };
}

// ---------------------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------------------

function sheet(C) {
  const { r, mesh, cold, service, seismic, lin, linCases, model } = C;
  const out = [];
  const p = (...a) => out.push(...a);
  const idx = (m, l) => m.nodeIndex.get(l);
  const supports = model.components.filter((c) => c.type === 'support');
  const supIndex = (m, label) => m.supports.findIndex((s) => s.label === label);
  /** Action du support sur la tuyauterie (convention du logiciel de référence), en kN ou kN·m. */
  const act = (m, st, label, d) => -st.supportLoads[supIndex(m, label) * 6 + d] / (d > 2 ? 1e6 : 1e3);
  const nodeOf = (label) => supports.find((c) => c.label === label).node;

  const dispTable = (m, list, points = POINTS, digits = 2) => {
    p(`| Point | ${list.map(([t]) => `${t} DX | DY | DZ`).join(' | ')} |`, `|---|${list.map(() => '---:|---:|---:|').join('')}`);
    for (const [ps, l] of points) p(`| ${ps} | ${list.map(([, st]) => [0, 1, 2].map((k) => n(st.u[idx(m, l) * 6 + k], digits)).join(' | ')).join(' | ')} |`);
    p('');
  };
  const supTable = (m, st, { labels, unsigned = false } = {}) => {
    p('| Support | Point | FX (kN) | FY (kN) | FZ (kN) | MX (kN·m) | MY (kN·m) | MZ (kN·m) |', '|---|---|---:|---:|---:|---:|---:|---:|');
    for (const c of supports) {
      if (labels && !labels.includes(c.label)) continue;
      const v = (d) => (unsigned ? Math.abs(act(m, st, c.label, d)) : act(m, st, c.label, d));
      p(`| ${c.label} | ${pointOf(c.node)} | ${[0, 1, 2].map((d) => n(v(d))).join(' | ')} | ${[3, 4, 5].map((d) => (c.kind === 'anchor' ? n(v(d)) : '–')).join(' | ')} |`);
    }
    p('');
  };

  // ------------------------------------------------------------------ en-tête
  p('# Cas « NL-COLLECTEUR » — valeurs attendues', '');
  p('Valeurs calculées par EasyPipeStress (solveur non linéaire, RCC-M, module à chaud pour la dilatation) sur l’exemple « Cas non linéaire – collecteur à trois dérivations, ressorts, auto-bloquants ». À comparer aux résultats du jeu de données `nl-collecteur.fre`. Fiche et jeux de données produits par `valeurs-attendues-collecteur.mjs`.', '');
  p('Ce que le cas ajoute aux précédents :', '');
  p('- **trois types de dérivation** sur le même collecteur : té forgé, piquage renforcé, piquage non renforcé, tous à dérivation réduite (indice i, module Z de la dérivation) ;');
  p('- **supports à ressort** : deux supports variables et un support constant, dans les cas non linéaires ;');
  p('- **cinq supports non linéaires frottants** : trois appuis simples (dont un qui décolle) et deux butées à jeu (dont une à jeux différents de chaque côté) qui se ferment ;');
  p('- **dispositifs auto-bloquants** : libres en statique, actifs en modal et en séisme ;');
  p('- **séisme spectral** combiné au poids du cas non linéaire (éq. 10, niveau C).', '');

  // ------------------------------------------------------------------ modèle
  p('## 1. Modèle', '');
  p('- P265GH, 300 °C, 3 MPa, tubes pleins d’eau, sans calorifuge ; pesanteur suivant −Z.');
  p('- Collecteur DN200 (219,1 × 8,18) : ancrage PF1 à l’origine, 13 m suivant +X, coude, 5 m suivant +Y, coude, montée de 3 m, coude, 2,5 m suivant +X, ancrage PF2. Coudes de rayon 305 mm.');
  p('- Dérivation 1, DN150 (168,3 × 7,11), au point 30 : 4 m suivant +Y avec un robinet de 150 kg, coude R = 229 mm, descente de 2,5 m, ancrage PF3.');
  p('- Dérivation 2, DN100 (114,3 × 6,02), au point 50 : montée de 1,2 m, coude R = 152 mm, 5 m suivant +Y, coude, 3 m suivant −X, ancrage PF4.');
  p('- Dérivation 3, purge DN80 (88,9 × 5,49), au point 80 : descente de 1,2 m avec un robinet de 40 kg, extrémité libre.');
  p('- Longueurs mesurées aux intersections des axes. Le tronçon de dérivation compris dans le collecteur (du centre à la paroi) est rigide dans les deux logiciels.', '');
  p('| Dérivation | Point | Type | Carte du jeu de données | Dans l’application |', '|---|---|---|---|---|');
  p('| T1 | 30 | té forgé à souder (B16.9) DN200 × DN150 | `BRAN PT=31 TE=1 …` | Té forgé à souder |');
  p('| T2 | 50 | piquage renforcé DN200 × DN100, renfort de 8 mm | `BRAN PT=51 TE=3 PD=8. …` | Té de fabrication renforcé, renfort 8 mm |');
  p('| T3 | 80 | piquage non renforcé DN200 × DN80 | `BRAN PT=81 TE=3 …` | Té de fabrication non renforcé |', '');
  p('| Support | Point | Rôle | Carte du jeu de données |', '|---|---|---|---|');
  for (const c of supports) {
    let card = SUPPORT_CARDS[c.label];
    if (c.kind === 'variable' || c.kind === 'constant') card = card.replace('FO=…', `FO=${(c.preload / 1000).toFixed(3)}`);
    p(`| ${c.label} | ${pointOf(c.node)} | ${c.kind === 'anchor' ? 'ancrage' : ROLES[c.label]} | \`${card}\` |`);
  }
  p('', 'Appuis et butées : raideur 1000 kN/mm, frottement μ = 0,3. Auto-bloquants : 100 kN/mm. Les précharges des supports à ressort sont le poids repris quand ces trois supports sont bloqués verticalement.', '');
  p('| Point du jeu de données | Nœud EasyPipeStress | Position |', '|---|---|---|');
  for (const [ps, l, d] of POINTS) p(`| ${ps} | ${l} | ${d} |`);
  p('', '**Conventions de cette fiche** : déplacements en mm dans le repère global ; efforts = action **du support sur la tuyauterie**, repère global, comme les imprime le logiciel de référence (signe opposé à celui affiché par l’application et par les fiches des cas précédents).', '');
  p('**Poids concentré.** Le logiciel de référence concentre le poids aux points de masse, l’application le répartit. Avec `MP=400` les points de masse sont espacés de 0,35 à 0,53 m selon le diamètre : attendre des écarts de 0,1 à 0,5 % sur les flèches et les réactions de poids, davantage en relatif sur les très petites valeurs (2 % avec `MP=100` sur le cas « NL-APPUI-JEU », voir `comparaison.md`). Les grandeurs gouvernées par la dilatation n’en dépendent presque pas.', '');

  // ------------------------------------------------------------------ états
  const states = Object.fromEntries(r.nonlinear.states.map((s) => [s.name, s]));
  const contactOf = (st, label) => {
    const k = r.nonlinear.contacts.findIndex((c) => mesh.supports[c.support].label === label);
    return { ...st.contacts[k], axis: 'XYZ'[r.nonlinear.contacts[k].dir.findIndex((v) => Math.abs(v) > 0.5)] };
  };
  const frictionOf = (st, label) => st.friction.find((f) => mesh.supports[f.support].label === label);
  const stateText = (st, label) => {
    const c = contactOf(st, label);
    const rest = supports.find((s) => s.label === label).kind === 'rest';
    if (Math.abs(c.force) < 1) return rest ? `**décollé** de ${n(c.d, 2)} mm, effort nul` : `jeu ouvert (D${c.axis} = ${n(c.d, 2)} mm), effort nul`;
    return rest ? `en contact, ${n(Math.abs(c.force) / 1e3)} kN` : `**jeu rattrapé côté ${c.d < 0 ? '−' : '+'}${c.axis}** (D${c.axis} = ${n(c.d, 2)} mm), ${n(Math.abs(c.force) / 1e3)} kN`;
  };
  const frictionText = (st, label) => {
    const f = frictionOf(st, label);
    if (!f?.active) return 'sans objet, le support n’agit pas';
    return f.slip ? `**glisse**, ${n(f.force / 1e3)} kN (= μ·R), déplacement ${n(f.delta, 1)} mm` : `adhère, ${n(f.force / 1e3)} kN pour ${n(f.limit / 1e3)} kN admis`;
  };
  const NL = ['A1', 'A2', 'G2', 'A3', 'G1'];
  p('## 2. Ce que le cas doit montrer', '', '### Supports non linéaires', '');
  p('| Support | Cas 100 (poids seul, 20 °C) | Cas 101 (poids + dilatation, 300 °C) |', '|---|---|---|');
  for (const label of NL) {
    p(`| ${label}, ${ROLES[label].split(',')[0]} | ${stateText(states.W, label)} | ${stateText(states['W+T1'], label)} |`);
    p(`| ${label}, frottement | ${frictionText(states.W, label)} | ${frictionText(states['W+T1'], label)} |`);
  }
  p('', `Itérations (calculs complets) : ${states.W.iterations} pour le cas 100, ${states['W+T1'].iterations} pour le cas 101.`, '');
  p('Direction des forces de frottement dans le cas 101 (force exercée par le support sur la tuyauterie, opposée au glissement) :', '');
  for (const label of NL) {
    const f = frictionOf(states['W+T1'], label);
    if (f?.slip) p(`- ${label} : (${f.dir.map((v) => n(-v, 3)).join(' ; ')})`);
  }
  p('', 'À froid (cas 100), les forces d’adhérence sont petites et dépendent de la raideur d’adhérence, différente dans les deux logiciels : n’y comparer que l’ordre de grandeur.', '');
  p('### Supports à ressort', '');
  p('| Support | Précharge (kN) | Raideur (N/mm) | DZ cas 100 (mm) | Effort cas 100 (kN) | DZ cas 101 (mm) | Effort cas 101 (kN) | Variation |', '|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const c of supports.filter((s) => s.kind === 'variable' || s.kind === 'constant')) {
    const dz = (st) => st.u[idx(mesh, c.node) * 6 + 2];
    const f0 = act(mesh, cold, c.label, 2), f1 = act(mesh, service, c.label, 2);
    p(`| ${c.label} | ${n(c.preload / 1e3)} | ${c.kind === 'variable' ? c.stiffness : '–'} | ${n(dz(cold), 2)} | ${n(f0)} | ${n(dz(service), 2)} | ${n(f1)} | ${n((f1 / f0 - 1) * 100, 1)} % |`);
  }
  p('', 'Effort d’un support variable = précharge − raideur × DZ ; le support constant garde sa précharge.', '');
  p('### Dispositifs auto-bloquants', '');
  p('Libres dans les cas 1, 2, 100 et 101 (effort nul) ; déplacement de leur point suivant leur direction dans le cas 101, c’est-à-dire la course à prévoir :', '');
  p('| Dispositif | Point | Direction | Déplacement cas 101 (mm) | Effort sismique, cas 70 (kN) |', '|---|---|---|---:|---:|');
  for (const c of supports.filter((s) => s.kind === 'snubber')) {
    const d = 'XYZ'.indexOf(c.dir);
    p(`| ${c.label} | ${pointOf(c.node)} | ${c.dir} | ${n(service.u[idx(mesh, c.node) * 6 + d], 2)} | ${n(Math.abs(act(mesh, seismic, c.label, d)))} |`);
  }
  p('');

  // ------------------------------------------------------------------ cas 100 et 101
  p('## 3. Cas non linéaires 100 et 101', '', '### Déplacements (mm)', '');
  dispTable(mesh, [['100', cold], ['101', service]]);
  p('### Action des supports sur la tuyauterie', '', 'Cas 100 — poids seul :', '');
  supTable(mesh, cold);
  p('Cas 101 — poids + dilatation :', '');
  supTable(mesh, service);
  const total = (st) => supports.reduce((a, c) => a + act(mesh, st, c.label, 2), 0);
  p(`Somme des efforts verticaux : ${n(total(cold))} kN dans le cas 100 et ${n(total(service))} kN dans le cas 101 (poids total).`, '');

  // ------------------------------------------------------------------ contraintes
  const rowsOf = (res, eq, config = null) => res.check.rows.filter((x) => x.eq === eq && (x.configuration ?? null) === config);
  const at = (rows, node, elem) => rows.find((x) => x.node === node && x.elem === elem);
  const TEES = [
    ['T1', '30', 'té forgé'],
    ['T2', '50', 'piquage renforcé'],
    ['T3', '80', 'piquage non renforcé'],
  ];
  const legs = (node) => {
    const rows = rowsOf(r, '6').filter((x) => x.node === node);
    return rows.map((x, k) => ({ elem: x.elem, name: x.elem.endsWith('P') ? 'dérivation' : k === 0 ? 'collecteur, côté amont' : 'collecteur, côté aval' }));
  };
  p('## 4. Dérivations : indices, modules et contraintes', '');
  p('Chaque branche est vérifiée au point d’intersection des axes, avec son propre moment. Indice i du collecteur pour les trois branches ; module Z = π·r²·tₙ pour le collecteur et Z = π·r′ₘ²·tₛ pour la dérivation réduite, avec tₛ = min(tₙ du collecteur ; i × tₙ de la dérivation).', '');
  p('| Dérivation | Branche | i | 0,75 i | Z (mm³) |', '|---|---|---:|---:|---:|');
  for (const [name, node, type] of TEES) for (const leg of legs(node)) {
    const x = at(rowsOf(r, '6'), node, leg.elem);
    p(`| ${name}, ${type} | ${leg.name} | ${n(x.detail.i, 3)} | ${n(x.detail.i75, 3)} | ${n(x.detail.Z, 0)} |`);
  }
  p('', 'Formules de la figure C 3680.1 : i = 0,9/h^(2/3), avec h = 4,4·tₙ/r (té forgé), h = (tₙ + tₑ/2)^(5/2)/(r·tₙ^(3/2)) (piquage renforcé, tₑ = 8 mm) et h = tₙ/r (piquage non renforcé), r et tₙ du collecteur.', '');
  p('### Moments (N·m) et contraintes (MPa) aux dérivations', '');
  p('| Dérivation | Branche | M_A cas 100 | Éq. (6) cas 100 | M_C étendue 101 − 100 | Éq. (7) sans E_froid/E_chaud | Éq. (7) EasyPipeStress | M_B séisme | Éq. (10) poids du cas 100 |', '|---|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const [name, node] of TEES) for (const leg of legs(node)) {
    const r6 = at(rowsOf(r, '6'), node, leg.elem), r7 = at(rowsOf(r, '7'), node, leg.elem), r10 = at(rowsOf(r, '10C'), node, leg.elem);
    p(`| ${name} | ${leg.name} | ${n(r6.detail.MA / 1e3, 0)} | ${n(r6.stress, 2)} | ${n(r7.detail.MC / 1e3, 0)} | ${n(r7.stress / r7.detail.kE, 2)} | ${n(r7.stress, 2)} | ${n(r10.detail.MB / 1e3, 0)} | ${n(r10.stress, 2)} |`);
  }
  p('', `L’application ramène l’étendue au module à froid (E_froid/E_chaud = 203/184 = ${n(K_E, 4)}, RCC-M C 3672.3) ; le logiciel de référence ne le fait pas pour une étendue entre deux cas non linéaires (cas 200) : comparer le cas 200 à la colonne « sans E_froid/E_chaud ».`, '');
  p('### Points les plus chargés', '');
  p('| Équation | Cas du jeu de données | Point | Composant | Contrainte (MPa) | Admissible (MPa) | Taux |', '|---|---|---|---|---:|---:|---:|');
  const worst = (rows) => rows.reduce((a, x) => (x.ratio > a.ratio ? x : a));
  const line = (label, kase, x, scale = 1, allow = x.allow) => p(`| ${label} | ${kase} | ${pointOf(x.node)} | ${x.comp} | ${n(x.stress * scale, 2)} | ${n(allow, 1)} | ${n((x.stress * scale) / allow, 3)} |`);
  line('(6) poids + pression', '100', worst(rowsOf(r, '6')));
  line('(7) étendue, sans E_froid/E_chaud', '200', worst(rowsOf(r, '7')), 1 / K_E);
  line('(7) étendue, EasyPipeStress', '–', worst(rowsOf(r, '7')));
  if (rowsOf(r, '8').length) line('(8) poids + pression + étendue, EasyPipeStress', '–', worst(rowsOf(r, '8')));
  line('(10) niveau C, poids du cas 100', '510', worst(rowsOf(r, '10C')));
  line('(10) niveau C, poids du cas 1', '500', worst(rowsOf(lin, '10C')));
  p('', 'Admissibles : S_h = 118 MPa pour l’éq. (6), S_A = 177 MPa pour l’éq. (7), S_h + S_A = 295 MPa pour l’éq. (8), 1,8·S_h = 212,4 MPa pour l’éq. (10) au niveau C. L’application ne joue l’éq. (8) qu’aux points où l’éq. (7) est dépassée ; le cas 400 du jeu de données la donne partout, sans le facteur E_froid/E_chaud sur l’étendue.', '');

  // ------------------------------------------------------------------ base linéaire
  const lw = linCases.W, lt = linCases.T1;
  const MAIN = POINTS.filter(([ps]) => ['20', '30', '32', '34', '40', '50', '54', '60', '70', '80', '84', '85', '90', '95', '100'].includes(ps));
  p('## 5. Base linéaire (cas 1 et 2) et analyse modale', '');
  p('Dans les cas 1 et 2, les cinq supports non linéaires sont des blocages ordinaires, dans les deux sens, sans jeu ni frottement ; les supports variables agissent par leur raideur (et leur précharge dans le cas 1), le support constant par sa précharge dans le cas 1 ; les auto-bloquants sont libres. Ces cas servent à contrôler que les deux modèles sont identiques avant de regarder le reste.', '');
  p('### Déplacements (mm)', '');
  dispTable(lin.mesh, [['Cas 1', lw], ['Cas 2', lt]], MAIN);
  p('### Action des supports sur la tuyauterie', '', 'Cas 1 — poids :', '');
  supTable(lin.mesh, lw);
  p('Cas 2 — dilatation, efforts au module à chaud (tels qu’imprimés) :', '');
  supTable(lin.mesh, lt);
  p('Les butées G1 et G2 bloquent ici la dilatation dans les deux sens, sans jeu : les efforts du cas 2 sont grands, c’est attendu.', '');
  p('### Fréquences propres (Hz)', '');
  const f = r.modal.modes.map((md) => md.freq);
  for (let i = 0; i < 20; i += 10) {
    p(`| Mode | ${f.slice(i, i + 10).map((_, k) => i + k + 1).join(' | ')} |`, `|---|${f.slice(i, i + 10).map(() => '---:|').join('')}`, `| f (Hz) | ${f.slice(i, i + 10).map((v) => n(v, 2)).join(' | ')} |`, '');
  }
  p(`Module à froid (carte \`FREQ RF=1\`) ; ${f.filter((v) => v <= 100).length} modes jusqu’à 100 Hz. En dynamique, les cinq supports non linéaires agissent dans les deux sens et sans jeu, les trois auto-bloquants sont actifs, les supports variables agissent par leur raideur ; le frottement n’intervient pas.`, '');

  // ------------------------------------------------------------------ séisme
  p('## 6. Séisme (cas 70) et équation (10)', '');
  const sp = model.loadCases.find((c) => c.type === 'seismic').spectra.X.points;
  p('Spectre à 5 %, identique suivant X et Y, multiplié par 2/3 suivant Z ; interpolation linéaire ; combinaison CQC des modes, racine de la somme des carrés des directions ; modes jusqu’à 100 Hz et correction de masse manquante.', '');
  p(`| Fréquence (Hz) | ${sp.map((q) => n(q[0], 1)).join(' | ')} |`, `|---|${sp.map(() => '---:|').join('')}`, `| Accélération (g) | ${sp.map((q) => n(q[1], 2)).join(' | ')} |`, '');
  p('### Déplacements sismiques (mm, valeurs maximales sans signe)', '');
  dispTable(mesh, [['Cas 70', seismic]], MAIN);
  p('### Efforts sismiques dans les supports (valeurs maximales sans signe)', '');
  supTable(mesh, seismic, { unsigned: true });
  p('### Équation (10), niveau C, aux dérivations (MPa)', '');
  p('P·Dₒ/(4tₙ) + 0,75i·(M_A + M_B)/Z ≤ 1,8·S_h, avec M_B du cas 70. Cas 500 : M_A du cas 1 (poids linéaire). Cas 510 : M_A du cas 100 (poids non linéaire).', '');
  p('| Dérivation | Branche | M_B (N·m) | M_A cas 1 (N·m) | Éq. (10), cas 500 | M_A cas 100 (N·m) | Éq. (10), cas 510 |', '|---|---|---:|---:|---:|---:|---:|');
  for (const [name, node] of TEES) for (const leg of legs(node)) {
    const a = at(rowsOf(lin, '10C'), node, leg.elem), b = at(rowsOf(r, '10C'), node, leg.elem);
    p(`| ${name} | ${leg.name} | ${n(b.detail.MB / 1e3, 0)} | ${n(a.detail.MA / 1e3, 0)} | ${n(a.stress, 2)} | ${n(b.detail.MA / 1e3, 0)} | ${n(b.stress, 2)} |`);
  }
  p('', 'L’application vérifie aussi le poids dans la configuration de service (appui A3 retiré, jeux fermés), sans équivalent dans le jeu de données ; ces lignes W(T1) ne figurent pas ici.', '');

  // ------------------------------------------------------------------ variante
  p('## 7. Variante `nl-collecteur-piquage.fre`', '');
  p('Même jeu de données, la purge DN80 étant déclarée en « piquage » de la figure C 3680.2 (`BRAN PT=81 TE=0`) au lieu de piquage non renforcé. L’application n’a pas encore ce type ; la raideur étant la même, déplacements, efforts et moments doivent être identiques à ceux du jeu principal, et seules les contraintes au point 80 changent. Le listing donnera les indices retenus pour le collecteur et pour la dérivation, à rapprocher de la figure :', '');
  const run = pipeSection(model.sections.find((s) => s.id === 'DN200')), br = pipeSection(model.sections.find((s) => s.id === 'DN80'));
  const k23 = (run.rm / run.t) ** (2 / 3);
  const iRun = 0.4 * k23 * (br.rm / run.rm), iBr = 1.5 * k23 * Math.sqrt(br.rm / run.rm) * (br.t / run.t) * (br.rm / (br.od / 2));
  p(`- collecteur : i = 0,4·(R_m/T_r)^(2/3)·(r′_m/R_m) = ${n(iRun, 3)}, porté au minimum de la figure (1,5 d’après notre relevé) ; Z = π·R_m²·T_r = ${n(Math.PI * run.rm ** 2 * run.t, 0)} mm³ ;`);
  p(`- dérivation : i = 1,5·(R_m/T_r)^(2/3)·(r′_m/R_m)^(1/2)·(T′_b/T_r)·(r′_m/r_p) = ${n(iBr, 3)} avec T′_b = ${String(br.t).replace('.', ',')} mm et r_p = ${n(br.od / 2, 2).replace('.', ',')} mm (tube de dérivation sans surépaisseur) ; Z = π·r′_m²·T′_b = ${n(Math.PI * br.rm ** 2 * br.t, 0)} mm³ ;`);
  p(`- conditions d’emploi : R_m/T_r = ${n(run.rm / run.t, 1).replace('.', ',')} ≤ 50 et r′_m/R_m = ${n(br.rm / run.rm, 3).replace('.', ',')} ≤ 0,5.`, '');
  p('Ces valeurs sont tirées de la figure, pas de l’application : elles sont à confirmer par le listing avant d’ajouter le type.', '');
  return out.join('\n');
}

export { compute, deck, checkDeck, POINTS };

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const C = compute();
  const main = deck(C.model), variant = deck(C.model, { branch: 0 });
  const checked = checkDeck(main, C.model);
  checkDeck(variant, C.model);
  fs.writeFileSync(`${HERE}nl-collecteur.fre`, main);
  fs.writeFileSync(`${HERE}nl-collecteur-piquage.fre`, variant);
  fs.writeFileSync(`${HERE}nl-collecteur-valeurs-attendues.md`, sheet(C));
  console.log(`nl-collecteur.fre, nl-collecteur-piquage.fre (${checked} points contrôlés), nl-collecteur-valeurs-attendues.md`);
}
