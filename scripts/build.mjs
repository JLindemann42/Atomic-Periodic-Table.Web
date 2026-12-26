// Builds the static site into dist/: one HTML file per page, plus sitemap, robots.txt, llms.txt and JSON.
//   node scripts/build.mjs
// Pages are built once, in English. Every other language is a language pack, assets/i18n/{code}.json: the texts
// (src/i18n/{code}.json) and the element data that differs from English (Atomic-Shared-Data elements_{code}.json).
// assets/translate.js applies the chosen pack in the browser. See site.config.mjs for SITE_URL / DATA_URL.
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
import { makeT, loadStrings } from '../src/i18n.mjs';
import { mailTexts } from '../src/mail.mjs';
import { iconSprite, setIconSprite } from '../src/icons.mjs';
import { aiData } from '../src/ai.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');
const started = Date.now();

const basePath = new URL(config.siteUrl + '/').pathname; // "/" in production
const dataUrl = (code) => config.dataUrl.replace(/elements_[a-z]+\.json$/, `elements_${code}.json`);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(join(root, 'src', 'static'), join(out, 'assets'), { recursive: true });
await writeFile(join(out, 'assets', 'icons.svg'), iconSprite());

// Cache-bust assets by content.
const hash = createHash('sha1');
for (const f of (await readdir(join(out, 'assets'))).sort()) hash.update(f);
hash.update(String(started));
const assetVersion = hash.digest('hex').slice(0, 8);
setIconSprite(`${basePath}assets/icons.svg?v=${assetVersion}`);

// Scripts import each other ('./i18n.js'); give those imports this build's version too, so a page always gets one
// matching set of scripts and none of them can be an older copy from the browser's cache.
for (const f of await readdir(join(out, 'assets'))) {
  if (!f.endsWith('.js')) continue;
  const file = join(out, 'assets', f);
  const code = await readFile(file, 'utf8');
  const versioned = code.replace(/((?:\bfrom|\bimport\()\s*)(['"])(\.\/[^'"?]+\.js)\2/g, (m, pre, q, path) => `${pre}${q}${path}?v=${assetVersion}${q}`);
  if (versioned !== code) await writeFile(file, versioned);
}

async function write(rel, content) {
  const file = join(out, rel);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

console.log(`Element data: ${dataUrl('{lang}')}`);
const enRaw = await loadRaw(dataUrl(config.defaultLang));

const site = {
  config,
  lang: config.defaultLang,
  languages: config.languages.map(([code, name]) => ({ code, name })),
  t: makeT(config.defaultLang), // pages are English; t() marks the texts the language packs translate
  basePath,
  href: (p) => basePath + p,
  asset: (p) => basePath + 'assets/' + p,
  data: (p) => `assets/${p}`, // a generated file: its path in dist/
  dataHref: (p) => `${basePath}assets/${p}`, // … and its URL
  abs: (p) => `${config.siteUrl}/${p}`,
  assetVersion,
};
const elements = normalize(enRaw, enRaw, site.t);

const all = pages(site, elements);
for (const page of all) {
  await write(join(page.path, 'index.html'), layout(site, page));
  // Extra files a page brings, e.g. a PRO table's content for /assets/pro/tables/.
  for (const [rel, content] of Object.entries(page.files || {})) await write(rel, content);
}

// Machine-readable data.
for (const el of elements) await write(`elements/${el.slug}/data.json`, JSON.stringify(elementJson(site, el), null, 2));
// PRO values, loaded by account.js for signed-in users whose plan includes PRO.
for (const el of elements) await write(site.data(`pro/${el.slug}.json`), JSON.stringify(elementProJson(site, el)));
await write(site.data('elements-index.json'), JSON.stringify(elements.map((el) => [el.number, el.symbol, el.name, site.href(`elements/${el.slug}/`), el.category.key])));

// Ask Atomic: the element data the chat answers from (src/ai.mjs, assets/ai.js).
await write(site.data('ai/elements.json'), JSON.stringify(aiData(elements, config.emissionSpectrumUrl('{symbol}'))));

// Tools.
await write(site.data('tool-data/elements.json'), JSON.stringify(toolElements(elements)));

// Exchange rates from SEK, for the PRO page's approximate local prices (Stripe charges in SEK). The European Central
// Bank's daily rates, fetched here so visitors' browsers never ask a third party. If the fetch fails (offline), the
// last rates saved in data/rates.json are used; a successful fetch refreshes that file.
{
  const ratesFile = join(root, 'data', 'rates.json');
  let rates = null;
  try {
    const res = await fetch('https://api.frankfurter.dev/v1/latest?base=SEK', { signal: AbortSignal.timeout(8000) });
    if (res.ok) rates = await res.json();
  } catch {}
  if (rates?.rates) await writeFile(ratesFile, JSON.stringify({ date: rates.date, base: 'SEK', rates: rates.rates }, null, 2) + '\n');
  else rates = JSON.parse(await readFile(ratesFile, 'utf8'));
  await write(site.data('rates.json'), JSON.stringify({ date: rates.date, base: 'SEK', rates: rates.rates }));
  console.log(`Exchange rates: ${rates.date}${rates === null ? '' : ''}`);
}
// Learn's posts: the guides and articles of the homepage, saved at build time (data/learn-posts.json keeps the last
// good copy for an offline build). Only what src/static/learn.js reads, and only posts that are a guide or an article.
{
  const file = join(root, 'data', 'learn-posts.json');
  const slim = (p) => ({
    id: p.id, date_gmt: p.date_gmt, title: { rendered: p.title?.rendered || '' }, content: { rendered: p.content?.rendered || '' },
    jetpack_featured_media_url: p.jetpack_featured_media_url || '',
    terms: (p._embedded?.['wp:term'] || []).flat().map((t) => ({ slug: t.slug, name: t.name, taxonomy: t.taxonomy })),
  });
  const isLearn = (p) => p.terms.some((t) => ['guides', 'guide', 'article'].includes(String(t.slug).toLowerCase()));
  let posts = null;
  try {
    const all = [];
    for (let page = 1, pages = 1; page <= pages && page <= 10; page++) {
      const res = await fetch(`${config.learnPostsUrl}&page=${page}`, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      pages = Number(res.headers.get('x-wp-totalpages')) || 1;
      all.push(...(await res.json()).map(slim));
    }
    posts = all.filter(isLearn);
    await writeFile(file, JSON.stringify(posts) + '\n');
  } catch (e) {
    try { posts = JSON.parse(await readFile(file, 'utf8')); } catch { posts = []; }
  }
  await write(site.data('learn/posts.json'), JSON.stringify(posts));
  console.log(`Learn posts: ${posts.length}`);

  // Ask Atomic's answers to what the guides ask (assets/ai-guides.js): the questions each guide suggests under its
  // "Ask Atomic" heading, answered in data/guide-answers.json, and its "Check yourself" questions with the right
  // option from the answer key. A suggested question with no answer there is listed, so a new guide gets one.
  const answers = JSON.parse(await readFile(join(root, 'data', 'guide-answers.json'), 'utf8'));
  const key = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();
  const curated = new Map(Object.entries(answers).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [key(k), v]));
  const decode = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d)))
    .replace(/&(amp|lt|gt|quot|nbsp|hellip|rsquo|lsquo|ldquo|rdquo|ndash|mdash|minus);/g, (m, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', minus: '−' })[n])
    .replace(/\s+/g, ' ').trim();
  const out = [];
  const missing = [];
  for (const post of posts) {
    const isGuide = post.terms.some((t) => ['guides', 'guide'].includes(String(t.slug).toLowerCase()));
    if (!isGuide) continue;
    const title = decode(post.title.rendered);
    const blocks = [...post.content.rendered.matchAll(/<(p|ul|ol|details|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => ({ tag: m[1].toLowerCase(), html: m[2] }));
    let section = '';
    blocks.forEach((b, i) => {
      if (/^h\d$/.test(b.tag)) { section = decode(b.html).toLowerCase(); return; }
      if (section === 'ask atomic' && b.tag === 'ul') {
        for (const li of b.html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)) {
          const q = decode(li[1]).replace(/^[“"]|[”"]$/g, '').trim();
          const a = curated.get(key(q));
          if (a === undefined) missing.push(`${q} (${title})`);
          else if (a !== '@engine') out.push({ kind: 'ask', q, a, id: post.id, title });
        }
      }
      // A question: a paragraph numbered "1." followed by options lettered A), B)..., answered in the next Details.
      if (b.tag === 'ul' && i > 0 && blocks[i - 1].tag === 'p') {
        const opts = [...b.html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => decode(m[1]));
        if (opts.length < 2 || !opts.every((o, j) => o.startsWith(`${String.fromCharCode(65 + j)})`) || o.startsWith(`${String.fromCharCode(65 + j)}.`))) return;
        const head = decode(blocks[i - 1].html);
        const n = Number((head.match(/^(\d+)[.)]/) || [])[1]);
        const details = blocks.slice(i + 1).find((x) => x.tag === 'details' || /^h\d$/.test(x.tag));
        if (!n || !details || details.tag !== 'details') return;
        const pick = [...decode(details.html).matchAll(/(\d+)\s*[.):]\s*([A-Z])\b/g)].find((m) => Number(m[1]) === n);
        const right = pick && opts[pick[2].charCodeAt(0) - 65];
        if (right) out.push({ kind: 'quiz', q: head.replace(/^\d+[.)]\s*/, ''), a: right.replace(/^[A-Z][.)]\s*/, ''), id: post.id, title });
      }
    });
  }
  await write(site.data('learn/answers.json'), JSON.stringify(out));
  console.log(`Ask Atomic, guide answers: ${out.filter((x) => x.kind === 'ask').length} suggested, ${out.filter((x) => x.kind === 'quiz').length} quiz questions`);
  if (missing.length) console.warn(`Ask Atomic has no answer yet in data/guide-answers.json to ${missing.length} question(s) a guide suggests:\n  ${[...new Set(missing)].join('\n  ')}`);
}
await write(site.data('tool-data/flashcards.json'), JSON.stringify(flashcardData(elements)));
await write(site.data('pro/flashcards.json'), JSON.stringify(flashcardProData(elements)));

// ---------- Language packs ----------
// { v, lang, dir, strings: {English: text}, names: {English name: name}, values: {English value: value},
//   el: {slug: {English value: value}} } — `values` holds the words shared by many elements (phases, groups,
// appearances); `el` the descriptions and the few values that translate differently for one element.
const packSizes = [];
for (const [code] of config.languages) {
  if (code === config.defaultLang) continue;
  let raw;
  try {
    raw = await loadRaw(dataUrl(code));
  } catch (err) {
    console.warn(`Language ${code}: no element data (${err.message}); texts only`);
    raw = {};
  }
  const names = {};
  const values = {};
  const el = {};
  for (const [slug, e] of Object.entries(raw)) {
    const en = enRaw[slug];
    if (!en) continue;
    for (const [k, v] of Object.entries(e)) {
      const ev = en[k];
      if (typeof v !== 'string' || typeof ev !== 'string' || !present(v) || !present(ev) || v.trim() === ev.trim()) continue;
      const key = ev.trim();
      const val = v.trim();
      if (k === 'element') names[key] = val;
      else if (k === 'description' || (key in values && values[key] !== val)) (el[slug] ||= {})[key] = val;
      else values[key] = val;
    }
  }
  const pack = { v: assetVersion, lang: code, dir: config.rtl.includes(code) ? 'rtl' : 'ltr', strings: loadStrings(code), names, values, el };
  const json = JSON.stringify(pack);
  await write(site.data(`i18n/${code}.json`), json);
  packSizes.push(`${code} ${Math.round(json.length / 1024)} KB`);
}
console.log(`Language packs: ${packSizes.join(', ')}`);

// 404 page (Apache serves /404.html for unknown paths).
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

// Search engines.
const today = new Date().toISOString().slice(0, 10);
const indexable = all.filter((p) => !p.noindex);
if (!config.test) await write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexable.map((p) => `  <url><loc>${site.abs(p.path)}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`,
);
// A test build turns every crawler away (site.config.mjs `test`).
await write('robots.txt', config.test ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nDisallow: ${basePath}assets/pro/\nDisallow: ${basePath}account/\n\nSitemap: ${site.abs('sitemap.xml')}\n`);
if (config.test) console.log('Test build: noindex everywhere, robots.txt disallows all, no sitemap; Analytics and the Ads tag as on the live site.');

// AI agents: https://llmstxt.org
await write(
  'llms.txt',
  `# ${config.name}

> ${config.description}

Every element has a page at ${site.abs('elements/{name}/')} and the same data as JSON at ${site.abs('elements/{name}/data.json')}.
Texts and element data in other languages: ${site.abs('assets/i18n/')}{code}.json (${config.languages.map(([c]) => c).filter((c) => c !== config.defaultLang).join(', ')}).
Data source: ${config.dataRepo}

## Pages

- [Periodic table](${site.abs('')}): the full table, linking to every element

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

// Purchase confirmation mails: the PHP script, its settings and the mail in every language. api/data/ holds the
// script's runtime files and is closed to the web.
await write('api/purchase-mail.php', await readFile(join(root, 'src', 'server', 'purchase-mail.php'), 'utf8'));
await write('api/mail-config.json', JSON.stringify({ projectId: config.firebase.projectId, from: config.mail.from, fromName: config.mail.fromName, replyTo: config.mail.replyTo, siteUrl: site.abs('') }, null, 2));
await write('api/mail-texts.json', JSON.stringify(mailTexts([config.defaultLang, ...config.languages.map(([c]) => c).filter((c) => c !== config.defaultLang)], makeT), null, 1));
await write('api/data/.htaccess', 'Require all denied\n');

// Apache (Simply.com web hosting): own 404 page, utf-8, and long caching for versioned assets.
await write(
  '.htaccess',
  `# The element list was removed; its address goes to the periodic table.
RedirectMatch 301 ^${basePath}elements/?$ ${basePath}
ErrorDocument 404 ${basePath}404.html
DirectoryIndex index.html
AddDefaultCharset utf-8
AddType text/plain .txt
AddType application/json .json

<IfModule mod_headers.c>
${config.test ? '  # A test build: nothing here may be indexed, pages, data or pictures.\n  Header set X-Robots-Tag "noindex, nofollow"\n' : ''}  # Pages and data are checked with the server on every visit ("no-cache" still lets the browser keep them and
  # reuse its copy after a quick 304 Not Modified), so an upload is seen at once and pages never mix with an
  # older upload's files.
  <FilesMatch "\\.(html|json|xml|txt|svg|png|webmanifest)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
  # Styles, scripts and the icon sprite are always requested with ?v=<build> (scripts' imports included, see the
  # build), so each build's copies are new addresses and can be kept for a year. Fonts never change.
  <FilesMatch "(\\.css|\\.js|^icons\\.svg|\\.otf)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
</IfModule>
`,
);

console.log(`Built ${all.length} pages (${indexable.length} indexable) into dist/ in ${Date.now() - started} ms.`);
