// Builds the static site into dist/: every page in every language, plus sitemap, robots.txt, llms.txt and JSON.
//   node scripts/build.mjs
// English is at the site root, every other language under /{code}/ (e.g. /sv/elements/iron/), with element data
// from Atomic-Shared-Data elements_{code}.json and texts from src/i18n/{code}.json.
// See site.config.mjs for SITE_URL / DATA_URL / LANGS.
import { mkdir, writeFile, rm, cp, readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../site.config.mjs';
import { loadRaw, normalize, present } from '../src/data.mjs';
import { layout } from '../src/layout.mjs';
import { pages } from '../src/pages/index.mjs';
import { elementJson, elementProJson } from '../src/pages/element.mjs';
import { text, truncate } from '../src/format.mjs';
import { toolElements, flashcardData, flashcardProData } from '../src/tooldata.mjs';
import { makeT, extractStrings, clientStrings } from '../src/i18n.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');
const started = Date.now();

const basePath = new URL(config.siteUrl + '/').pathname; // "/" in production
const dataUrl = (code) => config.dataUrl.replace(/elements_[a-z]+\.json$/, `elements_${code}.json`);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(join(root, 'src', 'static'), join(out, 'assets'), { recursive: true });

// Cache-bust assets by content.
const hash = createHash('sha1');
for (const f of (await readdir(join(out, 'assets'))).sort()) hash.update(f);
hash.update(String(started));
const assetVersion = hash.digest('hex').slice(0, 8);

// The strings the browser scripts translate: T('…') in src/static/*.js.
const clientKeys = new Set();
for (const f of await readdir(join(root, 'src', 'static'))) {
  if (f.endsWith('.js')) for (const s of extractStrings(await readFile(join(root, 'src', 'static', f), 'utf8'), 'T').concat(extractStrings(await readFile(join(root, 'src', 'static', f), 'utf8'), '_T'))) clientKeys.add(s);
}

async function write(rel, content) {
  const file = join(out, rel);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

console.log(`Element data: ${dataUrl('{lang}')}`);
const enRaw = await loadRaw(dataUrl(config.defaultLang));
const languages = [];
for (const [code, name] of config.languages) {
  try {
    const raw = code === config.defaultLang ? enRaw : await loadRaw(dataUrl(code));
    languages.push({ code, name, raw, dir: config.rtl.includes(code) ? 'rtl' : 'ltr' });
  } catch (err) {
    console.warn(`Language ${code} skipped: no element data (${err.message})`);
  }
}

/** The build context for one language. */
function siteFor(lang) {
  const prefix = lang.code === config.defaultLang ? '' : `${lang.code}/`;
  const t = makeT(lang.code);
  return {
    config,
    lang: lang.code,
    dir: lang.dir,
    languages: languages.map(({ code, name }) => ({ code, name, prefix: code === config.defaultLang ? '' : `${code}/` })),
    t,
    client: clientStrings(t.strings, clientKeys),
    basePath, // the site root: shared assets live here
    prefix, // this language's folder, '' for English
    href: (p) => basePath + prefix + p, // a page in this language
    asset: (p) => basePath + 'assets/' + p, // a shared file in /assets/
    data: (p) => `assets/${prefix}${p}`, // a generated, language-specific file: path in dist/
    dataHref: (p) => `${basePath}assets/${prefix}${p}`, // … and its URL
    abs: (p) => `${config.siteUrl}/${prefix}${p}`,
    absIn: (code, p) => `${config.siteUrl}/${code === config.defaultLang ? '' : `${code}/`}${p}`,
    assetVersion,
  };
}

const sitemap = [];
let pageCount = 0;
let enSite;
let enElements;

for (const lang of languages) {
  const site = siteFor(lang);
  const elements = normalize(lang.raw, enRaw, site.t);
  if (lang.code === config.defaultLang) {
    enSite = site;
    enElements = elements;
  }

  const all = pages(site, elements);
  for (const page of all) {
    await write(join(site.prefix, page.path, 'index.html'), layout(site, page));
    // Extra files a page brings, e.g. a PRO table's content (paths from site.data()).
    for (const [rel, content] of Object.entries(page.files || {})) await write(rel, content);
    if (!page.noindex) sitemap.push({ lang: lang.code, path: page.path });
  }
  pageCount += all.length;

  // Machine-readable data.
  for (const el of elements) await write(`${site.prefix}elements/${el.slug}/data.json`, JSON.stringify(elementJson(site, el), null, 2));
  // PRO values, loaded by account.js for signed-in users whose plan includes PRO.
  for (const el of elements) await write(site.data(`pro/${el.slug}.json`), JSON.stringify(elementProJson(site, el)));
  await write(site.data('elements-index.json'), JSON.stringify(elements.map((el, i) => [el.number, el.symbol, el.name, site.href(`elements/${el.slug}/`), ...(enElements && enElements[i].name !== el.name ? [enElements[i].name] : [])])));

  // The browser scripts' texts (T('…')), one cached file per language instead of inside every page.
  if (lang.code !== config.defaultLang) await write(site.data('i18n.js'), `window.ATOMIC_I18N=${JSON.stringify(site.client).replace(/</g, '\\u003c')};\n`);

  // Tools.
  await write(site.data('tool-data/elements.json'), JSON.stringify(toolElements(elements)));
  await write(site.data('tool-data/flashcards.json'), JSON.stringify(flashcardData(elements, site.t)));
  await write(site.data('pro/flashcards.json'), JSON.stringify(flashcardProData(elements)));

  console.log(`  ${lang.code}: ${all.length} pages, ${Object.keys(site.t.strings).length} translated strings`);
}

// 404 page (Apache serves /404.html for unknown paths): English.
await write(
  '404.html',
  layout(enSite, {
    path: '404/',
    title: 'Page not found',
    description: 'This page does not exist.',
    noindex: true,
    body: `<section class="card empty"><h2>Nothing here</h2><p>That page does not exist. <a href="${enSite.href('')}">Go to the periodic table</a>.</p></section>`,
  }),
);

// Search engines: every page in every language, with the other languages as alternates.
const today = new Date().toISOString().slice(0, 10);
const byPath = new Map();
for (const s of sitemap) byPath.set(s.path, [...(byPath.get(s.path) || []), s.lang]);
await write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${sitemap
  .map(({ lang, path }) => {
    const alts = byPath.get(path).map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${enSite.absIn(l, path)}"/>`).join('\n');
    return `  <url><loc>${enSite.absIn(lang, path)}</loc><lastmod>${today}</lastmod>\n${alts}\n  </url>`;
  })
  .join('\n')}
</urlset>
`,
);
const disallow = ['assets/pro/', 'account/', ...languages.filter((l) => l.code !== config.defaultLang).flatMap((l) => [`assets/${l.code}/pro/`, `${l.code}/account/`])];
await write('robots.txt', `User-agent: *\nAllow: /\n${disallow.map((p) => `Disallow: ${basePath}${p}`).join('\n')}\n\nSitemap: ${enSite.abs('sitemap.xml')}\n`);

// AI agents: https://llmstxt.org (English)
const site = enSite;
const elements = enElements;
await write(
  'llms.txt',
  `# ${config.name}

> ${config.description}

Every element has a page at ${site.abs('elements/{name}/')} and the same data as JSON at ${site.abs('elements/{name}/data.json')}.
The site is also available in ${languages.filter((l) => l.code !== config.defaultLang).map((l) => `${l.name} (${site.absIn(l.code, '')})`).join(', ')}.
Data source: ${config.dataRepo}

## Pages

- [Periodic table](${site.abs('')}): the full table, linking to every element
- [All elements](${site.abs('elements/')}): list with atomic weight, group and phase

## Elements

${elements
  .map((el) => `- [${el.name} (${el.symbol})](${site.abs(`elements/${el.slug}/`)}): element ${el.number}, ${el.category.label.toLowerCase()}${present(el.raw.element_atomicmass) ? `, atomic weight ${text(el.raw.element_atomicmass)}` : ''}`)
  .join('\n')}
`,
);
await write(
  'llms-full.txt',
  elements
    .map((el) => {
      const e = el.raw;
      return `# ${el.name} (${el.symbol})\nURL: ${site.abs(`elements/${el.slug}/`)}\nAtomic number: ${el.number}\nGroup: ${el.category.label}\nAtomic weight: ${text(e.element_atomicmass)}\nElectron configuration: ${text(e.element_electron_config)}\nPhase (STP): ${text(e.element_phase)}\nMelting point: ${text(e.element_melting_celsius)}\nBoiling point: ${text(e.element_boiling_celsius)}\nDensity: ${text(e.element_density)}\nElectronegativity: ${text(e.element_electronegativty)}\nDiscovered: ${text(e.element_year)}${present(e.element_discovered_name) ? ` by ${e.element_discovered_name}` : ''}\n\n${truncate(e.description, 1200)}\n`;
    })
    .join('\n'),
);

// Apache (Simply.com web hosting): own 404 page, utf-8, and long caching for versioned assets.
await write(
  '.htaccess',
  `ErrorDocument 404 ${basePath}404.html
DirectoryIndex index.html
AddDefaultCharset utf-8
AddType text/plain .txt
AddType application/json .json

<IfModule mod_headers.c>
  # styles.css is requested with ?v=<hash>, so it can be cached for a long time. Scripts import each other
  # without ?v=, so they are cached for an hour like the pages.
  <FilesMatch "\\.css$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
  <FilesMatch "\\.(html|js|json|xml|txt)$">
    Header set Cache-Control "public, max-age=3600"
  </FilesMatch>
</IfModule>
`,
);

console.log(`Built ${pageCount} pages in ${languages.length} languages into dist/ in ${Date.now() - started} ms.`);
