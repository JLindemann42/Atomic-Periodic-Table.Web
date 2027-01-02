// The XP bonus of the reward levels. The same cases as Android's and Windows' BonusTrackTest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BONUS_LEVELS, bonusTrack, xpBonusPercent, xpForLevel } from '../../src/static/sync.js';
import { withBonus } from '../../src/static/state.js';

test('each reward level reached adds 5 %, for PRO+ only', () => {
  const at = (level, plus) => xpBonusPercent(xpForLevel(level), plus);
  assert.deepEqual([9, 10, 15, 40].map((l) => at(l, true)), [0, 5, 10, 25]);
  for (const level of BONUS_LEVELS) assert.equal(at(level, false), 0);
});

test('the track leads to the next reward level, whatever the plan', () => {
  assert.equal(bonusTrack(0).stops.at(-1), 10);
  assert.equal(bonusTrack(xpForLevel(10)).stops.at(-1), 15);
  assert.equal(bonusTrack(xpForLevel(40)), null);
});

test('half a point rounds up', () => {
  assert.deepEqual([[10, 5], [30, 5], [10, 15], [100, 5], [10, 0], [0, 25]].map(([xp, p]) => withBonus(xp, p)), [11, 32, 12, 105, 10, 0]);
});
