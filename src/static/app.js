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

  // Language setting (Settings > Language): resolves to { slug: [name, group, description] }, or null for English.
  var lang = store.get('lang', 'en');
  var langData = lang === 'en' ? Promise.resolve(null)
    : fetch((document.body.dataset.base || '/') + 'assets/lang/' + lang + '.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  function slugOf(href) { var m = /elements\/([^/]+)\//.exec(href || ''); return m ? m[1] : ''; }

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
    return Promise.all([fetch(form.dataset.index).then(function (r) { return r.json(); }), langData]).then(function (res) {
      index = res[0];
      var L = res[1];
      if (L) index.forEach(function (e) { var t = L[slugOf(e[3])]; if (t && t[0]) { e[4] = e[2]; e[2] = t[0]; } });
      return index;
    });
  }
  function match(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    var scored = [];
    index.forEach(function (e) {
      var num = String(e[0]), sym = e[1].toLowerCase(), name = e[2].toLowerCase(), en = (e[4] || '').toLowerCase(), s = -1;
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
      list.innerHTML = '<li class="sr-empty">No results found</li>';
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
      a.children[2].textContent = e[2];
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
      if (!index) return; // no JS index yet: fall back to /elements/?q=
      var items = $$('li[role="option"] a', list);
      var pick = active >= 0 ? items[active] : (match(input.value)[0] ? { href: match(input.value)[0][3] } : null);
      if (pick) { ev.preventDefault(); location.href = pick.href; }
    });
  }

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
  function applyMode(mode, animate) {
    if (!table) return;
    table.dataset.mode = mode;
    var u = unitKey();
    $$('a.tile', table).forEach(function (tile) {
      var label = tile.querySelector('.tile-name');
      var v;
      if (mode === 'name') v = tile.dataset.name;
      else if (mode === 'boil' || mode === 'melt') {
        v = tile.dataset[mode + u.toUpperCase()] || tile.getAttribute('data-' + mode + '-' + u);
        if (v && v !== '—') v += UNIT_SUFFIX[u];
      } else v = tile.dataset[mode];
      label.textContent = v || '—';
      if (animate) { label.classList.remove('changing'); void label.offsetWidth; label.classList.add('changing'); }
    });
    $$('#display-modes [data-mode]').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.mode === mode)); });
    var btnLabel = $('[data-mode-label]');
    if (btnLabel) btnLabel.textContent = mode === 'name' ? 'Display Modes' : $('#display-modes [data-mode="' + mode + '"]').textContent;
    try { sessionStorage.setItem('atomic.mode', mode); } catch (e) {}
  }
  $$('#display-modes [data-mode]').forEach(function (b) {
    b.addEventListener('click', function () { applyMode(b.dataset.mode, true); closeMenus(); $('[data-action="toggle-menu"]').focus(); });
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
    if (saved && saved !== 'name') applyMode(saved, false);
  }

  function randomElement() {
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

  // Language: element names, groups and descriptions from assets/lang/{code}.json.
  langData.then(function (L) {
    if (!L) return;
    if (table) {
      $$('a.tile', table).forEach(function (tile) {
        var t = L[slugOf(tile.getAttribute('href'))];
        if (t && t[0]) { tile.dataset.name = t[0]; tile.title = t[0]; }
      });
      applyMode(table.dataset.mode || 'name', false);
    }
    var art = $('article.element[data-slug]');
    var t = art && L[art.dataset.slug];
    if (t) {
      var h1 = $('.page-header h1');
      if (h1 && t[0]) { h1.textContent = t[0]; h1.lang = lang; }
      var desc = $('.overview .description', art);
      if (desc && t[2]) { desc.textContent = t[2]; desc.lang = lang; }
    }
  });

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

  // Enable Zoom in Tables (Android's experimental setting): zoom buttons on the periodic table.
  if (table && store.get('tableZoom', '0') === '1') {
    var zoom = Number(store.get('zoom', '1')) || 1;
    var bar = document.createElement('div');
    bar.className = 'zoom-bar';
    bar.innerHTML = '<button class="btn" type="button" data-zoom="-1" aria-label="Zoom out">\u2212</button>' +
      '<span class="zoom-value" aria-live="polite"></span>' +
      '<button class="btn" type="button" data-zoom="1" aria-label="Zoom in">+</button>' +
      '<button class="btn" type="button" data-zoom="0">Reset</button>';
    var scroller = table.closest('.table-scroller') || table;
    scroller.parentNode.insertBefore(bar, scroller);
    var setZoom = function (z) {
      zoom = Math.min(3, Math.max(0.5, Math.round(z * 10) / 10));
      table.style.setProperty('--zoom', zoom);
      $('.zoom-value', bar).textContent = Math.round(zoom * 100) + '%';
      store.set('zoom', String(zoom));
    };
    setZoom(zoom);
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-zoom]');
      if (!b) return;
      var d = Number(b.dataset.zoom);
      setZoom(d === 0 ? 1 : zoom + d * 0.1);
    });
    scroller.addEventListener('wheel', function (ev) {
      if (!ev.ctrlKey) return;
      ev.preventDefault();
      setZoom(zoom + (ev.deltaY < 0 ? 0.1 : -0.1));
    }, { passive: false });
  }
})();
