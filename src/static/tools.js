// The Calculator, Unit Converter, Equation Balancer and Ideal Gas tools. What they show, in which order and how it is
// rounded is the same as in the apps. Saving needs any PRO plan (Web PRO, Web PRO+ or PRO+ Ultimate). Saved items sync with
// the apps through account.js.
import {
  molarMass, fmt5, balance, balancedText, UNITS, convertUnit, unitFormula, shown,
  GAS_UNITS, toAtm, fromAtm, toLitres, fromLitres, toKelvin, fromKelvin, solveIdealGas, parseGasSummary,
} from './chem.js';
import { formulaText } from './formula.js';
import { hasAnyPro, onAccount, liveFavorites, addFavorite, removeFavorite, onFavoritesChanged, recordActivity } from './state.js';
import { unitConversionKey, parseUnitConversionKey } from './sync.js';
import { T, BASE, DATA, trName } from './i18n.js';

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

function button(cls, text, onClick) {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** The symbol or unit a row is about, in one of the three colours that the bar of shares takes in turn. */
const tile = (symbol, index) => el('span', `ct-tile ct-share-${index % 3}`, symbol);

/** A number that is typed, with a comma or a point; null while it is none. */
function typed(input) {
  const v = Number(input.value.trim().replace(',', '.'));
  return input.value.trim() === '' || !Number.isFinite(v) ? null : v;
}

/** Large while there is room for it. */
function showNumber(out, text) {
  out.textContent = text;
  fitNumber(out, text);
}
const fitNumber = (node, text) => (node.dataset.size = text.length > 13 ? 'small' : text.length > 8 ? 'medium' : 'large');

/** Formulas, sums and units read from the left in a right-to-left text too. */
const ltr = (text) => `\u2066${text}\u2069`;

async function elements() {
  const res = await fetch(`${DATA}tool-data/elements.json`);
  return res.json(); // { symbol: { mass, name } }
}

/** The formula or equation, whose field has a button that empties it. */
function formulaInput(input, run) {
  const clear = $('[data-action="clear-field"]');
  const changed = () => {
    clear.hidden = !input.value;
    run();
  };
  input.addEventListener('input', changed);
  clear.addEventListener('click', () => {
    input.value = '';
    changed();
    input.focus();
  });
  return (text) => {
    input.value = text;
    changed();
  };
}

// ---------- Favorites ----------

/**
 * @param current   → { key, value } of what the tool shows, or null while there is nothing to save
 * @param render    item → { title, detail }; without a detail it is a chip, otherwise a row
 * @param onPick    item → load it into the tool
 * @param copyText  item → text for Copy
 * @returns refresh, to call when what the tool shows has changed
 */
function favorites(kind, { current, render, onPick, copyText }) {
  const list = $(`[data-saved="${kind}"]`);
  const section = list.closest('[data-saved-section]');
  const note = $('[data-saved-note]');
  const star = $('[data-action="save-favorite"]');

  function refresh() {
    const now = current();
    const saved = hasAnyPro() && now != null && liveFavorites(kind).some((i) => i.key === now.key);
    star.classList.toggle('saved', saved);
    star.setAttribute('aria-pressed', String(saved));
    star.disabled = hasAnyPro() && now == null;
  }

  function item(it) {
    const li = el('li', 'ct-saved');
    const { title, detail } = render(it);
    const main = button('ct-saved-main', null, () => onPick(it));
    main.append(el('span', null, title));
    if (detail) main.append(el('small', null, detail));
    const menu = el('div', 'menu ct-menu');
    menu.hidden = true;
    menu.append(
      button(null, T('Copy'), () => {
        navigator.clipboard?.writeText(copyText(it));
        menu.hidden = true;
      }),
      button(null, T('Remove'), () => removeFavorite(kind, it.key)),
    );
    const more = button('nav-btn ct-more', null, (e) => {
      e.stopPropagation();
      const open = menu.hidden;
      closeMenus();
      menu.hidden = !open;
      more.setAttribute('aria-expanded', String(open));
    });
    more.setAttribute('aria-label', `${T('More')}: ${title}`);
    more.setAttribute('aria-haspopup', 'true');
    more.setAttribute('aria-expanded', 'false');
    const sprite = (document.querySelector('svg use[href*="icons.svg"]')?.getAttribute('href') || '').replace(/#.*$/, '');
    more.innerHTML = `<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><use href="${sprite}#more"/></svg>`;
    li.append(main, more, menu);
    return li;
  }

  function closeMenus() {
    $$('.ct-menu').forEach((m) => (m.hidden = true));
    $$('.ct-more').forEach((m) => m.setAttribute('aria-expanded', 'false'));
  }

  function show() {
    const pro = hasAnyPro();
    const items = pro ? liveFavorites(kind) : [];
    list.replaceChildren(...items.map(item));
    list.hidden = !items.length;
    if (section) section.hidden = !items.length;
    note.hidden = items.length > 0;
    $('[data-saved-none]', note).hidden = !pro;
    $$('[data-saved-pro]', note).forEach((n) => (n.hidden = pro));
    refresh();
  }

  star.addEventListener('click', () => {
    if (!hasAnyPro()) {
      location.href = `${BASE}pro/`;
      return;
    }
    const now = current();
    if (!now) return;
    if (star.classList.contains('saved')) removeFavorite(kind, now.key);
    else addFavorite(kind, now.key, now.value);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.ct-menu, .ct-more')) closeMenus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenus();
  });
  onAccount(show);
  onFavoritesChanged(show);
  show();
  return refresh;
}

// ---------- Calculator ----------

async function calculator() {
  const data = await elements();
  const input = $('[data-calc-input]');
  const preview = $('[data-calc-formula]');
  const result = $('[data-calc-result]');
  const share = $('[data-calc-share]');
  const bar = $('[data-calc-bar]');
  const list = $('[data-calc-elements]');
  let last = null;
  let refresh = () => {};
  const percent = (p) => `${Math.round(p.percent * 100) / 100}%`;

  function run() {
    const text = input.value.trim();
    const r = text ? molarMass(text, data) : null;
    // As text, as the apps write it (FavoriteKind.COMPOUND: formula → molarMass).
    last = r && { key: text, value: fmt5(r.total) };
    preview.textContent = r ? ltr(formulaText(text)) : '';
    showNumber(result, r ? fmt5(r.total) : '—');
    share.hidden = !r;
    const parts = r?.parts || [];
    bar.replaceChildren(
      ...parts.map((p, i) => {
        // A sliver has no room for its symbol, which the row below it has.
        const piece = el('span', `ct-share-${i % 3}`, p.percent >= 6 ? p.symbol : null);
        piece.style.flexGrow = p.percent;
        return piece;
      }),
    );
    list.replaceChildren(
      ...parts.map((p, i) => {
        const li = el('li', 'ct-row');
        const mid = el('span', 'ct-mid');
        mid.append(el('strong', null, trName(p.name)), el('small', null, ltr(`${Math.round(p.weight * 1e5) / 1e5} × ${p.count}`)));
        const end = el('span', 'ct-end');
        end.append(el('strong', null, percent(p)), el('small', null, ltr(`${fmt5(p.mass)} g/mol`)));
        li.append(tile(p.symbol, i), mid, end);
        return li;
      }),
    );
    refresh();
  }
  const fill = formulaInput(input, run);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && last) recordActivity('calculation');
  });
  refresh = favorites('compounds', {
    current: () => last,
    render: (it) => ({ title: ltr(formulaText(it.key)), detail: ltr(`${fmt5(Number.parseFloat(it.value))} g/mol`) }),
    onPick: (it) => fill(it.key),
    copyText: (it) => `${formulaText(it.key)}: ${fmt5(Number.parseFloat(it.value))} g/mol`,
  });
  fill(new URLSearchParams(location.search).get('formula') || input.value);
}

// ---------- Unit converter ----------

function unitConverter() {
  const categories = $('[data-uc-categories]');
  const from = $('[data-uc-from]');
  const to = $('[data-uc-to]');
  const input = $('[data-uc-input]');
  const output = $('[data-uc-output]');
  const formula = $('[data-uc-formula]');
  const every = $('[data-uc-every]');
  let category = Object.keys(UNITS)[0];
  let refresh = () => {};
  const option = (v) => Object.assign(document.createElement('option'), { value: v, textContent: T(v) });

  categories.append(
    ...Object.keys(UNITS).map((name) => {
      const label = el('label');
      const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'uc-category', value: name, className: 'visually-hidden' });
      radio.addEventListener('change', () => {
        choose(name);
        run();
      });
      label.append(radio, el('span', 'ct-chip', T(name)));
      return label;
    }),
  );

  function choose(name, one, other) {
    category = name;
    const units = UNITS[name].map((u) => u[0]);
    from.replaceChildren(...units.map(option));
    to.replaceChildren(...units.map(option));
    from.value = one ?? units[0];
    to.value = other ?? units[1];
    const radio = $$('input', categories).find((r) => r.value === name);
    radio.checked = true;
    const chip = radio.closest('label');
    categories.scrollLeft = chip.offsetLeft - (categories.clientWidth - chip.offsetWidth) / 2;
  }
  function current() {
    const v = typed(input);
    return v == null ? null : { key: unitConversionKey(category, from.value, to.value, v), value: String(convertUnit(category, from.value, to.value, v)) };
  }
  function run() {
    const v = typed(input);
    fitNumber(input, input.value);
    const convert = (unit) => (v == null ? '—' : shown(convertUnit(category, from.value, unit, v)));
    showNumber(output, convert(to.value));
    formula.textContent = unitFormula(category, from.value, to.value, T);
    every.replaceChildren(
      ...UNITS[category].map((u) => u[0]).filter((unit) => unit !== from.value).map((unit) => {
        const li = el('li');
        const row = button('ct-row', null, () => {
          to.value = unit;
          run();
          $('[aria-current]', every)?.focus();
        });
        if (unit === to.value) row.setAttribute('aria-current', 'true');
        row.append(el('span', 'ct-mid', T(unit)), el('strong', null, convert(unit)));
        li.append(row);
        return li;
      }),
    );
    refresh();
  }
  [from, to].forEach((s) => s.addEventListener('change', run));
  input.addEventListener('input', run);
  $('[data-uc-swap]').addEventListener('click', () => {
    [from.value, to.value] = [to.value, from.value];
    run();
  });
  choose(category);
  run();

  const title = (it) => {
    const p = parseUnitConversionKey(it.key);
    return p ? `${shown(p.inputValue)} ${T(p.fromUnit)} → ${T(p.toUnit)}` : it.value;
  };
  refresh = favorites('unitConversions', {
    current,
    render: (it) => ({ title: title(it) }),
    onPick: (it) => {
      const p = parseUnitConversionKey(it.key);
      const units = (UNITS[p?.category] || []).map((u) => u[0]);
      if (!units.includes(p?.fromUnit) || !units.includes(p?.toUnit)) return;
      choose(p.category, p.fromUnit, p.toUnit);
      input.value = String(p.inputValue);
      run();
    },
    copyText: (it) => {
      const p = parseUnitConversionKey(it.key) || {};
      return `${shown(p.inputValue)} ${T(p.fromUnit || '')} = ${shown(Number(it.value))} ${T(p.toUnit || '')}`;
    },
  });
}

// ---------- Equation balancer ----------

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
  let refresh = () => {};

  function run() {
    const text = input.value.trim();
    const r = text ? balance(text, isSymbol) : { ok: false, reason: 'no-arrow' };
    last = r.ok ? { key: text, value: balancedText(r) } : null;
    result.classList.toggle('message', !r.ok);
    result.textContent = r.ok ? formulaText(last.value)
      : r.reason === 'no-arrow' ? PROMPT
      : r.reason === 'one-sided' && r.detail ? `${FAILURES['one-sided']} (${r.detail})`
      : FAILURES[r.reason];
    tally.hidden = !r.ok;
    tallyList.replaceChildren(
      ...(r.tally || []).map((t, i) => {
        const li = el('li', 'ct-row');
        li.append(tile(t.symbol, i), el('strong', 'ct-mid', trName(data[t.symbol].name)), el('strong', null, ltr(`${t.left} = ${t.right}`)));
        return li;
      }),
    );
    refresh();
  }
  const fill = formulaInput(input, run);
  $$('[data-eb-example]').forEach((b) => b.addEventListener('click', () => fill(b.dataset.ebExample)));
  refresh = favorites('equations', {
    current: () => last,
    render: (it) => ({ title: ltr(formulaText(it.value || it.key)), detail: ltr(formulaText(it.key)) }),
    onPick: (it) => fill(it.key),
    copyText: (it) => it.value,
  });
  fill(input.value);
}

// ---------- Ideal gas ----------

function idealGas() {
  const result = $('[data-gas-result]');
  const inputs = Object.fromEntries($$('[data-gas-input]').map((i) => [i.dataset.gasInput, i]));
  const units = Object.fromEntries($$('[data-gas-unit]').map((s) => [s.dataset.gasUnit, s]));
  // The unit of the one that is solved for stands beside the answer.
  const pills = Object.fromEntries($$('[data-gas-unit-slot]').map((s) => [s.dataset.gasUnitSlot, s.firstElementChild]));
  const choices = $$('input[name="gas-solve"]');
  const KEYS = Object.keys(inputs);
  const SYMBOLS = { pressure: 'P', volume: 'V', moles: 'n', temperature: 'T' };
  const toBase = { pressure: toAtm, volume: toLitres, moles: (v) => v, temperature: toKelvin };
  const fromBase = { pressure: fromAtm, volume: fromLitres, moles: (v) => v, temperature: fromKelvin };
  for (const [k, s] of Object.entries(units)) s.append(...GAS_UNITS[k].map((u) => Object.assign(document.createElement('option'), { value: u, textContent: u })));
  const unitOf = (k) => (k === 'moles' ? 'mol' : units[k].value);
  let target = 'pressure';
  let solved = null;
  let refresh = () => {};

  function solveFor(k) {
    target = k;
    choices.forEach((c) => (c.checked = c.value === k));
    $$('[data-gas-name]').forEach((n) => (n.hidden = n.dataset.gasName !== k));
    $$('[data-gas-row]').forEach((r) => (r.hidden = r.dataset.gasRow === k));
    KEYS.forEach((key) => (key === k ? $('[data-gas-answer-unit]') : $(`[data-gas-unit-slot="${key}"]`)).replaceChildren(pills[key]));
    run();
  }
  function run() {
    const given = Object.fromEntries(KEYS.filter((k) => k !== target).map((k) => {
      const v = typed(inputs[k]);
      return [k, v == null ? null : toBase[k](v, unitOf(k))];
    }));
    const answer = solveIdealGas(target, given);
    solved = answer == null ? null : fromBase[target](answer, unitOf(target));
    showNumber(result, solved == null ? '—' : shown(solved));
    KEYS.forEach((k) => fitNumber(inputs[k], inputs[k].value));
    refresh();
  }
  choices.forEach((c) => c.addEventListener('change', () => solveFor(c.value)));
  addEventListener('pagehide', () => {
    if (solved != null) recordActivity('calculation');
  });
  Object.values(inputs).forEach((i) => i.addEventListener('input', run));
  Object.values(units).forEach((s) => s.addEventListener('change', run));
  solveFor(target);

  refresh = favorites('idealGas', {
    // "P=1 atm, V=22.4 L, T=273 K", exactly as the apps write it: the summary identifies the saved calculation. With a
    // point, because in "22,4" the comma would be read as the end.
    current: () => solved == null ? null : {
      key: KEYS.filter((k) => k !== target).map((k) => `${SYMBOLS[k]}=${inputs[k].value.trim().replace(',', '.')} ${unitOf(k)}`).join(', '),
      value: `${shown(solved)} ${unitOf(target)}`,
    },
    render: (it) => ({ title: ltr(it.value), detail: ltr(it.key) }),
    onPick: (it) => {
      const saved = parseGasSummary(it.key);
      if (!saved) return;
      const unit = it.value.trim().split(' ').pop();
      for (const [k, { value, unit: u }] of Object.entries(saved.values)) {
        inputs[k].value = value;
        if (GAS_UNITS[k]?.includes(u)) units[k].value = u;
      }
      inputs[saved.target].value = '';
      if (GAS_UNITS[saved.target]?.includes(unit)) units[saved.target].value = unit;
      solveFor(saved.target);
    },
    copyText: (it) => `${it.value} (${it.key})`,
  });
}

const START = { calculator, 'unit-converter': unitConverter, 'equation-balancer': equationBalancer, 'ideal-gas': idealGas };
if (START[tool]) START[tool]();
