// Lecture du mouvement sismique enregistré par le solveur temporel (`history` d'un cas, voir
// transient.js) : déplacements de la tuyauterie et état des contacts à un instant donné.
// Le déplacement affiché est le déplacement total : état statique de départ + mouvement sismique,
// u(t) = u₀ + Σ qᵢ(t)·vᵢ, les coordonnées qᵢ étant interpolées entre deux images enregistrées.
import { t } from '../i18n.js';

/** Avance avant un choc, pour le voir arriver (s). */
const LEAD = 0.004;
/** Écart minimal entre deux chocs successifs proposés par « choc suivant » (s). */
const APART = 0.02;

export class SeismicPlayer {
  /**
   * @param history enregistrement du cas : { duration, contacts, gain, runs: [{ names, frames, stride, data, m, vectors, u0 }] }
   *                gain : facteur du mouvement sismique (niveau déduit d'un autre par proportionnalité), 1 par défaut
   * @param run     numéro de l'état de départ joué
   */
  constructor(history, run = 0) {
    this.history = history;
    this.gain = history.gain ?? 1;
    this.t = 0;
    this.playing = false;
    this.speed = 0.25; // temps simulé par seconde réelle
    this.wall = null;
    this.contacts = []; // contacts actifs à l'instant courant : { support, kind, dir, side, force }
    this.notes = []; // lignes de légende, tenues à jour
    this.onTick = null; // (t) à chaque image dessinée pendant la lecture
    this.onEnd = null; // fin de l'enregistrement atteinte
    this.setRun(run);
  }

  get duration() {
    return this.history.duration;
  }

  setRun(k) {
    const run = this.history.runs[k] ?? this.history.runs[0];
    this.index = this.history.runs.indexOf(run);
    this.run = run;
    this.u = new Float64Array(run.u0.length);
    this.q = new Float64Array(run.m);
    const { frames, stride, data, m } = run;
    const nc = stride - 1 - m;
    // chocs : instants où un contact libre devient actif
    this.impacts = [];
    for (let f = 1; f < frames; f++) {
      for (let c = 0; c < nc; c++) {
        if (data[f * stride + 1 + m + c] !== 0 && data[(f - 1) * stride + 1 + m + c] === 0) {
          this.impacts.push(data[f * stride]);
          break;
        }
      }
    }
    // plus grand déplacement total, estimé sur un échantillon d'images : échelle de la déformée
    this.umax = 0;
    const step = Math.max(1, Math.floor(frames / 300));
    for (let f = 0; f < frames; f += step) {
      this.compute(data[f * stride]);
      for (let i = 0; i < this.u.length; i += 6) this.umax = Math.max(this.umax, Math.hypot(this.u[i], this.u[i + 1], this.u[i + 2]));
    }
    this.compute(this.t);
  }

  /** Image précédant l'instant t (−1 avant la première). */
  frameBefore(t) {
    const { frames, stride, data } = this.run;
    let lo = -1, hi = frames - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (data[mid * stride] <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Déplacements et contacts à l'instant t. */
  compute(time) {
    const { frames, stride, data, m, vectors, u0 } = this.run;
    const n = u0.length;
    const nc = stride - 1 - m;
    const a = this.frameBefore(time);
    const b = Math.min(frames - 1, a + 1);
    // avant la première image : départ au repos à t = 0
    const ta = a < 0 ? 0 : data[a * stride];
    const tb = data[b * stride];
    const w = tb > ta ? Math.min(1, Math.max(0, (time - ta) / (tb - ta))) : 0;
    this.u.set(u0);
    for (let i = 0; i < m; i++) {
      const qa = a < 0 ? 0 : data[a * stride + 1 + i];
      const q = this.gain * (qa + w * (data[b * stride + 1 + i] - qa));
      if (q === 0) continue;
      const o = i * n;
      for (let j = 0; j < n; j++) this.u[j] += q * vectors[o + j];
    }
    // contacts : efforts de l'image la plus proche
    const near = a < 0 || w > 0.5 ? b : a;
    this.contacts = [];
    for (let c = 0; c < nc; c++) {
      const force = data[near * stride + 1 + m + c];
      if (force !== 0) this.contacts.push({ ...this.history.contacts[c], side: Math.sign(force), force: Math.abs(force) });
    }
    this.notes.length = 0;
    this.notes.push(`t = ${time.toFixed(3)} s`, this.contacts.length ? t('{n} contact(s) actif(s)', { n: this.contacts.length }) : t('aucun contact actif'));
  }

  seek(t) {
    this.t = Math.min(this.duration, Math.max(0, t));
    this.wall = null;
    this.compute(this.t);
  }

  /** Appelée par la vue avant chaque dessin : avance le temps si la lecture est en cours. */
  update(now) {
    if (!this.playing) return;
    if (this.wall != null) {
      // un onglet resté en arrière-plan ne fait pas sauter la lecture
      this.t += this.speed * Math.min(0.1, (now - this.wall) / 1000);
      if (this.t >= this.duration) {
        this.t = this.duration;
        this.playing = false;
      }
      this.compute(this.t);
      this.onTick?.(this.t);
      if (!this.playing) this.onEnd?.();
    }
    this.wall = now;
  }

  play(on = !this.playing) {
    if (on && this.t >= this.duration) this.seek(0);
    this.playing = on;
    this.wall = null;
  }

  /** Place la lecture juste avant le prochain choc ; faux s'il n'y en a plus. */
  nextImpact() {
    const next = this.impacts.find((t) => t > this.t + LEAD + APART);
    if (next == null) return false;
    this.seek(next - LEAD);
    return true;
  }
}
