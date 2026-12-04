// Flashcards, as the Windows app's FlashCardsPage + LearningGamesPage: level boxes of learning games unlocked by
// level, PRO+ games, exams, lives and XP. Ports of Atomic.Core FlashcardCatalog, XpTable and LivesMath; the
// question generators follow Atomic.Core/Quiz, working from the element data.
//
// PRO: PRO+ games and unlimited lives need PRO+ (Web PRO+ or PRO+ Ultimate); Web PRO gets 60 lives, free 30.
// Exams are PRO+ games too, as in the catalog. Progress (XP, games) is kept on this device and merged with the
// account's xp by account.js for PRO users, as the apps sync progress.
import { hasAnyPro, hasProPlus, onAccount, loadProgress, saveProgress } from './state.js';
import { xpForLevel, levelForXp } from './sync.js';

const $ = (s, el = document) => el.querySelector(s);
const base = document.body.dataset.base || '/';
const rootEl = $('[data-flashcards]');

// ---------- Catalog (FlashcardCatalog.cs) ----------

const BOXES = [
  [0, 4, [['element_symbols', 'Element Symbols'], ['element_names', 'Element Names'], ['element_classifications', 'Element Groups'], ['odd_one_out_series', 'Odd One Out'], ['discovered_by', 'Discovered By', 1], ['discovery_year', 'Discovery Year', 1]]],
  [5, 9, [['appearance', 'Appearance'], ['atomic_number', 'Atomic Number'], ['periodic_period', 'Periods'], ['electrical_type', 'Electrical Type', 1], ['radioactive', 'Radioactive', 1], ['periodic_group', 'Groups', 1]]],
  [10, 14, [['atomic_mass', 'Atomic Mass'], ['density', 'Density'], ['compare_pair', 'Head To Head'], ['electronegativity', 'Electronegativity', 1], ['block', 'Block', 1], ['valence_electrons', 'Valence Electrons', 1]]],
  [15, 19, [['magnetic_type', 'Magnetic Type'], ['phase_stp', 'Phase (STP)'], ['crystal_structure', 'Crystal Structure', 1], ['superconducting_point', 'Superconducting Point', 1]]],
  [20, 24, [['neutron_cross_sectional', 'Neutron Cross Sectional'], ['specific_heat_capacity', 'Specific Heat Capacity'], ['molar_mass', 'Molar Mass'], ['mohs_hardness', 'Mohs Hardness', 1], ['vickers_hardness', 'Vickers Hardness', 1], ['brinell_hardness', 'Brinell Hardness', 1]]],
  [25, 29, [['element_boiling_celsius', 'Boiling Point (°C)'], ['element_boiling_fahrenheit', 'Boiling Point (°F)'], ['element_boiling_kelvin', 'Boiling Point (K)'], ['isotope_neutrons', 'Neutron Count'], ['element_melting_celsius', 'Melting Point (°C)', 1], ['element_melting_fahrenheit', 'Melting Point (°F)', 1], ['element_melting_kelvin', 'Melting Point (K)', 1]]],
  [30, 34, [['earth_crust', "In earth's crust"], ['earth_soils', "In earth's soil", 1]]],
  [35, 39, [['nfpa_health', 'Health Hazard'], ['nfpa_flammability', 'Flammability'], ['nfpa_instability', 'Instability', 1], ['nfpa_diamond', 'Hazard Diamond', 1]]],
  [40, 44, [['superlative_highest', 'Which Is Highest?'], ['superlative_lowest', 'Which Is Lowest?', 1], ['superlative_advanced', 'Advanced Extremes', 1]]],
  [45, 49, [['isotope_stability', 'Stable Isotopes'], ['isotope_half_life', 'Half-Life', 1], ['isotope_decay', 'Decay Modes', 1]]],
].map(([first, last, cats]) => ({ first, last, cats: cats.map(([key, label, pro]) => ({ key, label, pro: Boolean(pro) })) }));
const EXAMS = [5, 15, 25, 35, 45].map((lvl) => ({ key: `exam_${lvl}`, unlock: lvl, label: `Exam · Level ${lvl}` }));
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

let DATA = null; // [{ name, symbol, number, ... }]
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
  const pool = DATA.filter((e) => present(field(e, f)));
  if (pool.length < 4) return null;
  const e = pick(pool);
  const answer = String(field(e, f));
  const wrong = shuffle([...new Set(pool.map((x) => String(field(x, f))).filter((v) => v !== answer))]).slice(0, (opts.options || 4) - 1);
  return { text: prompt.replace('%s', opts.subject ? opts.subject(e) : e.name), answer, options: shuffle([answer, ...wrong]) };
}

function superlative(fields, descending, optionCount = 4) {
  const f = pick(fields);
  const pool = DATA.filter((e) => Number.isFinite(numOf(field(e, f.key))));
  const chosen = [];
  for (const e of shuffle(pool)) {
    if (chosen.every((c) => numOf(field(c, f.key)) !== numOf(field(e, f.key)))) chosen.push(e);
    if (chosen.length === optionCount) break;
  }
  if (chosen.length < optionCount) return null;
  const high = descending ?? Math.random() < 0.5;
  const best = chosen.reduce((a, b) => ((numOf(field(b, f.key)) > numOf(field(a, f.key))) === high ? b : a));
  return { text: high ? f.high : f.low, answer: best.name, options: chosen.map((c) => c.name) };
}
const BASIC = [
  ['atomic_mass', 'highest atomic mass', 'lowest atomic mass'], ['density', 'highest density', 'lowest density'],
  ['melting_k', 'highest melting point', 'lowest melting point'], ['boiling_k', 'highest boiling point', 'lowest boiling point'],
  ['electronegativity', 'highest electronegativity', 'lowest electronegativity'], ['fusion_heat', 'highest heat of fusion', 'lowest heat of fusion'],
  ['vaporization_heat', 'highest heat of vaporization', 'lowest heat of vaporization'], ['thermal_conductivity', 'highest thermal conductivity', 'lowest thermal conductivity'],
  ['molar_volume', 'largest molar volume', 'smallest molar volume'], ['atomic_radius', 'largest atomic radius', 'smallest atomic radius'],
].map(([key, h, l]) => ({ key, high: `Which of these has the ${h}?`, low: `Which of these has the ${l}?` }));
const ADVANCED = [
  ['mohs_hardness', 'Mohs hardness'], ['vickers_hardness', 'Vickers hardness'], ['brinell_hardness', 'Brinell hardness'],
  ['young_modulus', "Young's modulus"], ['bulk_modulus', 'bulk modulus'], ['shear_modulus', 'shear modulus'],
].map(([key, n]) => ({ key, high: `Which of these has the highest ${n}?`, low: `Which of these has the lowest ${n}?` }));

function classification() {
  const e = pick(DATA);
  const groups = [...new Set(DATA.map((x) => x.group))];
  return { text: `Which group does ${e.name} belong to?`, answer: e.group, options: shuffle([e.group, ...shuffle(groups.filter((g) => g !== e.group)).slice(0, 3)]) };
}
function oddOneOut() {
  const groups = [...new Set(DATA.map((x) => x.group))].filter((g) => DATA.filter((x) => x.group === g).length >= 3);
  const g = pick(groups);
  const same = shuffle(DATA.filter((x) => x.group === g)).slice(0, 3);
  const odd = pick(DATA.filter((x) => x.group !== g));
  return { text: 'Which of these is the odd one out?', answer: odd.name, options: shuffle([...same, odd].map((x) => x.name)) };
}
function position(aspect) {
  const pool = DATA.filter((e) => (aspect === 'period' ? e.period : e.groupNo) && (aspect !== 'valence' || e.valence));
  const e = pick(pool);
  const answer = String(aspect === 'period' ? e.period : aspect === 'group' ? e.groupNo : e.valence);
  const range = aspect === 'period' ? [1, 7] : aspect === 'group' ? [1, 18] : [1, 8];
  const all = [];
  for (let i = range[0]; i <= range[1]; i++) if (String(i) !== answer) all.push(String(i));
  const text = { period: `Which period is ${e.name} in?`, group: `Which group number is ${e.name} in?`, valence: `How many valence electrons does ${e.name} have?` }[aspect];
  return { text, answer, options: shuffle([answer, ...shuffle(all).slice(0, 3)]) };
}
const COMPOUNDS = [['H2O', { H: 2, O: 1 }], ['CO2', { C: 1, O: 2 }], ['NaCl', { Na: 1, Cl: 1 }], ['CH4', { C: 1, H: 4 }], ['NH3', { N: 1, H: 3 }], ['H2SO4', { H: 2, S: 1, O: 4 }], ['CaCO3', { Ca: 1, C: 1, O: 3 }], ['C6H12O6', { C: 6, H: 12, O: 6 }], ['KCl', { K: 1, Cl: 1 }], ['HCl', { H: 1, Cl: 1 }], ['NaOH', { Na: 1, O: 1, H: 1 }], ['Fe2O3', { Fe: 2, O: 3 }], ['MgO', { Mg: 1, O: 1 }], ['C2H5OH', { C: 2, H: 6, O: 1 }], ['HNO3', { H: 1, N: 1, O: 3 }], ['O2', { O: 2 }], ['N2', { N: 2 }], ['H2O2', { H: 2, O: 2 }], ['SO2', { S: 1, O: 2 }], ['CO', { C: 1, O: 1 }], ['NO2', { N: 1, O: 2 }], ['CaCl2', { Ca: 1, Cl: 2 }], ['MgCl2', { Mg: 1, Cl: 2 }], ['KNO3', { K: 1, N: 1, O: 3 }], ['NaHCO3', { Na: 1, H: 1, C: 1, O: 3 }], ['Al2O3', { Al: 2, O: 3 }], ['CuSO4', { Cu: 1, S: 1, O: 4 }], ['AgNO3', { Ag: 1, N: 1, O: 3 }], ['C3H8', { C: 3, H: 8 }], ['CH3COOH', { C: 2, H: 4, O: 2 }], ['Ca(OH)2', { Ca: 1, O: 2, H: 2 }], ['H3PO4', { H: 3, P: 1, O: 4 }], ['C12H22O11', { C: 12, H: 22, O: 11 }], ['NaF', { Na: 1, F: 1 }], ['ZnO', { Zn: 1, O: 1 }]];
function molar() {
  const [f, counts] = pick(COMPOUNDS);
  const bySym = Object.fromEntries(DATA.map((e) => [e.symbol, numOf(e.atomic_mass)]));
  const m = Object.entries(counts).reduce((s, [k, n]) => s + n * bySym[k], 0);
  const fmt = (v) => `${v.toFixed(2)} g/mol`;
  const wrong = new Set();
  while (wrong.size < 3) wrong.add(fmt(m * (0.6 + Math.random() * 0.9)));
  wrong.delete(fmt(m));
  return { text: `What is the molar mass of ${f}?`, answer: fmt(m), options: shuffle([fmt(m), ...[...wrong].slice(0, 3)]) };
}
const isotopes = () => DATA.flatMap((e) => (e.isotopes || []).map((i) => ({ ...i, el: e })));
function isoNeutrons() {
  const i = pick(isotopes().filter((x) => x.n != null));
  const answer = String(i.n);
  const wrong = new Set();
  while (wrong.size < 3) {
    const w = String(Math.max(0, Number(i.n) + Math.round((Math.random() - 0.5) * 12)));
    if (w !== answer) wrong.add(w);
  }
  return { text: `How many neutrons does ${i.name} have?`, answer, options: shuffle([answer, ...wrong]) };
}
const isStable = (i) => /stable/i.test(String(i.decay || ''));
function isoStability() {
  const all = isotopes();
  const s = pick(all.filter(isStable));
  const others = shuffle(all.filter((x) => !isStable(x))).slice(0, 3);
  return { text: 'Which of these isotopes is stable?', answer: s.name, options: shuffle([s, ...others].map((x) => x.name)) };
}
function isoField(key, prompt) {
  const pool = isotopes().filter((x) => present(x[key]) && !isStable(x));
  const i = pick(pool);
  const answer = String(i[key]);
  const wrong = shuffle([...new Set(pool.map((x) => String(x[key])).filter((v) => v !== answer))]).slice(0, 3);
  return { text: prompt.replace('%s', i.name), answer, options: shuffle([answer, ...wrong]) };
}

const LOOKUPS = {
  element_symbols: ['What is the symbol for %s?', 'symbol'], element_names: ['What is the name for %s?', 'name', (e) => e.symbol],
  discovered_by: ['Who discovered %s?', 'discovered_by'], discovery_year: ['In what year was %s discovered?', 'year'],
  appearance: ['What is the appearance of %s?', 'appearance'], atomic_number: ['What is the atomic number of %s?', 'number'],
  electrical_type: ['What is the electrical type of %s?', 'electrical_type'], radioactive: ['Is %s radioactive?', 'radioactive'],
  atomic_mass: ['What is the atomic mass of %s?', 'atomic_mass'], density: ['What is the density of %s?', 'density'],
  electronegativity: ['What is the electronegativity of %s?', 'electronegativity'], block: ['What block does %s belong to?', 'block'],
  magnetic_type: ['What is the magnetic type of %s?', 'magnetic_type'], phase_stp: ['What is the phase of %s at STP?', 'phase'],
  crystal_structure: ['What is the crystal structure of %s?', 'crystal_structure'], superconducting_point: ['What is the superconducting point of %s?', 'superconducting_point'],
  neutron_cross_sectional: ['What is the neutron cross sectional of %s?', 'neutron_cross_section'], specific_heat_capacity: ['What is the specific heat capacity of %s?', 'specific_heat_capacity'],
  mohs_hardness: ['What is the mohs hardness of %s?', 'mohs_hardness'], vickers_hardness: ['What is the vickers hardness of %s?', 'vickers_hardness'], brinell_hardness: ['What is the brinell hardness of %s?', 'brinell_hardness'],
  element_boiling_kelvin: ['What is the boiling point (Kelvin) of %s?', 'boiling_kelvin'], element_boiling_celsius: ['What is the boiling point (°C) of %s?', 'boiling_celsius'], element_boiling_fahrenheit: ['What is the boiling point (°F) of %s?', 'boiling_fahrenheit'],
  element_melting_kelvin: ['What is the melting point (Kelvin) of %s?', 'melting_kelvin'], element_melting_celsius: ['What is the melting point (°C) of %s?', 'melting_celsius'], element_melting_fahrenheit: ['What is the melting point (°F) of %s?', 'melting_fahrenheit'],
  earth_crust: ["What is the abundance of %s in the earth's crust? mg/kg (ppm)", 'earth_crust'], earth_soils: ["What is the abundance of %s in the earth's soils? mg/kg (ppm)", 'earth_soils'],
  nfpa_health: ['What is the NFPA 704 health hazard of %s?', 'health'], nfpa_flammability: ['What is the NFPA 704 flammability of %s?', 'flammability'], nfpa_instability: ['What is the NFPA 704 instability of %s?', 'instability'],
  nfpa_diamond: ['What is the NFPA 704 hazard diamond of %s? (health / flammability / instability)', 'nfpa_diamond'],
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
    case 'isotope_half_life': return isoField('halfLife', 'What is the half-life of %s?');
    case 'isotope_decay': return isoField('decay', 'How does %s decay?');
    default: {
      const l = LOOKUPS[key];
      return l ? lookup(l[0], l[1], { subject: l[2] }) : null;
    }
  }
}

export function buildQuestions(key, difficulty) {
  const exam = EXAMS.find((x) => x.key === key);
  const count = exam ? examQuestionCount(exam, difficulty) : { easy: 8, medium: 16, hard: 24 }[difficulty] || 8;
  const cats = exam ? examCategories(exam).filter((c) => !c.pro || hasProPlus()).map((c) => c.key) : [key];
  const out = [];
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const k = pick(cats);
    const q = question(k);
    // A small pool may run out of new questions; then repeats are allowed.
    const repeat = q && out.some((o) => o.text === q.text && o.answer === q.answer);
    if (q && q.options.length >= 2 && (!repeat || tries > count * 10)) out.push({ ...q, xp: exam ? EXAM_XP : XP[k] || 20 });
  }
  return out;
}

/** For tests: use this data instead of fetching it. */
export function setData(data, proData) {
  DATA = data;
  PRO_DATA = proData;
}
export const CATALOG = { BOXES, EXAMS };

// ---------- Home ----------

function renderStats() {
  const before = loadProgress();
  const p = refill(before);
  if (p.lives !== before.lives || p.lastRefill !== before.lastRefill) saveProgress(p);
  const level = levelForXp(p.xp);
  const start = xpForLevel(level);
  const next = xpForLevel(level + 1);
  $('[data-fc-level]').textContent = level;
  $('[data-fc-xp]').textContent = p.xp;
  $('[data-fc-games]').textContent = p.games;
  $('[data-fc-level-text]').textContent = `${p.xp - start}/${next - start}`;
  $('[data-fc-level-progress]').style.width = `${Math.min(100, ((p.xp - start) / (next - start)) * 100)}%`;
  const max = maxLives();
  $('[data-fc-lives]').textContent = max === Infinity ? '∞' : p.lives;
  $('[data-fc-lives-bar]').style.width = max === Infinity ? '100%' : `${(p.lives / max) * 100}%`;
  const at = nextRefillAt(p);
  $('[data-fc-refill]').textContent = max === Infinity ? 'Unlimited' : !at ? 'Full!' : `Next +5 in ${new Date(Math.max(0, at - Date.now())).toISOString().slice(14, 19)}`;
  $('[data-fc-proplus]').hidden = hasProPlus();
  return { p, level };
}

function renderCategories() {
  const { level } = renderStats();
  const box = $('[data-fc-categories]');
  box.replaceChildren();
  const plus = hasProPlus();
  for (const b of BOXES) {
    const sec = document.createElement('section');
    sec.className = 'fc-box' + (level >= b.first ? '' : ' locked');
    const h = document.createElement('h2');
    h.className = 'tool-title';
    h.textContent = `Level ${b.first}-${b.last}`;
    if (level < b.first) h.append(Object.assign(document.createElement('span'), { className: 'muted small', textContent: ` · unlocks at level ${b.first}` }));
    sec.append(h);
    const grid = document.createElement('div');
    grid.className = 'fc-cat-grid';
    for (const c of b.cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fc-cat';
      btn.disabled = level < b.first || (c.pro && !plus);
      btn.innerHTML = '<span class="fc-cat-name"></span>' + (c.pro ? '<span class="tier-badge tier-pro_plus">PRO+</span>' : '') + '<span class="fc-start">Start Flashcard</span>';
      btn.querySelector('.fc-cat-name').textContent = c.label;
      btn.addEventListener('click', () => startGame(c.key, c.label));
      grid.append(btn);
    }
    sec.append(grid);
    const exam = EXAMS.find((e) => e.unlock === b.first);
    if (exam) {
      const eb = document.createElement('button');
      eb.type = 'button';
      eb.className = 'btn fc-exam';
      eb.disabled = level < exam.unlock || !plus;
      eb.innerHTML = '<span></span> <span class="tier-badge tier-pro_plus">PRO+</span>';
      eb.firstChild.textContent = exam.label;
      eb.addEventListener('click', () => startGame(exam.key, exam.label));
      sec.append(eb);
    }
    box.append(sec);
  }
}

// ---------- Game (LearningGamesPage) ----------

let timer = null;
function startGame(key, label) {
  let p = refill(loadProgress());
  if (maxLives() !== Infinity && p.lives <= 0) {
    alert('You are out of lives. Lives refill by 5 every 10 minutes.');
    return;
  }
  const difficulty = $('[data-fc-difficulty]').value;
  const questions = buildQuestions(key, difficulty);
  if (!questions.length) return;
  const limit = { easy: 20000, medium: 12000, hard: 7500 }[difficulty];
  const mult = { medium: 1.3, hard: 1.5 }[difficulty] || 1;
  const livesLost = difficulty === 'hard' ? 2 : 1;
  const results = [];
  let index = 0;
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
  function leave() {
    clearInterval(timer);
    if (index < questions.length && confirm('Are you sure you want to leave? You will lose 5 lives.')) {
      spend(5);
    } else if (index < questions.length) {
      return;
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
    for (const b of game.querySelectorAll('.fc-option')) {
      b.disabled = true;
      if (b.textContent === q.answer) b.classList.add('right');
      else if (b.textContent === choice) b.classList.add('wrong');
    }
    const fb = $('[data-feedback]', game);
    fb.hidden = false;
    fb.className = 'fc-feedback ' + (correct ? 'ok' : 'bad');
    fb.innerHTML = `<strong>${correct ? 'Correct' : choice == null ? "Time's up" : 'Wrong'}</strong> <span>${correct ? `+${gained} XP` : `−${livesLost} ${livesLost === 1 ? 'life' : 'lives'}`}</span>`;
    setTimeout(() => {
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
    const xp = baseXp + bonus;
    p = loadProgress();
    p.xp += xp;
    p.games += 1;
    p.lastQuizXp = xp;
    saveProgress(p);
    game.innerHTML = `<section class="card fc-result">
      <h2>Total XP: ${xp}</h2>
      <p class="fc-breakdown">Correct answers: ${results.filter((r) => r.correct).length}/${results.length}<br>Base XP: ${baseXp}<br>
      Bonus for completion: ${completed ? 25 : 0}<br>Bonus for all correct: ${allRight ? 25 : 0}</p>
      <ul class="fc-results" role="list"></ul>
      <button class="btn btn-accent" type="button" data-close>Close</button></section>`;
    const list = $('.fc-results', game);
    for (const r of results) {
      const li = document.createElement('li');
      li.className = r.correct ? 'ok' : 'bad';
      const t = document.createElement('strong');
      t.textContent = r.q.text;
      const a = document.createElement('span');
      a.textContent = `Your answer: ${r.choice ?? '—'} · Correct answer: ${r.q.answer}`;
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
  DATA = await (await fetch(`${base}assets/tool-data/flashcards.json`)).json();
  if (hasProPlus() && !PRO_DATA) {
    try {
      PRO_DATA = await (await fetch(`${base}assets/pro/flashcards.json`)).json();
    } catch {}
  }
}

if (rootEl) {
  const diff = $('[data-fc-difficulty]');
  try {
    diff.value = localStorage.getItem('atomic.difficulty') || 'easy';
  } catch {}
  diff.addEventListener('change', () => {
    try {
      localStorage.setItem('atomic.difficulty', diff.value);
    } catch {}
  });
  loadData().then(renderCategories);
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
