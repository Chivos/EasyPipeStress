// Tâches de fond du solveur temporel (Web Workers) : chaque jeu d'accélérogrammes est calculé
// hors de la page, plusieurs à la fois, par transient-worker.js. La page reste utilisable et le
// temps d'attente est divisé par le nombre de jeux menés de front.

import { t, getLang } from '../i18n.js';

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
  prepared.clear(); // la mémoire des tâches de fond est perdue avec elles
  fits.clear();
}

function call(slot, shared, set, plan = null, fetch = false) {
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
      reject(new Error(e.message || t('tâche de fond interrompue')));
    };
    slot.worker.addEventListener('message', done);
    slot.worker.addEventListener('error', fail);
    slot.worker.addEventListener('messageerror', fail);
    slot.worker.postMessage(plan ? { id, plan, set, fetch, lang: getLang() } : { id, shared, set, lang: getLang() });
  });
}

// Préparation des accélérogrammes en fond : plans voulus (clé → plan) et avancement
let wanted = new Map();
let progress = { done: 0, total: 0 };
const prepared = new Set(); // « clé|jeu » déjà générés (gardés en mémoire par leur tâche de fond)
const fits = new Map(); // « clé|jeu » → contrôles des composantes du jeu préparé

/**
 * Prépare en fond les accélérogrammes des plans donnés (signalPlan de transient.js), dès la saisie du
 * séisme : chaque jeu est généré par la tâche de fond qui le calculera (même répartition que runSets),
 * qui le garde en mémoire. Un nouvel appel remplace le précédent : les jeux pas encore commencés d'un
 * plan qui n'est plus voulu sont abandonnés. Aucun effet sur la page, qui reste disponible.
 * @param plans liste de plans
 * @param onChange (jeux prêts, total) à chaque jeu terminé
 */
export function prepareSignals(plans, onChange) {
  wanted = new Map(plans.map((p) => [p.key, p]));
  const todo = [];
  for (const p of plans) for (let s = 0; s < p.count; s++) todo.push({ p, s });
  const run = { done: todo.filter(({ p, s }) => prepared.has(`${p.key}|${s}`)).length, total: todo.length };
  progress = run;
  onChange?.(run.done, run.total);
  if (run.done === run.total) return;
  let pool;
  try {
    pool = open();
  } catch {
    return; // tâches de fond indisponibles : les signaux seront générés au calcul
  }
  for (const { p, s } of todo) {
    const id = `${p.key}|${s}`;
    if (prepared.has(id)) continue;
    const slot = pool[s % pool.length];
    slot.tail = slot.tail
      .catch(() => {})
      .then(() => {
        // plan abandonné entre-temps (séisme modifié) : jeu sauté
        if (!wanted.has(p.key) || prepared.has(id)) return;
        return call(slot, null, s, p).then((fit) => {
          prepared.add(id);
          if (fit) fits.set(id, fit);
          if (progress === run) onChange?.(++run.done, run.total);
        });
      })
      .catch(() => {});
  }
}

/**
 * Accélérogrammes d'un plan (export) : chaque jeu est demandé à la tâche de fond qui le prépare (et
 * le garde en mémoire), après ce qu'elle a déjà en cours. Rejette si les tâches de fond manquent.
 * @returns jeux [{ X: { a, dt }, … }]
 */
export async function fetchSignals(plan) {
  const pool = open();
  const jobs = [];
  for (let s = 0; s < plan.count; s++) {
    const slot = pool[s % pool.length];
    const job = slot.tail.catch(() => {}).then(() => call(slot, null, s, plan, true));
    slot.tail = job;
    jobs.push(job);
  }
  return Promise.all(jobs);
}

/**
 * Contrôles des jeux préparés d'un plan, quand tous le sont : [{ X: { freqs, ratios, max, fAtMax,
 * fKeep, ext }, … }, …] ; null sinon.
 */
export function preparedFits(plan) {
  const out = [];
  for (let s = 0; s < plan.count; s++) {
    const f = fits.get(`${plan.key}|${s}`);
    if (!f) return null;
    out.push(f);
  }
  return out;
}

/** Avancement de la dernière préparation : { done, total }. */
export const signalProgress = () => progress;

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
