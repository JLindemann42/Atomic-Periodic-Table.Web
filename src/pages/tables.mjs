// The Tables pages, ported from the Windows app (AppRoutes' Tables group).
//
// Data: data/tables/*.json, imported from the Windows app's Atomic.Core/Models by scripts/import-tables.mjs, and
// the element data (isotopes, ionization energies, nuclides, emission spectra).
//
// PRO: the tables the Windows app gates with SettingsStore.HasAnyPro (Poisson's ratio, nuclide table, constants,
// geology, emission spectrums, alloys) get a public page with an introduction and the "Requires PRO-Version" panel.
// Their content is built into /assets/pro/tables/{id}.html, which account.js loads for users whose plan includes
// PRO (Web PRO, Web PRO+ or PRO+ Ultimate), like the PRO values on element pages.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { html, raw, esc, value, text } from '../format.mjs';
import { icon } from '../icons.mjs';
import { present } from '../data.mjs';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'tables');
const load = (name) => JSON.parse(readFileSync(join(dataDir, `${name}.json`), 'utf8'));

const titleCase = (s) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻' };
const SUB = (d) => String.fromCharCode(0x2080 + Number(d));
/** "SO4^2-" → "SO₄²⁻", as the Windows SolubilityData.Label does. */
function ion(s) {
  const [formula, charge = ''] = String(s).split('^');
  return formula.replace(/\d/g, SUB) + [...charge].map((c) => SUP[c] ?? c).join('');
}

function filterBox(id, placeholder) {
  return html`<div class="filter-bar"><label for="${id}-filter">Filter</label>
    <input id="${id}-filter" class="text-input" type="search" placeholder="${placeholder}" autocomplete="off" data-filter-for="${id}"></div>`;
}

// ---------- Free tables ----------

function isotopes(site, elements) {
  const withIso = elements.filter((el) => el.isotopes.length);
  const total = withIso.reduce((n, el) => n + el.isotopes.length, 0);
  return html`
    <p class="table-intro">${total} isotopes of ${withIso.length} elements: atomic number (Z), neutron number (N), half-life and decay mode.</p>
    ${filterBox('isotope-list', 'Element, symbol or isotope')}
    <div class="iso-groups" id="isotope-list">${withIso.map(
      (el) => html`<details class="card iso-group" data-search="${`${el.number} ${el.symbol} ${el.name} ${el.isotopes.map((i) => i.name).join(' ')}`.toLowerCase()}">
        <summary><span class="chip cat-${el.category.key}">${el.symbol}</span> <strong>${el.name}</strong> <span class="muted">${el.isotopes.length} isotopes</span></summary>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th scope="col">Isotope</th><th scope="col">Z</th><th scope="col">N</th><th scope="col">Half-life</th><th scope="col">Decay</th></tr></thead>
          <tbody>${el.isotopes.map((i) => html`<tr><th scope="row">${i.name}</th><td>${i.z}</td><td>${i.n}</td><td>${value(i.halfLife)}</td><td>${value(i.decay)}</td></tr>`)}</tbody>
        </table></div>
        <p><a href="${site.href(`elements/${el.slug}/`)}">${el.name} element page →</a></p>
      </details>`,
    )}</div>`;
}

const SWATCH = { yellow: '#f5d90a', green: '#30a46c', blue: '#0090ff', red: '#e5484d', orange: '#f76b15', purple: '#8e4ec6', colorless: 'transparent', pink: '#e93d82' };
const swatch = (c) => html`<span class="swatch-lg${c === 'colorless' ? ' swatch-clear' : ''}" style="${`background:${SWATCH[c] || c}`}"></span>`;

function phIndicators() {
  const rows = load('indicators');
  return html`
    <p class="table-intro">The colour of common pH indicators in acidic, transition and basic solutions.</p>
    <div class="table-wrap card"><table class="data-table ph-table">
      <thead><tr><th scope="col">Indicator</th><th scope="col">Acidic</th><th scope="col">Transition</th><th scope="col">Basic</th></tr></thead>
      <tbody>${rows.map(
        (r) => html`<tr><th scope="row">${titleCase(r.name)}</th>
          <td>${swatch(r.acidColor)} pH &lt; ${r.acid} <span class="muted">${r.acidColor}</span></td>
          <td>${swatch(r.neutralColor)} pH ${r.neutral} <span class="muted">${r.neutralColor}</span></td>
          <td>${swatch(r.alkaliColor)} pH &gt; ${r.alkali} <span class="muted">${r.alkaliColor}</span></td></tr>`,
      )}</tbody>
    </table></div>`;
}

function electrochemical(site, elements) {
  const rows = load('series');
  const bySlug = Object.fromEntries(elements.map((el) => [el.slug, el]));
  const max = Math.max(...rows.map((r) => Math.abs(r.voltage)));
  return html`
    <p class="table-intro">Standard electrode potentials (E°, in volts, at 25 °C), most negative first. The more negative the
    potential, the more readily the metal gives up electrons.</p>
    <div class="table-wrap card"><table class="data-table series-table">
      <thead><tr><th scope="col">Element</th><th scope="col">Ion</th><th scope="col">E° (V)</th><th scope="col" class="bar-col"><span class="visually-hidden">Potential</span></th></tr></thead>
      <tbody>${rows.map((r) => {
        const el = bySlug[r.elementKey];
        const pct = (Math.abs(r.voltage) / max) * 50;
        const bar = r.voltage < 0 ? `right:50%;width:${pct}%` : `left:50%;width:${pct}%`;
        return html`<tr><th scope="row">${el ? html`<a href="${site.href(`elements/${el.slug}/`)}">${el.name}</a>` : r.elementKey}</th>
          <td>${r.symbol}${ion('^' + r.charge)}</td><td class="num">${r.voltage.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}</td>
          <td class="bar-col"><span class="pot-bar"><span class="${r.voltage < 0 ? 'neg' : 'pos'}" style="${bar}"></span></span></td></tr>`;
      })}</tbody>
    </table></div>`;
}

function equations(site) {
  const rows = load('equations').map((r) => ({ ...r, category: r.category.trim() }));
  const cats = [...new Set(rows.map((r) => r.category))];
  return html`
    <p class="table-intro">${rows.length} physics and chemistry equations with the meaning of each symbol.</p>
    ${filterBox('equation-list', 'Equation or category')}
    <div id="equation-list">${cats.map(
      (c) => html`<section class="eq-category" aria-label="${c}"><h2>${c}</h2>
        <div class="eq-grid">${rows
          .filter((r) => r.category === c)
          .map(
            (r) => html`<article class="card eq-card" data-search="${`${r.title} ${r.category}`.toLowerCase()}">
              <h3>${r.title}</h3>
              <img class="eq-img" src="${site.href(`assets/equations/${r.image}.png`)}" alt="${`${r.title} equation`}" loading="lazy" decoding="async" onerror="this.hidden=true">
              <ul class="eq-vars" role="list">${r.description.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => html`<li>${l}</li>`)}</ul>
            </article>`,
          )}</div></section>`,
    )}</div>`;
}

function ionization(site, elements) {
  const rows = elements.filter((el) => el.ionizationEnergies.length);
  return html`
    <p class="table-intro">The energy needed to remove each successive electron, in electronvolts. Open an element for all of its ionization energies.</p>
    ${filterBox('ion-list', 'Element or symbol')}
    <div class="table-wrap card"><table class="data-table" id="ion-list">
      <thead><tr><th scope="col">#</th><th scope="col">Element</th><th scope="col">1st</th><th scope="col">2nd</th><th scope="col">3rd</th><th scope="col">All</th></tr></thead>
      <tbody>${rows.map(
        (el) => html`<tr data-search="${`${el.number} ${el.symbol} ${el.name}`.toLowerCase()}"><td>${el.number}</td>
          <th scope="row"><a href="${site.href(`elements/${el.slug}/`)}">${el.name}</a></th>
          ${[0, 1, 2].map((k) => html`<td class="num">${value(el.ionizationEnergies[k])}</td>`)}
          <td><details class="ion-all"><summary>${el.ionizationEnergies.length}</summary><ol>${el.ionizationEnergies.map((v) => html`<li>${value(v)}</li>`)}</ol></details></td></tr>`,
      )}</tbody>
    </table></div>`;
}

function solubility() {
  const { anions, columns } = load('solubility');
  const word = { S: 'Soluble', Ss: 'Slightly soluble', I: 'Insoluble' };
  return html`
    <p class="table-intro">Solubility of common ionic compounds in water at room temperature.</p>
    <ul class="legend sol-legend" role="list">
      <li><span class="sol sol-S">S</span> Soluble</li><li><span class="sol sol-Ss">Ss</span> Slightly soluble</li>
      <li><span class="sol sol-I">I</span> Insoluble</li><li><span class="sol sol-none">—</span> Does not exist or reacts with water</li>
    </ul>
    <div class="table-wrap card"><table class="data-table sol-table">
      <thead><tr><th scope="col"><span class="visually-hidden">Anion</span></th>${columns.map((c) => html`<th scope="col">${ion(c.cation)}</th>`)}</tr></thead>
      <tbody>${anions.map(
        (a, k) => html`<tr><th scope="row">${ion(a)}</th>${columns.map((c) => {
          const v = c.values[k];
          return word[v]
            ? html`<td><span class="sol sol-${v}" title="${`${ion(c.cation)} + ${ion(a)}: ${word[v]}`}">${v}</span></td>`
            : html`<td><span class="sol sol-none" title="${`${ion(c.cation)} + ${ion(a)}: does not exist`}">—</span></td>`;
        })}</tr>`,
      )}</tbody>
    </table></div>`;
}

// ---------- PRO tables (content goes into /assets/pro/tables/{id}.html) ----------

function poisson() {
  const rows = load('poisson');
  const groups = [['rock', 'Rocks'], ['soil', 'Soils'], ['mineral', 'Minerals']];
  return html`${groups.map(
    ([type, label]) => html`<section class="card pro-table-section"><h2>${label}</h2>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th scope="col">Name</th><th scope="col">Symbol</th><th scope="col">Poisson's ratio</th><th scope="col" class="bar-col"><span class="visually-hidden">Range</span></th></tr></thead>
        <tbody>${rows
          .filter((r) => r.type === type)
          .map(
            (r) => html`<tr><th scope="row">${r.name}</th><td>${r.symbol}</td><td class="num">${r.start === r.end ? r.start : `${r.start} – ${r.end}`}</td>
              <td class="bar-col"><span class="range-bar"><span style="${`left:${r.start * 200}%;width:${Math.max(1, (r.end - r.start) * 200)}%`}"></span></span></td></tr>`,
          )}</tbody>
      </table></div></section>`,
  )}<p class="muted small">The bar spans Poisson's ratio from 0 to 0.5.</p>`;
}

const DECAY = [
  ['b-', 'β⁻', '#cd5c5c', /^(B-|2B-)$/],
  ['b+', 'β⁺', '#90ee90', /^B\+$/],
  ['ec', 'Electron capture', '#20b2aa', /^(EC|2EC|ε|e-? ?capture)$/i],
  ['alpha', 'α', '#ffd700', /^(α|alpha|a)$/i],
  ['p', 'Proton emission', '#add8e6', /^\d?p$/],
  ['n', 'Neutron emission', '#daa520', /^\d?n$/],
  ['sf', 'Spontaneous fission', '#ffb6c1', /^SF$/],
  ['stable', 'Stable', '#d3d3d3', /stable/i],
];
const decayOf = (d) => DECAY.find(([, , , re]) => re.test(String(d || '').trim())) || ['other', 'Other / unknown', '#778899'];

function nuclide(site, elements) {
  const cells = [];
  let maxN = 0;
  for (const el of elements) {
    for (const i of el.isotopes) {
      const z = Number(i.z);
      const n = Number(i.n);
      if (!Number.isFinite(z) || !Number.isFinite(n)) continue;
      maxN = Math.max(maxN, n);
      cells.push({ z, n, i, el, d: decayOf(i.decay) });
    }
  }
  const s = 6; // cell size in SVG units
  const w = (maxN + 1) * s;
  const h = 119 * s;
  return html`
    <ul class="legend nuc-legend" role="list">${DECAY.concat([['other', 'Other / unknown', '#778899']]).map(
      ([, label, color]) => html`<li><span class="swatch" style="${`background:${color};border-color:${color}`}"></span>${label}</li>`,
    )}</ul>
    <div class="card nuc-wrap">
      <svg class="nuclide-chart" viewBox="${`0 0 ${w} ${h}`}" role="img" aria-label="${`Chart of ${cells.length} nuclides: proton number against neutron number, coloured by decay mode`}">
        ${raw(
          cells
            .map(({ z, n, i, el, d }) => `<rect x="${n * s}" y="${(118 - z) * s}" width="${s - 0.6}" height="${s - 0.6}" fill="${d[2]}"><title>${esc(i.name)} (${esc(el.name)}) · Z ${z}, N ${n} · ${esc(text(i.halfLife) || '—')} · ${esc(d[1])}</title></rect>`)
            .join(''),
        )}
      </svg>
      <p class="muted small">Horizontal: neutrons (N). Vertical: protons (Z). Hover a square for the isotope, half-life and decay mode.</p>
    </div>`;
}

function constants() {
  const rows = load('constants');
  const groups = [...new Set(rows.map((r) => r.category))];
  return html`${groups.map(
    (g) => html`<section class="card pro-table-section"><h2>${titleCase(g)}</h2>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th scope="col">Constant</th><th scope="col">Symbol</th><th scope="col">Value</th><th scope="col">Unit</th></tr></thead>
        <tbody>${rows
          .filter((r) => r.category === g)
          .map((r) => html`<tr><th scope="row">${r.name}</th><td>${r.info}</td><td class="num wrap">${value(r.value)}</td><td>${r.unit === '-' ? '—' : value(r.unit)}</td></tr>`)}</tbody>
      </table></div></section>`,
  )}`;
}

function geology() {
  const rows = load('geology');
  const fields = [
    ['Type', 'type'], ['Group', 'group'], ['Color', 'color'], ['Streak', 'streak'], ['Crystal system', 'crystal'],
    ['Hardness (Mohs)', 'hardness'], ['Luster', 'luster'], ['Density', 'density'], ['Magnetism', 'magnetism'],
    ['Reaction with hydrochloric acid', 'hydrochloride'],
  ];
  return html`<div class="geo-grid">${rows.map(
    (r) => html`<details class="card geo-card"><summary><strong>${r.name}</strong> <span class="muted">${r.type} · ${r.group}</span></summary>
      <dl class="props">${fields.map(([k, f]) => (present(r[f]) ? html`<div><dt>${k}</dt><dd>${value(r[f])}</dd></div>` : ''))}</dl></details>`,
  )}</div>`;
}

function emission(site, elements) {
  return html`<div class="emi-grid">${elements.map(
    (el) => html`<figure class="card emi-card"><figcaption><a href="${site.href(`elements/${el.slug}/`)}"><strong>${el.symbol}</strong> ${el.name}</a></figcaption>
      <img src="${site.config.emissionSpectrumUrl(el.symbol)}" alt="${`Emission spectrum of ${el.name}`}" loading="lazy" decoding="async" onerror="this.closest('figure').hidden=true"></figure>`,
  )}</div>`;
}

function alloys(site, elements) {
  const bySlug = Object.fromEntries(elements.map((el) => [el.slug, el]));
  return html`<div class="alloy-grid">${load('alloys').map((a) => {
    const base = bySlug[a.base];
    return html`<article class="card alloy-card"><h2>${a.name}</h2>
      <p class="muted">${a.composition}${base ? html` · based on <a href="${site.href(`elements/${base.slug}/`)}">${base.name}</a>` : ''}</p>
      <p>${a.description}</p>
      ${a.wiki ? html`<p class="source"><a href="${a.wiki}" rel="noopener" target="_blank">Wikipedia${raw(icon('external', 'icon icon-inline'))}</a></p>` : ''}</article>`;
  })}</div>`;
}

// ---------- Pages ----------

const TABLES = [
  { id: 'isotopes', title: 'Isotopes', render: isotopes, description: 'Every known isotope of all 118 elements with half-life and decay mode.' },
  { id: 'ph-indicators', title: 'pH-Indicators', render: phIndicators, description: 'Colours of common pH indicators in acidic and basic solutions.' },
  { id: 'electrochemical-series', title: 'Electrochemical Series', render: electrochemical, description: 'Standard electrode potentials of the elements, most negative first.' },
  { id: 'equations', title: 'Equations', render: equations, description: 'Physics and chemistry equations with the meaning of every symbol.' },
  { id: 'ionization-energies', title: 'Ionization Energies', render: ionization, description: 'Successive ionization energies of the elements in electronvolts.' },
  { id: 'solubility', title: 'Solubility', render: solubility, description: 'Solubility table of common ionic compounds in water.' },
  { id: 'poissons-ratio', title: "Poisson's Ratio", render: poisson, pro: true, description: "Poisson's ratio of rocks, soils and minerals." },
  { id: 'nuclide-table', title: 'Nuclide Table', render: nuclide, pro: true, description: 'Chart of the nuclides: every isotope by proton and neutron number, coloured by decay mode.' },
  { id: 'constants', title: 'Constants', render: constants, pro: true, description: 'Mathematical, physical and water constants with values and units.' },
  { id: 'geology', title: 'Geology Table', render: geology, pro: true, description: 'Identification properties of common minerals and rocks: streak, hardness, luster and more.' },
  { id: 'emission-spectrums', title: 'Emission Spectrums', render: emission, pro: true, description: 'Emission spectra of the elements.' },
  { id: 'alloys', title: 'Alloys', render: alloys, pro: true, description: 'Common alloys, what they are made of and what they are used for.' },
];

export const TABLE_PATH = (id) => `tables/${id}/`;

function proGate(site, t) {
  return html`<div class="pro-table" data-pro-table data-pro-table-src="${site.href(`assets/pro/tables/${t.id}.html`)}">
      <section class="card pro-gate" data-pro-gate>
        <div class="pro-gate-icon" aria-hidden="true">${raw(icon('lock'))}</div>
        <h2>Requires PRO-Version</h2>
        <p>${t.description} This table is part of Web PRO, Web PRO+ and PRO+ Ultimate.</p>
        <p class="pro-gate-actions">
          <a class="btn btn-accent" href="${site.href('pro/')}">Get PRO Version</a>
          <a class="btn" href="${site.href('account/')}" data-pro-gate-signin>Sign in</a>
        </p>
      </section>
      <div class="pro-table-content" data-pro-table-content hidden></div>
    </div>`;
}

/** Page objects for every table. PRO tables carry their content as an extra file, written by the build. */
export function tablePages(site, elements) {
  return TABLES.map((t) => {
    const content = t.render(site, elements);
    const path = TABLE_PATH(t.id);
    const page = {
      path,
      title: t.title,
      heading: t.title,
      description: t.description,
      navKey: path,
      bodyClass: `page-table-${t.id}`,
      breadcrumbs: [
        { label: 'Periodic Table', path: '' },
        { label: t.title, path },
      ],
      body: t.pro ? proGate(site, t) : content,
    };
    if (t.pro) page.files = { [`assets/pro/tables/${t.id}.html`]: content.toString() };
    return page;
  });
}

export const PRO_TABLE_IDS = TABLES.filter((t) => t.pro).map((t) => t.id);
