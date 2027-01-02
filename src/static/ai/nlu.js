// Ask Atomic, language understanding: the port of the Windows app's Atomic.Core/Ai/Nlu (FieldResolver,
// OperatorExtractor, QuantityScanner, ClauseSplitter, Morphology, Speller, LanguageDetector, Arbiter). The planner
// itself is in planner.js.
import { jre, replaceAll, matchesOf, isHan, isLatin, isLetter, isAsciiDigit, orderBy, desc, distinct, ordinal, clamp, trimChars, numberText } from './text.js';
import { FIELDS, FIELD_BY_ID, UnitConverter, quantity, parseDouble } from './data.js';
import { F, filterEquals, elementKeys } from './plan.js';
import { TextMatching, Tokenizer, FuzzyMatch } from './retrieval.js';
import * as Lexicon from './lexicon.js';
import * as FieldAliases from './fieldaliases.js';

const units = (s) => s.split('');
const isDigitU = (c) => /^\p{Nd}$/u.test(c);
const isMark = (c) => /^[\p{Mn}\p{Mc}\p{Me}]$/u.test(c);
const minimumLength = (alias) => (units(alias).some(isHan) ? 2 : 3);
const isSyncopeVowel = (c) => 'aeiouy'.includes(c);

// ---------- FieldResolver ----------
export class FieldResolver {
  constructor(strings) {
    this.strings = strings;
    this._aliases = null;
  }
  get aliasesByLength() {
    if (!this._aliases) {
      this._aliases = orderBy([...this.buildAliases()], desc((e) => e[0].length));
      this._aliasKeys = new Set(this._aliases.map((e) => e[0]));
      this._single = [...this._aliasKeys].filter((a) => !a.includes(' ') && a.length >= 5);
    }
    return this._aliases;
  }
  get aliasKeys() {
    this.aliasesByLength;
    return this._aliasKeys;
  }
  resolveAll(query, limit = 3) {
    const normalized = TextMatching.normalizeForLookup(query);
    const found = new Map();
    const order = [];
    const discovery = discoveryField(normalized);
    if (discovery && FIELD_BY_ID.has(discovery)) {
      found.set(discovery, { spec: FIELD_BY_ID.get(discovery), score: 0.95, matched: 'discovery' });
      order.push(discovery);
    }
    for (const [words, fieldId] of FieldAliases.SPLIT_FRAMES) {
      if (found.size >= limit) break;
      if (found.has(fieldId)) continue;
      if (words.some((w) => !TextMatching.containsWord(normalized, w))) continue;
      const spec = FIELD_BY_ID.get(fieldId);
      if (!spec) continue;
      found.set(fieldId, { spec, score: 0.9, matched: words.join(' ') });
      order.push(fieldId);
    }
    for (const [alias, fieldId] of this.aliasesByLength) {
      if (found.size >= limit) break;
      if (found.has(fieldId)) continue;
      if (!mentionsAlias(normalized, alias)) continue;
      const spec = FIELD_BY_ID.get(fieldId);
      if (!spec) continue;
      found.set(fieldId, { spec, score: 0.6 + Math.min(alias.length, 20) / 50, matched: alias });
      order.push(fieldId);
    }
    return orderBy(order.map((id) => found.get(id)), desc((m) => m.score)).slice(0, limit);
  }
  resolve(query) {
    return this.resolveAll(query, 1)[0] ?? null;
  }
  aliasWords() {
    const words = new Map();
    for (const [alias, fieldId] of this.aliasesByLength) {
      for (const w of alias.split(' ')) {
        if (!w) continue;
        if (!words.has(w)) words.set(w, new Set());
        words.get(w).add(fieldId);
      }
    }
    return words;
  }
  isFieldWord(word) {
    return word.length >= minimumLength(word) && this.aliasKeys.has(word);
  }
  knowsWord(word) {
    if (this.isFieldWord(word)) return true;
    if (word.length < 5) return false;
    this.aliasesByLength;
    return this._single.some((a) => inflects(word, a, false));
  }
  buildAliases() {
    const map = new Map();
    const add = (alias, fieldId) => {
      const key = TextMatching.normalizeForLookup(alias).trim();
      if (key.length < minimumLength(key)) return;
      if (!map.has(key)) map.set(key, fieldId);
    };
    for (const [a, f] of FieldAliases.PRIORITY_ALIASES) add(a, f);
    for (const spec of FIELDS) {
      const label = this.strings.getOrNull(spec.labelKey);
      if (label == null) continue;
      const cleaned = label.replaceAll(':', '').replaceAll('：', '').trim();
      if (cleaned && !cleaned.startsWith('str:')) add(cleaned, spec.id);
    }
    for (const [a, f] of FieldAliases.COLLOQUIAL) add(a, f);
    for (const [a, f] of FieldAliases.VALUE_WORD_ALIASES) add(a, f);
    for (const [a, f] of FieldAliases.COGNATES) add(a, f);
    for (const spec of FIELDS) {
      add(spec.id.replaceAll('_', ' '), spec.id);
      add(spec.id, spec.id);
    }
    return map;
  }
}
function discoveryField(n) {
  if (!Lexicon.DISCOVERY_WORDS.some((w) => TextMatching.containsWord(n, w))) return null;
  if (Lexicon.WHEN_WORDS.some((w) => TextMatching.containsWord(n, w))) return 'year_discovered';
  if (Lexicon.WHO_WORDS.some((w) => TextMatching.containsWord(n, w))) return 'discovered_by';
  return null;
}
function mentionsAlias(nq, alias) {
  if (alias.length < minimumLength(alias)) return false;
  if (TextMatching.containsToken(nq, nq, alias)) return true;
  if (alias.includes(' ')) return mentionsInflectedPhrase(nq, alias);
  if (alias.length < 5) return false;
  return TextMatching.splitQueryTokens(nq).some((w) => inflects(w, alias));
}
function inflects(word, alias, compounds = true) {
  if (word.length > alias.length && word.length - alias.length <= 3 && word.startsWith(alias)) return true;
  if (alias.endsWith('y') && word === alias.slice(0, -1) + 'ies') return true;
  if (compounds && alias.length >= 7) {
    const at = word.lastIndexOf(alias);
    if (at >= 4 && word.length - (at + alias.length) <= 3) return true;
  }
  const s = syncopate(alias);
  if (s == null) return false;
  return word.length > s.length && word.length - s.length <= 3 && word.startsWith(s);
}
function syncopate(alias) {
  if (alias.length < 5) return null;
  const v = alias.length - 2;
  if (!isSyncopeVowel(alias[v]) || isSyncopeVowel(alias[alias.length - 1]) || isSyncopeVowel(alias[v - 1])) return null;
  return alias.slice(0, v) + alias.slice(v + 1);
}
function mentionsInflectedPhrase(nq, alias) {
  const parts = alias.split(' ').filter(Boolean);
  if (parts.length < 2) return false;
  const words = TextMatching.splitQueryTokens(nq);
  for (let s = 0; s <= words.length - parts.length; s++) {
    const win = words.slice(s, s + parts.length);
    if (inflectsAt(win, parts, parts.length - 1) || inflectsAt(win, parts, 0)) return true;
  }
  return false;
}
function inflectsAt(win, parts, index) {
  const stem = parts[index];
  if (stem.length < 4) return false;
  for (let i = 0; i < parts.length; i++) if (i !== index && win[i] !== parts[i]) return false;
  const actual = win[index];
  return actual.length >= stem.length && actual.length - stem.length <= 3 && actual.startsWith(stem);
}

// ---------- QuantityScanner ----------
const NUMBER_WITH_UNIT_Q = jre('(-?\\d+(?:[.,]\\d+)?(?:\\s*[×x*]\\s*10\\s*\\^?\\s*-?\\d+)?)\\s*(°?[\\p{L}µμÅ°³²Ω]+[0-9³²]*(?:\\s*/\\s*[\\p{L}³²·()]+[0-9³²]*)?)?', 'gu');
const NUMBER_THEN_SCRIPT = jre('(-?\\d+(?:[.,]\\d+)?)\\s*([^\\s\\d]{1,8})', 'gu');
const SCRIPT_UNITS_BY_LENGTH = orderBy([...Lexicon.SCRIPT_UNIT_WORDS], desc((e) => e[0].length));
const TOKEN_PATTERN = jre('[^\\s,;()]+', 'g');
const NUMBER_PATTERN = jre('^-?\\d+(?:[.,]\\d+)?$');
const SCIENTIFIC_NOTATION = jre('^(-?[\\d.]+)[×x*]10\\^?(-?\\d+)$');

function numberOf(raw) {
  const text = raw.replaceAll(',', '.').replaceAll(' ', '');
  const e = SCIENTIFIC_NOTATION.exec(text);
  if (e) {
    const m = parseDouble(e[1]);
    if (m == null || !/^-?\d+$/.test(e[2])) return null;
    return m * Math.pow(10, Number(e[2]));
  }
  return parseDouble(text);
}
export const QuantityScanner = {
  scan(raw) {
    const found = new Map();
    for (const m of matchesOf(NUMBER_WITH_UNIT_Q, raw)) {
      const unitToken = m[2] ?? '';
      if (!unitToken.trim()) continue;
      const value = numberOf(m[1]);
      if (value == null) continue;
      const unit = UnitConverter.knownUnit(unitToken);
      if (unit == null) continue;
      const dimension = UnitConverter.dimensionOf(unit);
      if (dimension == null) continue;
      found.set(m.index, { value, unit, dimension, start: m.index, length: m[0].length, end: m.index + m[0].length });
    }
    for (const m of matchesOf(NUMBER_THEN_SCRIPT, raw)) {
      if (found.has(m.index)) continue;
      const value = numberOf(m[1]);
      if (value == null) continue;
      const tail = m[2];
      const unit = SCRIPT_UNITS_BY_LENGTH.find(([k]) => tail.startsWith(k))?.[1];
      if (unit == null) continue;
      const dimension = UnitConverter.dimensionOf(unit);
      if (dimension == null) continue;
      found.set(m.index, { value, unit, dimension, start: m.index, length: m[0].length, end: m.index + m[0].length });
    }
    return orderBy([...found.values()], (q) => q.start);
  },
  inUnit: (q, target) => UnitConverter.convert(q.value, q.unit, target),
  of: (raw, dim) => QuantityScanner.scan(raw).filter((q) => q.dimension === dim),
  firstOf: (raw, dim) => QuantityScanner.of(raw, dim)[0] ?? null,
  targetUnit(raw) {
    const tokens = matchesOf(TOKEN_PATTERN, raw).map((m) => m[0]);
    const isSource = (i) => i - 1 >= 0 && NUMBER_PATTERN.test(tokens[i - 1]);
    const unitAt = (i) => {
      const t = tokens[i];
      if (NUMBER_PATTERN.test(t)) return null;
      const known = UnitConverter.knownUnit(t);
      if (known != null) return known;
      if (Lexicon.SCRIPT_UNIT_WORDS.has(t)) return Lexicon.SCRIPT_UNIT_WORDS.get(t);
      return Lexicon.UNIT_WORDS.get(t.toLowerCase()) ?? null;
    };
    const isPrep = (i) => i >= 0 && i < tokens.length && Lexicon.UNIT_PREPOSITIONS.includes(tokens[i].toLowerCase());
    for (let i = 0; i < tokens.length; i++) {
      if (isSource(i)) continue;
      const u = unitAt(i);
      if (u != null && isPrep(i - 1)) return u;
    }
    for (let i = 0; i < tokens.length; i++) {
      if (isSource(i)) continue;
      const u = unitAt(i);
      if (u != null && isPrep(i + 1)) return u;
    }
    return null;
  },
};

// ---------- ClauseSplitter ----------
const CONJUNCTIONS = ['. ', '? ', '! ', ' and ', ' and, ', ' also ', ' plus ', ' och ', ' samt ', ' und ', ' sowie ', ' y ', ' e ', ' et ', ' en ', ' और ', ' اور ', ' 和 ', ' 并且 ', ' at ', '以及', '还有'];
const CLAUSE_OPENERS = [
  'how', 'what', 'which', 'why', 'when', 'where', 'who', 'is', 'are', 'does', 'do', 'can', 'tell me', 'show me', 'list', 'give me',
  'hur', 'vad', 'vilka', 'vilket', 'varfor', 'ar', 'visa', 'beratta', 'wie', 'was', 'welche', 'warum', 'ist', 'sind', 'zeige',
  'como', 'que', 'cual', 'por que', 'es', 'muestra', 'comment', 'quel', 'quelle', 'pourquoi', 'est', 'montre',
  'come', 'cosa', 'quale', 'perche', 'quanto', 'hoe', 'wat', 'watter', 'paano', 'ano', 'alin',
  'कैसे', 'क्या', 'कौन', 'کیسے', 'کیا', '如何', '什么', '哪个', 'qual', 'इसका', 'इसकी', 'इनका', 'इनकी', 'उसका', 'उसकी', '它的', '它们的',
];
const PROTECTED = ['between', 'from', 'compare', 'difference between', 'vs', 'versus'];
const LEADING_CONNECTIVES = new Set([...Lexicon.DISCOURSE_MARKERS, 'and', 'also', 'plus', 'och', 'und', 'y', 'et', 'e', 'please', 'then']);
const PROPERTY_LINKERS = new Set(['of', 'for', 'in', 'av', 'for', 'hos', 'von', 'des', 'der', 'vom', 'de', 'del', 'de la', 'du', 'di', 'dell', 'do', 'da', 'ng', 'ka', 'ki', 'का', 'की', 'کا', 'کی', '的']);
/** What ends a sentence. After a question mark anything may follow: "The density of gold? And silver?" */
const QUESTION_ENDS = ['? ', '؟ ', '？'];
const SENTENCE_ENDS = ['. ', '! ', '; ', '\n', '۔ ', '। ', '。', '！', '；'];
/** Words that open a question of its own wherever they stand, where "is" and "que" may go on with the one before. */
const QUESTION_OPENERS = [
  'how', 'what', 'why', 'tell me', 'show', 'list', 'give me', 'explain', 'describe', 'define', 'compare', 'convert', 'calculate', 'balance',
  'hur', 'vad', 'varfor', 'visa', 'beratta', 'forklara', 'jamfor', 'wie', 'was', 'warum', 'zeig', 'zeige', 'erklare', 'vergleiche',
  'como', 'cual', 'por que', 'muestra', 'explica', 'compara', 'comment', 'quel', 'quelle', 'quels', 'quelles', 'pourquoi', 'montre', 'explique',
  'cosa', 'qual e', 'perche', 'mostra', 'spiega', 'qual', 'quais', 'mostre', 'hoe', 'wat', 'watter', 'hoekom', 'waarom', 'wys',
  'paano', 'ano ang', 'bakit', 'ipakita', 'कैसे', 'क्यों', 'کیسے', 'کیوں', '如何', '为什么', '什么', '怎么',
];
/** These open a question after "and", but after a comma they may as well go on about what was said: "gold, which is". */
const RELATIVE_OPENERS = [
  'which', 'when', 'where', 'who', 'vilka', 'vilket', 'vilken', 'nar', 'var', 'vem', 'welche', 'welcher', 'welches', 'wann', 'wo', 'wer',
  'cuando', 'donde', 'quien', 'quand', 'qui', 'quando', 'dove', 'chi', 'quale', 'quali', 'onde', 'quem', 'wanneer', 'kailan', 'sino', 'alin',
];
const LIST_MARK = /^(?:[-–•*]|\d{1,2}[.)])\s+/;
const hasHan = (t) => units(t).some(isHan);
/** `text` as the lookups read it, letter for letter, so that a place in it is the same place in the text. */
const aligned = (text) => units(text).map((c) => {
  const n = TextMatching.normalizeForLookup(c);
  return n.length === 1 ? n : c;
}).join('');
const opensWith = (n, openers) => openers.some((o) => n === o || n.startsWith(o + ' ') || (hasHan(o) && n.startsWith(o)));

export const ClauseSplitter = {
  /** The questions in `query`, or null when it is one. */
  split(query) {
    const all = ClauseSplitter.sentences(query).flatMap((s) => ClauseSplitter.clauses(s));
    return all.length > 1 ? all : null;
  },
  /** The parts that are questions of their own beyond doubt: sentences, and what follows "and what is". */
  sentences: (query) => cutAll(query, true),
  /** The parts of a sentence that "and" seems to join: "tell me about gold and the density of silver". */
  clauses: (query) => cutAll(query, false),
  /** Whether `text` puts a question or asks for something, rather than telling something. */
  asks(text) {
    const n = TextMatching.normalizeForLookup(text.trim());
    return /[?？؟]$/.test(n) || opensWith(n, CLAUSE_OPENERS) || opensWith(n, QUESTION_OPENERS) || opensWith(n, RELATIVE_OPENERS) || Lexicon.DEFINITION_FRAMES.some((f) => n.includes(f));
  },
};
function cutAll(query, firm) {
  const parts = [];
  let rest = query.trim().replace(LIST_MARK, '');
  for (;;) {
    const cut = cutOnce(rest, firm);
    parts.push(cut ? cut[0] : rest);
    if (!cut) return parts.filter((p) => p.trim());
    rest = cut[1];
  }
}
/** What stands before and after the first place where a new question begins, or null. */
function cutOnce(query, firm) {
  const text = aligned(query);
  const least = hasHan(query) ? 4 : 8;
  for (const [mark, at] of occurrences(text, firm ? [...QUESTION_ENDS, ...SENTENCE_ENDS, ', ', '，', ...CONJUNCTIONS] : CONJUNCTIONS)) {
    const asked = QUESTION_ENDS.includes(mark);
    const head = query.slice(0, asked ? at + 1 : at).trim();
    const tail = query.slice(at + mark.length).trim();
    const floor = asked || mark === '\n' ? 2 : least;
    if (head.length < floor || tail.length < floor) continue;
    const [asksFor, stripped] = withoutConnectives(tail.replace(LIST_MARK, ''));
    if (!asksFor.trim()) continue;
    const n = TextMatching.normalizeForLookup(asksFor);
    if (!(firm ? startsAQuestion(mark, head, tail, n, stripped) : joinsAQuestion(head, n, stripped))) continue;
    return [head, asksFor];
  }
  return null;
}
function startsAQuestion(mark, head, tail, n, stripped) {
  if (QUESTION_ENDS.includes(mark)) return true;
  const opens = opensWith(n, CLAUSE_OPENERS) || opensWith(n, QUESTION_OPENERS) || opensWith(n, RELATIVE_OPENERS);
  // A line that only wraps goes on with the one before.
  if (mark === '\n') return opens || LIST_MARK.test(tail) || /[.:;!。：！]$/.test(head);
  if (SENTENCE_ENDS.includes(mark)) return opens || hasHan(n) || readsAsAsk(n, stripped);
  if (!ClauseSplitter.asks(head)) return false;
  const comma = mark === ', ' || mark === '，';
  return opensWith(n, QUESTION_OPENERS) || (!comma && opensWith(n, RELATIVE_OPENERS));
}
function joinsAQuestion(head, n, stripped) {
  const before = TextMatching.normalizeForLookup(head);
  if (PROTECTED.some((p) => TextMatching.containsWord(before, p))) return false;
  return opensWith(n, CLAUSE_OPENERS) || readsAsAsk(n, stripped);
}
/** "additionally, how dense is it" without its first word, and whether there was one. */
function withoutConnectives(text) {
  let rest = text;
  let stripped = false;
  for (;;) {
    let end = rest.search(/[ ,]/);
    if (end < 0) end = rest.length;
    const first = trimChars(TextMatching.normalizeForLookup(rest.slice(0, end)), [',']);
    if (!LEADING_CONNECTIVES.has(first)) return [rest, stripped];
    rest = trimChars(rest.slice(end), [' ', ','], true, false);
    stripped = true;
  }
}
function occurrences(text, marks) {
  const found = [];
  for (const mark of distinct(marks)) {
    for (let at = text.indexOf(mark); at >= 0; at = text.indexOf(mark, at + 1)) found.push([mark, at]);
  }
  return orderBy(found, (f) => f[1]);
}
function readsAsAsk(tn, lenient) {
  const tokens = TextMatching.splitQueryTokens(tn);
  if (lenient) return tokens.length >= 2;
  if (tokens.length < 3) return false;
  const linkerAt = tokens.findIndex((t) => PROPERTY_LINKERS.has(t));
  return linkerAt > 0 && linkerAt < tokens.length - 1;
}

// ---------- OperatorExtractor ----------
const NUMBER_WITH_UNIT = jre('(-?\\d+(?:[.,]\\d+)?)\\s*(°?[a-zA-Zµμ°/³²Ω]+(?:/[a-zA-Z·()]+)?)?', 'g');
const TOP_N_PATTERN = jre('\\b(?:top|first|best|de|die|los|les|i|as)?\\s*(\\d{1,3})\\s*(?=\\p{L})', 'u');
const EXPLICIT_TOP_N = jre('\\btop\\s+(\\d{1,3})\\b');
const NUMBER_AFTER_WORD = jre('^\\D{0,2}(\\d{1,2})');
const NUMBER_BEFORE_WORD = jre('(\\d{1,2})\\D{0,2}$');
const SERIES_WORDS_BY_LENGTH = orderBy([...Lexicon.SERIES_WORDS], desc((e) => e[0].length));
const UNIT_WORDS_BY_LENGTH = orderBy([...Lexicon.UNIT_WORDS], desc((e) => e[0].length));
const RANK_ORDINALS_BY_LENGTH = orderBy([...Lexicon.RANK_ORDINALS], desc((e) => e[0].length));
const DEGREE_MARKERS = [...Lexicon.MOST, ...Lexicon.LEAST];
const MULTI_WORD_DEGREE = DEGREE_MARKERS.filter((m) => m.includes(' '));
const PERIOD_WORDS = ['period', 'periode', 'periodo', 'row', 'rad', 'rangee', 'fila', 'zeile', 'hang', 'पंक्ति', 'आवर्त', '周期', 'dor', 'دور', 'panahon', 'periodo'];
const GROUP_WORDS = ['group', 'grupp', 'gruppe', 'groupe', 'grupo', 'gruppo', 'column', 'kolumn', 'spalte', 'colonne', 'columna', 'colonna', 'kolom', 'hanay', 'hilera', 'समूह', '族', 'gurooh', 'groep', 'گروپ', 'pangkat'];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PERIOD_OR_GROUP_RE = new RegExp(`(?:${[...PERIOD_WORDS, ...GROUP_WORDS].map(escapeRe).join('|')})\\s*\\d{1,2}|\\d{1,2}\\s*(?:${[...PERIOD_WORDS, ...GROUP_WORDS].map(escapeRe).join('|')})`, 'g');

export function mentions(query, phrase) {
  if (!phrase || !phrase.trim()) return false;
  return phrase.includes(' ') || units(phrase).some((c) => c.charCodeAt(0) > 0x2000) ? query.includes(phrase) : TextMatching.containsWord(query, phrase);
}
export function mentionsFamily(query, phrase) {
  if (mentions(query, phrase)) return true;
  if (phrase.length < 5 || phrase.includes(' ')) return false;
  return TextMatching.splitQueryTokens(query).some((w) => w.length > phrase.length && w.length - phrase.length <= 4 && w.startsWith(phrase));
}
const longestMatch = (q, phrases) => phrases.reduce((best, p) => (mentions(q, p) && (best == null || p.length > best.length) ? p : best), null);
function firstMention(q, phrases) {
  let best = null, bestAt = Infinity;
  for (const p of phrases) {
    if (!mentionsFamily(q, p)) continue;
    const at = q.indexOf(p);
    if (at >= bestAt) continue;
    bestAt = at;
    best = p;
  }
  return best;
}
const subAfter = (t, d) => {
  const at = t.indexOf(d);
  return at < 0 ? t : t.slice(at + d.length);
};
const subBefore = (t, d) => {
  const at = t.indexOf(d);
  return at < 0 ? t : t.slice(0, at);
};
const subAfterLast = (t, c) => {
  const at = t.lastIndexOf(c);
  return at < 0 ? t : t.slice(at + 1);
};
const unitOfRaw = (raw) => (Lexicon.UNIT_WORDS.has(raw.toLowerCase()) ? Lexicon.UNIT_WORDS.get(raw.toLowerCase()) : UnitConverter.canonical(raw));
function quantityOf(m) {
  const value = parseDouble(m[1].replace(',', '.'));
  if (value == null) return null;
  const rawUnit = m[2] ?? '';
  const unit = rawUnit.trim() ? unitOfRaw(rawUnit) : null;
  return quantity(value, { unit, display: m[0].trim() });
}
function numberBefore(q, phrase) {
  const at = q.indexOf(phrase);
  if (at <= 0) return null;
  const ms = matchesOf(NUMBER_WITH_UNIT, q.slice(0, at));
  return ms.length ? quantityOf(ms[ms.length - 1]) : null;
}
function numberAfter(q, phrase) {
  const at = q.indexOf(phrase);
  if (at < 0) return null;
  const m = matchesOf(NUMBER_WITH_UNIT, q.slice(at + phrase.length))[0];
  return m ? quantityOf(m) : null;
}
function marksDegree(q, marker) {
  if (marker.includes(' ')) return q.includes(marker);
  if (mentionsFamily(q, marker)) return true;
  if (marker.length < 5) return false;
  return TextMatching.splitQueryTokens(q).some((t) => t.length > marker.length && t.endsWith(marker));
}
function marksStatistic(q, marker) {
  if (mentionsFamily(q, marker)) return true;
  if (marker.length < 5 || marker.includes(' ')) return false;
  return TextMatching.splitQueryTokens(q).some((t) => t.length > marker.length && t.startsWith(marker));
}
function carriesComparisonParticle(q) {
  let masked = q;
  for (const m of MULTI_WORD_DEGREE) masked = masked.replaceAll(m, ' '.repeat(m.length));
  let degreeAt = null;
  for (const m of DEGREE_MARKERS) {
    if (!marksDegree(q, m)) continue;
    const at = q.indexOf(m);
    if (at < 0) continue;
    if (degreeAt == null || at < degreeAt) degreeAt = at;
  }
  for (const p of Lexicon.THAN_WORDS) {
    if (!mentions(masked, p)) continue;
    if (degreeAt == null) return true;
    if (degreeAt <= masked.length && masked.indexOf(p, degreeAt) >= 0) return true;
  }
  return false;
}
function invert(f) {
  if (f.type === 'IsRadioactive') return F.isRadioactive(!f.radioactive);
  if (f.type === 'IsSynthetic') return F.isSynthetic(!f.synthetic);
  if (f.type === 'IsMetal') return F.isMetal(!f.metal);
  return f;
}
const numStr = (v) => numberText(Math.round(v * 1e10) / 1e10);
function joinedPairIn(text) {
  let best = null, bestAt = Infinity;
  for (const j of Lexicon.RANGE_JOINERS) {
    const spaced = text.indexOf(` ${j} `);
    const present = spaced >= 0 || (Tokenizer.isUnspacedScript(j) && text.includes(j));
    if (!present) continue;
    const at = spaced >= 0 ? spaced : text.indexOf(j);
    if (at >= bestAt) continue;
    bestAt = at;
    best = j;
  }
  return best;
}
function rangeOf(q) {
  const opener = Lexicon.BETWEEN_WORDS.find((w) => mentions(q, w));
  if (opener == null) return null;
  const after = subAfter(q, opener);
  const before = subBefore(q, opener);
  const tail = joinedPairIn(after) != null ? after : before;
  const joiner = joinedPairIn(tail);
  if (joiner == null) return null;
  const sep = tail.includes(` ${joiner} `) ? ` ${joiner} ` : joiner;
  const low = matchesOf(NUMBER_WITH_UNIT, subBefore(tail, sep))[0];
  const high = matchesOf(NUMBER_WITH_UNIT, subAfter(tail, sep))[0];
  if (!low || !high) return null;
  const lv = parseDouble(low[1].replace(',', '.'));
  const hv = parseDouble(high[1].replace(',', '.'));
  if (lv == null || hv == null) return null;
  const rawUnit = (high[2] ?? '').trim() ? high[2] : (low[2] ?? '').trim() ? low[2] : null;
  const unit = rawUnit != null ? unitOfRaw(rawUnit) : null;
  return { low: quantity(Math.min(lv, hv), { unit, display: `${numStr(lv)}–${numStr(hv)}` }), high: Math.max(lv, hv) };
}
const hasSuperlative = (q) => Lexicon.MOST.some((m) => mentions(q, m)) || Lexicon.LEAST.some((m) => mentions(q, m));
function rankOrdinal(q) {
  if (!hasSuperlative(q)) return null;
  for (const [w, n] of RANK_ORDINALS_BY_LENGTH) if (mentions(q, w)) return n;
  return null;
}
function topN(q) {
  const ex = EXPLICIT_TOP_N.exec(q);
  if (ex) return clamp(parseInt(ex[1], 10), 1, 118);
  if (!hasSuperlative(q)) return null;
  const m = TOP_N_PATTERN.exec(q.replace(PERIOD_OR_GROUP_RE, ' '));
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n >= 2 && n <= 118 ? n : null;
}
function targetUnitOf(q) {
  for (const [word, unit] of UNIT_WORDS_BY_LENGTH) {
    if (word.length < 2) continue;
    if (!mentions(q, word)) continue;
    const at = q.indexOf(word);
    const before = subAfterLast(q.slice(0, at).trimEnd(), ' ');
    const after = subBefore(q.slice(at + word.length).trimStart(), ' ');
    if (Lexicon.UNIT_PREPOSITIONS.includes(before) || Lexicon.UNIT_PREPOSITIONS.includes(after) || word.length > 6) return unit;
  }
  return null;
}
function ordinalOf(q) {
  for (const [w, n] of Lexicon.ORDINALS) if (mentions(q, w)) return n;
  return null;
}
function numberNear(q, words) {
  for (const w of words) {
    const at = q.indexOf(w);
    if (at < 0) continue;
    const a = NUMBER_AFTER_WORD.exec(q.slice(at + w.length));
    if (a) return parseInt(a[1], 10);
    const b = NUMBER_BEFORE_WORD.exec(q.slice(0, at));
    if (b) return parseInt(b[1], 10);
  }
  return null;
}
function periodOrGroup(q) {
  const found = []; // both, for "the element in group 17 and period 4"
  const p = numberNear(q, PERIOD_WORDS);
  if (p != null && p >= 1 && p <= 7) found.push(F.inPeriod(p));
  const g = numberNear(q, GROUP_WORDS);
  if (g != null && g >= 1 && g <= 18) found.push(F.inGroup(g));
  return found;
}

export function hasOperatorEvidence(o) {
  return o.comparators.length > 0 || o.subsetFilters.length > 0 || o.aggregation !== 'None' || o.superlativeDescending != null || o.topN != null || o.targetUnit != null || o.range != null;
}
export const emptyOperators = () => ({ comparators: [], subsetFilters: [], aggregation: 'None', superlativeDescending: null, topN: null, targetUnit: null, ordinal: null, isListQuestion: false, range: null, rankOrdinal: null });

export const OperatorExtractor = {
  extract(rawQuery) {
    const q = TextMatching.normalizeForLookup(rawQuery);
    const comparators = [];
    const subsets = [];
    const greater = longestMatch(q, Lexicon.GREATER);
    const less = longestMatch(q, Lexicon.LESS);
    if (greater != null) {
      const gt = numberAfter(q, greater) ?? numberBefore(q, greater);
      if (gt) comparators.push(['Gt', gt]);
    }
    if (less != null) {
      const lt = numberBefore(q, less) ?? numberAfter(q, less);
      if (lt) comparators.push(['Lt', lt]);
    }
    const series = new Set();
    let remaining = q;
    for (const [word, ids] of SERIES_WORDS_BY_LENGTH) {
      if (!mentionsFamily(remaining, word)) continue;
      for (const id of ids) series.add(id);
      remaining = remaining.replaceAll(word, ' ');
    }
    if (series.size) subsets.push(F.inSeries(series));
    else if (Lexicon.METAL_WORDS.some((w) => mentions(q, w))) subsets.push(F.isMetal(true));
    for (const [word, block] of Lexicon.BLOCK_WORDS) {
      if (!mentions(q, word)) continue;
      subsets.push(F.inBlock(block));
      break;
    }
    for (const p of Lexicon.PHASE_EXEMPT_PHRASES) if (remaining.includes(p)) remaining = remaining.replaceAll(p, ' ');
    for (const [word, phase] of Lexicon.PHASE_WORDS) {
      if (!mentions(remaining, word)) continue;
      subsets.push(F.inPhase(phase));
      break;
    }
    if (Lexicon.RADIOACTIVE_WORDS.some((w) => mentions(q, w))) subsets.push(F.isRadioactive(true));
    if (Lexicon.NATURAL_WORDS.some((w) => mentions(q, w))) subsets.push(F.isSynthetic(false));
    else if (Lexicon.SYNTHETIC_WORDS.some((w) => mentions(q, w))) subsets.push(F.isSynthetic(true));
    const structural = periodOrGroup(q);
    subsets.push(...structural);
    let aggregation = 'None';
    if (Lexicon.MEDIAN.some((m) => marksStatistic(q, m))) aggregation = 'Median';
    else if (Lexicon.AVERAGE.some((m) => marksStatistic(q, m))) aggregation = 'Avg';
    else if (Lexicon.SUM.some((m) => mentionsFamily(q, m))) aggregation = 'Sum';
    // "Elements named after countries" counts nothing.
    else if (Lexicon.COUNT.some((m) => mentionsFamily(q.replaceAll('countr', ' '), m))) aggregation = 'Count';
    const particle = carriesComparisonParticle(q);
    const most = !particle && Lexicon.MOST.some((m) => marksDegree(q, m));
    const least = !particle && Lexicon.LEAST.some((m) => marksDegree(q, m));
    let descending;
    if (least && !most) descending = false;
    else if (most && !least) descending = true;
    else if (most && least) {
      const lm = firstMention(q, Lexicon.LEAST);
      const mm = firstMention(q, Lexicon.MOST);
      const la = q.indexOf(lm), ma = q.indexOf(mm);
      descending = la !== ma ? la > ma : lm.length <= mm.length;
    } else descending = null;
    const negated = Lexicon.NEGATIONS.some((n) => (n.endsWith(' ') ? TextMatching.containsWord(q, n.trim()) : q.includes(n)));
    return {
      comparators,
      subsetFilters: negated ? subsets.map(invert) : subsets,
      aggregation,
      superlativeDescending: descending,
      topN: topN(q),
      targetUnit: targetUnitOf(q),
      ordinal: ordinalOf(q),
      isListQuestion: Lexicon.WHICH.some((w) => q.startsWith(w + ' ') || mentions(q, w)) || [...Lexicon.PLURAL_SERIES_WORDS].some((w) => q.includes(w)),
      range: rangeOf(q),
      rankOrdinal: rankOrdinal(q),
    };
  },
};

// ---------- Morphology ----------
const STATISTICS = new Set([...Lexicon.AVERAGE, ...Lexicon.MEDIAN, ...Lexicon.SUM].filter((w) => !w.includes(' ') && w.length >= 4));
const CLOSERS = orderBy([...STATISTICS, ...Lexicon.COMPOUND_HEADS], desc((w) => w.length));
const MARKERS = new Set([...Lexicon.MOST, ...Lexicon.LEAST]);
export class Morphology {
  constructor(fields) {
    this.fields = fields;
  }
  expand(query) {
    return query.replace(/\S+/gu, (t) => this.rewrite(t) ?? t);
  }
  rewrite(token) {
    const start = units(token).findIndex(isLetter);
    if (start < 0) return null;
    let end = -1;
    for (let i = token.length - 1; i >= 0; i--) if (isLetter(token[i])) { end = i; break; }
    const core = token.slice(start, end + 1);
    if (units(core).some((c) => !isLetter(c) && c !== '-')) return null;
    const folded = TextMatching.normalizeForLookup(core);
    const r = this.pinaka(folded) ?? this.superlativeSuffix(folded) ?? this.decompound(folded);
    return r == null ? null : token.slice(0, start) + r + token.slice(end + 1);
  }
  pinaka(word) {
    if (!word.startsWith('pinaka') || this.fields.isFieldWord(word)) return null;
    let body = word.slice(6);
    if (body.startsWith('-')) body = body.slice(1);
    if (!body) return null;
    const stems = [body];
    if (body.endsWith('ng')) stems.push(body.slice(0, -2), body.slice(0, -1));
    for (const stem of stems) {
      const whole = 'pinaka' + stem;
      if (whole !== word && (MARKERS.has(whole) || this.fields.isFieldWord(whole))) return whole;
      if (Lexicon.SUPERLATIVE_STEMS.has(stem)) return Lexicon.SUPERLATIVE_STEMS.get(stem);
      if (this.fields.isFieldWord(stem)) return `most ${stem}`;
    }
    return null;
  }
  superlativeSuffix(word) {
    if (!word.endsWith('ste') || word.length <= 5 || this.fields.isFieldWord(word)) return null;
    const stem = word.slice(0, -3);
    if (Lexicon.SUPERLATIVE_STEMS.has(stem)) return Lexicon.SUPERLATIVE_STEMS.get(stem);
    return stem.length >= 4 && !MARKERS.has(word) && this.fields.isFieldWord(stem) ? `most ${stem}` : null;
  }
  decompound(word) {
    if (word.length < 8 || !units(word).every(isLetter) || this.isWord(word)) return null;
    for (let split = word.length - 4; split >= 4; split--) {
      const first = word.slice(0, split);
      if (!(this.fields.isFieldWord(first) || STATISTICS.has(first))) continue;
      for (const link of ['', 's']) {
        if (word.substr(split, link.length) !== link) continue;
        const rest = word.slice(split + link.length);
        if (rest.length >= 4 && this.isWord(rest)) return `${first} ${rest}`;
      }
    }
    return null;
  }
  isWord(part) {
    return this.fields.knowsWord(part) || CLOSERS.some((c) => part.startsWith(c) && part.length - c.length <= 3);
  }
}

// ---------- Speller ----------
const isLatinLetter = (c) => (c >= 'a' && c <= 'z') || isLatin(c);
export class Speller {
  constructor(senses, known) {
    this.senses = senses; // Map word → Set
    this.protected = new Set([...known, ...senses.keys()]);
    this.byLength = new Map();
    for (const k of senses.keys()) {
      if (!this.byLength.has(k.length)) this.byLength.set(k.length, []);
      this.byLength.get(k.length).push(k);
    }
  }
  correct(query) {
    return query.replace(/\p{L}+/gu, (w) => this.correction(w) ?? w);
  }
  correction(word) {
    const folded = TextMatching.normalizeForLookup(word);
    if (folded.length < 4 || !units(folded).every(isLatinLetter)) return null;
    if (this.protected.has(folded) || FuzzyMatch.isAffirmative(folded)) return null;
    const max = folded.length >= 8 ? 2 : 1;
    let best = Infinity;
    let nearest = [];
    for (let len = folded.length - max; len <= folded.length + max; len++) {
      for (const c of this.byLength.get(len) ?? []) {
        const d = Speller.distance(folded, c, max);
        if (d > max || d > best) continue;
        if (d < best) {
          best = d;
          nearest = [];
        }
        nearest.push(c);
      }
    }
    if (!nearest.length) return null;
    let shared = [...this.senses.get(nearest[0])];
    for (const c of nearest.slice(1)) shared = shared.filter((s) => this.senses.get(c).has(s));
    return shared.length ? [...nearest].sort(ordinal)[0] : null;
  }
  static distance(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    const rows = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = 0; i <= a.length; i++) rows[i][0] = i;
    for (let j = 0; j <= b.length; j++) rows[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      let rowMin = Infinity;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let d = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, rows[i - 2][j - 2] + 1);
        rows[i][j] = d;
        rowMin = Math.min(rowMin, d);
      }
      if (rowMin > limit) return limit + 1;
    }
    return rows[a.length][b.length];
  }
  static build(elementNames, fieldWords) {
    const senses = new Map();
    const add = (word, sense) => {
      if (word.length < 4 || !units(word).every(isLatinLetter)) return;
      if (!senses.has(word)) senses.set(word, new Set());
      senses.get(word).add(sense);
    };
    const addPhrases = (phrases, sense) => {
      for (const p of phrases) for (const w of p.split(' ')) add(w, sense);
    };
    for (const [name, key] of elementNames) add(name, 'element:' + key);
    for (const [word, ids] of fieldWords) for (const id of ids) add(word, 'field:' + id);
    addPhrases(Lexicon.MOST, 'most');
    addPhrases(Lexicon.LEAST, 'least');
    addPhrases(Lexicon.AVERAGE, 'average');
    addPhrases(Lexicon.MEDIAN, 'median');
    addPhrases(Lexicon.SUM, 'sum');
    addPhrases(Lexicon.COUNT, 'count');
    addPhrases(Lexicon.METAL_WORDS, 'metal');
    for (const [word, ids] of Lexicon.SERIES_WORDS) addPhrases([word], 'series:' + [...ids].sort(ordinal).join(','));
    for (const [word, phase] of Lexicon.PHASE_WORDS) addPhrases([word], 'phase:' + phase);
    const known = new Set();
    for (const list of Lexicon.STOPWORDS.values()) for (const e of list) for (const w of e.split(' ')) known.add(w);
    for (const e of Lexicon.DEFER_TO_PERSONALITY) for (const w of e.split(' ')) known.add(w);
    for (const w of Lexicon.NEVER_CORRECTED) known.add(w);
    for (const w of known) senses.delete(w);
    return new Speller(senses, known);
  }
}

// ---------- LanguageDetector ----------
const FORMULA = /(?<![\p{L}\p{N}])(?:[A-Z][a-z]?[0-9]*|[()][0-9]*)+(?![\p{L}\p{N}])/gu;
const UNIT_SET = new Set([...Lexicon.UNIT_WORDS.keys()].filter((k) => !k.includes(' ')));
const withoutFormulas = (t) => t.replace(FORMULA, (m) => (units(m).some(isAsciiDigit) || units(m).filter((c) => c >= 'A' && c <= 'Z').length >= 2 ? ' '.repeat(m.length) : m));
const bare = (l) => {
  const d = l.indexOf('-');
  return d > 0 ? l.slice(0, d) : l;
};
export class LanguageDetector {
  constructor(counts, totals) {
    this.counts = counts; // Map lang → Map trigram → count
    this.vocabulary = new Set();
    for (const t of counts.values()) for (const k of t.keys()) this.vocabulary.add(k);
    this.languages = [...counts.keys()].sort(ordinal);
    this.denominators = new Map(this.languages.map((l) => [l, Math.log((totals.get(l) ?? 0) + this.vocabulary.size)]));
  }
  scores(message) {
    const total = new Map();
    let anyKnown = false;
    for (const word of LanguageDetector.words(message)) {
      const known = word.filter((t) => this.vocabulary.has(t));
      if (!known.length) continue;
      anyKnown = true;
      const likelihood = new Map();
      for (const lang of this.languages) {
        const table = this.counts.get(lang);
        const den = this.denominators.get(lang);
        let sum = 0;
        for (const t of known) sum += Math.log((table.get(t) ?? 0) + 1) - den;
        likelihood.set(lang, sum);
      }
      const best = Math.max(...likelihood.values());
      for (const [lang, ll] of likelihood) total.set(lang, (total.get(lang) ?? 0) + Math.max(ll - best, -16));
    }
    return anyKnown ? total : new Map();
  }
  detect(message, active, byElementNames) {
    if (LanguageDetector.wordCount(message) < 2) return byElementNames(message, active);
    const scores = this.scores(message);
    if (!scores.size) return byElementNames(message, active);
    const ranked = orderBy([...scores], desc((e) => e[1]), [(e) => e[0], 1]);
    let choice = ranked[0][0];
    if (ranked.length > 1 && ranked[0][1] - ranked[1][1] < 1) {
      const named = byElementNames(message, active);
      if (named === ranked[1][0]) choice = named;
    }
    if (bare(choice).toLowerCase() === bare(active).toLowerCase()) return active;
    if (!scores.has(bare(active))) return choice;
    return scores.get(choice) - scores.get(bare(active)) >= 13 ? choice : active;
  }
  static words(text) {
    const out = [];
    let word = '';
    const flush = () => {
      if (!word) return;
      const padded = ' ' + word + ' ';
      if (!UNIT_SET.has(word)) out.push(Array.from({ length: padded.length - 2 }, (_, i) => padded.substr(i, 3)));
      word = '';
    };
    for (const c of units(withoutFormulas(text.normalize('NFKC')))) {
      if (isHan(c)) {
        flush();
        word += c;
        flush();
      } else if (isLetter(c) || isMark(c)) word += c.toLowerCase();
      else flush();
    }
    flush();
    return out;
  }
  static wordCount(text) {
    let words = 0, inWord = false;
    for (const c of units(withoutFormulas(text.normalize('NFKC')))) {
      if (isHan(c)) {
        words++;
        inWord = false;
      } else if (isLetter(c) || isMark(c)) {
        if (!inWord) words++;
        inWord = true;
      } else inWord = false;
    }
    return words;
  }
  static parse(text) {
    if (!text || !text.trim()) return null;
    const counts = new Map();
    const totals = new Map();
    for (const line of text.split('\n')) {
      if (!line.trim() || line.startsWith('#') || line.startsWith('lang\t')) continue;
      const cells = line.replace(/\r+$/, '').split('\t');
      if (cells.length < 3 || !/^\d+$/.test(cells[2])) continue;
      const n = parseInt(cells[2], 10);
      if (cells[1] === '*') totals.set(cells[0], n);
      else {
        if (!counts.has(cells[0])) counts.set(cells[0], new Map());
        counts.get(cells[0]).set(cells[1].replaceAll('_', ' '), n);
      }
    }
    return counts.size === 0 ? null : new LanguageDetector(counts, totals);
  }
}

// ---------- Arbiter ----------
export const BRANCHES = [
  'DeferToPersonality', 'OutOfRangeElement', 'UnbackedExplanation', 'UnbackedConcept', 'CountOfAllElements', 'Calculation',
  'ShowSteps', 'SetOfAnElement', 'UnitConvert', 'Compound', 'NarrativeDecline', 'EtymologyDecline', 'Explanation',
  'ComparativeAgainstFocus', 'ComparativeOverPrevious', 'PeriphrasticComparative', 'DirectComparative', 'Aggregate',
  'SuperlativeOrFilteredList', 'Trend', 'SubsetList', 'FieldCoverageList', 'CompareWithFocus', 'Neighbour', 'Alloy',
  'SelectiveComparison', 'Comparison', 'Isotopes', 'Safety', 'EmissionSpectrum', 'CategoryLookup', 'PropertyLookup',
  'DatasetRow', 'NoMatch',
];
const branchIndex = (b) => BRANCHES.indexOf(b);
const proposalScore = (p) => p.uses.size;
export const Arbiter = {
  preempts: (b) => branchIndex(b) <= branchIndex('Explanation'),
  byOrder: (ps) => (ps.length ? ps.reduce((a, p) => (branchIndex(p.branch) < branchIndex(a.branch) ? p : a)) : null),
  pick(ps) {
    let best = Arbiter.byOrder(ps);
    if (!best) return null;
    if (Arbiter.preempts(best.branch)) return best;
    for (const p of ps) {
      if (proposalScore(p) > proposalScore(best) || (proposalScore(p) === proposalScore(best) && branchIndex(p.branch) < branchIndex(best.branch))) best = p;
    }
    return best;
  },
  uses(plan, said, cues) {
    const uses = new Set();
    if (said) {
      for (const k of elementKeys(plan).filter((k) => said.elements.has(k))) uses.add(`element ${k}`);
      for (const f of [...plan.fieldIds, plan.sortField].filter((x) => x != null && said.fields.has(x))) uses.add(`field ${f}`);
      const stated = plan.filters.filter((f) => !said.inheritedFilters.some((g) => filterEquals(f, g)));
      stated.forEach((f, i) => uses.add(`filter ${i + 1}`));
      if (plan.aggregation !== 'None' && said.statistic) uses.add('statistic');
      if (plan.targetUnit != null && plan.targetUnit === said.unit) uses.add('unit');
    }
    for (const c of cues) uses.add(c);
    return uses;
  },
};
