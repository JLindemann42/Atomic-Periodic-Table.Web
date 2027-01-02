// Ask Atomic, text helpers: the port of the Windows app's Atomic.Core/Text shims (JavaRegex, JavaFormat,
// UnicodeScripts, MiniMarkdown). The engine came from Kotlin, so its regular expressions and format strings follow
// Java's rules; these keep them that way in JavaScript.

// ---------- JavaRegex ----------
// Java's \d \w \s \b are ASCII-only. JavaScript's \d \w \b are too, but \s is Unicode-aware, so every pattern is
// rewritten as the Windows port rewrites it for .NET.
const DIGIT = '0-9';
const WORD = '0-9A-Za-z_';
const SPACE = ' \\t\\n\\x0B\\f\\r';
const BOUNDARY = '(?:(?<![0-9A-Za-z_])(?=[0-9A-Za-z_])|(?<=[0-9A-Za-z_])(?![0-9A-Za-z_]))';
const NOT_BOUNDARY = '(?:(?<=[0-9A-Za-z_])(?=[0-9A-Za-z_])|(?<![0-9A-Za-z_])(?![0-9A-Za-z_]))';

export function translateJavaRegex(p) {
  let out = '';
  let inClass = false;
  for (let i = 0; i < p.length; ) {
    const c = p[i];
    if (c === '\\' && i + 1 < p.length) {
      const n = p[i + 1];
      const rep = {
        d: inClass ? DIGIT : `[${DIGIT}]`,
        D: inClass ? `^${DIGIT}` : `[^${DIGIT}]`,
        w: inClass ? WORD : `[${WORD}]`,
        W: inClass ? `^${WORD}` : `[^${WORD}]`,
        s: inClass ? SPACE : `[${SPACE}]`,
        S: inClass ? `^${SPACE}` : `[^${SPACE}]`,
        b: inClass ? null : BOUNDARY,
        B: inClass ? null : NOT_BOUNDARY,
      }[n];
      out += rep ?? c + n;
      i += 2;
      continue;
    }
    if (c === '[' && !inClass) inClass = true;
    else if (c === ']' && inClass) inClass = false;
    out += c;
    i++;
  }
  return out;
}

const cache = new Map();
/** A Java-semantics regular expression. flags: 'i' (ignore case), 'g', 'u' as in JavaScript. */
export function jre(pattern, flags = '') {
  const key = flags + '\u0000' + pattern;
  let re = cache.get(key);
  if (!re) {
    re = new RegExp(translateJavaRegex(pattern), flags);
    cache.set(key, re);
  }
  if (re.global || re.sticky) re.lastIndex = 0;
  return re;
}

/** The match only when it covers the whole input (Kotlin matchEntire). */
export function matchEntire(re, input) {
  const g = new RegExp(re.source.startsWith('^') ? re.source : `^(?:${re.source})$`, re.flags.replace('g', ''));
  const m = g.exec(input);
  return m && m.index === 0 && m[0].length === input.length ? m : null;
}

/** Regex.Replace with a .NET-style evaluator: replaces every match. */
export function replaceAll(re, input, fn) {
  const g = re.global ? re : new RegExp(re.source, re.flags + 'g');
  g.lastIndex = 0;
  return input.replace(g, typeof fn === 'function' ? (...a) => fn(a) : fn);
}

/** Every match of re in input, as exec() results. */
export function matchesOf(re, input) {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const out = [];
  let m;
  while ((m = g.exec(input))) {
    out.push(m);
    if (m[0].length === 0) g.lastIndex++;
  }
  return out;
}

// ---------- JavaFormat ----------
// Format strings stay byte-identical to the apps' (%1$s, %2$d, %.1f…), as on Windows (porting-notes D2).
const FLAGS = '-#+ 0,(';

export function javaFormat(template, args = [], lang = 'en') {
  if (!template || !template.includes('%')) return template ?? '';
  try {
    return run(template, args, lang);
  } catch {
    return template;
  }
}

function run(t, args, lang) {
  let sb = '';
  let nextImplicit = 0;
  let i = 0;
  const isDigit = (ch) => ch >= '0' && ch <= '9';
  while (i < t.length) {
    const c = t[i];
    if (c !== '%') {
      sb += c;
      i++;
      continue;
    }
    i++;
    if (i >= t.length) {
      sb += '%';
      break;
    }
    if (t[i] === '%') {
      sb += '%';
      i++;
      continue;
    }
    if (t[i] === 'n') {
      sb += '\n';
      i++;
      continue;
    }
    const start = i;
    let index = null;
    let digits = 0;
    while (i + digits < t.length && isDigit(t[i + digits])) digits++;
    if (digits > 0 && i + digits < t.length && t[i + digits] === '$') {
      index = parseInt(t.slice(i, i + digits), 10) - 1;
      i += digits + 1;
    }
    let group = false, left = false, zero = false, plus = false;
    while (i < t.length && FLAGS.includes(t[i])) {
      if (t[i] === ',') group = true;
      else if (t[i] === '-') left = true;
      else if (t[i] === '0') zero = true;
      else if (t[i] === '+') plus = true;
      i++;
    }
    let width = 0;
    while (i < t.length && isDigit(t[i])) width = width * 10 + (t.charCodeAt(i++) - 48);
    let precision = null;
    if (i < t.length && t[i] === '.') {
      i++;
      let p = 0;
      while (i < t.length && isDigit(t[i])) p = p * 10 + (t.charCodeAt(i++) - 48);
      precision = p;
    }
    if (i >= t.length) {
      sb += '%' + t.slice(start);
      break;
    }
    const conv = t[i++];
    const argIndex = index ?? nextImplicit++;
    if (argIndex < 0 || argIndex >= args.length) {
      sb += '%' + t.slice(start, i);
      continue;
    }
    let text = convert(args[argIndex], conv, precision, group, plus);
    if (width > 0 && text.length < width) text = left ? text.padEnd(width) : text.padStart(width, zero && conv !== 's' ? '0' : ' ');
    sb += text;
  }
  return sb;
}

const invariant = (v) => (typeof v === 'number' ? numberText(v) : String(v));

/** A number as .NET's invariant ToString() writes it. */
export function numberText(v) {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : v > 0 ? '∞' : '-∞';
  return String(v).replace('e+', 'E+').replace('e-', 'E-');
}

function convert(value, conv, precision, group, plus) {
  if (value === null || value === undefined) return 'null';
  let text;
  switch (conv) {
    case 'd':
      text = typeof value === 'number' ? (group ? Math.trunc(value).toLocaleString('en-US') : String(Math.trunc(value))) : String(value);
      break;
    case 'f': {
      const places = precision ?? 6;
      text = typeof value === 'number'
        ? group ? value.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places }) : fixedAwayFromZero(value, places)
        : String(value);
      break;
    }
    case 'e':
    case 'E': {
      const p = precision ?? 6;
      if (typeof value === 'number') {
        const [m, e] = value.toExponential(p).split('e');
        const exp = Number(e);
        text = `${m}${conv}${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(3, '0')}`;
      } else text = String(value);
      break;
    }
    case 'x':
    case 'X':
      text = typeof value === 'number' ? value.toString(16) : String(value);
      if (conv === 'X') text = text.toUpperCase();
      break;
    case 'b':
    case 'B':
      text = typeof value === 'boolean' ? String(value) : 'true';
      if (conv === 'B') text = text.toUpperCase();
      break;
    case 'S':
      text = invariant(value).toUpperCase();
      break;
    default:
      text = invariant(value);
      if (precision !== null && text.length > precision) text = text.slice(0, precision);
  }
  if (plus && text.length > 0 && text[0] !== '-') text = '+' + text;
  return text;
}

/** .NET's "F" format: rounds half away from zero. */
export function fixedAwayFromZero(v, places) {
  const f = 10 ** places;
  const r = Math.sign(v) * Math.round(Math.abs(v) * f + 1e-9 * (Math.abs(v) * f >= 1 ? 1 : 0)) / f;
  return r.toFixed(places);
}

// ---------- UnicodeScripts ----------
// Per UTF-16 code unit, as Java's Character.UnicodeScript.of(char): a lone surrogate is no script.
const HAN = /^\p{Script=Han}$/u;
const LATIN = /^\p{Script=Latin}$/u;
const ARABIC = /^\p{Script=Arabic}$/u;
export const isHan = (c) => HAN.test(c);
export const isLatin = (c) => LATIN.test(c);
export const isArabic = (c) => ARABIC.test(c);

// ---------- Characters, as .NET's char.Is… ----------
export const isLetter = (c) => /^\p{L}$/u.test(c);
export const isDigitChar = (c) => /^\p{Nd}$/u.test(c);
export const isLetterOrDigit = (c) => /^[\p{L}\p{Nd}]$/u.test(c);
export const isWhiteSpace = (c) => /^[\s\u0085]$/u.test(c);
export const isAsciiDigit = (c) => c >= '0' && c <= '9';
export const isUpper = (c) => /^\p{Lu}$/u.test(c);
export const isNonSpacingMark = (c) => /^\p{Mn}$/u.test(c);
export const isPunctuation = (c) => /^\p{P}$/u.test(c);
export const isSymbolChar = (c) => /^\p{S}$/u.test(c);

/** string.Trim(chars) / TrimStart / TrimEnd with a set of characters. */
export function trimChars(s, chars, start = true, end = true) {
  let a = 0, b = s.length;
  if (start) while (a < b && chars.includes(s[a])) a++;
  if (end) while (b > a && chars.includes(s[b - 1])) b--;
  return s.slice(a, b);
}
/** .NET string.Trim() (Unicode white space). */
export const trimWs = (s) => s.replace(/^[\s\u0085]+|[\s\u0085]+$/gu, '');

// ---------- MiniMarkdown ----------
// The three things the chat renderer understands: "### " headings, "• " bullets and **bold**.
export function parseMarkdown(text) {
  if (!text) return [];
  const lines = [];
  for (const raw of text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/u, '');
    if (!line) {
      lines.push({ block: 'blank', spans: [] });
      continue;
    }
    let block = 'paragraph';
    let content = line;
    if (content.startsWith('### ')) {
      block = 'heading';
      content = content.slice(4).trimStart();
    } else if (content.startsWith('• ')) {
      block = 'bullet';
      content = content.slice(2).trimStart();
    }
    lines.push({ block, spans: spans(content) });
  }
  return lines;
}

function spans(line) {
  if (!line) return [];
  const out = [];
  let plain = '';
  let index = 0;
  const flush = () => {
    if (plain) out.push({ text: plain, bold: false });
    plain = '';
  };
  while (index < line.length) {
    const open = line.indexOf('**', index);
    if (open < 0) break;
    const close = line.indexOf('**', open + 2);
    if (close < 0) break;
    const inner = line.slice(open + 2, close);
    plain += line.slice(index, open);
    if (!inner) plain += '****';
    else {
      flush();
      out.push({ text: inner, bold: true });
    }
    index = close + 2;
  }
  if (index < line.length) plain += line.slice(index);
  flush();
  return out;
}

// ---------- Small collection helpers used across the port ----------
export const distinct = (xs, key = (x) => x) => {
  const seen = new Set();
  return xs.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
/** A stable sort (Array.prototype.sort is stable), returning a copy, like LINQ OrderBy. */
export const orderBy = (xs, ...keys) =>
  [...xs].sort((a, b) => {
    for (const k of keys) {
      const [f, dir] = typeof k === 'function' ? [k, 1] : k;
      const x = f(a), y = f(b);
      const c = x < y ? -1 : x > y ? 1 : 0;
      if (c) return c * dir;
    }
    return 0;
  });
export const desc = (f) => [f, -1];
/** Ordinal string comparison, as StringComparer.Ordinal. */
export const ordinal = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** Math.Round(v, digits, MidpointRounding.AwayFromZero). */
export function roundAway(v, digits = 0) {
  const f = 10 ** digits;
  const x = v * f;
  const r = Math.sign(x) * Math.round(Math.abs(x));
  // Math.round rounds .5 up, which for |x| is away from zero; correct tiny representation error at .5.
  return r / f;
}
/** Math.Round(v) with .NET's default banker's rounding. */
export function roundEven(v) {
  const f = Math.floor(v);
  const d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}
export const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
/** NFD-decomposed lowercase text without combining marks (accent folding). */
export const stripMarks = (s) => s.normalize('NFD').replace(/\p{Mn}/gu, '');
