// Ask Atomic: the typed query plan (Windows Atomic.Core/Ai/Engine/QueryPlan.cs, DialogueState.cs, Entitlements.cs).
// Enums are the C# names as strings; records are plain objects, `with` is a spread.

export const Intent = Object.freeze(Object.fromEntries([
  'PropertyLookup', 'CategoryLookup', 'Comparison', 'Superlative', 'FilterList', 'Aggregate', 'Isotopes', 'Safety',
  'EmissionSpectrum', 'FormulaMass', 'NuclideCount', 'IsotopeComparison', 'Comparative', 'Neighbour', 'MoleConversion',
  'UnitConvert', 'BalanceEquation', 'SolutionCalc', 'DecayCalc', 'DatasetLookup', 'Trend', 'Explanation', 'GasLaw',
  'PhCalc', 'IonConfig', 'EmpiricalFormula', 'Stoichiometry', 'Unknown',
].map((n) => [n, n])));

export const CALCULATIONS = new Set(['FormulaMass', 'MoleConversion', 'BalanceEquation', 'SolutionCalc', 'DecayCalc', 'GasLaw', 'PhCalc', 'IonConfig', 'EmpiricalFormula', 'Stoichiometry']);

export const Op = Object.freeze({ Gt: 'Gt', Gte: 'Gte', Lt: 'Lt', Lte: 'Lte', Eq: 'Eq', Between: 'Between' });
export const Aggregation = Object.freeze({ None: 'None', Min: 'Min', Max: 'Max', Avg: 'Avg', Sum: 'Sum', Count: 'Count', Median: 'Median', Range: 'Range' });

// ---------- Entity references ----------
export const Ent = {
  element: (key) => ({ type: 'Element', key }),
  datasetRow: (dataset, id) => ({ type: 'DatasetRow', dataset, id }),
  nuclide: (key, massNumber) => ({ type: 'Nuclide', key, massNumber }),
};

// ---------- Filters ----------
export const F = {
  fieldCompare: (fieldId, op, value, high = null) => ({ type: 'FieldCompare', fieldId, op, value, high }),
  inSeries: (series) => ({ type: 'InSeries', series: new Set(series) }),
  inBlock: (block) => ({ type: 'InBlock', block }),
  inPhase: (phase) => ({ type: 'InPhase', phase }),
  isRadioactive: (radioactive) => ({ type: 'IsRadioactive', radioactive }),
  inPeriod: (period) => ({ type: 'InPeriod', period }),
  inGroup: (group) => ({ type: 'InGroup', group }),
  isMetal: (metal) => ({ type: 'IsMetal', metal }),
  isSynthetic: (synthetic) => ({ type: 'IsSynthetic', synthetic }),
  excludes: (keys) => ({ type: 'Excludes', keys: new Set(keys) }),
};

const METALS = new Set(['AlkaliMetal', 'AlkalineEarthMetal', 'TransitionMetal', 'PostTransitionMetal', 'Lanthanoid', 'Actinide']);
const NONMETALS = new Set(['ReactiveNonmetal', 'OtherNonmetal', 'NobleGas', 'Halogen']);
export const isMetalSeries = (s) => METALS.has(s);
export const isNonmetalSeries = (s) => NONMETALS.has(s);

export function filterMatches(f, element, store) {
  switch (f.type) {
    case 'FieldCompare': {
      const actual = store.quantityIn(element, f.fieldId, f.value.unit);
      if (!actual) return false;
      const mid = qMid(actual);
      switch (f.op) {
        case 'Gt': return mid > f.value.value;
        case 'Gte': return mid >= f.value.value;
        case 'Lt': return mid < f.value.value;
        case 'Lte': return mid <= f.value.value;
        case 'Eq': return Math.abs(mid - f.value.value) < 1e-6;
        case 'Between': return f.high != null && mid >= f.value.value && mid <= f.high;
      }
      throw new Error(`unhandled operator ${f.op}`);
    }
    case 'InSeries': return f.series.has(element.series);
    case 'InBlock': return element.block === f.block;
    case 'InPhase': return element.phase === f.phase;
    case 'IsRadioactive': return element.radioactive === f.radioactive;
    case 'InPeriod': return element.period === f.period;
    case 'InGroup': return element.groupNumber === f.group;
    case 'IsMetal': return isMetalSeries(element.series) === f.metal;
    case 'IsSynthetic': return element.synthetic === f.synthetic;
    case 'Excludes': return !f.keys.has(element.key);
  }
  throw new Error(`unhandled filter ${f.type}`);
}

/** Value equality of two filters (C# records compare by value). */
export function filterEquals(a, b) {
  if (a === b) return true;
  if (a.type !== b.type) return false;
  // A record holding a set compares the set by reference in C#, as here.
  if (a.type === 'InSeries') return a.series === b.series;
  if (a.type === 'Excludes') return a.keys === b.keys;
  return JSON.stringify(a) === JSON.stringify(b);
}

export const qMid = (q) => (q.high != null ? (q.value + q.high) / 2 : q.value);
export const qIsRange = (q) => q.high != null;

export const DECLINE_WIRE = {
  Conversational: 'conversational', NoSuchElement: 'no_such_element', UnbackedConcept: 'unbacked_concept',
  Narrative: 'narrative', Etymology: 'etymology', UnexplainedWhy: 'unexplained_why', CompoundProperty: 'compound_property',
  NoMatch: 'no_match', LowConfidence: 'low_confidence', NoResult: 'no_result',
};

/** QueryPlan(...) with the C# defaults. */
export function plan(intent, o = {}) {
  return {
    intent,
    entities: o.entities ?? [],
    fieldIds: o.fieldIds ?? [],
    fieldOrdinal: o.fieldOrdinal ?? null,
    filters: o.filters ?? [],
    aggregation: o.aggregation ?? 'None',
    sortField: o.sortField ?? null,
    sortDescending: o.sortDescending ?? true,
    limit: o.limit ?? 1,
    targetUnit: o.targetUnit ?? null,
    literal: o.literal ?? null,
    confidence: o.confidence ?? 0,
    rawQuery: o.rawQuery ?? '',
    evidence: o.evidence ?? [],
    declined: o.declined ?? null,
    showSteps: o.showSteps ?? false,
  };
}
export const withPlan = (p, o) => ({ ...p, ...o });
export const primaryField = (p) => (p.fieldIds.length ? p.fieldIds[0] : null);
export const elementKeys = (p) => p.entities.filter((e) => e.type === 'Element').map((e) => e.key);
export const candidates = (p, store) => store.elements.filter((e) => p.filters.every((f) => filterMatches(f, e, store)));

// ---------- DialogueState ----------
const MAX_RECENT = 4;
export class DialogueState {
  constructor() {
    this.focusElement = null;
    this.recentElements = [];
    this.lastFieldIds = [];
    this.lastPlan = null;
    this.lastResultKeys = [];
    this.lastTargetUnit = null;
    this.activeLanguage = 'en';
    this.pendingQuizAnswer = null;
    this._shared = [];
    this._sharedFor = null;
  }
  get sharedFieldIds() {
    return this._shared;
  }
  noteShared(elementKey, fieldIds) {
    if (elementKey == null) return;
    if ((elementKey || '').toLowerCase() !== (this._sharedFor || '').toLowerCase() || this._sharedFor == null) {
      this._shared = [];
      this._sharedFor = elementKey;
    }
    for (const id of fieldIds) if (!this._shared.includes(id)) this._shared.push(id);
  }
  hasShared(elementKey, fieldId) {
    return this._sharedFor != null && elementKey.toLowerCase() === this._sharedFor.toLowerCase() && this._shared.includes(fieldId);
  }
  noteAnswer(p, resultKeys) {
    this.lastPlan = p;
    if (p.fieldIds.length) this.lastFieldIds = p.fieldIds;
    if (p.targetUnit != null) this.lastTargetUnit = p.targetUnit;
    if (!resultKeys.length) return;
    this.lastResultKeys = resultKeys;
    this.focusElement = resultKeys[0];
    if (elementKeys(p).length === 1) this.noteShared(this.focusElement, p.fieldIds);
    for (let i = resultKeys.length - 1; i >= 0; i--) {
      this.recentElements = this.recentElements.filter((k) => k !== resultKeys[i]);
      this.recentElements.unshift(resultKeys[i]);
    }
    while (this.recentElements.length > MAX_RECENT) this.recentElements.pop();
  }
  /** Several answers were about `keys` together, which "which is denser" then asks between. */
  noteTogether(keys) {
    if (keys.length < 2) return;
    this.lastResultKeys = keys;
    this.recentElements = [...keys, ...this.recentElements.filter((k) => !keys.includes(k))].slice(0, MAX_RECENT);
  }
  copyOf() {
    const c = new DialogueState();
    Object.assign(c, {
      focusElement: this.focusElement, lastFieldIds: this.lastFieldIds, lastPlan: this.lastPlan,
      lastResultKeys: this.lastResultKeys, lastTargetUnit: this.lastTargetUnit, activeLanguage: this.activeLanguage,
    });
    c.recentElements = [...this.recentElements];
    c._shared = [...this._shared];
    c._sharedFor = this._sharedFor;
    return c;
  }
  adopt(o) {
    this.focusElement = o.focusElement;
    this.recentElements = [...o.recentElements];
    this.lastFieldIds = o.lastFieldIds;
    this.lastPlan = o.lastPlan;
    this.lastResultKeys = o.lastResultKeys;
    this.lastTargetUnit = o.lastTargetUnit;
    this._shared = [...o._shared];
    this._sharedFor = o._sharedFor;
  }
  clear() {
    this.focusElement = null;
    this.recentElements = [];
    this.lastFieldIds = [];
    this.lastPlan = null;
    this.lastResultKeys = [];
    this.lastTargetUnit = null;
    this.pendingQuizAnswer = null;
    this._shared = [];
    this._sharedFor = null;
  }
}

// ---------- Entitlements ----------
const TIER_RANK = { Free: 0, Pro: 1, ProPlus: 2 };
export class Entitlements {
  constructor(isPro = true, isProPlus = true) {
    this.isPro = isPro;
    this.isProPlus = isProPlus;
  }
  allows(tier) {
    if (tier === 'Free') return true;
    if (tier === 'Pro') return this.isPro || this.isProPlus;
    if (tier === 'ProPlus') return this.isProPlus;
    throw new Error(`unhandled tier ${tier}`);
  }
  allowsField(fieldId) {
    return this.allows(Entitlements.tierOf(fieldId));
  }
  static tierOf(fieldId) {
    const cut = fieldId.search(/[#@]/);
    const base = cut < 0 ? fieldId : fieldId.slice(0, cut);
    return Entitlements.registry?.get(base)?.tier ?? 'Free';
  }
  blockingTier(fieldIds) {
    const blocked = [...fieldIds].map(Entitlements.tierOf).filter((t) => !this.allows(t));
    if (!blocked.length) return null;
    return blocked.reduce((a, b) => (TIER_RANK[b] > TIER_RANK[a] ? b : a));
  }
  equals(o) {
    return o && o.isPro === this.isPro && o.isProPlus === this.isProPlus;
  }
}
Entitlements.Full = new Entitlements();
Entitlements.registry = null; // set by data.js (FieldRegistry.byId), avoiding an import cycle
export const tierRank = (t) => TIER_RANK[t];
