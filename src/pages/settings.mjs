// Settings, laid out like the Windows app's SettingsPage (a card per setting: title and description on the left,
// the control on the right) and holding every setting of the Windows and Android apps that has a meaning on the web:
//   Windows: User Page, App theme, Default temperature unit, Language, Usage Analytics, About (Android, GitHub).
//   Android: Favorite bar, Detail Card Order, Table Units, Offline Mode, Auto-hide bottom bar (here: the navigation
//            pane), Clear Cache, Report Issue, Licenses, Credits, Sources, Info, Get Desktop App, Experimental
//            (zoom in tables).
// Settings are kept on this device (localStorage "atomic.*"), as in the apps, where they don't sync either.
// assets/settings.js runs the page; app.js applies the settings on every page.
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';
import { _t } from '../i18n.mjs';

/** Element page cards, in the order the Windows details page shows them. The ids are the cards' element ids. */
export const DETAIL_CARDS = [
  ['properties', _t('Properties')], ['temperatures', _t('Temperatures')], ['atomic', _t('Atomic Properties')],
  ['electromagnetic', _t('Electromagnetic Properties')], ['thermodynamic', _t('Thermodynamic Properties')],
  ['nuclear', _t('Nuclear Properties')], ['hardness', _t('Hardness Properties')], ['additional', _t('Additional Properties')],
  ['abundance', _t('Abundance')], ['hazard', _t('Hazard of Materials (NFPA 704)')], ['grid', _t('Grid Properties')],
  ['others', _t('Others')], ['spectrum', _t('Emission Spectrum')], ['model', _t('Electron Shell Model')],
];

const setting = (title, desc, control, extra = '') => html`<div class="card setting">
    <div class="setting-text"><h3>${title}</h3><p>${desc}</p></div>
    <div class="setting-control">${control}</div>${extra}
  </div>`;

const select = (key, label, options) => html`<select class="select-input" data-setting="${key}" aria-label="${label}">
    ${options.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select>`;

const toggle = (t, key, label) => html`<label class="toggle"><input type="checkbox" role="switch" data-setting="${key}" aria-label="${label}">
    <span class="toggle-track" aria-hidden="true"></span><span class="toggle-state" data-toggle-state>${t('Off')}</span></label>`;

const linkBtn = (href, text) => html`<a class="btn" href="${href}" target="_blank" rel="noopener">${text} ${raw(icon('external', 'icon icon-inline'))}</a>`;

/** An expander card, like Android's Credits / Sources / Licenses pages. */
const expander = (title, desc, body) => html`<details class="card setting setting-expander">
    <summary><div class="setting-text"><h3>${title}</h3><p>${desc}</p></div>${raw(icon('chevron', 'icon chevron'))}</summary>
    <div class="setting-more">${body}</div>
  </details>`;

export function settingsPage(site) {
  const c = site.config;
  const t = site.t;
  const builtOn = new Date().toISOString().slice(0, 10);
  return {
    path: 'settings/',
    title: t('Settings'),
    description: t('Settings for {name}: theme, temperature unit, language, favorite bar, card order and more.', { name: c.name }),
    noindex: true,
    bodyClass: 'page-settings',
    body: html`<div class="settings-page">
      <h2 class="settings-header">${t('General')}</h2>
      ${setting(t('User Page'), t('Sign in, memberships and sync for notes and progress'), html`<a class="btn" href="${site.href('account/')}">${t('Open')}</a>`)}
      ${setting(t('App theme'), t('Select which app theme to display'), select('theme', t('App theme'), [['system', t('Use system setting')], ['light', t('Light')], ['dark', t('Dark')]]))}
      ${setting(t('Default temperature unit'), t('Unit used wherever a temperature is shown: the table’s display modes and the element pages'),
        select('unit', t('Default temperature unit'), [['celsius', t('Celsius')], ['fahrenheit', t('Fahrenheit')], ['kelvin', t('Kelvin')]]))}
      ${setting(t('Language'), t('The language of the website'),
        html`<select class="select-input" data-language aria-label="${t('Language')}">${site.languages.map(
          (l) => html`<option value="${l.code}" data-href="${site.basePath + l.prefix}" ${l.code === site.lang ? raw('selected') : ''}>${l.name}</option>`,
        )}</select>`)}
      ${setting(t('Usage Analytics'), t('The website collects no usage data, so there is nothing to turn off'), html`<span class="muted">${t('Off')}</span>`)}

      <h2 class="settings-header">${t('Personalization')}</h2>
      ${setting(t('Favorite Bar'), t('Personalise the favorite bar shown at the top of each element page'), html`<button class="btn" type="button" data-action="edit-favorites">${t('Customize')}</button>`,
        html`<p class="setting-summary muted small" data-fav-summary></p>`)}
      ${setting(t('Detail Card Order'), t('Customize the order of the cards on the element pages'),
        html`<button class="btn" type="button" data-action="reset-card-order">${t('Reset')}</button>`,
        html`<ol class="order-list" data-card-order>${DETAIL_CARDS.map(([id, label]) => html`<li data-card="${id}">
            <span class="order-label">${t(label)}</span>
            <button class="nav-btn" type="button" data-move="-1" aria-label="${t('Move {name} up', { name: t(label) })}">${raw(icon('chevron', 'icon chevron-up'))}</button>
            <button class="nav-btn" type="button" data-move="1" aria-label="${t('Move {name} down', { name: t(label) })}">${raw(icon('chevron', 'icon'))}</button>
          </li>`)}</ol>`)}
      ${setting(t('Navigation Pane'), t('Show the navigation pane expanded or compact on wide screens'),
        select('pane', t('Navigation Pane'), [['expanded', t('Expanded')], ['compact', t('Compact')]]))}

      <h2 class="settings-header">${t('Advanced')}</h2>
      ${setting(t('Offline Mode'), t('Disables loading of images: element photos, emission spectra and shell models'), toggle(t, 'offline', t('Offline Mode')))}
      ${setting(t('Enable Zoom in Tables'), t('Experimental: zoom buttons on the periodic table (also Ctrl + mouse wheel)'), toggle(t, 'tableZoom', t('Enable Zoom in Tables')))}
      ${setting(t('Clear Data'), t('Remove everything this website saved on this device: settings, notes, favorites and flashcard progress. Synced data stays in your account.'),
        html`<button class="btn" type="button" data-action="clear-data">${t('Clear')}</button>`)}

      <h2 class="settings-header">${t('About')}</h2>
      ${setting(t('Report Issue'), t('Report bugs on the website, or errors in the element data'),
        html`<div class="setting-buttons">${linkBtn(`${c.repos.web}/issues/new`, t('Issue'))}${linkBtn(`${c.dataRepo}/issues/new`, t('Data Issue'))}</div>`)}
      ${setting(t('Get Atomic for Android'), t('Download the app for your mobile devices to access all data everywhere'), linkBtn(c.storeLinks.android, t('Download for Android')))}
      ${setting(t('Get Desktop App'), t('Download the app for Windows'), linkBtn(c.storeLinks.windows, t('Download for Windows')))}
      ${setting('GitHub', t('Atomic’s open-source repositories'),
        html`<div class="setting-buttons">${linkBtn(c.repos.web, 'Web')}${linkBtn(c.repos.windows, 'Windows')}${linkBtn(c.repos.android, 'Android')}</div>`)}
      ${expander(t('Credits'), t('Credits to contributors'), html`<dl class="props">
        <div><dt>Giancarlo Mérida</dt><dd>${t('Translations for Spanish and Italian')}</dd></div>
        <div><dt>ElectroBoy10</dt><dd>${t('Translations for Afrikaans')}</dd></div></dl>`)}
      ${expander(t('Sources'), t('Where the data comes from'), html`<dl class="props">
        <div><dt>${t('Element data')}</dt><dd><a href="${c.dataRepo}">Atomic-Shared-Data</a>, ${t('shared with the Android and Windows apps')}</dd></div>
        <div><dt>Water and Wastewater Engineering</dt><dd>Mackenzie L. Davis</dd></div>
        <div><dt>Wikipedia, Wikimedia Commons</dt><dd>${t('Element descriptions and images')}</dd></div></dl>`)}
      ${expander(t('Licenses'), t('Licenses of works used by Atomic'), html`<dl class="props">
        <div><dt>Atomic - Periodic Table (web)</dt><dd><a href="${c.repos.web}">MIT License</a></dd></div>
        <div><dt>Wikipedia</dt><dd><a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></dd></div>
        <div><dt>Wikimedia Commons</dt><dd>${t('Images under the license on each file’s Commons page')}</dd></div>
        <div><dt>Firebase JavaScript SDK</dt><dd><a href="https://github.com/firebase/firebase-js-sdk/blob/main/LICENSE">Apache License 2.0</a></dd></div></dl>`)}
      <div class="card setting setting-info">
        <img src="${site.asset('favicon.svg')}" width="40" height="40" alt="">
        <div class="setting-text"><h3>${c.name}</h3><p>J.LINDEMANN</p></div>
        <span class="muted small">Web · ${t('built {date}', { date: builtOn })}</span>
      </div>
    </div>

    <dialog class="dialog" data-favorites-dialog aria-labelledby="fav-title">
      <form method="dialog" class="dialog-body">
        <h2 id="fav-title">${t('Select Favorite Properties')}</h2>
        <div class="fav-choices" data-fav-choices></div>
        <p class="muted small" data-fav-status></p>
        <div class="dialog-buttons">
          <button class="btn btn-accent" type="submit" value="save" data-action="save-favorites">${t('Save')}</button>
          <button class="btn" type="submit" value="cancel">${t('Cancel')}</button>
        </div>
      </form>
    </dialog>
    <script type="module" src="${site.asset('settings.js')}?v=${site.assetVersion}"></script>`,
  };
}
