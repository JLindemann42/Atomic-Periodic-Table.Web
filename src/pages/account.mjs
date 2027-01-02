// The user page, laid out as the Windows app's AccountPage.xaml: the picture with the plan badges beside it, then cards
// with rounded corners for Licenses, the account (status, user id, last synced, sign in / sign out), Usage Statistics
// as tiles, Share and Achievements. The page is static; account.js fills it in and sets data-state on .user-page.
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';

const GOOGLE_G = `<svg class="icon" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>`;

const MICROSOFT_LOGO = `<svg class="icon" viewBox="0 0 21 21" width="18" height="18" aria-hidden="true"><path fill="#F25022" d="M1 1h9v9H1z"/><path fill="#7FBA00" d="M11 1h9v9h-9z"/><path fill="#00A4EF" d="M1 11h9v9H1z"/><path fill="#FFB900" d="M11 11h9v9h-9z"/></svg>`;
const APPLE_LOGO = `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>`;

/** The three ways to sign in, one as easy to choose as the other. account.js reads which one from data-provider. */
export const signInButtons = (t, action) => html`
        <div class="signin-buttons">
          <button class="btn signin-btn" type="button" data-action="${action}" data-provider="google.com">${raw(GOOGLE_G)}<span>${t('Sign in with Google')}</span></button>
          <button class="btn signin-btn" type="button" data-action="${action}" data-provider="microsoft.com">${raw(MICROSOFT_LOGO)}<span>${t('Sign in with Microsoft')}</span></button>
          <button class="btn signin-btn" type="button" data-action="${action}" data-provider="apple.com">${raw(APPLE_LOGO)}<span>${t('Sign in with Apple')}</span></button>
          <p class="muted small">${t('Sign in the same way on all your devices. Apple, Google and Microsoft can give you separate accounts.')}</p>
        </div>`;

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
          ${licenceRow('ios', 'iOS / macOS')}
          <div class="licence-row licence-ultimate" data-licence-ultimate hidden>
            <span class="licence-platform">PRO+ Ultimate</span><span class="licence-value">${t('Owns PRO+ Ultimate')}</span>
          </div>
        </div>
        <div class="ultimate-offer" data-ultimate-offer>
          <p>${t('Unlock PRO+ on Android, Windows, iOS, macOS and the web with a single purchase. Make sure your notes, achievements and progress are with you on all devices!')}</p>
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
          <span data-show="signed-out">${signInButtons(t, 'sign-in')}</span>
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
