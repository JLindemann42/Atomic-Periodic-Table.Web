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
