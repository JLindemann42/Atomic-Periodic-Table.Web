// Builds the Ask Atomic stack for the tests the way the website builds it: element data and the assistant's
// datasets from Atomic-Shared-Data, the reference tables from data/tables, the strings from
// src/static/ai/strings.json and src/i18n/*.json.
//
// Shared data comes from a local clone when ATOMIC_SHARED_DATA points at one, otherwise from GitHub (cached in the
// system temp folder for a day), like the build.
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { RetrievalService, Strings } from '../../src/static/ai/chat.js';
import { setPoissonTable } from '../../src/static/ai/cards.js';
import { assistantRows, assistantAliases, assistantOverlay, AI_TABLES } from '../../src/aidata.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = 'https://raw.githubusercontent.com/JLindemann42/Atomic-Shared-Data/main/';
const CACHE = join(tmpdir(), 'atomic-web-shared-data');
export const LANGUAGES = ['af', 'de', 'en', 'es', 'fil', 'fr', 'hi', 'it', 'pt', 'sv', 'ur', 'zh'];

/** A file of Atomic-Shared-Data (path relative to its root), or null when it does not exist. */
export async function shared(path) {
  const local = process.env.ATOMIC_SHARED_DATA;
  if (local) {
    const p = join(local, path);
    return existsSync(p) ? readFile(p, 'utf8') : null;
  }
  const file = join(CACHE, path.replace(/[\\/]/g, '__'));
  try {
    if (Date.now() - (await stat(file)).mtimeMs < 86400000) return await readFile(file, 'utf8');
  } catch {}
  const res = await fetch(RAW + path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Fetching ${path} failed: ${res.status}`);
  const text = await res.text();
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, text);
  return text;
}

const english = JSON.parse(await readFile(join(root, 'src', 'static', 'ai', 'strings.json'), 'utf8'));

/** The language's string table, { key: translation }, as the build writes assets/ai/strings/{code}.json. */
export async function stringTable(language) {
  if (language === 'en') return english;
  const file = join(root, 'src', 'i18n', `${language}.json`);
  const texts = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : {};
  const out = {};
  for (const [k, en] of Object.entries(english)) if (texts[en]) out[k] = texts[en];
  return out;
}

let cached = null;
/** One RetrievalService with every language loaded, and a Strings for each. */
export async function stack() {
  if (cached) return cached;
  const rowsBy = {};
  for (const l of LANGUAGES) rowsBy[l] = JSON.parse(await shared(`elements/elements_${l}.json`));
  const tables = {};
  for (const t of AI_TABLES) tables[t] = JSON.parse(await readFile(join(root, 'data', 'tables', `${t}.json`), 'utf8'));
  setPoissonTable(tables.poisson);
  const aliases = assistantAliases(rowsBy, LANGUAGES);
  // What the website ships: the free rows with the PRO fields merged back, as for a PRO user.
  const { core, pro } = assistantRows(rowsBy.en);
  for (const [slug, fields] of Object.entries(pro)) Object.assign(core[slug], fields);
  const retrieval = new RetrievalService({
    elements: core,
    aliases,
    tables,
    trigrams: await shared('language/trigrams.tsv'),
    explanations: await shared('datasets/explanations.tsv'),
    explanationsEn: await shared('datasets/explanations_en.tsv'),
    screenChips: await shared('datasets/screen_chips.tsv'),
  });
  const strings = {};
  for (const l of LANGUAGES) {
    retrieval.addOverlay(l, { rows: l === 'en' ? assistantOverlay(rowsBy.en) : assistantOverlay(rowsBy[l]), titles: await shared(`datasets/titles_${l}.tsv`), explanations: await shared(`datasets/explanations_${l}.tsv`) });
    strings[l] = new Strings(l, await stringTable(l), english);
  }
  cached = { retrieval, strings, stringsFor: (l) => strings[l] ?? strings.en };
  return cached;
}
