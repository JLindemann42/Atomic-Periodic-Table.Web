# Atomic - Periodic Table (web)

The web version of Atomic - Periodic Table, ported from the
[Windows app](https://github.com/JLindemann42/Atomic-Periodic-Table.Windows).
Element data comes from [Atomic-Shared-Data](https://github.com/JLindemann42/Atomic-Shared-Data), the same files the
Windows and Android apps read.

It is a static site: every page is real HTML, built ahead of time, so search engines and AI crawlers can read it
without running JavaScript. JavaScript only adds the app behaviour (navigation pane, search suggestions, display modes,
settings).

## What is here

| URL | Page |
|---|---|
| `/` | The periodic table (`PeriodicTablePage`): display modes, random element, search |
| `/elements/` | All 118 elements as a filterable list (also the target of the search form without JS) |
| `/elements/{name}/` | One page per element (`ElementDetailsPage`), e.g. `/elements/iron/` |
| `/elements/{name}/data.json` | The element's data as JSON |
| `/settings/` | Theme and temperature unit |
| `/tables/...` | The Tables pages; PRO tables are gated |
| `/dictionary/`, `/calculator/`, `/unit-converter/`, `/equation-balancer/`, `/ideal-gas/`, `/flashcards/` | The Tools pages, with favorites that sync for PRO |
| `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt` | For search engines and AI agents |

Element pages carry a canonical URL, Open Graph tags and schema.org JSON-LD (`ChemicalSubstance`, `BreadcrumbList`).

**New here? Read [GUIDE.md](GUIDE.md)**: how to edit, preview, build and upload, step by step.

## Develop

Needs Node 22 or later; no npm packages.

```sh
npm run dev      # build, then serve at http://localhost:4321/
npm run build    # build into dist/
npm run release  # build, then pack dist/ into atomic-site.zip for uploading
```

Settings (environment variables, see `site.config.mjs`):

- `SITE_URL`: public URL including any base path. Defaults to `https://atomic.jlindemann.se`.
- `DATA_URL`: element data source. Defaults to `elements_en.json` on the `main` branch of Atomic-Shared-Data;
  point it at a local file to work offline, e.g. `DATA_URL=../Atomic-Shared-Data/elements/elements_en.json`.
- Languages: pages are English; each language is a pack in `assets/i18n/` built from `src/i18n/` and the element data. See GUIDE.md, *Translations*.

## Adding a page

1. Add or update its entry in `src/nav.mjs` (set `ready: true` once it exists).
2. Render it in `src/pages/index.mjs` with the same `path`.

Until then the navigation entry gets a "coming soon" page at its final URL.

## Layout

```
site.config.mjs        site URL, data source
scripts/build.mjs      builds dist/ (pages, sitemap, llms.txt, JSON)
scripts/serve.mjs      local static server
scripts/package.mjs    packs dist/ into atomic-site.zip
src/nav.mjs            navigation pane (mirrors MainWindow.xaml)
src/layout.mjs         app shell: title bar, pane, header, SEO tags
src/data.mjs           loads and normalises element data
src/pages/             page renderers (table, element, index of pages)
src/tiers.mjs          plans (Free, PRO, PRO+, PRO+ Ultimate) and feature lists
src/pages/pro.mjs      PRO page with purchase boxes
src/pages/account.mjs  account (user) page
src/pages/tables.mjs   the Tables pages (ported from Windows), PRO tables gated
src/pages/tools.mjs    the Tools pages; src/static/tools.js, chem.js and flashcards.js run them
data/tables/           reference tables imported from the Windows app (scripts/import-tables.mjs)
src/static/            styles.css, app.js, account.js (sign-in, plans, notes sync), sync.js (shared account
                       data: membership, notes merge; mirrors the apps), favicon (copied to /assets)
```

## Deploy

Live at **https://atomic.jlindemann.se**, hosted on Simply.com.

Updates are uploaded by hand:

1. `npm run release` builds the site and writes `atomic-site.zip`. It fetches the latest element data from
   Atomic-Shared-Data, so run it again after data changes too.
   (Or download the `atomic-site` artifact from the latest run of the **Build** workflow on GitHub.)
2. Unzip it and upload the contents into the subdomain's folder on Simply (FTP or the file manager), replacing
   what is there. `index.html`, `.htaccess`, `assets/` and `elements/` go directly in the folder. Show hidden files
   so `.htaccess` is included.

Only upload the built files, never the source (`src/`, `scripts/`, `site.config.mjs`, ...).
The build writes an `.htaccess` (404 page, charset, caching) for Simply's Apache.
