// Learn (the Android app's LearnFragment, GuideActivity, LearnContent and WordPressPosts): the homepage's posts as
// guides and articles, read here section by section, and the flashcards in their own tab.
//
// What a post becomes is decided on the homepage by its categories and tags, as in the app: in the "guides" category
// or tagged "guide" it is a guide (every Heading 2 starts a section; its tags give its subject, level and topic),
// tagged "article" it is an article, anything else stays on the homepage. The HTML is taken apart into blocks and
// rebuilt from an allowlist, so a post can never run script here.
//
// Order: newest first in the lists. Within a subject's level (Beginner, Intermediate, Advanced) the oldest first, so
// a series reads in the order it was published; posts published at the same time go by the number they give
// themselves ("Guide 4 of 20"), which keeps a batch published together in its intended order.
import { T, LANG, BASE } from './i18n.js';
import { loadLearn, openAt, finish, resumeAt, currentSubject, currentLevel, journey, bandOrder, BAND_SIZE } from './learn-progress.js';
import { overviewCard } from './flashcards.js';
import { hasAnyPro } from './state.js';
import { due } from './study.js';
import { USUAL, panelOf } from './learn-art.js';

const root = document.querySelector('[data-learn]');
if (root) init();

function init() {
  const panels = Object.fromEntries([...root.querySelectorAll('[data-learn-panel]')].map((p) => [p.dataset.learnPanel, p]));
  const tabs = [...root.querySelectorAll('[data-learn-tab]')];
  const reader = root.querySelector('[data-learn-reader]');
  const toolbar = root.querySelector('.learn-toolbar');
  const search = root.querySelector('[data-learn-search]');
  let entries = [];
  let state = 'loading';
  let page = null; // a subject or topic page over the Guides tab: { kind: 'subject' | 'topic', key }
  let query = '';

  // ---------- Posts ----------
  const GUIDE_TERM = 'guides', GUIDE_TAG = 'guide', ARTICLE_TERM = 'article';
  const SUBJECTS = ['introduction', 'chemistry', 'physics', 'mathematics', 'biology', 'water'];
  const LEVELS = ['beginner', 'intermediate', 'advanced'];
  const SUBJECT_NAMES = { introduction: T('Introduction'), chemistry: T('Chemistry'), physics: T('Physics'), mathematics: T('Mathematics'), biology: T('Biology'), water: T('Water') };
  const LEVEL_NAMES = { beginner: T('Beginner'), intermediate: T('Intermediate'), advanced: T('Advanced'), '': T('More guides') };
  const decode = (s) => { const t = document.createElement('textarea'); t.innerHTML = String(s || ''); return t.value; };

  function terms(post) {
    if (Array.isArray(post.terms)) return post.terms;
    return ((post._embedded && post._embedded['wp:term']) || []).flat().map((t) => ({ slug: t.slug, name: t.name, taxonomy: t.taxonomy }));
  }

  function entry(post) {
    const title = decode(post.title && post.title.rendered).trim();
    const ts = terms(post).map((t) => ({ slug: String(t.slug || '').toLowerCase(), name: decode(t.name || t.slug), isTag: t.taxonomy === 'post_tag' }));
    const slugs = ts.map((t) => t.slug);
    const isGuide = slugs.includes(GUIDE_TERM) || slugs.includes(GUIDE_TAG);
    if (!isGuide && !slugs.includes(ARTICLE_TERM)) return null;
    const doc = new DOMParser().parseFromString(`<body>${(post.content && post.content.rendered) || ''}</body>`, 'text/html');
    const text = doc.body.textContent || '';
    const sections = walk(doc.body, title, isGuide);
    if (!sections.length) return null;
    const number = (text.match(/\bGuide\s+(\d+)\s+of\s+(\d+)\b/i) || [])[1];
    const topic = isGuide ? ts.find((t) => t.isTag && !SUBJECTS.includes(t.slug) && !LEVELS.includes(t.slug) && ![GUIDE_TERM, GUIDE_TAG, ARTICLE_TERM].includes(t.slug)) : null;
    return {
      id: `post-${post.id}`,
      kind: isGuide ? 'guide' : 'article',
      subject: isGuide ? SUBJECTS.find((s) => slugs.includes(s)) || 'chemistry' : '',
      topic: topic ? topic.name.charAt(0).toUpperCase() + topic.name.slice(1) : null,
      level: isGuide ? LEVELS.find((l) => slugs.includes(l)) || null : null,
      title,
      tile: (title.match(/\p{L}+/u) || [''])[0].slice(0, 2).toLowerCase().replace(/^./, (c) => c.toUpperCase()),
      minutes: Math.max(1, Math.ceil(text.split(/\s+/).filter(Boolean).length / 200)),
      number: number ? Number(number) : null,
      published: post.date_gmt ? Date.parse(`${post.date_gmt}Z`) : null,
      image: /^https?:\/\//.test(post.jetpack_featured_media_url || '') ? post.jetpack_featured_media_url : null,
      sections,
    };
  }

  // ---------- Taking a post apart (WordPressPosts.Walker) ----------
  const SAFE = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'BR', 'SUB', 'SUP', 'CODE', 'A', 'UL', 'OL', 'LI']);
  const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  /** The node's content as HTML with only the allowed tags; anything else is unwrapped to its text. */
  function clean(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) out += escHtml(n.nodeValue);
      else if (n.nodeType === 1) {
        const tag = n.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME') continue;
        if (!SAFE.has(tag)) { out += clean(n); continue; }
        if (tag === 'BR') { out += '<br>'; continue; }
        if (tag === 'A') {
          const href = n.getAttribute('href') || '';
          let url = '';
          try { url = new URL(href, 'https://jlindemann.se/homepage/').href; } catch {}
          out += /^https?:/.test(url) ? `<a href="${escHtml(url)}" target="_blank" rel="noopener">${clean(n)}</a>` : clean(n);
          continue;
        }
        out += `<${tag.toLowerCase()}>${clean(n)}</${tag.toLowerCase()}>`;
      }
    }
    return out;
  }
  const htmlOf = (el) => { const d = document.createElement('div'); d.append(el.cloneNode(true)); return clean(d); };
  const textOnly = (html) => { const d = document.createElement('div'); d.innerHTML = html; return (d.textContent || '').trim(); };

  const ASK_HEADING = 'ask atomic';
  const ANSWER_KEY = /(\d+)\s*[.):]\s*([A-Z])\b/g;
  const QUESTION_NUMBER = /^(\d+)[.)]\s*/;
  const OPTION_LETTER = /^([A-Z])[.)]\s+/;

  function walk(body, title, isGuide) {
    const sections = [];
    let sectionTitle = title;
    let blocks = [];
    let question = null;
    let lastHeading = '';
    const quizzes = new Map();
    const used = new Set();
    const flushQuestion = () => { if (question) blocks.push({ type: 'text', html: escHtml(`Q: ${question}`) }); question = null; };
    const close = () => { flushQuestion(); if (blocks.length) sections.push({ title: sectionTitle, blocks }); blocks = []; };
    const add = (b) => { flushQuestion(); blocks.push(b); };
    const addHtml = (html) => { if (textOnly(html)) add({ type: 'text', html }); };
    const withoutPrefix = (el, re) => { const c = el.cloneNode(true); const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { if (t.nodeValue.trim()) { t.nodeValue = t.nodeValue.trimStart().replace(re, ''); break; } } return htmlOf(c).replace(/^<[^>]+>|<\/[^>]+>$/g, ''); };
    const isOptionList = (el) => el.tagName === 'UL' && el.children.length >= 2 && [...el.children].every((li, i) => (li.textContent.match(OPTION_LETTER) || [])[1] === String.fromCharCode(65 + i));

    // Multiple choice: numbered paragraphs, each followed by options lettered A), B)..., then a Details block with the answers.
    if (isGuide) for (const details of body.querySelectorAll('details')) {
      const answers = {};
      for (const m of (details.textContent || '').matchAll(ANSWER_KEY)) answers[Number(m[1])] = m[2].charCodeAt(0) - 65;
      if (!Object.keys(answers).length) continue;
      const lists = [];
      for (let s = details.previousElementSibling; s && !/^H[1-6]$/.test(s.tagName) && s.tagName !== 'DETAILS'; s = s.previousElementSibling) if (isOptionList(s)) lists.unshift(s);
      let found = 0;
      lists.forEach((list, i) => {
        const p = list.previousElementSibling;
        if (!p || p.tagName !== 'P') return;
        const n = Number((p.textContent.match(QUESTION_NUMBER) || [])[1]) || i + 1;
        const correct = answers[n];
        if (correct == null || correct >= list.children.length) return;
        quizzes.set(p, { type: 'quiz', question: withoutPrefix(p, QUESTION_NUMBER), options: [...list.children].map((li) => withoutPrefix(li, OPTION_LETTER)), correct });
        used.add(list);
        found++;
      });
      if (found && found === lists.length) used.add(details);
    }

    const visit = (el) => {
      if (quizzes.has(el)) { add(quizzes.get(el)); return; }
      if (used.has(el)) return;
      const tag = el.tagName;
      if (/^H[1-6]$/.test(tag)) {
        const text = el.textContent.trim();
        if (!text) return;
        lastHeading = text;
        if (isGuide && tag === 'H2') { close(); sectionTitle = text; } else add({ type: 'heading', text });
      } else if (tag === 'P') {
        el.querySelectorAll('img').forEach((img) => image(img, null));
        const text = el.textContent.trim();
        if (isGuide) {
          if (text.startsWith('A:') && question) { blocks.push({ type: 'check', question, answer: text.slice(2).trim() }); question = null; return; }
          if (text.startsWith('Q:')) { flushQuestion(); question = text.slice(2).trim(); return; }
          if (text.startsWith('[orbitals]')) {
            const cells = text.slice(10).split('|').map((c) => c.trim());
            if (cells.length >= 3 && subshells(cells[2]).length) { add({ type: 'orbitals', element: cells[0], name: cells[1], config: cells[2], note: cells[3] || '' }); return; }
          }
        }
        addHtml(htmlOf(el).replace(/^<p>|<\/p>$/g, ''));
      } else if (tag === 'UL') { if (!(isGuide && lastHeading.toLowerCase() === ASK_HEADING && askList(el))) addHtml(htmlOf(el)); }
      else if (tag === 'OL') addHtml(htmlOf(el));
      else if (tag === 'BLOCKQUOTE' || tag === 'PRE') addHtml(clean(el));
      else if (tag === 'TABLE') table(el);
      else if (tag === 'IMG') image(el, null);
      else if (tag.toLowerCase() === 'svg') drawing(el, null);
      else if (tag === 'FIGURE') {
        const t = el.querySelector('table'), imgs = el.querySelectorAll('img'), a = el.querySelector('a[href]');
        const svgs = el.querySelectorAll('svg');
        // The guides' illustrations: an SVG drawing in a figure, with its caption under it.
        if (svgs.length) svgs.forEach((s) => drawing(s, (el.querySelector('figcaption') || {}).textContent || null));
        else if (t) table(t);
        else if (imgs.length) imgs.forEach((img) => image(img, (el.querySelector('figcaption') || {}).textContent || null));
        else if (a && a.textContent.trim()) addHtml(htmlOf(a));
      } else if (['SCRIPT', 'STYLE', 'IFRAME', 'HR', 'NOSCRIPT'].includes(tag)) return;
      else for (const c of el.children) visit(c);
    };
    /**
     * An SVG illustration, kept as an image: cleaned of anything that could run or fetch (scripts, event
     * attributes, foreign content, outside links), and then shown through an <img>, where a browser never runs or
     * loads anything from an SVG anyway. Its title (or aria-label) is the picture's description.
     */
    function drawing(svg, caption) {
      const copy = svg.cloneNode(true);
      copy.querySelectorAll('script, foreignObject, iframe, image, a, animate, set, animateMotion, animateTransform').forEach((n) => n.remove());
      for (const n of [copy, ...copy.querySelectorAll('*')]) {
        for (const at of [...n.attributes]) {
          const name = at.name.toLowerCase(), val = at.value;
          if (name.startsWith('on')) n.removeAttribute(at.name);
          else if ((name === 'href' || name === 'xlink:href') && !val.startsWith('#')) n.removeAttribute(at.name);
          else if (/url\(\s*['"]?(?!#)/i.test(val) || /javascript:/i.test(val)) n.removeAttribute(at.name);
        }
      }
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      // Sized by its viewBox, so the picture keeps its proportions at any width.
      const vb = (copy.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
      if (vb.length === 4 && vb.every(Number.isFinite)) { copy.setAttribute('width', vb[2]); copy.setAttribute('height', vb[3]); }
      const label = copy.getAttribute('aria-label') || (copy.querySelector('title') || {}).textContent || caption || '';
      const markup = new XMLSerializer().serializeToString(copy);
      add({ type: 'svg', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`, ratio: vb.length === 4 ? vb[3] / vb[2] : null, alt: label.trim(), caption: (caption || '').trim() || null });
    }
    /** The questions a guide suggests under its "Ask Atomic" heading, written in quotes: here each is a tap away. */
    function askList(ul) {
      const questions = [...ul.children].filter((li) => li.tagName === 'LI').map((li) => li.textContent.trim().replace(/^[“"]|[”"]$/g, '').trim()).filter(Boolean);
      if (questions.length) add({ type: 'ask', questions });
      return questions.length > 0;
    }
    function image(img, caption) {
      const url = img.getAttribute('src') || '';
      if (/^https?:\/\//.test(url)) add({ type: 'image', url, caption: (caption || '').trim() || null, alt: img.getAttribute('alt') || '' });
    }
    function table(el) {
      const rows = [...el.querySelectorAll('tr')].map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent.trim())).filter((r) => r.length);
      if (rows.length) add({ type: 'table', rows });
    }
    for (const n of body.childNodes) {
      if (n.nodeType === 1) visit(n);
      else if (n.nodeType === 3 && n.nodeValue.trim()) addHtml(escHtml(n.nodeValue));
    }
    close();
    return sections;
  }

  // OrbitalFill: "1s2 2s2 2p4" as subshells, filled singly before pairing (Hund's rule).
  const ORBITALS = { s: 1, p: 3, d: 5, f: 7 };
  function subshells(config) {
    return [...String(config).matchAll(/(\d+)([spdf])(\d+)/g)].map(([, shell, l, c]) => {
      const n = ORBITALS[l], e = Number(c);
      if (e > n * 2) return null;
      return { label: shell + l, boxes: Array.from({ length: n }, (_, b) => (b < e ? 1 : 0) + (b < e - n ? 1 : 0)) };
    }).filter(Boolean);
  }
  const superscript = (config) => String(config).replace(/(\d+)([spdf])(\d+)/g, (m, s, l, c) => s + l + c.replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]));

  // ---------- Order ----------
  /** Date first; at the same time, the number the post gives itself ("Guide 4 of 20"); then the title. */
  const byNumber = (a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.title.localeCompare(b.title);
  const newestFirst = (a, b) => (b.published || 0) - (a.published || 0) || byNumber(a, b);
  const oldestFirst = (a, b) => (a.published ?? Infinity) - (b.published ?? Infinity) || byNumber(a, b);
  const guides = () => entries.filter((e) => e.kind === 'guide');
  const articles = () => entries.filter((e) => e.kind === 'article');
  /** A subject's or topic's guides by level, easiest first, those without a level last; oldest first in each. */
  function byLevel(list) {
    return [...LEVELS, null].map((level) => ({ level, guides: list.filter((g) => g.level === level).sort(oldestFirst) })).filter((g) => g.guides.length);
  }

  const ofSubject = (key) => guides().filter((g) => g.subject === key);

  // ---------- Progress ----------
  const progress = () => loadLearn();
  const percent = (e, all = progress()) => { const p = all[e.id]; if (!p) return 0; if (p.finished) return 100; return Math.floor(Math.min(p.section, e.sections.length) * 100 / e.sections.length); };
  const isFinished = (e, all = progress()) => Boolean(all[e.id] && all[e.id].finished);
  function inProgress() {
    const all = progress();
    return guides().filter((g) => all[g.id] && !all[g.id].finished).sort((a, b) => all[b.id].opened - all[a.id].opened)[0] || null;
  }
  const summary = (list, all = progress()) => ({ finished: list.filter((e) => isFinished(e, all)).length, total: list.length, percent: list.length ? Math.floor(list.reduce((s, e) => s + percent(e, all), 0) / list.length) : 0 });

  // ---------- Loading: the saved copy at once, then the homepage itself ----------
  async function load() {
    try {
      const saved = await (await fetch(root.dataset.posts)).json();
      use(saved);
    } catch {}
    try {
      const live = [];
      for (let p = 1, pages = 1; p <= pages && p <= 10; p++) {
        const res = await fetch(`${root.dataset.postsLive}&page=${p}`);
        if (!res.ok) throw new Error(String(res.status));
        pages = Number(res.headers.get('X-WP-TotalPages')) || 1;
        live.push(...(await res.json()));
      }
      use(live);
    } catch {
      if (!entries.length) { state = 'failed'; render(); }
    }
  }
  function use(posts) {
    const list = (posts || []).map((p) => { try { return entry(p); } catch { return null; } }).filter(Boolean);
    if (!list.length && entries.length) return;
    entries = list.sort(newestFirst);
    state = 'loaded';
    render();
    route();
  }

  // ---------- Tabs and pages (the URL's hash: #guides, #articles, #flashcards, #read/post-123) ----------
  let tab = 'all';
  function selectTab(id, push = true) {
    tab = panels[id] ? id : 'all';
    for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.learnTab === tab));
    for (const [k, p] of Object.entries(panels)) p.hidden = k !== tab;
    if (push) history.replaceState(null, '', tab === 'all' ? location.pathname : `#${tab}`);
    if (tab !== 'guides') page = null;
    search.parentElement.hidden = tab === 'flashcards';
    render();
  }
  /** Another tab, or a subject's or topic's page over Guides, from its top. */
  function go(id, to = null) {
    page = to;
    selectTab(id);
    scroller().scrollTo(0, 0);
  }
  search.addEventListener('input', () => { query = search.value.trim(); render(); });
  tabs.forEach((t) => t.addEventListener('click', () => { closeReader(false); page = null; selectTab(t.dataset.learnTab); }));
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith('read/')) { const e = entries.find((x) => x.id === h.slice(5)); if (e) { openReader(e, false); return; } }
    closeReader(false);
    selectTab(h && panels[h] ? h : tab, false);
  }
  window.addEventListener('hashchange', route);
  // The Flashcards item in the pane links here: it may already be the page that is open.
  document.querySelectorAll('[data-nav-link="learn/#flashcards"]').forEach((a) => a.addEventListener('click', (ev) => { if (location.pathname.endsWith('/learn/')) { ev.preventDefault(); closeReader(false); selectTab('flashcards'); } }));

  // ---------- Rendering the lists ----------
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  function render() {
    if (tab === 'flashcards') return;
    const panel = panels[tab];
    panel.textContent = '';
    if (state !== 'loaded' && !entries.length) {
      const p = el('p', 'muted', state === 'failed' ? T('Couldn’t load this. Tap to try again.') : T('Loading…'));
      if (state === 'failed') { p.classList.add('learn-retry'); p.tabIndex = 0; p.addEventListener('click', () => { state = 'loading'; render(); load(); }); }
      panel.append(p);
      return;
    }
    if (query) { panel.append(results()); return; }
    if (tab === 'all') renderAll(panel);
    else if (tab === 'guides') page ? renderPage(panel) : renderGuides(panel);
    else renderArticles(panel);
  }

  function results() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const scope = tab === 'guides' ? guides() : tab === 'articles' ? articles() : entries;
    const hits = scope.filter((e) => { const hay = [e.title, e.subject && SUBJECT_NAMES[e.subject], e.subject, e.topic, e.level && LEVEL_NAMES[e.level], e.level].filter(Boolean).join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); });
    const box = el('section', 'learn-section');
    box.append(el('h2', 'learn-h', T('Results')));
    if (!hits.length) box.append(el('p', 'muted', T('Nothing matches that search yet.')));
    else box.append(list(hits));
    return box;
  }

  // The All tab: what LearnFragment's section_all has, laid out for the width of a window as the homepage's
  // "Learn and news" page is: a band with the subject to go on with and four more, Today and the progress beside the flashcards, a shelf
  // of covers from the subject being read, the topics, and the newest articles in a panel of their own.
  function renderAll(panel) {
    const g = guides();
    if (g.length) panel.append(band(true));
    const side = el('div', 'learn-dash-side');
    const today = todayCard();
    if (today) side.append(today);
    if (g.length) side.append(progressCard(g));
    const dash = el('div', 'learn-dash');
    if (side.children.length) dash.append(side);
    dash.append(overviewCard({ allGames: () => go('flashcards') }));
    panel.append(dash);
    const all = progress();
    // One subject at a time: the next one takes its place once it is read. The others are a tile away in the band.
    const key = currentSubject(g, SUBJECTS, all);
    if (key) {
      // In reading order, what is not read yet first, so the shelf always starts with what to read next.
      const order = byLevel(ofSubject(key)).flatMap((x) => x.guides);
      const next = [...order.filter((x) => !isFinished(x, all)), ...order.filter((x) => isFinished(x, all))];
      const row = covers(next.slice(0, SHELF));
      row.classList.add('learn-shelf');
      panel.append(headed(SUBJECT_NAMES[key], T('See all'), () => go('guides', { kind: 'subject', key }), row, readOf(order)));
    }
    const topics = [...new Set(g.map((x) => x.topic).filter(Boolean))].slice(0, 12);
    if (topics.length) {
      const row = el('div', 'learn-topics');
      topics.forEach((t, i) => { const b = el('button', `learn-topic tone-${i % 4}`); b.type = 'button'; b.append(el('span', 'learn-tile', t.slice(0, 2)), el('span', null, t)); b.addEventListener('click', () => go('guides', { kind: 'topic', key: t })); row.append(b); });
      panel.append(headed(T('Topics'), T('See all'), () => go('guides'), row));
    }
    const a = articles();
    if (a.length) {
      const news = headed(T('New articles'), T('See all'), () => go('articles'), newsList(a.slice(0, 5)));
      news.classList.add('learn-news');
      panel.append(news);
    }
  }
  /** The covers a shelf holds: a row on the widest page; a narrower one hides those that do not fit (styles.css). */
  const SHELF = 5;

  /** The band's headline on All, which moves on as guides are read. */
  const HEADLINES = {
    new: T('Short guides that start with the first element and build up from there.'),
    started: T('Good start. Every guide builds on the last one.'),
    quarter: T("You've got the basics. Time to go deeper."),
    half: T('Halfway there. You know more than most.'),
    most: T('The finish line is in sight.'),
    all: T("You've read every guide. Pick any one to refresh your memory."),
  };

  /**
   * The band of subjects. On Guides every guide, then a tile per subject, the one open marked. On All (`headline`) the
   * subject to go on with, twice as wide, and four more; the rest, and every guide, once they are asked for.
   */
  function band(headline) {
    const s = el('section', 'learn-band');
    s.setAttribute('aria-label', T('Subjects'));
    const g = guides();
    const all = progress();
    if (headline) s.append(el('p', 'learn-band-title', HEADLINES[journey(summary(g, all).finished, g.length)]));
    const every = !headline || subjectsOpen;
    const grid = el('div', `learn-subjects${every ? ' learn-subjects-every' : ''}`);
    grid.id = `learn-subjects-${headline ? 'all' : 'guides'}`;
    const tile = (name, list_, current, to, label = null) => {
      const b = el('button', 'learn-subject');
      b.type = 'button';
      b.disabled = !list_.length;
      if (current) b.setAttribute('aria-current', 'true');
      const n = list_.length;
      if (label) b.append(el('span', 'learn-overline', label));
      b.append(el('strong', null, name), el('span', null, n === 1 ? T('1 guide') : T('{n} guides', { n })));
      const p = summary(list_, all).percent;
      if (p) { const bar = el('span', 'learn-bar'); const fill = el('span'); fill.style.width = `${p}%`; bar.append(fill); b.append(bar); }
      // The page is drawn anew: the tile pressed keeps the focus.
      b.addEventListener('click', () => { go('guides', to); const again = panels.guides.querySelector('.learn-subject[aria-current]'); if (again) again.focus({ preventScroll: true }); });
      grid.append(b);
    };
    const everything = () => tile(T('Everything'), g, tab === 'guides' && !page, null);
    const subject = (key, label) => tile(SUBJECT_NAMES[key], g.filter((x) => x.subject === key), Boolean(page && page.kind === 'subject' && page.key === key), { kind: 'subject', key }, label);
    s.append(grid);
    if (!headline) {
      everything();
      for (const key of SUBJECTS) subject(key);
      return s;
    }
    // There is nothing to go on with once every guide is read.
    const current = currentSubject(g, SUBJECTS, all);
    const label = current && (ofSubject(current).some((x) => all[x.id]) ? T('Continue learning') : T('Up next'));
    bandOrder(g, SUBJECTS, current).slice(0, every ? undefined : BAND_SIZE).forEach((key, i) => subject(key, i ? null : label));
    if (every) everything();
    const toggle = el('button', 'btn learn-more learn-subjects-toggle', every ? T('Show fewer') : T('Show all subjects'));
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', String(every));
    toggle.setAttribute('aria-controls', grid.id);
    toggle.addEventListener('click', () => {
      subjectsOpen = !subjectsOpen;
      try { sessionStorage.setItem('atomic.learn.subjects', subjectsOpen ? '1' : '0'); } catch {}
      const again = band(true);
      s.replaceWith(again);
      again.querySelector('.learn-subjects-toggle').focus({ preventScroll: true });
    });
    s.append(toggle);
    return s;
  }
  let subjectsOpen = (() => { try { return sessionStorage.getItem('atomic.learn.subjects') === '1'; } catch { return false; } })();

  /** "3 of 14 read". */
  const readOf = (list_) => el('span', 'muted', T('{n} of {total} read', { n: summary(list_).finished, total: list_.length }));

  /** A section with its heading and, at the end of the heading's line, a link-like button, after `note` if there is one. */
  function headed(title, more, onMore, body, note = null) {
    const s = el('section', 'learn-section');
    const head = el('div', 'learn-head');
    head.append(el('h2', 'learn-h', title));
    const b = el('button', 'btn learn-more', more);
    b.type = 'button';
    b.addEventListener('click', onMore);
    if (note) { const end = el('div', 'learn-head-end'); end.append(note, b); head.append(end); } else head.append(b);
    s.append(head, body);
    return s;
  }

  /** Today: the guide in progress (or the next one of the subject All shows), and with PRO, the review cards due. */
  function todayCard() {
    const all = progress();
    const going = inProgress();
    const e = going || byLevel(ofSubject(currentSubject(guides(), SUBJECTS, all))).flatMap((x) => x.guides).find((x) => !isFinished(x, all)) || null;
    const dueCards = hasAnyPro() ? due(Date.now(), Infinity).length : 0;
    if (!e && !dueCards) return null;
    const card = el('section', 'learn-today');
    card.append(el('h2', 'learn-overline', T('Today')));
    if (e) {
      const row = el('button', 'learn-today-row');
      row.type = 'button';
      const text = el('span', 'learn-row-text');
      text.append(el('strong', null, e.title), el('span', 'muted', going ? T('Continue reading · section {n} of {total}', { n: (all[e.id] ? all[e.id].section : 0) + 1, total: e.sections.length }) : T('Start reading · {n} min', { n: e.minutes })));
      const bar = el('span', 'learn-bar'); const fill = el('span'); fill.style.width = `${percent(e, all)}%`; bar.append(fill);
      text.append(bar);
      row.append(el('span', `learn-tile tone-${Math.max(0, SUBJECTS.indexOf(e.subject)) % 4}`, e.tile), text, chevron());
      row.addEventListener('click', () => openReader(e));
      card.append(row);
    }
    if (dueCards) {
      const row = el('div', 'learn-today-row learn-today-review');
      const text = el('span', 'learn-row-text');
      text.append(el('strong', null, dueCards === 1 ? T('1 card due') : T('{n} cards due', { n: dueCards })), el('span', 'muted', T('From your flashcard answers')));
      const go = el('button', 'btn btn-accent', T('Review'));
      go.type = 'button';
      // As MainActivity.startStudyReview: Ask Atomic opens and asks for the review.
      go.addEventListener('click', () => document.dispatchEvent(new CustomEvent('atomic:ai-ask', { detail: { text: T('Review') } })));
      const ic = el('span', 'learn-today-icon');
      ic.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 6v3l4-4-4-4v3a8 8 0 0 0-6.76 12.26l1.46-1.46A5.9 5.9 0 0 1 6 12a6 6 0 0 1 6-6zm6.76 1.74L17.3 9.2c.44.84.7 1.79.7 2.8a6 6 0 0 1-6 6v-3l-4 4 4 4v-3a8 8 0 0 0 6.76-12.26z"/></svg>';
      row.append(ic, text, go);
      card.append(row);
    }
    return card;
  }
  const chevron = () => { const s = el('span', 'learn-chevron'); s.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M8.59 16.59 13.17 12 8.59 7.41 10 6l6 6-6 6z"/></svg>'; return s; };

  function continueCard(e) {
    const all = progress();
    const card = el('button', 'learn-continue');
    card.type = 'button';
    card.append(el('span', 'learn-overline', T('Continue learning')), el('strong', 'learn-continue-title', e.title));
    card.append(el('span', 'muted', T('Continue reading · section {n} of {total}', { n: (all[e.id] ? all[e.id].section : 0) + 1, total: e.sections.length })));
    const bar = el('span', 'learn-bar'); const fill = el('span'); fill.style.width = `${percent(e, all)}%`; bar.append(fill);
    card.append(bar);
    card.addEventListener('click', () => openReader(e));
    return card;
  }

  function progressCard(list) {
    const s = summary(list);
    const card = el('section', 'learn-progress');
    const ring = el('span', 'learn-ring', `${s.percent}%`);
    ring.style.setProperty('--p', s.percent);
    const txt = el('div', 'learn-progress-text');
    txt.append(el('strong', null, T('Your guides')), el('span', null, T('{n} of {total} guides finished', { n: s.finished, total: s.total })));
    const left = s.total - s.finished;
    txt.append(el('span', 'muted', left === 0 ? T('Every guide finished. Well done!') : s.percent === 0 ? T('Start your first guide to get going.') : T('{n} guides left', { n: left })));
    const top = el('div', 'learn-progress-top');
    top.append(ring, txt);
    card.append(top);

    // The breakdown (Show breakdown / Hide breakdown): finished guides by subject, each leading to its page, and by
    // level when the guides have levels at all.
    const all = progress();
    const row = (name, part, onClick) => {
      const r = el(onClick ? 'button' : 'div', 'learn-prow');
      if (onClick) { r.type = 'button'; r.addEventListener('click', onClick); }
      const head = el('span', 'learn-prow-head');
      head.append(el('span', null, name), el('span', 'muted', T('{n} of {total}', { n: part.finished, total: part.total })));
      const bar = el('span', 'learn-bar'); const fill = el('span'); fill.style.width = `${part.percent}%`; bar.append(fill);
      r.append(head, bar);
      return r;
    };
    const box = el('div', 'learn-breakdown');
    box.id = 'learn-breakdown';
    box.hidden = !breakdownOpen;
    const subjects = SUBJECTS.map((key) => [key, summary(list.filter((x) => x.subject === key), all)]).filter(([, p]) => p.total);
    box.append(el('h3', 'learn-overline', T('By subject')));
    for (const [key, p] of subjects) box.append(row(SUBJECT_NAMES[key], p, () => go('guides', { kind: 'subject', key })));
    const levels = [...LEVELS, null].map((lv) => [lv, summary(list.filter((x) => x.level === lv), all)]).filter(([, p]) => p.total);
    if (levels.some(([lv]) => lv)) {
      box.append(el('h3', 'learn-overline', T('By level')));
      for (const [lv, p] of levels) box.append(row(LEVEL_NAMES[lv || ''], p));
    }
    const toggle = el('button', 'btn learn-more learn-breakdown-toggle', breakdownOpen ? T('Hide breakdown') : T('Show breakdown'));
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', String(breakdownOpen));
    toggle.setAttribute('aria-controls', box.id);
    toggle.addEventListener('click', () => {
      breakdownOpen = !breakdownOpen;
      try { sessionStorage.setItem('atomic.learn.breakdown', breakdownOpen ? '1' : '0'); } catch {}
      box.hidden = !breakdownOpen;
      toggle.textContent = breakdownOpen ? T('Hide breakdown') : T('Show breakdown');
      toggle.setAttribute('aria-expanded', String(breakdownOpen));
    });
    card.append(box, toggle);
    return card;
  }
  let breakdownOpen = (() => { try { return sessionStorage.getItem('atomic.learn.breakdown') === '1'; } catch { return false; } })();

  /** The band, then a row of each subject's guides, from the level to go on with; See all has the rest. */
  function renderGuides(panel) {
    panel.append(band(false));
    const cont = inProgress();
    if (cont) panel.append(continueCard(cont));
    const all = progress();
    for (const key of SUBJECTS) {
      const inSubject = ofSubject(key);
      if (!inSubject.length) continue;
      const groups = byLevel(inSubject);
      const current = currentLevel(groups, (g) => isFinished(g, all));
      const row = covers(current.guides.slice(0, SHELF));
      row.classList.add('learn-shelf');
      const s = headed(SUBJECT_NAMES[key], T('See all'), () => go('guides', { kind: 'subject', key }), row, readOf(inSubject));
      s.querySelector('.learn-more').setAttribute('aria-label', `${T('See all')}, ${SUBJECT_NAMES[key]}`);
      if (current.level || groups.length > 1) {
        const h = el('div', 'learn-head');
        h.append(el('h3', 'learn-level', LEVEL_NAMES[current.level || '']));
        // A single level has read as many as its subject, which says so already.
        if (groups.length > 1) h.append(readOf(current.guides));
        row.before(h);
      }
      panel.append(s);
    }
  }

  /** Guides by level, each under its name and how many of them are read. */
  function levels(groups) {
    return groups.map((g) => {
      const s = el('section', 'learn-section');
      if (g.level || groups.length > 1) {
        const h = el('div', 'learn-head');
        h.append(el('h3', 'learn-level', LEVEL_NAMES[g.level || '']), readOf(g.guides));
        s.append(h);
      }
      s.append(covers(g.guides));
      return s;
    });
  }

  function renderPage(panel) {
    const list_ = page.kind === 'subject' ? ofSubject(page.key) : guides().filter((g) => g.topic === page.key);
    const head = el('div', 'learn-page-head');
    const back = el('button', 'nav-btn');
    back.type = 'button';
    back.setAttribute('aria-label', T('Back'));
    back.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20,11H7.83l5.59,-5.59L12,4l-8,8 8,8 1.41,-1.41L7.83,13H20v-2z" fill="currentColor"/></svg>';
    back.addEventListener('click', () => go('guides'));
    const titles = el('div');
    titles.append(el('h2', 'learn-h', page.kind === 'subject' ? SUBJECT_NAMES[page.key] : page.key), el('span', 'muted', list_.length === 1 ? T('1 guide') : T('{n} guides', { n: list_.length })));
    head.append(back, titles);
    panel.append(band(false), head, ...levels(byLevel(list_)));
  }

  function renderArticles(panel) {
    const s = el('section', 'learn-section');
    s.append(el('h2', 'learn-h', T('Articles')), covers(articles()));
    panel.append(s);
  }

  /** The day an article was published, as the apps show it; a guide's age says nothing about it. */
  const publishedOn = (e) => (e.published ? new Date(e.published).toLocaleDateString(LANG, { dateStyle: 'medium' }) : null);

  /** "Guide · Beginner · 4 min read"; an article has its day instead. */
  const metaOf = (e) => [e.kind === 'guide' ? T('Guide') : publishedOn(e) || T('Article'), e.level ? LEVEL_NAMES[e.level] : null, T('{n} min read', { n: e.minutes })].filter(Boolean).join(' · ');
  const toneOf = (e) => `tone-${Math.max(0, SUBJECTS.indexOf(e.subject)) % 4}`;
  /** The header image at the width it is shown at; the homepage's image service makes the size. */
  const sized = (url, w) => (/^https:\/\/i\d\.wp\.com\//.test(url) ? `${url.split('?')[0]}?w=${w}&ssl=1` : url);

  /** An article's featured image, whole. */
  function picture(e) {
    const img = el('img', 'learn-hero-art');
    img.src = sized(e.image, 1200);
    img.alt = '';
    img.onerror = () => img.remove();
    return img;
  }

  /** A guide's illustration: the panel cut out of its cover, whose title the header has as text. */
  function illustration(e) {
    const frame = el('span', 'learn-hero-art');
    const img = el('img');
    const cut = (box, shape) => {
      frame.style.aspectRatio = String((box.w / box.h) * shape);
      img.style.cssText = `width:${100 / box.w}%;left:${(-100 * box.x) / box.w}%;top:${(-100 * box.y) / box.h}%`;
    };
    cut(USUAL, 4 / 3);
    img.alt = '';
    img.crossOrigin = 'anonymous'; // to read its pixels
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img;
      let box = USUAL;
      try {
        const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const g = canvas.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        box = panelOf(g.getImageData(0, 0, w, h).data, w, h);
      } catch { /* a browser that keeps the pixels to itself: the usual place */ }
      cut(box, w / h);
      frame.classList.add('loaded');
    };
    // An image service that does not let its pixels be read still shows the image.
    img.onerror = () => { if (img.crossOrigin === null) frame.remove(); else { img.removeAttribute('crossorigin'); img.src = sized(e.image, 1200); } };
    img.src = sized(e.image, 1200);
    frame.append(img);
    return frame;
  }

  /** Guides or articles as covers: the header image large and whole, and under it the title and what it is. */
  function covers(items) {
    const ul = el('ul', 'learn-covers');
    ul.setAttribute('role', 'list');
    const all = progress();
    for (const e of items) {
      const li = el('li');
      const b = el('button', 'learn-cover');
      b.type = 'button';
      const pic = el('span', `learn-cover-pic ${e.kind === 'guide' ? toneOf(e) : 'learn-cover-article'}`);
      // Without a header image (as the articles are), or when it does not load, the title is the cover.
      const plain = () => pic.prepend(el('span', 'learn-cover-title', e.title));
      if (e.image) { const img = el('img'); img.src = sized(e.image, 640); img.alt = ''; img.loading = 'lazy'; img.onerror = () => { img.remove(); plain(); }; pic.append(img); } else plain();
      const p = percent(e, all);
      if (p === 100) pic.append(el('span', 'learn-done', '✓'));
      const text = el('span', 'learn-cover-text');
      text.append(el('strong', null, e.title), el('span', 'muted', metaOf(e)));
      if (p > 0 && p < 100) { const bar = el('span', 'learn-bar'); const fill = el('span'); fill.style.width = `${p}%`; bar.append(fill); text.append(bar); }
      b.append(pic, text);
      b.addEventListener('click', () => openReader(e));
      li.append(b);
      ul.append(li);
    }
    return ul;
  }

  /** The newest articles as the homepage lists its news: the day, then the title. */
  function newsList(items) {
    const ul = el('ul', 'learn-news-list');
    ul.setAttribute('role', 'list');
    for (const e of items) {
      const li = el('li');
      const b = el('button', 'learn-news-row');
      b.type = 'button';
      b.append(el('span', 'learn-news-day', publishedOn(e) || T('Article')), el('strong', null, e.title), el('span', 'learn-news-min', T('{n} min read', { n: e.minutes })));
      b.addEventListener('click', () => openReader(e));
      li.append(b);
      ul.append(li);
    }
    return ul;
  }

  function list(items) {
    const ul = el('ul', 'learn-list');
    ul.setAttribute('role', 'list');
    const all = progress();
    for (const e of items) {
      const li = el('li');
      const b = el('button', 'learn-row');
      b.type = 'button';
      const tile = el('span', `learn-tile ${toneOf(e)}`);
      // The header image whole, in a 4:3 thumbnail (the shape the homepage's featured images have), never cropped.
      if (e.image) { tile.classList.add('learn-thumb'); const img = el('img'); img.src = sized(e.image, 240); img.alt = ''; img.loading = 'lazy'; img.onerror = () => { img.remove(); tile.classList.remove('learn-thumb'); tile.textContent = e.tile; }; tile.append(img); }
      else tile.textContent = e.tile;
      const text = el('span', 'learn-row-text');
      text.append(el('strong', null, e.title));
      text.append(el('span', 'muted', metaOf(e)));
      b.append(tile, text);
      const p = percent(e, all);
      if (p === 100) b.append(el('span', 'learn-done', '✓'));
      else if (p > 0) { const bar = el('span', 'learn-bar learn-row-bar'); const fill = el('span'); fill.style.width = `${p}%`; bar.append(fill); text.append(bar); }
      b.addEventListener('click', () => openReader(e));
      li.append(b);
      ul.append(li);
    }
    return ul;
  }

  // ---------- The reader (GuideActivity) ----------
  // On the web a guide is one page to scroll, divided into its sections (each Heading 2), rather than the app's one
  // section per screen. The list of them is where the Windows app has it: behind a button beside the progress, and on
  // a wide page down its side too. Where the reader is, is kept as they scroll (the section at the top of the window),
  // so it opens there next time and syncs with the apps; reaching the end finishes it.
  let reading = null;
  let watch = null; // { onScroll, follow, stop } while a guide is open
  const quizState = {};
  const scroller = () => document.getElementById('content') || document.scrollingElement;

  function openReader(e, push = true) {
    reading = e;
    if (push) history.pushState(null, '', `#read/${e.id}`);
    root.querySelector('[data-learn-panels]').hidden = true;
    toolbar.hidden = true;
    reader.hidden = false;
    renderReader(e, e.kind === 'guide' ? resumeAt(progress()[e.id], e.sections.length) : 0);
  }
  function closeReader(push = true) {
    if (!reading) return;
    stopWatching();
    reading = null;
    reader.hidden = true;
    reader.textContent = '';
    toolbar.hidden = false;
    root.querySelector('[data-learn-panels]').hidden = false;
    if (push) history.pushState(null, '', tab === 'all' ? location.pathname : `#${tab}`);
    render();
  }
  function stopWatching() {
    if (!watch) return;
    watch.stop();
    watch = null;
  }

  /** The guide's sections, numbered, each a link down to it; mark(i) shows which one is being read. */
  function contentsList(e, pick) {
    const nav = el('nav', 'learn-toc');
    nav.setAttribute('aria-label', T('Contents'));
    nav.append(el('strong', 'learn-toc-title', T('Contents')));
    const ol = el('ol');
    ol.setAttribute('role', 'list');
    const links = e.sections.map((s, i) => {
      const a = el('a');
      a.href = `#read/${e.id}`;
      a.append(el('span', 'learn-toc-number', String(i + 1)), el('span', null, s.title));
      a.addEventListener('click', (ev) => { ev.preventDefault(); pick(i); });
      const li = el('li');
      li.append(a);
      ol.append(li);
      return a;
    });
    nav.append(ol);
    return { nav, mark: (n) => links.forEach((a, i) => (i === n ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current'))) };
  }

  function renderReader(e, start) {
    stopWatching();
    reader.textContent = '';
    const sc = scroller();
    const guide = e.kind === 'guide';
    const top = el('div', 'learn-reader-top');
    const back = el('button', 'btn learn-back', T('Learn'));
    back.type = 'button';
    back.addEventListener('click', () => (location.hash.startsWith('#read/') && history.length > 1 ? history.back() : closeReader()));
    top.append(back);
    // The bar shows how far down the page the reader is, and stays in view.
    const bar = el('span', 'learn-bar');
    const fill = el('span');
    bar.append(fill);
    if (guide) top.append(bar);
    // The page: the guide, and beside it, where there is room, its contents.
    const read = el('div', 'learn-read');
    const main = el('div', 'learn-read-main');
    main.append(top);
    read.append(main);
    reader.append(read);
    // The header, as on the homepage: a band across the page in the subject's colour, with the title and the picture.
    const head = el('header', `learn-hero ${guide ? `learn-hero-${e.subject}` : 'learn-hero-article'}`);
    const words = el('div', 'learn-hero-text');
    words.append(el('p', 'learn-overline', [guide ? T('Guide') : T('Article'), e.subject && SUBJECT_NAMES[e.subject], e.level && LEVEL_NAMES[e.level]].filter(Boolean).join(' · ')));
    words.append(el('h2', 'learn-reader-title', e.title));
    words.append(el('p', 'learn-hero-meta', [guide ? null : publishedOn(e), T('{n} min read', { n: e.minutes })].filter(Boolean).join(' · ')));
    const body = el('div', 'learn-body');
    head.append(words);
    if (e.image) head.append(guide ? illustration(e) : picture(e));
    main.append(head);

    const sectionEls = [];
    let lists = []; // the contents, in the menu and at the side
    let held = null; // the section gone to by the contents, until the reader scrolls themself
    if (guide && e.sections.length > 1) {
      const go = (i) => { held = i; sectionEls[i].scrollIntoView({ behavior: 'smooth', block: 'start' }); if (watch) watch.onScroll(); };
      const drop = el('div', 'dropdown learn-contents');
      const button = el('button', 'btn');
      button.type = 'button';
      button.dataset.action = 'toggle-menu'; // opened and closed by app.js, as every menu
      button.setAttribute('aria-controls', 'learn-contents');
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-label', T('Contents'));
      const sprite = (document.querySelector('svg use[href*="icons.svg"]')?.getAttribute('href') || '').replace(/#.*$/, '');
      button.innerHTML = `<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><use href="${sprite}#contents"/></svg>`;
      button.append(el('span', null, T('Contents')));
      const menu = el('div', 'menu');
      menu.id = 'learn-contents';
      menu.hidden = true;
      const inMenu = contentsList(e, (i) => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); button.focus({ preventScroll: true }); go(i); });
      menu.append(inMenu.nav);
      drop.append(button, menu);
      top.append(drop);
      const atSide = contentsList(e, go);
      atSide.nav.classList.add('learn-toc-side');
      read.append(atSide.nav);
      lists = [inMenu, atSide];
    }

    e.sections.forEach((s, i) => {
      const sec = el('section', 'learn-part');
      sec.dataset.index = i;
      if (guide && e.sections.length > 1) {
        sec.append(el('span', 'learn-overline', T('Section {n} of {total}', { n: i + 1, total: e.sections.length })));
        if (s.title !== e.title || i > 0) sec.append(el('h3', 'learn-section-title', s.title));
      }
      const checks = s.blocks.filter((b) => b.type === 'check').length, quizzes = s.blocks.filter((b) => b.type === 'quiz').length;
      let ci = 0, qi = 0;
      s.blocks.forEach((b, bi) => sec.append(block(b, `${e.id}:${i}:${bi}`, b.type === 'check' ? [++ci, checks] : b.type === 'quiz' ? [++qi, quizzes] : null)));
      sectionEls.push(sec);
      body.append(sec);
    });
    main.append(body);

    const end = el('div', 'learn-reader-foot');
    const done = el('button', 'btn btn-accent', T('Finish'));
    done.type = 'button';
    done.addEventListener('click', () => { if (guide) finish(e.id); closeReader(); });
    end.append(done);
    main.append(end);
    main.append(el('p', 'learn-source muted', T('From jlindemann.se')));

    // Start where the reader left off, or at the top.
    if (guide && start > 0 && sectionEls[start]) { held = start; sectionEls[start].scrollIntoView({ block: 'start' }); }
    else sc.scrollTop = 0;
    if (!guide) return;

    let current = start, finished = isFinished(e);
    // Whether the place is the reader's own by now. Until they move, the page follows what a sync brings (resumeAt).
    let own = false;
    const claim = () => { if (own) return; own = true; openAt(e.id, finished ? 0 : current); };
    lists.forEach((l) => l.mark(current));
    const onScroll = () => {
      const max = sc.scrollHeight - sc.clientHeight;
      const top0 = reader.offsetTop;
      const pct = max > 0 ? Math.min(1, Math.max(0, (sc.scrollTop - top0 + sc.clientHeight * 0.2) / Math.max(1, reader.offsetHeight - sc.clientHeight * 0.8))) : 1;
      fill.style.width = `${Math.round(pct * 100)}%`;
      // The section being read is the last one whose start has come up under the bar.
      const line = (sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top) + 100;
      const reading = held ?? Math.max(0, sectionEls.findLastIndex((x) => x.getBoundingClientRect().top <= line));
      if (reading === current) return;
      current = reading;
      lists.forEach((l) => l.mark(current));
      own = true;
      if (!finished) openAt(e.id, current);
    };
    // Reaching the end finishes the guide.
    const endWatcher = new IntersectionObserver((items) => { if (items.some((it) => it.isIntersecting) && !finished) { finished = own = true; finish(e.id); } }, { root: sc === document.scrollingElement ? null : sc });
    endWatcher.observe(end);
    const until = new AbortController();
    const listen = { passive: true, signal: until.signal };
    sc.addEventListener('scroll', onScroll, listen);
    for (const move of ['wheel', 'touchmove', 'pointerdown', 'keydown']) sc.addEventListener(move, () => { held = null; claim(); }, listen);
    onScroll();
    const follow = () => {
      const now = progress()[e.id];
      if (!own && (resumeAt(now, e.sections.length) !== current || Boolean(now && now.finished) !== finished)) openReader(e, false);
    };
    watch = { onScroll, follow, stop: () => { until.abort(); endWatcher.disconnect(); } };
  }

  function block(b, key, pos) {
    if (b.type === 'heading') return el('h4', 'learn-subhead', b.text);
    if (b.type === 'text') { const d = el('div', 'learn-text'); d.innerHTML = b.html; return d; }
    if (b.type === 'svg') {
      const f = el('figure', 'learn-figure learn-drawing');
      const img = el('img'); img.src = b.src; img.alt = b.alt || ''; img.decoding = 'async';
      if (b.ratio) img.style.aspectRatio = `${1 / b.ratio}`;
      f.append(img);
      if (b.caption) f.append(el('figcaption', 'muted', b.caption));
      return f;
    }
    if (b.type === 'image') {
      const f = el('figure', 'learn-figure');
      const img = el('img'); img.src = b.url; img.alt = b.alt || b.caption || ''; img.loading = 'lazy'; img.onerror = () => f.remove();
      f.append(img);
      if (b.caption) f.append(el('figcaption', 'muted', b.caption));
      return f;
    }
    if (b.type === 'table') {
      const wrap = el('div', 'learn-table-wrap');
      const t = el('table', 'data-table');
      b.rows.forEach((r, ri) => { const tr = (ri === 0 ? t.createTHead() : t.tBodies[0] || t.createTBody()).insertRow(); r.forEach((c) => { const cell = el(ri === 0 ? 'th' : 'td', null, c); tr.append(cell); }); });
      wrap.append(t);
      return wrap;
    }
    if (b.type === 'orbitals') {
      const card = el('div', 'learn-orbitals');
      const head = el('div', 'learn-orbitals-head');
      head.append(el('span', 'learn-tile tone-0', b.element), el('strong', null, b.name), el('span', 'muted', superscript(b.config)));
      card.append(head);
      const row = el('div', 'learn-subshells');
      for (const sub of subshells(b.config)) {
        const g = el('div', 'learn-subshell');
        const boxes = el('div', 'learn-boxes');
        sub.boxes.forEach((n) => boxes.append(el('span', 'learn-box', n === 2 ? '↑↓' : n === 1 ? '↑' : '')));
        g.append(boxes, el('span', 'muted', sub.label));
        row.append(g);
      }
      card.append(row);
      if (b.note) card.append(el('p', 'muted', b.note));
      return card;
    }
    if (b.type === 'ask') {
      const box = el('div', 'learn-ask');
      for (const question of b.questions) {
        const ask = el('button', 'btn', question);
        ask.type = 'button';
        ask.setAttribute('aria-label', T('Ask Atomic: {question}', { question }));
        ask.addEventListener('click', () => document.dispatchEvent(new CustomEvent('atomic:ai-ask', { detail: { text: question } })));
        box.append(ask);
      }
      return box;
    }
    if (b.type === 'check') {
      const card = el('div', 'learn-check');
      card.append(el('span', 'learn-overline', `${T('Quick check')} · ${T('Card {n} of {total}', { n: pos[0], total: pos[1] })}`), el('p', 'learn-q', b.question));
      const ans = el('p', 'learn-a', b.answer); ans.hidden = true;
      const actions = el('div', 'learn-actions');
      const show = el('button', 'btn btn-accent', T('Show answer')); show.type = 'button';
      const skip = el('button', 'btn', T('Skip')); skip.type = 'button';
      show.addEventListener('click', () => { ans.hidden = false; actions.remove(); });
      skip.addEventListener('click', () => card.remove());
      actions.append(show, skip);
      card.append(ans, actions);
      return card;
    }
    if (b.type === 'quiz') {
      // Choose, then check: a wrong option is marked and the others stay open; the right one ends the question.
      const card = el('div', 'learn-quiz');
      card.append(el('span', 'learn-overline', T('Question {n} of {total}', { n: pos[0], total: pos[1] })));
      const q = el('p', 'learn-q'); q.innerHTML = b.question; card.append(q);
      const st = (quizState[key] ||= { chosen: -1, wrong: [], solved: false });
      const opts = el('div', 'learn-options');
      const feedback = el('p', 'learn-feedback');
      const check = el('button', 'btn btn-accent', T('Check answer')); check.type = 'button';
      const draw = () => {
        [...opts.children].forEach((o, i) => {
          o.classList.toggle('chosen', st.chosen === i && !st.solved);
          o.classList.toggle('wrong', st.wrong.includes(i));
          o.classList.toggle('right', st.solved && i === b.correct);
          o.disabled = st.solved || st.wrong.includes(i);
        });
        check.disabled = st.solved || st.chosen < 0;
        check.hidden = st.solved;
        feedback.textContent = st.solved ? T('Correct!') : st.wrong.length && st.chosen < 0 ? T('Not quite. Try another option.') : '';
        feedback.className = `learn-feedback${st.solved ? ' ok' : st.wrong.length ? ' no' : ''}`;
      };
      b.options.forEach((o, i) => {
        const btn = el('button', 'learn-option'); btn.type = 'button';
        const letter = el('span', 'learn-letter', String.fromCharCode(65 + i));
        const txt = el('span'); txt.innerHTML = o;
        btn.append(letter, txt);
        btn.addEventListener('click', () => { st.chosen = i; draw(); });
        opts.append(btn);
      });
      check.addEventListener('click', () => { if (st.chosen === b.correct) st.solved = true; else { st.wrong.push(st.chosen); st.chosen = -1; } draw(); });
      card.append(opts, check, feedback);
      draw();
      return card;
    }
    return el('div');
  }

  window.addEventListener('popstate', route);
  document.addEventListener('atomic:learn-synced', () => { if (!reading) render(); else if (watch) watch.follow(); });
  // A game started from the All tab (next game, shuffle) is played on the Flashcards tab.
  document.addEventListener('atomic:flashcards-show', () => { closeReader(false); page = null; if (tab !== 'flashcards') selectTab('flashcards'); scroller().scrollTop = 0; });
  route();
  load();
}
