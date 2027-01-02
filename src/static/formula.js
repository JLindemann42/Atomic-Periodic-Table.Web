// Chemical formulas as they are printed: counts lowered (H₂SO₄), charges raised (SO₄²⁻). The same rules as FormulaText in
// the Android and Windows apps and ElementFormat in the iOS app, with the same cases in each one's tests.
// Pure: no DOM. Only for what is shown: what is typed, saved, synced or copied stays plain.

const RAISED = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻' };
// The sign after the digits is a charge, "Fe^2+"; one followed by a digit is a range or a minus.
const POWER = /\^([+\-−]?[0-9]+(?:[+\-−](?![0-9]))?|[+\-−])/g;
/** A count after a symbol or a bracket; the number in front of a compound stays full size. */
const COUNT = /(?<=[A-Za-z)\]])[0-9]+/g;

const ELEMENT = '(?:A[cglmrstu]|B[aehikr]?|C[adeflmnorsu]?|D[bsy]|E[rsu]|F[elmr]?|G[ade]|H[efgos]?|I[nr]?|Kr?|L[airuv]|M[cdgnot]|N[abdehiop]?|O[gs]?|P[abdmortu]?|R[abefghnu]|S[bcegimnr]?|T[abcehilms]|U|V|W|Xe|Yb?|Z[nr])';
const UNIT = `${ELEMENT}[0-9]{0,2}`;
const INNER = `[(\\[](?:${UNIT})+[)\\]][0-9]{0,2}`;
const GROUP = `[(\\[](?:${UNIT}|${INNER})+[)\\]][0-9]{0,2}`;
// Two digits before a sign are a count and a charge run together, "SO42-": which is which is not known here.
const COMPOUND = `(?:${UNIT}|${GROUP}){2,}(?:(?<![0-9]{2})|(?![+\\-−]))`;
// One element with a number is as often a nuclide or a code ("U235", "B12"), so only the molecules; and not the shells "M18 N2".
const MOLECULE = '(?<![K-Q][0-9]{1,2} )(?:[HNOF]2|O3|Cl2|Br2|I2|P4|S8)(?![+\\-−])';
const FORMULA = new RegExp(`(?<![A-Za-z0-9_./#\\\\@=&?%\`-])[0-9]{0,3}(?:${COMPOUND}|${MOLECULE})(?![A-Za-z0-9_\`]|\\.[0-9])`, 'g');

const raise = (s) => s.replace(POWER, (all, power) => [...power].map((c) => RAISED[c]).join(''));
const lower = (s) => s.replace(COUNT, (count) => [...count].map((d) => String.fromCharCode(0x2080 + Number(d))).join(''));

/** A formula or an equation: "Fe2(SO4)3" → "Fe₂(SO₄)₃", "SO4^2-" → "SO₄²⁻". Charges first: their digits are then no counts. */
export const formulaText = (formula) => lower(raise(String(formula)));

/** The formulas in running text, "the mass of H2SO4 is 98.08 g" → "the mass of H₂SO₄ is 98.08 g"; the rest is left as it is. */
export const formulasIn = (text) => raise(String(text)).replace(FORMULA, lower);
