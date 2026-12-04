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
// `icon` names an SVG in src/icons.mjs.

export const mainNav = [
  { kind: 'item', label: 'Periodic Table', path: '', icon: 'home', ready: true },
  {
    kind: 'item',
    label: 'Tables',
    icon: 'table',
    children: [
      { label: 'Isotopes', path: 'tables/isotopes/' },
      { label: 'pH-Indicators', path: 'tables/ph-indicators/' },
      { label: 'Electrochemical Series', path: 'tables/electrochemical-series/' },
      { label: 'Equations', path: 'tables/equations/' },
      { label: 'Ionization Energies', path: 'tables/ionization-energies/' },
      { label: 'Solubility', path: 'tables/solubility/' },
      // PRO tables, as gated in the Windows app (SettingsStore.HasAnyPro):
      { label: "Poisson's Ratio", path: 'tables/poissons-ratio/', pro: true },
      { label: 'Nuclide Table', path: 'tables/nuclide-table/', pro: true },
      { label: 'Constants', path: 'tables/constants/', pro: true },
      { label: 'Geology Table', path: 'tables/geology/', pro: true },
      { label: 'Emission Spectrums', path: 'tables/emission-spectrums/', pro: true },
      { label: 'Alloys', path: 'tables/alloys/', pro: true },
    ].map((c) => ({ kind: 'item', ready: true, ...c })),
  },
  { kind: 'header', label: 'Tools' },
  { kind: 'item', label: 'Dictionary', path: 'dictionary/', icon: 'book', ready: true },
  { kind: 'item', label: 'Calculator', path: 'calculator/', icon: 'calculator', ready: true },
  { kind: 'item', label: 'Unit Converter', path: 'unit-converter/', icon: 'convert', ready: true },
  { kind: 'item', label: 'Equation Balancer', path: 'equation-balancer/', icon: 'balance', ready: true },
  { kind: 'item', label: 'Ideal Gas Calculator', path: 'ideal-gas/', icon: 'gas', ready: true },
  { kind: 'item', label: 'Flashcards', path: 'flashcards/', icon: 'cards', ready: true },
];

export const footerNav = [
  { kind: 'item', label: 'Get PRO Version', path: 'pro/', icon: 'plus', ready: true },
  // The label and icon are replaced with the signed-in user's name and photo by account.js.
  { kind: 'item', label: 'Sign in', path: 'account/', icon: 'user', ready: true, account: true },
  { kind: 'item', label: 'Settings', path: 'settings/', icon: 'settings', ready: true },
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
