// Fenêtre « Catalogue de matériaux » : catalogue privé chargé depuis un ou plusieurs
// fichiers CSV (core/catalog.js), conservé dans le stockage local de ce navigateur
// et jamais envoyé ailleurs. Filtres par famille, source et code ; ajout d'une
// nuance au projet (copie modifiable, origine conservée).

import { h, download } from './dom.js';
import { showModal } from './results.js';
import { codes } from '../codes/index.js';
import {
  parseCatalog, mergeCatalog, decodeCatalogBytes, catalogToCsv, addCatalogMaterial, sourceText,
  FAMILIES, CODE_LABELS,
} from '../core/catalog.js';
import { t, decimals } from '../i18n.js';

const KEY = 'easypipestress:catalogue';
const GUIDE = 'https://github.com/Chivos/EasyPipeStress/blob/main/docs/catalogue/README.md';
const TEMPLATE = 'docs/catalogue/modele-catalogue.csv';

/** Catalogue du navigateur : { entries, files: [{ name, count, date }] }. */
export function loadStoredCatalog() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (c && Array.isArray(c.entries)) return { entries: c.entries, files: c.files ?? [] };
  } catch {
    /* stockage indisponible ou illisible : catalogue vide */
  }
  return { entries: [], files: [] };
}

function storeCatalog(c) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
    return true;
  } catch {
    return false;
  }
}

const fmtT = (v) => String(v).replace('.', ',');

export function openCatalogDialog(app) {
  const code = app.state.model.code?.id ?? null;
  const st = { cat: loadStoredCatalog(), famille: '', source: '', code: code ? 'project' : '', q: '', sel: null, target: '', report: null };
  const body = h('div', { class: 'catalog-dialog' });

  const read = async (files) => {
    let cat = st.cat;
    const report = { errors: [], warnings: [], added: 0, replaced: 0 };
    for (const file of files) {
      const text = decodeCatalogBytes(new Uint8Array(await file.arrayBuffer()));
      const r = parseCatalog(text, file.name);
      report.errors.push(...r.errors);
      report.warnings.push(...r.warnings);
      const m = mergeCatalog(cat.entries, r.entries);
      report.added += r.entries.length;
      report.replaced += m.replaced;
      cat = { entries: m.entries, files: [...cat.files.filter((f) => f.name !== file.name), { name: file.name, count: r.entries.length, date: new Date().toISOString().slice(0, 10) }] };
    }
    st.cat = cat;
    if (!storeCatalog(cat)) report.errors.push(t('Stockage du navigateur indisponible : le catalogue ne sera pas conservé après fermeture de la page.'));
    st.report = report;
    render();
  };
  const input = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', multiple: true, style: 'display:none', onchange: (e) => read([...e.target.files]) });

  const visible = () => {
    const q = st.q.trim().toLowerCase();
    return st.cat.entries.filter(
      (e) =>
        (!st.famille || e.famille === st.famille) &&
        (!st.source || e.source === st.source) &&
        (!st.code || e.codes.includes(st.code === 'project' ? code : st.code)) &&
        (!q || `${e.repere} ${e.designation} ${e.note}`.toLowerCase().includes(q)),
    );
  };

  const reportView = () => {
    const r = st.report;
    if (!r) return null;
    const head = `${t('{n} matériau(x) lu(s)', { n: r.added })}${r.replaced ? t(', dont {n} remplaçant une version déjà chargée', { n: r.replaced }) : ''}${r.errors.length ? t(' ; {n} erreur(s) : matériaux concernés non chargés', { n: r.errors.length }) : ''}.`;
    return h(
      'div',
      { class: 'catalog-report' },
      h('p', { class: r.errors.length ? 'err' : 'muted' }, head),
      r.errors.length ? h('ul', { class: 'msg-list err' }, r.errors.slice(0, 30).map((x) => h('li', {}, x)), r.errors.length > 30 ? h('li', {}, t('… et {n} autre(s).', { n: r.errors.length - 30 })) : null) : null,
      r.warnings.length ? h('ul', { class: 'msg-list warn' }, r.warnings.slice(0, 30).map((x) => h('li', {}, x))) : null,
    );
  };

  const preview = (e) => {
    const m = app.state.model;
    const target = st.target.trim() || e.repere;
    const exists = m.materials.some((x) => x.id === target);
    const fits = !code || e.codes.includes(code);
    const label = (c) => CODE_LABELS[c] ?? c;
    const extra = ['Rp1', 'Rm'].filter((k) => e.table.some((r) => r[k] != null));
    return h(
      'div',
      { class: 'catalog-preview' },
      h('h4', {}, `${e.repere} — ${e.designation}`),
      h('p', { class: 'muted' }, `${t(FAMILIES[e.famille])} · ${t('source : {s}', { s: sourceText(e) })} · ${t('S valable pour : {codes}', { codes: e.codes.map(label).join(', ') })} · ρ = ${e.density} kg/m³, ν = ${fmtT(e.nu)}${e.A != null ? `, A = ${fmtT(e.A)} %` : ''}`),
      e.note ? h('p', { class: 'muted' }, e.note) : null,
      h(
        'table',
        { class: 'grid' },
        h('thead', {}, h('tr', {}, ['T (°C)', 'E (MPa)', t('α moy. (10⁻⁶/°C)'), 'S (MPa)', 'Sy (MPa)', ...extra.map((k) => ({ Rp1: decimals('Rp1,0 (MPa)'), Rm: 'Rm (MPa)' })[k])].map((x) => h('th', {}, x)))),
        h('tbody', {}, e.table.map((r) => h('tr', {}, [r.T, r.E, r.alpha, r.S, r.Sy, ...extra.map((k) => r[k])].map((v) => h('td', { class: 'num' }, fmtT(v ?? '—')))))),
      ),
      e.table.every((r) => r.S == null) ? h('p', { class: 'muted' }, t('S non donnée : elle sera calculée par la règle du code, à partir de R_p0,2 ou R_p1,0 et de R_m.')) : null,
      fits ? null : h('p', { class: 'warn-text' }, t('Valeurs établies pour {codes}, pas pour le code du projet ({code}) : elles seront rangées dans la fiche {codes} du matériau, et S restera à saisir ou à calculer pour le code du projet.', { codes: e.codes.map(label).join(', '), code: codes.get(code)?.short ?? code })),
      e.table.some((r) => r.Sy == null) && code === 'rccm-c' ? h('p', { class: 'warn-text' }, t('Sy non donnée à toutes les températures : l’éq. (11) de la situation d’essai du RCC-M en a besoin à la température de référence.')) : null,
      h(
        'div',
        { class: 'toolbar' },
        h('label', { class: 'muted' }, t('Repère dans le projet ')),
        h('input', { type: 'text', value: target, oninput: (ev) => ((st.target = ev.target.value), (btn.textContent = btnText())) }),
        (btn = h('button', { class: 'primary', onclick: () => add(e) }, btnText())),
      ),
      exists ? h('p', { class: 'muted' }, t('Ce repère existe déjà dans le projet : sa fiche {codes} sera remplacée, et les tubes qui l’utilisent prendront les nouvelles valeurs. Ses fiches d’autres codes sont gardées.', { codes: e.codes.map(label).join(', ') })) : null,
    );
  };
  let btn = null;
  const btnText = () => {
    const e = st.cat.entries.find((x) => x.key === st.sel);
    const target = st.target.trim() || e?.repere;
    return app.state.model.materials.some((x) => x.id === target) ? t('Remplacer {id} dans le projet', { id: target }) : t('Ajouter au projet');
  };
  const add = (e) => {
    const id = st.target.trim() || e.repere;
    app.update((mm) => {
      addCatalogMaterial(mm, e, id);
      app.state.matSel = id;
    });
    app.toast(t('Matériau {id} ajouté au projet (source : {src}).', { id, src: sourceText(e) }));
    render();
  };

  const render = () => {
    const all = st.cat.entries;
    const list = visible();
    if (st.sel && !list.some((e) => e.key === st.sel)) st.sel = null;
    const sel = list.find((e) => e.key === st.sel) ?? null;
    const sources = [...new Set(all.map((e) => e.source))].sort((a, b) => a.localeCompare(b, 'fr'));
    const fams = Object.keys(FAMILIES).filter((f) => all.some((e) => e.famille === f));
    const opt = (v, label, cur) => h('option', { value: v, selected: v === cur }, label);
    body.replaceChildren(
      h(
        'p',
        { class: 'help', dataset: { keep: '' } },
        t('Catalogue privé : vos fichiers CSV sont lus sur ce poste et gardés dans ce navigateur seulement, jamais envoyés ni publiés. '),
        h('a', { href: GUIDE, target: '_blank', rel: 'noopener' }, t('Mode d’emploi du fichier')),
        t(' (lisible par une IA locale pour le remplir à partir d’un code ou d’une norme) · '),
        h('a', { href: TEMPLATE, download: 'modele-catalogue.csv' }, t('modèle CSV')),
        '.',
      ),
      h(
        'div',
        { class: 'toolbar' },
        input,
        h('button', { class: 'primary', onclick: () => input.click() }, t('Charger des fichiers…')),
        all.length ? h('button', { class: 'small', onclick: () => download('catalogue-materiaux.csv', catalogToCsv(all), 'text/csv;charset=utf-8') }, t('Exporter le catalogue')) : null,
        all.length
          ? h('button', {
              class: 'small danger',
              onclick: () => {
                if (!confirm(t('Retirer tout le catalogue de ce navigateur ? Vos fichiers ne sont pas touchés.'))) return;
                st.cat = { entries: [], files: [] };
                storeCatalog(st.cat);
                st.report = null;
                render();
              },
            }, t('Vider'))
          : null,
      ),
      h('p', { class: 'muted' }, all.length ? t('{n} matériau(x) dans ce navigateur — fichiers : {files}.', { n: all.length, files: st.cat.files.map((f) => `${f.name} (${f.count}, ${f.date})`).join(' ; ') }) : t('Catalogue vide : chargez un ou plusieurs fichiers CSV.')),
      reportView(),
      all.length
        ? h(
            'div',
            { class: 'toolbar' },
            h('select', { title: t('Famille'), onchange: (e) => ((st.famille = e.target.value), render()) }, opt('', t('Toutes familles'), st.famille), fams.map((f) => opt(f, t(FAMILIES[f]), st.famille))),
            h('select', { title: t('Source des valeurs'), onchange: (e) => ((st.source = e.target.value), render()) }, opt('', t('Toutes sources'), st.source), sources.map((s) => opt(s, s, st.source))),
            h(
              'select',
              { title: t('Code pour lequel la colonne S est valable'), onchange: (e) => ((st.code = e.target.value), render()) },
              code ? opt('project', t('Valables pour le code du projet ({code})', { code: CODE_LABELS[code] ?? code }), st.code) : null,
              opt('', t('Tous codes'), st.code),
              Object.entries(CODE_LABELS).filter(([k]) => k !== code).map(([k, l]) => opt(k, t('Valables pour {code}', { code: l }), st.code)),
            ),
            h('input', { type: 'search', placeholder: t('Rechercher (316L, P265GH…)'), value: st.q, oninput: (e) => ((st.q = e.target.value), renderList()) }),
          )
        : null,
      (listBox = h('div', { class: 'catalog-list' })),
      sel ? preview(sel) : null,
    );
    renderList();
  };
  let listBox = null;
  const renderList = () => {
    if (!listBox) return;
    const list = visible();
    if (!st.cat.entries.length) return listBox.replaceChildren();
    if (!list.length) return listBox.replaceChildren(h('p', { class: 'muted' }, t('Aucun matériau ne correspond aux filtres.')));
    listBox.replaceChildren(
      h(
        'table',
        { class: 'grid' },
        h('thead', {}, h('tr', {}, [t('Repère'), t('Désignation'), t('Famille'), t('Source'), 'T (°C)', t('S valable pour')].map((x) => h('th', { class: 'nowrap' }, x)))),
        h(
          'tbody',
          {},
          list.map((e) =>
            h(
              'tr',
              { class: e.key === st.sel ? 'sel' : '', style: { cursor: 'pointer' }, onclick: () => ((st.sel = e.key), (st.target = ''), render()) },
              h('td', { class: 'nowrap' }, e.repere),
              h('td', {}, e.designation),
              h('td', {}, t(FAMILIES[e.famille])),
              h('td', {}, sourceText(e)),
              h('td', { class: 'num nowrap' }, t('{a} à {b}', { a: fmtT(e.table[0].T), b: fmtT(e.table[e.table.length - 1].T) })),
              h('td', {}, e.codes.map((c) => CODE_LABELS[c] ?? c).join(', ')),
            ),
          ),
        ),
      ),
    );
  };
  render();
  showModal(t('Catalogue de matériaux'), body, { label: t('Catalogue de matériaux'), wide: true });
}
