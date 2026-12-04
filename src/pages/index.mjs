// Every page the site builds. Add new app pages here (and in src/nav.mjs).
import { html, value, text } from '../format.mjs';
import { allNavItems } from '../nav.mjs';
import { tableBody } from './table.mjs';
import { elementPage } from './element.mjs';
import { breadcrumbLd } from '../layout.mjs';
import { proPage } from './pro.mjs';
import { accountPage } from './account.mjs';
import { tablePages } from './tables.mjs';
import { toolPages } from './tools.mjs';

export function pages(site, elements) {
  const list = [];

  list.push({
    path: '',
    title: site.config.name,
    heading: 'Periodic Table',
    description: site.config.description,
    bodyClass: 'page-table',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: site.config.name,
        url: site.abs(''),
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: site.abs('elements/') + '?q={search_term_string}' },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Chemical elements',
        numberOfItems: elements.length,
        itemListElement: elements.map((el) => ({ '@type': 'ListItem', position: el.number, name: el.name, url: site.abs(`elements/${el.slug}/`) })),
      },
    ],
    body: tableBody(site, elements),
  });

  list.push(elementsIndex(site, elements));
  for (const el of elements) list.push(elementPage(site, el, elements));
  list.push(settingsPage(site));
  list.push(proPage(site));
  list.push(accountPage(site));
  list.push(...tablePages(site, elements));
  list.push(...toolPages(site));

  // Pages in the navigation that are not built yet get a placeholder so links work and URLs are fixed.
  const built = new Set(list.map((p) => p.path));
  for (const item of allNavItems()) {
    if (built.has(item.path)) continue;
    list.push(placeholder(site, item));
  }

  for (const p of list) if (p.breadcrumbs) p.jsonLd = [].concat(p.jsonLd || [], breadcrumbLd(site, p.breadcrumbs));
  return list;
}

function elementsIndex(site, elements) {
  const crumbs = [
    { label: 'Periodic Table', path: '' },
    { label: 'Elements', path: 'elements/' },
  ];
  return {
    path: 'elements/',
    title: 'All 118 Chemical Elements',
    heading: 'Elements',
    description: 'List of all 118 chemical elements with symbol, atomic number, atomic weight, group and phase.',
    breadcrumbs: crumbs,
    navKey: '',
    body: html`
      <div class="filter-bar"><label for="element-filter">Filter</label>
        <input id="element-filter" class="text-input" type="search" placeholder="Name, symbol or number" autocomplete="off" data-filter-for="element-list"></div>
      <div class="table-wrap card">
      <table class="data-table" id="element-list">
        <thead><tr><th scope="col">#</th><th scope="col">Symbol</th><th scope="col">Name</th><th scope="col">Atomic weight</th><th scope="col">Group</th><th scope="col">Phase</th></tr></thead>
        <tbody>${elements.map(
          (el) => html`<tr data-search="${`${el.number} ${el.symbol} ${el.name}`.toLowerCase()}">
            <td>${el.number}</td><td><span class="chip cat-${el.category.key}">${el.symbol}</span></td>
            <td><a href="${site.href(`elements/${el.slug}/`)}">${el.name}</a></td>
            <td>${value(el.raw.element_atomicmass)}</td><td>${el.category.label}</td><td>${text(el.raw.element_phase)}</td></tr>`,
        )}</tbody>
      </table></div>`,
  };
}

function settingsPage(site) {
  return {
    path: 'settings/',
    title: 'Settings',
    description: `Settings for ${site.config.name}: theme and temperature unit.`,
    noindex: true,
    body: html`
      <section class="card settings">
        <h2>Appearance</h2>
        <fieldset class="radio-group"><legend>App theme</legend>
          <label><input type="radio" name="theme" value="system" data-setting="theme"> Use system setting</label>
          <label><input type="radio" name="theme" value="light" data-setting="theme"> Light</label>
          <label><input type="radio" name="theme" value="dark" data-setting="theme"> Dark</label>
        </fieldset>
      </section>
      <section class="card settings">
        <h2>Units</h2>
        <fieldset class="radio-group"><legend>Temperature unit (used by the Boiling and Melting Point display modes)</legend>
          <label><input type="radio" name="unit" value="celsius" data-setting="unit"> Celsius</label>
          <label><input type="radio" name="unit" value="kelvin" data-setting="unit"> Kelvin</label>
          <label><input type="radio" name="unit" value="fahrenheit" data-setting="unit"> Fahrenheit</label>
        </fieldset>
      </section>
      <section class="card settings">
        <h2>About</h2>
        <p>${site.config.name} for the web. Element data comes from <a href="${site.config.dataRepo}">Atomic-Shared-Data</a>, the same data the
        <a href="${site.config.storeLinks.windows}">Windows</a> and <a href="${site.config.storeLinks.android}">Android</a> apps use.</p>
      </section>`,
  };
}

function placeholder(site, item) {
  return {
    path: item.path,
    title: item.parent ? `${item.parent.label} · ${item.label}` : item.label,
    heading: item.label,
    description: `${item.label} – coming soon to ${site.config.name} on the web.`,
    noindex: true,
    body: html`<section class="card empty">
      <h2>Coming soon</h2>
      <p>${item.label} is available in the <a href="${site.config.storeLinks.windows}">Windows</a> and
      <a href="${site.config.storeLinks.android}">Android</a> apps and is on its way to the web version.</p>
      <p><a class="btn" href="${site.href('')}">Back to the periodic table</a></p>
    </section>`,
  };
}
