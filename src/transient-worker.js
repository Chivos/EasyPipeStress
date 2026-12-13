// Tâche de fond du solveur temporel : calcule un jeu d'accélérogrammes (transient.js, runSet).
// Message reçu : { id, shared, set } ; réponse : { id, out } ou { id, error }.
// Préparation : { id, plan, set } → accélérogrammes du jeu générés et gardés en mémoire ; réponse { id, out: null }.
import { runSet, planSet } from './transient.js';

self.onmessage = (e) => {
  const { id, shared, set, plan } = e.data;
  if (plan) {
    try {
      planSet(plan, set);
      self.postMessage({ id, out: null });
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
