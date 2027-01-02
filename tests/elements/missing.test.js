import { test } from 'node:test';
import assert from 'node:assert/strict';
import { present } from '../../src/data.mjs';
import { objText } from '../../src/pages/element.mjs';

test('a value the data leaves out is never written as "null"', () => {
  assert.equal(present(null), false);
  assert.equal(present('null'), false);
  assert.equal(objText({ a: 'null', c: 'null' }), undefined); // darmstadtium
  assert.equal(objText({ low_temperature_limit: null, room_temperature: null }), undefined);
  assert.equal(objText(null), null);
});

test('the parts that have a value are kept', () => {
  assert.equal(objText({ a: '3.6 Å', c: null }), 'a: 3.6 Å');
  assert.equal(objText({ low_temperature_limit: '343 K', room_temperature: '315 K' }), 'low temperature limit: 343 K, room temperature: 315 K');
});
