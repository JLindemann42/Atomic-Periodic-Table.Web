// Ask Atomic: the chat panel (the button at the bottom right opens it on the right side of the window).
//
// The answers come from the apps' own on-device assistant (Atomic.Core.Ai on Windows, the ai package on Android),
// ported to assets/ai/ and loaded the first time the panel opens (ai/service.js): no language model and no server.
// This file is the panel: the thread, quiz cards, visual answers, chat history, sharing and the daily allowance. As in
// the apps, free users have 16 messages a day, PRO 64, PRO+ unlimited.
import { T, LANG, BASE, num } from './i18n.js';
import { getAccount, onAccount, loadChats, saveChats } from './state.js';
import { formulasIn } from './formula.js';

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
  let engine = null; // ai/service.js, once loaded
  let thread = readThread();
  let busy = false;

  // ---------- Opening and closing ----------
  function open(focusInput = true) {
    panel.hidden = false;
    document.body.classList.add('ai-open');
    fab.setAttribute('aria-expanded', 'true');
    try { sessionStorage.setItem(OPEN, '1'); } catch {}
    restoreLatest();
    render();
    // The page's own questions and the visual answers of an earlier chat need the data.
    load().then(() => { if (!busy && !showingHistory) render(); }, () => {});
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
  document.addEventListener('atomic:ai-ask', (e) => { if (!e.detail || !e.detail.text) return; if (panel.hidden) open(false); if (showingHistory) render(); ask(e.detail.text); });
  panel.querySelector('[data-ai-close]').addEventListener('click', close);
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  panel.querySelector('[data-ai-new]').addEventListener('click', () => {
    if (busy) return;
    thread = [];
    setChat(null);
    // The new chat stays new: opening the panel again does not bring the last one back.
    setFresh(true);
    engine?.reset();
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
    if (!q || busy) return;
    input.value = '';
    grow();
    await ask(q);
  });
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; }

  log.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-ai-ask]');
    if (chip) ask(chip.dataset.aiAsk);
    const option = e.target.closest('[data-ai-option]');
    if (option) answerQuiz(option);
    const report = e.target.closest('[data-ai-report]');
    if (report) confirmReport(report.dataset.aiReport, report.closest('.ai-msg'));
    const share = e.target.closest('[data-ai-share]');
    if (share) shareAnswer(share, share.dataset.aiShare);
  });

  // ---------- "Send this question" (the apps' ConfirmSendQuestionAsync) ----------
  // Says exactly what is sent and what is not; only Send sends, closing the dialog sends nothing.
  function confirmReport(id, node) {
    const m = thread.find((x) => x.id === id);
    const report = m && reportOf(m);
    if (!report) return;
    const dlg = document.createElement('dialog');
    dlg.className = 'ai-dialog';
    const h = document.createElement('h2');
    h.textContent = T('Send this question?');
    const p = document.createElement('p');
    p.textContent = T('This sends your question to the developer so it can be answered in a future version.\n\nSent: the question as you typed it, the app’s language and version, and why it couldn’t be answered.\nNot sent: your name, account, device, or the rest of this chat.');
    const q = document.createElement('blockquote');
    q.textContent = `“${report.q}”`;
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
        text: report.q, language: report.lang, reason: report.reason, version: document.body.dataset.version,
        done: (ok) => {
          close();
          // Once sent, the button goes, here and in the saved chat, so the same question cannot be sent twice.
          if (ok) { m.actions = encodeActions(actionsOf(m).filter((a) => a.target !== 'ReportQuestion')); delete m.report; updateStored(m); }
          m.reportNote = ok ? T('Thanks — your question was sent.') : T('Couldn’t send the question. Check your connection and try again.');
          saveThread();
          if (node && node.isConnected) node.replaceWith(message(m));
        },
      } }));
    });
    dlg.showModal();
  }

  async function ask(q) {
    if (busy) return;
    busy = true;
    try {
      // The answer before may be an open quiz question: whatever is said next is the reply to it.
      const open = thread[thread.length - 1];
      if (open && (open.suggestions || asking(open.quiz))) {
        if (asking(open.quiz)) open.quizPick ??= q;
        delete open.suggestions; // follow-ups are for the latest answer only
        redraw(open);
      }
      log.querySelector('.ai-opening')?.remove();
      push({ role: 'user', text: q });
      if (!canSend()) {
        push({ role: 'bot', text: limitText(), actions: encodeActions([{ label: T('Get PRO'), target: 'ProPage' }]) });
        return;
      }
      const typing = document.createElement('div');
      typing.className = 'ai-msg ai-bot ai-typing';
      typing.innerHTML = '<span class="ai-loader" role="progressbar" aria-label="…"></span>';
      if (!showingHistory) { log.append(typing); scroll(); }
      let m;
      try {
        await load();
        m = toMessage(await engine.ask(q), q);
        count();
      } catch (err) {
        // The data could not be loaded (offline): that costs no message.
        console.error(err);
        m = { text: T('Data is currently unavailable.') };
      }
      typing.remove();
      push({ role: 'bot', ...m });
    } finally {
      busy = false;
    }
  }
  /** A ChatReply as a message: actions and card in the apps' stored form, so a saved chat keeps them everywhere. */
  function toMessage(reply, q) {
    const actions = [...reply.actions];
    // A question nothing could answer can be sent to the developer (roadmap 0.7), after asking.
    if (reply.source === 'Declined') {
      actions.push({ label: T('Send this question'), target: 'ReportQuestion', args: { q: q.replace(/[\u0000-\u001F]+/g, ' ').trim().slice(0, 500), lang: reply.language, reason: wireName(reply.declineReason) } });
    }
    const m = { text: reply.text, lang: reply.language };
    if (actions.length) m.actions = encodeActions(actions);
    if (reply.cards.length) m.cards = engine.encodeCards(reply.cards);
    if (reply.quiz) m.quiz = reply.quiz;
    if (reply.tiles.length) m.tiles = reply.tiles;
    // While a quiz question is open its answers are buttons in the message, so the chips offer only a way out.
    m.suggestions = asking(reply.quiz) ? [engine.text('ai_quiz_stop_chip', reply.language)] : reply.suggestions;
    return m;
  }
  /** AiDeclineReason's name as the apps report it: "NoMatch" → "no_match". */
  const wireName = (reason) => (reason ? reason.replace(/(?<!^)([A-Z])/g, '_$1').toLowerCase() : 'unknown');

  // ---------- The thread ----------
  function readThread() { try { return JSON.parse(sessionStorage.getItem(STORE)) || []; } catch { return []; } }
  function saveThread() { try { sessionStorage.setItem(STORE, JSON.stringify(thread.slice(-60))); } catch {} }
  function push(m) {
    m = { id: newId(), ts: Date.now(), ...m };
    thread.push(m);
    saveThread();
    setFresh(false);
    record(m);
    if (!showingHistory) { log.append(message(m, true)); scroll(); }
  }

  // ---------- Chat history (users/{uid}.chats, shared with the apps; account.js syncs it for PRO) ----------
  const CHAT = 'atomic.ai.chat';
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  let chatId = (() => { try { return sessionStorage.getItem(CHAT); } catch { return null; } })();
  function setChat(id) { chatId = id; try { id ? sessionStorage.setItem(CHAT, id) : sessionStorage.removeItem(CHAT); } catch {} }
  let showingHistory = false;
  /**
   * A message as the apps store it. `actions` and `cards` are the apps' own encoded strings, so an answer keeps its
   * buttons and its visual answer on every platform. What only lives while a chat is open stays out, as in the apps:
   * a quiz card and an element's tile, whose text says the same.
   */
  function toStored(m) {
    const out = { id: m.id, text: String(m.text || ''), isFromUser: m.role === 'user', timestamp: m.ts || Date.now() };
    if (typeof m.actions === 'string') out.actions = m.actions;
    if (m.cards) out.cards = m.cards;
    return out;
  }
  function fromStored(s) {
    // `extras`: what this website saved before it had the apps' answers (tables, element cards, links).
    let extras = {};
    try { extras = s.extras ? JSON.parse(s.extras) : {}; } catch {}
    const m = { id: s.id || newId(), ts: s.timestamp, role: s.isFromUser ? 'user' : 'bot', text: s.text || '', ...extras };
    if (s.actions) m.actions = s.actions;
    if (s.cards) m.cards = s.cards;
    return m;
  }
  /** The saved copy of a message that changed after it was said (its question was sent). */
  function updateStored(m) {
    const chats = loadChats();
    const chat = chats.find((c) => c.id === chatId);
    const saved = chat && chat.messages.find((x) => x.id === m.id);
    if (!saved) return;
    if (m.actions) saved.actions = m.actions; else delete saved.actions;
    chat.timestamp = Date.now();
    saveChats(chats);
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
    if (m.lang) chat.language = m.lang;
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
    if (busy) return;
    thread = c.messages.map(fromStored);
    setChat(c.id);
    setFresh(false);
    // The dialogue starts over, in the chat's language, as in the apps.
    engine ? engine.reset(c.language || LANG) : keepLanguage(c.language || LANG);
    saveThread();
    render();
  }
  const keepLanguage = (language) => { try { sessionStorage.setItem('atomic.ai.state', JSON.stringify({ language })); } catch {} };
  const FRESH = 'atomic.ai.fresh';
  function setFresh(on) { try { on ? sessionStorage.setItem(FRESH, '1') : sessionStorage.removeItem(FRESH); } catch {} }
  const isFresh = () => { try { return !!sessionStorage.getItem(FRESH); } catch { return false; } };
  /** The latest chat comes back when the panel opens (ChatSession.RestoreAsync), wherever it was held. */
  function restoreLatest() {
    if (thread.length || chatId || isFresh()) return false;
    const latest = loadChats().filter((c) => c.messages && c.messages.length).sort((a, b) => b.timestamp - a.timestamp)[0];
    if (latest) openChat(latest);
    return !!latest;
  }
  /** After a sync: the chat on screen goes on with what was said in it on another device. */
  function followSync() {
    if (busy) return;
    if (!thread.length) { if (!panel.hidden && !showingHistory) restoreLatest(); return; }
    const chat = chatId && loadChats().find((c) => c.id === chatId);
    if (!chat) return;
    const have = new Set(thread.map((m) => m.id));
    const added = chat.messages.slice(chat.messages.findIndex((m) => m.id === thread[thread.length - 1].id) + 1).filter((m) => m.id && !have.has(m.id));
    if (!added.length) return;
    thread.push(...added.map(fromStored));
    saveThread();
    engine ? engine.reset(chat.language || LANG) : keepLanguage(chat.language || LANG);
    if (!panel.hidden && !showingHistory) render();
  }
  panel.querySelector('[data-ai-history]').addEventListener('click', () => (showingHistory ? (showingHistory = false, render()) : showHistory()));
  document.addEventListener('atomic:chats-synced', () => { followSync(); if (showingHistory) showHistory(); });
  // A plan that starts or ends unlocks or locks the visual answers.
  let rank = getAccount().rank;
  onAccount(() => {
    if (showingHistory) showHistory();
    else if (!panel.hidden && !busy && rank !== getAccount().rank) render();
    rank = getAccount().rank;
  });
  function scroll() { log.scrollTop = log.scrollHeight; }

  function render() {
    showingHistory = false;
    log.textContent = '';
    if (!thread.length) log.append(welcome());
    for (const m of thread) log.append(message(m));
    // A chat that was brought back has no follow-ups of its own any more: the page's questions stand in.
    const last = thread[thread.length - 1];
    if (last && !(last.suggestions && last.suggestions.length) && engine) {
      const c = chips(engine.openingSuggestions());
      c.classList.add('ai-opening');
      log.append(c);
    }
    updateLimit();
    scroll();
  }

  function welcome() {
    const w = document.createElement('div');
    w.className = 'ai-welcome';
    const mascot = panel.querySelector('.ai-head .icon');
    if (mascot) { const m = mascot.cloneNode(true); m.classList.add('ai-mascot'); w.append(m); }
    const h = document.createElement('h3');
    h.textContent = T("Hi! I'm Atomic, your chemistry buddy.");
    const p = document.createElement('p');
    p.textContent = T('Ask me about any element: its properties, comparisons, or which element has the most of something. I answer from Atomic’s own element data.');
    const starters = engine ? engine.openingSuggestions() : [];
    w.append(h, p, chips(starters.length ? starters : [T('Tell me about oxygen'), T('What is the melting point of iron?'), T('Compare the density of gold and silver'), T('Which element has the highest electronegativity?')]));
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
    d.dataset.id = m.id;
    if (fresh && m.quiz) shownAt = Date.now();
    if (m.role === 'user') { d.textContent = m.text; return d; }
    // The mascot beside each answer, as in the Android app's message list.
    const face = panel.querySelector('.ai-head .icon');
    if (face) { const av = document.createElement('span'); av.className = 'ai-avatar'; av.setAttribute('aria-hidden', 'true'); av.append(face.cloneNode(true)); d.append(av); }
    if (!asking(m.quiz) && !(m.quiz && m.quiz.summary)) answer(d, m);
    else if (m.quiz.lead) add(d, 'div', 'ai-text').innerHTML = engine ? engine.markdown(m.quiz.lead) : rich(m.quiz.lead);
    if (m.quiz) d.append(...quizCard(m));
    if (m.table) d.append(table(m.table)); // chats saved before the website had the apps' answers
    const actions = actionsOf(m);
    const links = actions.map((x) => [x.label, x.href || hrefFor(x)]).filter(([, href]) => href);
    if (links.length) {
      const a = add(d, 'div', 'ai-actions');
      for (const [label, href] of links) { const link = add(a, 'a', 'ai-action', label); link.href = href; }
    }
    if (reportOf(m)) {
      const b = add(d, 'button', 'ai-report', T('Send this question'));
      b.type = 'button';
      b.dataset.aiReport = m.id;
    }
    if (m.reportNote) add(d, 'p', 'ai-report-note', m.reportNote);
    // Sharing the answer as an image (roadmap 2.10); a quiz question is not an answer.
    if (engine && m.text && !m.quiz && !reportOf(m)) {
      const b = add(d, 'button', 'ai-share');
      b.type = 'button';
      b.dataset.aiShare = m.id;
      b.title = engine.text('ai_share_image');
      b.setAttribute('aria-label', b.title);
      b.append(symbol('share'));
    }
    if (m.suggestions && m.suggestions.length) d.append(chips(m.suggestions));
    return d;
  }
  function add(parent, tag, className, text) {
    const e = document.createElement(tag);
    e.className = className;
    if (text != null) e.textContent = text;
    parent.append(e);
    return e;
  }
  /** An icon of the site's sprite, taken from the panel's own icons. */
  function symbol(name) {
    const s = panel.querySelector('.ai-send .icon').cloneNode(true);
    const use = s.querySelector('use');
    use.setAttribute('href', `${use.getAttribute('href').split('#')[0]}#${name}`);
    return s;
  }
  function redraw(m) {
    const node = [...log.querySelectorAll('.ai-msg')].find((x) => x.dataset.id === m.id);
    if (node) node.replaceWith(message(m));
  }

  /**
   * An answer's text with its tiles and visuals where they belong in it. Visuals are PRO as in the apps: the others see
   * that there are some ("Unlock visual answers"), once.
   */
  function answer(d, m) {
    const tiles = m.tiles || (m.tile ? [m.tile] : []);
    if (!engine) {
      add(d, 'div', 'ai-text').innerHTML = rich(m.text);
      d.append(...tiles.map(tile));
      return;
    }
    let locked = false;
    for (const p of engine.pieces(m.text, tiles, m.cards)) {
      if (p.text) add(d, 'div', 'ai-text').innerHTML = engine.markdown(p.text);
      d.append(...p.tiles.map(tile));
      if (!p.cards.length) continue;
      if (getAccount().rank >= 1) visuals(d, p.cards);
      else if (!locked) {
        add(d, 'a', 'ai-locked', T('Unlock visual answers')).href = `${BASE}pro/`;
        locked = true;
      }
    }
  }
  /** One visual as wide as the answer, or several in a row that scrolls sideways. */
  function visuals(d, cards) {
    const row = cards.length > 1 ? add(d, 'div', 'ai-figures') : d;
    if (row !== d) row.tabIndex = 0; // the arrow keys scroll it
    for (const html of cards) {
      const fig = add(row, 'div', 'ai-figure');
      fig.innerHTML = html;
      fig.querySelectorAll('img[data-ai-fallback]').forEach((img) => img.addEventListener('error', () => { const p = document.createElement('p'); p.textContent = img.dataset.aiFallback; img.replaceWith(p); }));
    }
  }

  // ---------- Quiz cards (ChatQuizView.cs, item_chat_quiz.xml) ----------
  const asking = (z) => !!(z && z.summary == null && z.question != null && z.options.length);
  /** The verdict on the last pick, then the question with its answers, or the score once the run is over. */
  function quizCard(m) {
    const z = m.quiz;
    const S = (key, ...args) => (engine ? engine.text(key, null, ...args) : '');
    const out = [];
    if (z.verdict && z.verdictText) {
      const v = document.createElement('p');
      v.className = `ai-verdict ai-${z.verdict === 'RIGHT' ? 'right' : 'wrong'}`;
      v.innerHTML = rich(z.verdictText);
      out.push(v);
    }
    const over = z.summary != null;
    const done = over ? z.answered : z.index;
    const c = document.createElement('div');
    c.className = 'ai-quiz';
    out.push(c);
    const head = add(c, 'div', 'ai-quiz-head');
    add(head, 'span', 'ai-quiz-step', S('ai_quiz_card_progress', over ? done : done + 1, z.total));
    add(head, 'span', 'ai-quiz-xp', `⚡ ${num(z.xp)} XP`);
    const bar = add(c, 'progress', 'ai-quiz-bar');
    bar.max = z.total || 1;
    bar.value = done;
    if (over) {
      const share = z.correct / Math.max(z.answered, 1);
      const sum = add(c, 'div', 'ai-quiz-sum');
      const ring = add(sum, 'span', `ai-quiz-ring ai-${share >= 0.5 ? 'right' : 'wrong'}`, `${num(z.correct)}/${num(z.answered)}`);
      ring.style.setProperty('--share', `${share * 100}%`);
      const words = add(sum, 'div', 'ai-quiz-words');
      add(words, 'strong', '', S(z.answered > 0 && z.correct === z.answered ? 'ai_quiz_result_perfect' : share >= 0.6 ? 'ai_quiz_result_great' : 'ai_quiz_result_keep'));
      add(words, 'span', 'ai-quiz-xp', S('ai_quiz_card_xp_earned', z.xp));
      return out;
    }
    add(c, 'p', 'ai-quiz-question').innerHTML = rich(z.question);
    const list = add(c, 'div', 'ai-quiz-options');
    const picked = m.quizPick != null;
    for (const o of z.options) {
      const right = picked && o === z.answer, wrong = picked && !right && o.toLowerCase() === m.quizPick.trim().toLowerCase();
      const b = add(list, 'button', `ai-quiz-option${right ? ' ai-right' : wrong ? ' ai-wrong' : ''}`, right ? `✓  ${o}` : wrong ? `✗  ${o}` : o);
      b.type = 'button';
      b.disabled = picked;
      b.dataset.aiOption = o;
    }
    return out;
  }
  let shownAt = 0;
  function answerQuiz(b) {
    // A tap that lands as the card appears was meant for the one it replaced, in the same spot.
    const last = thread[thread.length - 1];
    if (busy || Date.now() - shownAt < 600 || !last || b.closest('.ai-msg').dataset.id !== last.id) return;
    ask(b.dataset.aiOption);
  }

  // ---------- Sharing (AnswerShareImage: the question, the answer and its visual as one image) ----------
  async function shareAnswer(button, id) {
    const i = thread.findIndex((x) => x.id === id);
    if (i < 0) return;
    const question = thread[i - 1] && thread[i - 1].role === 'user' ? thread[i - 1].text : '';
    button.disabled = true;
    try {
      // Only what is on screen: a visual that is locked is not in the image either.
      const node = button.closest('.ai-msg');
      const shown = [...node.querySelectorAll(':scope > .ai-text, :scope > .ai-figure, :scope > .ai-figures')];
      const parts = getAccount().rank >= 1 && thread[i].cards ? engine.pieces(thread[i].text, [], thread[i].cards) : [{ text: thread[i].text, cards: [] }];
      const rows = shown.filter((e) => !e.matches('.ai-text')).map((e) => (e.matches('.ai-figures') ? [...e.children] : [e]));
      const pieces = parts.map((p) => ({ text: p.text, figures: p.cards.length ? rows.shift() || [] : [] }));
      await (await import('./ai/share.js')).shareAnswer({ question, answer: thread[i].text, pieces, title: T('Ask Atomic'), labels: { share: T('Share'), copy: engine.text('ai_copy_image'), save: T('Save'), close: T('Close') }, host: panel });
    } catch (err) {
      console.error(err);
      thread[i].reportNote = engine.text('ai_share_failed');
      redraw(thread[i]);
      delete thread[i].reportNote;
    } finally {
      button.disabled = false;
    }
  }

  // ---------- Actions (ChatActionCodec: records U+001E, fields U+001F, arguments U+001D) ----------
  function encodeActions(actions) {
    const clean = (v) => String(v).replace(/[\u001D-\u001F]/g, '');
    return actions.map((a) => [clean(a.label), a.target, Object.entries(a.args || {}).map(([k, v]) => `${k}=${clean(v)}`).join('\u001D')].join('\u001F')).join('\u001E') || null;
  }
  /** Both apps' target names are read: ElementInfo, and ELEMENT_INFO from Android versions that wrote it so. */
  const pascal = (s) => (/^[A-Z][A-Z_]*$/.test(s) ? s.toLowerCase().replace(/(^|_)([a-z])/g, (x, y, c) => c.toUpperCase()) : s);
  function actionsOf(m) {
    if (Array.isArray(m.actions)) return m.actions; // chats saved before: { label, href }
    return String(m.actions || '').split('\u001E').map((r) => r.split('\u001F')).filter((p) => p.length >= 2 && p[0].trim())
      .map(([label, target, args = '']) => ({ label, target: pascal(target), args: Object.fromEntries(args.split('\u001D').filter((x) => x.indexOf('=') > 0).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)])) }));
  }
  function reportOf(m) {
    const a = m.role === 'bot' && actionsOf(m).find((x) => x.target === 'ReportQuestion');
    return a && a.args.q ? { q: a.args.q, lang: a.args.lang || LANG, reason: a.args.reason || 'unknown' } : m.report || null;
  }
  // DeepLinkTarget → the page it is on here.
  const PAGES = {
    Nuclide: 'tables/nuclide-table/', Emission: 'tables/emission-spectrums/', Constants: 'tables/constants/', Dictionary: 'dictionary/',
    Equations: 'tables/equations/', Poisson: 'tables/poissons-ratio/', Geology: 'tables/geology/', Solubility: 'tables/solubility/',
    Ion: 'tables/ionization-energies/', Electrode: 'tables/electrochemical-series/', Ph: 'tables/ph-indicators/', MolarMassCalc: 'calculator/',
    UnitConverter: 'unit-converter/', IdealGas: 'ideal-gas/', ReactionBalancer: 'equation-balancer/', LearningGames: 'flashcards/',
    Flashcards: 'flashcards/', ProPage: 'pro/',
  };
  function hrefFor({ target, args = {} }) {
    if (target === 'Guide') return args.id ? `${BASE}learn/#read/${encodeURIComponent(args.id)}` : null;
    if ((target === 'ElementInfo' || target === 'Ion') && args.key) return `${BASE}elements/${encodeURIComponent(args.key)}/`;
    if (target === 'ElementInfo') return `${BASE}tables/alloys/`;
    return PAGES[target] ? BASE + PAGES[target] : null;
  }

  /** **bold** and line breaks; everything else is text. */
  function rich(s) {
    const esc = formulasIn(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    return esc.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
  }

  /** The element an overview is about, as its tile in the periodic table (ChatElementTileView.cs). */
  const CATEGORY = { AlkaliMetal: 'alkali', AlkalineEarthMetal: 'alkaline-earth', TransitionMetal: 'transition', PostTransitionMetal: 'post-transition', Metalloid: 'metalloid', ReactiveNonmetal: 'nonmetal', OtherNonmetal: 'nonmetal', Halogen: 'halogen', NobleGas: 'noble-gas', Lanthanoid: 'lanthanide', Actinide: 'actinide' };
  function tile(t) {
    const a = document.createElement('a');
    a.className = `ai-card cat-${CATEGORY[t.series] || 'unknown'}`;
    a.href = `${BASE}elements/${encodeURIComponent(t.key)}/`;
    const box = add(a, 'span', 'ai-tile');
    add(box, 'span', 'ai-tile-n', t.atomicNumber);
    add(box, 'span', 'ai-tile-s', t.symbol);
    const info = add(a, 'span', 'ai-card-info');
    add(info, 'strong', '', t.name);
    add(info, 'span', 'ai-card-facts', [t.seriesLabel, ...t.facts].filter(Boolean).join(' · '));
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

  // ---------- The engine ----------
  const load = async () => {
    engine ||= await import('./ai/service.js');
    await engine.ready();
  };

  // Stays open from page to page in this tab, as the docked panel does in the Windows app.
  try { if (sessionStorage.getItem(OPEN)) open(false); } catch {}
}
