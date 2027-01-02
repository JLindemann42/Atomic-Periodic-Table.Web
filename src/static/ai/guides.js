// Ask Atomic and the guides (Atomic.Core/Ai/GuideAnswers.cs, Android's GuideAnswers.kt): the questions the guides in
// Learn put to their readers, answered as the guides do, and maths as the mathematics guides ask it. The orchestrator
// asks these before the engine, which would read "In DNA" as indium.
//
// - What a guide suggests asking under its "Ask Atomic" heading is answered from data/guide-answers.json, and its
//   "Check yourself" questions with the right option from its answer key; the build gathers both into
//   assets/learn/answers.json. A question matches only when it says the same thing: nearly the same words, and never
//   other elements, formulas or numbers, so "How many valence electrons does nitrogen have?" is not answered with
//   oxygen's.
// - Maths: arithmetic in the order of operations, powers, roots, fractions as decimals, rounding, substitution and
//   equations in one unknown ("Solve 5x = 35"). Only a message that is nothing but the sum is taken.
// The guides are in English, so their answers are too; what Ask Atomic says around them is translated.

const SUB = '₀₁₂₃₄₅₆₇₈₉';
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const digits = (s) => s.replace(/[₀-₉]/g, (d) => SUB.indexOf(d)).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (d) => SUP.indexOf(d));

// "Why" and "how" stay: "Why must equations be balanced?" is not "Which equation is balanced?".
const STOP = new Set('a an the of is are was were be do does did to in on at for and or it its this that these those what which who whom when where can could would should will shall may might must i me my you your we our they their there here so than then as by with from into about tell explain please one mean means meaning meant definition define'.split(' '));
const ELEMENTS = new Set('hydrogen helium lithium beryllium boron carbon nitrogen oxygen fluorine neon sodium magnesium aluminium aluminum silicon phosphorus sulfur sulphur chlorine argon potassium calcium scandium titanium vanadium chromium manganese iron cobalt nickel copper zinc gallium germanium arsenic selenium bromine krypton rubidium strontium yttrium zirconium niobium molybdenum technetium ruthenium rhodium palladium silver cadmium indium tin antimony tellurium iodine xenon caesium cesium barium lanthanum cerium praseodymium neodymium promethium samarium europium gadolinium terbium dysprosium holmium erbium thulium ytterbium lutetium hafnium tantalum tungsten rhenium osmium iridium platinum gold mercury thallium lead bismuth polonium astatine radon francium radium actinium thorium protactinium uranium neptunium plutonium americium curium berkelium californium einsteinium fermium mendelevium nobelium lawrencium rutherfordium dubnium seaborgium bohrium hassium meitnerium darmstadtium roentgenium copernicium nihonium flerovium moscovium livermorium tennessine oganesson'.split(' '));
const THRESHOLD = 0.72;
// "What is its density?" asks about what the chat is on, and is not "What is density?".
const refersBack = (s) => /\b(?:it|its|they|them|their)\b/i.test(s);

/** The meaningful words, plurals as singulars and -ing as the word, on both sides alike: "gases"/"gas". */
export function tokens(s) {
  return digits(String(s).toLowerCase()).normalize('NFD').replace(/\p{Mn}+/gu, '').replace(/[’‘`´]/g, "'").replace(/'s\b/g, '').replace(/'/g, '')
    .split(/[^\p{L}\p{N}]+/u).filter((w) => w && !STOP.has(w))
    .map((w) => (ELEMENTS.has(w) ? w : w.length > 6 && w.endsWith('ing') ? w.slice(0, -3) : w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
}
const indexOf = (words) => ({ words: new Set(words), elements: new Set(words.filter((w) => ELEMENTS.has(w))), numbers: new Set(words.filter((w) => /\d/.test(w))) });
const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export class GuideAnswers {
  /** entries: [{ q, a, kind: 'ask'|'quiz', id, title }], as the build writes them. */
  constructor(entries) {
    this.index = (entries || []).map((e) => ({ entry: e, refers: refersBack(e.q), ...indexOf(tokens(e.q)) }));
  }
  /** The guide question `message` asks, if any: Dice overlap of the meaningful words, same elements and numbers. */
  match(message) {
    const words = tokens(message);
    if (!words.length) return null;
    const m = indexOf(words);
    const refers = refersBack(message);
    let best = null, bestScore = 0;
    for (const e of this.index) {
      if (!same(m.elements, e.elements) || !same(m.numbers, e.numbers)) continue;
      if (refers && !e.refers) continue;
      // "What is an acid and a base" is not "Is ammonia an acid or a base?".
      if (m.words.size < 3 && !m.elements.size && e.words.size > m.words.size) continue;
      let both = 0;
      for (const w of m.words) if (e.words.has(w)) both++;
      const score = (2 * both) / (m.words.size + e.words.size) + (e.entry.kind === 'ask' ? 0.001 : 0);
      if (score > bestScore) { best = e.entry; bestScore = score; }
    }
    return bestScore >= THRESHOLD ? best : null;
  }
}

/** Ten significant digits, at most nine decimals, in the reader's way of writing numbers; null for no number. */
function show(v, language) {
  if (!Number.isFinite(v)) return null;
  return Number(v.toPrecision(10)).toLocaleString(language, { maximumFractionDigits: 9, useGrouping: false }).replace(/^-/, '−');
}
const number = (s) => Number(s.replace(',', '.'));

/** Arithmetic with x standing for a number: + − × ÷, powers (^ or ²), √, brackets and "5x" for 5 × x. Throws. */
export function evaluate(source, x = null) {
  const s = source.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^${digits(m)}`).replace(/[−–]/g, '-').replace(/[×·*]/g, '*').replace(/[÷:]/g, '/').replace(/\s+/g, '');
  let i = 0;
  function primary() {
    if (s[i] === '(') { i++; const v = sum(); if (s[i] !== ')') throw new Error('bracket'); i++; return v; }
    if (s[i] === '√') { i++; return Math.sqrt(power()); }
    if (s[i] === 'x') { i++; if (x == null) throw new Error('x'); return x; }
    const m = /^\d+(?:[.,]\d+)?/.exec(s.slice(i));
    if (!m) throw new Error('number');
    i += m[0].length;
    return number(m[0]);
  }
  function power() {
    const base = primary();
    if (s[i] !== '^') return base;
    i++;
    return base ** unary();
  }
  function unary() {
    if (s[i] === '-') { i++; return -unary(); }
    if (s[i] === '+') { i++; return unary(); }
    return power();
  }
  function product() {
    let v = unary();
    for (;;) {
      if (s[i] === '*') { i++; v *= unary(); }
      else if (s[i] === '/') { i++; v /= unary(); }
      else if (s[i] === '(' || s[i] === 'x' || s[i] === '√') v *= unary();
      else return v;
    }
  }
  function sum() {
    let v = product();
    for (;;) {
      if (s[i] === '+') { i++; v += product(); }
      else if (s[i] === '-') { i++; v -= product(); }
      else return v;
    }
  }
  const v = sum();
  if (i !== s.length) throw new Error('rest');
  return v;
}
const attempt = (f) => { try { return f(); } catch { return null; } };
const PLACES = { one: 1, two: 2, three: 3, four: 4 };

const PERCENT_OF = /^ (?:what is |what's |whats |calculate |work out |how much is |find )?(\d+(?:[.,]\d+)?) ?(?:%|percent|per cent|procent|prozent|por ciento|pour cent|per cento|por cento|persent|porsiyento) (?:of|av|von|de|di|van|ng) (\d+(?:[.,]\d+)?) $/;

/** The answer to `message`, when it is a sum; null for anything else (GuideMaths.Answer). */
export function guideMaths(message, strings) {
  const lang = strings.language;
  let q = ` ${String(message).toLowerCase().replace(/[?!]/g, ' ').replace(/\s+/g, ' ').trim()} `;

  // Rounding: "Round 12.47 to one decimal place". Halves go away from zero, read off the decimal as typed.
  const round = q.match(/ round (-?\d+(?:[.,]\d+)?) to (?:(\d+|one|two|three|four) decimal places?|(?:the )?nearest whole number) /);
  if (round) {
    const places = round[2] ? PLACES[round[2]] ?? Number(round[2]) : 0;
    const v = number(round[1]);
    const d = Math.min(places, 15);
    const r = Math.sign(v) * Number(`${Math.round(Number(`${Math.abs(v)}e${d}`))}e-${d}`);
    return strings.get('ai_math_rounded', show(v, lang), places, r.toFixed(d));
  }

  // "If y = 4, what is 3y?"
  const sub = q.match(/ if ([a-z]) = (-?\d+(?:[.,]\d+)?)[, ]+(?:what is|find|calculate) (.+?) $/);
  if (sub) {
    return attempt(() => {
      const given = number(sub[2]);
      const v = show(evaluate(sub[3].replaceAll(sub[1], 'x').replace(/=\s*$/, ''), given), lang);
      return v == null ? null : strings.get('ai_math_substituted', sub[1], show(given, lang), sub[3].trim(), v);
    });
  }

  // "25% of 80", "what is 15 percent of 200".
  const share = q.match(PERCENT_OF);
  if (share) {
    return attempt(() => {
      const part = number(share[1]), whole = number(share[2]);
      const v = show((part / 100) * whole, lang);
      return v == null ? null : `**${show(part, lang)}% × ${show(whole, lang)} = ${v}**`;
    });
  }

  // Words for the signs.
  q = q.replace(/ (?:to the power of|raised to(?: the power of)?) /g, ' ^ ').replace(/ squared /g, ' ^2 ').replace(/ cubed /g, ' ^3 ')
    .replace(/ (?:the )?square root of /g, ' √').replace(/ times | multiplied by /g, ' × ').replace(/ divided by | over /g, ' ÷ ').replace(/ plus /g, ' + ').replace(/ minus /g, ' − ');
  const decimal = q.includes(' as a decimal ');
  q = q.replace(' as a decimal ', ' ').replace(/\.\s*$/, '').replace(/^ (?:how (?:do|can) (?:i|you) solve|what is|what's|whats|calculate|work out|evaluate|how much is|solve(?: for x)?|find x in|find) /, ' ').replace(/ =\s*$/, ' ').trim();

  // An equation in one unknown (the letter is x, y, n or a, as the guides write them).
  const letters = [...new Set(q.match(/[a-z]/g) || [])];
  if (q.includes('=') && letters.length === 1 && 'xyna'.includes(letters[0]) && /\d/.test(q)) {
    const sides = q.split('=');
    if (sides.length !== 2 || !sides[1].trim()) return null;
    const [l, r] = sides.map((s) => s.replaceAll(letters[0], 'x'));
    return attempt(() => {
      const f = (x) => evaluate(l, x) - evaluate(r, x);
      const f0 = f(0), slope = f(1) - f0;
      if (!Number.isFinite(slope) || Math.abs(slope) < 1e-12 || Math.abs(f(2) - f0 - 2 * slope) > 1e-9) return null;
      const x = -f0 / slope;
      const shown = show(x, lang), check = show(evaluate(r, x), lang);
      return shown == null || check == null ? null : strings.get('ai_math_solved', letters[0], shown, `${sides[0].trim()} = ${sides[1].trim()}`, check);
    });
  }

  // Plain arithmetic: nothing but numbers and signs, and at least one sign (a bare number is not a question).
  if (letters.length || !/\d/.test(q) || !/[-+−×*·/÷^√⁰¹²³⁴⁵⁶⁷⁸⁹()]/.test(q.replace(/^-/, '')) || !/^[\d\s.,+\-−–×*·/÷:^√⁰¹²³⁴⁵⁶⁷⁸⁹()]+$/.test(q)) return null;
  return attempt(() => {
    const v = show(evaluate(q), lang);
    if (v == null) return null;
    const shown = q.replace(/\s+/g, ' ').replace(/\*/g, '×').replace(/\s*\^\s*(-?\d+)/g, (m, e) => [...e].map((d) => (d === '-' ? '⁻' : SUP[d])).join(''));
    return decimal ? strings.get('ai_math_decimal', shown, v) : `**${shown} = ${v}**`;
  });
}
