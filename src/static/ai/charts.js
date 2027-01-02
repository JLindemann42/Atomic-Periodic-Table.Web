// Ask Atomic, the cards' charts: the port of the Windows app's Controls/ChatCardView.cs and Controls/Charts/*, drawn
// as SVG. Colours come from the page's theme (classes in styles.css, .ai-chart), so light and dark both work.
import { FIELD_BY_ID, UnitConverter, recValue } from './data.js';
import {
  ChatCardCodec, ElectronShells, CrystalSystemResolver, NfpaLabeller, PoissonBandReducer, IonizationSeriesReducer, IsotopeSeriesReducer,
  AbundanceReducer, TrendSeriesReducer, HeatMapReducer, DecadeLabels, emissionSpectrumUrl,
} from './cards.js';
import lattices from './lattices.js';

const NS = 'http://www.w3.org/2000/svg';
const fmt = (v) => UnitConverter.formatValue(v);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** A tiny SVG builder: el('circle', { cx, cy, r, class }) strings, joined into one <svg>. */
const el = (tag, attrs, body = '') => `<${tag} ${Object.entries(attrs).filter(([, v]) => v != null).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}>${body}</${tag}>`;
const tip = (text) => `<title>${esc(text)}</title>`;
const svg = (w, h, body, label) => `<svg xmlns="${NS}" class="ai-chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
const text = (x, y, s, o = {}) => el('text', { x, y, class: o.cls ?? 'c-text', 'font-size': o.size ?? 10, 'text-anchor': o.anchor ?? 'start', 'dominant-baseline': o.baseline ?? 'middle', 'font-weight': o.weight }, esc(s));
/** About how wide a text is drawn, to leave room for it; Chinese and Hindi letters are wider. */
const textWidth = (s, size) => [...String(s)].reduce((w, c) => w + (c > '\u2e80' ? 1 : c > '\u0600' ? 0.7 : 0.56), 0) * size;
const line = (x1, y1, x2, y2, cls = 'c-outline', o = {}) => el('line', { x1, y1, x2, y2, class: cls, 'stroke-width': o.w ?? 1, 'stroke-dasharray': o.dash, opacity: o.opacity });
const DECAY_CLASS = { Stable: 'c-tertiary', Alpha: 'c-error', BetaMinus: 'c-primary', BetaPlusEc: 'c-secondary', Isomeric: 'c-outline-fill', Fission: 'c-fission', NucleonEmission: 'c-outline-fill', Other: 'c-outline-fill' };

function electronShell(authored, symbol) {
  const shells = ElectronShells.parse(authored);
  if (!shells.length) return null;
  const W = 320, H = 180, cx = W / 2, cy = H / 2, small = Math.min(W, H);
  const nucleus = small * 0.08, outer = (small / 2) * 0.85, step = (outer - nucleus) / shells.length, dot = small * 0.015;
  let b = el('circle', { cx, cy, r: nucleus, class: 'c-primary' }) + text(cx, cy + 0.5, symbol, { cls: 'c-on-primary', size: nucleus * 0.9, anchor: 'middle', weight: 700 });
  shells.forEach((n, i) => {
    const r = nucleus + (i + 1) * step;
    b += el('circle', { cx, cy, r, class: 'c-ring', 'stroke-width': 1.5, fill: 'none' });
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
      b += el('circle', { cx: cx + r * Math.cos(a), cy: cy + r * Math.sin(a), r: dot, class: 'c-primary' });
    }
  });
  return svg(W, H, b, shells.join(', '));
}

function rotate(x, y, z, yaw, pitch) {
  const x1 = x * Math.cos(yaw) - z * Math.sin(yaw);
  const z1 = x * Math.sin(yaw) + z * Math.cos(yaw);
  return [x1, y * Math.cos(pitch) - z1 * Math.sin(pitch)];
}
function crystal(system) {
  const lattice = lattices[system];
  if (!lattice) return null;
  const W = 300, H = 170, pad = 10;
  const pts = lattice.vertices.map(([x, y, z]) => rotate(x, y, z, 0.62, 0.42));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const spanX = Math.max(Math.max(...xs) - minX, 1e-6), spanY = Math.max(Math.max(...ys) - minY, 1e-6);
  const s = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
  const ox = (W - spanX * s) / 2 - minX * s, oy = (H - spanY * s) / 2 - minY * s;
  const P = (i) => [pts[i][0] * s + ox, pts[i][1] * s + oy];
  let b = '';
  for (const [a, c] of lattice.edges) if (a < pts.length && c < pts.length) b += line(...P(a), ...P(c), 'c-outline', { w: 1.2, opacity: 0.8 });
  pts.forEach((_, i) => (b += el('circle', { cx: P(i)[0], cy: P(i)[1], r: 3.5, class: 'c-primary' })));
  return svg(W, H, b, system) + `<p class="ai-chart-caption">${esc(system)}</p>`;
}

function nfpa(labels) {
  const W = 200, H = 150, side = Math.min(W, H) / Math.sqrt(2) / 2;
  const cx = W / 2, cy = H / 2;
  // The diamond as four rotated squares around the centre: top fire, left health, right instability, bottom special.
  const quad = (dx, dy, cls, value, desc) => {
    const x = cx + dx * side * Math.SQRT1_2, y = cy + dy * side * Math.SQRT1_2;
    return el('g', {}, tip(desc) + el('rect', { x: x - side / 2, y: y - side / 2, width: side, height: side, class: cls, stroke: '#3c3c3c', 'stroke-width': 1, transform: `rotate(45 ${x} ${y})` }) + text(x, y + 1, value, { cls: 'c-nfpa-text', size: side * 0.42, anchor: 'middle', weight: 700 }));
  };
  const b = quad(0, -1, 'c-nfpa-fire', labels.fire, labels.fireText) + quad(-1, 0, 'c-nfpa-health', labels.health, labels.healthText) + quad(1, 0, 'c-nfpa-instability', labels.reactivity, labels.reactivityText) + quad(0, 1, 'c-nfpa-special', labels.special, labels.specialText);
  return svg(W, H, b, `${labels.healthText}; ${labels.fireText}; ${labels.reactivityText}`);
}

function poissonBand(band) {
  const rowH = 18, gap = 4, labelW = 92, axisH = 16, W = 340;
  const H = axisH + (band.references.length + 1) * (rowH + gap) + gap;
  const plotW = W - labelW - 8, span = band.axisMax - band.axisMin;
  if (plotW <= 0 || span <= 0) return null;
  const X = (v) => labelW + ((v - band.axisMin) / span) * plotW;
  let y = 0, b = '';
  const row = (label, x1, x2, cls, bold) => {
    b += text(0, y + rowH / 2, label, { size: 11, weight: bold ? 600 : null });
    b += el('rect', { x: x1, y: y + 3, width: Math.max(x2 - x1, 3), height: rowH - 6, rx: 3, class: cls }, tip(label));
    y += rowH + gap;
  };
  row(band.elementDisplay, X(band.elementLow), X(band.elementHigh), 'c-primary', true);
  for (const r of band.references) row(r.label, X(r.low), X(r.high), 'c-outline-fill', false);
  b += line(labelW, y, labelW + plotW, y);
  for (let v = Math.ceil(band.axisMin * 10) / 10; v <= band.axisMax + 1e-9; v += 0.1) {
    b += line(X(v), y, X(v), y + 3) + text(X(v), y + 10, v.toFixed(1), { size: 9, anchor: 'middle' });
  }
  if (0.5 > band.axisMin && 0.5 <= band.axisMax) b += line(X(0.5), 0, X(0.5), y, 'c-error-stroke', { dash: '3 3' });
  return svg(W, H, b, band.elementDisplay);
}

function ionization(series) {
  const W = 340, H = 170, ml = 40, mr = 8, mt = 8, mb = 20, pw = W - ml - mr, ph = H - mt - mb;
  const log = series.suggestedScale === 'Log10';
  const V = (ev) => (log ? Math.log10(Math.max(ev, 1e-6)) : ev);
  const values = series.steps.map((s) => V(s.electronVolts));
  const min = log ? Math.floor(Math.min(...values)) : 0;
  let max = Math.ceil(Math.max(...values));
  if (max - min < 1e-9) max = min + 1;
  const X = (i) => (series.steps.length === 1 ? ml + pw / 2 : ml + (i / (series.steps.length - 1)) * pw);
  const Y = (v) => mt + (1 - (v - min) / (max - min)) * ph;
  const label = (ev) => (ev >= 1000 ? `${(Math.round(ev / 100) / 10).toString()}k` : ev >= 10 ? String(Math.round(ev)) : String(Math.round(ev * 10) / 10));
  let b = line(ml, mt + ph, ml + pw, mt + ph) + line(ml, mt, ml, mt + ph);
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4, y = mt + (1 - i / 4) * ph;
    if (i > 0) b += line(ml, y, ml + pw, y, 'c-outline', { w: 0.5, opacity: 0.35 });
    b += text(ml - 4, y, label(log ? Math.pow(10, v) : v), { size: 9, anchor: 'end' });
  }
  for (const order of series.shellClosureAfter) {
    const i = series.steps.findIndex((s) => s.order === order);
    if (i < 0) continue;
    const at = i + 1 < series.steps.length ? (X(i) + X(i + 1)) / 2 : X(i);
    b += line(at, mt, at, mt + ph, 'c-error-stroke', { dash: '3 3', opacity: 0.7 });
  }
  b += el('polyline', { points: values.map((v, i) => `${X(i)},${Y(v)}`).join(' '), class: 'c-line', fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round' });
  series.steps.forEach((s, i) => (b += el('circle', { cx: X(i), cy: Y(values[i]), r: 3, class: 'c-primary' }, tip(`${s.order}: ${s.display}`))));
  return svg(W, H, b, series.steps.map((s) => s.display).join(', '));
}

function isotopeDecay(series) {
  const W = 340, H = 190, mr = 8, mt = 6, mb = 20, band = 16, bandGap = 6;
  const hasStable = series.points.some((p) => p.stable);
  const top = mt + (hasStable ? band + bandGap : 0), ph = H - top - mb;
  const masses = series.points.map((p) => p.massNumber);
  let minM = Math.min(...masses), maxM = Math.max(...masses);
  if (maxM - minM < 1) maxM = minM + 1;
  const minL = Math.floor(series.minLogSeconds);
  let maxL = Math.ceil(series.maxLogSeconds);
  if (maxL - minL < 1) maxL = minL + 1;
  const decades = Math.max(1, Math.round((maxL - minL) / 5));
  const ticks = [];
  for (let l = minL; l <= maxL + 1e-9; l += decades) ticks.push([l, DecadeLabels.timeLabel(l)]);
  const ml = Math.max(44, ...ticks.map((t) => textWidth(t[1], 9) + 8)), pw = W - ml - mr;
  const X = (m) => ml + ((m - minM) / (maxM - minM)) * pw;
  const Y = (l) => top + (1 - (l - minL) / (maxL - minL)) * ph;
  let b = '';
  for (const [l, label] of ticks) b += line(ml, Y(l), ml + pw, Y(l), 'c-outline', { w: 0.5, opacity: 0.35 }) + text(ml - 4, Y(l), label, { size: 9, anchor: 'end' });
  const axisY = top + ph;
  b += line(ml, axisY, W - mr, axisY);
  for (const m of [minM, maxM]) b += text(Math.min(X(m), W - 10), axisY + 10, String(Math.round(m)), { size: 9, anchor: 'middle' });
  if (hasStable) {
    b += el('rect', { x: ml, y: mt, width: pw, height: band, rx: 3, class: 'c-tertiary', opacity: 0.12 }) + text(ml - 4, mt + band / 2, '∞', { anchor: 'end' });
    for (const p of series.points.filter((x) => x.stable)) b += el('circle', { cx: X(p.massNumber), cy: mt + band / 2, r: 3.5, class: 'c-tertiary' }, tip(`${p.name} — ${p.halfLifeDisplay}`));
  }
  for (const p of series.points) {
    if (p.stable || p.logSeconds == null) continue;
    b += el('circle', { cx: X(p.massNumber), cy: Y(p.logSeconds), r: 3.5, class: DECAY_CLASS[p.decayGroup] ?? 'c-outline-fill' }, tip(`${p.name} — ${p.halfLifeDisplay}`));
  }
  return svg(W, H, b, series.points.map((p) => p.name).join(', '));
}

function abundance(profile) {
  const barH = 14, barGap = 4, groupGap = 10, headH = 15, W = 340, gutter = 62;
  const longest = Math.max(...profile.bars.map((x) => textWidth(x.label.slice(0, 28), 10)));
  const labelW = Math.min(Math.max(longest, 70), 170), left = labelW + 6, pw = W - left - gutter;
  const span = profile.maxLog - profile.floorLog;
  if (pw <= 0 || span <= 0) return null;
  let y = 0, b = '';
  for (const g of profile.groups) {
    b += text(0, y + 6, g.unitLabel, { size: 9, cls: 'c-text-soft' });
    y += headH;
    b += line(left, y - 2, left, y + g.bars.length * (barH + barGap));
    for (const bar of g.bars) {
      const label = bar.label.length > 28 ? bar.label.slice(0, 27) + '…' : bar.label;
      b += el('text', { x: 0, y: y + barH / 2, class: 'c-text', 'font-size': 10, 'dominant-baseline': 'middle' }, esc(label) + tip(bar.label));
      const w = bar.trace || bar.logMgPerKg == null ? 14 : Math.max(((bar.logMgPerKg - profile.floorLog) / span) * pw, 2);
      b += bar.trace || bar.logMgPerKg == null
        ? el('rect', { x: left, y, width: 14, height: barH, rx: 2, class: 'c-outline', fill: 'none', 'stroke-dasharray': '2 2' }, tip(`${bar.label} — ${bar.display}`))
        : el('rect', { x: left, y, width: w, height: barH, rx: 2, class: 'c-primary' }, tip(`${bar.label} — ${bar.display}`));
      b += text(left + w + 4, y + barH / 2, bar.display, { size: 9, weight: 600, cls: 'c-text-soft' });
      y += barH + barGap;
    }
    y += groupGap;
  }
  return svg(W, y + 4, b, profile.bars.map((x) => `${x.label} ${x.display}`).join(', '));
}

function trend(series) {
  const W = 340, H = 170, ms = 14, mt = 20, mb = 20, pw = W - 2 * ms, ph = H - mt - mb;
  const log = series.suggestedScale === 'Log10';
  const values = series.points.map((p) => (log ? Math.log10(Math.max(p.value, 1e-30)) : p.value));
  const min = Math.min(...values), max = Math.max(...values), span = max - min > 0 ? max - min : 1;
  const X = (i) => (series.points.length === 1 ? ms + pw / 2 : ms + (i / (series.points.length - 1)) * pw);
  const Y = (v) => mt + (1 - (v - min) / span) * ph;
  let b = line(ms, mt + ph, ms + pw, mt + ph);
  b += el('polyline', { points: values.map((v, i) => `${X(i)},${Y(v)}`).join(' '), class: 'c-line', fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round' });
  const stride = series.points.length > 12 ? 2 : 1;
  series.points.forEach((p, i) => {
    b += el('circle', { cx: X(i), cy: Y(values[i]), r: 3, class: 'c-primary' }, tip(`${p.symbol}: ${fmt(p.value)}`));
    if (i % stride === 0 || i === series.points.length - 1) b += text(X(i), mt + ph + 10, p.symbol, { size: 9, anchor: 'middle' });
  });
  for (const i of new Set([0, series.points.length - 1, values.indexOf(max), values.indexOf(min)])) b += text(X(i), Y(values[i]) - 9, fmt(series.points[i].value), { size: 9, anchor: 'middle' });
  return svg(W, H, b, series.points.map((p) => `${p.symbol} ${fmt(p.value)}`).join(', '));
}

function heatMap(map, base) {
  const cols = 18, rows = 9, gap = 0.5, legend = 18, W = 360;
  const cell = W / cols, H = cell * (rows + gap) + legend, inset = cell * 0.08;
  const top = (r) => (r - 1 + (r > 7 ? gap : 0)) * cell;
  let b = '';
  for (const c of map.cells) {
    const attrs = { x: (c.column - 1) * cell + inset, y: top(c.row) + inset, width: cell - 2 * inset, height: cell - 2 * inset, rx: 1.5 };
    const label = c.value != null ? `${c.symbol}: ${fmt(c.value)}` : c.symbol;
    const rect = c.fraction != null ? el('rect', { ...attrs, class: 'c-primary', opacity: (0.16 + 0.84 * c.fraction).toFixed(3) }) : el('rect', { ...attrs, class: 'c-outline', fill: 'none', 'stroke-width': 0.75 });
    b += el('a', { href: `${base}elements/${c.key}/` }, tip(label) + rect);
  }
  const ly = H - legend + 4, sw = Math.min(cell * 0.9, 12);
  b += el('rect', { x: 0, y: ly, width: sw, height: sw, class: 'c-primary', opacity: 0.16 }) + text(sw + 4, ly + sw / 2, fmt(map.min), { size: 9 });
  b += text(W, ly + sw / 2, fmt(map.max), { size: 9, anchor: 'end' });
  const maxW = fmt(map.max).length * 5.4;
  b += el('rect', { x: W - maxW - sw - 4, y: ly, width: sw, height: sw, class: 'c-primary' });
  return svg(W, H, b, `${fmt(map.min)} – ${fmt(map.max)}`);
}

const CARD_LABEL = { ElectronShell: 'electron_shell_colon', CrystalStructure: 'crystal_structure', EmissionSpectrum: 'emission_title', PoissonBand: 'poissons_ratio', NfpaDiamond: 'hazard_diamond', IonizationSeries: 'table_ionization', IsotopeDecay: 'isotopes_title', Abundance: 'abundance_title' };
const summary = (card, strings) => `<div class="ai-card-summary"><strong>${esc(card.title)}</strong><span>${esc(strings.get(CARD_LABEL[card.kind] ?? 'ask_atomic').replace(/[:：\s]+$/, ''))}</span></div>`;

/** The card's HTML: its chart, or a named strip when the chart cannot be built (ChatCardView.Build). */
/** `named`: under its element's name, where it stands among others. A trend and a map always say what they show. */
export function renderCard(card, store, strings, base = '/', named = false) {
  if (typeof card === 'string') card = ChatCardCodec.decode(card);
  if (!card) return '';
  const element = store.element(card.elementKey);
  if (!element) return summary(card, strings);
  let body = null;
  switch (card.kind) {
    case 'ElectronShell': {
      const v = recValue(element, 'electron_shells');
      body = electronShell(v.kind === 'text' ? v.raw : null, element.symbol);
      break;
    }
    case 'CrystalStructure': {
      const v = recValue(element, 'crystal_structure');
      const system = CrystalSystemResolver.resolve(v.kind === 'enum' ? v.localized : v.kind === 'text' ? v.raw : null);
      body = system ? crystal(system) : null;
      break;
    }
    case 'NfpaDiamond':
      body = element.nfpa ? nfpa(NfpaLabeller.labels(element.nfpa, strings)) : null;
      break;
    case 'PoissonBand': {
      const band = PoissonBandReducer.of(element, store);
      body = band ? poissonBand(band) : null;
      break;
    }
    case 'IonizationSeries': {
      const s = IonizationSeriesReducer.of(element);
      body = s ? ionization(s) : null;
      break;
    }
    case 'IsotopeDecay': {
      const s = IsotopeSeriesReducer.of(element);
      body = s ? isotopeDecay(s) : null;
      break;
    }
    case 'Abundance': {
      const p = AbundanceReducer.of(element, strings);
      body = p ? abundance(p) : null;
      break;
    }
    case 'TrendLine': {
      const s = TrendSeriesReducer.ofCard(card, store);
      body = s ? trend(s) : null;
      break;
    }
    case 'HeatMap': {
      const m = HeatMapReducer.ofCard(card, store);
      body = m ? heatMap(m, base) : null;
      break;
    }
    case 'EmissionSpectrum':
      body = `<img class="ai-spectrum" src="${esc(emissionSpectrumUrl(element.symbol))}" alt="${esc(card.title)}" loading="lazy" referrerpolicy="no-referrer" data-ai-fallback="${esc(strings.get('ai_no_data_right_now'))}">`;
      break;
  }
  const title = named || card.kind === 'TrendLine' || card.kind === 'HeatMap' ? `<p class="ai-card-title">${esc(card.title)}</p>` : '';
  return body ? title + body : summary(card, strings);
}
export const fieldLabel = (id) => FIELD_BY_ID.get(id)?.labelKey;
