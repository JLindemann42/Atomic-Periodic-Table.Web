// Applies the visitor's language pack to the page. Pages are built in English; the pack (assets/i18n/{code}.json,
// loaded by the script in <head>) maps English to the language:
//   strings  every text in t('…') / T('…'), with {placeholders}
//   names    element names
//   values   element data words shared by many elements (phases, groups, appearances…)
//   el       per element: its description, and values that translate differently for that element
// Text nodes and the attributes people read (aria-label, title, placeholder, alt) are matched as a whole, then
// as "Text:", then against the {placeholder} strings, then split at " · " / " – ". Elements marked lang="en"
// (reference content that is English in the apps too) are left alone, unless a child has data-i18n.
// window.ATOMIC_TR exposes the lookups to the other scripts; 'atomic:i18n' fires once the page is translated.
(function () {
  'use strict';
  var html = document.documentElement;
  var ready = window.ATOMIC_I18N_READY || Promise.resolve(null);

  function make(pack) {
    var strings = (pack && pack.strings) || {};
    var names = (pack && pack.names) || {};
    var values = (pack && pack.values) || {};
    var perEl = (pack && pack.el) || {};
    var esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
    // "{name} Notes" → /^(.+?) Notes$/ with the placeholder names, longest first so specific ones win.
    var patterns = Object.keys(strings)
      .filter(function (k) { return k.indexOf('{') >= 0; })
      .sort(function (a, b) { return b.length - a.length; })
      .map(function (k) {
        var vars = [];
        var re = new RegExp('^' + esc(k).replace(/\\\{(\w+)\\\}/g, function (m, v) { vars.push(v); return '(.+?)'; }) + '$');
        return { re: re, vars: vars, out: strings[k] };
      });

    var lower = null; // lower-case lookups, built on first use ("transition metals" in a sentence)
    function word(s, slug) {
      if (Object.prototype.hasOwnProperty.call(strings, s) && strings[s]) return strings[s];
      if (slug && perEl[slug] && perEl[slug][s]) return perEl[slug][s];
      if (names[s]) return names[s];
      if (values[s]) return values[s];
      if (!lower) {
        lower = {};
        [values, names, strings].forEach(function (m) { for (var k in m) if (m[k]) lower[k.toLowerCase()] = m[k]; });
      }
      return lower[s.toLowerCase()] || null;
    }

    function text(s, slug, depth) {
      if (!s) return s;
      var w = word(s, slug);
      if (w) return w;
      depth = depth || 0;
      if (depth > 2) return s;
      var m = /^(.*?)(\s*[:：])$/.exec(s);
      if (m && m[1]) { var t1 = text(m[1], slug, depth + 1); if (t1 !== m[1]) return t1 + m[2]; }
      // "Isotopes (31)"
      m = /^(.+) \((\d+)\)$/.exec(s);
      if (m) { var t2 = text(m[1], slug, depth + 1); if (t2 !== m[1]) return t2 + ' (' + m[2] + ')'; }
      // "Iron (Fe)"
      m = /^(.+) \(([A-Z][a-z]?)\)$/.exec(s);
      if (m && names[m[1]]) return names[m[1]] + ' (' + m[2] + ')';
      for (var i = 0; i < patterns.length; i++) {
        var p = patterns[i];
        var r = p.re.exec(s);
        if (!r || r.slice(1).some(function (c) { return !/[\p{L}\p{N}]/u.test(c); })) continue;
        var out = p.out;
        p.vars.forEach(function (v, j) {
          out = out.split('{' + v + '}').join(text(r[j + 1], slug, depth + 1));
        });
        return out;
      }
      var seps = [' · ', ' – ', ' | ', ': ', ', '];
      for (var k = 0; k < seps.length; k++) {
        if (s.indexOf(seps[k]) < 0) continue;
        var parts = s.split(seps[k]);
        var tr = parts.map(function (x) { return text(x, slug, depth + 1); });
        if (tr.join() !== parts.join()) return tr.join(seps[k]);
      }
      return s;
    }

    var ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];
    function translate(root, slug) {
      if (!pack) return;
      (function walk(node, skip, slug) {
        if (node.nodeType === 3) {
          if (skip) return;
          var raw = node.data;
          var core = raw.trim();
          if (!core || !/\p{L}/u.test(core)) return;
          var tr = text(core, slug);
          if (tr !== core) node.data = raw.replace(core, tr);
          return;
        }
        if (node.nodeType !== 1) return;
        var tag = node.nodeName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE') return;
        if (node.hasAttribute('lang') && node.getAttribute('lang') === 'en') skip = true;
        if (node.hasAttribute('data-i18n')) skip = false;
        var s = node.dataset && node.dataset.slug ? node.dataset.slug : slug;
        if (!skip) {
          for (var a = 0; a < ATTRS.length; a++) {
            var v = node.getAttribute(ATTRS[a]);
            if (v && /\p{L}/u.test(v)) {
              var t = text(v.trim(), s);
              if (t !== v.trim()) node.setAttribute(ATTRS[a], t);
            }
          }
        }
        if (tag === 'TEXTAREA') return; // its text is the visitor's own; its hint is translated above
        for (var c = node.firstChild; c; c = c.nextSibling) walk(c, skip, s); // an element's own texts (its description) within its article
      })(root, false, slug);
    }

    return {
      pack: pack,
      text: function (s, slug) { return pack ? text(String(s).trim(), slug) : s; },
      name: function (s) { return (pack && names[s]) || s; },
      value: function (s, slug) { return (pack && word(String(s).trim(), slug)) || s; },
      translate: translate,
    };
  }

  window.ATOMIC_TR = make(window.ATOMIC_I18N);
  ready.then(function (pack) {
    window.ATOMIC_TR = make(pack);
    if (pack) {
      var art = document.querySelector('article.element[data-slug]');
      window.ATOMIC_TR.translate(document.body, art ? art.dataset.slug : null);
      document.title = window.ATOMIC_TR.text(document.title, art ? art.dataset.slug : null);
    }
    html.classList.remove('i18n-pending');
    document.dispatchEvent(new CustomEvent('atomic:i18n', { detail: { lang: window.ATOMIC_LANG, translated: Boolean(pack) } }));
  });
})();
