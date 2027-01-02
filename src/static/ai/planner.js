// Ask Atomic, the query planner: the port of the Windows app's Atomic.Core/Ai/Nlu/QueryPlanner.cs and
// QueryPlanner.Support.cs. Every branch proposes a typed plan; the Arbiter picks one.
import { jre, matchesOf, isHan, orderBy, desc, distinct, numberText, trimChars } from './text.js';
import { FIELD_BY_ID, fieldsInCategory, ChemistryMath, MOLE_QUANTITY, EquationBalancer, ARROW, AcidBase, isMissing, recValue, recQuantity, parseDouble } from './data.js';
import { plan, withPlan, Ent, F, CALCULATIONS, elementKeys as keysOf } from './plan.js';
import { TextMatching, Tokenizer, saltsOf } from './retrieval.js';
import { OperatorExtractor, QuantityScanner, Morphology, Speller, Arbiter, hasOperatorEvidence } from './nlu.js';
import * as Lexicon from './lexicon.js';

const units = (s) => s.split('');
const isDigitU = (c) => /^\p{Nd}$/u.test(c);

export const CONFIDENCE_THRESHOLD = 0.7;
const MIN_DATASET_COVERAGE = 0.75;
const DEFAULT_LIST_LIMIT = 10;
const DEFAULT_ISOTOPE_LIMIT = 8;
const TREND_PREFIX = 'Periodic trend: ';
const STRUCTURAL_FIELDS = new Set(['atomic_number', 'period', 'group_number', 'protons', 'electrons']);
const DIMENSION_FIELDS = { group: 'group_number', period: 'period', block: 'block', series: 'series' };
export const CRUST_SIBLINGS = { abundance_earth_crust: 'abundance_crustal_rocks', abundance_crustal_rocks: 'abundance_earth_crust' };
const FAMILY_WORDS = ['properties', 'egenskaper', 'eigenschaften', 'propriedades', 'propiedades', 'proprietes', 'proprieta', 'eienskappe', 'katangian', 'गुण', 'خواص', '性质'];
const RESERVOIR_WORDS = [
  'crust', 'soil', 'urban', 'sea water', 'seawater', 'ocean', 'rock', 'sun', 'solar', 'meteorite', 'human body', 'in the body',
  'jordskorpan', 'jord', 'havsvatten', 'berg', 'solen', 'solsystem', 'meteoriter', 'manniskokroppen', 'kroppen',
  'erdkruste', 'boden', 'meerwasser', 'gestein', 'sonne', 'sonnensystem', 'meteoriten', 'korper', 'corteza', 'agua de mar', 'cuerpo',
  'croute', 'eau de mer', 'corps', '地壳', '海水', '人体',
];
const UNCOMPARABLE_ASPECTS = ['reactivity', 'reactive', 'application', 'applications', 'uses', 'used for'];
export const DEFAULT_COMPARISON_FIELDS = ['atomic_number', 'atomic_mass', 'density', 'melting_point', 'electronegativity'];
const IMPLICIT_SUPERLATIVES = [
  ['tat', 'density'], ['tatt', 'density'], ['piu denso', 'density'], ['mais denso', 'density'], ['densidad', 'density'],
  ['pinakadensidad', 'density'], ['ghana', 'density'], ['kasif', 'density'], ['elektronegativt', 'electronegativity'],
  ['elektronegativ', 'electronegativity'], ['densest', 'density'], ['heaviest', 'atomic_mass'], ['lightest', 'atomic_mass'],
  ['hardest', 'mohs_hardness'], ['softest', 'mohs_hardness'], ['hottest', 'melting_point'], ['tatast', 'density'],
  ['tyngst', 'atomic_mass'], ['lattast', 'atomic_mass'], ['dichteste', 'density'], ['schwerste', 'atomic_mass'],
  ['mas denso', 'density'], ['mas pesado', 'atomic_mass'], ['plus dense', 'density'], ['plus lourd', 'atomic_mass'],
  ['最密', 'density'], ['最重', 'atomic_mass'],
];

const NUCLIDE = jre('([\\p{L}\\p{M}]{1,20})\\s*[-\\s]\\s*(\\d{1,3})', 'gu');
const GRAMS = jre('([\\d.]+)\\s*(?:g|gram|grams|gm|gramm|gramme|grammes)\\b', 'g');
const FORMULA = jre('\\b([A-Za-z][A-Za-z0-9()]{1,15})\\b', 'g');
const MOLAR_MASS_GIVEN = /(\d+(?:[.,]\d+)?)\s*g\s*\/\s*mol/iu;
const NUMBER_AFTER = /(\d+(?:[.,]\d+)?)/u;
const ELEMENT_AMOUNT = /(\d+(?:[.,]\d+)?)\s*(?:%|g(?![\p{L}/])|grams?(?![\p{L}])|gramm(?![\p{L}])|grammes?(?![\p{L}])|gramos?(?![\p{L}])|grammi(?![\p{L}])|gramas?(?![\p{L}]))/gu;
const ELEMENT_THEN_PERCENT = /([\p{L}\p{M}]+)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*%/gu;
const SPECIES_AMOUNT = /(\d+(?:[.,]\d+)?)\s*(g(?![\p{L}/])|grams?(?![\p{L}])|gramm(?![\p{L}])|grammes?(?![\p{L}])|gramos?(?![\p{L}])|grammi(?![\p{L}])|gramas?(?![\p{L}])|mol(?:es|s|i)?(?![\p{L}/]))/giu;
const WORD_PATTERN = /[\p{L}\p{M}]+/gu;
const TOKEN_PATTERN = /\S+/gu;
const SYMBOL_PATTERN = /^[A-Z][a-z]?$/;
const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const ION_CHARGE_AFTER = jre('(?<![A-Za-z])([A-Z][a-z]?)\\s?\\^?([1-7]|[¹²³⁴⁵⁶⁷])?\\s?([+⁺]|[-−⁻])(?![A-Za-z0-9>])');
const ION_SIGN_FIRST = jre('(?<![A-Za-z])([A-Z][a-z]?)([+\\-−])([1-7])(?![A-Za-z0-9])');
const WHITESPACE = jre('\\s+');

const COMPARATIVE_ADJ_BY_LENGTH = orderBy([...Lexicon.COMPARATIVE_ADJECTIVES], desc((e) => e[0].length));
const NEIGHBOUR_WORDS_BY_LENGTH = orderBy([...Lexicon.NEIGHBOUR_WORDS], desc((e) => e[0].length));
const CATEGORY_WORDS_BY_LENGTH = orderBy([...Lexicon.CATEGORY_WORDS], desc((e) => e[0].length));
const EXPLANATION_TOPICS_BY_LENGTH = orderBy([...Lexicon.EXPLANATION_TOPICS], desc((e) => e[0].length));

const decimal = (t) => parseDouble(t.replace(',', '.'));
const regexEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function mentionsAny(normalized, phrases) {
  for (const p of phrases) {
    if (p.includes(' ') || units(p).some((c) => c.charCodeAt(0) > 0x2000)) {
      if (normalized.includes(p)) return true;
      continue;
    }
    if (TextMatching.containsWord(normalized, p)) return true;
    if (p.length < 5) continue;
    if (TextMatching.splitQueryTokens(normalized).some((w) => w.length > p.length && w.length - p.length <= 3 && w.startsWith(p))) return true;
  }
  return false;
}
export const longestComparativeAdjective = (n) => COMPARATIVE_ADJ_BY_LENGTH.find(([k]) => TextMatching.containsWord(n, k)) ?? null;
export function neighbourDirection(n) {
  for (const [w, d] of NEIGHBOUR_WORDS_BY_LENGTH) if (n.includes(w)) return d;
  return null;
}
export function categoryIn(n) {
  for (const [w, c] of CATEGORY_WORDS_BY_LENGTH) if (n.includes(w)) return c;
  return null;
}
export function inferSortField(raw) {
  const q = TextMatching.normalizeForLookup(raw);
  for (const [w, f] of IMPLICIT_SUPERLATIVES) if (q.includes(w)) return f;
  return null;
}
export const unsupportedAspects = (n) => UNCOMPARABLE_ASPECTS.filter((a) => n.includes(a));
const asksWhy = (n) => Lexicon.WHY_WORDS.some((w) => n.startsWith(w + ' ') || n.includes(' ' + w + ' ') || (units(w).some((c) => c > ' ') && n.includes(w)));
const carriesADegreeWord = (n) => mentionsAny(n, Lexicon.AMBIGUOUS_DEGREE);
const asksForAFamily = (n) => FAMILY_WORDS.some((w) => n.includes(w));
const abundanceFamilyQuestion = (n) => categoryIn(n) === 'Abundance' && !RESERVOIR_WORDS.some((w) => n.includes(w));
const readsAsFollowUp = (n, limit = 5) => n.trim().split(WHITESPACE).filter(Boolean).length <= limit;
const asksWhatAbout = (n) => Lexicon.WHAT_ABOUT_FRAMES.some((f) => n.includes(f));
const namesOneSubject = (n) => !Lexicon.PLURAL_ANAPHORS.some((a) => TextMatching.containsWord(n, a)) && Lexicon.ANAPHORS.some((a) => TextMatching.containsWord(n, a));
const asksForIsotopes = (n) => Lexicon.ISOTOPE_WORDS.some((w) => TextMatching.containsWord(n, w));
function namesOnlyAFamily(n, ops, hasElement) {
  if (hasElement) return false;
  if (Lexicon.ANAPHORS.some((a) => TextMatching.containsWord(n, a))) return false;
  if (!ops.subsetFilters.length) return false;
  if (ops.aggregation !== 'None' || ops.superlativeDescending != null) return false;
  // "Elements in period 4": a group or a period by its number needs the word for elements beside it.
  const numbered = ops.subsetFilters.some((f) => f.type === 'InGroup' || f.type === 'InPeriod') && mentionsAny(n, Lexicon.ELEMENT_WORDS);
  return TextMatching.splitQueryTokens(n).filter((t) => t.trim()).length <= (numbered ? 8 : 3);
}
function previousPair(state) {
  if (state.lastResultKeys.length >= 2) return state.lastResultKeys;
  const recent = state.recentElements.slice(0, 2);
  return recent.length === 2 ? recent : null;
}
const numericFieldOrNull = (id) => (id != null && FIELD_BY_ID.get(id)?.kind === 'Numeric' ? id : null);
const decline = (rawQuery, reason) => plan('Unknown', { confidence: 0, rawQuery, declined: reason });
const namesACompareVerb = (n) => Lexicon.COMPARE.some((w) => n.includes(w) && ![...Lexicon.COMPARATIVE_ADJECTIVES.keys()].some((a) => w.includes(a)));
const margin = (p) => (p.limit === 3 ? ['margin'] : []);
const dimensionOf = (word) => [...Lexicon.SET_DIMENSIONS].find(([k]) => word.startsWith(k) && word.length - k.length <= 3)?.[1] ?? null;
function setDimension(n) {
  const words = TextMatching.splitQueryTokens(n);
  for (const det of Lexicon.SET_DETERMINERS) {
    if (units(det).some(isHan)) {
      for (const [name, dim] of Lexicon.SET_DIMENSIONS) if (n.includes(det + name)) return dim;
      continue;
    }
    const parts = det.split(' ');
    for (let at = 0; at <= words.length - parts.length - 1; at++) {
      if (parts.every((p, i) => words[at + i] === p)) {
        const found = dimensionOf(words[at + parts.length]);
        if (found != null) return found;
      }
    }
  }
  if (!Lexicon.SAME_AS_WORDS.some((w) => n.includes(w))) return null;
  return words.map(dimensionOf).find((d) => d != null) ?? [...Lexicon.SET_DIMENSIONS].find(([k]) => k.length <= 2 && n.includes(k))?.[1] ?? 'group';
}
function setFilter(dim, ref) {
  switch (dim) {
    case 'group': return ref.groupNumber != null ? F.inGroup(ref.groupNumber) : F.inSeries([ref.series]);
    case 'period': return F.inPeriod(ref.period);
    case 'block': return F.inBlock(ref.block);
    case 'series': return F.inSeries([ref.series]);
    default: return null;
  }
}
const longEnoughForDataset = (n) => (Tokenizer.isUnspacedScript(n) ? units(n).filter(isHan).length >= 4 : TextMatching.splitQueryTokens(n).length >= 3);
function datasetQuery(normalized) {
  let text = normalized;
  for (const [phrase, english] of Lexicon.DATASET_GLOSS) {
    if (!TextMatching.containsWord(text, phrase)) continue;
    text = units(phrase).some((c) => c > ' ')
      ? text.replaceAll(phrase, ` ${english} `)
      : text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${regexEscape(phrase)}(?![\\p{L}\\p{N}])`, 'gu'), english.replace(/\$/g, '$$$$'));
  }
  return text;
}
function withDatasetGloss(raw, normalized) {
  const glosses = distinct([...Lexicon.DATASET_GLOSS].filter(([k]) => TextMatching.containsWord(normalized, k)).map(([, v]) => v));
  return glosses.length === 0 ? raw : raw + ' ' + glosses.join(' ');
}
function ionIn(raw) {
  const after = ION_CHARGE_AFTER.exec(raw);
  if (after) {
    const digits = units(after[2] ?? '').map((c) => {
      const i = SUPERSCRIPT_DIGITS.indexOf(c);
      return i >= 0 ? String(i) : c;
    }).join('');
    const size = /^\d+$/.test(digits) ? parseInt(digits, 10) : 1;
    const sign = after[3] === '+' || after[3] === '⁺' ? 1 : -1;
    return { symbol: after[1], charge: sign * size };
  }
  const first = ION_SIGN_FIRST.exec(raw);
  if (first) return { symbol: first[1], charge: (first[2] === '+' ? 1 : -1) * parseInt(first[3], 10) };
  return null;
}

export class QueryPlanner {
  constructor(store, datasets, entities, fields, retriever, explanations = null) {
    Object.assign(this, { store, datasets, entities, fields, retriever });
    this.explanations = explanations ?? { forTopic: () => null, forTrend: () => null, byKey: () => null, all: [] };
    this.morphology = new Morphology(fields);
    this._speller = null;
  }
  get speller() {
    return (this._speller ??= Speller.build(this.entities.nameWords(), this.fields.aliasWords()));
  }
  get threshold() {
    return CONFIDENCE_THRESHOLD;
  }
  atomicMassOf = (symbol) => recQuantity(this.store.bySymbol(symbol) ?? { values: new Map() }, 'atomic_mass')?.value ?? null;

  /** The explanation that lists `query` as one of its questions: an answer written for the question itself. */
  listedPlan(query) {
    const ex = this.explanations.forQuestion?.(query);
    if (!ex) return null;
    // A term the app's tables define too is answered from its row, and the explanation says more about it.
    const row = ex.row != null ? this.datasets.byKey(ex.row) : null;
    if (row) return plan('DatasetLookup', { entities: [Ent.datasetRow(row.dataset, row.id)], literal: ex.key, confidence: 0.95, rawQuery: query, evidence: [`question of ${ex.key}`] });
    const about = ex.about != null && this.store.element(ex.about) ? [Ent.element(ex.about)] : [];
    return plan('Explanation', { entities: about, literal: ex.key, confidence: 0.95, rawQuery: query, evidence: [`question of ${ex.key}`] });
  }

  plan(query, state) {
    const listed = this.listedPlan(query);
    if (listed) return listed;
    const p = this.planWords(query, state);
    if (p.declined !== 'NoMatch') return p;
    const corrected = this.speller.correct(query);
    if (corrected === query) return p;
    const second = this.planWords(corrected, state);
    const answered = second.intent !== 'Unknown' && second.intent !== 'DatasetLookup' && second.confidence >= CONFIDENCE_THRESHOLD;
    return answered ? withPlan(second, { evidence: [...second.evidence, 'spelling: ' + corrected] }) : p;
  }
  planWords(query, state) {
    return Arbiter.pick(this.proposals(query, state)).plan;
  }

  proposals(query, state) {
    const proposals = [];
    let said = null;
    const propose = (branch, p, cues = []) => proposals.push({ branch, plan: withPlan(p, { evidence: [...p.evidence] }), uses: Arbiter.uses(p, said, cues) });
    const rawQuery = this.morphology.expand(query);
    const normalized = TextMatching.normalizeForLookup(rawQuery);

    this.earlyDecline(rawQuery, normalized, state, (b, p) => propose(b, p));

    const asksForSteps = mentionsAny(normalized, Lexicon.STEPS_WORDS);
    const calculation = this.calculationPlan(rawQuery, normalized);
    if (calculation) propose('Calculation', asksForSteps ? withPlan(calculation, { showSteps: true }) : calculation);
    if (asksForSteps && state.lastPlan && CALCULATIONS.has(state.lastPlan.intent)) {
      propose('ShowSteps', withPlan(state.lastPlan, { showSteps: true, evidence: [...state.lastPlan.evidence, 'steps of the previous answer'] }));
    }

    let operators = OperatorExtractor.extract(rawQuery);
    let elementMatches = this.entities.resolveAll(rawQuery, 4);
    let fieldMatches = this.fields.resolveAll(rawQuery, 3);
    const evidence = [];
    // The 4 of "period 4" is the period, not beryllium.
    const setNumbers = operators.subsetFilters.map((f) => (f.type === 'InPeriod' ? f.period : f.type === 'InGroup' ? f.group : null)).filter((x) => x != null);
    elementMatches = elementMatches.filter((m) => !setNumbers.some((x) => m.matched === String(x)));

    const dimension = setDimension(normalized);
    const referenceKey = dimension != null ? elementMatches[0]?.key ?? state.focusElement : null;
    const reference = referenceKey != null ? this.store.element(referenceKey) : null;
    const sf = reference ? setFilter(dimension, reference) : null;
    if (sf) {
      const asksForMembers = operators.superlativeDescending == null && operators.topN == null && operators.aggregation === 'None' && operators.comparators.length === 0 && operators.range == null;
      const excludes = (asksForMembers || operators.aggregation === 'Count') && mentionsAny(normalized, Lexicon.OTHER_WORDS);
      const filters = [sf];
      if (excludes) filters.push(F.excludes([reference.key]));
      evidence.push(`${dimension} of ${reference.key}` + (excludes ? ', without it' : ''));
      operators = { ...operators, subsetFilters: [...operators.subsetFilters, ...filters] };
      elementMatches = elementMatches.filter((m) => m.key !== reference.key);
      fieldMatches = fieldMatches.filter((m) => m.spec.id !== DIMENSION_FIELDS[dimension]);
      if (asksForMembers) {
        propose('SetOfAnElement', plan('FilterList', { fieldIds: fieldMatches.map((m) => m.spec.id), filters: operators.subsetFilters, limit: DEFAULT_LIST_LIMIT, confidence: 0.85, rawQuery, evidence }));
      }
    }

    const conversion = this.unitConvertPlan(rawQuery, operators);
    if (conversion) propose('UnitConvert', conversion);

    if (elementMatches.length === 0) {
      const compounds = this.entities.scanCompounds(rawQuery).compounds.filter((c) => !fieldMatches.some((f) => TextMatching.containsWord(TextMatching.normalizeForLookup(f.matched), c.surface)));
      // "Is NaCl soluble in water" is about the salt, not about the water.
      const salt = mentionsAny(normalized, Lexicon.SOLUBILITY_WORDS) ? [this.writtenCompound(rawQuery), ...compounds].find((c) => c?.cation != null) : null;
      const compound = salt ?? compounds[0];
      if (compound) {
        const cp = this.compoundPlan(rawQuery, normalized, compound, fieldMatches.length > 0);
        if (cp) propose('Compound', cp);
      } else if (fieldMatches.length === 0) {
        // "What is H2SO4": the compound is written instead of named.
        const written = this.writtenCompound(rawQuery);
        const cp = written ? this.compoundPlan(rawQuery, normalized, written, false, rawQuery.replaceAll(written.formula, ' ')) : null;
        if (cp) propose('Compound', cp);
      }
    }
    if (fieldMatches.length === 0 && Lexicon.NARRATIVE_INTENTS.some((w) => normalized.includes(w))) propose('NarrativeDecline', decline(rawQuery, 'Narrative'));
    if (Lexicon.ETYMOLOGY_INTENTS.some((w) => normalized.includes(w))) propose('EtymologyDecline', decline(rawQuery, 'Etymology'));

    const carriesOperator = operators.aggregation !== 'None' || operators.superlativeDescending != null || operators.comparators.length > 0 || operators.topN != null || operators.range != null;
    const continuesAThread = elementMatches.length === 0 && state.focusElement != null && readsAsFollowUp(normalized);
    const whyWithAnAnswer = carriesOperator && asksWhy(normalized) && this.explanationFor(rawQuery, normalized) != null;
    if (this.asksHowItWorks(normalized) || (!carriesOperator && !continuesAThread) || whyWithAnAnswer) {
      const ex = this.explanationPlan(rawQuery, normalized, elementMatches.length > 0);
      if (ex) propose('Explanation', ex);
    }

    // A comparison is of the elements in the order asked: "is tin denser than tungsten" is about tin.
    let elementKeys = TextMatching.inAskedOrder(rawQuery, elementMatches).map((m) => m.key);
    let fieldIds = fieldMatches.map((m) => m.spec.id);
    const rangesOverTable = operators.superlativeDescending != null || operators.topN != null || (operators.aggregation !== 'None' && fieldMatches.length === 0) || (operators.subsetFilters.length > 0 && operators.isListQuestion) || namesOnlyAFamily(normalized, operators, elementMatches.length > 0);

    let contributedNothing = false;
    if (elementKeys.length === 0 && !rangesOverTable) {
      const plural = Lexicon.PLURAL_ANAPHORS.some((a) => TextMatching.containsWord(normalized, a));
      const previousSet = previousPair(state);
      if (plural && previousSet && !asksForIsotopes(normalized)) {
        elementKeys = [...previousSet];
        evidence.push(`inherited ${previousSet.length} elements`);
      } else if ((fieldIds.length > 0 || this.continuesTheThread(normalized)) && state.focusElement != null && !this.asksForADefinition(normalized)) {
        elementKeys = [state.focusElement];
        evidence.push(`inherited element ${state.focusElement}`);
        contributedNothing = fieldIds.length === 0 && !hasOperatorEvidence(operators) && operators.ordinal == null && operators.rankOrdinal == null && !operators.isListQuestion;
      }
    }
    const statesItsOwnPredicate = elementKeys.length > 0 && operators.subsetFilters.length > 0;
    const elliptical = this.continuesTheThread(normalized) && !statesItsOwnPredicate && (elementKeys.length > 0 || operators.superlativeDescending != null || operators.aggregation !== 'None');
    if (fieldIds.length === 0 && state.lastFieldIds.length > 0 && elliptical && !contributedNothing) {
      fieldIds = [...state.lastFieldIds];
      evidence.push(`inherited field ${fieldIds[0]}`);
    }

    let subsetFilters = operators.subsetFilters;
    if (subsetFilters.length === 0) {
      const previous = state.lastPlan?.filters ?? [];
      const wantsASet = operators.aggregation !== 'None' || operators.superlativeDescending != null;
      if (previous.length > 0 && elementKeys.length === 0 && wantsASet && readsAsFollowUp(normalized)) {
        evidence.push(`inherited ${previous.length} filter(s)`);
        subsetFilters = previous;
      } else subsetFilters = [];
    }
    const comparatorFilters = fieldIds.length > 0 ? operators.comparators.map(([op, v]) => F.fieldCompare(fieldIds[0], op, v)) : [];
    const operatorsReadANumber = operators.comparators.length > 0 || operators.range != null || operators.topN != null || operators.subsetFilters.some((f) => f.type === 'InGroup' || f.type === 'InPeriod');
    const dedicatedWords = [...Lexicon.ISOTOPE_WORDS, ...Lexicon.SAFETY_WORDS, ...Lexicon.SPECTRUM_WORDS];
    const named = elementMatches.filter((m) => !(operatorsReadANumber && units(m.matched).every(isDigitU)));
    said = {
      elements: new Set(named.filter((m) => !named.some((o) => o.matched.length > m.matched.length && o.matched.toLowerCase().includes(m.matched.toLowerCase()))).map((m) => m.key)),
      fields: new Set(fieldMatches.filter((m) => !dedicatedWords.some((w) => TextMatching.containsWord(TextMatching.normalizeForLookup(m.matched), w))).map((m) => m.spec.id)),
      statistic: operators.aggregation !== 'None',
      unit: operators.targetUnit,
      inheritedFilters: operators.subsetFilters.length === 0 ? subsetFilters : [],
    };

    const comparativeCue = [...Lexicon.COMPARATIVE_ADJECTIVES.keys()].some((a) => normalized.includes(a)) || (fieldIds.length > 0 && mentionsAny(normalized, Lexicon.THAN_WORDS) && mentionsAny(normalized, Lexicon.ANAPHORS));
    if (elementMatches.length === 1 && state.focusElement != null && elementMatches[0].key !== state.focusElement && comparativeCue) {
      const pair = [state.focusElement, elementMatches[0].key];
      const against = comparativePlan(rawQuery, normalized, pair, fieldIds);
      if (against) {
        evidence.push('comparative against focus element');
        propose('ComparativeAgainstFocus', withPlan(against, { evidence: [...against.evidence, ...evidence] }), ['comparative', ...margin(against)]);
      }
      if (fieldIds.length > 0) {
        evidence.push('comparative against focus element');
        propose('ComparativeAgainstFocus', plan('Comparative', { entities: pair.map(Ent.element), fieldIds: [fieldIds[0]], targetUnit: operators.targetUnit ?? state.lastTargetUnit, confidence: 0.8, rawQuery, evidence }), ['comparative']);
      }
    }

    const recentPair = previousPair(state);
    if (elementMatches.length === 0 && recentPair && operators.comparators.length === 0 && operators.subsetFilters.length === 0) {
      const adjective = longestComparativeAdjective(normalized);
      const comparativeField = fieldIds[0] ?? adjective?.[1][0] ?? state.lastFieldIds[0] ?? null;
      const wantsTheMargin = Lexicon.MARGIN_WORDS.some((w) => normalized.includes(w));
      const ellipticalSuperlative = operators.superlativeDescending != null && !mentionsAny(normalized, Lexicon.ELEMENT_WORDS);
      const comparesThePair = recentPair.length === 2 && state.lastResultKeys.length <= 2 && operators.subsetFilters.length === 0 && (carriesADegreeWord(normalized) || ellipticalSuperlative);
      const asksSomethingElse = Lexicon.ISOTOPE_WORDS.some((w) => TextMatching.containsWord(normalized, w));
      const readsAsComparison = !asksSomethingElse && (operators.superlativeDescending == null || comparesThePair) &&
        (adjective != null || wantsTheMargin || (comparesThePair && operators.superlativeDescending != null) ||
          (fieldIds.length > 0 && !namesOneSubject(normalized) && Lexicon.SELECTIVE.some((w) => TextMatching.containsWord(normalized, w))));
      if (comparativeField != null && readsAsComparison) {
        evidence.push('comparative over the previous answer');
        propose('ComparativeOverPrevious', plan('Comparative', { entities: recentPair.slice(0, 2).map(Ent.element), fieldIds: [comparativeField], targetUnit: operators.targetUnit ?? state.lastTargetUnit, confidence: 0.8, rawQuery, evidence }), ['comparative']);
      }
    }

    const withoutCompareVerbs = Lexicon.COMPARE.reduce((acc, v) => (v.length > 1 ? acc.replaceAll(v, ' '.repeat(v.length)) : acc), normalized);
    const marksAComparison = carriesADegreeWord(normalized) || mentionsAny(withoutCompareVerbs, Lexicon.THAN_WORDS);
    if (elementKeys.length === 2 && fieldIds.length > 0 && marksAComparison && operators.comparators.length === 0 && operators.subsetFilters.length === 0) {
      const explicit = comparativePlan(rawQuery, normalized, elementKeys, fieldIds);
      if (explicit) {
        evidence.push(`comparative ${fieldIds.join(', ')}`);
        propose('PeriphrasticComparative', withPlan(explicit, { evidence: [...explicit.evidence, ...evidence] }), ['comparative', ...margin(explicit)]);
      }
      evidence.push('periphrastic comparative');
      propose('PeriphrasticComparative', plan('Comparative', { entities: elementKeys.map(Ent.element), fieldIds: [fieldIds[0]], targetUnit: operators.targetUnit, confidence: 0.8, rawQuery, evidence }), ['comparative']);
    }

    if (comparatorFilters.length === 0 && elementKeys.length === 1) {
      const threshold = this.elementThreshold(normalized, elementKeys, fieldIds);
      if (threshold) {
        comparatorFilters.push(threshold);
        elementKeys = [];
        if (fieldIds.length === 0) fieldIds = [threshold.fieldId];
        evidence.push('threshold from element');
      }
    }
    if (operators.range && fieldIds.length > 0) {
      comparatorFilters.push(F.fieldCompare(fieldIds[0], 'Between', operators.range.low, operators.range.high));
      evidence.push(`range on ${fieldIds[0]}`);
    }
    if (comparatorFilters.length > 0) evidence.push(`comparator on ${fieldIds[0] ?? ''}`);
    if (subsetFilters.length > 0) evidence.push(`subset ${subsetFilters.length}`);
    const allFilters = [...subsetFilters, ...comparatorFilters];
    const targetUnit = operators.targetUnit ?? (fieldIds.length > 0 ? state.lastTargetUnit : null);

    if (elementKeys.length >= 2) {
      const direct = comparativePlan(rawQuery, normalized, elementKeys, fieldIds);
      if (direct) propose('DirectComparative', withPlan(direct, { evidence: [...direct.evidence, ...evidence] }), ['comparative', ...margin(direct)]);
    }

    const aggregatesOverEverything = operators.aggregation !== 'None' && elementKeys.length === 0 && fieldIds.length > 0;
    if (operators.aggregation !== 'None' && (allFilters.length > 0 || elementKeys.length > 1 || aggregatesOverEverything)) {
      const fieldId = fieldIds[0] ?? null;
      if (operators.aggregation === 'Count' || fieldId != null) {
        evidence.push(`aggregation ${operators.aggregation}`);
        propose('Aggregate', plan('Aggregate', { entities: elementKeys.map(Ent.element), fieldIds: fieldId == null ? [] : [fieldId], filters: allFilters, aggregation: operators.aggregation, sortField: fieldId, targetUnit, confidence: 0.85, rawQuery, evidence }));
      }
    }

    const wantsRanking = operators.superlativeDescending != null || operators.topN != null;
    if (wantsRanking || comparatorFilters.length > 0) {
      const sortField = fieldIds[0] ?? inferSortField(rawQuery);
      if (sortField != null) {
        const isList = operators.topN != null || comparatorFilters.length > 0 || (operators.isListQuestion && operators.superlativeDescending == null);
        evidence.push(isList ? `filtered list on ${sortField}` : `superlative on ${sortField}`);
        const rankOrdinal = operators.rankOrdinal;
        if (rankOrdinal != null) evidence.push(`rank ${rankOrdinal}`);
        propose('SuperlativeOrFilteredList', plan(isList && rankOrdinal == null ? 'FilterList' : 'Superlative', {
          fieldIds: [sortField], fieldOrdinal: rankOrdinal, filters: allFilters, sortField, sortDescending: operators.superlativeDescending ?? true,
          limit: rankOrdinal != null ? 1 : operators.topN ?? (isList ? DEFAULT_LIST_LIMIT : 1), targetUnit,
          confidence: comparatorFilters.length > 0 ? 0.85 : 0.8, rawQuery, evidence,
        }), wantsRanking ? ['ranking'] : []);
      }
    }

    const comparesASubset = Lexicon.COMPARE.some((w) => normalized.includes(w)) && elementKeys.length === 0;
    if (subsetFilters.length > 0 && (operators.isListQuestion || comparesASubset || namesOnlyAFamily(normalized, operators, elementKeys.length > 0))) {
      const displayField = numericFieldOrNull(fieldIds[0] ?? null);
      evidence.push('subset list');
      propose('SubsetList', plan('FilterList', { fieldIds: displayField == null ? [] : [displayField], filters: allFilters, sortField: displayField, limit: DEFAULT_LIST_LIMIT, confidence: 0.75, rawQuery, evidence }), comparesASubset && comparatorFilters.length === 0 ? ['compare'] : []);
    }

    const asksForTheTable = mentionsAny(normalized, Lexicon.HEATMAP_WORDS);
    const trendSpec = fieldMatches[0]?.spec;
    if ((asksForTheTable || mentionsAny(normalized, Lexicon.TREND_WORDS)) && (said?.elements.size ?? 0) === 0 && operators.superlativeDescending == null && operators.topN == null &&
      operators.aggregation === 'None' && comparatorFilters.length === 0 && trendSpec?.kind === 'Numeric' && !STRUCTURAL_FIELDS.has(trendSpec.id) && (asksForTheTable || subsetFilters.length > 0)) {
      evidence.push(`trend of ${trendSpec.id}`);
      propose('Trend', plan('Trend', { fieldIds: [trendSpec.id], filters: asksForTheTable ? [] : subsetFilters, targetUnit, confidence: 0.85, rawQuery, evidence }), ['trend']);
    }

    if (allFilters.length === 0 && elementKeys.length === 0 && operators.isListQuestion && Lexicon.HAS_VALUE_WORDS.some((w) => normalized.includes(w))) {
      const coverageField = numericFieldOrNull(fieldIds[0] ?? null);
      if (coverageField != null) {
        evidence.push('field coverage');
        propose('FieldCoverageList', plan('FilterList', { fieldIds: [coverageField], sortField: coverageField, sortDescending: true, limit: DEFAULT_LIST_LIMIT, confidence: 0.75, rawQuery, evidence }), ['has a value']);
      }
    }

    if (elementKeys.length === 1 && state.focusElement != null && elementKeys[0] !== state.focusElement && Lexicon.COMPARE.some((w) => normalized.includes(w))) {
      elementKeys = [state.focusElement, elementKeys[0]];
      evidence.push('comparison against focus element');
      const rerun = comparativePlan(rawQuery, normalized, elementKeys, fieldIds);
      if (rerun) propose('CompareWithFocus', withPlan(rerun, { evidence: [...rerun.evidence, ...evidence] }), ['compare', ...margin(rerun)]);
    }

    const neighbourKey = elementKeys[0];
    const subject = neighbourKey != null ? this.store.element(neighbourKey) : null;
    const direction = subject ? neighbourDirection(normalized) : null;
    const target = direction != null ? this.store.byNumber(subject.atomicNumber + direction) : null;
    if (target) {
      evidence.push(`neighbour ${direction > 0 ? 'after' : 'before'}`);
      propose('Neighbour', plan('Neighbour', { entities: [Ent.element(subject.key), Ent.element(target.key)], limit: direction, confidence: 0.85, rawQuery, evidence }), ['neighbour']);
    }

    const asksForAFieldOfAnElement = elementKeys.length > 0 && fieldIds.length > 0;
    const alloy = !asksForAFieldOfAnElement ? this.alloyIn(normalized) : null;
    if (alloy) {
      evidence.push(`alloy ${alloy.id}`);
      propose('Alloy', plan('DatasetLookup', { entities: [Ent.datasetRow('alloy', alloy.id)], confidence: 0.8, rawQuery, evidence }), ['alloy']);
    }

    if (elementKeys.length === 2 && fieldIds.length === 1 && Lexicon.SELECTIVE.some((w) => TextMatching.containsWord(normalized, w))) {
      const selective = comparativePlan(rawQuery, normalized, elementKeys, fieldIds);
      if (selective) {
        evidence.push('selective comparison');
        propose('SelectiveComparison', withPlan(selective, { evidence: [...selective.evidence, ...evidence] }), ['selective', ...margin(selective)]);
      }
    }

    if (elementKeys.length >= 2) {
      const aspects = this.fields.resolveAll(rawQuery, 6).map((m) => m.spec.id);
      const unsupported = unsupportedAspects(normalized);
      evidence.push(`comparison of ${elementKeys.length} elements`);
      if (aspects.length > 1) evidence.push(`aspects ${aspects.length}`);
      const comparisonFields = aspects.length > 0 ? aspects : fieldIds.length > 0 ? fieldIds : DEFAULT_COMPARISON_FIELDS;
      propose('Comparison', plan('Comparison', { entities: elementKeys.map(Ent.element), fieldIds: comparisonFields, targetUnit, confidence: 0.8, rawQuery, evidence: [...evidence, ...unsupported.map((a) => `no field for ${a}`)] }), namesACompareVerb(normalized) ? ['compare'] : []);
    }

    const element = elementKeys[0] != null ? this.store.element(elementKeys[0]) : null;
    if (element) {
      fieldIds = fieldIds.map((f) => (CRUST_SIBLINGS[f] && isMissing(recValue(element, f)) && !isMissing(recValue(element, CRUST_SIBLINGS[f])) ? CRUST_SIBLINGS[f] : f));
      if (mentionsAny(normalized, Lexicon.ISOTOPE_WORDS)) {
        evidence.push('isotopes');
        propose('Isotopes', plan('Isotopes', { entities: [Ent.element(element.key)], limit: operators.topN ?? DEFAULT_ISOTOPE_LIMIT, confidence: 0.85, rawQuery, evidence }), ['isotopes']);
      }
      if (mentionsAny(normalized, Lexicon.SAFETY_WORDS)) {
        evidence.push('safety');
        propose('Safety', plan('Safety', { entities: [Ent.element(element.key)], confidence: 0.85, rawQuery, evidence }), ['safety']);
      }
      if (mentionsAny(normalized, Lexicon.SPECTRUM_WORDS)) {
        evidence.push('emission spectrum');
        propose('EmissionSpectrum', plan('EmissionSpectrum', { entities: [Ent.element(element.key)], confidence: 0.85, rawQuery, evidence }), ['spectrum']);
      }
    }
    const category = element && (fieldMatches.length === 0 || abundanceFamilyQuestion(normalized) || asksForAFamily(normalized)) ? categoryIn(normalized) : null;
    if (category) {
      const populated = fieldsInCategory(category).filter((s) => !isMissing(recValue(element, s.id))).map((s) => s.id);
      if (populated.length >= 2) {
        evidence.push(`category ${category}`);
        propose('CategoryLookup', plan('CategoryLookup', { entities: [Ent.element(element.key)], fieldIds: populated, targetUnit, confidence: 0.8, rawQuery, evidence }), ['category']);
      }
    }
    const propertyField = element ? fieldIds[0] : null;
    if (element && propertyField != null) {
      const overviewOnly = fieldMatches.length === 0 && Lexicon.OVERVIEW_WORDS.some((w) => normalized.includes(w)) && !asksWhatAbout(normalized);
      if (!overviewOnly) {
        evidence.push(isMissing(recValue(element, propertyField)) && this.store.quantityIn(element, propertyField, targetUnit) == null ? `no data for ${propertyField}` : `property ${propertyField}`);
        propose('PropertyLookup', plan('PropertyLookup', { entities: [Ent.element(element.key)], fieldIds: [propertyField], fieldOrdinal: operators.ordinal, targetUnit, confidence: 0.8, rawQuery, evidence }), operators.ordinal != null ? ['ordinal'] : []);
      }
    }
    const dataset = this.datasetPlan(rawQuery, normalized, elementKeys, fieldIds, evidence);
    if (dataset) propose('DatasetRow', dataset);
    propose('NoMatch', decline(rawQuery, 'NoMatch'));
    return proposals;
  }

  earlyDecline(rawQuery, normalized, state, propose) {
    if (Lexicon.DEFER_TO_PERSONALITY.some((w) => TextMatching.containsWord(normalized, w) || (w.includes(' ') && normalized.includes(w)))) propose('DeferToPersonality', decline(rawQuery, 'Conversational'));
    // "Elements that boil below 0 °C": a number that is compared with is not an element's.
    const bounds = OperatorExtractor.extract(rawQuery);
    if (bounds.comparators.length === 0 && bounds.range == null && this.entities.outOfRangeElementNumber(rawQuery) != null) propose('OutOfRangeElement', decline(rawQuery, 'NoSuchElement'));
    const namesTheSameGroup = Lexicon.SAME_AS_WORDS.some((w) => normalized.includes(w));
    const writesAnEquation = ARROW.test(rawQuery);
    if (!namesTheSameGroup && !writesAnEquation && Lexicon.UNBACKED_CONCEPTS.some((w) => normalized.includes(w))) {
      const superlative = Lexicon.MOST.some((w) => normalized.includes(w)) || Lexicon.LEAST.some((w) => normalized.includes(w));
      if (!superlative || (asksWhy(normalized) && this.explanationFor(rawQuery, normalized) != null)) {
        const ex = this.explanationPlan(rawQuery, normalized, false);
        if (ex) propose('UnbackedExplanation', ex);
      }
      const comparableAspect = this.fields.resolveAll(rawQuery, 3).length > 0;
      const severalElements = this.entities.resolveAll(rawQuery, 3).length >= 2;
      if (!comparableAspect || !severalElements) propose('UnbackedConcept', decline(rawQuery, 'UnbackedConcept'));
    }
    if (Lexicon.COUNT.some((w) => normalized.includes(w)) && Lexicon.ELEMENT_WORDS.some((w) => normalized.includes(w)) && this.entities.resolveAll(rawQuery, 1).length === 0 && (setDimension(normalized) == null || state.focusElement == null)) {
      const ops = OperatorExtractor.extract(rawQuery);
      if (ops.subsetFilters.length === 0 && ops.aggregation === 'Count') propose('CountOfAllElements', plan('Aggregate', { aggregation: 'Count', confidence: 0.85, rawQuery, evidence: ['count of all elements'] }));
    }
  }

  datasetPlan(rawQuery, normalized, elementKeys, fieldIds, evidence) {
    if (elementKeys.length > 0 && fieldIds.length > 0) return null;
    if (!longEnoughForDataset(normalized)) return null;
    if (!this.retriever) return null;
    const namesATableTopic = Lexicon.DATASET_TOPIC_CUES.some((c) => normalized.includes(c));
    if (elementKeys.length > 0 && !namesATableTopic) return null;
    const match = this.bestDatasetRow(normalized);
    if (!match) return null;
    const sep = match.id.indexOf(':');
    const dataset = match.id.slice(0, sep);
    evidence.push(`dataset ${dataset}`);
    evidence.push(`coverage ${match.coverage.toFixed(2)}`);
    return plan('DatasetLookup', { entities: [Ent.datasetRow(dataset, match.id.slice(sep + 1))], confidence: 0.7, rawQuery, evidence });
  }
  bestDatasetRow(normalized) {
    if (!this.retriever) return null;
    const stopwords = [...Lexicon.STOPWORDS.get('en'), ...(Lexicon.STOPWORDS.get(this.entities.activeLanguage) ?? [])];
    const hits = this.retriever.datasetCoverage(datasetQuery(normalized), stopwords).filter((m) => m.coverage >= MIN_DATASET_COVERAGE && (m.words > 1 || m.namesTitle));
    return orderBy(hits, desc((m) => m.coverage), desc((m) => m.titlePrecision), desc((m) => m.titleRecall), (m) => (m.id.startsWith('dictionary:') ? 1 : 0), desc((m) => m.bm25))[0] ?? null;
  }
  readsAsATrend(n) {
    return (mentionsAny(n, Lexicon.TREND_WORDS) || mentionsAny(n, Lexicon.HEATMAP_WORDS)) && !asksWhy(n) && this.fields.resolveAll(n, 1).some((m) => m.spec.kind === 'Numeric');
  }
  explanationPlan(rawQuery, normalized, hasElement) {
    const isWhy = asksWhy(normalized);
    const isDefinition = !hasElement && Lexicon.DEFINITION_FRAMES.some((f) => normalized.startsWith(f)) && ![...Lexicon.PLURAL_SERIES_WORDS].some((w) => normalized.includes(w));
    const isMechanism = this.asksHowItWorks(normalized);
    if (!isWhy && !isDefinition && !isMechanism) return null;
    if (isWhy || isMechanism) {
      const reviewed = this.explanationFor(rawQuery, normalized);
      if (reviewed) return plan('Explanation', { literal: reviewed.key, confidence: 0.9, rawQuery, evidence: [`explanation ${reviewed.key}`] });
    }
    const topic = EXPLANATION_TOPICS_BY_LENGTH.find(([k]) => normalized.includes(k)) ?? null;
    const row = isMechanism || topic == null ? null : (isDefinition && !isWhy ? this.plainDefinition(topic[1]) : null) ?? this.datasets.row('dictionary', topic[1]);
    if (!row) return isWhy || isMechanism ? decline(rawQuery, 'UnexplainedWhy') : null;
    return plan('DatasetLookup', { entities: [Ent.datasetRow('dictionary', row.id)], confidence: 0.85, rawQuery, evidence: [isWhy ? `explains ${topic[1]}` : `defines ${topic[1]}`] });
  }
  explanationFor(rawQuery, normalized) {
    const byTopic = this.explanations.forTopic(normalized);
    if (byTopic) return byTopic;
    const scope = mentionsAny(normalized, Lexicon.EXPLAIN_DOWN_WORDS) ? 'Group' : mentionsAny(normalized, Lexicon.EXPLAIN_ACROSS_WORDS) ? 'Period' : null;
    for (const m of this.fields.resolveAll(rawQuery, 3)) {
      if (m.spec.kind !== 'Numeric') continue;
      const e = this.explanations.forTrend(m.spec.id, scope);
      if (e) return e;
    }
    return null;
  }
  plainDefinition(topic) {
    if (!topic.startsWith(TREND_PREFIX)) return null;
    const concept = topic.slice(TREND_PREFIX.length).toLowerCase();
    return this.datasets.rows.find((r) => r.dataset === 'dictionary' && r.title.toLowerCase() === concept) ?? null;
  }
  asksHowItWorks(n) {
    if (!Lexicon.MECHANISM_FRAMES.some((f) => n.includes(f))) return false;
    if (this.readsAsATrend(n)) return false;
    if (Lexicon.COMPARE.some((w) => n.includes(w))) return false;
    if ([...Lexicon.COMPARATIVE_ADJECTIVES.keys()].some((a) => TextMatching.containsWord(n, a))) return false;
    return true;
  }
  mentionsSomethingUnknown(raw) {
    return this.retriever?.mentionsUnknownTopic(raw) ?? false;
  }
  asksForADefinition(n) {
    if (Lexicon.ANAPHORS.some((a) => TextMatching.containsWord(n, a))) return false;
    const opener = TextMatching.splitQueryTokens(n)[0];
    if (!opener) return false;
    const interrogative = Lexicon.DEFINITION_FRAMES.map((f) => TextMatching.splitQueryTokens(f)[0]).some((w) => w && w === opener);
    if (!interrogative) return false;
    return this.datasets.inDataset('dictionary').some((r) => namesEntry(n, r.title));
  }
  continuesTheThread(n) {
    const anaphoric = Lexicon.ANAPHORS.some((a) => TextMatching.containsWord(n, a));
    if (!readsAsFollowUp(n, anaphoric ? 7 : 5)) return false;
    if (anaphoric) return true;
    if (asksWhatAbout(n)) return true;
    if ([...Lexicon.UNIT_WORDS.keys()].some((u) => u.length >= 3 && TextMatching.containsWord(n, u))) return true;
    if (Lexicon.SAFETY_WORDS.some((w) => TextMatching.containsWord(n, w))) return true;
    return !this.mentionsSomethingUnknown(n);
  }
  alloyIn(n) {
    const glossed = withDatasetGloss(n, n);
    return orderBy(this.datasets.inDataset('alloy'), desc((r) => r.title.length)).find((r) => TextMatching.containsWord(glossed, r.title.toLowerCase())) ?? null;
  }

  // ---------- Support: calculations ----------
  calculationPlan(rawQuery, normalized) {
    const ion = this.ionConfigPlan(rawQuery, normalized);
    if (ion) return ion;
    const emp = this.empiricalPlan(rawQuery, normalized);
    if (emp) return emp;
    const st = this.stoichiometryPlan(rawQuery);
    if (st) return st;
    if (ARROW.test(rawQuery)) {
      const outcome = EquationBalancer.parse(rawQuery, (s) => this.store.bySymbol(s) != null);
      const ev = outcome.kind === 'Sides' ? `equation ${outcome.reactants.length} -> ${outcome.products.length}` : outcome.kind === 'TooManySpecies' ? 'equation too large' : null;
      if (ev != null) return plan('BalanceEquation', { rawQuery, confidence: 0.9, evidence: [ev] });
    }
    const ph = this.phPlan(rawQuery, normalized);
    if (ph) return ph;
    const gas = this.gasLawPlan(rawQuery, normalized);
    if (gas) return gas;
    const sol = this.solutionPlan(rawQuery, normalized);
    if (sol) return sol;
    const decay = this.decayPlan(rawQuery, normalized);
    if (decay) return decay;
    if (mentionsAny(normalized, Lexicon.MOLE_WORDS)) {
      const moles = MOLE_QUANTITY.exec(normalized);
      const grams = matchesOf(GRAMS, normalized)[0];
      const formula = moles || grams ? this.entities.scanCompounds(rawQuery).compounds.map((c) => c.formula).find((f) => f != null) ?? this.compoundIn(rawQuery) : null;
      if (moles) {
        const named = formula == null ? this.entities.resolveAll(rawQuery, 1)[0] : null;
        return plan('MoleConversion', { literal: formula, entities: named ? [Ent.element(named.key)] : [], rawQuery, confidence: 0.85, evidence: [`moles ${moles[1]}`] });
      }
      if (grams) {
        if (formula != null) return plan('MoleConversion', { literal: formula, rawQuery, confidence: 0.85, evidence: [`grams ${grams[1]} of ${formula}`] });
        const substance = this.entities.resolveAll(rawQuery, 1)[0];
        if (substance) return plan('MoleConversion', { entities: [Ent.element(substance.key)], rawQuery, confidence: 0.85, evidence: [`grams ${grams[1]}`] });
      }
    }
    const nuclides = distinct([...this.nuclidesIn(normalized)].map((n) => Ent.nuclide(n.element.key, n.massNumber)), (e) => `${e.key}-${e.massNumber}`).slice(0, 2);
    if (nuclides.length === 2) return plan('IsotopeComparison', { entities: nuclides, rawQuery, confidence: 0.9, evidence: ['nuclide comparison'] });
    if (Lexicon.NEUTRON_WORDS.some((w) => normalized.includes(w))) {
      const m = matchesOf(NUCLIDE, normalized)[0];
      if (m) {
        const el = this.nuclideElement(m[1]);
        const mass = parseInt(m[2], 10);
        if (el && mass >= el.atomicNumber) return plan('NuclideCount', { entities: [Ent.element(el.key)], limit: mass, rawQuery, confidence: 0.9, evidence: [`nuclide ${m[1]}-${mass}`] });
      }
    }
    if (mentionsAny(normalized, Lexicon.ISOTOPE_WORDS)) {
      const m = matchesOf(NUCLIDE, normalized)[0];
      if (m) {
        const el = this.nuclideElement(m[1]);
        const mass = parseInt(m[2], 10);
        if (el && mass >= el.atomicNumber) return plan('Isotopes', { entities: [Ent.element(el.key)], limit: DEFAULT_ISOTOPE_LIMIT, rawQuery, confidence: 0.9, evidence: [`isotope ${el.key}-${mass}`] });
      }
    }
    const wantsMass = Lexicon.MOLAR_MASS_WORDS.some((w) => normalized.includes(w));
    const wantsComposition = Lexicon.COMPOSITION_WORDS.some((w) => normalized.includes(w));
    if (!wantsMass && !wantsComposition) return null;
    const candidate = this.compoundIn(rawQuery, normalized);
    if (candidate == null) return null;
    const focus = wantsComposition ? this.focusElementOf(rawQuery, candidate) : null;
    return plan('FormulaMass', { entities: focus ? [Ent.element(focus.key)] : [], fieldIds: wantsComposition ? ['composition'] : [], rawQuery: candidate, confidence: 0.9, evidence: [wantsComposition ? `composition of ${candidate}` : `molar mass of ${candidate}`] });
  }
  unitConvertPlan(rawQuery, ops) {
    if (ops.comparators.length || ops.subsetFilters.length || ops.superlativeDescending != null || ops.topN != null || ops.aggregation !== 'None' || ops.range != null) return null;
    const source = QuantityScanner.scan(rawQuery)[0];
    if (!source) return null;
    const target = QuantityScanner.targetUnit(rawQuery) ?? ops.targetUnit;
    if (target == null || target === source.unit) return null;
    if (!UnitConverterConvertible(source.unit, target)) return null;
    const residual = withoutUnits(rawQuery, source);
    if (this.fields.resolveAll(residual, 1).length > 0 && this.entities.resolveAll(residual, 1).length > 0) return null;
    return plan('UnitConvert', { rawQuery, targetUnit: target, confidence: 0.85, evidence: [`convert ${source.unit} to ${target}`] });
  }
  focusElementOf(rawQuery, formula) {
    const parsed = ChemistryMath.parseFormula(formula, this.atomicMassOf);
    if (!parsed) return null;
    const symbols = new Set(parsed.parts.map((p) => p.symbol));
    if (symbols.size < 2) return null;
    const rest = rawQuery.replace(new RegExp(regexEscape(formula), 'gi'), ' ');
    return this.entities.resolveAll(rest, 3).map((m) => this.store.element(m.key)).filter(Boolean).find((e) => symbols.has(e.symbol)) ?? null;
  }
  empiricalPlan(rawQuery, normalized) {
    const empirical = mentionsAny(normalized, Lexicon.EMPIRICAL_WORDS);
    const molecular = mentionsAny(normalized, Lexicon.MOLECULAR_FORMULA_WORDS);
    if (!empirical && !molecular) return null;
    const molarMass = molarMassGiven(rawQuery, normalized);
    if (!empirical && molarMass == null) return null;
    const masses = this.elementMasses(rawQuery);
    let body;
    if (masses.size >= 2) body = [...masses].map(([k, v]) => `${k}=${numberText(v)}`).join(';');
    else {
      const formula = this.compoundIn(rawQuery, normalized);
      if (formula == null) return null;
      body = 'formula:' + formula;
    }
    return plan('EmpiricalFormula', { rawQuery, literal: body + (molarMass != null ? '|' + numberText(molarMass) : ''), confidence: 0.9, evidence: ['empirical formula'] });
  }
  elementMasses(rawQuery) {
    let masses = new Map();
    const put = (s, v) => {
      if (!masses.has(s)) masses.set(s, v);
    };
    for (const m of matchesOf(ELEMENT_AMOUNT, rawQuery)) {
      const value = decimal(m[1]);
      if (value == null) continue;
      const rest = rawQuery.slice(m.index + m[0].length);
      const el = matchesOf(WORD_PATTERN, rest).slice(0, 2).map((w) => this.elementWord(w[0])).find((e) => e != null);
      if (!el) continue;
      put(el.symbol, value);
    }
    if (masses.size < 2) {
      masses = new Map();
      for (const m of matchesOf(ELEMENT_THEN_PERCENT, rawQuery)) {
        const el = this.elementWord(m[1]);
        const value = decimal(m[2]);
        if (!el || value == null) continue;
        put(el.symbol, value);
      }
    }
    return masses;
  }
  elementWord(word) {
    if (SYMBOL_PATTERN.test(word)) return this.store.bySymbol(word);
    if (word.length < 3) return null;
    return this.store.element(word.toLowerCase()) ?? (() => {
      const m = this.entities.resolveAll(word, 1)[0];
      return m ? this.store.element(m.key) : null;
    })();
  }
  stoichiometryPlan(rawQuery) {
    const known = (s) => this.store.bySymbol(s) != null;
    const span = EquationBalancer.spanOf(rawQuery, known);
    if (!span) return null;
    const sides = EquationBalancer.parse(span.equation, known);
    if (sides.kind !== 'Sides') return null;
    const species = [...sides.reactants, ...sides.products];
    const outside = rawQuery.slice(0, span.start) + rawQuery.slice(span.end + 1);
    const speciesOf = (counts) => (counts == null ? null : species.find((s) => s.counts.size === counts.size && [...s.counts].every(([k, n]) => counts.get(k) === n)) ?? null);
    const formulaSpecies = (token) => {
      const t = trimChars(token, [',', ';', ':', '?', '!', '.', '(', ')']);
      return t.length > 0 && /^\p{Lu}/u.test(t) ? speciesOf(ChemistryMath.elementCounts(t, known)) : null;
    };
    const namedSpecies = (text) => this.entities.scanCompounds(text).compounds.map((c) => (c.formula != null ? speciesOf(ChemistryMath.elementCounts(c.formula, known)) : null)).find((s) => s != null) ?? null;
    const givens = [];
    for (const m of matchesOf(SPECIES_AMOUNT, outside)) {
      const value = decimal(m[1]);
      if (value == null) continue;
      const unit = m[2].toLowerCase().startsWith('mol') ? 'mol' : 'g';
      const next = matchesOf(TOKEN_PATTERN, outside.slice(m.index + m[0].length)).slice(0, 3).map((t) => t[0]);
      const named = next.map(formulaSpecies).find((s) => s != null) ?? namedSpecies(next.join(' '));
      if (!named || givens.some((g) => g.formula === named.formula)) continue;
      givens.push({ formula: named.formula, amount: numberText(value) + ' ' + unit });
    }
    if (!givens.length) return null;
    const mentioned = matchesOf(TOKEN_PATTERN, outside).map((t) => formulaSpecies(t[0])).filter(Boolean);
    mentioned.push(...this.entities.scanCompounds(outside).compounds.map((c) => (c.formula != null ? speciesOf(ChemistryMath.elementCounts(c.formula, known)) : null)).filter(Boolean));
    const targets = distinct(mentioned.map((s) => s.formula)).filter((f) => givens.every((g) => g.formula !== f));
    return plan('Stoichiometry', { rawQuery, literal: span.equation + '|' + givens.map((g) => `${g.formula}=${g.amount}`).join(';') + '|' + targets.join(','), confidence: 0.9, evidence: ['stoichiometry'] });
  }
  phPlan(rawQuery, normalized) {
    if (!TextMatching.containsWord(normalized, 'ph')) return null;
    if (QuantityScanner.of(rawQuery, 'Molarity').length === 0) return null;
    const formula = this.compoundIn(rawQuery, normalized);
    if (formula == null) return null;
    const composition = (f) => {
      const p = ChemistryMath.parseFormula(f, this.atomicMassOf);
      return p ? new Map(p.parts.map((x) => [x.symbol, x.count])) : null;
    };
    if (!AcidBase.strong(formula, composition)) return null;
    return plan('PhCalc', { rawQuery, literal: formula, confidence: 0.9, evidence: ['ph'] });
  }
  gasLawPlan(rawQuery, normalized) {
    const pressures = QuantityScanner.of(rawQuery, 'Pressure').length;
    const volumes = QuantityScanner.of(rawQuery, 'Volume').length;
    const amounts = QuantityScanner.of(rawQuery, 'Amount').length;
    const temps = QuantityScanner.of(rawQuery, 'Temperature').length;
    const grams = matchesOf(GRAMS, normalized).length > 0 ? 1 : 0;
    const stp = mentionsAny(normalized, Lexicon.STP_WORDS);
    const framed = mentionsAny(normalized, Lexicon.GAS_LAW_WORDS);
    const known = Math.min(pressures, 1) + Math.min(volumes, 1) + Math.min(amounts + grams, 1) + Math.min(temps, 1) + (stp ? 2 : 0);
    if (known < 3) return null;
    if (!framed && !stp && pressures === 0) return null;
    return plan('GasLaw', { rawQuery, literal: grams > 0 ? this.compoundIn(rawQuery, normalized) : null, confidence: 0.9, evidence: stp ? ['gas law', 'stp'] : ['gas law'] });
  }
  ionConfigPlan(rawQuery, normalized) {
    const fields = this.fields.resolveAll(rawQuery, 3);
    const asks = fields.some((m) => m.spec.id === 'electron_configuration') || mentionsAny(normalized, Lexicon.CONFIGURATION_WORDS);
    const counts = !asks && fields.some((m) => m.spec.id === 'electrons') && mentionsAny(normalized, Lexicon.COUNT);
    if (!asks && !counts) return null;
    const ion = ionIn(rawQuery);
    if (!ion || !this.store.bySymbol(ion.symbol)) return null;
    if (counts) return plan('IonConfig', { rawQuery, literal: `${ion.symbol}:${ion.charge}:electrons`, confidence: 0.92, evidence: ['ion electrons'] });
    return plan('IonConfig', { rawQuery, literal: `${ion.symbol}:${ion.charge}`, confidence: 0.92, evidence: ['ion'] });
  }
  solutionPlan(rawQuery, normalized) {
    const molarities = QuantityScanner.of(rawQuery, 'Molarity');
    const volumes = QuantityScanner.of(rawQuery, 'Volume');
    const amounts = QuantityScanner.of(rawQuery, 'Amount');
    const masses = matchesOf(GRAMS, normalized).length;
    const framed = mentionsAny(normalized, Lexicon.SOLUTION_WORDS);
    const dilutes = mentionsAny(normalized, Lexicon.DILUTION_WORDS);
    const quantities = molarities.length + volumes.length + amounts.length + masses;
    if (quantities < 2) return null;
    if (molarities.length === 0 && !framed && !dilutes) return null;
    return plan('SolutionCalc', { rawQuery, literal: this.compoundIn(rawQuery, normalized), confidence: molarities.length > 0 ? 0.9 : 0.85, evidence: [dilutes ? 'dilution' : 'solution', `quantities ${quantities}`] });
  }
  decayPlan(rawQuery, normalized) {
    const nuclides = [...this.nuclidesIn(normalized)].slice(0, 2);
    if (nuclides.length !== 1) return null;
    const { element, massNumber } = nuclides[0];
    const times = QuantityScanner.of(rawQuery, 'Time');
    const amounts = matchesOf(GRAMS, normalized).length + QuantityScanner.of(rawQuery, 'Amount').length;
    const asksHowMuch = mentionsAny(normalized, Lexicon.REMAINS_WORDS);
    if (times.length === 0 && amounts < 2) return null;
    return plan('DecayCalc', { entities: [Ent.element(element.key)], limit: massNumber, rawQuery, confidence: times.length > 0 && (asksHowMuch || amounts > 0) ? 0.9 : 0.85, evidence: [`decay ${element.key}-${massNumber}`] });
  }
  elementThreshold(normalized, elementKeys, fieldIds) {
    const greater = Lexicon.GREATER.some((w) => TextMatching.containsWord(normalized, w));
    const less = Lexicon.LESS.some((w) => TextMatching.containsWord(normalized, w));
    const adjective = longestComparativeAdjective(normalized);
    const particle = Lexicon.THAN_WORDS.some((w) => TextMatching.containsWord(normalized, w));
    const pg = particle && Lexicon.MOST.some((w) => TextMatching.containsWord(normalized, w));
    const pl = particle && Lexicon.LEAST.some((w) => TextMatching.containsWord(normalized, w));
    if (!greater && !less && !adjective && !pg && !pl) return null;
    const fieldId = adjective?.[1][0] ?? fieldIds[0];
    if (fieldId == null) return null;
    const ref = elementKeys.map((k) => this.store.element(k)).find(Boolean);
    if (!ref) return null;
    const bound = recQuantity(ref, fieldId);
    if (!bound) return null;
    const wantsGreater = adjective ? adjective[1][1] : greater ? true : less ? false : pg && !pl;
    return F.fieldCompare(fieldId, wantsGreater ? 'Gt' : 'Lt', bound);
  }
  compoundIn(rawQuery) {
    for (const m of matchesOf(FORMULA, rawQuery)) {
      const c = m[1];
      if (!units(c).some(isDigitU) && c.length <= 2) continue;
      if (ChemistryMath.parseFormula(c, this.atomicMassOf)) return c;
    }
    return this.entities.scanCompounds(rawQuery).compounds.map((c) => c.formula).find((f) => f != null) ?? null;
  }
  /** The compound a formula in the question writes, with the solubility table's name for its cation, if it is a salt. */
  writtenCompound(rawQuery) {
    const formula = this.compoundIn(rawQuery);
    // "PVC" is no compound of phosphorus: capitals alone are a formula only when it is a known one.
    if (formula == null || !rawQuery.includes(formula) || !(/[a-z\d]/.test(formula) || [...Lexicon.COMMON_COMPOUNDS.values()].includes(formula))) return null;
    const cation = this.datasets.inDataset('solubility').map((r) => r.id).find((id) => saltsOf(id).includes(formula)) ?? null;
    return { surface: formula, formula, cation };
  }
  compoundPlan(rawQuery, normalized, compound, namesAField, rest = this.entities.scanCompounds(rawQuery).remainder) {
    if (mentionsAny(normalized, Lexicon.MOST) || mentionsAny(normalized, Lexicon.LEAST) || mentionsAny(normalized, Lexicon.AVERAGE)) return null;
    if (mentionsAny(normalized, Lexicon.SOLUBILITY_WORDS)) {
      const row = compound.cation == null ? null : this.datasets.row('solubility', compound.cation);
      if (!row) return null;
      return plan('DatasetLookup', { entities: [Ent.datasetRow('solubility', row.id)], confidence: 0.8, rawQuery, evidence: [`solubility of ${compound.formula ?? compound.surface}`] });
    }
    const stop = new Set([...Lexicon.STOPWORDS.get('en'), ...(Lexicon.STOPWORDS.get(this.entities.activeLanguage) ?? [])]);
    const remainder = TextMatching.splitQueryTokens(TextMatching.normalizeForLookup(rest)).filter((w) => !stop.has(w) && !Lexicon.FORMULA_WORDS.includes(w) && !Lexicon.OVERVIEW_WORDS.includes(w));
    if (remainder.length === 0 && !namesAField) {
      if (compound.formula == null) return compoundDecline(rawQuery);
      return plan('FormulaMass', { fieldIds: ['composition'], rawQuery: compound.formula, confidence: 0.85, evidence: [`compound ${compound.surface} = ${compound.formula}`] });
    }
    return namesAField ? compoundDecline(rawQuery) : null;
  }
  nuclideElement(name) {
    return this.store.element(name) ?? this.store.bySymbol(name) ?? (() => {
      const m = this.entities.resolveAll(name, 1)[0];
      return m ? this.store.element(m.key) : null;
    })();
  }
  *nuclidesIn(normalized) {
    const seen = new Set();
    for (const m of matchesOf(NUCLIDE, normalized)) {
      const el = this.nuclideElement(m[1]);
      if (!el) continue;
      if (!/^[+-]?\d+$/.test(m[2])) continue;
      const mass = parseInt(m[2], 10);
      if (mass < el.atomicNumber) continue;
      const k = `${el.key}|${mass}`;
      if (seen.has(k)) continue;
      seen.add(k);
      yield { element: el, massNumber: mass };
    }
  }
}
const compoundDecline = (rawQuery) => plan('Unknown', { confidence: 0, rawQuery, declined: 'CompoundProperty' });
function namesEntry(n, title) {
  const full = TextMatching.normalizeForLookup(title);
  if (TextMatching.containsWord(n, full)) return true;
  const colon = full.indexOf(':');
  if (colon <= 0) return false;
  const topic = full.slice(0, colon).trim();
  return topic.length > 0 && n.includes(topic);
}
function molarMassGiven(rawQuery, normalized) {
  const g = MOLAR_MASS_GIVEN.exec(rawQuery);
  if (g) return decimal(g[1]);
  for (const w of Lexicon.MOLAR_MASS_WORDS) {
    const at = normalized.indexOf(w);
    if (at < 0) continue;
    const rest = normalized.slice(at + w.length);
    const n = NUMBER_AFTER.exec(rest.length > 24 ? rest.slice(0, 24) : rest);
    if (n) return decimal(n[1]);
  }
  return null;
}
import { UnitConverter } from './data.js';
const UnitConverterConvertible = (a, b) => UnitConverter.convertible(a, b);
function withoutUnits(rawQuery, source) {
  const length = Math.min(source.length, rawQuery.length - source.start);
  const w = length > 0 ? rawQuery.slice(0, source.start) + rawQuery.slice(source.start + length) : rawQuery;
  return w.split(' ').filter((token) => {
    const c = trimChars(token, [',', ';', '.', '(', ')']);
    if (!c) return true;
    return UnitConverter.knownUnit(c) == null && !Lexicon.UNIT_WORDS.has(c.toLowerCase()) && !Lexicon.SCRIPT_UNIT_WORDS.has(c);
  }).join(' ');
}

/** QueryPlanner.ComparativePlan (static). */
export function comparativePlan(rawQuery, normalized, elementKeys, fieldIds) {
  const adjective = longestComparativeAdjective(normalized);
  const fieldId = adjective?.[1][0] ?? fieldIds[0];
  if (fieldId == null) return null;
  const greaterWins = adjective ? adjective[1][1] : true;
  const opener = rawQuery.trim().toLowerCase();
  const isYesNo = Lexicon.YESNO_OPENERS.some((o) => normalized.startsWith(o) || opener.startsWith(o));
  const isWhich = Lexicon.WHICH_OF_TWO.some((w) => normalized.includes(w));
  const byHowMuch = Lexicon.BY_HOW_MUCH.some((w) => normalized.includes(w));
  if (!isYesNo && !isWhich && !byHowMuch && !adjective) return null;
  return plan('Comparative', { entities: elementKeys.slice(0, 2).map(Ent.element), fieldIds: [fieldId], sortDescending: greaterWins, limit: byHowMuch ? 3 : isYesNo ? 1 : 2, confidence: 0.85, rawQuery, evidence: [`comparative ${fieldId}`] });
}
