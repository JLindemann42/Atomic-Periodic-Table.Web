// The PRO page, laid out as the Windows app's ProPage.xaml: three cards side by side (Free, PRO with the animated
// green-to-blue gradient border and "Most popular", PRO+ with "Most advanced"), PRO+ Ultimate as a full-width card
// below them, then "Compare features by versions". Purchase buttons say "Coming soon" until a plan has a
// checkoutUrl in src/tiers.mjs. account.js marks the signed-in user's current plan.
import { html, raw } from '../format.mjs';
import { TIERS, FEATURES, tierById } from '../tiers.mjs';
import { GOOGLE_G } from './account.mjs';

function action(site, tier, big = false) {
  const t = site.t;
  const cls = `btn btn-accent btn-block${big ? ' btn-large' : ''}`;
  if (tier.id === 'free') return html`<span class="${cls}" aria-disabled="true" data-plan-button>${t('Current Version')}</span>`;
  if (tier.checkoutUrl) return html`<a class="${cls}" href="${tier.checkoutUrl}" data-plan-button data-checkout>${t('Purchase')}</a>`;
  return html`<button class="${cls}" type="button" disabled data-plan-button>${t('Coming soon')}</button>`;
}

// The upgrade product, for someone who owns tier.upgrade.from: its link, price and button text, read by account.js.
const upgradeAttrs = (site, tier) =>
  tier.upgrade?.checkoutUrl
    ? raw(` data-upgrade-from="${tier.upgrade.from}" data-upgrade-url="${tier.upgrade.checkoutUrl}" data-upgrade-label="${site.t('Upgrade')}"${tier.upgrade.amountSek ? ` data-upgrade-sek="${tier.upgrade.amountSek}" data-upgrade-price="${sek(tier.upgrade.amountSek)}"` : ''}`)
    : '';

/** "15,00 kr": the Stripe price, as Swedish kronor. */
const sek = (amount) => new Intl.NumberFormat('sv-SE', { style: 'currency', currency: 'SEK' }).format(amount);

const price = (site, tier) => (tier.id === 'free' ? site.t('Free') : tier.amountSek ? sek(tier.amountSek) : '---');
// The SEK price, and an approximate amount in the visitor's currency beside it (filled in by account.js from rates.json).
const priceHtml = (site, tier) =>
  tier.amountSek
    ? html`<p class="plan-price" data-sek="${tier.amountSek}"><span data-price-sek>${price(site, tier)}</span> <span class="plan-local" data-price-local></span></p>`
    : html`<p class="plan-price">${price(site, tier)}</p>`;

function planCard(site, tier) {
  const t = site.t;
  return html`<article class="plan plan-${tier.id}" data-plan="${tier.id}" data-rank="${tier.rank}"${upgradeAttrs(site, tier)} aria-labelledby="plan-${tier.id}">
    <div class="plan-body">
      <h2 id="plan-${tier.id}">${t(tier.title || tier.name)}</h2>
      <p class="plan-tagline">${t(tier.tagline)}</p>
      ${priceHtml(site, tier)}
      ${action(site, tier)}
      <ul class="plan-points" role="list">${tier.points.map((p) => html`<li>${t(p)}</li>`)}</ul>
    </div>
    ${tier.highlight ? html`<span class="plan-flag">${t(tier.highlight)}</span>` : ''}
  </article>`;
}

function ultimateCard(site, tier) {
  const t = site.t;
  return html`<article class="plan plan-ultimate" data-plan="${tier.id}" data-rank="${tier.rank}"${upgradeAttrs(site, tier)} aria-labelledby="plan-${tier.id}">
    <div class="ultimate-text">
      <h2 id="plan-${tier.id}">${t(tier.name)}</h2>
      <p class="ultimate-desc">${t(tier.tagline)}</p>
      <ul class="ultimate-points" role="list">${tier.points.map((p) => html`<li>${t(p)}</li>`)}</ul>
    </div>
    <div class="ultimate-buy">
      ${priceHtml(site, tier)}
      ${action(site, tier, true)}
    </div>
    ${tier.highlight ? html`<span class="plan-flag">${t(tier.highlight)}</span>` : ''}
  </article>`;
}

// The comparison table's columns, as in Windows: Free, PRO and PRO+ (PRO+ Ultimate is PRO+ everywhere).
const COLUMNS = ['free', 'pro', 'pro_plus'];
const mark = (t, ok) => raw(ok ? `<span aria-hidden="true">✅</span><span class="visually-hidden">${t('Included')}</span>` : `<span aria-hidden="true">❌</span><span class="visually-hidden">${t('Not included')}</span>`);

export function proPage(site) {
  const t = site.t;
  const [free, pro, proPlus, ultimate] = ['free', 'pro', 'pro_plus', 'pro_plus_ultimate'].map((id) => tierById[id]);
  return {
    path: 'pro/',
    title: t('Atomic PRO, PRO+ and PRO+ Ultimate'),
    heading: t('PRO Version'),
    description: t('Get more out of Atomic - Periodic Table with PRO, PRO+ and PRO+ Ultimate: additional element data, tables, flashcards and sync.'),
    bodyClass: 'page-pro',
    body: html`
    <div class="pro-page">
      <div class="plans" role="list">${[free, pro, proPlus].map((tier) => planCard(site, tier))}</div>
      ${ultimateCard(site, ultimate)}

      <!-- Shown when Purchase is clicked while signed out: a purchase is registered in the buyer's account. -->
      <dialog class="dialog" data-signin-dialog aria-labelledby="signin-title">
        <form method="dialog" class="dialog-body">
          <h2 id="signin-title">${t('Sign in to buy')}</h2>
          <p>${t('Your purchase is saved to your Google account, so it unlocks the website wherever you sign in. Sign in first, then you continue to the payment.')}</p>
          <p class="form-error" data-auth-error hidden></p>
          <div class="dialog-buttons">
            <button class="btn" type="submit" value="cancel">${t('Cancel')}</button>
            <button class="btn btn-accent google-btn" type="button" data-action="sign-in-checkout">${raw(GOOGLE_G)}<span>${t('Sign in with Google')}</span></button>
          </div>
        </form>
      </dialog>

      <p class="account-hint" data-account-hint>
        <a href="${site.href('account/')}">${t('Sign in with your Google account to see your plan.')}</a>
      </p>

      <section class="pro-compare" aria-labelledby="h-compare">
        <h2 id="h-compare">${t('Compare features by versions')}</h2>
        <p class="pro-compare-sub">${t('Easily compare the different features of different versions')}</p>
        <table class="feature-table">
          <thead><tr><th scope="col">${t('Feature')}</th><th scope="col">${t('Free')}</th><th scope="col">PRO</th><th scope="col">PRO+</th></tr></thead>
          <tbody>${FEATURES.map(
            (f) => html`<tr><th scope="row">${t(f.title)}${f.web === false ? html` <span class="soon">${t('Apps only')}</span>` : ''}</th>
              ${COLUMNS.map((id) => html`<td>${mark(t, tierById[id].rank >= tierById[f.tier].rank)}</td>`)}</tr>`,
          )}</tbody>
        </table>
      </section>

      <section class="pro-already" aria-labelledby="h-already">
        <h2 id="h-already">${t('Already bought PRO in the Android or Windows app?')}</h2>
        <p>${t('Each version belongs to the platform it was bought on, like PRO on Android and PRO on Windows. Sign in with the same Google account as in the app, and your user page shows which PRO version you have on each platform. PRO+ Ultimate is the one purchase that unlocks PRO+ everywhere, the website included.')}
        <a href="${site.href('account/')}">${t('User Page')}</a></p>
      </section>
    </div>`,
  };
}
