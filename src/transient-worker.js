// Tâche de fond du solveur temporel : calcule un jeu d'accélérogrammes (transient.js, runSet).
// Message reçu : { id, shared, set } ; réponse : { id, out } ou { id, error }.
// Préparation : { id, plan, set } → accélérogrammes du jeu générés et gardés en mémoire ; réponse { id, out: null }.
// Export : { id, plan, set, fetch: true } → réponse { id, out: { X: { a, dt }, … } }.
import { runSet, planSet } from './transient.js';

self.onmessage = (e) => {
  const { id, shared, set, plan, fetch } = e.data;
  if (plan) {
    try {
      const signals = planSet(plan, set);
      // export : composantes du jeu (accélération en g, pas de temps)
      const out = fetch ? Object.fromEntries(['X', 'Y', 'Z'].filter((d) => signals[d]).map((d) => [d, { a: Float64Array.from(signals[d].a), dt: signals[d].dt }])) : null;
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
