// Element comparison, as the Android app's compare mode (ElementInfoActivity: toggleCompareMode, showElementSelector,
// enterCompareMode): Compare opens "Select Element to Compare", and the chosen element's page is shown next to this
// one, the title "Iron | Gold". In compare mode the favorite bar, notes, the next/previous buttons and the other
// title-bar buttons are hidden and Close comparison returns to the single page. The address carries ?compare=slug,
// so a comparison can be shared, bookmarked and reloaded.
import { trName, DATA, BASE, translateNode } from './i18n.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const main = $('article.element[data-slug]');
const dialog = $('[data-compare-dialog]');

if (main && dialog) {
  const h1 = $('.page-header h1');
  const filter = $('[data-compare-filter]', dialog);
  const list = $('[data-compare-list]', dialog);
  let index = null;
  let split = null;
  let other = null;
  let mainTitle = null;
  let bar = null; // holds Close comparison above both columns, so they start level
  const closeBtn = $('[data-action="close-compare"]', main);
  const closeHome = closeBtn.parentNode;
  const closeNext = closeBtn.nextSibling;

  const slugOf = (href) => (/elements\/([^/]+)\//.exec(href) || [])[1];

  async function openSelector() {
    if (!index) index = await (await fetch(`${DATA}elements-index.json`)).json();
    if (!list.children.length) {
      for (const [num, sym, name, href, cat] of index) {
        if (slugOf(href) === main.dataset.slug) continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'list-row element-row';
        b.dataset.slug = slugOf(href);
        b.dataset.search = `${num} ${sym} ${name} ${trName(name)}`.toLowerCase();
        b.innerHTML = `<span class="row-badge cat-${cat}"></span><span class="row-text"><span class="row-title"></span></span><span class="row-right"></span>`;
        b.children[0].textContent = sym;
        $('.row-title', b).textContent = trName(name);
        b.children[2].textContent = num;
        list.append(b);
      }
    }
    filter.value = '';
    $$('.element-row', list).forEach((r) => (r.hidden = false));
    dialog.showModal();
    filter.focus();
  }

  function applyCardOrder(article) {
    let order = [];
    try {
      order = JSON.parse(localStorage.getItem('atomic.cardOrder') || '[]') || [];
    } catch {}
    const cards = $('.cards', article);
    if (!cards || !order.length) return;
    for (const id of order) {
      const c = cards.querySelector(`:scope > #${CSS.escape(id)}`);
      if (c) cards.appendChild(c);
    }
    $$(':scope > .card', cards).forEach((c) => !order.includes(c.id) && cards.appendChild(c));
  }

  // ---- Equal heights: each card, and each row in it, is as tall as its partner in the other column, so the
  // same property sits at the same height on both sides and the two elements can be read across.
  let aligned = [];
  let alignQueued = false;
  // data-row is the row's English label (or PRO id), set when the page is built, so it matches before and after translation.
  const rowKey = (r, i) => r.dataset.row || r.className || `#${i}`;
  function pairs() {
    const out = [];
    const add = (a, b) => a && b && out.push([a, b]);
    const pairRows = (a, b) => {
      if (!a || !b) return;
      const theirs = new Map(Array.from(b.children).map((r, i) => [rowKey(r, i), r]));
      Array.from(a.children).forEach((r, i) => add(r, theirs.get(rowKey(r, i))));
    };
    for (const sel of ['.overview-top', '.isotope-box']) add($(sel, main), $(sel, other));
    pairRows($('.overview .stacked', main), $('.overview .stacked', other));
    const cards = [[$('.overview', main), $('.overview', other)]];
    for (const c of $$('.cards .card[id]', main)) {
      const o = other.querySelector(`.cards #${CSS.escape(c.id)}`);
      if (!o) continue;
      pairRows($(':scope > .props', c), $(':scope > .props', o));
      cards.push([c, o]);
    }
    return { rows: out, cards };
  }
  // A property only one element has (iron's Curie point, gold has none) gets a "---" row on the other side, at the
  // same place, so the rows below it still line up.
  function fillGaps() {
    // Whole cards first: an element with no data for a card (oganesson has no hardness) gets an empty copy of it.
    // Cards sit directly in .cards, or inside the two .cards-col columns when the page was in its wide two-column
    // layout before Compare was clicked; both count.
    const fillCards = (a, b) => {
      const cards = $$('.cards .card[id]', a);
      const theirs = $('.cards', b);
      const has = (id) => theirs.querySelector(`.card#${CSS.escape(id)}`);
      const place = (filler, before) => (before ? before.parentNode.insertBefore(filler, before) : theirs.appendChild(filler));
      cards.forEach((c, i) => {
        if (has(c.id)) return;
        const filler = document.createElement('section');
        filler.className = 'card compare-filler';
        filler.id = c.id;
        filler.append(c.querySelector(':scope > h2').cloneNode(true));
        const props = c.querySelector(':scope > .props');
        if (props) filler.append(props.cloneNode(false));
        const next = cards.slice(i + 1).find((n) => has(n.id));
        place(filler, next ? has(next.id) : null);
      });
    };
    fillCards(main, other);
    fillCards(other, main);

    const lists = [[$('.overview .stacked', main), $('.overview .stacked', other)]];
    for (const c of $$('.cards .card[id]', main)) {
      const o = other.querySelector(`.cards #${CSS.escape(c.id)}`);
      if (o) lists.push([$(':scope > .props', c), $(':scope > .props', o)]);
    }
    const fill = (a, b) => {
      const rows = Array.from(a.children);
      const keys = new Set(Array.from(b.children).map(rowKey));
      rows.forEach((r, i) => {
        if (!r.querySelector(':scope > dt') || keys.has(rowKey(r, i))) return;
        const filler = r.cloneNode(true);
        filler.classList.add('compare-filler');
        filler.removeAttribute('data-pro');
        filler.classList.remove('pro-row');
        filler.querySelector(':scope > dd').textContent = '---';
        const next = rows.slice(i + 1).map((n, j) => rowKey(n, i + 1 + j)).find((k) => keys.has(k));
        const before = next && Array.from(b.children).find((n, j) => rowKey(n, j) === next);
        b.insertBefore(filler, before || null);
      });
    };
    for (const [a, b] of lists) {
      if (!a || !b) continue;
      fill(a, b);
      fill(b, a);
    }
  }

  function align() {
    alignQueued = false;
    for (const el of aligned) el.style.minHeight = '';
    aligned = [];
    if (!split) return;
    const { rows, cards } = pairs();
    // Rows first (they set the cards' heights), then whatever the cards still differ by. Measure, then write.
    for (const set of [rows, cards]) {
      const h = set.map(([a, b]) => Math.max(a.getBoundingClientRect().height, b.getBoundingClientRect().height));
      set.forEach(([a, b], i) => {
        a.style.minHeight = b.style.minHeight = `${h[i]}px`;
        aligned.push(a, b);
      });
    }
  }
  const queueAlign = () => {
    if (alignQueued || !split) return;
    alignQueued = true;
    requestAnimationFrame(align);
  };
  let lastWidth = 0;
  const widthWatch = new ResizeObserver((entries) => {
    const w = Math.round(entries[0].contentRect.width);
    if (w !== lastWidth) { lastWidth = w; queueAlign(); }
  });
  ['atomic:pro-values', 'atomic:i18n', 'atomic:favorites-synced'].forEach((e) => document.addEventListener(e, queueAlign));
  if (document.fonts) document.fonts.ready.then(queueAlign);

  async function enter(slug, push) {
    if (!slug || slug === main.dataset.slug) return;
    let doc;
    try {
      const res = await fetch(`${BASE}elements/${encodeURIComponent(slug)}/`);
      if (!res.ok) return;
      doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    } catch {
      return;
    }
    const art = doc.querySelector('article.element[data-slug]');
    if (!art) return;
    if (split) exit(false);
    other = document.importNode(art, true);
    other.classList.add('compare-other');
    $$('script', other).forEach((s) => s.remove());
    $$('dialog', other).forEach((d) => d.remove());
    applyCardOrder(other);
    split = document.createElement('div');
    split.className = 'compare-split';
    main.before(split);
    split.append(main, other);
    translateNode(other);
    fillGaps();
    mainTitle = h1.textContent;
    const otherName = trName(doc.querySelector('.page-header h1')?.textContent.trim() || slug);
    h1.textContent = `${mainTitle} | ${otherName}`;
    document.body.classList.add('comparing');
    bar = document.createElement('div');
    bar.className = 'compare-bar';
    bar.append(closeBtn);
    closeBtn.hidden = false;
    split.before(bar);
    if (push) history.pushState({ compare: slug }, '', `?compare=${encodeURIComponent(slug)}`);
    split.addEventListener('load', queueAlign, true); // images (photo, spectrum, shell model) change heights
    lastWidth = 0;
    widthWatch.observe(split);
    queueAlign();
    document.dispatchEvent(new CustomEvent('atomic:compare', { detail: { article: other } }));
  }

  function exit(push) {
    if (!split) return;
    widthWatch.disconnect();
    $$('.compare-filler', main).forEach((f) => f.remove());
    split.before(main);
    split.remove();
    split = null;
    other = null;
    align(); // clears the heights it set
    h1.textContent = mainTitle;
    document.body.classList.remove('comparing');
    closeBtn.hidden = true;
    closeHome.insertBefore(closeBtn, closeNext);
    if (bar) bar.remove();
    bar = null;
    if (push) history.pushState({}, '', location.pathname);
    document.dispatchEvent(new CustomEvent('atomic:compare', { detail: { article: null } }));
  }

  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-action="compare"], [data-action="close-compare"]');
    if (a && (main.contains(a) || (bar && bar.contains(a)))) {
      if (a.dataset.action === 'compare') openSelector();
      else exit(true);
      return;
    }
    const row = ev.target.closest('.element-row');
    if (row && list.contains(row)) {
      dialog.close();
      enter(row.dataset.slug, true);
    }
  });
  filter.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    $$('.element-row', list).forEach((r) => (r.hidden = q && !r.dataset.search.includes(q)));
  });
  filter.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const first = $('.element-row:not([hidden])', list);
    if (first) first.click();
  });
  window.addEventListener('popstate', () => {
    const slug = new URLSearchParams(location.search).get('compare');
    if (slug) enter(slug, false);
    else exit(false);
  });

  const start = new URLSearchParams(location.search).get('compare');
  if (start) enter(start, false);
}

