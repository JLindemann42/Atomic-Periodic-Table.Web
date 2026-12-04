// Translations. Every text on the site is written in English in the templates and scripts, wrapped in t('…')
// (templates) or T('…') (browser scripts). The English text is the key: src/i18n/{lang}.json maps it to the
// translation, and anything without a translation stays English, so a new string never breaks a build.
//
//   {name} in a string is a placeholder: t('Element {n}', { n: 26 }).
//
// Filling the files: scripts/i18n.mjs lists every string, fills what the Android and Windows apps already
// translate, and reports what is still missing. See GUIDE.md, "Translations".
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const I18N_DIR = join(dirname(fileURLToPath(import.meta.url)), 'i18n');

export function loadStrings(lang) {
  const file = join(I18N_DIR, `${lang}.json`);
  if (lang === 'en' || !existsSync(file)) return {};
  const all = JSON.parse(readFileSync(file, 'utf8'));
  // Empty values mean "not translated yet".
  return Object.fromEntries(Object.entries(all).filter(([, v]) => typeof v === 'string' && v.trim() !== ''));
}

/** Marks text that is data (menu labels, table headings in lists) for translation; it is translated where shown. */
export const _t = (s) => s;

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);

/** t('English text', vars?) for one language. */
export function makeT(lang) {
  const strings = loadStrings(lang);
  const t = (s, vars) => fill(strings[s] ?? s, vars);
  t.strings = strings;
  return t;
}

/**
 * The strings in source code: calls of `fn` with one literal string, t('…'), t("…") or t(`…`) without ${}.
 * fn is 't' for templates and 'T' for browser scripts.
 */
export function extractStrings(code, fn) {
  const re = new RegExp(`(?<![\\w.$])(?:site\\.)?${fn}\\(\\s*('(?:[^'\\\\\\n]|\\\\.)*'|"(?:[^"\\\\\\n]|\\\\.)*"|\`(?:[^\`\\\\$]|\\\\.)*\`)`, 'g');
  const out = [];
  code = code.split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n'); // not in comment lines
  for (const m of code.matchAll(re)) out.push(Function(`return ${m[1]}`)());
  return out;
}

/** Strings the browser scripts use (T('…') in src/static/*.js), for one language: embedded in each page. */
export function clientStrings(strings, keys) {
  const out = {};
  for (const k of keys) if (strings[k] !== undefined) out[k] = strings[k];
  return out;
}
