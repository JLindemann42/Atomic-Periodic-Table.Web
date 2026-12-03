// The user page (Android UserActivity): sign in with Google, plan badge, synced progress, sign out.
// The page is static; account.js shows the section that matches the state (data-state on .account).
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';

export function accountPage(site) {
  return {
    path: 'account/',
    title: 'Account',
    heading: 'User Page',
    description: `Sign in to ${site.config.name} to see your plan and synced progress.`,
    noindex: true,
    bodyClass: 'page-account',
    body: html`
    <div class="account" data-account data-state="loading" aria-live="polite">

      <section class="card account-panel" data-show="loading">
        <p class="muted">Loading your account…</p>
      </section>

      <section class="card account-panel" data-show="unconfigured">
        <h2>Accounts are not available yet</h2>
        <p>Signing in on the web is being set up. Everything else on the site works without an account.</p>
      </section>

      <section class="card account-panel signin" data-show="signed-out">
        <div class="avatar avatar-lg" aria-hidden="true">${raw(icon('user'))}</div>
        <h2>Sign in to Atomic</h2>
        <p>Use the same Google account as in the Android app to see your plan and synced progress.
        Signing in is free; PRO features need a PRO plan.</p>
        <button class="btn btn-accent google-btn" type="button" data-action="sign-in">
          <svg class="icon" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>
          <span>Sign in with Google</span>
        </button>
        <p class="form-error" data-auth-error hidden></p>
      </section>

      <div class="account-grid" data-show="signed-in">
        <section class="card profile">
          <div class="avatar avatar-lg" data-avatar aria-hidden="true">${raw(icon('user'))}</div>
          <div class="profile-text">
            <h2 data-user-name>Signed in</h2>
            <p class="muted" data-user-email></p>
            <span class="tier-badge" data-tier-badge>NON-PRO</span>
          </div>
          <button class="btn" type="button" data-action="sign-out">${raw(icon('signout'))}<span>Sign out</span></button>
        </section>

        <section class="card">
          <h2>Your plan</h2>
          <p class="your-plan"><strong data-tier-name>Free</strong></p>
          <p class="muted" data-tier-text>You're on the free version.</p>
          <ul class="membership-list" role="list" data-memberships></ul>
          <p><a class="btn" href="${site.href('pro/')}" data-upgrade-link>See PRO plans</a></p>
        </section>

        <section class="card">
          <h2>Synced progress</h2>
          <div data-progress>
            <p class="muted">Loading…</p>
          </div>
        </section>

        <section class="card sync-card">
          <h2>Sync</h2>
          <p class="muted small" data-sync-eligibility></p>
          <dl class="props sync-list" data-sync-list></dl>
          <p class="sync-actions">
            <button class="btn" type="button" data-action="sync-now">Sync now</button>
            <span class="muted small" data-sync-status></span>
          </p>
        </section>

        <section class="card">
          <h2>Account ID</h2>
          <p class="muted">Include this if you contact support about your plan.</p>
          <p class="uid-row"><code data-user-uid></code>
            <button class="btn btn-small" type="button" data-action="copy-uid">${raw(icon('copy'))}<span>Copy</span></button></p>
        </section>
      </div>
    </div>`,
  };
}
