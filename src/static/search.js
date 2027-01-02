// The Search page (src/pages/search.mjs), as the Android app's search: filter the element rows as you type, sort
// them by element number, electronegativity or name (remembered, as Android's SearchPreferences). In the
// electronegativity order the badges are tinted by the value, as Android's ElementAdapter does.
import { T, trName, LANG } from './i18n.js';
import { recordActivity } from './state.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const input = $('[data-search-input]');
const list = $('[data-search-list]');

if (input && list) {
  const rows = $$('.element-row', list);
  const empty = $('[data-search-empty]');
  const label = $('[data-sort-label]');
  const SORT_LABEL = { number: T('Element Number'), en: T('Electronegativity'), alpha: T('Alphabetical') };
  const shownName = (row) => trName(row.dataset.name);
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  let sort = 'number';
  try {
    sort = localStorage.getItem('atomic.searchSort') || 'number';
  } catch {}
  if (!SORT_LABEL[sort]) sort = 'number';

  function tint(row) {
    const badge = $('[data-badge]', row);
    const value = $('[data-value]', row);
    badge.style.background = '';
    badge.classList.remove('en-tint');
    if (sort !== 'en') {
      value.textContent = row.dataset.number;
      return;
    }
    const en = parseFloat(row.dataset.en);
    badge.classList.add('en-tint');
    if (!Number.isFinite(en)) {
      value.textContent = '---';
      badge.style.background = 'rgb(180, 180, 180)';
    } else {
      value.textContent = en.toLocaleString(LANG);
      badge.style.background = en > 1 ? `rgb(255, ${Math.trunc(225 / en)}, 0)` : 'rgb(255, 255, 0)';
    }
  }

  function apply() {
    const q = norm(input.value.trim());
    const ordered = rows.slice();
    if (sort === 'alpha') ordered.sort((a, b) => shownName(a).localeCompare(shownName(b), LANG));
    else if (sort === 'en') {
      const v = (r) => (Number.isFinite(parseFloat(r.dataset.en)) ? parseFloat(r.dataset.en) : Infinity);
      ordered.sort((a, b) => v(a) - v(b) || a.dataset.number - b.dataset.number);
    } else ordered.sort((a, b) => a.dataset.number - b.dataset.number);
    let found = ordered.filter((r) => !q || norm(shownName(r)).includes(q) || r.dataset.symbol.toLowerCase() === q || r.dataset.number === q);
    // English names count only when nothing else matches, as in the apps.
    if (!found.length) found = ordered.filter((r) => norm(r.dataset.name).includes(q));
    const hits = new Set(found);
    for (const row of ordered) {
      row.hidden = !hits.has(row);
      tint(row);
      list.appendChild(row);
    }
    empty.hidden = found.length > 0;
    label.textContent = SORT_LABEL[sort];
    $$('[data-sort]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.sort === sort)));
  }

  input.value = new URLSearchParams(location.search).get('q') || '';
  input.addEventListener('input', apply);
  input.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    if (input.value.trim()) recordActivity('search');
    const first = rows.find((r) => !r.hidden && list.contains(r) && r === list.querySelector('.element-row:not([hidden])'));
    if (first) location.href = first.href;
  });
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-sort]');
    if (!b) return;
    sort = b.dataset.sort;
    try {
      localStorage.setItem('atomic.searchSort', sort);
    } catch {}
    $('#search-sort').hidden = true;
    apply();
  });
  apply();
  input.focus();
}
