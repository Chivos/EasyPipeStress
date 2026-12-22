// Note de calcul imprimable (HTML autonome ouvert dans un nouvel onglet).

import { fmt } from '../core/units.js';
import { components } from '../components/index.js';
import { SUPPORT_KINDS, SNUBBER_DIRS } from '../components/support.js';
import { displayCases, modalSums, modalSetsOf, TRANSIENT_MODES_HELP, contactRows, configurationTexts, timeHistorySummary, equilibriumSummary } from './results.js';
import { spectrumFor, seismicLevels } from '../loads/seismic.js';
import { codes } from '../codes/index.js';
import { coveredText, verdict } from '../codes/common.js';
import { withAllowables } from '../core/allowables.js';
import { sourceText } from '../core/catalog.js';
import { t, getLang, decimals } from '../i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const table = (headers, rows) => `<table><thead><tr>${headers.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

export function buildReport(state, snapshot) {
  const m = state.model;
  const r = state.result;
  const lang = getLang();
  const date = new Date().toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR');
  const parts = [];
  parts.push(`<h1>${esc(m.meta.title)}</h1><p class="meta">${esc(t('Note de calcul de flexibilité'))} — EasyPipeStress — ${esc(date)}${m.meta.author ? ` — ${esc(m.meta.author)}` : ''}</p>`);
  if (m.meta.notes) parts.push(`<p>${esc(m.meta.notes)}</p>`);
  if (r?.check) {
    const s = r.check.summary;
    const v = verdict(r.check);
    parts.push(`<div class="verdict ${v.ok ? 'ok' : 'ko'}">${esc(v.text)}${v.detail ? ` — ${esc(v.detail)}` : ''}${r.check.rows.length ? ` — ${esc(t('taux maximal {ratio}', { ratio: fmt(s.maxRatio, 2) }))}` : ''}${s.covered ? ` (${esc(coveredText(r.code, s))})` : ''} — ${esc(t(r.code.label))}</div>`);
  } else {
    parts.push(`<div class="verdict ko">${esc(t('Résultats non disponibles : lancer le calcul avant d’éditer la note.'))}</div>`);
  }
  if (snapshot) parts.push(`<figure><img src="${snapshot}" alt="${esc(t('Vue du modèle'))}"><figcaption>${esc(t('Vue du modèle'))}</figcaption></figure>`);

  parts.push(`<h2>1. ${esc(t('Hypothèses'))}</h2>`);
  parts.push(
    table(
      [t('Paramètre'), t('Valeur')],
      [
        [t('Axe vertical'), m.settings.vertical],
        [t('Température de référence'), `${m.settings.tRef} °C`],
        [
          t('Modélisation'),
          t('Poutres 3D {beam}, longueur max. {len} mm, coudes discrétisés (≤ {angle}° par élément) avec facteur de flexibilité ; dilatation au module {thermal} ; modes propres et séisme au module {modal}', {
            beam: m.settings.shear !== false ? 'Timoshenko' : 'Euler-Bernoulli',
            len: m.settings.meshMaxLength,
            angle: m.settings.bendDivisionAngle,
            thermal: m.settings.thermalModulus === 'cold' ? t('à froid Ec') : t('à chaud Eh (réactions à chaud, moments des éq. (7) et (8) × Ec/Eh)'),
            modal: m.settings.modalModulus === 'hot' ? t('à chaud Eh') : t('à froid Ec'),
          }),
        ],
        [t('Tolérance de fabrication et corrosion'), m.settings.allowances ? t('prises en compte (épaisseur minimale)') : t('non prises en compte')],
        [t('Épaisseur minimale (pression seule)'), m.settings.checkThickness ? (r?.code?.thickness ? t('vérifiée ({ref})', { ref: r.code.thickness.ref }) : t('vérifiée')) : t('non vérifiée')],
        [t('Supports'), t('Linéaires bilatéraux, rigidité de pénalité 10¹⁰ N/mm / 10¹⁴ N·mm/rad')],
        [t('Solveur'), solverText(m)],
        [t('Code'), t(r?.code?.label ?? codes.get(m.code.id)?.label ?? m.code.id)],
        // paramètres déclarés par le code, avec leur libellé (les clés obsolètes
        // d'anciens projets ne sont pas reprises)
        ...(codes.get(m.code.id)?.params ?? []).map((f) => {
          const v = m.code.params?.[f.key];
          return [t(f.label), f.type === 'checkbox' ? (v ? t('oui') : t('non')) : String(v ?? '')];
        }),
      ],
    ),
  );
  parts.push(`<h3>${esc(t('Sections'))}</h3>`);
  parts.push(
    m.settings.allowances
      ? table([t('Repère'), t('De (mm)'), t('e (mm)'), t('Tol. (%)'), t('Corr. (mm)'), t('ρ fluide'), t('Calorifuge (mm)'), t('ρ calo.')], m.sections.map((s) => [s.id, s.od, s.t, s.millTol, s.corrosion, s.fluidDensity, s.insulThk, s.insulDensity]))
      : table([t('Repère'), t('De (mm)'), t('e (mm)'), t('ρ fluide'), t('Calorifuge (mm)'), t('ρ calo.')], m.sections.map((s) => [s.id, s.od, s.t, s.fluidDensity, s.insulThk, s.insulDensity])),
  );
  parts.push(`<h3>${esc(t('Matériaux'))}</h3>`);
  // S calculée par la règle du code quand elle n'est pas saisie
  for (const mat of withAllowables(m, codes.has(m.code.id) ? codes.get(m.code.id) : null).materials) {
    parts.push(`<p><b>${esc(mat.id)}</b> — ${esc(mat.name)} — ρ = ${mat.density} kg/m³, ν = ${mat.nu}${mat.origin ? ` — ${esc(t('source : {src}', { src: sourceText(mat.origin) }))}` : ''}</p>`);
    const cols = [['T', 'T (°C)'], ['E', 'E (MPa)'], ['alpha', 'α (10⁻⁶/°C)'], ['S', 'S (MPa)'], ['Sy', 'Sy (MPa)'], ['Rp1', 'Rp1,0 (MPa)'], ['Rm', 'Rm (MPa)']].filter(([k]) => !['Rp1', 'Rm'].includes(k) || mat.table.some((row) => row[k] != null && row[k] !== ''));
    parts.push(table(cols.map(([, label]) => decimals(label)), mat.table.map((row) => cols.map(([k]) => (k === 'S' && mat.sRule && row.S != null ? fmt(row.S, 1) : row[k])))));
    const specified = [['Re', 'Re'], ['Rm', 'Rm']].filter(([k]) => mat[k]).map(([k, l]) => `${l} = ${mat[k]} MPa`).concat(mat.A ? `A = ${mat.A} %` : []);
    if (specified.length) parts.push(`<p class="meta">${esc(t('Valeurs minimales spécifiées à l’ambiante : {list}.', { list: specified.join(', ') }))}</p>`);
    if (mat.sRule?.rows.some((x) => x.S != null)) parts.push(`<p class="meta">${esc(t('S calculée (non saisie) : {formula} — {ref}.', { formula: mat.sRule.formula, ref: t(mat.sRule.ref) }))}</p>`);
  }
  parts.push(`<h2>2. ${esc(t('Modèle'))}</h2>`);
  for (const def of components.list()) {
    const rows = m.components.filter((c) => c.type === def.id);
    if (!rows.length) continue;
    parts.push(`<h3>${esc(t(def.label))}</h3>`);
    // colonnes renseignées sur au moins une ligne (les supports ont des réglages propres à chaque famille)
    const fields = def.fields.filter((f) => rows.some((c) => c[f.key] != null && String(c[f.key]).trim() !== ''));
    // listes : libellé du choix plutôt que sa valeur enregistrée
    const cell = (c, f) => {
      const v = c[f.key];
      if (f.key === 'kind' && def.id === 'support') return t(SUPPORT_KINDS[v]?.label ?? v);
      if (f.key === 'dir' && def.id === 'support') return t(SNUBBER_DIRS[v] ?? v ?? '');
      if (f.optionLabel && v != null && v !== '') return t(f.optionLabel(v) ?? v);
      return v ?? '';
    };
    parts.push(table(fields.map((f) => t(f.label) + (f.unit ? ` (${t(f.unit)})` : '')), rows.map((c) => fields.map((f) => cell(c, f)))));
  }
  parts.push(`<h2>3. ${esc(t('Chargements'))}</h2>`);
  parts.push(table([t('Id'), t('Libellé'), t('Type'), t('Actif'), t('Paramètres')], m.loadCases.map((lc) => [lc.id, lc.label, lc.type, lc.enabled === false ? t('non') : t('oui'), loadParams(lc, m.settings.vertical)])));
  const code = r?.code;
  if (code?.combinations) {
    parts.push(`<h3>${esc(t('Cumul des chargements'))}</h3>`);
    parts.push(table([t('Éq.'), t('Cumul'), t('Chargements'), t('Règle'), t('Admissible')], code.combinations({ model: m }).map((c) => [c.eq, c.name, c.loads, c.rule, c.allow])));
  }

  if (r) {
    parts.push(`<h2>4. ${esc(t('Résultats'))}</h2>`);
    if (r.nonlinear) {
      const st = r.nonlinear.states;
      const history = r.cases.filter((c) => c.info?.method === 'timeHistory');
      parts.push(`<h3>${esc(history.length ? t('État des contacts avant séisme (solveur temporel, expérimental)') : t('État des contacts (solveur non linéaire, expérimental)'))}</h3>`);
      const statesText = st.map((x) => t(x.iterations > 1 ? '{name} ({n} itérations)' : '{name} ({n} itération)', { name: x.name, n: x.iterations })).join(', ');
      parts.push(`<p class="meta">${esc(t('États calculés : {states}. Le cas de poids est l’état froid ; chaque cas de dilatation est la différence entre l’état de service et l’état « poids seul » au même module.', { states: statesText }))}</p>`);
      if (r.nonlinear.contacts.length) parts.push(table([t('Support'), t('Contact'), ...st.map((x) => x.name)], contactRows(r)));
      else parts.push(`<p>${esc(t('Aucun support à contact : résultats identiques à ceux du solveur linéaire.'))}</p>`);
      const cfg = configurationTexts(r);
      if (cfg.length) {
        parts.push(`<p class="meta">${esc(t('Le supportage change entre l’état froid et le service : les équations du code où le poids intervient sont vérifiées aussi avec le poids recalculé dans la configuration de service (contacts figés, effets thermiques exclus, sans frottement).'))}</p>`);
        parts.push(`<ul>${cfg.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
      }
      for (const c of history) {
        const th = timeHistorySummary(r, c);
        parts.push(`<h3>${esc(th.title)}</h3>`);
        parts.push(`<p class="meta">${esc(th.text)}</p>`);
        parts.push(table(th.directionHead, th.directions));
        parts.push(`<p class="meta">${esc(th.directionNote)}</p>`);
        if (th.motions.length) {
          parts.push(table(th.motionHead, th.motions));
          parts.push(`<p class="meta">${esc(th.motionNote)}</p>`);
        }
        parts.push(`<p class="meta">${esc(th.base)}</p>`);
        if (th.contacts.length) parts.push(table(th.contactHead, th.contacts));
      }
    }
    if (r.equilibrium.length) {
      const e = equilibriumSummary(r);
      parts.push(`<h3>${esc(e.title)} — ${esc(e.verdict)}</h3>`);
      parts.push(table(e.head, e.rows));
      parts.push(`<p class="meta">${esc(e.note)}</p>`);
    }
    if (r.warnings.length) parts.push(`<ul class="warn">${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`);
    if (r.modal) {
      parts.push(`<h3>${esc(t('Modes propres'))}</h3>`);
      const tot = r.modal.totalMass;
      parts.push(`<p>${esc(t('Masse globale du système : {mass}.', { mass: '\u0000' })).replace('\u0000', `<b>${fmt(tot[0] * 1000, 0)} kg</b>`)} ${esc(t('%X, %Y, %Z : masse modale effective (participante) de chaque mode rapportée à la masse globale.'))}</p>`);
      if (r.modalSets) parts.push(`<p class="meta">${esc(t(TRANSIENT_MODES_HELP))}</p>`);
      for (const set of modalSetsOf(r)) {
        const sums = modalSums(set.modal);
        const pct = (v, d) => fmt((100 * v) / (set.modal.totalMass[d] || 1), 1);
        if (set.label) parts.push(`<p><b>${esc(t('Modes — {label}', { label: set.label }))}</b></p>`);
        parts.push(
          table(
            [t('Mode'), 'f (Hz)', '%X', '%Y', '%Z'],
            [
              ...set.modal.modes.map((md, k) => [k + 1, fmt(md.freq, 2), ...md.effMass.map(pct)]),
              [t('Σ {n} modes', { n: set.modal.modes.length }), '', ...sums.eff.map(pct)],
              [t('Masse sur supports rigides'), '', ...sums.supported.map(pct)],
            ],
          ),
        );
      }

    }
    for (const c of displayCases(r)) {
      parts.push(`<h3>${esc(c.signed ? t('Efforts sur supports — {id} {label}', { id: c.id, label: c.label }) : t('Efforts sur supports — {id} {label} (enveloppe)', { id: c.id, label: c.label }))}</h3>`);
      parts.push(table([t('Nœud'), t('Repère'), 'FX (N)', 'FY (N)', 'FZ (N)', 'MX (N·m)', 'MY (N·m)', 'MZ (N·m)'], r.mesh.supports.map((s, k) => [r.mesh.nodes[s.node].label, s.label, ...[0, 1, 2].map((d) => fmt(c.supportLoads[k * 6 + d], 0)), ...[3, 4, 5].map((d) => fmt(c.supportLoads[k * 6 + d] / 1000, 0))])));
    }
    if (r.check) {
      parts.push(`<h3>${esc(t('Dépouillement — critères déterminants'))}</h3>`);
      parts.push(table([t('Critère'), t('Cas'), t('Nœud'), t('Composant'), 'σ', t('Admissible'), t('Taux')], r.check.summary.governing.map((g) => [g.eqLabel, g.case, g.node, g.comp, fmt(g.stress, 1), fmt(g.allow, 1), fmt(g.ratio, 2)])));
      parts.push(`<ul>${r.check.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`);
      parts.push(`<h3>${esc(t('Dépouillement — détail aux nœuds (hors nœuds internes)'))}</h3>`);
      const rows = r.check.rows.filter((x) => r.mesh.nodes[r.mesh.nodeIndex.get(x.node)]?.kind !== 'internal');
      parts.push(table([t('Critère'), t('Cas'), t('Nœud'), t('Élément'), 'σ', t('Adm.'), t('Taux')], rows.map((x) => [x.eqLabel, x.case, x.node, x.elem, fmt(x.stress, x.unit === 'mm' ? 2 : 1), fmt(x.allow, x.unit === 'mm' ? 2 : 1), fmt(x.ratio, 2)])));
    }
  }
  parts.push(`<p class="meta">${esc(t('Les valeurs matériaux par défaut sont indicatives ; la conformité doit être établie avec les données de l’édition du code applicable. Outil d’aide à l’analyse : les résultats doivent être vérifiés par un ingénieur qualifié.'))}</p>`);
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(m.meta.title)} — ${esc(t('note de calcul'))}</title><style>
  body{font:13px/1.45 system-ui,sans-serif;color:#1a202c;max-width:1000px;margin:24px auto;padding:0 16px}
  h1{font-size:22px;margin-bottom:2px}h2{font-size:17px;border-bottom:2px solid #0b7285;padding-bottom:3px;margin-top:28px}h3{font-size:14px;margin:16px 0 6px}
  table{border-collapse:collapse;width:100%;margin:6px 0 12px;font-size:12px}th,td{border:1px solid #cbd5e0;padding:3px 6px;text-align:left}th{background:#edf2f7}
  .meta{color:#4a5568}.verdict{padding:8px 12px;border-radius:6px;font-weight:600;margin:10px 0}.ok{background:#d3f9d8;color:#1b5e20}.ko{background:#ffe3e3;color:#8b1a1a}
  figure{margin:12px 0;text-align:center}img{max-width:100%;border:1px solid #cbd5e0}figcaption{color:#4a5568}.warn{color:#8a5a00}
  @media print{body{margin:0}button{display:none}h2{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid}}
  </style></head><body><button onclick="print()" style="float:right">${esc(t('Imprimer / PDF'))}</button>${parts.join('\n')}</body></html>`;
}

/** Solveur et hypothèses de contact, pour le tableau des hypothèses. */
function solverText(m) {
  const solver = m.settings.solver;
  if (solver !== 'nonlinear' && solver !== 'transient') return t('Linéaire');
  const friction = m.components.some((c) => c.type === 'support' && +String(c.friction ?? '').replace(',', '.') > 0);
  if (solver === 'transient')
    return friction
      ? t('Temporel (expérimental) : poids et dilatation calculés par états, avec recherche de l’état des contacts (appuis simples, jeux, butées) ; frottement des supports (force opposée au déplacement depuis la position de montage) ; séisme intégré dans le temps sous des accélérogrammes artificiels compatibles avec les spectres, supports à contact avec leur loi réelle, sans frottement')
      : t('Temporel (expérimental) : poids et dilatation calculés par états, avec recherche de l’état des contacts (appuis simples, jeux, butées) ; sans frottement ; séisme intégré dans le temps sous des accélérogrammes artificiels compatibles avec les spectres, supports à contact avec leur loi réelle, sans frottement');
  return friction
    ? t('Non linéaire (expérimental) : poids et dilatation calculés par états, avec recherche de l’état des contacts (appuis simples, jeux, butées) ; frottement des supports (force opposée au déplacement depuis la position de montage) ; séisme linéaire, tous supports actifs')
    : t('Non linéaire (expérimental) : poids et dilatation calculés par états, avec recherche de l’état des contacts (appuis simples, jeux, butées) ; sans frottement ; séisme linéaire, tous supports actifs');
}

const yesNo = (v) => (v ? t('oui') : t('non'));

const levelsText = (lc) =>
  t('niveaux {levels}', {
    levels: seismicLevels(lc)
      .filter((x) => x.enabled !== false)
      .map((x) => `${x.level}${x.name ? ` ${x.name}` : ''} (× ${x.factor === '' || x.factor == null ? 1 : x.factor})`)
      .join(', '),
  });

function loadParams(lc, vertical) {
  switch (lc.type) {
    case 'weight':
      return t('fluide {fluid}, calorifuge {insulation}', { fluid: yesNo(lc.fluid !== false), insulation: yesNo(lc.insulation !== false) });
    case 'thermal':
      return t('T par tube, déplacements imposés {imposed}', { imposed: yesNo(lc.imposed !== false) });
    case 'seismic': {
      if (lc.method === 'static')
        return t('statique équivalente, {levels}, accélérations {acc}, {directional}', {
          levels: levelsText(lc),
          acc: ['X', 'Y', 'Z'].map((d) => `${d} ${lc.staticAcc?.[d] ?? 0} g`).join(', '),
          directional: lc.directional,
        });
      const damping =
        lc.modal === 'SRSS'
          ? ''
          : lc.dampingLaw === 'variable'
            ? t('ξ variable {low} % → {high} % entre {fLow} et {fHigh} Hz (CQC), ', { low: lc.dampLow ?? 5, high: lc.dampHigh ?? 2, fLow: lc.fLow ?? 10, fHigh: lc.fHigh ?? 20 })
            : t('ξ = {xi} % (CQC), ', { xi: lc.damping ?? 5 });
      return t('spectrale, {levels}, {damping}coupure {cutoff} Hz, {modal}, {directional}, masse manquante {missing}, réponse rigide {rigid}, {common}facteurs {factors}', {
        levels: levelsText(lc),
        damping,
        cutoff: lc.cutoff,
        modal: lc.modal,
        directional: lc.directional,
        missing: yesNo(lc.missingMass !== false),
        rigid: lc.rigid === 'none' ? t('non') : 'Gupta',
        common: lc.sameHorizontal !== false ? t('spectre horizontal commun, ') : '',
        factors: ['X', 'Y', 'Z'].map((d) => `${d} ${fmt(spectrumFor(lc, d, vertical)?.factor ?? 0, 2)}`).join(', '),
      });
    }
    default:
      return '';
  }
}
