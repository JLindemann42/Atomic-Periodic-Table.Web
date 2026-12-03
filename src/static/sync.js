// The shared account data, as the Android and Windows apps define it. Pure: no Firebase, no DOM.
//
// users/{uid} is co-owned by every platform. These names are wire identifiers shared with
// Android's ProgressDocument.kt and Windows' Atomic.Core/Sync/ProgressDocument.cs; renaming one forks
// the apps' data. The website follows the same rule the apps do: it writes only the fields it owns:
// `notes`, `favoriteBar`, `lastUpdated`, and `entitlements.web` (its own tier, copied from its server lease so the apps can
// show it). Never another platform's tier, and never `entitlements.ultimate`.
//
//   xp, level, streak, streakLastPlay, achievements[], statistics{}   progress (Android/Windows)
//   notes                     "<element_code>text</element_code>..."  element notes (all platforms)
//   study.cards.<skill:element> {s, d, due, last, reps, lapses}       study coach (Atomic-Shared-Data sync/study.md)
//   favorites.{compounds, equations, idealGas, unitConversions}[]     saved tool results
//   chats                     chat history (owned by the apps' chat managers)
//   favoriteBar               { keys: ["ElementAtomicWeight", ...], updatedAt: <ms> }  the element page's favorite bar
//                             (new, introduced by the website; keys are the Windows app's FavoriteProperty keys)
//   entitlements.android / .windows / .web  "free" | "pro" | "pro+"  each platform's own tier, written by that platform
//   entitlements.ultimate     true                                     legacy Ultimate flag, being replaced by the lease
//
// entitlements/{uid} is server-owned (Windows repo backend/, docs/ultimate-sync-plan.md):
//   ultimate: { active, source, productId, verifiedAt, expiresAt }    store-verified Ultimate lease
//   web:      { active, tier: "pro"|"pro+", source, verifiedAt, expiresAt }  Web PRO / PRO+, bought on the website

export const FIELDS = {
  notes: 'notes',
  lastUpdated: 'lastUpdated',
  entitlements: 'entitlements',
  favorites: 'favorites',
  study: 'study',
  chats: 'chats',
  favoriteBar: 'favoriteBar',
};

// ---------- Membership ----------
//
// The apps' rule (EntitlementRules.kt / Entitlement.cs): PRO and PRO+ are purchases from one store and unlock
// that platform only. "Android PRO+" does not unlock Windows, and does not unlock the website. PRO+ Ultimate is
// the one product that crosses platforms: it activates PRO+ everywhere, the website included.
// The website's own purchases are Web PRO and Web PRO+, recorded server-side in entitlements/{uid}.web.

export const WIRE = { free: 'free', pro: 'pro', proPlus: 'pro+' };
const RANK = { free: 0, pro: 1, 'pro+': 2 };
/** Wire tier ("pro+") to the website's plan id (src/tiers.mjs). */
const PLAN = { free: 'free', pro: 'pro', 'pro+': 'pro_plus' };

const wire = (v) => (v === 'pro' || v === 'pro+' ? v : 'free');
/** "PRO", "PRO+", or null for free, as the apps name a tier. */
export const tierName = (w) => (w === 'pro+' ? 'PRO+' : w === 'pro' ? 'PRO' : null);

const millis = (t) =>
  t == null ? null : typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : Date.parse(t) || null;

/** A lease counts while it is active and not past expiresAt (offline-tolerant, docs/ultimate-sync-plan.md). */
export function leaseValid(lease, now = Date.now()) {
  if (!lease || lease.active !== true) return false;
  const exp = millis(lease.expiresAt);
  return exp == null || now < exp;
}

/**
 * What the user owns on each platform, and what that means on the website.
 *
 * @param userDoc  users/{uid} data, or null. entitlements.android / .windows are each app's own store tier,
 *                 written by that app; entitlements.web is the website's, written by this site from its lease.
 * @param entDoc   entitlements/{uid} data, or null: server-written leases for Ultimate and for web purchases.
 * @returns {{
 *   plan: string,                       website plan id: 'free' | 'pro' | 'pro_plus' | 'pro_plus_ultimate'
 *   platforms: { android, windows, web },  wire tiers, null when that platform has never reported one
 *   ultimate: boolean, ultimateVerified: boolean, ultimateExpires: number|null,
 *   webLease: boolean                   true when the web tier comes from a valid server lease
 * }}
 */
export function membership(userDoc, entDoc, { now = Date.now() } = {}) {
  const ent = (userDoc && userDoc[FIELDS.entitlements]) || {};
  const lease = entDoc && entDoc.ultimate;
  const ultimateVerified = leaseValid(lease, now);
  const ultimate = ultimateVerified || ent.ultimate === true;
  const webLeaseDoc = entDoc && entDoc.web;
  const webLease = leaseValid(webLeaseDoc, now) && RANK[webLeaseDoc.tier] > 0;
  const web = webLease ? webLeaseDoc.tier : 'free';

  return {
    plan: ultimate ? 'pro_plus_ultimate' : PLAN[web],
    platforms: {
      android: ent.android == null ? null : wire(ent.android),
      windows: ent.windows == null ? null : wire(ent.windows),
      web,
    },
    ultimate,
    ultimateVerified,
    ultimateExpires: lease ? millis(lease.expiresAt) : null,
    webLease,
  };
}

/**
 * The value a platform's licence row shows, as on the Android user page: "PRO+ Ultimate" on every row for an
 * Ultimate owner, "Not synced yet" for a platform that has never reported, otherwise "PRO", "PRO+" or "FREE".
 */
export function licenceLabel(m, platform) {
  if (m.ultimate) return 'PRO+ Ultimate';
  const w = m.platforms[platform];
  if (w == null) return 'Not synced yet';
  return tierName(w) || 'FREE';
}

// ---------- Achievements (Android AchievementModel.kt) ----------

export const ACHIEVEMENTS = [
  [1, "It's a start!", 'Open information about elements 10 times', 10],
  [2, 'Chemical Junior Certified!', 'Open information about elements 100 times', 100],
  [3, 'Chemical Professional Certified!', 'Open information about elements 1000 times', 1000],
  [4, 'Chemical Obsession Certified!', 'Open information about elements 10000 times', 10000],
  [5, 'Master of Table Manners!', 'Open different tables a 1000 times', 1000],
  [6, 'Starting to get a hang of stuff!', 'Enter the dictionary 50 times', 50],
  [7, 'Element of Surprise!', 'Open a random element from the random button', 1],
  [8, 'Your own search engine', 'Search 1000 times in the app', 1000],
  [101001, 'Perfect Game', 'Get all questions correct in a game', 1],
  [101002, 'Quiz Enthusiast', 'Play 10 games', 10],
  [101003, 'Quiz Master', 'Play 100 games', 100],
  [101004, 'Getting the hang of it', 'Play 500 games', 500],
].map(([id, title, description, max]) => ({ id, title, description, max }));

/** Every achievement with its synced progress, most complete first (as the Android list sorts). */
export function achievementsWithProgress(userDoc) {
  const synced = new Map();
  for (const a of Array.isArray(userDoc?.achievements) ? userDoc.achievements : []) {
    const id = Number(a?.id);
    if (Number.isFinite(id)) synced.set(id, a);
  }
  const list = ACHIEVEMENTS.map((a) => {
    const s = synced.get(a.id);
    const max = Number(s?.maxProgress) || a.max;
    return { ...a, max, progress: Math.min(Number(s?.progress) || 0, max) };
  });
  // Achievements another build added that this list doesn't know yet, by the title they were synced with.
  for (const [id, s] of synced) {
    if (!ACHIEVEMENTS.some((a) => a.id === id) && s.title) {
      const max = Number(s.maxProgress) || 1;
      list.push({ id, title: s.title, description: '', max, progress: Math.min(Number(s.progress) || 0, max) });
    }
  }
  return list.sort((x, y) => y.progress / y.max - x.progress / x.max);
}

// ---------- Notes (port of NotesCodec.kt / NotesCodec.cs) ----------

const ENTRY = /<([^>]+)>([\s\S]*?)<\/\1>/g;

/** "<code>text</code>..." to { code: text }. Unparseable text is ignored. */
export function parseNotes(blob) {
  const out = {};
  if (!blob) return out;
  for (const m of String(blob).matchAll(ENTRY)) out[m[1]] = m[2] ?? '';
  return out;
}

/** { code: text } to a blob, sorted by code so identical notes give identical strings on every device. */
export function formatNotes(map) {
  return Object.keys(map)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((code) => `<${code}>${map[code]}</${code}>`)
    .join('');
}

/** Per element, the longer note wins; a note on one side only is kept (absence is not a deletion). */
export function mergeNotes(local, cloud) {
  if (!cloud) return local || '';
  if (!local) return cloud;
  const a = parseNotes(local);
  const b = parseNotes(cloud);
  const merged = {};
  for (const code of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const l = a[code] ?? '';
    const c = b[code] ?? '';
    merged[code] = l.length >= c.length ? l : c;
  }
  return formatNotes(merged);
}

/** A note's text must not contain its own closing tag, or the blob stops parsing on every device. */
export function sanitizeNote(code, text) {
  return String(text).split(`</${code}>`).join('');
}

// ---------- Favorite bar ----------
//
// users/{uid}.favoriteBar = { keys: string[], updatedAt: epoch ms }. The list is one choice, so it is merged
// whole: the newer edit wins, and on a tie the cloud's (as study cards tie-break to the cloud). A device that has
// never edited the bar has updatedAt 0, so it adopts the account's choice instead of overwriting it with defaults.

export function normalizeFavoriteBar(v) {
  if (!v || !Array.isArray(v.keys)) return null;
  const keys = [...new Set(v.keys.filter((k) => typeof k === 'string' && k))];
  const updatedAt = Number(v.updatedAt) || 0;
  return { keys, updatedAt };
}

export function mergeFavoriteBar(local, cloud) {
  const l = normalizeFavoriteBar(local);
  const c = normalizeFavoriteBar(cloud);
  if (!c) return l;
  if (!l) return c;
  return l.updatedAt > c.updatedAt ? l : c;
}

// ---------- Summaries for the account page ----------

const FAVORITE_KINDS = [
  ['compounds', 'Saved compounds'],
  ['equations', 'Balanced equations'],
  ['idealGas', 'Ideal gas results'],
  ['unitConversions', 'Unit conversions'],
];

export function summarize(userDoc, now = Date.now()) {
  const d = userDoc || {};
  const stats = d.statistics || {};
  const achievements = Array.isArray(d.achievements) ? d.achievements : [];
  const cards = (d.study && d.study.cards) || {};
  const cardList = Object.values(cards).filter((c) => c && typeof c === 'object');
  const fav = d.favorites || {};
  const chats = d.chats;
  const chatCount = Array.isArray(chats) ? chats.length : chats && typeof chats === 'object' ? Object.keys(chats).length : 0;
  return {
    progress: {
      level: d.level ?? 1,
      xp: d.xp ?? 0,
      streak: d.streak ?? 0,
      elementsOpened: stats['1'] ?? 0,
      calculations: stats['2'] ?? 0,
      searches: stats['3'] ?? 0,
      achievements: achievements.filter((a) => a && a.maxProgress && a.progress >= a.maxProgress).length,
    },
    notes: Object.values(parseNotes(d.notes)).filter((t) => t.trim()).length,
    study: { cards: cardList.length, due: cardList.filter((c) => typeof c.due === 'number' && c.due <= now).length },
    favorites: FAVORITE_KINDS.map(([key, label]) => ({
      key,
      label,
      count: Array.isArray(fav[key]) ? fav[key].filter((i) => i && !i.deleted).length : 0,
    })),
    chats: chatCount,
    lastUpdated: millis(d.lastUpdated),
  };
}
