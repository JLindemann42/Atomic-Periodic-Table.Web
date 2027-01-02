// Ask Atomic, chat cards: the port of the Windows app's Atomic.Core/Ai/Cards (ChatCard, CardSelector, Reducers,
// TrendCharts, ChartScale, CrystalSystemResolver, ElectronShells). A card carries a kind, an element key, a title and
// a few args; the chart is rebuilt from the data when it is drawn.
import { orderBy, desc, matchEntire, jre, clamp } from './text.js';
import { FIELD_BY_ID, sentenceLabel, UnitConverter, recValue, recQuantity, asQuantity, mid } from './data.js';

export const CARD_KINDS = ['ElectronShell', 'CrystalStructure', 'EmissionSpectrum', 'PoissonBand', 'NfpaDiamond', 'IonizationSeries', 'IsotopeDecay', 'Abundance', 'TrendLine', 'HeatMap'];
export const DEFAULT_POLICY = { allowNetworkCards: true };
const chatCard = (kind, elementKey, title, args = {}) => ({ kind, elementKey, title, args });

// ---------- Where a card stands ----------
// An answer about several things has several cards. Each has the place in the text it belongs after, as its argument
// `at` (in UTF-16 units); those in one place are drawn in a row. A card without one stands after the whole text.
export const cardAt = (card, at) => ({ ...card, args: { ...card.args, at: String(at) } });
export const placeOf = (card) => (/^\d+$/.test(card.args?.at ?? '') ? parseInt(card.args.at, 10) : null);
const sameCard = (a, b) => a.kind === b.kind && a.elementKey === b.elementKey && a.args.field === b.args.field && a.args.keys === b.args.keys;
/** `text` cut where its cards stand: [{ text, cards }], in order. Without cards it is one piece. */
export function layOut(text, cards) {
  const pieces = [];
  let from = 0;
  const places = [...new Set(cards.map((c) => Math.min(placeOf(c) ?? text.length, text.length)))].sort((a, b) => a - b);
  for (const at of places) {
    pieces.push({ text: text.slice(from, at).trim(), cards: cards.filter((c) => Math.min(placeOf(c) ?? text.length, text.length) === at) });
    from = at;
  }
  const rest = text.slice(from).trim();
  if (rest || !pieces.length) pieces.push({ text: rest, cards: [] });
  return pieces;
}
/** An answer put together from others, whose cards keep their places. */
export class Assembly {
  constructor() {
    Object.assign(this, { text: '', cards: [], tiles: [] });
  }
  /** Adds `body` as a paragraph of its own. Its own headings after `heading` characters of it are lines in bold. */
  add(body, cards = [], tile = null, heading = null) {
    if (this.text) this.text += '\n\n';
    let from = 0;
    const sorted = cards.map((c) => [c, Math.min(placeOf(c) ?? body.length, body.length)]).sort((a, b) => a[1] - b[1]);
    const copy = (to) => {
      const piece = body.slice(from, to);
      const kept = heading == null ? piece.length : Math.min(Math.max(heading - from, 0), piece.length);
      this.text += piece.slice(0, kept) + piece.slice(kept).replace(/^### (.+)$/gm, '**$1**');
      from = to;
    };
    for (const [c, at] of sorted) {
      copy(at);
      if (!this.cards.some((o) => sameCard(o, c))) this.cards.push(cardAt(c, this.text.length));
    }
    copy(body.length);
    if (tile) this.tiles.push({ ...tile, at: this.text.length });
  }
}

// ---------- Codec (the apps' control-character format, kept for synced chats) ----------
export const ChatCardCodec = {
  encode(card) {
    if (!card) return null;
    const clean = (v) => String(v).replace(/[\u001F\u001E]/g, '');
    const args = Object.entries(card.args ?? {}).map(([k, v]) => `${k}=${v}`).join('\u001E');
    return [card.kind, clean(card.elementKey), clean(card.title), args].join('\u001F');
  },
  decode(encoded) {
    if (!encoded || !encoded.trim()) return null;
    const parts = encoded.split('\u001F');
    if (parts.length < 3 || !CARD_KINDS.includes(parts[0]) || !parts[1].trim()) return null;
    const args = {};
    if (parts.length > 3 && parts[3].trim()) {
      for (const pair of parts[3].split('\u001E')) {
        const at = pair.indexOf('=');
        if (at > 0) args[pair.slice(0, at)] = pair.slice(at + 1);
      }
    }
    return chatCard(parts[0], parts[1], parts[2], args);
  },
  /** Cards one after another. What reads only one, as earlier versions do, reads the first. */
  encodeAll: (cards) => (cards.length ? cards.map((c) => ChatCardCodec.encode(c)).join('\u001E\u001D') : null),
  decodeAll: (encoded) => (encoded ?? '').split('\u001D').map((one) => ChatCardCodec.decode(one)).filter(Boolean),
};

// ---------- ChartScale ----------
const TIME_UNITS = [[1e-15, 'fs'], [1e-12, 'ps'], [1e-9, 'ns'], [1e-6, 'µs'], [1e-3, 'ms'], [1, 's'], [60, 'min'], [3600, 'h'], [86400, 'd'], [31557600, 'y'], [31557600e3, 'ky'], [31557600e6, 'My'], [31557600e9, 'Gy']];
const SUPERS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const superscript = (n) => (n < 0 ? '⁻' : '') + [...String(Math.abs(n))].map((d) => SUPERS[+d]).join('');
export const DecadeLabels = {
  timeLabel(log10s) {
    const s = Math.pow(10, log10s);
    let chosen = null;
    for (const u of TIME_UNITS) if (s >= u[0]) chosen = u;
    chosen ??= TIME_UNITS[0];
    const scaled = s / chosen[0];
    return `${scaled >= 1 ? Math.round(scaled).toFixed(0) : Number(scaled.toPrecision(2))} ${chosen[1]}`;
  },
  sciLabel: (l) => (l === 0 ? '1' : '10' + superscript(l)),
  suggestedScale(values) {
    const pos = values.filter((v) => v > 0);
    if (pos.length < 2) return 'Linear';
    return Math.log10(Math.max(...pos)) - Math.log10(Math.min(...pos)) >= 1 ? 'Log10' : 'Linear';
  },
};

// ---------- Trend and heat map ----------
export const TrendSeriesReducer = {
  of(fieldId, keys, store) {
    if (!FIELD_BY_ID.has(fieldId)) return null;
    const points = orderBy(keys.map((k) => store.element(k)).filter(Boolean).map((e) => {
      const q = store.quantityIn(e, fieldId, null);
      return q ? { atomicNumber: e.atomicNumber, symbol: e.symbol, value: mid(q) } : null;
    }).filter(Boolean), (p) => p.atomicNumber);
    if (points.length < 3) return null;
    return { fieldId, points, suggestedScale: DecadeLabels.suggestedScale(points.map((p) => p.value)) };
  },
  ofCard: (card, store) => (card.args.field && card.args.keys ? TrendSeriesReducer.of(card.args.field, card.args.keys.split(',').filter(Boolean), store) : null),
};
export const heatPosition = (z, period, group) => (z >= 57 && z <= 71 ? [8, 3 + (z - 57)] : z >= 89 && z <= 103 ? [9, 3 + (z - 89)] : group != null ? [period, group] : null);
export const HeatMapReducer = {
  of(fieldId, store) {
    if (!FIELD_BY_ID.has(fieldId)) return null;
    const values = new Map(store.elements.map((e) => {
      const q = store.quantityIn(e, fieldId, null);
      return [e.key, q ? mid(q) : null];
    }));
    const present = [...values.values()].filter((v) => v != null);
    if (present.length < 10) return null;
    const scale = DecadeLabels.suggestedScale(present);
    const scaled = (v) => (scale === 'Log10' ? Math.log10(Math.max(v, 1e-30)) : v);
    const usable = scale === 'Log10' ? present.filter((v) => v > 0) : present;
    const low = scaled(Math.min(...usable));
    const high = scaled(Math.max(...usable));
    const span = high - low > 0 ? high - low : 1;
    const cells = [];
    for (const e of store.elements) {
      const at = heatPosition(e.atomicNumber, e.period, e.groupNumber);
      if (!at) continue;
      const v = values.get(e.key);
      const fraction = v != null && (scale === 'Linear' || v > 0) ? clamp((scaled(v) - low) / span, 0, 1) : null;
      cells.push({ symbol: e.symbol, key: e.key, row: at[0], column: at[1], value: v, fraction });
    }
    return { fieldId, cells, min: Math.min(...usable), max: Math.max(...usable), scale };
  },
  ofCard: (card, store) => (card.args.field ? HeatMapReducer.of(card.args.field, store) : null),
};

// ---------- Reducers ----------
// As site.config.mjs has it, which the browser does not load.
export const emissionSpectrumUrl = (symbol) => `https://www.jlindemann.se/atomic/emission_lines/${symbol.trim()}.gif`;
const clampRating = (r) => (r == null ? null : clamp(r, 0, 4));
export const NfpaLabeller = {
  hasAnyRating: (n) => n != null && (n.health != null || n.flammability != null || n.instability != null || (n.special != null && n.special.trim() !== '')),
  healthDescription: (r) => (clampRating(r) == null ? 'ai_nfpa_unrated' : `ai_nfpa_health_${clampRating(r)}`),
  flammabilityDescription: (r) => (clampRating(r) == null ? 'ai_nfpa_unrated' : `ai_nfpa_flammable_${clampRating(r)}`),
  instabilityDescription: (r) => (clampRating(r) == null ? 'ai_nfpa_unrated' : `ai_nfpa_instability_${clampRating(r)}`),
  specialCode(special) {
    const v = special?.trim() ?? '';
    if (!v || v === '---') return '–';
    if (v.toLowerCase().includes('asphyxiant')) return 'SA';
    if (v.toLowerCase() === 'w') return 'W';
    if (v.toLowerCase() === 'ox') return 'OX';
    return v.slice(0, 3).toUpperCase();
  },
  specialDescription: (s) => ({ SA: 'ai_nfpa_special_sa', W: 'ai_nfpa_special_w', OX: 'ai_nfpa_special_ox', RAD: 'radioactive' }[NfpaLabeller.specialCode(s)] ?? 'ai_nfpa_special_none'),
  rating: (v) => (v == null ? '–' : String(clamp(v, 0, 4))),
  labels(n, strings) {
    return {
      fire: NfpaLabeller.rating(n.flammability), fireText: strings.get(NfpaLabeller.flammabilityDescription(n.flammability)),
      health: NfpaLabeller.rating(n.health), healthText: strings.get(NfpaLabeller.healthDescription(n.health)),
      reactivity: NfpaLabeller.rating(n.instability), reactivityText: strings.get(NfpaLabeller.instabilityDescription(n.instability)),
      special: NfpaLabeller.specialCode(n.special), specialText: strings.get(NfpaLabeller.specialDescription(n.special)),
    };
  },
};

let poissonTable = [];
/** The Poisson reference table (data/tables/poisson.json), which the band chart draws behind the element. */
export const setPoissonTable = (rows) => (poissonTable = rows || []);
export const PoissonBandReducer = {
  of(element, store) {
    const q = recQuantity(element, 'poisson_ratio');
    if (!q) return null;
    const groups = new Map();
    for (const p of poissonTable) {
      if (!groups.has(p.type)) groups.set(p.type, []);
      groups.get(p.type).push(p);
    }
    const references = orderBy([...groups].map(([type, rows]) => ({ label: type ? type[0].toUpperCase() + type.slice(1) : type, low: Math.min(...rows.map((r) => r.start)), high: Math.max(...rows.map((r) => r.end)), kind: type })), (s) => s.low);
    const ranked = store.elements.map((e) => recQuantity(e, 'poisson_ratio')).filter(Boolean).map(mid).sort((a, b) => b - a);
    const index = ranked.findIndex((v) => v <= mid(q));
    const low = q.value;
    const high = q.high ?? q.value;
    return {
      symbol: element.symbol, elementLow: low, elementHigh: high, elementDisplay: q.display, references,
      axisMin: Math.min(references.length ? Math.min(...references.map((r) => r.low)) : 0, low) - 0.05,
      axisMax: Math.max(references.length ? Math.max(...references.map((r) => r.high)) : 0, high, 0.5) + 0.05,
      rank: index >= 0 ? index + 1 : null, rankedOutOf: ranked.length,
    };
  },
};
export const IonizationSeriesReducer = {
  of(element) {
    const steps = [];
    for (let order = 1; order <= 30; order++) {
      let v = element.values.get(`ionization_energy#${order}`);
      if (v == null && order === 1) v = element.values.get('ionization_energy');
      const q = asQuantity(v);
      if (!q || mid(q) <= 0) continue;
      steps.push({ order, electronVolts: mid(q), display: q.display });
    }
    if (steps.length < 3) return null;
    const closures = new Set();
    for (let i = 0; i < steps.length - 1; i++) if (steps[i + 1].electronVolts >= steps[i].electronVolts * 2) closures.add(steps[i].order);
    return { symbol: element.symbol, steps, shellClosureAfter: closures, suggestedScale: DecadeLabels.suggestedScale(steps.map((s) => s.electronVolts)) };
  },
};
const NUCLEON_EMISSION = jre('\\d*[pn]');
export const IsotopeSeriesReducer = {
  of(element) {
    const points = orderBy(element.isotopes.filter((i) => i.massNumber != null).map((i) => ({
      name: i.name, massNumber: i.massNumber, logSeconds: i.halfLifeSeconds != null && i.halfLifeSeconds > 0 ? Math.log10(i.halfLifeSeconds) : null,
      stable: i.stable, decayGroup: i.stable ? 'Stable' : IsotopeSeriesReducer.group(i.decayType), halfLifeDisplay: i.halfLifeDisplay,
    })), (p) => p.massNumber);
    if (points.length < 3) return null;
    const logs = points.map((p) => p.logSeconds).filter((v) => v != null);
    return {
      symbol: element.symbol, points, stableMassNumbers: new Set(points.filter((p) => p.stable).map((p) => p.massNumber)),
      minLogSeconds: logs.length ? Math.min(...logs) : 0, maxLogSeconds: logs.length ? Math.max(...logs) : 0, groupsPresent: new Set(points.map((p) => p.decayGroup)),
    };
  },
  group(decayType) {
    const v = decayType?.trim().toLowerCase() ?? '';
    if (!v || v === '---' || v === 'n/a') return 'Other';
    if (v.startsWith('α') || v === 'a' || v.startsWith('alpha')) return 'Alpha';
    if (v.startsWith('β−') || v.startsWith('β-') || v.startsWith('b-') || v.startsWith('beta-')) return 'BetaMinus';
    if (v.startsWith('β+') || v.startsWith('b+') || v.startsWith('beta+') || v.startsWith('ec') || v.includes('electron capture')) return 'BetaPlusEc';
    if (v.startsWith('it') || v.includes('isomeric')) return 'Isomeric';
    if (v.startsWith('sf') || v.includes('fission')) return 'Fission';
    if (matchEntire(NUCLEON_EMISSION, v)) return 'NucleonEmission';
    return 'Other';
  },
};
export const ABUNDANCE_ORDER = ['abundance_earth_crust', 'abundance_crustal_rocks', 'abundance_earth_soils', 'abundance_urban_soils', 'abundance_sea_water', 'abundance_meteorites', 'abundance_sun', 'abundance_solar_system', 'abundance_human_body'];
export const AbundanceReducer = {
  of(element, strings) {
    const ordered = [];
    for (const fieldId of ABUNDANCE_ORDER) {
      const spec = FIELD_BY_ID.get(fieldId);
      if (!spec) continue;
      const v = recValue(element, fieldId);
      if (v.kind === 'num') {
        const amount = mid(v.quantity);
        if (amount <= 0) continue;
        ordered.push({ fieldId, label: abundanceLabel(spec, strings), logMgPerKg: Math.log10(amount), trace: false, display: v.quantity.display, unitKey: UnitConverter.canonical(v.quantity.unit) });
      } else if (v.kind === 'trace') {
        ordered.push({ fieldId, label: abundanceLabel(spec, strings), logMgPerKg: null, trace: true, display: strings.get('ai_value_trace'), unitKey: UnitConverter.canonical(spec.canonicalUnit) });
      }
    }
    if (ordered.length < 3) return null;
    const logs = ordered.map((b) => b.logMgPerKg).filter((v) => v != null);
    if (!logs.length) return null;
    const groups = new Map();
    for (const b of ordered) {
      if (!groups.has(b.unitKey)) groups.set(b.unitKey, []);
      groups.get(b.unitKey).push(b);
    }
    const minLog = Math.min(...logs);
    return {
      symbol: element.symbol, bars: ordered,
      groups: [...groups].map(([unitKey, bars]) => ({ unitKey, unitLabel: unitLabelOf(bars[0], unitKey, strings), bars })),
      minLog, maxLog: Math.max(...logs), floorLog: Math.floor(minLog) - 0.5,
    };
  },
};
function unitLabelOf(first, unitKey, strings) {
  const spec = FIELD_BY_ID.get(first.fieldId);
  if (spec && UnitConverter.canonical(spec.canonicalUnit) === unitKey && spec.unitLabelKey) {
    const d = strings.get(spec.unitLabelKey)?.trim();
    if (d && !d.startsWith('str:')) return d;
  }
  return unitKey ?? '';
}
function abundanceLabel(spec, strings) {
  const t = strings.get(sentenceLabel(spec));
  if (t == null || t.startsWith('str:')) return spec.id.startsWith('abundance_') ? spec.id.slice(10).replaceAll('_', ' ') : spec.id.replaceAll('_', ' ');
  return t.replaceAll(':', '').trim();
}
const KNOWN_SYSTEMS = ['Cubic', 'Body-centered cubic (bcc)', 'Face-centered cubic (fcc)', 'Hexagonal', 'Tetragonal', 'Orthorhombic', 'Rhombohedral', 'Trigonal', 'Monoclinic', 'Triclinic'];
export const CrystalSystemResolver = {
  resolve(raw) {
    const v = raw?.trim() ?? '';
    if (!v) return null;
    if (v.toLowerCase().includes('hexagonal')) return 'Hexagonal';
    return KNOWN_SYSTEMS.find((s) => s.toLowerCase() === v.toLowerCase()) ?? null;
  },
};
export const ElectronShells = {
  parse(authored) {
    if (!authored || !authored.trim()) return [];
    const counts = [];
    for (const m of authored.matchAll(/[0-9]+/g)) counts.push(parseInt(m[0], 10));
    let last = -1;
    counts.forEach((c, i) => {
      if (c > 0) last = i;
    });
    return last < 0 ? [] : counts.slice(0, last + 1);
  },
};

// ---------- CardSelector ----------
function card(kind, element, localized) {
  let name = localized?.name(element.key);
  if (!name || !name.trim()) name = element.key ? element.key[0].toUpperCase() + element.key.slice(1) : element.key;
  return chatCard(kind, element.key, name);
}
function electronShell(element, localized) {
  const v = recValue(element, 'electron_shells');
  const shells = v.kind === 'text' ? v.raw : null;
  if (!shells || !shells.trim() || !/\p{Nd}/u.test(shells)) return null;
  return card('ElectronShell', element, localized);
}
function crystal(element, localized) {
  const v = recValue(element, 'crystal_structure');
  const raw = v.kind === 'enum' ? v.localized : v.kind === 'text' ? v.raw : null;
  return CrystalSystemResolver.resolve(raw) == null ? null : card('CrystalStructure', element, localized);
}
const abundance = (element, strings, localized) => (AbundanceReducer.of(element, strings) ? card('Abundance', element, localized) : null);
const nfpa = (element, localized) => (NfpaLabeller.hasAnyRating(element.nfpa) ? card('NfpaDiamond', element, localized) : null);
function forField(element, fieldId, store, strings, localized) {
  switch (fieldId) {
    case 'electron_configuration': case 'electron_shells': return electronShell(element, localized);
    case 'crystal_structure': case 'lattice_constants': case 'space_group_name': case 'space_group_number': return crystal(element, localized);
    case 'poisson_ratio': return PoissonBandReducer.of(element, store) ? card('PoissonBand', element, localized) : null;
    case 'ionization_energy': return IonizationSeriesReducer.of(element) ? card('IonizationSeries', element, localized) : null;
    case 'nfpa_health': case 'nfpa_flammability': case 'nfpa_instability': case 'nfpa_special': return nfpa(element, localized);
    default: return fieldId.startsWith('abundance_') ? abundance(element, strings, localized) : null;
  }
}
function forCategory(element, fieldIds, store, strings, localized) {
  const counts = new Map();
  for (const id of fieldIds) {
    const c = FIELD_BY_ID.get(id)?.category;
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const dominant = orderBy([...counts], desc((e) => e[1]))[0]?.[0] ?? null;
  switch (dominant) {
    case 'Abundance': return abundance(element, strings, localized);
    case 'Crystal': return crystal(element, localized);
    case 'Atomic': return electronShell(element, localized);
    case 'Safety': return nfpa(element, localized);
    default: return null;
  }
}
/** The card an explanation names an element for, when that element has what it draws. */
function picture({ kind, element }, localized, policy) {
  switch (kind) {
    case 'ElectronShell': return electronShell(element, localized);
    case 'CrystalStructure': return crystal(element, localized);
    case 'NfpaDiamond': return nfpa(element, localized);
    case 'IsotopeDecay': return IsotopeSeriesReducer.of(element) ? card(kind, element, localized) : null;
    case 'EmissionSpectrum': return policy.allowNetworkCards ? card(kind, element, localized) : null;
    default: return null;
  }
}
function forTrend(result, store, strings) {
  if (!result.points.length) return null;
  const first = result.points[0].element;
  const spec = FIELD_BY_ID.get(result.fieldId);
  let label = spec ? strings.get(sentenceLabel(spec))?.replaceAll(':', '').trim() : null;
  label ??= result.fieldId;
  if (result.wholeTable) {
    if (!HeatMapReducer.of(result.fieldId, store)) return null;
    return chatCard('HeatMap', first.key, strings.get('ai_card_heat_map_title', label), { field: result.fieldId });
  }
  const keys = result.points.map((p) => p.element.key);
  if (!TrendSeriesReducer.of(result.fieldId, keys, store)) return null;
  return chatCard('TrendLine', first.key, strings.get('ai_card_trend_title', label), { field: result.fieldId, keys: keys.join(',') });
}
export const CardSelector = {
  /** The card for one value of `element`, or null when it is not one that can be drawn. */
  forField,
  /** Every card of an answer: one, or one for each element that it is about. */
  selectAll(result, plan, store, strings, localized = null, policy = DEFAULT_POLICY) {
    if (result.type === 'EmissionSpectrum') return policy.allowNetworkCards ? result.elements.map((e) => card('EmissionSpectrum', e, localized)) : [];
    const one = CardSelector.select(result, plan, store, strings, localized, policy);
    return one ? [one] : [];
  },
  select(result, plan, store, strings, localized = null, policy = DEFAULT_POLICY) {
    switch (result.type) {
      case 'Property': return forField(result.element, result.fieldId, store, strings, localized);
      case 'Safety': return NfpaLabeller.hasAnyRating(result.nfpa) ? card('NfpaDiamond', result.element, localized) : null;
      case 'Isotopes':
      case 'Decay': return IsotopeSeriesReducer.of(result.element) ? card('IsotopeDecay', result.element, localized) : null;
      case 'EmissionSpectrum': return policy.allowNetworkCards ? card('EmissionSpectrum', result.element, localized) : null;
      case 'Comparison': return result.elements.length === 1 ? forCategory(result.elements[0], result.fieldIds, store, strings, localized) : null;
      case 'Locked': return !result.element ? null : result.fieldIds.length === 1 ? forField(result.element, result.fieldIds[0], store, strings, localized) : forCategory(result.element, result.fieldIds, store, strings, localized);
      case 'Trend': return forTrend(result, store, strings);
      case 'Dataset': return result.explanation?.picture ? picture(result.explanation.picture, localized, policy) : null;
      case 'Explanation':
        if (result.explainedTrend) return forTrend(result.explainedTrend, store, strings);
        if (result.ionization) return IonizationSeriesReducer.of(result.ionization) ? card('IonizationSeries', result.ionization, localized) : null;
        return result.picture ? picture(result.picture, localized, policy) : null;
      default: return null;
    }
  },
};
