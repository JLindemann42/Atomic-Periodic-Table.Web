// The shared account data, as the Android and Windows apps define it. Pure: no Firebase, no DOM.
//
// users/{uid} is co-owned by every platform. These names are wire identifiers shared with
// Android's ProgressDocument.kt and Windows' Atomic.Core/Sync/ProgressDocument.cs; renaming one forks
// the apps' data. The website follows the same rule the apps do: it writes only the fields it owns
// (today: `notes` and `lastUpdated`) and never `entitlements`.
//
//   xp, level, streak, streakLastPlay, achievements[], statistics{}   progress (Android/Windows)
//   notes                     "<element_code>text</element_code>..."  element notes (all platforms)
//   study.cards.<skill:element> {s, d, due, last, reps, lapses}       study coach (Atomic-Shared-Data sync/study.md)
//   favorites.{compounds, equations, idealGas, unitConversions}[]     saved tool results
//   chats                     chat history (owned by the apps' chat managers)
//   entitlements.android / .windows   "free" | "pro" | "pro+"         each app's own store tier, client-written
//   entitlements.ultimate     true                                     legacy Ultimate flag, being replaced by the lease
//
// entitlements/{uid} is server-owned (Windows repo backend/, docs/ultimate-sync-plan.md):
//   ultimate: { active, source, productId, verifiedAt, expiresAt }    store-verified Ultimate lease
//   web:      { active, tier, source, verifiedAt, expiresAt }         reserved for purchases made on the website

export const FIELDS = {
  notes: 'notes',
  lastUpdated: 'lastUpdated',
  entitlements: 'entitlements',
  favorites: 'favorites',
  study: 'study',
  chats: 'chats',
};

// ---------- Membership ----------

/** App tier wire strings ("pro", "pro+") to the website's plan ids (src/tiers.mjs). */
const FROM_WIRE = { pro: 'pro', 'pro+': 'pro_plus' };
const RANK = { free: 0, pro: 1, pro_plus: 2, pro_plus_ultimate: 3 };

const millis = (t) =>
  t == null ? null : typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : Date.parse(t) || null;

/** A lease counts while it is active and not past expiresAt (the plan's offline-tolerant rule). */
export function leaseValid(lease, now = Date.now()) {
  if (!lease || lease.active !== true) return false;
  const exp = millis(lease.expiresAt);
  return exp == null || now < exp;
}

/**
 * What the user owns, from both documents.
 *
 * @param userDoc   users/{uid} data, or null
 * @param entDoc    entitlements/{uid} data, or null (server-written; may not exist yet)
 * @param options.honorAppPurchases  whether a PRO/PRO+ bought in the Android or Windows app unlocks the same
 *   plan on the website. The apps don't do this between each other (ProgressMerge: only Ultimate crosses
 *   stores), but the website has no store of its own yet.
 * @returns {{ tier, badges: string[], sources: object }}
 */
export function membership(userDoc, entDoc, { honorAppPurchases = true, now = Date.now() } = {}) {
  const ent = (userDoc && userDoc[FIELDS.entitlements]) || {};
  const android = FROM_WIRE[ent.android] || 'free';
  const windows = FROM_WIRE[ent.windows] || 'free';
  const ultimateLease = entDoc && entDoc.ultimate;
  const ultimate = leaseValid(ultimateLease, now) || ent.ultimate === true;
  const webLease = entDoc && entDoc.web;
  const web = leaseValid(webLease, now) && RANK[webLease.tier] ? webLease.tier : 'free';

  let tier = web;
  if (honorAppPurchases) for (const t of [android, windows]) if (RANK[t] > RANK[tier]) tier = t;
  if (ultimate) tier = 'pro_plus_ultimate';

  const label = (t) => (t === 'pro_plus' ? 'PRO+' : 'PRO');
  const badges = [];
  if (ultimate) badges.push('PRO+ Ultimate');
  if (android !== 'free') badges.push(`Android ${label(android)}`);
  if (windows !== 'free') badges.push(`Windows ${label(windows)}`);
  if (web !== 'free') badges.push(`Web ${label(web)}`);

  return {
    tier,
    badges,
    sources: {
      android,
      windows,
      web,
      ultimate,
      ultimateVerified: leaseValid(ultimateLease, now),
      ultimateExpires: ultimateLease ? millis(ultimateLease.expiresAt) : null,
    },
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
