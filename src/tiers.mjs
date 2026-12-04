import { _t } from './i18n.mjs';

// Plans and what each one includes. The PRO page, the account page and the PRO gates on element pages
// all read from here. Which plan a user has comes from the apps' shared account data, see src/static/sync.js.
//
// To open purchases for a plan, set its `checkoutUrl` (for example a Stripe Payment Link). Until then the
// plan's box on the PRO page is greyed out with "Coming soon".

export const TIERS = [
  {
    id: 'free',
    rank: 0,
    name: _t('Free'),
    badge: 'NON-PRO',
    tagline: _t('The full periodic table and element data.'),
    points: [_t('Interactive periodic table'), _t('A page for every element'), _t('Isotopes and display modes')],
    price: _t('Free'),
    checkoutUrl: null,
  },
  {
    id: 'pro',
    rank: 1,
    name: _t('Web PRO'),
    badge: 'WEB PRO',
    tagline: _t('Additional data and features on the website.'),
    points: [
      _t('Everything in Free'),
      _t('Hardness properties'),
      _t("Young's, bulk and shear modulus"),
      _t("Poisson's constant, speed of sound"),
      _t('Hazard of materials'),
      _t('Electron affinity, Curie/Néel point, space group'),
      _t('Sync of notes and progress'),
      _t("Nuclide, constants, geology, Poisson's ratio, emission and alloy tables"),
      _t('Saved calculations in the apps'),
    ],
    price: null, // shown as "Price to be announced" until set, e.g. '49 kr'
    checkoutUrl: null,
    // Store products that grant this plan in the apps (for linking app purchases to accounts later).
    storeIds: { android: 'pro_version', windows: '9NMMDNZHJKP4' },
  },
  {
    id: 'pro_plus',
    rank: 2,
    name: _t('Web PRO+'),
    badge: 'WEB PRO+',
    tagline: _t('Everything in Web PRO, plus more flashcards and early access.'),
    points: [_t('Everything in Web PRO'), _t('Unlimited lives in flashcards'), _t('Additional flashcard games'), _t('Early access to DEV features')],
    highlight: _t('Most popular'),
    price: null,
    checkoutUrl: null,
    storeIds: { android: ['pro_version_plus', 'pro_version_plus_upgrade'], windows: ['9N506D1VGBPL', '9MTF8DGJ688J'] },
  },
  {
    id: 'pro_plus_ultimate',
    rank: 3,
    name: _t('PRO+ Ultimate'),
    badge: 'PRO+ ULTIMATE',
    tagline: _t('PRO+ on Android, Windows and the web, with a single purchase.'),
    points: [_t('PRO+ on the web'), _t('PRO+ in the Android app'), _t('PRO+ in the Windows app'), _t('Notes, achievements and progress on all your devices')], // add Ultimate-only features here
    highlight: _t('Most advanced'),
    price: null,
    checkoutUrl: null,
  },
];

export const tierById = Object.fromEntries(TIERS.map((t) => [t.id, t]));

/** Lowest plan that includes a feature, by id. Used for "Requires PRO" labels. */
export const minTier = (id) => tierById[id] ?? tierById.free;

// Comparison table, from the Windows app's ProPage. Value = the lowest plan that includes the feature.
// `web: false` marks features that exist in the apps but are not on the web yet.
export const FEATURES = [
  { title: _t('Element Overview'), tier: 'free' },
  { title: _t('Isotopes'), tier: 'free' },
  { title: _t('Dictionary'), tier: 'free' },
  { title: _t('Element Notes'), tier: 'free' },
  { title: _t('Hardness Properties'), tier: 'pro' },
  { title: _t('Young-, Bulk-, Shear Modulus'), tier: 'pro' },
  { title: _t("Poisson's Constant, Speed of Sound"), tier: 'pro' },
  { title: _t('Hazard of Materials'), tier: 'pro' },
  { title: _t('Electron Affinity, Curie/Néel Point, Space Group'), tier: 'pro' },
  { title: _t('Save Calculations'), tier: 'pro' },
  { title: _t('Save in Unit Converter'), tier: 'pro' },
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

// Feature highlights on the PRO page, from the Android app's PRO screen.
export const HIGHLIGHTS = [
  {
    title: _t('Additional Data'),
    text: _t("Hardness properties (Mohs, Vickers and Brinell), speed of sound, Poisson's constant, Young's, bulk and shear modulus, hazard ratings and more."),
  },
  {
    title: _t('Additional Tables'),
    text: _t("A nuclide table, Poisson's ratio table, constants table, geology table and more, with more coming in the future."),
  },
  {
    title: _t('Sync for notes and progress'),
    text: _t('Sign in with the same Google account on the web, Android and Windows to keep your progress together.'),
  },
  {
    title: _t('Additional Flashcards'),
    text: _t('More flashcard games and more lives. PRO+ gets unlimited lives and every game.'),
  },
  {
    title: _t('Better Calculator'),
    text: _t('Save molar weights of compounds to your favourites.'),
  },
  {
    title: _t('Support the development'),
    text: _t("Atomic is free and open source, made in Sweden in my spare time. Buying PRO supports its development."),
  },
];
