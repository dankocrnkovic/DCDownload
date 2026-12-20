// Downloads view: active downloads and history (completed), with pause/resume and removal.
import { api } from './api.js?v=dev';
import { h, icon, setText, setClass, syncList, fmtBytes, fmtSpeed, fmtEta, fmtFinish, fmtDate, choose, toast, store } from './ui.js?v=dev';
import { parseName } from './names.js?v=dev';

const STATE_LABEL = {
  downloading: 'Downloading', forcedDL: 'Downloading',
  metaDL: 'Fetching metadata', forcedMetaDL: 'Fetching metadata',
  stalledDL: 'Stalled', queuedDL: 'Queued',
  pausedDL: 'Paused', stoppedDL: 'Paused',
  checkingDL: 'Checking', checkingUP: 'Checking', checkingResumeData: 'Checking',
  moving: 'Moving', error: 'Error', missingFiles: 'Missing files',
  uploading: 'Seeding', forcedUP: 'Seeding', stalledUP: 'Completed', queuedUP: 'Completed',
  pausedUP: 'Completed', stoppedUP: 'Completed',
};

const isStopped = (t) => /^(paused|stopped)/.test(t.state);
const isError = (t) => t.state === 'error' || t.state === 'missingFiles';
const isDone = (t) => t.progress >= 1;

export function createDownloadsView(state) {
  let tab = store.get('dlTab', 'active');

  const speedDl = h('span', { class: 'stat' });
  const speedUp = h('span', { class: 'stat' });
  const free = h('span', { class: 'stat' });
  const activeCount = h('span', { class: 'count' });
  const historyCount = h('span', { class: 'count' });

  const tabActive = h('button', { class: 'seg-btn', onclick: () => setTab('active') }, 'Active', activeCount);
  const tabHistory = h('button', { class: 'seg-btn', onclick: () => setTab('history') }, 'History', historyCount);
  const clearBtn = h('button', { class: 'link-btn', onclick: clearHistory }, icon('trash'), 'Clear history');

  const list = h('div', { class: 'list' });
  const empty = h('div', { class: 'empty' });

  const el = h('section', { class: 'view view-downloads' },
    h('div', { class: 'view-head' },
      h('h1', { text: 'Downloads' }),
      h('div', { class: 'stats' },
        h('span', { class: 'stat-wrap' }, icon('down', 'sm'), speedDl),
        h('span', { class: 'stat-wrap' }, icon('up', 'sm'), speedUp),
        h('span', { class: 'stat-wrap' }, icon('disk', 'sm'), free))),
    h('div', { class: 'toolbar' },
      h('div', { class: 'seg', role: 'tablist' }, tabActive, tabHistory),
      clearBtn),
    list,
    empty);

  function setTab(t) {
    tab = t;
    store.set('dlTab', t);
    list.replaceChildren();
    render();
    window.scrollTo({ top: 0 });
  }

  function createRow(t) {
    const r = {};
    const row = h('article', { class: 'card torrent' },
      h('div', { class: 't-main' },
        r.name = h('div', { class: 't-name' }),
        r.meta = h('div', { class: 't-meta' },
          r.tags = h('span', { class: 'tags' }),
          r.cat = h('span', { class: 'chip' }),
          r.state = h('span', { class: 't-state' }),
          r.size = h('span', { class: 't-size' })),
        r.bar = h('div', { class: 'bar' }, r.fill = h('i')),
        r.sub = h('div', { class: 't-sub' },
          h('span', { class: 't-left' },
            r.pct = h('span', { class: 'pct' }),
            r.eta = h('span', { class: 'eta' })),
          h('span', { class: 't-right' },
            r.speed = h('span'),
            r.finish = h('span', { class: 'finish' })))),
      h('div', { class: 't-actions' },
        r.toggle = h('button', { class: 'icon-btn', onclick: () => toggle(row._t) }),
        h('button', { class: 'icon-btn danger-hover', 'aria-label': 'Remove', onclick: () => remove(row._t) }, icon('trash'))));
    row._r = r;
    return row;
  }

  function updateRow(row, t) {
    row._t = t;
    const r = row._r;
    const done = isDone(t);
    if (row._name !== t.name) {
      row._name = t.name;
      const p = parseName(t.name);
      setText(r.name, p.title);
      r.name.title = t.name;
      r.tags.replaceChildren(...p.tags.map((x) => h('span', { class: `tag ${x.kind}`, text: x.text })));
    }
    setText(r.cat, t.category || 'No category');
    setClass(r.cat, 'muted', !t.category);
    setText(r.state, STATE_LABEL[t.state] || t.state);
    r.state.className = `t-state s-${stateClass(t)}`;

    if (done) {
      setText(r.size, `${fmtBytes(t.size)} · ${fmtDate(t.completion_on)}`);
      r.bar.hidden = true;
      r.sub.hidden = true;
      r.toggle.hidden = true;
    } else {
      setText(r.size, `${fmtBytes(t.size * t.progress)} of ${fmtBytes(t.size)}`);
      r.bar.hidden = false;
      r.sub.hidden = false;
      r.fill.style.width = `${(t.progress * 100).toFixed(1)}%`;
      setClass(r.bar, 'paused', isStopped(t));
      setClass(r.bar, 'err', isError(t));
      setText(r.pct, `${Math.floor(t.progress * 1000) / 10}%`);
      setText(r.speed, t.dlspeed > 0 ? `↓ ${fmtSpeed(t.dlspeed)}` : '');
      // qBittorrent reports 8640000 s when it can't estimate (no peers, queued, fetching metadata)
      const known = t.eta > 0 && t.eta < 8640000;
      const busy = isStopped(t) || isError(t) || /^(checking|moving)/.test(t.state);
      setText(r.eta, busy ? '' : known ? fmtEta(t.eta) : 'time unknown');
      setClass(r.eta, 'unknown', !known);
      setText(r.finish, !busy && known ? `done ~${fmtFinish(t.eta)}` : '');
      r.toggle.hidden = false;
      const stopped = isStopped(t);
      if (r.toggle.dataset.mode !== (stopped ? 'play' : 'pause')) {
        r.toggle.dataset.mode = stopped ? 'play' : 'pause';
        r.toggle.replaceChildren(icon(stopped ? 'play' : 'pause'));
        r.toggle.setAttribute('aria-label', stopped ? 'Resume' : 'Pause');
      }
    }
    setClass(row, 'is-stopped', isStopped(t) && !done);
  }

  function stateClass(t) {
    if (isError(t)) return 'err';
    if (isDone(t)) return t.upspeed > 0 ? 'seed' : 'done';
    if (isStopped(t)) return 'paused';
    if (t.state === 'stalledDL' || t.state.startsWith('queued')) return 'wait';
    return 'active';
  }

  async function toggle(t) {
    try {
      if (isStopped(t)) await api.start([t.hash]);
      else await api.stop([t.hash]);
      state.refresh();
    } catch (e) {
      toast(`Failed: ${e.message}`, { kind: 'bad' });
    }
  }

  async function remove(t) {
    const done = isDone(t);
    const choice = await choose(done ? {
      title: 'Remove from history?',
      message: [h('strong', { text: parseName(t.name).title }), h('br'), 'The files stay on disk and in your Plex library.'],
      choices: [
        { label: 'Remove from history', value: 'keep', kind: 'primary' },
        { label: 'Also delete the files from disk', value: 'files', kind: 'danger' },
      ],
    } : {
      title: 'Cancel this download?',
      message: [h('strong', { text: parseName(t.name).title })],
      choices: [
        { label: 'Cancel and delete downloaded data', value: 'files', kind: 'danger' },
        { label: 'Cancel, keep downloaded data', value: 'keep' },
      ],
    });
    if (!choice) return;
    try {
      await api.remove([t.hash], choice === 'files');
      state.torrents.delete(t.hash);
      render();
      toast(choice === 'files' ? 'Deleted together with its files' : done ? 'Removed from history' : 'Download cancelled');
    } catch (e) {
      toast(`Failed: ${e.message}`, { kind: 'bad' });
    }
  }

  async function clearHistory() {
    const items = [...state.torrents.values()].filter(isDone);
    if (!items.length) return;
    const choice = await choose({
      title: 'Clear history?',
      message: `${items.length} ${items.length === 1 ? 'item' : 'items'} will be removed from the list. The files stay on disk.`,
      choices: [{ label: 'Clear history', value: 'yes', kind: 'primary' }],
    });
    if (!choice) return;
    try {
      await api.remove(items.map((t) => t.hash), false);
      for (const t of items) state.torrents.delete(t.hash);
      render();
      toast('History cleared');
    } catch (e) {
      toast(`Failed: ${e.message}`, { kind: 'bad' });
    }
  }

  function render() {
    const all = [...state.torrents.values()];
    const active = all.filter((t) => !isDone(t)).sort((a, b) => b.added_on - a.added_on);
    const history = all.filter(isDone).sort((a, b) => (b.completion_on || 0) - (a.completion_on || 0));
    const s = state.server || {};

    setText(speedDl, fmtSpeed(s.dl_info_speed || 0));
    setText(speedUp, fmtSpeed(s.up_info_speed || 0));
    setText(free, s.free_space_on_disk != null ? `${fmtBytes(s.free_space_on_disk)} free` : '');
    setText(activeCount, active.length || '');
    setText(historyCount, history.length || '');
    tabActive.setAttribute('aria-selected', tab === 'active');
    tabHistory.setAttribute('aria-selected', tab === 'history');
    clearBtn.hidden = tab !== 'history' || !history.length;

    const items = tab === 'active' ? active : history;
    syncList(list, items, (t) => t.hash, createRow, updateRow);

    empty.hidden = items.length > 0;
    if (!items.length) {
      empty.replaceChildren(
        icon(tab === 'active' ? 'download' : 'history', 'xl'),
        h('p', { text: tab === 'active' ? 'Nothing is downloading right now.' : 'History is empty.' }),
        tab === 'active' && h('button', { class: 'btn primary', onclick: () => state.go('search') }, icon('search'), 'Search'));
    }
  }

  return { el, render, activeCount: () => [...state.torrents.values()].filter((t) => !isDone(t)).length };
}
