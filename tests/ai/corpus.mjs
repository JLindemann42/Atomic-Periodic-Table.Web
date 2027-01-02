// The Ask Atomic acceptance corpus (Atomic-Shared-Data corpus/*.tsv), the gate both apps run, evaluated against the
// web port exactly as the Windows CorpusTest evaluates it.
//
//   node tests/ai/corpus.mjs            scoreboard of every file, with each failing row
//   node tests/ai/corpus.mjs properties only that file
import { DialogueState, Entitlements } from '../../src/static/ai/plan.js';
import { AiEngine, resultKeys } from '../../src/static/ai/exec.js';
import { ClauseSplitter } from '../../src/static/ai/nlu.js';
import { stack, shared } from './harness.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

export const FILES = [
  'properties', 'categories', 'superlatives_filters', 'comparisons', 'aggregates', 'isotopes_nuclides', 'safety', 'calculations',
  'unit_convert', 'balance_equations', 'decay', 'solutions', 'compound', 'followups', 'complex', 'conversations_simple',
  'conversations_complex', 'datasets', 'named_compounds', 'must_defer', 'capabilities', 'cards', 'localized_sv', 'localized_other',
  'regressions', 'reported', 'multilingual', 'multilingual_wide', 'multilingual_operators', 'conversations_multi',
  'conversations_deep', 'conversations_repair', 'language', 'morphology', 'spelling', 'focus_sets', 'trends', 'explanations', 'calculators',
];

export function parseCorpus(name, text) {
  const cases = [];
  let header = null;
  text.split('\n').forEach((raw, index) => {
    const line = raw.replace(/[\r\n]+$/, '');
    if (!line.trim() || line.startsWith('#')) return;
    const cols = line.split('\t');
    if (!header) {
      header = cols.map((c) => c.trim());
      return;
    }
    if (cols.length !== header.length) throw new Error(`${name}.tsv:${index + 1} has ${cols.length} columns, expected ${header.length}`);
    const row = Object.fromEntries(header.map((h, i) => [h, cols[i].trim()]));
    const fields = (row.expect_fields || '').split(/[,;|]/).map((f) => f.trim()).filter(Boolean);
    cases.push({
      id: row.id, session: row.session || null, turn: parseInt(row.turn || '0', 10) || 0, lang: row.lang || 'en', query: row.query,
      expectIntent: row.expect_intent && row.expect_intent !== '*' ? row.expect_intent : null, expectFields: fields, expectCard: row.expect_card || null,
      mustDefer: /^(true|yes|1|y)$/i.test(row.must_defer || ''), notes: row.notes || '',
      expectRow: row.expect_row || null, expectValue: row.expect_value ? Number(row.expect_value) : null, knownFailure: row.known_failure || null,
      where: `${name}.tsv:${index + 1} [${row.id}]`,
    });
  });
  return cases;
}

export function sessionsOf(cases) {
  const standalone = cases.filter((c) => !c.session).map((c) => [c]);
  const groups = new Map();
  for (const c of cases.filter((c) => c.session)) {
    if (!groups.has(c.session)) groups.set(c.session, []);
    groups.get(c.session).push(c);
  }
  return [...standalone, ...[...groups.values()].map((g) => [...g].sort((a, b) => a.turn - b.turn))];
}

const fold = (s) => String(s).replaceAll('_', '').toLowerCase();
const nameMatches = (actual, expected) => fold(actual) === fold(expected);

function valueOf(r) {
  switch (r.type) {
    case 'Property': return r.quantity?.value ?? null;
    case 'ElementList': return r.results[0]?.quantity?.value ?? null;
    case 'Comparison': {
      const first = r.fieldIds.length ? r.values.get(r.fieldIds[0]) : null;
      const vals = (first ?? []).map((v) => v.quantity?.value).filter((v) => v != null);
      return vals.length ? Math.max(...vals) : null;
    }
    case 'Dataset': return r.row.numericValue;
    case 'Aggregate': return r.value;
    case 'Formula': return r.result.molarMass;
    case 'MoleConversion': return r.moles;
    case 'Trend': return r.points[0]?.quantity?.value ?? null;
    case 'GasLaw': return r.solution.solved;
    case 'Ph': return r.result.pH;
    case 'IonConfiguration': return r.element.atomicNumber - r.charge;
    case 'EmpiricalFormula': return r.result.molecularFormula ? r.result.empiricalMass * r.result.molecularFormula.factor : r.result.empiricalMass;
    case 'Stoichiometry': return r.result.amounts[r.targets.length ? r.targets[0] : r.result.lines.findIndex((l) => !l.reactant)].grams;
    case 'BalancedEquation': return r.reason == null ? [...r.reactants, ...r.products].reduce((a, t) => a + t.coefficient, 0) : null;
    default: return null;
  }
}
const corpusKeys = (r) => (['Property', 'Comparison', 'ElementList', 'Aggregate', 'Isotopes', 'Safety', 'Comparative', 'Neighbour', 'Nuclide', 'IsotopeComparison', 'NoData'].includes(r.type) ? resultKeys(r) : []);

export async function evaluator() {
  const s = await stack();
  const engines = new Map();
  const engineFor = (lang) => {
    if (!engines.has(lang)) engines.set(lang, new AiEngine(s.retrieval.store, s.retrieval.datasets, s.retrieval.localized(lang), s.stringsFor(lang), s.retrieval.resolver(lang), s.retrieval.retriever(lang), Entitlements.Full, null, s.retrieval.explanations(lang)));
    return engines.get(lang);
  };
  const head = (t) => (t.length <= 120 ? t : t.slice(0, 120));
  function evaluate(c, state) {
    if (c.expectIntent === 'LANGUAGE') {
      const detected = s.retrieval.detectLanguage(c.query, state.activeLanguage);
      state.activeLanguage = detected;
      return detected === c.lang ? null : `'${c.query}' was detected as ${detected}, expected ${c.lang}`;
    }
    const engine = engineFor(c.lang);
    if (c.expectIntent === 'NOSPLIT') return ClauseSplitter.split(c.query) ? `'${c.query}' must not split, but did` : null;
    if (c.expectIntent === 'COMPOUND') {
      const clauses = ClauseSplitter.split(c.query);
      if (!clauses) return `'${c.query}' must split into clauses, but did not`;
      const answer = engine.answer(c.query, state);
      if (!answer) return `'${c.query}' split correctly but the engine declined it`;
      return answer.text.trim() ? null : `'${c.query}' produced a blank compound answer`;
    }
    const plan = engine.planner.plan(c.query, state);
    const claimed = plan.intent !== 'Unknown' && plan.confidence >= engine.planner.threshold;
    if (c.mustDefer) return claimed ? `'${c.query}' should have been declined but was claimed as ${plan.intent} (evidence=${plan.evidence.join(',')})` : null;
    if (!claimed) return `'${c.query}' was not claimed (intent=${plan.intent}, conf=${plan.confidence.toFixed(2)}, declined=${plan.declined})`;
    if (c.expectIntent && !nameMatches(plan.intent, c.expectIntent)) return `'${c.query}' planned as ${plan.intent}, expected ${c.expectIntent} (evidence=${plan.evidence.join(',')})`;
    const missing = c.expectFields.filter((f) => !plan.fieldIds.includes(f));
    if (missing.length) return `'${c.query}' resolved fields [${plan.fieldIds}], missing [${missing}]`;
    const result = engine.executor.execute(plan);
    if (!result) return `'${c.query}' planned as ${plan.intent} but produced no result`;
    if (result.type === 'Empty') return `'${c.query}' produced an empty result`;
    const composed = engine.composer.compose(result, plan);
    if (!composed.text.trim()) return `'${c.query}' composed a blank answer from ${result.type}`;
    if (composed.text.includes('str:')) return `'${c.query}' leaked an unresolved string resource: ${head(composed.text)}`;
    if (composed.text.includes('---')) return `'${c.query}' leaked the missing-value sentinel: ${head(composed.text)}`;
    state.noteAnswer(plan, corpusKeys(result));
    if (c.expectCard) {
      const card = composed.card?.kind ?? null;
      if (c.expectCard === 'none') {
        if (card) return `'${c.query}' should produce no card but produced ${card}`;
      } else if (!card || !nameMatches(card, c.expectCard)) return `'${c.query}' produced card ${card ?? 'none'}, expected ${c.expectCard}`;
    }
    if (c.expectRow) {
      const key = result.type === 'Dataset' ? result.row.key : result.type === 'Explanation' ? `explanation/${result.key}` : null;
      if (key == null) return `'${c.query}' should answer from ${c.expectRow}, but produced ${result.type}`;
      if (key !== c.expectRow) return `'${c.query}' answered from ${key}, expected ${c.expectRow}`;
    }
    if (c.expectValue != null) {
      const actual = valueOf(result);
      if (actual == null) return `'${c.query}' should carry the value ${c.expectValue}, but ${result.type} has none`;
      if (Math.abs(actual - c.expectValue) > Math.max(Math.abs(c.expectValue) * 1e-3, 1e-12)) return `'${c.query}' carries ${actual}, expected ${c.expectValue}`;
    }
    return null;
  }
  return (c, state) => {
    try {
      return evaluate(c, state);
    } catch (e) {
      return `threw ${e.name}: ${e.message} ${e.stack?.split('\n')[1]?.trim() ?? ''}`;
    }
  };
}

/** Runs one corpus file: { evaluated, passed, known, failures }. */
export async function runFile(name, folder = 'corpus') {
  const text = await shared(`${folder}/${name}.tsv`);
  if (text == null) return null;
  const describe = await evaluator();
  let evaluated = 0, known = 0;
  const failures = [];
  for (const session of sessionsOf(parseCorpus(name, text))) {
    const state = new DialogueState();
    for (const c of session) {
      evaluated++;
      const problem = describe(c, state);
      if (c.knownFailure) {
        if (problem == null) failures.push(`${c.where} now passes; remove its known_failure (${c.knownFailure})`);
        else known++;
      } else if (problem != null) failures.push(`${c.where} ${problem}`);
    }
  }
  return { evaluated, passed: evaluated - failures.length - known, known, failures };
}

if (process.argv[1] && process.argv[1].endsWith('corpus.mjs')) {
  const only = process.argv.slice(2);
  let total = 0, passed = 0;
  for (const f of only.length ? only : FILES) {
    const r = await runFile(f);
    if (!r) continue;
    total += r.evaluated;
    passed += r.passed + r.known;
    console.log(`[corpus] ${f.padEnd(26)} ${String(r.passed).padStart(5)}/${String(r.evaluated).padEnd(5)}${r.known ? `, ${r.known} known failures` : ''}`);
    for (const x of r.failures) console.log('    ' + x);
  }
  console.log(`[corpus] TOTAL ${passed}/${total} (${((100 * passed) / total).toFixed(1)}%)`);
}

/** One test per file; a file with a failing row names it. */
export function acceptance(folder, files) {
  for (const file of files) {
    test(`${folder}: ${file}`, async () => {
      const r = await runFile(file, folder);
      if (r) assert.deepEqual(r.failures, [], `${r.failures.length} of ${r.evaluated} rows failed`);
    });
  }
}
