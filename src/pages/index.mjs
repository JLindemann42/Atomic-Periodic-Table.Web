// Every page the site builds, for one language (site.t translates). Add new app pages here (and in src/nav.mjs).
import { html, value, text } from '../format.mjs';
import { allNavItems } from '../nav.mjs';
import { tableBody } from './table.mjs';
import { elementPage } from './element.mjs';
import { breadcrumbLd } from '../layout.mjs';
import { proPage } from './pro.mjs';
import { accountPage } from './account.mjs';
import { tablePages } from './tables.mjs';
import { toolPages } from './tools.mjs';
import { settingsPage } from './settings.mjs';

export function pages(site, elements) {
  const t = site.t;
  const list = [];

  list.push({
    path: '',
    title: site.config.name,
    heading: t('Periodic Table'),
    description: t(site.config.description),
    bodyClass: 'page-table',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: site.config.name,
        url: site.abs(''),
        inLanguage: site.lang,
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: site.abs('elements/') + '?q={search_term_string}' },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: t('Chemical elements'),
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
  const t = site.t;
  const crumbs = [
    { label: t('Periodic Table'), path: '' },
    { label: t('Elements'), path: 'elements/' },
  ];
  return {
    path: 'elements/',
    title: t('All 118 Chemical Elements'),
    heading: t('Elements'),
    description: t('List of all 118 chemical elements with symbol, atomic number, atomic weight, group and phase.'),
    breadcrumbs: crumbs,
    navKey: '',
    body: html`
      <div class="filter-bar"><label for="element-filter">${t('Filter')}</label>
        <input id="element-filter" class="text-input" type="search" placeholder="${t('Name, symbol or number')}" autocomplete="off" data-filter-for="element-list"></div>
      <div class="table-wrap card">
      <table class="data-table" id="element-list">
        <thead><tr><th scope="col">#</th><th scope="col">${t('Symbol')}</th><th scope="col">${t('Name')}</th><th scope="col">${t('Atomic Weight')}</th><th scope="col">${t('Group')}</th><th scope="col">${t('Phase')}</th></tr></thead>
        <tbody>${elements.map(
          (el) => html`<tr data-search="${`${el.number} ${el.symbol} ${el.name} ${el.slug}`.toLowerCase()}">
            <td>${el.number}</td><td><span class="chip cat-${el.category.key}">${el.symbol}</span></td>
            <td><a href="${site.href(`elements/${el.slug}/`)}">${el.name}</a></td>
            <td>${value(el.raw.element_atomicmass)}</td><td>${el.category.label}</td><td>${text(el.raw.element_phase)}</td></tr>`,
        )}</tbody>
      </table></div>`,
  };
}

function placeholder(site, item) {
  const t = site.t;
  const label = t(item.label);
  return {
    path: item.path,
    title: item.parent ? `${t(item.parent.label)} · ${label}` : label,
    heading: label,
    description: t('{name} – coming soon to the web.', { name: label }),
    noindex: true,
    body: html`<section class="card empty">
      <h2>${t('Coming soon')}</h2>
      <p>${t('{name} is available in the Windows and Android apps and is on its way to the web version.', { name: label })}</p>
      <p><a class="btn" href="${site.href('')}">${t('Back to the periodic table')}</a></p>
    </section>`,
  };
}
