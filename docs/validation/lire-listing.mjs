// Relevé des listings du logiciel de référence.
//
// Lit la sortie d'un calcul (les fichiers .pri, .prl, .prr, .prc et .log réunis en un seul
// fichier texte, chaque fichier précédé d'une ligne « ## nom.ext ») et écrit sur la sortie
// standard un fichier JSON ne contenant que des repères de points et des nombres :
//   - points et éléments du modèle tel que le logiciel l'a discrétisé (rapport P-2) ;
//   - dérivations (rapport P-3) ;
//   - fréquences propres ;
//   - par cas : déplacements (R-1), supports non linéaires (R-1.2), action des supports (R-6a),
//     efforts et contraintes par extrémité d'élément (R-3…).
//
// Usage : node docs/validation/lire-listing.mjs sortie.txt > docs/validation/listings/cas.json
//
// Calculs temporels (cartes RACC et PACC) : la sortie réunit plusieurs calculs, chacun précédé d'une ligne
// « ######## nom : titre », avec les fréquences puis le fichier .prx. Relevé par readRuns :
//         node docs/validation/lire-listing.mjs --temporel sortie.txt > docs/validation/listings/nl-adamos.json
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const num = (s) => {
  const t = String(s).trim();
  if (!t) return null;
  // « 1000.E03 » : exposant sans signe
  const v = Number(t.replace(/\.E(\d)/, '.0E$1'));
  return Number.isFinite(v) ? v : null;
};
const isNumber = (t) => /^-?\d*\.\d*(E[+-]?\d+)?$/.test(t) && t !== '.';

/** Découpe la sortie réunie en fichiers, d'après les lignes « ## nom.ext ». */
export function sections(text) {
  const out = {};
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^## .*\.(\w+)\s*$/.exec(line);
    if (m) {
      cur = m[1].toLowerCase();
      out[cur] = [];
    } else if (cur) out[cur].push(line);
  }
  return out;
}

/** Pages d'un fichier de rapports : { report, kase, lines }. */
function pages(lines) {
  const out = [];
  let page = null;
  for (const line of lines) {
    // en-tête de page : bandeau du logiciel, repère du rapport (R-3b.1, P-2…), « PAGE NO. »
    const h = /^1?\s+\S.*?\s{6,}((?:[A-Z]-[\w.]+|SPP-APP))\s+(?:[A-Z]+\s+)?PAGE NO\./.exec(line);
    if (h) {
      page = { report: h[1], kase: null, lines: [] };
      out.push(page);
      continue;
    }
    if (!page) continue;
    const c = /LOADING CASE NO\.\s*(\d+)/.exec(line);
    if (c && page.kase == null) page.kase = +c[1];
    page.lines.push(line);
  }
  return out;
}

/** Rapport P-2 : éléments et points, supports ; rapport P-3 : dérivations. */
function model(pri) {
  const points = {};
  const elements = [];
  const supports = [];
  const masses = [];
  const tees = [];
  let pos = null;
  let inP2 = false;
  for (const page of pages(pri)) {
    if (page.report === 'P-2') inP2 = true;
    if (page.report === 'P-3') {
      for (const line of page.lines) {
        const m = /^\s+(\w+)\s+(WELDING TEE|FABRIC\. TEE|BRANCH CONN|\S+(?: \S+)?)\s+(\w+)\s+(\w+)\s+(\w+)\s+([\d.]+)\s+([\d.]+)\s+(\w+)\s+(\w+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(.*)$/.exec(line);
        if (!m || !/TEE|BRANCH|CONN/.test(m[2])) continue;
        const rest = m[13].trim().split(/\s+/).filter(Boolean).map(num);
        tees.push({ point: m[1], type: m[2], run: [m[3], m[5]], runOd: +m[6], runT: +m[7], branch: m[9], branchOd: +m[10], branchT: +m[11], angle: +m[12], zBranch: rest.at(-2), zRun: rest.at(-1), extra: rest.slice(0, -2) });
      }
    }
    if (page.report !== 'P-2') continue;
    for (const line of page.lines) {
      if (!/^\s*\d+\s/.test(line.slice(0, 6))) continue;
      const name = line.slice(30, 41).trim();
      const pt = line.slice(41, 46).trim();
      const v = [line.slice(46, 55), line.slice(55, 64), line.slice(64, 73), line.slice(73, 83), line.slice(83, 92), line.slice(92, 101)].map(num);
      const move = (d) => (pos = [pos[0] + d[0], pos[1] + d[1], pos[2] + d[2]]);
      if (name === 'COORDINATE') points[pt] = [v[0], v[1], v[2]];
      else if (name === 'ANCHOR' || name === 'JUNCTION') {
        if (points[pt]) pos = points[pt];
      } else if (['TANGENT', 'VALVE', 'BRANCH', 'RIGID', 'CON.REDUCE', 'ECC.REDUCE'].includes(name)) {
        const from = Object.keys(points).find((k) => points[k] === pos);
        points[pt] = move([v[0], v[1], v[2]]);
        elements.push({ type: name, from, to: pt, d: [v[0], v[1], v[2]] });
      } else if (/ELBOW|BEND/.test(name)) {
        const from = Object.keys(points).find((k) => points[k] === pos);
        const vertex = [pos[0] + v[0], pos[1] + v[1], pos[2] + v[2]];
        points[pt] = move([v[0] + v[3], v[1] + v[4], v[2] + v[5]]);
        const r = /R=\s*([\d.]+)/.exec(line);
        elements.push({ type: name, from, to: pt, vertex, radius: r ? +r[1] : Math.hypot(v[0], v[1], v[2]) });
      } else if (name === 'CONCEN WT') masses.push({ point: pt, kg: v[0] });
      else if (['RESTRAINT', 'NON-LINEAR', 'VAR SUPORT', 'CON SUPORT', 'SNUBBER', 'ROT/RSTNT.'].includes(name)) {
        supports.push({ type: name, point: pt, dir: [v[0], v[1], v[2]], k: v[3], preload: v[4] });
      }
    }
  }
  if (!inP2) throw new Error('rapport P-2 introuvable');
  // cumul d'incréments imprimés au millimètre : coordonnées arrondies au micromètre
  for (const k of Object.keys(points)) points[k] = points[k].map((x) => Math.round(x * 1e6) / 1e6);
  for (const e of elements) if (e.vertex) e.vertex = e.vertex.map((x) => Math.round(x * 1e6) / 1e6);
  return { points, elements, supports, masses, tees };
}

/** Lignes d'éléments d'un rapport R-3 : type et point, puis nombres ; la seconde extrémité n'a pas de type. */
function elementRows(lines, columns) {
  const out = [];
  let cur = null;
  for (const line of lines) {
    if (/ALLOWABLE|EC\/EH|MAX STRESS|^\s*$/.test(line)) continue;
    const tok = line.trim().split(/\s+/);
    const k = tok.findIndex(isNumber);
    if (k < 1) continue;
    const head = tok.slice(0, k);
    const pt = head.at(-1);
    const type = head.slice(0, -1).join(' ');
    if (!/^[A-Z0-9]{1,4}$/.test(pt) || (type && !/^[A-Z][A-Z. ]+$/.test(type))) continue;
    let values;
    if (columns) values = columns.map(([a, b]) => num(line.slice(a, b)));
    else {
      values = [];
      for (let i = k; i < tok.length && isNumber(tok[i]); i++) values.push(num(tok[i]));
    }
    if (type) {
      cur = { type, a: pt, A: values, b: null, B: null };
      out.push(cur);
    } else if (cur && !cur.b) {
      cur.b = pt;
      cur.B = values;
    }
  }
  return out.filter((e) => e.b);
}

/**
 * Rapports d'un fichier de résultats, rangés par cas.
 * @param only  numéro du cas des pages qui ne le donnent pas (rapport R-1.1 des calculs PACC)
 */
function results(lines, cases, only = null) {
  for (const page of pages(lines)) {
    page.kase ??= only;
    if (page.kase == null) continue;
    const c = (cases[page.kase] ??= {});
    const title = page.lines.find((l) => /LOADING CASE NO\./.test(l));
    if (title) c.title ??= title.replace(/.*LOADING CASE NO\.\s*\d+\s*/, '').replace(/\s{3,}.*$/, '').trim();
    const rep = page.report;
    if (rep === 'R-1.2') {
      const it = /CONVERGED AFTER\s+(\d+)/.exec(page.lines.join(' '));
      c.iterations = it ? +it[1] : null;
      c.nonlinear ??= [];
      for (const line of page.lines) {
        const tok = line.trim().split(/\s+/);
        if (tok.length < 7 || !/^\w+$/.test(tok[0]) || !isNumber(tok[1]) || !isNumber(tok[3]) || !/^\d$/.test(tok[4])) continue;
        const rest = tok.slice(5).map(num);
        c.nonlinear.push({ point: tok[0], dir: tok.slice(1, 4).map(Number), zone: +tok[4], k: rest[0], force: rest[1], kOrth: rest[2], friction: rest.length >= 7 ? rest.slice(3, 6) : null, frictionRes: rest.length >= 7 ? rest[6] : null, muCalc: rest.length >= 9 ? rest[7] : null, mu: rest.at(-1) });
      }
    } else if (rep === 'R-1' || rep === 'R-1.1') {
      c.disp ??= {};
      for (const line of page.lines) {
        const tok = line.trim().split(/\s+/);
        // supports à jeu d'un calcul PACC : rang, point, ligne, efforts (N) et déplacements (mm) extrêmes, sens + et −
        if (tok.length === 7 && tok.slice(0, 3).every((t) => /^\w+$/.test(t)) && tok.slice(3).every(isNumber)) {
          (c.gapped ??= {})[tok[1]] = tok.slice(3).map(Number);
          continue;
        }
        if (tok.length < 7 || !/^[A-Z0-9]{1,4}$/.test(tok[0]) || !tok.slice(1, 7).every(isNumber)) continue;
        c.disp[tok[0]] = tok.slice(1, 7).map(Number);
        if (tok.length >= 10 && tok.slice(7, 10).every(isNumber)) (c.accel ??= {})[tok[0]] = tok.slice(7, 10).map(Number);
      }
    } else if (rep === 'R-2') {
      const m = /^SUPPORTS\s+(\S+)\s+(\S+)\s+(\S+)/m.exec(page.lines.join('\n'));
      if (m) c.balance = [m[1], m[2], m[3]].map(Number);
    } else if (rep === 'R-6a') {
      c.supports ??= [];
      for (const line of page.lines) {
        const m = /^\s{1,4}(ANCHOR|SUPPORT|NON-LINEAR|GAP-RSTNT\.|VAR SUPORT|CON SUPORT|SNUBBER|RESTRAINT|NOZZLE|HANGER)\s+(\w+)\s+(.*)$/.exec(line);
        if (!m) continue;
        const v = m[3].trim().split(/\s+/).filter(isNumber).map(Number);
        c.supports.push({ type: m[1], point: m[2], F: v.slice(0, 3), M: m[1] === 'ANCHOR' ? v.slice(3, 6) : null });
      }
    } else if (/^R-3[abh]\.1$/.test(rep) || ['R-3g.1', 'R-3.1a', 'R-3.2c', 'R-3.2d'].includes(rep)) {
      // B31.3 : R-3h.1 (efforts, facteurs, Sa, Sb, St, total, taux), R-3.2c (permanente, occasionnelle, dilatation,
      // facteurs, total, taux), R-3.2d (facteurs, SE, admissible (1b), taux, SL)
      (c.reports ??= {})[rep] ??= [];
      c.reports[rep].push(...elementRows(page.lines));
      const eq = /EQUATION\s+(\S+)\s+(.*?)\s{2,}/.exec(page.lines.join('\n'));
      if (eq) c.equation = `${eq[1]} ${eq[2]}`.trim();
      const al = /ALLOWABLE STRESS\s+(\S.*?)\s*=\s*([\d.]+)/.exec(page.lines.join('\n'));
      if (al) c.allowable = { label: al[1], value: +al[2] };
    } else if (rep === 'R-3.2a') {
      // colonnes fixes : contraintes de moment (poids, occasionnel, dilatation), indice, puis totaux
      (c.reports ??= {})[rep] ??= [];
      c.reports[rep].push(...elementRows(page.lines, [[21, 34], [34, 46], [46, 58], [58, 68], [68, 81], [81, 93], [93, 105], [105, 115]]));
      const al = /ALLOWABLE STRESS\s+(\S.*?)\s*=\s*([\d.]+)/.exec(page.lines.join('\n'));
      if (al) c.allowable = { label: al[1], value: +al[2] };
    }
  }
}

/** Relevé complet d'une sortie réunie. */
export function readListing(text) {
  const s = sections(text);
  if (!s.pri) throw new Error('fichier .pri absent de la sortie');
  const out = { ...model(s.pri), frequencies: [], cases: {} };
  for (const line of s.log ?? []) {
    const m = /MODE=\s*(\d+)\s+FREQ=\s*([\d.]+)/.exec(line);
    if (m) out.frequencies[+m[1] - 1] = +m[2];
  }
  for (const ext of ['prl', 'prr', 'prc', 'prx']) if (s[ext]) results(s[ext], out.cases);
  return out;
}

/** Calculs temporels enchaînés : par calcul, fréquences, cas relevé, ou instant de l'arrêt sans convergence. */
export function readRuns(text) {
  const runs = {};
  let run = null, report = null;
  for (const line of text.split(/\r?\n/)) {
    const h = /^#{8} (\S+) : /.exec(line);
    if (h) {
      run = runs[h[1]] = { frequencies: [] };
      report = null;
    } else if (!run) continue;
    else if (/^==== OK/.test(line)) run.lines = report = [];
    else if (report) report.push(line);
    else {
      const f = /MODE=\s*(\d+)\s+FREQ=\s*([\d.]+)/.exec(line), stop = /no convergence at time t =\s*(\S+)/.exec(line);
      if (f) run.frequencies[+f[1] - 1] = +f[2];
      if (stop) run.stopped = +stop[1];
    }
  }
  for (const r of Object.values(runs)) {
    if (!r.lines) continue;
    const cases = {};
    results(r.lines, cases, pages(r.lines).find((q) => q.kase != null)?.kase);
    delete r.lines;
    [r.result] = Object.values(cases);
  }
  return runs;
}

/** JSON compact : une ligne par point, par élément et par extrémité (fichier lisible et différences courtes). */
export function compact(data) {
  return `${JSON.stringify(data, (k, v) => (Array.isArray(v) && v.every((x) => typeof x === 'number' || x === null) ? `@@${JSON.stringify(v)}@@` : v), 1)
    .replace(/"@@(.*?)@@"/g, '$1')
    .replace(/\{\n\s+("type": [^{}[\]]*?(?:\[[^\]]*\][^{}[\]]*?)*)\n\s+\}/g, (m) => m.replace(/\n\s+/g, ' '))}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const runs = process.argv[2] === '--temporel';
  const data = (runs ? readRuns : readListing)(fs.readFileSync(process.argv[runs ? 3 : 2], 'latin1'));
  process.stdout.write(compact(data));
}
