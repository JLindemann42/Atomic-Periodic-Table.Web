// The main page: PeriodicTablePage.xaml.
import { html, raw, esc, tileValue } from '../format.mjs';
import { icon } from '../icons.mjs';
import { categories } from '../data.mjs';
import { _t } from '../i18n.mjs';

// Display modes, as in the Windows app's "Display Modes" flyout. `attr` is the tile's data attribute
// the client script reads; temperatures pick the unit from Settings.
export const displayModes = [
  { id: 'name', label: _t('Element Name (Default)') },
  { id: 'group', label: _t('Element Groups') },
  { id: 'mass', label: _t('Atomic Weight') },
  { id: 'boil', label: _t('Boiling Point') },
  { id: 'melt', label: _t('Melting Point') },
  { id: 'en', label: _t('Electronegativity') },
  { id: 'phase', label: _t('Phase (STP)') },
  { id: 'year', label: _t('Year Discovered') },
];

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
        ${displayModes.map((m) => html`<button type="button" role="menuitemradio" aria-checked="${m.id === 'name'}" data-mode="${m.id}">${t(m.label)}</button>`)}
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
    </div>
  </div>
  <ul class="legend" role="list" aria-label="${t('Element groups')}">
    ${categories.map((c) => html`<li class="cat-${c.key}"><span class="swatch"></span>${t(c.label)}</li>`)}
  </ul>
  <section class="intro">
    <h2>${t('About this periodic table')}</h2>
    <p><span>${t(site.config.description)}</span> <span>${t('Select any element to open its page, or use Display Modes to compare atomic weight, boiling and melting points, electronegativity, phase and year of discovery across the whole table.')}</span>
    <a href="${site.href('elements/')}">${t('Browse all 118 elements as a list.')}</a></p>
  </section>`;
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
  };
  const attrs = Object.entries(d)
    .map(([k, v]) => `data-${k}="${esc(v)}"`)
    .join(' ');
  return `<a class="tile cat-${el.category.key}" href="${site.href(`elements/${el.slug}/`)}" style="--gr:${el.row >= 8 ? el.row + 2 : el.row + 1};--c:${el.col}" data-name="${esc(el.name)}" ${attrs}>
<span class="tile-num">${el.number}</span><span class="tile-sym">${esc(el.symbol)}</span><span class="tile-name">${esc(el.name)}</span></a>`;
}
