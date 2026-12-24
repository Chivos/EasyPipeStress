// Ligne « COMPLEXE » : une seule description, dont sont tirés le modèle de l'application et le jeu de
// données du logiciel de référence, pour chacun des quatre codes.
//
// Ce que la ligne réunit, et que les cas précédents ne couvraient pas ensemble :
//   - tracé dans l'espace, avec un tronçon en biais (coudes à 47°) et un coude à 45° hors des axes ;
//   - coudes à rayon long, cintre de rayon 1 m, té forgé, piquage renforcé, piquage non renforcé ;
//   - réduction concentrique, réduction excentrique à fond plat (axe décalé), robinets ;
//   - deux zones de température et de pression, déplacements imposés aux quatre ancrages (assez
//     grands pour dépasser l'étendue admissible, donc faire jouer les équations combinées) ;
//   - support variable, support constant, guides, auto-bloquants ;
//   - trois spectres différents suivant X, Y et Z, à deux pics chacun.
//
// Utilisé par valeurs-attendues-complexe.mjs (statique et séisme spectral, quatre codes),
// valeurs-attendues-complexe-adamos.mjs (solveur temporel, butées à jeu) et par
// tests/codes-independants.test.mjs (contre-calcul des contraintes).
import { emptyModel, ensureIds, normalizeModel } from '../../src/core/model.js';
import { pipeSection } from '../../src/core/sections.js';

// ---------------------------------------------------------------------------------------
// Données communes
// ---------------------------------------------------------------------------------------

/** Sections : repère → [numéro de carte, diamètre extérieur, épaisseur] (mm). */
export const SECTIONS = { DN200: [1, 219.1, 8.18], DN150: [2, 168.3, 7.11], DN100: [3, 114.3, 6.02], DN80: [4, 88.9, 5.49] };

/** Zones : température (°C) et pression (MPa), de calcul et de service. */
export const ZONES = { H: { T: 300, P: 4 }, W: { T: 180, P: 2.5 } };

/**
 * Matériau : E (GPa), α (10⁻⁶/°C, moyen depuis 20 °C), S et S_y (MPa). E et α usuels d'un acier au
 * carbone ; S et S_y FICTIFS, choisis pour passer au-dessus du plafond de 138 MPa du B31.3 à froid.
 */
export const MATERIAL = [
  [20, 203, 11.2, 150, 265], [100, 198, 11.7, 144, 226], [150, 195, 12.1, 138, 213], [200, 191, 12.5, 130, 192],
  [250, 188, 12.9, 120, 171], [300, 184, 13.3, 110, 154], [350, 180, 13.6, 100, 141],
];
/** Résistance à la traction (MPa) : assez haute pour ne plafonner aucun admissible. */
export const TENSILE = 460;

/** Spectres de plancher (Hz, g), un par direction. */
export const SPECTRA = {
  X: [[0.5, 0.12], [1.5, 0.35], [3.2, 1.2], [4.8, 1.2], [6.5, 0.6], [9.5, 0.9], [12.5, 0.9], [18, 0.5], [33, 0.35], [50, 0.35]],
  Y: [[0.5, 0.15], [1.4, 0.5], [2.1, 0.9], [3, 0.9], [4.5, 0.55], [7, 1.3], [9.5, 1.3], [15, 0.6], [30, 0.4], [50, 0.4]],
  Z: [[0.5, 0.06], [2, 0.25], [5.5, 0.8], [8.5, 0.8], [11, 0.5], [14, 1.1], [19, 1.1], [27, 0.5], [40, 0.3], [50, 0.3]],
};
export const DAMPING = 5; // %
export const CUTOFF = 100; // Hz
const COLD = 20; // °C

const RIGID = 1000; // kN/mm
const SNUBBER = 100; // kN/mm

// ---------------------------------------------------------------------------------------
// Tracé
// ---------------------------------------------------------------------------------------

/*
 * Étapes, dans l'ordre des cartes (longueurs en mm) :
 *   anchor(point, repère, déplacement imposé)    ancrage
 *   pipe(point, dx, dy, dz)                      tube droit jusqu'au point (sommet, si un coude suit)
 *   bend(point de sortie, rayon)                 coude au dernier point
 *   valve(point, dx, dy, dz, masse kg)           robinet
 *   reducer(point, dx, dy, dz, section, type, angle, EW)
 *   support(repère, nature, direction, …)        support au dernier point
 *   zone(repère)                                 température et pression des éléments suivants
 */
const anchor = (node, label, move) => ({ op: 'anchor', node, label, move });
const pipe = (to, dx, dy, dz) => ({ op: 'pipe', to, d: [dx, dy, dz] });
const bend = (exit, radius) => ({ op: 'bend', exit, radius });
const valve = (to, dx, dy, dz, mass) => ({ op: 'valve', to, d: [dx, dy, dz], mass });
const reducer = (to, dx, dy, dz, section, kind, alpha, ew) => ({ op: 'reducer', to, d: [dx, dy, dz], section, kind, alpha, ew });
const support = (label, type, o = {}) => ({ op: 'support', label, type, ...o });
const zone = (id) => ({ op: 'zone', id });

export const RUNS = [
  {
    from: '10', section: 'DN200', zone: 'H',
    steps: [
      anchor('10', 'PF1', [2, -1, 3]),
      pipe('20', 1800, 0, 0), support('A1', 'rigid', { dir: 'Z' }),
      pipe('30', 1500, 0, 0),
      pipe('40', 1700, 0, 0), bend('41', 305),
      pipe('50', 0, 0, 3200), bend('51', 1000),
      pipe('60', 0, 2600, 0),
      pipe('65', 0, 1200, 0), support('G1', 'rigid', { dir: 'X' }), support('V1', 'variable', { stiffness: 0.12, load: 4.2 }),
      pipe('70', 0, 1400, 0), bend('71', 305),
      pipe('80', 1200, 1200, 500), bend('81', 305),
      pipe('90', 1400, 0, 0), support('A2', 'rigid', { dir: 'Z' }), support('SN1', 'snubber', { dir: 'Y' }),
      reducer('91', 152, 0, 0, 'DN150', 'concentric', 9.5, 2),
      pipe('100', 1600, 0, 0),
      pipe('110', 1300, 0, 0), bend('111', 229),
      pipe('120', 0, 0, -1600), bend('121', 229),
      pipe('130', 0, 1000, 0),
      valve('131', 0, 500, 0, 180),
      pipe('140', 0, 900, 0), support('A3', 'rigid', { dir: 'Z' }),
      reducer('141', 0, 140, -27, 'DN100', 'eccentric', 21.1, 1),
      pipe('150', 0, 1500, 0), bend('151', 152),
      pipe('160', 2000, 0, 0), support('A4', 'rigid', { dir: 'Z' }), support('G2', 'rigid', { dir: 'Y' }),
      pipe('170', 1200, 0, 0), anchor('170', 'PF2', [-10, 5, 0]),
    ],
  },
  {
    // té forgé T1 : DN150, zone plus froide après le premier tronçon
    from: '30', tee: { label: 'T1', type: 'welding' }, section: 'DN150', zone: 'H',
    steps: [
      pipe('31', 0, -400, 0),
      zone('W'),
      pipe('32', 0, -1100, 0), support('A5', 'rigid', { dir: 'Z' }),
      pipe('33', 0, -1000, 0), bend('34', 229),
      pipe('35', -900, -900, 0), bend('36', 229),
      pipe('37', 0, 0, -1800), anchor('37', 'PF3', [-35, 35, -15]),
    ],
  },
  {
    // piquage renforcé T2 : DN100
    from: '60', tee: { label: 'T2', type: 'reinforced', pad: 8 }, section: 'DN100', zone: 'H',
    steps: [
      pipe('61', 0, 0, 300),
      pipe('62', 0, 0, 1100), bend('63', 152),
      pipe('64', 1800, 0, 0), support('C1', 'constant', { load: 0.95 }), support('SN2', 'snubber', { dir: 'Y' }),
      pipe('66', 1500, 0, 0), bend('67', 152),
      pipe('68', 0, -1700, 0), anchor('68', 'PF4', [35, -40, 40]),
    ],
  },
  {
    // piquage non renforcé T3 : purge DN80, extrémité libre, coude à 45°
    from: '100', tee: { label: 'T3', type: 'unreinforced' }, section: 'DN80', zone: 'H',
    steps: [
      pipe('101', 0, -300, 0),
      pipe('102', 0, -400, 0),
      valve('103', 0, -250, 0, 35),
      pipe('104', 0, -350, 0), bend('105', 114),
      pipe('106', 0, -400, -400),
    ],
  },
];

// ---------------------------------------------------------------------------------------
// Codes
// ---------------------------------------------------------------------------------------

/**
 * Réglages par code : carte IDEN (CD) et TITL, paramètres de l'application, coefficient k des trois
 * niveaux (champ FS), numéros des options de sortie.
 * Correction de pression des coudes : appliquée au seul CODETI, dans les deux logiciels (OF=0).
 */
export const CODES = {
  'rccm-c': { file: 'cx-rccm', cd: '8', name: 'RCC-M CLASSE 2, ED. 2012', titl: 'CV=7 MD=1 HS=1 PR=0 BL=3', levels: [3, 4, 5], params: {} },
  'en13480-3': { file: 'cx-en13480', cd: 'F', name: 'EN 13480-3:2017', titl: 'CV=3 MD=1 HS=1 PR=0 OF=1 BL=3', levels: [3, 3, 3], fs: [1.2, 1.3, 1.8], flush: 0, params: {} },
  'b31-3': { file: 'cx-b313', cd: '4', name: 'ASME B31.3, ED. 2014', titl: 'CV=13 MD=1 HS=1 PR=0 OF=1 BL=3', levels: [3], params: {} },
  codeti: { file: 'cx-codeti', cd: '5', name: 'CODETI, ED. 2013', titl: 'CV=5 MD=1 HS=1 PR=1 OF=0 BL=3', levels: [3, 3, 3], fs: [1.2, 1.5, 1.8], flush: 0, params: { pressureCorrection: true } },
};

// ---------------------------------------------------------------------------------------
// Modèle de l'application
// ---------------------------------------------------------------------------------------

/** La butée du point 160 (B4) remplace le guide G2 : même point, même direction. */
const replacesG2 = (stops) => stops.some((b) => b.node === '160');

/**
 * Modèle brut de la ligne pour un code. `extraSupports` : supports ajoutés ; `cold` et `stops` :
 * voir geometryCards (`stops` : { label, node, dir, gap: [côté −, côté +] en mm, stiffness en kN/mm }).
 */
export function complexModel(codeId = 'rccm-c', { extraSupports = [], cold = false, stops = [] } = {}) {
  const m = emptyModel();
  Object.assign(m.meta, {
    title: `Ligne complexe – ${CODES[codeId].name}`,
    notes: 'Modèle jumeau d’un jeu de données de docs/validation (ligne « COMPLEXE »). Contraintes admissibles fictives.',
  });
  Object.assign(m.settings, { solver: 'linear', bendInnerPoints: false });
  m.sections = Object.entries(SECTIONS).map(([id, [, od, t]]) => ({ id, name: `${id} (${od} × ${t})`, od, t, millTol: 12.5, corrosion: 0, fluidDensity: 1000, insulThk: 0, insulDensity: 0 }));
  m.materials = [{ id: 'ACIER', name: 'Acier au carbone (S et S_y fictifs)', density: 7850, table: MATERIAL.map(([T, E, alpha, S, Sy]) => ({ T, E: E * 1000, alpha, S, Sy })) }];
  const add = (c) => m.components.push(c);
  for (const run of RUNS) {
    let at = run.from, section = run.section, z = run.zone;
    const cond = () => ({ material: 'ACIER', T1: cold ? COLD : ZONES[z].T, P1: ZONES[z].P });
    if (run.tee) add({ type: 'tee', node: run.from, teeType: run.tee.type, pad: run.tee.pad ?? '', sif: '', label: run.tee.label });
    for (const s of run.steps) {
      const d = s.d && { dx: s.d[0], dy: s.d[1], dz: s.d[2] };
      if (s.op === 'zone') z = s.id;
      else if (s.op === 'anchor') add({ type: 'support', node: s.node, kind: 'anchor', imposed: cold ? '' : s.move.join(' '), label: s.label });
      else if (s.op === 'bend') add({ type: 'bend', node: at, radiusType: '', radius: s.radius, t: '', divisions: '' });
      else if (s.op === 'pipe') add({ type: 'pipe', n1: at, n2: s.to, ...d, section, ...cond() });
      else if (s.op === 'valve') add({ type: 'valve', n1: at, n2: s.to, ...d, mass: s.mass, stiffFactor: 10, section, label: `Robinet ${s.to}` });
      else if (s.op === 'reducer') {
        add({ type: 'reducer', n1: at, n2: s.to, ...d, kind: s.kind, section, section2: s.section, weld: s.ew === 1 ? 'flush' : 'aswelded', alpha: s.alpha, ...cond() });
        section = s.section;
      } else if (s.label === 'G2' && replacesG2(stops)) continue;
      else if (s.type === 'rigid') add({ type: 'support', node: at, kind: 'custom', dofs: `D${s.dir}`, stiffness: RIGID * 1000, label: s.label });
      else if (s.type === 'variable') add({ type: 'support', node: at, kind: 'variable', stiffness: s.stiffness * 1000, preload: s.load * 1000, label: s.label });
      else if (s.type === 'constant') add({ type: 'support', node: at, kind: 'constant', preload: s.load * 1000, label: s.label });
      else if (s.type === 'snubber') add({ type: 'support', node: at, kind: 'snubber', dir: s.dir, stiffness: SNUBBER * 1000, label: s.label });
      if (s.to) at = s.to;
    }
  }
  for (const s of extraSupports) add({ type: 'support', ...s });
  for (const b of stops) add({ type: 'support', node: b.node, kind: 'custom', dofs: `D${b.dir}`, gap: b.gap.join('/'), stiffness: b.stiffness * 1000, label: b.label });
  const seismic = m.loadCases.find((c) => c.type === 'seismic');
  Object.assign(seismic, {
    active: true,
    levels: ['B', 'C', 'D'].map((level) => ({ level, enabled: true, factor: 1 })),
    damping: DAMPING, cutoff: CUTOFF, modal: 'CQC', directional: 'SRSS', missingMass: true, rigid: 'none', interp: 'linear', sameHorizontal: false,
    spectra: Object.fromEntries(Object.entries(SPECTRA).map(([d, points]) => [d, { factor: 1, points: points.map((p) => [...p]) }])),
  });
  m.code = { id: codeId, params: { cycles: 7000, ...CODES[codeId].params } };
  return ensureIds(m);
}

export const normalized = (codeId, options) => normalizeModel(complexModel(codeId, options));

// ---------------------------------------------------------------------------------------
// Jeu de données
// ---------------------------------------------------------------------------------------

/** Nombre d'une carte : point décimal toujours présent, zéros de fin retirés. */
const num = (x, d = 3) => (+x).toFixed(d).replace(/0+$/, '');
const metres = (mm) => num(mm / 1000);

/**
 * Cartes de géométrie et de supports, communes aux quatre codes et au cas temporel.
 * `cold` : tout à 20 °C, sans cas de dilatation ; `stops` : butées à jeu ; `flush` : valeur du champ EW
 * d'une soudure arasée. EW=1 est refusé (erreur 10) avec l'EN 13480-3 et le CODETI : EW=0, sans soudure,
 * y donne le même indice (i = 1).
 */
export function geometryCards({ cold = false, stops = [], flush = 1 } = {}) {
  const L = [];
  const p = (...s) => L.push(...s);
  const inc = (d) => ['DX', 'DY', 'DZ'].map((k, i) => (d[i] ? `${k}=${metres(d[i])}` : '')).filter(Boolean).join(' ');
  let current = null;
  const setZone = (id) => {
    if (id === current) return;
    current = id;
    const { T, P } = ZONES[id];
    // cas 1 : à 20 °C, donc au module à froid ; l'admissible est pris à la température de calcul (DESN)
    p(`* zone ${id} : ${cold ? COLD : T} C, ${num(P)} MPa`, `DESN TE=${num(cold ? COLD : T)} PR=${num(P)}`, `OPER CA=1 TE=${num(COLD)} PR=${num(P)}`);
    if (!cold) p(`OPER CA=2 TE=${num(T)} PR=${num(P)}`);
  };
  for (const run of RUNS) {
    let at = run.from, first = true, label = run.from;
    p(`* ${'='.repeat(20)} ${run.tee ? `${run.tee.label} : DERIVATION AU POINT ${run.from}` : 'LIGNE PRINCIPALE'}`);
    setZone(run.zone);
    p(`CROS CD=${SECTIONS[run.section][0]}`);
    if (run.tee) p(`JUNC PT=${run.from}`);
    for (const s of run.steps) {
      if (s.op === 'zone') setZone(s.id);
      else if (s.op === 'anchor') {
        p(`ANCH PT=${s.node}`);
        if (!cold) p(`AMVT CA=2 PT=${s.node} DX=${num(s.move[0])} DY=${num(s.move[1])} DZ=${num(s.move[2])}`);
      } else if (s.op === 'pipe' && run.tee && first) {
        const te = run.tee.type === 'welding' ? 'TE=1' : `TE=3${run.tee.pad ? ` PD=${num(run.tee.pad)}` : ''}`;
        p(`BRAN PT=${s.to} ${te} ${inc(s.d)}`);
        first = false;
      } else if (s.op === 'pipe') p(`TANG PT=${s.to} ${inc(s.d)}`);
      else if (s.op === 'bend') p(`BRAD PT=${s.exit} RA=${metres(s.radius)}`);
      else if (s.op === 'valve') p(`VALV PT=${s.to} ${inc(s.d)} MA=${metres(s.mass)} PB=${s.to}B TH=10`);
      else if (s.op === 'reducer') p(`${s.kind === 'eccentric' ? 'ERED' : 'CRED'} PT=${s.to} EW=${s.ew === 1 ? flush : s.ew} ${inc(s.d)} AN=${num(s.alpha)}`, `CROS CD=${SECTIONS[s.section][0]}`);
      else if (s.label === 'G2' && replacesG2(stops)) continue;
      else if (s.type === 'rigid') p(`RSTN PT=${label} D${s.dir}=1 SP=${num(RIGID)}`);
      else if (s.type === 'variable') p(`VSUP PT=${label} DZ=1 FO=${num(s.load)} SP=${num(s.stiffness)}`);
      else if (s.type === 'constant') p(`CSUP PT=${label} DZ=1 FO=${num(s.load)}`);
      else if (s.type === 'snubber') p(`SNUB PT=${label} D${s.dir}=1 SP=${num(SNUBBER)}`);
      if (s.to) {
        at = s.to;
        label = s.to;
        for (const b of stops.filter((x) => x.node === at)) p(`GAPR PT=${at} D${b.dir}=1 D1=${num(-b.gap[0])} D2=${num(b.gap[1])} K1=${num(b.stiffness)} K2=${num(b.stiffness)}`);
      }
    }
    p('');
  }
  p('ENDP');
  return L;
}

/** Cartes du matériau et des sections. */
export function propertyCards(codeId) {
  const L = ['*----------------------------MATERIAU (SH ET SY FICTIFS)', 'MATH CD=100 EX=2 TY=1 TX=350. TA=20. AL=/ACIER AU CARBONE/'];
  const last = MATERIAL.length - 1;
  MATERIAL.forEach(([T, E, a, S, Sy], i) => {
    const head = `MATD TE=${num(T)} EH=${num(E)} EX=${num(a)} SH=${num(S)}`;
    if (codeId === 'en13480-3' || codeId === 'codeti') L.push(`${head} RP=${num(Sy)} RM=${num(TENSILE)}${codeId === 'en13480-3' && i === last ? ` FL=${num(S)}` : ''}`);
    else L.push(`${head} SY=${num(Sy)}${codeId === 'b31-3' ? ` SU=${num(TENSILE)}` : ''}`);
  });
  L.push('*----------------------------SECTIONS', '* acier seul (kg par m), plein d eau, sans calorifuge');
  for (const [cd, od, t] of Object.values(SECTIONS)) L.push(`CROS CD=${cd} OD=${num(od)} WT=${num(t)} MA=${num(pipeSection({ od, t }).A * 7850e-6)} SO=1`);
  L.push('MATL CD=100');
  return L;
}

/** Cartes des spectres (un par direction). */
const spectrumCards = () => {
  const L = ['* spectres de plancher a 5 % : frequence (Hz), acceleration (g)', `SPEC EV=1 BT=${num(DAMPING)}`, '     LV=1'];
  for (const [d, points] of Object.entries(SPECTRA)) {
    L.push(`     DI=${d}`);
    for (let i = 0; i < points.length; i += 3) L.push(`     ${points.slice(i, i + 3).map(([f, a]) => `FR=${f.toFixed(5)} AC=${a.toFixed(5)}`).join(' ')}`);
  }
  return L;
};

/** Jeu de données complet : poids, dilatation, séisme spectral et contraintes du code. */
export function complexDeck(codeId) {
  const c = CODES[codeId];
  const L = [
    `IDEN JB=1 CD=${c.cd} IU=0 OU=0 GR=-Z VA=0 PL=/LIGNE COMPLEXE/`,
    `TITL ${c.titl}`,
    `* ${'='.repeat(68)}`,
    `* LIGNE COMPLEXE, ${c.name}`,
    '*  CAS 1  : POIDS + PRESSION',
    '*  CAS 2  : DILATATION ET DEPLACEMENTS DES ANCRAGES',
    '*  CAS 40 : SEISME SPECTRAL, TROIS SPECTRES DIFFERENTS',
    `*  CAS 400 : POIDS + DILATATION ; CAS 500${c.levels.length > 1 ? ' A 502' : ''} : POIDS + SEISME`,
    '* VALEURS ATTENDUES : CX-VALEURS-ATTENDUES.MD',
    `* ${'='.repeat(68)}`,
    '* RF=1 : modes au module du cas 1 (20 C)',
    `FREQ RF=1 FR=${CUTOFF} MP=400 RP=0 TI=/MODES/`,
    'LCAS CA=1 TY=3 EQ=2 TI=/POIDS + PRESSION/',
    'LCAS CA=2 TY=0 EQ=7 TI=/DILATATION/',
    '* CQC, SRSS des directions, masse manquante en SRSS',
    'RCAS CA=40 EV=1 TY=1 LO=0 SU=C FX=1 FY=1 FZ=1 TI=/SEISME SPECTRAL/',
    'CSTR CA=400 RF=1 ME=0 EQ=8 MA=1 MC=2 TI=/POIDS + DILATATION/',
  ];
  if (c.fs) L.push('* FS : coefficient k de l admissible, un par niveau');
  c.levels.forEach((eq, i) => L.push(`CSTR CA=${500 + i} RF=1 ME=3 EQ=${eq} MA=1 MB=40${c.fs ? ` FS=${num(c.fs[i])}` : ''} TI=/POIDS + SEISME, NIVEAU ${i + 1}/`));
  L.push(...spectrumCards(), '', ...propertyCards(codeId), '*----------------------------ORIGINE', 'COOR PT=10 AX=0. AY=0. AZ=0.', '*----------------------------TRACE', ...geometryCards({ flush: c.flush }));
  return `${L.join('\n')}\n`;
}

/**
 * Jeu de données du calcul temporel (accélérations importées, fichier THACC), à 20 °C, avec le RCC-M.
 * @param stops butées à jeu, jeux mesurés depuis la position de la ligne sous son poids : méthode ADAMOS
 *              (carte PACC) ; aucune : calcul temporel linéaire (carte RACC)
 * @param cutoff, settings coupure (Hz) et réglages de convergence de la carte PACC : avec ces tolérances, le
 *              calcul aboutit à 600 et 900 Hz, pas à 100 ni à 300 Hz
 */
export function complexTimeDeck(stops = [], { cutoff = 600, settings = 'IT=999 E1=0.001 E2=1. E3=.00001 E4=10000.' } = {}) {
  const gapped = stops.length > 0, id = gapped ? 50 : 40;
  const L = [
    `IDEN JB=1 CD=8 IU=0 OU=0 GR=-Z VA=0 PL=/LIGNE COMPLEXE TEMPOREL${gapped ? '' : ' 0'}/`,
    `TITL ${CODES['rccm-c'].titl}`,
    `* ${'='.repeat(68)}`,
    `* LIGNE COMPLEXE A 20 C, ${gapped ? 'PASSAGE 1 : BUTEES A JEU SOUS SEISME' : 'PASSAGE 0 : TEMPOREL LINEAIRE, SANS BUTEE'}`,
    '*  CAS 1   : POIDS + PRESSION',
    gapped ? '*  CAS 50  : PACC, METHODE ADAMOS, BUTEES B1 A B4 ACTIVES' : '*  CAS 40  : RACC, CONTROLE DES SIGNAUX ET DU MODELE',
    `*  CAS 500 : EQUATION 10 : CAS 1 + CAS ${id}`,
    '* FICHIER D ACCELERATIONS : MOT-CLE THACC DU FICHIER DE COMMANDES',
    '* VALEURS ATTENDUES : CX-ADAMOS-VALEURS-ATTENDUES.MD',
    `* ${'='.repeat(68)}`,
    `FREQ RF=1 FR=${gapped ? cutoff : CUTOFF} MP=400 RP=0 TI=/MODES${gapped ? ' SANS BUTEE' : ''}/`,
    'LCAS CA=1 TY=3 EQ=2 TI=/POIDS + PRESSION/',
    ...(gapped
      ? [`PACC CA=50 EV=1 TY=1 DP=${num(DAMPING)} AR=0 FR=${cutoff}.`, `     ${settings}`, '     TI=/ADAMOS BUTEES/']
      : [`RACC CA=40 EV=1 TY=1 CO=0 FX=1 FY=1 FZ=1 SU=0 LO=0 DP=${num(DAMPING)}`, '     TI=/TEMPOREL SANS BUTEE/', '     FD=0 AR=0 1-9999']),
    `CSTR CA=500 RF=1 ME=3 EQ=3 MA=1 MB=${id} TI=/POIDS + SEISME TEMPOREL/`,
    '', ...propertyCards('rccm-c'), '*----------------------------ORIGINE', 'COOR PT=10 AX=0. AY=0. AZ=0.', '*----------------------------TRACE',
    ...(gapped ? ['* GAPR B1 a B4 : jeux D1 (cote negatif) et D2 (cote positif) en mm, depuis la', '* position de la ligne sous son poids'] : []),
    ...geometryCards({ cold: true, stops }),
  ];
  return `${L.join('\n')}\n`;
}
