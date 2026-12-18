import { t } from '../i18n.js';
// Accélérogrammes importés et exportés (solveur temporel). Format texte, une ligne par instant :
//   # commentaires (lignes commençant par #, // ou !)
//   t;X1;Y1;Z1;X2;Y2;Z2        ← en-tête facultatif : temps, puis une colonne par direction et par jeu
//   0.000;0.0012;-0.0031;0.0004;…
// Séparateurs : point-virgule, tabulation, virgule ou espaces ; avec le point-virgule, la virgule
// décimale est admise. En-tête : X, Y, Z (un jeu), ou X1, Y1… / jeu1_X… (plusieurs jeux). Sans
// en-tête, les colonnes après le temps sont X, Y, Z d'un même jeu. Le pas de temps doit être
// constant. Les accélérations sont converties en g ; directions dans le repère global du projet.

export const RECORD_UNITS = { g: 1, 'm/s2': 1 / 9.80665, 'cm/s2': 1 / 980.665, 'mm/s2': 1 / 9806.65 };
const DIRS = ['X', 'Y', 'Z'];

/** Nom de colonne → { dir, set } (set : numéro de jeu à partir de 1, ou null), ou null. */
function columnOf(name) {
  const col = name.trim().replace(/^["']|["']$/g, '');
  const m = col.match(/^(?:(?:jeu|set|s)\s*(\d+)[\s_.:-]*)?([XYZ])\s*[_.-]?\s*(\d+)?$/i);
  if (!m) return null;
  const n = m[1] ?? m[3];
  return { dir: m[2].toUpperCase(), set: n != null ? +n : null };
}

/**
 * Lit un fichier d'accélérogrammes.
 * @param text contenu du fichier ; unit unité des accélérations (clé de RECORD_UNITS)
 * @returns {{ dt, points, duration, sets: [{ set, X?, Y?, Z? }] }} accélérations en g (tableaux)
 */
export function parseRecords(text, { unit = 'g' } = {}) {
  const k = RECORD_UNITS[unit];
  if (!k) throw new Error(t('Unité d’accélération inconnue : {unit}.', { unit }));
  const lines = String(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^(#|\/\/|!)/.test(l));
  if (!lines.length) throw new Error(t('Fichier vide.'));
  const semi = lines.some((l) => l.includes(';'));
  const split = (l) => (semi ? l.split(';') : l.split(/[\s,\t]+/)).map((x) => x.trim()).filter((x, i, arr) => x !== '' || (semi && i < arr.length - 1));
  const num = (x) => Number(semi ? x.replace(',', '.') : x);
  let head = null;
  const first = split(lines[0]);
  if (first.some((x) => x !== '' && !Number.isFinite(num(x)))) {
    head = first;
    lines.shift();
  }
  const rows = lines.map(split).map((r) => r.map(num));
  if (rows.length < 3) throw new Error(t('Il faut au moins trois instants.'));
  const width = rows[0].length;
  if (width < 2) throw new Error(t('Il faut une colonne de temps et au moins une colonne d’accélération.'));
  const bad = rows.findIndex((r) => r.length < width || r.slice(0, width).some((x) => !Number.isFinite(x)));
  if (bad >= 0) throw new Error(t('Ligne {x} illisible ({width} nombres attendus).', { x: bad + 1 + (head ? 1 : 0), width }));
  // colonnes : direction et jeu
  let cols;
  if (head) {
    cols = head.slice(1, width).map((name, i) => {
      const c = columnOf(name);
      if (!c) throw new Error(t('Colonne « {name} » : nom attendu X, Y ou Z, suivi du numéro du jeu (X1, Y1…).', { name }));
      return { ...c, index: i + 1 };
    });
    if (cols.some((c) => c.set != null) && cols.some((c) => c.set == null)) throw new Error(t('En-tête : numéroter toutes les colonnes (X1, Y1…) ou aucune.'));
    cols.forEach((c) => (c.set ??= 1));
  } else {
    if (width > 4) throw new Error(t('Sans en-tête, au plus trois colonnes après le temps (X, Y, Z) ; pour plusieurs jeux, nommer les colonnes X1, Y1, Z1, X2…'));
    cols = Array.from({ length: width - 1 }, (_, i) => ({ dir: DIRS[i], set: 1, index: i + 1 }));
  }
  const seen = new Set();
  for (const c of cols) {
    const id = `${c.set}${c.dir}`;
    if (seen.has(id)) throw new Error(t('Colonne en double : {dir} du jeu {set}.', { dir: c.dir, set: c.set }));
    seen.add(id);
  }
  // pas de temps constant
  const time = rows.map((r) => r[0]);
  const dt = (time[time.length - 1] - time[0]) / (time.length - 1);
  if (!(dt > 0)) throw new Error(t('Le temps doit croître.'));
  const off = time.findIndex((x, i) => Math.abs(x - time[0] - i * dt) > 0.01 * dt + 1e-9);
  if (off >= 0) throw new Error(t('Pas de temps non constant (ligne {x}) : rééchantillonner le signal à pas constant.', { x: off + 1 + (head ? 1 : 0) }));
  const numbers = [...new Set(cols.map((c) => c.set))].sort((a, b) => a - b);
  const sets = numbers.map((set) => {
    const out = { set };
    for (const c of cols.filter((x) => x.set === set)) out[c.dir] = rows.map((r) => r[c.index] * k);
    return out;
  });
  return { dt, points: rows.length, duration: (rows.length - 1) * dt, sets };
}

/** Arrondi à 6 chiffres significatifs (taille du fichier de projet). */
const sig = (x) => (x === 0 ? 0 : +x.toPrecision(6));

/**
 * Jeux importés à ranger dans le cas sismique (`lc.records`) : un objet par jeu,
 * { name, dt, X?, Y?, Z? } (accélérations en g, arrondies à 6 chiffres significatifs).
 */
export function recordsFromFile(parsed, fileName) {
  return parsed.sets.map((s) => {
    const r = { name: parsed.sets.length > 1 ? t('{fileName} — jeu {set}', { fileName, set: s.set }) : fileName, dt: +parsed.dt.toPrecision(10) };
    for (const d of DIRS) if (s[d]) r[d] = s[d].map(sig);
    return r;
  });
}

/**
 * Fichier d'export des jeux (même format, ré-importable) : en-tête t;X1;Y1;Z1;X2…, accélérations en g.
 * @param sets [{ X?, Y?, Z? }] chaque composante { a, dt } ; title ligne de commentaire
 */
export function recordsToText(sets, title = '') {
  const cols = [];
  sets.forEach((s, i) => DIRS.forEach((d) => s[d] && cols.push({ name: `${d}${i + 1}`, a: s[d].a, dt: s[d].dt })));
  if (!cols.length) return '';
  const dt = cols[0].dt;
  const n = Math.max(...cols.map((c) => c.a.length));
  const lines = [];
  if (title) lines.push(...String(title).split('\n').map((l) => `# ${l}`));
  lines.push(t('# unité : g ; pas de temps {dt} s ; {n} instants', { dt, n }));
  lines.push(['t', ...cols.map((c) => c.name)].join(';'));
  for (let i = 0; i < n; i++) lines.push([(i * dt).toFixed(6), ...cols.map((c) => (i < c.a.length ? sig(c.a[i]) : 0))].join(';'));
  return lines.join('\n') + '\n';
}

/** Empreinte courte d'un ensemble de jeux importés (clé de mémorisation). */
export function recordsHash(records) {
  let h = 2166136261;
  const mix = (x) => {
    h ^= Math.round(x * 1e6) | 0;
    h = Math.imul(h, 16777619);
  };
  for (const r of records ?? []) {
    mix(r.dt);
    for (const d of DIRS) {
      const a = r[d];
      if (!a) continue;
      mix(a.length);
      for (let i = 0; i < a.length; i += 1) mix(a[i]);
    }
  }
  return (h >>> 0).toString(36);
}
