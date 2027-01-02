// The Tools pages. The four calculators share one layout with the Android, iOS and Windows apps, "result first": a panel in
// the accent's colour with what is typed and its answer, then what the answer is made of and the saved ones.
// The Dictionary is a card grid, and Flashcards has its Statistics, Lives and PRO+ cards beside the level boxes. The pages
// are static shells that assets/tools.js and assets/flashcards.js bring to life; the Dictionary is fully static.
//
// PRO: saving favorites needs any PRO plan, and the Favorites card says so without it. Flashcards: PRO+ games and
// unlimited lives need PRO+ (Web PRO+ or PRO+ Ultimate), Web PRO gets 60 lives, free 30.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';
import { _t } from '../i18n.mjs';
import { cardTitle } from './account.mjs';
import { formulaText } from '../static/formula.js';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'tables');
const load = (name) => JSON.parse(readFileSync(join(dataDir, `${name}.json`), 'utf8'));

const STAR = raw(icon('star') + icon('starFilled', 'icon icon-filled')); // regular, filled while it is saved
const saveBtn = (site) => html`<button class="nav-btn save-btn" type="button" data-action="save-favorite" aria-pressed="false" aria-label="${site.t('Add to Favorites')}" title="${site.t('Add to Favorites')}">${STAR}</button>`;

/** The saved ones, which assets/tools.js fills in: chips under the panel, or rows with more about each. */
const saved = (site, kind, cls) => html`<ul class="${cls}" role="list" aria-label="${site.t('Favorites')}" data-saved="${kind}" hidden></ul>`;

/** In place of the saved ones while there are none, or no PRO. */
function favoritesNote(site) {
  const t = site.t;
  return html`<section class="ct-section" data-saved-note hidden>
      <h2 class="ct-heading">${t('Favorites')}</h2>
      <div class="ct-card ct-note">
        <p data-saved-none>${t('Currently no favorites')}</p>
        <p data-saved-pro>${t('In order to access and save to the favorites you need to get the PRO-Version')}</p>
        <a class="btn btn-accent" data-saved-pro href="${site.href('pro/')}">${t('Get PRO Version')}</a>
      </div>
    </section>`;
}

/** What is typed, in the white field at the top of the panel. */
function formulaField(site, { id, label, placeholder, attribute }) {
  const t = site.t;
  return html`<div class="ct-field">
          <label class="visually-hidden" for="${id}">${t(label)}</label>
          <input id="${id}" placeholder="${placeholder}" autocomplete="off" autocapitalize="off" spellcheck="false" ${raw(attribute)}>
          <button class="nav-btn" type="button" data-action="clear-field" aria-label="${t('Clear')}" title="${t('Clear')}" hidden>${raw(icon('close'))}</button>
        </div>`;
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
    body: html`<div class="ct" data-tool="calculator">
      <div class="ct-main">
        <section class="ct-hero">
          ${formulaField(site, { id: 'calc-input', label: 'Compound', placeholder: 'C6H12O6', attribute: 'data-calc-input' })}
          <div class="ct-caption"><h2>${t('Molar Mass')}</h2><span data-calc-formula translate="no"></span>${saveBtn(site)}</div>
          <p class="ct-result" aria-live="polite" translate="no"><span data-calc-result>—</span> <small>g/mol</small></p>
        </section>
      </div>
      <div class="ct-side">
        <section class="ct-section" data-calc-share hidden>
          <h2 class="ct-heading">${t('Share of the mass')}</h2>
          <div class="ct-bar" aria-hidden="true" translate="no" data-calc-bar></div>
          <ul class="ct-card ct-rows" role="list" data-calc-elements></ul>
        </section>
        <section class="ct-section" data-saved-section hidden><h2 class="ct-heading">${t('Favorites')}</h2>${saved(site, 'compounds', 'ct-card ct-rows')}</section>
        ${favoritesNote(site)}
      </div>
    </div>`,
  });
}

const PILL = raw('<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m5 6.5 3-3 3 3m0 3-3 3-3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>');
const unitPill = (label, attribute) => html`<span class="ct-pill"><select aria-label="${label}" ${raw(attribute)}></select>${PILL}</span>`;

function unitConverter(site) {
  const t = site.t;
  return toolPage(site, {
    path: 'unit-converter/',
    title: _t('Unit Converter'),
    description: _t('Convert between units of length, mass, volume, area, velocity, energy, temperature, pressure and more.'),
    body: html`<div class="ct" data-tool="unit-converter">
      <div class="ct-wide ct-choices" role="radiogroup" aria-label="${t('Category')}" data-uc-categories></div>
      <div class="ct-main">
        <section class="ct-pair">
          <div class="ct-from">
            ${unitPill(t('From unit'), 'data-uc-from')}
            <input class="ct-number" inputmode="decimal" autocomplete="off" aria-label="${t('Value')}" value="1" data-uc-input>
          </div>
          <button class="ct-swap" type="button" aria-label="${t('Swap the units')}" title="${t('Swap the units')}" data-uc-swap>${raw(icon('swap'))}</button>
          <div class="ct-to">
            ${unitPill(t('To unit'), 'data-uc-to')}
            <output class="ct-number" aria-label="${t('Result')}" translate="no" data-uc-output></output>
          </div>
        </section>
        <div class="ct-formula"><p data-uc-formula translate="no"></p>${saveBtn(site)}</div>
        ${saved(site, 'unitConversions', 'ct-chips')}
      </div>
      <div class="ct-side">
        <section class="ct-section">
          <h2 class="ct-heading">${t('In every unit')}</h2>
          <ul class="ct-card ct-rows" role="list" data-uc-every></ul>
        </section>
        ${favoritesNote(site)}
      </div>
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
    body: html`<div class="ct" data-tool="equation-balancer">
      <div class="ct-main">
        <section class="ct-hero">
          ${formulaField(site, { id: 'eb-input', label: 'Equation', placeholder: 'Fe + O2 -> Fe2O3', attribute: 'data-eb-input' })}
          <div class="ct-caption"><h2>${t('Balanced equation')}</h2>${saveBtn(site)}</div>
          <p class="ct-equation" aria-live="polite" data-eb-result>${t('Type an equation with an arrow, for example Fe + O2 -> Fe2O3.')}</p>
        </section>
        <section class="ct-section">
          <h2 class="ct-heading">${t('Examples')}</h2>
          <div class="ct-chips">${BALANCER_EXAMPLES.map((e) => html`<button class="ct-chip" type="button" data-eb-example="${e}">${formulaText(e)}</button>`)}</div>
          <p class="muted small">${t('Arrows can be written ->, =>, = or →. State symbols such as (s), (l), (g) and (aq) are ignored.')}</p>
        </section>
      </div>
      <div class="ct-side">
        <section class="ct-section" data-eb-tally hidden>
          <h2 class="ct-heading">${t('Atom check')}</h2>
          <ul class="ct-card ct-rows" role="list" data-eb-tally-list></ul>
        </section>
        <section class="ct-section" data-saved-section hidden><h2 class="ct-heading">${t('Favorites')}</h2>${saved(site, 'equations', 'ct-card ct-rows')}</section>
        ${favoritesNote(site)}
      </div>
    </div>`,
  });
}

function idealGas(site) {
  const t = site.t;
  const quantities = [['pressure', 'P', t('Pressure')], ['volume', 'V', t('Volume')], ['moles', 'n', t('Moles')], ['temperature', 'T', t('Temperature')]];
  const unit = (key, name) => (key === 'moles' ? html`<span class="ct-pill ct-fixed" translate="no">mol</span>` : unitPill(t('{name} unit', { name }), `data-gas-unit="${key}"`));
  return toolPage(site, {
    path: 'ideal-gas/',
    title: _t('Ideal Gas Calculator'),
    description: _t('Ideal gas law calculator (PV = nRT): solve for pressure, volume, amount or temperature in common units.'),
    body: html`<div class="ct" data-tool="ideal-gas">
      <div class="ct-main">
        <div class="ct-section">
          <h2 class="ct-heading" id="gas-solve">${t('Calculate')}</h2>
          <div class="ct-segments" role="radiogroup" aria-labelledby="gas-solve">${quantities.map(([key, symbol, name]) => html`<label><input class="visually-hidden" type="radio" name="gas-solve" value="${key}"${raw(key === 'pressure' ? ' checked' : '')}><span><b translate="no">${symbol}</b><small>${name}</small></span></label>`)}</div>
        </div>
        <section class="ct-hero">
          <div class="ct-caption">${quantities.map(([key, , name]) => html`<h2 data-gas-name="${key}" hidden>${name}</h2>`)}${saveBtn(site)}</div>
          <div class="ct-answer"><output class="ct-result" aria-live="polite" translate="no" data-gas-result>—</output><span data-gas-answer-unit></span></div>
        </section>
        ${quantities.map(([key, , name]) => html`<div class="ct-card ct-value" data-gas-row="${key}">
          <label for="gas-${key}">${name}</label>
          <input id="gas-${key}" class="ct-number" inputmode="decimal" autocomplete="off" placeholder="0" data-gas-input="${key}">
          <span data-gas-unit-slot="${key}">${unit(key, name)}</span>
        </div>`)}
      </div>
      <div class="ct-side">
        <section class="ct-section" data-saved-section hidden><h2 class="ct-heading">${t('Favorites')}</h2>${saved(site, 'idealGas', 'ct-card ct-rows')}</section>
        ${favoritesNote(site)}
      </div>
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
          <div data-fc-overview-slot></div>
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
