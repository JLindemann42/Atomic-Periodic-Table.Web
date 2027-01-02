// Tests for the Ask Atomic port: golden files and invariants of the NLU and retrieval, and the
// conversation. The acceptance corpus, the rows the Android and Windows apps must pass too, is in corpus-*.test.mjs.
// Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tokenizer, TextMatching, Bm25Index, EntityResolver } from '../../src/static/ai/retrieval.js';
import { OperatorExtractor, ClauseSplitter, QuantityScanner, FieldResolver, LanguageDetector } from '../../src/static/ai/nlu.js';
import { DialogueState } from '../../src/static/ai/plan.js';
import { ChatOrchestrator, ElementQuiz, RateLimit } from '../../src/static/ai/chat.js';
import { javaFormat, translateJavaRegex } from '../../src/static/ai/text.js';
import { EquationBalancer, ChemistryMath, UnitConverter, parseValue, FIELD_BY_ID } from '../../src/static/ai/data.js';
import { GuideAnswers } from '../../src/static/ai/guides.js';
import { LANGUAGES, stack, shared } from './harness.mjs';

const unescape = (s) => s.replace(/\\t/g, '\t').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');

test('tokenizer matches the Kotlin golden file', async () => {
  const text = await shared('golden/tokens.tsv');
  let rows = 0;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [lang, input, ...tokens] = line.replace(/\r$/, '').split('\t');
    assert.deepEqual(Tokenizer.tokenize(unescape(input), lang), tokens.filter((t) => t !== ''), `tokenize(${input})`);
    rows++;
  }
  assert.ok(rows > 10);
});

test('dataset rows get the canonical keys both apps use', async () => {
  const { retrieval } = await stack();
  const golden = (await shared('golden/dataset_keys.tsv')).split('\n').filter((l) => l.trim() && !l.startsWith('#') && !l.startsWith('key\t')).map((l) => l.split('\t')[0].trim());
  const ours = retrieval.datasets.rows.map((r) => r.key);
  const missing = golden.filter((k) => !ours.includes(k));
  assert.deepEqual(missing, [], 'keys the apps have and the web does not');
});

test('Java regex and format semantics', () => {
  assert.equal(translateJavaRegex('\\d'), '[0-9]');
  assert.ok(!new RegExp(translateJavaRegex('^\\d$')).test('٥'), 'Arabic-Indic digits are not \\d, as in Java');
  assert.equal(javaFormat('%1$s has %2$d of %3$s', ['Gold', 3, 'x']), 'Gold has 3 of x');
  assert.equal(javaFormat('%2$s before %1$s', ['a', 'b']), 'b before a');
  assert.equal(javaFormat('100%%', []), '100%');
  assert.equal(javaFormat('%.2f', [3.14159]), '3.14');
});

test('text matching folds Latin accents only', () => {
  assert.equal(TextMatching.normalizeForLookup('Väte'), 'vate');
  assert.equal(TextMatching.normalizeForLookup('Straße'), 'strasse');
  assert.ok(TextMatching.containsWord('the density of gold', 'gold'));
  assert.ok(!TextMatching.containsWord('golden', 'gold'));
  assert.ok(TextMatching.containsWord('金的密度', '金'), 'Han needs no word boundary');
  assert.equal(TextMatching.levenshtein('kitten', 'sitting'), 3);
});

test('BM25 ranks the document that names the query', () => {
  const index = new Bm25Index([
    { id: 'a', title: 'Ideal gas law', body: 'pv nrt pressure volume temperature' },
    { id: 'b', title: 'Ohm law', body: 'voltage current resistance' },
    { id: 'c', title: 'Density', body: 'mass per volume' },
  ]);
  assert.equal(index.search('ideal gas', 3)[0].id, 'a');
  assert.equal(index.search('resistance and voltage', 3)[0].id, 'b');
  assert.deepEqual(index.search('nothing matches here', 3), []);
});

test('entity resolver: names in any language, symbols with the collision guard, numbers', async () => {
  const { retrieval } = await stack();
  const en = retrieval.resolver('en');
  assert.equal(en.resolve('density of gold').key, 'gold');
  assert.equal(en.resolve('what is Fe').key, 'iron');
  assert.equal(en.resolve('element 79').key, 'gold');
  assert.equal(retrieval.resolver('sv').resolve('smältpunkt för väte').key, 'hydrogen');
  assert.equal(retrieval.resolver('zh').resolve('金的密度').key, 'gold');
  assert.equal(en.resolveAll('is it in the table', 4).length, 0, '"in" and "it" are words, not indium');
  const scan = en.scanCompounds('molar mass of sodium chloride');
  assert.equal(scan.compounds[0].formula, 'NaCl');
});

test('operators: comparators, subsets, superlatives, ranges and units', () => {
  const o = OperatorExtractor.extract('which transition metals melt above 2000 °C');
  assert.equal(o.comparators[0][0], 'Gt');
  assert.equal(o.comparators[0][1].value, 2000);
  assert.ok(o.subsetFilters.some((f) => f.type === 'InSeries' && f.series.has('TransitionMetal')));
  assert.equal(OperatorExtractor.extract('the densest element').superlativeDescending, true);
  assert.equal(OperatorExtractor.extract('the least dense metal').superlativeDescending, false);
  assert.equal(OperatorExtractor.extract('top 5 densest nonmetals').topN, 5);
  const range = OperatorExtractor.extract('elements with density between 2 and 5').range;
  assert.equal(range.low.value, 2);
  assert.equal(range.high, 5);
  assert.equal(OperatorExtractor.extract('melting point of gold in fahrenheit').targetUnit, '°F');
  assert.equal(OperatorExtractor.extract('average electronegativity of the halogens').aggregation, 'Avg');
});

test('quantities, clauses and fields', async () => {
  const [q] = QuantityScanner.scan('convert 500 K to °C');
  assert.equal(q.value, 500);
  assert.equal(q.unit, 'K');
  assert.equal(QuantityScanner.targetUnit('convert 500 K to °C'), '°C');
  assert.deepEqual(ClauseSplitter.split('what is the density of gold and what is its melting point'), ['what is the density of gold', 'what is its melting point']);
  assert.equal(ClauseSplitter.split('compare gold and silver'), null);
  const { stringsFor } = await stack();
  assert.equal(new FieldResolver(stringsFor('en')).resolve('how dense is lead').spec.id, 'density');
  assert.equal(new FieldResolver(stringsFor('sv')).resolve('smältpunkt för järn').spec.id, 'melting_point');
});

test('language detection follows the message, not the interface', async () => {
  const { retrieval } = await stack();
  assert.equal(retrieval.detectLanguage('vad är densiteten för guld', 'en'), 'sv');
  assert.equal(retrieval.detectLanguage('what is the density of gold', 'sv'), 'en');
  assert.equal(retrieval.detectLanguage('gold', 'de'), 'de', 'one word never switches');
  assert.ok(LanguageDetector.wordCount('H2O and NaCl') <= 1, 'formulas are not words');
});

test('data parsing, units and chemistry', () => {
  const q = parseValue('1337.33 (K)', FIELD_BY_ID.get('melting_point')).quantity;
  assert.equal(q.value, 1337.33);
  assert.equal(q.unit, 'K');
  assert.equal(parseValue('188-216 (MPa)', FIELD_BY_ID.get('vickers_hardness')).quantity.high, 216);
  assert.ok(Math.abs(UnitConverter.convert(0, '°C', '°F') - 32) < 1e-9);
  assert.equal(UnitConverter.convertible('eV', 'kJ/mol'), true);
  const counts = ChemistryMath.elementCounts('CuSO4·5H2O', () => true);
  assert.equal(counts.get('O'), 9);
  const { reactants, products } = EquationBalancer.parseEquation('C3H8 + O2 -> CO2 + H2O', () => true);
  const balanced = EquationBalancer.balance(reactants, products);
  assert.deepEqual([...balanced.reactants, ...balanced.products].map((t) => t.coefficient), [1, 5, 3, 4]);
});

test('a conversation: answers, follow-ups, quiz, decline', async () => {
  const { retrieval, stringsFor } = await stack();
  const chat = new ChatOrchestrator(retrieval, stringsFor);
  const first = chat.ask('what is the density of gold');
  assert.equal(first.source, 'Engine');
  assert.match(first.text, /19\.3/);
  assert.ok(first.suggestions.length > 0);
  const follow = chat.ask('and its melting point');
  assert.match(follow.text, /1337|1064/);
  assert.equal(chat.ask('hello').source, 'Personality');
  const quiz = chat.ask('quiz me on the halogens');
  assert.ok(chat.quizRun, 'a scoped quiz run started');
  assert.ok(quiz.suggestions.length >= 2, 'its options are offered as chips');
  assert.equal(chat.ask('blorp zing').source, 'Declined');
});

test('rate limits per plan, as Windows', () => {
  assert.equal(RateLimit.dailyLimit('Free'), 16);
  assert.equal(RateLimit.dailyLimit('Pro'), 64);
  assert.equal(RateLimit.canSend('Free', 16), false);
  assert.equal(RateLimit.canSend('ProPlus', 10000), true);
});

// What the website's first engine answered and the shared one did not, and what all three misread. The apps have the same
// rows (EverydayQuestionsTest).
const EVERYDAY = [
  ['which elements boil below 0 °C', /11/, 'Engine'],
  ['which elements boil below 0 degrees celsius', /11/, 'Engine'],
  ['which elements have a density below 0.5', /11/, 'Engine'],
  ['elements in period 4', /18.*Potassium/s, 'Engine'],
  ['elements in group 17', /6.*Fluorine/s, 'Engine'],
  ['elements in group 17 and period 4', /Bromine/, 'Engine'],
  ['lightest element', /Hydrogen/, 'Engine'],
  ['Fe₂O₃ molar mass', /159\.69/, 'Engine'],
  ['how many moles in 10 g of NaCl', /0\.17/, 'Engine'],
  ['what is the ph of 0.001 M NaOH', /0\.001 M solution.*11/s, 'Engine'],
  ['100 km to miles', /62\.14 mi/, 'Guide'],
  ['how many kilometers are in 5 miles', /8\.047 km/, 'Guide'],
  ['which alkali metal is the most reactive', /Caesium.*Rubidium/, 'Reactivity'],
  ['what is the most reactive element', /Fluorine/, 'Reactivity'],
  ["what is a covalent bond", /covalent bond/, 'Engine'],
  ["what's the difference between ionic and covalent bonds", /ionic/, 'Engine'],
  ["how do i balance an equation", /both sides/, 'Engine'],
  ["what is H2SO4", /98\.07/, 'Engine'],
  ["is AgCl soluble in water", /insoluble/, 'Engine'],
  ["how many electrons does Fe3+ have", /23 electrons/, 'Engine'],
  ["what is the mass of 2 moles of water", /^.*36\.03 g.*\n.*particles/, 'Engine'],
  ["how many atoms are in 12 g of carbon", /6\.02 × 10²³/, 'Engine'],
  ["is helium a noble gas", /Yes\./, 'Engine'],
  ["is iron a noble gas", /No\./, 'Engine'],
  ["what is 25% of 80", /= 20/, 'Guide'],
  ["is tin denser than tungsten", /No/, 'Engine'],
  ["what is the most abundant element in the earth's crust", /Oxygen/, 'Engine'],
  ['hi', /./, 'Personality'],
  ['help', /./, 'Personality'],
  ['vem är du', /./, 'Personality'],
  ['show me gold', /79/, 'Personality'],
  ['what is element 119', /./, 'Declined'],
  ['most reactive transition metal', /./, 'Declined'],
];
test('everyday questions', async () => {
  const { retrieval, stringsFor } = await stack();
  for (const [q, text, source] of EVERYDAY) {
    const r = new ChatOrchestrator(retrieval, stringsFor).ask(q);
    assert.equal(r.source, source, q + ' -> ' + r.text);
    assert.match(r.text, text, q);
  }
});

// Asked in a chat in that language: the explanation in that language, with no note that it is only in English.
const TRANSLATED = [
  ["sv", "Vad är en atom?", "En **atom** är den minsta delen av ett g"],
  ["af", "Wat is 'n atoom?", "'n **Atoom** is die kleinste deeltjie va"],
  ["de", "Was ist Natriumhydrogencarbonat?", "**Natron** ist Natriumhydrogencarbonat,"],
  ["de", "Was ist Calciumcarbonat?", "**Calciumcarbonat, CaCO₃** (100,09 g/mol"],
  ["es", "¿Qué es un átomo?", "Un **átomo** es la partícula más pequeña"],
  ["fil", "Le Chatelier's principle", "**Le Chatelier’s principle**: kapag gina"],
  ["fr", "Qu'est-ce qu'un atome ?", "Un **atome** est la plus petite particul"],
  ["hi", "परमाणु क्या है?", "**परमाणु** किसी तत्व का सबसे छोटा कण है"],
  ["it", "Che cos'è un atomo?", "Un **atomo** è la più piccola particella"],
  ["pt", "O que é um átomo?", "Um **átomo** é a menor partícula de um e"],
  ["ur", "ایٹم کیا ہے؟", "**ایٹم** کسی عنصر کا سب سے چھوٹا ذرہ ہے"],
  ["zh", "什么是原子？", "**原子**是仍然属于某种元素的最小粒子。"],
];
test('an explanation is given in the language that lists the question', async () => {
  const { retrieval, stringsFor } = await stack();
  for (const [language, q, text] of TRANSLATED) {
    const r = new ChatOrchestrator(retrieval, stringsFor, null, { language }).ask(q);
    assert.ok(r.text.includes(text), q + ' -> ' + r.text);
    assert.ok(!r.text.includes(stringsFor(language).get('ai_dataset_english_note')), q + ' -> ' + r.text);
  }
});

test('the guides: their questions, sums, and no other element', async () => {
  const { retrieval, stringsFor } = await stack();
  const guides = new GuideAnswers([
    { kind: 'ask', q: 'Why does ice float?', a: 'Ice is less dense.', id: 1, title: 'Water' },
    { kind: 'quiz', q: 'How many electrons does Cl⁻ have?', a: '18', id: 2, title: 'Ions' },
    { kind: 'ask', q: 'Is ammonia an acid or a base?', a: 'A weak base.', id: 3, title: 'Acids' },
    { kind: 'quiz', q: 'What is the molar mass of CO₂?', a: '44.01 g/mol', id: 4, title: 'Moles' },
    { kind: 'ask', q: 'Which group is calcium in, and what else is in it?', a: 'Group 2.', id: 5, title: 'Groups' },
  ]);
  const ask = (q) => new ChatOrchestrator(retrieval, stringsFor, null, { guides: () => guides }).ask(q);
  const ice = ask('why does ice float');
  assert.equal(ice.text, 'Ice is less dense.');
  assert.deepEqual(ice.actions[0], { label: ice.actions[0].label, target: 'Guide', args: { id: 'post-1' } });
  assert.match(ask('How many electrons does Cl⁻ have?').text, /Ions.*\*\*18\*\*/);
  assert.equal(ask('How many valence electrons does phosphorus have?').source, 'Engine');
  assert.match(ask('Solve 5x = 35').text, /x = 7/);
  // Nor another formula, nor something about one thing for a question about the whole.
  assert.match(ask('molar mass of H2O and CO2').text, /18\.01 g[\s\S]*44\.01 g/);
  for (const q of ['what is an acid and a base', 'define molar mass', 'how many electrons does Fe3+ have']) assert.equal(guides.match(q), null, q);
  assert.equal(guides.match('what group is calcium in').id, 5);
});

test('a guide does not answer for what the chat is on', async () => {
  const { retrieval, stringsFor } = await stack();
  const guides = new GuideAnswers([
    { kind: 'ask', q: 'What is density?', a: 'Mass per volume.', id: 1, title: 'Water' },
    { kind: 'ask', q: 'Which group is calcium in, and what else is in it?', a: 'Group 2.', id: 2, title: 'Groups' },
  ]);
  const chat = new ChatOrchestrator(retrieval, stringsFor, null, { guides: () => guides });
  assert.equal(chat.ask('What is density?').text, 'Mass per volume.');
  chat.ask('Tell me about gold');
  assert.match(chat.ask('What is its density?').text, /Gold's Density is 19\.3/);
  assert.match(chat.ask('I have a gold ring. What is its density? And how much does it melt at?').text, /Gold's Density is 19\.3[\s\S]*Melting Point is 1337\.33/);
  assert.equal(guides.match('which group is calcium in and what else is in it').id, 2);
});

test('a bare quiz request is a run over the whole table, in every language', async () => {
  const { retrieval, stringsFor } = await stack();
  for (const q of ['quiz me', 'quiz', 'give me a quiz question', 'quiz mich']) {
    const chat = new ChatOrchestrator(retrieval, stringsFor);
    const r = chat.ask(q);
    assert.ok(r.quiz?.question, q);
    assert.equal(r.quiz.total, 5, q);
    assert.equal(chat.quizRun.scope, null, q);
    assert.equal(chat.state.pendingQuizAnswer, null, q);
    const first = chat.quizRun;
    assert.ok(chat.ask('quiz me again').quiz?.question, q);
    assert.notEqual(chat.quizRun, first, 'asking again starts a new run');
  }
  for (const language of LANGUAGES) {
    const chips = stringsFor(language).array('ai_suggest_general').filter((c) => ElementQuiz.asks(TextMatching.normalizeForLookup(c)));
    assert.equal(chips.length, 1, language + ': ' + chips);
    const chat = new ChatOrchestrator(retrieval, stringsFor, null, { language });
    assert.ok(chat.ask(chips[0]).quiz?.question, language + ': ' + chips);
    assert.equal(chat.quizRun.scope, null, language);
  }
});

test('a quiz run and the study coach: cards, XP, what was missed', async () => {
  const { retrieval, stringsFor } = await stack();
  const recorded = [];
  let xp = 0;
  const chat = new ChatOrchestrator(retrieval, stringsFor, null, {
    onXp: (n) => { xp += n; }, withXpBonus: (n) => n * 2,
    study: { due: () => [], record: (skill, element, right) => recorded.push([skill, element, right]) },
  });
  let r = chat.ask('quiz me with 3 questions');
  assert.equal(r.quiz.total, 3);
  for (let i = 0; i < 3; i++) {
    assert.equal(r.quiz.options.length > 1, true);
    r = chat.ask(chat.quizRun.questions[chat.quizRun.index].correctAnswer);
  }
  assert.equal(r.quiz.question, null);
  assert.equal(r.quiz.correct, 3);
  assert.equal(chat.quizRun, null);
  assert.ok(xp > 0 && xp === r.quiz.xp, 'XP ' + xp + ' is what the card says');
  assert.ok(recorded.length > 0 && recorded.every((x) => x[2] === true));
  assert.equal(chat.ask('tell me about gold').tile.symbol, 'Au');
});
