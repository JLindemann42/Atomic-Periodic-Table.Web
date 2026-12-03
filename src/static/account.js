// Accounts and plans: Google sign-in through Firebase Auth (the same project as the Android app),
// the plan from Firestore entitlements/{uid}, synced progress from users/{uid}, and PRO values on element pages.
//
// Firebase is only downloaded when it is needed: for visitors who have signed in before, on the account and
// PRO pages, and when someone presses "Sign in". Everyone else never loads it.
//
// Plans are read from entitlements/{uid}: { tier: 'pro' | 'pro_plus' | 'pro_plus_ultimate', expiresAt?: Timestamp }.
// Clients can read their own document but never write it (firebase/firestore.rules); it is set by hand in the
// Firebase console for now, and by the payment provider once purchases open.

const cfgEl = document.getElementById('atomic-config');
const cfg = cfgEl ? JSON.parse(cfgEl.textContent) : {};
const tiers = cfg.tiers || [];
const tierInfo = (id) => tiers.find((t) => t.id === id) || tiers[0] || { id: 'free', rank: 0, name: 'Free', badge: 'NON-PRO' };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

const CACHE_KEY = 'atomic.account';
const cache = {
  get() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || null; } catch { return null; }
  },
  set(v) {
    try { v ? localStorage.setItem(CACHE_KEY, JSON.stringify(v)) : localStorage.removeItem(CACHE_KEY); } catch {}
  },
};

const accountEl = $('[data-account]');
const onProPage = Boolean($('[data-plan]'));
const proRows = $$('[data-pro]');

let fb = null; // { auth, db, mod } once loaded
let current = null; // { user, tier }

// ---------- Firebase ----------

async function loadFirebase() {
  if (fb) return fb;
  if (!cfg.firebase) throw new Error('not-configured');
  const [app, auth, store] = await Promise.all([
    import(`${cfg.sdk}/firebase-app.js`),
    import(`${cfg.sdk}/firebase-auth.js`),
    import(`${cfg.sdk}/firebase-firestore.js`),
  ]);
  const fbApp = app.initializeApp(cfg.firebase);
  fb = { auth: auth.getAuth(fbApp), db: store.getFirestore(fbApp), authMod: auth, storeMod: store };
  return fb;
}

async function readTier(uid) {
  const { db, storeMod } = fb;
  try {
    const snap = await storeMod.getDoc(storeMod.doc(db, 'entitlements', uid));
    if (!snap.exists()) return 'free';
    const d = snap.data();
    if (d.expiresAt && typeof d.expiresAt.toMillis === 'function' && d.expiresAt.toMillis() < Date.now()) return 'free';
    return tiers.some((t) => t.id === d.tier) ? d.tier : 'free';
  } catch (e) {
    console.warn('Could not read plan', e);
    return 'free';
  }
}

async function readProgress(uid) {
  const { db, storeMod } = fb;
  try {
    const snap = await storeMod.getDoc(storeMod.doc(db, 'users', uid));
    return snap.exists() ? snap.data() : null;
  } catch (e) {
    console.warn('Could not read progress', e);
    return undefined; // unknown (e.g. rules deny)
  }
}

async function start() {
  try {
    await loadFirebase();
  } catch (e) {
    if (e.message !== 'not-configured') console.warn('Firebase failed to load', e);
    render({ state: 'unconfigured' });
    return;
  }
  fb.authMod.onAuthStateChanged(fb.auth, async (user) => {
    if (!user) {
      current = null;
      cache.set(null);
      render({ state: 'signed-out' });
      return;
    }
    const tier = await readTier(user.uid);
    current = { user, tier };
    cache.set({ name: user.displayName || user.email || 'Account', photo: user.photoURL || null, tier });
    render({ state: 'signed-in', user, tier });
    if (accountEl) renderProgress(await readProgress(user.uid));
  });
}

async function signIn() {
  const err = $('[data-auth-error]');
  if (err) err.hidden = true;
  try {
    await loadFirebase();
    const { auth, authMod } = fb;
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await authMod.signInWithPopup(auth, provider);
    } catch (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
        await authMod.signInWithRedirect(auth, provider);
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
  cache.set(null);
}

// ---------- Rendering ----------

function render({ state, user, tier }) {
  const t = tierInfo(tier || 'free');
  renderNav(state === 'signed-in' ? { name: user.displayName || user.email, photo: user.photoURL } : null);
  if (accountEl) renderAccount(state, user, t);
  if (onProPage) renderProPage(state === 'signed-in' ? { user, t } : null);
  if (proRows.length) renderProRows(state === 'signed-in' ? t : tierInfo('free'));
}

function avatarNode(photo, cls) {
  if (photo) {
    const img = document.createElement('img');
    img.src = photo;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.className = cls;
    return img;
  }
  return null;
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

function renderAccount(state, user, t) {
  accountEl.dataset.state = state;
  if (state !== 'signed-in') return;
  $('[data-user-name]', accountEl).textContent = user.displayName || 'Signed in';
  $('[data-user-email]', accountEl).textContent = user.email || '';
  $('[data-user-uid]', accountEl).textContent = user.uid;
  const av = $('[data-avatar]', accountEl);
  const img = avatarNode(user.photoURL, '');
  if (img) av.replaceChildren(img);
  const badge = $('[data-tier-badge]', accountEl);
  badge.textContent = t.badge;
  badge.className = `tier-badge tier-${t.id}`;
  $('[data-tier-name]', accountEl).textContent = t.name;
  $('[data-tier-text]', accountEl).textContent =
    t.rank === 0 ? "You're on the free version." : `Thank you for supporting Atomic! Your ${t.name} features are unlocked on this site.`;
  const up = $('[data-upgrade-link]', accountEl);
  const top = tiers[tiers.length - 1];
  up.hidden = t.id === top?.id;
  up.textContent = t.rank === 0 ? 'See PRO plans' : 'See other plans';
}

function stat(label, val) {
  const div = document.createElement('div');
  div.className = 'stat';
  const n = document.createElement('span');
  n.className = 'stat-n';
  n.textContent = String(val);
  const l = document.createElement('span');
  l.textContent = label;
  div.append(n, l);
  return div;
}

function renderProgress(p) {
  const box = $('[data-progress]', accountEl);
  if (!box) return;
  box.replaceChildren();
  if (!p) {
    const msg = document.createElement('p');
    msg.className = 'muted';
    msg.textContent =
      p === undefined
        ? "Your synced progress couldn't be loaded."
        : 'No synced progress yet. Progress syncs from the Android app for PRO and PRO+ users.';
    box.append(msg);
    return;
  }
  const stats = p.statistics || {};
  const achievements = Array.isArray(p.achievements) ? p.achievements : [];
  const done = achievements.filter((a) => a && a.maxProgress && a.progress >= a.maxProgress).length;
  const grid = document.createElement('div');
  grid.className = 'stats';
  grid.append(
    stat('Level', p.level ?? 1),
    stat('XP', p.xp ?? 0),
    stat('Day streak', p.streak ?? 0),
    stat('Elements opened', stats['1'] ?? 0),
    stat('Calculations', stats['2'] ?? 0),
    stat('Searches', stats['3'] ?? 0),
    stat('Achievements', done),
  );
  box.append(grid);
  if (p.lastUpdated && typeof p.lastUpdated.toDate === 'function') {
    const when = document.createElement('p');
    when.className = 'muted small';
    when.textContent = `Last synced ${p.lastUpdated.toDate().toLocaleString()}`;
    box.append(when);
  }
}

function renderProPage(signed) {
  const hint = $('[data-account-hint]');
  if (hint) hint.hidden = Boolean(signed);
  const rank = signed ? signed.t.rank : -1;
  $$('[data-plan]').forEach((box) => {
    const r = Number(box.dataset.rank);
    const btn = $('[data-plan-button]', box);
    box.classList.toggle('plan-current', signed && r === rank);
    box.classList.toggle('plan-owned', signed && r < rank);
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    if (signed && r === rank) btn.textContent = 'Current plan';
    else if (signed && r < rank) btn.textContent = 'Included in your plan';
    else btn.textContent = btn.dataset.label;
    // Open checkouts know who is buying, so the payment can be linked to this account.
    if (btn.dataset.checkout !== undefined && btn.href) {
      const url = new URL(btn.href);
      if (signed) {
        url.searchParams.set('client_reference_id', signed.user.uid);
        if (signed.user.email) url.searchParams.set('prefilled_email', signed.user.email);
        btn.removeAttribute('aria-disabled');
      } else {
        url.searchParams.delete('client_reference_id');
        url.searchParams.delete('prefilled_email');
      }
      btn.href = url.toString();
      if (signed && r <= rank) btn.setAttribute('aria-disabled', 'true');
    }
  });
}

let proLoaded = false;
async function renderProRows(t) {
  if (t.rank < 1) {
    proRows.forEach((row) => row.classList.remove('unlocked'));
    return;
  }
  if (proLoaded) return;
  const src = $('[data-pro-src]')?.dataset.proSrc;
  if (!src) return;
  try {
    const res = await fetch(src, { credentials: 'same-origin' });
    const data = await res.json();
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

document.addEventListener('click', (ev) => {
  // A purchase must belong to an account, so checkout needs a signed-in user.
  const checkout = ev.target.closest('[data-checkout]');
  if (checkout && !current) {
    ev.preventDefault();
    location.href = `${cfg.base || '/'}account/`;
    return;
  }
  const t = ev.target.closest('[data-action]');
  if (!t) return;
  if (t.dataset.action === 'sign-in') signIn();
  else if (t.dataset.action === 'sign-out') signOut();
  else if (t.dataset.action === 'copy-uid' && current) {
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

const cached = cache.get();
if (cached) renderNav({ name: cached.name, photo: cached.photo }); // instant, confirmed by Firebase below

if (!cfg.firebase) {
  if (accountEl) accountEl.dataset.state = 'unconfigured';
} else if (cached || accountEl || onProPage) {
  start();
}
