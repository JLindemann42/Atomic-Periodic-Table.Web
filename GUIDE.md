# Working on Atomic - Periodic Table (web)

How to edit the web app, preview it on your PC, and publish it to **atomic.jlindemann.se**.

The short version:

```
edit files in src/  →  npm run dev  →  look at http://localhost:4321/  →  npm run release  →  upload atomic-site.zip
```

You never edit the HTML pages on the server directly. The 136 pages (table, 118 elements, lists, placeholders) are
**generated** from a few templates plus your element data, so one change in a template updates every page.

---

## 1. One-time setup

You need:

- **Node.js 22 or later.** Already installed. Check with `node --version`.
- **The repository on your PC.** Clone it with GitHub Desktop (File → Clone repository →
  `JLindemann42/Atomic-Periodic-Table.Web`), next to your other Atomic repos in `Dokument\GitHub\`,
  or from a terminal:

  ```powershell
  gh repo clone JLindemann42/Atomic-Periodic-Table.Web
  ```

- **An editor.** Visual Studio Code is the easiest: File → Open Folder → the repository folder.
  Its built-in terminal (Ctrl+ö / View → Terminal) runs the commands below.

There is nothing to install with npm. The project has no dependencies.

---

## 2. Preview while you edit

In the repository folder:

```powershell
npm run dev
```

This builds the site and serves it at **http://localhost:4321/**. Open that in your browser.

After you change something:

1. Stop the server with **Ctrl+C** in the terminal.
2. Run `npm run dev` again.
3. Refresh the browser (Ctrl+F5 if a style change does not show).

The build takes under a second. It downloads the newest element data from Atomic-Shared-Data each time, so you need
an internet connection (or see "Work offline" below).

---

## 3. Where to change what

| I want to change… | Edit this file |
|---|---|
| Colours, sizes, spacing, fonts, light/dark theme | `src/static/styles.css` |
| Behaviour: search box, display modes, random element, menu, settings | `src/static/app.js` |
| The periodic table page (toolbar, display modes list, "About" text) | `src/pages/table.mjs` |
| The overview card shown while the pointer is on an element (desktop only) | `src/static/app.js`, section *Overview card*; its look is `.spotlight` in `src/static/styles.css` |
| An element page (sections, rows, labels, order) | `src/pages/element.mjs` |
| The list of pages, "Coming soon" pages | `src/pages/index.mjs` (there is no element list: the table and search lead to the elements, as in the Windows app; /elements/ redirects to the table) |
| The Settings page (every setting, its text and order) | `src/pages/settings.mjs`; the page's behaviour in `src/static/settings.js` |
| What the settings do on other pages (language, card order, zoom) | `src/static/app.js`, section *Settings*; theme and unit are applied by the script in `<head>` in `src/layout.mjs` |
| Languages offered (Settings → Language) | `languages` in `site.config.mjs` |
| The navigation pane (items, order, icons, hide/show) | `src/nav.mjs` |
| The title bar, `<head>` tags, page frame shared by all pages | `src/layout.mjs` |
| Icons | `src/icons.mjs`: the Android app's own icons (its `res/drawable/ic_*.xml` VectorDrawables converted to SVG), plus Material Symbols where it has none. Each is `{ viewBox, body }`; the build writes them to `assets/icons.svg` |
| Look and colours: Material 3 Expressive with the Android app's colour roles (`AppTheme` / `AppThemeDark` in its `res/values/styles.xml`), Manrope (`src/static/fonts`, SIL OFL), its category colours. The `--md-*` roles are at the top of `src/static/styles.css`; the components' M3 shapes are in its last section | `src/static/styles.css` |
| The navigation pane: order and icons as the Windows app's NavigationView (`AppRoutes.cs`) | `src/nav.mjs` |
| The Search page (as Android's search: filter, sort by number / electronegativity / name). No pane entry, as in Windows: the search button in the pane's search box opens it, and so does Enter when nothing matches | `src/pages/search.mjs`, `src/static/search.js` |
| The Favorite Bar page (Settings → Favorite Bar, as Android's) and its sections | `src/pages/favoritebar.mjs`, `src/static/favoritebar.js`, `FAVORITE_GROUPS` in `src/favorites.mjs` |
| Element comparison (Compare on an element page, `?compare=gold`). Each card and each row is as tall as its partner in the other column; a property or card only one element has gets a "---" copy on the other side. Rows are matched by `data-row`, set at build time | `src/static/compare.js`, the selector dialog and `data-row` in `src/pages/element.mjs` |
| The Tables pages (and which are PRO) | `src/pages/tables.mjs`, data in `data/tables/` |
| The Tools pages (Dictionary, Calculator, Unit Converter, Equation Balancer, Ideal Gas, Flashcards) | `src/pages/tools.mjs`; behaviour in `src/static/tools.js` and `src/static/flashcards.js` |
| Chemistry maths: molar mass, balancing, units, ideal gas | `src/static/chem.js` |
| Flashcard games, levels, lives, XP | `src/static/flashcards.js` (catalog at the top), XP table in `src/static/sync.js` |
| XP bonuses, for PRO+: +5% XP on every game from each of the levels 10, 15, 20, 30 and 40, the badge on those levels in the list of games, and the steps towards the next one on the flashcard overview (the apps' `BonusTrack` and `LevelRewardBadge`) | `BONUS_LEVELS` and `bonusTrack` in `src/static/sync.js`, `fillTrack` and `rewardBadge` in `src/static/flashcards.js` |
| Ask Atomic: the panel, chat history, quiz cards, sharing, messages per day | `src/static/ai.js`, `src/static/ai/share.js` |
| Ask Atomic: how questions are understood and answered | `src/static/ai/`, the apps' engine in JavaScript (see *7e*) |
| Plans: names, prices, feature lists, purchase links | `src/tiers.mjs` |
| The PRO page, laid out as the Windows app's ProPage.xaml (Free, PRO with the animated gradient border, PRO+; Ultimate full width; Compare features by versions). Plan texts and the comparison rows are in `src/tiers.mjs` | `src/pages/pro.mjs` |
| The user page, laid out as the Windows app's AccountPage (picture with plan badges; cards for Licenses, the account, Usage Statistics tiles, Share, Achievements). Cards use `.win-card` and `cardTitle()` | `src/pages/account.mjs`, filled in by `src/static/account.js` |
| The Get PRO entry is named after the user's plan (Web PRO, Web PRO+, PRO+ Ultimate), and PRO tags are hidden for what the plan unlocks: `data-pro-rank` on `<html>` (head script from the cached account, then account.js `renderPlan`) | `src/static/account.js`, `src/static/styles.css` |
| Sign-in, plan lookup, unlocking PRO values | `src/static/account.js` |
| Favorite bar: which properties can be pinned, defaults | `src/favorites.mjs` |
| Which element fields are PRO | `PRO_KEYS` in `src/data.mjs` and the `P(...)` rows in `src/pages/element.mjs` |
| Firebase settings | `firebase` in `site.config.mjs` |
| Shared account data: memberships, notes format and merge | `src/static/sync.js` |
| Firestore security rules | Windows repo, `backend/firestore.rules` |
| Site name, description, address, store links | `site.config.mjs` |
| Element data itself (values, descriptions, images) | **Atomic-Shared-Data** repo, `elements/elements_en.json` (and `elements_sv.json` etc. for the other languages) |
| Texts in other languages | `src/i18n/{code}.json`, see *Translations* below |
| Which languages the site has | `ALL_LANGUAGES` in `site.config.mjs` |
| What the 404 page, sitemap, robots.txt, llms.txt contain | `scripts/build.mjs` |
| The data files the tools load (`assets/tool-data/`) | `src/tooldata.mjs` |

Files in `dist/` are build output. Don't edit them; they are overwritten on every build.

### Common edits

**Change a colour.** At the top of `src/static/styles.css` are variables such as `--accent` (blue highlight) and the
element group colours `--cat-alkali`, `--cat-transition`, … Light theme values are in the first `:root` block;
dark theme values are in the two `dark` blocks below it (change both).

**Change tile size or look.** In `styles.css`, search for `.ptable` (table grid and tile size `--t`) and `.tile`.

**Add a row to an element page.** In `src/pages/element.mjs`, find the section (e.g. `id: 'thermodynamic'`) and add a
line to its `rows`:

```js
['Thermal Conductivity', e.thermal_conductivity],
```

The second value is the field name from `elements_en.json`. Rows with no data (`---`) are hidden automatically.

**Rename or reorder navigation items.** Edit the list in `src/nav.mjs`. Hide an item with `hidden: true`
(as "Get PRO Version" is). Remove `ready: false` once a page really exists.

**Add a new page** (for example the Dictionary):

1. In `src/nav.mjs`, set `ready: true` on its entry (`path: 'dictionary/'`).
2. In `src/pages/index.mjs`, add a page object with the same path, like `settingsPage` does:

   ```js
   list.push({
     path: 'dictionary/',
     title: 'Dictionary',
     description: 'Chemistry terms explained.',
     body: html`<section class="card"><h2>Acid</h2><p>…</p></section>`,
   });
   ```

3. `npm run dev` and open http://localhost:4321/dictionary/.

**Make a field PRO or free.** PRO fields are listed in `PRO_KEYS` in `src/data.mjs` and shown with `P(...)`
rows in `src/pages/element.mjs`. To make one free, remove it from `PRO_KEYS` and change its row from
`P('Label', 'id', p.field)` to `['Label', e.field]`.

---

## 4. Build and publish

When it looks right locally:

```powershell
npm run release
```

This builds the site for `https://atomic.jlindemann.se` and creates **`atomic-site.zip`** in the repository folder.

Then upload it to Simply:

1. Unzip `atomic-site.zip`.
2. Open the `atomic.jlindemann.se` folder on Simply (file manager or FileZilla).
3. Upload **the contents** of the zip into that folder, replacing existing files.
   `index.html`, `.htaccess`, `assets/`, `elements/` etc. must sit directly in the folder, not inside a subfolder.
   Make sure hidden files are shown so `.htaccess` is included.
4. Open https://atomic.jlindemann.se/ and press Ctrl+F5.

Never upload `src/`, `scripts/`, `site.config.mjs` or other source files. Only what is in the zip.

**Caching.** Visitors get an upload at once, with no stale mix of old and new files: pages and data (HTML, JSON) are
checked with the server on every visit, while styles, scripts and the icon sprite carry the build version (`?v=`), also
in the scripts' imports of each other, so they can be kept for a year (`.htaccess`, written by the build). Language
packs saved on a device are replaced when the version changes. Account data (plan, notes, favorites, progress) is read
from Firebase on every page load and again when the user comes back to the tab, so changes made in the apps show up.

**When element data changes** in Atomic-Shared-Data, nothing here needs editing: run `npm run release` again and
upload the new zip.

**Alternative without building locally:** every push to GitHub runs the **Build** workflow
(Actions tab → latest run → *atomic-site* under Artifacts). That download is the same site, ready to upload.

---

## 5. Save your work to GitHub

With GitHub Desktop: write a summary → **Commit to main** → **Push origin**.

From a terminal:

```powershell
git add -A
git commit -m "Describe the change"
git push
```

`dist/` and `atomic-site.zip` are ignored by git on purpose; only the source is stored.

---

## 6. Handy extras

**Work offline / test data changes before pushing them.** Point the build at your local copy of the data:

```powershell
$env:DATA_URL = 'C:\Users\jonat\OneDrive\Dokument\TARDIS_Github\Atomic-Shared-Data\elements\elements_en.json'; npm run dev
```

**Reset that setting** by closing the terminal, or:

```powershell
Remove-Item Env:DATA_URL -ErrorAction SilentlyContinue
```

**Other languages** are not supported yet. The data has 12 languages, but the page labels and the element group
colours only work in English.

---

## 7. Tables

The Tables pages are ported from the Windows app. Their data comes from two places:

- **Element data** (isotopes, ionization energies, nuclide chart, emission spectra), read at every build.
- **Reference tables** in `data/tables/*.json` (pH indicators, electrochemical series, equations, solubility,
  Poisson's ratio, constants, geology, alloys) and the equation images in `src/static/equations/`, imported from
  the Windows app's `Atomic.Core/Models`. When those change in the apps, re-import and commit:

  ```powershell
  node scripts/import-tables.mjs <path to a clone of Atomic-Periodic-Table.Windows>
  ```

**PRO tables** are the ones the Windows app gates: Poisson's Ratio, Nuclide Table, Constants, Geology Table,
Emission Spectrums and Alloys (marked PRO in the menu). Their pages show "Requires PRO-Version" with Get PRO and
Sign in. The table itself is built into `/assets/pro/tables/{id}.html` and only loaded for Web PRO, Web PRO+ and
PRO+ Ultimate, so it isn't in the page's HTML. To make a table free or PRO, change `pro: true` on it in
`src/pages/tables.mjs` and in `src/nav.mjs`.

## 7b. Tools

The Tools pages follow the Windows app: a tool card beside a **Favorites:** card.

- **Calculator** (molar mass), **Unit Converter**, **Equation Balancer** and **Ideal Gas Calculator** run in
  the browser (`src/static/chem.js`). Saving a result to Favorites needs any PRO plan, as in Windows; without it the
  card shows "Requires PRO-Version". Saved results sync with the apps (see *What syncs*).
- **Dictionary** is a static page built from `data/tables/dictionary.json` (imported from the Windows app with
  `scripts/import-tables.mjs`), so every term is indexable.
- **Flashcards** ports the Windows catalog and the Windows FlashCardsPage layout (Statistics, Lives, Get PRO+, Difficulty and Achievements beside the level boxes). Exams follow Android (exam_box.xml, ExamManager): one below the box at levels 5, 15, 25, 35 and 45, PRO+, questions rotating through every category up to that box, +75 XP on finishing, and the best score kept on the device (`atomic.examScores`; 60 % passes).
  Lives: free 30, Web PRO 60, PRO+ unlimited; +5 every 10 minutes. Difficulty sets 8/16/24 questions, the time per
  question and the XP multiplier. Questions are generated from the element data in `assets/tool-data/flashcards.json`;
  the PRO+ games' PRO fields come from `assets/pro/flashcards.json`.

Lives are kept on the device. XP, the number of finished games and the best exam scores join the account's for PRO users.
A game left early, or ended by running out of lives, keeps the XP of its right answers and counts the day for the streak; the +25 bonuses, exam XP and scores, the games count and achievements need every question answered. The XP values and these rules are the same in all three apps, so change them together.

---

## 7c. Settings

The Settings page has every setting from the Windows and Android apps that means something on the web, laid out like
the Windows Settings page. They are saved in the browser (`localStorage`, keys `atomic.*`) and don't sync, as in the apps.

| Setting | From | What it does on the web |
|---|---|---|
| User Page | Windows | Opens the user page |
| App theme | Both | System, light or dark |
| Default temperature unit | Both ("Table Units" on Android) | Display modes on the table, and which unit is shown first on element pages |
| Language | Both | "Use system setting" (the browser's language, the default) or a chosen language. The same pages are shown in that language, from its language pack. |
| Favorite Bar | Android | The same dialog as on element pages; syncs for PRO |
| Detail Card Order | Android | Order of the cards on element pages. The default follows the apps: Windows' cards with Grid before Hazard as on Android. Cards fill two columns left to right in that order |
| Navigation Pane | Android's "Auto-hide bottom bar", as the web has a pane instead | Expanded or compact |
| Enable Zoom in Tables | Android Experimental, Windows | On by default, like the Windows app: Ctrl + mouse wheel, touchpad or touch pinch, around the pointer. Periodic table 50–300 %, Nuclide Table 10–500 % and drag to move |
| Clear Data | Android "Clear Cache" | Removes everything the site saved in this browser; synced data stays in the account |
| Report Issue, Android/Desktop app, GitHub, Credits, Sources, Licenses, app info | Both | Links and information |

To add a setting: add a card in `src/pages/settings.mjs` with `data-setting="<key>"` (a select or toggle saves
`atomic.<key>` automatically), then read `store.get('<key>')` in `src/static/app.js` where it should take effect.

## 7d. Translations

The pages are built **once, in English** — the same URLs for everyone, which is what search engines index. Every
other language is a **language pack**, `assets/i18n/{code}.json` (about 120–190 KB), which the build makes from:

- `src/i18n/{code}.json` — the texts. Everything shown is written in English in the code, wrapped in `t('…')`
  (`src/**/*.mjs`) or `T('…')` (`src/static/*.js`); the English text is the key, `{name}`-style placeholders
  stay as they are.
- Atomic-Shared-Data `elements_{code}.json` — only what differs from English: element names, descriptions and the
  words in the data (phases, groups, appearances…).

In the browser, the script in `<head>` (`src/layout.mjs`) picks the language (Settings → Language, or the browser's)
and loads the pack, which is kept in localStorage after the first visit. `src/static/translate.js` then translates
the page: each text and label is looked up as a whole, then as "Text:", then against the placeholder texts, then in
parts split at " · ", " – ", ": " and ", ". The page stays hidden until that is done (at most 3 seconds). Scripts use
`T()`, `trName()` and `trValue()` from `src/static/i18n.js`. Urdu is right to left; the table and charts stay left
to right. Reference tables that are English in the apps too (dictionary entries, equation descriptions, alloys,
constants, geology) are marked `lang="en"` and left alone; `data-i18n` inside them marks parts to translate anyway.

Two texts in one text node can't be matched as a whole, so put each in its own element:
`<span>${t('One')}</span> <span>${t('Two')}</span>`.

When you add or change a text:

```powershell
node scripts/i18n.mjs
```

This adds new texts to every `src/i18n/*.json` with an empty value, removes unused ones, warns about broken
placeholders, and shows how many are translated per language. Fill the empty values (or ask Claude to), then build.
`node scripts/i18n.mjs --missing sv` lists what Swedish lacks. To fill texts that the apps already translate
(same English wording), point it at clones of the app repos:

```powershell
node scripts/i18n.mjs --from-apps ..\Atomic-Periodic-Table.Windows ..\Atomic-Periodic-Table.Android
```

It only fills empty values, so your own translations are never overwritten. To see a language locally, pick it in
Settings → Language.

## 7e. Ask Atomic

The panel answers in the browser, with no language model and no server. `src/static/ai/` is the assistant of the Windows
and Android apps in JavaScript, so a question gets the same answer everywhere. **Change the engine in all three.**

| Part | File | In the Windows app |
|---|---|---|
| Understanding a question | `text.js`, `lexicon.js`, `nlu.js`, `fieldaliases.js`, `planner.js` | `Ai/Nlu` |
| Finding and calculating | `data.js`, `retrieval.js`, `plan.js`, `exec.js`, `units.js` | `Ai/Data`, `Ai/Retrieval`, `Ai/Plan`, `Ai/Exec` |
| Answers, quiz, study coach | `compose.js`, `chat.js`, `guides.js` | `Ai/Compose`, `ChatOrchestrator`, `ElementQuiz`, `GuideAnswers` |
| Visual answers | `cards.js`, `charts.js`, `lattices.js` | `Ai/Cards` |
| What the panel calls | `service.js` | |

To answer a new question about chemistry, no code is needed: add a row to `explanations.tsv` and its text and the
questions it answers to `explanations_en.tsv` in Atomic-Shared-Data. A listed question is answered before the engine
reads its words (`Explanations.forQuestion` in `data.js`).

The build writes its data to `assets/ai/`, loaded when the panel first opens, and the PRO values to `assets/pro/ai.json`,
loaded for PRO users. Free users have 16 messages a day, PRO 64 and visual answers, PRO+ unlimited messages.

`npm test` runs the shared question corpus and everyday questions. The corpus is fetched from Atomic-Shared-Data; to
use a local copy, name it first: `$env:ATOMIC_SHARED_DATA = "../Atomic-Periodic-Table.Windows/shared"`.

---

## 8. Accounts, PRO memberships and sync

The website signs in to **the same Firebase project the Android and Windows apps sync with**
(`atomic---periodic-table-41532`, using the Windows app's browser key), so a user has one account everywhere.
It follows the apps' data model exactly; the shared logic is in `src/static/sync.js`.

### Where memberships come from

The website follows the apps' rule: **a PRO version belongs to the platform it was bought on.** The user page
shows a licence row per platform, like the Android app's.

| Licence | Comes from | Unlocks |
|---|---|---|
| Android PRO / PRO+ | `users/{uid}.entitlements.android`, written by the Android app from Google Play | The Android app |
| Windows PRO / PRO+ | `users/{uid}.entitlements.windows`, written by the Windows app from the Microsoft Store | The Windows app |
| iOS / macOS PRO / PRO+ | `users/{uid}.entitlements.ios`, written by the iOS app, which is also the Mac app: one key and one row for both | The iOS and macOS apps |
| Web PRO / PRO+ | `users/{uid}.entitlements.web` = `"pro"` or `"pro+"`, registered by the website after a Stripe payment, as each app registers its own store's purchases. (A server lease in `entitlements/{uid}.web` would count too; none is written today.) | The website |
| PRO+ Ultimate | `entitlements/{uid}.ultimate` lease (planned, Windows repo `backend/`), or the apps' legacy `users/{uid}.entitlements.ultimate: true` | PRO+ everywhere: Android, Windows, iOS, macOS and the website |

On the user page an Ultimate owner sees "PRO+ Ultimate" on every platform row and an "Owns PRO+ Ultimate" row;
everyone else sees the PRO+ Ultimate offer ("Upgrade to Ultimate" if they own PRO+ somewhere). A platform that
has never synced shows "Not synced yet", as on Android.

The website **never writes another platform's tier**. It writes its own key, `users/{uid}.entitlements.web`, when a
Stripe purchase comes back, and `entitlements.ultimate: true` when that purchase is PRO+ Ultimate (merged, so
Android's and Windows' keys are untouched). Those are the same keys the apps keep, so the apps can show a Web row.

### What syncs

| Data | Field in `users/{uid}` | On the website |
|---|---|---|
| Favorite bar | `favoriteBar` = `{ keys: [...], updatedAt }` | **Read and written.** The bar above each element's Overview; the pencil picks properties. Saved on the device for everyone, synced with Web PRO, Web PRO+ or PRO+ Ultimate. The whole list syncs, newest edit wins. Keys are the Windows app's (`ElementAtomicWeight`, `Phase`, …); the field is new, so the apps need to read and write it to share the bar. |
| Element notes | `notes` | **Read and written.** The Notes button on every element page; saved on the device for everyone, synced with Web PRO, Web PRO+ or PRO+ Ultimate. Same format and merge as the apps (per element, the longer note wins). |
| Progress (XP, level, streak, statistics, achievements) | `xp`, `level`, … | Shown on the user page and Flashcards. **XP and level are written** for PRO users: XP earned in Flashcards since the last sync is *added* to the account's XP, so XP earned in the apps meanwhile is kept; the level follows the apps' XP table and never goes down. |
| Activity (achievements, usage statistics, streak) | `achievements[]`, `statistics{}`, `streak`, `streakLastPlay` | **Recorded on the web and synced for PRO users**, as the Windows app does (AchievementStore, StreakMath): element, table and dictionary visits, the random element, submitted searches, calculations (calculator Enter, ideal gas with a result), finished games and perfect games; a game with any answers counts the day for the streak. Kept on the device in `atomic.activity`; merged with the account by the larger value, keeping achievement ids from other builds. Code: `recordActivity` in `src/static/state.js`, `mergeActivity` in `src/static/sync.js`. The streak takes the later day, and joins the two runs of days where they meet (`mergeStreak`, the apps' rule), so an ended streak does not come back. The end of a game syncs at once (`atomic:game-over`), so the streak can go on in an app right away. |
| Finished games, exams | `gamesCompleted`, `examScores.<exam key>` | **Read and written** for PRO users, by all three apps. Games finished since the last sync are added to the account's, like XP; each exam keeps its best percentage. Code: `mergeGames`, `mergeExams` in `src/static/sync.js`. |
| Study coach cards | `study.cards` | **Read and written** for PRO users, by all three apps: per card the latest review wins. Code: `src/static/study.js`. |
| How far guides are read | `learn.entries.<post id>` = `{ section, finished, opened }` | **Read and written** for PRO users, by all the apps: the place from the device that moved last, and finished once finished anywhere. Opening a guide writes nothing; the reader's first own move does, and until then the page follows what a sync brings. Code: `src/static/learn-progress.js`, the reader in `src/static/learn.js`. |
| Saved compounds, equations, gas results, unit conversions | `favorites.compounds`, `.equations`, `.idealGas`, `.unitConversions` | **Read and written** by the tools' Favorites cards, for PRO users. Same format as the apps' `FavoritesDocument`: per item the newer `updatedAt` wins, removals are kept 180 days so they reach other devices, at most 200 per kind, unknown fields are kept. Only kinds that changed are written. |
| Chat history | `chats` | **Read and written** for PRO users, by all three apps: the 20 newest chats, with each answer's buttons (`actions`) and visual (`cards`). Code: `mergeChats` in `src/static/state.js`. |

Besides `entitlements.web`, `entitlements.ultimate` (after a PRO+ Ultimate purchase) and `webPurchases`, the website writes only `notes`, `favoriteBar`, `favorites.<kind>`, `xp`, `level`, `gamesCompleted`, `examScores`, `chats`, `study.cards`, `learn.entries` and
`lastUpdated`, merged into the document, so everything else the apps own is left untouched. The formats are
documented in the apps' `ProgressDocument` and `FavoritesDocument` files and in Atomic-Shared-Data `sync/study.md`.

### Firebase setup

Already in place: Google sign-in, and `localhost` and `atomic.jlindemann.se` as authorized domains.

Microsoft and Apple have to be switched on once for all platforms, under **Authentication → Sign-in method**. Until then
their buttons answer that this way of signing in is not available yet. Both send their answer to
`https://atomic---periodic-table-41532.firebaseapp.com/__/auth/handler`.

- **Microsoft:** an app registration in Microsoft Entra for organizational and personal accounts, with that address as a
  *Web* redirect URI. Firebase wants its application ID and a client secret. The secret expires, and then nobody can sign
  in with Microsoft until Firebase has a new one.
- **Apple:** in the Apple Developer account a Services ID with that address as return URL, and a key for Sign in with
  Apple. Firebase wants the Services ID, the team ID, the key ID and the key.

Somebody who signs in with another provider than before can get another account, with another address. The sign-in
buttons say so. The purchase mail goes to verified addresses only, which a work address at Microsoft may not be to
Firebase.

The Firestore rules live in the **Windows repo, `backend/firestore.rules`**, one file for all platforms.
The website works with both the rules that are live now and those planned ones: it writes only `notes` and
`lastUpdated` to the user's own document, and treats an unreadable `entitlements/{uid}` as "no lease".
Follow that repo's `docs/ultimate-sync-plan.md` for when to deploy them.

### Test a membership locally

Run `npm run dev` and sign in at http://localhost:4321/account/. Your user page lists your licences per
platform. To try the website's PRO without buying, add an `entitlements/{your Account ID}` document in the
Firebase console with a map field `web` = `{ active: true, tier: "pro" }` (or `"pro+"`). That collection is
server-owned in the planned rules, so only you, in the console, can do this.

### Opening purchases on the website (Stripe)

Website purchases go through Stripe. The products are set up in the Stripe dashboard and named in `src/tiers.mjs`:

| Plan | Stripe product | Sold to |
| --- | --- | --- |
| Web PRO | `prod_VklrwvhSEIsrDc` (Atomic PRO) | everyone |
| Web PRO+ | `prod_VklrCLxU465gSx` (Atomic PRO+) | everyone |
| Web PRO+ upgrade | `prod_VklrtVDjtaEw2R` (Atomic PRO+ Upgrade) | owners of Web PRO |
| PRO+ Ultimate | `prod_VklrVVygvFikar` (Atomic PRO+ Ultimate) | everyone |
| PRO+ Ultimate upgrade | `prod_Vkls4LTl6r4p4T` (Atomic PRO+ Ultimate Upgrade) | owners of PRO+ on any platform |

To open sales for a plan:

1. In Stripe, create a **Payment Link** for the product's price. Under *After payment*, choose *Don't show
   confirmation page* and redirect to
   `https://atomic.jlindemann.se/account/?purchased=<key>&session_id={CHECKOUT_SESSION_ID}`, with the key from the
   table below (`{CHECKOUT_SESSION_ID}` exactly as written: Stripe fills it in).
2. Put the link (`https://buy.stripe.com/...`) in the plan's `checkoutUrl` in `src/tiers.mjs` (for an upgrade, in
   its `upgrade.checkoutUrl`), and its Stripe price in kronor in `amountSek` (`upgrade.amountSek`). Build and upload.

**Confirmation mail.** After a purchase is registered (and read back), the website asks
`api/purchase-mail.php` on the web hosting to send a confirmation to the account's email. The script
(`src/server/purchase-mail.php`, copied by the build) needs PHP 7.4+ with OpenSSL, `mail()`, and URL fopen or cURL, which
Simply's web hotels have. It verifies the Google sign-in token, so it only writes to the signed-in user's own verified
address; reads that account from Firestore with the same token and only confirms a purchase registered in
`webPurchases`; and sends once per purchase, at most 5 a day per account. The mail is in the buyer's language: its
texts are in `src/mail.mjs`, translated like the site, and written by the build to `api/mail-texts.json`. The sender is
`mail.from` in `site.config.mjs` (`noreply@jlindemann.se`); it must be an address on a domain the hosting sends for.
`api/data/` holds the script's files (sent markers, Google's keys) and is closed to the web. **Sending through Simply's mail server** (recommended by Simply for scripts, and DKIM-signed): upload
`api/data/smtp.json` by hand with `{ "host": "websmtp.simply.com", "port": 587, "username": "noreply@jlindemann.se", "password": "…" }`
(the noreply mailbox's password; the file is in `.gitignore` and never in the zip, and uploads of the zip leave it in place).
Without it the script uses PHP `mail()`. Replies go to `mail.replyTo` (`support@jlindemann.se`). `/account/?testmail` (signed in)
sends a test to your own address and shows how it was sent and any error. After uploading, open
`https://atomic.jlindemann.se/api/purchase-mail.php?check`: it sends nothing and shows whether PHP, OpenSSL, `mail()`,
outgoing requests, Google's keys and the data folder work. A failed mail changes nothing about the purchase (see the
browser console). Stripe's own receipt, if turned on in Stripe, comes separately.

**Prices.** The PRO page shows the SEK price (Stripe charges in SEK) and, beside it, about what that is in the
visitor's currency, picked from the region of the browser language (en-US: USD, de: EUR, sv: SEK only; USD where the local currency has no rate). The rates are
the European Central Bank's, fetched by the build from frankfurter.dev and saved in `data/rates.json` (used when the
build is offline), so visitors' browsers never contact a third party. Rebuild now and then to refresh them.

| Product | `key` | Registers in `users/{uid}.entitlements` |
| --- | --- | --- |
| Atomic PRO | `pro` | `web: "pro"` |
| Atomic PRO+ | `pro_plus` | `web: "pro+"` |
| Atomic PRO+ Upgrade | `pro_plus_upgrade` | `web: "pro+"` |
| Atomic PRO+ Ultimate | `ultimate` | `ultimate: true` |
| Atomic PRO+ Ultimate Upgrade | `ultimate_upgrade` | `ultimate: true` |

The PRO page then shows Purchase for that plan; someone who owns the plan below sees Upgrade with the upgrade's
link and price instead. Buying requires sign-in, and the account ID goes to Stripe as `client_reference_id`.

**Registering the purchase.** Back on the website, `recordPurchase` in `src/static/account.js` writes it to the
signed-in account the way the apps register their store purchases: `entitlements.web` (never lowered) or
`entitlements.ultimate: true`, plus a `webPurchases` entry (product, Stripe session, time) for support. No server is
involved (no Blaze plan). If the buyer is not signed in when they come back, the purchase waits on that device and is
registered at the next sign-in. Like the apps' keys in the same document, this is client-written: to check a purchase,
compare the account's `webPurchases` with the Stripe dashboard (Payments, search by the session or the
`client_reference_id`, which is the account ID).

---

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `node` is not recognised | Close and reopen the terminal/VS Code after installing Node. |
| `Element data looks wrong` when building | The JSON in Atomic-Shared-Data is missing an element or has a duplicate atomic number. Fix it there. |
| `Fetching … failed` | No internet, or GitHub is down. Use the offline `DATA_URL` above. |
| Port 4321 already in use | Another `npm run dev` is still running. Stop it with Ctrl+C, or run `$env:PORT = 4322; npm run serve`. |
| A style change doesn't show | Hard refresh with Ctrl+F5. |
| "Signing in is not enabled for this address yet" | Add the domain under Authentication → Settings → Authorized domains in Firebase. |
| Signed in but PRO values stay locked | The website needs Web PRO or PRO+ Ultimate; PRO from the Android or Windows app unlocks only that app. The user page shows which licence is on which platform. |
| The live site shows 403 Forbidden | `index.html` is missing in the subdomain folder. The zip's contents weren't uploaded to the right place. |