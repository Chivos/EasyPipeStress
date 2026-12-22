// Annuler / rétablir : états successifs du modèle, gardés sous forme de texte JSON.
// Un état complet par modification, plutôt que l'opération inverse de chacune : toute
// modification du modèle est couverte, y compris celles qu'on ajoutera. Sans navigateur (testé tel quel).

/**
 * `limit` : nombre de modifications annulables ; `maxChars` : taille totale gardée (des
 * accélérogrammes importés peuvent peser plusieurs Mo). Au-delà, les plus anciennes sont oubliées.
 */
export class UndoStack {
  constructor(text, { limit = 100, maxChars = 60e6 } = {}) {
    this.limit = limit;
    this.maxChars = maxChars;
    this.reset(text);
  }

  /** Point de départ : rien à annuler. */
  reset(text) {
    this.past = [];
    this.current = text;
    this.future = [];
  }

  /** Nouvel état après une modification ; sans effet si le modèle n'a pas changé. */
  record(text) {
    if (text === this.current) return;
    this.past.push(this.current);
    this.current = text;
    this.future = [];
    let size = this.past.reduce((s, x) => s + x.length, 0);
    while (this.past.length > this.limit || (size > this.maxChars && this.past.length > 1)) size -= this.past.shift().length;
  }

  get canUndo() {
    return this.past.length > 0;
  }

  get canRedo() {
    return this.future.length > 0;
  }

  /** Modèle d'avant la dernière modification, ou null. */
  undo() {
    return this.#move(this.past, this.future);
  }

  /** Modèle d'après la dernière modification annulée, ou null. */
  redo() {
    return this.#move(this.future, this.past);
  }

  #move(from, to) {
    if (!from.length) return null;
    to.push(this.current);
    this.current = from.pop();
    return JSON.parse(this.current);
  }
}

/** Remplace le contenu du modèle sans changer d'objet (l'interface en garde la référence). */
export function replaceModel(model, content) {
  for (const k of Object.keys(model)) delete model[k];
  return Object.assign(model, content);
}

// composants saisis dans l'onglet « Supports & masses » ; les autres le sont dans « Géométrie »
const SUPPORT_TAB = new Set(['support', 'mass']);
const TAB_OF = { meta: 'project', settings: 'project', sections: 'project', materials: 'project', nodeCoords: 'geometry', loadCases: 'loads', code: 'code' };

/** Onglets de saisie où deux modèles diffèrent (pour montrer ce qui vient d'être annulé). */
export function changedTabs(a, b) {
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const tabs = new Set();
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (same(a[k], b[k])) continue;
    if (k !== 'components') {
      tabs.add(TAB_OF[k] ?? 'project');
      continue;
    }
    const text = (m) => new Map((m.components ?? []).map((c) => [c.id, JSON.stringify(c)]));
    const [ta, tb] = [text(a), text(b)];
    const moved = [...(a.components ?? []), ...(b.components ?? [])].filter((c) => ta.get(c.id) !== tb.get(c.id));
    for (const c of moved) tabs.add(SUPPORT_TAB.has(c.type) ? 'supports' : 'geometry');
  }
  return [...tabs];
}
