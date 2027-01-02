// The main page: PeriodicTablePage.xaml.
import { html, raw, esc, text, tileValue } from '../format.mjs';
import { icon } from '../icons.mjs';
import { categories, present } from '../data.mjs';
import { FAVORITE_PROPERTIES } from '../favorites.mjs';
import { _t } from '../i18n.mjs';

// Display modes, in the order of the Android app's menu (hover_menu.xml) and the Windows app's (TableDisplayModes.cs).
// `id` is the tile's data attribute the client script reads (tile() below); temperatures pick the unit from Settings.
// The values of the `pro` modes are not in the page: app.js loads them from assets/pro/table.json (tableProJson).
export const displayModes = [
  { id: 'name', label: _t('Element Name (Default)') },
  { id: 'group', label: _t('Element Groups') },
  { id: 'en', label: _t('Electronegativity') },
  { id: 'mass', label: _t('Atomic Weight') },
  { id: 'boil', label: _t('Boiling Point') },
  { id: 'melt', label: _t('Melting Point') },
  { id: 'phase', label: _t('Phase (STP)') },
  { id: 'year', label: _t('Year Discovered') },
  { id: 'fusion', label: _t('Fusion Heat') },
  { id: 'heatcap', label: _t('Specific Heat Capacity') },
  { id: 'vapor', label: _t('Vaporization Heat') },
  { id: 'electrical', label: _t('Electrical Type') },
  { id: 'poisson', label: _t("Poisson's Ratio"), pro: 'poisson_ratio' },
  { id: 'young', label: _t("Young's Modulus"), pro: 'young_modulus' },
  { id: 'bulk', label: _t('Bulk Modulus'), pro: 'bulk_modulus' },
  { id: 'shear', label: _t('Shear Modulus'), pro: 'shear_modulus' },
  { id: 'supercond', label: _t('Superconducting Point') },
  { id: 'magnetic', label: _t('Magnetic Type') },
  { id: 'resistivity', label: _t('Electrical Resistivity') },
  { id: 'cas', label: _t('CAS Number') },
  { id: 'ec', label: _t('EC Number') },
];

/** A value with its unit on one line, as a tile shows it. */
const tileText = (v) => text(v).replace(/\s+/g, ' ') || '—';

/**
 * The PRO modes' values, { mode: { atomic number: value } }, without the elements that have none; and the favorite
 * bar's PRO properties in the same form, under their keys, for the overview card.
 */
export function tableProJson(elements) {
  const fields = [
    ...displayModes.filter((m) => m.pro).map((m) => [m.id, m.pro]),
    ...FAVORITE_PROPERTIES.filter((p) => p.pro).map((p) => [p.key, p.proId]),
  ];
  return Object.fromEntries(fields.map(([id, field]) => [
    id,
    Object.fromEntries(elements.filter((el) => present(el.pro[field])).map((el) => [el.number, tileText(el.pro[field])])),
  ]));
}

/** What the overview card can show, { favorite bar key: { atomic number: value } }. Loaded by app.js on a desktop only. */
export function tableCardJson(elements) {
  return Object.fromEntries(FAVORITE_PROPERTIES.filter((p) => !p.pro).map((p) => [
    p.key,
    Object.fromEntries(elements.filter((el) => present(el.raw[p.field]))
      .map((el) => [el.number, tileText(el.raw[p.field]) + (p.key === 'SuperconductingPoint' ? ' K' : '')])),
  ]));
}

// The overview card in the gap above the transition metals, as on the Mac: the element under the pointer, and nothing
// when there is none. app.js fills it in, and styles.css shows it on a desktop only. It repeats what the element's page
// says, so screen readers are not given it.
const spotlight = `<div class="spotlight" data-spotlight aria-hidden="true">
        <span class="spot-tile"><span class="spot-num"></span><span class="spot-sym"></span></span>
        <span class="spot-text"><span class="spot-name"></span><span class="spot-group"></span><span class="spot-facts"></span></span>
      </div>`;

export function tableBody(site, elements) {
  const t = site.t;
  const tiles = elements.map((el) => tile(site, el)).join('');
  const groupAxis = Array.from({ length: 18 }, (_, i) => `<span class="axis axis-group" style="--c:${i + 1}">${i + 1}</span>`).join('');
  const periodAxis = Array.from({ length: 7 }, (_, i) => `<span class="axis axis-period" style="--r:${i + 1}">${i + 1}</span>`).join('');

  return html`
  <div class="toolbar">
    <div class="dropdown">
      <button class="btn" type="button" data-action="toggle-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="display-modes">
        <span data-mode-label>${t('Display Modes')}</span>${raw(icon('chevron', 'icon chevron'))}
      </button>
      <div class="menu" id="display-modes" role="menu" hidden>
        ${displayModes.map((m) => html`<button type="button" role="menuitemradio" aria-checked="${m.id === 'name'}" data-mode="${m.id}"${raw(m.pro ? ' data-pro' : '')}><span>${t(m.label)}</span>${m.pro ? html`<span class="tier-badge tier-pro">PRO</span>` : ''}</button>`)}
      </div>
    </div>
    <button class="btn" type="button" data-action="random-element">${raw(icon('shuffle'))}<span>${t('Random Element')}</span></button>
  </div>
  <div class="table-scroller">
    <div class="ptable" data-mode="name" aria-label="${t('Periodic table of the elements')}">
      ${raw(groupAxis)}${raw(periodAxis)}
      <div class="tile tile-series" style="--r:6;--c:3" aria-hidden="true"><span class="tile-sym">57-71</span><span class="tile-name">${t('Lanthanoids')}</span></div>
      <div class="tile tile-series" style="--r:7;--c:3" aria-hidden="true"><span class="tile-sym">89-103</span><span class="tile-name">${t('Actinoids')}</span></div>
      ${raw(tiles)}
      ${raw(spotlight)}
    </div>
  </div>
  <div class="en-legend" aria-hidden="true"><span>0.79</span><span class="en-bar"></span><span>3.98</span><span class="en-legend-label">${t('Electronegativity')}</span></div>
  <ul class="legend" role="list" aria-label="${t('Element groups')}">
    ${categories.map((c) => html`<li class="cat-${c.key}"><span class="swatch"></span>${t(c.label)}</li>`)}
  </ul>`;
}

function tile(site, el) {
  const e = el.raw;
  const d = {
    group: el.category.label,
    mass: tileValue(e.element_atomicmass),
    'boil-c': tileValue(e.element_boiling_celsius),
    'boil-k': tileValue(e.element_boiling_kelvin),
    'boil-f': tileValue(e.element_boiling_fahrenheit),
    'melt-c': tileValue(e.element_melting_celsius),
    'melt-k': tileValue(e.element_melting_kelvin),
    'melt-f': tileValue(e.element_melting_fahrenheit),
    en: tileValue(e.element_electronegativty),
    phase: tileValue(e.element_phase),
    year: tileValue(e.element_year),
    fusion: tileText(e.element_fusion_heat),
    heatcap: tileText(e.element_specific_heat_capacity),
    vapor: tileText(e.element_vaporization_heat),
    electrical: tileText(e.electrical_type),
    supercond: present(e.superconducting_point) ? `${tileText(e.superconducting_point)} K` : '—',
    magnetic: tileText(e.magnetic_type),
    resistivity: tileText(e.resistivity),
    cas: tileText(e.cas_number),
    ec: tileText(e.eg_number),
  };
  const attrs = Object.entries(d)
    .map(([k, v]) => `data-${k}="${esc(v)}"`)
    .join(' ');
  return `<a class="tile cat-${el.category.key}" href="${site.href(`elements/${el.slug}/`)}" style="--gr:${el.row >= 8 ? el.row + 2 : el.row + 1};--c:${el.col}" data-name="${esc(el.name)}" ${attrs}>
<span class="tile-num">${el.number}</span><span class="tile-sym">${esc(el.symbol)}</span><span class="tile-name">${esc(el.name)}</span></a>`;
}
