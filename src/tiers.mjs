import { _t } from './i18n.mjs';

// Plans and what each one includes. The PRO page, the account page and the PRO gates on element pages
// all read from here. Which plan a user has comes from the apps' shared account data, see src/static/sync.js.
//
// Purchases on the website go through Stripe. Each plan names its Stripe product (`stripe.product`, from the Stripe
// dashboard) and the Payment Link that sells it (`checkoutUrl`, https://buy.stripe.com/...). A plan without a
// checkoutUrl says "Coming soon". `upgrade` is the cheaper product for someone who already owns the plan below
// (`from`): Web PRO -> Web PRO+, and PRO+ (on any platform) -> PRO+ Ultimate; the PRO page offers it instead.
// The account ID goes to Stripe as client_reference_id, so the payment can be matched to the account.
//
// After payment, each Payment Link redirects to https://atomic.jlindemann.se/account/?purchased=<purchaseKey>
// &session_id={CHECKOUT_SESSION_ID}. The website then registers the purchase in users/{uid}.entitlements, as the apps
// register theirs: "web" = "pro" | "pro+", and "ultimate" = true (src/static/account.js, recordPurchase).

export const TIERS = [
  {
    id: 'free',
    rank: 0,
    name: _t('Free'),
    badge: 'NON-PRO',
    title: _t('Free Version'),
    tagline: _t('Perfect for basic access.'),
    points: [_t('Element Overview'), _t('Isotopes'), _t('Dictionary')],
    price: _t('Free'),
    checkoutUrl: null,
  },
  {
    id: 'pro',
    rank: 1,
    name: _t('Web PRO'),
    badge: 'WEB PRO',
    tagline: _t('Unlock advanced data.'),
    points: [_t('All Free features'), _t('Additional Tables'), _t('Additional Features')],
    highlight: _t('Most popular'),
    amountSek: 15, // Stripe price (SEK); the PRO page adds an approximate local amount
    checkoutUrl: 'https://buy.stripe.com/dRm6oG0Xzges03vd4MbII01', // Payment Link plink_1UjPg2CC0TZEYHGoKCMrUmdM
    stripe: { product: 'prod_VklrwvhSEIsrDc', purchaseKey: 'pro' }, // "Atomic PRO"
    // Store products that grant this plan in the apps (for linking app purchases to accounts later).
    storeIds: { android: 'pro_version', windows: '9NMMDNZHJKP4' },
  },
  {
    id: 'pro_plus',
    rank: 2,
    name: _t('Web PRO+'),
    badge: 'WEB PRO+',
    tagline: _t('Everything in Web PRO, plus more flashcards and early access.'),
    points: [_t('All PRO features'), _t('Additional flashcards and lives'), _t('Early access to DEV features')],
    highlight: _t('Most advanced'),
    amountSek: 25,
    checkoutUrl: 'https://buy.stripe.com/28EeVcfStges03v3ucbII02', // Payment Link plink_1UjPhJCC0TZEYHGo9u6vCH2x
    stripe: { product: 'prod_VklrCLxU465gSx', purchaseKey: 'pro_plus' }, // "Atomic PRO+"
    // "Atomic PRO+ Upgrade": Web PRO -> Web PRO+ (Payment Link plink_1UjPhhCC0TZEYHGohMTgi0QU)
    upgrade: { from: 'pro', product: 'prod_VklrtVDjtaEw2R', purchaseKey: 'pro_plus_upgrade', amountSek: 9.99, checkoutUrl: 'https://buy.stripe.com/aFa5kC49LgesaI97KsbII03' },
    storeIds: { android: ['pro_version_plus', 'pro_version_plus_upgrade'], windows: ['9N506D1VGBPL', '9MTF8DGJ688J'] },
  },
  {
    id: 'pro_plus_ultimate',
    rank: 3,
    name: _t('PRO+ Ultimate'),
    badge: 'PRO+ ULTIMATE',
    tagline: _t('PRO+ on Android, Windows, iOS, macOS and the web, with a single purchase.'),
    points: [_t('PRO+ on the web'), _t('PRO+ in the Android app'), _t('PRO+ in the Windows app'), _t('PRO+ in the iOS and macOS apps'), _t('Notes, achievements and progress on all your devices')], // add Ultimate-only features here
    highlight: _t('All platforms'),
    amountSek: 59.99,
    checkoutUrl: 'https://buy.stripe.com/7sY7sKgWx9Q48A19SAbII04', // Payment Link plink_1UjPiqCC0TZEYHGoumjbhZxA
    stripe: { product: 'prod_VklrVVygvFikar', purchaseKey: 'ultimate' }, // "Atomic PRO+ Ultimate"
    // "Atomic PRO+ Ultimate Upgrade": PRO+ on any platform -> PRO+ Ultimate (Payment Link plink_1UjPjwCC0TZEYHGo7s3OpaJu)
    upgrade: { from: 'pro_plus', product: 'prod_Vkls4LTl6r4p4T', purchaseKey: 'ultimate_upgrade', amountSek: 25, checkoutUrl: 'https://buy.stripe.com/14AbJ049L6DS3fH1m4bII05' },
  },
];

export const tierById = Object.fromEntries(TIERS.map((t) => [t.id, t]));

/** Lowest plan that includes a feature, by id. Used for "Requires PRO" labels. */
export const minTier = (id) => tierById[id] ?? tierById.free;

// Comparison table, from the Windows app's ProPage. Value = the lowest plan that includes the feature.
// `web: false` marks features that exist in the apps but are not on the web yet.
export const FEATURES = [
  { title: _t('Element Overview'), tier: 'free' },
  { title: _t('Favorite Bar'), tier: 'free' },
  { title: _t('Element Notes'), tier: 'free' },
  { title: _t('Isotopes'), tier: 'free' },
  { title: _t('Dictionary'), tier: 'free' },
  { title: _t('Save Calculations'), tier: 'pro' },
  { title: _t('Save in Unit Converter'), tier: 'pro' },
  { title: _t('Hardness Properties'), tier: 'pro' },
  { title: _t('Young-, Bulk-, Shear Modulus'), tier: 'pro' },
  { title: _t("Poisson's Constant, Speed of Sound"), tier: 'pro' },
  { title: _t('Hazard of Materials'), tier: 'pro' },
  { title: _t('Electron Affinity, Curie/Néel Point, Space Group'), tier: 'pro' },
  { title: _t('Table of Nuclides'), tier: 'pro' },
  { title: _t("Poisson's Ratio Table"), tier: 'pro' },
  { title: _t('Constants Table'), tier: 'pro' },
  { title: _t('Geology Table'), tier: 'pro' },
  { title: _t('Emission Spectrum Table'), tier: 'pro' },
  { title: _t('Alloys Table'), tier: 'pro' },
  { title: _t('Sync of notes and progress'), tier: 'pro' },
  { title: _t('60 lives in flashcards'), tier: 'pro' },
  { title: _t('Unlimited lives in flashcards'), tier: 'pro_plus' },
  { title: _t('Additional flashcard games'), tier: 'pro_plus' },
  { title: _t('Early Access to DEV Features'), tier: 'pro_plus', web: false },
];


