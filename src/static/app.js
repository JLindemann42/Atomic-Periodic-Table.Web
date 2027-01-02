// Atomic - Periodic Table: client behaviour. Pages are complete HTML without this script;
// it adds the NavigationView pane, search suggestions, display modes and settings.
(function () {
  'use strict';
  var root = document.documentElement;
  var base = document.body.dataset.base || '/';
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('atomic.' + k); return v === null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('atomic.' + k, v); } catch (e) {} },
  };
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  // Translations: T('English text') returns this page's language (see src/i18n.mjs and src/static/i18n.js).
  // The language pack (assets/i18n/{code}.json, loaded in <head>; assets/translate.js applies it to the page).
  function T(s) { var p = window.ATOMIC_I18N; return (p && p.strings && p.strings[s]) || s; }
  function TR(s) { return window.ATOMIC_TR && s ? window.ATOMIC_TR.text(s) : s; }

  // ---------- Navigation pane ----------
  var wide = window.matchMedia('(min-width: 1008px)');
  var scrim = $('.pane-scrim');

  function setOverlay(open) {
    root.classList.toggle('pane-open', open);
    if (scrim) scrim.hidden = !open;
    $$('[data-action="toggle-pane"]').forEach(function (b) { b.setAttribute('aria-expanded', String(open)); });
  }
  function togglePane() {
    if (wide.matches) {
      var compact = root.dataset.pane !== 'compact';
      if (compact) root.dataset.pane = 'compact'; else delete root.dataset.pane;
      store.set('pane', compact ? 'compact' : 'expanded');
      $$('.pane [data-action="toggle-pane"]').forEach(function (b) { b.setAttribute('aria-expanded', String(!compact)); });
    } else {
      setOverlay(!root.classList.contains('pane-open'));
    }
  }
  function paneIsCompact() {
    if (root.classList.contains('pane-open')) return false;
    if (wide.matches) return root.dataset.pane === 'compact';
    return window.matchMedia('(min-width: 641px)').matches;
  }
  function expandPaneFor(el) {
    // From compact mode, open the full pane so the label/children/search can be used.
    if (wide.matches) { delete root.dataset.pane; store.set('pane', 'expanded'); }
    else setOverlay(true);
    if (el) setTimeout(function () { el.focus(); }, 0);
  }
  wide.addEventListener('change', function () { setOverlay(false); });

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-action]');
    if (!t) {
      // Outside click closes menus.
      if (!ev.target.closest('.dropdown')) closeMenus();
      if (!ev.target.closest('.search')) closeSuggestions();
      return;
    }
    var a = t.dataset.action;
    if (a === 'toggle-pane') { ev.preventDefault(); togglePane(); }
    else if (a === 'close-pane') setOverlay(false);
    else if (a === 'toggle-group') {
      var g = t.closest('.nav-group');
      if (paneIsCompact()) { g.classList.add('open'); t.setAttribute('aria-expanded', 'true'); expandPaneFor(); return; }
      var open = g.classList.toggle('open');
      t.setAttribute('aria-expanded', String(open));
    } else if (a === 'open-search') { expandPaneFor($('#search-input')); }
    else if (a === 'back') {
      if (document.referrer && document.referrer.indexOf(location.origin + base) === 0 && history.length > 1) {
        ev.preventDefault();
        history.back();
      }
    } else if (a === 'toggle-menu') toggleMenu(t);
    else if (a === 'random-element') randomElement();
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      closeMenus();
      closeSuggestions();
      if (root.classList.contains('pane-open')) setOverlay(false);
    }
    // Ctrl+K or "/" focuses search, like many web apps.
    if ((ev.key === 'k' && (ev.ctrlKey || ev.metaKey)) || (ev.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName))) {
      ev.preventDefault();
      if (paneIsCompact() || !wide.matches) expandPaneFor($('#search-input')); else $('#search-input').focus();
    }
  });

  // ---------- Search (AutoSuggestBox) ----------
  var form = $('.search');
  var input = $('#search-input');
  var list = $('#search-results');
  var index = null;
  var active = -1;

  function loadIndex() {
    if (index) return Promise.resolve(index);
    // [number, symbol, name, url, English name]: in other languages the English name can be searched too.
    return fetch(form.dataset.index).then(function (r) { return r.json(); }).then(function (d) { index = d; return d; });
  }
  function match(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    var scored = [];
    index.forEach(function (e) {
      var shown = TR(e[2]);
      var num = String(e[0]), sym = e[1].toLowerCase(), name = shown.toLowerCase(), en = shown !== e[2] ? e[2].toLowerCase() : '', s = -1;
      if (num === q || sym === q) s = 0;
      else if (name.indexOf(q) === 0) s = 1;
      else if (sym.indexOf(q) === 0) s = 2;
      else if (name.indexOf(q) > 0) s = 3;
      else if (en && en.indexOf(q) >= 0) s = 4;
      if (s >= 0) scored.push([s, e]);
    });
    scored.sort(function (a, b) { return a[0] - b[0] || a[1][0] - b[1][0]; });
    return scored.slice(0, 8).map(function (x) { return x[1]; });
  }
  function closeSuggestions() {
    if (!list) return;
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    active = -1;
  }
  function renderSuggestions() {
    var results = match(input.value);
    list.innerHTML = '';
    if (!input.value.trim()) return closeSuggestions();
    if (!results.length) {
      list.innerHTML = '<li class="sr-empty"></li>';
      list.firstChild.textContent = T('No results found');
    }
    results.forEach(function (e, i) {
      var li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.id = 'sr-' + i;
      var a = document.createElement('a');
      a.href = e[3];
      a.innerHTML = '<span class="sr-num"></span><span class="sr-sym"></span><span class="sr-name"></span>';
      a.children[0].textContent = e[0];
      a.children[1].textContent = e[1];
      a.children[2].textContent = TR(e[2]);
      li.appendChild(a);
      list.appendChild(li);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    active = -1;
  }
  function highlight(i) {
    var items = $$('li[role="option"]', list);
    if (!items.length) return;
    active = (i + items.length) % items.length;
    items.forEach(function (li, j) { li.setAttribute('aria-selected', String(j === active)); });
    input.setAttribute('aria-activedescendant', items[active].id);
  }
  if (form && input) {
    input.addEventListener('focus', loadIndex);
    input.addEventListener('input', function () { loadIndex().then(renderSuggestions); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); highlight(active + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); highlight(active - 1); }
    });
    form.addEventListener('submit', function (ev) {
      if (input.value.trim()) document.dispatchEvent(new CustomEvent('atomic:activity', { detail: 'search' })); // a submitted search, as Windows counts them
      if (!index) return; // no JS index yet: the form opens the Search page
      if (ev.submitter && ev.submitter.classList.contains('search-btn')) return; // the search button: all results, on the Search page
      var items = $$('li[role="option"] a', list);
      var pick = active >= 0 ? items[active] : (match(input.value)[0] ? { href: match(input.value)[0][3] } : null);
      if (pick) { ev.preventDefault(); location.href = pick.href; }
    });
  }

  // ---------- Google Analytics and Google Ads, only with consent ----------
  // With a Measurement ID (data-ga on <body>) and/or a Google Ads tag ID (data-ads), the visitor is asked once (the
  // consent banner); the answer is kept as localStorage "atomic.analytics" = "1" or "0" (and "atomic.ads" for the Ads
  // tag), and can be changed under Settings > Analytics. Google's script is not loaded at all until the answer is yes.
  // Google signals and ad personalisation stay off: the Ads tag measures (conversions), it does not personalise ads.
  // Someone who said yes before the Ads tag was added agreed to page counting only, so they are asked again; until
  // they answer, only Analytics runs. Turning it off stops both and removes Google's cookies.
  (function analytics() {
    var id = document.body.dataset.ga;
    var ads = document.body.dataset.ads;
    if (!id && !ads) return;
    var KEY = 'atomic.analytics', ADS_KEY = 'atomic.ads';
    function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function remember(v) { try { localStorage.setItem(KEY, v); if (ads) localStorage.setItem(ADS_KEY, v); } catch (e) {} }
    function load(withAds) {
      if (id) window['ga-disable-' + id] = false;
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      var consent = { analytics_storage: id ? 'granted' : 'denied', ad_storage: withAds ? 'granted' : 'denied', ad_user_data: withAds ? 'granted' : 'denied', ad_personalization: 'denied' };
      if (window.atomicGaLoaded) {
        window.gtag('consent', 'update', consent);
        if (withAds && !window.atomicAdsConfigured) { window.atomicAdsConfigured = true; window.gtag('config', ads, { allow_ad_personalization_signals: false }); }
        return;
      }
      window.atomicGaLoaded = true;
      window.gtag('consent', 'default', consent);
      window.gtag('js', new Date());
      // The website says it is the web app: the user property app_platform = "web", so in the property it shares with
      // the Android and Windows apps it can be told apart from Windows, whose stream is a web one too. Register
      // app_platform as a custom dimension (user scope) to see it in reports. (The very first page view is sent by
      // the Google tag's own settings before this config and does not carry it; the visitor's later events do, and a
      // user property then holds for that visitor.)
      window.gtag('set', 'user_properties', { app_platform: 'web' });
      if (id) window.gtag('config', id, { allow_google_signals: false, allow_ad_personalization_signals: false, user_properties: { app_platform: 'web' } });
      if (withAds) { window.atomicAdsConfigured = true; window.gtag('config', ads, { allow_ad_personalization_signals: false }); }
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id || ads);
      document.head.appendChild(s);
    }
    function stop() {
      if (id) window['ga-disable-' + id] = true;
      if (window.gtag) window.gtag('consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      // Google's cookies: _ga and _ga_<stream> (Analytics), _gcl_* (Ads), on this host and its parent domain.
      var host = location.hostname;
      var domains = ['', host, '.' + host, '.' + host.split('.').slice(-2).join('.')];
      document.cookie.split(';').forEach(function (c) {
        var name = c.split('=')[0].trim();
        if (!/^(_ga|_gcl)/.test(name)) return;
        domains.forEach(function (d) {
          document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + (d ? '; domain=' + d : '');
        });
      });
    }
    var banner = $('[data-consent]');
    function closeBanner() { if (banner) banner.hidden = true; }
    var a = read(KEY), adsAnswer = read(ADS_KEY);
    var askAgain = ads && a === '1' && adsAnswer === null; // agreed before the Ads tag existed
    if (a === '1') load(Boolean(ads) && adsAnswer === '1');
    if ((a === null || askAgain) && banner) banner.hidden = false;
    $$('[data-consent-answer]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.dataset.consentAnswer;
        remember(v);
        closeBanner();
        if (v === '1') load(Boolean(ads));
        else stop();
      });
    });
    // Settings > Analytics: one switch for both.
    document.addEventListener('atomic:analytics', function (ev) {
      try { if (ads) localStorage.setItem(ADS_KEY, ev.detail); } catch (e) {}
      closeBanner();
      if (ev.detail === '1') load(Boolean(ads));
      else stop();
    });
  })();

  // ---------- The Android app, recommended once ----------
  // On an Android device's first visit, a bottom sheet points to the app on Google Play. It is shown only once per
  // device: the flag is set when it appears, so a visitor who keeps using the website never sees it again.
  (function appSheet() {
    var sheet = $('[data-app-sheet]');
    var scrim = $('.app-sheet-scrim');
    if (!sheet || !/Android/i.test(navigator.userAgent)) return;
    try {
      if (localStorage.getItem('atomic.appPrompt')) return;
      localStorage.setItem('atomic.appPrompt', String(Date.now()));
    } catch (e) {
      return; // no storage: it could not be remembered, so it is not shown at all
    }
    function close() {
      sheet.hidden = true;
      if (scrim) scrim.hidden = true;
    }
    setTimeout(function () {
      sheet.hidden = false;
      if (scrim) scrim.hidden = false;
      var later = $('.app-sheet-later', sheet);
      if (later) later.focus();
    }, 800);
    $$('[data-app-sheet-close]').forEach(function (el) { el.addEventListener('click', close); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !sheet.hidden) close(); });
  })();

  // ---------- PRO+, offered now and then ----------
  // Only to visitors with no plan (Free), and only when they come to the site: a new visit (browser session), not
  // moving between pages, and never on the very first visit. Then a 10 % chance. Once it has been closed (or
  // "Get PRO+" followed), it stays away for at least 24 hours, and from then on the chance is 5 %, with the same
  // 24 hours after every showing. Stored as localStorage "atomic.upsell" = { seen: first visit, shown: last time }.
  (function upsell() {
    var sheet = $('[data-upsell]');
    if (!sheet) return;
    var DAY = 86400000, KEY = 'atomic.upsell';
    var state, fresh;
    try {
      fresh = !sessionStorage.getItem('atomic.visit');
      sessionStorage.setItem('atomic.visit', '1');
      state = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!state) { localStorage.setItem(KEY, JSON.stringify({ seen: Date.now() })); return; } // the first visit
    } catch (e) {
      return; // without storage none of this can be remembered, so it is never shown
    }
    if (!fresh) return;
    if (/\/(pro|account)\/$/.test(location.pathname)) return; // already where it would send them
    var now = Date.now();
    if (state.shown && now - state.shown < DAY) return;
    if (Math.random() >= (state.shown ? 0.05 : 0.1)) return;
    // The plan: what account.js last stored, then what it publishes once it has checked (signed-in PRO users).
    var rank = 0;
    try { var acc = JSON.parse(localStorage.getItem('atomic.account') || 'null'); rank = { pro: 1, pro_plus: 2, pro_plus_ultimate: 3 }[acc && acc.plan] || 0; } catch (e) {}
    if (rank > 0) return;
    document.addEventListener('atomic:account', function (ev) { if (ev.detail && ev.detail.rank > 0) close(); });
    var scrim = sheet.previousElementSibling;
    function remember() {
      try { state.shown = Date.now(); localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }
    function close() {
      if (sheet.hidden) return;
      sheet.hidden = true;
      if (scrim) scrim.hidden = true;
    }
    setTimeout(function () {
      // Not over another prompt, and not for someone whose plan has turned out to be PRO in the meantime.
      if (Number(root.dataset.proRank || 0) > 0) return;
      if ($('[data-app-sheet]:not([hidden])') || $('[data-consent]:not([hidden])')) return;
      sheet.hidden = false;
      if (scrim) scrim.hidden = false;
      remember(); // counts as shown: the 24 hours run from here whatever the visitor does
      var later = $('.app-sheet-later', sheet);
      if (later) later.focus();
    }, 2500);
    $$('[data-upsell-close]').forEach(function (el) { el.addEventListener('click', function () { remember(); close(); }); });
    var go = $('[data-upsell-go]', sheet);
    if (go) go.addEventListener('click', remember);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !sheet.hidden) { remember(); close(); } });
  })();

  // ---------- Display modes ----------
  var table = $('.ptable');
  var MODES = { name: 'Element Name (Default)' };
  function closeMenus() {
    $$('.menu').forEach(function (m) { m.hidden = true; });
    $$('[data-action="toggle-menu"]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
  }
  function toggleMenu(btn) {
    var menu = document.getElementById(btn.getAttribute('aria-controls'));
    var open = menu.hidden;
    closeMenus();
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) { var c = $('[aria-checked="true"]', menu) || $('button', menu); if (c) c.focus(); }
  }
  function unitKey() {
    var u = store.get('unit', 'celsius');
    return u === 'kelvin' ? 'k' : u === 'fahrenheit' ? 'f' : 'c';
  }
  var UNIT_SUFFIX = { c: ' °C', k: ' K', f: ' °F' };
  function modeButton(mode) { return $('#display-modes [data-mode="' + mode + '"]'); }
  function hasPro() { return Number(root.dataset.proRank || 0) > 0; }
  // The PRO modes' values are not in the page: { mode: { atomic number: value } }, loaded when one is first chosen.
  var proValues = null;
  var wantedMode = null;
  function selectMode(mode, animate) {
    var b = modeButton(mode);
    if (!table || !b) return;
    wantedMode = mode;
    if (!('pro' in b.dataset) || proValues) { applyMode(mode, animate); return; }
    loadProValues()
      .then(function () { if (wantedMode === mode) applyMode(mode, animate); })
      .catch(function () {}); // offline: the table keeps the mode it has
  }
  /** A generated file under assets/, of this build. */
  function loadAsset(path) {
    var src = ($('script[src*="assets/app.js"]') || {}).src || '';
    return fetch(base + 'assets/' + path + (src.indexOf('?') < 0 ? '' : src.slice(src.indexOf('?'))))
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function loadProValues() { return loadAsset('pro/table.json').then(function (d) { proValues = d; }); }
  function applyMode(mode, animate) {
    if (!table) return;
    table.dataset.mode = mode;
    var pro = proValues && proValues[mode];
    var u = unitKey();
    $$('a.tile', table).forEach(function (tile) {
      var label = tile.querySelector('.tile-name');
      var v;
      if (mode === 'name') v = tile.dataset.name;
      else if (mode === 'boil' || mode === 'melt') {
        v = tile.dataset[mode + u.toUpperCase()] || tile.getAttribute('data-' + mode + '-' + u);
        if (v && v !== '—') v += UNIT_SUFFIX[u];
      } else if (pro) v = pro[tile.querySelector('.tile-num').textContent];
      else v = tile.dataset[mode];
      if (v && !/^\d/.test(v)) v = TR(v); // words, not numbers
      label.textContent = v || '—';
      // Electronegativity: the Android app's trend colours (HomeFragment.initElectro): rgb(255, 225 / EN, 0), so low
      // values are yellow and high ones red; EN ≤ 1 is rgb(255, 214, 0); no value keeps the plain tile.
      var en = mode === 'en' ? parseFloat(String(tile.dataset.en).replace(',', '.')) : NaN;
      if (en > 0) tile.style.setProperty('--en-bg', 'rgb(255,' + (en > 1 ? Math.floor(225 / en) : 214) + ',0)');
      else tile.style.removeProperty('--en-bg');
      tile.classList.toggle('en-tint', en > 0);
      if (animate) { label.classList.remove('changing'); void label.offsetWidth; label.classList.add('changing'); }
    });
    $$('#display-modes [data-mode]').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.mode === mode)); });
    var btnLabel = $('[data-mode-label]');
    if (btnLabel) btnLabel.textContent = mode === 'name' ? T('Display Modes') : $('span', modeButton(mode)).textContent;
    try { sessionStorage.setItem('atomic.mode', mode); } catch (e) {}
  }
  $$('#display-modes [data-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      if ('pro' in b.dataset && !hasPro()) { location.href = base + 'pro/'; return; } // as in the apps
      selectMode(b.dataset.mode, true);
      closeMenus();
      $('[data-action="toggle-menu"]').focus();
    });
  });
  var menuEl = $('#display-modes');
  if (menuEl) menuEl.addEventListener('keydown', function (ev) {
    var items = $$('button', menuEl), i = items.indexOf(document.activeElement);
    if (ev.key === 'ArrowDown') { ev.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (ev.key === 'ArrowUp') { ev.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  });
  if (table) {
    var saved = null;
    try { saved = sessionStorage.getItem('atomic.mode'); } catch (e) {}
    if (saved && saved !== 'name' && modeButton(saved) && (hasPro() || !('pro' in modeButton(saved).dataset))) selectMode(saved, false);
    // Signed out, or the plan ended: the PRO modes go with it. Read from the page once account.js has updated it: the
    // event itself says 'free' for everyone while the account is still loading.
    document.addEventListener('atomic:account', function () {
      setTimeout(function () {
        var b = modeButton(table.dataset.mode);
        if (b && 'pro' in b.dataset && !hasPro()) selectMode('name', false);
      }, 0);
    });
    // Once the language pack is applied, show the current mode's values in that language.
    document.addEventListener('atomic:i18n', function () { applyMode(table.dataset.mode || 'name', false); });
  }

  // ---------- Overview card ----------
  // The element under the pointer, in the gap above the transition metals; gone when the pointer is on none. Like the Mac
  // app's TableSpotlight, with the first three properties of the favorite bar. Only where there is a mouse and the width
  // of a desktop: phones and tablets neither show it (styles.css has the same query) nor load its values.
  (function () {
    var card = table && $('[data-spotlight]', table);
    if (!card) return;
    var desktop = window.matchMedia('(min-width: 1008px) and (hover: hover) and (pointer: fine)');
    var favorites = {};
    try { favorites = JSON.parse($('#atomic-config').textContent).favorites || {}; } catch (e) {}
    var values = null, asked = false, askedPro = false;
    var shown = null, leaving = 0;

    function slugOf(tile) { return tile.getAttribute('href').split('/').slice(-2)[0]; }
    function put(cls, text) { $(cls, card).textContent = text; }
    /** The favorite bar's first three properties, without those that need a plan the visitor does not have. */
    function properties() {
      var keys = null;
      try { keys = JSON.parse(store.get('favoriteBar', 'null')).keys; } catch (e) {}
      if (!Array.isArray(keys)) keys = favorites.defaults || [];
      return keys
        .map(function (k) { return (favorites.properties || []).filter(function (p) { return p.key === k; })[0]; })
        .filter(function (p) { return p && (!p.pro || hasPro()); })
        .slice(0, 3);
    }
    function valueOf(p, number, slug) {
      var from = p.pro ? proValues : values;
      if (!from) return '\u00a0'; // on its way
      var v = (from[p.key] || {})[number];
      return !v ? '—' : /^\d/.test(v) || !window.ATOMIC_TR ? v : window.ATOMIC_TR.text(v, slug);
    }
    function show(tile) {
      if (!tile) return;
      clearTimeout(leaving);
      shown = tile;
      var slug = slugOf(tile);
      var number = $('.tile-num', tile).textContent;
      var props = properties();
      card.className = 'spotlight on ' + (/\bcat-[\w-]+/.exec(tile.className) || [''])[0];
      put('.spot-num', number);
      put('.spot-sym', $('.tile-sym', tile).textContent);
      put('.spot-name', TR(tile.dataset.name));
      put('.spot-group', TR(tile.dataset.group));
      var facts = $('.spot-facts', card);
      facts.textContent = '';
      props.forEach(function (p) {
        var fact = document.createElement('span'), value = document.createElement('b'), label = document.createElement('span');
        value.textContent = valueOf(p, number, slug);
        label.textContent = T(p.label);
        fact.append(value, label);
        facts.append(fact);
      });
      // Long values get smaller together, down to where they are cut off instead.
      facts.className = 'spot-facts';
      facts.style.setProperty('--fit', 1);
      var room = facts.clientWidth / facts.scrollWidth;
      if (room < 1) {
        facts.style.setProperty('--fit', Math.max(.7, room * .99).toFixed(3));
        facts.className = 'spot-facts tight';
      }
      if (!proValues && !askedPro && props.some(function (p) { return p.pro; })) {
        askedPro = true;
        loadProValues().then(refresh, function () { askedPro = false; });
      }
    }
    function hide() {
      clearTimeout(leaving);
      shown = null;
      card.classList.remove('on');
    }
    // Not at once: on the way to the next tile the pointer crosses the space between them.
    function leave() {
      clearTimeout(leaving);
      if (shown) leaving = setTimeout(hide, 120);
    }
    function refresh() { if (desktop.matches) show(shown); }
    function start() {
      if (!desktop.matches) { hide(); return; }
      if (asked) return;
      asked = true;
      loadAsset('table-card.json').then(function (d) { values = d; refresh(); }, function () { asked = false; });
    }
    table.addEventListener('pointerover', function (ev) {
      if (!desktop.matches || ev.pointerType === 'touch') return;
      var tile = ev.target.closest('a.tile');
      if (!tile) leave();
      else if (tile !== shown) show(tile);
      else clearTimeout(leaving);
    });
    table.addEventListener('pointerleave', leave);
    window.addEventListener('pagehide', hide); // coming back can show the page as it was left
    desktop.addEventListener('change', start);
    document.addEventListener('atomic:i18n', refresh);
    document.addEventListener('atomic:favorites-synced', refresh);
    document.addEventListener('atomic:account', function () { setTimeout(refresh, 0); }); // as the PRO modes above
    start();
  })();

  function randomElement() {
    document.dispatchEvent(new CustomEvent('atomic:activity', { detail: 'randomElement' })); // achievement "Element of Surprise!"
    var tiles = $$('a.tile');
    if (tiles.length) { location.href = tiles[Math.floor(Math.random() * tiles.length)].href; return; }
    loadIndex().then(function (d) { location.href = d[Math.floor(Math.random() * d.length)][3]; });
  }

  // ---------- Elements list filter (also handles ?q= from the search form) ----------
  // A search box ([data-filter-for=listId]) and an optional Categories menu ([data-category-for=listId]) filter the
  // rows with data-search / data-category in #listId. Delegated, so it also works for PRO tables loaded later.
  var categories = {};
  function runFilter(listId) {
    var input = $('[data-filter-for="' + listId + '"]');
    var q = input ? input.value.trim().toLowerCase() : '';
    var cat = categories[listId] || '';
    $$('#' + listId + ' [data-search]').forEach(function (r) {
      // data-category may list several, space-separated (a dictionary term in chemistry and physics).
      var inCat = !cat || (' ' + (r.dataset.category || '') + ' ').indexOf(' ' + cat + ' ') >= 0;
      r.hidden = (Boolean(q) && r.dataset.search.indexOf(q) < 0) || !inCat;
    });
  }
  document.addEventListener('input', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-filter-for]');
    if (t) runFilter(t.dataset.filterFor);
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-category-for]');
    if (!b) return;
    var listId = b.dataset.categoryFor;
    categories[listId] = b.dataset.category;
    var menu = b.closest('.menu');
    $$('[data-category-for]', menu).forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
    var label = menu.parentNode.querySelector('[data-category-label]');
    if (label) label.textContent = b.dataset.category ? b.textContent : 'Categories';
    closeMenus();
    runFilter(listId);
  });
  var firstFilter = $('[data-filter-for]');
  var q = new URLSearchParams(location.search).get('q');
  if (firstFilter && q) { firstFilter.value = q; runFilter(firstFilter.dataset.filterFor); }

  // ---------- Settings (see src/pages/settings.mjs; the Settings page itself runs assets/settings.js) ----------

  // Detail Card Order: the element page's cards in the order chosen in Settings.
  var cards = $('.element .cards');
  if (cards) {
    var order = [];
    try { order = JSON.parse(store.get('cardOrder', '[]')) || []; } catch (e) {}
    if (order.length) {
      order.forEach(function (id) { var c = document.getElementById(id); if (c && c.parentNode === cards) cards.appendChild(c); });
      // Cards missing from the saved list (newer ones) follow the ordered ones.
      $$('.card', cards).forEach(function (c) { if (c.parentNode === cards && order.indexOf(c.id) < 0) cards.appendChild(c); });
    }
  }

  // Two columns of cards in reading order: each card goes into the shorter column, so the order reads left to
  // right and down, as the apps list them (CSS columns would fill the whole left column first).
  if (cards) {
    var cardList = $$('.card', cards).filter(function (c) { return c.parentNode === cards; });
    var cols = [];
    var lastCount = 0;
    var layoutCards = function () {
      var count = cards.clientWidth >= 2 * 440 + 16 ? 2 : 1;
      if (count === lastCount) return;
      lastCount = count;
      cols.forEach(function (c) { c.remove(); });
      cols = [];
      if (count === 1) {
        cards.classList.remove('masonry');
        cardList.forEach(function (c) { cards.appendChild(c); });
        return;
      }
      cards.classList.add('masonry');
      for (var k = 0; k < count; k++) { var col = document.createElement('div'); col.className = 'cards-col'; cards.appendChild(col); cols.push(col); }
      cardList.forEach(function (c) {
        if (c.hidden) { cols[0].appendChild(c); return; }
        var shortest = cols.reduce(function (m, col) { return col.offsetHeight < m.offsetHeight ? col : m; });
        shortest.appendChild(c);
      });
    };
    layoutCards();
    if (window.ResizeObserver) new ResizeObserver(function () { layoutCards(); }).observe(cards);
    // Pictures and PRO values change the heights once loaded: lay the cards out again then.
    var relayout = function () { lastCount = 0; layoutCards(); };
    window.addEventListener('load', relayout);
    document.addEventListener('atomic:i18n', relayout);
    document.addEventListener('atomic:pro-values', relayout);
  }

  // Zoom in Tables, on unless turned off in Settings: like the Windows app's ScrollViewers (ZoomMode Enabled).
  // Ctrl + mouse wheel, a touchpad pinch or a two-finger pinch zooms around the pointer; the table scrolls when it
  // is larger than its area. No buttons, as in Windows. Each visit starts at 100 %.
  //   Periodic table: 50–300 % (MinZoomFactor 0.5, MaxZoomFactor 3), the tiles are resized (--zoom in styles.css).
  //   Nuclide Table:  10–500 % (0.1 / 5), CSS zoom on the chart, and it can be dragged with the mouse, as
  //                   NuclidePage's PointerPressed/Moved. It is a PRO table loaded later, so events are delegated.
  var ZOOMS = [
    { scroller: '.table-scroller', content: '.ptable', anchor: '.tile', min: 0.5, max: 3,
      apply: function (el, z) { el.style.setProperty('--zoom', z.toFixed(3)); } },
    { scroller: '.nuc-scroll', content: '.nuc-canvas', anchor: '.nb', min: 0.1, max: 5, pan: true,
      apply: function (el, z) { el.style.zoom = z.toFixed(3); } },
  ];
  if (store.get('tableZoom', '1') !== '0') {
    var zoomTarget = function (node) {
      for (var k = 0; k < ZOOMS.length; k++) {
        var sc = node && node.closest && node.closest(ZOOMS[k].scroller);
        var content = sc && sc.querySelector(ZOOMS[k].content);
        if (content) return { cfg: ZOOMS[k], sc: sc, content: content };
      }
      return null;
    };
    var setZoom = function (t, z, cx, cy) {
      var cur = t.content._zoom || 1;
      z = Math.min(t.cfg.max, Math.max(t.cfg.min, z));
      if (Math.abs(z - cur) < 0.001) return;
      // Keep the same spot of what is under the pointer (a tile or nuclide, else the whole chart) where it is.
      var hit = document.elementFromPoint(cx, cy);
      var anchor = (hit && t.content.contains(hit) && hit.closest(t.cfg.anchor)) || t.content;
      var r = anchor.getBoundingClientRect();
      var fx = r.width ? (cx - r.left) / r.width : 0, fy = r.height ? (cy - r.top) / r.height : 0;
      t.content._zoom = z;
      t.cfg.apply(t.content, z);
      var r2 = anchor.getBoundingClientRect();
      var dx = r2.left + fx * r2.width - cx, dy = r2.top + fy * r2.height - cy;
      var x0 = t.sc.scrollLeft, y0 = t.sc.scrollTop;
      t.sc.scrollLeft = x0 + dx;
      t.sc.scrollTop = y0 + dy;
      (document.getElementById('content') || window).scrollBy(0, dy - (t.sc.scrollTop - y0)); // what the area itself can't scroll, the page does
    };
    document.addEventListener('wheel', function (ev) {
      if (!ev.ctrlKey) return; // touchpad pinches arrive as Ctrl + wheel too
      var t = zoomTarget(ev.target);
      if (!t) return;
      ev.preventDefault();
      setZoom(t, (t.content._zoom || 1) * Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0025)), ev.clientX, ev.clientY);
    }, { passive: false });
    // Safari's touchpad pinch
    var gesture = null;
    document.addEventListener('gesturestart', function (ev) {
      var t = zoomTarget(ev.target);
      if (t) { ev.preventDefault(); gesture = { t: t, z: t.content._zoom || 1 }; }
    });
    document.addEventListener('gesturechange', function (ev) {
      if (gesture) { ev.preventDefault(); setZoom(gesture.t, gesture.z * ev.scale, ev.clientX, ev.clientY); }
    });
    document.addEventListener('gestureend', function () { gesture = null; });
    // Two-finger pinch on touch screens
    var pinch = null;
    var dist = function (t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); };
    document.addEventListener('touchstart', function (ev) {
      var t = ev.touches.length === 2 && zoomTarget(ev.target);
      pinch = t ? { t: t, d: dist(ev.touches), z: t.content._zoom || 1 } : null;
    }, { passive: true });
    document.addEventListener('touchmove', function (ev) {
      if (!pinch || ev.touches.length !== 2) return;
      ev.preventDefault();
      var t = ev.touches;
      setZoom(pinch.t, pinch.z * dist(t) / pinch.d, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    }, { passive: false });
    document.addEventListener('touchend', function (ev) { if (ev.touches.length < 2) pinch = null; });
    // Drag to move around (Nuclide Table), with the mouse
    var drag = null;
    document.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType !== 'mouse' || ev.button !== 0) return;
      var t = zoomTarget(ev.target);
      if (!t || !t.cfg.pan) return;
      drag = { sc: t.sc, x: ev.clientX, y: ev.clientY, l: t.sc.scrollLeft, tp: t.sc.scrollTop, moved: false };
      t.sc.classList.add('panning');
    });
    document.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      drag.moved = true;
      ev.preventDefault();
      drag.sc.scrollLeft = drag.l - dx;
      drag.sc.scrollTop = drag.tp - dy;
    });
    var endDrag = function () { if (drag) { drag.sc.classList.remove('panning'); drag = null; } };
    document.addEventListener('pointerup', endDrag);
    document.addEventListener('pointercancel', endDrag);
    ZOOMS.forEach(function (z) { $$(z.scroller).forEach(function (s) { s.classList.add('zoomable'); }); });
  }

  // ---------- The page card scrolls by itself ----------
  // The content card (main.content) is its own scroll area under a still title bar and pane, so its rounded corners
  // stay where they are (styles.css). The browser restores only the window's position, so the card's is kept here
  // for Back, Forward and reload; and the card takes the keyboard focus so arrows, Space and Page Down scroll it.
  (function () {
    var main = document.getElementById('content');
    if (!main) return;
    var key = 'atomic.scroll:' + location.pathname + location.search;
    var nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
    var saved = null;
    try { saved = sessionStorage.getItem(key); } catch (e) {}
    if (saved && !location.hash && (nav.type === 'back_forward' || nav.type === 'reload')) {
      var restore = function () { main.scrollTop = Number(saved) || 0; };
      restore();
      window.addEventListener('load', restore); // after pictures and translations have changed the height
    }
    window.addEventListener('pagehide', function () { try { sessionStorage.setItem(key, String(main.scrollTop)); } catch (e) {} });
    if (document.activeElement === document.body || !document.activeElement) {
      try { main.focus({ preventScroll: true }); } catch (e) {}
    }
  })();
})();
