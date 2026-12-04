// The Calculator, Unit Converter, Equation Balancer and Ideal Gas tools, as the Windows app's pages, with their
// Favorites cards. Saving needs any PRO plan (Web PRO, Web PRO+ or PRO+ Ultimate); without it the card shows the
// "Requires PRO-Version" overlay, as Windows does. Saved items sync with the apps through account.js.
import {
  molarMass, formulaHtml, fmt5, balance, balancedText, UNITS, convertUnit, gfmt,
  GAS_UNITS, toAtm, fromAtm, toLitres, fromLitres, toKelvin, fromKelvin, solveIdealGas,
} from './chem.js';
import { hasAnyPro, onAccount, liveFavorites, addFavorite, removeFavorite, onFavoritesChanged, recordActivity } from './state.js';
import { unitConversionKey, parseUnitConversionKey } from './sync.js';
import { T, BASE, DATA, num, trName } from './i18n.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const root = $('[data-tool]');
const tool = root?.dataset.tool;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

async function elements() {
  const res = await fetch(`${DATA}tool-data/elements.json`);
  return res.json(); // { symbol: { mass, name } }
}

// ---------- Favorites card ----------

/**
 * @param kind      favorites kind (compounds, equations, idealGas, unitConversions)
 * @param render    item → { title (html), detail (text) }
 * @param onPick    item → load it into the tool
 * @param copyText  item → text for Copy, or null for no Copy (ideal gas, as Windows)
 */
function favoritesCard(kind, { render, onPick, copyText }) {
  const card = $(`[data-fav-card="${kind}"]`);
  const list = $('[data-fav-list]', card);
  const empty = $('[data-fav-empty]', card);
  const overlay = $('[data-pro-overlay]', card);

  function show() {
    const pro = hasAnyPro();
    overlay.hidden = pro;
    card.classList.toggle('locked', !pro);
    const items = liveFavorites(kind);
    empty.hidden = !(pro && items.length === 0);
    list.replaceChildren();
    for (const it of items) {
      const li = el('li', 'fav-row');
      const main = el('button', 'fav-main');
      main.type = 'button';
      const { title, detail } = render(it);
      const t = el('span', 'fav-title');
      t.innerHTML = title;
      main.append(t, el('span', 'fav-detail', detail));
      main.addEventListener('click', () => onPick(it));
      const more = el('div', 'dropdown');
      const btn = el('button', 'nav-btn fav-more');
      btn.type = 'button';
      btn.setAttribute('aria-label', T('More'));
      btn.innerHTML = '<svg class="icon" viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6.25 10C6.25 10.6904 5.69036 11.25 5 11.25C4.30964 11.25 3.75 10.6904 3.75 10C3.75 9.30964 4.30964 8.75 5 8.75C5.69036 8.75 6.25 9.30964 6.25 10ZM11.25 10C11.25 10.6904 10.6904 11.25 10 11.25C9.30964 11.25 8.75 10.6904 8.75 10C8.75 9.30964 9.30964 8.75 10 8.75C10.6904 8.75 11.25 9.30964 11.25 10ZM15 11.25C15.6904 11.25 16.25 10.6904 16.25 10C16.25 9.30964 15.6904 8.75 15 8.75C14.3096 8.75 13.75 9.30964 13.75 10C13.75 10.6904 14.3096 11.25 15 11.25Z"/></svg>';
      const menu = el('div', 'menu fav-menu');
      menu.hidden = true;
      const text = copyText(it);
      if (text != null) {
        const copy = el('button', null, T('Copy'));
        copy.type = 'button';
        copy.addEventListener('click', () => {
          navigator.clipboard?.writeText(text);
          menu.hidden = true;
        });
        menu.append(copy);
      }
      const remove = el('button', null, T('Remove'));
      remove.type = 'button';
      remove.addEventListener('click', () => {
        menu.hidden = true;
        removeFavorite(kind, it.key);
      });
      menu.append(remove);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = menu.hidden;
        $$('.fav-menu').forEach((m) => (m.hidden = true));
        menu.hidden = !open;
      });
      more.append(btn, menu);
      li.append(main, more);
      list.append(li);
    }
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.fav-menu, .fav-more')) $$('.fav-menu').forEach((m) => (m.hidden = true));
  });
  onAccount(show);
  onFavoritesChanged(show);
  show();
  return { show };
}

function saveButton(onSave) {
  const btn = $('[data-action="save-favorite"]');
  btn.addEventListener('click', () => {
    if (!hasAnyPro()) {
      location.href = `${BASE}pro/`;
      return;
    }
    if (onSave()) {
      btn.classList.add('saved');
      setTimeout(() => btn.classList.remove('saved'), 900);
    }
  });
}

// ---------- Calculator (CalculatorPage) ----------

async function calculator() {
  const data = await elements();
  const input = $('[data-calc-input]');
  const preview = $('[data-calc-formula]');
  const result = $('[data-calc-result]');
  const list = $('[data-calc-elements]');
  let last = null;

  function run() {
    const text = input.value;
    preview.innerHTML = formulaHtml(text);
    const r = molarMass(text, data);
    list.replaceChildren();
    if (!text.trim()) {
      result.textContent = '0.0 (g/mol)';
      last = null;
      return;
    }
    if (!r) {
      result.textContent = '— (g/mol)';
      last = null;
      return;
    }
    result.textContent = `${fmt5(r.total)} (g/mol)`;
    last = { formula: text.trim(), mass: r.total };
    for (const p of r.parts) {
      const li = el('li', 'calc-el');
      li.append(el('span', 'calc-sym', p.symbol));
      const mid = el('span', 'calc-mid');
      mid.append(el('strong', null, trName(p.name)), el('span', null, `${Math.round(p.weight * 1000) / 1000}${p.count !== 1 ? ` × ${p.count}` : ''}`));
      li.append(mid, el('strong', 'calc-pct', `${Math.round(p.percent * 100) / 100}%`));
      list.append(li);
    }
  }
  input.addEventListener('input', run);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && last) recordActivity('calculation');
  });
  favoritesCard('compounds', {
    render: (it) => ({ title: formulaHtml(it.key), detail: `${fmt5(Number(it.value))} (g/mol)` }),
    onPick: (it) => {
      input.value = it.key;
      run();
    },
    copyText: (it) => `${fmt5(Number(it.value))} (g/mol)`,
  });
  // Stored as text, as both apps write it (FavoriteKind.COMPOUND: formula → molarMass).
  saveButton(() => last && (addFavorite('compounds', last.formula, fmt5(last.mass)), true));
  const q = new URLSearchParams(location.search).get('formula');
  if (q) input.value = q;
  run();
}

// ---------- Unit converter (UnitConverterPage) ----------

function unitConverter() {
  const cat = $('[data-uc-category]');
  const from = $('[data-uc-from]');
  const to = $('[data-uc-to]');
  const input = $('[data-uc-input]');
  const output = $('[data-uc-output]');
  const formula = $('[data-uc-formula]');
  const option = (v) => Object.assign(document.createElement('option'), { value: v, textContent: T(v) });
  cat.append(...Object.keys(UNITS).map(option));

  function fillUnits() {
    const units = UNITS[cat.value].map((u) => u[0]);
    from.replaceChildren(...units.map(option));
    to.replaceChildren(...units.map(option));
    to.selectedIndex = Math.min(1, units.length - 1);
  }
  function run() {
    const v = Number(String(input.value).replace(',', '.'));
    if (input.value.trim() === '' || !Number.isFinite(v)) {
      output.value = '';
      formula.textContent = '';
      return;
    }
    const r = convertUnit(cat.value, from.value, to.value, v);
    output.value = gfmt(r.result);
    formula.textContent = r.divisor != null ? T('Divide {category}-value with: {n}', { category: T(cat.value).toLowerCase(), n: gfmt(r.divisor) }) : r.formula;
  }
  cat.addEventListener('change', () => {
    fillUnits();
    run();
  });
  [from, to].forEach((s) => s.addEventListener('change', run));
  input.addEventListener('input', run);
  fillUnits();

  favoritesCard('unitConversions', {
    render: (it) => {
      const p = parseUnitConversionKey(it.key) || {};
      return { title: `${gfmt(p.inputValue)} ${T(p.fromUnit || '')} → ${gfmt(Number(it.value))} ${T(p.toUnit || '')}`.replace(/[&<>]/g, ''), detail: p.category ? T(p.category) : '' };
    },
    onPick: (it) => {
      const p = parseUnitConversionKey(it.key);
      if (!p || !UNITS[p.category]) return;
      cat.value = p.category;
      fillUnits();
      from.value = p.fromUnit;
      to.value = p.toUnit;
      input.value = gfmt(p.inputValue);
      run();
    },
    copyText: (it) => gfmt(Number(it.value)),
  });
  saveButton(() => {
    const v = Number(String(input.value).replace(',', '.'));
    if (input.value.trim() === '' || !Number.isFinite(v)) return false;
    const r = convertUnit(cat.value, from.value, to.value, v);
    addFavorite('unitConversions', unitConversionKey(cat.value, from.value, to.value, v), String(r.result));
    return true;
  });
}

// ---------- Equation balancer (EquationBalancerPage) ----------

const FAILURES = {
  parse: T('I could not read that as a chemical equation. Try a form like Fe + O2 -> Fe2O3.'),
  'one-sided': T('That equation cannot be balanced: an element appears on only one side, so no set of coefficients can even it out.'),
  'no-solution': T('That equation has no balance with whole positive coefficients.'),
  underdetermined: T('That equation has more than one independent balance: it reads as two reactions written as one. Split it to balance each.'),
  'too-large': T('That equation needs coefficients too large to be a real reaction. Check the formulas.'),
};
const PROMPT = T('Type an equation with an arrow, for example Fe + O2 -> Fe2O3.');

async function equationBalancer() {
  const data = await elements();
  const isSymbol = (s) => s in data;
  const input = $('[data-eb-input]');
  const result = $('[data-eb-result]');
  const tally = $('[data-eb-tally]');
  const tallyList = $('[data-eb-tally-list]');
  let last = null;

  function run() {
    const text = input.value.trim();
    tally.hidden = true;
    last = null;
    result.parentElement.classList.remove('ok', 'error');
    if (!text) {
      result.textContent = PROMPT;
      return;
    }
    const r = balance(text, isSymbol);
    if (!r.ok) {
      result.textContent = r.reason === 'one-sided' && r.detail ? `${FAILURES['one-sided']} (${r.detail})` : FAILURES[r.reason];
      result.parentElement.classList.add('error');
      return;
    }
    const out = balancedText(r);
    result.innerHTML = formulaHtml(out);
    result.parentElement.classList.add('ok');
    last = { input: text, balanced: out };
    tallyList.replaceChildren(...r.tally.map((t) => el('li', null, `${t.symbol}: ${t.left} = ${t.right}`)));
    tally.hidden = false;
  }
  input.addEventListener('input', run);
  $$('[data-eb-example]').forEach((b) =>
    b.addEventListener('click', () => {
      input.value = b.dataset.ebExample;
      run();
    }),
  );
  favoritesCard('equations', {
    render: (it) => ({ title: formulaHtml(it.value || it.key), detail: it.key }),
    onPick: (it) => {
      input.value = it.key;
      run();
    },
    copyText: (it) => it.value,
  });
  saveButton(() => last && (addFavorite('equations', last.input, last.balanced), true));
  run();
}

// ---------- Ideal gas (IdealGasPage) ----------

function idealGas() {
  const solve = $('[data-gas-solve]');
  const result = $('[data-gas-result]');
  const inputs = Object.fromEntries($$('[data-gas-input]').map((i) => [i.dataset.gasInput, i]));
  const units = Object.fromEntries($$('[data-gas-unit]').map((s) => [s.dataset.gasUnit, s]));
  for (const [k, s] of Object.entries(units)) s.append(...GAS_UNITS[k].map((u) => Object.assign(document.createElement('option'), { value: u, textContent: u })));
  const num = (k) => {
    const v = Number(String(inputs[k].value).replace(',', '.'));
    return inputs[k].value.trim() === '' || !Number.isFinite(v) ? null : v;
  };
  const unitOf = (k) => (k === 'moles' ? 'mol' : units[k].value);

  function apply() {
    for (const [k, i] of Object.entries(inputs)) {
      const target = k === solve.value;
      i.disabled = target;
      i.closest('[data-gas-row]').classList.toggle('target', target);
      if (target) i.value = '';
    }
    run();
  }
  function run() {
    const target = solve.value;
    const unit = unitOf(target);
    const vals = {
      p: target === 'pressure' ? null : num('pressure') == null ? null : toAtm(num('pressure'), unitOf('pressure')),
      v: target === 'volume' ? null : num('volume') == null ? null : toLitres(num('volume'), unitOf('volume')),
      n: target === 'moles' ? null : num('moles'),
      t: target === 'temperature' ? null : num('temperature') == null ? null : toKelvin(num('temperature'), unitOf('temperature')),
    };
    const needed = { pressure: ['v', 'n', 't'], volume: ['p', 'n', 't'], moles: ['p', 'v', 't'], temperature: ['p', 'v', 'n'] }[target];
    const answer = needed.every((k) => vals[k] != null) ? solveIdealGas(target, vals) : null;
    if (answer == null || !Number.isFinite(answer) || answer < 0) {
      result.textContent = `--- ${unit}`;
      return;
    }
    const converted = target === 'pressure' ? fromAtm(answer, unit) : target === 'volume' ? fromLitres(answer, unit) : target === 'temperature' ? fromKelvin(answer, unit) : answer;
    result.textContent = `${converted.toFixed(4)} ${unit}`;
  }
  solve.addEventListener('change', apply);
  addEventListener('pagehide', () => {
    if (!result.textContent.startsWith('---')) recordActivity('calculation');
  });
  Object.values(inputs).forEach((i) => i.addEventListener('input', run));
  Object.values(units).forEach((s) => s.addEventListener('change', run));
  apply();

  favoritesCard('idealGas', {
    render: (it) => ({ title: it.value.replace(/[&<>]/g, ''), detail: it.key }),
    onPick: () => {},
    copyText: () => null, // Windows offers Remove only
  });
  saveButton(() => {
    if (result.textContent.startsWith('---')) return false;
    // "P=1 atm, V=22.4 L, T=273 K", exactly as both apps write it: the summary identifies the saved calculation.
    const parts = [];
    const add = (k, sym) => {
      if (k !== solve.value && inputs[k].value.trim()) parts.push(`${sym}=${inputs[k].value.trim()} ${unitOf(k)}`);
    };
    add('pressure', 'P');
    add('volume', 'V');
    add('moles', 'n');
    add('temperature', 'T');
    if (!parts.length) return false;
    addFavorite('idealGas', parts.join(', '), result.textContent);
    return true;
  });
}

const START = { calculator, 'unit-converter': unitConverter, 'equation-balancer': equationBalancer, 'ideal-gas': idealGas };
if (START[tool]) START[tool]();
