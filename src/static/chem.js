// Chemistry for the tools: formula parsing, molar mass, equation balancing and unit conversion.
// Ports of the Windows app's CalculatorPage parser, Atomic.Core ChemistryMath / EquationBalancer and UnitCatalog.
// Pure: no DOM.

// ---------- Formulas ----------

const STATE = /\s*\((?:s|l|g|aq)\)\s*$/i;
const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉';
/** Without its state, and with the subscript digits of formatted text (H₂SO₄) as plain ones, as in the apps. */
export const stripState = (s) => String(s).replace(/[₀-₉]/g, (c) => SUBSCRIPTS.indexOf(c)).trim().replace(STATE, '').trim();

/** Count atoms in one formula: brackets, nesting, hydrates (CuSO4·5H2O or CuSO4*5H2O). Null when unreadable. */
function countAtoms(formula) {
  const parts = formula.split(/[·•*]/);
  const total = {};
  for (const [k, part] of parts.entries()) {
    let p = part.trim();
    let mult = 1;
    if (k > 0) {
      const m = /^(\d+)\s*(.*)$/.exec(p);
      if (m) {
        mult = Number(m[1]);
        p = m[2];
      }
    }
    const c = countGroup(p);
    if (!c) return null;
    for (const [s, n] of Object.entries(c)) total[s] = (total[s] || 0) + n * mult;
  }
  return Object.keys(total).length ? total : null;
}

function countGroup(f) {
  if (!f || !/^[A-Z([]/.test(f)) return null;
  const stack = [{}];
  let i = 0;
  const readNum = () => {
    const m = /^\d+/.exec(f.slice(i));
    if (!m) return 1;
    i += m[0].length;
    return Number(m[0]);
  };
  while (i < f.length) {
    const c = f[i];
    if (c === '(' || c === '[') {
      stack.push({});
      i++;
    } else if (c === ')' || c === ']') {
      if (stack.length < 2) return null;
      i++;
      const n = readNum();
      const inner = stack.pop();
      const top = stack[stack.length - 1];
      for (const [s, v] of Object.entries(inner)) top[s] = (top[s] || 0) + v * n;
    } else if (/[A-Z]/.test(c)) {
      let sym = c;
      i++;
      while (i < f.length && /[a-z]/.test(f[i])) sym += f[i++];
      const n = readNum();
      const top = stack[stack.length - 1];
      top[sym] = (top[sym] || 0) + n;
    } else if (/\s/.test(c)) {
      i++;
    } else {
      return null;
    }
  }
  return stack.length === 1 ? stack[0] : null;
}

/** Recover capitalisation of "h2so4" → "H2SO4", preferring two-letter symbols. Only with a digit, as ChemistryMath. */
function recapitalise(formula, isSymbol) {
  if (!/\d/.test(formula)) return null;
  let out = '';
  let i = 0;
  while (i < formula.length) {
    const c = formula[i];
    if (/[\d()[\]·•*\s]/.test(c)) {
      out += c;
      i++;
      continue;
    }
    if (!/[A-Za-z]/.test(c)) return null;
    const two = i + 1 < formula.length && /[A-Za-z]/.test(formula[i + 1]) ? c.toUpperCase() + formula[i + 1].toLowerCase() : null;
    const one = c.toUpperCase();
    if (two && isSymbol(two)) {
      out += two;
      i += 2;
    } else if (isSymbol(one)) {
      out += one;
      i++;
    } else return null;
  }
  return out;
}

/** Element counts of a formula, or null. Only known symbols count. */
export function elementCounts(raw, isSymbol) {
  const formula = stripState(raw);
  const ok = (c) => c && Object.keys(c).every(isSymbol);
  const direct = countAtoms(formula);
  if (ok(direct)) return direct;
  const fixed = recapitalise(formula, isSymbol);
  const again = fixed && countAtoms(fixed);
  return ok(again) ? again : null;
}

/**
 * The Windows calculator's input: compounds joined by "+", each with an optional leading multiplier
 * ("2H2O + CO2"). Returns { total, parts: [{symbol, count, weight, name, mass, percent}] } sorted by mass share,
 * or null when something could not be read.
 */
export function molarMass(input, elements) {
  const text = String(input || '').trim();
  if (!text) return { total: 0, parts: [] };
  const isSymbol = (s) => s in elements;
  const counts = {};
  for (const piece of text.split('+')) {
    const t = piece.trim();
    if (!t) continue;
    const m = /^(\d+)?(.*)$/.exec(t);
    const mult = m[1] ? Number(m[1]) : 1;
    const c = elementCounts(m[2].trim(), isSymbol);
    if (!c) return null;
    for (const [s, n] of Object.entries(c)) counts[s] = (counts[s] || 0) + n * mult;
  }
  let total = 0;
  for (const [s, n] of Object.entries(counts)) {
    // More atoms than the apps' integers hold is unreadable there too.
    if (n > 2147483647) return null;
    total += n * elements[s].mass;
  }
  if (!(total > 0)) return null;
  const parts = Object.entries(counts)
    .map(([symbol, count]) => {
      const { mass: weight, name } = elements[symbol];
      const mass = count * weight;
      return { symbol, count, weight, name, mass, percent: total > 0 ? (mass / total) * 100 : 0 };
    })
    .sort((a, b) => b.mass - a.mass);
  return { total, parts };
}

/** Plain text to HTML with subscript digits after letters/brackets: "H2SO4" → H<sub>2</sub>SO<sub>4</sub>. */
export function formulaHtml(text) {
  const esc = String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  return esc.replace(/([A-Za-z)\]])(\d+)/g, '$1<sub>$2</sub>');
}

/** "%.5g"-style number as the Windows "0.#####" format. */
export const fmt5 = (v) => (Number.isFinite(v) ? String(Math.round(v * 1e5) / 1e5) : '—');

// ---------- Equation balancing (EquationBalancer.cs) ----------

export const MAX_SPECIES = 12;
export const MAX_COEFFICIENT = 1000;
const ARROW = /(?:<->|-{1,2}>|=>|→|⇌|⇄|⟶|(?<![<>=!])=(?![=>]))/;
const PLUS = /\s\+\s|\s\+|\+\s/;
const LEADING = /^(\d+)\s*(?=[A-Za-z(])/;

const babs = (a) => (a < 0n ? -a : a);
const bgcd = (a, b) => {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};
function frac(n, d = 1n) {
  if (d === 0n) throw new Error('division by zero');
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = bgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const fsub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
const fmul = (a, b) => frac(a.n * b.n, a.d * b.d);
const fdiv = (a, b) => frac(a.n * b.d, a.d * b.n);

function side(raw, isSymbol) {
  const species = [];
  for (const token of raw.split(PLUS)) {
    const cleaned = stripState(token).replace(LEADING, '').trim();
    if (!cleaned) continue;
    const counts = elementCounts(cleaned, isSymbol);
    if (!counts) return null;
    species.push({ formula: cleaned, counts });
  }
  return species;
}

/**
 * Balance "Fe + O2 -> Fe2O3". Returns { ok: true, reactants: [{coef, formula}], products, tally: [{symbol, left, right}] }
 * or { ok: false, reason: 'no-arrow' | 'parse' | 'one-sided' | 'no-solution' | 'underdetermined' | 'too-large', detail }.
 */
export function balance(raw, isSymbol) {
  const arrow = ARROW.exec(raw);
  // What half a typed equation looks like, so not an error: the apps show the prompt too.
  if (!arrow) return { ok: false, reason: 'no-arrow' };
  const reactants = side(raw.slice(0, arrow.index), isSymbol);
  const products = side(raw.slice(arrow.index + arrow[0].length), isSymbol);
  if (!reactants || !products || !reactants.length || !products.length) return { ok: false, reason: 'parse' };
  if (reactants.length + products.length > MAX_SPECIES) return { ok: false, reason: 'too-large' };

  const species = reactants.concat(products);
  const symbols = [...new Set(species.flatMap((s) => Object.keys(s.counts)))];
  for (const s of symbols) {
    const l = reactants.some((x) => s in x.counts);
    const r = products.some((x) => s in x.counts);
    if (!l || !r) return { ok: false, reason: 'one-sided', detail: s };
  }
  const m = symbols.map((s) => species.map((x, c) => frac(BigInt((x.counts[s] || 0) * (c < reactants.length ? 1 : -1)))));
  // Reduced row echelon form over exact fractions.
  const cols = species.length;
  const pivots = [];
  let row = 0;
  for (let col = 0; col < cols && row < m.length; col++) {
    let p = -1;
    for (let r = row; r < m.length; r++) if (m[r][col].n !== 0n) { p = r; break; }
    if (p < 0) continue;
    [m[row], m[p]] = [m[p], m[row]];
    const piv = m[row][col];
    m[row] = m[row].map((v) => fdiv(v, piv));
    for (let r = 0; r < m.length; r++) {
      if (r === row || m[r][col].n === 0n) continue;
      const f = m[r][col];
      m[r] = m[r].map((v, c) => fsub(v, fmul(m[row][c], f)));
    }
    pivots.push([row, col]);
    row++;
  }
  const pivotCols = new Set(pivots.map(([, c]) => c));
  const free = [...Array(cols).keys()].filter((c) => !pivotCols.has(c));
  if (free.length === 0) return { ok: false, reason: 'no-solution' };
  if (free.length > 1) return { ok: false, reason: 'underdetermined' };
  const sol = Array(cols).fill(frac(0n));
  sol[free[0]] = frac(1n);
  for (const [r, c] of pivots) sol[c] = frac(-m[r][free[0]].n, m[r][free[0]].d);
  let lcm = 1n;
  for (const f of sol) lcm = (lcm / bgcd(lcm, f.d)) * f.d;
  let ints = sol.map((f) => f.n * (lcm / f.d));
  const g = ints.reduce((a, b) => bgcd(a, b), 0n);
  if (g === 0n) return { ok: false, reason: 'too-large' };
  ints = ints.map((v) => v / g);
  if (ints.some((v) => v <= 0n)) return { ok: false, reason: 'no-solution' };
  if (ints.some((v) => v > BigInt(MAX_COEFFICIENT))) return { ok: false, reason: 'too-large' };
  const coef = ints.map(Number);
  const tally = symbols.map((s) => {
    let left = 0;
    let right = 0;
    species.forEach((x, i) => {
      const a = (x.counts[s] || 0) * coef[i];
      if (i < reactants.length) left += a;
      else right += a;
    });
    return { symbol: s, left, right };
  });
  if (tally.some((t) => t.left !== t.right)) return { ok: false, reason: 'no-solution' };
  return {
    ok: true,
    reactants: reactants.map((x, i) => ({ coef: coef[i], formula: x.formula })),
    products: products.map((x, i) => ({ coef: coef[reactants.length + i], formula: x.formula })),
    tally,
  };
}

/** "2H2 + O2 → 2H2O" (coefficient 1 omitted). */
export function balancedText(r) {
  const term = (t) => (t.coef === 1 ? '' : t.coef) + t.formula;
  return `${r.reactants.map(term).join(' + ')} → ${r.products.map(term).join(' + ')}`;
}

// ---------- Units (UnitCatalog.cs) ----------

// Unit and category names are identifiers (saved conversions sync with the apps by name); _T marks them for
// translation where they are shown (tools.js, T()).
const _T = (s) => s;
export const UNIT_CATEGORIES = [_T('Length'), _T('Mass'), _T('Volume'), _T('Area'), _T('Velocity'), _T('Energy'), _T('Frequency'), _T('Temperature'), _T('Time'), _T('Force'), _T('Power'), _T('Voltage'), _T('Resistance'), _T('Pressure')];
export const UNITS = {
  Length: [[_T('Meter'), 1], [_T('Kilometer'), 1000], [_T('Centimeter'), 0.01], [_T('Millimeter'), 0.001], [_T('Inch'), 0.0254], [_T('Foot'), 0.3048], [_T('Yard'), 0.9144], [_T('Mile'), 1609.344]],
  Mass: [[_T('Kilogram'), 1], [_T('Gram'), 0.001], [_T('Milligram'), 0.000001], [_T('Pound'), 0.45359237], [_T('Ounce'), 0.0283495231]],
  Volume: [[_T('Liter'), 1], [_T('Milliliter'), 0.001], [_T('Cubic meter'), 1000], [_T('Gallon'), 3.78541], [_T('Pint'), 0.473176]],
  Area: [[_T('Square meter'), 1], [_T('Square kilometer'), 1000000], [_T('Square centimeter'), 0.0001], [_T('Square mile'), 2589988.11], [_T('Acre'), 4046.85642]],
  Velocity: [[_T('Meter/second'), 1], [_T('Kilometer/hour'), 0.277778], [_T('Mile/hour'), 0.44704], [_T('Foot/second'), 0.3048]],
  Energy: [[_T('Joule'), 1], [_T('Kilojoule'), 1000], [_T('Calorie'), 4.184], [_T('Kilocalorie'), 4184], [_T('Watt hour'), 3600]],
  Frequency: [[_T('Hertz'), 1], [_T('Kilohertz'), 1000], [_T('Megahertz'), 1000000], [_T('Gigahertz'), 1000000000]],
  Temperature: [[_T('Celsius'), 0], [_T('Fahrenheit'), 0], [_T('Kelvin'), 0]],
  Time: [[_T('Second'), 1], [_T('Millisecond'), 0.001], [_T('Minute'), 60], [_T('Hour'), 3600], [_T('Day'), 86400]],
  Force: [[_T('Newton'), 1], [_T('Kilonewton'), 1000], [_T('Dyne'), 0.00001], [_T('Pound-force'), 4.4482216], [_T('Kilogram-force'), 9.80665]],
  Power: [[_T('Watt'), 1], [_T('Kilowatt'), 1000], [_T('Megawatt'), 1000000], [_T('Horsepower'), 745.699872]],
  Voltage: [[_T('Volt'), 1], [_T('Millivolt'), 0.001], [_T('Kilovolt'), 1000]],
  Resistance: [[_T('Ohm'), 1], [_T('Milliohm'), 0.001], [_T('Kiloohm'), 1000], [_T('Megaohm'), 1000000]],
  Pressure: [[_T('Pascal'), 1], [_T('Kilopascal'), 1000], [_T('Bar'), 100000], [_T('Atmosphere'), 101325], [_T('PSI'), 6894.757]],
};

function toCelsius(unit, v) {
  return unit === 'Fahrenheit' ? ((v - 32) * 5) / 9 : unit === 'Kelvin' ? v - 273.15 : v;
}
function fromCelsius(unit, c) {
  return unit === 'Fahrenheit' ? (c * 9) / 5 + 32 : unit === 'Kelvin' ? c + 273.15 : c;
}

/** NaN for a unit the category does not have. */
export function convertUnit(category, from, to, value) {
  if (category === 'Temperature') return fromCelsius(to, toCelsius(from, value));
  const factor = (unit) => (UNITS[category] || []).find((u) => u[0] === unit)?.[1] ?? NaN;
  return (value * factor(from)) / factor(to);
}

const TEMPERATURE_FORMULAS = {
  'Celsius>Fahrenheit': '°F = °C × 9/5 + 32', 'Fahrenheit>Celsius': '°C = (°F − 32) × 5/9',
  'Celsius>Kelvin': 'K = °C + 273.15', 'Kelvin>Celsius': '°C = K − 273.15',
  'Fahrenheit>Kelvin': 'K = (°F − 32) × 5/9 + 273.15', 'Kelvin>Fahrenheit': '°F = (K − 273.15) × 9/5 + 32',
};

/** How to get from one unit to the other, as in the apps: "1 Kilometer = 0.62137119 Mile". `name` is how a unit is shown. */
export function unitFormula(category, from, to, name = (unit) => unit) {
  return TEMPERATURE_FORMULAS[`${from}>${to}`] || `1 ${name(from)} = ${shown(convertUnit(category, from, to, 1))} ${name(to)}`;
}

/** Up to eight significant digits, as 1.5E-7 when very large or small: how every platform shows a result. */
export function shown(v) {
  if (!Number.isFinite(v)) return '—';
  const size = Math.abs(v);
  if (size !== 0 && (size < 1e-4 || size >= 1e12)) {
    const [digits, power] = v.toExponential(7).split('e');
    return `${Number(digits)}E${Number(power)}`;
  }
  return String(Number(v.toPrecision(8)));
}

// ---------- Ideal gas (IdealGasPage.xaml.cs) ----------

/** L·atm/(mol·K), with the digits that Ask Atomic and the apps use. */
export const R = 0.08205736608096;
const MMHG_PER_ATM = 760;
export const GAS_UNITS = {
  pressure: ['atm', 'Pa', 'kPa', 'bar', 'mmHg'],
  volume: ['L', 'mL', 'm³', 'cm³'],
  temperature: ['K', '°C', '°F'],
};
const PRESSURE_PA = { Pa: 1, kPa: 1000, bar: 100000 };
const VOLUME_L = { L: 1, mL: 0.001, 'm³': 1000, 'cm³': 0.001 };
export const toAtm = (v, u) => (u === 'atm' ? v : u === 'mmHg' ? v / MMHG_PER_ATM : (v * PRESSURE_PA[u]) / 101325);
export const fromAtm = (atm, u) => (u === 'atm' ? atm : u === 'mmHg' ? atm * MMHG_PER_ATM : (atm * 101325) / PRESSURE_PA[u]);
export const toLitres = (v, u) => v * VOLUME_L[u];
export const fromLitres = (l, u) => l / VOLUME_L[u];
export const toKelvin = (v, u) => (u === 'K' ? v : u === '°C' ? v + 273.15 : ((v - 32) * 5) / 9 + 273.15);
export const fromKelvin = (k, u) => (u === 'K' ? k : u === '°C' ? k - 273.15 : ((k - 273.15) * 9) / 5 + 32);

/**
 * Solve PV = nRT for one of 'pressure' | 'volume' | 'moles' | 'temperature', from the others in atm, L, mol and K. Null while
 * one of them is missing or not positive: a gas with no volume or at zero kelvin is not an ideal gas.
 */
export function solveIdealGas(target, { pressure: p, volume: v, moles: n, temperature: t }) {
  const given = { pressure: [v, n, t], volume: [p, n, t], moles: [p, v, t], temperature: [p, v, n] }[target];
  if (!given?.every((x) => x > 0 && Number.isFinite(x))) return null;
  return { pressure: () => (n * R * t) / v, volume: () => (n * R * t) / p, moles: () => (p * v) / (R * t), temperature: () => (p * v) / (R * n) }[target]();
}

const GAS_SYMBOLS = { P: 'pressure', V: 'volume', n: 'moles', T: 'temperature' };

/** The saved "P=1 atm, V=22.4 L, T=273 K" as { target, values: { pressure: { value, unit }, … } }, or null. */
export function parseGasSummary(summary) {
  const values = {};
  for (const part of String(summary).split(/,\s+/)) {
    const m = /^([PVnT])\s*=\s*(\S+)\s+(\S+)$/.exec(part.trim());
    if (m) values[GAS_SYMBOLS[m[1]]] = { value: m[2], unit: m[3] };
  }
  const missing = Object.values(GAS_SYMBOLS).filter((k) => !(k in values));
  return missing.length === 1 ? { target: missing[0], values } : null;
}
