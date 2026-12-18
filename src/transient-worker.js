// Tâche de fond du solveur temporel : calcule un jeu d'accélérogrammes (transient.js, runSet).
// Message reçu : { id, shared, set } ; réponse : { id, out } ou { id, error }.
// Préparation : { id, plan, set } → accélérogrammes du jeu générés et gardés en mémoire ; réponse
// { id, out: { X: contrôle, … } } (rapports au spectre seulement : avertissement dès la saisie).
// Export : { id, plan, set, fetch: true } → réponse { id, out: { X: { a, dt }, … } }.
import { runSet, planSet } from './transient.js';
import { setLang } from './i18n.js';

/** Contrôle allégé d'un signal : rapports au spectre et début de la bande utile. */
const fitOf = (c) => ({ freqs: c.freqs, ratios: c.ratios, max: c.max, fAtMax: c.fAtMax, fKeep: c.fKeep, ext: c.ext ? { freqs: c.ext.freqs, ratios: c.ext.ratios } : undefined });

self.onmessage = (e) => {
  const { id, shared, set, plan, fetch, lang } = e.data;
  // langue des messages produits ici (erreurs)
  setLang(lang);
  if (plan) {
    try {
      const signals = planSet(plan, set);
      // export : composantes du jeu (accélération en g, pas de temps)
      const dirs = ['X', 'Y', 'Z'].filter((d) => signals[d]);
      const out = fetch
        ? Object.fromEntries(dirs.map((d) => [d, { a: Float64Array.from(signals[d].a), dt: signals[d].dt }]))
        : Object.fromEntries(dirs.filter((d) => signals[d].check?.ratios).map((d) => [d, fitOf(signals[d].check)]));
      self.postMessage({ id, out });
    } catch (err) {
      self.postMessage({ id, error: err.message });
    }
    return;
  }
  try {
    const out = runSet(shared, set);
    self.postMessage({ id, out }, [out.worst.buffer, ...out.extremes.flatMap((e) => [e.lo.buffer, e.hi.buffer]), ...(out.history ?? []).map((h) => h.data.buffer)]);
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
