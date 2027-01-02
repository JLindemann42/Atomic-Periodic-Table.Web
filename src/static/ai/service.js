// Ask Atomic's engine, ready to answer: loads the assistant's data (assets/ai/*, built by scripts/build.mjs), keeps one
// conversation (ChatOrchestrator) and carries it from page to page. The panel (../ai.js) loads this module the first
// time it is opened. Nothing asked leaves the device: answers are computed here.
import { LANG, BASE, DATA } from '../i18n.js';
import { hasAnyPro, hasProPlus, loadProgress, saveProgress, withBonus } from '../state.js';
import { due, record } from '../study.js';
import { formulasIn } from '../formula.js';
import { Entitlements } from './plan.js';
import { RetrievalService, ChatOrchestrator, Strings } from './chat.js';
import { ChatCardCodec, setPoissonTable, layOut } from './cards.js';
import { GuideAnswers } from './guides.js';
import { renderCard } from './charts.js';
import { parseMarkdown } from './text.js';

const V = new URL(import.meta.url).searchParams.get('v') || '';
const get = async (path, kind) => {
  const r = await fetch(`${DATA}${path}?v=${V}`);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r[kind]();
};

// ---------- Data ----------
let core = null; // assets/ai/core.json
let trigrams; // the language detector's model; null when it could not be loaded
let guides = null; // GuideAnswers
let service = null; // RetrievalService, rebuilt when the plan's PRO data changes
let serviceIsPro = false;
let chat = null;
const packs = new Map(); // code → assets/ai/lang/{code}.json, once loaded
const stringsBy = new Map();

// The seven texts per element that differ between languages; English comes from the core rows.
const OVERLAY_KEYS = ['element', 'description', 'element_group', 'element_appearance', 'element_phase', 'electrical_type', 'magnetic_type'];
const overlay = (rows) => Object.fromEntries(Object.entries(rows).map(([slug, r]) => [slug, Object.fromEntries(OVERLAY_KEYS.map((k) => [k, r[k] ?? '']))]));

async function ensureLanguage(code) {
  if (!packs.has(code)) {
    try { packs.set(code, await get(`ai/lang/${code}.json`, 'json')); } catch { return; } // tried again with the next question
    stringsBy.clear();
  }
  addOverlay(code);
}
function addOverlay(code) {
  const pack = packs.get(code);
  if (pack?.rows && service && !service.overlays.has(code)) service.addOverlay(code, { rows: pack.rows, titles: pack.titles, explanations: pack.explanations });
}
function stringsFor(code) {
  if (!stringsBy.has(code)) stringsBy.set(code, new Strings(code, packs.get(code)?.strings ?? {}, packs.get('en')?.strings ?? {}));
  return stringsBy.get(code);
}

let loading = null;
/** Loads what is not loaded yet, for the plan the user has now. */
export function ready() {
  if (chat && serviceIsPro === hasAnyPro()) return Promise.resolve();
  loading ||= load().finally(() => { loading = null; });
  return loading;
}
async function load() {
  const [c, t, g] = await Promise.all([
    core ?? get('ai/core.json', 'json'),
    trigrams ?? get('ai/trigrams.tsv', 'text').catch(() => null),
    guides ?? get('learn/answers.json', 'json').then((list) => new GuideAnswers(list)).catch(() => null),
    ensureLanguage('en'),
    ensureLanguage(LANG),
  ]);
  if (!packs.has('en')) throw new Error('Ask Atomic could not load its texts');
  [core, trigrams, guides] = [c, t, g];
  const pro = hasAnyPro();
  const elements = structuredClone(core.elements);
  let extra = null;
  if (pro) {
    // PRO values come from their own file, as on element pages (assets/pro/), only for a plan that unlocks them.
    // Without that file the free values still answer, and the next question tries it again.
    extra = await get('pro/ai.json', 'json').catch(() => null);
    for (const [slug, fields] of Object.entries(extra ?? {})) Object.assign((elements[slug] ||= {}), fields);
  }
  setPoissonTable(core.tables.poisson);
  service = new RetrievalService({ ...core, elements, trigrams });
  serviceIsPro = extra != null;
  service.addOverlay('en', { rows: overlay(core.elements), titles: null, explanations: core.explanationsEn });
  for (const code of packs.keys()) addOverlay(code);
  const previous = chat;
  chat = new ChatOrchestrator(service, stringsFor, () => new Entitlements(hasAnyPro(), hasProPlus()), {
    language: LANG,
    withXpBonus: withBonus,
    onXp: (n) => { const p = loadProgress(); p.xp = (p.xp || 0) + n; saveProgress(p); },
    study: { due: () => due(), record: (skill, element, right) => record(skill, element, right) },
    guides: () => guides,
  });
  if (previous) {
    // The plan changed mid-conversation: the same conversation goes on over the new data.
    chat.state = previous.state;
    chat.quizRun = previous.quizRun;
    chat.profile = previous.profile;
    chat.screen = previous.screen;
  } else {
    chat.profile.load(read(localStorage, INTERESTS));
    restore();
  }
}

// ---------- The conversation, from page to page ----------
const STATE = 'atomic.ai.state';
const INTERESTS = 'atomic.aiInterests';
const read = (store, key) => { try { return JSON.parse(store.getItem(key)) || {}; } catch { return {}; } };
const write = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch {} };

// The screen the chat is opened from (Screens in ScreenChips.cs), by page.
const SCREENS = {
  'tables/nuclide-table/': 'nuclides', 'tables/emission-spectrums/': 'emission', 'tables/constants/': 'constants', 'dictionary/': 'dictionary',
  'tables/equations/': 'equations', 'tables/poissons-ratio/': 'poisson', 'tables/geology/': 'geology', 'tables/solubility/': 'solubility',
  'tables/ionization-energies/': 'ions', 'tables/electrochemical-series/': 'electrode', 'tables/ph-indicators/': 'ph', 'tables/alloys/': 'alloys',
  'calculator/': 'molar_mass', 'unit-converter/': 'unit_converter', 'ideal-gas/': 'ideal_gas', 'equation-balancer/': 'balancer', 'flashcards/': 'games',
};
const path = () => (location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname).replace(/index\.html$/, '');
const pageElement = () => {
  const slug = /^elements\/([^/]+)\/$/.exec(path())?.[1];
  return slug && service.store.element(slug) ? slug : null;
};

/** Every page is a new start for the engine: the element in focus, the language and a quiz under way come along. */
function restore() {
  const s = read(sessionStorage, STATE);
  if (s.language) chat.state.activeLanguage = s.language;
  if (s.focus && service.store.element(s.focus)) chat.state.focusElement = s.focus;
  if (s.pending) chat.state.pendingQuizAnswer = s.pending;
  if (Array.isArray(s.run?.questions) && s.run.index < s.run.questions.length) chat.quizRun = { ...s.run, scope: null };
  // An element's page puts that element in focus, unless the conversation has already moved on from there.
  chat.openedFrom(SCREENS[path()] ?? null, s.path === location.pathname && s.focus ? null : pageElement());
}
function keep() {
  const s = chat.state;
  write(sessionStorage, STATE, { path: location.pathname, language: s.activeLanguage, focus: s.focusElement, pending: s.pendingQuizAnswer, run: chat.quizRun && { ...chat.quizRun, scope: null } });
  write(localStorage, INTERESTS, chat.profile.toJSON());
}

/** A new chat, or a saved one opened: the dialogue starts over, in that conversation's language. */
export function reset(language = LANG) {
  write(sessionStorage, STATE, { language });
  if (!chat) return;
  chat.reset();
  chat.state.activeLanguage = language;
  chat.focusOn(pageElement());
}

/** One question: the engine's reply (ChatReply), in the language it was asked in. */
export async function ask(question) {
  await ready();
  // The answer comes in the language of the message, so that language's texts are loaded first.
  await ensureLanguage(service.detectLanguage(question, chat.state.activeLanguage));
  const reply = chat.ask(question);
  keep();
  return { ...reply, language: chat.language };
}
export const language = () => chat?.language ?? LANG;

/** What to offer before anything is asked: the page's own questions first, then the general ones; empty until ready. */
export function openingSuggestions() {
  if (!chat) return [];
  const S = stringsFor(chat.language);
  if (chat.screen || chat.state.focusElement) return chat.openingSuggestions();
  return [...S.array('ai_suggest_general'), ...S.array('ai_suggest_tools').slice(0, 1)];
}

/** One of the assistant's own texts, in the page's language or the one given. */
export const text = (key, language = null, ...args) => stringsFor(language || LANG).get(key, ...args);
export const encodeCards = (cards) => ChatCardCodec.encodeAll(cards);

/**
 * An answer in the order it is read: [{ text, tiles, cards }], each card as HTML, from the text, its overviews' tiles and
 * the stored form of its cards. A card that is unknown, or whose data is not here yet, is left out.
 */
export function pieces(source, tiles, encoded) {
  const cards = service ? ChatCardCodec.decodeAll(encoded) : [];
  const placed = [...tiles.map((tile) => ({ tile, args: tile.at == null ? {} : { at: String(tile.at) } })), ...cards];
  return layOut(source, placed).map((p) => ({
    text: p.text,
    tiles: p.cards.filter((c) => c.tile).map((c) => c.tile),
    cards: p.cards.filter((c) => !c.tile).map((c) => renderCard(c, service.store, stringsFor(LANG), BASE, cards.length > 1)).filter(Boolean),
  }));
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const spans = (list) => list.map((x) => (x.bold ? `<strong>${esc(x.text)}</strong>` : esc(x.text))).join('');
/** The answers' text: "### " headings, "• " lists and **bold**, with its formulas as they are printed; everything else is text. */
export function markdown(source) {
  let html = '';
  let list = false;
  for (const line of parseMarkdown(formulasIn(source))) {
    if (list && line.block !== 'bullet') { html += '</ul>'; list = false; }
    if (line.block === 'heading') html += `<h3>${spans(line.spans)}</h3>`;
    else if (line.block === 'paragraph') html += `<p>${spans(line.spans)}</p>`;
    else if (line.block === 'bullet') {
      if (!list) { html += '<ul>'; list = true; }
      html += `<li>${spans(line.spans)}</li>`;
    }
  }
  return list ? `${html}</ul>` : html;
}
