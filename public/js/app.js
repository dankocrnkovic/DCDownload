import { api, AuthError } from './api.js?v=dev';
import { h, icon, setText, store, toast } from './ui.js?v=dev';
import { createDownloadsView } from './downloads.js?v=dev';
import { createSearchView } from './search.js?v=dev';
import { openSettingsSwitch } from './settings.js?v=dev';

const state = {
  view: store.get('view', 'search'),
  torrents: new Map(),
  categories: {},
  server: {},
  prefs: null,
  rid: 0,
  refresh: () => poll(true),
  go: (v) => show(v),
  authLost: () => showLogin(),
};

const root = document.getElementById('app');
let downloads;
let search;
let badge;
let navBtns;
let pollTimer = null;
let polling = false;
let started = false;

// ---------- login ----------

function showLogin(message) {
  stopPolling();
  started = false;
  const user = h('input', { class: 'input', name: 'username', autocomplete: 'username', autocapitalize: 'off', autocorrect: 'off', spellcheck: false, required: true, value: store.get('user', '') });
  const pass = h('input', { class: 'input', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const err = h('p', { class: 'login-err', text: message || '' });
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');
  const form = h('form', {
    class: 'login-card',
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      setText(err, '');
      const { result, detail } = await api.login(user.value.trim(), pass.value);
      if (result === 'ok') {
        store.set('user', user.value.trim());
        return boot(true);
      }
      setText(err, {
        wrong: 'Wrong username or password.',
        banned: 'Too many failed attempts: qBittorrent has temporarily blocked access (1 hour by default).',
        error: `Sign-in failed (${detail}).`,
      }[result]);
      btn.disabled = false;
    },
  },
    h('div', { class: 'brand big' }, h('img', { src: 'icons/favicon.svg', alt: '', width: 44, height: 44 }), h('span', { text: 'DC Download' })),
    h('label', { class: 'field' }, h('span', { text: 'Username' }), user),
    h('label', { class: 'field' }, h('span', { text: 'Password' }), pass),
    err,
    btn);
  root.replaceChildren(h('main', { class: 'login' }, form));
  (user.value ? pass : user).focus();
}

// ---------- app shell ----------

async function boot(justLoggedIn = false) {
  try {
    await api.init();
  } catch (e) {
    if (e instanceof AuthError) {
      // login said OK but the next request is not authenticated: the session cookie was not kept
      return showLogin(justLoggedIn
        ? 'The password is correct, but the browser did not keep the session cookie. Check that cookies are allowed for this site.'
        : '');
    }
    root.replaceChildren(h('main', { class: 'login' }, h('div', { class: 'login-card' },
      h('p', { text: 'qBittorrent is not reachable.' }), h('p', { class: 'muted', text: e.message }),
      h('button', { class: 'btn primary block', onclick: () => boot() }, 'Try again'))));
    return;
  }
  api.preferences().then((p) => { state.prefs = p; }).catch(() => {});

  state.torrents.clear();
  state.rid = 0;
  downloads = createDownloadsView(state);
  search = createSearchView(state);

  badge = h('span', { class: 'badge', hidden: true });
  navBtns = {
    search: h('button', { class: 'nav-btn', onclick: () => show('search') }, icon('search'), h('span', { text: 'Search' })),
    downloads: h('button', { class: 'nav-btn', onclick: () => show('downloads') }, h('span', { class: 'ic-wrap' }, icon('download'), badge), h('span', { text: 'Downloads' })),
  };

  const header = h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, h('img', { src: 'icons/favicon.svg', alt: '', width: 28, height: 28 }), h('span', { text: 'DC Download' })),
    h('nav', { class: 'tabs', 'aria-label': 'Main menu' }, navBtns.search, navBtns.downloads),
    h('div', { class: 'top-actions' },
      h('button', { class: 'icon-btn', 'aria-label': 'Settings', title: 'Settings', onclick: () => openSettingsSwitch(state) }, icon('settings')),
      h('button', { class: 'icon-btn', 'aria-label': 'Sign out', title: 'Sign out', onclick: logout }, icon('logout'))));

  root.replaceChildren(header, h('main', { class: 'content' }, search.el, downloads.el));
  started = true;
  show(state.view);
  poll(true);
}

function show(view) {
  if (!started) return;
  state.view = view === 'downloads' ? 'downloads' : 'search';
  store.set('view', state.view);
  search.el.hidden = state.view !== 'search';
  downloads.el.hidden = state.view !== 'downloads';
  for (const [k, b] of Object.entries(navBtns)) b.setAttribute('aria-current', k === state.view ? 'page' : 'false');
  if (state.view === 'search') search.activate();
  else downloads.render();
  window.scrollTo({ top: 0 });
}

async function logout() {
  try { await api.logout(); } catch { /* ignore */ }
  showLogin();
}

// ---------- live data (sync/maindata, incremental) ----------

function merge(data) {
  if (data.full_update) {
    state.torrents.clear();
    state.categories = {};
    state.server = {};
  }
  for (const [hash, t] of Object.entries(data.torrents || {})) {
    const prev = state.torrents.get(hash);
    state.torrents.set(hash, prev ? Object.assign(prev, t) : { hash, ...t });
  }
  for (const hash of data.torrents_removed || []) state.torrents.delete(hash);
  for (const [name, c] of Object.entries(data.categories || {})) {
    state.categories[name] = { ...(state.categories[name] || {}), ...c, name };
  }
  for (const name of data.categories_removed || []) delete state.categories[name];
  Object.assign(state.server, data.server_state || {});
  state.rid = data.rid;
}

async function poll(immediate) {
  clearTimeout(pollTimer);
  if (!started) return;
  if (polling) { if (immediate) pollTimer = setTimeout(() => poll(true), 300); return; }
  polling = true;
  try {
    merge(await api.maindata(state.rid));
    updateBadge();
    if (state.view === 'downloads') downloads.render();
  } catch (e) {
    polling = false;
    if (e instanceof AuthError) return showLogin();
    state.rid = 0;
  }
  polling = false;
  schedule();
}

function schedule() {
  clearTimeout(pollTimer);
  if (!started || document.hidden) return;
  pollTimer = setTimeout(poll, state.view === 'downloads' ? 1500 : 4000);
}

function stopPolling() {
  clearTimeout(pollTimer);
  pollTimer = null;
}

function updateBadge() {
  const n = downloads.activeCount();
  badge.hidden = !n;
  setText(badge, n > 99 ? '99+' : n);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopPolling();
  else if (started) poll(true);
});

window.addEventListener('online', () => started && poll(true));
window.addEventListener('offline', () => toast('No network connection', { kind: 'bad' }));

// ---------- PWA ----------

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js?v=dev').catch(() => {});
}

boot();
