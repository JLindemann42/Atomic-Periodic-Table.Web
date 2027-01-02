// Ask Atomic, several things asked for in one question: "the density of gold and the melting point of iron", "electron
// shells, crystal structure and isotopes of iron", "the emission spectra of hydrogen, helium and neon". The planner
// reads a question as one; this spreads its plan over everything it names, one plan for each part of the answer.
import { isHan, orderBy, distinct } from './text.js';
import { FIELD_BY_ID, isMissing, recValue } from './data.js';
import { Ent, elementKeys, filterMatches, withPlan, plan as makePlan } from './plan.js';
import { TextMatching } from './retrieval.js';
import { QuantityScanner } from './nlu.js';
import { CONFIDENCE_THRESHOLD, CRUST_SIBLINGS } from './planner.js';
import * as Lexicon from './lexicon.js';

const MAX_THINGS = 8;
const FEWER_ISOTOPES = 5;
/** What the planner takes for one question about the elements it names. */
const ABOUT_ELEMENTS = new Set(['PropertyLookup', 'Comparison', 'Isotopes', 'Safety', 'EmissionSpectrum']);
/** What has an answer of its own rather than a value: a kind of plan by its words. */
const TOPICS = [['Isotopes', Lexicon.ISOTOPE_WORDS], ['Safety', Lexicon.SAFETY_WORDS], ['EmissionSpectrum', Lexicon.SPECTRUM_WORDS]];
/** What a card can be drawn of for each element of a family: "the electron shells of the noble gases". */
const DRAWN = new Set(['electron_shells', 'electron_configuration', 'crystal_structure', 'EmissionSpectrum']);
/** What opens a question about a term, beside the lexicon's: "explain ionic and covalent bonds". */
const EXPLAINERS = ['what is', 'explain', 'describe', 'forklara', 'beskriv', 'erklare', 'beschreibe', 'explica', 'explique', 'decris', 'spiega', 'descrivi', 'descreva', 'verduidelik', 'beskryf', 'ipaliwanag', 'ilarawan', '解释', '描述'];
const JOINING_WORDS = new Set(['and', 'plus', 'also', 'och', 'samt', 'und', 'sowie', 'y', 'e', 'ed', 'et', 'en', 'at', 'और', 'एवं', 'तथा', 'اور']);
const JOINING_MARKS = [',', '，', '、', '،', ';', '；', '/', '&', '+', '?', '？', '؟', '\n', '和', '与', '及', '还有', '跟'];
const WORD = /[\p{L}\p{M}0-9]+/gu;

const joins = (between) => JOINING_MARKS.some((m) => between.includes(m)) || TextMatching.splitQueryTokens(between).some((w) => JOINING_WORDS.has(w));
/** Whether `places` stand in `text` as a list: "protons, neutrons and electrons". */
function listed(text, places) {
  let joined = false;
  for (let i = 0; i + 1 < places.length; i++) {
    const between = text.slice(places[i].end, places[i + 1].start);
    if (joins(between)) joined = true;
    else if (between.trim()) return false;
  }
  return joined;
}
const sameThings = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

const wordsOf = (text) => [...text.matchAll(WORD)].map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));
/** Every place of the word or words `phrase` in `text`, also with an ending: [{ start, end }]. */
function placesOf(text, phrase) {
  const found = [];
  if (phrase.split('').some(isHan)) {
    for (let at = text.indexOf(phrase); at >= 0; at = text.indexOf(phrase, at + phrase.length)) found.push({ start: at, end: at + phrase.length });
    return found;
  }
  const words = wordsOf(text);
  const parts = TextMatching.splitQueryTokens(phrase);
  const reads = (word, part) => word === part || (part.length >= 4 && word.length > part.length && word.length - part.length <= 3 && word.startsWith(part))
    || (part.length >= 5 && part.endsWith('y') && word === `${part.slice(0, -1)}ies`);
  for (let i = 0; parts.length > 0 && i + parts.length <= words.length; i++) {
    if (parts.every((p, k) => reads(words[i + k].word, p))) found.push({ start: words[i].start, end: words[i + parts.length - 1].end });
  }
  return found;
}

export class QuestionParts {
  constructor(planner) {
    Object.assign(this, { planner, store: planner.store });
  }

  /**
   * The plans that together answer `query`, of which `plan` answers a part; null when it asks for nothing more, as far
   * as this can tell.
   */
  of(query, plan, state) {
    if (plan.fieldOrdinal != null || plan.showSteps) return null;
    // "金的密度和铁的熔点是多少": 多少 asks for a value as well as for a count.
    const counted = plan.intent === 'Aggregate' && query.split('').some(isHan);
    const parts = ABOUT_ELEMENTS.has(plan.intent) || counted ? this.aboutElements(query, plan, state)
      : plan.intent === 'FilterList' ? this.ofFamily(query, plan)
      : plan.intent === 'Superlative' || plan.intent === 'Trend' ? this.overFields(query, plan)
        : this.sameAgain(query, plan, state);
    // One plan is news too when it is another kind: "the spectra of hydrogen and neon" is no comparison of their numbers.
    // So is a comparison of what was named, in that order, where the planner reads fewer elements or more values.
    return parts && (parts.length > 1 || (parts.length === 1 && (parts[0].intent !== plan.intent || parts[0].intent === 'Comparison'))) ? parts : null;
  }

  // ---------- Values and pictures of elements ----------
  aboutElements(query, plan, state) {
    if (plan.filters.length) return null;
    const said = this.mentions(query);
    let groups = this.groups(said);
    if (!groups) {
      // "Its density and melting point", or "and silver?" after a question about both.
      const elements = said.elements.length ? distinct(said.elements.map((m) => m.id)) : elementKeys(plan);
      let things = distinct(said.things.map((m) => m.id));
      if (things.length > 1 && !listed(said.text, said.things)) return null;
      const before = state.lastPlan;
      if (!things.length && plan.intent === 'PropertyLookup' && before?.intent === 'PropertyLookup' && before.fieldIds.length > 1) things = before.fieldIds;
      if (!elements.length || !things.length) return null;
      groups = [{ things, elements }];
    }
    if (groups.length === 1) {
      const { things, elements } = groups[0];
      if (things.length * elements.length < 2) return null;
      // Values of a few elements side by side are the planner's own comparison.
      if (elements.length > 1 && plan.intent === 'Comparison' && sameThings(things, plan.fieldIds) && sameThings(elements, elementKeys(plan))) return [withPlan(plan, { fieldIds: things })];
    }
    return groups.flatMap((g) => this.plansFor(g, plan));
  }
  ofFamily(query, plan) {
    if (!plan.filters.length || plan.fieldIds.length) return null;
    const things = distinct(this.mentions(query).things.map((m) => m.id)).filter((t) => DRAWN.has(t));
    if (!things.length) return null;
    const elements = this.store.elements.filter((e) => plan.filters.every((f) => filterMatches(f, e, this.store))).map((e) => e.key);
    return elements.length > 0 && elements.length <= MAX_THINGS ? this.plansFor({ things, elements }, plan) : null;
  }
  plansFor({ things, elements }, plan) {
    const about = (intent, keys, o = {}) => makePlan(intent, { entities: keys.map(Ent.element), targetUnit: plan.targetUnit, confidence: plan.confidence, rawQuery: plan.rawQuery, evidence: [...plan.evidence, 'one of several'], ...o });
    const plans = [];
    let fields = [];
    const compareFields = () => {
      if (fields.length) plans.push(about('Comparison', elements, { fieldIds: fields }));
      fields = [];
    };
    for (const thing of things) {
      if (FIELD_BY_ID.has(thing)) {
        if (elements.length > 1) fields.push(thing);
        else plans.push(about('PropertyLookup', elements, { fieldIds: [this.recorded(thing, elements[0])] }));
        continue;
      }
      compareFields();
      if (thing === 'EmissionSpectrum') plans.push(about(thing, elements));
      else for (const key of elements) plans.push(about(thing, [key], thing === 'Isotopes' ? { limit: elements.length > 1 ? FEWER_ISOTOPES : Math.max(plan.limit, 8) } : {}));
    }
    compareFields();
    return plans;
  }
  recorded(fieldId, key) {
    const element = this.store.element(key);
    const sibling = CRUST_SIBLINGS[fieldId];
    return element && sibling && isMissing(recValue(element, fieldId)) && !isMissing(recValue(element, sibling)) ? sibling : fieldId;
  }

  /** What `query` names, in the order it does: { text, elements, things, placed }, each mention { id, start, end }. */
  mentions(query) {
    const text = TextMatching.normalizeForLookup(query);
    let placed = true;
    const found = [];
    const add = (kind, id, places) => {
      if (places.length) for (const p of places) found.push({ kind, id, start: p.start, end: p.end });
      else {
        placed = false;
        found.push({ kind, id, start: -1, end: -1 });
      }
    };
    for (const m of this.planner.entities.resolveAll(query, MAX_THINGS)) {
      const places = placesOf(text, TextMatching.normalizeForLookup(m.matched));
      // "सोने" is found as "सोना": the word that is read as the element is where it stands.
      add('element', m.key, places.length ? places : wordsOf(text).filter((w) => this.planner.entities.resolveAll(w.word, 1)[0]?.key === m.key));
    }
    const said = (words) => words.flatMap((w) => placesOf(text, w));
    for (const [intent, words] of TOPICS) for (const p of said(words)) add('thing', intent, [p]);
    // "Who discovered oxygen and when": the two words ask for two things.
    const discovered = Lexicon.DISCOVERY_WORDS.some((w) => TextMatching.containsWord(text, w));
    const [who, when] = discovered ? [said(Lexicon.WHO_WORDS), said(Lexicon.WHEN_WORDS)] : [[], []];
    if (who.length) add('thing', 'discovered_by', who);
    if (when.length) add('thing', 'year_discovered', when);
    for (const m of this.planner.fields.resolveAll(query, MAX_THINGS)) {
      if (m.matched === 'discovery' || TOPICS.some(([, words]) => words.some((w) => TextMatching.containsWord(m.matched, w)))) continue;
      if (discovered && (m.spec.id === 'discovered_by' || m.spec.id === 'year_discovered')) continue;
      add('thing', m.spec.id, placesOf(text, m.matched));
    }
    // "Electrons" in "electron shells" is not asked for: the longer of two in one place is what was meant.
    const inOrder = orderBy(found.filter((m) => !found.some((o) => o !== m && o.start >= 0 && m.start < o.end && o.start < m.end
      && (o.end - o.start > m.end - m.start || (o.end - o.start === m.end - m.start && found.indexOf(o) < found.indexOf(m))))), (m) => m.start);
    return { text, placed, all: inOrder, elements: inOrder.filter((m) => m.kind === 'element'), things: inOrder.filter((m) => m.kind === 'thing') };
  }

  /**
   * What is asked of which elements: [{ things, elements }]. "The density of gold and silver, and the melting point of
   * iron" is two of them; what comes last without an element of its own ("and its melting point") is about the ones before.
   */
  groups({ text, placed, all, elements, things }) {
    if (!placed || !elements.length || !things.length) return null;
    if (things.length > 1 && !listed(text, things)) return null;
    if (elements.length > 1 && !listed(text, elements)) return null;
    const lead = all[0].kind;
    const groups = [];
    for (const m of all) {
      let last = groups[groups.length - 1];
      if (!last || (m.kind === lead && last.closed)) groups.push(last = { element: [], thing: [], closed: false });
      if (m.kind !== lead) last.closed = true;
      if (!last[m.kind].includes(m.id)) last[m.kind].push(m.id);
    }
    const out = [];
    for (const g of groups) {
      const before = out[out.length - 1];
      const part = { things: g.thing.length ? g.thing : before.things, elements: g.element.length ? g.element : before.elements };
      if (before && sameThings(before.things, part.things)) before.elements = distinct([...before.elements, ...part.elements]);
      else if (before && sameThings(before.elements, part.elements)) before.things = distinct([...before.things, ...part.things]);
      else out.push({ ...part });
    }
    return out;
  }

  // ---------- The highest, and trends ----------
  /** "The highest density and melting point", "electronegativity and atomic radius down group 1": one for each field. */
  overFields(query, plan) {
    const { text, things } = this.mentions(query);
    // "Group 1" and "the periodic table" say where to look.
    const fields = things.filter((m) => FIELD_BY_ID.get(m.id)?.kind === 'Numeric' && m.id !== 'group_number' && m.id !== 'period');
    if (fields.length < 2 || fields[0].start < 0 || !listed(text, fields)) return null;
    // "Electronegativity in group 17 and ionization energy in period 3" are two questions, each with its own set.
    if (plan.filters.length > 1 && things.some((m) => !fields.includes(m) && m.start > fields[0].start && m.start < fields[fields.length - 1].start)) return null;
    // "The highest density and the lowest melting point".
    const degree = (words) => words.filter((w) => TextMatching.containsWord(text, w)).flatMap((w) => placesOf(text, w).map((p) => p.start));
    const most = degree(Lexicon.MOST), least = degree(Lexicon.LEAST);
    const lastBefore = (places, at) => Math.max(-1, ...places.filter((p) => p < at));
    return distinct(fields, (m) => m.id).map((m) => {
      const up = lastBefore(most, m.start), down = lastBefore(least, m.start);
      return withPlan(plan, { fieldIds: [m.id], sortField: plan.sortField == null ? null : m.id, sortDescending: up === down ? plan.sortDescending : up > down });
    });
  }

  // ---------- The same question about something else ----------
  /** "The molar mass of H2O and CO2", "what is an acid and a base", "convert 5 km to miles and 10 kg to pounds". */
  sameAgain(query, plan, state) {
    const definition = plan.intent === 'Explanation' || plan.intent === 'DatasetLookup' || plan.intent === 'Unknown';
    if (plan.evidence.some((e) => e.startsWith('question of '))) return null;
    let pieces = this.pieces(query);
    if (pieces.length < 2) return null;
    const n = TextMatching.normalizeForLookup(query);
    let ask;
    let closer = null;
    if (plan.intent === 'FormulaMass') ask = (piece) => [`${Lexicon.MOLAR_MASS_WORDS[0]} ${piece}`];
    else if (plan.intent === 'UnitConvert') {
      const amount = QuantityScanner.scan(query)[0];
      ask = (piece) => [`convert ${piece}`, ...(amount ? [`convert ${query.slice(amount.start, amount.end)} to ${piece}`] : [])];
    } else if (definition) {
      // The shortest, without its article: "what is an acid and a base".
      const shortest = (fits) => [...EXPLAINERS, ...Lexicon.DEFINITION_FRAMES].filter(fits).reduce((a, b) => (a == null || b.length < a.length ? b : a), null);
      const opener = shortest((f) => n.startsWith(`${f} `) || (isHan(f[0]) && n.startsWith(f)));
      if (opener == null) {
        // "आयन और अणु क्या है" asks at its end.
        const asked = n.replace(/[?？؟।۔\s]+$/, '');
        closer = shortest((f) => asked.endsWith(` ${f}`));
        if (closer != null) pieces = this.pieces(asked.slice(0, -closer.length));
      }
      if (opener == null && closer == null) return null;
      ask = opener != null ? (piece) => [`${opener} ${piece}`] : (piece) => [`${piece} ${closer}`];
    } else return null;
    const plans = [];
    for (let i = 0; i < pieces.length; i++) {
      const found = (i === 0 && closer == null ? [pieces[0]] : ask(pieces[i])).map((q) => this.planner.plan(q, state))
        .find((p) => p.confidence >= CONFIDENCE_THRESHOLD && (definition ? p.intent === 'Explanation' || p.intent === 'DatasetLookup' : p.intent === plan.intent));
      if (!found) return null;
      plans.push(found);
    }
    const subject = (p) => JSON.stringify([definition ? p.literal : p.rawQuery, p.entities.map((e) => [e.type, e.key ?? null, e.dataset ?? null, e.id ?? null]), p.targetUnit]);
    return distinct(plans, subject).length === plans.length ? plans : null;
  }
  /** `query` cut at every "and" and comma. */
  pieces(query) {
    const cut = query.replace(/[?？؟!.。]+\s*$/, '');
    const out = [];
    let from = 0;
    for (const m of cut.matchAll(/\s*[,，、،;；&]\s*(?=\S)|\s+([\p{L}\p{M}]+)(?=\s)|[和与及]/gu)) {
      const word = m[1];
      if (word != null && !JOINING_WORDS.has(TextMatching.normalizeForLookup(word))) continue;
      out.push(cut.slice(from, m.index).trim());
      from = m.index + m[0].length;
    }
    out.push(cut.slice(from).trim());
    return out.filter(Boolean);
  }
}
