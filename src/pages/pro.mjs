// The PRO page (ProPage.xaml / Android ProActivity): plans, purchase boxes, feature comparison.
// Purchase boxes stay greyed out until a plan has a checkoutUrl in src/tiers.mjs. account.js marks the
// signed-in user's current plan.
import { html, raw } from '../format.mjs';
import { icon } from '../icons.mjs';
import { TIERS, FEATURES, HIGHLIGHTS, tierById } from '../tiers.mjs';

const planPoints = (t) => t.points || [];

function planBox(site, t) {
  const open = Boolean(t.checkoutUrl);
  const isFree = t.id === 'free';
  const price = t.price || (isFree ? 'Free' : 'Price to be announced');
  return html`<article class="plan card plan-${t.id}${open || isFree ? '' : ' plan-closed'}" data-plan="${t.id}" data-rank="${t.rank}" aria-labelledby="plan-${t.id}">
    ${t.highlight ? html`<span class="plan-flag">${t.highlight}</span>` : ''}
    <h3 id="plan-${t.id}">${t.name}</h3>
    <p class="plan-tagline">${t.tagline}</p>
    <p class="plan-price">${price}</p>
    <ul class="plan-points" role="list">${planPoints(t).map((p) => html`<li>${raw(icon('check', 'icon'))}<span>${p}</span></li>`)}</ul>
    <div class="plan-action">
      ${isFree
        ? html`<span class="btn btn-block" aria-disabled="true" data-plan-button>Included</span>`
        : open
          ? html`<a class="btn btn-accent btn-block" href="${t.checkoutUrl}" data-plan-button data-checkout>Get ${t.name}</a>`
          : html`<button class="btn btn-block" type="button" disabled data-plan-button>Coming soon</button>`}
    </div>
  </article>`;
}

const mark = (ok) => raw(ok ? `${icon('check', 'icon yes')}<span class="visually-hidden">Included</span>` : `${icon('dash', 'icon no')}<span class="visually-hidden">Not included</span>`);

export function proPage(site) {
  const paid = TIERS.filter((t) => t.id !== 'free');
  const anyOpen = paid.some((t) => t.checkoutUrl);
  return {
    path: 'pro/',
    title: 'Atomic PRO, PRO+ and PRO+ Ultimate',
    heading: 'PRO Version',
    description: 'Get more out of Atomic - Periodic Table with PRO, PRO+ and PRO+ Ultimate: additional element data, tables, flashcards and sync.',
    bodyClass: 'page-pro',
    body: html`
    <section class="pro-hero card">
      <div class="pro-hero-text">
        <h2>Get more out of Atomic</h2>
        <p>Atomic - Periodic Table is free and open source, made in Sweden in my spare time. Buying a PRO version
        supports its development and unlocks additional data and features.</p>
        <p>Web PRO and Web PRO+ unlock the website. PRO bought in the Android or Windows app unlocks that app; PRO+ Ultimate
        unlocks PRO+ on Android, Windows and the web with one purchase.</p>
      </div>
      <div class="pro-hero-badges" aria-hidden="true">${paid.map((t) => html`<span class="tier-badge tier-${t.id}">${t.name}</span>`)}</div>
    </section>

    ${anyOpen ? '' : html`<p class="notice">${raw(icon('sparkle', 'icon'))}<span>Purchases on the web open soon. Until then, Web PRO, Web PRO+ and PRO+ Ultimate can't be bought here.</span></p>`}

    <div class="plans" role="list">${TIERS.map((t) => planBox(site, t))}</div>

    <p class="account-hint" data-account-hint>
      <a href="${site.href('account/')}">Sign in</a> with your Google account to see your plan.
    </p>

    <section class="pro-section" aria-labelledby="h-highlights">
      <h2 id="h-highlights">Features of the PRO versions</h2>
      <div class="highlights">${HIGHLIGHTS.map((h) => html`<div class="card highlight"><h3>${h.title}</h3><p>${h.text}</p></div>`)}</div>
    </section>

    <section class="pro-section" aria-labelledby="h-compare">
      <h2 id="h-compare">Compare plans</h2>
      <div class="table-wrap card">
        <table class="data-table compare">
          <thead><tr><th scope="col">Feature</th>${TIERS.map((t) => html`<th scope="col">${t.name}</th>`)}</tr></thead>
          <tbody>${FEATURES.map(
            (f) => html`<tr><th scope="row">${f.title}${f.web === false ? raw(' <span class="soon">Apps only</span>') : ''}</th>
              ${TIERS.map((t) => html`<td>${mark(t.rank >= tierById[f.tier].rank)}</td>`)}</tr>`,
          )}</tbody>
        </table>
      </div>
    </section>

    <section class="card pro-section" aria-labelledby="h-already">
      <h2 id="h-already">Already bought PRO in the Android or Windows app?</h2>
      <p>Each version belongs to the platform it was bought on, like PRO on Android and PRO on Windows. Sign in with
      the same Google account as in the app, and your <a href="${site.href('account/')}">user page</a> shows which PRO
      version you have on each platform. PRO+ Ultimate is the one purchase that unlocks PRO+ everywhere, the website
      included.</p>
    </section>`,
  };
}
