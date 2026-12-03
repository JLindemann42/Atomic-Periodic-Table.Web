// The user page, laid out like the Android app's UserActivity (activity_user.xml):
// photo and name, Licenses per platform with PRO+ Ultimate, Usage Statistics, Rate / Share, Achievements,
// Account (sync status, Account ID, last synced) and Sign out.
// The page is static; account.js fills it in and sets data-state on .user-page.
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';

const GOOGLE_G = `<svg class="icon" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>`;

const licenceRow = (platform, label) =>
  html`<div class="licence-row" data-licence="${platform}"><span class="licence-platform">${label}</span><span class="licence-value" data-licence-value>—</span></div>`;

export function accountPage(site) {
  return {
    path: 'account/',
    title: 'User Page',
    heading: 'User Page',
    description: `Your ${site.config.name} account: licences, usage statistics and achievements.`,
    noindex: true,
    bodyClass: 'page-account',
    body: html`
    <div class="user-page" data-account data-state="loading" aria-live="polite">

      <header class="user-hero">
        <div class="avatar avatar-xl" data-avatar aria-hidden="true">${raw(icon('user'))}</div>
        <h2 class="user-name" data-user-name>User Page</h2>
        <p class="muted small" data-user-email></p>
        <div data-show="signed-out">
          <button class="btn btn-accent google-btn" type="button" data-action="sign-in">${raw(GOOGLE_G)}<span>Login to sync data</span></button>
          <p class="form-error" data-auth-error hidden></p>
        </div>
        <p class="muted" data-show="unconfigured">Signing in is not available yet.</p>
      </header>

      <h3 class="section-title">Licenses</h3>
      <section class="card licences" aria-label="Licenses">
        ${licenceRow('android', 'Android')}
        ${licenceRow('windows', 'Windows')}
        ${licenceRow('web', 'Web')}
        <div class="licence-row licence-ultimate" data-licence-ultimate hidden>
          <span class="licence-platform">PRO+ Ultimate</span><span class="licence-value">Owns PRO+ Ultimate</span>
        </div>
        <div class="ultimate-offer" data-ultimate-offer>
          <p>Unlock PRO+ on Android, Windows and the web with a single purchase. Make sure your notes, achievements and progress are with you on all devices!</p>
          <a class="btn" href="${site.href('pro/')}" data-ultimate-btn>Get PRO+ Ultimate</a>
        </div>
      </section>

      <h3 class="section-title">Usage Statistics</h3>
      <section class="card usage" aria-label="Usage Statistics">
        <div class="usage-stat"><span class="usage-n" data-stat="elementsOpened">0</span><span>Elements opened</span></div>
        <div class="usage-stat"><span class="usage-n" data-stat="calculations">0</span><span>Calculations</span></div>
        <div class="usage-stat"><span class="usage-n" data-stat="searches">0</span><span>Searches</span></div>
      </section>

      <div class="user-actions">
        <section class="card">
          <h4>Rate App</h4>
          <p>Let us know what you think of the app, by rating it on the Play Store!</p>
          <p class="card-end"><a class="btn" href="${site.config.storeLinks.android}" rel="noopener" target="_blank">Rate</a></p>
        </section>
        <section class="card">
          <h4>Share App</h4>
          <p>If you find the app useful, please share it with your friends and others!</p>
          <p class="card-end"><button class="btn" type="button" data-action="share" data-share-url="${site.abs('')}">Share</button></p>
        </section>
      </div>

      <h3 class="section-title">Achievements</h3>
      <section class="card achievements" aria-label="Achievements">
        <ul class="achievement-list" role="list" data-achievements></ul>
      </section>

      <h3 class="section-title">Account</h3>
      <section class="card account-box" aria-label="Account">
        <p class="sync-status" data-sync-status hidden></p>
        <button class="licence-row uid-row" type="button" data-action="copy-uid" title="Copy Account ID">
          <span class="licence-platform">Account ID</span>
          <span class="licence-value uid" data-user-uid>Not signed in</span>
        </button>
        <p class="muted small">This must match the ID shown in the Android and Windows apps. If it differs, the devices are syncing to separate accounts.</p>
        <div class="licence-row"><span class="licence-platform">Last synced</span><span class="licence-value" data-last-synced>Never</span></div>
      </section>

      <p class="signout" data-show="signed-in">
        <button class="btn" type="button" data-action="sign-out">${raw(icon('signout'))}<span>Sign out</span></button>
      </p>
    </div>`,
  };
}
