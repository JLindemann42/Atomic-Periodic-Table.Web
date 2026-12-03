// Accounts, memberships and sync, against the Firebase project the Android and Windows apps already use.
//
// Reads users/{uid} (the co-owned progress document) and entitlements/{uid} (server-owned leases), works out the
// membership with sync.js, and keeps element notes in sync. The website writes only `notes` and `lastUpdated`
// to users/{uid}, with merge, so everything the apps own is left alone; it never writes entitlements.
//
// Firebase is only downloaded when needed: for visitors who have signed in before, on the account and PRO pages,
// and when someone presses "Sign in". Notes work without it, saved on this device.

import { membership, summarize, mergeNotes, parseNotes, formatNotes, sanitizeNote, FIELDS } from './sync.js';

const cfgEl = document.getElementById('atomic-config');
const cfg = cfgEl ? JSON.parse(cfgEl.textContent) : {};
const tiers = cfg.tiers || [];
const tierInfo = (id) => tiers.find((t) => t.id === id) || tiers[0] || { id: 'free', rank: 0, name: 'Free', badge: 'NON-PRO' };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

const store = {
  get(k) {
    try { return JSON.parse(localStorage.getItem(k)); } catch { return null; }
  },
  set(k, v) {
    try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {}
  },
};
const ACCOUNT_KEY = 'atomic.account'; // { name, photo, tier }: instant nav before Firebase answers
const NOTES_KEY = 'atomic.notes'; // the notes blob, same format as users/{uid}.notes

const accountEl = $('[data-account]');
const onProPage = Boolean($('[data-plan]'));
const proRows = $$('[data-pro]');
const notesEl = $('[data-notes]');
const elementCode = $('[data-element-code]')?.dataset.elementCode || '';

let fb = null; // loaded Firebase modules and instances
let current = null; // { user, userDoc, entDoc, m }

// ---------- Firebase ----------

async function loadFirebase() {
  if (fb) return fb;
  if (!cfg.firebase) throw new Error('not-configured');
  const [app, auth, fs] = await Promise.all([
    import(`${cfg.sdk}/firebase-app.js`),
    import(`${cfg.sdk}/firebase-auth.js`),
    import(`${cfg.sdk}/firebase-firestore.js`),
  ]);
  const fbApp = app.initializeApp(cfg.firebase);
  fb = { auth: auth.getAuth(fbApp), db: fs.getFirestore(fbApp), authMod: auth, fs };
  return fb;
}

async function readDoc(col, uid) {
  try {
    const snap = await fb.fs.getDoc(fb.fs.doc(fb.db, col, uid));
    return snap.exists() ? snap.data() : null;
  } catch (e) {
    // entitlements/{uid} is unreadable until the backend's rules are deployed; that just means "no lease".
    if (col !== 'entitlements') console.warn(`Could not read ${col}`, e);
    return undefined;
  }
}

async function refresh(user) {
  const [userDoc, entDoc] = await Promise.all([readDoc('users', user.uid), readDoc('entitlements', user.uid)]);
  const m = membership(userDoc || null, entDoc || null, { honorAppPurchases: cfg.honorAppPurchases !== false });
  current = { user, userDoc, entDoc, m };
  store.set(ACCOUNT_KEY, { name: user.displayName || user.email || 'Account', photo: user.photoURL || null, tier: m.tier });
  return current;
}

async function start() {
  try {
    await loadFirebase();
  } catch (e) {
    if (e.message !== 'not-configured') console.warn('Firebase failed to load', e);
    render('unconfigured');
    return;
  }
  fb.authMod.onAuthStateChanged(fb.auth, async (user) => {
    if (!user) {
      current = null;
      store.set(ACCOUNT_KEY, null);
      render('signed-out');
      return;
    }
    await refresh(user);
    render('signed-in');
    if (canSync() && (notesEl || accountEl)) {
      const ok = await syncNotes();
      if (ok && accountEl && current) renderSync(current); // counts include what was just merged
    }
  });
}

async function signIn() {
  const err = $('[data-auth-error]');
  if (err) err.hidden = true;
  try {
    await loadFirebase();
    const provider = new fb.authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await fb.authMod.signInWithPopup(fb.auth, provider);
    } catch (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
        await fb.authMod.signInWithRedirect(fb.auth, provider);
      } else throw e;
    }
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    console.warn('Sign-in failed', e);
    if (err) {
      err.textContent =
        e.message === 'not-configured'
          ? 'Signing in is not available yet.'
          : e.code === 'auth/unauthorized-domain'
            ? 'Signing in is not enabled for this address yet.'
            : "Couldn't sign in. Please try again.";
      err.hidden = false;
    }
  }
}

async function signOut() {
  if (!fb) return;
  await fb.authMod.signOut(fb.auth);
  store.set(ACCOUNT_KEY, null);
}

// ---------- Notes ----------
// Saved on this device for everyone; synced with users/{uid}.notes for PRO, PRO+ and Ultimate, as in the apps.

const canSync = () => Boolean(current && tierInfo(current.m.tier).rank >= 1);
const localNotes = () => store.get(NOTES_KEY) || '';

function setNoteStatus(text) {
  const el = $('[data-note-status]');
  if (el) el.textContent = text;
}

function noteStatusIdle() {
  if (!notesEl) return;
  if (canSync()) setNoteStatus('Synced with your account.');
  else if (current) setNoteStatus('Saved on this device. Syncing notes needs PRO.');
  else setNoteStatus('Saved on this device. Sign in with PRO to sync notes with your apps.');
}

function showNote() {
  const input = $('[data-note-input]');
  if (!input || !elementCode || document.activeElement === input) return;
  input.value = parseNotes(localNotes())[elementCode] ?? '';
}

let syncing = null;
/** Merge the local blob with the cloud's and write the result back if it changed. Never writes anything else. */
async function syncNotes() {
  if (!canSync() || !fb) return false;
  if (syncing) return syncing;
  syncing = (async () => {
    setNoteStatus('Syncing…');
    try {
      const uid = current.user.uid;
      const fresh = await readDoc('users', uid);
      if (fresh === undefined) throw new Error('read failed');
      const cloud = (fresh && fresh[FIELDS.notes]) || '';
      const merged = mergeNotes(localNotes(), cloud);
      store.set(NOTES_KEY, merged);
      if (merged !== cloud) {
        await fb.fs.setDoc(
          fb.fs.doc(fb.db, 'users', uid),
          { [FIELDS.notes]: merged, [FIELDS.lastUpdated]: fb.fs.serverTimestamp() },
          { merge: true },
        );
      }
      current.userDoc = { ...(fresh || {}), [FIELDS.notes]: merged };
      showNote();
      noteStatusIdle();
      return true;
    } catch (e) {
      console.warn('Notes sync failed', e);
      setNoteStatus("Couldn't sync. Your notes are saved on this device.");
      return false;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

if (notesEl && elementCode) {
  const input = $('[data-note-input]');
  showNote();
  noteStatusIdle();
  let saveTimer = null;
  let syncTimer = null;
  input.addEventListener('input', () => {
    clearTimeout(saveTimer);
    setNoteStatus('Saving…');
    saveTimer = setTimeout(() => {
      const map = parseNotes(localNotes());
      const text = sanitizeNote(elementCode, input.value);
      if (text.trim()) map[elementCode] = text;
      else delete map[elementCode];
      store.set(NOTES_KEY, formatNotes(map));
      noteStatusIdle();
      // Same 2 s debounce as the Android app's NotesSyncManager.
      clearTimeout(syncTimer);
      if (canSync()) syncTimer = setTimeout(syncNotes, 2000);
    }, 400);
  });
  input.addEventListener('blur', showNote);
}

// ---------- Rendering ----------

function render(state) {
  const signed = state === 'signed-in' ? current : null;
  const t = tierInfo(signed ? signed.m.tier : 'free');
  renderNav(signed ? { name: signed.user.displayName || signed.user.email, photo: signed.user.photoURL } : null);
  if (accountEl) renderAccount(state, signed, t);
  if (onProPage) renderProPage(signed, t);
  if (proRows.length) renderProRows(t);
  if (notesEl) noteStatusIdle();
}

function avatarNode(photo, cls) {
  if (!photo) return null;
  const img = document.createElement('img');
  img.src = photo;
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.className = cls;
  return img;
}

function renderNav(info) {
  const link = $('[data-account-nav]');
  if (!link) return;
  const label = $('.nav-label', link);
  if (!link.dataset.defaultIcon) link.dataset.defaultIcon = link.querySelector('svg, img')?.outerHTML || '';
  const iconEl = link.querySelector('svg, img');
  if (info) {
    label.textContent = info.name || 'Account';
    link.title = info.name || 'Account';
    const img = avatarNode(info.photo, 'icon nav-avatar');
    if (img && iconEl) iconEl.replaceWith(img);
  } else {
    label.textContent = 'Sign in';
    link.title = 'Sign in';
    if (iconEl && iconEl.tagName === 'IMG' && link.dataset.defaultIcon) iconEl.outerHTML = link.dataset.defaultIcon;
  }
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

function renderAccount(state, signed, t) {
  accountEl.dataset.state = state;
  if (!signed) return;
  const { user, m } = signed;
  $('[data-user-name]', accountEl).textContent = user.displayName || 'Signed in';
  $('[data-user-email]', accountEl).textContent = user.email || '';
  $('[data-user-uid]', accountEl).textContent = user.uid;
  const img = avatarNode(user.photoURL, '');
  if (img) $('[data-avatar]', accountEl).replaceChildren(img);
  const badge = $('[data-tier-badge]', accountEl);
  badge.textContent = t.badge;
  badge.className = `tier-badge tier-${t.id}`;
  $('[data-tier-name]', accountEl).textContent = t.name;
  $('[data-tier-text]', accountEl).textContent =
    t.rank === 0
      ? "You're on the free version."
      : `Thank you for supporting Atomic! Your ${t.name} features are unlocked on this site.`;

  // Where the membership comes from, as the apps label it ("Android PRO+", "Windows PRO", "PRO+ Ultimate").
  const list = $('[data-memberships]', accountEl);
  list.replaceChildren();
  for (const b of m.badges) {
    const li = el('li');
    li.append(el('span', 'tier-badge tier-' + (b.includes('Ultimate') ? 'pro_plus_ultimate' : b.endsWith('PRO+') ? 'pro_plus' : 'pro'), b));
    if (b.includes('Ultimate') && m.sources.ultimateExpires && m.sources.ultimateVerified) {
      li.append(el('span', 'muted small', ` verified until ${new Date(m.sources.ultimateExpires).toLocaleDateString()}`));
    }
    list.append(li);
  }
  if (!m.badges.length) list.append(el('li', 'muted small', 'No purchases found in the Android or Windows app for this account.'));

  const up = $('[data-upgrade-link]', accountEl);
  up.hidden = t.id === tiers[tiers.length - 1]?.id;
  up.textContent = t.rank === 0 ? 'See PRO plans' : 'See other plans';

  renderSync(signed);
}

function stat(label, val) {
  const div = el('div', 'stat');
  div.append(el('span', 'stat-n', val), el('span', null, label));
  return div;
}

function renderSync(signed) {
  const progressBox = $('[data-progress]', accountEl);
  const s = summarize(signed.userDoc || null);
  progressBox.replaceChildren();
  if (signed.userDoc === undefined) {
    progressBox.append(el('p', 'muted', "Your synced progress couldn't be loaded."));
  } else if (!signed.userDoc) {
    progressBox.append(el('p', 'muted', 'No synced progress yet. Progress syncs from the Android and Windows apps for PRO users.'));
  } else {
    const grid = el('div', 'stats');
    const p = s.progress;
    grid.append(
      stat('Level', p.level), stat('XP', p.xp), stat('Day streak', p.streak),
      stat('Elements opened', p.elementsOpened), stat('Calculations', p.calculations),
      stat('Searches', p.searches), stat('Achievements', p.achievements),
    );
    progressBox.append(grid);
    if (s.lastUpdated) progressBox.append(el('p', 'muted small', `Last synced ${new Date(s.lastUpdated).toLocaleString()}`));
  }

  const eligible = tierInfo(signed.m.tier).rank >= 1;
  $('[data-sync-eligibility]', accountEl).textContent = eligible
    ? 'Your account syncs between the Android app, the Windows app and this website.'
    : 'Sync is part of PRO. Notes you write here are saved on this device until then.';
  const rows = [
    ['Element notes', `${s.notes} ${s.notes === 1 ? 'note' : 'notes'}`, 'Synced here'],
    ['Study coach', `${s.study.cards} cards, ${s.study.due} due`, 'In the apps'],
    ...s.favorites.map((f) => [f.label, String(f.count), 'In the apps']),
    ['Chat history', `${s.chats} ${s.chats === 1 ? 'chat' : 'chats'}`, 'In the apps'],
  ];
  const dl = $('[data-sync-list]', accountEl);
  dl.replaceChildren();
  for (const [k, v, where] of rows) {
    const row = el('div');
    const dd = el('dd');
    dd.append(el('span', null, v), el('span', 'soon', where));
    row.append(el('dt', null, k), dd);
    dl.append(row);
  }
  const btn = $('[data-action="sync-now"]', accountEl);
  btn.disabled = !eligible;
}

function renderProPage(signed, t) {
  const hint = $('[data-account-hint]');
  if (hint) hint.hidden = Boolean(signed);
  const rank = signed ? t.rank : -1;
  $$('[data-plan]').forEach((box) => {
    const r = Number(box.dataset.rank);
    const btn = $('[data-plan-button]', box);
    box.classList.toggle('plan-current', Boolean(signed) && r === rank);
    box.classList.toggle('plan-owned', Boolean(signed) && r < rank);
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    if (signed && r === rank) btn.textContent = 'Current plan';
    else if (signed && r < rank) btn.textContent = 'Included in your plan';
    else btn.textContent = btn.dataset.label;
    // Open checkouts carry the account, so the payment can be matched to it.
    if (btn.dataset.checkout !== undefined && btn.href) {
      const url = new URL(btn.href);
      if (signed) {
        url.searchParams.set('client_reference_id', signed.user.uid);
        if (signed.user.email) url.searchParams.set('prefilled_email', signed.user.email);
      } else {
        url.searchParams.delete('client_reference_id');
        url.searchParams.delete('prefilled_email');
      }
      btn.href = url.toString();
    }
  });
}

let proLoaded = false;
async function renderProRows(t) {
  if (t.rank < 1) {
    proRows.forEach((row) => {
      const dd = row.querySelector('dd');
      if (dd.dataset.locked) dd.innerHTML = dd.dataset.locked;
      row.classList.remove('unlocked');
    });
    $$('[data-pro-badge]').forEach((b) => b.classList.remove('unlocked'));
    proLoaded = false;
    return;
  }
  if (proLoaded) return;
  const src = $('[data-pro-src]')?.dataset.proSrc;
  if (!src) return;
  try {
    const data = await (await fetch(src)).json();
    proRows.forEach((row) => {
      const v = data.values?.[row.dataset.pro];
      if (v === undefined) return;
      const dd = row.querySelector('dd');
      if (!dd.dataset.locked) dd.dataset.locked = dd.innerHTML;
      dd.innerHTML = v; // pre-formatted by the build from our own data
      row.classList.add('unlocked');
    });
    $$('[data-pro-badge]').forEach((b) => b.classList.add('unlocked'));
    proLoaded = true;
  } catch (e) {
    console.warn('Could not load PRO data', e);
  }
}

// ---------- Events ----------

document.addEventListener('click', async (ev) => {
  const checkout = ev.target.closest('[data-checkout]');
  if (checkout && !current) {
    // A purchase must belong to an account.
    ev.preventDefault();
    location.href = `${cfg.base || '/'}account/`;
    return;
  }
  const t = ev.target.closest('[data-action]');
  if (!t) return;
  const action = t.dataset.action;
  if (action === 'sign-in') signIn();
  else if (action === 'sign-out') signOut();
  else if (action === 'sync-now' && current) {
    const status = $('[data-sync-status]');
    t.disabled = true;
    if (status) status.textContent = 'Syncing…';
    const ok = await syncNotes();
    await refresh(current.user);
    render('signed-in');
    if (status) status.textContent = ok ? `Synced ${new Date().toLocaleTimeString()}` : "Couldn't sync. Try again.";
  } else if (action === 'copy-uid' && current) {
    navigator.clipboard?.writeText(current.user.uid).then(() => {
      const span = t.querySelector('span');
      if (span) {
        span.textContent = 'Copied';
        setTimeout(() => (span.textContent = 'Copy'), 1500);
      }
    });
  }
});

// ---------- Start ----------

const cached = store.get(ACCOUNT_KEY);
if (cached) renderNav({ name: cached.name, photo: cached.photo }); // instant; confirmed by Firebase below

if (!cfg.firebase) {
  if (accountEl) accountEl.dataset.state = 'unconfigured';
} else if (cached || accountEl || onProPage) {
  start();
}
