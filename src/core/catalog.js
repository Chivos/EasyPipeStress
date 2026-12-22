import { t } from '../i18n.js';
import { sheetWithoutS } from './allowables.js';
// Catalogue privé de matériaux : fichier CSV tenu par l'utilisateur (saisi à la main
// ou par une IA locale à partir du texte d'un code ou d'une norme), chargé dans le
// navigateur et conservé dans son stockage local. Rien n'est publié ni envoyé :
// le site est statique, le fichier est lu sur le poste.
//
// Format (détaillé dans docs/catalogue/README.md) : une ligne par matériau et par
// température ; les colonnes descriptives se remplissent sur la première ligne du
// matériau et peuvent rester vides sur les suivantes. Séparateur « ; », « , » ou
// tabulation ; virgule décimale admise quand le séparateur n'est pas la virgule ;
// lignes commençant par « # » ignorées.

/** Colonnes du fichier, dans l'ordre du modèle. */
export const CATALOG_COLUMNS = [
  { key: 'repere', label: t('Repère court du matériau (devient son repère dans le projet)') },
  { key: 'designation', label: t('Désignation complète') },
  { key: 'famille', label: t('Famille (voir la liste)') },
  { key: 'source', label: t('Code ou norme d’origine des valeurs') },
  { key: 'edition', label: t('Édition, modificatif') },
  { key: 'reference', label: t('Tableaux ou pages d’où viennent les valeurs') },
  { key: 'codes', label: t('Codes du projet pour lesquels la colonne S est valable') },
  { key: 'masse_volumique', label: 'kg/m³' },
  { key: 'poisson', label: t('coefficient de Poisson (0,3 si vide)') },
  { key: 'Re_min', label: t('MPa, limite d’élasticité minimale spécifiée à l’ambiante (facultative ; Sy de la première ligne si vide)') },
  { key: 'Rm_min', label: t('MPa, résistance à la traction minimale spécifiée à l’ambiante (facultative ; Rm de la première ligne si vide)') },
  { key: 'allongement', label: t('%, allongement à rupture A (facultatif, pour calculer S)') },
  { key: 'T', label: '°C' },
  { key: 'E', label: 'MPa' },
  { key: 'alpha', label: t('10⁻⁶/°C, coefficient MOYEN entre 20 °C et T') },
  { key: 'S', label: t('MPa, contrainte admissible du code (voir « codes ») ; colonne vide : calculée par la règle du code') },
  { key: 'Sy', label: t('MPa, limite d’élasticité R_p0,2 (facultative si S est donnée)') },
  { key: 'Rp1', label: t('MPa, limite R_p1,0 (facultative, pour calculer S)') },
  { key: 'Rm', label: t('MPa, résistance à la traction à la température T (facultative, pour calculer S)') },
  { key: 'note', label: t('remarque libre') },
];

const META = ['designation', 'famille', 'source', 'edition', 'reference', 'codes', 'masse_volumique', 'poisson', 'Re_min', 'Rm_min', 'allongement', 'note'];

/** Familles reconnues : clé du fichier → libellé. */
export const FAMILIES = {
  carbone: t('Acier au carbone'),
  'faiblement-allie': t('Acier faiblement allié'),
  'inox-austenitique': t('Inox austénitique'),
  'inox-austeno-ferritique': t('Inox austéno-ferritique'),
  'inox-ferritique': t('Inox ferritique ou martensitique'),
  nickel: t('Alliage de nickel'),
  autre: t('Autre'),
};

/** Codes du projet : clé du fichier → identifiant du code dans l'application. */
export const CATALOG_CODES = { rccm: 'rccm-c', en13480: 'en13480-3', b313: 'b31-3', codeti: 'codeti' };
export const CODE_LABELS = { 'rccm-c': 'RCC-M', 'en13480-3': 'EN 13480-3', 'b31-3': 'ASME B31.3', codeti: 'CODETI' };

/** Clé normalisée : minuscules, sans accents, espaces, points, tirets ni soulignés. */
const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s._\-–]+/g, '');

const HEADER_ALIASES = {
  repere: 'repere', id: 'repere', designation: 'designation', nom: 'designation', famille: 'famille', source: 'source', code: 'source', norme: 'source',
  edition: 'edition', reference: 'reference', references: 'reference', codes: 'codes', massevolumique: 'masse_volumique', rho: 'masse_volumique', densite: 'masse_volumique',
  poisson: 'poisson', nu: 'poisson', t: 'T', temperature: 'T', e: 'E', alpha: 'alpha', s: 'S', sy: 'Sy', 'rp0,2': 'Sy', rp02: 'Sy', rp1: 'Rp1', 'rp1,0': 'Rp1', rp10: 'Rp1', rm: 'Rm', su: 'Rm', remin: 'Re_min', rmmin: 'Rm_min', allongement: 'allongement', a: 'allongement', note: 'note', notes: 'note', remarque: 'note',
};

const FAMILY_KEYS = Object.fromEntries(Object.keys(FAMILIES).map((k) => [norm(k), k]));
const CODE_KEYS = {
  rccm: 'rccm-c', rccmc: 'rccm-c', en13480: 'en13480-3', en134803: 'en13480-3', b313: 'b31-3', asmeb313: 'b31-3', b31: 'b31-3', codeti: 'codeti',
};

/** Découpe une ligne CSV (champs entre guillemets admis, "" pour un guillemet). */
function splitLine(line, sep) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) out.push(cur), (cur = '');
    else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

/** Séparateur de la ligne d'en-tête : celui qui donne le plus de colonnes. */
function detectSeparator(line) {
  let best = ';';
  let n = 0;
  for (const sep of [';', '\t', ',']) {
    const k = splitLine(line, sep).length;
    if (k > n) (n = k), (best = sep);
  }
  return best;
}

/** Nombre d'une cellule ; null si vide, NaN si illisible. */
function num(text, decimalComma) {
  let s = String(text ?? '').trim().replace(/\s/g, '');
  if (s === '') return null;
  if (decimalComma) s = s.replace(',', '.');
  const v = Number(s);
  return Number.isFinite(v) ? v : NaN;
}

/** Décode les octets d'un fichier : UTF-8, sinon Windows-1252 (CSV enregistré par Excel). */
export function decodeCatalogBytes(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * Lit un fichier catalogue. Rend { entries, errors, warnings } ; une entrée en erreur
 * n'est pas retenue, les autres le sont.
 * entry = { key, repere, designation, famille, source, edition, reference, codes[],
 *           density, nu, Re, Rm, A, note, table: [{ T, E, alpha, S, Sy, Rp1, Rm }], file }
 * S vide à toutes les températures : à calculer par la règle du code (core/allowables.js).
 */
export function parseCatalog(text, file = 'catalogue') {
  const errors = [];
  const warnings = [];
  const lines = String(text ?? '').replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const at = (i) => t('{file}, ligne {x}', { file, x: i + 1 });
  let headerIdx = lines.findIndex((l) => l.trim() !== '' && !l.trim().startsWith('#'));
  if (headerIdx < 0) return { entries: [], errors: [t('{file} : fichier vide.', { file })], warnings };
  const sep = detectSeparator(lines[headerIdx]);
  const decimalComma = sep !== ',';
  const header = splitLine(lines[headerIdx], sep).map((x) => HEADER_ALIASES[norm(x)] ?? null);
  for (const k of ['repere', 'T', 'E', 'alpha', ...(header.includes('Rm') || header.includes('Rm_min') ? [] : ['S'])]) {
    if (!header.includes(k)) errors.push(t('{file} : colonne « {k} » absente de l’en-tête (ligne {x}).', { file, k, x: headerIdx + 1 }));
  }
  if (errors.length) return { entries: [], errors, warnings };

  const groups = new Map();
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue;
    const cells = splitLine(raw, sep);
    if (cells.every((c) => c === '')) continue;
    const row = {};
    header.forEach((k, j) => k && (row[k] = cells[j] ?? ''));
    if (!row.repere) {
      errors.push(t('{x} : repère vide.', { x: at(i) }));
      continue;
    }
    const g = groups.get(row.repere) ?? { repere: row.repere, meta: {}, rows: [], line: i, bad: false };
    groups.set(row.repere, g);
    for (const k of META) {
      const v = row[k] ?? '';
      if (v === '') continue;
      if (g.meta[k] != null && g.meta[k] !== v) {
        errors.push(t('{x} : « {k} » de {repere} différent de la première ligne ({k2} / {v}).', { x: at(i), k, repere: row.repere, k2: g.meta[k], v }));
        g.bad = true;
      } else g.meta[k] = v;
    }
    const vals = { T: num(row.T, decimalComma), E: num(row.E, decimalComma), alpha: num(row.alpha, decimalComma), S: num(row.S, decimalComma), Sy: num(row.Sy, decimalComma), Rp1: num(row.Rp1, decimalComma), Rm: num(row.Rm, decimalComma) };
    for (const k of ['T', 'E', 'alpha']) {
      if (vals[k] == null || Number.isNaN(vals[k])) {
        errors.push(vals[k] == null ? t('{at} : {id}, valeur {col} manquante.', { at: at(i), id: row.repere, col: k }) : t('{at} : {id}, valeur {col} illisible (« {value} »).', { at: at(i), id: row.repere, col: k, value: row[k] }));
        g.bad = true;
      }
    }
    for (const k of ['S', 'Sy', 'Rp1', 'Rm']) {
      if (Number.isNaN(vals[k])) {
        errors.push(t('{at} : {id}, valeur {col} illisible (« {value} »).', { at: at(i), id: row.repere, col: k, value: row[k] }));
        g.bad = true;
      }
    }
    g.rows.push({ ...vals, line: i });
  }

  const entries = [];
  for (const g of groups.values()) {
    const { meta } = g;
    const where = `${file}, ${g.repere}`;
    const fam = FAMILY_KEYS[norm(meta.famille)];
    if (!meta.famille) errors.push(t('{where} : famille manquante.', { where })), (g.bad = true);
    else if (!fam) errors.push(t('{where} : famille « {famille} » inconnue ({list}).', { where, famille: meta.famille, list: Object.keys(FAMILIES).join(', ') })), (g.bad = true);
    if (!meta.source) errors.push(t('{where} : source manquante (code ou norme d’origine des valeurs).', { where })), (g.bad = true);
    const codes = [];
    for (const c of String(meta.codes ?? '').split(/[\s/;,+]+/).filter(Boolean)) {
      const id = CODE_KEYS[norm(c)];
      if (!id) errors.push(t('{where} : code « {c} » inconnu ({list}).', { where, c, list: Object.keys(CATALOG_CODES).join(', ') })), (g.bad = true);
      else if (!codes.includes(id)) codes.push(id);
    }
    if (!codes.length && meta.codes == null) errors.push(t('{where} : colonne « codes » vide (codes du projet pour lesquels S est valable).', { where })), (g.bad = true);
    const density = num(meta.masse_volumique, decimalComma);
    if (!(density > 0)) errors.push(density == null ? t('{where} : masse volumique manquante.', { where }) : t('{where} : masse volumique invalide.', { where })), (g.bad = true);
    const nu = meta.poisson ? num(meta.poisson, decimalComma) : 0.3;
    if (!(nu > 0 && nu < 0.5)) errors.push(t('{where} : coefficient de Poisson invalide ({poisson}).', { where, poisson: meta.poisson })), (g.bad = true);
    const A = num(meta.allongement, decimalComma);
    if (A != null && !(A > 0 && A <= 100)) errors.push(t('{where} : allongement invalide ({value}).', { where, value: meta.allongement })), (g.bad = true);
    const spec = { Re: num(meta.Re_min, decimalComma), Rm: num(meta.Rm_min, decimalComma), A };
    for (const [k, col] of [['Re', 'Re_min'], ['Rm', 'Rm_min']]) {
      if (spec[k] != null && !(spec[k] > 0)) errors.push(t('{where} : {col} invalide ({value}).', { where, col, value: meta[col] })), (g.bad = true);
    }
    // S : donnée à toutes les températures, ou à aucune si les résistances permettent de la calculer
    if (g.rows.some((r) => r.S != null) || (spec.Rm == null && !g.rows.some((r) => r.Rm != null))) {
      for (const r of g.rows) if (r.S == null) errors.push(t('{at} : {id}, valeur {col} manquante.', { at: at(r.line), id: g.repere, col: 'S' })), (g.bad = true);
    } else if (g.rows.some((r) => r.Sy == null && r.Rp1 == null)) {
      errors.push(t('{where} : S vide ; pour qu’elle soit calculée, donner aussi Sy (R_p0,2) ou Rp1 (R_p1,0) à chaque température.', { where }));
      g.bad = true;
    }
    // Rp1 et Rm : seulement si le matériau en donne
    const extra = ['Rp1', 'Rm'].filter((k) => g.rows.some((r) => r[k] != null));
    const table = g.rows.map((r) => Object.fromEntries(['T', 'E', 'alpha', 'S', 'Sy', ...extra].map((k) => [k, r[k]])));
    table.sort((a, b) => a.T - b.T);
    for (let k = 1; k < table.length; k++) {
      if (table[k].T === table[k - 1].T) errors.push(t('{where} : température {k} °C en double.', { where, k: table[k].T })), (g.bad = true);
    }
    if (g.bad) continue;
    for (const r of table) {
      if (!(r.E > 0) || !(r.alpha > 0) || ['S', 'Sy', 'Rp1', 'Rm'].some((k) => r[k] != null && !(r[k] > 0))) {
        errors.push(t('{where} : valeur nulle ou négative à {T} °C.', { where, T: r.T }));
        g.bad = true;
        break;
      }
    }
    if (g.bad) continue;
    // ordres de grandeur : erreurs d'unité les plus fréquentes (GPa, 10⁻⁵, ksi…)
    const bad = (k, lo, hi, unit) => table.some((r) => r[k] != null && (r[k] < lo || r[k] > hi)) && warnings.push(t('{where} : {k} hors de {lo}–{hi} {unit} — unité à vérifier.', { where, k, lo, hi, unit }));
    bad('E', 50000, 300000, 'MPa');
    bad('alpha', 5, 30, '10⁻⁶/°C');
    bad('S', 10, 800, 'MPa');
    bad('Sy', 50, 1500, 'MPa');
    bad('Rp1', 50, 1500, 'MPa');
    bad('Rm', 100, 2000, 'MPa');
    if (density < 2000 || density > 10000) warnings.push(t('{where} : masse volumique {density} kg/m³ — unité à vérifier.', { where, density }));
    if (table.some((r) => r.Sy == null) && table.some((r) => r.Sy != null)) warnings.push(t('{where} : Sy donnée à certaines températures seulement (interpolée entre les valeurs données).', { where }));
    entries.push({
      key: `${g.repere}|${meta.source}|${meta.edition ?? ''}`,
      repere: g.repere,
      designation: meta.designation ?? g.repere,
      famille: fam,
      source: meta.source,
      edition: meta.edition ?? '',
      reference: meta.reference ?? '',
      codes,
      density,
      nu,
      ...Object.fromEntries(Object.entries(spec).filter(([, v]) => v != null)),
      note: meta.note ?? '',
      table,
      file,
    });
  }
  return { entries, errors, warnings };
}

/** Fusionne des entrées dans un catalogue : même repère, même source et même édition → remplacée. */
export function mergeCatalog(current, added) {
  const map = new Map(current.map((e) => [e.key, e]));
  let replaced = 0;
  for (const e of added) {
    if (map.has(e.key)) replaced++;
    map.set(e.key, e);
  }
  const entries = [...map.values()].sort((a, b) => a.repere.localeCompare(b.repere, 'fr') || a.source.localeCompare(b.source, 'fr'));
  return { entries, replaced };
}

/** Texte de la source d'une entrée : « RCC-M 2012 — Z I 1.2 ». */
export function sourceText(e) {
  return [[e.source, e.edition].filter(Boolean).join(' '), e.reference].filter(Boolean).join(' — ');
}

/** Valeurs du matériau, communes à toutes ses fiches, dont dépend le calcul de S. */
const SPECIFIED = ['Re', 'Rm', 'A'];

/** Matériau du projet tiré d'une entrée du catalogue (repère éventuellement changé). */
export function catalogMaterial(e, id = e.repere) {
  return {
    id,
    name: e.designation,
    density: e.density,
    nu: e.nu,
    ...Object.fromEntries(SPECIFIED.filter((k) => e[k] != null).map((k) => [k, e[k]])),
    table: e.table.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? '']))),
    origin: { source: e.source, edition: e.edition, reference: e.reference, codes: [...e.codes], famille: e.famille },
  };
}

/**
 * Ajoute une entrée du catalogue au projet, sous le repère `id`. Ses valeurs vont dans la fiche
 * de chacun des codes de l'entrée ; si le code du projet n'en fait pas partie, la fiche de ce
 * code garde ses valeurs, ou est créée sans S. Un matériau de même repère garde ses fiches
 * établies pour d'autres codes.
 */
export function addCatalogMaterial(model, e, id = e.repere) {
  const { table, origin, ...identity } = catalogMaterial(e, id);
  const code = model.code?.id;
  const i = model.materials.findIndex((x) => x.id === id);
  const prev = i >= 0 ? model.materials[i] : null;
  const fits = !code || !e.codes.length || e.codes.includes(code);
  const sheet = () => structuredClone({ table, origin });
  const sheets = { ...(prev?.sheets ?? {}) };
  for (const c of e.codes) if (c !== code) sheets[c] = sheet();
  let mat;
  if (fits) mat = { ...identity, family: e.famille, ...sheet(), sheets };
  else if (prev) {
    mat = { ...prev, sheets };
    // valeurs communes à toutes les fiches : complétées, jamais remplacées
    if (!mat.family) mat.family = e.famille;
    for (const k of SPECIFIED) if ((mat[k] == null || mat[k] === '') && identity[k] != null) mat[k] = identity[k];
  }
  else mat = { ...identity, family: e.famille, ...sheetWithoutS(table, e.codes[0]), sheets };
  if (!Object.keys(mat.sheets).length) delete mat.sheets;
  if (i >= 0) model.materials[i] = mat;
  else model.materials.push(mat);
  return mat;
}

/** Le matériau vaut-il pour ce code ? null si son origine n'est pas connue. */
export function materialFitsCode(mat, codeId) {
  const codes = mat?.origin?.codes;
  if (!Array.isArray(codes) || !codes.length) return null;
  return codes.includes(codeId);
}

const csvCell = (v, sep) => {
  const s = v == null ? '' : String(v);
  return s.includes(sep) || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
};
const frNum = (v) => (v == null || v === '' ? '' : String(v).replace('.', ','));

/** Catalogue complet en CSV (séparateur « ; », virgule décimale), relisible par parseCatalog. */
export function catalogToCsv(entries) {
  const sep = ';';
  const codeKey = Object.fromEntries(Object.entries(CATALOG_CODES).map(([k, v]) => [v, k]));
  const lines = [CATALOG_COLUMNS.map((c) => c.key).join(sep)];
  for (const e of entries) {
    e.table.forEach((r, i) => {
      const meta = i === 0
        ? [e.designation, e.famille, e.source, e.edition, e.reference, e.codes.map((c) => codeKey[c]).join(' '), frNum(e.density), frNum(e.nu), frNum(e.Re), frNum(e.Rm), frNum(e.A)]
        : Array(11).fill('');
      const cells = [e.repere, ...meta, frNum(r.T), frNum(r.E), frNum(r.alpha), frNum(r.S), frNum(r.Sy), frNum(r.Rp1), frNum(r.Rm), i === 0 ? e.note : ''];
      lines.push(cells.map((c) => csvCell(c, sep)).join(sep));
    });
  }
  // BOM : Excel lit alors le fichier en UTF-8 (accents)
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
