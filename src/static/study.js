// Ask Atomic's study coach (Atomic.Core.Study: StudyDeck.cs and Fsrs.cs). Quiz questions a PRO user answers in
// five skills are kept as cards and scheduled with FSRS-5, so each comes back just before it would be forgotten;
// "review" in the chat asks the due ones. Cards sync as users/{uid}.study.cards.<skill:element> =
// { s, d, due, last, reps, lapses }, shared with the apps (account.js).

export const SKILLS = new Set(['element_classifications', 'periodic_period', 'periodic_group', 'valence_electrons', 'isotope_neutrons']);
export const REVIEW_SIZE = 10;
const KEY = 'atomic.study';
const DAY = 86400000;

// FSRS-5 with its default weights, a 90 % retention target and two grades (Again, Good), as Fsrs.cs.
const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5, FACTOR = 19 / 81, RETENTION = 0.9, MIN_S = 0.01, MAX_INTERVAL = 36500;
export const AGAIN = 1, GOOD = 3;
const clampD = (d) => Math.min(Math.max(d, 1), 10);
const initS = (g) => Math.max(W[g - 1], MIN_S);
const initD = (g) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
const retrievability = (t, s) => (1 + (FACTOR * t) / s) ** DECAY;
const nextD = (d, g) => clampD(W[7] * initD(4) + (1 - W[7]) * (d + (-W[6] * (g - 3) * (10 - d)) / 9));
const recallS = (d, s, r) => s * (Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) + 1);
const forgetS = (d, s, r) => Math.min(W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r)), s);
export const intervalDays = (s) => Math.min(Math.max(Math.floor((s / FACTOR) * (RETENTION ** (1 / DECAY) - 1) + 0.5), 1), MAX_INTERVAL);

export function review(card, rating, now) {
  let s, d;
  if (!card) { s = initS(rating); d = initD(rating); }
  else {
    const elapsed = (now - card.last) / DAY;
    s = elapsed < 1 ? card.s * Math.exp(W[17] * (rating - 3 + W[18]))
      : rating > 1 ? recallS(card.d, card.s, retrievability(elapsed, card.s)) : forgetS(card.d, card.s, retrievability(elapsed, card.s));
    d = nextD(card.d, rating);
  }
  s = Math.max(s, MIN_S);
  return { s, d, due: now + intervalDays(s) * DAY, last: now, reps: (card ? card.reps : 0) + 1, lapses: (card ? card.lapses : 0) + (rating === AGAIN ? 1 : 0) };
}

// ---------- The deck on this device ----------
const valid = (c) => c && ['s', 'd', 'due', 'last', 'reps', 'lapses'].every((k) => Number.isFinite(c[k]));
export function loadStudy() {
  try { const all = JSON.parse(localStorage.getItem(KEY)) || {}; return Object.fromEntries(Object.entries(all).filter(([, c]) => valid(c))); } catch { return {}; }
}
export function saveStudy(cards, quiet = false) {
  try { localStorage.setItem(KEY, JSON.stringify(cards)); } catch {}
  if (!quiet) document.dispatchEvent(new CustomEvent('atomic:study-local'));
}
export const cardKey = (skill, slug) => `${skill}:${String(slug).toLowerCase()}`;
export function parseKey(key) {
  const at = key.indexOf(':');
  return at > 0 && at < key.length - 1 ? { skill: key.slice(0, at), slug: key.slice(at + 1) } : null;
}

/** One answer to a question in a study skill. */
export function record(skill, slug, correct, now = Date.now()) {
  if (!SKILLS.has(skill) || !slug) return null;
  const cards = loadStudy();
  const key = cardKey(skill, slug);
  cards[key] = review(cards[key], correct ? GOOD : AGAIN, now);
  saveStudy(cards);
  return key;
}

/** The cards due now, the most overdue (relative to their interval) first. */
export function due(now = Date.now(), limit = REVIEW_SIZE) {
  return Object.entries(loadStudy())
    .filter(([, c]) => c.due <= now)
    .sort((a, b) => (now - b[1].due) / Math.max(b[1].due - b[1].last, DAY) - (now - a[1].due) / Math.max(a[1].due - a[1].last, DAY))
    .slice(0, limit)
    .map(([k]) => k);
}

/** StudyDeck.Newer: the later review wins, then the one reviewed more often; on a tie, the account's. */
function newer(local, cloud) {
  if (!local) return cloud;
  if (!cloud) return local;
  if (local.last !== cloud.last) return local.last > cloud.last ? local : cloud;
  if (local.reps !== cloud.reps) return local.reps > cloud.reps ? local : cloud;
  return cloud;
}
export function mergeStudy(local, cloud) {
  const out = { ...local };
  for (const [k, c] of Object.entries(cloud || {})) if (valid(c)) out[k] = newer(out[k], c);
  return out;
}
export const studyDiffers = (merged, cloud) => {
  const c = cloud || {};
  return Object.keys(merged).length !== Object.keys(c).length || Object.entries(merged).some(([k, v]) => !c[k] || c[k].last !== v.last || c[k].reps !== v.reps);
};
