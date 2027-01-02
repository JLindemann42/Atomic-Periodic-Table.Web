// The Tables pages, ported from the Windows app (Atomic.App/Tables, IsotopePage, phPage, SolubilityPage) with the same
// structure: a search box (and a Categories dropdown where Windows has one) above a list of card rows - a round
// badge, a title and subtitle, a value and a chevron - and a details page behind each row, as Windows navigates to
// IsotopeDetailsPage, IonizationDetailsPage, FormulasDetailsPage, PoissonDetailsPage, GeologyDetailsPage and
// EmissionDetailsPage. pH-Indicators, Solubility and the Nuclide Table keep their own Windows layouts.
//
// Data: data/tables/*.json (scripts/import-tables.mjs, from the Windows app's Atomic.Core/Models) and the element data.
//
// PRO: the tables Windows gates with SettingsStore.HasAnyPro (Poisson's ratio, nuclide table, constants, geology,
// emission spectrums, alloys), and their details pages, show "Requires PRO-Version" with Get PRO Version. Their
// content is built into /assets/[lang/]pro/tables/... and loaded by account.js for Web PRO, Web PRO+ and PRO+ Ultimate.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { html, raw, esc, value, text } from '../format.mjs';
import { icon } from '../icons.mjs';
import { present } from '../data.mjs';
import { _t } from '../i18n.mjs';
import { formulaText } from '../static/formula.js';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'tables');
const load = (name) => JSON.parse(readFileSync(join(dataDir, `${name}.json`), 'utf8'));

const titleCase = (s) => String(s).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const slugify = (s) =>
  String(s)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
/** Unique slugs for a list, adding -2, -3 to repeats (the Poisson table lists Basalt twice). */
function slugs(items, name) {
  const seen = {};
  return items.map((it) => {
    const base = slugify(name(it)) || 'item';
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] === 1 ? base : `${base}-${seen[base]}`;
  });
}

// ---------- Building blocks, as the Windows ListView rows ----------

function toolbar(site, listId, categories) {
  const t = site.t;
  const menuId = `${listId}-categories`;
  return html`<div class="table-toolbar">
    ${categories
      ? html`<div class="dropdown">
          <button class="btn" type="button" data-action="toggle-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}">
            <span data-category-label>${t('Categories')}</span>${raw(icon('chevron', 'icon chevron'))}</button>
          <div class="menu" id="${menuId}" role="menu" hidden>
            <button type="button" role="menuitemradio" aria-checked="true" data-category-for="${listId}" data-category="">${t('All')}</button>
            ${categories.map(([key, label]) => html`<button type="button" role="menuitemradio" aria-checked="false" data-category-for="${listId}" data-category="${key}">${t(label)}</button>`)}
          </div>
        </div>`
      : ''}
    <label class="visually-hidden" for="${listId}-filter">${t('Search')}</label>
    <input id="${listId}-filter" class="text-input table-search" type="search" placeholder="${t('Search...')}" autocomplete="off" data-filter-for="${listId}">
  </div>`;
}

/** One card row. `href` makes it a link to a details page, with a chevron. */
function row({ href, badge, title, subtitle, right, search, category, image }) {
  const inner = html`${badge != null ? html`<span class="row-badge">${badge}</span>` : ''}
    <span class="row-text"><span class="row-title">${title}</span>${subtitle != null ? html`<span class="row-sub">${subtitle}</span>` : ''}</span>
    ${image || ''}
    ${right != null ? html`<span class="row-right">${right}</span>` : ''}
    ${href ? raw('<span class="row-chevron" aria-hidden="true">›</span>') : ''}`;
  const attrs = { search: String(search ?? title).toLowerCase(), category: category ?? '' };
  return href
    ? html`<a class="list-row" href="${href}" data-search="${attrs.search}" data-category="${attrs.category}">${inner}</a>`
    : html`<div class="list-row" data-search="${attrs.search}" data-category="${attrs.category}">${inner}</div>`;
}

const list = (id, rows) => html`<div class="row-list" id="${id}">${rows}</div>`;
const backLink = (site, path, label) => html`<p class="details-back"><a href="${site.href(path)}">‹ <span>${site.t(label)}</span></a></p>`;

// ---------- Isotopes (IsotopePage → IsotopeDetailsPage) ----------

function isotopes(site, elements) {
  const withIso = elements.filter((el) => el.isotopes.length);
  return html`${toolbar(site, 'isotope-list')}${list(
    'isotope-list',
    withIso.map((el) =>
      row({
        href: site.href(`tables/isotopes/${el.slug}/`),
        badge: el.symbol,
        title: el.name,
        subtitle: String(el.number),
        right: html`<span class="muted small">${site.t('{n} isotopes', { n: el.isotopes.length })}</span>`,
        search: `${el.number} ${el.symbol} ${el.name}`,
      }),
    ),
  )}`;
}

function isotopeDetails(site, el) {
  const t = site.t;
  return html`${backLink(site, 'tables/isotopes/', 'Isotopes')}
    <div class="iso-cards">${el.isotopes.map(
      (i) => html`<article class="card iso-card">
        <h2>${i.name}</h2>
        <p><strong>${t('Half-life')}:</strong> ${value(i.halfLife)}</p>
        <p><strong>${t('Mass')}:</strong> ${value(i.mass)}${present(i.decay) ? html` · <strong>${t('Decay')}:</strong> ${value(i.decay)}` : ''}</p>
        <div class="iso-counts">
          <div><span>${t('Protons')}</span><strong>${i.z}</strong></div>
          <div><span>${t('Neutrons')}</span><strong>${i.n}</strong></div>
          <div><span>${t('Nucleons')}</span><strong>${i.a}</strong></div>
        </div>
      </article>`,
    )}</div>
    <p><a class="btn" href="${site.href(`elements/${el.slug}/`)}">${site.t('{name} element page', { name: el.name })}</a></p>`;
}

// ---------- pH-Indicators (phPage: one card per indicator, gradient bar 0–14 with markers) ----------

const PH_CARDS = [
  {
    title: _t('Bromothymol Blue'),
    desc: _t('Also known as bromothymol sulfone phthalein and BTB'),
    info: _t('Bromothymol Blue, also known as bromothymol sulfone phthalein and BTB is mostly used in applications that require measuring substances that have relatively neutral pH of around 7. Common usage is measuring the presence of carbonic acid in liquid. Typically sold in solid form as the sodium salt of the acid indicator.'),
    stops: [['#ffe600', 0], ['#9eb22c', 0.43], ['#88bd44', 0.5], ['#0177a0', 0.75], ['#0032e7', 1]],
    marks: [[100, 50, _t('Acid'), 'pH 0–6.0'], [300, 240, _t('Neutral'), 'pH 6.0-7.6'], [500, 450, _t('Alkaline'), 'pH 7.6–14']],
  },
  {
    title: _t('Universal Indicator'),
    desc: _t('A solution made of several compounds'),
    info: _t('A universal indicator is usually composed of water, 1-propanol, phenolphthalein, sodium hydroxide, methyl red, bromothymol blue, sodium bisulfite and thymol blue.'),
    stops: [['#ff2100', 0], ['#ffae00', 0.25], ['#00a600', 0.5], ['#2200ff', 0.75], ['#7000a0', 1]],
    marks: [[100, 50, _t('Acid'), 'pH 0–6.0'], [300, 240, _t('Neutral'), 'pH 7.0'], [500, 450, _t('Alkaline'), 'pH 8–14']],
  },
  {
    title: _t('Methyl-orange'),
    info: _t('Methyl Orange is frequently used in titration as it has a clear and distinct color variance at different pH values. Usually used in titration of strong acids in weak bases. Does not have a full spectrum of color change, but a sharp end point.'),
    stops: [['#f63136', 0], ['#ffff31', 0.35], ['#ffff31', 1]],
    marks: [[40, 0, _t('Acid'), 'pH 0–3.1'], [145, 110, _t('Neutral'), 'pH 3.1-4.4'], [400, 335, _t('Alkaline'), 'pH 4.4–14']],
  },
  {
    title: _t('Congo Red'),
    info: _t("Congo Red is an organic compound and is an azo dye. Furthermore it's a water-soluble, resulting in a red colloidal solution and its solubility is greater in organic solvents."),
    stops: [['#002ac1', 0], ['#672fda', 0.2], ['#ff0000', 0.4], ['#ff0000', 1]],
    marks: [[40, 0, _t('Acid'), 'pH 0–3.0'], [150, 110, _t('Neutral'), 'pH 3.0-5.0'], [425, 350, _t('Alkaline'), 'pH 5.0–14']],
  },
  {
    title: _t('Phenolphthalein'),
    info: _t('Phenolphthalein is colorless in acidic and neutral solutions and turns pink in basic ones. It is often used in titrations of acids with strong bases, since the change from colorless to pink is easy to see. In very strong bases the color slowly fades again.'),
    stops: [['#cfcfcf', 0], ['#cfcfcf', 0.59], ['#f6528a', 0.71], ['#f6528a', 1]],
    marks: [[178, 120, _t('Acid'), 'pH 0–8.3'], [392, 290, _t('Neutral'), 'pH 8.3-10'], [514, 460, _t('Alkaline'), 'pH 10–14']],
  },
];

function phIndicators(site) {
  const t = site.t;
  return html`<div class="ph-cards">${PH_CARDS.map((c, k) => {
    const gradient = `linear-gradient(90deg, ${c.stops.map(([col, o]) => `${col} ${o * 100}%`).join(', ')})`;
    return html`<section class="card ph-card" aria-labelledby="ph-${k}">
      <div class="ph-head">
        <div><h2 id="ph-${k}">${t(c.title)}</h2>${c.desc ? html`<p class="ph-desc">${t(c.desc)}</p>` : ''}</div>
        <details class="ph-info"><summary class="btn">${t('Detailed information')}</summary><div class="ph-tip"><strong>${t('Details')}:</strong> ${t(c.info)}</div></details>
      </div>
      <div class="ph-scale">
        <div class="ph-bar" style="${`background:${gradient}`}"></div>
        <div class="ph-numbers">${[0, 2, 4, 6, 8, 10, 12, 14].map((n) => html`<span style="${`left:${(n / 14) * 100}%`}">${n}</span>`)}</div>
        <div class="ph-marks">${c.marks.map(([x, lx, label, range], k) => html`<span class="ph-line" style="${`left:${(x / 600) * 100}%`}"></span><span class="ph-label${k === 1 && lx - c.marks[0][1] < 120 ? ' ph-label-low' : ''}" style="${`left:${(lx / 600) * 100}%`}"><strong>${t(label)}</strong> (${range})</span>`)}</div>
      </div>
    </section>`;
  })}</div>`;
}

// ---------- Electrochemical series (ElectrochemicalPage) ----------

function electrochemical(site, elements) {
  const bySlug = Object.fromEntries(elements.map((el) => [el.slug, el]));
  return html`${toolbar(site, 'series-list')}${list(
    'series-list',
    load('series').map((r) => {
      const el = bySlug[r.elementKey];
      const name = el ? el.name : titleCase(r.elementKey);
      return row({
        href: el ? site.href(`elements/${el.slug}/`) : null,
        badge: r.symbol,
        title: name,
        subtitle: `${r.voltage} V`,
        right: html`<span class="row-value">${formulaText('^' + r.charge)}</span>`,
        search: `${r.symbol} ${name} ${r.voltage}`,
      });
    }),
  )}`;
}

// ---------- Equations (FormulasPage → FormulasDetailsPage) ----------

function equationData() {
  const rows = load('equations').map((r) => ({ ...r, category: r.category.trim() }));
  const s = slugs(rows, (r) => r.title);
  return rows.map((r, k) => ({ ...r, slug: s[k] }));
}
const EQ_CATEGORIES = [_t('General'), _t('Mechanics'), _t('Thermodynamics'), _t('Wavelengths'), _t('Electricity'), _t('Magnetism and Induction'), _t('Nuclear Physics'), _t('Atomic Physics'), _t('Theory of Relativity')];

function equations(site) {
  const rows = equationData();
  const cats = EQ_CATEGORIES.filter((c) => rows.some((r) => r.category === c)).concat([...new Set(rows.map((r) => r.category))].filter((c) => !EQ_CATEGORIES.includes(c)));
  return html`${toolbar(site, 'equation-list', cats.map((c) => [slugify(c), c]))}${list(
    'equation-list',
    rows.map((r) =>
      row({
        href: site.href(`tables/equations/${r.slug}/`),
        title: html`<span lang="en">${r.title}</span>`,
        subtitle: site.t(r.category),
        image: html`<img class="row-eq" src="${site.asset(`equations/${r.image}.png`)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`,
        right: html`<span class="muted small">${site.t('Details')}</span>`,
        search: `${r.title} ${r.category} ${site.t(r.category)}`,
        category: slugify(r.category),
      }),
    ),
  )}`;
}

function equationDetails(site, r) {
  return html`${backLink(site, 'tables/equations/', 'Equations')}
    <section class="card details-card">
      <h2 lang="en">${r.title}</h2>
      <p class="muted">${site.t(r.category)}</p>
      <img class="details-eq" src="${site.asset(`equations/${r.image}.png`)}" alt="${r.title}" onerror="this.remove()">
      <ul class="details-lines" role="list" lang="en">${r.description.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => html`<li>${l}</li>`)}</ul>
    </section>`;
}

// ---------- Ionization energies (IonizationPage → IonizationDetailsPage) ----------

const ordinal = (n) => `${n}.`;

function ionization(site, elements) {
  return html`${toolbar(site, 'ion-list')}${list(
    'ion-list',
    elements
      .filter((el) => el.ionizationEnergies.length)
      .map((el) =>
        row({
          href: site.href(`tables/ionization-energies/${el.slug}/`),
          badge: el.symbol,
          title: el.name,
          subtitle: String(el.number),
          right: html`<span class="muted small">${text(el.ionizationEnergies[0])}</span>`,
          search: `${el.number} ${el.symbol} ${el.name}`,
        }),
      ),
  )}`;
}

function ionizationDetails(site, el) {
  return html`${backLink(site, 'tables/ionization-energies/', 'Ionization Energies')}
    <section class="card details-card">
      <h2>${site.t('Ionization Energies')}:</h2>
      <ol class="details-list" role="list">${el.ionizationEnergies.map((v, k) => html`<li><span class="muted">${ordinal(k + 1)}</span> ${value(v)}</li>`)}</ol>
    </section>
    <p><a class="btn" href="${site.href(`elements/${el.slug}/`)}">${site.t('{name} element page', { name: el.name })}</a></p>`;
}

// ---------- Solubility (SolubilityPage: 64×48 cells, legend on the right) ----------

function solubility(site) {
  const t = site.t;
  const { anions, columns } = load('solubility');
  const word = { S: t('Soluble'), Ss: t('Slightly soluble'), I: t('Insoluble') };
  const cell = (code) => (word[code] ? html`<td class="sol sol-${code}" title="${word[code]}">${code}</td>` : html`<td class="sol sol-none" title="${t('Decomposed by water')}">—</td>`);
  return html`<div class="sol-layout">
    <div class="sol-scroll"><table class="sol-grid">
      <thead><tr><th class="sol-corner"></th>${columns.map((c) => html`<th class="sol-head">${formulaText(c.cation)}</th>`)}</tr></thead>
      <tbody>${anions.map((a, k) => html`<tr><th class="sol-head">${formulaText(a)}</th>${columns.map((c) => cell(c.values[k]))}</tr>`)}</tbody>
    </table></div>
    <ul class="sol-legend" role="list">
      <li><span class="sol sol-S">S</span>${t('Soluble')}</li>
      <li><span class="sol sol-Ss">Ss</span>${t('Slightly soluble')}</li>
      <li><span class="sol sol-I">I</span>${t('Insoluble')}</li>
      <li><span class="sol sol-none">—</span>${t('Decomposed by water')}</li>
    </ul>
  </div>`;
}

// ---------- PRO: Poisson's ratio (PoissonPage → PoissonDetailsPage) ----------

function poissonData() {
  const rows = load('poisson');
  const s = slugs(rows, (r) => r.name);
  return rows.map((r, k) => ({ ...r, slug: s[k] }));
}
const POISSON_CATS = [['rock', _t('Rock')], ['soil', _t('Soil')], ['mineral', _t('Mineral')]];

function poisson(site) {
  return html`${toolbar(site, 'poisson-list', POISSON_CATS)}${list(
    'poisson-list',
    poissonData().map((r) =>
      row({
        href: site.href(`tables/poissons-ratio/${r.slug}/`),
        badge: r.symbol,
        title: formulaText(r.name),
        subtitle: html`${r.start} - ${r.end} · ${site.t(titleCase(r.type))}`,
        search: `${r.name} ${r.symbol} ${r.type}`,
        category: r.type,
      }),
    ),
  )}`;
}

function poissonDetails(site, r) {
  return html`${backLink(site, 'tables/poissons-ratio/', "Poisson's Ratio")}
    <section class="card details-card">
      <h2>${formulaText(r.name)}</h2>
      <p class="details-big">${site.t("Poisson's Ratio")}: ${r.start} - ${r.end}</p>
      <p class="muted">${site.t(titleCase(r.type))} · ${r.symbol}</p>
      <div class="poisson-scale">
        <div class="poisson-bar"><span style="${`left:${r.start * 200}%;width:${Math.max(1, (r.end - r.start) * 200)}%`}"></span></div>
        <div class="poisson-ticks">${[0.05, 0.15, 0.25, 0.35, 0.45].map((v) => html`<span style="${`left:${v * 200}%`}">${v}</span>`)}</div>
      </div>
    </section>`;
}

// ---------- PRO: Nuclide table (NuclidePage: blocks on a canvas, info panel) ----------

// Colours and symbols as NuclidePage.GetDecayColor / GetChargeSymbol.
const DECAY = [
  ['bm', 'β⁻', _t('Beta decay (β⁻)'), /^(B-|2B-)$/],
  ['bp', 'β⁺', _t('Beta decay (β⁺)'), /^B\+$/],
  ['ec', 'ε', _t('Electron capture'), /^(EC|2EC|ε|e-? ?capture)$/i],
  ['al', 'α', _t('Alpha decay (α)'), /^(α|alpha|a)$/i],
  ['pe', 'p', _t('Proton emission'), /^\d?p$/],
  ['ne', 'n', _t('Neutron emission'), /^\d?n$/],
  ['sf', 'SF', _t('Spontaneous fission'), /^SF$/],
  ['st', '', _t('Stable'), /stable/i],
];
const decayOf = (d) => DECAY.find(([, , , re]) => re.test(String(d || '').trim())) || ['ot', '?', _t('Other / unknown')];

function nuclide(site, elements) {
  const t = site.t;
  const B = 64; // block, as IsotopeBlockWidth/Height
  const G = 4; // spacing
  let maxN = 0;
  const blocks = [];
  for (const el of elements) {
    for (const i of el.isotopes) {
      const z = Number(i.z);
      const n = Number(i.n);
      if (!Number.isFinite(z) || !Number.isFinite(n)) continue;
      maxN = Math.max(maxN, n);
      const d = decayOf(i.decay);
      blocks.push(
        `<i class="nb d-${d[0]}" style="left:${n * (B + G)}px;top:${(z - 1) * (B + G)}px" title="${esc(`${i.name} (${el.name}) · Z ${z}, N ${n} · ${text(i.halfLife) || '—'} · ${t(d[2])}`)}"><b>${esc(i.a)}</b>${esc(el.symbol)}<s>${d[1]}</s></i>`,
      );
    }
  }
  const w = (maxN + 1) * (B + G);
  const h = 118 * (B + G);
  return html`<div class="nuc-toolbar">
      <details class="nuc-info"><summary class="btn">${t('Show info')}</summary>
        <div class="card nuc-legend">
          <strong>${t('Nuclide Table Info')}</strong>
          ${DECAY.concat([['ot', '?', _t('Other / unknown')]]).map(([k, sym, label]) => html`<span><i class="sw d-${k}"></i>${sym ? `${sym}: ` : `${t('Grey')}: `}${t(label)}</span>`)}
          <span class="muted">${t('Horizontal: neutrons (N). Down: protons (Z). Top right: mass number.')}</span>
        </div>
      </details>
    </div>
    <div class="nuc-scroll" tabindex="0" aria-label="${t('Chart of {n} nuclides', { n: blocks.length })}">
      <div class="nuc-canvas" style="${`width:${w}px;height:${h}px`}">${raw(blocks.join(''))}</div>
    </div>`;
}

// ---------- PRO: Constants (ConstantsPage: name + symbol left, value + unit right) ----------

const CONST_CATS = [['physics', _t('Physics')], ['mathematics', _t('Math')], ['water', _t('Water')]];
function constants(site) {
  return html`${toolbar(site, 'constant-list', CONST_CATS)}${list(
    'constant-list',
    load('constants').map((r) =>
      row({
        title: html`<span lang="en">${r.name}</span>`,
        subtitle: html`<span lang="en">${r.info}</span>`,
        right: html`<span class="const-value">${value(r.value)}</span><span class="row-sub">${r.unit === '-' ? '' : value(r.unit)}</span>`,
        search: `${r.name} ${r.info} ${r.category}`,
        category: r.category,
      }),
    ),
  )}`;
}

// ---------- PRO: Geology (GeologyPage → GeologyDetailsPage) ----------

function geologyData() {
  const rows = load('geology');
  const s = slugs(rows, (r) => r.name);
  return rows.map((r, k) => ({ ...r, slug: s[k] }));
}
const GEO_CATS = [['mineral', _t('Mineral')], ['rock', _t('Rocks')], ['soil', _t('Soils')]];

function geology(site) {
  const rows = geologyData();
  // Only the types with entries, and no menu for a single one: every entry is a mineral so far.
  const cats = GEO_CATS.filter(([key]) => rows.some((r) => String(r.type).toLowerCase() === key));
  return html`${toolbar(site, 'geology-list', cats.length > 1 ? cats : null)}${list(
    'geology-list',
    rows.map((r) =>
      row({
        href: site.href(`tables/geology/${r.slug}/`),
        badge: r.name.slice(0, 2),
        title: r.name,
        subtitle: site.t(r.type),
        right: html`<span class="muted small">${site.t('Details')}</span>`,
        search: `${r.name} ${r.type} ${r.group}`,
        category: String(r.type).toLowerCase(),
      }),
    ),
  )}`;
}

function geologyDetails(site, r) {
  const fields = [
    [_t('Type'), 'type'], [_t('Group'), 'group'], [_t('Color'), 'color'], [_t('Streak'), 'streak'], [_t('Crystal Structure'), 'crystal'],
    [_t('Hardness'), 'hardness'], [_t('Luster'), 'luster'], [_t('Density'), 'density'], [_t('Magnetism'), 'magnetism'], [_t('Hydrochloride'), 'hydrochloride'],
  ];
  return html`${backLink(site, 'tables/geology/', 'Geology Table')}
    <section class="card details-card">
      <h2>${r.name}</h2>
      <ul class="details-lines geo-lines" role="list">${fields.filter(([, f]) => present(r[f])).map(([k, f]) => html`<li>- <strong>${site.t(k)}:</strong> <span lang="en">${value(r[f])}</span></li>`)}</ul>
    </section>`;
}

// ---------- PRO: Emission spectrums (EmissionPage → EmissionDetailsPage) ----------

function emission(site, elements) {
  return html`${toolbar(site, 'emission-list')}${list(
    'emission-list',
    elements.map((el) =>
      row({
        href: site.href(`tables/emission-spectrums/${el.slug}/`),
        badge: el.symbol,
        title: el.name,
        image: html`<img class="row-spectrum" src="${site.config.emissionSpectrumUrl(el.symbol)}" alt="" loading="lazy" decoding="async" onerror="this.closest('.list-row').hidden=true">`,
        right: html`<span class="muted small">${site.t('Detail View')}</span>`,
        search: `${el.number} ${el.symbol} ${el.name}`,
      }),
    ),
  )}`;
}

function emissionDetails(site, el) {
  return html`${backLink(site, 'tables/emission-spectrums/', 'Emission Spectrums')}
    <section class="card details-card">
      <h2>${site.t('Emission Spectrum')}: ${el.name}</h2>
      <p>${site.t('Wavelength range')}: 380-720 nm</p>
      <p>${site.t('Wavelength in')}: ${site.t('Vacuum')}</p>
      <img class="details-spectrum" src="${site.config.emissionSpectrumUrl(el.symbol)}" alt="${site.t('Emission spectrum of {name}', { name: el.name })}" onerror="${`this.replaceWith(Object.assign(document.createElement('p'),{textContent:${JSON.stringify(site.t('No emission spectrum available.'))}}))`}">
      <div class="spectrum-axis">${['400', '500', '600', '700'].map((nm) => html`<strong style="${`left:${((Number(nm) - 380) / 340) * 100}%`}">${nm} (nm)</strong>`)}</div>
    </section>
    <p><a class="btn" href="${site.href(`elements/${el.slug}/`)}">${site.t('{name} element page', { name: el.name })}</a></p>`;
}

// ---------- PRO: Alloys (AlloyPage: search, name + composition) ----------

function alloys(site, elements) {
  const bySlug = Object.fromEntries(elements.map((el) => [el.slug, el]));
  return html`${toolbar(site, 'alloy-list')}<div class="row-list" id="alloy-list">${load('alloys').map((a) => {
    const base = bySlug[a.base];
    return html`<details class="list-row alloy-row" data-search="${`${a.name} ${a.composition} ${a.base}`.toLowerCase()}" data-category="">
      <summary><span class="row-badge">${base ? base.symbol : a.name.slice(0, 2)}</span>
        <span class="row-text"><span class="row-title">${a.name}</span><span class="row-sub">${a.composition}</span></span>
        <span class="row-chevron" aria-hidden="true">›</span></summary>
      <div class="alloy-body"><p lang="en">${a.description}</p>
        <p>${base ? html`<a href="${site.href(`elements/${base.slug}/`)}">${base.name}</a> · ` : ''}${a.wiki ? html`<a href="${a.wiki}" rel="noopener" target="_blank">Wikipedia${raw(icon('external', 'icon icon-inline'))}</a>` : ''}</p></div>
    </details>`;
  })}</div>`;
}

// ---------- Pages ----------

const TABLES = [
  { id: 'isotopes', title: _t('Isotopes'), render: isotopes, description: _t('Every known isotope of all 118 elements with half-life, mass and decay mode.') },
  { id: 'ph-indicators', title: _t('pH-Indicators'), render: phIndicators, description: _t('Colour ranges of bromothymol blue, universal indicator, methyl orange and congo red across pH 0–14.') },
  { id: 'electrochemical-series', title: _t('Electrochemical Series'), render: electrochemical, description: _t('Standard electrode potentials of the elements, most negative first.') },
  { id: 'equations', title: _t('Equations'), render: equations, description: _t('Physics and chemistry equations with the meaning of every symbol.') },
  { id: 'ionization-energies', title: _t('Ionization Energies'), render: ionization, description: _t('Successive ionization energies of the elements in electronvolts.') },
  { id: 'solubility', title: _t('Solubility'), render: solubility, description: _t('Solubility table of common ionic compounds in water.') },
  { id: 'poissons-ratio', title: _t("Poisson's Ratio"), render: poisson, pro: true, description: _t("Poisson's ratio of rocks, soils and minerals.") },
  { id: 'nuclide-table', title: _t('Nuclide Table'), render: nuclide, pro: true, description: _t('Chart of the nuclides: every isotope by proton and neutron number, coloured by decay mode.') },
  { id: 'constants', title: _t('Constants'), render: constants, pro: true, description: _t('Mathematical, physical and water constants with values and units.') },
  { id: 'geology', title: _t('Geology Table'), render: geology, pro: true, description: _t('Identification properties of common minerals and rocks: streak, hardness, luster and more.') },
  { id: 'emission-spectrums', title: _t('Emission Spectrums'), render: emission, pro: true, description: _t('Emission spectra of the elements.') },
  { id: 'alloys', title: _t('Alloys'), render: alloys, pro: true, description: _t('Common alloys, what they are made of and what they are used for.') },
];

export const TABLE_PATH = (id) => `tables/${id}/`;

/** The Windows NoProContent panel: "Requires PRO-Version" and Get PRO Version (plus Sign in on the web). */
function proGate(site, src) {
  const t = site.t;
  return html`<div class="pro-table" data-pro-table data-pro-table-src="${site.basePath + src}">
      <section class="pro-gate" data-pro-gate>
        <h2>${t('Requires PRO-Version')}</h2>
        <p class="pro-gate-actions">
          <a class="btn btn-accent" href="${site.href('pro/')}">${t('Get PRO Version')}</a>
          <a class="btn" href="${site.href('account/')}" data-pro-gate-signin>${t('Sign in')}</a>
        </p>
      </section>
      <div class="pro-table-content" data-pro-table-content hidden></div>
    </div>`;
}

function page(site, { path, title, description, parent, pro, content, fragment, noindex, bodyClass }) {
  const t = site.t;
  const crumbs = [{ label: t('Periodic Table'), path: '' }];
  if (parent) crumbs.push({ label: t(parent.title), path: TABLE_PATH(parent.id) });
  crumbs.push({ label: title, path });
  const p = {
    path,
    title: parent ? `${title} – ${t(parent.title)}` : title,
    heading: title,
    description,
    navKey: parent ? TABLE_PATH(parent.id) : path,
    bodyClass,
    breadcrumbs: crumbs,
    noindex,
    body: pro ? proGate(site, fragment) : content,
  };
  if (pro) p.files = { [fragment]: content.toString() };
  return p;
}

/** Page objects for every table and details page. PRO ones carry their content as an extra file for the build. */
export function tablePages(site, elements) {
  const out = [];
  const byId = Object.fromEntries(TABLES.map((tb) => [tb.id, tb]));
  const t = site.t;
  for (const tb of TABLES) {
    out.push(
      page(site, {
        path: TABLE_PATH(tb.id),
        title: site.t(tb.title),
        description: site.t(tb.description),
        pro: tb.pro,
        content: tb.render(site, elements),
        fragment: site.data(`pro/tables/${tb.id}.html`),
        bodyClass: `page-tables page-table-${tb.id}`,
      }),
    );
  }
  const details = (parentId, slug, title, description, content, pro) =>
    out.push(
      page(site, {
        path: `${TABLE_PATH(parentId)}${slug}/`,
        title,
        description,
        parent: byId[parentId],
        pro,
        content,
        fragment: site.data(`pro/tables/${parentId}/${slug}.html`),
        noindex: pro, // a PRO details page has no public content of its own
        bodyClass: `page-tables page-details page-table-${parentId}`,
      }),
    );

  for (const el of elements.filter((e) => e.isotopes.length)) {
    details('isotopes', el.slug, t('{name} Isotopes', { name: el.name }), t('All {n} isotopes of {name} ({symbol}) with half-life, mass, protons, neutrons and nucleons.', { n: el.isotopes.length, name: el.name, symbol: el.symbol }), isotopeDetails(site, el));
  }
  for (const el of elements.filter((e) => e.ionizationEnergies.length)) {
    details('ionization-energies', el.slug, t('{name} Ionization Energies', { name: el.name }), t('All {n} ionization energies of {name} ({symbol}) in electronvolts.', { n: el.ionizationEnergies.length, name: el.name, symbol: el.symbol }), ionizationDetails(site, el));
  }
  for (const r of equationData()) {
    details('equations', r.slug, r.title, t('{name} ({category}) and the meaning of each symbol.', { name: r.title, category: t(r.category) }), equationDetails(site, r));
  }
  for (const r of poissonData()) details('poissons-ratio', r.slug, r.name, t("Poisson's ratio of {name}.", { name: r.name }), poissonDetails(site, r), true);
  for (const r of geologyData()) details('geology', r.slug, r.name, t('Identification properties of {name}.', { name: r.name }), geologyDetails(site, r), true);
  for (const el of elements) details('emission-spectrums', el.slug, el.name, t('Emission spectrum of {name}', { name: el.name }) + '.', emissionDetails(site, el), true);
  return out;
}

export const PRO_TABLE_IDS = TABLES.filter((tb) => tb.pro).map((tb) => tb.id);
