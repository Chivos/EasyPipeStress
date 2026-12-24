// Émulation de la méthode ADAMOS de PIPESTRESS (sommation modale adaptative), indépendante de
// l'intégration du solveur temporel de l'application. Outil de validation, pas un solveur de l'application.
//
// Principe : entre deux changements d'état des contacts, la tuyauterie est linéaire ; ses modes propres
// sont recalculés avec les contacts du moment, et chacun est intégré exactement.
//
// Deux différences voulues avec le solveur de l'application (src/transient.js) :
//   - amortissement : la règle est la même (le taux s'applique aux modes de la configuration du moment,
//     contacts compris), mais ici chaque mode recalculé reçoit son taux exact ; l'application passe par
//     une loi ajustée, sans recalculer les modes (src/fem/contact-damping.js) ;
//   - contacts : ici, inclus dans la raideur ; dans l'application, appliqués en efforts.
// Le maillage, les masses, les raideurs, les lois de contact et les réponses unitaires sont ceux de
// l'application : l'émulation contrôle la résolution, pas le modèle.
import { symmetricEigen } from '../../src/core/linalg.js';
import { branch, zoneOf } from '../../src/fem/contact.js';
import { prepareTimeHistory } from '../../src/transient.js';
import { dampingOf } from '../../src/loads/seismic.js';

const G = 9806.65; // mm/s²

/** Pas exact d'un oscillateur sous un chargement linéaire de p0 à p1 : [u ← u, v, p0, p1 ; v ← u, v, p0, p1]. */
function oscillator(w, xi, h) {
  const w2 = w * w, wd = w * Math.sqrt(1 - xi * xi), a = xi * w;
  const e = Math.exp(-a * h), S = Math.sin(wd * h), C = Math.cos(wd * h);
  const A = e * (C + (a / wd) * S), B = (e * S) / wd, Av = -(w2 / wd) * e * S, Bv = e * (C - (a / wd) * S);
  // réponses, partant du repos, à une charge unité constante puis à une charge égale au temps
  const lag = (2 * xi) / (w2 * w);
  const one = (1 - A) / w2, oneV = -Av / w2;
  const ramp = h / w2 - lag + lag * A - B / w2, rampV = 1 / w2 + lag * Av - Bv / w2;
  return [A, B, one - ramp / h, ramp / h, Av, Bv, oneV - rampV / h, rampV / h];
}

/**
 * Réponse d'un modèle à son premier jeu d'accélérogrammes importés, depuis le premier état de départ.
 * @param model, result  modèle et résultat de runAnalysis (solveur temporel)
 * @param picks          rangs des grandeurs voulues dans le vecteur des réponses suivies
 * @param cutoff         Hz : au-delà, les modes répondent en statique (champ FR de la carte PACC)
 * @param step           pas de temps (s) ; les changements d'état sont détectés à ce pas
 * @param sampling       intervalle de relevé des grandeurs (s)
 * @param basisCutoff    Hz : modes de la ligne gardés pour décrire les configurations (tous par défaut)
 * @param modesOnly      modes de la ligne jusqu'à `basisCutoff` et rien d'autre : ni vecteurs de contact, ni
 *                       réponse statique des modes écartés aux efforts de contact
 * @returns {{ worst: number[], range: number[][], changes: number[], maxForce: number[], configurations: number }}
 */
export function emulateAdamos({ model, result, picks, cutoff = Infinity, step = 5e-5, sampling = 5e-4, basisCutoff = 1e9, modesOnly = false }) {
  const lc = model.loadCases.find((c) => c.type === 'seismic');
  const xi = (w) => dampingOf(lc, w / (2 * Math.PI)); // taux constant ou variable avec la fréquence
  const { shared } = prepareTimeHistory({ model, mesh: result.mesh, sys: result.sys }, lc, { nonlinear: result.nonlinear, options: { basisCutoff, basisModes: 5000 } });
  const { omega, gamma, contacts, starts, data, unique, map, sign } = shared.bases[0];
  // la base : modes de la ligne, puis vecteurs de correction (orthogonaux à ces modes, donc de fréquence plus
  // haute que `basisCutoff`) ; `data` : une ligne par vecteur, puis par contact, puis par direction
  const all = omega.length, m = modesOnly ? omega.filter((w) => w <= 2 * Math.PI * basisCutoff).length : all, nc = contacts.length, d0 = starts[0];
  const record = lc.records[0], components = ['X', 'Y', 'Z'].map((d) => record[d]);
  const samples = Math.max(...components.map((a) => a.length));

  const law = (c, z) => branch(contacts[c].law, z);
  const zoneAt = (c, x) => zoneOf(contacts[c].law, d0[c] + x);
  const first = contacts.map((_, c) => zoneAt(c, 0));
  const force0 = first.map((z, c) => law(c, z).k * d0[c] + law(c, z).f0);

  /** Modes et coefficients d'intégration d'une configuration (zone de chaque contact), gardés en mémoire. */
  const known = new Map();
  const configuration = (zones) => {
    const key = zones.join();
    if (known.has(key)) return known.get(key);
    const K = Array.from({ length: m }, (_, i) => Float64Array.from({ length: m }, (_, j) => (i === j ? omega[i] ** 2 : 0)));
    const constant = new Float64Array(m);
    zones.forEach((z, c) => {
      const { k, f0 } = law(c, z), extra = k - contacts[c].k0, psi = contacts[c].psi;
      const shift = k * d0[c] + f0 - force0[c];
      for (let i = 0; i < m; i++) {
        constant[i] -= shift * psi[i];
        if (extra) for (let j = 0; j < m; j++) K[i][j] += extra * psi[i] * psi[j];
      }
    });
    const { values, vectors } = symmetricEigen(K);
    const onModes = (v) => Float64Array.from(vectors, (row) => row.reduce((s, x, j) => s + x * v[j], 0));
    const out = {
      vectors,
      load: onModes(constant),
      gamma: gamma.map((g) => (g ? onModes(g) : null)),
      psi: contacts.map((c) => onModes(c.psi)),
      steps: values.map((w2) => (w2 > (2 * Math.PI * cutoff) ** 2 ? [0, 0, 0, 1 / w2, 0, 0, 0, 0] : oscillator(Math.sqrt(w2), xi(Math.sqrt(w2)), step))),
    };
    known.set(key, out);
    return out;
  };

  let zones = first.slice(), conf = configuration(zones);
  let y = new Float64Array(m), v = new Float64Array(m), p0 = new Float64Array(m), p1 = new Float64Array(m);
  const ground = [0, 0, 0];
  const groundAt = (t) => {
    const s = Math.min(t / record.dt, samples - 1), i = Math.min(Math.floor(s), samples - 2);
    components.forEach((a, d) => (ground[d] = a.length ? G * ((a[i] ?? 0) + (s - i) * ((a[i + 1] ?? 0) - (a[i] ?? 0))) : 0));
  };
  const load = (out) => {
    for (let i = 0; i < m; i++) {
      out[i] = conf.load[i];
      for (let d = 0; d < 3; d++) if (conf.gamma[d]) out[i] -= conf.gamma[d][i] * ground[d];
    }
  };
  /** Coordonnées de la base de départ à partir de celles de la configuration du moment. */
  const toBase = (u) => {
    const out = new Float64Array(m);
    conf.vectors.forEach((row, i) => { for (let j = 0; j < m; j++) out[j] += row[j] * u[i]; });
    return out;
  };

  const shaken = [0, 1, 2].filter((d) => gamma[d]);
  const range = picks.map(() => [0, 0]), changes = contacts.map(() => 0), maxForce = force0.map(Math.abs);
  const dF = new Float64Array(nc);
  const every = Math.max(1, Math.round(sampling / step));
  const count = Math.round(((samples - 1) * record.dt) / step);
  groundAt(0);
  load(p0);
  for (let s = 1; s <= count; s++) {
    groundAt(s * step);
    load(p1);
    for (let i = 0; i < m; i++) {
      const c = conf.steps[i], u = y[i], w = v[i];
      y[i] = c[0] * u + c[1] * w + c[2] * p0[i] + c[3] * p1[i];
      v[i] = c[4] * u + c[5] * w + c[6] * p0[i] + c[7] * p1[i];
    }
    let next = null;
    for (let c = 0; c < nc; c++) {
      let x = 0;
      for (let i = 0; i < m; i++) x += conf.psi[c][i] * y[i];
      const z = zoneAt(c, x), now = law(c, z), before = law(c, zones[c]);
      const f = now.k * (d0[c] + x) + now.f0;
      dF[c] = f - force0[c] - contacts[c].k0 * x;
      maxForce[c] = Math.max(maxForce[c], Math.abs(f));
      if (z === zones[c]) continue;
      if (now.k !== before.k || now.f0 !== before.f0) changes[c]++;
      (next ??= zones.slice())[c] = z;
    }
    if (s % every === 0) {
      const q = toBase(y);
      picks.forEach((k, n) => {
        const col = map[k];
        if (col < 0) return;
        let r = 0;
        for (let i = 0; i < m; i++) r += data[i * unique + col] * q[i];
        if (!modesOnly) for (let c = 0; c < nc; c++) r += data[(all + c) * unique + col] * dF[c];
        shaken.forEach((d, i) => (r += data[(all + nc + i) * unique + col] * ground[d]));
        range[n][0] = Math.min(range[n][0], sign[k] * r);
        range[n][1] = Math.max(range[n][1], sign[k] * r);
      });
    }
    if (next) {
      const u = toBase(y), w = toBase(v);
      zones = next;
      conf = configuration(zones);
      conf.vectors.forEach((row, i) => {
        y[i] = v[i] = 0;
        for (let j = 0; j < m; j++) {
          y[i] += row[j] * u[j];
          v[i] += row[j] * w[j];
        }
      });
      load(p1);
    }
    [p0, p1] = [p1, p0];
  }
  return { worst: range.map(([a, b]) => Math.max(-a, b)), range, changes, maxForce, configurations: known.size };
}
