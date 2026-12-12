// Every page the site builds, for one language (site.t translates). Add new app pages here (and in src/nav.mjs).
import { html } from '../format.mjs';
import { allNavItems } from '../nav.mjs';
import { tableBody } from './table.mjs';
import { elementPage } from './element.mjs';
import { breadcrumbLd } from '../layout.mjs';
import { proPage } from './pro.mjs';
import { accountPage } from './account.mjs';
import { tablePages } from './tables.mjs';
import { toolPages } from './tools.mjs';
import { learnPage } from './learn.mjs';
import { settingsPage } from './settings.mjs';
import { searchPage } from './search.mjs';
import { favoriteBarPage } from './favoritebar.mjs';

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

  for (const el of elements) list.push(elementPage(site, el, elements));
  list.push(settingsPage(site));
  list.push(favoriteBarPage(site));
  list.push(searchPage(site, elements));
  list.push(proPage(site));
  list.push(accountPage(site));
  list.push(...tablePages(site, elements));
  list.push(...toolPages(site));
  list.push(learnPage(site));

  // Pages in the navigation that are not built yet get a placeholder so links work and URLs are fixed.
  const built = new Set(list.map((p) => p.path));
  for (const item of allNavItems()) {
    if (built.has(item.path)) continue;
    list.push(placeholder(site, item));
  }

  for (const p of list) if (p.breadcrumbs) p.jsonLd = [].concat(p.jsonLd || [], breadcrumbLd(site, p.breadcrumbs));
  return list;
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
