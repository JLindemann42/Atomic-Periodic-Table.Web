// The shared account data, as the Android and Windows apps define it. Pure: no Firebase, no DOM.
//
// users/{uid} is co-owned by every platform. These names are wire identifiers shared with
// Android's ProgressDocument.kt and Windows' Atomic.Core/Sync/ProgressDocument.cs; renaming one forks
// the apps' data. The website follows the same rule the apps do: it writes only the fields it owns:
// `notes`, `favoriteBar`, `lastUpdated`, and `entitlements.web` (its own tier, copied from its server lease so the apps can
// show it). Never another platform's tier, and never `entitlements.ultimate`.
//
//   xp, level, streak, streakLastPlay, achievements[], statistics{}   progress (Android/Windows)
//   examScores.<exam key>     best share of right answers, in percent (all platforms)
//   gamesCompleted            Learning Games played to the end (all platforms)
//   gamesPlayed.<category>    when each Learning Game was last played, epoch ms (all platforms)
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

// Texts shown to users are marked _T('…') and translated where they are shown (account.js, T()).
const _T = (s) => s;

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
 * @param userDoc  users/{uid} data, or null. entitlements.android / .windows / .ios are each app's own store tier (.ios is iPhone, iPad and Mac),
 *                 written by that app; entitlements.web is the website's, written by this site from its lease.
 * @param entDoc   entitlements/{uid} data, or null: server-written leases for Ultimate and for web purchases.
 * @returns {{
 *   plan: string,                       website plan id: 'free' | 'pro' | 'pro_plus' | 'pro_plus_ultimate'
 *   platforms: { android, windows, ios, web },  wire tiers, null when that platform has never reported one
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
  // The website's purchases are registered in users/{uid}.entitlements.web, as each app registers its own store's
  // (see account.js, recordPurchase). A server lease, where one exists, counts too; the higher wins.
  const docWeb = wire(ent.web);
  const leaseWeb = webLease ? webLeaseDoc.tier : 'free';
  const web = RANK[leaseWeb] > RANK[docWeb] ? leaseWeb : docWeb;

  return {
    plan: ultimate ? 'pro_plus_ultimate' : PLAN[web],
    platforms: {
      android: ent.android == null ? null : wire(ent.android),
      windows: ent.windows == null ? null : wire(ent.windows),
      ios: ent.ios == null ? null : wire(ent.ios),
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
  if (w == null) return _T('Not synced yet');
  return tierName(w) || _T('FREE');
}

// ---------- Achievements (Android AchievementModel.kt) ----------

export const ACHIEVEMENTS = [
  [1, _T("It's a start!"), _T('Open information about elements 10 times'), 10],
  [2, _T('Chemical Junior Certified!'), _T('Open information about elements 100 times'), 100],
  [3, _T('Chemical Professional Certified!'), _T('Open information about elements 1000 times'), 1000],
  [4, _T('Chemical Obsession Certified!'), _T('Open information about elements 10000 times'), 10000],
  [5, _T('Master of Table Manners!'), _T('Open different tables a 1000 times'), 1000],
  [6, _T('Starting to get a hang of stuff!'), _T('Enter the dictionary 50 times'), 50],
  [7, _T('Element of Surprise!'), _T('Open a random element from the random button'), 1],
  [8, _T('Your own search engine'), _T('Search 1000 times in the app'), 1000],
  [101001, _T('Perfect Game'), _T('Get all questions correct in a game'), 1],
  [101002, _T('Quiz Enthusiast'), _T('Play 10 games'), 10],
  [101003, _T('Quiz Master'), _T('Play 100 games'), 100],
  [101004, _T('Getting the hang of it'), _T('Play 500 games'), 500],
].map(([id, title, description, max]) => ({ id, title, description, max }));

/** Every achievement with its synced progress, most complete first (as the Android list sorts). */
export function achievementsWithProgress(userDoc, local = null) {
  const synced = new Map();
  for (const a of Array.isArray(userDoc?.achievements) ? userDoc.achievements : []) {
    const id = Number(a?.id);
    if (Number.isFinite(id)) synced.set(id, a);
  }
  const list = ACHIEVEMENTS.map((a) => {
    const s = synced.get(a.id);
    const max = Number(s?.maxProgress) || a.max;
    return { ...a, max, progress: Math.min(Math.max(Number(s?.progress) || 0, Number(local?.achievements?.[a.id]) || 0), max) };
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

// ---------- Activity: achievements, usage statistics and the streak (Windows AchievementStore, StreakMath) ----------
//
// Kept on the device as { achievements: { id: progress }, statistics: { "1": n, "2": n, "3": n }, streak, best,
// lastPlay: "yyyy-MM-dd" } and merged with users/{uid} as the apps do (ProgressMerge): the larger progress and
// statistic win, and the streaks are joined (mergeStreak). Achievement ids another build added are carried through untouched.

/** Which achievements a trigger advances (Atomic.Core Achievements.cs), and the statistic it counts. */
export const ACHIEVEMENT_TRIGGERS = {
  elementOpened: { ids: [1, 2, 3, 4], statistic: '1' },
  tableOpened: { ids: [5] },
  dictionaryOpened: { ids: [6] },
  randomElement: { ids: [7] },
  search: { ids: [8], statistic: '3' },
  calculation: { ids: [], statistic: '2' },
  gamePlayed: { ids: [101002, 101003, 101004] },
  perfectGame: { ids: [101001] },
};
export const emptyActivity = () => ({ achievements: {}, statistics: {}, streak: 0, best: 0, lastPlay: null });

/** AchievementStore.Record: each achievement of the trigger moves up to its goal; the statistic just counts. */
export function recordInto(activity, trigger, amount = 1) {
  const t = ACHIEVEMENT_TRIGGERS[trigger];
  const a = { ...emptyActivity(), ...activity, achievements: { ...(activity?.achievements || {}) }, statistics: { ...(activity?.statistics || {}) } };
  if (!t || !(amount > 0)) return a;
  for (const id of t.ids) {
    const goal = ACHIEVEMENTS.find((x) => x.id === id)?.max ?? Infinity;
    a.achievements[id] = Math.min((a.achievements[id] || 0) + amount, goal);
  }
  if (t.statistic) a.statistics[t.statistic] = (a.statistics[t.statistic] || 0) + amount;
  return a;
}

export const dayOf = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const parseDay = (day) => (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(day + 'T00:00:00') : null);
const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

/** StreakMath.Record: a game finished today; the streak grows when the last one was yesterday, else starts over. */
export function recordPlayInto(activity, today = new Date()) {
  const a = { ...emptyActivity(), ...activity };
  const key = dayOf(today);
  if (a.lastPlay === key) return a;
  const last = parseDay(a.lastPlay);
  const streak = last && daysBetween(last, today) === 1 ? (a.streak || 0) + 1 : 1;
  return { ...a, streak, best: Math.max(a.best || 0, streak), lastPlay: key };
}

/** StreakMath.CurrentStreak: the stored streak still counts today and the day after the last play. */
export function currentStreak(streak, lastPlay, today = new Date()) {
  const last = parseDay(lastPlay);
  if (!(streak > 0) || !last) return 0;
  const days = daysBetween(last, today);
  return days === 0 || days === 1 ? streak : 0;
}

/**
 * StreakMath.Merge: two devices' streaks as one. A streak is the run of days up to its last play, so where the two
 * runs overlap or follow on from each other they are one run, and otherwise the later one stands alone. The larger of
 * the two must not simply win: a streak that ended long ago would come back the next time a game is played.
 */
export function mergeStreak(a, b) {
  const [da, db] = [parseDay(a.lastPlay), parseDay(b.lastPlay)];
  if (!da || !db) return da ? { streak: a.streak || 0, lastPlay: a.lastPlay } : db ? { streak: b.streak || 0, lastPlay: b.lastPlay } : { streak: 0, lastPlay: null };
  const [late, early, gap] = da >= db ? [a, b, daysBetween(db, da)] : [b, a, daysBetween(da, db)];
  const streak = early.streak > 0 && gap <= late.streak ? Math.max(late.streak, early.streak + gap) : late.streak || 0;
  return { streak, lastPlay: late.lastPlay };
}

/**
 * ProgressMerge for the activity: this device's and the account's, merged. Returns the merged local activity and the
 * account fields to write (achievements in the apps' array form, statistics, streak, streakLastPlay), with write = true
 * when the account is behind.
 */
export function mergeActivity(local, doc) {
  const l = { ...emptyActivity(), ...local };
  const cloudList = Array.isArray(doc?.achievements) ? doc.achievements.filter((x) => x && Number.isFinite(Number(x.id))) : [];
  const cloudStats = doc?.statistics && typeof doc.statistics === 'object' ? doc.statistics : {};
  let write = false;
  const achievements = { ...l.achievements };
  const list = [];
  const seen = new Set();
  for (const c of cloudList) {
    const id = Number(c.id);
    seen.add(id);
    const mine = Number(l.achievements[id]) || 0;
    const theirs = Number(c.progress) || 0;
    const known = ACHIEVEMENTS.find((x) => x.id === id);
    if (mine > theirs) write = true;
    achievements[id] = Math.max(mine, theirs);
    list.push({ ...c, id, progress: Math.max(mine, theirs), maxProgress: Math.max(Number(c.maxProgress) || 0, known?.max || 0), title: c.title || known?.title || '' });
  }
  for (const a of ACHIEVEMENTS) {
    if (seen.has(a.id)) continue;
    const mine = Number(l.achievements[a.id]) || 0;
    if (mine > 0) write = true;
    list.push({ id: a.id, title: a.title, progress: mine, maxProgress: a.max });
  }
  const statistics = {};
  for (const k of new Set([...Object.keys(cloudStats), ...Object.keys(l.statistics)])) {
    const mine = Number(l.statistics[k]) || 0;
    const theirs = Number(cloudStats[k]) || 0;
    if (mine > theirs) write = true;
    statistics[k] = Math.max(mine, theirs);
  }
  const cloudStreak = Number(doc?.streak) || 0;
  const cloudLast = doc?.streakLastPlay || null;
  const { streak, lastPlay } = mergeStreak({ streak: l.streak || 0, lastPlay: l.lastPlay }, { streak: cloudStreak, lastPlay: cloudLast });
  if (lastPlay && (streak !== cloudStreak || lastPlay !== cloudLast)) write = true;
  return {
    local: { achievements, statistics, streak, best: Math.max(l.best || 0, streak), lastPlay },
    fields: { achievements: list, statistics, streak, streakLastPlay: lastPlay },
    write,
  };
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

const FAVORITE_LABELS = [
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
    favorites: FAVORITE_LABELS.map(([key, label]) => ({
      key,
      label,
      count: Array.isArray(fav[key]) ? fav[key].filter((i) => i && !i.deleted).length : 0,
    })),
    chats: chatCount,
    lastUpdated: millis(d.lastUpdated),
  };
}

// ---------- Saved tool results (FavoritesDocument.kt / FavoritesDocument.cs) ----------
//
// users/{uid}.favorites.{compounds, equations, idealGas, unitConversions}: arrays of maps with a key field, a value
// field, updatedAt (epoch ms) and deleted. Per key the newer updatedAt wins; a removal is kept as a deleted record so
// it reaches the other devices, and expires after 180 days; at most 200 live items per kind. Fields this build does not
// know are carried through (raw). Unit conversions have no single key field: their key is category, units and input.

export const FAVORITE_WIRE = {
  compounds: ['formula', 'molarMass'],
  equations: ['input', 'balanced'],
  idealGas: ['summary', 'result'],
  unitConversions: null,
};
export const FAVORITE_KINDS = Object.keys(FAVORITE_WIRE);
const SEP = '\u001F';
const TOMBSTONE_MS = 180 * 24 * 60 * 60 * 1000;
const MAX_PER_KIND = 200;

export const unitConversionKey = (category, fromUnit, toUnit, inputValue) => [category, fromUnit, toUnit, String(inputValue)].join(SEP);
export function parseUnitConversionKey(key) {
  const p = String(key).split(SEP);
  return p.length === 4 && Number.isFinite(Number(p[3])) ? { category: p[0], fromUnit: p[1], toUnit: p[2], inputValue: Number(p[3]) } : null;
}

function readItem(kind, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const updatedAt = Number(raw.updatedAt) || 0;
  const deleted = raw.deleted === true;
  if (kind === 'unitConversions') {
    const input = Number(raw.inputValue);
    const out = Number(raw.convertedValue);
    return {
      key: Number.isFinite(input) && raw.inputValue != null ? unitConversionKey(raw.category ?? '', raw.fromUnit ?? '', raw.toUnit ?? '', input) : '',
      value: Number.isFinite(out) && raw.convertedValue != null ? String(out) : '',
      updatedAt, deleted, raw,
    };
  }
  const [k, v] = FAVORITE_WIRE[kind];
  return { key: typeof raw[k] === 'string' ? raw[k] : '', value: typeof raw[v] === 'string' ? raw[v] : '', updatedAt, deleted, raw };
}

/** users/{uid}.favorites → { kind: items } */
export function readFavorites(field) {
  const out = {};
  for (const kind of FAVORITE_KINDS) {
    const list = field && Array.isArray(field[kind]) ? field[kind] : [];
    out[kind] = list.map((r) => readItem(kind, r)).filter(Boolean);
  }
  return out;
}

/** One kind's items → the array to write, keeping unknown fields. */
export function writeFavorites(kind, items) {
  return items.map((it) => {
    const m = { ...(it.raw || {}) };
    if (kind === 'unitConversions') {
      const p = parseUnitConversionKey(it.key);
      if (p) Object.assign(m, p);
      const n = Number(it.value);
      if (it.value !== '' && Number.isFinite(n)) m.convertedValue = n;
    } else {
      const [k, v] = FAVORITE_WIRE[kind];
      m[k] = it.key;
      m[v] = it.value;
    }
    m.updatedAt = it.updatedAt;
    m.deleted = it.deleted;
    return m;
  });
}

export function mergeFavorites(local, cloud, now = Date.now()) {
  const byKey = new Map();
  const unmatched = [];
  for (const t of cloud || []) (t.key ? byKey.set(t.key, t) : unmatched.push(t));
  for (const m of local || []) {
    if (!m.key) continue;
    const t = byKey.get(m.key);
    byKey.set(m.key, !t ? m : m.updatedAt >= t.updatedAt ? { ...m, raw: m.raw || t.raw } : t);
  }
  const all = [...byKey.values(), ...unmatched];
  const order = (a, b) => b.updatedAt - a.updatedAt || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const live = all.filter((i) => !i.deleted).sort(order).slice(0, MAX_PER_KIND);
  const removed = all.filter((i) => i.deleted && i.updatedAt >= now - TOMBSTONE_MS).sort(order);
  return [...live, ...removed];
}

const signature = (f) => `${f.key}${SEP}${f.value}${SEP}${f.updatedAt}${f.deleted ? SEP + 'x' : ''}`;
export const favoritesDiffer = (a, b) => (a || []).map(signature).sort().join('\n') !== (b || []).map(signature).sort().join('\n');

// ---------- XP (XpTable.cs) ----------
// Level 1-21 authored, then each level costs 2% more than the last, up to level 100. users/{uid}.xp and .level.

const XP_AUTHORED = [0, 90, 180, 270, 360, 495, 630, 765, 900, 1050, 1275, 1500, 1725, 1950, 2175, 2550, 2925, 3300, 3675, 4050, 4575];
export function xpForLevel(level) {
  if (level <= 1) return 0;
  if (level - 1 < XP_AUTHORED.length) return XP_AUTHORED[level - 1];
  const extra = level - XP_AUTHORED.length;
  return Math.round(XP_AUTHORED[XP_AUTHORED.length - 1] + (600 * (Math.pow(1.02, extra) - 1)) / 0.02);
}
export function levelForXp(xp) {
  let level = 1;
  while (level < 100 && xpForLevel(level + 1) <= xp) level++;
  return level;
}

// ---------- XP bonuses (BonusTrack.kt / BonusTrack.cs) ----------
// Reaching one of these levels adds 5% to the XP every game gives from then on, with PRO+. They follow from the level
// and the plan, here and in the apps.

export const BONUS_LEVELS = [10, 15, 20, 30, 40];
export const BONUS_PERCENT = 5;
const TRACK_STOPS = 4;

/** The bonus this much XP has unlocked, in percent. 0 without PRO+. */
export function xpBonusPercent(xp, plus) {
  if (!plus) return 0;
  const level = levelForXp(xp);
  return BONUS_LEVELS.filter((l) => l <= level).length * BONUS_PERCENT;
}

/**
 * The stretch of levels up to the next bonus, or null when none is left: { stops, position }. `stops` are the levels
 * to mark, ending at the bonus level; `position` is how far along them the user is, counted in stops (1.5 is halfway
 * between the second and the third).
 */
export function bonusTrack(xp) {
  const level = levelForXp(xp);
  const bonusLevel = BONUS_LEVELS.find((l) => l > level);
  if (!bonusLevel) return null;
  // Starts at the current level, but close to the bonus it stays put, so the last levels fill up instead of the track
  // shrinking to a single gap.
  const gaps = TRACK_STOPS - 1;
  const start = Math.max(1, Math.min(level, bonusLevel - gaps));
  const stops = Array.from({ length: TRACK_STOPS }, (_, i) => start + Math.floor(((bonusLevel - start) * i) / gaps));
  const passed = stops.findLastIndex((s) => s <= level);
  const from = xpForLevel(stops[passed]);
  return { stops, position: passed + (xp - from) / (xpForLevel(stops[passed + 1]) - from) };
}

/**
 * XP earned here since the last sync is added to the account's, so XP earned in the apps meanwhile is kept.
 * local: { xp, syncedXp }; returns { xp, level, write } where write says whether the account needs updating.
 */
export function mergeXp(local, cloudXp, cloudLevel) {
  const cloud = Number(cloudXp) || 0;
  const pending = Math.max(0, (Number(local.xp) || 0) - (Number(local.syncedXp) || 0));
  const xp = cloud + pending;
  const level = Math.max(Number(cloudLevel) || 1, levelForXp(xp));
  return { xp, level, write: pending > 0 };
}

/**
 * Games finished here since the last sync, added to the account's (ProgressMerge.mergeCounter). Before the first sync
 * that counts them there is no telling which ones the account has already, so the larger number stands.
 */
export function mergeGames(local, cloudGames) {
  const cloud = Number(cloudGames) || 0;
  const mine = Number(local.games) || 0;
  const games = local.syncedGames == null ? Math.max(mine, cloud) : cloud + Math.max(0, mine - local.syncedGames);
  return { games, write: games > cloud };
}

/** Best exam scores in percent by exam: the better of the two, so a retake elsewhere cannot undo a pass. */
export function mergeExams(a, b) {
  const out = {};
  for (const side of [a, b]) {
    if (!side || typeof side !== 'object') continue;
    for (const [key, v] of Object.entries(side)) if (Number.isFinite(v) && v >= 0) out[key] = Math.max(out[key] ?? 0, Math.min(100, Math.trunc(v)));
  }
  return out;
}
export const examsDiffer = (merged, cloud) => Object.keys(merged).some((k) => (cloud || {})[k] !== merged[k]);
