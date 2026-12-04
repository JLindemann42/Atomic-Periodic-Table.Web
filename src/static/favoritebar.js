// The Favorite Bar page (src/pages/favoritebar.mjs), as Android's FavoritePageActivity: each checkbox pins a
// property to the bar above the element overview. The choice is stored as the element pages' pencil stores it,
// localStorage "atomic.favoriteBar" = { keys, updatedAt }, and account.js syncs it (users/{uid}.favoriteBar).
// PRO properties can be chosen with PRO only, as in the apps.
import { T } from './i18n.js';
import { hasAnyPro, onAccount, getAccount } from './state.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const page = $('[data-favbar-page]');
const KEY = 'atomic.favoriteBar';
const cfg = JSON.parse($('#atomic-config')?.textContent || '{}');
const order = (cfg.favorites?.properties || []).map((p) => p.key);
const defaults = cfg.favorites?.defaults || [];

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (v && Array.isArray(v.keys)) return v;
  } catch {}
  return { keys: defaults.slice(), updatedAt: 0 };
}

function save(keys) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ keys, updatedAt: Date.now() }));
  } catch {}
  document.dispatchEvent(new CustomEvent('atomic:favorite-bar')); // account.js syncs it
}

function status() {
  const el = $('[data-fav-status]', page);
  const acc = getAccount();
  el.textContent = hasAnyPro()
    ? T('Synced with your account.')
    : acc.signedIn
      ? T('Saved on this device. Syncing needs Web PRO or PRO+ Ultimate.')
      : T('Saved on this device. Sign in with PRO to sync with your apps.');
}

function render() {
  const chosen = new Set(load().keys);
  const pro = hasAnyPro();
  for (const cb of $$('[data-fav-key]', page)) {
    const locked = cb.hasAttribute('data-pro') && !pro;
    cb.disabled = locked;
    cb.checked = chosen.has(cb.value) && !locked;
    cb.closest('label').classList.toggle('disabled', locked);
  }
  status();
}

if (page) {
  page.addEventListener('change', (ev) => {
    const cb = ev.target.closest('[data-fav-key]');
    if (!cb) return;
    const current = load().keys;
    const picked = new Set(current);
    if (cb.checked) picked.add(cb.value);
    else picked.delete(cb.value);
    // In the page's order; keys from a newer app version are kept at the end.
    const known = order.filter((k) => picked.has(k));
    const unknown = current.filter((k) => !order.includes(k));
    save([...known, ...unknown]);
  });
  page.addEventListener('click', (ev) => {
    if (!ev.target.closest('[data-action="reset-favorites"]')) return;
    save(defaults.slice());
    render();
  });
  onAccount(render);
  document.addEventListener('atomic:favorites-synced', render);
  render();
}
