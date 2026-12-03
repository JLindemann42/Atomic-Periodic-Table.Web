// Accounts, memberships and sync, against the Firebase project the Android and Windows apps already use.
//
// Reads users/{uid} (the co-owned progress document) and entitlements/{uid} (server-owned leases) and works out
// the membership with sync.js: each platform's PRO counts on that platform only, Web PRO / PRO+ are the website's
// own purchases, and PRO+ Ultimate activates PRO+ everywhere. The website writes only its own fields to
// users/{uid}, with merge: `notes`, `lastUpdated`, and `entitlements.web` copied from its server lease so the
// apps can show it. It never writes another platform's tier or `entitlements.ultimate`.
//
// Firebase is only downloaded when needed: for visitors who have signed in before, on the account and PRO pages,
// and when someone presses "Sign in". Notes work without it, saved on this device.

import {
  membership, licenceLabel, achievementsWithProgress, summarize,
  mergeNotes, parseNotes, formatNotes, sanitizeNote, FIELDS,
} from './sync.js';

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
  const m = membership(userDoc || null, entDoc || null);
  current = { user, userDoc, entDoc, m };
  store.set(ACCOUNT_KEY, { name: user.displayName || user.email || 'Account', photo: user.photoURL || null, plan: m.plan });
  await publishWebTier();
  return current;
}

/**
 * Keep users/{uid}.entitlements.web equal to the website's verified tier, the way each app writes its own key,
 * so the apps' account pages can show a Web licence. Only when a web lease exists: a user who never bought on
 * the website gets no key, which reads as "not synced yet" rather than "free".
 */
async function publishWebTier() {
  const { user, userDoc, entDoc, m } = current;
  if (!entDoc || !entDoc.web || !userDoc) return;
  const stored = userDoc[FIELDS.entitlements]?.web;
  if (stored === m.platforms.web) return;
  try {
    // A nested field path, as the Windows app's update mask does: only entitlements.web changes, so the other
    // platforms' keys in the same map can't be touched.
    await fb.fs.updateDoc(fb.fs.doc(fb.db, 'users', user.uid), `${FIELDS.entitlements}.web`, m.platforms.web);
    userDoc[FIELDS.entitlements] = { ...(userDoc[FIELDS.entitlements] || {}), web: m.platforms.web };
  } catch (e) {
    console.warn('Could not publish the web tier', e);
  }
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
      setSyncStatus('Syncing progress…');
      const ok = await syncNotes();
      if (accountEl && current) {
        await refresh(user);
        render('signed-in');
        setSyncStatus(ok ? 'Progress synced' : 'Sync failed');
      }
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

const canSync = () => Boolean(current && tierInfo(current.m.plan).rank >= 1);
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
  const t = tierInfo(signed ? signed.m.plan : 'free');
  renderNav(signed ? { name: signed.user.displayName || signed.user.email, photo: signed.user.photoURL } : null);
  if (accountEl) renderAccount(state, signed);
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

const rel = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en', { numeric: 'auto' });
function relativeTime(ms) {
  let v = (ms - Date.now()) / 1000;
  const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [30, 'day'], [12, 'month'], [Infinity, 'year']];
  for (const [n, unit] of steps) {
    if (Math.abs(v) < n) return rel.format(Math.round(v), unit);
    v /= n;
  }
  return '';
}

function setSyncStatus(text) {
  const p = accountEl && $('[data-sync-status]', accountEl);
  if (!p) return;
  p.textContent = text || '';
  p.hidden = !text;
}

/** The user page, as Android's UserActivity fills it. */
function renderAccount(state, signed) {
  accountEl.dataset.state = state;
  const user = signed ? signed.user : null;
  const m = signed ? signed.m : null;

  $('[data-user-name]', accountEl).textContent = user ? user.displayName || user.email || 'User Page' : 'User Page';
  $('[data-user-email]', accountEl).textContent = user && user.displayName ? user.email || '' : '';
  const av = $('[data-avatar]', accountEl);
  if (!av.dataset.defaultIcon) av.dataset.defaultIcon = av.innerHTML;
  const img = avatarNode(user ? user.photoURL : null, '');
  if (img) av.replaceChildren(img);
  else av.innerHTML = av.dataset.defaultIcon;

  // Licenses: one row per platform. An Ultimate owner sees "PRO+ Ultimate" on every row: that is what they
  // bought, and the PRO+ it grants on each platform is a consequence rather than a second purchase.
  for (const row of $$('[data-licence]', accountEl)) {
    const platform = row.dataset.licence;
    const value = $('[data-licence-value]', row);
    if (!m) {
      value.textContent = state === 'loading' ? '…' : 'Not signed in';
      row.removeAttribute('data-tier');
      continue;
    }
    value.textContent = licenceLabel(m, platform);
    row.dataset.tier = m.ultimate ? 'pro+' : m.platforms[platform] || 'free';
  }
  $('[data-licence-ultimate]', accountEl).hidden = !(m && m.ultimate);
  $('[data-ultimate-offer]', accountEl).hidden = Boolean(m && m.ultimate);
  const ownsPlus = Boolean(m) && Object.values(m.platforms).includes('pro+');
  $('[data-ultimate-btn]', accountEl).textContent = ownsPlus ? 'Upgrade to Ultimate' : 'Get PRO+ Ultimate';

  // Usage Statistics
  const s = summarize(signed ? signed.userDoc || null : null);
  for (const k of ['elementsOpened', 'calculations', 'searches']) {
    $('[data-stat="' + k + '"]', accountEl).textContent = s.progress[k];
  }

  // Achievements, most complete first
  const list = $('[data-achievements]', accountEl);
  list.replaceChildren();
  for (const ach of achievementsWithProgress(signed ? signed.userDoc || null : null)) {
    const li = el('li', ach.progress >= ach.max ? 'done' : '');
    const head = el('div', 'achievement-head');
    head.append(el('span', 'achievement-title', ach.title), el('span', 'achievement-count', ach.progress + ' / ' + ach.max));
    li.append(head);
    if (ach.description) li.append(el('p', 'achievement-desc', ach.description));
    const bar = el('div', 'achievement-bar');
    const fill = el('span');
    fill.style.width = Math.round((ach.progress / ach.max) * 100) + '%';
    bar.append(fill);
    li.append(bar);
    list.append(li);
  }

  // Account
  $('[data-user-uid]', accountEl).textContent = user ? user.uid : 'Not signed in';
  $('[data-last-synced]', accountEl).textContent = s.lastUpdated ? relativeTime(s.lastUpdated) : 'Never';
  if (!signed) setSyncStatus(null);
  else if (!canSync()) setSyncStatus('Get PRO or PRO+ to enable cloud sync');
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
  else if (action === 'share') {
    const url = t.dataset.shareUrl || location.origin;
    const text = "'Atomic' - The open-source Periodic Table!";
    if (navigator.share) navigator.share({ title: 'Atomic - Periodic Table', text, url }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text + ' ' + url).then(() => (t.textContent = 'Link copied'));
  } else if (action === 'copy-uid' && current) {
    navigator.clipboard?.writeText(current.user.uid).then(() => {
      const v = t.querySelector('[data-user-uid]');
      if (v) {
        v.textContent = 'Copied';
        setTimeout(() => (v.textContent = current ? current.user.uid : 'Not signed in'), 1500);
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
