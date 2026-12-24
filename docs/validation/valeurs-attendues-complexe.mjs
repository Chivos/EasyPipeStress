// Jeux de données et fiche de valeurs attendues de la ligne « COMPLEXE » (ligne-complexe.mjs) : poids,
// dilatation, séisme spectral et contraintes, un jeu par code.
//   node docs/validation/valeurs-attendues-complexe.mjs
// Écrit cx-rccm.fre, cx-en13480.fre, cx-b313.fre, cx-codeti.fre, le fichier de commandes
// cx-pipestress.cmd, cx-rccm.json (modèle à ouvrir dans l'application) et cx-valeurs-attendues.md.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runAnalysis } from '../../src/analysis.js';
import { CODES, RUNS, SPECTRA, complexDeck, normalized } from './ligne-complexe.mjs';
import { checkDeck } from './valeurs-attendues-collecteur.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));

/** Nom, dans le jeu de données, d'un nœud de l'application : l'entrée d'un coude garde le numéro du sommet, la sortie a le sien. */
const POINT_NAMES = new Map(RUNS.flatMap(({ from, steps }) => {
  let at = from;
  const out = [];
  for (const s of steps) {
    if (s.op === 'bend') out.push([`${at}A`, at], [`${at}B`, s.exit]);
    if (s.to) at = s.to;
  }
  return out;
}));
export const pointName = (label) => POINT_NAMES.get(label) ?? label;

/** Équations de chaque code, dans l'ordre : permanentes, étendue, combinée, occasionnelles. */
export const EQUATIONS = {
  'rccm-c': [['6', '(6)'], ['7', '(7)'], ['8', '(8)'], ['10B', '(10)']],
  'en13480-3': [['s1', '(12.3.2-1)'], ['s3', '(12.3.4-1)'], ['s4', '(12.3.4-2)'], ['s2B', '(12.3.3-1)']],
  'b31-3': [['SL', 'S_L (23a)'], ['SE', 'S_E (17)'], ['SE1b', 'S_E, admissible (1b)'], ['OCC', 'S_L + S_occ']],
  codeti: [['c1', '(C3.3.2)'], ['c3', '(C3.3.4-1)'], ['c4', '(C3.3.4-2)'], ['c2B', '(C3.3.3)']],
};

export function compute() {
  return Object.keys(CODES).map((codeId) => {
    const model = normalized(codeId);
    return { codeId, model, result: runAnalysis(model) };
  });
}

const fr = (x, d = 1) => x.toFixed(d).replace('.', ',').replace(/^-(?=[0,]*$)/, '').replace('-', '−');

/** Points vérifiés d'un résultat : point|composant → { eq: ligne }, la ligne la plus sévère des extrémités confondues. */
function byPoint(result) {
  const out = new Map();
  for (const row of result.check.rows) {
    const node = pointName(row.node);
    if (!/^\d+$/.test(node)) continue; // points intermédiaires du maillage
    const key = `${node}|${row.comp}`; // les deux côtés d'une soudure ou d'un té : une seule ligne
    const eqs = out.get(key) ?? out.set(key, { node, comp: row.comp }).get(key);
    if (!eqs[row.eq] || row.stress > eqs[row.eq].stress) eqs[row.eq] = row;
  }
  return [...out.values()].sort((a, b) => +a.node - +b.node);
}

/** Fichier de commandes des quatre passages. */
const commandText = () => `${[
  '* A LANCER DEPUIS LE DOSSIER DES FICHIERS',
  '* SELON LA VERSION, LE PREMIER MOT-CLE EST CONTROL AU LIEU DE PIPESTRESS',
  ...Object.values(CODES).flatMap((c) => ['PIPESTRESS   1', 'USER_PATH    .\\', `DATA         ${c.file}.fre`, 'END', '*']),
].join('\n')}\n`;

export function sheet(runs) {
  const out = [];
  const p = (...s) => out.push(...s);
  const { result: first } = runs[0];
  p('# Ligne « COMPLEXE » : valeurs attendues, statique et séisme spectral', '');
  p('Fiche produite par `valeurs-attendues-complexe.mjs`, à ne pas modifier à la main. Une même ligne, vérifiée avec les quatre codes : seuls le code et ses réglages changent d’un jeu de données à l’autre. Les résultats du logiciel sont comparés dans [comparaison-complexe.md](comparaison-complexe.md).', '');
  p('## 1. Lancer les calculs', '');
  p('| Fichier | Code | Édition choisie |', '|---|---|---|');
  for (const [, c] of Object.entries(CODES)) p(`| \`${c.file}.fre\` | ${c.name} | \`${c.titl.split(' ')[0]}\` |`);
  p('', 'Quatre passages indépendants, sans fichier d’accélérations, à lancer avec `cx-pipestress.cmd` depuis le dossier des fichiers. Une erreur dans un passage arrête les suivants : les lancer alors séparément. Sorties utiles, par passage : `.prr` (réactions, moments, contraintes), `.prd` et `.pri`. `cx-rccm.json` est le modèle à ouvrir dans l’application.', '');
  p('Éditions : la plus proche de celle de l’application parmi celles du logiciel. B31.3 : 2014 au lieu de 2012 (mêmes règles pour les équations comparées). CODETI : 2013, dont la section C10 reprend la section C3 de 2006.', '');
  p('## 2. Ce que la ligne réunit', '');
  p('- Tracé dans l’espace : cinq tronçons horizontaux ou verticaux, un tronçon en biais suivant les trois axes, un coude à 45°, un cintre de rayon 1 m.');
  p('- Té forgé DN200 × DN150 (point 30), piquage renforcé DN200 × DN100 (point 60), piquage non renforcé DN150 × DN80 (point 100).');
  p('- Réduction concentrique DN200 × DN150 (90-91), soudures brutes ; réduction excentrique DN150 × DN100 à axe décalé de 27 mm (140-141), soudures arasées.');
  p('- Deux zones : 300 °C et 4 MPa ; 180 °C et 2,5 MPa sur la dérivation du té forgé.');
  p('- Déplacements imposés aux quatre ancrages, volontairement grands : l’étendue admissible est dépassée en plusieurs points, et l’équation combinée joue.');
  p('- Support variable, support constant, guides, deux auto-bloquants.');
  p(`- Trois spectres différents à deux paliers chacun : maxima ${Object.entries(SPECTRA).map(([d, pts]) => `${fr(Math.max(...pts.map((q) => q[1])), 1)} g suivant ${d}`).join(', ')}.`);
  p('- Matériau : S et S_y **fictifs**. S vaut 150 MPa à froid, au-dessus du plafond de 138 MPa du B31.3.', '');
  p('## 3. Écarts attendus, et leur cause', '');
  p('| Point | Effet attendu |', '|---|---|');
  p('| Poids des dérivations | l’application compte aussi le tronçon à l’intérieur du collecteur (QUESTIONS § 13 ter) : appuis voisins des tés un peu plus chargés |');
  p('| Soudures des réductions | l’application applique 1,8 à toute soudure brute (`EW=2`) ; mêmes déclarations dans les deux logiciels ici. Une soudure arasée s’écrit `EW=0` avec l’EN 13480-3 et le CODETI, qui refusent `EW=1` (erreur 10) |');
  p('| CODETI, étendue de dilatation | l’application ramène les moments au module à froid ; l’édition 2013 du logiciel les laisse à chaud : contraintes de l’application plus fortes de E_froid/E_chaud, soit 10 % à 300 °C : confirmé |');
  p('| EN 13480-3 et CODETI, contrainte admissible | le logiciel prend f à la température du cas de charge (`TE=20` pour le poids) et, en EN 13480-3, la plafonne par `FL` (100 MPa ici, sans objet) ; l’application la prend à la température de calcul du tube |');
  p('| B31.3, effort axial | F_a/A compté dans S_L, S_E et l’occasionnel (édition 2012, éq. 17 et 23a) : confirmé, le logiciel le compte aussi |');
  p('| B31.3, plafond de 138 MPa | appliqué à S_c et S_h dans S_A (200 MPa, au lieu de 215 sans plafond) : confirmé, le logiciel l’applique aussi |');
  p('| Mode juste au-delà de 100 Hz | gardé dans le cumul par le logiciel, en masse manquante dans l’application (QUESTIONS § 1 bis) |', '');
  p('## 4. Fréquences (Hz)', '');
  const modes = first.modal.modes;
  p(`${modes.filter((m) => m.freq <= 100).length} modes jusqu’à 100 Hz. La correction de pression des coudes (CODETI seulement) les relève un peu.`, '');
  const list = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 14, 19];
  p(`| Mode | ${list.map((i) => i + 1).join(' | ')} |`, `|---|${list.map(() => '---:|').join('')}`);
  p(`| RCC-M, EN 13480-3, B31.3 | ${list.map((i) => fr(modes[i].freq, 2)).join(' | ')} |`, `| CODETI | ${list.map((i) => fr(runs[3].result.modal.modes[i].freq, 2)).join(' | ')} |`, '');
  p('## 5. Réactions (action de la ligne sur les supports, RCC-M)', '');
  p('Forces en N, moments en N·m. Séisme : maxima sans signe.', '');
  const cases = [['poids', 'weight'], ['dilatation', 'thermal'], ['séisme', 'seismic']].map(([name, type]) => [name, first.cases.find((c) => c.type === type)]);
  p('| Support | Point | Cas | F_X | F_Y | F_Z | M_X | M_Y | M_Z |', '|---|---|---|---:|---:|---:|---:|---:|---:|');
  first.mesh.supports.forEach((s, k) => {
    for (const [name, c] of cases) {
      const f = Array.from(c.supportLoads.slice(k * 6, k * 6 + 6), (v, i) => (i > 2 ? v / 1000 : v));
      if (f.every((v) => Math.abs(v) < 0.5)) continue;
      p(`| ${s.label} | ${pointName(first.mesh.nodes[s.node].label)} | ${name} | ${f.slice(0, 3).map((v) => fr(v, 0)).join(' | ')} | ${s.label.startsWith('PF') ? f.slice(3).map((v) => fr(v, 0)).join(' | ') : ' |  | '} |`);
    }
  });
  p('');
  runs.forEach(({ codeId, result }, n) => {
    const eqs = EQUATIONS[codeId];
    p(`## ${6 + n}. Contraintes : ${CODES[codeId].name}`, '');
    p(`Contraintes en MPa, admissible entre parenthèses pour l’étendue et l’équation combinée. Occasionnelles : ${codeId === 'b31-3' ? 'admissible 1,33·S_h' : `même contrainte aux trois niveaux, k = ${codeId === 'rccm-c' ? '1,2 ; 1,8 ; 2,4' : CODES[codeId].fs.map((v) => fr(v, 1)).join(' ; ')}`}.`, '');
    p(`| Point | Composant | ${eqs.map((q) => q[1]).join(' | ')} |`, '|---|---|---:|---:|---:|---:|');
    for (const pt of byPoint(result)) {
      const cell = ([id], k) => { const r = pt[id]; return r ? `${fr(r.stress)}${k === 1 || k === 2 ? ` (${fr(r.allow)})` : ''}` : '—'; };
      p(`| ${pt.node} | ${pt.comp.replace(/(\d+[AB]?)/g, (x) => pointName(x))} | ${eqs.map(cell).join(' | ')} |`);
    }
    p('');
  });
  return `${out.join('\n')}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const runs = compute();
  const write = (name, text) => fs.writeFileSync(`${HERE}${name}`, text);
  let checked = 0;
  for (const { codeId, model } of runs) {
    const text = complexDeck(codeId);
    checked = checkDeck(text, model);
    write(`${CODES[codeId].file}.fre`, text);
  }
  write('cx-pipestress.cmd', commandText());
  write('cx-rccm.json', `${JSON.stringify(runs[0].model)}\n`);
  write('cx-valeurs-attendues.md', sheet(runs));
  console.log(`cx-*.fre (${checked} points contrôlés), cx-rccm.json, cx-valeurs-attendues.md`);
}
