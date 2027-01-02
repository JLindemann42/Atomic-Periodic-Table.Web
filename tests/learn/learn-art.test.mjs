// The illustration a guide's header cuts out of the guide's cover.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { USUAL, panelOf } from '../../src/static/learn-art.js';

const W = 800, H = 600;
/** A tinted cover with filled rectangles [x0, y0, x1, y1, value] on it. */
function cover(...rects) {
  const data = new Uint8ClampedArray(W * H * 4).fill(210);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  for (const [x0, y0, x1, y1, v] of rects) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 3);
  }
  return data;
}

test('the panel is found where it is, with a drawing on it and white elsewhere on the cover', () => {
  const chip = [60, 500, 200, 540, 255];
  assert.deepEqual(panelOf(cover([330, 171, 767, 429, 255], [400, 200, 700, 400, 90], chip), W, H), { x: 330 / W, y: 171 / H, w: 437 / W, h: 258 / H });
});

test('a cover without a panel where one belongs is cut at the usual place', () => {
  assert.equal(panelOf(cover(), W, H), USUAL);
  assert.equal(panelOf(cover([0, 0, W, H, 255]), W, H), USUAL);
  assert.equal(panelOf(cover([20, 186, 380, 400, 255]), W, H), USUAL);
});
