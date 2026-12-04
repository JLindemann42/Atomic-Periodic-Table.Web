// Translations and paths for the browser scripts. T('English text', vars?) returns this page's language: the build
// writes the translations of every T('…') string to assets/{lang}/i18n.js, which each page loads; see src/i18n.mjs.
const el = document.getElementById('atomic-config');
const cfg = el ? JSON.parse(el.textContent) : {};
const strings = window.ATOMIC_I18N || {}; // assets/{lang}/i18n.js, loaded in <head>

export const T = (s, vars) => {
  const out = strings[s] ?? s;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : out;
};
export const LANG = cfg.lang || document.documentElement.lang || 'en';
/** This language's pages, e.g. "/sv/". */
export const BASE = document.body.dataset.base || '/';
/** The site root, where the shared assets are. */
export const ROOT = document.body.dataset.root || '/';
/** This language's generated data files, e.g. "/assets/sv/". */
export const DATA = document.body.dataset.data || `${ROOT}assets/`;
/** Numbers in this language: 1 234,5 in Swedish. */
export const num = (v, opts) => (Number.isFinite(v) ? v.toLocaleString(LANG, opts) : String(v));
