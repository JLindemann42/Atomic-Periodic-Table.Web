// Plans and what each one includes. The PRO page, the account page and the PRO gates on element pages
// all read from here. Which plan a user has comes from the apps' shared account data, see src/static/sync.js.
//
// To open purchases for a plan, set its `checkoutUrl` (for example a Stripe Payment Link). Until then the
// plan's box on the PRO page is greyed out with "Coming soon".

export const TIERS = [
  {
    id: 'free',
    rank: 0,
    name: 'Free',
    badge: 'NON-PRO',
    tagline: 'The full periodic table and element data.',
    points: ['Interactive periodic table', 'A page for every element', 'Isotopes and display modes'],
    price: 'Free',
    checkoutUrl: null,
  },
  {
    id: 'pro',
    rank: 1,
    name: 'Web PRO',
    badge: 'WEB PRO',
    tagline: 'Additional data and features on the website.',
    points: [
      'Everything in Free',
      'Hardness properties',
      "Young's, bulk and shear modulus",
      "Poisson's constant, speed of sound",
      'Hazard of materials',
      'Electron affinity, Curie/Néel point, space group',
      'Sync of notes and progress',
      "Nuclide, constants, geology, Poisson's ratio, emission and alloy tables",
      'Saved calculations in the apps',
    ],
    price: null, // shown as "Price to be announced" until set, e.g. '49 kr'
    checkoutUrl: null,
    // Store products that grant this plan in the apps (for linking app purchases to accounts later).
    storeIds: { android: 'pro_version', windows: '9NMMDNZHJKP4' },
  },
  {
    id: 'pro_plus',
    rank: 2,
    name: 'Web PRO+',
    badge: 'WEB PRO+',
    tagline: 'Everything in Web PRO, plus more flashcards and early access.',
    points: ['Everything in Web PRO', 'Unlimited lives in flashcards', 'Additional flashcard games', 'Early access to DEV features'],
    highlight: 'Most popular',
    price: null,
    checkoutUrl: null,
    storeIds: { android: ['pro_version_plus', 'pro_version_plus_upgrade'], windows: ['9N506D1VGBPL', '9MTF8DGJ688J'] },
  },
  {
    id: 'pro_plus_ultimate',
    rank: 3,
    name: 'PRO+ Ultimate',
    badge: 'PRO+ ULTIMATE',
    tagline: 'PRO+ on Android, Windows and the web, with a single purchase.',
    points: ['PRO+ on the web', 'PRO+ in the Android app', 'PRO+ in the Windows app', 'Notes, achievements and progress on all your devices'], // add Ultimate-only features here
    highlight: 'Most advanced',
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
  { title: 'Element Overview', tier: 'free' },
  { title: 'Isotopes', tier: 'free' },
  { title: 'Dictionary', tier: 'free', web: false },
  { title: 'Element Notes', tier: 'free', web: false },
  { title: 'Hardness Properties', tier: 'pro' },
  { title: 'Young-, Bulk-, Shear Modulus', tier: 'pro' },
  { title: "Poisson's Constant, Speed of Sound", tier: 'pro' },
  { title: 'Hazard of Materials', tier: 'pro' },
  { title: 'Electron Affinity, Curie/Néel Point, Space Group', tier: 'pro' },
  { title: 'Save Calculations', tier: 'pro', web: false },
  { title: 'Save in Unit Converter', tier: 'pro', web: false },
  { title: 'Table of Nuclides', tier: 'pro' },
  { title: "Poisson's Ratio Table", tier: 'pro' },
  { title: 'Constants Table', tier: 'pro' },
  { title: 'Geology Table', tier: 'pro' },
  { title: 'Emission Spectrum Table', tier: 'pro' },
  { title: 'Alloys Table', tier: 'pro' },
  { title: 'Sync of notes and progress', tier: 'pro' },
  { title: '60 lives in flashcards', tier: 'pro', web: false },
  { title: 'Unlimited lives in flashcards', tier: 'pro_plus', web: false },
  { title: 'Additional flashcard games', tier: 'pro_plus', web: false },
  { title: 'Early Access to DEV Features', tier: 'pro_plus', web: false },
];

// Feature highlights on the PRO page, from the Android app's PRO screen.
export const HIGHLIGHTS = [
  {
    title: 'Additional Data',
    text: "Hardness properties (Mohs, Vickers and Brinell), speed of sound, Poisson's constant, Young's, bulk and shear modulus, hazard ratings and more.",
  },
  {
    title: 'Additional Tables',
    text: "A nuclide table, Poisson's ratio table, constants table, geology table and more, with more coming in the future.",
  },
  {
    title: 'Sync for notes and progress',
    text: 'Sign in with the same Google account on the web, Android and Windows to keep your progress together.',
  },
  {
    title: 'Additional Flashcards',
    text: 'More flashcard games and more lives. PRO+ gets unlimited lives and every game.',
  },
  {
    title: 'Better Calculator',
    text: 'Save molar weights of compounds to your favourites.',
  },
  {
    title: 'Support the development',
    text: "Atomic is free and open source, made in Sweden in my spare time. Buying PRO supports its development.",
  },
];
