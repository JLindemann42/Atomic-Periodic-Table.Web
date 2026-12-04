// The Search page, as the Android app's search (search_layout.xml + filter_view.xml): a search box, a sort menu
// (Element Number, Electronegativity, Alphabetical) and every element as a row — a badge with the symbol, the name
// and the number (or electronegativity). "No results / Try another search" when nothing matches.
// The rows are in the page, so it works and is indexable without JavaScript; assets/search.js filters and sorts.
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';
import { present } from '../data.mjs';
import { _t } from '../i18n.mjs';

export const SORTS = [
  ['number', _t('Element Number')],
  ['en', _t('Electronegativity')],
  ['alpha', _t('Alphabetical')],
];

const en = (el) => {
  const v = parseFloat(String(el.raw.element_electronegativty ?? '').replace(',', '.'));
  return present(el.raw.element_electronegativty) && Number.isFinite(v) ? v : '';
};

export function searchPage(site, elements) {
  const t = site.t;
  return {
    path: 'search/',
    title: t('Search'),
    heading: t('Search'),
    description: t('Search all 118 elements by name, symbol or atomic number, and sort them by number, electronegativity or name.'),
    bodyClass: 'page-search',
    body: html`<div class="table-toolbar search-toolbar">
        <label class="visually-hidden" for="search-page-input">${t('Search For Elements')}</label>
        <input id="search-page-input" class="text-input table-search search-page-input" type="search" placeholder="${t('Search For Elements')}" autocomplete="off" spellcheck="false" data-search-input>
        <div class="dropdown">
          <button class="btn" type="button" data-action="toggle-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="search-sort">
            ${raw(icon('sort'))}<span data-sort-label>${t('Element Number')}</span>${raw(icon('chevron', 'icon chevron'))}</button>
          <div class="menu" id="search-sort" role="menu" hidden>
            ${SORTS.map(([id, label]) => html`<button type="button" role="menuitemradio" aria-checked="${id === 'number'}" data-sort="${id}">${t(label)}</button>`)}
          </div>
        </div>
      </div>
      <div class="row-list" id="search-list" data-search-list>${elements.map(
        (el) => html`<a class="list-row element-row" href="${site.href(`elements/${el.slug}/`)}" data-number="${el.number}" data-symbol="${el.symbol}" data-name="${el.name}" data-en="${en(el)}" data-slug="${el.slug}">
          <span class="row-badge cat-${el.category.key}" data-badge>${el.symbol}</span>
          <span class="row-text"><span class="row-title">${el.name}</span></span>
          <span class="row-right" data-value>${el.number}</span>
          <span class="row-chevron" aria-hidden="true">›</span>
        </a>`,
      )}</div>
      <section class="card empty search-empty" data-search-empty hidden>
        <h2>${t('No results')}</h2>
        <p class="muted">${t('Try another search')}</p>
      </section>
      <script type="module" src="${site.asset('search.js')}?v=${site.assetVersion}"></script>`,
  };
}
