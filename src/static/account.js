// Accounts, memberships and sync, against the Firebase project the Android and Windows apps already use.
//
// Reads users/{uid} (the co-owned progress document) and entitlements/{uid} (server-owned leases) and works out
// the membership with sync.js: each platform's PRO counts on that platform only, Web PRO / PRO+ are the website's
// own purchases, and PRO+ Ultimate activates PRO+ everywhere. The website writes only its own fields to
// users/{uid}, with merge: `notes`, `favoriteBar`, the tools' saved results (`favorites.<kind>`), flashcard
// XP (`xp`, `level`), `lastUpdated`, and `entitlements.web` copied from its server lease so the
// apps can show it. It never writes another platform's tier or `entitlements.ultimate`.
//
// Firebase is only downloaded when needed: for visitors who have signed in before, on the account and PRO pages,
// and when someone presses "Sign in". Notes work without it, saved on this device.

import {
  membership, licenceLabel, achievementsWithProgress, summarize,
  mergeNotes, parseNotes, formatNotes, sanitizeNote, FIELDS, levelForXp, tierName,
  normalizeFavoriteBar, mergeFavoriteBar,
  FAVORITE_KINDS, readFavorites, writeFavorites, mergeFavorites, favoritesDiffer, mergeXp, mergeGames, mergeExams, examsDiffer, mergeActivity, mergeStreak, currentStreak,
} from './sync.js';
import { T, BASE, translateNode } from './i18n.js';
import { loadStudy, saveStudy, mergeStudy, studyDiffers } from './study.js';
import { loadLearn, saveLearn, mergeLearn, learnDiffers } from './learn-progress.js';
import { publishAccount, loadFavorites, saveAllFavorites, loadProgress, loadActivity, recordActivity, replaceActivity, loadChats, saveChats, mergeChats, chatsDiffer, loadPlayed, replacePlayed, mergePlayed, playedDiffers, loadExams, replaceExams } from './state.js';

const cfgEl = document.getElementById('atomic-config');
const cfg = cfgEl ? JSON.parse(cfgEl.textContent) : {};
const tiers = cfg.tiers || [];
const tierInfo = (id) => tiers.find((t) => t.id === id) || tiers[0] || { id: 'free', rank: 0, name: T('Free'), badge: 'NON-PRO' };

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
const PROGRESS_KEY = 'atomic.progress'; // flashcard progress, see state.js (written directly: no local event)
const NOTES_KEY = 'atomic.notes'; // the notes blob, same format as users/{uid}.notes

const accountEl = $('[data-account]');
const onProPage = Boolean($('[data-plan]'));
const proRows = $$('[data-pro]');
const notesEl = $('[data-notes]');
const proTable = $('[data-pro-table]');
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

let lastRefresh = 0;
async function refresh(user) {
  lastRefresh = Date.now();
  const [userDoc, entDoc] = await Promise.all([readDoc('users', user.uid), readDoc('entitlements', user.uid)]);
  const m = membership(userDoc || null, entDoc || null);
  current = { user, userDoc, entDoc, m };
  store.set(ACCOUNT_KEY, { name: user.displayName || user.email || T('Account'), photo: user.photoURL || null, plan: m.plan });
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

// ---------- Purchases (Stripe Payment Links) ----------
//
// Each plan's Payment Link sends the buyer back to /account/?purchased=<key>&session_id={CHECKOUT_SESSION_ID}.
// The website then registers the purchase in users/{uid}.entitlements the way each app registers its own store's:
// entitlements.web = "pro" | "pro+" (never lowered), and entitlements.ultimate = true for PRO+ Ultimate, plus a
// record in users/{uid}.webPurchases (product, Stripe session, time) for support. The keys are src/tiers.mjs'
// purchaseKey values.
const PURCHASES = {
  pro: { web: 'pro' },
  pro_plus: { web: 'pro+' },
  pro_plus_upgrade: { web: 'pro+' },
  ultimate: { ultimate: true },
  ultimate_upgrade: { ultimate: true },
};
const PENDING_KEY = 'atomic.pendingPurchase';
const DONE_KEY = 'atomic.registeredPurchases';
const WIRE_RANK = { free: 0, pro: 1, 'pro+': 2 };

// Read the return from Stripe at once (before Firebase answers) and tidy the address bar.
{
  const q = new URLSearchParams(location.search);
  const key = q.get('purchased');
  const session = q.get('session_id') || '';
  if (key && PURCHASES[key]) {
    const done = store.get(DONE_KEY) || [];
    if (!session || !done.includes(session)) store.set(PENDING_KEY, { key, session, at: Date.now() });
    q.delete('purchased');
    q.delete('session_id');
    history.replaceState(history.state, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
  }
}

/**
 * Register a purchase that came back from Stripe in the signed-in account, and read the account back to make sure
 * Firebase stored it. Returns "ok", "failed" (kept on the device and tried again at the next visit) or null (nothing
 * to register).
 */
async function recordPurchase() {
  const pending = store.get(PENDING_KEY);
  if (!pending || !current || !fb) return null;
  const grant = PURCHASES[pending.key];
  if (!grant) {
    store.set(PENDING_KEY, null);
    return null;
  }
  const { user, userDoc } = current;
  const ent = (userDoc && userDoc[FIELDS.entitlements]) || {};
  const entWrite = {};
  if (grant.web && (WIRE_RANK[ent.web] ?? 0) < WIRE_RANK[grant.web]) entWrite.web = grant.web;
  if (grant.ultimate) entWrite.ultimate = true;
  try {
    // merge: only these keys change; the apps' own keys in the same map stay as they are.
    await fb.fs.setDoc(
      fb.fs.doc(fb.db, 'users', user.uid),
      {
        ...(Object.keys(entWrite).length ? { [FIELDS.entitlements]: entWrite } : {}),
        webPurchases: fb.fs.arrayUnion({ product: pending.key, session: pending.session || null, at: pending.at || Date.now() }),
        [FIELDS.lastUpdated]: fb.fs.serverTimestamp(),
      },
      { merge: true },
    );
    // Read it back from the server: only a stored entitlement counts as registered.
    const snap = await fb.fs.getDocFromServer(fb.fs.doc(fb.db, 'users', user.uid));
    const stored = (snap.exists() && snap.data()[FIELDS.entitlements]) || {};
    const ok = (!grant.web || (WIRE_RANK[stored.web] ?? 0) >= WIRE_RANK[grant.web]) && (!grant.ultimate || stored.ultimate === true);
    if (!ok) throw new Error('the entitlement was not stored');
  } catch (e) {
    console.warn('Could not register the purchase', e);
    return 'failed'; // kept as pending: the next visit tries again
  }
  store.set(PENDING_KEY, null);
  if (pending.session) store.set(DONE_KEY, [...(store.get(DONE_KEY) || []), pending.session].slice(-20));
  lastPurchase = pending;
  return 'ok';
}

/**
 * /account/?testmail (for the site owner): once signed in, ask the mailer for a test mail to this account's address
 * and show its answer on the page: whether mail() accepted it, and what a purchase mail would find in the account
 * (entitlements, webPurchases). Not translated: a diagnostic, not part of the site.
 */
async function testMail() {
  if (!new URLSearchParams(location.search).has('testmail') || !current) return;
  const q = new URLSearchParams(location.search);
  q.delete('testmail');
  history.replaceState(history.state, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
  const host = $('.content-inner');
  const note = document.createElement('pre');
  note.className = 'notice test-mail';
  note.textContent = 'Sending a test mail…';
  host?.querySelector('.page-header')?.after(note);
  try {
    const res = await fetch(`${BASE}api/purchase-mail.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: await current.user.getIdToken(), test: true, lang: document.documentElement.lang || 'en' }),
    });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {}
    const head = data?.sent
      ? `Test mail handed to the mail server for ${data.to}. If it does not arrive within a few minutes, check the spam folder; if it is not there either, the host is not delivering mail from ${data.from}.`
      : `No mail sent (HTTP ${res.status}).`;
    note.textContent = `${head}\n\n${data ? JSON.stringify(data, null, 2) : text.slice(0, 2000)}`;
    if (!data?.sent) note.classList.add('notice-error');
  } catch (e) {
    note.textContent = `The mailer could not be reached: ${e}`;
    note.classList.add('notice-error');
  }
}

let lastPurchase = null;
/**
 * Ask the site's mailer (api/purchase-mail.php on the web hosting) to send the purchase confirmation to the account's
 * email. It checks the sign-in token and that the purchase is registered, and sends once per purchase; a failure here
 * changes nothing about the purchase, so it is only logged.
 */
async function sendPurchaseMail() {
  const p = lastPurchase;
  lastPurchase = null;
  if (!p || !current) return;
  try {
    const idToken = await current.user.getIdToken();
    const res = await fetch(`${BASE}api/purchase-mail.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, product: p.key, session: p.session || '', lang: document.documentElement.lang || 'en' }),
    });
    if (!res.ok) console.warn('Purchase mail not sent', res.status, await res.text().catch(() => ''));
  } catch (e) {
    console.warn('Purchase mail not sent', e);
  }
}

/**
 * At the top of the page: "Thank you for your purchase! Web PRO+ is now active.", or, when Firebase did not store
 * it, that it will be tried again (the payment is safe in Stripe either way).
 */
function showPurchaseResult(result) {
  const host = $('.content-inner');
  if (!host || !current) return;
  host.querySelector('.purchase-result')?.remove();
  const note = document.createElement('p');
  note.className = 'notice purchase-result' + (result === 'ok' ? '' : ' notice-error');
  note.setAttribute('role', result === 'ok' ? 'status' : 'alert');
  note.textContent =
    result === 'ok'
      ? T('Thank you for your purchase! {plan} is now active.', { plan: tierInfo(current.m.plan).name })
      : T("Your payment went through, but it couldn't be saved to your account yet. It will be tried again the next time you open the website. If it doesn't show up, contact us with your account ID.");
  host.querySelector('.page-header')?.after(note);
}

let started = false;
async function start() {
  if (started) return;
  started = true;
  try {
    await loadFirebase();
  } catch (e) {
    if (e.message === 'not-configured') {
      render('unconfigured');
      return;
    }
    // Blocked or offline: keep the Sign in button (a click tries again) and say why it may not work.
    console.warn('Firebase failed to load', e);
    started = false;
    fb = null;
    render('signed-out');
    const err = $('[data-auth-error]');
    if (err) {
      err.textContent = T("Couldn't reach the sign-in service. Check your connection or ad blocker, then try again.");
      err.hidden = false;
    }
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
    // Back from Stripe: register the purchase, then read the account again so the new plan shows everywhere.
    const purchase = await recordPurchase();
    if (purchase) {
      if (purchase === 'ok') await refresh(user);
      render('signed-in');
      showPurchaseResult(purchase);
      if (purchase === 'ok') sendPurchaseMail();
    }
    testMail();
    render('signed-in');
    if (canSync()) {
      setSyncStatus(T('Syncing progress…'));
      const ok = await syncAccount();
      if (accountEl && current) {
        await refresh(user);
        render('signed-in');
        setSyncStatus(ok ? T('Progress synced') : T('Sync failed'));
      }
    }
  });
}

/** Google, Microsoft or Apple, by Firebase's name for it. */
function signInProvider(id) {
  const { GoogleAuthProvider, OAuthProvider } = fb.authMod;
  if (id === 'apple.com') {
    const apple = new OAuthProvider(id);
    apple.addScope('email');
    apple.addScope('name');
    return apple;
  }
  const provider = id === 'microsoft.com' ? new OAuthProvider(id) : new GoogleAuthProvider();
  // Somebody with several accounts has to be able to choose the one the apps use.
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

async function signIn(providerId) {
  const err = $('[data-auth-error]');
  if (err) err.hidden = true;
  try {
    await loadFirebase();
    start(); // pages that had not started listening for the account (signed out until now) start here
    const provider = signInProvider(providerId);
    try {
      await fb.authMod.signInWithPopup(fb.auth, provider);
    } catch (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
        await fb.authMod.signInWithRedirect(fb.auth, provider);
      } else throw e;
    }
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request' || e.code === 'auth/user-cancelled') return;
    console.warn('Sign-in failed', e);
    if (!err) {
      location.href = BASE + 'account/'; // the user page shows what went wrong
      return;
    }
    {
      err.textContent =
        e.message === 'not-configured' || e.code === 'auth/operation-not-allowed' // the provider is not switched on in Firebase
          ? T('Signing in is not available yet.')
          : e.code === 'auth/unauthorized-domain'
            ? T('Signing in is not enabled for this address yet.')
            : e.code === 'auth/account-exists-with-different-credential'
              ? T('There is already an account with this address. Sign in the way you did before.')
              : T("Couldn't sign in. Please try again.");
      err.hidden = false;
    }
  }
}

async function signOut() {
  if (!fb) return;
  await fb.authMod.signOut(fb.auth);
  store.set(ACCOUNT_KEY, null);
}

// ---------- Notes and favorite bar ----------
// Both are saved on this device for everyone and synced with users/{uid} for Web PRO, Web PRO+ and PRO+ Ultimate,
// as the apps sync for their PRO users. Notes use the apps' format and merge; the favorite bar is new
// (users/{uid}.favoriteBar, see sync.js).

const FAV_KEY = 'atomic.favoriteBar'; // { keys, updatedAt }
const favBar = $('[data-favorite-bar]');
const favProps = (cfg.favorites && cfg.favorites.properties) || [];
const favDefaults = (cfg.favorites && cfg.favorites.defaults) || [];
const favValues = (() => {
  const n = $('[data-fav-values]');
  try { return n ? JSON.parse(n.textContent) : {}; } catch { return {}; }
})();
let proValues = null; // this element's PRO values, once loaded for an entitled user

const canSync = () => Boolean(current && tierInfo(current.m.plan).rank >= 1);
const hasPro = () => canSync();
const localNotes = () => store.get(NOTES_KEY) || '';
const localFavorites = () => normalizeFavoriteBar(store.get(FAV_KEY)) || { keys: favDefaults.slice(), updatedAt: 0 };

function setNoteStatus(text) {
  const n = $('[data-note-status]');
  if (n) n.textContent = text;
}

function syncHint() {
  if (canSync()) return T('Synced with your account.');
  if (current) return T('Saved on this device. Syncing needs Web PRO or PRO+ Ultimate.');
  return T('Saved on this device. Sign in with PRO to sync with your apps.');
}

function noteStatusIdle() {
  if (notesEl) setNoteStatus(syncHint());
  const fs = $('[data-fav-status]');
  if (fs) fs.textContent = syncHint();
  const btn = $('[data-notes-button]');
  if (btn) btn.classList.toggle('has-note', Boolean((parseNotes(localNotes())[elementCode] || '').trim()));
}

function showNote() {
  const input = $('[data-note-input]');
  if (input && elementCode) input.value = parseNotes(localNotes())[elementCode] ?? '';
}

function saveNote(text) {
  const map = parseNotes(localNotes());
  const clean = sanitizeNote(elementCode, text);
  if (clean.trim()) map[elementCode] = clean;
  else delete map[elementCode];
  store.set(NOTES_KEY, formatNotes(map));
}

/** The favorite bar: "Label: value" items with separators, as in the Windows app. */
function renderFavoriteBar() {
  if (!favBar) return;
  const list = $('[data-fav-items]', favBar);
  list.replaceChildren();
  for (const key of localFavorites().keys) {
    const p = favProps.find((x) => x.key === key);
    if (!p) continue; // a key from a newer build: kept in the list, just not shown here
    let html = null;
    if (p.pro) html = proValues ? proValues[p.proId] : undefined;
    else html = favValues[key];
    if (html === undefined && !p.pro) continue; // this element has no value for it
    const li = el('li', 'fav-item');
    li.dataset.key = key;
    li.append(el('span', 'fav-label', T(p.label) + ':'), document.createTextNode(' '));
    const v = el('span', 'fav-value');
    if (p.pro && !proValues) {
      const a = el('a', 'pro-lock', T('Requires PRO'));
      a.href = BASE + 'pro/';
      v.append(a);
    } else if (html === undefined) {
      v.textContent = '—';
    } else {
      v.innerHTML = html; // pre-formatted by the build from our own data
    }
    li.append(v);
    list.append(li);
  }
  translateNode(list); // element values (Solid, Transition Metals…) in the visitor's language
  favBar.hidden = false;
}

function openFavoritesDialog() {
  const dlg = $('[data-favorites-dialog]');
  if (!dlg) return;
  const box = $('[data-fav-choices]', dlg);
  const chosen = new Set(localFavorites().keys);
  box.replaceChildren();
  for (const p of favProps) {
    const label = el('label', 'fav-choice');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = p.key;
    cb.checked = chosen.has(p.key);
    // PRO properties can only be chosen with PRO, like the Windows dialog's "(PRO)" entries.
    if (p.pro && !hasPro()) {
      cb.disabled = true;
      cb.checked = false;
      label.classList.add('disabled');
    }
    label.append(cb, document.createTextNode(' ' + T(p.label) + (p.pro ? ' (PRO)' : '')));
    box.append(label);
  }
  noteStatusIdle();
  dlg.showModal();
}

function saveFavoritesFromDialog() {
  const dlg = $('[data-favorites-dialog]');
  const picked = $$('input[type="checkbox"]', dlg).filter((c) => c.checked).map((c) => c.value);
  // Keep keys this build doesn't know (from a newer app), so saving here doesn't drop them.
  const unknown = localFavorites().keys.filter((k) => !favProps.some((p) => p.key === k));
  const lockedPro = localFavorites().keys.filter((k) => favProps.find((p) => p.key === k)?.pro && !hasPro());
  store.set(FAV_KEY, { keys: [...picked, ...lockedPro, ...unknown], updatedAt: Date.now() });
  renderFavoriteBar();
  document.dispatchEvent(new CustomEvent('atomic:favorite-bar'));
  scheduleSync();
}

let syncTimer = null;
function scheduleSync() {
  clearTimeout(syncTimer);
  // Same 2 s debounce as the Android app's NotesSyncManager.
  if (canSync()) syncTimer = setTimeout(syncNow, 2000);
}
/** Sync at once, after one that is under way: that one read this device before what is new. */
async function syncNow() {
  clearTimeout(syncTimer);
  if (syncing) await syncing;
  return syncAccount();
}

let syncing = null;
/**
 * Merge this device's notes and favorite bar with the account's and write back what changed, in one write.
 * Writes only `notes`, `favoriteBar` and `lastUpdated`, merged, so the apps' fields are untouched.
 */
async function syncAccount() {
  if (!canSync() || !fb) return false;
  if (syncing) return syncing;
  syncing = (async () => {
    setNoteStatus(T('Syncing…'));
    try {
      const uid = current.user.uid;
      const fresh = await readDoc('users', uid);
      if (fresh === undefined) throw new Error('read failed');
      const cloudNotes = (fresh && fresh[FIELDS.notes]) || '';
      const notes = mergeNotes(localNotes(), cloudNotes);
      const cloudFav = normalizeFavoriteBar(fresh && fresh[FIELDS.favoriteBar]);
      const fav = mergeFavoriteBar(store.get(FAV_KEY), cloudFav);
      // The tools' saved results, per kind; only kinds that changed are written.
      const cloudSaved = readFavorites(fresh && fresh[FIELDS.favorites]);
      const localSaved = loadFavorites();
      const saved = {};
      const savedWrite = {};
      for (const kind of FAVORITE_KINDS) {
        saved[kind] = mergeFavorites(localSaved[kind] || [], cloudSaved[kind]);
        if (favoritesDiffer(saved[kind], cloudSaved[kind])) savedWrite[kind] = writeFavorites(kind, saved[kind]);
      }
      // Flashcard XP earned here since the last sync is added to the account's.
      const progress = loadProgress();
      const xp = mergeXp(progress, fresh && fresh.xp, fresh && fresh.level);
      const games = mergeGames(progress, fresh && fresh.gamesCompleted);
      const activity = mergeActivity(loadActivity(), fresh);
      // The best exam scores (users/{uid}.examScores), shared with the apps.
      const exams = mergeExams(loadExams(), fresh && fresh.examScores);
      // Ask Atomic's chat history, shared with the apps (ChatHistoryDocument.cs).
      const cloudChats = Array.isArray(fresh && fresh.chats) ? fresh.chats : [];
      const chats = mergeChats(loadChats(), cloudChats);
      // The study coach's cards (users/{uid}.study.cards), shared with the apps.
      const cloudStudy = (fresh && fresh.study && fresh.study.cards) || {};
      const study = mergeStudy(loadStudy(), cloudStudy);
      // How far guides have been read (users/{uid}.learn.entries), shared with the apps.
      const cloudLearn = (fresh && fresh.learn && fresh.learn.entries) || {};
      const learn = mergeLearn(loadLearn(), cloudLearn);
      // When each Learning Game was last played (users/{uid}.gamesPlayed), shared with the apps.
      const cloudPlayed = fresh && fresh.gamesPlayed && typeof fresh.gamesPlayed === 'object' ? fresh.gamesPlayed : {};
      const played = mergePlayed(loadPlayed(), cloudPlayed);

      const write = {};
      if (notes !== cloudNotes) write[FIELDS.notes] = notes;
      if (fav && (!cloudFav || fav.updatedAt !== cloudFav.updatedAt || fav.keys.join() !== cloudFav.keys.join())) {
        write[FIELDS.favoriteBar] = { keys: fav.keys, updatedAt: fav.updatedAt };
      }
      if (Object.keys(savedWrite).length) write[FIELDS.favorites] = savedWrite; // merge: other kinds stay
      if (xp.write) {
        write.xp = xp.xp;
        write.level = xp.level;
      }
      if (games.write) write.gamesCompleted = games.games;
      if (examsDiffer(exams, fresh && fresh.examScores)) write.examScores = exams;
      if (activity.write) Object.assign(write, activity.fields);
      if (chatsDiffer(chats, cloudChats)) write.chats = chats;
      if (studyDiffers(study, cloudStudy)) write.study = { cards: study };
      if (learnDiffers(learn, cloudLearn)) write.learn = { entries: learn };
      if (playedDiffers(played, cloudPlayed)) write.gamesPlayed = played;
      if (Object.keys(write).length) {
        write[FIELDS.lastUpdated] = fb.fs.serverTimestamp();
        await fb.fs.setDoc(fb.fs.doc(fb.db, 'users', uid), write, { merge: true });
      }
      store.set(NOTES_KEY, notes);
      if (fav) store.set(FAV_KEY, fav);
      saveAllFavorites(saved);
      document.dispatchEvent(new CustomEvent('atomic:favorites-synced'));
      // What was earned, answered or read while the write was on its way is kept, and goes up with the next one.
      const now = loadProgress();
      store.set(PROGRESS_KEY, {
        ...now,
        xp: xp.xp + Math.max(0, now.xp - progress.xp), syncedXp: xp.xp,
        games: games.games + Math.max(0, now.games - progress.games), syncedGames: games.games,
      });
      replaceExams(mergeExams(loadExams(), exams));
      replaceActivity(mergeActivity(loadActivity(), activity.fields).local);
      saveChats(chats, true);
      saveStudy(mergeStudy(loadStudy(), study), true);
      saveLearn(mergeLearn(loadLearn(), learn), true);
      replacePlayed(mergePlayed(loadPlayed(), played));
      document.dispatchEvent(new CustomEvent('atomic:learn-synced'));
      document.dispatchEvent(new CustomEvent('atomic:chats-synced'));
      document.dispatchEvent(new CustomEvent('atomic:progress-synced'));
      current.userDoc = { ...(fresh || {}), ...activity.fields, [FIELDS.notes]: notes, ...(fav ? { [FIELDS.favoriteBar]: fav } : {}) };
      showNote();
      renderFavoriteBar();
      noteStatusIdle();
      return true;
    } catch (e) {
      console.warn('Sync failed', e);
      setNoteStatus(T("Couldn't sync. Your changes are saved on this device."));
      return false;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

if (notesEl && elementCode) {
  const dlg = $('[data-notes-dialog]');
  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'save') {
      saveNote($('[data-note-input]', dlg).value);
      noteStatusIdle();
      scheduleSync();
    }
  });
  noteStatusIdle();
}
// The dialog is on element pages (with the bar) and on the Settings page (Favorite Bar).
const favDialog = $('[data-favorites-dialog]');
if (favDialog) {
  favDialog.addEventListener('close', () => {
    if (favDialog.returnValue === 'save') saveFavoritesFromDialog();
  });
}
if (favBar) renderFavoriteBar();

// The tools save results and flashcard XP through state.js; those reach the account like notes do.
document.addEventListener('atomic:favorites-local', scheduleSync);
// The Favorite Bar page (assets/favoritebar.js) and the element page dialog: the bar changed.
document.addEventListener('atomic:favorite-bar', scheduleSync);
document.addEventListener('atomic:progress-local', scheduleSync);
// A game is over: at once, since the tab may be closed next and the streak carried on in one of the apps.
document.addEventListener('atomic:game-over', syncNow);
document.addEventListener('atomic:chats-local', scheduleSync);
document.addEventListener('atomic:study-local', scheduleSync);
document.addEventListener('atomic:learn-local', scheduleSync);

// ---------- Ask Atomic's "Send this question" (UnansweredQuestionDocument.cs) ----------
// The one place chat text leaves the device, and only after the visitor confirms it for that question: the
// question, the language, why it was not answered, the website's version and "web". No account, no uid. The
// collection is create-only; its rule needs createdAt to be the server's time.
document.addEventListener('atomic:send-question', async (ev) => {
  const { text, language, reason, version, done } = ev.detail || {};
  try {
    const f = await loadFirebase();
    const clean = String(text || '').replace(/[\u001D-\u001F]/g, '').trim().slice(0, 500).trim();
    if (!clean) throw new Error('empty');
    await f.fs.addDoc(f.fs.collection(f.db, 'unanswered_questions'), {
      text: clean,
      language: String(language || 'en').slice(0, 8),
      reason: String(reason || 'unknown').slice(0, 32),
      appVersion: String(version || 'unknown'),
      platform: 'web',
      createdAt: f.fs.serverTimestamp(),
    });
    done && done(true);
  } catch (e) {
    console.warn('Sending the question failed', e);
    done && done(false);
  }
});

// ---------- Rendering ----------

let lastState = 'loading';
function render(state) {
  lastState = state;
  const signed = state === 'signed-in' ? current : null;
  const t = tierInfo(signed ? signed.m.plan : 'free');
  publishAccount({ signedIn: Boolean(signed), plan: t.id });
  if (state !== 'loading') renderPlan(t);
  renderNav(signed ? { name: signed.user.displayName || signed.user.email, photo: signed.user.photoURL } : null);
  if (accountEl) renderAccount(state, signed);
  $$('[data-achievements]').forEach((list) => renderAchievements(list, signed));
  if (onProPage) {
    renderProPage(signed, t);
    showLocalPrices();
    if (state === 'signed-in') continueCheckout();
  }
  if (proRows.length || favBar) renderProRows(t);
  if (proTable) renderProTable(t, Boolean(signed));
  if (notesEl || favBar) noteStatusIdle();
  if (favBar) renderFavoriteBar();
}

/**
 * What the user owns, as the Windows app shows it (MainWindow.ApplyProLabel): the Get PRO entry is named after the plan
 * ("Web PRO", "Web PRO+", "PRO+ Ultimate"), and data-pro-rank on <html> hides the PRO tags of what the plan already unlocks
 * (PRO tags from Web PRO up, PRO+ tags from Web PRO+ up; styles.css).
 */
function renderPlan(t) {
  document.documentElement.dataset.proRank = String(t.rank || 0);
  const label = $('[data-pro-nav] .nav-label');
  if (!label) return;
  const link = label.closest('a');
  if (!link.dataset.defaultLabel) link.dataset.defaultLabel = label.textContent;
  const text = t.rank >= 1 ? t.name : link.dataset.defaultLabel;
  label.textContent = text;
  link.title = text;
}

const spriteHref = (name) => ($('svg use[href*="icons.svg"]')?.getAttribute('href') || '').replace(/#.*$/, '#' + name);
const iconSvg = (name) => `<svg class="icon achievement-icon" viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><use href="${spriteHref(name)}"/></svg>`;
const ICON_TROPHY = iconSvg('trophy');
const ICON_CHECK = iconSvg('check');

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
  const label = $('.account-label', link);
  if (!link.dataset.defaultIcon) link.dataset.defaultIcon = link.querySelector('svg, img')?.outerHTML || '';
  const iconEl = link.querySelector('svg, img');
  if (info) {
    label.textContent = info.name || T('Account');
    link.title = info.name || T('Account');
    const img = avatarNode(info.photo, 'icon nav-avatar');
    if (img && iconEl) iconEl.replaceWith(img);
  } else {
    label.textContent = T('Sign in');
    link.title = T('Sign in'); // the link opens the user page, which has the ways to sign in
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

  $('[data-user-name]', accountEl).textContent = user ? user.displayName || user.email || '' : '';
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
      value.textContent = state === 'loading' ? '…' : T('Not signed in');
      row.removeAttribute('data-tier');
      continue;
    }
    value.textContent = T(licenceLabel(m, platform));
    row.dataset.tier = m.ultimate ? 'pro+' : m.platforms[platform] || 'free';
  }
  // Badges beside the picture, as Windows: this platform's plan filled with the accent, the apps' plans outlined.
  const badges = $('[data-plan-badges]', accountEl);
  badges.replaceChildren();
  if (m && m.ultimate) badges.append(el('span', 'plan-badge', 'PRO+ Ultimate'));
  else if (m) {
    const web = tierInfo(m.plan);
    if (web.rank >= 1) badges.append(el('span', 'plan-badge', web.name));
    for (const [platform, label] of [['android', 'Android'], ['windows', 'Windows'], ['ios', 'iOS / macOS']]) {
      const name = tierName(m.platforms[platform]);
      if (name) badges.append(el('span', 'plan-badge plan-badge-outline', label + ' ' + name));
    }
  }
  const status = $('[data-account-status]', accountEl);
  status.textContent = state === 'loading' ? '…' : user
    ? T('Signed in as {name}.', { name: user.displayName || user.email || user.uid })
    : T('Sign in to sync progress, achievements, streak and element notes with the Android and Windows apps.');
  $('[data-licence-ultimate]', accountEl).hidden = !(m && m.ultimate);
  $('[data-ultimate-offer]', accountEl).hidden = Boolean(m && m.ultimate);
  const ownsPlus = Boolean(m) && Object.values(m.platforms).includes('pro+');
  $('[data-ultimate-btn]', accountEl).textContent = ownsPlus ? T('Upgrade to Ultimate') : T('Get PRO+ Ultimate');

  // Usage Statistics
  // Usage Statistics as tiles, in the Windows order (AccountPage.LoadStatistics). XP and games played on this device
  // count too, the way the flashcards page shows them.
  const s = summarize(signed ? signed.userDoc || null : null);
  const local = loadProgress();
  const act = loadActivity();
  const doc = signed ? signed.userDoc || null : null;
  const xp = Math.max(s.progress.xp || 0, local.xp || 0);
  const streak = mergeStreak({ streak: act.streak || 0, lastPlay: act.lastPlay }, { streak: s.progress.streak || 0, lastPlay: doc?.streakLastPlay });
  const tiles = $('[data-stat-tiles]', accountEl);
  tiles.replaceChildren();
  for (const [label, value] of [
    [T('Elements opened'), Math.max(s.progress.elementsOpened, act.statistics['1'] || 0)],
    [T('Calculations'), Math.max(s.progress.calculations, act.statistics['2'] || 0)],
    [T('Searches'), Math.max(s.progress.searches, act.statistics['3'] || 0)],
    [T('Level'), Math.max(s.progress.level || 1, levelForXp(xp))],
    [T('Total XP'), xp],
    [T('Games'), Math.max(Number(doc?.gamesCompleted) || 0, local.games || 0)],
    [T('Streak:').replace(/[:：\s]+$/, ''), currentStreak(streak.streak, streak.lastPlay)],
  ]) {
    const tile = el('div', 'stat-tile');
    tile.append(el('strong', null, Number(value || 0).toLocaleString(document.documentElement.lang || 'en')), el('span', null, label));
    tiles.append(tile);
  }

  // Account
  $('[data-user-uid]', accountEl).textContent = user ? user.uid : '';
  $('[data-last-synced]', accountEl).textContent = s.lastUpdated ? relativeTime(s.lastUpdated) : T('Never');
  if (!signed) setSyncStatus(null);
  else if (!canSync()) setSyncStatus(T('Get PRO or PRO+ to enable cloud sync'));
}

/** Achievements, most complete first: on the user page and the flashcards page (Windows shows them on both). */
function renderAchievements(list, signed) {
  list.replaceChildren();
  for (const ach of achievementsWithProgress(signed ? signed.userDoc || null : null, loadActivity())) {
    // Windows: a trophy, or a check mark once completed; header, description, progress bar and "n / goal".
    const done = ach.progress >= ach.max;
    const li = el('li', done ? 'done' : '');
    li.insertAdjacentHTML('beforeend', done ? ICON_CHECK : ICON_TROPHY);
    const body = el('div', 'achievement-body');
    body.append(el('strong', 'achievement-title', T(ach.title)));
    if (ach.description) body.append(el('span', 'achievement-desc', T(ach.description)));
    const bar = el('div', 'achievement-bar');
    const fill = el('span');
    fill.style.width = Math.min(100, Math.round((ach.progress / ach.max) * 100)) + '%';
    bar.append(fill);
    body.append(bar, el('span', 'achievement-count', Math.min(ach.progress, ach.max) + ' / ' + ach.max));
    li.append(body);
    list.append(li);
  }

}

// ---------- Local prices on the PRO page ----------
// Stripe charges the prices in SEK. Beside each, the page shows about what that is in the visitor's currency, from
// the European Central Bank's rates of the day the site was built (assets/rates.json). The currency follows the
// region of the browser's language (sv-SE: SEK, en-US: USD, de-DE: EUR); a region whose currency has no ECB rate (or no region) shows USD.
const EURO = 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ');
const REGION_CURRENCY = {
  SE: 'SEK', US: 'USD', GB: 'GBP', NO: 'NOK', DK: 'DKK', IS: 'ISK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', CH: 'CHF',
  LI: 'CHF', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', CN: 'CNY', HK: 'HKD', SG: 'SGD', IN: 'INR', ID: 'IDR', MY: 'MYR',
  TH: 'THB', PH: 'PHP', KR: 'KRW', IL: 'ILS', TR: 'TRY', ZA: 'ZAR', BR: 'BRL', MX: 'MXN',
  ...Object.fromEntries(EURO.map((r) => [r, 'EUR'])),
};
function visitorCurrency() {
  for (const lang of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    try {
      const region = new Intl.Locale(lang).maximize().region;
      if (region) return REGION_CURRENCY[region] || null;
    } catch {}
  }
  return null;
}
let ratesPromise = null;
async function showLocalPrices() {
  let cur = visitorCurrency() || 'USD';
  const prices = $$('.plan-price[data-sek]');
  if (!prices.length) return;
  if (cur === 'SEK') {
    prices.forEach((p) => { const l = $('[data-price-local]', p); if (l) l.textContent = ''; });
    return;
  }
  ratesPromise ||= fetch(`${cfg.data || BASE + 'assets/'}rates.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const rates = await ratesPromise;
  if (!rates?.rates?.[cur]) cur = 'USD'; // no rate for the local currency: show US dollars
  const rate = rates?.rates?.[cur];
  if (!rate) return;
  const fmt = new Intl.NumberFormat(navigator.languages?.[0] || undefined, { style: 'currency', currency: cur, maximumFractionDigits: rate * 100 > 1000 ? 0 : 2 });
  for (const p of prices) {
    const l = $('[data-price-local]', p);
    if (l) {
      l.textContent = '≈ ' + fmt.format(Number(p.dataset.sek) * rate);
      l.title = `${rates.date} · ECB`;
    }
  }
}

const CHECKOUT_KEY = 'atomic.checkoutAfterSignIn';
/** The buyer signed in from the dialog: close it and continue to that plan's payment, now carrying the account. */
function continueCheckout() {
  const plan = sessionStorage.getItem(CHECKOUT_KEY);
  if (!plan || !current) return;
  sessionStorage.removeItem(CHECKOUT_KEY);
  $('[data-signin-dialog]')?.close();
  const box = $(`[data-plan="${plan}"]`);
  const btn = box && $('[data-plan-button]', box);
  // Already owned (or included in the account's plan): stay on the page, which now says so.
  if (!btn || btn.tagName !== 'A' || Number(box.dataset.rank) <= tierInfo(current.m.plan).rank) return;
  if (new URL(btn.href).searchParams.get('client_reference_id')) location.href = btn.href;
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
    if (signed && r === rank) btn.textContent = T('Current plan');
    else if (signed && r < rank) btn.textContent = T('Included in your plan');
    else btn.textContent = btn.dataset.label;
    // The upgrade product, for whoever owns the plan below (Web PRO -> Web PRO+; PRO+ anywhere -> Ultimate).
    const up = box.dataset.upgradeFrom;
    const ownsBelow = signed && up && (up === 'pro_plus'
      ? rank >= 2 || Object.values(signed.m.platforms || {}).includes('pro+')
      : rank === tierInfo(up).rank);
    if (box.dataset.upgradeUrl && btn.tagName === 'A') {
      if (!btn.dataset.fullHref) btn.dataset.fullHref = btn.getAttribute('href');
      const priceEl = $('.plan-price', box);
      const sekEl = priceEl && $('[data-price-sek]', priceEl);
      if (priceEl && !priceEl.dataset.fullSek) {
        priceEl.dataset.fullSek = priceEl.dataset.sek || '';
        priceEl.dataset.fullText = sekEl ? sekEl.textContent : '';
      }
      const useUpgrade = ownsBelow && r > rank;
      btn.setAttribute('href', useUpgrade ? box.dataset.upgradeUrl : btn.dataset.fullHref);
      if (useUpgrade) btn.textContent = box.dataset.upgradeLabel;
      if (sekEl) {
        const up = useUpgrade && box.dataset.upgradeSek;
        sekEl.textContent = up ? box.dataset.upgradePrice : priceEl.dataset.fullText;
        priceEl.dataset.sek = up ? box.dataset.upgradeSek : priceEl.dataset.fullSek;
      }
    }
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

/**
 * A PRO table page: the gate panel ("Requires PRO-Version") for everyone without PRO, the table for Web PRO,
 * Web PRO+ and PRO+ Ultimate, as the Windows app shows NoProContent unless SettingsStore.HasAnyPro.
 */
let proTableLoaded = false;
async function renderProTable(t, signedIn) {
  if (!proTable) return;
  const gate = $('[data-pro-gate]', proTable);
  const content = $('[data-pro-table-content]', proTable);
  const signin = $('[data-pro-gate-signin]', proTable);
  if (signin) signin.hidden = Boolean(signedIn);
  if (t.rank < 1) {
    gate.hidden = false;
    content.hidden = true;
    content.replaceChildren();
    proTableLoaded = false;
    return;
  }
  if (proTableLoaded) return;
  try {
    const res = await fetch(proTable.dataset.proTableSrc);
    if (!res.ok) throw new Error(res.status);
    content.innerHTML = await res.text(); // built by the site from its own data
    translateNode(content);
    content.hidden = false;
    gate.hidden = true;
    proTableLoaded = true;
  } catch (e) {
    console.warn('Could not load the table', e);
  }
}

let proLoaded = false;
async function renderProRows(t) {
  if (t.rank < 1) {
    proValues = null;
    if (favBar) renderFavoriteBar();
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
    proValues = data.values || {};
    if (favBar) renderFavoriteBar();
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
    document.dispatchEvent(new CustomEvent('atomic:pro-values')); // card heights changed: app.js lays them out again
  } catch (e) {
    console.warn('Could not load PRO data', e);
  }
}

// The element compared with this one (assets/compare.js): its PRO values too, for PRO users.
document.addEventListener('atomic:compare', async (ev) => {
  const article = ev.detail && ev.detail.article;
  if (!article || !current || tierInfo(current.m.plan).rank < 1 || !article.dataset.proSrc) return;
  try {
    const data = await (await fetch(article.dataset.proSrc)).json();
    for (const row of article.querySelectorAll('[data-pro]')) {
      const v = data.values?.[row.dataset.pro];
      if (v === undefined) continue;
      row.querySelector('dd').innerHTML = v; // pre-formatted by the build from our own data
      row.classList.add('unlocked');
    }
    article.querySelectorAll('[data-pro-badge]').forEach((b) => b.classList.add('unlocked'));
  } catch (e) {
    console.warn('Could not load PRO data', e);
  }
});

// ---------- Events ----------

document.addEventListener('click', async (ev) => {
  const checkout = ev.target.closest('[data-checkout]');
  if (checkout) {
    // A purchase must belong to an account: signed out, the sign-in dialog first; signed in, the link must carry the
    // account ID (client_reference_id), which renderProPage adds.
    const plan = checkout.closest('[data-plan]')?.dataset.plan;
    if (!current) {
      ev.preventDefault();
      if (plan) sessionStorage.setItem(CHECKOUT_KEY, plan);
      const dlg = $('[data-signin-dialog]');
      if (dlg) dlg.showModal();
      else location.href = `${BASE}account/`;
      return;
    }
    if (!new URL(checkout.href).searchParams.get('client_reference_id')) {
      ev.preventDefault();
      renderProPage(current, tierInfo(current.m.plan));
      if (new URL(checkout.href).searchParams.get('client_reference_id')) location.href = checkout.href;
      return;
    }
    return;
  }
  const t = ev.target.closest('[data-action]');
  if (!t) return;
  const action = t.dataset.action;
  if (action === 'sign-in-checkout') {
    await signIn(t.dataset.provider); // when signed in, render() continues to the payment (continueCheckout)
    return;
  }
  if (action === 'open-notes') {
    showNote();
    noteStatusIdle();
    $('[data-notes-dialog]')?.showModal();
    return;
  }
  if (action === 'edit-favorites') {
    openFavoritesDialog();
    return;
  }
  if (action === 'open-isotopes') {
    const d = document.getElementById('isotopes');
    if (d) d.open = true;
    return; // the link's own #isotopes scroll follows
  }
  if (action === 'sign-in') signIn(t.dataset.provider);
  else if (action === 'sign-out') signOut();
  else if (action === 'share') {
    const url = t.dataset.shareUrl || location.origin;
    const text = T("'Atomic' - The open-source Periodic Table!");
    if (navigator.share) navigator.share({ title: 'Atomic - Periodic Table', text, url }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text + ' ' + url).then(() => (t.textContent = T('Link copied')));
  } else if (action === 'copy-uid' && current) {
    navigator.clipboard?.writeText(current.user.uid).then(() => {
      const v = t.matches('[data-user-uid]') ? t : t.querySelector('[data-user-uid]');
      if (v) {
        v.textContent = T('Copied');
        setTimeout(() => (v.textContent = current ? current.user.uid : T('Not signed in')), 1500);
      }
    });
  }
});

// ---------- Start ----------

// ---------- Activity (Windows AchievementStore.Record) ----------
{
  const path = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : '';
  if (/^elements\/[^/]+\/$/.test(path)) recordActivity('elementOpened');
  else if (path === 'dictionary/') recordActivity('dictionaryOpened');
  else if (/^tables\/[^/]+\/$/.test(path)) recordActivity('tableOpened');
}
// app.js is not a module: it asks for the random element and search records with an event.
document.addEventListener('atomic:activity', (ev) => ev.detail && recordActivity(ev.detail));
document.addEventListener('atomic:progress-local', () => {
  if (lastState === 'loading') return;
  const signed = lastState === 'signed-in' ? current : null;
  if (accountEl) renderAccount(lastState, signed);
  $$('[data-achievements]').forEach((list) => renderAchievements(list, signed));
});

// Back to this tab after a while: read the account again, so what changed in the apps meanwhile (plan, notes,
// favorites, progress) shows without reloading the page.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !current || Date.now() - lastRefresh < 60 * 1000) return;
  const user = current.user;
  await refresh(user);
  render('signed-in');
  if (canSync() && (await syncAccount()) && current) render('signed-in');
});

const cached = store.get(ACCOUNT_KEY);
if (cached) renderNav({ name: cached.name, photo: cached.photo }); // instant; confirmed by Firebase below
if (cached && cached.plan) renderPlan(tierInfo(cached.plan));

if (!cfg.firebase) {
  if (accountEl) accountEl.dataset.state = 'unconfigured';
} else {
  // The user page shows the sign-in buttons straight away, unless this browser was signed in before (then it
  // waits for Firebase to confirm the account, so the button doesn't flash).
  if ((accountEl || $('[data-achievements]')) && !cached) render('signed-out');
  if (cached || accountEl || onProPage) start();
}
