// Site-wide settings. Override with environment variables in CI or locally.
//
//   SITE_URL   Public origin + base path, no trailing slash.
//              GitHub Pages project site: https://jlindemann42.github.io/Atomic-Periodic-Table.Web
//              Custom domain:             https://atomic.example.com
//   DATA_URL   Where elements_{lang}.json is read from (http(s) URL or local file path).
//   LANG       Which language file to build (en, sv, de, ...). One language per build for now.

const lang = process.env.LANG_CODE || 'en';

export default {
  name: 'Atomic - Periodic Table',
  shortName: 'Atomic',
  lang,
  siteUrl: (process.env.SITE_URL || 'https://jlindemann42.github.io/Atomic-Periodic-Table.Web').replace(/\/$/, ''),
  dataUrl:
    process.env.DATA_URL ||
    `https://raw.githubusercontent.com/JLindemann42/Atomic-Shared-Data/main/elements/elements_${lang}.json`,
  dataRepo: 'https://github.com/JLindemann42/Atomic-Shared-Data',
  emissionSpectrumUrl: (symbol) => `https://www.jlindemann.se/atomic/emission_lines/${symbol}.gif`,
  description:
    'Interactive periodic table with detailed data for all 118 chemical elements: atomic weight, electron configuration, melting and boiling points, isotopes, hazards and more.',
  storeLinks: {
    windows: 'https://apps.microsoft.com/search?query=Atomic%20-%20Periodic%20Table',
    android: 'https://play.google.com/store/apps/details?id=com.jlindemann.science',
  },
};
