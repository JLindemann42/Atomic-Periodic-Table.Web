// Site-wide settings. Override with environment variables in CI or locally.
//
//   SITE_URL   Public origin + base path, no trailing slash. Production: https://atomic.jlindemann.se
//              (hosted at Simply; `npm run release` makes the zip to upload).
//   DATA_URL   Where elements_en.json is read from (http(s) URL or local file path); the other languages are
//              read from the same place (elements_sv.json, ...).

const ALL_LANGUAGES = [
  ['en', 'English'], ['af', 'Afrikaans'], ['de', 'Deutsch'], ['es', 'Español'], ['fil', 'Filipino'], ['fr', 'Français'],
  ['hi', 'हिन्दी'], ['it', 'Italiano'], ['pt', 'Português'], ['sv', 'Svenska'], ['ur', 'اردو'], ['zh', '中文'],
];

export default {
  name: 'Atomic - Periodic Table',
  // A test build (`npm run release:test`, or --test / ATOMIC_TEST=1): for a testing address, never indexed. Every page
  // says noindex, robots.txt turns all crawlers away, the server adds X-Robots-Tag to every file, there is no sitemap.
  // Google Analytics and the Ads tag load as on the live site (after consent). Zipped as atomic-site-test.zip.
  test: process.argv.includes('--test') || process.env.ATOMIC_TEST === '1',
  // Shown in Settings, and sent with a question reported from Ask Atomic.
  version: '5.3.0w-Build.2',
  // Learn: the homepage's WordPress posts (as the Android app's LearnStore). The browser reads them live; the build
  // also saves them, so the page opens at once and still works if the homepage cannot be reached.
  learnPostsUrl: 'https://jlindemann.se/homepage/?rest_route=/wp/v2/posts&per_page=100&_fields=id,date_gmt,title,content,jetpack_featured_media_url,_links&_embed=wp:term',
  shortName: 'Atomic',
  defaultLang: 'en', // at the site root; every other language under /{code}/
  siteUrl: (process.env.SITE_URL || 'https://atomic.jlindemann.se').replace(/\/$/, ''),
  dataUrl:
    process.env.DATA_URL ||
    `https://raw.githubusercontent.com/JLindemann42/Atomic-Shared-Data/main/elements/elements_en.json`,
  dataRepo: 'https://github.com/JLindemann42/Atomic-Shared-Data',
  emissionSpectrumUrl: (symbol) => `https://www.jlindemann.se/atomic/emission_lines/${symbol}.gif`,
  description:
    'Interactive periodic table with detailed data for all 118 chemical elements: atomic weight, electron configuration, melting and boiling points, isotopes, hazards and more.',
  // Firebase: the project the Android and Windows apps already sync with (atomic---periodic-table-41532).
  // The key is the browser API key the Windows app's sync uses (Atomic.Core/Sync/FirebaseConfig.cs), so the website
  // signs in to the same accounts and reads the same users/{uid} document. These values are public by design;
  // access is controlled by the Firestore rules in the Windows repo's backend/firestore.rules. Sign-in works on
  // the Authorized domains in Firebase Authentication (localhost and atomic.jlindemann.se are listed).
  firebase: {
    apiKey: process.env.FIREBASE_API_KEY || 'AIzaSyDNPscfJNeg6wm1cFW6-V5sQm0sm-kfFa0',
    authDomain: 'atomic---periodic-table-41532.firebaseapp.com',
    projectId: 'atomic---periodic-table-41532',
    storageBucket: 'atomic---periodic-table-41532.firebasestorage.app',
    messagingSenderId: '315118082769',
    ...(process.env.FIREBASE_APP_ID ? { appId: process.env.FIREBASE_APP_ID } : {}),
  },
  firebaseSdk: process.env.FIREBASE_SDK || 'https://www.gstatic.com/firebasejs/13.4.0',
  // Google Analytics 4: the web stream's Measurement ID ("G-..."), public. Empty: no consent banner, nothing loads.
  // With an ID, visitors are asked first; Google's script loads only after they accept (Settings > Analytics).
  analytics: {
    measurementId: process.env.GA_MEASUREMENT_ID || 'G-YE195BBSVY',
    // Google Ads tag ID ("AW-..."), public. Loaded behind the same consent as Analytics, for measuring (conversions),
    // never for personalised ads. Empty: no Ads tag.
    googleAdsId: process.env.GOOGLE_ADS_ID || '',
  },
  // Purchase confirmation mails (api/purchase-mail.php on the web hosting). The sender must be an address on a domain
  // the hosting may send for, or receivers' mail servers may reject it.
  mail: {
    from: process.env.MAIL_FROM || 'noreply@jlindemann.se',
    fromName: 'Atomic - Periodic Table',
    replyTo: 'support@jlindemann.se', // where replies to the confirmation go
  },
  // The site's languages: the ones Atomic-Shared-Data has element data in. Pages are English; the build makes a
  // language pack per language (assets/i18n/{code}.json) from src/i18n/{code}.json and elements_{code}.json.
  languages: ALL_LANGUAGES,
  rtl: ['ur'], // written right to left
  repos: {
    web: 'https://github.com/JLindemann42/Atomic-Periodic-Table.Web',
    windows: 'https://github.com/JLindemann42/Atomic-Periodic-Table.Windows',
    android: 'https://github.com/JLindemann42/Atomic-Periodic-Table.Android',
  },
  storeLinks: {
    windows: 'https://apps.microsoft.com/search?query=Atomic%20-%20Periodic%20Table',
    android: 'https://play.google.com/store/apps/details?id=com.jlindemann.science',
  },
};
