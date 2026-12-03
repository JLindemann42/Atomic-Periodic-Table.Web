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
| `/tables/...`, `/dictionary/`, ... | Placeholders for pages not ported yet (`noindex`) |
| `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt` | For search engines and AI agents |

Element pages carry a canonical URL, Open Graph tags and schema.org JSON-LD (`ChemicalSubstance`, `BreadcrumbList`).

## Develop

Needs Node 20 or later; no npm packages.

```sh
npm run dev      # build, then serve at http://localhost:4321/
npm run build    # build into dist/
```

Settings (environment variables, see `site.config.mjs`):

- `SITE_URL`: public URL including any base path. Defaults to `https://atomic.jlindemann.se`.
- `DATA_URL`: element data source. Defaults to `elements_en.json` on the `main` branch of Atomic-Shared-Data;
  point it at a local file to work offline, e.g. `DATA_URL=../Atomic-Shared-Data/elements/elements_en.json`.
- `LANG_CODE`: which language file to build (`en` by default).

## Adding a page

1. Add or update its entry in `src/nav.mjs` (set `ready: true` once it exists).
2. Render it in `src/pages/index.mjs` with the same `path`.

Until then the navigation entry gets a "coming soon" page at its final URL.

## Layout

```
site.config.mjs        site URL, data source
scripts/build.mjs      builds dist/ (pages, sitemap, llms.txt, JSON)
scripts/serve.mjs      local static server
src/nav.mjs            navigation pane (mirrors MainWindow.xaml)
src/layout.mjs         app shell: title bar, pane, header, SEO tags
src/data.mjs           loads and normalises element data
src/pages/             page renderers (table, element, index of pages)
src/static/            styles.css, app.js, favicon (copied to /assets)
```

## Deploy

Live at **https://atomic.jlindemann.se**, hosted on Simply.com.

`.github/workflows/deploy.yml` builds and uploads `dist/` over FTPS on every push to `main`, daily (to pick up data
changes), on manual run, and on a `repository_dispatch` of type `element-data-updated`. Only changed files are
uploaded. It needs these repository settings (Settings → Secrets and variables → Actions):

| Kind | Name | Value |
|---|---|---|
| Secret | `FTP_SERVER` | FTP host from Simply's control panel |
| Secret | `FTP_USERNAME` | FTP user |
| Secret | `FTP_PASSWORD` | FTP password |
| Variable | `FTP_SERVER_DIR` | The subdomain's web folder on the FTP server, ending in `/` |
| Variable | `SITE_URL` | Optional, defaults to `https://atomic.jlindemann.se` |

The build writes an `.htaccess` (404 page, charset, caching) for Simply's Apache.
