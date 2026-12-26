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
  const t = site.t;
  const fullTitle = page.path === '' ? `${site.config.name} – ${t('Interactive Periodic Table of Elements')}` : `${page.title} | ${site.config.name}`;
  const jsonLd = [].concat(page.jsonLd || []).filter(Boolean);
  const active = page.navKey ?? page.path;

  return `<!doctype html>
<html lang="${esc(site.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(page.description)}">
<link rel="canonical" href="${esc(canonical)}">
${site.config.test ? '<meta name="robots" content="noindex, nofollow">' : page.noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f0eef4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0e0e11" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="${page.path === '' ? 'website' : 'article'}">
<meta property="og:site_name" content="${esc(site.config.name)}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:url" content="${esc(canonical)}">
${page.image ? `<meta property="og:image" content="${esc(page.image)}">` : ''}
<meta name="twitter:card" content="${page.image ? 'summary_large_image' : 'summary'}">
<link rel="icon" href="${site.asset('favicon.svg')}" type="image/svg+xml">
<link rel="sitemap" type="application/xml" href="${site.basePath + 'sitemap.xml'}">
<link rel="alternate" type="text/plain" title="LLM-readable index" href="${site.basePath + 'llms.txt'}">
${page.alternateJson ? `<link rel="alternate" type="application/json" href="${esc(page.alternateJson)}">` : ''}
<link rel="stylesheet" href="${site.asset('styles.css')}?v=${site.assetVersion}">
<script>
  // Before first paint: restore theme, pane state, unit and language so nothing flickers.
  (function () {
    var LANGS = ${JSON.stringify(site.languages.map((l) => l.code))}, RTL = ${JSON.stringify(site.config.rtl)}, V = '${site.assetVersion}';
    var html = document.documentElement;
    // Language: Settings > Language, or the browser's ("Use system setting", the default). Pages are English;
    // assets/translate.js applies the language pack, which is kept in localStorage after the first visit.
    var lang = 'en';
    try {
      var want = localStorage.getItem('atomic.lang') || 'system';
      if (LANGS.indexOf(want) >= 0) lang = want;
      else {
        var nav = navigator.languages || [navigator.language || 'en'];
        for (var i = 0; i < nav.length; i++) {
          var c = String(nav[i]).toLowerCase().split('-')[0];
          if (c === 'tl') c = 'fil';
          if (LANGS.indexOf(c) >= 0) { lang = c; break; }
        }
      }
    } catch (e) {}
    window.ATOMIC_LANG = lang;
    window.ATOMIC_I18N = null;
    if (lang === '${site.config.defaultLang}') window.ATOMIC_I18N_READY = Promise.resolve(null);
    else {
      html.lang = lang;
      if (RTL.indexOf(lang) >= 0) html.dir = 'rtl';
      html.classList.add('i18n-pending'); // hidden until translated, at most 3 s
      setTimeout(function () { html.classList.remove('i18n-pending'); }, 3000);
      try {
        var cached = JSON.parse(localStorage.getItem('atomic.i18n'));
        if (cached && cached.lang === lang && cached.v === V) window.ATOMIC_I18N = cached;
      } catch (e) {}
      window.ATOMIC_I18N_READY = window.ATOMIC_I18N ? Promise.resolve(window.ATOMIC_I18N)
        : fetch('${site.dataHref('i18n/')}' + lang + '.json?v=' + V)
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (p) {
            window.ATOMIC_I18N = p;
            try { if (p) localStorage.setItem('atomic.i18n', JSON.stringify(p)); } catch (e) {}
            return p;
          })
          .catch(function () { return null; });
    }
    try {
      var d = document.documentElement.dataset;
      var t = localStorage.getItem('atomic.theme');
      if (t === 'light' || t === 'dark') d.theme = t;
      if (localStorage.getItem('atomic.pane') === 'compact') d.pane = 'compact';
      d.unit = localStorage.getItem('atomic.unit') || 'celsius';
      // The plan of the last signed-in account, so PRO tags are hidden from the first paint (account.js confirms it).
      var ac = JSON.parse(localStorage.getItem('atomic.account') || 'null');
      d.proRank = String({ pro: 1, pro_plus: 2, pro_plus_ultimate: 3 }[ac && ac.plan] || 0);
    } catch (e) {}
  })();
</script>
${jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body class="${esc(page.bodyClass || '')}"${site.config.analytics?.measurementId ? ` data-ga="${esc(site.config.analytics.measurementId)}"` : ''}${site.config.analytics?.googleAdsId ? ` data-ads="${esc(site.config.analytics.googleAdsId)}"` : ''} data-base="${esc(site.href(''))}" data-root="${esc(site.basePath)}" data-data="${esc(site.dataHref(''))}" data-version="${esc(site.config.version || '')}">
<a class="skip" href="#content">${esc(t('Skip to content'))}</a>
<header class="titlebar">
  <button class="nav-btn titlebar-menu" type="button" data-action="toggle-pane" aria-label="${esc(t('Open navigation'))}" aria-controls="pane">${raw(icon('menu'))}</button>
  <a class="titlebar-brand" href="${site.href('')}">
    <img src="${site.asset('favicon.svg')}" width="16" height="16" alt="">
    <span>${esc(site.config.name)}</span>
  </a>
  <span class="titlebar-spacer"></span>
  <a class="titlebar-home" href="https://jlindemann.se" rel="noopener">jlindemann.se</a>
  <a class="titlebar-account${page.path === 'account/' ? ' selected' : ''}" href="${site.href('account/')}" title="${esc(t('Sign in with Google'))}" data-account-nav data-action="sign-in"${page.path === 'account/' ? ' aria-current="page"' : ''}>
    <span class="account-label">${esc(t('Sign in'))}</span>
    <span class="titlebar-avatar">${raw(icon('user'))}</span>
  </a>
</header>
<div class="shell">
  <nav class="pane" id="pane" aria-label="${esc(t('Main'))}">
    <div class="pane-top">
      <a class="nav-btn back-btn" href="${site.href('')}" data-action="back" aria-label="${esc(t('Back'))}" ${page.path === '' ? 'aria-disabled="true" tabindex="-1"' : ''}>${raw(icon('back'))}</a>
      <button class="nav-btn" type="button" data-action="toggle-pane" aria-label="${esc(t('Toggle navigation'))}" aria-controls="pane">${raw(icon('menu'))}</button>
    </div>
    <div class="pane-title">${esc(site.config.name)}</div>
    ${searchBox(site)}
    <div class="pane-scroll">
      <ul class="nav-list" role="list">${navItems(site, mainNav, active)}</ul>
    </div>
    <ul class="nav-list nav-footer" role="list">${navItems(site, footerNav, active)}</ul>
  </nav>
  <div class="pane-scrim" data-action="close-pane" hidden></div>
  ${site.config.analytics?.measurementId || site.config.analytics?.googleAdsId ? `<!-- Analytics consent (app.js): until the visitor answers; Google's script loads only after Accept. -->
  <section class="consent" data-consent role="region" aria-labelledby="consent-title" hidden>
    <div class="consent-text">
      <h2 id="consent-title">${esc(t('Allow analytics?'))}</h2>
      <p>${esc(site.config.analytics?.googleAdsId
        ? t('With your permission, Atomic uses Google Analytics and Google Ads to count which pages are used and to measure how well its ads work, so the website can be improved. Your data is not used for personalised ads. Nothing is sent unless you allow it, and you can change your choice in Settings.')
        : t('With your permission, Atomic uses Google Analytics to count which pages are used, so the website can be improved. Nothing is sent unless you allow it, and you can change your choice in Settings.'))}</p>
    </div>
    <div class="consent-buttons">
      <button class="btn" type="button" data-consent-answer="0">${esc(t('Decline'))}</button>
      <button class="btn btn-accent" type="button" data-consent-answer="1">${esc(t('Accept'))}</button>
    </div>
  </section>` : ''}
  <!-- PRO+, offered now and then to visitors without a plan when they come to the site (app.js has the rules). -->
  <div class="app-sheet-scrim" data-upsell-close hidden></div>
  <section class="app-sheet upsell" data-upsell role="dialog" aria-modal="true" aria-labelledby="upsell-title" hidden>
    <button class="nav-btn upsell-x" type="button" data-upsell-close aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}">${icon('close')}</button>
    <span class="tier-badge tier-pro_plus">WEB PRO+</span>
    <h2 id="upsell-title">${esc(t('Get PRO+'))}</h2>
    <p>${esc(t('Everything in Web PRO, plus more flashcards and early access.'))}</p>
    <ul class="upsell-points">${TIERS.find((x) => x.id === 'pro_plus').points.map((p) => `<li>${icon('check')}<span>${esc(t(p))}</span></li>`).join('')}</ul>
    <a class="btn btn-accent btn-block" href="${esc(site.href('pro/'))}" data-upsell-go>${esc(t('Get PRO+'))}</a>
    <button class="btn btn-block app-sheet-later" type="button" data-upsell-close>${esc(t('Not now'))}</button>
  </section>
  <!-- The Android app, recommended once on an Android device's first visit (app.js). -->
  <div class="app-sheet-scrim" data-app-sheet-close hidden></div>
  <section class="app-sheet" data-app-sheet role="dialog" aria-modal="true" aria-labelledby="app-sheet-title" hidden>
    <img src="${site.asset('favicon.svg')}" width="56" height="56" alt="">
    <h2 id="app-sheet-title">${esc(t('Get Atomic for Android'))}</h2>
    <p>${esc(t('Download the app for your mobile devices to access all data everywhere'))}</p>
    <a class="btn btn-accent btn-block" href="${esc(site.config.storeLinks.android)}" rel="noopener" data-app-sheet-close>${esc(t('Download for Android'))}</a>
    <button class="btn btn-block app-sheet-later" type="button" data-app-sheet-close>${esc(t('Continue in browser'))}</button>
  </section>
  <!-- Ask Atomic (assets/ai.js): the button opens the chat on the right side of the window. -->
  <button class="ai-fab" type="button" data-ai-open aria-controls="ai-panel" aria-expanded="false">${icon('mascot')}<span>${esc(t('Ask Atomic'))}</span></button>
  <aside class="ai-panel" id="ai-panel" data-ai-panel aria-labelledby="ai-title" hidden>
    <header class="ai-head">
      <span class="ai-handle" aria-hidden="true"></span>
      <span class="ai-face">${icon('mascot')}</span>
      <h2 id="ai-title">${esc(t('Ask Atomic'))}</h2>
      <span class="beta-tag">${esc(t('Beta'))}</span>
      <span class="ai-head-space"></span>
      <button class="nav-btn" type="button" data-ai-history aria-label="${esc(t('Chat history'))}" title="${esc(t('Chat history'))}">${icon('history')}</button>
      <button class="nav-btn" type="button" data-ai-new aria-label="${esc(t('New chat'))}" title="${esc(t('New chat'))}">${icon('plus')}</button>
      <button class="nav-btn" type="button" data-ai-close aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}">${icon('close')}</button>
    </header>
    <div class="ai-log" data-ai-log role="log" aria-live="polite"></div>
    <form class="ai-composer" data-ai-form>
      <textarea data-ai-input rows="1" maxlength="400" placeholder="${esc(t('Ask me anything...'))}" aria-label="${esc(t('Ask Atomic'))}"></textarea>
      <span class="ai-limit" data-ai-limit></span>
      <button class="ai-send" type="submit" aria-label="${esc(t('Send'))}" title="${esc(t('Send'))}">${icon('send')}</button>
    </form>
  </aside>
  <main class="content" id="content" tabindex="-1">
    <div class="content-inner">
    <div class="page-header">
      ${breadcrumbs(site, page.breadcrumbs)}
      <h1>${esc(page.heading ?? page.title)}</h1>
    </div>
    ${page.body}
    </div>
  </main>
</div>
<script type="application/json" id="atomic-config">${accountConfig(site)}</script>
<script src="${site.asset('translate.js')}?v=${site.assetVersion}" defer></script>
<script src="${site.asset('app.js')}?v=${site.assetVersion}" defer></script>
<script type="module" src="${site.asset('account.js')}?v=${site.assetVersion}"></script>
<script type="module" src="${site.asset('ai.js')}?v=${site.assetVersion}"></script>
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
    base: site.href(''),
    root: site.basePath,
    data: site.dataHref(''),
    lang: site.lang,
    languages: site.languages,
    tiers: TIERS.map(({ id, rank, name, badge, checkoutUrl }) => ({ id, rank, name: site.t(name), badge: site.t(badge), checkoutUrl })),
    favorites: {
      defaults: DEFAULT_FAVORITES,
      properties: FAVORITE_PROPERTIES.map(({ key, label, pro, proId }) => ({ key, label: site.t(label), pro: Boolean(pro), proId })),
    },
  }).replace(/</g, '\\u003c');
}

function searchBox(site) {
  return html`<form class="search" role="search" action="${site.href('search/')}" method="get" data-index="${site.dataHref('elements-index.json')}">
      <label class="visually-hidden" for="search-input">${site.t('Search elements')}</label>
      <input id="search-input" class="search-input" type="search" name="q" placeholder="${site.t('Search elements...')}" autocomplete="off" spellcheck="false"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="search-results">
      <button class="search-btn" type="submit" aria-label="${site.t('Search')}">${raw(icon('search'))}</button>
      <ul class="search-results" id="search-results" role="listbox" hidden></ul>
      <button class="nav-btn search-compact" type="button" data-action="open-search" aria-label="${site.t('Search elements')}">${raw(icon('search'))}</button>
    </form>`;
}

function navItems(site, items, active) {
  return items
    .filter((it) => !it.hidden)
    .map((it) => {
      const label = site.t(it.label);
      if (it.kind === 'header') return `<li class="nav-header" role="presentation">${esc(label)}</li>`;
      if (it.kind === 'separator') return '<li class="nav-sep" role="separator"></li>';
      const ic = it.icon ? icon(it.icon) : '<span class="icon icon-empty"></span>';
      const soon = it.ready === false ? `<span class="soon">${esc(site.t('Soon'))}</span>` : it.pro ? '<span class="soon soon-pro">PRO</span>' : '';
      if (it.children) {
        const open = it.children.some((c) => c.path === active);
        return `<li class="nav-group${open ? ' open' : ''}">
          <button class="nav-item" type="button" data-action="toggle-group" aria-expanded="${open}" title="${esc(label)}">
            ${ic}<span class="nav-label">${esc(label)}</span>${icon('chevron', 'icon chevron')}
          </button>
          <ul class="nav-children" role="list">${navItems(site, it.children, active)}</ul>
        </li>`;
      }
      const current = it.path === active;
      return `<li><a class="nav-item${current ? ' selected' : ''}" href="${site.href(it.link || it.path)}"${it.link ? ` data-nav-link="${esc(it.link)}"` : ''} title="${esc(label)}"${current ? ' aria-current="page"' : ''}${it.account ? ' data-account-nav' : ''}${it.path === 'pro/' ? ' data-pro-nav' : ''}>
        ${ic}<span class="nav-label">${esc(label)}</span>${soon}</a></li>`;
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
  return `<nav class="breadcrumb" aria-label="${esc(site.t('Breadcrumb'))}"><ol>${items}</ol></nav>`;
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
