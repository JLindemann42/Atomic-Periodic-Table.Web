// Site-wide settings. Override with environment variables in CI or locally.
//
//   SITE_URL   Public origin + base path, no trailing slash. Production: https://atomic.jlindemann.se
//              (hosted at Simply; `npm run release` makes the zip to upload).
//   DATA_URL   Where elements_{lang}.json is read from (http(s) URL or local file path).
//   LANG       Which language file to build (en, sv, de, ...). One language per build for now.

const lang = process.env.LANG_CODE || 'en';

export default {
  name: 'Atomic - Periodic Table',
  shortName: 'Atomic',
  lang,
  siteUrl: (process.env.SITE_URL || 'https://atomic.jlindemann.se').replace(/\/$/, ''),
  dataUrl:
    process.env.DATA_URL ||
    `https://raw.githubusercontent.com/JLindemann42/Atomic-Shared-Data/main/elements/elements_${lang}.json`,
  dataRepo: 'https://github.com/JLindemann42/Atomic-Shared-Data',
  emissionSpectrumUrl: (symbol) => `https://www.jlindemann.se/atomic/emission_lines/${symbol}.gif`,
  description:
    'Interactive periodic table with detailed data for all 118 chemical elements: atomic weight, electron configuration, melting and boiling points, isotopes, hazards and more.',
  // Firebase (accounts, plans, synced progress): the same Firebase app the Android app uses for sync
  // (project atomic---periodic-table-41532, key from the Android app's google-services.json). These values are
  // public by design: they identify the project, and access is controlled by Firestore security rules
  // (firebase/firestore.rules). Sign-in is allowed on the domains listed under Authentication > Settings >
  // Authorized domains (localhost and atomic.jlindemann.se are there). A web appId is optional; Auth and
  // Firestore work without one.
  firebase: {
    apiKey: process.env.FIREBASE_API_KEY || 'AIzaSyD81GAQkK6W-U7qIIrn4cPkiYC2dnlJYww',
    authDomain: 'atomic---periodic-table-41532.firebaseapp.com',
    projectId: 'atomic---periodic-table-41532',
    storageBucket: 'atomic---periodic-table-41532.firebasestorage.app',
    messagingSenderId: '315118082769',
    ...(process.env.FIREBASE_APP_ID ? { appId: process.env.FIREBASE_APP_ID } : {}),
  },
  firebaseSdk: process.env.FIREBASE_SDK || 'https://www.gstatic.com/firebasejs/13.4.0',
  storeLinks: {
    windows: 'https://apps.microsoft.com/search?query=Atomic%20-%20Periodic%20Table',
    android: 'https://play.google.com/store/apps/details?id=com.jlindemann.science',
  },
};
