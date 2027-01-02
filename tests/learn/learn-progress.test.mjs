// Which subject the Learn page's All shows, and which level of each its Guides does. The same cases as Android's LearnContentTest and Windows' LearnTest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAND_SIZE, bandOrder, currentLevel, currentSubject, journey, learnDiffers, mergeLearn, resumeAt } from '../../src/static/learn-progress.js';

const SUBJECTS = ['introduction', 'chemistry', 'physics', 'mathematics', 'biology', 'water'];
const guides = [['i', 'introduction'], ['c1', 'chemistry'], ['c2', 'chemistry'], ['p', 'physics'], ['b', 'biology']].map(([id, subject]) => ({ id, subject }));
const current = (all) => currentSubject(guides, SUBJECTS, all);
const reading = (opened) => ({ section: 1, finished: false, opened });
const read = (opened) => ({ section: 0, finished: true, opened });

test('the subject is that of the guide being read, or else of the guide read last', () => {
  assert.equal(current({}), 'introduction');
  assert.equal(current({ p: reading(5), c1: read(9) }), 'physics');
  assert.equal(current({ i: read(3), c1: read(9) }), 'chemistry');
  assert.equal(current({ 'why-gold': read(9) }), 'introduction');
});

test('a subject read to the end makes way for the next one that is not', () => {
  assert.equal(current({ i: read(1), c1: read(2), c2: read(3) }), 'physics');
  assert.equal(current({ i: read(1), p: read(3) }), 'biology');
  assert.equal(current({ b: read(3) }), 'introduction');
  assert.equal(current({ i: read(1), c1: read(2), c2: read(3), p: read(4), b: read(5) }), null);
});

test('the band starts at the subject to go on with, and one without a guide comes last', () => {
  const order = (current, list = guides) => bandOrder(list, SUBJECTS, current);
  assert.deepEqual(order('introduction'), ['introduction', 'chemistry', 'physics', 'biology', 'mathematics', 'water']);
  const every = SUBJECTS.map((subject) => ({ id: subject, subject }));
  assert.deepEqual(order('physics', every), ['physics', 'mathematics', 'biology', 'water', 'introduction', 'chemistry']);
  assert.deepEqual(order('water', every).slice(0, BAND_SIZE), ['water', 'introduction', 'chemistry', 'physics', 'mathematics']);
  // Every guide read.
  assert.deepEqual(order(null, every), SUBJECTS);
});

test('Guides shows the easiest level with something left to read, what is not read first', () => {
  const levels = [{ level: 'beginner', guides: ['b1', 'b2'] }, { level: 'advanced', guides: ['a1', 'a2'] }];
  const at = (...read_) => { const l = currentLevel(levels, (g) => read_.includes(g)); return [l.level, ...l.guides]; };
  assert.deepEqual(at(), ['beginner', 'b1', 'b2']);
  assert.deepEqual(at('b1'), ['beginner', 'b2', 'b1']);
  assert.deepEqual(at('b1', 'b2'), ['advanced', 'a1', 'a2']);
  assert.deepEqual(at('b1', 'b2', 'a1', 'a2'), ['beginner', 'b1', 'b2']);
  assert.equal(currentLevel([], () => false), null);
});

test('the headline follows the share of guides finished', () => {
  const cases = [[0, 53, 'new'], [1, 53, 'started'], [13, 53, 'started'], [14, 53, 'quarter'], [26, 53, 'quarter'], [27, 53, 'half'], [39, 53, 'half'], [40, 53, 'most'], [52, 53, 'most'], [53, 53, 'all'], [0, 0, 'new'], [1, 1, 'all']];
  for (const [finished, total, stage] of cases) assert.equal(journey(finished, total), stage, `${finished} of ${total}`);
});

test('a guide opens where it was left, and at the top when it is new or finished', () => {
  assert.equal(resumeAt(undefined, 5), 0);
  assert.equal(resumeAt({ section: 3, finished: false, opened: 1 }, 5), 3);
  assert.equal(resumeAt({ section: 9, finished: false, opened: 1 }, 5), 4); // the guide has become shorter
  assert.equal(resumeAt({ section: 3, finished: true, opened: 1 }, 5), 0);
});

test('the place from the device that moved last wins, and finished anywhere is finished', () => {
  const phone = { a: { section: 4, finished: false, opened: 200 }, b: { section: 0, finished: true, opened: 50 } };
  const web = { a: { section: 1, finished: false, opened: 100 }, b: { section: 2, finished: false, opened: 90 }, c: { section: 1, finished: false, opened: 5 } };
  const merged = mergeLearn(web, phone);
  assert.deepEqual(merged, { a: phone.a, b: { section: 2, finished: true, opened: 90 }, c: web.c });
  assert.deepEqual(mergeLearn(phone, web), merged);
  assert.equal(learnDiffers(merged, phone), true);
  assert.equal(learnDiffers(merged, mergeLearn(merged, phone)), false);
});

test('an entry that is not one is left out', () => {
  assert.deepEqual(mergeLearn({}, { a: { section: -1, finished: false, opened: 1 }, b: { section: 1, finished: 'no', opened: 1 }, c: null }), {});
});
