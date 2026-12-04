// The PRO page (ProPage.xaml / Android ProActivity): plans, purchase boxes, feature comparison.
// Purchase boxes stay greyed out until a plan has a checkoutUrl in src/tiers.mjs. account.js marks the
// signed-in user's current plan.
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';
import { TIERS, FEATURES, HIGHLIGHTS, tierById } from '../tiers.mjs';

function planBox(site, tier) {
  const t = site.t;
  const open = Boolean(tier.checkoutUrl);
  const isFree = tier.id === 'free';
  const price = tier.price ? t(tier.price) : isFree ? t('Free') : t('Price to be announced');
  return html`<article class="plan card plan-${tier.id}${open || isFree ? '' : ' plan-closed'}" data-plan="${tier.id}" data-rank="${tier.rank}" aria-labelledby="plan-${tier.id}">
    ${tier.highlight ? html`<span class="plan-flag">${t(tier.highlight)}</span>` : ''}
    <h3 id="plan-${tier.id}">${t(tier.name)}</h3>
    <p class="plan-tagline">${t(tier.tagline)}</p>
    <p class="plan-price">${price}</p>
    <ul class="plan-points" role="list">${(tier.points || []).map((p) => html`<li>${raw(icon('check', 'icon'))}<span>${t(p)}</span></li>`)}</ul>
    <div class="plan-action">
      ${isFree
        ? html`<span class="btn btn-block" aria-disabled="true" data-plan-button>${t('Included')}</span>`
        : open
          ? html`<a class="btn btn-accent btn-block" href="${tier.checkoutUrl}" data-plan-button data-checkout>${t('Get {name}', { name: t(tier.name) })}</a>`
          : html`<button class="btn btn-block" type="button" disabled data-plan-button>${t('Coming soon')}</button>`}
    </div>
  </article>`;
}

const mark = (t, ok) => raw(ok ? `${icon('check', 'icon yes')}<span class="visually-hidden">${t('Included')}</span>` : `${icon('dash', 'icon no')}<span class="visually-hidden">${t('Not included')}</span>`);

export function proPage(site) {
  const t = site.t;
  const paid = TIERS.filter((tier) => tier.id !== 'free');
  const anyOpen = paid.some((tier) => tier.checkoutUrl);
  return {
    path: 'pro/',
    title: t('Atomic PRO, PRO+ and PRO+ Ultimate'),
    heading: t('PRO Version'),
    description: t('Get more out of Atomic - Periodic Table with PRO, PRO+ and PRO+ Ultimate: additional element data, tables, flashcards and sync.'),
    bodyClass: 'page-pro',
    body: html`
    <section class="pro-hero card">
      <div class="pro-hero-text">
        <h2>${t('Get more out of Atomic')}</h2>
        <p>${t('Atomic - Periodic Table is free and open source, made in Sweden in my spare time. Buying a PRO version supports its development and unlocks additional data and features.')}</p>
        <p>${t('Web PRO and Web PRO+ unlock the website. PRO bought in the Android or Windows app unlocks that app; PRO+ Ultimate unlocks PRO+ on Android, Windows and the web with one purchase.')}</p>
      </div>
      <div class="pro-hero-badges" aria-hidden="true">${paid.map((tier) => html`<span class="tier-badge tier-${tier.id}">${t(tier.name)}</span>`)}</div>
    </section>

    ${anyOpen ? '' : html`<p class="notice">${raw(icon('sparkle', 'icon'))}<span>${t("Purchases on the web open soon. Until then, Web PRO, Web PRO+ and PRO+ Ultimate can't be bought here.")}</span></p>`}

    <div class="plans" role="list">${TIERS.map((tier) => planBox(site, tier))}</div>

    <p class="account-hint" data-account-hint>
      <a href="${site.href('account/')}">${t('Sign in with your Google account to see your plan.')}</a>
    </p>

    <section class="pro-section" aria-labelledby="h-highlights">
      <h2 id="h-highlights">${t('Features of the PRO versions')}</h2>
      <div class="highlights">${HIGHLIGHTS.map((h) => html`<div class="card highlight"><h3>${t(h.title)}</h3><p>${t(h.text)}</p></div>`)}</div>
    </section>

    <section class="pro-section" aria-labelledby="h-compare">
      <h2 id="h-compare">${t('Compare plans')}</h2>
      <div class="table-wrap card">
        <table class="data-table compare">
          <thead><tr><th scope="col">${t('Feature')}</th>${TIERS.map((tier) => html`<th scope="col">${t(tier.name)}</th>`)}</tr></thead>
          <tbody>${FEATURES.map(
            (f) => html`<tr><th scope="row">${t(f.title)}${f.web === false ? html` <span class="soon">${t('Apps only')}</span>` : ''}</th>
              ${TIERS.map((tier) => html`<td>${mark(t, tier.rank >= tierById[f.tier].rank)}</td>`)}</tr>`,
          )}</tbody>
        </table>
      </div>
    </section>

    <section class="card pro-section" aria-labelledby="h-already">
      <h2 id="h-already">${t('Already bought PRO in the Android or Windows app?')}</h2>
      <p>${t('Each version belongs to the platform it was bought on, like PRO on Android and PRO on Windows. Sign in with the same Google account as in the app, and your user page shows which PRO version you have on each platform. PRO+ Ultimate is the one purchase that unlocks PRO+ everywhere, the website included.')}
      <a href="${site.href('account/')}">${t('User Page')}</a></p>
    </section>`,
  };
}
