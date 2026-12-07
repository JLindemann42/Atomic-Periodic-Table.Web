// Ask Atomic's visual answers (Atomic.Core.Ai.Cards, the apps' ChatCardKind): drawn here as SVG from numbers the
// answer already has. A card is a plain object on the message ({ kind, ... }), so it survives the chat history.
//   heat    the periodic table coloured by one property (HeatMapReducer)
//   bars    values of a few elements side by side (TrendSeriesReducer)
//   shells  electrons per shell as rings (the electron shell card)
//   series  successive ionization energies (IonizationSeriesReducer)
//   nfpa    the NFPA 704 hazard diamond
//   decay   what is left of a sample over its half-lives (the isotope decay card)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);

export function cardSvg(card) {
  switch (card && card.kind) {
    case 'heat': return heat(card);
    case 'bars': return bars(card);
    case 'shells': return shells(card);
    case 'series': return series(card);
    case 'nfpa': return nfpa(card);
    case 'decay': return decay(card);
    default: return '';
  }
}

// cells: [[row, col, symbol, value | null, highlighted]]; rows 1–7 and the f-block in 9–10, as on the table page.
function heat({ cells, low, high, minLabel, maxLabel }) {
  const W = 18, H = 18, G = 1;
  const vals = cells.map((c) => c[3]).filter(Number.isFinite);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  // Log scale when the values span orders of magnitude (density, abundance), linear otherwise.
  const useLog = lo > 0 && hi / lo > 100;
  const t = (v) => (useLog ? (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo) || 1) : (v - lo) / (hi - lo || 1));
  const colour = (v) => (Number.isFinite(v) ? `color-mix(in srgb, var(--ai-hot) ${Math.round(t(v) * 100)}%, var(--ai-cold))` : 'var(--md-surface-container-highest, #ddd)');
  const rects = cells.map(([r, c, sym, v, hl]) => {
    const y = (r > 7 ? r + 0.4 : r) - 1;
    return `<g><title>${esc(sym)}${Number.isFinite(v) ? `: ${n(v)}` : ''}</title><rect x="${(c - 1) * (W + G)}" y="${y * (H + G)}" width="${W}" height="${H}" rx="3" fill="${colour(v)}"${hl ? ' stroke="var(--text)" stroke-width="2"' : ''}/><text x="${(c - 1) * (W + G) + W / 2}" y="${y * (H + G) + 12.5}" text-anchor="middle" font-size="7.5" font-weight="700" fill="${Number.isFinite(v) && t(v) > 0.55 ? '#fff' : 'var(--text)'}">${esc(sym)}</text></g>`;
  });
  const w = 18 * (W + G), h = 10.4 * (H + G) + 16;
  const legend = `<defs><linearGradient id="aiheat"><stop offset="0" stop-color="var(--ai-cold)"/><stop offset="1" stop-color="var(--ai-hot)"/></linearGradient></defs><rect x="0" y="${h - 10}" width="${w}" height="6" rx="3" fill="url(#aiheat)"/><text x="0" y="${h - 13}" font-size="7" fill="var(--text-2)">${esc(minLabel || low)}</text><text x="${w}" y="${h - 13}" font-size="7" text-anchor="end" fill="var(--text-2)">${esc(maxLabel || high)}</text>`;
  return `<svg class="ai-chart" viewBox="0 0 ${w} ${h}" role="img">${rects.join('')}${legend}</svg>`;
}

// items: [[label, value, shown]]
function bars({ items }) {
  const max = Math.max(...items.map((i) => Math.abs(i[1])).filter(Number.isFinite), 1e-9);
  const W = 280, row = 26;
  const rows = items.map(([label, v, shown], i) => {
    const w = Number.isFinite(v) ? Math.max(2, (Math.abs(v) / max) * (W - 120)) : 0;
    return `<text x="0" y="${i * row + 16}" font-size="11" font-weight="700" fill="var(--text)">${esc(label)}</text><rect x="70" y="${i * row + 5}" width="${w}" height="15" rx="7" fill="var(--md-primary)"/><text x="${74 + w}" y="${i * row + 16}" font-size="10" fill="var(--text-2)">${esc(shown)}</text>`;
  });
  return `<svg class="ai-chart" viewBox="0 0 ${W} ${items.length * row + 4}" role="img">${rows.join('')}</svg>`;
}

// counts: electrons per shell, inside out; symbol in the middle.
function shells({ counts, symbol }) {
  const R = 18 + counts.length * 16, C = R + 6;
  let out = `<circle cx="${C}" cy="${C}" r="14" fill="var(--md-primary)"/><text x="${C}" y="${C + 5}" text-anchor="middle" font-size="13" font-weight="800" fill="var(--md-on-primary)">${esc(symbol)}</text>`;
  counts.forEach((k, i) => {
    const r = 26 + i * 16;
    out += `<circle cx="${C}" cy="${C}" r="${r}" fill="none" stroke="var(--text-2)" stroke-opacity=".45"/>`;
    for (let j = 0; j < k; j++) {
      const a = (j / k) * Math.PI * 2 - Math.PI / 2;
      out += `<circle cx="${n(C + r * Math.cos(a))}" cy="${n(C + r * Math.sin(a))}" r="2.6" fill="var(--md-tertiary, var(--md-primary))"/>`;
    }
    out += `<text x="${C + r + 2}" y="${C - 3}" font-size="8" fill="var(--text-2)">${k}</text>`;
  });
  return `<svg class="ai-chart ai-chart-square" viewBox="0 0 ${C * 2} ${C * 2}" role="img">${out}</svg>`;
}

// values: successive ionization energies (eV); log heights, as the apps draw them.
function series({ values }) {
  const v = values.slice(0, 30);
  const lo = Math.log10(Math.min(...v)), hi = Math.log10(Math.max(...v));
  const W = 280, H = 120, bw = W / v.length;
  const rects = v.map((x, i) => {
    const h = 8 + ((Math.log10(x) - lo) / (hi - lo || 1)) * (H - 24);
    return `<g><title>${i + 1}: ${n(x)} eV</title><rect x="${n(i * bw + 1)}" y="${n(H - h - 12)}" width="${n(bw - 2)}" height="${n(h)}" rx="2" fill="var(--md-primary)"/></g>`;
  });
  return `<svg class="ai-chart" viewBox="0 0 ${W} ${H}" role="img">${rects.join('')}<text x="0" y="${H - 1}" font-size="8" fill="var(--text-2)">1</text><text x="${W}" y="${H - 1}" font-size="8" text-anchor="end" fill="var(--text-2)">${v.length}</text></svg>`;
}

// health (blue, left), flammability (red, top), instability (yellow, right), special (white, bottom).
function nfpa({ health, fire, instability, special }) {
  const cell = (x, y, fill, txt, dark) => `<g transform="translate(${x} ${y}) rotate(45)"><rect x="-21" y="-21" width="42" height="42" fill="${fill}" stroke="#000" stroke-width="1.5"/></g><text x="${x}" y="${y + 7}" text-anchor="middle" font-size="${String(txt).length > 2 ? 11 : 20}" font-weight="800" fill="${dark ? '#000' : '#fff'}">${esc(txt)}</text>`;
  return `<svg class="ai-chart ai-chart-square" viewBox="0 0 120 120" role="img">${cell(60, 30, '#e53935', fire ?? '', false)}${cell(30, 60, '#1e63c6', health ?? '', false)}${cell(90, 60, '#fdd835', instability ?? '', true)}${cell(60, 90, '#ffffff', special || '', true)}</svg>`;
}

// halfLives: how many half-lives passed; marks the point reached.
function decay({ halfLives }) {
  const W = 280, H = 120, span = Math.max(4, Math.ceil(halfLives) + 1);
  const pts = [];
  for (let i = 0; i <= 60; i++) { const x = (i / 60) * span; pts.push(`${n((x / span) * W)},${n(H - 14 - 2 ** -x * (H - 24))}`); }
  const mx = (halfLives / span) * W, my = H - 14 - 2 ** -halfLives * (H - 24);
  const ticks = Array.from({ length: span + 1 }, (_, i) => `<text x="${n((i / span) * W)}" y="${H - 2}" font-size="8" text-anchor="middle" fill="var(--text-2)">${i}</text>`).join('');
  return `<svg class="ai-chart" viewBox="-6 0 ${W + 12} ${H}" role="img"><polyline points="${pts.join(' ')}" fill="none" stroke="var(--md-primary)" stroke-width="2.5"/><line x1="${n(mx)}" y1="${n(my)}" x2="${n(mx)}" y2="${H - 14}" stroke="var(--text-2)" stroke-dasharray="3 3"/><circle cx="${n(mx)}" cy="${n(my)}" r="4.5" fill="var(--md-tertiary, var(--md-primary))"/>${ticks}</svg>`;
}
