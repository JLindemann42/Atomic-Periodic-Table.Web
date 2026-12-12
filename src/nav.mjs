// The navigation pane, mirroring MainWindow.xaml's NavigationView in the Windows app.
//
// To add a page:
//   1. Add (or un-mark) its entry here. `path` is the URL, relative to the site root, with a trailing slash.
//   2. Add a renderer for that path in src/pages/index.mjs.
// Entries with `ready: false` still get a page, a "coming soon" placeholder marked noindex,
// so links work today and the URL never changes once the real page ships.
//
// Kinds: 'item' (link, may have `children`), 'header' (section label), 'separator'.
// `hidden: true` leaves an item out of the pane and builds no page for it.
// `icon` names an SVG in src/icons.mjs: the Fluent icon for the Windows app's Symbol/Glyph (AppRoutes.cs, NavigationService.cs).
// Order and icons follow the Windows app: Home; Tables (GridView); Tools: Dictionary, Calculator, Unit Converter (Ruler),
// Flashcards (Puzzle), Equation Balancer (Sync), Ideal Gas (Repair); footer: Get PRO (Add), Settings.
// The Search page has no pane entry, as Windows: the pane's search box opens it (its search button, or Enter with no match).

import { _t } from './i18n.mjs';

export const mainNav = [
  { kind: 'item', label: _t('Periodic Table'), path: '', icon: 'home', ready: true },
  // Learn: the guides and articles from jlindemann.se, and the flashcards, as the Android app's Learn tab.
  { kind: 'item', label: _t('Learn'), path: 'learn/', icon: 'learn', ready: true },
  { kind: 'item', label: _t('Search'), path: 'search/', icon: 'search', ready: true, hidden: true },
  {
    kind: 'item',
    label: _t('Tables'),
    icon: 'table',
    children: [
      { label: _t('Isotopes'), path: 'tables/isotopes/' },
      { label: _t('pH-Indicators'), path: 'tables/ph-indicators/' },
      { label: _t('Electrochemical Series'), path: 'tables/electrochemical-series/' },
      { label: _t('Equations'), path: 'tables/equations/' },
      { label: _t('Ionization Energies'), path: 'tables/ionization-energies/' },
      { label: _t('Solubility'), path: 'tables/solubility/' },
      // PRO tables, as gated in the Windows app (SettingsStore.HasAnyPro):
      { label: _t("Poisson's Ratio"), path: 'tables/poissons-ratio/', pro: true },
      { label: _t('Nuclide Table'), path: 'tables/nuclide-table/', pro: true },
      { label: _t('Constants'), path: 'tables/constants/', pro: true },
      { label: _t('Geology Table'), path: 'tables/geology/', pro: true },
      { label: _t('Emission Spectrums'), path: 'tables/emission-spectrums/', pro: true },
      { label: _t('Alloys'), path: 'tables/alloys/', pro: true },
    ].map((c) => ({ kind: 'item', ready: true, ...c })),
  },
  { kind: 'header', label: _t('Tools') },
  { kind: 'item', label: _t('Dictionary'), path: 'dictionary/', icon: 'book', ready: true },
  { kind: 'item', label: _t('Calculator'), path: 'calculator/', icon: 'calculator', ready: true },
  { kind: 'item', label: _t('Unit Converter'), path: 'unit-converter/', icon: 'convert', ready: true },
  // Still a tool, but it opens the Flashcards tab of Learn (flashcards/ forwards there for old links).
  { kind: 'item', label: _t('Flashcards'), path: 'flashcards/', link: 'learn/#flashcards', icon: 'cards', ready: true },
  { kind: 'item', label: _t('Equation Balancer'), path: 'equation-balancer/', icon: 'balance', ready: true },
  { kind: 'item', label: _t('Ideal Gas Calculator'), path: 'ideal-gas/', icon: 'gas', ready: true },
];

export const footerNav = [
  { kind: 'item', label: _t('Get PRO Version'), path: 'pro/', icon: 'star', ready: true },
  // The account is in the title bar (layout.mjs), not in the pane; this entry only makes sure the page is built.
  { kind: 'item', label: _t('Sign in'), path: 'account/', icon: 'user', ready: true, hidden: true },
  { kind: 'item', label: _t('Settings'), path: 'settings/', icon: 'settings', ready: true },
];

/** Every item with a path, flattened, children included. */
export function allNavItems() {
  const out = [];
  const walk = (items, parent) => {
    for (const it of items) {
      if (it.kind !== 'item' || it.hidden) continue;
      if (typeof it.path === 'string') out.push({ ...it, parent });
      if (it.children) walk(it.children, it);
    }
  };
  walk(mainNav, null);
  walk(footerNav, null);
  return out;
}
