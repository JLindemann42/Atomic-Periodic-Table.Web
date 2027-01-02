// Shared state between account.js (sign-in, plans, sync) and the tools: the current plan, saved favorites and
// flashcard progress. Everything here is local to this device; account.js merges it with the account.

import { emptyActivity, recordInto, recordPlayInto, xpBonusPercent } from './sync.js';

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

/** The XP bonus unlocked so far, in percent (XpManager.getXpBonusMultiplier). */
export const xpBonus = () => xpBonusPercent(loadProgress().xp, hasProPlus());
/** What a game's XP comes to with a bonus of `percent` (XpManager.addGameXp). */
export const withBonus = (amount, percent = xpBonus()) => Math.round((amount * (100 + percent)) / 100);

// ---------- Learning Games played (PlayedGames.kt) ----------
// When each game was last played, epoch ms by category key, shared with the apps as users/{uid}.gamesPlayed. Learn
// suggests the next game from it: the first one not played yet, or the one played longest ago.

const PLAYED_KEY = 'atomic.playedGames';
export const loadPlayed = () => read(PLAYED_KEY, {});
export const replacePlayed = (m) => write(PLAYED_KEY, m);
export function recordPlayed(key, now = Date.now()) {
  write(PLAYED_KEY, { ...loadPlayed(), [key]: now });
  document.dispatchEvent(new CustomEvent('atomic:progress-local'));
}
/** Each game's later play, whichever side it comes from; anything that is not a time is dropped. */
export function mergePlayed(a, b) {
  const out = {};
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const v = Math.max(Number((a || {})[k]) || 0, Number((b || {})[k]) || 0);
    if (v > 0) out[k] = v;
  }
  return out;
}
export const playedDiffers = (merged, cloud) => Object.keys(merged).some((k) => Number((cloud || {})[k]) !== merged[k]);

// ---------- Exam scores (ExamManager.kt) ----------
// The best share of right answers per exam, in percent, shared with the apps as users/{uid}.examScores.

const EXAM_KEY = 'atomic.examScores';
export const loadExams = () => read(EXAM_KEY, {});
export const replaceExams = (m) => write(EXAM_KEY, m);
/** Only an improvement is stored, so a bad retake cannot undo a pass (ExamManager.recordResult). */
export function recordExam(key, correct, total) {
  if (!total) return;
  const scores = loadExams();
  const percent = Math.floor((correct * 100) / total);
  if (percent <= (scores[key] ?? -1)) return;
  write(EXAM_KEY, { ...scores, [key]: percent });
  document.dispatchEvent(new CustomEvent('atomic:progress-local'));
}

// ---------- Ask Atomic's chat history ----------
// [{ id, title, timestamp, language, messages: [{ id, text, isFromUser, timestamp, extras? }] }], newest first, the
// shape of users/{uid}.chats (ChatHistoryDocument.cs), so the apps and the website share one history. account.js
// syncs it for signed-in PRO users; `extras` is this website's tables, cards and links for a message.
export const MAX_CHATS = 20;
export const loadChats = () => read('atomic.ai.chats', []);
export function saveChats(list, quiet = false) {
  write('atomic.ai.chats', list.slice().sort((a, b) => b.timestamp - a.timestamp).slice(0, MAX_CHATS));
  if (!quiet) document.dispatchEvent(new CustomEvent('atomic:chats-local'));
}
/** ChatHistoryDocument.Merge: by id, the newer one (or the longer one at the same time) wins; 20 newest kept. */
export function mergeChats(local, cloud) {
  const byId = new Map();
  const loose = [];
  for (const s of cloud || []) (s && s.id ? byId.set(s.id, s) : s && loose.push(s));
  for (const s of local || []) {
    if (!s.id) { loose.push(s); continue; }
    const theirs = byId.get(s.id);
    const mine = !theirs || (s.timestamp !== theirs.timestamp ? s.timestamp > theirs.timestamp : (s.messages || []).length > (theirs.messages || []).length);
    byId.set(s.id, mine ? s : theirs);
  }
  return [...byId.values(), ...loose].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, MAX_CHATS);
}
export const chatsDiffer = (a, b) => (a || []).map((s) => `${s.id}|${s.timestamp}|${(s.messages || []).length}`).join() !== [...(b || [])].sort((x, y) => (y.timestamp || 0) - (x.timestamp || 0)).slice(0, MAX_CHATS).map((s) => `${s.id}|${s.timestamp}|${(s.messages || []).length}`).join();
