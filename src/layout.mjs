// The app shell: title bar, NavigationView-style pane, header and content frame.
import { html, raw, esc } from './format.mjs';
import { icon } from './icons.mjs';
import { mainNav, footerNav } from './nav.mjs';
import { TIERS } from './tiers.mjs';
import { FAVORITE_PROPERTIES, DEFAULT_FAVORITES } from './favorites.mjs';

/**
 * @param {object} site   build context (config, href(), abs(), assetVersion)
 * @param {object} page   { path, title, heading, description, breadcrumbs, body, jsonLd, noindex, image, navKey, bodyClass }
 */
export function layout(site, page) {
  const canonical = site.abs(page.path);
  const fullTitle = page.path === '' ? `${site.config.name} – Interactive Periodic Table of Elements` : `${page.title} | ${site.config.name}`;
  const jsonLd = [].concat(page.jsonLd || []).filter(Boolean);
  const active = page.navKey ?? page.path;

  return `<!doctype html>
<html lang="${esc(site.config.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(page.description)}">
<link rel="canonical" href="${esc(canonical)}">
${page.noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f3f3f3" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#202020" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="${page.path === '' ? 'website' : 'article'}">
<meta property="og:site_name" content="${esc(site.config.name)}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:url" content="${esc(canonical)}">
${page.image ? `<meta property="og:image" content="${esc(page.image)}">` : ''}
<meta name="twitter:card" content="${page.image ? 'summary_large_image' : 'summary'}">
<link rel="icon" href="${site.href('assets/favicon.svg')}" type="image/svg+xml">
<link rel="sitemap" type="application/xml" href="${site.href('sitemap.xml')}">
<link rel="alternate" type="text/plain" title="LLM-readable index" href="${site.href('llms.txt')}">
${page.alternateJson ? `<link rel="alternate" type="application/json" href="${esc(page.alternateJson)}">` : ''}
<link rel="stylesheet" href="${site.href('assets/styles.css')}?v=${site.assetVersion}">
<script>
  // Before first paint: restore theme, pane state and unit so nothing flickers.
  (function () {
    try {
      var d = document.documentElement.dataset;
      var t = localStorage.getItem('atomic.theme');
      if (t === 'light' || t === 'dark') d.theme = t;
      if (localStorage.getItem('atomic.pane') === 'compact') d.pane = 'compact';
      d.unit = localStorage.getItem('atomic.unit') || 'celsius';
      // Offline Mode (Android: "Disables loading of images"): a policy that only allows this site's own images,
      // written while the head is parsed so it applies before any image starts loading.
      if (localStorage.getItem('atomic.offline') === '1') {
        d.offline = '1';
        document.write('<meta http-equiv="Content-Security-Policy" content="img-src \\'self\\' data:">');
      }
    } catch (e) {}
  })();
</script>
${jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body class="${esc(page.bodyClass || '')}" data-base="${esc(site.basePath)}">
<a class="skip" href="#content">Skip to content</a>
<header class="titlebar">
  <button class="nav-btn titlebar-menu" type="button" data-action="toggle-pane" aria-label="Open navigation" aria-controls="pane">${raw(icon('menu'))}</button>
  <a class="titlebar-brand" href="${site.href('')}">
    <img src="${site.href('assets/favicon.svg')}" width="16" height="16" alt="">
    <span>${esc(site.config.name)}</span>
  </a>
</header>
<div class="shell">
  <nav class="pane" id="pane" aria-label="Main">
    <div class="pane-top">
      <a class="nav-btn back-btn" href="${site.href('')}" data-action="back" aria-label="Back" ${page.path === '' ? 'aria-disabled="true" tabindex="-1"' : ''}>${raw(icon('back'))}</a>
      <button class="nav-btn" type="button" data-action="toggle-pane" aria-label="Toggle navigation" aria-controls="pane">${raw(icon('menu'))}</button>
    </div>
    <div class="pane-title">${esc(site.config.name)}</div>
    ${searchBox(site)}
    <div class="pane-scroll">
      <ul class="nav-list" role="list">${navItems(site, mainNav, active)}</ul>
    </div>
    <ul class="nav-list nav-footer" role="list">${navItems(site, footerNav, active)}</ul>
  </nav>
  <div class="pane-scrim" data-action="close-pane" hidden></div>
  <main class="content" id="content" tabindex="-1">
    <div class="page-header">
      ${breadcrumbs(site, page.breadcrumbs)}
      <h1>${esc(page.heading ?? page.title)}</h1>
    </div>
    ${page.body}
  </main>
</div>
<script type="application/json" id="atomic-config">${accountConfig(site)}</script>
<script src="${site.href('assets/app.js')}?v=${site.assetVersion}" defer></script>
<script type="module" src="${site.href('assets/account.js')}?v=${site.assetVersion}"></script>
</body>
</html>
`;
}

/** What account.js needs: Firebase config (empty when not set up), SDK location and the plans. */
function accountConfig(site) {
  const fb = site.config.firebase;
  return JSON.stringify({
    firebase: fb.apiKey && fb.projectId ? fb : null,
    sdk: site.config.firebaseSdk,
    base: site.basePath,
    tiers: TIERS.map(({ id, rank, name, badge, checkoutUrl }) => ({ id, rank, name, badge, checkoutUrl })),
    favorites: {
      defaults: DEFAULT_FAVORITES,
      properties: FAVORITE_PROPERTIES.map(({ key, label, pro, proId }) => ({ key, label, pro: Boolean(pro), proId })),
    },
  }).replace(/</g, '\\u003c');
}

function searchBox(site) {
  return html`<form class="search" role="search" action="${site.href('elements/')}" method="get" data-index="${site.href('assets/elements-index.json')}">
      <label class="visually-hidden" for="search-input">Search elements</label>
      <input id="search-input" class="search-input" type="search" name="q" placeholder="Search elements..." autocomplete="off" spellcheck="false"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="search-results">
      <button class="search-btn" type="submit" aria-label="Search">${raw(icon('search'))}</button>
      <ul class="search-results" id="search-results" role="listbox" hidden></ul>
      <button class="nav-btn search-compact" type="button" data-action="open-search" aria-label="Search elements">${raw(icon('search'))}</button>
    </form>`;
}

function navItems(site, items, active) {
  return items
    .filter((it) => !it.hidden)
    .map((it) => {
      if (it.kind === 'header') return `<li class="nav-header" role="presentation">${esc(it.label)}</li>`;
      if (it.kind === 'separator') return '<li class="nav-sep" role="separator"></li>';
      const ic = it.icon ? icon(it.icon) : '<span class="icon icon-empty"></span>';
      const soon = it.ready === false ? '<span class="soon">Soon</span>' : it.pro ? '<span class="soon soon-pro">PRO</span>' : '';
      if (it.children) {
        const open = it.children.some((c) => c.path === active);
        return `<li class="nav-group${open ? ' open' : ''}">
          <button class="nav-item" type="button" data-action="toggle-group" aria-expanded="${open}" title="${esc(it.label)}">
            ${ic}<span class="nav-label">${esc(it.label)}</span>${icon('chevron', 'icon chevron')}
          </button>
          <ul class="nav-children" role="list">${navItems(site, it.children, active)}</ul>
        </li>`;
      }
      const current = it.path === active;
      return `<li><a class="nav-item${current ? ' selected' : ''}" href="${site.href(it.path)}" title="${esc(it.label)}"${current ? ' aria-current="page"' : ''}${it.account ? ' data-account-nav' : ''}>
        ${ic}<span class="nav-label">${esc(it.label)}</span>${soon}</a></li>`;
    })
    .join('');
}

function breadcrumbs(site, crumbs) {
  if (!crumbs || crumbs.length < 2) return '';
  const items = crumbs
    .map((c, i) =>
      i === crumbs.length - 1
        ? `<li aria-current="page">${esc(c.label)}</li>`
        : `<li><a href="${site.href(c.path)}">${esc(c.label)}</a></li>`,
    )
    .join('');
  return `<nav class="breadcrumb" aria-label="Breadcrumb"><ol>${items}</ol></nav>`;
}

/** schema.org BreadcrumbList for the same crumbs. */
export function breadcrumbLd(site, crumbs) {
  if (!crumbs || crumbs.length < 2) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.label, item: site.abs(c.path) })),
  };
}
