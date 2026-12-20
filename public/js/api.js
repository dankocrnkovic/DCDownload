// Thin client for the qBittorrent WebAPI v2 (same origin, session cookie set by auth/login).

export class AuthError extends Error {}

const BASE = 'api/v2/';

async function call(path, { params, form } = {}) {
  let url = BASE + path;
  if (params) url += '?' + new URLSearchParams(params);
  const opts = { method: 'GET', credentials: 'same-origin' };
  if (form) {
    opts.method = 'POST';
    opts.body = new URLSearchParams(form);
  }
  const res = await fetch(url, opts);
  if (res.status === 403 || res.status === 401) throw new AuthError(res.statusText);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(text || `${res.status} ${res.statusText}`);
    err.status = res.status;
    throw err;
  }
  const type = res.headers.get('content-type') || '';
  return type.includes('json') ? res.json() : res.text();
}

// qBittorrent 5 (WebAPI 2.11+) renamed pause/resume to stop/start.
let legacyPause = false;

function versionAtLeast(v, min) {
  const a = String(v).split('.').map(Number);
  const b = min.split('.').map(Number);
  for (let i = 0; i < b.length; i++) {
    if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
  }
  return true;
}

export const api = {
  // Returns { result: 'ok' | 'wrong' | 'banned' | 'error', detail }
  async login(username, password) {
    let res;
    try {
      res = await fetch(BASE + 'auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        body: new URLSearchParams({ username, password }),
      });
    } catch (e) {
      return { result: 'error', detail: `network: ${e.message || e}` };
    }
    const text = (await res.text().catch(() => '')).trim();
    // qBittorrent up to 5.1: 200 "Ok." / 200 "Fails."; 5.3+: 204 (no body) / 401
    if (res.status === 403) return { result: 'banned', detail: text };
    if (res.status === 401 || (res.ok && text === 'Fails.')) return { result: 'wrong' };
    if (res.ok) return { result: 'ok' };
    return { result: 'error', detail: `HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}` };
  },
  logout: () => call('auth/logout', { form: {} }),

  async init() {
    const v = await call('app/webapiVersion');
    legacyPause = !versionAtLeast(v, '2.11.0');
    return v;
  },
  preferences: () => call('app/preferences'),
  setPreferences: (prefs) => call('app/setPreferences', { form: { json: JSON.stringify(prefs) } }),
  maindata: (rid) => call('sync/maindata', { params: { rid } }),
  categories: () => call('torrents/categories'),

  add: (params) => call('torrents/add', { form: params }),
  remove: (hashes, deleteFiles) =>
    call('torrents/delete', { form: { hashes: hashes.join('|'), deleteFiles: String(!!deleteFiles) } }),
  stop: (hashes) => call(legacyPause ? 'torrents/pause' : 'torrents/stop', { form: { hashes: hashes.join('|') } }),
  start: (hashes) => call(legacyPause ? 'torrents/resume' : 'torrents/start', { form: { hashes: hashes.join('|') } }),

  searchPlugins: () => call('search/plugins'),
  searchStart: (pattern, category) => call('search/start', { form: { pattern, plugins: 'enabled', category } }),
  searchResults: (id, offset) => call('search/results', { params: { id, offset, limit: 500 } }),
  searchStop: (id) => call('search/stop', { form: { id } }),
  searchDelete: (id) => call('search/delete', { form: { id } }),

  // Subfolders of dirPath as full paths (qBittorrent 5+). A folder that doesn't exist yet
  // (404) or an older qBittorrent without this endpoint simply gives an empty list.
  async dirs(dirPath) {
    try {
      return normalizeDirs(await call('app/getDirectoryContent', { params: { dirPath, mode: 'dirs' } }));
    } catch (e) {
      if (e instanceof AuthError) throw e;
      return [];
    }
  },
};

function normalizeDirs(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => (typeof x === 'string' ? x : x?.name || x?.path || ''))
    .filter(Boolean)
    .map((p) => p.replace(/\\/g, '/').replace(/\/+$/, ''));
}
