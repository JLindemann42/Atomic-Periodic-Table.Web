// Ask Atomic and the guides (assets/ai.js asks these first): the questions the guides put to their readers, answered.
//
// - What a guide suggests asking under its "Ask Atomic" heading is answered from data/guide-answers.json, and its
//   "Check yourself" questions with the right option from its answer key; the build gathers both into
//   assets/data/learn/answers.json, loaded with the first question. A question matches only when it says the same
//   thing: nearly the same words, and never other elements or other numbers, so "How many valence electrons does
//   nitrogen have?" is not answered with oxygen's. The answer links to the guide.
// - Maths, as the mathematics guides ask it: arithmetic in the order of operations, powers, roots, fractions as
//   decimals, rounding and equations in one unknown ("Solve 5x = 35").
// The guides are in English, so their answers are too; what Ask Atomic says around them is translated.

const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };

/** Subscript digits as digits and arrows as "->": how the formulas and equations in the guides are typed elsewhere. */
export const plainFormula = (s) => String(s).replace(/[₀-₉]/g, (d) => SUB[d]).replace(/\s*[→⟶⇒]\s*/g, ' -> ');

// "Why" and "how" stay: "Why must equations be balanced?" is not "Which equation is balanced?".
const STOP = new Set('a an the of is are was were be do does did to in on at for and or it its this that these those what which who whom when where can could would should will shall may might must i me my you your we our they their there here so than then as by with from into about tell explain please one mean means meaning meant definition define'.split(' '));
const ELEMENTS = 'hydrogen helium lithium beryllium boron carbon nitrogen oxygen fluorine neon sodium magnesium aluminium aluminum silicon phosphorus sulfur sulphur chlorine argon potassium calcium scandium titanium vanadium chromium manganese iron cobalt nickel copper zinc gallium germanium arsenic selenium bromine krypton rubidium strontium yttrium zirconium niobium molybdenum technetium ruthenium rhodium palladium silver cadmium indium tin antimony tellurium iodine xenon caesium cesium barium lanthanum cerium praseodymium neodymium promethium samarium europium gadolinium terbium dysprosium holmium erbium thulium ytterbium lutetium hafnium tantalum tungsten rhenium osmium iridium platinum gold mercury thallium lead bismuth polonium astatine radon francium radium actinium thorium protactinium uranium neptunium plutonium americium curium berkelium californium einsteinium fermium mendelevium nobelium lawrencium rutherfordium dubnium seaborgium bohrium hassium meitnerium darmstadtium roentgenium copernicium nihonium flerovium moscovium livermorium tennessine oganesson'.split(' ');
const ELEMENT_SET = new Set(ELEMENTS);

function tokens(s) {
  const t = String(s).toLowerCase().replace(/[₀-₉]/g, (d) => SUB[d]).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (d) => SUP[d])
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘`´]/g, "'").replace(/'s\b/g, '').replace(/'/g, '')
    .split(/[^\p{L}\p{N}]+/u).filter((w) => w && !STOP.has(w));
  // Plurals as singulars and -ing as the word, both sides alike: "gases"/"gas", "floating"/"float".
  return t.map((w) => (w.length > 6 && w.endsWith('ing') ? w.slice(0, -3) : w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
}
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export function createGuides(c) {
  const { T, BASE, DATA, num } = c;
  let entries = null;
  const load = () => (entries ||= fetch(`${DATA}learn/answers.json`).then((r) => (r.ok ? r.json() : [])).then((list) => list.map((e) => {
    const tk = tokens(e.q);
    return { ...e, tk: new Set(tk), els: new Set(tk.filter((w) => ELEMENT_SET.has(w))), nums: new Set(tk.filter((w) => /^\d/.test(w))) };
  })).catch(() => []));

  /** The guide question this one asks, if any: Dice overlap of the meaningful words, with the same elements and numbers. */
  async function match(raw) {
    const list = await load();
    const tk = tokens(raw);
    if (!tk.length) return null;
    const set = new Set(tk);
    const els = new Set(tk.filter((w) => ELEMENT_SET.has(w)));
    const nums = new Set(tk.filter((w) => /^\d/.test(w)));
    let best = null, bestScore = 0;
    for (const e of list) {
      if (!sameSet(els, e.els) || !sameSet(nums, e.nums)) continue;
      let both = 0;
      for (const w of set) if (e.tk.has(w)) both++;
      const score = (2 * both) / (set.size + e.tk.size) + (e.kind === 'ask' ? 0.001 : 0);
      if (score > bestScore) { best = e; bestScore = score; }
    }
    return bestScore >= 0.72 ? best : null;
  }

  async function guideAnswer(raw) {
    const e = await match(raw);
    if (!e) return null;
    const actions = [{ label: T('Read the guide: {1}', { 1: e.title }), href: `${BASE}learn/#read/post-${e.id}` }];
    if (e.kind === 'ask') return { text: e.a, actions };
    return { text: `${T('From the guide “{1}”:', { 1: e.title })} **${e.a}**`, actions };
  }

  // ---------- Maths ----------
  const show = (v) => {
    if (!Number.isFinite(v)) return null;
    return num(Number(v.toPrecision(10)), { maximumFractionDigits: 9 }).replace(/^-/, '−');
  };

  /** Arithmetic with x standing for a number: + − × ÷, powers (^ or ²), √, brackets and "5x" for 5 × x. */
  function evaluate(src, x) {
    const s = src.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^${[...m].map((d) => SUP[d]).join('')}`).replace(/[−–]/g, '-').replace(/[×·*]/g, '*').replace(/[÷:]/g, '/').replace(/\s+/g, '');
    let i = 0;
    const peek = () => s[i];
    function primary() {
      const ch = peek();
      if (ch === '(') { i++; const v = sum(); if (s[i] !== ')') throw new Error('bracket'); i++; return v; }
      if (ch === '√') { i++; return Math.sqrt(power()); }
      if (ch === 'x') { i++; if (x == null) throw new Error('x'); return x; }
      const m = s.slice(i).match(/^\d+(?:[.,]\d+)?/);
      if (!m) throw new Error('number');
      i += m[0].length;
      return Number(m[0].replace(',', '.'));
    }
    function power() {
      const base = primary();
      if (peek() === '^') { i++; return base ** unary(); }
      return base;
    }
    function unary() {
      if (peek() === '-') { i++; return -unary(); }
      if (peek() === '+') { i++; return unary(); }
      return power();
    }
    function product() {
      let v = unary();
      for (;;) {
        const ch = peek();
        if (ch === '*') { i++; v *= unary(); } else if (ch === '/') { i++; v /= unary(); } else if (ch === '(' || ch === 'x' || ch === '√') v *= unary(); else return v;
      }
    }
    function sum() {
      let v = product();
      for (;;) { const ch = peek(); if (ch === '+') { i++; v += product(); } else if (ch === '-') { i++; v -= product(); } else return v; }
    }
    const v = sum();
    if (i !== s.length) throw new Error('rest');
    return v;
  }

  function maths(raw) {
    let q = ` ${String(raw).toLowerCase().replace(/[?!]/g, ' ').replace(/\s+/g, ' ').trim()} `;
    // Rounding: "Round 12.47 to one decimal place".
    const round = q.match(/ round (-?\d+(?:[.,]\d+)?) to (?:(\d+|one|two|three|four) decimal places?|(?:the )?nearest whole number) /);
    if (round) {
      const words = { one: 1, two: 2, three: 3, four: 4 };
      const d = round[2] ? words[round[2]] ?? Number(round[2]) : 0;
      const v = Number(round[1].replace(',', '.'));
      const r = Math.round(v * 10 ** d) / 10 ** d;
      return { text: T('{1} rounded to {2} decimal places is **{3}**.', { 1: show(v), 2: d, 3: r.toFixed(d) }) };
    }
    // "If y = 4, what is 3y?"
    const sub = q.match(/ if ([a-z]) = (-?\d+(?:[.,]\d+)?)[, ]+(?:what is|find|calculate) (.+?) $/);
    if (sub) {
      try {
        const v = evaluate(sub[3].replace(new RegExp(sub[1], 'g'), 'x').replace(/=\s*$/, ''), Number(sub[2].replace(',', '.')));
        return { text: T('With {1} = {2}, {3} = **{4}**.', { 1: sub[1], 2: show(Number(sub[2])), 3: sub[3].trim(), 4: show(v) }) };
      } catch { return null; }
    }
    // Words for the signs.
    q = q.replace(/ (?:to the power of|raised to(?: the power of)?) /g, ' ^ ').replace(/ squared /g, ' ^2 ').replace(/ cubed /g, ' ^3 ')
      .replace(/ (?:the )?square root of /g, ' √').replace(/ times | multiplied by /g, ' × ').replace(/ divided by | over /g, ' ÷ ').replace(/ plus /g, ' + ').replace(/ minus /g, ' − ');
    const decimal = / as a decimal /.test(q);
    q = q.replace(/ as a decimal /, ' ').replace(/\.\s*$/, '').replace(/^ (?:how (?:do|can) (?:i|you) solve|what is|what's|whats|calculate|work out|evaluate|how much is|solve(?: for x)?|find x in|find) /, ' ').replace(/ =\s*$/, ' ').trim();
    // An equation in one unknown (the letter is x, y, n or a, as the guides write them).
    const letters = [...new Set(q.match(/[a-z]/g) || [])];
    if (q.includes('=') && letters.length === 1 && /^[xyna]$/.test(letters[0]) && /\d/.test(q)) {
      const [l, r] = q.split('=');
      if (r === undefined || q.split('=').length !== 2 || !r.trim()) return null;
      const v = letters[0];
      try {
        const f = (x) => evaluate(l.replaceAll(v, 'x'), x) - evaluate(r.replaceAll(v, 'x'), x);
        const f0 = f(0), slope = f(1) - f0;
        if (!Number.isFinite(slope) || Math.abs(slope) < 1e-12 || Math.abs(f(2) - f0 - 2 * slope) > 1e-9) return null;
        const x = -f0 / slope;
        return { text: T('**{1} = {2}**. Check: putting it back in, both sides of {3} come to {4}.', { 1: v, 2: show(x), 3: `${l.trim()} = ${r.trim()}`, 4: show(evaluate(r.replaceAll(v, 'x'), x)) }) };
      } catch { return null; }
    }
    // Plain arithmetic: nothing but numbers and signs, and at least one sign (a bare number is not a question).
    if (letters.length || !/\d/.test(q) || !/[-+−×*·/÷^√⁰¹²³⁴⁵⁶⁷⁸⁹()]/.test(q.replace(/^-/, '')) || !/^[\d\s.,+\-−–×*·/÷:^√⁰¹²³⁴⁵⁶⁷⁸⁹()]+$/.test(q)) return null;
    try {
      const v = evaluate(q);
      if (!Number.isFinite(v)) return null;
      const shown = q.replace(/\s+/g, ' ').replace(/\*/g, '×').replace(/\s*\^\s*(-?\d+)/g, (m, e) => [...e].map((d) => (d === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])).join(''));
      return { text: decimal ? T('{1} as a decimal is **{2}**.', { 1: shown, 2: show(v) }) : `**${shown} = ${show(v)}**` };
    } catch { return null; }
  }

  return { guideAnswer, maths };
}
