// Formules mathématiques : petite notation de type TeX rendue en HTML (fractions
// superposées, racines, indices), mise en forme par css/style.css (.math). Le rendu
// ne dépend ni d'une bibliothèque ni des polices mathématiques du poste.
//
// Notation reconnue :
//   \frac{a}{b}  \sqrt{a}  x_a  x_{ab}  x^2  x^{2/3}  x_a^2
//   \text{texte droit}  \max \min  \quad (espace)
//   ( … ) et [ … ] forment un groupe : un exposant placé après s'applique au groupe
//   lettres grecques \alpha \delta \Delta \mu \pi \sigma \tau …
//   relations et opérateurs \le \ge \ne \approx \cdot \times \pm, et = + - / ( ) [ ] | ; ,
// Une lettre est une variable (italique) ; plusieurs lettres en indice forment un
// seul repère en caractères droits (S_{chaud}). Les nombres acceptent la virgule.
// mathHTML ne dépend pas du navigateur : elle rend une chaîne HTML.

import { decimals } from '../i18n.js';

const GREEK = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν',
  xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', varphi: 'φ', phi: 'φ', omega: 'ω', Omega: 'Ω',
};
const OPERATORS = { le: '≤', ge: '≥', ne: '≠', approx: '≈', cdot: '·', times: '×', pm: '±', to: '→' };
const FUNCTIONS = ['max', 'min', 'ln', 'log', 'sin', 'cos', 'tan'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Découpe la source en unités : commandes, groupes, nombres, lettres, signes. */
function tokenize(src) {
  const out = [];
  const re = /\\([A-Za-z]+|[,;! ])|(\d+(?:[.,]\d+)?)|([A-Za-zÀ-ÿα-ωΑ-Ω])|(\s+)|([\s\S])/gu;
  let m;
  while ((m = re.exec(src))) {
    if (m[1] !== undefined) out.push({ t: 'cmd', v: m[1] });
    else if (m[2] !== undefined) out.push({ t: 'num', v: m[2] });
    else if (m[3] !== undefined) out.push({ t: 'id', v: m[3] });
    else if (m[4] !== undefined) continue;
    else out.push({ t: 'sym', v: m[5] });
  }
  return out;
}

/** Analyse : rend la liste des nœuds jusqu'à la fin ou jusqu'à l'accolade fermante. */
function parseRow(tok, pos, closing = null) {
  const nodes = [];
  while (pos.i < tok.length) {
    const k = tok[pos.i];
    if (k.t === 'sym' && k.v === '}') {
      if (closing === '}') pos.i++;
      break;
    }
    // fermeture d'un groupe entre parenthèses : laissée à celui qui l'a ouvert
    if (k.t === 'sym' && (closing === ')' || closing === ']') && k.v === closing) break;
    let node = parseAtom(tok, pos);
    if (!node) continue;
    // indice et exposant, dans un ordre quelconque
    let sub = null;
    let sup = null;
    while (pos.i < tok.length && tok[pos.i].t === 'sym' && (tok[pos.i].v === '_' || tok[pos.i].v === '^')) {
      const which = tok[pos.i].v;
      pos.i++;
      const arg = parseArgument(tok, pos, which === '_');
      if (which === '_') sub = arg;
      else sup = arg;
    }
    if (sub && sup) node = { t: 'subsup', base: node, sub, sup };
    else if (sub) node = { t: 'sub', base: node, sub };
    else if (sup) node = { t: 'sup', base: node, sup };
    nodes.push(node);
  }
  return nodes;
}

/** Argument d'une commande, d'un indice ou d'un exposant : un groupe { … } ou une seule unité. */
function parseArgument(tok, pos, label = false) {
  const k = tok[pos.i];
  if (!k) return { t: 'row', nodes: [] };
  if (k.t === 'sym' && k.v === '{') {
    pos.i++;
    const start = pos.i;
    const nodes = parseRow(tok, pos, '}');
    // indice fait de lettres et de chiffres : un seul repère (caractères droits s'il y en a plusieurs)
    const inner = tok.slice(start, pos.i - 1);
    if (label && inner.length > 1 && inner.every((x) => x.t === 'id' || x.t === 'num' || (x.t === 'sym' && /[,′']/.test(x.v)))) {
      return { t: 'id', v: inner.map((x) => x.v).join('') };
    }
    return { t: 'row', nodes };
  }
  return parseAtom(tok, pos) ?? { t: 'row', nodes: [] };
}

const CLOSING = { '(': ')', '[': ']' };

function parseAtom(tok, pos) {
  const k = tok[pos.i++];
  if (k.t === 'num') return { t: 'num', v: k.v };
  if (k.t === 'id') return { t: 'id', v: k.v };
  if (k.t === 'sym') {
    if (k.v === '{') return { t: 'row', nodes: parseRow(tok, pos, '}') };
    if (CLOSING[k.v]) {
      // groupe entre parenthèses ou crochets, jusqu'à la fermeture correspondante
      const close = CLOSING[k.v];
      const nodes = parseRow(tok, pos, close);
      const closed = tok[pos.i]?.v === close;
      if (closed) pos.i++;
      return { t: 'fenced', open: k.v, close: closed ? close : '', nodes };
    }
    return { t: 'op', v: k.v === '-' ? '−' : k.v };
  }
  // commande
  const c = k.v;
  if (c === 'frac') return { t: 'frac', num: parseArgument(tok, pos), den: parseArgument(tok, pos) };
  if (c === 'sqrt') return { t: 'sqrt', body: parseArgument(tok, pos) };
  if (c === 'text') {
    // texte droit : repris tel quel jusqu'à l'accolade fermante
    let s = '';
    if (tok[pos.i]?.v === '{') {
      pos.i++;
      while (pos.i < tok.length && !(tok[pos.i].t === 'sym' && tok[pos.i].v === '}')) {
        const x = tok[pos.i++];
        s += x.t === 'cmd' ? (x.v === ' ' ? ' ' : `\\${x.v}`) : x.v;
        if (tok[pos.i] && tok[pos.i].gap) s += ' ';
      }
      pos.i++;
    }
    return { t: 'text', v: s };
  }
  if (c === 'quad') return { t: 'space', w: '1em' };
  if (c === ',' || c === ';' || c === ' ') return { t: 'space', w: c === ',' ? '0.17em' : '0.28em' };
  if (c === '!' || c === 'left' || c === 'right') return null; // les parenthèses suivent déjà la hauteur du contenu
  if (GREEK[c]) return { t: 'id', v: GREEK[c] };
  if (OPERATORS[c]) return { t: 'op', v: OPERATORS[c] };
  if (FUNCTIONS.includes(c)) return { t: 'fn', v: c };
  return { t: 'text', v: `\\${c}` };
}

const RELATIONS = '=≤≥≠≈→<>';
const BINARY = '+−±×';
/** Vrai si le nœud contient une fraction (parenthèses hautes, racine haute). */
const tall = (node) => {
  if (!node || typeof node !== 'object') return false;
  if (node.t === 'frac') return true;
  return ['nodes', 'base', 'body', 'sub', 'sup'].some((k) => (Array.isArray(node[k]) ? node[k].some(tall) : tall(node[k])));
};
const row = (nodes) => nodes.map(render).join('');

function render(node) {
  switch (node.t) {
    case 'num':
      return `<span class="mn">${esc(node.v)}</span>`;
    case 'id':
      // une lettre : variable en italique ; plusieurs : repère en caractères droits
      return [...node.v].length === 1 ? `<i>${esc(node.v)}</i>` : `<span class="mt">${esc(node.v)}</span>`;
    case 'fn':
      return `<span class="mt fn">${esc(node.v)}</span>`;
    case 'text':
      return `<span class="mt">${esc(node.v)}</span>`;
    case 'space':
      return `<span class="msp" style="width:${node.w}"></span>`;
    case 'op':
      if (RELATIONS.includes(node.v)) return `<span class="mo rel">${esc(node.v)}</span>`;
      if (BINARY.includes(node.v)) return `<span class="mo bin">${esc(node.v)}</span>`;
      if (node.v === ';' || node.v === ',' || node.v === ':') return `<span class="mo sep">${esc(node.v)}</span>`;
      if (node.v === '·') return '<span class="mo dot">·</span>';
      return `<span class="mo">${esc(node.v)}</span>`;
    case 'fenced': {
      const cls = node.nodes.some(tall) ? 'mf tall' : 'mf';
      return `<span class="mg"><span class="${cls}">${esc(node.open)}</span>${row(node.nodes)}${node.close ? `<span class="${cls}">${esc(node.close)}</span>` : ''}</span>`;
    }
    case 'row':
      return row(node.nodes);
    case 'frac':
      return `<span class="frac"><span class="num">${render(node.num)}</span><span class="den">${render(node.den)}</span></span>`;
    case 'sqrt':
      // signe radical : tracé vectoriel étiré à la hauteur du contenu
      return `<span class="sqrt"><svg class="rad" viewBox="0 0 10 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0.4 12.2 L2.6 11 L5 18.6 L9.6 0.9" fill="none" stroke="currentColor" stroke-width="1.1" vector-effect="non-scaling-stroke"/></svg><span class="radicand">${render(node.body)}</span></span>`;
    case 'sub':
      return `${render(node.base)}<sub>${render(node.sub)}</sub>`;
    case 'sup':
      return `${render(node.base)}<sup>${render(node.sup)}</sup>`;
    case 'subsup':
      return `${render(node.base)}<span class="ss"><sup>${render(node.sup)}</sup><sub>${render(node.sub)}</sub></span>`;
    default:
      return '';
  }
}

/**
 * Formule en HTML.
 * @param src notation de type TeX (voir l'en-tête)
 * @param display true : formule sur sa ligne (fractions en pleine taille) ; false : dans le texte
 */
export function mathHTML(src, { display = true } = {}) {
  // dans \text{…}, les espaces comptent : ils sont protégés avant le découpage
  const prepared = decimals(String(src)).replace(/\\text\{([^}]*)\}/g, (_, s) => `\\text{${s.replace(/ /g, '\\ ')}}`);
  const nodes = parseRow(tokenize(prepared), { i: 0 });
  return `<span class="math${display ? ' display' : ''}">${row(nodes)}</span>`;
}

/**
 * Texte courant contenant des formules entre $ … $ (« $M_B$ : moment du séisme ») : rend le
 * HTML du texte, formules dans le texte.
 */
export function mathTextHTML(text) {
  return String(text)
    .split('$')
    .map((part, i) => (i % 2 ? mathHTML(part, { display: false }) : esc(part)))
    .join('');
}

/** Élément DOM de la formule (navigateur). */
export function mathNode(src, opts) {
  const holder = document.createElement('span');
  holder.innerHTML = mathHTML(src, opts);
  return holder.firstElementChild;
}

/** Élément DOM d'un texte contenant des formules entre $ … $ (navigateur). */
export function mathTextNode(text, attrs = {}, tag = 'div') {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = mathTextHTML(text);
  return el;
}
