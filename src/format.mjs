import { present } from './data.mjs';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Tagged template that escapes interpolations unless wrapped in raw(). */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    out += render(v) + strings[i + 1];
  });
  return new Raw(out);
}
class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
export const raw = (s) => new Raw(String(s ?? ''));
export const isRaw = (v) => v instanceof Raw;
function render(v) {
  if (v === null || v === undefined || v === false) return '';
  if (Array.isArray(v)) return v.map(render).join('');
  if (v instanceof Raw) return v.s;
  return esc(v);
}

// A trailing unit in parentheses after a number: "7.87 (g/cm^3)". Not "J/(g·K)" or "cubic (bcc)".
const TRAILING_UNIT = /(?<=\d)\s+\(([^()]*[a-zA-Zµ°Ωμ/][^()]*)\)\s*$/;
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻' };

/** "7.87 (g/cm^3)" -> "7.87 g/cm<sup>3</sup>". Returns escaped HTML. */
export function value(v) {
  if (!present(v)) return raw('<span class="na">—</span>');
  let s = esc(String(v).trim());
  s = s.replace(TRAILING_UNIT, (_, unit) => ' ' + unit);
  s = s.replace(/\^([0-9+\-−]+)/g, '<sup>$1</sup>');
  return raw(s);
}

/** Plain text form of a value, for meta descriptions and JSON-LD: "7.87 g/cm³". */
export function text(v) {
  if (!present(v)) return '';
  return String(v)
    .trim()
    .replace(TRAILING_UNIT, ' $1')
    .replace(/\^([0-9+\-−]+)/g, (_, d) => [...d].map((c) => SUP[c] ?? c).join(''));
}

/** Short number for a tile: "55.845 (u)" -> "55.845". */
export function tileValue(v) {
  if (!present(v)) return '—';
  return String(v).replace(/\s+\([^)]*\)\s*$/, '').trim();
}

/**
 * Wikimedia only serves thumbnails at standard widths (20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840);
 * others answer 400. Returns { src, original } with src at the requested standard width.
 */
export function wikimediaImage(url, width = 960) {
  const m = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/(?:thumb\/)?([0-9a-f]\/[0-9a-f]{2})\/([^/]+?)(?:\/\d+px-[^/]+)?$/.exec(url || '');
  if (!m) return { src: url, original: url };
  const [, root, hash, file] = m;
  const ext = /\.(svg|tiff?|pdf)$/i.test(file) ? '.png' : '';
  return { src: `${root}/thumb/${hash}/${file}/${width}px-${file}${ext}`, original: `${root}/${hash}/${file}` };
}

export function truncate(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  return cut.slice(0, cut.lastIndexOf(' ')) + '…';
}
