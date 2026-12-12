// The Tools pages, ported from the Windows app with its layout: a tool card beside a "Favorites:" card (Calculator,
// Unit Converter, Equation Balancer, Ideal Gas), the Dictionary's card grid, and Flashcards with its Statistics,
// Lives and PRO+ cards beside the level boxes. The pages are static shells that assets/tools.js and
// assets/flashcards.js bring to life; the Dictionary is fully static.
//
// PRO, as in Windows: saving favorites needs any PRO plan (SettingsStore.HasAnyPro); without it the Favorites card
// shows "Requires PRO-Version". Flashcards: PRO+ games and unlimited lives need PRO+ (Web PRO+ or PRO+ Ultimate),
// Web PRO gets 60 lives, free 30.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';
import { _t } from '../i18n.mjs';
import { cardTitle } from './account.mjs';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'tables');
const load = (name) => JSON.parse(readFileSync(join(dataDir, `${name}.json`), 'utf8'));

const STAR = raw(icon('star') + icon('starFilled', 'icon icon-filled')); // regular, filled once saved
const saveBtn = (site) => html`<button class="nav-btn save-btn" type="button" data-action="save-favorite" aria-label="${site.t('Save to favorites')}" title="${site.t('Save to favorites')}">${STAR}</button>`;

/** The Favorites card with the Windows "Requires PRO-Version" overlay. */
function favoritesCard(site, kind, emptyText) {
  const t = site.t;
  return html`<section class="card tool-card fav-card" data-fav-card="${kind}" aria-labelledby="fav-${kind}">
    <h2 id="fav-${kind}" class="tool-title">${t('Favorites')}:</h2>
    <p class="muted fav-empty" data-fav-empty>${t(emptyText)}</p>
    <ul class="fav-list" role="list" data-fav-list></ul>
    <div class="pro-overlay" data-pro-overlay>
      <div><h3>${t('Requires PRO-Version')}</h3><a class="btn btn-accent" href="${site.href('pro/')}">${t('Get PRO Version')}</a></div>
    </div>
  </section>`;
}

function toolPage(site, { path, title, description, body, script = 'tools' }) {
  return {
    path,
    title: site.t(title),
    heading: site.t(title),
    description: site.t(description),
    navKey: path,
    bodyClass: `page-tool page-tool-${path.replace(/\/$/, '')}`,
    body: html`${body}<script type="module" src="${site.asset(`${script}.js`)}?v=${site.assetVersion}"></script>`,
  };
}

function calculator(site) {
  const t = site.t;
  return toolPage(site, {
    path: 'calculator/',
    title: _t('Calculator'),
    description: _t('Molar mass calculator: type a chemical formula to get its molar mass and the mass share of each element.'),
    body: html`<div class="tool-grid" data-tool="calculator">
      <section class="card tool-card" aria-labelledby="calc-title">
        <h2 id="calc-title" class="tool-title">${t('Calculator')}:</h2>
        <div class="tool-input-row">
          <label class="visually-hidden" for="calc-input">${t('Compound')}</label>
          <input id="calc-input" class="text-input tool-input" placeholder="${t('Enter compound...')}" autocomplete="off" spellcheck="false" data-calc-input>
          ${saveBtn(site)}
        </div>
        <p class="formula-preview" data-calc-formula aria-hidden="true"></p>
        <p class="tool-result" data-calc-result>0.0 (g/mol)</p>
        <ul class="calc-elements" role="list" data-calc-elements></ul>
      </section>
      ${favoritesCard(site, 'compounds', _t('Contains a calculator to calculate molar mass for different compounds as well as saving favorites'))}
    </div>`,
  });
}

function unitConverter(site) {
  const t = site.t;
  return toolPage(site, {
    path: 'unit-converter/',
    title: _t('Unit Converter'),
    description: _t('Convert between units of length, mass, volume, area, velocity, energy, temperature, pressure and more.'),
    body: html`<div class="tool-grid" data-tool="unit-converter">
      <section class="card tool-card" aria-labelledby="uc-title">
        <div class="tool-head"><h2 id="uc-title" class="tool-title">${t('Unit Converter')}</h2>
          ${saveBtn(site)}</div>
        <label class="field-label" for="uc-category">${t('Category')}</label>
        <select id="uc-category" class="select-input" data-uc-category></select>
        <div class="uc-row">
          <input class="text-input tool-input" inputmode="decimal" placeholder="${t('Enter value')}" aria-label="${t('Value')}" data-uc-input>
          <select class="select-input" aria-label="${t('From unit')}" data-uc-from></select>
        </div>
        <div class="uc-row">
          <input class="text-input tool-input" readonly aria-label="${t('Result')}" data-uc-output>
          <select class="select-input" aria-label="${t('To unit')}" data-uc-to></select>
        </div>
        <div class="formula-card"><strong>${t('Formula')}:</strong> <span data-uc-formula></span></div>
      </section>
      ${favoritesCard(site, 'unitConversions', _t('Convert between units and save favorites for later use'))}
    </div>`,
  });
}

const BALANCER_EXAMPLES = ['Fe + O2 -> Fe2O3', 'C3H8 + O2 -> CO2 + H2O', 'KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2'];

function equationBalancer(site) {
  const t = site.t;
  return toolPage(site, {
    path: 'equation-balancer/',
    title: _t('Equation Balancer'),
    description: _t('Balance chemical equations with whole-number coefficients and check the atoms on each side.'),
    body: html`<div class="tool-grid" data-tool="equation-balancer">
      <section class="card tool-card" aria-labelledby="eb-title">
        <h2 id="eb-title" class="tool-title">${t('Balance an equation')}</h2>
        <div class="tool-input-row">
          <label class="visually-hidden" for="eb-input">${t('Equation')}</label>
          <input id="eb-input" class="text-input tool-input" placeholder="Fe + O2 -> Fe2O3" autocomplete="off" spellcheck="false" data-eb-input>
          ${saveBtn(site)}
        </div>
        <div class="eb-result">${raw(icon('check', 'icon'))}<p data-eb-result>${t('Type an equation with an arrow, for example Fe + O2 -> Fe2O3.')}</p></div>
        <div class="eb-tally" data-eb-tally hidden><h3>${t('Atom check')}</h3><ul role="list" data-eb-tally-list></ul></div>
        <h3 class="eb-sub">${t('Examples')}</h3>
        <div class="eb-examples">${BALANCER_EXAMPLES.map((e) => html`<button class="btn chip-btn" type="button" data-eb-example="${e}">${e}</button>`)}</div>
        <p class="muted small">${t('Arrows can be written ->, =>, = or →. State symbols such as (s), (l), (g) and (aq) are ignored.')}</p>
      </section>
      ${favoritesCard(site, 'equations', _t('Balance different chemical reactions and save favorites for later use'))}
    </div>`,
  });
}

function idealGas(site) {
  const t = site.t;
  const row = (key, label, unitKey) => html`<div class="gas-row" data-gas-row="${key}">
      <label class="field-label" for="gas-${key}">${t(label)}:</label>
      <div class="uc-row"><input id="gas-${key}" class="text-input tool-input" inputmode="decimal" data-gas-input="${key}">
      ${unitKey ? html`<select class="select-input" aria-label="${t('{name} unit', { name: t(label) })}" data-gas-unit="${key}"></select>` : html`<span class="unit-fixed">mol</span>`}</div>
    </div>`;
  return toolPage(site, {
    path: 'ideal-gas/',
    title: _t('Ideal Gas Calculator'),
    description: _t('Ideal gas law calculator (PV = nRT): solve for pressure, volume, amount or temperature in common units.'),
    body: html`<div class="tool-grid" data-tool="ideal-gas">
      <section class="card tool-card" aria-labelledby="gas-title">
        <h2 id="gas-title" class="tool-title">${t('Ideal Gas Law Calculator (PV=nRT)')}:</h2>
        <label class="field-label" for="gas-solve">${t('Calculate')}:</label>
        <select id="gas-solve" class="select-input" data-gas-solve>
          <option value="pressure">${t('Pressure (P)')}</option><option value="volume">${t('Volume (V)')}</option>
          <option value="moles">${t('Moles (n)')}</option><option value="temperature">${t('Temperature (T)')}</option>
        </select>
        ${row('pressure', 'Pressure (P)', true)}${row('volume', 'Volume (V)', true)}${row('moles', 'Moles (n)', false)}${row('temperature', 'Temperature (T)', true)}
        <div class="gas-result"><p class="tool-result" data-gas-result>---</p>
          ${saveBtn(site)}</div>
      </section>
      ${favoritesCard(site, 'idealGas', _t('Calculate ideal gas properties using the ideal gas law equation PV=nRT. Choose which variable to calculate and enter the other three values.'))}
    </div>`,
  });
}

function dictionary(site) {
  const rows = load('dictionary');
  const t = site.t;
  const cats = [['chemistry', t('Chemistry')], ['physics', t('Physics')], ['reactions', t('Reactions')], ['math', t('Mathematics')]];
  const catName = Object.fromEntries(cats);
  return {
    path: 'dictionary/',
    title: t('Dictionary'),
    heading: t('Dictionary'),
    description: t('Chemistry and physics dictionary: {n} terms explained, from density and electronegativity to quarks and calculus.', { n: rows.length }),
    navKey: 'dictionary/',
    bodyClass: 'page-tool page-tool-dictionary',
    body: html`<div class="table-toolbar">
        <div class="dropdown">
          <button class="btn" type="button" data-action="toggle-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="dict-categories">
            <span data-category-label>${t('Categories')}</span>${raw(icon('chevron', 'icon chevron'))}</button>
          <div class="menu" id="dict-categories" role="menu" hidden>
            <button type="button" role="menuitemradio" aria-checked="true" data-category-for="dict-list" data-category="">${t('All')}</button>
            ${cats.map(([k, l]) => html`<button type="button" role="menuitemradio" aria-checked="false" data-category-for="dict-list" data-category="${k}">${l}</button>`)}
          </div>
        </div>
        <label class="visually-hidden" for="dict-list-filter">${t('Search')}</label>
        <input id="dict-list-filter" class="text-input table-search" type="search" placeholder="${t('Search...')}" autocomplete="off" data-filter-for="dict-list">
      </div>
      <div class="dict-grid" id="dict-list">${rows.map((r) => {
        const keys = r.category.split(',').map((s) => s.trim()).filter(Boolean);
        return html`<article class="card dict-card" lang="en" data-search="${`${r.heading} ${r.text}`.toLowerCase()}" data-category="${keys.join(' ')}">
          <h2>${r.heading}</h2>
          <p class="dict-cat" data-i18n>${keys.map((k, i) => html`${i ? ', ' : ''}<span>${catName[k] || k}</span>`)}</p>
          <p class="dict-text">${r.text}</p>
          ${r.wiki ? html`<a class="dict-link" href="${r.wiki}" rel="noopener" target="_blank" data-i18n>${t('Learn more')}</a>` : ''}
        </article>`;
      })}</div>`,
  };
}

/** The flashcards (assets/flashcards.js): shown in the Flashcards tab of Learn (src/pages/learn.mjs). */
export function flashcardsBody(site) {
  const t = site.t;
  return html`<div class="fc" data-flashcards>
      <div class="fc-home" data-fc-home>
        <div class="fc-side">
          <section class="win-card" aria-labelledby="fc-stats">
            ${cardTitle('info', t('Statistics'), 'fc-stats')}
            <div class="fc-level-bar"><div class="progress"><span data-fc-level-progress></span></div><span class="muted" data-fc-level-text>0/90</span></div>
            <div class="fc-stats">
              <div><strong data-fc-level>1</strong><span>${t('Level')}</span></div>
              <div><strong data-fc-xp>0</strong><span>${t('Total XP')}</span></div>
              <div><strong data-fc-games>0</strong><span>${t('Quiz Completed')}</span></div>
            </div>
          </section>
          <section class="win-card" aria-labelledby="fc-lives">
            ${cardTitle('heart', t('Lives'), 'fc-lives')}
            <div class="fc-lives">
              <div class="fc-ring" data-fc-ring><strong data-fc-lives>30</strong></div>
              <p class="muted" data-fc-refill>${t('Full!')}</p>
            </div>
          </section>
          <section class="win-card" data-fc-proplus aria-labelledby="fc-plus">
            ${cardTitle('plus', t('Get PRO+'), 'fc-plus')}
            <p class="fc-pitch">${t("Unlock the full potential of 'Atomic - Periodic Table' with access to all learning games and unlimited lives.")}</p>
            <p class="fc-pitch-btn"><a class="btn btn-accent" href="${site.href('pro/')}">${t('Get PRO Version')}</a></p>
          </section>
          <section class="win-card">
            <label class="win-card-title" for="fc-difficulty">${raw(icon('settings'))}<span>${t('Difficulty')}</span></label>
            <select id="fc-difficulty" class="select-input" data-fc-difficulty>
              <option value="easy">${t('Easy')} · ${t('{n} questions', { n: 8 })}</option><option value="medium">${t('Medium')} · ${t('{n} questions', { n: 16 })}</option><option value="hard">${t('Hard')} · ${t('{n} questions', { n: 24 })}</option>
            </select>
          </section>
          <section class="win-card" aria-labelledby="fc-ach">
            ${cardTitle('trophy', t('Achievements'), 'fc-ach')}
            <ul class="achievement-list fc-achievements" role="list" data-achievements></ul>
          </section>
        </div>
        <div class="fc-categories" aria-label="${t('Learning games')}" data-fc-categories>
          <p class="muted">${t('Loading games…')}</p>
        </div>
      </div>
      <div class="fc-game" data-fc-game hidden></div>
    </div>`;
}

// The flashcards live in Learn now; flashcards/ stays so old links and bookmarks still arrive there.
function flashcards(site) {
  const t = site.t;
  const to = site.href('learn/') + '#flashcards';
  return {
    path: 'flashcards/',
    title: t('Flashcards'),
    heading: t('Flashcards'),
    description: t('Flashcard learning games about the elements: symbols, names, groups, properties, isotopes and more, with levels and XP.'),
    navKey: 'flashcards/',
    noindex: true,
    body: html`<p><a class="btn btn-accent" href="${to}">${t('Flashcards')}</a></p><script>location.replace(${raw(JSON.stringify(to))})</script>`,
  };
}

export function toolPages(site) {
  return [dictionary(site), calculator(site), unitConverter(site), flashcards(site), equationBalancer(site), idealGas(site)];
}
