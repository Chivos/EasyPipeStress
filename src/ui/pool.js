// Tâches de fond du solveur temporel (Web Workers) : chaque jeu d'accélérogrammes est calculé
// hors de la page, plusieurs à la fois, par transient-worker.js. La page reste utilisable et le
// temps d'attente est divisé par le nombre de jeux menés de front.

let slots = null;
let nextId = 0;

function open() {
  if (slots) return slots;
  const n = Math.max(1, Math.min(8, navigator.hardwareConcurrency || 4));
  slots = Array.from({ length: n }, () => ({ worker: new Worker(new URL('../transient-worker.js', import.meta.url), { type: 'module' }), tail: Promise.resolve() }));
  return slots;
}

/** Arrête les tâches de fond (elles seront recréées au prochain calcul). */
export function closePool() {
  for (const s of slots ?? []) s.worker.terminate();
  slots = null;
}

function call(slot, shared, set) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const stop = () => {
      slot.worker.removeEventListener('message', done);
      slot.worker.removeEventListener('error', fail);
      slot.worker.removeEventListener('messageerror', fail);
    };
    const done = (e) => {
      if (e.data?.id !== id) return;
      stop();
      if (e.data.error) reject(new Error(e.data.error));
      else resolve(e.data.out);
    };
    const fail = (e) => {
      stop();
      reject(new Error(e.message || 'tâche de fond interrompue'));
    };
    slot.worker.addEventListener('message', done);
    slot.worker.addEventListener('error', fail);
    slot.worker.addEventListener('messageerror', fail);
    slot.worker.postMessage({ id, shared, set });
  });
}

/**
 * Calcule les jeux en attente d'un calcul temporel (analysis.js, option `history`) et range leurs
 * résultats dans `collector.results`. Rejette si les tâches de fond ne sont pas disponibles :
 * l'appelant calcule alors sur la page.
 * @param onProgress (jeux terminés, total)
 * @returns {{ tasks, cores }} tâches de fond menées de front, cœurs annoncés par le navigateur
 */
export async function runSets(collector, onProgress) {
  const pool = open();
  const total = collector.pending.reduce((s, p) => s + p.count, 0);
  let finished = 0;
  const tasks = [];
  const results = new Map();
  for (const p of collector.pending) {
    const list = new Array(p.count);
    results.set(p.key, list);
    for (let s = 0; s < p.count; s++) {
      // un jeu donné va toujours à la même tâche, qui garde ses accélérogrammes en mémoire
      const slot = pool[s % pool.length];
      const job = slot.tail.catch(() => {}).then(() => call(slot, p.shared, s));
      slot.tail = job;
      tasks.push(
        job.then((out) => {
          list[s] = out;
          onProgress?.(++finished, total);
        }),
      );
    }
  }
  try {
    await Promise.all(tasks);
  } catch (err) {
    closePool();
    throw err;
  }
  for (const [key, list] of results) collector.results.set(key, list);
  const most = Math.max(...collector.pending.map((p) => p.count));
  collector.pending.length = 0;
  return { tasks: Math.min(pool.length, most), cores: navigator.hardwareConcurrency || 0 };
}
