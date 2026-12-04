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

/** Element page cards, in the order the Windows details page shows them. The ids are the cards' element ids. */
export const DETAIL_CARDS = [
  ['properties', 'Properties'], ['temperatures', 'Temperatures'], ['atomic', 'Atomic Properties'],
  ['electromagnetic', 'Electromagnetic Properties'], ['thermodynamic', 'Thermodynamic Properties'],
  ['nuclear', 'Nuclear Properties'], ['hardness', 'Hardness Properties'], ['additional', 'Additional Properties'],
  ['abundance', 'Abundance'], ['hazard', 'Hazard of Materials (NFPA 704)'], ['grid', 'Grid Properties'],
  ['others', 'Others'], ['spectrum', 'Emission Spectrum'], ['model', 'Electron Shell Model'],
];

const setting = (title, desc, control, extra = '') => html`<div class="card setting">
    <div class="setting-text"><h3>${title}</h3><p>${desc}</p></div>
    <div class="setting-control">${control}</div>${extra}
  </div>`;

const select = (key, label, options) => html`<select class="select-input" data-setting="${key}" aria-label="${label}">
    ${options.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select>`;

const toggle = (key, label) => html`<label class="toggle"><input type="checkbox" role="switch" data-setting="${key}" aria-label="${label}">
    <span class="toggle-track" aria-hidden="true"></span><span class="toggle-state" data-toggle-state>Off</span></label>`;

const linkBtn = (href, text) => html`<a class="btn" href="${href}" target="_blank" rel="noopener">${text} ${raw(icon('external', 'icon icon-inline'))}</a>`;

/** An expander card, like Android's Credits / Sources / Licenses pages. */
const expander = (title, desc, body) => html`<details class="card setting setting-expander">
    <summary><div class="setting-text"><h3>${title}</h3><p>${desc}</p></div>${raw(icon('chevron', 'icon chevron'))}</summary>
    <div class="setting-more">${body}</div>
  </details>`;

export function settingsPage(site) {
  const c = site.config;
  const builtOn = new Date().toISOString().slice(0, 10);
  return {
    path: 'settings/',
    title: 'Settings',
    description: `Settings for ${c.name}: theme, temperature unit, language, favorite bar, card order and more.`,
    noindex: true,
    bodyClass: 'page-settings',
    body: html`<div class="settings-page">
      <h2 class="settings-header">General</h2>
      ${setting('User Page', 'Sign in, memberships and sync for notes and progress', html`<a class="btn" href="${site.href('account/')}">Open</a>`)}
      ${setting('App theme', 'Select which app theme to display', select('theme', 'App theme', [['system', 'Use system setting'], ['light', 'Light'], ['dark', 'Dark']]))}
      ${setting('Default temperature unit', 'Unit used wherever a temperature is shown: the table’s display modes and the element pages',
        select('unit', 'Default temperature unit', [['celsius', 'Celsius'], ['fahrenheit', 'Fahrenheit'], ['kelvin', 'Kelvin']]))}
      ${setting('Language', 'Element names and descriptions. The rest of the website is in English for now.', select('lang', 'Language', c.languages))}
      ${setting('Usage Analytics', 'The website collects no usage data, so there is nothing to turn off', html`<span class="muted">Off</span>`)}

      <h2 class="settings-header">Personalization</h2>
      ${setting('Favorite Bar', 'Personalise the favorite bar shown at the top of each element page', html`<button class="btn" type="button" data-action="edit-favorites">Customize</button>`,
        html`<p class="setting-summary muted small" data-fav-summary></p>`)}
      ${setting('Detail Card Order', 'Customize the order of the cards on the element pages',
        html`<button class="btn" type="button" data-action="reset-card-order">Reset</button>`,
        html`<ol class="order-list" data-card-order>${DETAIL_CARDS.map(([id, label]) => html`<li data-card="${id}">
            <span class="order-label">${label}</span>
            <button class="nav-btn" type="button" data-move="-1" aria-label="${`Move ${label} up`}">${raw(icon('chevron', 'icon chevron-up'))}</button>
            <button class="nav-btn" type="button" data-move="1" aria-label="${`Move ${label} down`}">${raw(icon('chevron', 'icon'))}</button>
          </li>`)}</ol>`)}
      ${setting('Navigation Pane', 'Show the navigation pane expanded or compact on wide screens',
        select('pane', 'Navigation pane', [['expanded', 'Expanded'], ['compact', 'Compact']]))}

      <h2 class="settings-header">Advanced</h2>
      ${setting('Offline Mode', 'Disables loading of images: element photos, emission spectra and shell models', toggle('offline', 'Offline Mode'))}
      ${setting('Enable Zoom in Tables', 'Experimental: zoom buttons on the periodic table (also Ctrl + mouse wheel)', toggle('tableZoom', 'Enable Zoom in Tables'))}
      ${setting('Clear Data', 'Remove everything this website saved on this device: settings, notes, favorites and flashcard progress. Synced data stays in your account.',
        html`<button class="btn" type="button" data-action="clear-data">Clear</button>`)}

      <h2 class="settings-header">About</h2>
      ${setting('Report Issue', 'Report bugs on the website, or errors in the element data',
        html`<div class="setting-buttons">${linkBtn(`${c.repos.web}/issues/new`, 'Issue')}${linkBtn(`${c.dataRepo}/issues/new`, 'Data Issue')}</div>`)}
      ${setting('Get Atomic for Android', 'Download the app for your mobile devices to access all data everywhere', linkBtn(c.storeLinks.android, 'Download for Android'))}
      ${setting('Get Desktop App', 'Download the app for Windows', linkBtn(c.storeLinks.windows, 'Download for Windows'))}
      ${setting('GitHub', 'Atomic’s open-source repositories',
        html`<div class="setting-buttons">${linkBtn(c.repos.web, 'Web')}${linkBtn(c.repos.windows, 'Windows')}${linkBtn(c.repos.android, 'Android')}</div>`)}
      ${expander('Credits', 'Credits to contributors', html`<dl class="props">
        <div><dt>Giancarlo Mérida</dt><dd>Translations for Spanish and Italian</dd></div>
        <div><dt>ElectroBoy10</dt><dd>Translations for Afrikaans</dd></div></dl>`)}
      ${expander('Sources', 'Where the data comes from', html`<dl class="props">
        <div><dt>Element data</dt><dd><a href="${c.dataRepo}">Atomic-Shared-Data</a>, shared with the Android and Windows apps</dd></div>
        <div><dt>Water and Wastewater Engineering</dt><dd>Mackenzie L. Davis</dd></div>
        <div><dt>Wikipedia and Wikimedia Commons</dt><dd>Element descriptions and images</dd></div></dl>`)}
      ${expander('Licenses', 'Licenses of works used by Atomic', html`<dl class="props">
        <div><dt>Atomic - Periodic Table (web)</dt><dd><a href="${c.repos.web}">MIT License</a></dd></div>
        <div><dt>Wikipedia</dt><dd>Text under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></dd></div>
        <div><dt>Wikimedia Commons</dt><dd>Images under the license on each file’s Commons page</dd></div>
        <div><dt>Firebase JavaScript SDK</dt><dd><a href="https://github.com/firebase/firebase-js-sdk/blob/main/LICENSE">Apache License 2.0</a></dd></div></dl>`)}
      <div class="card setting setting-info">
        <img src="${site.href('assets/favicon.svg')}" width="40" height="40" alt="">
        <div class="setting-text"><h3>${c.name}</h3><p>J.LINDEMANN</p></div>
        <span class="muted small">Web · built ${builtOn}</span>
      </div>
    </div>

    <dialog class="dialog" data-favorites-dialog aria-labelledby="fav-title">
      <form method="dialog" class="dialog-body">
        <h2 id="fav-title">Select Favorite Properties</h2>
        <div class="fav-choices" data-fav-choices></div>
        <p class="muted small" data-fav-status></p>
        <div class="dialog-buttons">
          <button class="btn btn-accent" type="submit" value="save" data-action="save-favorites">Save</button>
          <button class="btn" type="submit" value="cancel">Cancel</button>
        </div>
      </form>
    </dialog>
    <script type="module" src="${site.href('assets/settings.js')}?v=${site.assetVersion}"></script>`,
  };
}
