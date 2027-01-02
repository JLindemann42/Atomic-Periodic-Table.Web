// Flashcards, as the Windows app's FlashCardsPage + LearningGamesPage: level boxes of learning games unlocked by
// level, PRO+ games, exams, lives and XP. Ports of Atomic.Core FlashcardCatalog, XpTable and LivesMath; the
// question generators follow Atomic.Core/Quiz, working from the element data.
//
// PRO: PRO+ games and unlimited lives need PRO+ (Web PRO+ or PRO+ Ultimate); Web PRO gets 60 lives, free 30.
// Exams are PRO+ games too, as in the catalog. Progress (XP, games) is kept on this device and merged with the
// account's xp by account.js for PRO users, as the apps sync progress.
import { hasAnyPro, hasProPlus, onAccount, loadProgress, saveProgress, recordActivity, recordPlay, loadActivity, loadPlayed, recordPlayed, loadExams, recordExam, xpBonus, withBonus } from './state.js';
import { xpForLevel, levelForXp, currentStreak, bonusTrack, BONUS_LEVELS, BONUS_PERCENT } from './sync.js';
import { T, BASE, DATA, trName, trValue } from './i18n.js';
import { SKILLS, record as recordCard } from './study.js';
import { formulaText } from './formula.js';

// Words in the element data shown as answers, translated with the language pack (names separately).
const TEXT_FIELDS = ['group', 'year', 'discovered_by', 'appearance', 'electrical_type', 'radioactive', 'block', 'magnetic_type', 'phase', 'crystal_structure'];

// Texts kept as data (game names, question templates) are marked _T and translated with T() where shown.
const _T = (s) => s;

const $ = (s, el = document) => el.querySelector(s);
const rootEl = $('[data-flashcards]');

// ---------- Catalog (FlashcardCatalog.cs) ----------

const BOXES = [
  [0, 4, [['element_symbols', _T('Element Symbols')], ['element_names', _T('Element Names')], ['element_classifications', _T('Element Groups')], ['odd_one_out_series', _T('Odd One Out')], ['discovered_by', _T('Discovered By'), 1], ['discovery_year', _T('Discovery Year'), 1]]],
  [5, 9, [['appearance', _T('Appearance')], ['atomic_number', _T('Atomic Number')], ['periodic_period', _T('Periods')], ['electrical_type', _T('Electrical Type'), 1], ['radioactive', _T('Radioactive'), 1], ['periodic_group', _T('Groups'), 1]]],
  [10, 14, [['atomic_mass', _T('Atomic Mass')], ['density', _T('Density')], ['compare_pair', _T('Head To Head')], ['electronegativity', _T('Electronegativity'), 1], ['block', _T('Block'), 1], ['valence_electrons', _T('Valence Electrons'), 1]]],
  [15, 19, [['magnetic_type', _T('Magnetic Type')], ['phase_stp', _T('Phase (STP)')], ['crystal_structure', _T('Crystal Structure'), 1], ['superconducting_point', _T('Superconducting Point'), 1]]],
  [20, 24, [['neutron_cross_sectional', _T('Neutron Cross Sectional')], ['specific_heat_capacity', _T('Specific Heat Capacity')], ['molar_mass', _T('Molar Mass')], ['mohs_hardness', _T('Mohs Hardness'), 1], ['vickers_hardness', _T('Vickers Hardness'), 1], ['brinell_hardness', _T('Brinell Hardness'), 1]]],
  [25, 29, [['element_boiling_celsius', _T('Boiling Point (°C)')], ['element_boiling_fahrenheit', _T('Boiling Point (°F)')], ['element_boiling_kelvin', _T('Boiling Point (K)')], ['isotope_neutrons', _T('Neutron Count')], ['element_melting_celsius', _T('Melting Point (°C)'), 1], ['element_melting_fahrenheit', _T('Melting Point (°F)'), 1], ['element_melting_kelvin', _T('Melting Point (K)'), 1]]],
  [30, 34, [['earth_crust', _T("In earth's crust")], ['earth_soils', _T("In earth's soil"), 1]]],
  [35, 39, [['nfpa_health', _T('Health Hazard')], ['nfpa_flammability', _T('Flammability')], ['nfpa_instability', _T('Instability'), 1], ['nfpa_diamond', _T('Hazard Diamond'), 1]]],
  [40, 44, [['superlative_highest', _T('Which Is Highest?')], ['superlative_lowest', _T('Which Is Lowest?'), 1], ['superlative_advanced', _T('Advanced Extremes'), 1]]],
  [45, 49, [['isotope_stability', _T('Stable Isotopes')], ['isotope_half_life', _T('Half-Life'), 1], ['isotope_decay', _T('Decay Modes'), 1]]],
].map(([first, last, cats]) => ({ first, last, cats: cats.map(([key, label, pro]) => ({ key, label, pro: Boolean(pro) })) }));
// Exams, as the Android app (FlashcardCatalog.exams, exam_box.xml, ExamManager): one below the level box it unlocks
// with, mixing every category up to and including that box. All are PRO+. Finishing one gives EXAM_XP on top of the
// usual rewards and keeps the best share of correct answers; 60 % or more counts as passed.
const EXAMS = [5, 15, 25, 35, 45].map((lvl) => ({ key: `exam_${lvl}`, unlock: lvl, label: T('Exam Test') }));
const EXAM_PASS_PERCENT = 60;
const examTopLevel = (exam) => Math.max(...BOXES.filter((b) => b.first <= exam.unlock).map((b) => b.last));
const examCategories = (exam) => BOXES.filter((b) => b.first <= exam.unlock).flatMap((b) => b.cats);
function examQuestionCount(exam, difficulty) {
  const baseCount = { medium: 20, hard: 30 }[difficulty] || 12;
  const breadth = examCategories(exam).length;
  const smallest = examCategories(EXAMS[0]).length;
  return baseCount + Math.floor((baseCount * Math.max(breadth - smallest, 0)) / 60);
}
const EXAM_XP = 75;

// ---------- Lives (LivesMath.cs); XP levels are in sync.js ----------

const FREE_LIVES = 30;
const PRO_LIVES = 60;
const REFILL = 5;
const REFILL_MS = 10 * 60 * 1000;
const maxLives = () => (hasProPlus() ? Infinity : hasAnyPro() ? PRO_LIVES : FREE_LIVES);

function refill(p, now = Date.now()) {
  const max = maxLives();
  if (max === Infinity) return p;
  if (p.lives == null) return { ...p, lives: max, lastRefill: now };
  if (p.lives >= max) return { ...p, lives: max, lastRefill: now };
  let baseline = p.lastRefill;
  if (baseline == null) baseline = p.lives === 0 ? now - REFILL_MS : now;
  if (now < baseline) return { ...p, lastRefill: now };
  const intervals = Math.floor((now - baseline) / REFILL_MS);
  if (intervals <= 0) return { ...p, lastRefill: baseline };
  return { ...p, lives: Math.min(p.lives + intervals * REFILL, max), lastRefill: baseline + intervals * REFILL_MS };
}
const nextRefillAt = (p) => (maxLives() === Infinity || p.lives >= maxLives() ? null : (p.lastRefill ?? Date.now()) + REFILL_MS);

// ---------- Questions (Atomic.Core/Quiz) ----------

let DATA_ROWS = null; // [{ name, symbol, number, ... }]
let PRO_DATA = null; // { slug: { mohs_hardness, ... } } for PRO+ users

const shuffle = (a) => {
  const x = a.slice();
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const present = (v) => v != null && String(v).trim() !== '' && !/^-{2,}/.test(String(v).trim());
const numOf = (v) => {
  const m = /-?\d+(?:[.,]\d+)?(?:e[-+]?\d+)?/i.exec(String(v ?? '').replace(/,(?=\d{3})/g, ''));
  return m ? Number(m[0].replace(',', '.')) : NaN;
};
const field = (e, f) => (e[f] !== undefined ? e[f] : PRO_DATA?.[e.slug]?.[f]);

/** A multiple-choice question from a field: the answer plus distinct wrong values from other elements. */
function lookup(prompt, f, opts = {}) {
  const pool = DATA_ROWS.filter((e) => present(field(e, f)));
  if (pool.length < 4) return null;
  // Ask Atomic's scoped quizzes ask only about some elements; the wrong answers still come from all of them.
  const subjects = SUBJECTS ? pool.filter((x) => SUBJECTS.has(x.slug)) : pool;
  if (!subjects.length) return null;
  const e = pick(subjects);
  const answer = String(field(e, f));
  const wrong = shuffle([...new Set(pool.map((x) => String(field(x, f))).filter((v) => v !== answer))]).slice(0, (opts.options || 4) - 1);
  return { text: T(prompt, { name: opts.subject ? opts.subject(e) : e.name }), answer, options: shuffle([answer, ...wrong]) };
}

function superlative(fields, descending, optionCount = 4) {
  const f = pick(fields);
  const pool = DATA_ROWS.filter((e) => Number.isFinite(numOf(field(e, f.key))));
  const chosen = [];
  for (const e of shuffle(pool)) {
    if (chosen.every((c) => numOf(field(c, f.key)) !== numOf(field(e, f.key)))) chosen.push(e);
    if (chosen.length === optionCount) break;
  }
  if (chosen.length < optionCount) return null;
  const high = descending ?? Math.random() < 0.5;
  const best = chosen.reduce((a, b) => ((numOf(field(b, f.key)) > numOf(field(a, f.key))) === high ? b : a));
  return { text: T(high ? f.high : f.low), answer: best.name, options: chosen.map((c) => c.name) };
}
// Whole sentences, so each language can phrase them its own way.
const BASIC = [
  ['atomic_mass', _T('Which of these has the highest atomic mass?'), _T('Which of these has the lowest atomic mass?')],
  ['density', _T('Which of these has the highest density?'), _T('Which of these has the lowest density?')],
  ['melting_k', _T('Which of these has the highest melting point?'), _T('Which of these has the lowest melting point?')],
  ['boiling_k', _T('Which of these has the highest boiling point?'), _T('Which of these has the lowest boiling point?')],
  ['electronegativity', _T('Which of these has the highest electronegativity?'), _T('Which of these has the lowest electronegativity?')],
  ['fusion_heat', _T('Which of these has the highest heat of fusion?'), _T('Which of these has the lowest heat of fusion?')],
  ['vaporization_heat', _T('Which of these has the highest heat of vaporization?'), _T('Which of these has the lowest heat of vaporization?')],
  ['thermal_conductivity', _T('Which of these has the highest thermal conductivity?'), _T('Which of these has the lowest thermal conductivity?')],
  ['molar_volume', _T('Which of these has the largest molar volume?'), _T('Which of these has the smallest molar volume?')],
  ['atomic_radius', _T('Which of these has the largest atomic radius?'), _T('Which of these has the smallest atomic radius?')],
].map(([key, high, low]) => ({ key, high, low }));
const ADVANCED = [
  ['mohs_hardness', _T('Which of these has the highest Mohs hardness?'), _T('Which of these has the lowest Mohs hardness?')],
  ['vickers_hardness', _T('Which of these has the highest Vickers hardness?'), _T('Which of these has the lowest Vickers hardness?')],
  ['brinell_hardness', _T('Which of these has the highest Brinell hardness?'), _T('Which of these has the lowest Brinell hardness?')],
  ['young_modulus', _T("Which of these has the highest Young's modulus?"), _T("Which of these has the lowest Young's modulus?")],
  ['bulk_modulus', _T('Which of these has the highest bulk modulus?'), _T('Which of these has the lowest bulk modulus?')],
  ['shear_modulus', _T('Which of these has the highest shear modulus?'), _T('Which of these has the lowest shear modulus?')],
].map(([key, high, low]) => ({ key, high, low }));

// The study coach's skills (study.js) say which element a question was about (`subject`) and, in Ask Atomic's
// scoped quizzes and reviews, ask only about the elements in SUBJECTS.
const inSubjects = (pool, slugOf = (x) => x.slug) => {
  if (!SUBJECTS) return pool;
  const only = pool.filter((x) => SUBJECTS.has(slugOf(x)));
  return only.length ? only : null;
};
function classification() {
  const scoped = inSubjects(DATA_ROWS);
  if (!scoped) return null;
  const e = pick(scoped);
  const groups = [...new Set(DATA_ROWS.map((x) => x.group))];
  return { subject: e.slug, text: T('Which group does {name} belong to?', { name: e.name }), answer: e.group, options: shuffle([e.group, ...shuffle(groups.filter((g) => g !== e.group)).slice(0, 3)]) };
}
function oddOneOut() {
  const groups = [...new Set(DATA_ROWS.map((x) => x.group))].filter((g) => DATA_ROWS.filter((x) => x.group === g).length >= 3);
  const g = pick(groups);
  const same = shuffle(DATA_ROWS.filter((x) => x.group === g)).slice(0, 3);
  const odd = pick(DATA_ROWS.filter((x) => x.group !== g));
  return { text: T('Which of these is the odd one out?'), answer: odd.name, options: shuffle([...same, odd].map((x) => x.name)) };
}
function position(aspect) {
  const pool = inSubjects(DATA_ROWS.filter((e) => (aspect === 'period' ? e.period : e.groupNo) && (aspect !== 'valence' || e.valence)));
  if (!pool) return null;
  const e = pick(pool);
  const answer = String(aspect === 'period' ? e.period : aspect === 'group' ? e.groupNo : e.valence);
  const range = aspect === 'period' ? [1, 7] : aspect === 'group' ? [1, 18] : [1, 8];
  const all = [];
  for (let i = range[0]; i <= range[1]; i++) if (String(i) !== answer) all.push(String(i));
  const text = { period: T('Which period is {name} in?', { name: e.name }), group: T('Which group number is {name} in?', { name: e.name }), valence: T('How many valence electrons does {name} have?', { name: e.name }) }[aspect];
  return { subject: e.slug, text, answer, options: shuffle([answer, ...shuffle(all).slice(0, 3)]) };
}
const COMPOUNDS = [['H2O', { H: 2, O: 1 }], ['CO2', { C: 1, O: 2 }], ['NaCl', { Na: 1, Cl: 1 }], ['CH4', { C: 1, H: 4 }], ['NH3', { N: 1, H: 3 }], ['H2SO4', { H: 2, S: 1, O: 4 }], ['CaCO3', { Ca: 1, C: 1, O: 3 }], ['C6H12O6', { C: 6, H: 12, O: 6 }], ['KCl', { K: 1, Cl: 1 }], ['HCl', { H: 1, Cl: 1 }], ['NaOH', { Na: 1, O: 1, H: 1 }], ['Fe2O3', { Fe: 2, O: 3 }], ['MgO', { Mg: 1, O: 1 }], ['C2H5OH', { C: 2, H: 6, O: 1 }], ['HNO3', { H: 1, N: 1, O: 3 }], ['O2', { O: 2 }], ['N2', { N: 2 }], ['H2O2', { H: 2, O: 2 }], ['SO2', { S: 1, O: 2 }], ['CO', { C: 1, O: 1 }], ['NO2', { N: 1, O: 2 }], ['CaCl2', { Ca: 1, Cl: 2 }], ['MgCl2', { Mg: 1, Cl: 2 }], ['KNO3', { K: 1, N: 1, O: 3 }], ['NaHCO3', { Na: 1, H: 1, C: 1, O: 3 }], ['Al2O3', { Al: 2, O: 3 }], ['CuSO4', { Cu: 1, S: 1, O: 4 }], ['AgNO3', { Ag: 1, N: 1, O: 3 }], ['C3H8', { C: 3, H: 8 }], ['CH3COOH', { C: 2, H: 4, O: 2 }], ['Ca(OH)2', { Ca: 1, O: 2, H: 2 }], ['H3PO4', { H: 3, P: 1, O: 4 }], ['C12H22O11', { C: 12, H: 22, O: 11 }], ['NaF', { Na: 1, F: 1 }], ['ZnO', { Zn: 1, O: 1 }]];
function molar() {
  const [f, counts] = pick(COMPOUNDS);
  const bySym = Object.fromEntries(DATA_ROWS.map((e) => [e.symbol, numOf(e.atomic_mass)]));
  const m = Object.entries(counts).reduce((s, [k, n]) => s + n * bySym[k], 0);
  const fmt = (v) => `${v.toFixed(2)} g/mol`;
  const wrong = new Set();
  while (wrong.size < 3) wrong.add(fmt(m * (0.6 + Math.random() * 0.9)));
  wrong.delete(fmt(m));
  return { text: T('What is the molar mass of {name}?', { name: formulaText(f) }), answer: fmt(m), options: shuffle([fmt(m), ...[...wrong].slice(0, 3)]) };
}
const isotopes = () => DATA_ROWS.flatMap((e) => (e.isotopes || []).map((i) => ({ ...i, el: e })));
function isoNeutrons() {
  const pool = inSubjects(isotopes().filter((x) => x.n != null), (x) => x.el.slug);
  if (!pool) return null;
  const i = pick(pool);
  const answer = String(i.n);
  const wrong = new Set();
  while (wrong.size < 3) {
    const w = String(Math.max(0, Number(i.n) + Math.round((Math.random() - 0.5) * 12)));
    if (w !== answer) wrong.add(w);
  }
  return { subject: i.el.slug, text: T('How many neutrons does {name} have?', { name: i.name }), answer, options: shuffle([answer, ...wrong]) };
}
const isStable = (i) => /stable/i.test(String(i.decay || ''));
function isoStability() {
  const all = isotopes();
  const s = pick(all.filter(isStable));
  const others = shuffle(all.filter((x) => !isStable(x))).slice(0, 3);
  return { text: T('Which of these isotopes is stable?'), answer: s.name, options: shuffle([s, ...others].map((x) => x.name)) };
}
function isoField(key, prompt) {
  const pool = isotopes().filter((x) => present(x[key]) && !isStable(x));
  const i = pick(pool);
  const answer = String(i[key]);
  const wrong = shuffle([...new Set(pool.map((x) => String(x[key])).filter((v) => v !== answer))]).slice(0, 3);
  return { text: T(prompt, { name: i.name }), answer, options: shuffle([answer, ...wrong]) };
}

const LOOKUPS = {
  element_symbols: [_T('What is the symbol for {name}?'), 'symbol'], element_names: [_T('What is the name for {name}?'), 'name', (e) => e.symbol],
  discovered_by: [_T('Who discovered {name}?'), 'discovered_by'], discovery_year: [_T('In what year was {name} discovered?'), 'year'],
  appearance: [_T('What is the appearance of {name}?'), 'appearance'], atomic_number: [_T('What is the atomic number of {name}?'), 'number'],
  electrical_type: [_T('What is the electrical type of {name}?'), 'electrical_type'], radioactive: [_T('Is {name} radioactive?'), 'radioactive'],
  atomic_mass: [_T('What is the atomic mass of {name}?'), 'atomic_mass'], density: [_T('What is the density of {name}?'), 'density'],
  electronegativity: [_T('What is the electronegativity of {name}?'), 'electronegativity'], block: [_T('What block does {name} belong to?'), 'block'],
  magnetic_type: [_T('What is the magnetic type of {name}?'), 'magnetic_type'], phase_stp: [_T('What is the phase of {name} at STP?'), 'phase'],
  crystal_structure: [_T('What is the crystal structure of {name}?'), 'crystal_structure'], superconducting_point: [_T('What is the superconducting point of {name}?'), 'superconducting_point'],
  neutron_cross_sectional: [_T('What is the neutron cross sectional of {name}?'), 'neutron_cross_section'], specific_heat_capacity: [_T('What is the specific heat capacity of {name}?'), 'specific_heat_capacity'],
  mohs_hardness: [_T('What is the mohs hardness of {name}?'), 'mohs_hardness'], vickers_hardness: [_T('What is the vickers hardness of {name}?'), 'vickers_hardness'], brinell_hardness: [_T('What is the brinell hardness of {name}?'), 'brinell_hardness'],
  element_boiling_kelvin: [_T('What is the boiling point (Kelvin) of {name}?'), 'boiling_kelvin'], element_boiling_celsius: [_T('What is the boiling point (°C) of {name}?'), 'boiling_celsius'], element_boiling_fahrenheit: [_T('What is the boiling point (°F) of {name}?'), 'boiling_fahrenheit'],
  element_melting_kelvin: [_T('What is the melting point (Kelvin) of {name}?'), 'melting_kelvin'], element_melting_celsius: [_T('What is the melting point (°C) of {name}?'), 'melting_celsius'], element_melting_fahrenheit: [_T('What is the melting point (°F) of {name}?'), 'melting_fahrenheit'],
  earth_crust: [_T("What is the abundance of {name} in the earth's crust? mg/kg (ppm)"), 'earth_crust'], earth_soils: [_T("What is the abundance of {name} in the earth's soils? mg/kg (ppm)"), 'earth_soils'],
  nfpa_health: [_T('What is the NFPA 704 health hazard of {name}?'), 'health'], nfpa_flammability: [_T('What is the NFPA 704 flammability of {name}?'), 'flammability'], nfpa_instability: [_T('What is the NFPA 704 instability of {name}?'), 'instability'],
  nfpa_diamond: [_T('What is the NFPA 704 hazard diamond of {name}? (health / flammability / instability)'), 'nfpa_diamond'],
};
// Base XP per category, as Atomic.Core QuestionGenerators.
const XP = {
  superlative_highest: 90, superlative_lowest: 90, superlative_advanced: 110, compare_pair: 60, odd_one_out_series: 20, element_classifications: 13,
  periodic_period: 40, periodic_group: 50, valence_electrons: 60, molar_mass: 60, isotope_neutrons: 75, isotope_stability: 100, isotope_half_life: 110, isotope_decay: 110,
  element_symbols: 10, element_names: 10, discovered_by: 15, discovery_year: 15, appearance: 20, atomic_number: 20, electrical_type: 25, radioactive: 25,
  atomic_mass: 30, density: 30, electronegativity: 35, block: 35, magnetic_type: 40, phase_stp: 40, crystal_structure: 45, superconducting_point: 45,
  neutron_cross_sectional: 50, specific_heat_capacity: 50, mohs_hardness: 55, vickers_hardness: 55, brinell_hardness: 55,
  element_boiling_kelvin: 60, element_boiling_celsius: 60, element_boiling_fahrenheit: 60, element_melting_kelvin: 60, element_melting_celsius: 60, element_melting_fahrenheit: 60,
  earth_crust: 70, earth_soils: 70, nfpa_health: 80, nfpa_flammability: 80, nfpa_instability: 80, nfpa_diamond: 85,
};

function question(key) {
  switch (key) {
    case 'superlative_highest': return superlative(BASIC, true);
    case 'superlative_lowest': return superlative(BASIC, false);
    case 'superlative_advanced': return superlative(ADVANCED, null);
    case 'compare_pair': return superlative(BASIC, null, 2);
    case 'odd_one_out_series': return oddOneOut();
    case 'element_classifications': return classification();
    case 'periodic_period': return position('period');
    case 'periodic_group': return position('group');
    case 'valence_electrons': return position('valence');
    case 'molar_mass': return molar();
    case 'isotope_neutrons': return isoNeutrons();
    case 'isotope_stability': return isoStability();
    case 'isotope_half_life': return isoField('halfLife', _T('What is the half-life of {name}?'));
    case 'isotope_decay': return isoField('decay', _T('How does {name} decay?'));
    default: {
      const l = LOOKUPS[key];
      return l ? lookup(l[0], l[1], { subject: l[2] }) : null;
    }
  }
}

export function buildQuestions(key, difficulty) {
  const exam = EXAMS.find((x) => x.key === key);
  const count = exam ? examQuestionCount(exam, difficulty) : { easy: 8, medium: 16, hard: 24 }[difficulty] || 8;
  const pool = exam ? examCategories(exam).map((c) => c.key) : [key];
  const shuffled = () => pool.map((k) => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
  let order = shuffled();
  let next = 0;
  const out = [];
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    if (next >= order.length) {
      order = shuffled();
      next = 0;
    }
    const k = order[next++];
    const q = question(k);
    // A small pool may run out of new questions; then repeats are allowed.
    const repeat = q && out.some((o) => o.text === q.text && o.answer === q.answer);
    if (q && q.options.length >= 2 && (!repeat || tries > count * 10)) out.push({ ...q, xp: XP[k] || 20, key: k });
  }
  return out;
}

let SUBJECTS = null; // Ask Atomic: a Set of slugs the questions are about, or null for all

/**
 * Ask Atomic's quiz runs (QuizRun.cs): `count` questions from these flashcard categories, about these elements
 * (slugs) or the whole table. Loads the flashcard data first if this page has not.
 */
export async function quizQuestions(keys, count, slugs = null) {
  if (!DATA_ROWS) await loadData();
  SUBJECTS = slugs ? new Set(slugs) : null;
  const out = [];
  try {
    for (let tries = 0; out.length < count && tries < count * 25; tries++) {
      const k = keys[tries % keys.length];
      const q = question(k);
      if (q && q.options.length >= 2 && !out.some((o) => o.text === q.text)) out.push({ ...q, xp: XP[k] || 20, key: k });
    }
  } finally {
    SUBJECTS = null;
  }
  return out;
}

/** For tests: use this data instead of fetching it. */
export function setData(data, proData) {
  DATA_ROWS = data;
  PRO_DATA = proData;
}
export const CATALOG = { BOXES, EXAMS };

// ---------- Home ----------

function renderStats() {
  const before = loadProgress();
  const p = refill(before);
  if (p.lives !== before.lives || p.lastRefill !== before.lastRefill) saveProgress(p);
  const level = levelForXp(p.xp);
  const max = maxLives();
  $('[data-fc-lives]').textContent = max === Infinity ? '∞' : p.lives;
  $('[data-fc-ring]').style.setProperty('--p', max === Infinity ? 100 : (p.lives / max) * 100);
  const at = nextRefillAt(p);
  $('[data-fc-refill]').textContent = max === Infinity ? T('Unlimited') : !at ? T('Full!') : T('Next +5 in {time}', { time: new Date(Math.max(0, at - Date.now())).toISOString().slice(14, 19) });
  $('[data-fc-proplus]').hidden = hasProPlus();
  document.querySelectorAll('[data-fc-overview-card]').forEach(fillOverview);
  return { p, level };
}

// ---------- The overview (Android's stats box on Practice, and the flashcard card on Learn's All tab) ----------
// Level in a ring of the XP towards the next one, the XP still to go, the levels up to the next XP bonus (the apps'
// bonus track), and Total XP, Games and the streak highlighted; under them the suggested next game, a shuffled one and, on Learn, a way to all the games.

/** The games a level opens, PRO+ ones only with PRO+, in the catalog's order (FlashcardCatalog.unlockedCategories). */
export const unlockedGames = (level, plus = hasProPlus()) => BOXES.filter((b) => level >= b.first).flatMap((b) => b.cats).filter((c) => !c.pro || plus);
/** FlashcardCatalog.nextGame: the first unlocked game not played yet, or once all have been, the one played longest ago. */
export function nextGame(level, played = loadPlayed()) {
  const games = unlockedGames(level);
  return games.find((c) => !(c.key in played)) || [...games].sort((a, b) => played[a.key] - played[b.key])[0];
}
export function playerStats() {
  const p = loadProgress();
  const level = levelForXp(p.xp);
  const start = xpForLevel(level);
  const a = loadActivity();
  return { level, xp: p.xp, inLevel: p.xp - start, required: xpForLevel(level + 1) - start, games: p.games, streak: currentStreak(a.streak, a.lastPlay) };
}

const SHUFFLE_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg>';

const CHECK_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const GIFT_ICON = '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 8h16v4H4zM5.5 12v8.5h13V12M12 8v12.5M12 8C10.5 3.5 6.5 3 6.5 5.7 6.5 7.3 8 8 12 8s5.5-.7 5.5-2.3C17.5 3 13.5 3.5 12 8"/></svg>';

/**
 * Level stops joined by a bar that fills towards a gift, the next XP bonus (BonusTrackView.kt). The stops are only
 * drawn anew when they change, so that the fill moves on from where it was.
 */
function fillTrack(card, track) {
  const box = card.querySelector('[data-ov-track]');
  const next = card.querySelector('[data-ov-next-bonus]');
  box.hidden = next.hidden = !track;
  if (!track) return;
  const key = track.stops.join();
  if (box.dataset.stops !== key) {
    box.dataset.stops = key;
    box.replaceChildren(...track.stops.flatMap((level, i) => {
      const stop = node('span', 'fc-ov-stop', level);
      if (i === track.stops.length - 1) stop.innerHTML = GIFT_ICON;
      if (!i) return [stop];
      const gap = node('span', 'fc-ov-gap');
      gap.append(node('span'));
      return [gap, stop];
    }));
  }
  // The bonuses are for PRO+, so others are told that next to the level.
  next.textContent = T('Level {level}: +{n}% XP', { level: track.stops.at(-1), n: BONUS_PERCENT }) + (hasProPlus() ? '' : ' (PRO+)');
  box.querySelectorAll('.fc-ov-stop').forEach((s, i) => s.classList.toggle('reached', track.position >= i));
  box.querySelectorAll('.fc-ov-gap > span').forEach((s, i) => { s.style.width = `${Math.min(1, Math.max(0, track.position - i)) * 100}%`; });
}

/** @param allGames on Learn's All tab: what "All games" does */
export function overviewCard({ allGames } = {}) {
  const card = node('section', 'fc-overview');
  card.dataset.fcOverviewCard = '';
  card.setAttribute('aria-label', T('Flashcards'));
  card.innerHTML = `<div class="fc-ov-top">
      <div class="fc-ov-ring" data-ov-ring><span>${T('Level')}</span><strong data-ov-level></strong></div>
      <div class="fc-ov-text"><strong class="fc-ov-next-level" data-ov-to-next></strong><div class="fc-ov-track" data-ov-track aria-hidden="true"></div>
        <div class="fc-ov-under"><span class="fc-ov-of" data-ov-of></span><span class="fc-ov-of" data-ov-bonus></span><span class="fc-ov-next-bonus" data-ov-next-bonus></span></div></div>
    </div>
    <div class="fc-ov-stats">
      <div><strong data-ov-xp></strong><span>${T('Total XP')}</span></div>
      <div><strong data-ov-games></strong><span>${T('Games')}</span></div>
      <div><strong data-ov-streak></strong><span>${T('Day streak')}</span></div>
    </div>
    <div class="fc-ov-actions">
      <button class="fc-ov-tile fc-ov-next" type="button" data-ov-next><span data-ov-next-label></span><strong data-ov-next-name></strong></button>
      <button class="fc-ov-tile fc-ov-shuffle" type="button" data-ov-shuffle>${SHUFFLE_ICON}<span>${T('Shuffle')}</span></button>
    </div>`;
  card.querySelector('[data-ov-next]').addEventListener('click', () => { const g = nextGame(playerStats().level); playGame(g.key, T(g.label)); });
  card.querySelector('[data-ov-shuffle]').addEventListener('click', (e) => {
    e.currentTarget.querySelector('svg').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)' });
    const games = unlockedGames(playerStats().level);
    const g = pick(games);
    playGame(g.key, T(g.label));
  });
  if (allGames) {
    const all = node('button', 'btn fc-ov-all', T('All games'));
    all.type = 'button';
    all.addEventListener('click', allGames);
    card.querySelector('.fc-ov-actions').append(all);
  }
  fillOverview(card);
  return card;
}

function fillOverview(card) {
  const s = playerStats();
  const set = (k, v) => { const n = card.querySelector(`[data-ov-${k}]`); if (n.textContent !== String(v)) n.textContent = v; };
  const share = s.required > 0 ? Math.min(100, (s.inLevel / s.required) * 100) : 100;
  set('level', s.level);
  card.querySelector('[data-ov-ring]').style.setProperty('--p', share);
  fillTrack(card, bonusTrack(s.xp));
  const bonus = xpBonus();
  card.querySelector('[data-ov-bonus]').hidden = !bonus;
  set('bonus', T('+{n}% bonus XP', { n: bonus }));
  set('to-next', s.level >= 100 ? T('Highest level reached') : T('{n} XP to level {level}', { n: s.required - s.inLevel, level: s.level + 1 }));
  set('of', T('{n} / {total} XP', { n: s.inLevel, total: s.required }));
  set('xp', s.xp);
  set('games', s.games);
  set('streak', s.streak === 1 ? T('1 day') : T('{n} days', { n: s.streak }));
  const played = loadPlayed();
  const next = nextGame(s.level, played);
  set('next-label', next.key in played ? T('Play again') : T('Next game'));
  set('next-name', T(next.label));
}

/** Start a game from anywhere on the page: Learn shows the Flashcards tab, where the game is played. */
export async function playGame(key, label) {
  document.dispatchEvent(new CustomEvent('atomic:flashcards-show'));
  // A game already on: that is where the tab now is.
  if (!$('[data-fc-game]').hidden) return;
  await ready;
  startGame(key, label);
}

const SPRITE = () => ($('svg use[href*="icons.svg"]')?.getAttribute('href') || '').replace(/#.*$/, '');
const svg = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><use href="${SPRITE()}#${name}"/></svg>`;
const node = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** One card title as Windows draws it: accent icon, accent SemiBold text. */
function cardTitle(iconName, text) {
  const h = node('h2', 'win-card-title');
  h.innerHTML = svg(iconName);
  h.append(node('span', null, text));
  return h;
}

/** What reaching a level gives: PRO+, and "+5% XP" with a gift, or a check once it counts (Android's LevelRewardBadge). */
function rewardBadge(earned) {
  const right = node('span', 'fc-reward');
  const badge = node('span', 'fc-reward-badge' + (earned ? ' earned' : ''));
  badge.innerHTML = earned ? CHECK_ICON : GIFT_ICON;
  badge.append(node('span', null, `+${BONUS_PERCENT}% XP`));
  right.append(node('span', 'tier-badge tier-pro_plus', 'PRO+'), badge);
  return right;
}

function renderCategories() {
  const { level } = renderStats();
  const box = $('[data-fc-categories]');
  box.replaceChildren();
  const plus = hasProPlus();
  const scores = loadExams();
  for (const b of BOXES) {
    // A level box (Windows FlashCardsPage): lock or unlock icon and "Level 0 - 4", then one row per category.
    const open = level >= b.first;
    const sec = node('section', 'win-card fc-box' + (open ? '' : ' locked'));
    const title = cardTitle(open ? 'unlock' : 'lock', T('Level {from} - {to}', { from: b.first, to: b.last }));
    const reward = BONUS_LEVELS.find((l) => l >= b.first && l <= b.last);
    if (reward) title.append(rewardBadge(plus && level >= reward));
    sec.append(title);
    if (!open) sec.append(node('p', 'muted fc-unlocks', T('Reach level {n} to unlock', { n: b.first })));
    for (const c of b.cats) {
      const row = node('div', 'fc-row');
      row.append(node('span', 'fc-cat-name', T(c.label)));
      const right = node('span', 'fc-row-right');
      if (c.pro) right.append(node('span', 'tier-badge tier-pro_plus', 'PRO+'));
      const start = node('button', 'btn fc-start', T('Start Flashcard'));
      start.type = 'button';
      start.disabled = !open;
      // A PRO+ game the level has unlocked leads to the PRO page, as in the apps.
      const locked = c.pro && !plus;
      if (locked) start.textContent = T('Get PRO+');
      start.addEventListener('click', () => (locked ? toPro() : startGame(c.key, T(c.label))));
      right.append(start);
      row.append(right);
      sec.append(row);
    }
    box.append(sec);

    // The exam below the box it unlocks with (Android exam_box.xml).
    const exam = EXAMS.find((e) => e.unlock === b.first);
    if (!exam) continue;
    const reached = level >= exam.unlock;
    const card = node('section', 'win-card fc-exam' + (reached ? '' : ' locked'));
    const head = node('div', 'fc-exam-head');
    head.innerHTML = svg('trophy', 'icon fc-exam-icon');
    const titles = node('div', 'fc-exam-titles');
    titles.append(node('strong', 'fc-exam-title', T('Exam Test')), node('span', 'muted', T('Everything from level {from} to {to}, mixed together', { from: 0, to: examTopLevel(exam) })));
    head.append(titles, node('span', 'tier-badge tier-pro_plus', 'PRO+'));
    const startRow = node('button', 'fc-exam-start', !reached ? T('Reach level {n} to unlock', { n: exam.unlock }) : !plus ? T('Get PRO+ to take this exam') : T('Start exam'));
    startRow.type = 'button';
    startRow.disabled = !reached;
    startRow.insertAdjacentHTML('beforeend', svg('chevron', 'icon fc-exam-chevron'));
    startRow.addEventListener('click', () => (plus ? startGame(exam.key, T('Exam Test')) : toPro()));
    const best = scores[exam.key] ?? -1;
    const score = node('p', 'muted small fc-exam-score',
      best < 0 ? T('Not attempted yet') : best >= EXAM_PASS_PERCENT ? T('Passed · best score {n}%', { n: best }) : T('Best score: {n}%', { n: best }));
    card.append(head, startRow, score);
    box.append(card);
  }
}

const toPro = () => { location.href = `${BASE}pro/`; };

// ---------- Game (LearningGamesPage) ----------

let timer = null;
function startGame(key, label) {
  let p = refill(loadProgress());
  if (maxLives() !== Infinity && p.lives <= 0) {
    alert(T('You are out of lives. Lives refill by 5 every 10 minutes.'));
    return;
  }
  const difficulty = $('[data-fc-difficulty]').value;
  const questions = buildQuestions(key, difficulty);
  if (!questions.length) return;
  const limit = { easy: 20000, medium: 12000, hard: 7500 }[difficulty];
  const mult = { medium: 1.3, hard: 1.5 }[difficulty] || 1;
  const bonusPercent = xpBonus(); // one unlocked by this game counts from the next one
  const livesLost = difficulty === 'hard' ? 2 : 1;
  const results = [];
  let index = 0;
  let next = null; // the timeout that moves on from an answered question
  const game = $('[data-fc-game]');
  $('[data-fc-home]').hidden = true;
  game.hidden = false;

  function spend(n) {
    if (maxLives() === Infinity) return;
    p = refill(loadProgress());
    if (p.lives >= maxLives()) p.lastRefill = Date.now();
    p.lives = Math.max(0, p.lives - n);
    saveProgress(p);
  }
  // As LearningGamesActivity.leaveGameAndLoseLives: it costs 5 lives, and what was answered right still counts. The
  // question's clock runs on while the browser asks.
  function leave() {
    if (index < questions.length) {
      if (!confirm(T('Are you sure you want to leave? You will lose 5 lives.'))) return;
      clearInterval(timer);
      clearTimeout(next);
      spend(5);
      if (results.length) {
        finish();
        return;
      }
    }
    game.hidden = true;
    $('[data-fc-home]').hidden = false;
    renderCategories();
  }

  function show() {
    const q = questions[index];
    game.innerHTML = `<section class="card fc-question">
      <div class="fc-q-head"><button class="btn" type="button" data-leave>‹ ${label.replace(/[<>&]/g, '')}</button><span class="muted" data-counter></span></div>
      <div class="progress fc-time"><span data-time></span></div>
      <h2 class="fc-q-text"></h2>
      <div class="fc-options"></div>
      <div class="fc-feedback" data-feedback hidden></div>
    </section>`;
    $('[data-leave]', game).addEventListener('click', leave);
    $('[data-counter]', game).textContent = `${index + 1}/${questions.length}`;
    $('.fc-q-text', game).textContent = q.text;
    const opts = $('.fc-options', game);
    for (const o of q.options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn fc-option';
      b.textContent = o;
      b.addEventListener('click', () => answer(o));
      opts.append(b);
    }
    const started = Date.now();
    const bar = $('[data-time]', game);
    clearInterval(timer);
    timer = setInterval(() => {
      const left = 1 - (Date.now() - started) / limit;
      bar.style.width = `${Math.max(0, left) * 100}%`;
      if (left <= 0) answer(null);
    }, 100);
  }

  function answer(choice) {
    clearInterval(timer);
    const q = questions[index];
    const correct = choice === q.answer;
    const gained = correct ? Math.round(q.xp * mult) : 0;
    if (!correct) spend(livesLost);
    results.push({ q, choice, correct, gained });
    // The study coach (PRO) hears of every answer in its skills, a timeout as a miss (StudyStore.record).
    if (hasAnyPro() && SKILLS.has(q.key) && q.subject) recordCard(q.key, q.subject, correct);
    for (const b of game.querySelectorAll('.fc-option')) {
      b.disabled = true;
      if (b.textContent === q.answer) b.classList.add('right');
      else if (b.textContent === choice) b.classList.add('wrong');
    }
    const fb = $('[data-feedback]', game);
    fb.hidden = false;
    fb.className = 'fc-feedback ' + (correct ? 'ok' : 'bad');
    fb.innerHTML = '<strong></strong> <span></span>';
    fb.firstChild.textContent = correct ? T('Correct') : choice == null ? T("Time's up") : T('Wrong');
    fb.lastChild.textContent = correct ? `+${withBonus(gained, bonusPercent)} XP` : livesLost === 1 ? T('−1 life') : T('−{n} lives', { n: livesLost });
    next = setTimeout(() => {
      index++;
      const out = maxLives() !== Infinity && refill(loadProgress()).lives <= 0;
      if (index < questions.length && !out) show();
      else finish();
    }, 1100);
  }

  function finish() {
    clearInterval(timer);
    const completed = results.length === questions.length;
    const allRight = completed && results.every((r) => r.correct);
    const baseXp = results.reduce((s, r) => s + r.gained, 0);
    const bonus = (completed ? 25 : 0) + (allRight ? 25 : 0);
    const isExam = EXAMS.some((e) => e.key === key);
    const examXp = completed && isExam ? Math.round(EXAM_XP * mult) : 0;
    if (completed && isExam) recordExam(key, results.filter((r) => r.correct).length, questions.length);
    const plainXp = baseXp + bonus + examXp;
    const xp = withBonus(plainXp, bonusPercent);
    p = loadProgress();
    const levelBefore = levelForXp(p.xp);
    p.xp += xp;
    const level = levelForXp(p.xp);
    // Only a game played to the end counts as one, here and for the achievements, as on Android.
    if (completed) p.games += 1;
    p.lastQuizXp = xp;
    saveProgress(p);
    // As LearningGamesActivity: a game with any answers counts as played, for Learn's next game.
    if (results.length) recordPlayed(key);
    // As LearningGamesPage.FinishWithResults: the day counts for the streak, and the game for the achievements.
    recordPlay();
    if (completed) recordActivity('gamePlayed');
    if (allRight) recordActivity('perfectGame');
    document.dispatchEvent(new CustomEvent('atomic:game-over'));
    const esc = (v) => String(v).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
    game.innerHTML = `<section class="card fc-result">
      ${level > levelBefore ? `<p class="fc-level-up" role="status"><strong>${esc(T('Level Up!'))}</strong> ${esc(T("Congratulations, you've reached level {n}!", { n: level }))}</p>` : ''}
      <h2>${esc(T('Total XP'))}: ${xp}</h2>
      <p class="fc-breakdown">${esc(T('Correct answers'))}: ${results.filter((r) => r.correct).length}/${results.length}<br>${esc(T('Base XP'))}: ${baseXp}<br>
      ${esc(T('Bonus for completion'))}: ${completed ? 25 : 0}<br>${esc(T('Bonus for all correct'))}: ${allRight ? 25 : 0}${examXp ? `<br>${esc(T('Exam completed: +{n} XP', { n: examXp }))}` : ''}${bonusPercent ? `<br>${esc(T('+{n}% bonus XP', { n: bonusPercent }))}: ${xp - plainXp}` : ''}</p>
      <ul class="fc-results" role="list"></ul>
      <button class="btn btn-accent" type="button" data-close>${esc(T('Close'))}</button></section>`;
    const list = $('.fc-results', game);
    for (const r of results) {
      const li = document.createElement('li');
      li.className = r.correct ? 'ok' : 'bad';
      const t = document.createElement('strong');
      t.textContent = r.q.text;
      const a = document.createElement('span');
      a.textContent = `${T('Your answer')}: ${r.choice ?? '—'} · ${T('Correct answer')}: ${r.q.answer}`;
      li.append(t, a);
      list.append(li);
    }
    $('[data-close]', game).addEventListener('click', () => {
      game.hidden = true;
      $('[data-fc-home]').hidden = false;
      renderCategories();
    });
    index = questions.length;
  }
  show();
}

// ---------- Start ----------

async function loadData() {
  const rows = await (await fetch(`${DATA}tool-data/flashcards.json`)).json();
  DATA_ROWS = rows.map((r) => {
    const o = { ...r, name: trName(r.name) };
    for (const k of TEXT_FIELDS) if (o[k] != null) o[k] = trValue(o[k], r.slug);
    return o;
  });
  if (hasProPlus() && !PRO_DATA) {
    try {
      PRO_DATA = await (await fetch(`${DATA}pro/flashcards.json`)).json();
    } catch {}
  }
}

let ready = Promise.resolve();
if (rootEl) {
  const slot = $('[data-fc-overview-slot]');
  if (slot) slot.replaceWith(overviewCard());
  const diff = $('[data-fc-difficulty]');
  try {
    diff.value = localStorage.getItem('atomic.difficulty') || 'easy';
  } catch {}
  diff.addEventListener('change', () => {
    try {
      localStorage.setItem('atomic.difficulty', diff.value);
    } catch {}
  });
  ready = loadData().then(renderCategories);
  onAccount(async () => {
    await loadData();
    if (!$('[data-fc-home]').hidden) renderCategories();
  });
  document.addEventListener('atomic:progress-synced', () => {
    if (!$('[data-fc-home]').hidden) renderStats();
  });
  setInterval(() => {
    if (!$('[data-fc-home]').hidden) renderStats();
  }, 1000);
}
