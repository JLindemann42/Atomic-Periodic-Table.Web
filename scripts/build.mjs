// Builds the static site into dist/: one HTML file per page, plus sitemap, robots.txt, llms.txt and JSON.
//   node scripts/build.mjs
// See site.config.mjs for SITE_URL / DATA_URL / LANG_CODE.
import { mkdir, writeFile, rm, cp, readdir } from 'node:fs/promises';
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

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');

const started = Date.now();
console.log(`Element data: ${config.dataUrl}`);
const elements = normalize(await loadRaw(config.dataUrl));

const basePath = new URL(config.siteUrl + '/').pathname; // "/Atomic-Periodic-Table.Web/" or "/"
const site = {
  config,
  basePath,
  href: (p) => basePath + p,
  abs: (p) => `${config.siteUrl}/${p}`,
  assetVersion: '',
};

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(join(root, 'src', 'static'), join(out, 'assets'), { recursive: true });

// Cache-bust assets by content.
const hash = createHash('sha1');
for (const f of (await readdir(join(out, 'assets'))).sort()) hash.update(f);
hash.update(String(started));
site.assetVersion = hash.digest('hex').slice(0, 8);

async function write(rel, content) {
  const file = join(out, rel);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

const all = pages(site, elements);
for (const page of all) {
  await write(join(page.path, 'index.html'), layout(site, page));
  // Extra files a page brings, e.g. a PRO table's content for /assets/pro/tables/.
  for (const [rel, content] of Object.entries(page.files || {})) await write(rel, content);
}

// 404 page (GitHub Pages serves /404.html for unknown paths).
await write(
  '404.html',
  layout(site, {
    path: '404/',
    title: 'Page not found',
    description: 'This page does not exist.',
    noindex: true,
    body: `<section class="card empty"><h2>Nothing here</h2><p>That page does not exist. <a href="${site.href('')}">Go to the periodic table</a>.</p></section>`,
  }),
);

// Machine-readable data.
for (const el of elements) await write(`elements/${el.slug}/data.json`, JSON.stringify(elementJson(site, el), null, 2));
// PRO values, loaded by account.js for signed-in users whose plan includes PRO.
for (const el of elements) await write(`assets/pro/${el.slug}.json`, JSON.stringify(elementProJson(site, el)));
await write(
  'assets/elements-index.json',
  JSON.stringify(elements.map((el) => [el.number, el.symbol, el.name, site.href(`elements/${el.slug}/`)])),
);

// Tools.
await write('assets/tool-data/elements.json', JSON.stringify(toolElements(elements)));
await write('assets/tool-data/flashcards.json', JSON.stringify(flashcardData(elements)));
await write('assets/pro/flashcards.json', JSON.stringify(flashcardProData(elements)));

// Language setting: element names, groups and descriptions in the other languages of Atomic-Shared-Data.
await Promise.all(
  config.languages
    .filter(([code]) => code !== config.lang)
    .map(async ([code]) => {
      try {
        const data = await loadRaw(config.dataUrl.replace(/elements_[a-z]+.json$/, `elements_${code}.json`));
        const out = {};
        for (const [slug, e] of Object.entries(data)) out[slug] = [e.element, present(e.element_group) ? e.element_group : '', present(e.description) ? e.description : ''];
        await write(`assets/lang/${code}.json`, JSON.stringify(out));
      } catch (err) {
        console.warn(`Language ${code} skipped: ${err.message}`);
      }
    }),
);

// Search engines.
const today = new Date().toISOString().slice(0, 10);
const indexable = all.filter((p) => !p.noindex);
await write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexable.map((p) => `  <url><loc>${site.abs(p.path)}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`,
);
await write(
  'robots.txt',
  `User-agent: *\nAllow: /\nDisallow: ${site.href('assets/pro/')}\nDisallow: ${site.href('account/')}\n\nSitemap: ${site.abs('sitemap.xml')}\n`,
);

// AI agents: https://llmstxt.org
await write(
  'llms.txt',
  `# ${config.name}

> ${config.description}

Every element has a page at ${site.abs('elements/{name}/')} and the same data as JSON at ${site.abs('elements/{name}/data.json')}.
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
  `ErrorDocument 404 ${site.href('404.html')}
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

console.log(`Built ${all.length} pages (${indexable.length} indexable) into dist/ in ${Date.now() - started} ms. Base path: ${basePath}`);
