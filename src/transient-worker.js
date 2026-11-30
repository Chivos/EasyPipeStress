// Tâche de fond du solveur temporel : calcule un jeu d'accélérogrammes (transient.js, runSet).
// Message reçu : { id, shared, set } ; réponse : { id, out } ou { id, error }.
import { runSet } from './transient.js';

self.onmessage = (e) => {
  const { id, shared, set } = e.data;
  try {
    const out = runSet(shared, set);
    self.postMessage({ id, out }, [out.worst.buffer]);
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
