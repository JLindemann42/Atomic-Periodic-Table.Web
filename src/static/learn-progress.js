// How far the visitor has read in Learn (the Android app's LearnProgress and LearnEntryState): per post,
// { section, finished, opened }. Kept on this device and, for PRO, synced as users/{uid}.learn.entries (account.js),
// so a guide started in the app continues here and the other way round.
const KEY = 'atomic.learn';

const valid = (e) => e && Number.isInteger(e.section) && e.section >= 0 && typeof e.finished === 'boolean' && Number.isFinite(e.opened);
export function loadLearn() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY)) || {};
    return Object.fromEntries(Object.entries(all).filter(([, e]) => valid(e)));
  } catch {
    return {};
  }
}
export function saveLearn(entries, quiet = false) {
  try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch {}
  if (!quiet) document.dispatchEvent(new CustomEvent('atomic:learn-local'));
}

/**
 * The section to open a guide of `count` sections at: where the reader left off, or the top when it is finished or new.
 * Opening it there is not written down. Only the reader's own first move is (openAt), or an old place on this device
 * would count as the latest and win over a newer one that the sync has not brought yet.
 */
export const resumeAt = (e, count) => (e && !e.finished ? Math.max(0, Math.min(e.section, count - 1)) : 0);

/** Reading section `section` of `id` now. */
export function openAt(id, section) {
  const all = loadLearn();
  all[id] = { section, finished: Boolean(all[id] && all[id].finished), opened: Date.now() };
  saveLearn(all);
}
/** Reached the end: opening it again starts from the top. */
export function finish(id) {
  const all = loadLearn();
  all[id] = { section: 0, finished: true, opened: Date.now() };
  saveLearn(all);
}

/**
 * LearnContent.currentSubject: the subject to go on with, the only one All shows. It is the one of the guide being
 * read, or of the guide read last, and once all of that subject is read the next one in order that is not. Null when
 * every guide is read.
 */
export function currentSubject(guides, subjects, all) {
  const latest = (list) => list.reduce((a, b) => (a && all[a.id].opened >= all[b.id].opened ? a : b), null);
  const opened = guides.filter((g) => all[g.id]);
  const last = latest(opened.filter((g) => !all[g.id].finished)) || latest(opened);
  const at = Math.max(0, last ? subjects.indexOf(last.subject) : 0);
  return [...subjects.slice(at), ...subjects.slice(0, at)]
    .find((s) => guides.some((g) => g.subject === s && !(all[g.id] && all[g.id].finished))) || null;
}

/** The subjects the band on All shows before the rest are asked for: the one to go on with, and four more. */
export const BAND_SIZE = 5;

/**
 * LearnContent.bandOrder: the subjects as the band on All lists them. The one to go on with (`current`) first, then
 * those after it in order, round to the start; those without a guide last.
 */
export function bandOrder(guides, subjects, current) {
  const at = Math.max(0, subjects.indexOf(current));
  const order = [...subjects.slice(at), ...subjects.slice(0, at)];
  const has = (s) => guides.some((g) => g.subject === s);
  return [...order.filter(has), ...order.filter((s) => !has(s))];
}

/** GuideProgress.journey: how far along the user is, by the share of guides finished. The headline on All follows it. */
export function journey(finished, total) {
  if (!finished) return 'new';
  if (finished >= total) return 'all';
  const share = finished / total;
  return share >= 0.75 ? 'most' : share >= 0.5 ? 'half' : share >= 0.25 ? 'quarter' : 'started';
}

/**
 * LearnContent.currentLevel: what Guides shows of a subject. Of its `levels` ({ level, guides }, easiest first) the
 * first with a guide that is not read, or the first once all are; its guides not read yet come first.
 */
export function currentLevel(levels, isFinished) {
  const level = levels.find((l) => !l.guides.every(isFinished)) || levels[0];
  return level ? { ...level, guides: [...level.guides.filter((g) => !isFinished(g)), ...level.guides.filter(isFinished)] } : null;
}

/**
 * LearnEntryState.merge: the place from whichever device opened it last, finished once finished anywhere. The same
 * whichever side comes first, so two devices cannot flip a value back and forth.
 */
function mergeOne(a, b) {
  return {
    section: a.opened !== b.opened ? (a.opened > b.opened ? a.section : b.section) : Math.max(a.section, b.section),
    finished: a.finished || b.finished,
    opened: Math.max(a.opened, b.opened),
  };
}
export function mergeLearn(local, cloud) {
  const out = { ...local };
  for (const [id, e] of Object.entries(cloud || {})) if (valid(e)) out[id] = out[id] ? mergeOne(out[id], e) : e;
  return out;
}
export const learnDiffers = (merged, cloud) => {
  const c = cloud || {};
  return Object.keys(merged).length !== Object.keys(c).length ||
    Object.entries(merged).some(([k, v]) => !c[k] || c[k].section !== v.section || c[k].finished !== v.finished || c[k].opened !== v.opened);
};
