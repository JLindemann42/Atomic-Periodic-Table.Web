// Ask Atomic, the executor: the port of the Windows app's Atomic.Core/Ai/Exec/QueryExecutor.cs and the engine
// (Engine/AiEngine.cs). Results are plain objects with a `type` named as the C# ExecutionResult records.
import { jre, matchesOf, orderBy, desc, distinct, numberText } from './text.js';
import {
  FIELD_BY_ID, fieldsInCategory, displayWithUnit, UnitConverter, ChemistryMath, MOLE_QUANTITY, EquationBalancer, SolutionMath,
  DecayMath, GasLaw, AcidBase, Empirical, Stoichiometry, IonConfig, isMissing, recValue, recQuantity, asQuantity, mid, parseDouble,
} from './data.js';
import { plan as makePlan, withPlan, Ent, Entitlements, elementKeys, candidates, primaryField } from './plan.js';
import { QuantityScanner, ClauseSplitter, FieldResolver } from './nlu.js';
import { QueryPlanner, mentionsAny } from './planner.js';
import { AnswerComposer } from './compose.js';
import { Assembly } from './cards.js';
import { QuestionParts } from './questions.js';
import { TextMatching } from './retrieval.js';
import * as Lexicon from './lexicon.js';

const GRAMS = jre('([\\d.]+)\\s*(?:g|gram|grams|gm|gramm|gramme|grammes)\\b', 'g');
/** The sources under the answer to one question; several share a longer list. */
const SOURCES_OF_ONE = 4;
const UNRANKABLE = new Set(['atomic_number', 'protons', 'electrons', 'period', 'group_number', 'space_group_number', 'year_discovered', 'valence_electrons', 'nfpa_health', 'nfpa_flammability', 'nfpa_instability', 'common_neutrons']);
const tryNumber = (raw) => parseDouble(raw);
const citation = (label, source, deepLink, args = {}, fromTable = false) => ({ label, source, deepLink, args, fromTable });
const valued = (element, quantity, display) => ({ element, quantity, display });

export class QueryExecutor {
  constructor(store, datasets, localized, strings, entitlements = null, explanations = null) {
    Object.assign(this, { store, datasets, localized, strings });
    this.entitlements = entitlements ?? Entitlements.Full;
    this.explanations = explanations ?? { byKey: () => null };
  }
  atomicMass = (symbol) => {
    const e = this.store.bySymbol(symbol);
    return e ? recQuantity(e, 'atomic_mass')?.value ?? null : null;
  };
  elementOf(p) {
    const keys = elementKeys(p);
    return keys.length === 0 ? null : this.store.element(keys[0]);
  }
  gate(p) {
    if (p.intent === 'CategoryLookup') return null;
    const fields = p.sortField == null ? p.fieldIds : [...p.fieldIds, p.sortField];
    const tier = this.entitlements.blockingTier(fields);
    if (tier == null) return null;
    return { type: 'Locked', tier, fieldIds: distinct(fields.filter((f) => !this.entitlements.allowsField(f))), element: this.elementOf(p), citations: [] };
  }
  locked(tier, fieldIds = [], element = null) {
    return { type: 'Locked', tier, fieldIds, element, citations: [] };
  }
  execute(p) {
    const locked = this.gate(p);
    if (locked) return locked;
    const allows = (t) => this.entitlements.allows(t);
    switch (p.intent) {
      case 'PropertyLookup': return this.property(p);
      case 'CategoryLookup': return this.category(p);
      case 'Isotopes': return this.isotopes(p);
      case 'Safety': return allows('Pro') ? this.safety(p) : this.locked('Pro', ['nfpa_health', 'nfpa_flammability', 'nfpa_instability'], this.elementOf(p));
      case 'EmissionSpectrum': return this.emissionSpectrum(p);
      case 'FormulaMass': return allows('ProPlus') ? this.formulaMass(p) : this.locked('ProPlus');
      case 'NuclideCount': return this.nuclide(p);
      case 'IsotopeComparison': return this.isotopeComparison(p);
      case 'Comparative': return this.comparative(p);
      case 'Neighbour': return this.neighbour(p);
      case 'MoleConversion': return this.moleConversion(p);
      case 'UnitConvert': return this.unitConvert(p);
      case 'BalanceEquation': return allows('ProPlus') ? this.balanceEquation(p) : this.locked('ProPlus');
      case 'SolutionCalc': return allows('ProPlus') ? this.solutionCalc(p) : this.locked('ProPlus');
      case 'DecayCalc': return this.decay(p);
      case 'GasLaw':
      case 'PhCalc':
      case 'IonConfig':
        // How many electrons an ion has is its charge read off, not the configuration worked out.
        if (p.literal?.endsWith(':electrons')) return this.ionElectrons(p);
      // falls through
      case 'EmpiricalFormula':
      case 'Stoichiometry':
        if (!allows('ProPlus')) return this.locked('ProPlus');
        return { GasLaw: () => this.gasLaw(p), PhCalc: () => this.ph(p), EmpiricalFormula: () => this.empiricalFormula(p), Stoichiometry: () => this.stoichiometry(p), IonConfig: () => this.ionConfig(p) }[p.intent]();
      case 'Comparison': return this.comparison(p);
      case 'Superlative':
      case 'FilterList': return this.elementList(p);
      case 'Aggregate': return this.aggregate(p);
      case 'DatasetLookup': return this.dataset(p);
      case 'Trend': return this.trend(p);
      case 'Explanation': return this.explanation(p);
      default: return null;
    }
  }
  property(p) {
    const element = this.elementOf(p);
    if (!element) return null;
    const fieldId = primaryField(p);
    if (fieldId == null) return null;
    const spec = FIELD_BY_ID.get(fieldId);
    if (!spec) return null;
    const value = p.fieldOrdinal != null && element.values.has(`${fieldId}#${p.fieldOrdinal}`) ? element.values.get(`${fieldId}#${p.fieldOrdinal}`) : recValue(element, fieldId);
    if (isMissing(value)) return { type: 'NoData', fieldId, element, coverage: this.store.coverageOf(fieldId), citations: [] };
    let quantity = asQuantity(value);
    if (quantity && p.targetUnit != null) quantity = this.store.quantityIn(element, fieldId, p.targetUnit) ?? (UnitConverter.convertQuantity(quantity, p.targetUnit) ?? quantity);
    const ranking = quantity ? this.rankOf(element, fieldId, quantity) : null;
    return { type: 'Property', element, fieldId, quantity, display: this.render(value, quantity, p.targetUnit, element, fieldId), citations: [this.citationFor(spec.id, element)], rank: ranking?.rank ?? null, rankedOutOf: ranking?.outOf ?? 0 };
  }
  rankOf(element, fieldId, q) {
    const spec = FIELD_BY_ID.get(fieldId);
    if (!spec || spec.kind !== 'Numeric' || UNRANKABLE.has(fieldId)) return null;
    const values = this.store.elements.map((e) => recQuantity(e, fieldId)).filter(Boolean).map(mid);
    if (values.length < 20) return null;
    return { rank: values.filter((v) => v > mid(q)).length + 1, outOf: values.length };
  }
  category(p) {
    const element = this.elementOf(p);
    if (!element) return null;
    const values = new Map();
    const order = [];
    let withheld = 0;
    for (const fieldId of p.fieldIds) {
      if (!this.entitlements.allowsField(fieldId)) {
        withheld++;
        continue;
      }
      const value = recValue(element, fieldId);
      if (isMissing(value)) continue;
      const q = this.store.quantityIn(element, fieldId, p.targetUnit);
      values.set(fieldId, [valued(element, q, this.render(value, q, p.targetUnit, element, fieldId))]);
      order.push(fieldId);
    }
    if (order.length === 0) {
      const tier = withheld > 0 ? this.entitlements.blockingTier(p.fieldIds) : null;
      if (tier != null) return this.locked(tier, p.fieldIds.filter((f) => !this.entitlements.allowsField(f)), element);
      return { type: 'Empty', describedFilters: describeFilters(p), citations: [] };
    }
    return { type: 'Comparison', elements: [element], fieldIds: order, values, citations: [this.citationFor(order[0], element)] };
  }
  comparative(p) {
    const elements = elementKeys(p).map((k) => this.store.element(k)).filter(Boolean);
    if (elements.length < 2) return null;
    const fieldId = primaryField(p);
    if (fieldId == null) return null;
    const first = this.store.quantityIn(elements[0], fieldId, p.targetUnit);
    if (!first) return { type: 'NoData', fieldId, element: elements[0], coverage: this.store.coverageOf(fieldId), citations: [] };
    const second = this.store.quantityIn(elements[1], fieldId, p.targetUnit);
    if (!second) return { type: 'NoData', fieldId, element: elements[1], coverage: this.store.coverageOf(fieldId), citations: [] };
    const firstWins = p.sortDescending ? mid(first) > mid(second) : mid(first) < mid(second);
    const [w, l] = firstWins ? [first, second] : [second, first];
    return {
      type: 'Comparative', winner: firstWins ? elements[0] : elements[1], loser: firstWins ? elements[1] : elements[0], fieldId, winnerValue: w, loserValue: l,
      claimHolds: p.limit === 1 ? firstWins : null, ratio: p.limit === 3 && mid(l) !== 0 ? mid(w) / mid(l) : null,
      citations: elements.map((e) => this.citationFor(fieldId, e)),
    };
  }
  neighbour(p) {
    const keys = elementKeys(p);
    if (keys.length < 2) return null;
    const from = this.store.element(keys[0]), to = this.store.element(keys[1]);
    if (!from || !to) return null;
    return { type: 'Neighbour', from, to, forward: p.limit > 0, citations: [this.citationFor('atomic_number', to)] };
  }
  formulaMass(p) {
    const result = ChemistryMath.parseFormula(p.rawQuery, this.atomicMass);
    if (!result) return null;
    const keys = elementKeys(p);
    const focus = keys.length > 0 ? this.store.element(keys[0]) : null;
    return {
      type: 'Formula', result, wantsComposition: p.fieldIds.includes('composition'),
      citations: result.parts.map((pt) => this.store.bySymbol(pt.symbol)).filter(Boolean).map((e) => this.citationFor('atomic_mass', e)).slice(0, 3),
      focus: focus && result.parts.some((pt) => pt.symbol === focus.symbol) ? focus.symbol : null,
    };
  }
  unitConvert(p) {
    const source = QuantityScanner.scan(p.rawQuery)[0];
    if (!source || p.targetUnit == null) return null;
    const converted = UnitConverter.convertAcrossBridges(source.value, source.unit, p.targetUnit);
    if (converted == null) return null;
    return { type: 'UnitConversion', value: source.value, fromUnit: source.unit, converted, toUnit: p.targetUnit, bridged: UnitConverter.isBridged(source.unit, p.targetUnit), citations: [] };
  }
  balanceEquation(p) {
    const outcome = EquationBalancer.parse(p.rawQuery, (s) => this.store.bySymbol(s) != null);
    const failed = (reason, equation = null, detail = null) => ({ type: 'BalancedEquation', reactants: [], products: [], tally: [], reason, citations: this.balancerCitations(equation), detail });
    if (outcome.kind === 'TooManySpecies') return failed('TooLarge');
    if (outcome.kind !== 'Sides') return failed('ParseFailed');
    const equation = outcome.reactants.map((s) => s.formula).join(' + ') + ' -> ' + outcome.products.map((s) => s.formula).join(' + ');
    const r = EquationBalancer.balance(outcome.reactants, outcome.products);
    if (r.kind === 'Balanced') return { type: 'BalancedEquation', reactants: r.reactants, products: r.products, tally: r.tally, reason: null, citations: this.balancerCitations(equation), detail: null };
    return failed(r.reason, equation, r.detail);
  }
  balancerCitations(equation) {
    const label = this.strings.get('balancer_tool_title');
    return [citation(label, label, 'ReactionBalancer', equation == null ? {} : { equation }, true)];
  }
  solutionCalc(p) {
    const raw = p.rawQuery;
    const inUnits = (dim, unit) => QuantityScanner.of(raw, dim).map((q) => QuantityScanner.inUnit(q, unit)).filter((v) => v != null);
    const molarities = inUnits('Molarity', 'M');
    const volumes = inUnits('Volume', 'L');
    const amounts = inUnits('Amount', 'mol');
    const gm = matchesOf(GRAMS, raw.toLowerCase())[0];
    const grams = gm ? tryNumber(gm[1]) : null;
    const compound = p.literal;
    const parsed = compound == null ? null : ChemistryMath.parseFormula(compound, this.atomicMass);
    const molarMass = parsed?.molarMass ?? null;
    const citations = parsed ? parsed.parts.map((pt) => this.store.bySymbol(pt.symbol)).filter(Boolean).map((e) => this.citationFor('atomic_mass', e)).slice(0, 3) : [];
    if (molarities.length >= 2) {
      const solved = SolutionMath.dilutionOf(molarities[0], volumes[0] ?? null, molarities[1], volumes[1] ?? null);
      if (!solved) return null;
      return { type: 'SolutionCalc', kind: 'Dilution', substance: compound, molarMass, moles: null, molarity: null, litres: null, grams: null, dilution: solved, citations };
    }
    const molesFromMass = grams != null && molarMass != null ? SolutionMath.molesOf(grams, molarMass) : null;
    const moles = amounts.length > 0 ? amounts[0] : molesFromMass;
    const done = SolutionMath.complete(moles, molarities[0] ?? null, volumes[0] ?? null);
    if (!done) return null;
    const computedMass = molarMass != null ? SolutionMath.massOf(done.moles, molarMass) : null;
    const kind = grams == null && amounts.length === 0 && molarMass != null ? 'MassNeeded' : molarities.length === 0 ? 'Molarity' : volumes.length === 0 ? 'Volume' : 'Moles';
    return { type: 'SolutionCalc', kind, substance: compound, molarMass, moles: done.moles, molarity: done.molarity, litres: done.litres, grams: computedMass ?? grams, dilution: null, citations };
  }
  decay(p) {
    const element = this.elementOf(p);
    if (!element) return null;
    const massNumber = p.limit;
    const citations = [this.citationFor('common_neutrons', element)];
    const result = (mode, o = {}) => ({
      type: 'Decay', element, massNumber, halfLifeSeconds: o.halfLife ?? null, halfLifeDisplay: o.display ?? '', stable: o.stable ?? false, mode,
      initialAmount: o.initial ?? null, finalAmount: o.final ?? null, amountUnit: o.amountUnit ?? null, elapsedSeconds: o.elapsed ?? null,
      elapsedUnit: o.elapsedUnit ?? null, halfLivesElapsed: o.halfLives ?? null, fractionRemaining: o.fraction ?? null, citations,
    });
    const iso = element.isotopes.find((i) => i.nucleons === massNumber || i.massNumber === massNumber);
    if (!iso) return result('NoHalfLife');
    if (iso.stable) return result('Stable', { display: iso.halfLifeDisplay, stable: true });
    if (iso.halfLifeSeconds == null) return result('NoHalfLife', { display: iso.halfLifeDisplay });
    const halfLife = iso.halfLifeSeconds;
    const display = iso.halfLifeDisplay;
    const time = QuantityScanner.firstOf(p.rawQuery, 'Time');
    const masses = matchesOf(GRAMS, p.rawQuery.toLowerCase()).map((m) => tryNumber(m[1])).filter((v) => v != null);
    if (time) {
      const elapsed = QuantityScanner.inUnit(time, 's');
      if (elapsed == null) return null;
      const n = DecayMath.halfLives(elapsed, halfLife);
      if (n == null) return null;
      const initial = masses.length > 0 ? masses[0] : null;
      return result(initial != null ? 'Remaining' : 'HalfLives', {
        halfLife, display, initial, final: initial != null ? DecayMath.remaining(initial, elapsed, halfLife) : null, amountUnit: initial != null ? 'g' : null,
        elapsed, elapsedUnit: time.unit, halfLives: n, fraction: DecayMath.fractionRemaining(n),
      });
    }
    if (masses.length >= 2) {
      const elapsed = DecayMath.elapsedFor(masses[0], masses[1], halfLife);
      if (elapsed == null) return null;
      const n = DecayMath.halfLives(elapsed, halfLife);
      if (n == null) return null;
      return result('Elapsed', { halfLife, display, initial: masses[0], final: masses[1], amountUnit: 'g', elapsed, elapsedUnit: 's', halfLives: n, fraction: masses[1] / masses[0] });
    }
    return null;
  }
  nuclide(p) {
    const element = this.elementOf(p);
    if (!element) return null;
    const n = ChemistryMath.neutronsIn(p.limit, element.atomicNumber);
    if (n == null) return null;
    return { type: 'Nuclide', element, massNumber: p.limit, protons: element.atomicNumber, neutrons: n, citations: [this.citationFor('atomic_number', element)] };
  }
  isotopeComparison(p) {
    const refs = p.entities.filter((e) => e.type === 'Nuclide');
    if (refs.length < 2) return null;
    const left = this.nuclideFacts(refs[0]);
    const right = this.nuclideFacts(refs[1]);
    if (!left || !right) return null;
    const citations = distinct([this.citationFor('common_neutrons', left.element), this.citationFor('common_neutrons', right.element)], (c) => c.source);
    return { type: 'IsotopeComparison', left, right, citations };
  }
  nuclideFacts(ref) {
    const element = this.store.element(ref.key);
    if (!element) return null;
    const n = ChemistryMath.neutronsIn(ref.massNumber, element.atomicNumber);
    if (n == null) return null;
    return { element, massNumber: ref.massNumber, protons: element.atomicNumber, neutrons: n, isotope: element.isotopes.find((i) => i.nucleons === ref.massNumber || i.massNumber === ref.massNumber) ?? null };
  }
  moleConversion(p) {
    const lowered = p.rawQuery.toLowerCase();
    const element = this.elementOf(p);
    const mm = MOLE_QUANTITY.exec(lowered);
    const moles = mm ? tryNumber(mm[1]) : null;
    if (moles == null) {
      const gm = matchesOf(GRAMS, lowered)[0];
      const grams = gm ? tryNumber(gm[1]) : null;
      if (grams == null) return null;
      if (p.literal != null) {
        const parsed = ChemistryMath.parseFormula(p.literal, this.atomicMass);
        if (!parsed) return null;
        const from = ChemistryMath.massToMoles(grams, parsed.molarMass);
        if (from == null) return null;
        return { type: 'MoleConversion', moles: from, particles: ChemistryMath.molesToParticles(from), substance: parsed.formula, toParticles: false, grams, mass: null, molarMass: null, massFirst: false, citations: [] };
      }
      const molar = element ? recQuantity(element, 'atomic_mass')?.value : null;
      if (molar == null) return null;
      const conv = ChemistryMath.massToMoles(grams, molar);
      if (conv == null) return null;
      return { type: 'MoleConversion', moles: conv, particles: ChemistryMath.molesToParticles(conv), substance: this.displayName(element), toParticles: false, grams, mass: null, molarMass: null, massFirst: false, citations: [this.citationFor('atomic_mass', element)] };
    }
    // Named, the substance has a molar mass, and that many moles of it a mass.
    const formula = p.literal != null ? ChemistryMath.parseFormula(p.literal, this.atomicMass) : null;
    const molarMass = formula?.molarMass ?? (element ? recQuantity(element, 'atomic_mass')?.value ?? null : null);
    return {
      type: 'MoleConversion', moles, particles: ChemistryMath.molesToParticles(moles), substance: formula ? formula.formula : element ? this.displayName(element) : null,
      toParticles: true, grams: null, mass: molarMass == null ? null : moles * molarMass, molarMass, massFirst: mentionsAny(TextMatching.normalizeForLookup(p.rawQuery), Lexicon.MASS_WORDS),
      compound: formula != null, citations: element && !formula && molarMass != null ? [this.citationFor('atomic_mass', element)] : [],
    };
  }
  isotopes(p) {
    const element = this.elementOf(p);
    if (!element) return { type: 'Empty', describedFilters: [], citations: [] };
    const all = element.isotopes;
    if (all.length === 0) return { type: 'NoData', fieldId: 'isotopes', element, coverage: this.store.elements.filter((e) => e.isotopes.length > 0).length, citations: [] };
    const ordered = orderBy(all, desc((i) => (i.stable ? 1 : 0)), desc((i) => i.halfLifeSeconds ?? 0));
    return { type: 'Isotopes', element, shown: ordered.slice(0, p.limit), total: all.length, stableCount: all.filter((i) => i.stable).length, citations: [this.citationFor('common_neutrons', element)] };
  }
  safety(p) {
    const element = this.elementOf(p);
    if (!element) return { type: 'Empty', describedFilters: [], citations: [] };
    if (!element.nfpa) {
      if (element.radioactive) return { type: 'Safety', element, nfpa: { health: null, flammability: null, instability: null, special: null }, radioactive: true, citations: [this.citationFor('radioactive', element)] };
      return { type: 'NoData', fieldId: 'nfpa_health', element, coverage: this.store.coverageOf('nfpa_health'), citations: [] };
    }
    return { type: 'Safety', element, nfpa: element.nfpa, radioactive: element.radioactive, citations: [this.citationFor('nfpa_health', element)] };
  }
  emissionSpectrum(p) {
    const elements = elementKeys(p).map((k) => this.store.element(k)).filter(Boolean);
    const element = elements[0];
    if (!element) return { type: 'Empty', describedFilters: [], citations: [] };
    let label = this.strings.getOrNull('emission_spectrum_colon')?.replaceAll(':', '').trim();
    if (!label || label.startsWith('str:')) label = 'Emission spectrum';
    return { type: 'EmissionSpectrum', element, elements, citations: elements.map((e) => citation(label, this.displayName(e), 'Emission', { id: e.symbol }, true)) };
  }
  comparison(p) {
    const elements = elementKeys(p).map((k) => this.store.element(k)).filter(Boolean);
    if (elements.length < 2) return null;
    const values = new Map();
    for (const fieldId of p.fieldIds) {
      values.set(fieldId, elements.map((e) => {
        const q = this.store.quantityIn(e, fieldId, p.targetUnit);
        return valued(e, q, this.render(recValue(e, fieldId), q, p.targetUnit, e, fieldId));
      }));
    }
    return { type: 'Comparison', elements, fieldIds: p.fieldIds, values, citations: elements.map((e) => this.citationFor(p.fieldIds[0] ?? 'name', e)) };
  }
  trend(p) {
    const fieldId = p.fieldIds[0];
    if (fieldId == null) return { type: 'Empty', describedFilters: describeFilters(p), citations: [] };
    const pool = orderBy(candidates(p, this.store), (e) => e.atomicNumber);
    const points = pool.map((e) => {
      const q = this.store.quantityIn(e, fieldId, p.targetUnit);
      return q ? valued(e, q, this.render(recValue(e, fieldId), q, p.targetUnit, e, fieldId)) : null;
    }).filter(Boolean);
    if (!points.length) return pool.length === 0 ? { type: 'Empty', describedFilters: describeFilters(p), citations: [] } : { type: 'NoData', fieldId, element: null, coverage: this.store.coverageOf(fieldId), citations: [] };
    return { type: 'Trend', fieldId, points, missing: pool.length - points.length, wholeTable: p.filters.length === 0, citations: distinct([points[0], points[points.length - 1]]).map((pt) => this.citationFor(fieldId, pt.element)) };
  }
  explanation(p) {
    const ex = p.literal != null ? this.explanations.byKey(p.literal) : null;
    if (!ex) return null;
    const trend = ex.card?.type === 'Trend' && this.entitlements.allowsField(ex.card.fieldId) ? this.trend(makePlan('Trend', { fieldIds: [ex.card.fieldId], filters: ex.card.filter ? [ex.card.filter] : [] })) : null;
    const t = trend?.type === 'Trend' ? trend : null;
    const ionization = ex.card?.type === 'Ionization' ? this.store.element(ex.card.elementKey) : null;
    const pictured = ex.card?.type === 'Picture' ? this.store.element(ex.card.elementKey) : null;
    return {
      type: 'Explanation', key: ex.key, text: ex.text, language: ex.language, explainedTrend: t, ionization, about: ex.about != null ? this.store.element(ex.about) : null,
      picture: pictured ? { kind: ex.card.kind, element: pictured } : null, citations: t?.citations ?? [],
    };
  }
  elementList(p) {
    const cands = candidates(p, this.store);
    const fieldId = p.sortField;
    if (fieldId == null) return { type: 'ElementList', results: cands.map((e) => valued(e, null, this.displayName(e))), fieldId: null, matched: cands.length, missing: 0, descending: p.sortDescending, citations: [], rankOffset: 0, runnerUp: null };
    const subsetOnly = this.store.elements.filter((e) => p.filters.filter((f) => f.type !== 'FieldCompare' || f.fieldId !== fieldId).every((f) => filterOk(f, e, this.store)));
    const missing = subsetOnly.filter((e) => this.store.quantityIn(e, fieldId, p.targetUnit) == null).length;
    const vals = cands.map((e) => {
      const q = this.store.quantityIn(e, fieldId, p.targetUnit);
      return q ? valued(e, q, this.render(recValue(e, fieldId), q, p.targetUnit, e, fieldId)) : null;
    }).filter(Boolean);
    if (!vals.length) return subsetOnly.length === 0 ? { type: 'Empty', describedFilters: describeFilters(p), citations: [] } : { type: 'NoData', fieldId, element: null, coverage: this.store.coverageOf(fieldId), citations: [] };
    const sorted = p.sortDescending ? orderBy(vals, desc((v) => mid(v.quantity))) : orderBy(vals, (v) => mid(v.quantity));
    const offset = Math.max((p.fieldOrdinal ?? 1) - 1, 0);
    const shown = sorted.slice(offset, offset + p.limit);
    if (!shown.length) return { type: 'Empty', describedFilters: describeFilters(p), citations: [] };
    return { type: 'ElementList', results: shown, fieldId, matched: cands.length, missing, descending: p.sortDescending, citations: shown.map((v) => this.citationFor(fieldId, v.element)), rankOffset: offset, runnerUp: p.limit === 1 && offset + 1 < sorted.length ? sorted[offset + 1] : null };
  }
  aggregate(p) {
    const explicit = elementKeys(p).map((k) => this.store.element(k)).filter(Boolean);
    const cands = explicit.length > 1 ? explicit : candidates(p, this.store);
    if (p.aggregation === 'Count') return { type: 'Aggregate', aggregation: 'Count', fieldId: primaryField(p) ?? '', value: cands.length, unit: null, contributors: cands.map((e) => valued(e, null, this.displayName(e))), missing: 0, citations: [] };
    const fieldId = primaryField(p);
    if (fieldId == null) return { type: 'Empty', describedFilters: describeFilters(p), citations: [] };
    const vals = cands.map((e) => {
      const q = this.store.quantityIn(e, fieldId, p.targetUnit);
      return q ? valued(e, q, this.render(recValue(e, fieldId), q, p.targetUnit, e, fieldId)) : null;
    }).filter(Boolean);
    if (!vals.length) return { type: 'NoData', fieldId, element: null, coverage: this.store.coverageOf(fieldId), citations: [] };
    const nums = vals.map((v) => mid(v.quantity)).sort((a, b) => a - b);
    const sum = nums.reduce((a, b) => a + b, 0);
    const n = nums.length;
    const value = {
      Avg: sum / n, Sum: sum, Min: nums[0], Max: nums[n - 1],
      Median: n % 2 === 1 ? nums[Math.floor(n / 2)] : (nums[n / 2 - 1] + nums[n / 2]) / 2, Range: nums[n - 1] - nums[0],
    }[p.aggregation] ?? sum / n;
    return { type: 'Aggregate', aggregation: p.aggregation, fieldId, value, unit: vals[0].quantity?.unit ?? null, contributors: vals, missing: cands.length - vals.length, citations: [this.citationFor(fieldId, vals[0].element)] };
  }
  dataset(p) {
    const ref = p.entities.find((e) => e.type === 'DatasetRow');
    if (!ref) return null;
    const row = this.datasets.row(ref.dataset, ref.id);
    if (!row) return null;
    const more = p.literal != null ? this.explanation(p) : null;
    return { type: 'Dataset', row, explanation: more, citations: [citation(row.title, ref.dataset, row.deepLink, { id: row.id }, true)] };
  }
  displayName(element) {
    const name = this.localized?.name(element.key);
    if (name && name.trim()) return name;
    return element.key.length === 0 ? element.key : element.key[0].toUpperCase() + element.key.slice(1);
  }
  render(value, quantity, targetUnit, element = null, fieldId = null) {
    if (targetUnit != null && quantity) return UnitConverter.formatValue(quantity.value) + (quantity.unit != null ? ` ${quantity.unit}` : '');
    if (quantity) return this.withUnit(fieldId, quantity);
    if (element && fieldId != null) {
      const t = this.translated(element, fieldId);
      if (t != null) return t;
    }
    switch (value?.kind) {
      case 'text': return value.raw;
      case 'enum': return value.localized;
      case 'trace': return this.strings.get('ai_value_trace');
      case 'struct': return Object.entries(value.parts).map(([k, q]) => `${k}: ${q.display}`).join(', ');
      default: return '';
    }
  }
  withUnit(fieldId, q) {
    const spec = fieldId != null ? FIELD_BY_ID.get(fieldId) : null;
    return spec ? displayWithUnit(spec, q, (k) => this.strings.get(k)) : q.display;
  }
  translated(element, fieldId) {
    const spec = FIELD_BY_ID.get(fieldId);
    if (!spec || !spec.localized) return null;
    return this.localized?.text(element.key, fieldId) ?? null;
  }
  citationFor(fieldId, element) {
    const spec = FIELD_BY_ID.get(fieldId);
    const label = spec ? this.strings.getOrNull(spec.labelKey) : null;
    return citation((label ?? fieldId).replaceAll(':', '').trim(), this.displayName(element), spec?.deepLink ?? 'ElementInfo', { key: element.key });
  }
  gasLaw(p) {
    const raw = p.rawQuery;
    const first = (dim, unit) => QuantityScanner.of(raw, dim).map((q) => QuantityScanner.inUnit(q, unit)).find((v) => v != null) ?? null;
    const atm = first('Pressure', 'atm');
    const litres = first('Volume', 'L');
    const kelvin = first('Temperature', 'K');
    const amount = first('Amount', 'mol');
    const gm = matchesOf(GRAMS, raw.toLowerCase())[0];
    const grams = gm ? tryNumber(gm[1]) : null;
    const formula = p.literal != null ? ChemistryMath.parseFormula(p.literal, this.atomicMass) : null;
    const moles = amount ?? (grams != null && formula ? grams / formula.molarMass : null);
    const stp = p.evidence.includes('stp');
    const solution = GasLaw.solve(atm ?? (stp ? GasLaw.STP_ATM : null), litres, moles, kelvin ?? (stp ? GasLaw.STP_KELVIN : null));
    if (!solution) return null;
    const citations = formula ? formula.parts.map((pt) => this.store.bySymbol(pt.symbol)).filter(Boolean).map((e) => this.citationFor('atomic_mass', e)).slice(0, 3) : [];
    return { type: 'GasLaw', solution, substance: formula?.formula ?? null, grams: amount == null && formula ? grams : null, molarMass: formula?.molarMass ?? null, stp: stp && (atm == null || kelvin == null), citations };
  }
  composition = (formula) => {
    const p = ChemistryMath.parseFormula(formula, this.atomicMass);
    return p ? new Map(p.parts.map((x) => [x.symbol, x.count])) : null;
  };
  ph(p) {
    if (p.literal == null) return null;
    const molarity = QuantityScanner.of(p.rawQuery, 'Molarity').map((q) => QuantityScanner.inUnit(q, 'M')).find((v) => v != null) ?? null;
    if (molarity == null) return null;
    const strong = AcidBase.strong(p.literal, this.composition);
    if (!strong) return null;
    const result = AcidBase.solve(strong.formula, strong.base, molarity);
    return result ? { type: 'Ph', result, citations: [] } : null;
  }
  atomicMassCitations(symbols) {
    return [...symbols].map((s) => this.store.bySymbol(s)).filter(Boolean).map((e) => this.citationFor('atomic_mass', e)).slice(0, 3);
  }
  empiricalFormula(p) {
    if (p.literal == null) return null;
    const parts = p.literal.split('|');
    const molarMass = parts.length > 1 ? tryNumber(parts[1]) : null;
    const body = parts[0];
    let result;
    if (body.startsWith('formula:')) {
      const parsed = ChemistryMath.parseFormula(body.slice(8), this.atomicMass);
      if (!parsed) return null;
      const counts = new Map();
      for (const pt of parsed.parts) counts.set(pt.symbol, (counts.get(pt.symbol) ?? 0) + pt.count);
      result = Empirical.fromFormula(parsed.formula, counts, this.atomicMass);
      if (result && molarMass != null) result = { ...result, molecularFormula: Empirical.molecularOf(result.counts, result.empiricalMass, molarMass) };
    } else {
      const masses = new Map();
      for (const entry of body.split(';')) {
        const pair = entry.split('=');
        const v = pair.length === 2 ? tryNumber(pair[1]) : null;
        if (v == null) return null;
        masses.set(pair[0], v);
      }
      result = Empirical.fromMasses(masses, this.atomicMass, molarMass);
    }
    return result ? { type: 'EmpiricalFormula', result, citations: this.atomicMassCitations(result.counts.keys()) } : null;
  }
  stoichiometry(p) {
    const parts = p.literal?.split('|');
    if (!parts || parts.length !== 3) return null;
    const sides = EquationBalancer.parse(parts[0], (s) => this.store.bySymbol(s) != null);
    if (sides.kind !== 'Sides') return null;
    const balanced = EquationBalancer.balance(sides.reactants, sides.products);
    if (balanced.kind !== 'Balanced') return null;
    const lines = [];
    for (const [term, reactant] of [...balanced.reactants.map((t) => [t, true]), ...balanced.products.map((t) => [t, false])]) {
      const parsed = ChemistryMath.parseFormula(term.formula, this.atomicMass);
      if (!parsed) return null;
      lines.push({ formula: term.formula, coefficient: term.coefficient, molarMass: parsed.molarMass, reactant });
    }
    const givens = [];
    for (const entry of parts[1].split(';').filter(Boolean)) {
      const pair = entry.split('=');
      if (pair.length !== 2) return null;
      const amount = pair[1].split(' ');
      const number = amount.length === 2 ? tryNumber(amount[0]) : null;
      if (number == null) return null;
      const index = lines.findIndex((l) => l.formula === pair[0]);
      if (index < 0) return null;
      givens.push(amount[1] === 'mol' ? { index, moles: number, grams: null } : { index, moles: number / lines[index].molarMass, grams: number });
    }
    const result = Stoichiometry.solve(lines, givens);
    if (!result) return null;
    const targets = parts[2].split(',').filter(Boolean).map((f) => lines.findIndex((l) => l.formula === f)).filter((i) => i >= 0);
    return { type: 'Stoichiometry', result, targets, citations: this.atomicMassCitations(distinct(sides.reactants.flatMap((s) => [...s.counts.keys()]))) };
  }
  ionElectrons(p) {
    const [symbol, size] = p.literal.split(':');
    const element = this.store.bySymbol(symbol);
    const charge = parseInt(size, 10);
    if (!element || !Number.isFinite(charge) || element.atomicNumber - charge < 0) return null;
    return { type: 'IonElectrons', element, charge, electrons: element.atomicNumber - charge, citations: [this.citationFor('protons', element)] };
  }
  ionConfig(p) {
    const parts = p.literal?.split(':');
    if (!parts || parts.length !== 2) return null;
    if (!/^[+-]?\d+$/.test(parts[1])) return null;
    const charge = parseInt(parts[1], 10);
    if (charge === 0) return null;
    const element = this.store.bySymbol(parts[0]);
    if (!element) return null;
    const outer = recValue(element, 'electron_configuration');
    if (outer.kind !== 'text') return null;
    const neutral = IonConfig.ion(element.atomicNumber, outer.raw, 0);
    const ion = IonConfig.ion(element.atomicNumber, outer.raw, charge);
    if (!neutral || !ion) return null;
    return { type: 'IonConfiguration', element, charge, neutral, ion, citations: [this.citationFor('electron_configuration', element)] };
  }
}
import { filterMatches as filterOk } from './plan.js';
const describeFilters = (p) => p.filters.map((f) => f.type);

// ---------- AiEngine ----------
export function resultKeys(r) {
  switch (r.type) {
    case 'EmissionSpectrum': return r.elements.map((e) => e.key);
    case 'Property': case 'Isotopes': case 'Safety': case 'Nuclide': case 'Decay': case 'IonConfiguration':
      return [r.element.key];
    case 'Comparison': return r.elements.map((e) => e.key);
    case 'ElementList': return r.results.map((v) => v.element.key);
    case 'Trend': return r.points.map((v) => v.element.key);
    case 'IonElectrons': return [r.element.key];
    case 'Explanation': return r.explainedTrend?.points.map((v) => v.element.key) ?? (r.about ? [r.about.key] : r.ionization ? [r.ionization.key] : []);
    case 'Aggregate': return r.contributors.map((v) => v.element.key);
    case 'Comparative': return [r.winner.key, r.loser.key];
    case 'Neighbour': return [r.to.key];
    case 'IsotopeComparison': return distinct([r.left.element.key, r.right.element.key]);
    case 'NoData': case 'Locked': return r.element ? [r.element.key] : [];
    default: return [];
  }
}

export class AiEngine {
  constructor(store, datasets, localized, strings, entities, retriever, entitlements = null, cardPolicy = null, explanations = null) {
    this.store = store;
    this.planner = new QueryPlanner(store, datasets, entities, new FieldResolver(strings), retriever, explanations);
    this.executor = new QueryExecutor(store, datasets, localized, strings, entitlements, explanations);
    this.composer = new AnswerComposer(store, localized, strings, cardPolicy);
    this.questionParts = new QuestionParts(this.planner);
    this.lastPlan = null;
    this.lastDecline = null;
  }
  answer(query, state) {
    this.lastPlan = null;
    this.lastDecline = null;
    if (!query || !query.trim()) return this.declined('NoMatch');
    const found = this.isListed(query) ? null : this.several(ClauseSplitter.sentences(query), state);
    const body = found ?? this.body(query, state);
    if (!body) return null;
    return { text: body.text + this.composer.citationsFor(body.citations), actions: body.actions, cards: body.cards, card: body.cards[0] ?? null };
  }
  /**
   * The answer to `query` without its sources, which stand once under everything that is said together:
   * { text, cards, actions, citations, about: the elements it names }. One sentence, that may ask for several things.
   */
  body(query, state) {
    this.lastPlan = null;
    this.lastDecline = null;
    // A question with an answer of its own is not split in two: "difference between fission and fusion".
    const listed = this.isListed(query);
    const p = this.planner.plan(query, state);
    const claimed = p.intent !== 'Unknown' && p.confidence >= this.planner.threshold;
    const plans = !listed && (claimed || p.intent === 'Unknown') ? this.partPlans(query, p, state) : null;
    const spread = plans ? this.run(plans, state) : null;
    if (spread) return spread;
    const joined = listed ? null : this.several(ClauseSplitter.clauses(query), state);
    if (joined) return joined;
    if (!claimed) return this.declined(p.intent === 'Unknown' ? p.declined ?? 'NoMatch' : 'LowConfidence');
    return this.run([p], state) ?? this.declined('NoResult');
  }
  /** The plans `query` needs, or null when `p` is enough. */
  partPlans(query, p, state) {
    const parts = this.questionParts.of(query, p, state);
    if (parts || !['PropertyLookup', 'Unknown'].includes(p.intent) || state.lastPlan?.intent !== 'Trend') return parts;
    // "The trend of electronegativity in group 17 and ionization energy in period 3": the second is a trend too.
    const trend = this.planner.plan(`${Lexicon.TREND_WORDS[0]} ${query}`, state);
    return trend.intent === 'Trend' && trend.filters.length && this.planner.entities.resolveAll(query, 1).length === 0 ? [trend] : null;
  }
  /** What `plans` say, one after another; null unless each of them says something. */
  run(plans, state) {
    const scratch = state.copyOf();
    const said = new Assembly();
    const citations = [];
    const actions = [];
    for (const p of plans) {
      const result = this.executor.execute(p);
      const composed = result ? this.composer.composeBody(result, p) : null;
      if (!composed?.text?.trim()) return null;
      said.add(composed.text, composed.cards);
      // On its own a card stands after everything that is said, the sources too.
      if (plans.length === 1 && composed.cards.length === 1) said.cards = composed.cards;
      citations.push(...result.citations);
      actions.push(...composed.actions);
      scratch.noteAnswer(p, resultKeys(result));
    }
    const last = plans[plans.length - 1];
    const about = distinct(plans.flatMap((p) => elementKeys(p)));
    // What comes next is about all of it: "which is denser?" after two elements, "and silver?" after two values.
    if (plans.length > 1) {
      const values = plans.filter((p) => p.intent === 'PropertyLookup');
      if (about.length === 1 && values.length) scratch.noteAnswer(withPlan(values[0], { fieldIds: distinct(values.flatMap((p) => p.fieldIds)) }), about);
      scratch.noteTogether(about);
    }
    state.adopt(scratch);
    this.lastPlan = last;
    const sources = distinct(citations, (c) => `${c.label}\u0000${c.source}`);
    return { text: said.text, cards: said.cards, about, citations: plans.length > 1 ? sources : sources.slice(0, SOURCES_OF_ONE), actions: distinct(actions, (a) => a.label) };
  }
  declined(reason) {
    this.lastDecline = reason;
    return null;
  }
  /** The answers to `parts` together, each read in the light of the one before; null unless all of them have one. */
  several(parts, state) {
    if (parts.length < 2) return null;
    const scratch = state.copyOf();
    const said = new Assembly();
    const bodies = [];
    for (const part of parts) {
      const body = this.body(part, scratch);
      if (!body) return null;
      said.add(body.text, body.cards);
      bodies.push(body);
    }
    const about = distinct(bodies.flatMap((b) => b.about));
    scratch.noteTogether(about);
    state.adopt(scratch);
    return {
      text: said.text, cards: said.cards, about, citations: distinct(bodies.flatMap((b) => b.citations), (c) => `${c.label}\u0000${c.source}`),
      actions: distinct(bodies.flatMap((b) => b.actions), (a) => a.label),
    };
  }
  plan(query, state) {
    return this.planner.plan(query, state);
  }
  /** Whether an explanation lists `query` as one of its questions. */
  isListed(query) {
    return this.planner.listedPlan(query) != null;
  }
  /** The questions to offer after the explanation `key`. */
  nextQuestions(key) {
    return this.planner.explanations.nextQuestions?.(key) ?? [];
  }
  wouldAnswer(query, state) {
    const p = this.planner.plan(query, state.copyOf());
    return p && p.intent !== 'Unknown' && p.confidence >= this.planner.threshold ? p : null;
  }
  answerFor(intent, elementKey) {
    const p = makePlan(intent, { entities: [Ent.element(elementKey)], limit: intent === 'Isotopes' ? 8 : 1, confidence: 1 });
    const result = this.executor.execute(p);
    if (!result) return null;
    this.lastPlan = p;
    return this.composer.compose(result, p);
  }
  fieldAnswerFor(elementKey, fieldId) {
    const element = this.store.element(elementKey);
    if (!element || isMissing(recValue(element, fieldId))) return null;
    const p = makePlan('PropertyLookup', { entities: [Ent.element(elementKey)], fieldIds: [fieldId], confidence: 1 });
    const result = this.executor.execute(p);
    if (!result) return null;
    this.lastPlan = p;
    return this.composer.compose(result, p);
  }
  categoryAnswerFor(elementKey, category) {
    const element = this.store.element(elementKey);
    if (!element) return null;
    const populated = fieldsInCategory(category).filter((s) => !isMissing(recValue(element, s.id))).map((s) => s.id);
    if (!populated.length) return null;
    const p = makePlan('CategoryLookup', { entities: [Ent.element(elementKey)], fieldIds: populated, confidence: 1 });
    const result = this.executor.execute(p);
    if (!result) return null;
    this.lastPlan = p;
    return this.composer.compose(result, p);
  }
}
