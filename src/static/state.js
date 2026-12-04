// Shared state between account.js (sign-in, plans, sync) and the tools: the current plan, saved favorites and
// flashcard progress. Everything here is local to this device; account.js merges it with the account.

import { emptyActivity, recordInto, recordPlayInto } from './sync.js';

const read = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v == null ? d : v;
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

// ---------- Plan ----------
// { signedIn, plan: 'free' | 'pro' | 'pro_plus' | 'pro_plus_ultimate', rank }. account.js publishes it; before it
// does (or without an account), the last known plan from this device is used.

const RANK = { free: 0, pro: 1, pro_plus: 2, pro_plus_ultimate: 3 };
let account = (() => {
  const cached = read('atomic.account', null);
  const plan = cached && cached.plan in RANK ? cached.plan : 'free';
  return { signedIn: Boolean(cached), plan, rank: RANK[plan] };
})();

export const getAccount = () => account;
/** Any PRO plan: saving favorites, syncing (SettingsStore.HasAnyPro). */
export const hasAnyPro = () => account.rank >= 1;
/** PRO+ or Ultimate: PRO+ flashcard games, unlimited lives (SettingsStore.IsProPlusUser). */
export const hasProPlus = () => account.rank >= 2;

export function publishAccount(next) {
  account = { ...next, rank: RANK[next.plan] ?? 0 };
  document.dispatchEvent(new CustomEvent('atomic:account', { detail: account }));
}
export const onAccount = (cb) => document.addEventListener('atomic:account', (e) => cb(e.detail));

// ---------- Favorites ----------
// { compounds: [...], equations: [...], idealGas: [...], unitConversions: [...] }, items as sync.js reads them:
// { key, value, updatedAt, deleted, raw }.

const FAV_KEY = 'atomic.favorites';
export const loadFavorites = () => read(FAV_KEY, {});
export const saveAllFavorites = (all) => write(FAV_KEY, all);

export function liveFavorites(kind) {
  return (loadFavorites()[kind] || []).filter((i) => !i.deleted).sort((a, b) => b.updatedAt - a.updatedAt);
}

function setFavorite(kind, key, value, deleted) {
  const all = loadFavorites();
  const list = (all[kind] || []).filter((i) => i.key !== key);
  const old = (all[kind] || []).find((i) => i.key === key);
  list.push({ key, value, updatedAt: Date.now(), deleted, raw: old ? old.raw : undefined });
  all[kind] = list;
  saveAllFavorites(all);
  document.dispatchEvent(new CustomEvent('atomic:favorites-local', { detail: { kind } }));
}
export const addFavorite = (kind, key, value) => setFavorite(kind, key, value, false);
/** A removal is kept as a record so it reaches the other devices (FavoritesDocument). */
export const removeFavorite = (kind, key) => setFavorite(kind, key, '', true);
export const onFavoritesChanged = (cb) => {
  document.addEventListener('atomic:favorites-local', cb);
  document.addEventListener('atomic:favorites-synced', cb);
};

// ---------- Activity (achievements, statistics, streak) ----------
// What this device did, recorded as the Windows app records it (AchievementStore.Record, ProgressStore.RecordPlay).
// account.js shows it with the account's and syncs it for PRO users.

const ACTIVITY_KEY = 'atomic.activity';
export const loadActivity = () => ({ ...emptyActivity(), ...read(ACTIVITY_KEY, {}) });
function saveActivity(a) {
  write(ACTIVITY_KEY, a);
  document.dispatchEvent(new CustomEvent('atomic:progress-local'));
}
/** Records one use: elementOpened, tableOpened, dictionaryOpened, randomElement, search, calculation, gamePlayed, perfectGame. */
export const recordActivity = (trigger, amount = 1) => saveActivity(recordInto(loadActivity(), trigger, amount));
/** A finished game: the day counts for the streak. */
export const recordPlay = () => saveActivity(recordPlayInto(loadActivity()));
export const replaceActivity = (a) => write(ACTIVITY_KEY, a);

// ---------- Flashcard progress ----------
// { xp, games, lives, lastRefill (ms), lastQuizXp }

const PROGRESS_KEY = 'atomic.progress';
export const loadProgress = () => ({ xp: 0, games: 0, lives: null, lastRefill: null, lastQuizXp: 0, ...read(PROGRESS_KEY, {}) });
export function saveProgress(p) {
  write(PROGRESS_KEY, p);
  document.dispatchEvent(new CustomEvent('atomic:progress-local'));
}
