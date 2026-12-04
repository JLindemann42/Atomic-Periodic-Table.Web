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
    document.dispatchEvent(new CustomEvent('atomic:compare', { detail: { article: other } }));
  }

  function exit(push) {
    if (!split) return;
    split.before(main);
    split.remove();
    split = null;
    other = null;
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

