// Translations and paths for the browser scripts. T('English text', vars?) returns the visitor's language, from the
// language pack the script in <head> loads (assets/i18n/{code}.json; see src/i18n.mjs and assets/translate.js).
// Importing this module waits for the pack, so T() is ready in every script that uses it.
const pack = await (window.ATOMIC_I18N_READY || Promise.resolve(null));
const strings = (pack && pack.strings) || {};
const tr = () => window.ATOMIC_TR;

export const T = (s, vars) => {
  const out = strings[s] || s;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : out;
};
/** An element's name in the visitor's language, from its English name. */
export const trName = (en) => (tr() ? tr().name(en) : en);
/** An element data value (phase, group, appearance, description…) in the visitor's language. */
export const trValue = (en, slug) => (tr() && en != null ? tr().value(en, slug) : en);
/** Translates the text in an element that a script built (as the page itself is translated). */
export const translateNode = (node) => tr() && tr().translate(node);

export const LANG = window.ATOMIC_LANG || 'en';
/** The site's pages, e.g. "/". */
export const BASE = document.body.dataset.base || '/';
/** The site root, where the shared assets are. */
export const ROOT = document.body.dataset.root || '/';
/** The generated data files, e.g. "/assets/". */
export const DATA = document.body.dataset.data || `${ROOT}assets/`;
/** Numbers in the visitor's language. */
export const num = (v, opts) => (Number.isFinite(v) ? v.toLocaleString(LANG, opts) : String(v));
