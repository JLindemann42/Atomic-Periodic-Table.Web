// Ask Atomic, the composer: the port of the Windows app's Atomic.Core/Ai/Compose (AnswerComposer, Workings,
// ChatAction). It renders a typed result as the chat's markdown subset ("### ", "• ", **bold**) with sources, tappable
// chips and a card.
import { jre, replaceAll, orderBy, distinct, roundAway, numberText } from './text.js';
import { FIELD_BY_ID, FIELDS, sentenceLabel, UnitConverter, SolutionMath, DecayMath, ChemistryMath, AVOGADRO, GasLaw, IonConfig, configurationText, isMissing, recValue } from './data.js';
import { CardSelector, NfpaLabeller, DEFAULT_POLICY, cardAt } from './cards.js';
import { DEFAULT_COMPARISON_FIELDS } from './planner.js';

// ---------- ChatAction ----------
export const chatAction = (label, target, args = {}) => ({ label, target, args });
export function citationToAction(c, strings) {
  let label = strings.get('ai_open_in_app', c.source);
  if (label == null || label.startsWith('str:')) label = c.source;
  return chatAction(label, c.deepLink, c.args);
}
export const ChatActionCodec = {
  encode(actions) {
    if (!actions || !actions.length) return null;
    const clean = (v) => String(v).replace(/[\u001E\u001F\u001D]/g, '');
    return actions.map((a) => [clean(a.label), a.target, Object.entries(a.args ?? {}).map(([k, v]) => `${k}=${v}`).join('\u001D')].join('\u001F')).join('\u001E');
  },
  decode(encoded) {
    if (!encoded || !encoded.trim()) return [];
    const out = [];
    for (const record of encoded.split('\u001E')) {
      const parts = record.split('\u001F');
      if (parts.length < 2 || !parts[0].trim() || !parts[1]) continue;
      const args = {};
      if (parts.length > 2 && parts[2].trim()) {
        for (const pair of parts[2].split('\u001D')) {
          const at = pair.indexOf('=');
          if (at > 0) args[pair.slice(0, at)] = pair.slice(at + 1);
        }
      }
      out.push(chatAction(parts[0], parts[1], args));
    }
    return out;
  },
};

const format = (v) => UnitConverter.formatValue(v);
const SUPERS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (n) => (n < 0 ? '⁻' : '') + [...String(Math.abs(n))].map((d) => SUPERS[+d]).join('');
function scientific(v) {
  if (v === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(v)));
  return `${format(v / Math.pow(10, e))} × 10${superscript(e)}`;
}
const LONG_DIGIT_RUN = jre('\\d{5,}', 'g');
const groupDigits = (text) => replaceAll(LONG_DIGIT_RUN, text, (m) => {
  const d = [...m[0]].reverse();
  const chunks = [];
  for (let i = 0; i < d.length; i += 3) chunks.push(d.slice(i, i + 3).join(''));
  return [...chunks.join('\u2009')].reverse().join('');
});

// ---------- Workings ----------
/** "0.############" */
const trimmedDecimal = (v) => {
  const s = v.toFixed(12).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};
export function workingsNumber(value) {
  if (value === 0 || !Number.isFinite(value)) return format(value);
  const m = Math.abs(value);
  const e = Math.floor(Math.log10(m));
  if (m >= 1e6 || m < 1e-3) {
    const mantissa = roundAway(value / Math.pow(10, e), 3);
    return `${trimmedDecimal(mantissa).replace(/(\.\d{3})\d+$/, '$1')} × 10${superscript(e)}`;
  }
  const scale = Math.pow(10, e - 3);
  return trimmedDecimal(roundAway(value / scale) * scale);
}
const N = workingsNumber;
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

export class Workings {
  constructor(strings) {
    this.strings = strings;
  }
  gasLaw(result) {
    const s = result.solution;
    const r = `${N(GasLaw.R)} L·atm/(mol·K)`;
    const steps = [this.strings.get('ai_steps_gas')];
    if (result.grams != null && result.molarMass != null && result.substance != null) steps.push(`n = m ÷ M = ${N(result.grams)} g ÷ ${N(result.molarMass)} g/mol = ${N(s.moles)} mol`);
    const p = `${N(s.atm)} atm`, v = `${N(s.litres)} L`, n = `${N(s.moles)} mol`, t = `${N(s.kelvin)} K`;
    steps.push({
      Pressure: `P = nRT ÷ V = ${n} × ${r} × ${t} ÷ ${v} = ${p}`,
      Volume: `V = nRT ÷ P = ${n} × ${r} × ${t} ÷ ${p} = ${v}`,
      Moles: `n = PV ÷ RT = ${p} × ${v} ÷ (${r} × ${t}) = ${n}`,
    }[s.unknown] ?? `T = PV ÷ nR = ${p} × ${v} ÷ (${n} × ${r}) = ${t}`);
    return steps;
  }
  empirical(result) {
    const r = result.result;
    const steps = [];
    if (r.from != null) {
      steps.push(`${r.from}: ` + [...r.counts].map(([k, v]) => `${k} ${v * r.divisor}`).join(', '));
      steps.push(`÷ ${r.divisor} → ${formulaOf(r.counts)}`);
    } else {
      steps.push(this.strings.get('ai_steps_empirical'));
      for (const row of r.rows) steps.push(`n(${row.symbol}) = ${N(row.mass)} g ÷ ${N(row.atomicMass)} g/mol = ${N(row.moles)} mol`);
      const smallest = Math.min(...r.rows.map((x) => x.moles));
      steps.push(`÷ ${N(smallest)} mol: ` + r.rows.map((x) => `${x.symbol} ${N(x.ratio)}`).join(', '));
      if (r.multiplier > 1) steps.push(`× ${r.multiplier}: ` + r.rows.map((x) => `${x.symbol} ${N(x.ratio * r.multiplier)}`).join(', '));
      steps.push(`→ ${formulaOf(r.counts)}`);
    }
    if (r.molecularFormula) {
      steps.push(`M(${formulaOf(r.counts)}) = ${N(r.empiricalMass)} g/mol`);
      steps.push(`${N(r.molecularFormula.molarMass)} ÷ ${N(r.empiricalMass)} ≈ ${r.molecularFormula.factor} → ${r.molecularFormula.formula}`);
    }
    return steps;
  }
  stoichiometry(result) {
    const r = result.result;
    const steps = [this.strings.get('ai_steps_stoich'), r.equation];
    for (const g of r.givens) {
      const line = r.lines[g.index];
      if (g.grams != null) steps.push(`n(${line.formula}) = ${N(g.grams)} g ÷ ${N(line.molarMass)} g/mol = ${N(g.moles)} mol`);
      if (r.givens.length > 1 || line.coefficient > 1) steps.push(`${N(g.moles)} mol ÷ ${line.coefficient} = ${N(g.moles / line.coefficient)} mol`);
    }
    if (r.limiting != null) steps.push(`→ ${r.lines[r.limiting].formula}`);
    const shown = result.targets.length ? result.targets : r.lines.map((_, i) => i).filter((i) => r.givens.every((g) => g.index !== i));
    for (const i of shown) {
      const line = r.lines[i];
      const a = r.amounts[i];
      steps.push(`n(${line.formula}) = ${line.coefficient} × ${N(r.extent)} mol = ${N(a.moles)} mol; m = ${N(a.moles)} mol × ${N(line.molarMass)} g/mol = ${N(a.grams)} g`);
    }
    return steps;
  }
  ph(result) {
    const r = result.result;
    const supplied = `${r.factor} × ${N(r.molarity)} M = ${N(r.molarity * r.factor)} M`;
    return r.base
      ? [this.strings.get('ai_steps_ph'), `[OH⁻] = ${supplied}`, `pOH = −log₁₀(${N(r.hydroxide)}) = ${N(r.pOH)}`, `pH = 14 − pOH = ${N(r.pH)}`]
      : [this.strings.get('ai_steps_ph'), `[H⁺] = ${supplied}`, `pH = −log₁₀(${N(r.hydrogen)}) = ${N(r.pH)}`];
  }
  ion(result) {
    const label = IonConfig.ionLabel(result.element.symbol, result.charge);
    const change = result.charge > 0 ? `−${result.charge} e⁻` : `+${-result.charge} e⁻`;
    return [this.strings.get('ai_steps_ion'), `${result.element.symbol}: ${configurationText(result.neutral)}`, `${label}: ${change} → ${configurationText(result.ion)}`];
  }
  formula(result) {
    if (!result.parts.length) return [];
    return [
      this.strings.get('ai_steps_formula'),
      ...result.parts.map((p) => `${p.symbol}: ${p.count} × ${N(p.massContribution / p.count)} g/mol = ${N(p.massContribution)} g/mol`),
      `M(${result.formula}) = ${result.parts.map((p) => N(p.massContribution)).join(' + ')} = ${N(result.molarMass)} g/mol`,
    ];
  }
  moles(result) {
    if (result.moles == null) return [];
    const legend = this.strings.get('ai_steps_moles_legend');
    const sub = result.substance != null ? `(${result.substance})` : '';
    if (result.grams != null) {
      if (result.moles === 0) return [];
      const mm = result.grams / result.moles;
      return [legend, `M${sub} = ${N(mm)} g/mol`, `n = m ÷ M = ${N(result.grams)} g ÷ ${N(mm)} g/mol = ${N(result.moles)} mol`];
    }
    const av = `${N(AVOGADRO)} /mol`;
    return result.toParticles
      ? [legend, `N = n × N_A = ${N(result.moles)} mol × ${av} = ${N(result.particles)}`]
      : [legend, `n = N ÷ N_A = ${N(result.particles)} ÷ ${av} = ${N(result.moles)} mol`];
  }
  solution(result) {
    const legend = this.strings.get('ai_steps_solution_legend');
    const d = result.dilution;
    if (d) {
      const added = SolutionMath.solventToAdd(d.v1, d.v2);
      return [legend, 'c₁ × V₁ = c₂ × V₂', `${N(d.c1)} mol/L × ${N(d.v1 * 1000)} mL = ${N(d.c2)} mol/L × ${N(d.v2 * 1000)} mL`, `V₂ − V₁ = ${N(d.v2 * 1000)} mL − ${N(d.v1 * 1000)} mL = ${N(added * 1000)} mL`];
    }
    const { moles, molarity, litres, molarMass, grams } = result;
    if (moles == null || molarity == null || litres == null) return [];
    const steps = [legend];
    const volume = `V = ${N(litres * 1000)} mL = ${N(litres)} L`;
    const fromMass = grams != null && molarMass != null ? `n = m ÷ M = ${N(grams)} g ÷ ${N(molarMass)} g/mol = ${N(moles)} mol` : null;
    switch (result.kind) {
      case 'Molarity':
        if (fromMass) steps.push(`M = ${N(molarMass)} g/mol`, fromMass);
        steps.push(volume, `c = n ÷ V = ${N(moles)} mol ÷ ${N(litres)} L = ${N(molarity)} mol/L`);
        break;
      case 'Volume':
        if (fromMass) steps.push(`M = ${N(molarMass)} g/mol`, fromMass);
        steps.push(`V = n ÷ c = ${N(moles)} mol ÷ ${N(molarity)} mol/L = ${N(litres)} L = ${N(litres * 1000)} mL`);
        break;
      default:
        steps.push(volume, `n = c × V = ${N(molarity)} mol/L × ${N(litres)} L = ${N(moles)} mol`);
        if (result.kind === 'MassNeeded' && molarMass != null) steps.push(`M = ${N(molarMass)} g/mol`, `m = n × M = ${N(moles)} mol × ${N(molarMass)} g/mol = ${N(moles * molarMass)} g`);
    }
    return steps;
  }
  decay(result) {
    const { halfLifeSeconds, halfLivesElapsed: n, fractionRemaining: fraction } = result;
    if (halfLifeSeconds == null || n == null || fraction == null) return [];
    const unit = result.elapsedUnit ?? 's';
    const halfLife = UnitConverter.convert(halfLifeSeconds, 's', unit);
    if (halfLife == null) return [];
    const elapsed = result.elapsedSeconds != null ? UnitConverter.convert(result.elapsedSeconds, 's', unit) : null;
    const amount = result.amountUnit != null ? ` ${result.amountUnit}` : '';
    const steps = [this.strings.get('ai_steps_decay_legend'), `t½ = ${N(halfLife)} ${unit}`];
    switch (result.mode) {
      case 'Elapsed':
        if (result.initialAmount == null || result.finalAmount == null) return [];
        steps.push(`N ÷ N₀ = ${N(result.finalAmount)}${amount} ÷ ${N(result.initialAmount)}${amount} = ${N(fraction)}`, `n = log₂(N₀ ÷ N) = ${N(n)}`, `t = n × t½ = ${N(n)} × ${N(halfLife)} ${unit} = ${N(n * halfLife)} ${unit}`);
        break;
      case 'Remaining':
        if (result.initialAmount == null || elapsed == null) return [];
        steps.push(`n = t ÷ t½ = ${N(elapsed)} ${unit} ÷ ${N(halfLife)} ${unit} = ${N(n)}`, `N ÷ N₀ = (½)ⁿ = ${N(fraction)}`, `N = N₀ × (½)ⁿ = ${N(result.initialAmount)}${amount} × ${N(fraction)} = ${N(result.initialAmount * fraction)}${amount}`);
        break;
      default:
        if (elapsed == null) return [];
        steps.push(`n = t ÷ t½ = ${N(elapsed)} ${unit} ÷ ${N(halfLife)} ${unit} = ${N(n)}`, `N ÷ N₀ = (½)ⁿ = ${N(fraction)} = ${N(fraction * 100)} %`);
    }
    return steps;
  }
  balance(result) {
    if (result.reason != null) return [];
    const symbols = new Set(result.tally.map((t) => t.symbol));
    const terms = [...result.reactants, ...result.products];
    if (terms.length > LETTERS.length) return [];
    const counts = [];
    for (const term of terms) {
      const c = ChemistryMath.elementCounts(term.formula, (s) => symbols.has(s));
      if (!c) return [];
      counts.push(c);
    }
    const letters = terms.map((_, i) => LETTERS[i]);
    const reactants = result.reactants.map((_, i) => i);
    const products = result.products.map((_, i) => result.reactants.length + i);
    const side = (range) => range.map((i) => `${letters[i]} ${terms[i].formula}`).join(' + ');
    const atoms = (sym, range) => range.filter((i) => (counts[i].get(sym) ?? 0) > 0).map((i) => (counts[i].get(sym) === 1 ? letters[i] : `${counts[i].get(sym)}${letters[i]}`)).join(' + ');
    return [
      this.strings.get('ai_steps_balance_unknowns'),
      `${side(reactants)} → ${side(products)}`,
      this.strings.get('ai_steps_balance_equations'),
      ...result.tally.map((t) => `${t.symbol}: ${atoms(t.symbol, reactants)} = ${atoms(t.symbol, products)}`),
      this.strings.get('ai_steps_balance_solve'),
      terms.map((t, i) => `${letters[i]} = ${t.coefficient}`).join(', '),
      this.strings.get('ai_equation_check_header'),
      ...result.tally.map((t) => this.strings.get('ai_equation_tally_row', t.symbol, t.left, t.right)),
    ];
  }
}
const formulaOf = (counts) => [...counts].map(([s, n]) => (n === 1 ? s : s + n)).join('');

/** The sources under an answer to several questions. */
const MAX_SOURCES = 8;

// ---------- AnswerComposer ----------
export class AnswerComposer {
  constructor(store, localized, strings, cardPolicy = null) {
    Object.assign(this, { store, localized, strings });
    this.cardPolicy = cardPolicy ?? DEFAULT_POLICY;
    this.workings = new Workings(strings);
  }
  composeBody(result, plan) {
    return this.composeWith(result, plan, false);
  }
  compose(result, plan) {
    return this.composeWith(result, plan, true);
  }
  composeWith(result, plan, includeCitations) {
    const S = this.strings;
    const steps = (lines) => this.steps(plan, lines);
    const instead = (render, lines) => {
      const st = this.steps(plan, lines);
      return st.length === 0 ? render(true) : render(false) + st;
    };
    let body;
    const sectionEnds = new Map();
    switch (result.type) {
      case 'Property': body = this.property(result); break;
      case 'Comparison': body = this.comparison(result, sectionEnds) + this.uncoveredAspects(plan); break;
      case 'ElementList': body = this.elementList(result, plan); break;
      case 'Aggregate': body = this.aggregate(result); break;
      case 'Formula': body = this.formula(result) + steps(() => this.workings.formula(result.result)); break;
      case 'Comparative': body = this.comparative(result); break;
      case 'Neighbour': body = this.neighbour(result); break;
      case 'Nuclide': body = this.nuclide(result); break;
      case 'IsotopeComparison': body = this.isotopeComparison(result); break;
      case 'MoleConversion': body = this.moleConversion(result) + steps(() => this.workings.moles(result)); break;
      case 'UnitConversion': body = this.unitConversion(result); break;
      case 'BalancedEquation': body = instead((w) => this.balancedEquation(result, w), () => this.workings.balance(result)); break;
      case 'SolutionCalc': body = instead((w) => this.solutionCalc(result, w), () => this.workings.solution(result)); break;
      case 'Decay': body = instead((w) => this.decay(result, w), () => this.workings.decay(result)); break;
      case 'Isotopes': body = this.isotopes(result); break;
      case 'Safety': body = this.safety(result); break;
      case 'EmissionSpectrum': body = this.emissionSpectrum(result); break;
      case 'Dataset': body = this.dataset(result); break;
      case 'Trend': body = this.trend(result); break;
      case 'Explanation': body = this.explanation(result); break;
      case 'GasLaw': body = instead((w) => this.gasLaw(result, w), () => this.workings.gasLaw(result)); break;
      case 'Ph': body = instead(() => this.ph(result), () => this.workings.ph(result)); break;
      case 'IonConfiguration': body = this.ionConfiguration(result) + steps(() => this.workings.ion(result)); break;
      case 'IonElectrons': body = this.ionElectrons(result); break;
      case 'EmpiricalFormula': body = this.empiricalFormula(result) + steps(() => this.workings.empirical(result)); break;
      case 'Stoichiometry': body = this.stoichiometry(result) + steps(() => this.workings.stoichiometry(result)); break;
      case 'NoData': body = this.noData(result); break;
      case 'Locked': body = this.lockedText(result); break;
      case 'Empty': body = S.get('ai_filter_none'); break;
      default: body = '';
    }
    const upgrade = result.type === 'Locked' ? chatAction(S.get(result.tier === 'ProPlus' ? 'get_pro_plus_button' : 'get_pro_button'), 'ProPage') : null;
    // What an explanation is about can be opened, though its text is not read off that page.
    const about = result.type === 'Explanation' && result.about
      ? citationToAction({ source: this.displayName(result.about.key), deepLink: 'ElementInfo', args: { key: result.about.key } }, S) : null;
    const actions = distinct([...(about ? [about] : []), ...result.citations.map((c) => citationToAction(c, S)), ...(upgrade ? [upgrade] : [])], (a) => a.label);
    const cards = sectionEnds.size ? this.cardsOf(result, sectionEnds) : CardSelector.selectAll(result, plan, this.store, S, this.localized, this.cardPolicy);
    return { text: includeCitations ? body + this.citationBlock(result.citations) : body, actions, cards, card: cards[0] ?? null };
  }
  /** The elements' cards for each value that was compared, after its section. Not for values nobody asked for. */
  cardsOf(result, sectionEnds) {
    if (result.fieldIds.length === DEFAULT_COMPARISON_FIELDS.length && result.fieldIds.every((f) => DEFAULT_COMPARISON_FIELDS.includes(f))) return [];
    const seen = new Set();
    return [...sectionEnds].flatMap(([fieldId, at]) => result.elements.map((e) => CardSelector.forField(e, fieldId, this.store, this.strings, this.localized))
      .filter((c) => c && !seen.has(c.kind + c.elementKey) && seen.add(c.kind + c.elementKey)).map((c) => cardAt(c, at)));
  }
  steps(plan, lines) {
    if (!plan.showSteps) return '';
    const s = lines();
    if (!s.length) return '';
    return '\n\n### ' + this.strings.get('ai_steps_header') + '\n' + s.map((line, i) => `${i + 1}. ${line}`).join('\n');
  }
  citationsFor(citations) {
    return this.citationBlock(citations, MAX_SOURCES);
  }
  property(r) {
    const S = this.strings;
    let b = S.get('ai_property_is', this.displayName(r.element.key), this.fieldLabel(r.fieldId), r.display);
    if (r.quantity) {
      if (r.quantity.high != null) b += '\n' + S.get('ai_value_is_range');
      if (r.quantity.note != null) b += '\n' + r.quantity.note;
    }
    const rank = this.rankSentence(r);
    if (rank != null) b += '\n' + rank;
    return b;
  }
  rankSentence(r) {
    if (r.rank == null || r.rankedOutOf < 2) return null;
    const label = this.fieldLabel(r.fieldId).toLowerCase();
    if (r.rank === 1) return this.strings.get('ai_rank_highest', r.rankedOutOf, label);
    if (r.rank === r.rankedOutOf) return this.strings.get('ai_rank_lowest', r.rankedOutOf, label);
    return this.strings.get('ai_rank_nth', r.rank, r.rankedOutOf, label);
  }
  comparative(r) {
    const S = this.strings;
    const winner = this.displayName(r.winner.key), loser = this.displayName(r.loser.key);
    const label = this.fieldLabel(r.fieldId).toLowerCase();
    const wv = r.winnerValue.display, lv = r.loserValue.display;
    const key = r.claimHolds === true ? 'ai_comparative_yes' : r.claimHolds === false ? 'ai_comparative_no' : 'ai_comparative_winner';
    const headline = S.get(key, winner, wv, loser, lv, label);
    if (r.ratio == null) return headline;
    return headline + '\n' + S.get('ai_comparative_ratio', winner, format(r.ratio), loser, `${wv} ${S.get('ai_versus')} ${lv}`, label);
  }
  neighbour(r) {
    return this.strings.get(r.forward ? 'ai_neighbour_after' : 'ai_neighbour_before', this.displayName(r.to.key), r.to.atomicNumber, this.displayName(r.from.key)) + '\n' + this.elementContext(r.to);
  }
  elementContext(element) {
    let series = null;
    const view = this.localized?.elements.get(element.key);
    if (view && view.seriesName && view.seriesName.trim()) series = view.seriesName;
    series ??= element.series.toLowerCase().replaceAll('_', ' ');
    return this.strings.get('ai_context_series', this.displayName(element.key), series, element.period);
  }
  /** `sectionEnds`: is given where each value's section ends in the text. */
  comparison(r, sectionEnds = new Map()) {
    const S = this.strings;
    if (r.elements.length === 1) {
      const element = r.elements[0];
      let single = '### ' + this.displayName(element.key);
      for (const fieldId of r.fieldIds) {
        const rows = r.values.get(fieldId);
        if (!rows || !rows.length || !rows[0].display || !rows[0].display.trim()) continue;
        single += '\n' + S.get('ai_list_row', this.fieldLabel(fieldId), rows[0].display);
      }
      return single;
    }
    let b = S.get('ai_comparing_title', r.elements.map((e) => this.displayName(e.key)).join(', '));
    for (const fieldId of r.fieldIds) {
      const rows = r.values.get(fieldId) ?? [];
      if (rows.every((x) => !x.display || !x.display.trim())) continue;
      b += '\n\n### ' + this.fieldLabel(fieldId);
      for (const row of rows) b += '\n' + S.get('ai_list_row', this.displayName(row.element.key), !row.display || !row.display.trim() ? S.get('ai_no_data_right_now') : row.display);
      sectionEnds.set(fieldId, b.length);
    }
    const verdict = this.verdict(r);
    if (verdict != null) b += '\n\n' + verdict;
    return b;
  }
  verdict(r) {
    if (r.elements.length !== 2) return null;
    const wins = new Map();
    let decided = 0;
    for (const fieldId of r.fieldIds) {
      const all = r.values.get(fieldId);
      if (!all) continue;
      const rows = all.filter((x) => x.quantity);
      if (rows.length !== 2) continue;
      let top = rows[0], bottom = rows[0];
      for (const x of rows) {
        if (x.quantity.value > top.quantity.value) top = x;
        if (x.quantity.value < bottom.quantity.value) bottom = x;
      }
      if (top.quantity.value === bottom.quantity.value) continue;
      decided++;
      wins.set(top.element.key, (wins.get(top.element.key) ?? 0) + 1);
    }
    if (decided < 2 || wins.size === 0) return null;
    const lead = Math.max(...wins.values());
    if ([...wins.values()].filter((v) => v === lead).length > 1) return null;
    const leader = [...wins].find(([, v]) => v === lead);
    return this.strings.get('ai_comparison_verdict', this.displayName(leader[0]), leader[1], decided);
  }
  uncoveredAspects(plan) {
    const prefix = 'no field for ';
    const named = distinct(plan.evidence.filter((e) => e.startsWith(prefix)).map((e) => e.slice(prefix.length)));
    const missing = named.filter((t) => !named.some((o) => o !== t && o.includes(t)));
    return missing.length ? '\n\n' + this.strings.get('ai_aspects_not_compared', missing.join(', ')) : '';
  }
  elementList(r, plan) {
    const S = this.strings;
    if (!r.results.length) return S.get('ai_filter_none');
    if (r.fieldId != null && plan.limit === 1) {
      const top = r.results[0];
      const direction = S.get(r.descending ? 'ai_superlative_highest' : 'ai_superlative_lowest');
      let sentence;
      if (r.rankOffset > 0) {
        const place = r.rankOffset + 1;
        sentence = S.get('ai_superlative_nth', place, this.ordinalSuffix(place), direction, this.fieldLabel(r.fieldId).toLowerCase(), this.displayName(top.element.key), top.display);
      } else sentence = S.get('ai_superlative_result', direction, this.fieldLabel(r.fieldId), this.displayName(top.element.key), top.display);
      let b = sentence;
      const withValue = r.matched - r.missing;
      if (withValue >= 3 && r.rankOffset === 0) b += '\n' + S.get(r.descending ? 'ai_rank_highest' : 'ai_rank_lowest', withValue, this.fieldLabel(r.fieldId).toLowerCase());
      if (r.runnerUp) b += '\n' + S.get('ai_runner_up', this.displayName(r.runnerUp.element.key), r.runnerUp.display);
      if (r.missing > 0) b += '\n' + S.get('ai_aggregate_missing_note', r.missing);
      return b;
    }
    const truncated = r.results.length < r.matched;
    let b = truncated && r.fieldId != null ? S.get('ai_filter_top', r.results.length, r.matched) : S.get('ai_filter_matched', r.matched);
    for (const row of r.results) b += '\n' + (!row.display || !row.display.trim() || r.fieldId == null ? S.get('ai_list_row_plain', this.displayName(row.element.key)) : S.get('ai_list_row', this.displayName(row.element.key), row.display));
    const remaining = r.matched - r.results.length;
    if (remaining > 0) b += '\n' + S.get('ai_list_more', remaining);
    if (r.fieldId != null && r.results.length > 2) {
      const values = r.results.map((x) => x.display).filter((d) => d && d.trim());
      if (values.length > 2) b += '\n\n' + S.get('ai_list_spread', values[0], values[values.length - 1]);
    }
    if (r.missing > 0 && r.fieldId != null) b += '\n' + S.get('ai_aggregate_missing_note', r.missing);
    return b;
  }
  gasLaw(result, working = true) {
    const s = result.solution;
    const answer = { Pressure: `P = ${format(s.atm)} atm`, Volume: `V = ${format(s.litres)} L`, Moles: `n = ${format(s.moles)} mol` }[s.unknown] ?? `T = ${format(s.kelvin)} K (${format(s.kelvin - 273.15)} °C)`;
    let b = this.strings.get('ai_gas_result', answer);
    if (working) {
      const given = [];
      if (s.unknown !== 'Pressure') given.push(`P = ${format(s.atm)} atm`);
      if (s.unknown !== 'Volume') given.push(`V = ${format(s.litres)} L`);
      if (s.unknown !== 'Moles') given.push(`n = ${format(s.moles)} mol`);
      if (s.unknown !== 'Temperature') given.push(`T = ${format(s.kelvin)} K`);
      b += '\n' + given.join(', ');
    }
    if (result.stp) b += '\n' + this.strings.get('ai_gas_stp');
    return b;
  }
  empiricalFormula(result) {
    const r = result.result;
    const S = this.strings;
    const f = formulaOf(r.counts);
    let b = r.from == null ? S.get('ai_empirical_result', f) : r.divisor > 1 ? S.get('ai_empirical_reduced', r.from, f, r.divisor) : S.get('ai_empirical_same', r.from);
    const m = r.molecularFormula;
    if (m) b += '\n' + S.get('ai_empirical_molecular', format(m.molarMass), m.formula, m.factor, f);
    return b;
  }
  stoichiometry(result) {
    const S = this.strings;
    const r = result.result;
    const lines = r.lines;
    let b = '';
    if (r.limiting != null) {
      b += S.get('ai_stoich_limiting', r.equation, lines[r.limiting].formula);
      let products = result.targets.filter((i) => !lines[i].reactant);
      if (!products.length) products = lines.map((_, i) => i).filter((i) => !lines[i].reactant);
      for (const i of products) b += '\n' + S.get('ai_stoich_product', format(r.amounts[i].grams), lines[i].formula, format(r.amounts[i].moles));
      for (const left of r.leftovers) b += '\n' + S.get('ai_stoich_excess', format(left.grams), lines[left.index].formula);
      return b;
    }
    const given = r.givens[0];
    const givenText = (given.grams != null ? `${format(given.grams)} g` : `${format(given.moles)} mol`) + ' ' + lines[given.index].formula;
    const givenIsReactant = lines[given.index].reactant;
    const shown = result.targets.length ? result.targets : lines.map((_, i) => i).filter((i) => lines[i].reactant !== givenIsReactant);
    shown.forEach((i, n) => {
      const template = lines[i].reactant ? 'ai_stoich_needs' : givenIsReactant ? 'ai_stoich_makes' : 'ai_stoich_matches';
      if (n > 0) b += '\n';
      b += S.get(template, r.equation, givenText, format(r.amounts[i].grams), lines[i].formula, format(r.amounts[i].moles));
    });
    return b;
  }
  ph(result) {
    const r = result.result;
    return r.base
      ? this.strings.get('ai_ph_base', r.formula, N(r.molarity), N(r.hydroxide), format(r.pOH), format(r.pH))
      : this.strings.get('ai_ph_acid', r.formula, N(r.molarity), N(r.hydrogen), format(r.pH));
  }
  ionElectrons(result) {
    const neutral = result.element.atomicNumber;
    return this.strings.get('ai_ion_electrons', IonConfig.ionLabel(result.element.symbol, result.charge), String(result.electrons), this.displayName(result.element.key), String(neutral));
  }
  ionConfiguration(result) {
    const S = this.strings;
    const label = IonConfig.ionLabel(result.element.symbol, result.charge);
    let b = S.get('ai_ion_config', label, configurationText(result.ion), this.displayName(result.element.key), configurationText(result.neutral));
    b += '\n' + S.get(result.charge > 0 ? 'ai_ion_cation' : 'ai_ion_anion');
    const noble = result.ion.isoelectronicWith;
    if (noble != null) {
      const gas = this.store.bySymbol(noble);
      b += '\n' + S.get('ai_ion_isoelectronic', gas ? this.displayName(gas.key) : noble);
    }
    return b;
  }
  ordinalSuffix(n) {
    const k = n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
    return this.strings.get(`ai_ordinal_suffix_${k}`);
  }
  aggregateUnit(r) {
    const spec = FIELD_BY_ID.get(r.fieldId);
    if (!spec || spec.unitLabelKey == null) return r.unit;
    const label = this.strings.get(spec.unitLabelKey)?.trim();
    return !label || label.startsWith('str:') ? r.unit : label;
  }
  aggregate(r) {
    const S = this.strings;
    if (r.aggregation === 'Count') {
      let b = S.get('ai_count_result', Math.trunc(r.value));
      for (const row of r.contributors.slice(0, 10)) b += '\n' + S.get('ai_list_row_plain', this.displayName(row.element.key));
      const left = r.contributors.length - 10;
      if (left > 0) b += '\n' + S.get('ai_list_more', left);
      return b;
    }
    const label = r.aggregation === 'Median' ? S.get('ai_aggregate_median', this.fieldLabel(r.fieldId)) : r.aggregation === 'Sum' ? S.get('ai_aggregate_sum', this.fieldLabel(r.fieldId)) : S.get('ai_aggregate_average', this.fieldLabel(r.fieldId));
    const unit = this.aggregateUnit(r);
    let b = S.get('ai_aggregate_result', label, format(r.value) + (unit != null ? ` ${unit}` : ''));
    if (r.aggregation !== 'Sum' && r.contributors.length >= 3) {
      const ordered = orderBy(r.contributors.filter((c) => c.quantity), (c) => c.quantity.value);
      if (ordered.length) {
        const low = ordered[0], high = ordered[ordered.length - 1];
        if (low.element.key !== high.element.key) b += '\n' + S.get('ai_aggregate_spread', low.display, this.displayName(low.element.key), high.display, this.displayName(high.element.key));
      }
    }
    b += '\n' + S.get('ai_aggregate_over', r.contributors.length, r.contributors.length + r.missing);
    if (r.missing > 0) b += ' ' + S.get('ai_aggregate_missing_note', r.missing);
    return b;
  }
  formula(result) {
    const S = this.strings;
    const r = result.result;
    let b = '';
    const focus = r.parts.find((p) => p.symbol === result.focus);
    if (focus) {
      const e = this.store.bySymbol(focus.symbol);
      b += S.get('ai_composition_element', e ? this.displayName(e.key) : focus.symbol, format(focus.percent) + '%', r.formula) + '\n';
    }
    b += S.get('ai_formula_mass', r.formula, format(r.molarMass));
    if (result.wantsComposition || r.parts.length >= 2) {
      b += '\n\n### ' + S.get('ai_composition_header', r.formula);
      for (const p of r.parts) b += '\n' + S.get('ai_composition_row', p.symbol, p.count, format(p.massContribution), format(p.percent));
    }
    return b;
  }
  nuclide(r) {
    const S = this.strings;
    return '### ' + S.get('ai_nuclide_header', this.displayName(r.element.key), r.massNumber) + '\n' + S.get('ai_nuclide_explain', r.massNumber, r.protons, r.neutrons) + '\n' + S.get('ai_nuclide_body', r.protons, r.neutrons, r.massNumber);
  }
  isotopeComparison(r) {
    const S = this.strings;
    const { left, right } = r;
    const ln = this.nuclideName(left), rn = this.nuclideName(right);
    const row = (k, a, b) => S.get('ai_isotope_compare_row', S.get(k), a, b);
    let b = '### ' + S.get('ai_isotope_compare_header', ln, rn);
    if (left.element.key === right.element.key) {
      b += '\n' + S.get('ai_isotope_same_element', this.displayName(left.element.key), left.protons);
      b += '\n' + S.get('ai_isotope_neutron_diff', ln, left.neutrons, rn, right.neutrons, Math.abs(left.neutrons - right.neutrons));
    } else b += '\n' + row('ai_label_protons', String(left.protons), String(right.protons));
    b += '\n' + row('ai_label_mass_number', String(left.massNumber), String(right.massNumber));
    b += '\n' + row('ai_label_neutrons', String(left.neutrons), String(right.neutrons));
    b += '\n' + row('ai_label_half_life', this.halfLife(left), this.halfLife(right));
    const dl = left.isotope?.decayType ?? null, dr = right.isotope?.decayType ?? null;
    if (dl != null || dr != null) b += '\n' + row('ai_label_decay', dl ?? '—', dr ?? '—');
    return b;
  }
  nuclideName(f) {
    return `${this.displayName(f.element.key)}-${f.massNumber}`;
  }
  halfLife(f) {
    if (!f.isotope) return this.strings.get('ai_isotope_unlisted');
    if (f.isotope.stable) return this.strings.get('ai_stable_label');
    if (!f.isotope.halfLifeDisplay || !f.isotope.halfLifeDisplay.trim()) return this.strings.get('ai_isotope_unlisted');
    return groupDigits(f.isotope.halfLifeDisplay);
  }
  moleConversion(r) {
    const S = this.strings;
    if (r.moles == null) return '';
    const particles = scientific(r.particles);
    const count = S.get('ai_moles_to_particles', format(r.moles), particles);
    if (r.grams != null) return S.get('ai_grams_to_moles', format(r.grams), r.substance ?? '', format(r.moles)) + '\n' + count + '\n' + S.get('ai_avogadro_note');
    const lines = [r.substance != null && !r.compound ? S.get('ai_moles_of', format(r.moles), r.substance, particles) : count];
    if (r.mass != null) {
      const mass = S.get('ai_moles_mass', format(r.moles), r.substance, format(r.mass), format(r.molarMass));
      if (r.massFirst) lines.unshift(mass);
      else lines.push(mass);
    }
    return [...lines, S.get('ai_avogadro_note')].join('\n');
  }
  unitConversion(r) {
    const body = this.strings.get('ai_unit_converted', format(r.value), r.fromUnit, format(r.converted), r.toUnit);
    return r.bridged ? body + '\n\n' + this.strings.get('ai_unit_bridge_note') : body;
  }
  balancedEquation(r, working = true) {
    const S = this.strings;
    if (r.reason != null) {
      if (r.reason === 'OneSidedElement' && r.detail != null) return S.get('ai_equation_one_sided_named', r.detail);
      return S.get({ OneSidedElement: 'ai_equation_one_sided', Underdetermined: 'ai_equation_underdetermined', TooLarge: 'ai_equation_too_large', ParseFailed: 'ai_equation_parse_failed', NoSolution: 'ai_equation_no_solution' }[r.reason] ?? 'ai_equation_parse_failed');
    }
    const term = (t) => (t.coefficient === 1 ? t.formula : t.coefficient + t.formula);
    let b = S.get('ai_equation_balanced', r.reactants.map(term).join(' + '), r.products.map(term).join(' + '));
    if (!working) return b;
    b += '\n\n### ' + S.get('ai_equation_check_header');
    for (const t of r.tally) b += '\n' + S.get('ai_equation_tally_row', t.symbol, t.left, t.right);
    return b;
  }
  solutionCalc(r, working = true) {
    const S = this.strings;
    const substance = r.substance ?? '';
    const d = r.dilution;
    if (d) {
      const added = SolutionMath.solventToAdd(d.v1, d.v2);
      let b = S.get('ai_dilution_result', format(d.c1), format(d.v1 * 1000), format(d.c2), format(d.v2 * 1000));
      if (added > 0) b += '\n' + S.get('ai_dilution_add_solvent', format(added * 1000));
      if (!working) return b;
      return b + '\n\n### ' + S.get('ai_solution_working_header') + '\n' + S.get('ai_solution_working_c1v1', format(d.c1), format(d.v1 * 1000), format(d.c2), format(d.v2 * 1000));
    }
    const { moles, molarity, litres } = r;
    if (moles == null || molarity == null || litres == null) return '';
    let b = {
      MassNeeded: () => S.get('ai_solution_mass_needed', format(r.grams ?? 0), substance, format(litres * 1000), format(molarity)),
      Molarity: () => S.get('ai_solution_molarity', format(molarity), substance),
      Volume: () => S.get('ai_solution_volume', format(litres * 1000), format(molarity)),
    }[r.kind]?.() ?? S.get('ai_solution_moles', format(moles), substance);
    if (!working) return b;
    b += '\n\n### ' + S.get('ai_solution_working_header') + '\n' + S.get('ai_solution_working_nvc', format(moles), format(molarity), format(litres));
    if (r.molarMass != null) b += '\n' + S.get('ai_solution_working_mass', format(r.grams ?? 0), format(moles), format(r.molarMass));
    return b;
  }
  decay(r, working = true) {
    const S = this.strings;
    const nuclide = `${this.displayName(r.element.key)}-${r.massNumber}`;
    if (r.mode === 'Stable') return S.get('ai_decay_stable', nuclide);
    if (r.mode === 'NoHalfLife') return !r.halfLifeDisplay || !r.halfLifeDisplay.trim() ? S.get('ai_decay_unlisted', nuclide) : S.get('ai_decay_no_half_life', nuclide, r.halfLifeDisplay);
    if (r.halfLifeSeconds == null || r.halfLivesElapsed == null) return '';
    const n = r.halfLivesElapsed;
    const unit = r.elapsedUnit ?? 's';
    const inUnit = r.elapsedSeconds != null ? UnitConverter.convert(r.elapsedSeconds, 's', unit) ?? 0 : 0;
    let lead;
    if (n > DecayMath.EFFECTIVELY_GONE) lead = S.get('ai_decay_effectively_none', nuclide, format(inUnit), unit);
    else if (r.mode === 'Elapsed') lead = S.get('ai_decay_elapsed', format(r.initialAmount ?? 0), format(r.finalAmount ?? 0), nuclide, groupDigits(format(inUnit)), unit);
    else if (r.mode === 'Remaining') lead = S.get('ai_decay_remaining', format(r.finalAmount ?? 0), r.amountUnit ?? '', format(r.initialAmount ?? 0), nuclide, groupDigits(format(inUnit)), unit);
    else lead = S.get('ai_decay_half_lives', nuclide, format(n), format((r.fractionRemaining ?? 0) * 100));
    if (!working) return lead;
    return lead + '\n\n### ' + S.get('ai_decay_working_header') + '\n' + S.get('ai_decay_working_half_life', nuclide, groupDigits(r.halfLifeDisplay)) + '\n' + S.get('ai_decay_working_n', format(n), format((r.fractionRemaining ?? 0) * 100));
  }
  isotopes(r) {
    const S = this.strings;
    let b = '### ' + S.get('ai_isotopes_header', this.displayName(r.element.key)) + '\n' + S.get('ai_isotopes_summary', r.total, r.stableCount);
    for (const i of r.shown) b += '\n' + (i.stable ? S.get('ai_isotope_stable', i.name) : i.decayType != null ? S.get('ai_isotope_decays', i.name, i.decayType, i.halfLifeDisplay) : S.get('ai_isotope_halflife_only', i.name, i.halfLifeDisplay));
    const remaining = r.total - r.shown.length;
    if (remaining > 0) b += '\n' + S.get('ai_list_more', remaining);
    return b;
  }
  safety(r) {
    const S = this.strings;
    let b = '### ' + S.get('ai_safety_header', this.displayName(r.element.key));
    const n = r.nfpa;
    let any = false;
    if (n.health != null) {
      any = true;
      b += '\n' + S.get('ai_safety_health', n.health, S.get(NfpaLabeller.healthDescription(n.health)));
    }
    if (n.flammability != null) {
      any = true;
      b += '\n' + S.get('ai_safety_flammability', n.flammability, S.get(NfpaLabeller.flammabilityDescription(n.flammability)));
    }
    if (n.instability != null) {
      any = true;
      b += '\n' + S.get('ai_safety_instability', n.instability);
    }
    if (!any) b += '\n' + S.get('ai_safety_none_recorded', this.displayName(r.element.key));
    if (r.radioactive) b += '\n' + S.get('ai_safety_radioactive_note');
    return b;
  }
  emissionSpectrum(r) {
    const body = this.strings.get('ai_emission_spectrum', r.elements.map((e) => this.displayName(e.key)).join(', '));
    return this.cardPolicy.allowNetworkCards ? body : body + '\n' + this.strings.get('go_online_for_emission');
  }
  trend(r) {
    const S = this.strings;
    const label = this.fieldLabel(r.fieldId);
    const pts = r.points;
    let highest = pts[0], lowest = pts[0];
    for (const p of pts) {
      if (mid(p.quantity) > mid(highest.quantity)) highest = p;
      if (mid(p.quantity) < mid(lowest.quantity)) lowest = p;
    }
    let b = '';
    if (r.wholeTable) b += S.get('ai_trend_table_header', label, pts.length);
    else {
      b += S.get('ai_trend_header', label, pts.length);
      b += '\n' + pts.map((p) => `${p.element.symbol} ${p.display}`).join(' · ');
      const first = pts[0], last = pts[pts.length - 1];
      const steps = [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const c = Math.sign(mid(pts[i + 1].quantity) - mid(pts[i].quantity));
        if (c !== 0) steps.push(c);
      }
      const rises = steps.filter((c) => c > 0).length;
      const direction = steps.length === 0 ? null : rises >= steps.length * 0.7 ? 'ai_trend_rises' : steps.length - rises >= steps.length * 0.7 ? 'ai_trend_falls' : 'ai_trend_mixed';
      if (direction) b += '\n\n' + S.get(direction, this.displayName(first.element.key), first.display, this.displayName(last.element.key), last.display);
    }
    b += '\n' + S.get('ai_trend_extremes', this.displayName(highest.element.key), highest.display, this.displayName(lowest.element.key), lowest.display);
    if (r.missing > 0) b += '\n' + S.get('ai_aggregate_missing_note', r.missing);
    return b;
  }
  explanation(r) {
    if (r.language.toLowerCase() !== 'en' || this.strings.language.toLowerCase() === 'en') return r.text;
    const note = this.strings.get('ai_dataset_english_note');
    return note == null || note.startsWith('str:') ? r.text : `${r.text}\n\n${note}`;
  }
  dataset(r) {
    const translated = this.localized?.datasetTitlesOf(r.row)[0];
    const heading = translated != null && translated !== r.row.title ? `**${translated}** (${r.row.title})` : `**${r.row.title}**`;
    const body = `${r.explanation ? `${r.explanation.text}\n\n` : ''}${heading}\n${r.row.detail}`;
    if (this.strings.language.toLowerCase() === 'en') return body;
    const note = this.strings.get('ai_dataset_english_note');
    return note == null || note.startsWith('str:') ? body : `${body}\n\n${note}`;
  }
  lockedText(r) {
    const labels = r.fieldIds.filter((id) => FIELD_BY_ID.has(id)).map((id) => this.fieldLabel(id).toLowerCase()).join(', ');
    const tierName = this.strings.get(r.tier === 'ProPlus' ? 'get_pro_plus' : 'get_pro');
    return !labels.trim() ? this.strings.get('ai_locked_generic', tierName) : this.strings.get('ai_locked_fields', labels, tierName);
  }
  noData(r) {
    const S = this.strings;
    const label = this.fieldLabel(r.fieldId);
    let b = r.element ? S.get('ai_no_property_data', this.displayName(r.element.key), label) : S.get('ai_no_data_right_now');
    b += '\n' + S.get('ai_coverage_note', label, r.coverage, this.store.size);
    const spec = FIELD_BY_ID.get(r.fieldId);
    if (r.element && spec) {
      const siblings = FIELDS.filter((s) => s.category === spec.category && s.id !== r.fieldId && !isMissing(recValue(r.element, s.id))).slice(0, 4).map((s) => this.fieldLabel(s.id));
      if (siblings.length) b += '\n' + S.get('ai_no_data_alternatives', this.displayName(r.element.key), siblings.join(', '));
    }
    return b;
  }
  citationBlock(citations, most = 4) {
    if (!citations.length) return '';
    const lines = distinct(citations, (c) => `${c.label}\u0000${c.source}`).slice(0, most).map((c) => (c.fromTable ? this.strings.get('ai_source_table', c.label, c.source) : this.strings.get('ai_source_element_data', c.label, c.source)));
    return '\n\n### ' + this.strings.get('ai_sources_header') + '\n' + lines.map((l) => '• ' + l).join('\n');
  }
  displayName(key) {
    const name = this.localized?.name(key);
    if (name && name.trim()) return name;
    return key.length === 0 ? key : key[0].toUpperCase() + key.slice(1);
  }
  fieldLabel(fieldId) {
    const spec = FIELD_BY_ID.get(fieldId);
    if (!spec) return fieldId.replaceAll('_', ' ');
    let label = this.strings.get(sentenceLabel(spec));
    if (label != null && label.startsWith('str:')) label = null;
    label ??= this.strings.get(spec.labelKey);
    return label == null || label.startsWith('str:') ? fieldId.replaceAll('_', ' ') : label.replaceAll(':', '').replaceAll('：', '').trim();
  }
}
const mid = (q) => (q.high != null ? (q.value + q.high) / 2 : q.value);
