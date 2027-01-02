// Keeps the translation files in src/i18n/ in step with the code.
//
//   node scripts/i18n.mjs                      list new strings in every language file, drop unused ones, report
//   node scripts/i18n.mjs --from-apps <windows repo> <android repo>
//                                              also fill untranslated strings from the apps' translations, where
//                                              the app has the same English text
//   node scripts/i18n.mjs --missing sv         print the strings Swedish still lacks
//
// A string is anything in t('…') / _t('…') in src/**/*.mjs and T('…') / _T('…') in src/static/*.js. The files map
// the English text to the translation; an empty value means "not translated yet" and shows English.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../site.config.mjs';
import { extractStrings, I18N_DIR } from '../src/i18n.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

/** Ask Atomic's English strings by the apps' resource key (written by scripts/import-ai.mjs). */
const AI_STRINGS = JSON.parse(await readFile(join(root, 'src', 'static', 'ai', 'strings.json'), 'utf8'));

/** Every string the site shows, in the order first seen: the pages' and scripts', then Ask Atomic's. */
async function allStrings() {
  const keys = new Set([config.description]);
  for (const f of await walk(join(root, 'src'))) {
    if (f.endsWith('.mjs')) for (const fn of ['t', '_t']) for (const s of extractStrings(await readFile(f, 'utf8'), fn)) keys.add(s);
    if (f.endsWith('.js') && f.includes(`${join('src', 'static')}`)) for (const fn of ['T', '_T']) for (const s of extractStrings(await readFile(f, 'utf8'), fn)) keys.add(s);
  }
  for (const v of Object.values(AI_STRINGS)) keys.add(v);
  return [...keys];
}

// ---------- The apps' translations ----------

// Our language code → the apps' resource folders (Windows Strings/<x>, Android res/values-<x>).
const APP_FOLDERS = {
  af: ['af', 'af'], de: ['de', 'de'], es: ['es', 'es'], fil: ['fil', 'b+fil'], fr: ['fr', 'fr'], hi: ['hi', 'hi'],
  it: ['it', 'it-rIT'], pt: ['pt-BR', 'pt-rBR'], sv: ['sv', 'sv-rSE'], ur: ['ur', 'ur'], zh: ['zh-Hans', 'zh-rCN'],
};

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const unescapeAndroid = (s) => decode(s).replace(/\\n/g, '\n').replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\@/g, '@').replace(/^"(.*)"$/s, '$1');

async function readResw(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const m of (await readFile(file, 'utf8')).matchAll(/<data name="([^"]+)"[^>]*>\s*<value>([\s\S]*?)<\/value>/g)) out[m[1]] = decode(m[2]);
  return out;
}
async function readAndroid(dir) {
  const out = {};
  if (!existsSync(dir)) return out;
  for (const f of await readdir(dir)) {
    if (!/^strings.*\.xml$/.test(f)) continue;
    for (const m of (await readFile(join(dir, f), 'utf8')).matchAll(/<string name="([^"]+)"[^>]*>([\s\S]*?)<\/string>/g)) out[m[1]] = unescapeAndroid(m[2]);
  }
  return out;
}
async function appTables(windows, android, folders) {
  const [w, a] = folders;
  const ws = join(windows, 'src', 'Atomic.App', 'Strings', w);
  return { ...(await readAndroid(join(android, 'app', 'src', 'main', 'res', `values-${a}`))), ...(await readResw(join(ws, 'Resources.resw'))), ...(await readResw(join(ws, 'App.resw'))) };
}

const norm = (s) => String(s).replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().replace(/[:.!…]+$/, '').toLowerCase();
const PLACEHOLDER = /%(\d+\$)?[sd]|\{\d+\}/;

/** English text → translation, for one language, by the apps' keys. */
function matcher(enTable, trTable) {
  const byText = new Map(); // norm(en) → { translation: count }
  for (const [key, en] of Object.entries(enTable)) {
    const tr = trTable[key];
    if (!tr || tr === en || PLACEHOLDER.test(en)) continue;
    const n = norm(en);
    if (!n) continue;
    const counts = byText.get(n) || {};
    counts[tr] = (counts[tr] || 0) + 1;
    counts.__en = en;
    byText.set(n, counts);
  }
  return (ours) => {
    const counts = byText.get(norm(ours));
    if (!counts) return null;
    const appEn = counts.__en;
    let best = Object.entries(counts).filter(([k]) => k !== '__en').sort((x, y) => y[1] - x[1])[0][0];
    // Match our punctuation: the app's "Density:" is our "Density".
    const tail = (s) => (/[:.!…]+$/.exec(s.trim()) || [''])[0];
    if (!/[:：]$/.test(ours.trim())) best = best.trim().replace(/s*[:：]$/, '');
    if (tail(appEn) && !tail(ours)) best = best.trim().replace(/[.!…。！]+$/, '');
    else if (!tail(appEn) && tail(ours) && !tail(best)) best = best.trim() + tail(ours);
    return best.trim();
  };
}

// ---------- Main ----------

const keys = await allStrings();
const codes = config.languages.map(([c]) => c).filter((c) => c !== config.defaultLang);

if (args[0] === '--missing') {
  const file = join(I18N_DIR, `${args[1]}.json`);
  const cur = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : {};
  for (const k of keys) if (!cur[k]) console.log(JSON.stringify(k));
  process.exit(0);
}

let apps = null;
if (args[0] === '--from-apps') {
  const [windows, android] = args.slice(1);
  if (!windows || !android) throw new Error('Usage: node scripts/i18n.mjs --from-apps <windows repo> <android repo>');
  apps = { windows, android, en: await appTables(windows, android, ['en-US', '']) };
  // English: Android's default values/ folder and Windows en-US.
  apps.en = { ...(await readAndroid(join(android, 'app', 'src', 'main', 'res', 'values'))), ...(await readResw(join(windows, 'src', 'Atomic.App', 'Strings', 'en-US', 'Resources.resw'))), ...(await readResw(join(windows, 'src', 'Atomic.App', 'Strings', 'en-US', 'App.resw'))) };
}

console.log(`${keys.length} strings in the code.`);
for (const code of codes) {
  const file = join(I18N_DIR, `${code}.json`);
  const cur = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : {};
  const table = apps ? await appTables(apps.windows, apps.android, APP_FOLDERS[code] || [code, code]) : null;
  const match = apps ? matcher(apps.en, table) : null;
  // Ask Atomic's strings are filled by resource key, so format strings (%1$s) and texts the apps word the same
  // way in English but translate differently in context come across exactly.
  const byKey = {};
  if (table) for (const [key, en] of Object.entries(AI_STRINGS)) if (table[key] && table[key] !== en && !(en in byKey)) byKey[en] = table[key];
  const next = {};
  let filled = 0;
  for (const k of keys) {
    let v = cur[k] || '';
    if (!v && byKey[k]) {
      v = byKey[k];
      filled++;
    }
    if (!v && match) {
      const m = match(k);
      if (m) {
        v = m;
        filled++;
      }
    }
    next[k] = v;
  }
  // A translation must keep the English text's {placeholders}, or the value never shows.
  const ph = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const [k, v] of Object.entries(next)) if (v && ph(k) !== ph(v)) console.log(`  ${code}: placeholders differ in ${JSON.stringify(v)} (English: ${JSON.stringify(k)})`);
  const unused = Object.keys(cur).filter((k) => !(k in next)).length;
  const done = Object.values(next).filter(Boolean).length;
  await writeFile(file, JSON.stringify(next, null, 2) + '\n');
  console.log(`  ${code}: ${done}/${keys.length} translated${apps ? `, ${filled} filled from the apps` : ''}${unused ? `, ${unused} unused removed` : ''}`);
}
