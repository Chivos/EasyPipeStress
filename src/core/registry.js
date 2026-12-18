import { t } from '../i18n.js';
// Registre générique : chaque famille extensible de l'application (composants,
// types de chargement, codes de vérification) est un registre d'objets
// « définition » identifiés par `id`. Ajouter une fonctionnalité revient à écrire
// un module qui appelle `register(...)` — aucun autre fichier n'est à modifier.

export class Registry {
  constructor(kind) {
    this.kind = kind;
    this.items = new Map();
  }

  register(def) {
    if (!def || !def.id) throw new Error(t('{kind} : définition sans id', { kind: this.kind }));
    this.items.set(def.id, def);
    return def;
  }

  has(id) {
    return this.items.has(id);
  }

  get(id) {
    const def = this.items.get(id);
    if (!def) throw new Error(t('{kind} inconnu : « {id} »', { kind: this.kind, id }));
    return def;
  }

  list() {
    return [...this.items.values()];
  }
}
