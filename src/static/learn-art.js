// The illustration on a guide's cover. The homepage makes every cover to one pattern: the title at the left, the
// illustration on a white panel at the right. A guide's own header has the title as text, so it shows the panel alone.
// The panels differ a little in place and size, so each is found by its white rather than cut at a fixed place.

/** Where the panel is on most covers, as shares of the cover: the cut the homepage's own guide pages make. */
export const USUAL = { x: 0.5, y: 0.3214, w: 0.4505, h: 0.3456 };

/**
 * The white panel in a cover's pixels (RGBA), as shares of its width and height; USUAL when there is none where a
 * cover has it. The apps look for it in the same way (CoverPanel.cs).
 */
export function panelOf(data, width, height) {
  let left = width, right = 0, top = -1, bottom = 0;
  for (let y = 0; y < height; y++) {
    // The longest run of white in the row: across the panel, or as much of it as the drawing leaves.
    let run = 0, best = 0, end = 0;
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
      run = data[i] >= 253 && data[i + 1] >= 253 && data[i + 2] >= 253 && data[i + 3] >= 250 ? run + 1 : 0;
      if (run > best) { best = run; end = x + 1; }
    }
    if (best <= width / 4) continue;
    left = Math.min(left, end - best);
    right = Math.max(right, end);
    if (top < 0) top = y;
    bottom = y + 1;
  }
  const box = { x: left / width, y: top / height, w: (right - left) / width, h: (bottom - top) / height };
  const found = top >= 0 && box.x > 0.35 && box.x < 0.6 && box.w > 0.35 && box.w < 0.62 && box.h > 0.25 && box.h < 0.5;
  return found ? box : USUAL;
}
