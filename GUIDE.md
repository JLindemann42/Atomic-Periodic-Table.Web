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
| An element page (sections, rows, labels, order) | `src/pages/element.mjs` |
| The Elements list, Settings page, "Coming soon" pages | `src/pages/index.mjs` |
| The navigation pane (items, order, icons, hide/show) | `src/nav.mjs` |
| The title bar, `<head>` tags, page frame shared by all pages | `src/layout.mjs` |
| Icons | `src/icons.mjs` |
| Plans: names, prices, feature lists, purchase links | `src/tiers.mjs` |
| The PRO page | `src/pages/pro.mjs` |
| The account (user) page | `src/pages/account.mjs` |
| Sign-in, plan lookup, unlocking PRO values | `src/static/account.js` |
| Which element fields are PRO | `PRO_KEYS` in `src/data.mjs` and the `P(...)` rows in `src/pages/element.mjs` |
| Firebase settings, whether app purchases count on the web | `firebase` and `honorAppPurchases` in `site.config.mjs` |
| Shared account data: memberships, notes format and merge | `src/static/sync.js` |
| Firestore security rules | Windows repo, `backend/firestore.rules` |
| Site name, description, address, store links | `site.config.mjs` |
| Element data itself (values, descriptions, images) | **Atomic-Shared-Data** repo, `elements/elements_en.json` |
| What the 404 page, sitemap, robots.txt, llms.txt contain | `scripts/build.mjs` |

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

## 7. Accounts, PRO memberships and sync

The website signs in to **the same Firebase project the Android and Windows apps sync with**
(`atomic---periodic-table-41532`, using the Windows app's browser key), so a user has one account everywhere.
It follows the apps' data model exactly; the shared logic is in `src/static/sync.js`.

### Where memberships come from

| Source | Written by | Meaning on the website |
|---|---|---|
| `users/{uid}.entitlements.android` (`free`/`pro`/`pro+`) | the Android app, from Google Play | Shown as "Android PRO+"; unlocks the same plan on the web* |
| `users/{uid}.entitlements.windows` | the Windows app, from the Microsoft Store | Shown as "Windows PRO"; unlocks the same plan on the web* |
| `users/{uid}.entitlements.ultimate` (`true`) | the apps (legacy flag) | PRO+ Ultimate |
| `entitlements/{uid}.ultimate` lease | the backend Cloud Function (planned, Windows repo `backend/`) | PRO+ Ultimate while `active` and before `expiresAt` |
| `entitlements/{uid}.web` lease | reserved for website purchases | The plan in its `tier` |

* `honorAppPurchases` in `site.config.mjs`. The apps deliberately don't unlock each other (only Ultimate
crosses stores), but the website sells nothing yet, so by default an app purchase counts here. Set it to
`false` to follow the apps' rule.

The website **never writes memberships**. Users can't give themselves a plan from the browser any more than
they can in the apps.

### What syncs

| Data | Field in `users/{uid}` | On the website |
|---|---|---|
| Element notes | `notes` | **Read and written.** Notes box on every element page; saved on the device for everyone, synced for PRO and up. Same format and merge as the apps (per element, the longer note wins). |
| Progress (XP, level, streak, statistics, achievements) | `xp`, `level`, … | Shown on the account page |
| Study coach cards | `study.cards` | Count and how many are due, on the account page |
| Saved compounds, equations, gas results, unit conversions | `favorites` | Counts on the account page |
| Chat history | `chats` | Count on the account page |

The website writes only `notes` and `lastUpdated`, merged into the document, so everything the apps own is
left untouched. When a calculator, flashcards or chat come to the web, they read and write their own field the
same way; the formats are documented in the apps' `ProgressDocument` and `FavoritesDocument` files and in
Atomic-Shared-Data `sync/study.md`.

### Firebase setup

Already in place: Google sign-in, and `localhost` and `atomic.jlindemann.se` as authorized domains.

The Firestore rules live in the **Windows repo, `backend/firestore.rules`**, one file for all platforms.
The website works with both the rules that are live now and those planned ones: it writes only `notes` and
`lastUpdated` to the user's own document, and treats an unreadable `entitlements/{uid}` as "no lease".
Follow that repo's `docs/ultimate-sync-plan.md` for when to deploy them.

### Test a membership locally

Run `npm run dev`, sign in at http://localhost:4321/account/ with an account that owns PRO in one of the apps,
and open any element page: PRO values unlock and your notes sync. To try other plans without buying, edit
`entitlements.android` on your own `users/{uid}` document in the Firebase console (it's descriptive data the
app rewrites on its next sync).

### Opening purchases on the website

The PRO page's purchase boxes stay greyed out until a plan has a `checkoutUrl` in `src/tiers.mjs`. A website
purchase should be recorded the way the apps' Ultimate will be: by a Cloud Function that verifies the payment
and writes a lease to `entitlements/{uid}.web` (`{ active, tier, source, verifiedAt, expiresAt }`). The
website already reads that lease. Checkout requires sign-in and passes the account ID as
`client_reference_id`.

---

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| `node` is not recognised | Close and reopen the terminal/VS Code after installing Node. |
| `Element data looks wrong` when building | The JSON in Atomic-Shared-Data is missing an element or has a duplicate atomic number. Fix it there. |
| `Fetching … failed` | No internet, or GitHub is down. Use the offline `DATA_URL` above. |
| Port 4321 already in use | Another `npm run dev` is still running. Stop it with Ctrl+C, or run `$env:PORT = 4322; npm run serve`. |
| A style change doesn't show | Hard refresh with Ctrl+F5. |
| "Signing in is not enabled for this address yet" | Add the domain under Authentication → Settings → Authorized domains in Firebase. |
| Signed in but PRO values stay locked | The account page lists where the plan comes from. If it says no purchases were found, open the app on a device that owns PRO while signed in, so it writes its tier to the account. |
| The live site shows 403 Forbidden | `index.html` is missing in the subdomain folder. The zip's contents weren't uploaded to the right place. |