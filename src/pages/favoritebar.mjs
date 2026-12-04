// The Favorite Bar page, as the Android app's FavoritePageActivity (activity_favorite_settings_page.xml): the
// properties that can be pinned above an element's overview, a checkbox each, in sections (General, Temperatures,
// Atomic Properties…). The choice is the same favorite bar the element pages' pencil edits, saved on the device
// and synced for PRO users (users/{uid}.favoriteBar); assets/favoritebar.js runs the page.
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';
import { FAVORITE_PROPERTIES, FAVORITE_GROUPS } from '../favorites.mjs';

export function favoriteBarPage(site) {
  const t = site.t;
  const byKey = Object.fromEntries(FAVORITE_PROPERTIES.map((p) => [p.key, p]));
  return {
    path: 'settings/favorite-bar/',
    title: t('Favorite Bar'),
    heading: t('Favorite Bar'),
    description: t('Personalise the favorite bar shown at the top of each element page'),
    noindex: true,
    navKey: 'settings/',
    bodyClass: 'page-favorite-bar',
    breadcrumbs: [
      { label: t('Settings'), path: 'settings/' },
      { label: t('Favorite Bar'), path: 'settings/favorite-bar/' },
    ],
    body: html`<div class="favbar-page" data-favbar-page>
      <p class="muted favbar-intro">${t('Personalise the favorite bar shown at the top of each element page')}</p>
      <p class="muted small" data-fav-status></p>
      <div class="favbar-groups">${FAVORITE_GROUPS.map(
        ([title, keys]) => html`<section class="card favbar-group">
          <h2 class="tool-title">${t(title)}</h2>
          <ul class="favbar-list" role="list">${keys.map((k) => {
            const p = byKey[k];
            return html`<li><label class="fav-choice${p.pro ? ' pro' : ''}"><input type="checkbox" value="${k}" data-fav-key${p.pro ? raw(' data-pro') : ''}>
              <span>${t(p.label)}</span>${p.pro ? html`<span class="tier-badge tier-pro">PRO</span>` : ''}</label></li>`;
          })}</ul>
        </section>`,
      )}</div>
      <p><button class="btn" type="button" data-action="reset-favorites">${raw(icon('back'))}<span>${t('Reset')}</span></button></p>
    </div>
    <script type="module" src="${site.asset('favoritebar.js')}?v=${site.assetVersion}"></script>`,
  };
}
