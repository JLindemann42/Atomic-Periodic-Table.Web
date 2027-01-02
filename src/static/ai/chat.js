// Ask Atomic, the conversation: the port of the Windows app's Atomic.Core/Ai/ChatOrchestrator.cs and the helpers it
// calls (ElementQuiz, QuizRun and the Learning Games' question generators, FollowUps, ElementOverview,
// ElementNarrative, ElementMoreInfo, ElementReactions, ElementSimilarity, AppFeatures, ScreenChips, InterestProfile,
// RateLimit), plus the RetrievalService that holds one index per language and the string provider.
import { javaFormat, jre, replaceAll, matchesOf, orderBy, desc, distinct, roundAway, ordinal, numberText, isHan } from './text.js';
import {
  KnowledgeStore, DatasetIndex, Explanations, LocalizedView, buildOverlay, DataFacts, ReactivityScale, ChemistryMath,
  UnitConverter, SERIES_LABEL_KEY, FIELD_BY_ID, sentenceLabel, valenceElectrons, recValue, recQuantity, isMissing, mid,
} from './data.js';
import { DialogueState, Entitlements, CALCULATIONS, elementKeys, filterEquals, filterMatches } from './plan.js';
import { TextMatching, FuzzyMatch, EntityResolver, Bm25Index, HybridRetriever } from './retrieval.js';
import { OperatorExtractor, LanguageDetector, ClauseSplitter } from './nlu.js';
import { AiEngine } from './exec.js';
import { DEFAULT_POLICY, Assembly, cardAt, placeOf } from './cards.js';
import { guideMaths } from './guides.js';
import { everydayUnits } from './units.js';
import * as Lexicon from './lexicon.js';

// ---------- Strings ----------
/** IStringProvider over one language's table and English, both { key: text }; arrays are key.0, key.1… */
export class Strings {
  constructor(language, table, english) {
    this.language = language;
    this.table = table || {};
    this.english = english || {};
  }
  lookup(key) {
    const own = this.table[key];
    if (own != null && own !== '') return own;
    return this.english[key] ?? null;
  }
  has(key) {
    return this.lookup(key) != null;
  }
  get(key, ...args) {
    const t = this.lookup(key);
    if (t == null) return key;
    return args.length > 0 ? javaFormat(t, args, this.language) : t;
  }
  getOrNull(key) {
    return this.get(key);
  }
  array(key) {
    const out = [];
    for (let i = 0; ; i++) {
      const v = this.lookup(`${key}.${i}`);
      if (v == null) break;
      out.push(v);
    }
    return out;
  }
  plural(key, count, ...args) {
    const one = key + '.One';
    const code = this.language.split('-')[0].toLowerCase();
    const isOne = code === 'fr' || code === 'pt' || code === 'hi' ? count === 0 || count === 1 : code === 'zh' ? false : count === 1;
    return this.get(isOne && this.has(one) ? one : key + '.Other', ...(args.length ? args : [count]));
  }
}

// ---------- RetrievalService ----------
/**
 * The process-wide cache of the Windows RetrievalService. `data` is what the web build ships:
 *   elements  { key: row } English element rows (PRO fields only when the plan allows)
 *   aliases   [[language, { key: [name, symbol, number] }]] in the apps' language order
 *   tables    the reference tables
 *   trigrams  the language detector's model text, or null
 *   explanations / screenChips  TSV text
 *   overlay(language) → { rows: { key: row }, titles: tsv, explanations: tsv } | null, loaded on demand
 */
export class RetrievalService {
  constructor(data) {
    this.data = data;
    this.store = KnowledgeStore.build(data.elements);
    this.datasets = DatasetIndex.build(data.tables, (key) => { const e = this.store.element(key); return e ? e.key[0].toUpperCase() + e.key.slice(1) : null; });
    this.aliases = EntityResolver.buildAliases(data.aliases);
    this.indexes = new Map();
    this.resolvers = new Map();
    this.overlays = new Map();
    this.explanationsBy = new Map();
    this.detector = data.trigrams ? LanguageDetector.parse(data.trigrams) : null;
    this.screenChips = ScreenChips.parse(data.screenChips);
  }
  /** Registers a language's overlay once it is loaded (ensureLanguage in service.js). */
  addOverlay(language, overlay) {
    if (!overlay) return;
    this.overlays.set(language, { view: buildOverlay(language, overlay.rows, DatasetIndex.parseTitles(overlay.titles)), explanations: overlay.explanations });
    this.indexes.delete(language);
    this.explanationsBy.delete(language);
  }
  localized(language) {
    return this.overlays.get(language)?.view ?? this.overlays.get('en')?.view ?? null;
  }
  retriever(language) {
    const view = this.localized(language);
    let index = this.indexes.get(language);
    if (!index) {
      index = new Bm25Index(HybridRetriever.buildCorpus(this.store, this.datasets, view), language);
      this.indexes.set(language, index);
    }
    return new HybridRetriever(this.store, this.datasets, index, this.resolver(language), view);
  }
  explanations(language) {
    let e = this.explanationsBy.get(language);
    if (!e) {
      const own = this.overlays.get(language)?.explanations ?? null;
      e = Explanations.parse(this.data.explanations, own, this.data.explanationsEn, language, TextMatching.normalizeForLookup,
        (text) => TextMatching.splitQueryTokens(TextMatching.normalizeForLookup(text)), Lexicon.questionStopwords(language));
      this.explanationsBy.set(language, e);
    }
    return e;
  }
  resolver(language) {
    let r = this.resolvers.get(language);
    if (!r) this.resolvers.set(language, (r = new EntityResolver(this.aliases, language)));
    return r;
  }
  /** The language to answer in. A question that the active language lists is in that language, whatever its letters look like. */
  detectLanguage(message, active) {
    if (this.explanations(active).listsInOwnWords(message)) return active;
    const byNames = (m, a) => this.resolver(a).detectLanguage(m, a);
    return this.detector ? this.detector.detect(message, active, byNames) : byNames(message, active);
  }
}

// ---------- Small helpers ----------
const capitalise = (k) => (k ? k[0].toUpperCase() + k.slice(1) : k);
const mentionsList = (normalized, phrases) => phrases.some((p) => (p.includes(' ') || [...p].some((c) => c.charCodeAt(0) > 0x2000) ? normalized.includes(p) : TextMatching.containsWord(normalized, p)));
/** System.Random-like: next(n) in [0, n), next(a, b) in [a, b). */
export const random = (source = Math.random) => ({
  next(a, b) {
    if (b === undefined) return Math.floor(source() * a);
    return a + Math.floor(source() * (b - a));
  },
});
const shuffled = (xs, rnd) => {
  const items = [...xs];
  for (let i = items.length - 1; i > 0; i--) {
    const j = rnd.next(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};
const pick = (xs, rnd) => xs[rnd.next(xs.length)];
const show = (element, fieldId) => {
  const v = recValue(element, fieldId);
  return v.kind === 'text' ? v.raw : v.kind === 'num' ? v.quantity.display : null;
};

// ---------- InterestProfile, ScreenChips, AppFeatures, RateLimit ----------
export class InterestProfile {
  constructor() {
    this.elements = new Map();
  }
  track(key) {
    if (!key || !key.trim()) return;
    const k = key.trim().toLowerCase();
    this.elements.set(k, (this.elements.get(k) ?? 0) + 1);
  }
  get favourite() {
    if (!this.elements.size) return null;
    return orderBy([...this.elements], desc((e) => e[1]), [(e) => e[0], 1])[0][0];
  }
  load(counts) {
    this.elements.clear();
    for (const [k, n] of Object.entries(counts || {})) if (k && k.trim() && n > 0) this.elements.set(k.toLowerCase(), n);
  }
  toJSON() {
    return Object.fromEntries(this.elements);
  }
}
export const ScreenChips = {
  parse(text) {
    const chips = new Map();
    if (text == null) return { forScreen: () => [] };
    const rows = text.split('\n').map((l) => l.replace(/\r+$/, '')).filter((l) => l.trim() && !l.startsWith('#')).slice(1);
    for (const row of rows) {
      const c = row.split('\t');
      if (c.length < 3 || !c[2].trim()) continue;
      const k = `${c[0]}\u0000${c[1]}`;
      if (!chips.has(k)) chips.set(k, []);
      chips.get(k).push(c[2].trim());
    }
    return { forScreen: (screen, language) => chips.get(`${screen}\u0000${language}`) ?? [] };
  },
};
const FEATURE_ORDER = ['nuclide_table', 'emission_spectrum', 'flashcards', 'achievements', 'molar_mass', 'unit_converter', 'ideal_gas', 'reaction_balancer', 'capabilities'];
export const AppFeatures = {
  resolve(n) {
    if (!n || !n.trim()) return null;
    for (const f of FEATURE_ORDER) {
      const words = Lexicon.APP_FEATURE_WORDS.get(f);
      if (words && words.some((k) => TextMatching.containsWord(n, k))) return `ai_feature_${f}`;
    }
    return null;
  },
};
/** The daily allowance (RateLimit.cs): 16 free, 64 PRO, unlimited PRO+. */
export const RateLimit = {
  FREE_DAILY: 16,
  PRO_DAILY: 64,
  dailyLimit: (tier) => (tier === 'ProPlus' ? Infinity : tier === 'Pro' ? 64 : 16),
  canSend: (tier, used) => RateLimit.dailyLimit(tier) === Infinity || used < RateLimit.dailyLimit(tier),
  remaining: (tier, used) => (RateLimit.dailyLimit(tier) === Infinity ? Infinity : Math.max(0, RateLimit.dailyLimit(tier) - used)),
  badge(strings, tier, used) {
    if (RateLimit.dailyLimit(tier) === Infinity) return strings.has('ai_limit_unlimited') ? strings.get('ai_limit_unlimited') : '∞';
    return `${RateLimit.remaining(tier, used)}/${RateLimit.dailyLimit(tier)}`;
  },
  reached(strings, tier, resetAt) {
    let t = strings.get('ai_rate_limit_reached', RateLimit.dailyLimit(tier));
    if (resetAt) t += '\n' + strings.get('ai_rate_limit_resets', resetAt);
    return t;
  },
};

// ---------- Question generators (Atomic.Core/Quiz) used by chat quiz runs ----------
class GeneratorContext {
  constructor(store, names, strings, difficulty, rnd, scope = null) {
    Object.assign(this, { store, names, strings, difficulty, random: rnd, scope });
    this.rankable = new Map();
  }
  inScope = (e) => this.scope == null || this.scope.has(e.key);
  name(e) {
    const l = this.names?.name(e.key);
    return l && l.trim() ? l : capitalise(e.key);
  }
  string(key, ...args) {
    return this.strings.get(key, ...args);
  }
  seriesLabel(series) {
    return this.strings.get(SERIES_LABEL_KEY[series]);
  }
  rankableFor(fieldId) {
    if (!this.rankable.has(fieldId)) {
      this.rankable.set(fieldId, this.store.elements.filter(this.inScope).map((e) => ({ element: e, value: recQuantity(e, fieldId) })).filter((p) => p.value && p.value.high == null));
    }
    return this.rankable.get(fieldId);
  }
}
// `category` and `subjectKey` name the study card an answer reviews (../study.js); only the study skills have one.
const q = (question, correctAnswer, alternatives, baseXp, subjectKey = null, category = null) => ({ question, correctAnswer, alternatives, baseXp, subjectKey, category });
const BASIC_FIELDS = [
  ['atomic_mass', 'question_highest_atomic_mass', 'question_lowest_atomic_mass'], ['density', 'question_highest_density', 'question_lowest_density'],
  ['melting_point', 'question_highest_melting_point', 'question_lowest_melting_point'], ['boiling_point', 'question_highest_boiling_point', 'question_lowest_boiling_point'],
  ['electronegativity', 'question_highest_electronegativity', 'question_lowest_electronegativity'], ['fusion_heat', 'question_highest_fusion_heat', 'question_lowest_fusion_heat'],
  ['vaporization_heat', 'question_highest_vaporization_heat', 'question_lowest_vaporization_heat'],
  ['thermal_conductivity', 'question_highest_thermal_conductivity', 'question_lowest_thermal_conductivity'],
  ['molar_volume', 'question_largest_molar_volume', 'question_smallest_molar_volume'], ['atomic_radius', 'question_largest_atomic_radius', 'question_smallest_atomic_radius'],
];
function superlativeGenerator(key, xp, fields, descending, optionCount = 4) {
  return {
    key, xp,
    generate(ctx, count) {
      const out = [];
      const asked = new Set();
      const margin = { hard: 0.05, medium: 0.12 }[ctx.difficulty] ?? 0.25;
      let attempts = count * 12;
      while (out.length < count && attempts-- > 0) {
        const [fieldId, hi, lo] = pick(fields, ctx.random);
        const pool = ctx.rankableFor(fieldId);
        if (pool.length < optionCount) continue;
        const draw = shuffled(pool, ctx.random).slice(0, optionCount);
        const wantHighest = descending ?? ctx.random.next(2) === 0;
        const ordered = orderBy(draw, desc((p) => mid(p.value)));
        if (!wantHighest) ordered.reverse();
        const w = mid(ordered[0].value), r = mid(ordered[1].value);
        const scale = Math.max(Math.abs(w), Math.abs(r));
        if (scale === 0 || Math.abs(w - r) / scale < margin) continue;
        const options = draw.map((p) => ctx.name(p.element));
        if (new Set(options).size !== options.length) continue;
        const text = ctx.string(wantHighest ? hi : lo);
        const sig = text + '|' + [...options].sort(ordinal).join('|');
        if (asked.has(sig)) continue;
        asked.add(sig);
        out.push(q(text, ctx.name(ordered[0].element), shuffled(options, ctx.random), xp));
      }
      return out;
    },
  };
}
function classificationGenerator(key, xp) {
  return {
    key, xp,
    generate(ctx, count) {
      const byLabel = new Map();
      for (const e of ctx.store.elements) {
        if (e.series === 'Unknown') continue;
        const l = ctx.seriesLabel(e.series);
        if (!byLabel.has(l)) byLabel.set(l, []);
        byLabel.get(l).push(e);
      }
      if (byLabel.size < 2) return [];
      const labels = [...byLabel.keys()];
      const pool = [...byLabel.values()].flat().filter(ctx.inScope);
      if (!pool.length) return [];
      const out = [];
      const used = new Set();
      let attempts = count * 8;
      while (out.length < count && attempts-- > 0) {
        const e = pick(pool, ctx.random);
        if (used.has(e.key)) continue;
        used.add(e.key);
        const correct = ctx.seriesLabel(e.series);
        const wrongs = shuffled(labels.filter((l) => l !== correct), ctx.random).slice(0, 3);
        if (!wrongs.length) continue;
        out.push(q(ctx.string('question_element_group', ctx.name(e)), correct, shuffled([...wrongs, correct], ctx.random), xp, e.key, key));
      }
      return out;
    },
  };
}
function positionGenerator(key, xp, aspect) {
  const questionKey = { Period: 'question_period_of', Group: 'question_group_of', Valence: 'question_valence_electrons' }[aspect];
  const valueOf = (e) => (aspect === 'Period' ? e.period : aspect === 'Group' ? e.groupNumber : valenceElectrons(e.atomicNumber));
  return {
    key, xp,
    generate(ctx, count) {
      const all = ctx.store.elements.map((e) => ({ element: e, value: valueOf(e) })).filter((p) => p.value != null);
      const pool = all.filter((p) => ctx.inScope(p.element));
      const values = [...new Set(all.map((p) => p.value))].sort((a, b) => a - b);
      if (!pool.length || values.length < 2) return [];
      const out = [];
      const used = new Set();
      let attempts = count * 8;
      while (out.length < count && attempts-- > 0) {
        const { element, value } = pick(pool, ctx.random);
        if (used.has(element.key)) continue;
        used.add(element.key);
        const wrongs = shuffled(orderBy(values.filter((v) => v !== value), (v) => Math.abs(v - value)).slice(0, 6), ctx.random).slice(0, 3);
        if (!wrongs.length) continue;
        out.push(q(ctx.string(questionKey, ctx.name(element)), String(value), shuffled([...wrongs, value].map(String), ctx.random), xp, element.key, key));
      }
      return out;
    },
  };
}
const COMPOUND_FORMULAS = [
  'H2O', 'H2O2', 'HCl', 'HBr', 'HF', 'HNO3', 'HNO2', 'H2SO4', 'H2SO3', 'H3PO4', 'H2CO3', 'H2S', 'NaOH', 'KOH', 'LiOH', 'Ca(OH)2', 'Mg(OH)2', 'Ba(OH)2', 'NH3', 'Al(OH)3',
  'NaCl', 'KCl', 'LiCl', 'CaCl2', 'MgCl2', 'AlCl3', 'FeCl2', 'FeCl3', 'CuCl2', 'ZnCl2', 'NaF', 'CaF2', 'KI', 'NaBr', 'AgCl', 'NH4Cl',
  'CuSO4', 'ZnSO4', 'MgSO4', 'FeSO4', 'Na2SO4', 'K2SO4', 'CaSO4', 'BaSO4', 'Al2(SO4)3', 'Fe2(SO4)3', 'CaCO3', 'Na2CO3', 'K2CO3', 'MgCO3', 'NaHCO3', 'Li2CO3',
  'NaNO3', 'KNO3', 'AgNO3', 'Ca(NO3)2', 'Cu(NO3)2', 'NH4NO3', 'Ca3(PO4)2', 'Na3PO4', 'K3PO4', 'KMnO4', 'K2Cr2O7', 'K2CrO4', 'NaClO', 'NaClO3', 'KClO3', 'Na2S2O3',
  'CO', 'CO2', 'SO2', 'SO3', 'NO', 'NO2', 'N2O', 'Fe2O3', 'Fe3O4', 'Al2O3', 'CaO', 'MgO', 'ZnO', 'CuO', 'TiO2', 'SiO2', 'MnO2', 'PbO2', 'P4O10', 'Na2O',
  'CH4', 'C2H6', 'C3H8', 'C4H10', 'C2H4', 'C2H2', 'C6H6', 'C7H8', 'CH3OH', 'C2H5OH', 'C3H7OH', 'CH3COOH', 'C6H12O6', 'C12H22O11', 'CO(NH2)2', 'SiC', 'PH3', 'N2H4', 'SF6', 'CCl4', 'CHCl3',
];
function molarMassGenerator(key, xp) {
  return {
    key, xp,
    generate(ctx, count) {
      const masses = COMPOUND_FORMULAS.map((f) => ({ formula: f, result: ChemistryMath.parseFormula(f, (s) => recQuantity(ctx.store.bySymbol(s) ?? { values: new Map() }, 'atomic_mass')?.value ?? null) })).filter((p) => p.result).map((p) => ({ formula: p.formula, mass: p.result.molarMass }));
      if (masses.length < 4) return [];
      const fmt = (m) => ctx.string('molar_mass_value', (Math.round(m * 100) / 100).toFixed(2));
      const out = [];
      const used = new Set();
      let attempts = count * 8;
      while (out.length < count && attempts-- > 0) {
        const { formula, mass } = pick(masses, ctx.random);
        if (used.has(formula)) continue;
        used.add(formula);
        const correct = fmt(mass);
        const wrongs = shuffled(distinct(masses.filter((p) => p.formula !== formula && p.mass >= mass * 0.4 && p.mass <= mass * 2.5).map((p) => fmt(p.mass)).filter((t) => t !== correct)), ctx.random).slice(0, 3);
        if (wrongs.length < 3) continue;
        out.push(q(ctx.string('question_molar_mass', formula), correct, shuffled([...wrongs, correct], ctx.random), xp));
      }
      return out;
    },
  };
}
function isotopePool(ctx) {
  const all = [];
  for (const e of ctx.store.elements.filter(ctx.inScope)) {
    for (const iso of e.isotopes) {
      if (iso.protons == null || iso.neutrons == null || iso.nucleons == null) continue;
      if (iso.protons + iso.neutrons !== iso.nucleons || iso.protons !== e.atomicNumber) continue;
      all.push({ label: `${e.symbol}-${iso.nucleons}`, isotope: iso, elementKey: e.key });
    }
  }
  const counts = new Map();
  for (const n of all) counts.set(n.label, (counts.get(n.label) ?? 0) + 1);
  return all.filter((n) => counts.get(n.label) === 1);
}
const DECAY_MODES = ['Alpha', 'BetaMinus', 'BetaPlus', 'ElectronCapture', 'ProtonEmission', 'NeutronEmission', 'SpontaneousFission'];
const DECAY_LABEL = { Alpha: 'decay_alpha', BetaMinus: 'decay_beta_minus', BetaPlus: 'decay_beta_plus', ElectronCapture: 'decay_electron_capture', ProtonEmission: 'decay_proton_emission', NeutronEmission: 'decay_neutron_emission', SpontaneousFission: 'decay_spontaneous_fission' };
const DECAY_SPELLINGS = { α: 'Alpha', alpha: 'Alpha', a: 'Alpha', 'b-': 'BetaMinus', 'β-': 'BetaMinus', 'b+': 'BetaPlus', 'β+': 'BetaPlus', ec: 'ElectronCapture', ε: 'ElectronCapture', 'e- capture': 'ElectronCapture', 'e-capture': 'ElectronCapture', p: 'ProtonEmission', n: 'NeutronEmission', sf: 'SpontaneousFission' };
const confusable = (a, b) => (a === 'BetaPlus' && b === 'ElectronCapture') || (a === 'ElectronCapture' && b === 'BetaPlus');
const GENERATORS = new Map([
  superlativeGenerator('superlative_highest', 90, BASIC_FIELDS, true),
  superlativeGenerator('superlative_lowest', 90, BASIC_FIELDS, false),
  superlativeGenerator('compare_pair', 60, BASIC_FIELDS, null, 2),
  classificationGenerator('element_classifications', 13),
  positionGenerator('periodic_period', 40, 'Period'),
  positionGenerator('periodic_group', 50, 'Group'),
  positionGenerator('valence_electrons', 60, 'Valence'),
  molarMassGenerator('molar_mass', 60),
  {
    key: 'isotope_neutrons', xp: 75,
    generate(ctx, count) {
      const pool = isotopePool(ctx);
      if (pool.length < 4) return [];
      const out = [];
      const used = new Set();
      let attempts = count * 8;
      while (out.length < count && attempts-- > 0) {
        const n = pick(pool, ctx.random);
        if (used.has(n.label)) continue;
        used.add(n.label);
        const correct = n.isotope.neutrons;
        const wrongs = shuffled(Array.from({ length: 9 }, (_, i) => correct - 4 + i).filter((x) => x >= 0 && x !== correct), ctx.random).slice(0, 3);
        if (wrongs.length < 3) continue;
        out.push(q(ctx.string('question_isotope_neutrons', n.label), String(correct), shuffled([...wrongs, correct].map(String), ctx.random), 75, n.elementKey, 'isotope_neutrons'));
      }
      return out;
    },
  },
  {
    key: 'isotope_stability', xp: 100,
    generate(ctx, count) {
      const pool = isotopePool(ctx);
      const stable = pool.filter((n) => n.isotope.stable), unstable = pool.filter((n) => !n.isotope.stable);
      if (!stable.length || unstable.length < 3) return [];
      const out = [];
      const asked = new Set();
      let attempts = count * 10;
      while (out.length < count && attempts-- > 0) {
        const correct = pick(stable, ctx.random);
        const options = [...shuffled(unstable, ctx.random).slice(0, 3), correct].map((n) => n.label);
        if (new Set(options).size !== options.length) continue;
        const sig = [...options].sort(ordinal).join('|');
        if (asked.has(sig)) continue;
        asked.add(sig);
        out.push(q(ctx.string('question_isotope_stable'), correct.label, shuffled(options, ctx.random), 100));
      }
      return out;
    },
  },
  {
    key: 'isotope_half_life', xp: 110,
    generate(ctx, count) {
      const pool = isotopePool(ctx).filter((n) => !n.isotope.stable && n.isotope.halfLifeSeconds > 0);
      if (pool.length < 4) return [];
      const out = [];
      const asked = new Set();
      let attempts = count * 12;
      while (out.length < count && attempts-- > 0) {
        const draw = shuffled(pool, ctx.random).slice(0, 4);
        const longest = ctx.random.next(2) === 0;
        const ordered = orderBy(draw, desc((n) => n.isotope.halfLifeSeconds));
        if (!longest) ordered.reverse();
        const w = ordered[0].isotope.halfLifeSeconds, r = ordered[1].isotope.halfLifeSeconds;
        if ((longest ? w / r : r / w) < 2) continue;
        const options = draw.map((n) => n.label);
        if (new Set(options).size !== options.length) continue;
        const text = ctx.string(longest ? 'question_isotope_longest_half_life' : 'question_isotope_shortest_half_life');
        const sig = text + '|' + [...options].sort(ordinal).join('|');
        if (asked.has(sig)) continue;
        asked.add(sig);
        out.push(q(text, ordered[0].label, shuffled(options, ctx.random), 110));
      }
      return out;
    },
  },
  {
    key: 'isotope_decay', xp: 110,
    generate(ctx, count) {
      const pool = isotopePool(ctx).map((n) => ({ n, mode: n.isotope.decayType != null ? DECAY_SPELLINGS[n.isotope.decayType.trim().toLowerCase()] ?? null : null })).filter((p) => p.mode);
      if (!pool.length) return [];
      const out = [];
      const used = new Set();
      let attempts = count * 10;
      while (out.length < count && attempts-- > 0) {
        const { n, mode } = pick(pool, ctx.random);
        if (used.has(n.label)) continue;
        used.add(n.label);
        const wrongs = [];
        for (const c of shuffled(DECAY_MODES, ctx.random)) {
          if (wrongs.length === 3) break;
          if (c === mode || [...wrongs, mode].some((x) => confusable(x, c))) continue;
          wrongs.push(c);
        }
        if (wrongs.length < 3) continue;
        const options = [...wrongs, mode].map((m) => ctx.string(DECAY_LABEL[m]));
        if (new Set(options).size !== options.length) continue;
        out.push(q(ctx.string('question_isotope_decay', n.label), ctx.string(DECAY_LABEL[mode]), shuffled(options, ctx.random), 110));
      }
      return out;
    },
  },
].map((g) => [g.key, g]));

// ---------- ElementQuiz and QuizRun ----------
const QUIZ_WORDS = ['quiz', 'question', 'test', 'fragesport', 'tavling', 'ratsel', 'examen', 'प्रश्नोत्तरी', '测验', 'ceyan', 'sawal', 'toets', 'pagsusulit', 'tanong', 'preguntas', 'pregunta', 'juego', 'domanda', 'quesito', 'interrogazione', 'frage', 'prufung', 'testa mig', 'interroger', 'questionnaire', 'concours', 'questao', 'desafio', 'testar', 'fraga', 'सवाल', 'امتحان', 'vrae', 'vraag', 'toetsie', 'cuestionario', 'क्विज़', 'کوئز', 'vasvra'];
export const ElementQuiz = {
  // "test" starts a word: "the lightest element" and "the latest" ask for no quiz.
  asks: (n) => !!n && !!n.trim() && QUIZ_WORDS.some((w) => (w === 'test' ? /(?<!\p{L})test/u.test(n) : n.includes(w))),
  looksLikeAnAnswer: (n, pending) => pending != null && !!n && !!n.trim() && TextMatching.splitQueryTokens(n).filter((t) => t.trim()).length <= 4,
  judge(n, pending, guessedKey, display, strings) {
    const correct = n.toLowerCase().includes(pending.toLowerCase()) || (guessedKey != null && guessedKey.toLowerCase() === pending.toLowerCase());
    return strings.get(correct ? 'ai_quiz_correct' : 'ai_quiz_wrong', display);
  },
  ask(all, rnd, strings) {
    if (!all.length) return null;
    let shape = rnd.next(3);
    if (shape === 2) {
      const present = (v) => v != null && v.trim() && v.trim() !== '---';
      const withHistory = all.filter((e) => present(show(e, 'discovered_by')) && present(show(e, 'year_discovered')));
      if (!withHistory.length) shape = 0;
      else {
        const p = withHistory[rnd.next(withHistory.length)];
        return { text: strings.get('ai_quiz_history', show(p, 'discovered_by'), show(p, 'year_discovered')), about: p };
      }
    }
    const e = all[rnd.next(all.length)];
    return shape === 1 ? { text: strings.get('ai_quiz_atomic', String(e.atomicNumber)), about: e } : { text: strings.get('ai_quiz_start', e.symbol), about: e };
  },
};
const MIXED = ['element_classifications', 'periodic_period', 'periodic_group', 'valence_electrons', 'superlative_highest', 'superlative_lowest', 'compare_pair', 'isotope_neutrons'];
const ISOTOPE_CATS = ['isotope_neutrons', 'isotope_stability', 'isotope_half_life', 'isotope_decay'];
const SUPERLATIVE_CATS = ['superlative_highest', 'superlative_lowest', 'compare_pair'];
const MOLAR_CATS = ['molar_mass'];
const MOLAR_MASS_WORDS = ['molar mass', 'molmassa', 'molare masse', 'masse molaire', 'masa molar', 'massa molare', 'massa molar', 'molere massa', 'molar na masa', 'मोलर द्रव्यमान', 'مولر ماس', '摩尔质量'];
const STOP_WORDS = ['stop', 'quit', 'end quiz', 'enough', 'sluta', 'avbryt', 'stopp', 'aufhoren', 'beenden', 'arrete', 'arreter', 'parar', 'basta', 'fermati', 'pare', 'hou op', 'tama na', 'itigil', 'बस', 'रुको', 'بس', 'روکو', '停', '停止', '结束'];
const REVIEW_WORDS = ['review', 'revise', 'what should i study', 'study session', 'repetera', 'plugga', 'vad ska jag plugga', 'wiederholen', 'wiederholung', 'was soll ich lernen', 'reviser', 'revision', 'que dois je reviser', 'repasar', 'repaso', 'que debo estudiar', 'ripassare', 'ripasso', 'cosa devo studiare', 'revisar', 'revisao', 'o que devo estudar', 'hersien', 'hersiening', 'wat moet ek leer', 'balikan', 'balik aral', 'ano ang dapat kong pag aralan', 'दोहराना', 'दोहराओ', 'पुनरावृत्ति', 'क्या पढ़ूँ', 'دہرائی', 'دہرانا', 'کیا پڑھوں', '复习', '该学什么'];
const NUMBER_WORDS = (() => {
  const w = {
    three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, atta: 8, nio: 9, tio: 10,
    drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10,
    tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quattro: 4, sette: 7, otto: 8, nove: 9, dieci: 10,
    quatro: 4, sete: 7, oito: 8, dez: 10, drie: 3, vyf: 5, ses: 6, sewe: 7, agt: 8, nege: 9, tien: 10,
    tatlo: 3, apat: 4, lima: 5, anim: 6, pito: 7, walo: 8, siyam: 9, sampu: 10,
    'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
    'تین': 3, 'چار': 4, 'پانچ': 5, 'چھ': 6, 'سات': 7, 'آٹھ': 8, 'نو': 9, 'دس': 10,
  };
  for (const [h, n] of [['三', 3], ['四', 4], ['五', 5], ['六', 6], ['七', 7], ['八', 8], ['九', 9], ['十', 10]]) {
    w[h + '道'] = n;
    w[h + '个'] = n;
  }
  return w;
})();
const POSITION_NUMBER = /(?:period|group|periode|period|grupp|gruppe|groupe|periodo|gruppo|grupo|groep|panahon|grupo|आवर्त|समूह|پیریڈ|گروپ|第)\s*\d{1,2}/g;
export const QuizRun = {
  request(n) {
    const count = QuizRun.countOf(n);
    const categories = Lexicon.ISOTOPE_WORDS.some((w) => n.includes(w)) ? ISOTOPE_CATS
      : MOLAR_MASS_WORDS.some((w) => n.includes(w)) ? MOLAR_CATS
        : Lexicon.MOST.some((w) => n.includes(w)) || Lexicon.LEAST.some((w) => n.includes(w)) ? SUPERLATIVE_CATS : MIXED;
    return { count: Math.min(Math.max(count ?? 5, 1), 10), categories, explicitCount: count != null };
  },
  namesATopic: (r) => r.categories !== MIXED,
  countOf(n) {
    const without = n.replace(POSITION_NUMBER, ' ');
    const d = /(?<!\d)(\d{1,2})(?!\d)/.exec(without);
    if (d && parseInt(d[1], 10) > 0) return parseInt(d[1], 10);
    for (const [w, v] of Object.entries(NUMBER_WORDS)) if (TextMatching.containsWord(n, w)) return v;
    return null;
  },
  questions(ctx, request) {
    let gens = orderBy(request.categories.map((c) => GENERATORS.get(c)).filter(Boolean), () => ctx.random.next(2147483647));
    const out = [];
    const seen = new Set();
    while (out.length < request.count && gens.length > 0) {
      for (const g of [...gens]) {
        if (out.length >= request.count) break;
        const fresh = g.generate(ctx, 3).find((x) => {
          const k = x.question + '|' + x.correctAnswer;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        if (!fresh) gens = gens.filter((x) => x !== g);
        else out.push(fresh);
      }
    }
    return out;
  },
  asksForReview: (n) => TextMatching.splitQueryTokens(n).length <= 6 && REVIEW_WORDS.some((w) => TextMatching.containsWord(n, w)),
  stops: (n) => TextMatching.splitQueryTokens(n).length <= 4 && STOP_WORDS.some((w) => TextMatching.containsWord(n, w)),
  choice(n, options) {
    const folded = options.map((o) => [o, TextMatching.normalizeForLookup(o)]);
    for (const [o, t] of folded) if (t === n) return o;
    const inside = folded.filter(([, t]) => t.length > 0 && TextMatching.containsWord(n, t));
    return inside.length === 1 ? inside[0][0] : null;
  },
};

// ---------- FollowUps ----------
const OTHER_UNITS = { Temperature: [['°F', '°F'], ['°C', '°C']], Density: [['kg/m³', 'kg/m³'], ['g/cm³', 'g/cm³']], Length: [['ångström', 'Å'], ['pm', 'pm']], Energy: [['kJ/mol', 'kJ/mol'], ['eV', 'eV']], EnergyPerMol: [['eV', 'eV'], ['kJ/mol', 'kJ/mol']] };
const seqEq = (a, b, eq = (x, y) => x === y) => a.length === b.length && a.every((x, i) => eq(x, b[i]));
const asksTheSame = (n, p) => n.intent === p.intent && ((n.intent !== 'Explanation' && n.intent !== 'DatasetLookup') || n.literal === p.literal) && seqEq(elementKeys(n), elementKeys(p)) && seqEq(n.fieldIds, p.fieldIds) && seqEq(n.filters, p.filters, filterEquals) && n.sortDescending === p.sortDescending && n.targetUnit === p.targetUnit && n.showSteps === p.showSteps;
class FollowUps {
  constructor(store, answers, name, nextQuestions = () => []) {
    Object.assign(this, { store, answers, name, nextQuestions });
  }
  after(p, strings, limit) {
    const chips = [];
    for (const c of this.candidates(p, strings)) {
      if (chips.length >= limit) break;
      const next = this.answers(c);
      if (!next || asksTheSame(next, p)) continue;
      if (!chips.includes(c)) chips.push(c);
    }
    return chips;
  }
  repeats(chip, p) {
    const next = this.answers(chip);
    return !!next && asksTheSame(next, p);
  }
  *candidates(p, strings) {
    const spec = p.fieldIds.length && FIELD_BY_ID.get(p.fieldIds[0])?.kind === 'Numeric' ? FIELD_BY_ID.get(p.fieldIds[0]) : null;
    const label = spec ? followLabel(spec, strings) : null;
    const fmt = (key, ...args) => {
      const t = strings.get(key, ...args);
      return t ? t[0].toUpperCase() + t.slice(1) : t;
    };
    switch (p.intent) {
      case 'PropertyLookup': {
        const key = elementKeys(p)[0];
        const element = key != null ? this.store.element(key) : null;
        if (!element || !spec || label == null) return;
        const partner = this.partner(element, spec.id);
        if (partner) yield fmt('ai_follow_compare', label, this.name(element.key), this.name(partner.key));
        yield fmt('ai_follow_highest', label);
        const unit = spec.dimension ? (OTHER_UNITS[spec.dimension] ?? []).find((u) => u[1] !== p.targetUnit)?.[0] ?? null : null;
        if (unit != null) yield fmt('ai_follow_unit', label, this.name(element.key), unit);
        return;
      }
      case 'Comparison':
      case 'Comparative':
        if (label != null) yield fmt('ai_follow_highest', label);
        return;
      case 'Superlative':
        if (label != null && p.filters.length === 0) yield fmt(p.sortDescending ? 'ai_follow_lowest' : 'ai_follow_highest', label);
        return;
      case 'FilterList':
        if (p.filters.length > 0) yield strings.get('ai_follow_count');
        return;
      case 'Aggregate':
        if (p.filters.length > 0 && p.aggregation !== 'Count') yield strings.get('ai_follow_count');
        return;
      // An explanation names the ones to read next.
      case 'DatasetLookup':
      case 'Explanation':
        if (p.literal != null) yield* this.nextQuestions(p.literal);
        return;
      default:
        if (CALCULATIONS.has(p.intent) && !p.showSteps) yield strings.get('ai_follow_steps');
    }
  }
  partner(element, fieldId) {
    const cands = this.store.elements.filter((e) => e.key !== element.key && !isMissing(recValue(e, fieldId)) && (element.synthetic || !e.synthetic));
    return element.groupNumber != null
      ? orderBy(cands.filter((e) => e.groupNumber === element.groupNumber), (e) => Math.abs(e.period - element.period), (e) => e.period)[0] ?? null
      : orderBy(cands.filter((e) => e.groupNumber == null && e.series === element.series), (e) => Math.abs(e.atomicNumber - element.atomicNumber), (e) => e.atomicNumber)[0] ?? null;
  }
}
function followLabel(spec, strings) {
  let raw = strings.get(sentenceLabel(spec));
  if (raw == null || raw.startsWith('str:')) raw = strings.get(spec.labelKey);
  if (raw == null || raw.startsWith('str:')) return null;
  const label = raw.replaceAll(':', '').replaceAll('：', '').trim();
  if (strings.language === 'de') return label;
  return label.split(' ').map((w) => (w.length > 1 && [...w].every((c) => !/\p{L}/u.test(c) || /\p{Lu}/u.test(c)) ? w : w.toLowerCase())).join(' ');
}

// ---------- ElementSimilarity, ElementReactions, ElementMoreInfo ----------
const SIMILARITY_WORDS = ['similar', 'like', 'related', 'equivalent', 'analogy', 'liknar', 'liknande', 'ahnlich', 'verwandt', 'similaire', 'proche', 'pareil', 'parecido', 'somigliante', 'simile', 'simili', 'semelhante', 'igual', 'समान', 'जैसा', 'मिलता-जुलता', 'ek jaisa', 'muqabla', '相似', '类似', 'xiangsi', 'leishi', 'soortgelyk', 'katulad', 'pareho'];
export const ElementSimilarity = {
  asks: (n) => !!n && !!n.trim() && SIMILARITY_WORDS.some((w) => TextMatching.containsWord(n, w)),
  answer(target, all, strings, nameOf) {
    if (!target) return strings.get('ai_similarity_no_element');
    const name = nameOf(target);
    const series = strings.get(SERIES_LABEL_KEY[target.series]);
    if (target.groupNumber == null) return strings.get('ai_similarity_generic', name, series);
    const shared = orderBy(all.filter((e) => e.groupNumber === target.groupNumber && e.key !== target.key), (e) => e.atomicNumber).map(nameOf);
    if (!shared.length) return strings.get('ai_similarity_generic', name, series);
    return strings.get('ai_similarity_result_header', name, series) + shared.join(', ') + strings.get('ai_similarity_result_footer');
  },
};
const REACTION_WORDS = ['react', 'mix', 'combine', 'together', 'reaction', 'reagera', 'blanda', 'tillsammans', 'reaktion', 'reagieren', 'mischen', 'zusammen', 'reagir', 'melanger', 'ensemble', 'reaction', 'reaccionar', 'mezclar', 'juntos', 'reaccion', 'reagire', 'mescolare', 'insieme', 'reazione', 'misturar', 'junto', 'reacao', 'प्रतिक्रिया', 'अभिक्रिया', 'मिलाएं', 'साथ', '反应', '混合', '结合', 'fanying', 'hunhe', 'radd-e-amal', 'milana', 'reageer', 'reaksyon', 'paggawa'];
const WATER_WORDS = ['water', 'vatten', 'wasser', 'eau', 'agua', 'acqua', 'agua', 'pani', 'जल', 'पानी', '水'];
const OXYGEN_WORDS = ['oxygen', 'air', 'syre', 'luft', 'sauerstoff', 'oxygene', 'oxigeno', 'ossigeno', 'ar', 'hava', 'ऑक्सीजन', 'हवा', '氧', '空气'];
const ACID_WORDS = ['acid', 'syra', 'saure', 'acide', 'acido', 'अम्ल', 'तेजाब', '酸'];
const anyWord = (n, words) => words.some((w) => TextMatching.containsWord(n, w));
export const ElementReactions = {
  asks: (n) => !!n && !!n.trim() && REACTION_WORDS.some((w) => n.includes(w)),
  answer(named, n, strings, nameOf) {
    if (named.length >= 2) {
      const [f, s] = named;
      const a = nameOf(f), b = nameOf(s);
      const halogen = (e) => e.series === 'Halogen' || e.groupNumber === 17;
      if ((f.series === 'AlkaliMetal' && halogen(s)) || (s.series === 'AlkaliMetal' && halogen(f))) return strings.get('ai_reaction_alkali_halogen', a, b);
      if (f.series === 'NobleGas') return strings.get('ai_reaction_noble_gas', a);
      if (s.series === 'NobleGas') return strings.get('ai_reaction_noble_gas', b);
      return strings.get('ai_reaction_generic_elements', a, b);
    }
    if (!named.length) return null;
    const e = named[0];
    const name = nameOf(e);
    if (anyWord(n, WATER_WORDS)) {
      if (e.series === 'AlkaliMetal') return strings.get('ai_reaction_alkali_water', name);
      if (e.series === 'AlkalineEarthMetal') return strings.get(e.key === 'magnesium' ? 'ai_reaction_magnesium_water' : 'ai_reaction_alkaline_earth_water', name);
      return strings.get('ai_reaction_generic_water', name);
    }
    if (anyWord(n, OXYGEN_WORDS)) return strings.get('ai_reaction_oxygen', name);
    if (anyWord(n, ACID_WORDS)) return strings.get('ai_reaction_acid', name);
    return strings.get('ai_reaction_complex', name, strings.get(SERIES_LABEL_KEY[e.series]));
  },
};
const MORE_WORDS = ['additional', 'extra', 'further', 'tell me more', 'what else', 'deep dive', 'keep going', 'next', 'continue', 'anything else', 'more info', 'mer info', 'beratta mer', 'mer om', 'vidare', 'nasta', 'fortsatt', 'plus', 'mehr', 'weiter', 'sonst noch', 'mas', 'mais', 'altro', 'ancora', 'karagdagan', 'aur', 'aur batao', 'और', 'और बताओ', 'मजीद', '更多', '继续', '还有'];
const MORE_JSON_KEYS = ['element_atomicmass', 'element_boiling_celsius', 'element_melting_celsius', 'element_density', 'element_electron_config', 'element_electronegativty', 'element_ion_charge', 'element_ionization_energy1', 'magnetic_type', 'electrical_type', 'element_block', 'element_protons', 'element_neutron_common', 'element_electrons', 'young_modulus', 'poisson_ratio', 'earth_crust', 'crystal_structure', 'cas_number', 'molar_volume', 'thermal_conductivity', 'element_year'];
import { FIELD_BY_JSON_KEY } from './data.js';
const MORE_FIELD_IDS = MORE_JSON_KEYS.map((k) => FIELD_BY_JSON_KEY.get(k)?.id).filter(Boolean);
const READS_WELL_AFTER = [['boiling_point', ['melting_point']], ['melting_point', ['boiling_point', 'density']], ['protons', ['common_neutrons', 'electrons']], ['atomic_mass', ['density', 'abundance_earth_crust']]];
export const ElementMoreInfo = {
  asks: (n) => !!n && !!n.trim() && MORE_WORDS.some((w) => TextMatching.containsWord(n, w)),
  candidatesFor: (e) => MORE_FIELD_IDS.filter((id) => !isMissing(recValue(e, id))),
  next(cands, shared, lastShared, rnd) {
    const remaining = cands.filter((id) => !shared(id));
    if (!remaining.length) return null;
    if (lastShared != null) {
      for (const [after, prefer] of READS_WELL_AFTER) {
        if (after !== lastShared) continue;
        const n = prefer.find((p) => remaining.includes(p));
        if (n) return n;
      }
    }
    return remaining[rnd.next(remaining.length)];
  },
};

// ---------- ElementNarrative ----------
const USAGE_WORDS = ['use', 'uses', 'used', 'application', 'applications', 'where to find', 'function', 'utility', 'industry', 'medicine', 'anvands', 'anvandning', 'anvandningar', 'nytta', 'funktion', 'verwendung', 'verwendungen', 'nutzen', 'industrie', 'medizin', 'utilisation', 'utilisations', 'usage', 'usages', 'medecine', 'uso', 'usos', 'utilidad', 'industria', 'medicina', 'usi', 'impiego', 'impieghi', 'utilidade', 'utilizacao', 'utilizacoes', 'उपयोग', 'प्रयोग', 'काम', 'istimal', 'استعمال', 'استعمالات', '用途', '应用', '使用', 'yongtu', 'yingyong', 'shiyong', 'gebruik', 'gebruike', 'gamit', 'paggamit', 'mga gamit'];
const BIO_WORDS = ['body', 'blood', 'health', 'toxic', 'poison', 'biological', 'medicine', 'essential', 'diet', 'nutrition', 'kropp', 'halsa', 'giftig', 'biologisk', 'korper', 'blut', 'gesundheit', 'medizin', 'corps', 'sang', 'sante', 'toxique', 'biologique', 'medecine', 'essentiel', 'cuerpo', 'sangre', 'salud', 'toxico', 'biologico', 'medicina', 'esencial', 'corpo', 'sangue', 'salute', 'tossico', 'biologico', 'essenziale', 'saude', 'essencial', 'शरीर', 'रक्त', 'स्वास्थ्य', 'जहरीला', 'जैविक', 'दवा', '身体', '血液', '健康', '毒', '生物', '医学', 'shenti', 'xueye', 'jiankang', 'du', 'shengwu', 'yixue', 'jism', 'khoon', 'sehat', 'zeher', 'biologiese', 'kalusugan', 'katawan', 'dugo'];
const ETYMOLOGY_WORDS = ['name', 'called', 'named', 'origin', 'etymology', 'greek', 'latin', 'word', 'meaning', 'namn', 'ursprung', 'betydelse', 'herkunft', 'etymologie', 'griechisch', 'latein', 'wort', 'bedeutung', 'nom', 'origine', 'grec', 'mot', 'signification', 'nombre', 'origen', 'etimologia', 'griego', 'latin', 'palabra', 'significado', 'nome', 'etimologia', 'greco', 'latino', 'parola', 'significato', 'origem', 'grego', 'latim', 'palavra', 'नाम', 'उत्पत्ति', 'व्युत्पत्ति', 'यूनानी', 'लैटिन', 'शब्द', 'अर्थ', '名字', '叫', '起源', '语源', '希腊', '拉丁', '词', '意思', 'mingzi', 'jiao', 'qiyuan', 'yuyuan', 'xila', 'lading', 'ci', 'yisi', 'naam', 'kaha jata', 'asl', 'itimaloji', 'pangalan', 'pinagmulan', 'kahulugan'];
const ASKS_WHAT_OR_HOW = ['what', 'how', 'vad', 'hur', 'was', 'wie', 'quel', 'comment', 'que', 'como', 'cosa', 'come', 'क्या', 'कैसे', '什么', '怎么', 'kya', 'kaise', 'wat', 'ano', 'paano'];
const ASKS_WHY_OR_WHERE = ['why', 'how', 'where', 'hur', 'varfor', 'varifran', 'warum', 'wie', 'wo', 'pourquoi', 'comment', 'por que', 'como', 'perche', 'porque', 'onde', 'क्यों', 'कैसे', '为什么', 'weishenme', 'kyun', 'kaise', 'hoekom', 'waarom', 'bakit', 'paano'];
const SENTENCE_WORDS = { Usage: ['use', 'industry', 'medicine', 'application', 'important', 'anvandning', 'viktig'], Biological: ['living', 'organism', 'role', 'body', 'blood', 'health', 'toxic', 'essential'], Etymology: ['name', 'greek', 'latin', 'word', 'from', 'namn', 'grek', 'ord'] };
const ENGLISH_FUNCTION_WORDS = ['the', 'and', 'which', 'with', 'has', 'have', 'is', 'are', 'was', 'were', 'been', 'of', 'from', 'that', 'its', 'it', 'only', 'also', 'most', 'used', 'found', 'other', 'than', 'but', 'such', 'these', 'those', 'there', 'their', 'when', 'while', 'into', 'about'];
const WHOLE_SENTENCE = jre('(?<=[.!?])\\s+|(?<=[\\u3002\\uFF01\\uFF1F])');
const looksEnglish = (s) => {
  const lower = s.toLowerCase();
  let hits = 0;
  for (const w of ENGLISH_FUNCTION_WORDS) if (TextMatching.containsWord(lower, w) && ++hits >= 4) return true;
  return false;
};
const splitWhole = (d) => (!d || !d.trim() ? [] : d.trim().split(WHOLE_SENTENCE).map((s) => s.trim()).filter(Boolean));
const splitSentences = (d) => (!d || !d.trim() ? [] : d.split(/[.!?]/).map((s) => s.trim()).filter(Boolean));
const inActiveLanguage = (sentences, language, fallBack) => {
  if (language.toLowerCase() === 'en') return sentences;
  const t = sentences.filter((s) => !looksEnglish(s));
  return t.length > 0 || !fallBack ? t : sentences;
};
export const ElementNarrative = {
  detect(q) {
    if (!q || !q.trim()) return null;
    const opensWith = (words) => {
      const tokens = TextMatching.splitQueryTokens(q).filter((t) => t.trim());
      if (!tokens.length) return false;
      return words.some((w) => tokens[0] === w || tokens[tokens.length - 1] === w || q.startsWith(w) || q.endsWith(w));
    };
    if (anyWord(q, BIO_WORDS)) return 'Biological';
    if (anyWord(q, ETYMOLOGY_WORDS) && ASKS_WHY_OR_WHERE.some((w) => q.includes(w))) return 'Etymology';
    if (anyWord(q, USAGE_WORDS) && (ASKS_WHAT_OR_HOW.some((w) => q.includes(w)) || opensWith(USAGE_WORDS))) return 'Usage';
    return null;
  },
  answer(topic, description, elementName, language, strings, discoveredBy = null, year = null) {
    const sentences = inActiveLanguage(splitSentences(description), language, true);
    const wanted = SENTENCE_WORDS[topic] ?? SENTENCE_WORDS.Usage;
    const matched = sentences.filter((s) => wanted.some((w) => s.toLowerCase().includes(w)));
    if (matched.length) {
      const header = { Usage: 'ai_usage_header', Biological: 'ai_bio_role_header', Etymology: 'ai_etymology_header' }[topic];
      return strings.get(header, elementName) + '\n\n' + matched.map((s) => s.trim()).join('. ').trim() + '.';
    }
    const known = (v) => (!v || !v.trim() || v.trim() === '---' ? strings.get('unknown') : v.trim());
    if (topic === 'Usage') return strings.get('ai_no_usage_data', elementName);
    if (topic === 'Biological') return ElementNarrative.noBiology(elementName, strings);
    if (topic === 'Etymology') return strings.get('ai_no_etymology_data', elementName, known(discoveredBy), known(year));
    return null;
  },
  /** What is said when the description says nothing about biology; the safety ratings follow it. */
  noBiology: (elementName, strings) => strings.get('ai_no_bio_data', elementName).trimEnd(),
  isAbout(topic, sentence) {
    const q = TextMatching.normalizeForLookup(sentence);
    return topic === 'Usage' ? anyWord(q, USAGE_WORDS) : topic === 'Biological' ? anyWord(q, BIO_WORDS) : topic === 'Etymology' ? anyWord(q, ETYMOLOGY_WORDS) : false;
  },
  translatedSentences(localized, english, language) {
    if (language.toLowerCase() === 'en') return splitWhole(english);
    const copies = new Set(splitWhole(english));
    return splitWhole(localized).filter((s) => !copies.has(s) && !looksEnglish(s));
  },
};

// ---------- ElementOverview ----------
const FULL_WORDS = ['all', 'everything', 'complete', 'full', 'detailed', 'whole', 'total', 'allt', 'hela', 'komplett', 'fullstandig', 'detaljerad', 'alles', 'vollstandig', 'detailliert', 'tout', 'complet', 'detaille', 'entier', 'todo', 'completo', 'detallado', 'entero', 'tutto', 'dettagliato', 'lahat', 'kumpleto', 'detalyado', 'volledig', 'volledige', 'sab', 'sab kuch', 'purn', 'vistrit', 'mukammal', 'tafseeli', 'suoyou', 'quanbu', 'xiangxi', 'quanmian', 'सब', 'सब कुछ', 'पूरा', 'विस्तृत', 'سب', 'سب کچھ', 'مکمل', 'تفصیلی', '所有', '全部', '详细', '全面'];
const ABUNDANCE_WORDS = ['find', 'found', 'abundance', 'crust', 'universe', 'nature', 'meteorite', 'förekomst', 'finns', 'natur', 'universum', 'vorkommen', 'existiert', 'trouver', 'abondance', 'univers', 'encontrar', 'abundancia', 'naturaleza', 'universo', 'abundância', 'natureza', 'trovare', 'abbondanza', 'natura', 'matatagpuan', 'kalikasan', 'sansinukob', 'gevind', 'vorkoms', 'natuur', 'heelal'];
const OVERVIEW_FORMULA = jre('\\b[A-Z][a-z]?\\d*[A-Z][a-z]?\\d*\\b', 'g');
const showValue = (v) => (v.kind === 'text' ? v.raw : v.kind === 'enum' ? (v.localized && v.localized.trim() ? v.localized : v.canonical) : v.kind === 'num' ? (v.quantity.display && v.quantity.display.trim() ? v.quantity.display : numberText(v.quantity.value)) : null);
const labelOf = (strings, key) => strings.get(key).replaceAll(':', '').replaceAll('：', '').trim();
const bullets = (sentences, take) => {
  const p = sentences.slice(0, take).map((s) => '• ' + s.trim());
  return p.length ? p.join('\n') : null;
};
export const ElementOverview = {
  isFullWord: (t) => FULL_WORDS.includes(t),
  asksForEverything: (n) => FULL_WORDS.some((w) => TextMatching.containsWord(n, w)),
  of(element, displayName, language, strings, localized = null, options = {}) {
    const key = element.key;
    let facts = '';
    const fact = (labelKey, value) => {
      if (!value || !value.trim() || value === '---') return;
      facts += `• **${labelOf(strings, labelKey)}**: ${value.trim()}\n`;
    };
    fact('atomic_number_label', String(element.atomicNumber));
    fact('element_symbols', element.symbol);
    fact('atomic_mass_colon', showValue(recValue(element, 'atomic_mass')));
    fact('phase_stp_colon', localized?.text(key, 'phase') ?? element.phase);
    if (!facts) return null;
    const english = showValue(recValue(element, 'description'));
    const sentences = ElementNarrative.translatedSentences(localized?.text(key, 'description') ?? english, english, language);
    let text = '### ' + strings.get('ai_rich_overview_basic_facts', displayName) + '\n\n' + facts.trimEnd();
    const lead = sentences.slice(0, 2).map((s) => s.trim());
    if (lead.length) {
      let joined = '';
      for (const s of lead) {
        if (joined && !'。！？'.includes(joined[joined.length - 1])) joined += ' ';
        joined += s;
      }
      text += '\n\n' + joined;
    }
    const rest = sentences.slice(2);
    for (const [heading, body] of chooseSections(overviewPool(element, displayName, strings, rest, options), options)) text += `\n\n### ${heading}\n${body}`;
    if (!options.full) text += '\n\n\u{1F4A1} ' + strings.get('ai_pro_tip_hint');
    return text;
  },
};
function overviewPool(element, name, strings, sentences, options) {
  const pool = [];
  const add = (key, body) => {
    if (body && body.trim()) pool.push([strings.get(key, name), body.trimEnd()]);
  };
  let where = '';
  const crust = showValue(recValue(element, 'abundance_earth_crust'));
  if (crust) where += `• **${labelOf(strings, 'abundance_earth_crust')}**: ${crust}\n`;
  const s = sentences.find((x) => {
    const f = TextMatching.normalizeForLookup(x);
    return ABUNDANCE_WORDS.some((w) => TextMatching.containsWord(f, TextMatching.normalizeForLookup(w)));
  });
  if (s) where += '• ' + s.trim();
  add('ai_rich_overview_where_found', where);
  add('ai_rich_overview_applications', bullets(sentences.filter((x) => ElementNarrative.isAbout('Usage', x)), options.full ? 4 : 2));
  if (element.nfpa) {
    let body = '';
    const rating = (labelKey, value, prefix) => {
      if (value == null || value < 0 || value > 4) return;
      const l = strings.get(labelKey);
      body += `• **${l ? l[0].toUpperCase() + l.slice(1) : l}**: ${value}/4 — ${strings.get(prefix + value)}\n`;
    };
    rating('ai_field_nfpa_health', element.nfpa.health, 'ai_nfpa_health_');
    rating('ai_field_nfpa_flammability', element.nfpa.flammability, 'ai_nfpa_flammable_');
    rating('ai_field_nfpa_instability', element.nfpa.instability, 'ai_nfpa_instability_');
    add('ai_rich_overview_safety', body);
  }
  let adv = '';
  const conf = showValue(recValue(element, 'electron_configuration'));
  if (conf && conf !== '---') adv += `• **${labelOf(strings, 'electron_configuration_colon')}**: ${conf}\n`;
  const ent = options.entitlements ?? Entitlements.Full;
  const aff = showValue(recValue(element, 'electron_affinity'));
  if (ent.allowsField('electron_affinity') && aff && aff !== '---') adv += `• **${labelOf(strings, 'electron_affinity_colon')}**: ${aff}\n`;
  add('ai_rich_overview_advanced', adv);
  add('ai_rich_overview_etymology', bullets(sentences.filter((x) => ElementNarrative.isAbout('Etymology', x)), 1));
  add('ai_rich_overview_biological', bullets(sentences.filter((x) => ElementNarrative.isAbout('Biological', x)), 1));
  const found = distinct(sentences.flatMap((x) => matchesOf(OVERVIEW_FORMULA, x).map((m) => m[0])).filter((f) => f.length > 2)).slice(0, options.full ? 10 : 5);
  add('ai_rich_overview_compounds', found.length ? '• ' + found.join(', ') : null);
  const take = options.full ? 5 : 3;
  const stable = element.isotopes.filter((i) => i.stable).slice(0, take);
  const lines = stable.length ? stable.map((i) => strings.get('ai_isotope_stable', i.name)) : orderBy(element.isotopes.filter((i) => i.halfLifeSeconds != null), desc((i) => i.halfLifeSeconds)).slice(0, take).map((i) => strings.get('ai_isotope_halflife_only', i.name, i.halfLifeDisplay));
  add('ai_rich_overview_isotopes', lines.length ? lines.join('\n') : null);
  return pool;
}
function chooseSections(pool, options) {
  if (options.full || pool.length <= 3) return pool;
  const rnd = options.random;
  if (!rnd) return pool.slice(0, 4);
  const count = Math.min(pool.length, rnd.next(3, 6));
  const keep = new Set(orderBy(pool.map((_, i) => i), () => rnd.next(2147483647)).slice(0, count));
  return pool.filter((_, i) => keep.has(i));
}

// ---------- ChatOrchestrator ----------
const REACTIVITY_WORDS = ['reactive', 'reactivity', 'reaktiv', 'reaktivitet', 'reactivo', 'reactividad', 'reactif', 'reactivite', 'reattivo', 'reattivita', 'reativo', 'reatividade', 'reaktief', 'reaktibo', 'क्रियाशील', 'فعال', '活泼', '活性'];
const GREETINGS = ['hello', 'hi there', 'hey', 'good morning', 'good afternoon', 'good evening', 'hej', 'hejsan', 'god morgon', 'hallo', 'guten morgen', 'guten tag', 'bonjour', 'hola', 'ciao', 'ola', 'namaste', 'salam', 'kumusta', '你好', '早上好'];
/** Said alone, these greet or ask what the assistant can do; inside a sentence they mean something else. */
const BARE_GREETINGS = ['hi', 'hiya', 'yo', 'hi atomic', 'hey atomic'];
const BARE_HELP = ['help', 'hjalp', 'hilfe', 'ayuda', 'aide', 'aiuto', 'ajuda', 'hulp', 'tulong', 'madad', 'मदद', 'مدد', '帮助', 'who are you', 'what are you', 'vem ar du', 'wer bist du', 'quien eres', 'qui es tu', 'chi sei', 'quem e voce', 'wie is jy', 'sino ka', 'तुम कौन हो', 'आप कौन हैं', 'آپ کون ہیں', '你是谁'];
const THANKS = ['thanks', 'thank you', 'tack', 'danke', 'merci', 'gracias', 'grazie', 'obrigado', 'dankie', 'salamat', 'shukriya', 'dhanyavaad', '谢谢', '多谢'];
const FACT_WORDS = ['fact', 'fun fact', 'did you know', 'interesting', 'cool', 'fakta', 'kul fakta', 'visste du', 'intressant', 'haftigt', 'faktum', 'interessant', 'fait', 'curiosite', 'dato curioso', 'curiosidad', 'curiosita', 'interessante', 'fatti', 'curiosidade', 'curiosidades', 'fatos', 'तथ्य', 'क्या आप जानते हैं', 'दिलचस्प', '事实', '你知道吗', '有趣', 'shishi', 'haqiqat', 'feit', 'katotohanan', 'fakt', 'anecdote', 'دلچسپ', 'kawili-wili', 'kawili-wiling'];
/** "Fe₂O₃" and "0 degrees celsius" the way the rest reads them: "Fe2O3", "0 celsius". */
const asTyped = (message) => message.replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080))
  .replace(/(\d)\s*(?:degrees?|deg|grader|grad|grados?|graus?|degrés?|gradi|grado|grade)\s+(?=(?:c|f|k|celsius|fahrenheit|kelvin)(?![\p{L}\p{N}]))/giu, '$1 ');
const OPENING_FRAMES = ['show', 'picture', 'image', 'photo', 'visa', 'bild', 'zeig', 'of', 'metal', 'nonmetal', 'metalloid', 'metall', 'tell', 'me', 'about', 'what', 'is', 'a', 'an', 'the', 'info', 'information', 'on', 'element', 'grundamne', 'amne', 'elemento', 'elemente', 'element79', 'beratta', 'om', 'vad', 'ar', 'erzahl', 'mir', 'uber', 'was', 'ist', 'parle', 'moi', 'de', 'que', 'es', 'cuentame', 'sobre', 'dimmi', 'cosa', 'conte', 'me', 'fale'];
const MAX_SUGGESTIONS = 3;
const MAX_ACTIONS = 8;
/** Answers up to this many characters are read one after another without a heading each. */
const SHORT_ANSWER = 240;
const MAX_HEADING = 120;
const SHORT_REQUEST = 4;
const POLITE_WORDS = orderBy([...GREETINGS, ...BARE_GREETINGS, ...THANKS, 'please'], desc((w) => w.length));
/** The message after a greeting or thanks at its start, or null when it has none or says nothing more. */
function withoutGreeting(message) {
  const text = message.trim();
  const n = TextMatching.normalizeForLookup(text);
  if (n.length !== text.length) return null;
  const word = POLITE_WORDS.find((w) => n.startsWith(w) && /^[\s,，、!！.。:;–-]/.test(n.slice(w.length)));
  if (!word) return null;
  const rest = text.slice(word.length).replace(/^[\s,，、!！.。:;–-]+/, '');
  const marked = /^\s*[,，、!！.。:;–-]/.test(text.slice(word.length));
  const words = TextMatching.splitQueryTokens(rest).length;
  return (marked ? words > 1 || [...rest].some(isHan) : ClauseSplitter.asks(rest) && words > 2) ? rest : null;
}
const isPoliteness = (text) => {
  const said = TextMatching.splitQueryTokens(TextMatching.normalizeForLookup(text)).join(' ');
  return POLITE_WORDS.includes(said);
};
/** A question as the heading of its answer. */
function headingOf(question) {
  const text = question.trim().replace(/[\s.,;:。，；]+$/, '').replace(/[#*]/g, '');
  const cut = text.length > MAX_HEADING ? `${text.slice(0, MAX_HEADING - 1).trimEnd()}…` : text;
  return cut.charAt(0).toUpperCase() + cut.slice(1);
}

export class ChatOrchestrator {
  /**
   * retrieval: RetrievalService; stringsFor(language) → Strings; entitlements() → Entitlements.
   * onXp(n): a right answer in a chat quiz run earns XP like the Learning Games; withXpBonus(n) is that XP with the
   * user's bonus on it, so the XP shown is the XP added. study: the study coach's deck, { due(): [card key],
   * record(skill, element, right) }, or null. guides(): GuideAnswers, or null while they are not loaded.
   */
  constructor(retrieval, stringsFor, entitlements = null, { cardPolicy = DEFAULT_POLICY, language = 'en', rnd = random(), onXp = () => {}, withXpBonus = (n) => n, study = null, guides = () => null } = {}) {
    Object.assign(this, { retrieval, stringsFor, cardPolicy, random: rnd, onXp, withXpBonus, study, guides });
    this.store = retrieval.store;
    this.entitlements = entitlements ?? (() => Entitlements.Full);
    this.engines = new Map();
    this.builtWith = this.entitlements();
    this.state = new DialogueState();
    this.state.activeLanguage = language;
    this.quizRun = null;
    this.profile = new InterestProfile();
    this.screen = null;
    this.dataFacts = null;
  }
  get language() {
    return this.state.activeLanguage;
  }
  /** `cards`: the answer's visuals, each with its place in the text (placeOf). `tiles`: the elements it is an overview of. */
  reply(text, source, actions = [], cards = [], suggestions = [], plan = null, declineReason = null) {
    return { text, source, actions, cards: cards ?? [], card: cards?.[0] ?? null, suggestions, plan, declineReason, quiz: null, tile: null, tiles: [] };
  }
  ask(message) {
    if (!message || !message.trim()) return this.decline('en', 'NoMatch');
    message = asTyped(message);
    this.state.activeLanguage = this.retrieval.detectLanguage(message, this.state.activeLanguage);
    const strings = this.stringsFor(this.state.activeLanguage);
    if (this.quizRun != null || this.state.pendingQuizAnswer != null) return this.askOne(message);
    // "Hello, what is the density of gold?" is answered, not only greeted.
    const question = withoutGreeting(message);
    if (question != null) {
      const before = this.state.copyOf();
      const answer = this.several(question, strings) ?? this.askOne(question);
      if (answer.source !== 'Declined') return answer;
      this.state.adopt(before);
    }
    return this.several(message, strings) ?? this.askOne(message);
  }
  /**
   * The answers to a message that asks several questions, each under its question unless all are short; null when it
   * asks one. A question that has no answer is said to have none, and does not take the others' away.
   */
  several(message, strings) {
    const language = strings.language;
    const engine = this.engineFor(language);
    if (engine.isListed(message)) return null;
    let parts = ClauseSplitter.sentences(message);
    // "Is gold radioactive and is it a metal": what "and" seems to join is only taken apart here when the engine
    // cannot, which joins what it can answer itself.
    const loose = parts.length < 2;
    if (loose) {
      const sums = this.sums(message, strings);
      if (sums) return sums;
      parts = ClauseSplitter.clauses(message);
      if (!parts.every((p) => ClauseSplitter.asks(p))) return null;
    }
    if (parts.length < 2 || this.guide(message, strings) || this.asksForAQuiz(parts)) return null;
    const before = this.state.copyOf();
    const answers = [];
    let polite = null;
    const notSaid = () => {
      this.state.adopt(before);
      return null;
    };
    this.isPart = true;
    try {
      for (const part of parts) {
        if (isPoliteness(part)) {
          polite = part;
          continue;
        }
        const answer = this.part(part, strings, engine);
        if (answer) answers.push({ part, ...answer });
        else {
          // "I have a gold ring. What is its density?": the first sentence only says what the next is about.
          if (ClauseSplitter.asks(part)) answers.push({ part, missing: true });
          const named = this.resolve(part, 2);
          if (named.length === 1) this.state.focusElement = named[0].key;
        }
      }
    } finally {
      this.isPart = false;
    }
    const said = answers.filter((a) => !a.missing);
    if (!said.length || (loose && (said.length < answers.length || said.every((a) => a.byEngine)))) return notSaid();
    if (answers.length === 1) {
      notSaid();
      return polite != null ? this.askOne(answers[0].part) : null;
    }
    const headed = answers.length > 2 || answers.some((a) => a.missing || a.tile || a.text.length > SHORT_ANSWER || a.text.includes('### ') || a.cards.length > 0);
    const all = new Assembly();
    for (const a of answers) {
      const heading = headed ? `### ${headingOf(a.part)}\n` : '';
      const body = a.missing ? strings.get('ai_no_data') : a.text;
      all.add(heading + body, (a.cards ?? []).map((c) => cardAt(c, heading.length + (placeOf(c) ?? body.length))), a.tile, headed ? heading.length : null);
    }
    const last = said[said.length - 1];
    this.state.noteTogether(distinct(said.flatMap((a) => a.about ?? (a.tile ? [a.tile.key] : []))));
    this.profile.track(last.plan ? elementKeys(last.plan)[0] ?? this.state.focusElement : this.state.focusElement);
    const citations = distinct(said.flatMap((a) => a.citations), (c) => `${c.label}\u0000${c.source}`);
    const reply = this.reply(all.text + engine.composer.citationsFor(citations), said.some((a) => a.source === 'Engine') ? 'Engine' : said[0].source,
      distinct(said.flatMap((a) => a.actions), (a) => a.label).slice(0, MAX_ACTIONS), all.cards, this.suggestions(strings, last.plan), last.plan);
    return { ...reply, tile: all.tiles[0] ?? null, tiles: all.tiles };
  }
  /** "Convert 5 km to miles and 10 kg to pounds": everyday sums joined by "and", each of them one that can be done. */
  sums(message, strings) {
    if (!/\d.*\d/s.test(message) || this.guide(message, strings)) return null;
    const pieces = this.engineFor(strings.language).questionParts.pieces(message);
    if (pieces.length < 2 || !pieces.every((p) => /\d/.test(p))) return null;
    const answers = pieces.map((p, i) => this.guide(p, strings) ?? (i > 0 ? this.guide(`convert ${p}`, strings) : null));
    return answers.every(Boolean) ? this.reply(answers.map((a) => a.text).join('\n\n'), answers[0].source, [], [], this.suggestions(strings, null)) : null;
  }
  /** The answer to one question of several: { text, cards, citations, actions, tile, source, plan }, or null. */
  part(message, strings, engine) {
    const guide = this.guide(message, strings);
    if (guide) return { ...guide, citations: [] };
    const body = engine.body(message, this.state);
    if (body) return { ...body, byEngine: true, source: 'Engine', plan: engine.lastPlan, tile: null };
    const other = this.elsewhere(message, strings, engine.lastDecline);
    return other.source === 'Declined' ? null : { ...other, citations: [] };
  }
  /** Whether one of `parts` asks for a quiz; "I'm studying for a test. What is an ion?" does not. */
  asksForAQuiz(parts) {
    const quizzes = (part) => {
      const n = TextMatching.normalizeForLookup(part);
      return QuizRun.asksForReview(n) || ElementQuiz.asks(n);
    };
    const tells = (part) => !ClauseSplitter.asks(part) && TextMatching.splitQueryTokens(part).length > SHORT_REQUEST;
    return parts.some((p) => quizzes(p) && !(tells(p) && parts.some((o) => o !== p && ClauseSplitter.asks(o) && !quizzes(o))));
  }
  askOne(message) {
    const language = this.state.activeLanguage;
    const strings = this.stringsFor(language);
    const engine = this.engineFor(language);
    // What the guides ask, and maths: before everything else, except while a quiz waits for its answer.
    const quizWaiting = this.quizRun != null || this.state.pendingQuizAnswer != null;
    const guide = quizWaiting ? null : this.guide(message, strings);
    if (guide) return guide;
    // "Flame test colors" asks for no quiz: it is a question with an answer of its own.
    const quiz = quizWaiting || !engine.isListed(message) ? this.quiz(message, strings) : null;
    if (quiz) return quiz;
    const afterQuiz = quizWaiting ? this.guide(message, strings) : null;
    if (afterQuiz) return afterQuiz;
    const answered = engine.answer(message, this.state);
    if (answered) {
      this.profile.track(engine.lastPlan ? elementKeys(engine.lastPlan)[0] ?? this.state.focusElement : this.state.focusElement);
      return this.reply(answered.text, 'Engine', answered.actions, answered.cards, this.suggestions(strings, engine.lastPlan), engine.lastPlan);
    }
    return this.elsewhere(message, strings, engine.lastDecline);
  }
  /** What the engine has no answer to and the chat itself may have one. */
  elsewhere(message, strings, engineDecline) {
    const language = strings.language;
    return this.reactivity(message, strings) ?? this.membership(message, strings) ?? this.moreInfo(message, strings, language) ?? this.overview(message, strings, language) ?? this.reactions(message, strings) ?? this.similarity(message, strings) ?? this.narrative(message, strings, language) ?? this.personality(message, strings, language, engineDecline);
  }
  display(element, key) {
    const l = this.retrieval.localized(this.state.activeLanguage)?.name(key);
    return l && l.length ? l : capitalise(key);
  }
  displayKey = (key) => this.display(null, key);
  resolve(message, limit) {
    return this.retrieval.resolver(this.state.activeLanguage).resolveAll(message, limit);
  }
  reactivity(message, strings) {
    const n = TextMatching.normalizeForLookup(message);
    if (!REACTIVITY_WORDS.some((w) => TextMatching.containsWord(n, w))) return null;
    const named = this.resolve(message, 2);
    if (named.length === 0) return this.mostReactive(message, strings);
    if (named.length < 2) return null;
    const left = this.store.element(named[0].key), right = this.store.element(named[1].key);
    if (!left || !right) return null;
    const winner = ReactivityScale.moreReactive(left, right);
    const name = (e) => this.display(e, e.key);
    const text = winner == null ? strings.get('ai_reactivity_similar', name(left), name(right)) : strings.get('ai_reactivity_more', name(winner), name(winner === left ? right : left));
    return this.reply(text, 'Reactivity', [], null, this.suggestions(strings, null));
  }
  /**
   * "Is helium a noble gas": yes or no, with the family it is in. The engine answers questions about a family and
   * about an element, and this is neither.
   */
  membership(message, strings) {
    const n = TextMatching.normalizeForLookup(message);
    const opener = message.trim().toLowerCase();
    if (!Lexicon.YESNO_OPENERS.some((o) => n.startsWith(o) || opener.startsWith(o))) return null;
    const filters = OperatorExtractor.extract(message).subsetFilters.filter((f) => f.type === 'InSeries' || f.type === 'IsMetal');
    const named = this.resolve(message, 2);
    // "Is it a metal", after something about gold.
    const it = named.length === 0 && filters.length === 1 && this.saysIt(message, filters[0]) ? this.state.focusElement : null;
    if (filters.length !== 1 || (named.length !== 1 && !it)) return null;
    const element = this.store.element(it ?? named[0].key);
    const series = element ? recValue(element, 'series') : null;
    const family = this.retrieval.localized(this.state.activeLanguage)?.elements.get(element?.key)?.seriesName || series?.localized || series?.raw;
    if (!family) return null;
    this.state.focusElement = element.key;
    this.profile.track(element.key);
    const key = filterMatches(filters[0], element, this.store) ? 'ai_family_yes' : 'ai_family_no';
    return this.reply(strings.get(key, this.display(element, element.key), family), 'Engine', [], null, this.suggestions(strings, null));
  }
  /** Whether `message` names nothing but the family of `filter` and "it"; "is steel a metal" is about steel. */
  saysIt(message, filter) {
    const words = TextMatching.splitQueryTokens(TextMatching.normalizeForLookup(message));
    const small = Lexicon.STOPWORDS.get(this.state.activeLanguage) ?? [];
    const still = (rest) => OperatorExtractor.extract(rest.join(' ')).subsetFilters.some((f) => filterEquals(f, filter));
    return words.some((w) => Lexicon.ANAPHORS.includes(w))
      && words.every((w, i) => small.includes(w) || Lexicon.ANAPHORS.includes(w) || !still(words.filter((_, k) => k !== i)));
  }
  /** "Which alkali metal is the most reactive": the first of its family, or of all elements, beside the next one. */
  mostReactive(message, strings) {
    const ops = OperatorExtractor.extract(message);
    if (ops.superlativeDescending !== true) return null;
    const filters = ops.subsetFilters;
    if (filters.length === 0 && !Lexicon.ELEMENT_WORDS.some((w) => TextMatching.containsWord(TextMatching.normalizeForLookup(message), w))) return null;
    const ranked = orderBy(this.store.elements.filter((e) => filters.every((f) => filterMatches(f, e))), desc((e) => ReactivityScale.ofElement(e)));
    const next = ranked.find((e) => ReactivityScale.ofElement(e) < ReactivityScale.ofElement(ranked[0]));
    // Caesium and francium share the top of the alkali metals; any other tie is one the scale cannot settle.
    if (!next || (ranked.indexOf(next) > 1 && ranked[0].series !== 'AlkaliMetal')) return null;
    const name = (e) => this.display(e, e.key);
    this.state.focusElement = ranked[0].key;
    return this.reply(strings.get('ai_reactivity_more', name(ranked[0]), name(next)), 'Reactivity', [], null, this.suggestions(strings, null));
  }
  /** A question one of the guides asks, a sum or an everyday conversion; everything else goes on to the engine. */
  guide(message, strings) {
    const sum = guideMaths(message, strings) ?? everydayUnits(message, strings);
    if (sum != null) return this.reply(sum, 'Guide', [], null, this.suggestions(strings, null));
    const found = this.guides()?.match(message);
    // The right option of a guide's quiz is a few words; an explanation of the same question says more.
    if (!found || (found.kind !== 'ask' && this.engineFor(strings.language).isListed(message))) return null;
    const open = { label: strings.get('ai_guide_read', found.title), target: 'Guide', args: { id: `post-${found.id}` } };
    const text = found.kind === 'ask' ? found.a : `${strings.get('ai_guide_from', found.title)} **${found.a}**`;
    return this.reply(text, 'Guide', [open], null, this.suggestions(strings, null));
  }
  quiz(message, strings) {
    const n = TextMatching.normalizeForLookup(message);
    if (QuizRun.asksForReview(n)) return this.review(strings);
    const run = this.quizRun;
    if (run) {
      if (QuizRun.stops(n)) {
        this.quizRun = null;
        const stopped = strings.get('ai_quiz_run_stopped', run.correct, run.index, run.xp);
        const quiz = { lead: '', verdict: null, verdictText: null, gainedXp: 0, index: run.index, total: run.questions.length, question: null, options: [], answer: null, correct: run.correct, xp: run.xp, summary: stopped, answered: run.index };
        return { ...this.reply(stopped, 'Personality', [], null, this.suggestions(strings, null)), quiz };
      }
      const choice = QuizRun.choice(n, run.questions[run.index].alternatives);
      if (choice != null) return this.answerRun(run, choice, strings);
      this.quizRun = null;
    }
    const pending = this.state.pendingQuizAnswer;
    if (ElementQuiz.looksLikeAnAnswer(n, pending) && !ElementQuiz.asks(n)) {
      const guess = this.resolve(message, 1);
      const namesTheAnswer = n.toLowerCase().includes(pending.toLowerCase());
      if (!guess.length && !namesTheAnswer) return null;
      const answer = this.store.element(pending);
      const verdict = ElementQuiz.judge(n, pending, guess.length ? guess[0].key : null, answer ? this.display(answer, pending) : pending, strings);
      this.state.pendingQuizAnswer = null;
      return this.reply(verdict, 'Personality', [], null, this.suggestions(strings, null));
    }
    if (!ElementQuiz.asks(n)) return null;
    const started = this.startRun(message, n, strings);
    if (started) return started;
    const question = ElementQuiz.ask(this.store.elements, this.random, strings);
    if (!question) return this.reply(strings.get('ai_quiz_no_start'), 'Personality', [], null, this.suggestions(strings, null));
    this.state.pendingQuizAnswer = question.about.key;
    return this.reply(question.text, 'Personality', [], null, this.suggestions(strings, null));
  }
  reactions(message, strings) {
    const n = TextMatching.normalizeForLookup(message);
    if (!ElementReactions.asks(n)) return null;
    const records = orderBy(this.resolve(message, 2), (m) => n.indexOf(TextMatching.normalizeForLookup(m.matched))).map((m) => this.store.element(m.key)).filter(Boolean);
    if (!records.length && this.state.focusElement != null) {
      const f = this.store.element(this.state.focusElement);
      if (f) records.push(f);
    }
    const text = ElementReactions.answer(records, n, strings, (e) => this.display(e, e.key));
    if (text == null) return null;
    this.state.focusElement = records[0].key;
    this.profile.track(records[0].key);
    return this.reply(text, 'Personality', [], null, this.suggestions(strings, null));
  }
  similarity(message, strings) {
    const n = TextMatching.normalizeForLookup(message);
    if (!ElementSimilarity.asks(n)) return null;
    const named = this.resolve(message, 1);
    const key = named.length ? named[0].key : this.state.focusElement;
    const target = key == null ? null : this.store.element(key);
    const text = ElementSimilarity.answer(target, this.store.elements, strings, (e) => this.display(e, e.key));
    if (target) {
      this.state.focusElement = target.key;
      this.profile.track(target.key);
    }
    return this.reply(text, 'Personality', [], null, this.suggestions(strings, null));
  }
  overview(message, strings, language) {
    const n = TextMatching.normalizeForLookup(message);
    if (ElementNarrative.detect(n) != null) return null;
    const named = this.resolve(message, 2);
    if (named.length !== 1) return null;
    const key = named[0].key;
    const without = n.replaceAll(TextMatching.normalizeForLookup(named[0].matched), ' ');
    if (TextMatching.splitQueryTokens(without).filter((t) => t.trim() && !OPENING_FRAMES.includes(t) && !ElementOverview.isFullWord(t)).length !== 0) return null;
    const element = this.store.element(key);
    if (!element) return null;
    const text = ElementOverview.of(element, this.display(element, key), language, strings, this.retrieval.localized(language), { full: ElementOverview.asksForEverything(n), random: this.random, entitlements: this.entitlements() });
    if (text == null) return null;
    this.state.focusElement = key;
    this.profile.track(key);
    this.state.noteShared(key, ['atomic_mass']);
    const tile = this.tileFor(element, key, language);
    return { ...this.reply(text, 'Personality', [], null, this.suggestions(strings, null)), tile, tiles: [tile] };
  }
  moreInfo(message, strings, language) {
    const n = TextMatching.normalizeForLookup(message);
    const goOn = FuzzyMatch.isAffirmative(message) && this.state.sharedFieldIds.length > 0;
    if (!ElementMoreInfo.asks(n) && !goOn) return null;
    let key;
    if (goOn) key = this.state.focusElement;
    else {
      const named = this.resolve(message, 1);
      key = named.length ? named[0].key : this.state.focusElement;
    }
    if (key == null) return null;
    const element = this.store.element(key);
    if (!element) return null;
    const next = ElementMoreInfo.next(ElementMoreInfo.candidatesFor(element), (id) => this.state.hasShared(key, id), this.state.sharedFieldIds[this.state.sharedFieldIds.length - 1] ?? null, this.random);
    if (next == null) {
      let done = strings.get('ai_covered_all', this.display(element, key));
      const extra = this.fact(strings);
      if (extra != null) done += '\n\n' + extra;
      return this.reply(strings.get('ai_encouragement') + ' ' + done, 'Personality', [], null, this.suggestions(strings, null));
    }
    const answer = this.engineFor(language).fieldAnswerFor(key, next);
    if (!answer) return null;
    this.state.focusElement = key;
    this.state.noteShared(key, [next]);
    this.profile.track(key);
    return this.reply(answer.text, 'Engine', answer.actions, answer.cards, this.suggestions(strings, null));
  }
  narrative(message, strings, language) {
    const n = TextMatching.normalizeForLookup(message);
    const topic = ElementNarrative.detect(n);
    if (topic == null) return null;
    const named = this.resolve(message, 1);
    const key = named.length ? named[0].key : this.state.focusElement;
    if (key == null) return null;
    const element = this.store.element(key);
    if (!element) return null;
    const desc = recValue(element, 'description');
    const text = ElementNarrative.answer(topic, desc.kind === 'text' ? desc.raw : null, this.display(element, key), language, strings, show(element, 'discovered_by'), show(element, 'year_discovered'));
    if (text == null) return null;
    this.state.focusElement = key;
    this.profile.track(key);
    // "…but standard safety says:" is followed by what it says.
    const safety = topic === 'Biological' && text === ElementNarrative.noBiology(this.display(element, key), strings) ? this.engineFor(language).answerFor('Safety', key) : null;
    if (safety) return this.reply(`${text}\n\n${safety.text}`, 'Engine', safety.actions, safety.cards, this.suggestions(strings, null));
    return this.reply(text.replace(/[:：]+$/, ''), 'Personality', [], null, this.suggestions(strings, null));
  }
  startRun(message, n, strings) {
    const request = QuizRun.request(n);
    const scope = this.quizScope(message);
    const bare = scope == null && !request.explicitCount && !QuizRun.namesATopic(request);
    const ctx = new GeneratorContext(this.store, this.retrieval.localized(this.state.activeLanguage), strings, 'medium', this.random, scope);
    const questions = QuizRun.questions(ctx, request);
    // A bare "quiz me" is a run over the whole table; the single question is only its fallback.
    if (!questions.length && bare) return null;
    if (!questions.length) return this.reply(strings.get('ai_quiz_run_none'), 'Personality', [], null, this.suggestions(strings, null));
    const run = { questions, scope, index: 0, correct: 0, xp: 0 };
    this.quizRun = run;
    this.state.pendingQuizAnswer = null;
    const intro = scope == null ? strings.get('ai_quiz_run_start_all', questions.length) : strings.get('ai_quiz_run_start_scoped', questions.length, this.scopeLabel(scope, strings));
    return this.startReply(run, intro, strings);
  }
  startReply(run, intro, strings) {
    return { ...this.reply(`${intro}\n\n${this.runQuestion(run, strings)}`, 'Personality', [], null, run.questions[0].alternatives), quiz: this.questionView(run, intro, null, null, 0) };
  }
  quizScope(message) {
    const filters = OperatorExtractor.extract(message).subsetFilters;
    const keys = filters.length ? new Set(this.store.elements.filter((e) => filters.every((f) => filterMatches(f, e, this.store))).map((e) => e.key)) : new Set(this.resolve(message, 4).map((m) => m.key));
    return keys.size ? keys : null;
  }
  scopeLabel(scope, strings) {
    return scope.size <= 3 ? orderBy([...scope].map((k) => this.store.element(k)).filter(Boolean), (e) => e.atomicNumber).map((e) => this.display(e, e.key)).join(', ') : strings.get('ai_quiz_run_scope_count', scope.size);
  }
  runQuestion(run, strings) {
    return strings.get('ai_quiz_run_question', run.index + 1, run.questions.length, run.questions[run.index].question);
  }
  studying() {
    return this.study != null && this.entitlements().allows('Pro');
  }
  review(strings) {
    if (!this.studying()) return this.reply(strings.get('ai_study_locked'), 'Personality', [], null, this.suggestions(strings, null));
    const questions = [];
    for (const key of this.study.due()) {
      const at = key.indexOf(':');
      const generator = at > 0 ? GENERATORS.get(key.slice(0, at)) : null;
      if (!generator || at === key.length - 1) continue;
      const ctx = new GeneratorContext(this.store, this.retrieval.localized(this.state.activeLanguage), strings, 'medium', this.random, new Set([key.slice(at + 1)]));
      const question = generator.generate(ctx, 1)[0];
      if (question) questions.push(question);
    }
    if (!questions.length) return this.reply(strings.get('ai_study_none'), 'Personality', [], null, this.suggestions(strings, null));
    const run = { questions, scope: null, index: 0, correct: 0, xp: 0 };
    this.quizRun = run;
    this.state.pendingQuizAnswer = null;
    return this.startReply(run, strings.get('ai_study_start', questions.length), strings);
  }
  answerRun(run, pick, strings) {
    const question = run.questions[run.index];
    const right = pick === question.correctAnswer;
    // Every answer in a run reviews its card, whether the run is a review or a quiz (roadmap 2.6).
    if (this.studying() && question.category && question.subjectKey) this.study.record(question.category, question.subjectKey, right);
    const gained = right ? this.withXpBonus(question.baseXp) : 0;
    let verdict;
    if (right) {
      run.correct++;
      run.xp += gained;
      this.onXp(gained);
      verdict = strings.get('ai_quiz_run_right', gained);
    } else verdict = strings.get('ai_quiz_run_wrong', question.correctAnswer);
    const judged = right ? 'RIGHT' : 'WRONG';
    run.index++;
    if (run.index >= run.questions.length) {
      this.quizRun = null;
      const done = strings.get('ai_quiz_run_done', run.correct, run.questions.length, run.xp);
      const quiz = { lead: '', verdict: judged, verdictText: verdict, gainedXp: gained, index: run.questions.length, total: run.questions.length, question: null, options: [], answer: question.correctAnswer, correct: run.correct, xp: run.xp, summary: done, answered: run.questions.length };
      return { ...this.reply(`${verdict}\n\n${done}`, 'Personality', [], null, this.suggestions(strings, null)), quiz };
    }
    return { ...this.reply(`${verdict}\n\n${this.runQuestion(run, strings)}`, 'Personality', [], null, run.questions[run.index].alternatives), quiz: this.questionView(run, '', judged, verdict, gained) };
  }
  /** The run's current question as the chat draws it (QuizView), after the verdict on the pick before, if any. */
  questionView(run, lead, verdict, verdictText, gainedXp) {
    const current = run.questions[run.index];
    return { lead, verdict, verdictText, gainedXp, index: run.index, total: run.questions.length, question: current.question, options: current.alternatives, answer: current.correctAnswer, correct: run.correct, xp: run.xp, summary: null, answered: run.index };
  }
  /** The tile an overview of `element` is drawn with, in the reader's language (ElementTile). */
  tileFor(element, key, language) {
    const localized = this.retrieval.localized(language)?.elements.get(key);
    const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const facts = [];
    const mass = recQuantity(element, 'atomic_mass')?.value;
    if (mass != null) facts.push(`${Number(mass.toFixed(mass >= 100 ? 2 : 3))} u`);
    if (localized?.phase) facts.push(upper(localized.phase));
    return { key, atomicNumber: element.atomicNumber, symbol: element.symbol, name: this.display(element, key), series: element.series, seriesLabel: localized?.seriesName ? upper(localized.seriesName) : '', facts };
  }
  personality(message, strings, language, engineDecline) {
    const n = TextMatching.normalizeForLookup(message);
    const alone = TextMatching.splitQueryTokens(n).filter((t) => t.trim()).join(' ');
    if (BARE_GREETINGS.includes(alone) || mentionsList(n, GREETINGS)) return this.reply(this.personalGreeting(strings) ?? strings.get('ai_greeting'), 'Personality', [], null, this.suggestions(strings, null));
    if (mentionsList(n, THANKS)) return this.reply(strings.get('ai_encouragement'), 'Personality', [], null, this.suggestions(strings, null));
    if (mentionsList(n, FACT_WORDS)) {
      const fact = this.fact(strings);
      if (fact != null) return this.reply(fact, 'Personality', [], null, this.suggestions(strings, null));
    }
    const feature = BARE_HELP.some((w) => alone === w || n.trim() === w) ? 'ai_feature_capabilities' : AppFeatures.resolve(n);
    if (feature) return this.reply(strings.get(feature), 'Personality', [], null, this.suggestions(strings, null));
    return this.decline(language, engineDecline ?? 'NoMatch');
  }
  personalGreeting(strings) {
    const key = this.profile.favourite;
    if (key == null || !strings.has('ai_personalized_greeting_fav')) return null;
    return strings.get('ai_personalized_greeting_fav', this.displayKey(key));
  }
  fact(strings) {
    const shipped = strings.array('ai_facts');
    const derived = (this.dataFacts ??= new DataFacts(this.store)).extremes();
    const total = shipped.length + derived.length;
    if (!total) return null;
    const p = this.random.next(total);
    return p < shipped.length ? shipped[p] : DataFacts.render(derived[p - shipped.length], strings, this.retrieval.localized(this.state.activeLanguage));
  }
  decline(language, reason) {
    const strings = this.stringsFor(language);
    return this.reply(strings.get('ai_no_data'), 'Declined', [], null, this.suggestions(strings, null), null, reason);
  }
  suggestions(strings, plan) {
    // What to go on with is offered once, after the last of several answers.
    if (this.isPart) return [];
    const engine = this.engineFor(strings.language);
    const followUps = new FollowUps(this.store, (chip) => engine.wouldAnswer(chip, this.state), this.displayKey, (key) => engine.nextQuestions(key));
    const fitted = plan ? followUps.after(plan, strings, MAX_SUGGESTIONS) : [];
    const subject = (plan ? elementKeys(plan)[0] : null) ?? this.state.focusElement;
    let fixed;
    if (subject != null) {
      const name = this.displayKey(subject);
      fixed = strings.array('ai_suggest_element').map((t) => javaFormat(t, [name]));
    } else fixed = [...strings.array('ai_suggest_general'), ...strings.array('ai_suggest_tools').slice(0, 1)];
    const fresh = fixed.filter((c) => !plan || !followUps.repeats(c, plan));
    return distinct([...fitted, ...fresh]).slice(0, MAX_SUGGESTIONS);
  }
  engineFor(language) {
    const current = this.entitlements();
    if (!current.equals(this.builtWith)) {
      this.engines.clear();
      this.builtWith = current;
    }
    let engine = this.engines.get(language);
    if (!engine) {
      engine = new AiEngine(this.store, this.retrieval.datasets, this.retrieval.localized(language), this.stringsFor(language), this.retrieval.resolver(language), this.retrieval.retriever(language), current, this.cardPolicy, this.retrieval.explanations(language));
      this.engines.set(language, engine);
    }
    return engine;
  }
  focusOn(key) {
    if (key && key.trim()) this.state.focusElement = key.toLowerCase();
  }
  openedFrom(screen, key = null) {
    this.screen = screen;
    this.focusOn(key);
  }
  openingSuggestions() {
    const strings = this.stringsFor(this.state.activeLanguage);
    const general = this.suggestions(strings, null);
    const fromScreen = this.screen ? this.retrieval.screenChips.forScreen(this.screen, strings.language) : [];
    return distinct([...fromScreen, ...general]).slice(0, MAX_SUGGESTIONS);
  }
  reset() {
    this.state.clear();
    this.quizRun = null;
  }
}
