// The Settings page (src/pages/settings.mjs). Each control reads and writes localStorage "atomic.<key>"; app.js and
// the head script in layout.mjs apply the settings on every page. The favorite bar dialog is account.js's, the same
// one the element pages use, so the choice syncs for PRO users.
import { T, BASE } from './i18n.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const root = document.documentElement;

const get = (k, d) => {
  try {
    const v = localStorage.getItem('atomic.' + k);
    return v === null ? d : v;
  } catch {
    return d;
  }
};
const set = (k, v) => {
  try {
    if (v === null) localStorage.removeItem('atomic.' + k);
    else localStorage.setItem('atomic.' + k, v);
  } catch {}
};

const DEFAULTS = { theme: 'system', unit: 'celsius', pane: 'expanded', offline: '0', tableZoom: '0' };

/** What changing a setting does right away on this page (the rest applies on the next page load). */
const APPLY = {
  theme: (v) => (v === 'system' ? delete root.dataset.theme : (root.dataset.theme = v)),
  unit: (v) => (root.dataset.unit = v),
  pane: (v) => (v === 'compact' ? (root.dataset.pane = 'compact') : delete root.dataset.pane),
  offline: (v) => (v === '1' ? (root.dataset.offline = '1') : delete root.dataset.offline),
};

for (const control of $$('[data-setting]')) {
  const key = control.dataset.setting;
  const cur = get(key, DEFAULTS[key]);
  const isToggle = control.type === 'checkbox';
  const state = control.closest('.toggle')?.querySelector('[data-toggle-state]');
  const showState = () => state && (state.textContent = control.checked ? T('On') : T('Off'));
  if (isToggle) control.checked = cur === '1';
  else control.value = cur;
  showState();
  control.addEventListener('change', () => {
    const v = isToggle ? (control.checked ? '1' : '0') : control.value;
    set(key, v);
    APPLY[key]?.(v);
    showState();
  });
}

// ---------- Language: the same page in another language ----------

const langSelect = $('[data-language]');
if (langSelect) {
  langSelect.addEventListener('change', () => {
    const opt = langSelect.selectedOptions[0];
    set('lang', langSelect.value); // remembered: pages in the default language open in this one
    location.href = opt.dataset.href + location.pathname.slice(BASE.length) + location.search;
  });
}

// ---------- Detail Card Order ----------

const orderList = $('[data-card-order]');
const DEFAULT_ORDER = $$('li', orderList).map((li) => li.dataset.card);
function readOrder() {
  let saved = [];
  try {
    saved = JSON.parse(get('cardOrder', '[]')) || [];
  } catch {}
  const known = saved.filter((id) => DEFAULT_ORDER.includes(id));
  return [...known, ...DEFAULT_ORDER.filter((id) => !known.includes(id))];
}
function renderOrder(focusId, dir) {
  const byId = Object.fromEntries($$('li', orderList).map((li) => [li.dataset.card, li]));
  const order = readOrder();
  orderList.append(...order.map((id) => byId[id]));
  order.forEach((id, i) => {
    $('[data-move="-1"]', byId[id]).disabled = i === 0;
    $('[data-move="1"]', byId[id]).disabled = i === order.length - 1;
  });
  if (focusId) {
    const b = $(`[data-move="${dir}"]`, byId[focusId]);
    (b.disabled ? $(`[data-move="${-dir}"]`, byId[focusId]) : b).focus();
  }
}
orderList.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-move]');
  if (!b) return;
  const id = b.closest('li').dataset.card;
  const dir = Number(b.dataset.move);
  const order = readOrder();
  const i = order.indexOf(id);
  const j = i + dir;
  if (j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  set('cardOrder', JSON.stringify(order));
  renderOrder(id, dir);
});
renderOrder();

// ---------- Favorite bar summary (the dialog itself is account.js's) ----------

const cfg = JSON.parse($('#atomic-config')?.textContent || '{}');
function renderFavSummary() {
  const el = $('[data-fav-summary]');
  if (!el) return;
  let keys = cfg.favorites?.defaults || [];
  try {
    const saved = JSON.parse(localStorage.getItem('atomic.favoriteBar'));
    if (saved && Array.isArray(saved.keys)) keys = saved.keys;
  } catch {}
  const labels = keys.map((k) => cfg.favorites?.properties.find((p) => p.key === k)?.label).filter(Boolean);
  el.textContent = labels.length ? T('Shown: {list}', { list: labels.join(', ') }) : T('No properties chosen');
}
renderFavSummary();
document.addEventListener('atomic:favorite-bar', renderFavSummary);

// ---------- Buttons ----------

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-action]');
  if (!b) return;
  if (b.dataset.action === 'reset-card-order') {
    set('cardOrder', null);
    renderOrder();
  } else if (b.dataset.action === 'clear-data') {
    const ok = confirm(
      T('Clear everything this website saved on this device?') + '\n\n' +
        T('Settings, notes, the favorite bar, saved tool results and flashcard progress are removed from this browser. What is synced to your account stays there, and you stay signed in.'),
    );
    if (!ok) return;
    const keep = new Set(['atomic.account']); // the sign-in itself is Firebase's; this only keeps the nav label
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('atomic.') && !keep.has(k)) localStorage.removeItem(k);
      sessionStorage.clear();
    } catch {}
    location.reload();
  }
});
