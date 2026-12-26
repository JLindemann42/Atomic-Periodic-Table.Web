// Ask Atomic: the chat panel (the button at the bottom right opens it on the right side of the window).
//
// A port of the apps' on-device assistant (Atomic.Core.Ai on Windows, the ai package on Android): no language
// model and no server. A question is matched against the element names and the property names in the visitor's
// language and English, and answered from Atomic's own element data (assets/ai/elements.json, built by src/ai.mjs).
// It handles single values, follow-ups ("and its density?", "and gold?"), comparisons, the highest/lowest element
// (optionally within a category, period or group), category lists and an element overview. Anything else is
// declined honestly rather than guessed. As in the apps, free users have 16 messages a day, PRO 64, PRO+ unlimited.
import { T, trName, trValue, LANG, BASE, DATA, num } from './i18n.js';
import { getAccount, onAccount, loadChats, saveChats } from './state.js';
import { createSkills } from './ai-skills.js';
import { createGuides, plainFormula } from './ai-guides.js';
import { cardSvg } from './ai-cards.js';

const panel = document.querySelector('[data-ai-panel]');
const fab = document.querySelector('[data-ai-open]');
if (panel && fab) init();

function init() {
  const log = panel.querySelector('[data-ai-log]');
  const form = panel.querySelector('[data-ai-form]');
  const input = panel.querySelector('[data-ai-input]');
  const limitBadge = panel.querySelector('[data-ai-limit]');
  const STORE = 'atomic.ai.thread';
  const OPEN = 'atomic.ai.open';
  let data = null;
  let thread = readThread();
  const state = { focus: null, field: null };

  // ---------- Opening and closing ----------
  function open(focusInput = true) {
    panel.hidden = false;
    document.body.classList.add('ai-open');
    fab.setAttribute('aria-expanded', 'true');
    try { sessionStorage.setItem(OPEN, '1'); } catch {}
    render();
    // On an element page the welcome is about that element, which needs the data.
    load().then(() => { if (!thread.length) render(); }, () => {});
    if (focusInput) input.focus();
  }
  function close() {
    panel.hidden = true;
    document.body.classList.remove('ai-open');
    fab.setAttribute('aria-expanded', 'false');
    try { sessionStorage.removeItem(OPEN); } catch {}
    fab.focus();
  }
  fab.addEventListener('click', () => (panel.hidden ? open() : close()));
  // Another part of the page asks something (Learn's Review, as MainActivity.startStudyReview).
  document.addEventListener('atomic:ai-ask', (e) => { if (!e.detail || !e.detail.text) return; open(false); ask(e.detail.text); });
  panel.querySelector('[data-ai-close]').addEventListener('click', close);
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  panel.querySelector('[data-ai-new]').addEventListener('click', () => {
    thread = [];
    setChat(null);
    showingHistory = false;
    state.focus = pageElement();
    state.field = null;
    saveThread();
    render();
    input.focus();
  });

  // ---------- The composer ----------
  input.addEventListener('input', grow);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    input.value = '';
    grow();
    await ask(q);
  });
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; }

  log.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-ai-ask]');
    if (chip) ask(chip.dataset.aiAsk);
    const report = e.target.closest('[data-ai-report]');
    if (report) confirmReport(report.dataset.aiReport, report.closest('.ai-msg'));
  });

  // ---------- "Send this question" (the apps' ConfirmSendQuestionAsync) ----------
  // Says exactly what is sent and what is not; only Send sends, closing the dialog sends nothing.
  function confirmReport(id, node) {
    const m = thread.find((x) => x.id === id);
    if (!m || !m.report) return;
    const dlg = document.createElement('dialog');
    dlg.className = 'ai-dialog';
    const h = document.createElement('h2');
    h.textContent = T('Send this question?');
    const p = document.createElement('p');
    p.textContent = T('This sends your question to the developer so it can be answered in a future version.\n\nSent: the question as you typed it, the app’s language and version, and why it couldn’t be answered.\nNot sent: your name, account, device, or the rest of this chat.');
    const q = document.createElement('blockquote');
    q.textContent = `“${m.report.q}”`;
    const row = document.createElement('div');
    row.className = 'ai-dialog-buttons';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = T('Cancel');
    const send = document.createElement('button');
    send.type = 'button';
    send.className = 'btn btn-accent';
    send.textContent = T('Send');
    row.append(cancel, send);
    dlg.append(h, p, q, row);
    panel.append(dlg);
    const close = () => { dlg.close(); dlg.remove(); };
    cancel.addEventListener('click', close);
    dlg.addEventListener('cancel', close);
    send.addEventListener('click', () => {
      send.disabled = true;
      document.dispatchEvent(new CustomEvent('atomic:send-question', { detail: {
        text: m.report.q, language: m.report.lang, reason: m.report.reason, version: document.body.dataset.version,
        done: (ok) => {
          close();
          // Once sent, the button goes, so the same question cannot be sent twice.
          if (ok) m.report = null;
          m.reportNote = ok ? T('Thanks — your question was sent.') : T('Couldn’t send the question. Check your connection and try again.');
          saveThread();
          if (node && node.isConnected) node.replaceWith(message(m));
        },
      } }));
    });
    dlg.showModal();
  }

  async function ask(q) {
    if (!canSend()) {
      push({ role: 'user', text: q });
      push({ role: 'bot', text: limitText(), actions: [{ label: T('Get PRO'), href: `${BASE}pro/` }] });
      return;
    }
    push({ role: 'user', text: q });
    const typing = document.createElement('div');
    typing.className = 'ai-msg ai-bot ai-typing';
    typing.innerHTML = '<span class="ai-loader" role="progressbar" aria-label="…"></span>';
    log.append(typing);
    scroll();
    await load();
    let reply;
    remember();
    try { reply = await answer(q); } catch (err) { console.error(err); reply = decline(); }
    typing.remove();
    count();
    // A question nothing could answer can be sent to the developer (roadmap 0.7), after asking.
    if (reply.declined) { reply.report = { q, reason: reply.declined, lang: LANG }; delete reply.declined; }
    if (reply.text) reply.text = cap(reply.text);
    if (reply.suggestions) reply.suggestions = reply.suggestions.map(cap);
    push({ role: 'bot', ...reply });
  }

  // ---------- The thread ----------
  function readThread() { try { return JSON.parse(sessionStorage.getItem(STORE)) || []; } catch { return []; } }
  function saveThread() { try { sessionStorage.setItem(STORE, JSON.stringify(thread.slice(-60))); } catch {} }
  function push(m) {
    m = { id: newId(), ts: Date.now(), ...m };
    thread.push(m);
    saveThread();
    record(m);
    if (!showingHistory) { log.append(message(m, true)); scroll(); }
  }

  // ---------- Chat history (users/{uid}.chats, shared with the apps; account.js syncs it for PRO) ----------
  const CHAT = 'atomic.ai.chat';
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  let chatId = (() => { try { return sessionStorage.getItem(CHAT); } catch { return null; } })();
  function setChat(id) { chatId = id; try { id ? sessionStorage.setItem(CHAT, id) : sessionStorage.removeItem(CHAT); } catch {} }
  let showingHistory = false;
  /** This website's parts of a message the apps do not have (tables, cards, pictures, links), kept as one string. */
  function toStored(m) {
    const out = { id: m.id, text: String(m.text || ''), isFromUser: m.role === 'user', timestamp: m.ts || Date.now() };
    const extras = {};
    for (const k of ['card', 'table', 'image', 'chart', 'actions']) if (m[k]) extras[k] = m[k];
    if (Object.keys(extras).length) out.extras = JSON.stringify(extras);
    return out;
  }
  function fromStored(s) {
    let extras = {};
    try { extras = s.extras ? JSON.parse(s.extras) : {}; } catch {}
    return { id: s.id, ts: s.timestamp, role: s.isFromUser ? 'user' : 'bot', text: s.text || '', ...extras };
  }
  // ChatHistoryDocument.Title: the first question, at most 40 characters.
  const titleOf = (t) => (!t ? 'New Chat' : t.length > 40 ? `${t.slice(0, 37)}...` : t);
  function record(m) {
    const chats = loadChats();
    let chat = chatId && chats.find((c) => c.id === chatId);
    if (!chat) {
      chat = { id: newId(), title: titleOf(m.role === 'user' ? m.text : ''), timestamp: Date.now(), language: LANG, messages: [] };
      chats.push(chat);
      setChat(chat.id);
    }
    chat.messages.push(toStored(m));
    chat.timestamp = Date.now();
    saveChats(chats);
  }
  const historyAllowed = () => getAccount().signedIn && getAccount().rank >= 1;
  function showHistory() {
    showingHistory = true;
    log.textContent = '';
    const wrap = document.createElement('div');
    wrap.className = 'ai-history';
    const h = document.createElement('h3');
    h.textContent = T('Chat history');
    wrap.append(h);
    if (!historyAllowed()) {
      const p = document.createElement('p');
      p.textContent = getAccount().signedIn ? T('Chat history is a PRO feature') : T('Please sign in to view chat history');
      const a = document.createElement('a');
      a.className = 'ai-action';
      a.href = getAccount().signedIn ? `${BASE}pro/` : `${BASE}account/`;
      a.textContent = getAccount().signedIn ? T('Get PRO') : T('Sign in');
      wrap.append(p, a);
    } else {
      const chats = loadChats().filter((c) => c.messages && c.messages.length);
      if (!chats.length) { const p = document.createElement('p'); p.textContent = T('No chats yet.'); wrap.append(p); }
      for (const c of chats) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ai-history-item' + (c.id === chatId ? ' current' : '');
        const t = document.createElement('strong');
        t.textContent = c.title === 'New Chat' ? T('New chat') : c.title;
        const d = document.createElement('span');
        d.textContent = new Date(c.timestamp).toLocaleString(LANG, { dateStyle: 'medium', timeStyle: 'short' });
        b.append(t, d);
        b.addEventListener('click', () => openChat(c));
        wrap.append(b);
      }
    }
    log.append(wrap);
    log.scrollTop = 0;
  }
  function openChat(c) {
    thread = c.messages.map(fromStored);
    setChat(c.id);
    state.focus = null;
    state.field = null;
    showingHistory = false;
    saveThread();
    render();
  }
  panel.querySelector('[data-ai-history]').addEventListener('click', () => (showingHistory ? (showingHistory = false, render()) : showHistory()));
  document.addEventListener('atomic:chats-synced', () => { if (showingHistory) showHistory(); });
  onAccount(() => { if (showingHistory) showHistory(); });
  function scroll() { log.scrollTop = log.scrollHeight; }

  function render() {
    showingHistory = false;
    log.textContent = '';
    if (!thread.length) log.append(welcome());
    for (const m of thread) log.append(message(m));
    updateLimit();
    scroll();
  }

  function welcome() {
    const el = byNumber(pageElement());
    const name = el ? elName(el) : null;
    const w = document.createElement('div');
    w.className = 'ai-welcome';
    const mascot = panel.querySelector('.ai-head .icon');
    if (mascot) { const m = mascot.cloneNode(true); m.classList.add('ai-mascot'); w.append(m); }
    const h = document.createElement('h3');
    h.textContent = T("Hi! I'm Atomic, your chemistry buddy.");
    const p = document.createElement('p');
    p.textContent = T('Ask me about any element: its properties, comparisons, or which element has the most of something. I answer from Atomic’s own element data.');
    w.append(h, p, chips(name
      ? [T('Tell me about {name}', { name }), T('What is the melting point of {name}?', { name }), T('Who discovered {name}?', { name })]
      : [T('Tell me about oxygen'), T('What is the melting point of iron?'), T('Compare the density of gold and silver'), T('Which element has the highest electronegativity?')]));
    return w;
  }

  function chips(list) {
    const c = document.createElement('div');
    c.className = 'ai-chips';
    for (const s of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ai-chip';
      b.dataset.aiAsk = s;
      b.textContent = s;
      c.append(b);
    }
    return c;
  }

  function message(m, fresh) {
    const d = document.createElement('div');
    d.className = `ai-msg ai-${m.role}` + (fresh ? ' ai-new' : '');
    if (m.role === 'user') { d.textContent = m.text; return d; }
    // The mascot beside each answer, as in the Android app's message list.
    const face = panel.querySelector('.ai-head .icon');
    if (face) { const av = document.createElement('span'); av.className = 'ai-avatar'; av.setAttribute('aria-hidden', 'true'); av.append(face.cloneNode(true)); d.append(av); }
    const body = document.createElement('div');
    body.className = 'ai-text';
    body.innerHTML = rich(m.text);
    d.append(body);
    if (m.card) d.append(card(m.card));
    if (m.table) d.append(table(m.table));
    // Visual answers are PRO, as in the apps ("Unlock visual answers").
    if (m.chart) {
      if (getAccount().rank >= 1) {
        const fig = document.createElement('figure');
        fig.className = 'ai-figure';
        fig.innerHTML = cardSvg(m.chart);
        if (m.chart.title) { const cap = document.createElement('figcaption'); cap.textContent = m.chart.title; fig.prepend(cap); }
        if (fig.querySelector('svg')) { fig.querySelector('svg').setAttribute('aria-label', m.chart.title || ''); d.append(fig); }
      } else {
        const a = document.createElement('a');
        a.className = 'ai-locked';
        a.href = `${BASE}pro/`;
        a.textContent = T('Unlock visual answers');
        d.append(a);
      }
    }
    if (m.image) {
      const img = document.createElement('img');
      img.className = 'ai-image';
      img.src = m.image.src;
      img.alt = m.image.alt || '';
      img.loading = 'lazy';
      img.onerror = () => img.remove();
      d.append(img);
    }
    if (m.actions && m.actions.length) {
      const a = document.createElement('div');
      a.className = 'ai-actions';
      for (const x of m.actions) {
        const link = document.createElement('a');
        link.className = 'ai-action';
        link.href = x.href;
        link.textContent = x.label;
        a.append(link);
      }
      d.append(a);
    }
    if (m.options && m.options.length) { const o = chips(m.options); o.classList.add('ai-options'); d.append(o); }
    if (m.report) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ai-report';
      b.dataset.aiReport = m.id;
      b.textContent = T('Send this question');
      d.append(b);
    }
    if (m.reportNote) { const p = document.createElement('p'); p.className = 'ai-report-note'; p.textContent = m.reportNote; d.append(p); }
    if (m.suggestions && m.suggestions.length) d.append(chips(m.suggestions));
    return d;
  }

  /** **bold** and line breaks; everything else is text. */
  function rich(s) {
    const esc = String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    return esc.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
  }

  function card(c) {
    const el = byNumber(c.n);
    const a = document.createElement('a');
    a.className = `ai-card cat-${el.cat}`;
    a.href = `${BASE}elements/${el.slug}/`;
    const tile = document.createElement('span');
    tile.className = 'ai-tile';
    tile.innerHTML = `<span class="ai-tile-n">${el.n}</span><span class="ai-tile-s"></span>`;
    tile.querySelector('.ai-tile-s').textContent = el.s;
    const info = document.createElement('span');
    info.className = 'ai-card-info';
    const name = document.createElement('strong');
    name.textContent = cap(trName(el.name));
    const facts = document.createElement('span');
    facts.className = 'ai-card-facts';
    facts.textContent = c.facts.join(' · ');
    info.append(name, facts);
    a.append(tile, info);
    return a;
  }

  function table(t) {
    const wrap = document.createElement('div');
    wrap.className = 'ai-table-wrap';
    const tb = document.createElement('table');
    tb.className = 'ai-table';
    const head = tb.createTHead().insertRow();
    for (const h of t.head) { const th = document.createElement('th'); th.textContent = h; head.append(th); }
    const body = tb.createTBody();
    for (const r of t.rows) {
      const tr = body.insertRow();
      r.forEach((v, i) => { const c = document.createElement(i ? 'td' : 'th'); c.textContent = v; tr.append(c); });
    }
    wrap.append(tb);
    return wrap;
  }

  // ---------- Daily messages (RateLimit.cs: free 16, PRO 64, PRO+ unlimited) ----------
  const LIMITS = { free: 16, pro: 64 };
  const COUNT = 'atomic.ai.count';
  const today = () => new Date().toLocaleDateString('sv-SE'); // yyyy-mm-dd in local time
  const limit = () => (getAccount().rank >= 2 ? Infinity : LIMITS[getAccount().plan] || LIMITS.free);
  function used() { try { const c = JSON.parse(localStorage.getItem(COUNT)); return c && c.day === today() ? c.n : 0; } catch { return 0; } }
  const canSend = () => used() < limit();
  function count() {
    if (limit() === Infinity) return;
    try { localStorage.setItem(COUNT, JSON.stringify({ day: today(), n: used() + 1 })); } catch {}
    updateLimit();
  }
  function updateLimit() {
    const l = limit();
    limitBadge.textContent = l === Infinity ? T('Unlimited') : `${num(Math.max(0, l - used()))}/${num(l)}`;
    limitBadge.title = l === Infinity ? T('Unlimited') : T('Messages left today');
  }
  onAccount(updateLimit);
  function limitText() {
    return T('You’ve reached your daily limit of {limit} messages. Upgrade to PRO or PRO+ for more!', { limit: num(limit()) }) + '\n' + T('Your daily messages come back at midnight.');
  }

  // ---------- Data ----------
  let loading = null;
  function load() {
    if (data) return Promise.resolve(data);
    if (!loading) loading = fetch(`${DATA}ai/elements.json?v=${document.querySelector('script[src*="app.js"]')?.src.split('v=')[1] || ''}`)
      .then((r) => r.json())
      .then((d) => { data = prepare(d); state.focus = state.focus || pageElement(); return data; })
      .catch((e) => { loading = null; throw e; });
    return loading;
  }

  function pageElement() {
    const m = location.pathname.match(/\/elements\/([^/]+)\//);
    if (!m || !data) return null;
    const el = data.elements.find((x) => x.slug === decodeURIComponent(m[1]));
    return el ? el.n : null;
  }
  const byNumber = (n) => (data && n ? data.elements[n - 1] : null);

  // Text is compared lower-cased, without accents, with every run of non-letters as one space.
  const norm = (s) => ` ${String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()} `;

  function prepare(d) {
    const fields = d.fields.map((f) => {
      const names = new Set([norm(f.label), norm(T(f.label)), ...f.aliases.map(norm)]);
      // "Melting Point (°C)" and "Atomic Radius (Empirical)": the part before the brackets is what people type.
      for (const l of [f.label, T(f.label)]) names.add(norm(l.replace(/\s*\(.*\)\s*/, '')));
      return { ...f, names: [...names].map((n) => n.trim()).filter((n) => n.length > 2 || /[㐀-鿿]/.test(n)) }; // two letters ("år" → "ar") would match "are"
    });
    const names = [];
    for (const el of d.elements) {
      for (const n of new Set([el.name, trName(el.name), el.name === 'Aluminium' ? 'Aluminum' : '', el.name === 'Sulfur' ? 'Sulphur' : '', el.name === 'Caesium' ? 'Cesium' : ''])) {
        if (n) names.push([norm(n).trim(), el.n]);
      }
    }
    names.sort((a, b) => b[0].length - a[0].length);
    return { ...d, fields, names };
  }

  // ---------- Understanding a question ----------
  const CATS = [
    ['noble-gas', 'Noble Gases', ['noble gas', 'ädelgas', 'edelgas', 'gas noble', 'gaz noble', 'gas nobil', 'gases nobres']],
    ['halogen', 'Halogens', ['halogen', 'halógen', 'halogène', 'alogen', 'halogênio']],
    ['alkaline-earth', 'Alkaline Earth Metals', ['alkaline earth', 'alkaliska jordartsmetall', 'jordalkalimetall', 'erdalkalimetall', 'alcalinoterre', 'alcalino terre', 'alcalino terros']],
    ['alkali', 'Alkali Metals', ['alkali metal', 'alkalimetall', 'metales alcalinos', 'métaux alcalins', 'metalli alcalini', 'metais alcalinos']],
    ['transition', 'Transition Metals', ['transition metal', 'övergångsmetall', 'übergangsmetall', 'metales de transición', 'métaux de transition', 'metalli di transizione', 'metais de transição']],
    ['post-transition', 'Post-transition Metals', ['post transition', 'post-transition', 'poor metal', 'övriga metaller']],
    ['lanthanide', 'Lanthanides', ['lanthan', 'lantan']],
    ['actinide', 'Actinides', ['actinide', 'aktinid', 'actínid', 'attinid', 'actinídeo']],
    ['metalloid', 'Metalloids', ['metalloid', 'halvmetall', 'halbmetall', 'metaloide', 'métalloïde', 'semimetall']],
    ['nonmetal', 'Other Nonmetals', ['nonmetal', 'non metal', 'icke metall', 'ickemetall', 'nichtmetall', 'no metal', 'non métal', 'non metall', 'não metal']],
  ];
  const HIGH = /\b(highest|most|max|maximum|largest|biggest|greatest|heaviest|densest|hottest|hardest|strongest|hogst|storst|mest|tyngst|tatast|hardast|hochste[nr]?|grosste[nr]?|meiste[nr]?|schwerste[nr]?|mayor|mas alto|mas alta|mas pesado|el mas|la mas|plus eleve|plus elevee|plus grand|plus grande|plus lourd|le plus|la plus|piu alto|piu alta|piu grande|piu pesante|il piu|la piu|maior|mais alto|mais alta|mais pesado|o mais|a mais|hoogste|grootste|swaarste|meeste|pinakamataas|pinakamalaki|pinakamabigat|pinakamarami)\b|सबसे (अधिक|ज़्यादा|ज्यादा|ऊंचा|ऊँचा|बड़ा|भारी)|سب سے (زیادہ|بڑا|بھاری|اونچا)|最高|最大|最重|最多/;
  const LOW = /\b(lowest|least|min|minimum|smallest|lightest|coldest|softest|lagst|minst|lattast|mjukast|niedrigste[nr]?|kleinste[nr]?|leichteste[nr]?|menor|mas bajo|mas baja|mas ligero|plus bas|plus basse|plus petit|plus petite|plus leger|piu basso|piu bassa|piu piccolo|piu leggero|mais baixo|mais baixa|mais leve|laagste|kleinste|ligste|minste|pinakamababa|pinakamaliit|pinakamagaan)\b|सबसे (कम|छोटा|हल्का)|سب سے (کم|چھوٹا|ہلکا)|最低|最小|最轻|最少/;
  const LOWWORDS = /\b(lightest|lattast|leichteste[nr]?|mas ligero|plus leger|piu leggero|mais leve|smallest atom|ligste|pinakamagaan)\b|सबसे हल्का|سب سے ہلکا|最轻/;
  const COMPARE = /\b(compare|comparison|versus|vs|or|than|jamfor|jamfora|eller|an|vergleich|vergleiche|oder|als|compara|comparar|comparer|ou|que|confronta|oppure|di)\b/;
  const GREET = /^\s*(hi|hello|hey|hiya|yo|good (morning|afternoon|evening)|hej|hejsan|tjena|hallo|guten tag|hola|buenos dias|bonjour|salut|ciao|buongiorno|ola|oi|bom dia|namaste|kumusta|你好|您好|salam|assalam)\b/;
  const THANKS = /\b(thanks|thank you|thx|tack|danke|gracias|merci|grazie|obrigad[oa]|salamat|shukriya|dhanyavaad|谢谢|dankie)\b/;
  const HELP = /\b(help|what can you do|who are you|hjalp|vad kan du|vem ar du|hilfe|was kannst du|ayuda|que puedes hacer|aide|que peux tu|aiuto|cosa sai fare|ajuda|o que voce faz|tulong)\b/;
  const MORE_ABOUT = /\b(tell me about|about|what is|what s|whats|who is|describe|overview|info|berätta om|beratta om|vad ar|om|erzahl|was ist|uber|que es|hablame de|qu est ce que|parle moi de|cos e|parlami di|o que e|fale sobre|sobre|vertel|oor|sabihin|tungkol)\b|बताएं|बताइए|के बारे में|بتائیں|کے بارے میں|介绍|告诉|是什么/;
  // "And gold?", "what about silver": the same question again, for another element.
  const AND = /^ (and|what about|how about|och|hur ar det med|und|was ist mit|y|que tal|et|e|en|at|paano ang) |呢 $|और |اور /;

  function findElements(q, raw) {
    const found = [];
    const add = (n, at) => { if (n && !found.some((f) => f.n === n)) found.push({ n, at }); };
    let rest = q;
    for (const [name, n] of data.names) {
      // Chinese and Japanese are written without spaces: there a name is found anywhere in the text.
      const cjk = /[㐀-鿿]/.test(name);
      const needle = cjk ? name : ` ${name} `;
      let i = rest.indexOf(needle);
      // Plurals and inflections: "irons", "järnet", "Eisens".
      if (i < 0 && !cjk && name.length >= 4) { const m = rest.match(new RegExp(` ${name}(s|es|et|en|n|e|a|ul|um)? `)); if (m) i = m.index; }
      if (i >= 0) { add(n, i); rest = rest.slice(0, i) + ' '.repeat(needle.length) + rest.slice(i + needle.length); }
    }
    // Symbols, only as typed: "Fe", "Au", "He" (never the word "he"), and one-letter ones in capitals: "O", "C".
    for (const m of raw.matchAll(/(?<![\p{L}\p{N}°])([A-Z][a-z]?)(?![\p{L}\p{N}])/gu)) {
      // A unit after a number is not an element: "3000 °C", "500 K", "2 N".
      if (/\d\s*°?\s*$/.test(raw.slice(0, m.index))) continue;
      const el = data.elements.find((e) => e.s === m[1]);
      // "I" is the English pronoun far more often than iodine: only on its own ("I", "what is I?").
      if (el && !(m[1] === 'I' && raw.trim().split(/\s+/).length > 3)) add(el.n, q.indexOf(` ${m[1].toLowerCase()} `));
    }
    // "element 79", "atomic number 26", "nr 8"
    for (const m of q.matchAll(/ (?:element|grundamne|elemento|element nummer|atomic number|atomnummer|number|nummer|numero|nr|no) (\d{1,3}) /g)) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 118) add(n, m.index);
    }
    // Typos, one letter off, in names of five letters or more: "oxigen", "magnesum".
    if (!found.length) {
      for (const w of q.trim().split(' ')) {
        if (w.length < 6) continue; // shorter words are too often ordinary ones ("manga" in "hur många")
        for (const [name, n] of data.names) if (Math.abs(name.length - w.length) <= 1 && name.length >= 5 && close1(w, name)) { add(n, q.indexOf(w)); break; }
      }
    }
    return found.sort((a, b) => a.at - b.at).map((f) => f.n);
  }

  function close1(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (a.length < b.length) j++;
      else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  /** The field the question is about: the longest name of a field that starts a word in it. */
  function findField(q) {
    let best = null;
    for (const f of data.fields) {
      for (const n of f.names) {
        const cjk = /[㐀-鿿]/.test(n);
        if (cjk ? q.includes(n) : q.includes(` ${n}`)) {
          if (!best || n.length > best.len) best = { f, len: n.length };
        }
      }
    }
    // Swedish, German and Afrikaans join words: "medeldensitet", "Siedepunkttemperatur". Inside a word only for
    // names of six letters or more.
    if (!best) for (const f of data.fields) for (const n of f.names) if (n.length >= 6 && !n.includes(' ') && q.includes(n) && (!best || n.length > best.len)) best = { f, len: n.length };
    if (!best) return null;
    // "who discovered" is the discoverer; "when was it discovered" is the year.
    if (best.f.k === 'year' && / (who|vem|wer|quien|qui|chi|quem) /.test(q)) return data.fields.find((f) => f.k === 'discoverer');
    return best.f;
  }

  function findCategory(q) {
    for (const [key, label, words] of CATS) {
      const names = [norm(label), norm(T(label)), ...words.map(norm)].map((n) => n.trim());
      if (names.some((n) => (/[㐀-鿿]/.test(n) ? q.includes(n) : q.includes(` ${n}`)))) return { key, label: T(label) };
    }
    return null;
  }

  // ---------- Values ----------
  const SUP = { '^2': '²', '^3': '³', '^-1': '⁻¹', '^+': '⁺', '^-': '⁻', '^2+': '²⁺', '^3+': '³⁺', '^4+': '⁴⁺', '^2-': '²⁻', '^3-': '³⁻' };
  function pretty(v, el) {
    let s = String(v).trim();
    s = s.replace(/\(([^()]*)\)\s*$/, '$1').replace(/\s*\(([^()]*)\)/g, ' $1');
    s = s.replace(/\^(\d?[+-]|\d+|-1)/g, (m) => SUP[m] || m.slice(1).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'['0123456789'.indexOf(c)] || (c === '+' ? '⁺' : c === '-' ? '⁻' : c)).join(''));
    s = s.replace(/\s*-\s*block/, '-block');
    // Words in the data ("Solid", "Lustrous Metallic") are in the language pack as written there.
    const orig = String(v).trim();
    const tr = trValue(orig, el && el.slug);
    return tr !== orig ? tr : trValue(s, el && el.slug);
  }
  function numeric(v) {
    if (v == null) return NaN;
    // The data writes minus both as "-" and as "−" (U+2212): −246.046 °C is neon's boiling point, not +246.
    const m = String(v).replace(/,/g, '').replace(/[−–]/g, '-').match(/-?\d+(\.\d+)?(e-?\d+)?/i);
    return m ? Number(m[0]) : NaN;
  }

  /** A field's value for an element, as shown; temperatures in all three units, the chosen one first. */
  function show(el, f, pro) {
    const v = f.pro ? pro && pro[f.pro] : el.v[f.k];
    if (v == null || v === '') return null;
    if (f.temp) {
      const [k, fa] = el.v[`${f.temp}_kf`] || [];
      const all = { celsius: pretty(v, el), kelvin: k ? pretty(k, el) : null, fahrenheit: fa ? pretty(fa, el) : null };
      const first = document.documentElement.dataset.unit || 'celsius';
      const main = all[first] || all.celsius;
      const rest = Object.keys(all).filter((u) => all[u] && all[u] !== main).map((u) => all[u]);
      return rest.length ? `${main} (${rest.join(', ')})` : main;
    }
    return pretty(v, el);
  }

  /** The field's name inside a sentence: lower-case, except in German, and except abbreviations. */
  function fieldName(f) {
    const l = T(f.label).replace(/\s*\((STP|°C)\)/, '');
    if (LANG === 'de') return l;
    // "Atomic Weight" → "atomic weight"; names of people (Mohs, Curie, Van der Waals) and abbreviations (CAS) stay.
    return l.replace(/(^|[\s(])(\p{Lu})(\p{Ll}+)/gu, (m, pre, a, b) => (/^(Mohs|Vickers|Brinell|Curie|Néel|Van|Waals|Pauling|Allen|Young)$/.test(a + b) ? m : pre + a.toLocaleLowerCase(LANG) + b));
  }

  // In most of the site's languages element names are common nouns ("järn", "hierro", "fer"): lower-case inside a
  // sentence. Sentences, chips and table cells start with a capital (cap).
  const LOWER_NAMES = ['en', 'sv', 'es', 'fr', 'it', 'pt', 'af', 'fil'].includes(LANG);
  const elName = (el) => (LOWER_NAMES ? trName(el.name).toLocaleLowerCase(LANG) : trName(el.name));
  // Only words of two letters or more: "n = m / M" and "m is the mass" in a working stay as written.
  const cap = (x) => String(x).replace(/(^|[.!?]\s+|\n•?\s*)(\*\*)?(\p{Ll})(?=\p{L})/gu, (m, a, b, c) => a + (b || '') + c.toLocaleUpperCase(LANG));
  const capName = (el) => cap(elName(el));
  const link = (el) => ({ label: T('Open {name}', { name: elName(el) }), href: `${BASE}elements/${el.slug}/` });

  let proCache = {};
  async function proValues(el) {
    if (getAccount().rank < 1) return null;
    if (!proCache[el.slug]) proCache[el.slug] = fetch(`${DATA}pro/${el.slug}.json`).then((r) => r.json()).then((j) => j.values || {}).catch(() => ({}));
    return proCache[el.slug];
  }
  const proLocked = (f) => ({ text: T('{field} is part of PRO. Upgrade to see it here and on every element page.', { field: T(f.label) }), actions: [{ label: T('Get PRO'), href: `${BASE}pro/` }] });

  // ---------- Answering ----------
  async function answer(raw) {
    // "Fe₂O₃" and "→" as the formulas and equations are typed elsewhere: Fe2O3, ->.
    raw = plainFormula(raw);
    const q = norm(raw);
    const els = findElements(q, raw);
    let field = findField(q);
    const cat = findCategory(q);
    const period = q.match(/ (?:period|perioden|periode|periodo|período|periode) (\d) /);
    const group = q.match(/ (?:group|grupp|gruppen|gruppe|grupo|groupe|gruppo) (\d{1,2}) /);
    const high = HIGH.test(q), low = LOW.test(q);

    const ctx = { raw, els, field, cat, period: period && Number(period[1]), group: group && Number(group[1]), high, low };
    const first = await skills().early(raw, q, ctx);
    if (first) return first;

    if (!els.length && !field && !cat) {
      if (GREET.test(q)) return { text: skills().greeting(), suggestions: starter() };
      if (THANKS.test(q)) return { text: T('You’re welcome! Ask me anything else about the elements.') };
      if (HELP.test(q)) return capabilities();
    }

    // ---- Reactivity, reactions and look-alikes: no field holds these, so they come before the field logic ----
    if (has(q, REACTIVITY)) {
      if (cat && (high || low || els.length === 0)) return mostReactive(cat);
      if (els.length >= 2) return reactivity(byNumber(els[0]), byNumber(els[1]));
      if (els.length === 1 && !field) return reaction([byNumber(els[0])], q);
      if (!els.length && !field) {
        const f = byNumber(9); // fluorine, the top of ReactivityScale
        state.focus = f.n;
        return { text: T('The most reactive element is **{name}**.', { name: elName(f) }), actions: [link(f)], suggestions: [T('Which alkali metal is the most reactive?'), T('Which elements are similar to {name}?', { name: elName(f) })] };
      }
    }
    if (has(q, REACTION) && !field) {
      const list = els.map(byNumber);
      if (!list.length && state.focus) list.push(byNumber(state.focus));
      if (list.length) return reaction(list, q);
    }
    if (!field && has(q, SIMILAR)) return similar(els[0] || state.focus);

    // Isotopes, safety, uses, filters, "tell me more"... (ai-skills.js)
    const second = await skills().later(raw, q, ctx);
    if (second) return second;

    // "Which element is the heaviest?" names no field, only the adjective.
    if (!field && (high || low) && /heav|tyng|schwer|pesad|lourd|pesant|light|latt|leicht|liger|leger|legger|leve|swaar|ligste|bigat|gaan|भारी|हल्का|بھاری|ہلکا|重|轻/.test(q)) field = data.fields.find((f) => f.k === 'mass');
    if (!field && (high || low) && /atom/.test(q) && /big|larg|small|stor|minst|gross|klein|grand|petit|piccol/.test(q)) field = data.fields.find((f) => f.k === 'radius');

    // ---- The highest or lowest, in the table, a category, a period or a group ----
    if (field && (high || low) && els.length < 2 && field.num) {
      return superlative(field, low && !high ? 'low' : LOWWORDS.test(q) ? 'low' : 'high', { cat, period: period && Number(period[1]), group: group && Number(group[1]) });
    }

    // ---- Two or more elements ----
    if (els.length >= 2) {
      const list = els.slice(0, 4).map(byNumber);
      if (field) return compare(list, field);
      if (COMPARE.test(q) || els.length >= 2) return compareAll(list);
    }

    // ---- One element, or the one in focus ----
    let n = els[0] || null;
    if (!n && field && state.focus && !cat) n = state.focus;
    // "And gold?" after a question about a value: the same value, for gold.
    if (n && !field && els.length === 1 && state.field && AND.test(q) &&!MORE_ABOUT.test(q)) field = data.fields.find((f) => f.k === state.field);
    if (n) {
      const el = byNumber(n);
      state.focus = n;
      if (field) { state.field = field.k; return single(el, field); }
      state.field = null;
      return overview(el);
    }

    // ---- A category, period or group on its own: its members ----
    if (cat || period || group) return members({ cat, period: period && Number(period[1]), group: group && Number(group[1]) });

    if (field) return { text: T('Which element do you mean? Ask for example “{q}”.', { q: T('What is the {field} of iron?', { field: fieldName(field) }) }), suggestions: [T('What is the {field} of iron?', { field: fieldName(field) })] };
    return decline();
  }

  async function single(el, f) {
    let pro = null;
    if (f.pro) {
      if (getAccount().rank < 1) return proLocked(f);
      pro = await proValues(el);
    }
    const v = show(el, f, pro);
    const others = suggestFor(el, f);
    if (v == null) return { text: T('I don’t have the {field} of {name} in Atomic’s data.', { field: fieldName(f), name: elName(el) }), actions: [link(el)], suggestions: others };
    skills().noteShared(el.n, f.k);
    const vars = { field: fieldName(f), name: elName(el), value: v };
    let text = f.k === 'discoverer' ? T('**{name}** was discovered by **{value}**.', vars)
      : f.k === 'year' ? T('**{name}** was discovered in **{value}**.', vars)
      : T('The {field} of **{name}** is **{value}**.', vars);
    if (f.num && !f.pro && !['number', 'protons', 'electrons', 'neutrons'].includes(f.k)) {
      const ranked = rank(f);
      const i = ranked.findIndex((x) => x.n === el.n);
      if (i === 0) text += ' ' + T('That is the highest of the {count} elements with a recorded {field}.', { count: num(ranked.length), field: fieldName(f) });
      else if (i === ranked.length - 1) text += ' ' + T('That is the lowest of the {count} elements with a recorded {field}.', { count: num(ranked.length), field: fieldName(f) });
      else if (i > 0) text += ' ' + T('It ranks {rank} of {count} elements by {field}.', { rank: num(i + 1), count: num(ranked.length), field: fieldName(f) });
    }
    return { text, actions: [link(el)], suggestions: others, chart: await chartFor(el, f) };
  }

  function rank(f, filter = () => true) {
    return data.elements.filter(filter).map((el) => ({ n: el.n, x: numeric(el.v[f.k]) })).filter((r) => Number.isFinite(r.x)).sort((a, b) => b.x - a.x);
  }

  function within({ cat, period, group }) {
    return (el) => (!cat || el.cat === cat.key) && (!period || el.period === period) && (!group || el.group === group);
  }
  function scopeName({ cat, period, group }) {
    if (cat) return cat.label.toLocaleLowerCase(LANG === 'de' ? 'en' : LANG) === cat.label ? cat.label : LANG === 'de' ? cat.label : cat.label.toLocaleLowerCase(LANG);
    if (period) return T('period {n}', { n: period });
    if (group) return T('group {n}', { n: group });
    return null;
  }

  function superlative(f, dir, scope) {
    if (f.pro) return { text: T('I can only look up {field} for one element at a time. Ask for example “{q}”.', { field: fieldName(f), q: T('What is the {field} of iron?', { field: fieldName(f) }) }) };
    let list = rank(f, within(scope));
    if (dir === 'low') list = list.reverse();
    if (!list.length) return decline();
    const top = byNumber(list[0].n), second = list[1] && byNumber(list[1].n);
    const where = scopeName(scope);
    const vars = { field: fieldName(f), name: elName(top), value: show(top, f), scope: where };
    let text = where
      ? (dir === 'high' ? T('Among {scope}, **{name}** has the highest {field}: **{value}**.', vars) : T('Among {scope}, **{name}** has the lowest {field}: **{value}**.', vars))
      : (dir === 'high' ? T('**{name}** has the highest {field} of all elements: **{value}**.', vars) : T('**{name}** has the lowest {field} of all elements: **{value}**.', vars));
    if (second) text += ' ' + T('Next is {name} at {value}.', { name: elName(second), value: show(second, f) });
    state.focus = top.n;
    state.field = f.k;
    const rows = list.slice(0, 5).map((r, i) => { const el = byNumber(r.n); return [`${num(i + 1)}. ${capName(el)}`, show(el, f)]; });
    return { text, table: { head: [T('Element'), T(f.label)], rows }, actions: [link(top)], chart: heatChart(f, scope, top), suggestions: [(dir === 'high' ? T('Which element has the lowest {field}?', { field: fieldName(f) }) : T('Which element has the highest {field}?', { field: fieldName(f) })), T('Tell me about {name}', { name: elName(top) })] };
  }

  async function compare(list, f) {
    if (f.pro && getAccount().rank < 1) return proLocked(f);
    const pros = f.pro ? await Promise.all(list.map(proValues)) : [];
    const vals = list.map((el, i) => ({ el, v: show(el, f, pros[i]), x: numeric(f.pro ? pros[i] && pros[i][f.pro] : el.v[f.k]) }));
    const rows = vals.map(({ el, v }) => [capName(el), v ?? '—']);
    const known = vals.filter((x) => Number.isFinite(x.x));
    let text;
    if (f.num && known.length >= 2) {
      const sorted = [...known].sort((a, b) => b.x - a.x);
      const [a, b] = sorted;
      if (a.x === sorted[sorted.length - 1].x) text = T('They have the same {field}: **{value}**.', { field: fieldName(f), value: a.v });
      else if (list.length === 2) {
        text = T('**{a}** has a higher {field} than {b}: **{va}** against {vb}.', { a: elName(a.el), b: elName(b.el), field: fieldName(f), va: a.v, vb: b.v });
        if (b.x > 0 && a.x / b.x >= 1.5 && !f.temp) text += ' ' + T('That is about {times} times as much.', { times: num(Math.round((a.x / b.x) * 10) / 10) });
      } else text = T('**{name}** has the highest {field} of these: **{value}**.', { name: elName(a.el), field: fieldName(f), value: a.v });
    } else {
      text = T('Here is the {field} of each:', { field: fieldName(f) });
    }
    state.focus = list[0].n;
    state.field = f.k;
    const chart = f.num && known.length >= 2 ? { kind: 'bars', title: T('{1} trend', { 1: T(f.label) }), items: vals.map(({ el, v, x }) => [el.s, x, v ?? '—']) } : null;
    return { text, table: { head: [T('Element'), T(f.label)], rows }, actions: list.slice(0, 2).map(link), chart };
  }

  // ---------- Cards (CardSelector.cs) ----------
  /** The table coloured by a property, the element (or the scope's top one) outlined. */
  function heatChart(f, scope = {}, top = null) {
    if (!f || !f.num || f.pro) return null;
    const inScope = scope && (scope.cat || scope.period || scope.group) ? within(scope) : () => true;
    const cells = data.elements.map((e) => [e.r, e.c, e.s, inScope(e) ? numeric(e.v[f.k]) : NaN, top && e.n === top.n]);
    const shown = data.elements.filter((e) => Number.isFinite(numeric(e.v[f.k])) && inScope(e)).sort((a, b) => numeric(a.v[f.k]) - numeric(b.v[f.k]));
    if (shown.length < 3) return null;
    return { kind: 'heat', title: T('{1} across the table', { 1: T(f.label) }), cells, minLabel: `${shown[0].s} ${show(shown[0], f)}`.split(' (')[0], maxLabel: `${shown[shown.length - 1].s} ${show(shown[shown.length - 1], f)}`.split(' (')[0] };
  }
  /** For one value: shells for a configuration, the ionization series, else the table with this element outlined. */
  async function chartFor(el, f) {
    if (f.k === 'config' || f.k === 'shells') {
      const counts = String(el.v.shells || '').match(/[A-Z]\d+/g)?.map((x) => Number(x.slice(1))).filter((x) => x > 0) || [];
      return counts.length ? { kind: 'shells', title: T('Electrons per Shell'), counts, symbol: el.s } : null;
    }
    if (f.k === 'ie') {
      try {
        const d = (await (await fetch(`${BASE}elements/${el.slug}/data.json`)).json()).data || {};
        const values = [];
        for (let i = 1; d[`element_ionization_energy${i}`]; i++) { const x = numeric(d[`element_ionization_energy${i}`]); if (Number.isFinite(x) && x > 0) values.push(x); }
        if (values.length >= 2) return { kind: 'series', title: T('Ionization Energies'), values };
      } catch {}
      return null;
    }
    if (f.num && !f.pro && !['number', 'protons', 'electrons', 'neutrons'].includes(f.k)) return heatChart(f, {}, el);
    return null;
  }

  const OVERVIEW = ['mass', 'phase', 'density', 'en', 'melt', 'boil'];
  function compareAll(list) {
    const fields = OVERVIEW.map((k) => data.fields.find((f) => f.k === k));
    const rows = fields.map((f) => [T(f.label), ...list.map((el) => show(el, f) ?? '—')]);
    state.focus = list[0].n;
    state.field = null;
    return {
      text: T('Comparing {names}:', { names: list.map(elName).join(', ') }),
      table: { head: ['', ...list.map(capName)], rows },
      actions: list.slice(0, 2).map(link),
      suggestions: [T('Which has the higher melting point, {a} or {b}?', { a: elName(list[0]), b: elName(list[1]) })],
    };
  }

  function overview(el) {
    const desc = shortDescription(trValue(el.d, el.slug));
    const facts = [T('Atomic number {n}', { n: num(el.n) }), show(el, data.fields.find((f) => f.k === 'mass')), show(el, data.fields.find((f) => f.k === 'phase')), trValue(el.v.group || '', el.slug)].filter(Boolean);
    return { text: desc || T('{name} is element {n}.', { name: elName(el), n: num(el.n) }), card: { n: el.n, facts }, actions: [link(el)], suggestions: suggestFor(el) };
  }

  // ---------- Reactions, reactivity and similarity (ElementReactions.cs, ReactivityScale.cs, ElementSimilarity.cs) ----------
  // General chemistry by where an element sits, not a lookup: the apps' own authored answers.
  const words = (list) => list.map((w) => norm(w).trim());
  const REACTION = words(['react', 'mix', 'combine', 'together', 'reaction', 'reagera', 'blanda', 'tillsammans', 'reaktion', 'reagieren', 'mischen', 'zusammen', 'reagir', 'melanger', 'ensemble', 'reaccionar', 'mezclar', 'juntos', 'reaccion', 'reagire', 'mescolare', 'insieme', 'reazione', 'misturar', 'junto', 'reacao', 'reageer', 'reaksyon', 'प्रतिक्रिया', 'अभिक्रिया', 'मिलाएं', 'ردعمل', 'ملا', '反应', '混合', '结合']);
  const REACTIVITY = words(['reactive', 'reactivity', 'reaktiv', 'reaktivitet', 'reaktivität', 'reactivo', 'reactividad', 'réactif', 'réactivité', 'reattivo', 'reattività', 'reativo', 'reatividade', 'reaktief', 'reaktibo', 'क्रियाशील', 'अभिक्रियाशील', 'فعال', '活泼', '活性']);
  const SIMILAR = words(['similar', 'like', 'related', 'resemble', 'liknar', 'liknande', 'lik', 'ähnlich', 'verwandt', 'similaire', 'proche', 'pareil', 'parecido', 'similar', 'somigliante', 'simile', 'simili', 'semelhante', 'parecido', 'soortgelyk', 'katulad', 'समान', 'जैसा', 'मिलता', 'جیسا', 'ملتا', '相似', '类似']);
  const WATER = words(['water', 'vatten', 'wasser', 'eau', 'agua', 'acqua', 'água', 'tubig', 'पानी', 'जल', 'پانی', '水']);
  const AIR = words(['oxygen', 'air', 'syre', 'luft', 'sauerstoff', 'oxygène', 'oxígeno', 'ossigeno', 'oxigênio', 'aire', 'suurstof', 'hangin', 'oksiheno', 'ऑक्सीजन', 'हवा', 'آکسیجن', 'ہوا', '氧', '空气']);
  const ACID = words(['acid', 'syra', 'syror', 'säure', 'acide', 'ácido', 'acido', 'suur', 'asido', 'अम्ल', 'तेजाब', 'تیزاب', '酸']);
  /** Whether a word starts somewhere in the question (inside it for Chinese, which has no spaces). */
  const has = (q, list) => list.some((w) => (/[㐀-鿿]/.test(w) ? q.includes(w) : q.includes(` ${w}`)));
  const CAT_LABEL = Object.fromEntries(CATS.map(([key, label]) => [key, label]));
  const seriesName = (el) => (CAT_LABEL[el.cat] ? T(CAT_LABEL[el.cat]) : '');
  const isHalogen = (el) => el.cat === 'halogen' || el.group === 17;

  /** ReactivityScale.Of: fluorine first, then caesium and francium; alkali metals rise down the group, halogens fall. */
  function reactivityOf(el) {
    if (el.slug === 'fluorine') return 200;
    if (el.slug === 'caesium' || el.slug === 'francium') return 190;
    if (el.cat === 'alkali') return 100 + el.n;
    if (el.cat === 'alkaline-earth') return 80 + el.n;
    if (el.cat === 'halogen') return 100 - el.n;
    if (el.cat === 'noble-gas') return 0;
    return 50;
  }

  function reactivity(a, b) {
    state.focus = a.n;
    state.field = null;
    const ra = reactivityOf(a), rb = reactivityOf(b);
    if (ra === rb) return { text: T('Both **{a}** and **{b}** have similar reactivity levels.', { a: elName(a), b: elName(b) }), actions: [link(a), link(b)] };
    const [w, l] = ra > rb ? [a, b] : [b, a];
    return { text: T('**{a}** is generally more reactive than **{b}** based on its position in the periodic table.', { a: elName(w), b: elName(l) }), actions: [link(w), link(l)] };
  }

  function mostReactive(cat) {
    const list = data.elements.filter((e) => e.cat === cat.key).sort((x, y) => reactivityOf(y) - reactivityOf(x) || x.n - y.n);
    if (!list.length) return decline();
    // Noble gases hardly react at all: there "most reactive" is a matter of degree the scale does not order.
    if (reactivityOf(list[0]) === reactivityOf(list[list.length - 1])) return reaction([list[0]], '');
    state.focus = list[0].n;
    return { text: T('The most reactive of the {scope} is **{name}**.', { scope: scopeName({ cat }), name: elName(list[0]) }), actions: [link(list[0])], suggestions: [T('What happens when {name} reacts with water?', { name: elName(list[0]) })] };
  }

  function reaction(list, q) {
    const [a, b] = list;
    state.focus = a.n;
    state.field = null;
    // "Sodium and oxygen": oxygen is the partner, so it is the reaction with oxygen.
    if (b && (a.slug === 'oxygen' || b.slug === 'oxygen')) return reaction([a.slug === 'oxygen' ? b : a], ' oxygen ');
    let text;
    if (b) {
      if ((a.cat === 'alkali' && isHalogen(b)) || (b.cat === 'alkali' && isHalogen(a))) text = T('These react vigorously to form a **salt** (an ionic compound). For example, {a} and {b} can combine to make a unique compound!', { a: elName(a), b: elName(b) });
      else if (a.cat === 'noble-gas' || b.cat === 'noble-gas') text = T('{name} is a noble gas and is extremely stable, rarely reacting with anything because it has a full outer shell.', { name: elName(a.cat === 'noble-gas' ? a : b) });
      else text = T('The reaction between {a} and {b} depends on their electron configurations. They might form a compound if one can donate and the other accept electrons!', { a: elName(a), b: elName(b) });
      return { text, actions: [link(a), link(b)] };
    }
    const name = elName(a);
    if (has(q, WATER)) {
      if (a.cat === 'alkali') text = T('Alkali metals like {name} react **violently** with water, producing hydrogen gas and a strong base. It can even explode!', { name });
      else if (a.slug === 'magnesium') text = T('{name} reacts slowly with cold water but rapidly with steam.', { name });
      else if (a.cat === 'alkaline-earth') text = T('{name} reacts vigorously with water to form hydrogen gas and its hydroxide.', { name });
      else if (a.cat === 'noble-gas') text = T('{name} is a noble gas and is extremely stable, rarely reacting with anything because it has a full outer shell.', { name });
      else text = T('I don’t have specific data for {name}’s reaction with water, but many metals form oxides or hydroxides over time.', { name });
    } else if (a.cat === 'noble-gas') text = T('{name} is a noble gas and is extremely stable, rarely reacting with anything because it has a full outer shell.', { name });
    else if (has(q, AIR)) text = T('Most elements react with oxygen to form oxides. For example, metals like {name} often form a protective layer or rust.', { name });
    else if (has(q, ACID)) text = T('Many metals react with acids to release hydrogen gas. {name}’s reactivity depends on its position in the activity series.', { name });
    else text = T('Reactions can be complex! In general, {name}’s behavior depends on its group ({group}) and electronegativity.', { name, group: seriesName(a) || trValue(a.v.group || '', a.slug) });
    return { text, actions: [link(a)], suggestions: [...(a.cat === 'noble-gas' || has(q, WATER) ? [] : [T('What happens when {name} reacts with water?', { name })]), T('Which elements are similar to {name}?', { name })] };
  }

  function similar(n) {
    if (!n) return { text: T('I’m not sure which element you want to find similarities for.'), suggestions: [T('Which elements are similar to {name}?', { name: elName(byNumber(79)) })] };
    const el = byNumber(n);
    state.focus = n;
    state.field = null;
    const series = seriesName(el);
    // Hydrogen sits in group 1 but behaves nothing like the alkali metals.
    const same = el.group ? data.elements.filter((e) => e.group === el.group && e.n !== el.n && !(el.cat === 'alkali' && e.n === 1)) : [];
    if (!same.length) {
      const kin = data.elements.filter((e) => e.cat === el.cat && e.n !== el.n && el.cat !== 'unknown');
      return { text: T('**{name}** is part of the {series} series. Other elements in this series will have related properties!', { name: elName(el), series: series || trValue(el.v.group || '', el.slug) }) + (kin.length ? '\n' + kin.map(capName).join(', ') + '.' : ''), actions: [link(el)] };
    }
    return {
      text: T('Like **{name}**, these elements are in group {group}: {list}.', { name: elName(el), group: num(el.group), list: same.map(capName).join(', ') }) + '\n' + T('They share similar chemical behaviors due to their valence electrons!'),
      actions: [link(el), ...same.slice(0, 2).map(link)],
      suggestions: [T('Compare {a} and {b}', { a: elName(el), b: elName(same[0]) }), T('What happens when {name} reacts with water?', { name: elName(el) })],
    };
  }

  function members(scope) {
    const list = data.elements.filter(within(scope));
    if (!list.length) return decline();
    const where = scopeName(scope);
    return {
      text: T('There are {count} elements in {scope}: {list}.', { count: num(list.length), scope: where, list: list.map(capName).join(', ') }),
      suggestions: [T('Which of the {scope} has the highest melting point?', { scope: where })],
    };
  }

  function shortDescription(d) {
    if (!d) return '';
    const clean = String(d).replace(/\s*\(\/[^)]*\/\)/g, '').replace(/\s*\(\s*\/[^)]*\)/g, '');
    const sentences = clean.match(/[^.!?。！？।۔]+(?:[.!?]+(?:\s|$)|[。！？।۔]+)/g) || [clean];
    let out = '';
    for (const s of sentences) { if (out && (out + s).length > 380) break; out += s; }
    return out.trim();
  }

  function suggestFor(el, f) {
    const name = elName(el);
    const nb = byNumber(el.n < 118 ? el.n + 1 : el.n - 1);
    const s = [];
    if (!f || f.k !== 'melt') s.push(T('What is the melting point of {name}?', { name }));
    if (!f || f.k !== 'density') s.push(T('What is the density of {name}?', { name }));
    if (!f || f.k !== 'discoverer') s.push(T('Who discovered {name}?', { name }));
    s.push(T('Compare {a} and {b}', { a: name, b: elName(nb) }));
    return s.slice(0, 3);
  }
  const starter = () => [T('Tell me a fun fact'), T('Start a quiz'), T('What is the melting point of iron?'), T('Balance Fe + O2 -> Fe2O3')];

  // ---------- Which elements this visitor keeps asking about (InterestProfile.cs), for the greeting ----------
  const INTEREST = 'atomic.ai.interest';
  let lastFocus = null;
  function remember() {
    if (!state.focus || state.focus === lastFocus) return;
    lastFocus = state.focus;
    try { const m = JSON.parse(localStorage.getItem(INTEREST)) || {}; m[state.focus] = (m[state.focus] || 0) + 1; localStorage.setItem(INTEREST, JSON.stringify(m)); } catch {}
  }
  function favourite() {
    try { const m = JSON.parse(localStorage.getItem(INTEREST)) || {}; const [n, c] = Object.entries(m).sort((a, b) => b[1] - a[1])[0] || []; return c >= 3 ? Number(n) : null; } catch { return null; }
  }

  let skillSet = null;
  const skills = () => (skillSet ||= createSkills({
    T, norm, has, words, num, LANG, BASE, DATA, trValue, state, getAccount,
    // What the guides ask, and maths, before the element logic reads "In DNA" as indium (ai-guides.js).
    guideFirst: async (raw) => guides().maths(raw) || (await guides().guideAnswer(raw)),
    data: () => data, byNumber, elName, capName, cap, link, show, fieldName, numeric, rank, single, proValues, favourite, heatChart,
  }));

  let guideSet = null;
  const guides = () => (guideSet ||= createGuides({ T, BASE, DATA, num }));

  function capabilities() {
    return {
      text: T('I can answer questions about the elements from Atomic’s data:') + '\n• ' + [
        T('a value: “What is the density of gold?”'),
        T('a comparison: “Which is heavier, iron or lead?”'),
        T('the highest or lowest: “Which noble gas has the lowest boiling point?”'),
        T('an overview: “Tell me about carbon”'),
      ].join('\n• '),
      suggestions: starter(),
    };
  }

  function decline() {
    return { text: T('Hmm, I couldn’t find information about that. Try asking about an element like oxygen or gold!'), suggestions: starter(), declined: 'no_match' };
  }

  // Stays open from page to page in this tab, as the docked panel does in the Windows app.
  try { if (sessionStorage.getItem(OPEN)) open(false); } catch {}
}
