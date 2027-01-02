// Ask Atomic, retrieval: the port of the Windows app's Atomic.Core/Ai/Retrieval (Tokenizer, TextMatching, Bm25Index,
// EntityResolver, HybridRetriever) and Text/FuzzyMatch. Strings are walked by UTF-16 code unit, as C# does.
import { jre, isHan, isLatin, isArabic, isLetter, isLetterOrDigit, orderBy, desc, distinct, ordinal } from './text.js';
import { recValue } from './data.js';
import * as Lexicon from './lexicon.js';

const units = (s) => s.split('');
const isCombining = (c) => /^[\p{Mn}\p{Mc}\p{Me}]$/u.test(c);
const isNsm = (c) => /^\p{Mn}$/u.test(c);
const isDigitU = (c) => /^\p{Nd}$/u.test(c);

// ---------- Tokenizer ----------
const LATIN_SUFFIXES = ['es', 'en', 'er', 's', 'e'];
const ARABIC_FOLD = { 'ي': 'ی', 'ك': 'ک', 'ه': 'ہ', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا' };
const isArabicDiacritic = (c) => (c >= 'ً' && c <= 'ْ') || c === 'ٰ' || c === '‌' || c === 'ـ';

export const Tokenizer = {
  tokenize(text, language = 'en') {
    const tokens = [];
    if (!text || !text.trim()) return tokens;
    let buffer = '';
    let han = '';
    const flushLatin = () => {
      if (buffer) emitAlphabetic(buffer, language, tokens);
      buffer = '';
    };
    const flushHan = () => {
      if (!han) return;
      for (const c of units(han)) tokens.push(c);
      for (let i = 0; i < han.length - 1; i++) tokens.push(han.substr(i, 2));
      han = '';
    };
    for (const c of units(Tokenizer.normalize(text))) {
      if (isHan(c)) {
        flushLatin();
        han += c;
      } else if (isLetterOrDigit(c) || isCombining(c)) {
        flushHan();
        buffer += c;
      } else {
        flushHan();
        flushLatin();
      }
    }
    flushHan();
    flushLatin();
    return tokens;
  },
  normalize(text) {
    const d = text.normalize('NFKC').toLowerCase().normalize('NFD');
    let sb = '';
    let lastLatin = false;
    for (const c of units(d)) {
      if (isArabicDiacritic(c)) continue;
      if (isNsm(c)) {
        if (lastLatin) continue;
        sb += c;
        continue;
      }
      lastLatin = isLatin(c);
      sb += c;
    }
    return sb;
  },
  foldLatinSuffix(token) {
    if (token.length <= 5) return token;
    if (units(token).some(isDigitU)) return token;
    for (const s of LATIN_SUFFIXES) if (token.length - s.length >= 4 && token.endsWith(s)) return token.slice(0, -s.length);
    return token;
  },
  isHan: (c) => isHan(c),
  isUnspacedScript: (t) => units(t).some(isHan),
};
function emitAlphabetic(token, language, into) {
  if (!token) return;
  const cleaned = units(token).some(isArabic) ? units(token).filter((c) => !isArabicDiacritic(c)).map((c) => ARABIC_FOLD[c] ?? c).join('') : token;
  if (!cleaned) return;
  into.push(cleaned);
  const folded = Tokenizer.foldLatinSuffix(cleaned, language);
  if (folded !== cleaned) into.push(folded);
}

// ---------- TextMatching ----------
const TOKEN_SPLIT = /[^\p{L}\p{M}0-9]+/u;
const WORD_SPLIT = /[^\p{L}0-9]+/u;
const charAt = (s, i) => (i >= 0 && i < s.length ? s[i] : null);
const isWordChar = (c) => c != null && (isLetterOrDigit(c) || c === '_' || isCombining(c));

export const TextMatching = {
  normalizeForLookup(text) {
    const nfd = text.toLowerCase().replaceAll('ß', 'ss').normalize('NFD');
    let sb = '';
    let base = null;
    for (const ch of units(nfd)) {
      if (isCombining(ch)) {
        if (base == null || !(isLetter(base) && isLatin(base))) sb += ch;
      } else {
        base = ch;
        sb += ch;
      }
    }
    return sb.normalize('NFC');
  },
  splitQueryTokens: (q) => q.split(TOKEN_SPLIT).map((t) => t.trim()).filter(Boolean),
  hasKeyword(query, keywords) {
    const lq = query.toLowerCase();
    for (const k of keywords) if (TextMatching.containsWord(lq, k)) return true;
    const words = lq.split(WORD_SPLIT).filter((w) => w.length > 3);
    for (const w of words) {
      for (const k of keywords) {
        const th = k.length > 8 ? 2 : k.length > 3 ? 1 : 0;
        for (const part of k.split(' ')) if (part.length > 3 && TextMatching.levenshtein(w, part) <= th) return true;
      }
    }
    return false;
  },
  containsToken(raw, normalized, token) {
    if (!token || !token.trim()) return false;
    return TextMatching.containsWord(raw, token) || TextMatching.containsWord(normalized, token);
  },
  /** Element matches in the order the question names them; the resolver finds the longest names first. */
  inAskedOrder(query, matches) {
    if (matches.length < 2) return matches;
    const raw = query.toLowerCase();
    const normalized = TextMatching.normalizeForLookup(query);
    const at = (m) => {
      const surface = m.matched.toLowerCase();
      const word = TextMatching.wordIndex(normalized, TextMatching.normalizeForLookup(surface));
      if (word >= 0) return word;
      const typed = TextMatching.wordIndex(raw, surface);
      if (typed >= 0) return typed;
      const inside = normalized.indexOf(TextMatching.normalizeForLookup(surface));
      return inside >= 0 ? inside : Number.MAX_SAFE_INTEGER;
    };
    return orderBy(matches.map((m) => [m, at(m)]), (x) => x[1]).map((x) => x[0]);
  },
  /** Where `needle` stands in `hay` as a word of its own, or -1. */
  wordIndex(hay, needle) {
    if (needle.length === 0) return -1;
    if (TextMatching.isHanText(needle)) return hay.indexOf(needle);
    let i = hay.indexOf(needle);
    while (i >= 0) {
      if (!isWordChar(charAt(hay, i - 1)) && !isWordChar(charAt(hay, i + needle.length))) return i;
      i = hay.indexOf(needle, i + 1);
    }
    return -1;
  },
  containsWord(hay, needle) {
    if (needle.length === 0 || needle.length > hay.length) return false;
    if (TextMatching.isHanText(needle)) return hay.includes(needle);
    let i = hay.indexOf(needle);
    while (i >= 0) {
      if (!isWordChar(charAt(hay, i - 1)) && !isWordChar(charAt(hay, i + needle.length))) return true;
      i = hay.indexOf(needle, i + 1);
    }
    return false;
  },
  isHanText(text) {
    let saw = false;
    for (const c of units(text)) {
      if (!isLetter(c)) continue;
      if (!isHan(c)) return false;
      saw = true;
    }
    return saw;
  },
  levenshtein(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    let cur = new Array(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      [prev, cur] = [cur, prev];
    }
    return prev[b.length];
  },
  similarity(a, b) {
    const longest = Math.max(a.length, b.length);
    return longest === 0 ? 1 : 1 - TextMatching.levenshtein(a, b) / longest;
  },
};

// ---------- FuzzyMatch (Text/FuzzyMatch.cs) ----------
const AFFIRMATIVES = new Set([
  'yes', 'sure', 'ok', 'okay', 'yep', 'yeah', 'absolutely', 'please', 'do it', 'more', 'next', 'tell me more', 'something else',
  'anything else', 'other', 'another', 'ja', 'visst', 'okej', 'garna', 'absolut', 'snalla', 'gor det', 'mer', 'nasta',
  'beratta mer', 'annat', 'nagot annat', 'nat annat', 'vidare', 'jawohl', 'sicher', 'gerne', 'bitte', 'mehr', 'erzahl mir mehr',
  'erzahlen sie mir mehr', 'oui', 'bien sur', "d'accord", "s'il vous plait", 'plus', "dis-m'en plus", "dites-m'en plus",
  'si', 'claro', 'por supuesto', 'por favor', 'mas', 'cuentame mas', 'cuenteme mas', 'sim', 'com certeza', 'mais',
  'conta-me mais', 'me conte mais', 'हाँ', 'ज़रूर', 'ठीक है', 'ji', 'ha', 'zaroor', 'thik hai', 'aur', 'zhada',
  'mujhe aur batao', 'mujhe aur batayein', 'mazeed', 'mazeed batayein', '是', '是的', '当然', '好的', 'shi', 'shide',
  'dangran', 'haode', 'geng duo', 'jixu', '更多', '继续', '告诉我更多', '多跟我说说', 'oo', 'sige', 'oo naman',
  'walang anuman', 'pa', 'dagdag', 'magkwento ka pa', 'sabihin mo pa', 'ancora', 'di piu', 'altro', 'continua', 'dimmi di piu',
  'mi dica di piu', 'vertel my meer', 'sekerlik', 'asseblief',
]);
export const FuzzyMatch = {
  levenshtein: (a, b) => TextMatching.levenshtein(a, b),
  hasKeyword: (q, k) => TextMatching.hasKeyword(q, k),
  isAffirmative(query) {
    if (!query || !query.trim()) return false;
    const lower = query.trim().toLowerCase();
    const n = TextMatching.normalizeForLookup(query);
    for (const w of AFFIRMATIVES) if (TextMatching.containsToken(lower, n, w)) return true;
    return false;
  },
};

// ---------- Bm25Index ----------
const BRACKETED = /\([^)]*\)/g;
const NON_WORD = /[^\p{L}\p{M}\p{N}]+/u;
const LOOSE_ENDINGS = ['es', 'en', 'er', 's', 'e'];

export class Bm25Index {
  constructor(documents, language = 'en', k1 = 1.2, b = 0.6) {
    this.language = language;
    this.k1 = k1;
    this.b = b;
    this.ids = [];
    this.titles = [];
    this.titleVariants = [];
    this.titleWords = [];
    this.titleTerms = [];
    this.lengths = [];
    this.postings = new Map();
    let total = 0;
    documents.forEach((doc, di) => {
      this.ids.push(doc.id);
      this.titles.push(doc.title);
      const all = [doc.title, ...(doc.altTitles ?? [])];
      this.titleVariants.push(all.map((t) => new Set(Tokenizer.tokenize(t, language))));
      this.titleTerms.push(new Set(this.titleVariants[di].flatMap((v) => [...v])));
      this.titleWords.push(all.map((t) => t.replace(BRACKETED, ' ').split(NON_WORD).filter(Boolean).map((w) => new Set(Tokenizer.tokenize(w, language))).filter((f) => f.size > 0)));
      const tokens = Tokenizer.tokenize(`${doc.title} ${doc.body}`, language);
      this.lengths.push(tokens.length);
      total += tokens.length;
      for (const t of tokens) {
        let bucket = this.postings.get(t);
        if (!bucket) this.postings.set(t, (bucket = new Map()));
        bucket.set(di, (bucket.get(di) ?? 0) + 1);
      }
    });
    this.averageLength = documents.length === 0 ? 0 : total / documents.length;
  }
  get size() {
    return this.ids.length;
  }
  idf(df) {
    return Math.log(1 + (this.size - df + 0.5) / (df + 0.5));
  }
  documentFrequency(term) {
    return this.postings.get(term)?.size ?? 0;
  }
  norm(di) {
    return 1 - this.b + this.b * (this.lengths[di] / Math.max(this.averageLength, 1));
  }
  search(query, limit = 5, prefixFilter = null) {
    const tokens = Tokenizer.tokenize(query, this.language);
    if (!tokens.length || !this.size) return [];
    const scores = new Map();
    for (const t of distinct(tokens)) {
      const bucket = this.postings.get(t);
      if (!bucket) continue;
      const idf = this.idf(bucket.size);
      if (idf <= 0) continue;
      for (const [di, f] of bucket) {
        if (prefixFilter != null && !this.ids[di].startsWith(prefixFilter)) continue;
        const c = (idf * f * (this.k1 + 1)) / (f + this.k1 * this.norm(di));
        scores.set(di, (scores.get(di) ?? 0) + c);
      }
    }
    return orderBy([...scores], desc((e) => e[1])).slice(0, limit).map(([di, s]) => ({ id: this.ids[di], title: this.titles[di], score: s }));
  }
  searchNormalized(query, limit = 5, prefixFilter = null) {
    const hits = this.search(query, limit, prefixFilter);
    if (!hits.length) return hits;
    const top = hits[0].score;
    if (top <= 0) return hits;
    return hits.map((h) => ({ ...h, score: h.score / top }));
  }
  maxIdf(forms) {
    let best = null;
    for (const f of forms) {
      const df = this.documentFrequency(f);
      if (df === 0) continue;
      const v = this.idf(df);
      if (best == null || v > best) best = v;
    }
    return best;
  }
  contentWords(query, stop) {
    const words = [];
    const seen = new Set();
    for (const word of query.split(/\s+/u)) {
      const forms = distinct(Tokenizer.tokenize(word, this.language)).filter((f) => !stop.has(f) && !seen.has(f) && !units(f).some(isDigitU));
      if (!forms.length) continue;
      for (const f of forms) seen.add(f);
      let stem = forms[0];
      for (const f of forms) if (f.length < stem.length) stem = f;
      if (!forms.every((f) => f.startsWith(stem))) {
        for (const f of forms.filter((x) => !this.isStraddlingBigram(x, stop))) words.push([f]);
        continue;
      }
      const looser = forms.flatMap((f) => LOOSE_ENDINGS.filter((e) => f.endsWith(e) && f.length - e.length >= 4).map((e) => f.slice(0, -e.length)));
      words.push(distinct([...forms, ...looser]));
    }
    return words;
  }
  isStraddlingBigram(term, stop) {
    return term.length === 2 && units(term).every(isHan) && units(term).some((c) => stop.has(c)) && this.documentFrequency(term) === 0;
  }
  coverage(query, stopwords, accept) {
    const stop = new Set([...stopwords].flatMap((w) => Tokenizer.tokenize(w, this.language)));
    const groups = this.contentWords(query, stop);
    if (!groups.length || !this.size) return [];
    const strict = new Set(Tokenizer.tokenize(query, this.language));
    const weights = groups.map((forms) => this.maxIdf(forms.filter((f) => strict.has(f))) ?? this.maxIdf(forms) ?? this.idf(0));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return [];
    const covered = new Map(), inTitle = new Map(), bm25 = new Map();
    const add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v);
    groups.forEach((g, gi) => {
      const w = weights[gi];
      const inDoc = new Set(), inDocTitle = new Set();
      for (const term of g) {
        const bucket = this.postings.get(term);
        if (!bucket) continue;
        for (const [di, f] of bucket) {
          if (!accept(this.ids[di])) continue;
          inDoc.add(di);
          if (this.titleTerms[di].has(term)) inDocTitle.add(di);
          add(bm25, di, (w * f * (this.k1 + 1)) / (f + this.k1 * this.norm(di)));
        }
      }
      for (const di of inDoc) add(covered, di, w);
      for (const di of inDocTitle) add(inTitle, di, w);
    });
    const termSet = new Set(groups.flat());
    return [...covered].map(([di, v]) => {
      const precisions = this.titleVariants[di].map((variant) => {
        const title = [...variant].filter((t) => !stop.has(t));
        const tw = title.reduce((a, t) => a + this.idf(this.documentFrequency(t)), 0);
        const named = title.filter((t) => termSet.has(t)).reduce((a, t) => a + this.idf(this.documentFrequency(t)), 0);
        return tw > 0 ? named / tw : 0;
      });
      return {
        id: this.ids[di],
        title: this.titles[di],
        coverage: v / total,
        titleRecall: (inTitle.get(di) ?? 0) / total,
        titlePrecision: precisions.length ? Math.max(...precisions) : 0,
        bm25: bm25.get(di) ?? 0,
        words: groups.length,
        namesTitle: this.titleWords[di].some((wording) => {
          const content = wording.filter((forms) => [...forms].some((f) => !stop.has(f)));
          return content.length > 0 && content.every((forms) => [...forms].some((f) => termSet.has(f)));
        }),
      };
    });
  }
  mentionsUnknownTerm(query, minimumLength = 4) {
    return Tokenizer.tokenize(query, this.language).some((t) => t.length >= minimumLength && !units(t).some(isDigitU) && this.documentFrequency(t) === 0);
  }
  sharesTermWithTitle(query, title) {
    const tt = new Set(Tokenizer.tokenize(title, this.language));
    return Tokenizer.tokenize(query, this.language).some((t) => t.length >= 3 && tt.has(t));
  }
}

// ---------- EntityResolver ----------
const SYMBOL_BLOCKLIST = new Set(['poisson', 'planck', 'boltzmann', 'celsius', 'fahrenheit', 'kelvin', 'newton', 'pascal', 'faraday', 'curie', 'avogadro', 'coulomb', 'joule', 'watt', 'volt']);
const NATIVE_SYNONYMS = [
  ['iron', [['ur', 'لوہا']]],
  ['arsenic', [['ur', 'سنکھیا'], ['hi', 'संखिया']]],
  ['copper', [['ur', 'تانبا'], ['hi', 'तांबा']]],
  ['sulfur', [['ur', 'گندھک'], ['hi', 'गंधक']]],
  ['mercury', [['ur', 'پارہ'], ['hi', 'पारा']]],
  ['zinc', [['ur', 'جست'], ['hi', 'जस्ता']]],
  ['silver', [['hi', 'रजत']]],
  ['gold', [['hi', 'स्वर्ण']]],
];
const MOLE_FRAMES = ['mole', 'moles', 'moli', 'mols', 'mol ', ' mol', 'avogadro', 'मोल', 'مول', '摩尔'];
const ELEMENT_NUMBER_FRAMES = ['element', 'atomic number', 'number', 'grundämne', 'atomnummer', 'ordnungszahl', 'número atómico', 'numéro atomique', 'numero atomico', 'número atômico', 'परमाणु', 'جوہری', '原子序数', 'atoomgetal', 'atomikong'];
const HAN_PARTICLES = new Set(units('示的是有和與与在中了嗎吗呢把被為为之或及而就都也很多少個个比較较危險险更最種种元素熔點点密度沸重輕轻致些哪幾几以上下大小於于同位放射性質质'));
const COMPOUND_HEADS = ['atom', 'atomen', 'atomer', 'atomet', 'atoms', 'atome', 'atomes', 'karna', 'karnan', 'karnor', 'kern', 'kerne', 'kerns', 'gas', 'gasen', 'gaser', 'molekyl', 'molekyler', 'molekul', 'molekule'];
export const NAME_EXEMPT_PHRASES = ['radio atomico', 'radio ionico', 'radio covalente', 'radio de van der waals', 'radio nuclear', 'radio metalico'];
const SYNCOPE_VOWELS = new Set(units('aeiouy'));
const SMALL_NUMBER = jre('\\b(\\d{1,3})\\b');
const WHITESPACE = jre('\\s+');
const COMMON_WORDS = {
  en: ['in', 'as', 'at', 'be', 'he', 'am', 'i', 'no', 'ar'],
  sv: ['ar', 'i', 'se', 'ne', 'na', 'be', 'es'],
  de: ['as', 'be', 'er', 'es', 'in', 'se', 'am', 'zu', 'an', 'um', 'du', 'so', 'da'],
  fr: ['au', 'as', 'y', 'la', 'ca', 'ce', 'es', 'en', 'de', 'le', 'un', 'et', 'il', 'se', 'ne'],
  es: ['y', 'la', 'ca', 'se', 'no', 'si', 'as', 'es', 'de', 'el', 'en', 'un', 'al', 'su', 'lo', 'ya'],
  it: ['i', 'la', 'se', 'si', 'ne', 'in', 'di', 'il', 'ed', 'un', 'ad', 'al', 'lo', 'su', 'ma'],
  hi: ['se', 'ne', 'na', 'pa', 'ka', 'ki', 'ke', 'ko', 'jo', 'to', 'ab', 'vo', 'hi'],
  pt: ['o', 'as', 'os', 'se', 'em', 'um', 'ou', 'ao', 'do', 'da'],
  af: ['na', 'te', 'op', 'in', 'om', 'by', 'sy', 'as', 'hy', 'is'],
  fil: ['ng', 'sa', 'na', 'at', 'ay', 'ko', 'mo', 'ba', 'ka', 'pa'],
};
COMMON_WORDS.ur = COMMON_WORDS.hi;

const byLenThenOrd = (entries) => orderBy(entries, desc((e) => e[0].length), [(e) => e[0], 1]);
const LATIN_ANIONS = byLenThenOrd([...Lexicon.ANION_NAMES].filter(([k]) => k.length >= 4 && /^[a-z]+$/.test(k)));
const HAN_ANIONS = byLenThenOrd([...Lexicon.ANION_NAMES].filter(([k]) => TextMatching.isHanText(k)));
const MOLECULES = byLenThenOrd([...Lexicon.COMMON_COMPOUNDS]);
const AMMONIUM = new Set(Lexicon.AMMONIUM_NAMES);
const CONNECTORS = new Set(Lexicon.COMPOUND_CONNECTORS);

const romanCharge = (w) => ({ ii: 2, iii: 3, iv: 4 }[w] ?? null);
function ionOf(code) {
  const caret = code.indexOf('^');
  const digits = units(code.slice(caret + 1)).filter(isDigitU).join('');
  return [code.slice(0, caret), digits ? parseInt(digits, 10) : 1];
}
const isMonatomic = (f) => units(f).filter((c) => /^\p{Lu}$/u.test(c)).length === 1 && !units(f).some(isDigitU);
const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
export function composeSalt(cation, cc, anion, ac) {
  const d = gcd(cc, ac);
  const part = (f, n) => (n === 1 ? f : isMonatomic(f) ? f + n : `(${f})${n}`);
  return part(cation, ac / d) + part(anion, cc / d);
}
/** The formulas of the salts a cation of the solubility table forms: "Ag^+" with every anion it has a name for. */
export function saltsOf(cationCode) {
  const [cation, cc] = ionOf(cationCode);
  return distinct([...Lexicon.ANION_NAMES.values()]).map((code) => {
    const [anion, ac] = ionOf(code);
    return composeSalt(cation, cc, anion, ac);
  });
}
function salt(surface, cation, anionCode) {
  const [anion, anionCharge] = ionOf(anionCode);
  if (cation.key === 'hydrogen' && !isMonatomic(anion)) return null;
  const formula = cation.charge != null ? composeSalt(cation.formula, cation.charge, anion, anionCharge) : null;
  const code = cation.charge == null ? null : cation.charge === 1 ? `${cation.formula}^+` : `${cation.formula}^${cation.charge}+`;
  return { surface, formula, cation: code };
}
const knownCharge = (key) => {
  const c = Lexicon.CATION_CHARGES.get(key);
  return c != null && /^[+-]?\d+$/.test(c) ? parseInt(c, 10) : null;
};

export class EntityResolver {
  /** aliases: Map surface → [{ surface, key, language, kind: 'Name'|'Symbol'|'Number' }] */
  constructor(aliases, activeLanguage = 'en') {
    this.aliases = aliases;
    this.activeLanguage = activeLanguage;
    this.byLengthDescending = orderBy([...aliases.values()].flat(), desc((a) => a.surface.length));
    this.singleHanElements = new Set([...aliases].filter(([k, v]) => k.length === 1 && isHan(k) && v.some((a) => a.kind === 'Name')).map(([k]) => k));
    this._lastScan = null;
    this._symbols = null;
  }
  nameWords() {
    const names = new Map();
    for (const a of [...this.aliases.values()].flat()) if (a.kind === 'Name' && !a.surface.includes(' ')) names.set(a.surface, a.key);
    return names;
  }
  resolveAll(query, limit = 4) {
    const scan = this.scanCompounds(query);
    return this.resolveElements(scan.compounds.length ? scan.remainder : query, limit);
  }
  resolveElements(query, limit) {
    const raw = query.toLowerCase();
    const normalized = TextMatching.normalizeForLookup(query);
    const words = TextMatching.splitQueryTokens(normalized);
    const found = new Map();
    const order = [];
    const number = atomicNumberIn(raw);
    if (number != null) {
      const text = String(number);
      const alias = this.aliases.get(text)?.find((a) => a.kind === 'Number');
      if (alias) {
        found.set(alias.key, { key: alias.key, score: 1, matched: text });
        order.push(alias.key);
      }
    }
    for (const alias of this.byLengthDescending) {
      if (found.size >= limit) break;
      if (found.has(alias.key)) continue;
      if (!this.matches(alias, raw, normalized, words, query)) continue;
      found.set(alias.key, { key: alias.key, score: scoreOf(alias), matched: alias.surface });
      order.push(alias.key);
    }
    if (found.size === 0) {
      const fuzzy = this.fuzzyMatch(words);
      if (fuzzy) {
        found.set(fuzzy.key, fuzzy);
        order.push(fuzzy.key);
      }
    }
    return orderBy(order.map((k) => found.get(k)), desc((m) => m.score)).slice(0, limit);
  }
  outOfRangeElementNumber(query) {
    const m = SMALL_NUMBER.exec(query);
    if (!m) return null;
    if (m.index > 0 && query[m.index - 1] === '-') return null;
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 118) return null;
    const lower = query.toLowerCase();
    return ELEMENT_NUMBER_FRAMES.some((f) => lower.includes(f)) ? n : null;
  }
  resolve(query) {
    return this.resolveAll(query, 1)[0] ?? null;
  }
  scanCompounds(query) {
    if (this._lastScan && this._lastScan.query === query) return this._lastScan.scan;
    const scan = this.scan(query);
    this._lastScan = { query, scan };
    return scan;
  }
  scan(query) {
    const tokens = query.split(WHITESPACE).filter(Boolean);
    const words = [];
    const origin = [];
    tokens.forEach((t, i) => {
      for (const p of TextMatching.splitQueryTokens(TextMatching.normalizeForLookup(t))) {
        words.push(p);
        origin.push(i);
      }
    });
    const claimed = new Set();
    const hanClaims = new Map();
    const found = [];
    const claim = (a, b) => {
      for (let k = a; k <= b; k++) claimed.add(k);
    };
    const free = (a, b) => {
      if (a < 0 || b >= words.length) return false;
      for (let k = a; k <= b; k++) if (claimed.has(k)) return false;
      return true;
    };
    const at = (k) => (k >= 0 && k < words.length ? words[k] : null);
    const claimHan = (token, surface) => {
      if (!hanClaims.has(token)) hanClaims.set(token, []);
      hanClaims.get(token).push(surface);
    };
    for (let k = 0; k < words.length; k++) {
      if (claimed.has(k)) continue;
      const word = words[k];
      const anion = !TextMatching.isHanText(word) ? Lexicon.ANION_NAMES.get(word) : undefined;
      if (anion !== undefined) {
        const roman = romanCharge(at(k - 1));
        const before = roman != null ? k - 2 : k - 1;
        const cation = this.cationAt(at(before), roman);
        if (cation && free(before, k)) {
          const s = salt(word, cation, anion);
          if (s) {
            found.push(s);
            claim(before, k);
          }
        }
        const connector = at(k + 1);
        if (!claimed.has(k) && connector != null && CONNECTORS.has(connector)) {
          const romanAfter = romanCharge(at(k + 3));
          const end = romanAfter != null ? k + 3 : k + 2;
          const after = this.cationAt(at(k + 2), romanAfter);
          if (after && free(k, end)) {
            const s2 = salt(word, after, anion);
            if (s2) {
              found.push(s2);
              claim(k, end);
            }
          }
        }
      }
      if (claimed.has(k)) continue;
      if (TextMatching.isHanText(word)) {
        for (const [surface, match] of this.hanSalts(word)) {
          found.push(match);
          claimHan(origin[k], surface);
        }
        continue;
      }
      const joined = this.joinedSalt(word);
      if (joined) {
        found.push(joined);
        claim(k, k);
      }
    }
    const blankOut = (text, surfaces) => surfaces.reduce((t, s) => t.replaceAll(s, ' '), text);
    for (const [name, formula] of MOLECULES) {
      if (TextMatching.isHanText(name)) {
        for (let k = 0; k < words.length; k++) {
          if (claimed.has(k)) continue;
          const taken = hanClaims.get(origin[k]);
          const rest = taken ? blankOut(words[k], taken) : words[k];
          if (!rest.includes(name)) continue;
          found.push({ surface: name, formula, cation: null });
          claimHan(origin[k], name);
        }
        continue;
      }
      const parts = name.split(' ');
      let a = 0;
      while (a + parts.length <= words.length) {
        if (free(a, a + parts.length - 1) && parts.every((p, j) => words[a + j] === p)) {
          found.push({ surface: name, formula, cation: null });
          claim(a, a + parts.length - 1);
          a += parts.length;
        } else a++;
      }
    }
    if (!found.length) return { compounds: [], remainder: query };
    const blanked = new Set([...claimed].map((k) => origin[k]));
    const remainder = tokens.map((t, i) => (blanked.has(i) ? ' ' : hanClaims.has(i) ? blankOut(t, hanClaims.get(i)) : t)).join(' ');
    return { compounds: found, remainder };
  }
  cationAt(word, stated) {
    if (word == null) return null;
    if (AMMONIUM.has(word)) return { formula: 'NH4', charge: 1, key: 'ammonium' };
    const list = this.aliases.get(word);
    if (!list) return null;
    const alias = list.find((a) => a.kind === 'Name');
    const symbol = alias ? this.symbolOf(alias.key) : null;
    if (!alias || symbol == null) return null;
    return { formula: symbol, charge: stated ?? knownCharge(alias.key), key: alias.key };
  }
  joinedSalt(word) {
    for (const [name, anion] of LATIN_ANIONS) {
      const at = word.indexOf(name, 1);
      if (at <= 0 || word.length - at - name.length > 3) continue;
      const cation = this.cationAt(word.slice(0, at), null);
      if (!cation) continue;
      return salt(word, cation, anion);
    }
    return null;
  }
  hanSalts(word) {
    const out = [];
    let text = word;
    for (const [prefix, anion] of HAN_ANIONS) {
      let at = text.indexOf(prefix);
      while (at >= 0) {
        const nextAt = at + prefix.length;
        const next = nextAt < text.length ? text[nextAt] : null;
        let cation = null;
        if (next != null) {
          if (AMMONIUM.has(next)) cation = { formula: 'NH4', charge: 1, key: 'ammonium' };
          else {
            const alias = this.aliases.get(next)?.find((a) => a.kind === 'Name' && a.language === 'zh');
            const symbol = alias ? this.symbolOf(alias.key) : null;
            if (alias && symbol != null) cation = { formula: symbol, charge: knownCharge(alias.key), key: alias.key };
          }
        }
        if (cation) {
          const surface = prefix + next;
          const s = salt(surface, cation, anion);
          if (s) out.push([surface, s]);
          text = text.slice(0, at) + ' '.repeat(surface.length) + text.slice(at + surface.length);
        }
        at = text.indexOf(prefix, at + 1);
      }
    }
    return out;
  }
  symbolOf(key) {
    if (!this._symbols) {
      this._symbols = new Map();
      for (const a of [...this.aliases.values()].flat()) {
        if (a.kind !== 'Symbol' || this._symbols.has(a.key)) continue;
        this._symbols.set(a.key, a.surface[0].toUpperCase() + a.surface.slice(1));
      }
    }
    return this._symbols.get(key) ?? null;
  }
  detectLanguage(query, active) {
    const lower = query.toLowerCase();
    const normalized = TextMatching.normalizeForLookup(query);
    const scores = new Map();
    for (const word of TextMatching.splitQueryTokens(lower)) {
      const folded = TextMatching.normalizeForLookup(word);
      const matches = this.aliases.get(folded) ?? this.aliases.get(word);
      if (!matches) continue;
      scoreLanguages(matches, scores, active);
    }
    if (scores.size === 0) {
      for (const [surface, matches] of this.aliases) {
        if (!TextMatching.containsToken(lower, normalized, surface)) continue;
        scoreLanguages(matches, scores, active);
      }
    }
    if (scores.size === 0) return active;
    const best = Math.max(...scores.values());
    const leaders = [...scores].filter(([, v]) => v === best).map(([k]) => k);
    if (leaders.some((l) => l.toLowerCase() === active.toLowerCase())) return active;
    leaders.sort(ordinal);
    return leaders.find((l) => l !== 'en') ?? leaders[0];
  }
  matches(alias, rawQuery, normalizedQuery, words, originalQuery) {
    const surface = alias.surface;
    if (!surface || !surface.trim()) return false;
    if (SYMBOL_BLOCKLIST.has(surface)) return false;
    if (alias.kind === 'Number') return false;
    if (alias.kind === 'Name' && NAME_EXEMPT_PHRASES.some((p) => p.includes(surface) && normalizedQuery.includes(p))) return false;
    if (alias.kind === 'Symbol') {
      if (EntityResolver.isCommonWordCollision(surface, normalizedQuery, words, this.activeLanguage)) return false;
      if (surface.length <= 2 && words.length > 2 && !appearsAsSymbol(surface, originalQuery)) return false;
      if ([...SYMBOL_BLOCKLIST].some((b) => b.includes(surface) && normalizedQuery.includes(b))) return false;
    }
    if (Tokenizer.isUnspacedScript(surface)) return this.matchesUnspaced(surface, originalQuery);
    const foreign = alias.language !== this.activeLanguage && alias.language !== 'en';
    if (foreign && alias.kind === 'Name' && surface.length < 3) return false;
    if (TextMatching.containsToken(rawQuery, normalizedQuery, surface)) return true;
    if (foreign) return false;
    return matchesInflected(surface, words);
  }
  matchesUnspaced(surface, query) {
    const t = query.trim();
    if (t === surface) return true;
    let i = t.indexOf(surface);
    while (i >= 0) {
      const before = i > 0 ? t[i - 1] : null;
      const after = i + surface.length < t.length ? t[i + surface.length] : null;
      const absorbed = this.isCompounding(before) || this.isCompounding(after);
      if (!absorbed || surface.length > 1) return true;
      i = t.indexOf(surface, i + 1);
    }
    return false;
  }
  isCompounding(c) {
    return c != null && isHan(c) && !HAN_PARTICLES.has(c) && !this.singleHanElements.has(c);
  }
  fuzzyMatch(words) {
    if (!words.length || words.length > 2) return null;
    let best = null;
    for (const word of words) {
      if (word.length < 4) continue;
      if (FuzzyMatch.isAffirmative(word)) continue;
      const th = word.length > 6 ? 2 : 1;
      for (const a of this.byLengthDescending) {
        if (a.kind !== 'Name') continue;
        if (Math.abs(a.surface.length - word.length) > th) continue;
        const d = TextMatching.levenshtein(word, a.surface);
        if (d > th) continue;
        const score = 0.5 - d * 0.1;
        if (!best || score > best.score) best = { key: a.key, score, matched: a.surface };
      }
    }
    return best;
  }
  static isCommonWordCollision(token, lowerQuery, queryWords, language) {
    if (token.length > 2) return false;
    const isCommon = (COMMON_WORDS[language] ?? []).includes(token);
    return isCommon && queryWords.length > 1 && !lowerQuery.includes('symbol');
  }
  /** tables: [[language, { key: [name, symbol, atomicNumber] }]] in AvailableLanguages order. */
  static buildAliases(tables) {
    const aliases = new Map();
    const put = (surface, alias) => {
      if (!surface || !surface.trim()) return;
      let list = aliases.get(surface);
      if (!list) aliases.set(surface, (list = []));
      if (!list.some((a) => a.key === alias.key && a.kind === alias.kind && a.language === alias.language)) list.push(alias);
    };
    for (const [key, native] of NATIVE_SYNONYMS) {
      for (const [language, surface] of native) {
        const n = TextMatching.normalizeForLookup(surface);
        put(n, { surface: n, key, language, kind: 'Name' });
      }
    }
    for (const [language, rows] of tables) {
      for (const [key, [name, symbol, number]] of Object.entries(rows)) {
        const nn = TextMatching.normalizeForLookup(name);
        put(nn, { surface: nn, key, language, kind: 'Name' });
        const ln = name.toLowerCase();
        put(ln, { surface: ln, key, language, kind: 'Name' });
        if (symbol && symbol.trim()) {
          const ls = symbol.toLowerCase();
          put(ls, { surface: ls, key, language, kind: 'Symbol' });
        }
        if (number && number.trim()) put(number, { surface: number, key, language, kind: 'Number' });
      }
    }
    return aliases;
  }
}
function scoreLanguages(matches, scores, active) {
  let only = null;
  for (const a of matches) {
    if (a.kind !== 'Name') continue;
    if (a.language !== active && a.surface.length < 3 && !Tokenizer.isUnspacedScript(a.surface)) continue;
    if (only == null) {
      only = a.language;
      continue;
    }
    if (only !== a.language) return;
  }
  if (only == null) return;
  scores.set(only, (scores.get(only) ?? 0) + 1);
}
function syncopated(surface) {
  if (surface.length < 5) return null;
  const v = surface.length - 2;
  if (!SYNCOPE_VOWELS.has(surface[v])) return null;
  if (SYNCOPE_VOWELS.has(surface[surface.length - 1])) return null;
  if (SYNCOPE_VOWELS.has(surface[v - 1])) return null;
  return surface.slice(0, v) + surface.slice(v + 1);
}
function appearsAsSymbol(surface, q) {
  if (!units(q).some((c) => /^\p{Ll}$/u.test(c))) return false;
  const expected = surface[0].toUpperCase() + surface.slice(1);
  let from = 0;
  for (;;) {
    const at = q.indexOf(expected, from);
    if (at < 0) return false;
    const before = at > 0 ? q[at - 1] : null;
    const after = at + expected.length < q.length ? q[at + expected.length] : null;
    if ((before == null || !isLetterOrDigit(before)) && before !== '°' && (after == null || !isLetterOrDigit(after))) return true;
    from = at + 1;
  }
}
function matchesInflected(surface, words) {
  if (surface.length < 3) return false;
  if (words.some((w) => w.length > surface.length && w.length - surface.length <= 3 && w.startsWith(surface))) return true;
  if (words.some((w) => COMPOUND_HEADS.some((h) => w === surface + h))) return true;
  const short = syncopated(surface);
  if (short != null && words.some((w) => w.length > short.length && w.length - short.length <= 3 && w.startsWith(short))) return true;
  if (units(surface).every((c) => !isLetter(c) || isLatin(c))) return false;
  return words.some((w) => Math.abs(w.length - surface.length) <= 1 && TextMatching.levenshtein(w, surface) <= 1 && sharesStem(w, surface));
}
function sharesStem(word, surface) {
  const stem = Math.min(word.length, surface.length) - 1;
  if (stem < 3) return false;
  return word.slice(0, stem) === surface.slice(0, stem);
}
const scoreOf = (a) => (a.kind === 'Number' ? 1 : a.kind === 'Name' ? 0.9 + Math.min(a.surface.length, 10) / 200 : a.kind === 'Symbol' ? 0.7 : 0);
function atomicNumberIn(query) {
  if (MOLE_FRAMES.some((f) => query.includes(f))) return null;
  const m = SMALL_NUMBER.exec(query);
  if (!m) return null;
  if (m.index > 0 && query[m.index - 1] === '-') return null;
  const n = parseInt(m[1], 10);
  if (n < 1 || n > 118) return null;
  const framed = ELEMENT_NUMBER_FRAMES.some((f) => query.includes(f));
  const short = query.trim().split(WHITESPACE).length <= 3;
  return framed || short ? n : null;
}

// ---------- HybridRetriever ----------
export const RetrievalWeights = { STRUCTURED: 1, LEXICAL: 0.55, FUZZY: 0.25, MIN_ANSWERABLE: 0.3 };
const SYMBOL_HEAD = jre('^([A-Z][a-z]?)(?:\\^|\\d|\\s*$|\\s)');

export class HybridRetriever {
  constructor(store, datasets, index, entities, localized) {
    Object.assign(this, { store, datasets, index, entities, localized });
  }
  mentionsUnknownTopic(q) {
    return this.index.mentionsUnknownTerm(q);
  }
  datasetCoverage(q, stopwords) {
    return this.index.coverage(q, stopwords, (id) => !id.startsWith('element:'));
  }
  looksRelevant(q, hit) {
    return this.index.sharesTermWithTitle(q, hit.title);
  }
  search(query, limit = 5) {
    const fused = new Map();
    const order = [];
    for (const m of this.entities.resolveAll(query, limit)) {
      const title = this.localized?.name(m.key) ?? m.key;
      const id = `element:${m.key}`;
      fused.set(id, { ref: { type: 'Element', key: m.key }, title, score: RetrievalWeights.STRUCTURED * m.score, structured: m.score, lexical: 0 });
      order.push(id);
    }
    for (const hit of this.index.searchNormalized(query, limit * 2)) {
      const ref = refOf(hit.id);
      if (!ref) continue;
      const lexical = RetrievalWeights.LEXICAL * hit.score;
      const existing = fused.get(hit.id);
      if (existing) fused.set(hit.id, { ...existing, score: existing.score + lexical, lexical: hit.score });
      else {
        fused.set(hit.id, { ref, title: hit.title, score: lexical, structured: 0, lexical: hit.score });
        order.push(hit.id);
      }
    }
    return orderBy(order.map((id) => fused.get(id)), desc((h) => h.score)).slice(0, limit);
  }
  best(query) {
    const top = this.search(query, 1)[0];
    return top && top.score >= RetrievalWeights.MIN_ANSWERABLE ? top : null;
  }
  static buildCorpus(store, datasets, localized) {
    const docs = [];
    for (const e of store.elements) {
      const view = localized?.elements.get(e.key) ?? null;
      const name = view?.name ?? e.key;
      let body = `${name} ${e.key} ${e.symbol} ${e.atomicNumber} `;
      if (view) body += `${view.description} ${view.seriesName} ${view.appearance} ${view.phase} ${view.electricalType} ${view.magneticType} `;
      body += `${e.series} ${e.block} block `;
      const disc = recValue(e, 'discovered_by');
      if (disc.kind === 'text') body += disc.raw + ' ';
      const crystal = recValue(e, 'crystal_structure');
      if (crystal.kind === 'enum') body += crystal.localized;
      docs.push({ id: `element:${e.key}`, title: name, body });
    }
    for (const row of datasets.rows) {
      const translated = localized?.datasetTitlesOf(row) ?? [];
      const tableNames = localized?.tableNames(row.dataset) ?? [];
      docs.push({ id: `${row.dataset}:${row.id}`, title: row.title, altTitles: translated, body: row.body + elementGloss(row, store, localized) + ' ' + translated.join(' ') + ' ' + tableNames.join(' ') });
    }
    return docs;
  }
}
function refOf(id) {
  const sep = id.indexOf(':');
  if (sep < 0) return null;
  const kind = id.slice(0, sep);
  const rest = id.slice(sep + 1);
  return kind === 'element' ? { type: 'Element', key: rest } : { type: 'Dataset', name: kind, id: rest };
}
function elementGloss(row, store, localized) {
  const m = SYMBOL_HEAD.exec(row.title.trim());
  if (!m) return '';
  const e = store.bySymbol(m[1]);
  if (!e) return '';
  return ` ${e.key} ${localized?.name(e.key) ?? ''}`;
}
