// DOM helpers, icons, formatting, bottom sheet and toast.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function setText(el, text) {
  text = text == null ? '' : String(text);
  if (el.textContent !== text) el.textContent = text;
}

export function setClass(el, cls, on) {
  el.classList.toggle(cls, !!on);
}

const ICONS = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  download: '<path d="M12 4v11"/><path d="m7 10.5 5 5 5-5"/><path d="M5 20h14"/>',
  pause: '<rect x="6.5" y="5" width="3.5" height="14" rx="1"/><rect x="14" y="5" width="3.5" height="14" rx="1"/>',
  play: '<path d="M8 5.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2A.8.8 0 0 0 8 5.8z"/>',
  trash: '<path d="M4 7h16"/><path d="M9.5 7V4.8h5V7"/><path d="m6.5 7 .9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12"/><path d="M10.2 11v5.5M13.8 11v5.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  folder: '<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4.3l2 2.2H19A1.5 1.5 0 0 1 20.5 9.2v8.3A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  folderPlus: '<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4.3l2 2.2H19A1.5 1.5 0 0 1 20.5 9.2v8.3A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M12 10.5v5M9.5 13h5"/>',
  chevron: '<path d="m9.5 6 6 6-6 6"/>',
  back: '<path d="m14.5 6-6 6 6 6"/>',
  logout: '<path d="M14 4.5h3.5A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="m9.5 8-4 4 4 4"/><path d="M5.5 12H15"/>',
  down: '<path d="M12 5v14"/><path d="m6.5 13.5 5.5 5.5 5.5-5.5"/>',
  up: '<path d="M12 19V5"/><path d="m6.5 10.5 5.5-5.5 5.5 5.5"/>',
  disk: '<rect x="3.5" y="13" width="17" height="6.5" rx="1.8"/><path d="m5 13 2.4-7.2a1.5 1.5 0 0 1 1.4-1h6.4a1.5 1.5 0 0 1 1.4 1L19 13"/><path d="M7.5 16.3h.01"/>',
  external: '<path d="M14 4.5h5.5V10"/><path d="m19.5 4.5-8 8"/><path d="M18 14v4a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 18V8a1.5 1.5 0 0 1 1.5-1.5h4"/>',
  sparkle: '<path d="M12 3.5 13.8 9a1.5 1.5 0 0 0 1 1l5.4 1.8-5.4 1.8a1.5 1.5 0 0 0-1 1L12 20.5l-1.8-5.4a1.5 1.5 0 0 0-1-1L3.8 12l5.4-1.8a1.5 1.5 0 0 0 1-1z"/>',
  alert: '<path d="M12 4.5 21 19.5H3z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  seed: '<path d="M12 20V9"/><path d="m7.5 13 4.5-4.5 4.5 4.5"/><path d="M6 4.5h12"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/><path d="M12 8.5V12l2.5 2"/>',
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = cls ? `ic ${cls}` : 'ic';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return span;
}

// Keyed list reconciliation: reuses elements by key, so live updates don't flicker or lose scroll.
export function syncList(container, items, keyOf, create, update) {
  const existing = new Map();
  for (const el of [...container.children]) existing.set(el.dataset.key, el);
  const keep = new Set();
  let prev = null;
  for (const item of items) {
    const key = String(keyOf(item));
    keep.add(key);
    let el = existing.get(key);
    if (!el) {
      el = create(item);
      el.dataset.key = key;
    }
    update(el, item);
    const ref = prev ? prev.nextSibling : container.firstChild;
    if (el !== ref) container.insertBefore(el, ref);
    prev = el;
  }
  for (const [key, el] of existing) if (!keep.has(key)) el.remove();
}

// ---------- formatting (en-GB: 24 h clock, day/month dates) ----------

const nf1 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

export function fmtBytes(n) {
  if (!n || n < 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < units.length - 1) { n /= 1024; i++; }
  return `${(n >= 100 || i === 0 ? nf0 : nf1).format(n)} ${units[i]}`;
}

export const fmtSpeed = (n) => `${fmtBytes(n)}/s`;
export const fmtInt = (n) => nf0.format(n || 0);

export function fmtEta(sec) {
  if (sec == null || sec < 0 || sec >= 8640000) return '';
  if (sec < 60) return '< 1 min left';
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min left`;
  const hrs = Math.floor(m / 60);
  if (hrs < 24) return m % 60 ? `${hrs} h ${m % 60} min left` : `${hrs} h left`;
  return hrs % 24 ? `${Math.floor(hrs / 24)} d ${hrs % 24} h left` : `${Math.floor(hrs / 24)} d left`;
}

// Clock time a download should finish: "21:40", "tomorrow 08:15" or a date.
export function fmtFinish(sec) {
  if (sec == null || sec < 0 || sec >= 8640000) return '';
  const end = new Date(Date.now() + sec * 1000);
  const time = end.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  if (end.toDateString() === today.toDateString()) return time;
  if (end.toDateString() === tomorrow.toDateString()) return `tomorrow ${time}`;
  return `${end.toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' })} ${time}`;
}

export function fmtAge(unix) {
  if (!unix || unix < 0) return '';
  const d = (Date.now() / 1000 - unix) / 86400;
  if (d < 1) return 'today';
  if (d < 2) return 'yesterday';
  if (d < 14) return `${Math.floor(d)} d ago`;
  if (d < 60) return `${Math.floor(d / 7)} w ago`;
  if (d < 365) return `${Math.floor(d / 30)} mo ago`;
  return `${Math.floor(d / 365)} y ago`;
}

export function fmtDate(unix) {
  if (!unix || unix < 0) return '';
  const dt = new Date(unix * 1000);
  const days = (Date.now() - dt) / 86400000;
  if (days < 1 && dt.getDate() === new Date().getDate()) {
    return `today ${dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric', year: 'numeric' });
}

// ---------- toast ----------

let toastHost;
export function toast(message, { action, onAction, kind = '', ms = 3500 } = {}) {
  toastHost ||= document.body.appendChild(h('div', { class: 'toast-host', role: 'status', 'aria-live': 'polite' }));
  const el = h('div', { class: `toast ${kind}` },
    h('span', { text: message }),
    action && h('button', { class: 'toast-action', text: action, onclick: () => { onAction?.(); close(); } }));
  toastHost.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const timer = setTimeout(close, ms);
  function close() {
    clearTimeout(timer);
    el.classList.remove('in');
    setTimeout(() => el.remove(), 250);
  }
}

// ---------- bottom sheet / dialog ----------
// On phones the Android back button closes the open sheet instead of leaving the app.

const openSheets = [];
let ignorePops = 0; // history.back() calls we made ourselves when a sheet closed by button
window.addEventListener('popstate', () => {
  if (ignorePops > 0) { ignorePops--; return; }
  const top = openSheets[openSheets.length - 1];
  if (top) top.close(true);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openSheets.length) openSheets[openSheets.length - 1].close();
});

export function openSheet({ title, content, className = '' }) {
  const panel = h('div', { class: `sheet ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' },
    h('div', { class: 'sheet-grip' }),
    title && h('div', { class: 'sheet-head' },
      h('h2', { text: title }),
      h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => sheet.close() }, icon('x'))),
    h('div', { class: 'sheet-body' }, content));
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) sheet.close(); } }, panel);
  document.body.append(overlay);
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => overlay.classList.add('in'));
  history.pushState({ sheet: true }, '');

  const sheet = {
    el: panel,
    closed: false,
    onClose: null,
    close(fromPop = false) {
      if (sheet.closed) return;
      sheet.closed = true;
      openSheets.splice(openSheets.indexOf(sheet), 1);
      if (!fromPop) { ignorePops++; history.back(); }
      overlay.classList.remove('in');
      if (!openSheets.length) document.body.classList.remove('no-scroll');
      setTimeout(() => overlay.remove(), 250);
      sheet.onClose?.();
    },
  };
  openSheets.push(sheet);
  return sheet;
}

// Confirmation with any number of choices. Resolves with the chosen value, or null.
export function choose({ title, message, choices }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const content = h('div', { class: 'confirm' },
      message && h('p', { class: 'confirm-msg' }, message),
      h('div', { class: 'confirm-actions' },
        choices.map((c) => h('button', {
          class: `btn ${c.kind || ''}`,
          text: c.label,
          onclick: () => { finish(c.value); sheet.close(); },
        })),
        h('button', { class: 'btn ghost', text: 'Cancel', onclick: () => sheet.close() })));
    const sheet = openSheet({ title, content, className: 'sheet-small' });
    sheet.onClose = () => finish(null);
  });
}

export const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem('qbui.' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('qbui.' + key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};
