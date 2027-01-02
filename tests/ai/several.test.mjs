// Several things asked for in one message: corpus/several.tsv of the shared data, which the apps pass too, and what the
// cards of such an answer are stored and laid out by.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChatOrchestrator } from '../../src/static/ai/chat.js';
import { ClauseSplitter } from '../../src/static/ai/nlu.js';
import { ChatCardCodec, layOut, cardAt } from '../../src/static/ai/cards.js';
import { stack, shared } from './harness.mjs';

test('several things in one message are all answered, with the cards where they belong', async (t) => {
  const text = await shared('corpus/several.tsv');
  if (text == null) return t.skip('the shared data has no several.tsv yet');
  const { retrieval, stringsFor } = await stack();
  const failures = [];
  let chat = null, last = null, rows = 0;
  for (const line of text.split('\n').map((l) => l.replace(/\r$/, ''))) {
    if (!line.trim() || line.startsWith('#') || line.startsWith('id\t')) continue;
    const [id, session, lang, query, says, cards, tiles] = line.split('\t');
    if (!session || session !== last) chat = new ChatOrchestrator(retrieval, stringsFor, null, { language: lang });
    last = session;
    const r = chat.ask(query.replaceAll('\\n', '\n'));
    const places = layOut(r.text, r.cards).filter((p) => p.cards.length).map((p) => p.cards.map((c) => `${c.kind}:${c.elementKey}`).join(' ')).join(' | ');
    if (places !== cards) failures.push(`${id}: cards ${places}, expected ${cards}`);
    if (r.tiles.map((x) => x.key).join(' ') !== tiles) failures.push(`${id}: tiles ${r.tiles.map((x) => x.key)}, expected ${tiles}`);
    let from = 0;
    for (const said of says.split(' | ')) {
      const at = r.text.indexOf(said, from);
      if (at < 0) failures.push(`${id}: "${said}" is missing from: ${r.text.slice(0, 400)}`);
      else from = at + said.length;
    }
    rows++;
  }
  assert.deepEqual(failures, []);
  assert.ok(rows > 60);
});

test('a card stands after the section it belongs to, before the sources', async () => {
  const { retrieval, stringsFor } = await stack();
  const r = new ChatOrchestrator(retrieval, stringsFor, null).ask('show the electron shell and crystal structure of iron and copper');
  const pieces = layOut(r.text, r.cards);
  assert.equal(pieces.length, 3);
  assert.match(pieces[0].text, /### Electron Shell\n[^#]*Copper\*\* — K2[^\n]*$/);
  assert.match(pieces[1].text, /^### Crystal Structure\n[^#]*$/);
  assert.match(pieces[2].text, /^### Sources/);
  assert.equal(r.card, r.cards[0]);
});

test('cards are stored in one text, which earlier versions read the first card of', () => {
  const shell = cardAt({ kind: 'ElectronShell', elementKey: 'gold', title: 'Gold', args: {} }, 12);
  const trend = { kind: 'TrendLine', elementKey: 'fluorine', title: 'Trend', args: { field: 'density', keys: 'a,b' } };
  const encoded = ChatCardCodec.encodeAll([shell, trend]);
  assert.deepEqual(ChatCardCodec.decodeAll(encoded), [shell, trend]);
  assert.equal(ChatCardCodec.decode(encoded).elementKey, 'gold');
  assert.deepEqual(ChatCardCodec.decodeAll(ChatCardCodec.encode(trend)), [trend], 'what was saved before');
  assert.deepEqual(ChatCardCodec.decodeAll(null), []);
  assert.equal(ChatCardCodec.encodeAll([]), null);
});

test('a text is cut where its cards stand', () => {
  const card = (key, at) => (at == null ? { kind: 'ElectronShell', elementKey: key, title: key, args: {} } : cardAt({ kind: 'ElectronShell', elementKey: key, title: key, args: {} }, at));
  const cut = (text, cards) => layOut(text, cards).map((p) => [p.text, p.cards.map((c) => c.elementKey).join()]);
  assert.deepEqual(cut('one\n\ntwo', []), [['one\n\ntwo', '']]);
  assert.deepEqual(cut('one\n\ntwo', [card('a')]), [['one\n\ntwo', 'a']]);
  assert.deepEqual(cut('one\n\ntwo', [card('b', 3), card('a', 3), card('c')]), [['one', 'b,a'], ['two', 'c']]);
  assert.deepEqual(cut('one', [card('a', 99)]), [['one', 'a']], 'a place past the end is the end');
});

test('questions are told apart, and one question stays one', () => {
  assert.deepEqual(ClauseSplitter.split('What is an ion? Why is gold yellow? And silver?'), ['What is an ion?', 'Why is gold yellow?', 'silver?']);
  assert.deepEqual(ClauseSplitter.split('1. density of gold\n2. what is steel'), ['density of gold', 'what is steel']);
  assert.deepEqual(ClauseSplitter.split('what is an atom, how heavy is gold and show iron\'s isotopes'), ['what is an atom', 'how heavy is gold', 'show iron\'s isotopes']);
  for (const one of ['compare gold and silver', 'tell me about gold and silver', 'gold, which is dense', 'elements that melt between 1000 and 2000 K', 'what is 2.5 kg in pounds', 'density of gold.', 'why is gold yellow?']) {
    assert.equal(ClauseSplitter.split(one), null, one);
  }
});
