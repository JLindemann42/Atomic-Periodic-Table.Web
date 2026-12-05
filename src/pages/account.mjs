// The user page, laid out as the Windows app's AccountPage.xaml: the picture with the plan badges beside it, then cards
// with rounded corners for Licenses, the account (status, user id, last synced, sign in / sign out), Usage Statistics
// as tiles, Share and Achievements. The page is static; account.js fills it in and sets data-state on .user-page.
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';

export const GOOGLE_G = `<svg class="icon" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>`;

/** A card title as in the Windows app: an accent icon and an accent SemiBold 18 px heading. */
export const cardTitle = (name, text, id) => html`<h2 class="win-card-title"${id ? raw(` id="${id}"`) : ''}>${raw(icon(name))}<span>${text}</span></h2>`;

const licenceRow = (platform, label) =>
  html`<div class="licence-row" data-licence="${platform}"><span class="licence-platform">${label}</span><span class="licence-value" data-licence-value>—</span></div>`;

export function accountPage(site) {
  const t = site.t;
  return {
    path: 'account/',
    title: t('User Page'),
    heading: t('User Page'),
    description: t('Your account: licences, usage statistics and achievements.'),
    noindex: true,
    bodyClass: 'page-account',
    body: html`
    <div class="user-page" data-account data-state="loading" aria-live="polite">

      <header class="user-head">
        <div class="avatar avatar-xl" data-avatar aria-hidden="true">${raw(icon('user'))}</div>
        <div class="user-head-text">
          <h2 class="user-name" data-user-name></h2>
          <p class="muted small" data-user-email></p>
          <div class="plan-badges" data-plan-badges></div>
        </div>
      </header>

      <section class="win-card licences" aria-labelledby="h-licences">
        ${cardTitle('key', t('Licenses'), 'h-licences')}
        <div class="licence-grid">
          ${licenceRow('web', 'Web')}
          ${licenceRow('windows', 'Windows')}
          ${licenceRow('android', 'Android')}
          <div class="licence-row licence-ultimate" data-licence-ultimate hidden>
            <span class="licence-platform">PRO+ Ultimate</span><span class="licence-value">${t('Owns PRO+ Ultimate')}</span>
          </div>
        </div>
        <div class="ultimate-offer" data-ultimate-offer>
          <p>${t('Unlock PRO+ on Android, Windows and the web with a single purchase. Make sure your notes, achievements and progress are with you on all devices!')}</p>
          <a class="btn btn-accent" href="${site.href('pro/')}" data-ultimate-btn>${t('Get PRO+ Ultimate')}</a>
        </div>
      </section>

      <section class="win-card account-box" aria-label="${t('Account')}">
        <p class="account-status" data-account-status></p>
        <p class="sync-status" data-sync-status hidden></p>
        <div class="uid-panel" data-show="signed-in">
          <span class="muted small">${t('Account ID')}</span>
          <button class="uid" type="button" data-action="copy-uid" title="${t('Copy Account ID')}" data-user-uid></button>
        </div>
        <p class="muted small" data-show="signed-in">${t('Last synced')}: <span data-last-synced>${t('Never')}</span></p>
        <div class="account-buttons">
          <span data-show="signed-out"><button class="btn btn-accent google-btn" type="button" data-action="sign-in">${raw(GOOGLE_G)}<span>${t('Login to sync data')}</span></button></span>
          <span data-show="signed-in"><button class="btn" type="button" data-action="sign-out">${raw(icon('signout'))}<span>${t('Sign out')}</span></button></span>
        </div>
        <p class="form-error" data-auth-error hidden></p>
        <p class="muted" data-show="unconfigured">${t('Signing in is not available yet.')}</p>
      </section>

      <section class="win-card" aria-labelledby="h-usage">
        ${cardTitle('stats', t('Usage Statistics'), 'h-usage')}
        <div class="stat-tiles" data-stat-tiles></div>
      </section>

      <section class="win-card share-card">
        <div>
          ${cardTitle('share', t('Share App'))}
          <p>${t('If you find the app useful, please share it with your friends and others!')}</p>
        </div>
        <button class="btn" type="button" data-action="share" data-share-url="${site.abs('')}">${t('Share')}</button>
      </section>

      <section class="win-card" aria-labelledby="h-achievements">
        ${cardTitle('trophy', t('Achievements'), 'h-achievements')}
        <ul class="achievement-list" role="list" data-achievements></ul>
      </section>

      <p class="muted small user-explain">${t('This must match the ID shown in the Android and Windows apps. If it differs, the devices are syncing to separate accounts.')}</p>
    </div>`,
  };
}
