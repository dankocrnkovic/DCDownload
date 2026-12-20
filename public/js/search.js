// Search view: qBittorrent search plugins, readable results, and a download sheet with a folder picker.
import { api, AuthError } from './api.js?v=dev';
import { h, icon, setText, setClass, syncList, fmtBytes, fmtInt, fmtAge, openSheet, toast, store } from './ui.js?v=dev';
import { parseName, normalize, folderName } from './names.js?v=dev';

const SEARCH_CATS = [
  { id: 'all', label: 'All' },
  { id: 'movies', label: 'Movies' },
  { id: 'tv', label: 'TV shows' },
];
const SORTS = [
  { id: 'seeds', label: 'Most seeders' },
  { id: 'size', label: 'Largest' },
  { id: 'date', label: 'Newest' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createSearchView(state) {
  let searchCat = store.get('searchCat', 'all');
  let sort = store.get('sort', 'seeds');
  let recent = store.get('recent', []);
  let showDead = false;
  let token = 0;
  let current = null; // { id, query, running, results: Map }
  let pluginsChecked = false;
  let pluginCount = null;
  const added = new Set();

  // ---------- layout ----------
  const input = h('input', {
    type: 'search', placeholder: 'Movie or TV show…', autocomplete: 'off', autocapitalize: 'off',
    spellcheck: false, enterkeyhint: 'search', 'aria-label': 'Search term',
    oninput: () => { clearBtn.hidden = !input.value; },
  });
  const clearBtn = h('button', { type: 'button', class: 'icon-btn clear', 'aria-label': 'Clear', hidden: true,
    onclick: () => { input.value = ''; clearBtn.hidden = true; input.focus(); } }, icon('x'));
  const form = h('form', { class: 'searchbar', role: 'search', onsubmit: (e) => { e.preventDefault(); start(input.value); } },
    icon('search', 'lead'), input, clearBtn,
    h('button', { class: 'btn primary go', type: 'submit' }, 'Search'));

  const catBtns = SEARCH_CATS.map((c) => h('button', { class: 'chip-btn', onclick: () => setSearchCat(c.id) }, c.label));
  const sortSel = h('select', { class: 'select', 'aria-label': 'Sort', onchange: () => { sort = sortSel.value; store.set('sort', sort); renderResults(); } },
    SORTS.map((s) => h('option', { value: s.id, text: s.label })));
  sortSel.value = sort;
  catBtns.forEach((b, i) => b.setAttribute('aria-pressed', SEARCH_CATS[i].id === searchCat));

  const progress = h('div', { class: 'progress' });
  const countEl = h('span', { class: 'r-count' });
  const resultsHead = h('div', { class: 'results-head' }, countEl, sortSel);
  const list = h('div', { class: 'list results' });
  const deadBtn = h('button', { class: 'link-btn center', onclick: () => { showDead = !showDead; renderResults(); } });
  const hint = h('div', { class: 'hint' });

  const el = h('section', { class: 'view view-search' },
    h('div', { class: 'search-top' },
      form,
      h('div', { class: 'chips' }, catBtns),
      progress),
    resultsHead,
    list,
    deadBtn,
    hint);

  function setSearchCat(id) {
    searchCat = id;
    store.set('searchCat', id);
    renderChips();
    if (current?.query) start(current.query);
  }

  function renderChips() {
    catBtns.forEach((b, i) => b.setAttribute('aria-pressed', SEARCH_CATS[i].id === searchCat));
  }

  // ---------- search lifecycle ----------
  async function start(query) {
    query = query.trim();
    if (!query) return;
    input.blur();
    const my = ++token;
    if (current?.id != null) {
      const old = current.id;
      api.searchStop(old).catch(() => {}).finally(() => api.searchDelete(old).catch(() => {}));
    }
    recent = [query, ...recent.filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(0, 8);
    store.set('recent', recent);
    showDead = false;
    current = { id: null, query, running: true, results: new Map(), error: null };
    list.replaceChildren();
    render();
    window.scrollTo({ top: 0 });

    try {
      const { id } = await api.searchStart(query, searchCat);
      if (my !== token) { api.searchDelete(id).catch(() => {}); return; }
      current.id = id;
      let offset = 0;
      const began = Date.now();
      for (;;) {
        const res = await api.searchResults(id, offset);
        if (my !== token) return;
        const batch = res.results || [];
        offset += batch.length;
        for (const r of batch) addResult(r);
        if (batch.length) renderResults();
        if (res.status === 'Stopped' && batch.length < 500) break;
        if (Date.now() - began > 90000) { api.searchStop(id).catch(() => {}); break; }
        await sleep(batch.length ? 400 : 900);
      }
    } catch (e) {
      if (my !== token) return;
      if (e instanceof AuthError) return state.authLost();
      current.error = e.message || 'Error';
    }
    if (my !== token) return;
    current.running = false;
    render();
  }

  function addResult(r) {
    const p = parseName(r.fileName);
    const key = `${normalize(r.fileName)}|${Math.round((r.fileSize || 0) / 1048576)}`;
    const prev = current.results.get(key);
    if (prev && prev.nbSeeders >= r.nbSeeders) return;
    current.results.set(key, { ...r, _p: p, _key: key });
  }

  // ---------- rendering ----------
  function render() {
    renderChips();
    setClass(progress, 'on', !!current?.running);
    renderResults();
  }

  function renderResults() {
    const all = current ? [...current.results.values()] : [];
    const alive = all.filter((r) => r.nbSeeders > 0);
    const dead = all.length - alive.length;
    const shown = (showDead ? all : alive).sort(comparator());

    syncList(list, shown, (r) => r._key, createResult, updateResult);

    resultsHead.hidden = !all.length;
    setText(countEl, all.length ? `${fmtInt(shown.length)} ${shown.length === 1 ? 'result' : 'results'}` : '');
    deadBtn.hidden = !dead || current?.running;
    setText(deadBtn, showDead ? 'Hide results without seeders' : `Show ${dead} more without seeders`);
    renderHint(all.length);
  }

  function renderHint(total) {
    hint.replaceChildren();
    if (current?.error) {
      hint.append(icon('alert', 'xl'), h('p', { text: `Search failed: ${current.error}` }));
    } else if (current && !current.running && !total) {
      hint.append(icon('search', 'xl'), h('p', { text: `No results for “${current.query}”.` }),
        h('p', { class: 'muted', text: searchCat !== 'all' ? 'Try “All” or a shorter search term.' : 'Try a shorter or different search term.' }));
    } else if (current?.running && !total) {
      hint.append(h('p', { class: 'muted', text: 'Searching…' }));
    } else if (!current) {
      if (pluginCount === 0) {
        hint.append(icon('alert', 'xl'), h('p', { text: 'No search plugins are enabled.' }),
          h('p', { class: 'muted', text: 'Add them in the built-in qBittorrent WebUI: Search tab → Search plugins…' }));
      } else {
        hint.append(icon('search', 'xl'), h('p', { class: 'muted', text: 'Type the name of a movie or TV show.' }));
      }
      if (recent.length) {
        hint.append(h('div', { class: 'recent' },
          h('div', { class: 'recent-head' }, h('span', { text: 'Recent' }),
            h('button', { class: 'link-btn', text: 'Clear', onclick: () => { recent = []; store.set('recent', []); renderHint(0); } })),
          h('div', { class: 'chips wrap' }, recent.map((q) => h('button', { class: 'chip-btn', text: q, onclick: () => { input.value = q; clearBtn.hidden = false; start(q); } })))));
      }
    }
    hint.hidden = !hint.childElementCount;
  }

  function comparator() {
    if (sort === 'size') return (a, b) => b.fileSize - a.fileSize;
    if (sort === 'date') return (a, b) => (b.pubDate || 0) - (a.pubDate || 0) || b.nbSeeders - a.nbSeeders;
    return (a, b) => b.nbSeeders - a.nbSeeders || b.fileSize - a.fileSize;
  }

  function createResult() {
    const x = {};
    const card = h('button', { class: 'card result', onclick: () => openDownload(card._r) },
      h('div', { class: 'r-body' },
        x.title = h('div', { class: 'r-title' }),
        x.extra = h('div', { class: 'r-extra' }),
        h('div', { class: 'r-meta' },
          x.tags = h('span', { class: 'tags' }),
          x.size = h('span', { class: 'r-size' }),
          x.seeds = h('span', { class: 'seeds' }, icon('seed', 'sm'), x.seedNum = h('span')),
          x.age = h('span', { class: 'r-age' }))),
      x.added = h('span', { class: 'added-badge', title: 'Added' }, icon('check')));
    card._x = x;
    return card;
  }

  function updateResult(card, r) {
    const x = card._x;
    if (card._r?._key !== r._key || !x.tags.childElementCount) {
      setText(x.title, r._p.title);
      setText(x.extra, r._p.extra);
      x.extra.hidden = !r._p.extra;
      card.title = r.fileName;
      x.tags.replaceChildren(...r._p.tags.map((t) => h('span', { class: `tag ${t.kind}`, text: t.text })));
    }
    card._r = r;
    setText(x.size, fmtBytes(r.fileSize));
    setText(x.seedNum, fmtInt(r.nbSeeders));
    x.seeds.className = `seeds ${r.nbSeeders >= 20 ? 'good' : r.nbSeeders >= 5 ? 'ok' : 'low'}`;
    setText(x.age, fmtAge(r.pubDate));
    x.age.hidden = !(r.pubDate > 0);
    x.added.hidden = !added.has(r.fileUrl);
    setClass(card, 'is-added', added.has(r.fileUrl));
  }

  // ---------- download sheet ----------
  function openDownload(r) {
    const cats = Object.values(state.categories || {}).sort((a, b) => catRank(a) - catRank(b) || a.name.localeCompare(b.name));
    const p = r._p;
    let cat = pickCategory(cats, r);
    let base = '';
    let cwd = '';
    let children = [];
    let loading = false;
    let isNew = false;
    let canBrowse = true;
    let loadToken = 0;

    const catBtns = cats.map((c) => h('button', { class: 'seg-btn', onclick: () => selectCat(c, true) }, c.name));
    const crumbs = h('div', { class: 'crumbs' });
    const suggestBox = h('div', { class: 'suggest' });
    const dirList = h('div', { class: 'dirs' });
    const newRow = h('div', { class: 'new-folder' });
    const destText = h('div', { class: 'dest' });
    const goBtn = h('button', { class: 'btn primary block', onclick: submit }, icon('download'), 'Download');

    const content = h('div', { class: 'dl' },
      h('div', { class: 'dl-title', text: p.title }),
      h('div', { class: 'dl-raw', text: r.fileName }),
      h('div', { class: 'r-meta' },
        h('span', { class: 'tags' }, p.tags.map((t) => h('span', { class: `tag ${t.kind}`, text: t.text }))),
        h('span', { text: fmtBytes(r.fileSize) }),
        h('span', { class: `seeds ${r.nbSeeders >= 20 ? 'good' : r.nbSeeders >= 5 ? 'ok' : 'low'}` }, icon('seed', 'sm'), fmtInt(r.nbSeeders)),
        r.pubDate > 0 && h('span', { text: fmtAge(r.pubDate) }),
        r.descrLink && h('a', { class: 'ext', href: r.descrLink, target: '_blank', rel: 'noopener noreferrer' }, r.engineName || 'page', icon('external', 'sm'))),
      cats.length
        ? [h('div', { class: 'label', text: 'Category' }), h('div', { class: 'seg full' }, catBtns)]
        : h('p', { class: 'muted', text: 'No categories in qBittorrent; saving to the default folder.' }),
      h('div', { class: 'label', text: 'Folder' }),
      h('div', { class: 'picker' }, crumbs, suggestBox, newRow, dirList),
      h('div', { class: 'dl-foot' }, destText, goBtn));

    const sheet = openSheet({ title: 'Download', content, className: 'sheet-dl' });

    if (cat) selectCat(cat, false);
    else { base = cwd = defaultSavePath(); loadDir(); }

    function selectCat(c, userAction) {
      cat = c;
      catBtns.forEach((b, i) => b.setAttribute('aria-selected', cats[i] === c));
      base = categoryPath(c);
      cwd = base;
      isNew = false;
      const auto = !userAction && kindOf(c) === 'tv';
      loadDir(auto);
    }

    async function loadDir(autoSuggest = false) {
      const my = ++loadToken;
      loading = true;
      children = [];
      renderPicker();
      if (!isNew && canBrowse) {
        try {
          const res = await api.dirs(cwd);
          if (my !== loadToken) return;
          if (res === null) canBrowse = false;
          else children = res.map((full) => full.split('/').pop()).filter((n) => n && !n.startsWith('.') && n !== 'incomplete')
            .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
        } catch (e) {
          if (e instanceof AuthError) { sheet.close(); return state.authLost(); }
        }
      }
      loading = false;
      if (autoSuggest) {
        const s = suggestion();
        // show folder first, then the season folder inside it (e.g. Pioneer One / Season 1)
        if (s) { cwd = join(cwd, s); return loadDir(p.season != null); }
      }
      renderPicker();
    }

    function suggestion() {
      if (!children.length) return null;
      if (cwd === base) {
        const t = normalize(p.baseTitle);
        let best = null;
        for (const name of children) {
          const n = normalize(name);
          if (n.length < 3) continue;
          if (t === n || t.startsWith(n + ' ') || (n.startsWith(t + ' ') && t.length >= 4)) {
            if (!best || n.length > normalize(best).length) best = name;
          }
        }
        return best;
      }
      if (p.season != null) {
        return children.find((name) => new RegExp(`^(season|sezona|s)\\s*0*${p.season}$`, 'i').test(name.trim())) || null;
      }
      return null;
    }

    function renderPicker() {
      // breadcrumbs: base folder name, then each subfolder
      const rel = cwd.slice(base.length).split('/').filter(Boolean);
      const parts = [{ name: base.split('/').pop() || base, path: base }];
      rel.forEach((seg, i) => parts.push({ name: seg, path: join(base, ...rel.slice(0, i + 1)) }));
      crumbs.replaceChildren(...parts.flatMap((part, i) => [
        i > 0 && icon('chevron', 'sm sep'),
        h('button', { class: `crumb ${i === parts.length - 1 ? 'current' : ''}`, onclick: () => { if (part.path !== cwd) { cwd = part.path; isNew = false; loadDir(); } } },
          i === 0 && icon('folder', 'sm'), part.name),
      ]).filter(Boolean));

      const s = !loading && suggestion();
      suggestBox.replaceChildren();
      if (s) {
        suggestBox.append(h('button', { class: 'suggest-btn', onclick: () => { cwd = join(cwd, s); loadDir(); } },
          icon('sparkle', 'sm'), h('span', { class: 'suggest-text' }, 'Suggested: ', h('strong', { text: s })), icon('chevron', 'sm')));
      }

      renderNewRow(false);

      if (loading) {
        dirList.replaceChildren(h('div', { class: 'dir muted' }, 'Loading…'));
      } else if (isNew) {
        dirList.replaceChildren(h('div', { class: 'dir muted' }, 'New folder – it is created when the download starts.'));
      } else if (!canBrowse) {
        dirList.replaceChildren(h('div', { class: 'dir muted' }, 'This qBittorrent version cannot list folders.'));
      } else if (!children.length) {
        dirList.replaceChildren(h('div', { class: 'dir muted' }, 'No subfolders.'));
      } else {
        dirList.replaceChildren(...children.map((name) => h('button', { class: `dir ${name === s ? 'is-suggested' : ''}`, onclick: () => { cwd = join(cwd, name); loadDir(); } },
          icon('folder'), h('span', { class: 'dir-name', text: name }), icon('chevron', 'sm'))));
      }

      const where = [base.split('/').pop(), ...rel].join(' / ');
      destText.replaceChildren(h('span', { class: 'muted', text: 'Saving to ' }), h('strong', { text: where }));
      goBtn.disabled = loading;
    }

    function renderNewRow(editing) {
      if (!editing) {
        newRow.replaceChildren(h('button', { class: 'dir add', onclick: () => renderNewRow(true) }, icon('folderPlus'), h('span', { class: 'dir-name', text: 'New folder…' })));
        return;
      }
      const field = h('input', { type: 'text', class: 'input', value: folderName(cwd === base ? p.title : (p.season != null ? `Season ${p.season}` : p.title)), 'aria-label': 'New folder name', enterkeyhint: 'done' });
      const ok = () => {
        const name = folderName(field.value);
        if (!name) return;
        cwd = join(cwd, name);
        isNew = !children.includes(name);
        if (isNew) renderPicker(); else loadDir();
      };
      field.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
      newRow.replaceChildren(h('div', { class: 'new-edit' }, icon('folderPlus'), field,
        h('button', { class: 'btn primary sm', onclick: ok }, 'Add'),
        h('button', { class: 'icon-btn', 'aria-label': 'Cancel', onclick: () => renderNewRow(false) }, icon('x'))));
      field.focus();
      field.select();
    }

    async function submit() {
      goBtn.disabled = true;
      const params = { urls: r.fileUrl };
      if (cat) params.category = cat.name;
      if (!cat || cwd !== base) {
        params.autoTMM = 'false';
        params.savepath = cwd;
      } else {
        params.autoTMM = 'true';
      }
      try {
        await api.add(params);
        added.add(r.fileUrl);
        if (cat) store.set('lastCat', cat.name);
        sheet.close();
        renderResults();
        state.refresh();
        const rel = cwd.slice(base.length).split('/').filter(Boolean);
        toast(`Added to ${[base.split('/').pop(), ...rel].join(' / ')}`, { action: 'Show', onAction: () => state.go('downloads') });
      } catch (e) {
        goBtn.disabled = false;
        if (e instanceof AuthError) { sheet.close(); return state.authLost(); }
        toast(`Failed: ${e.message}`, { kind: 'bad' });
      }
    }
  }

  function defaultSavePath() {
    return trimSlash(state.prefs?.save_path || '/media/Downloads');
  }

  function categoryPath(c) {
    const def = defaultSavePath();
    const p = trimSlash((c.savePath || '').replace(/\\/g, '/'));
    if (!p) return join(def, c.name);
    if (p.startsWith('/') || /^[a-z]:/i.test(p)) return p;
    return join(def, p);
  }

  function pickCategory(cats, r) {
    if (!cats.length) return null;
    const tv = r._p.season != null || r._p.tags.some((t) => t.kind === 'ep');
    const want = tv ? 'tv' : searchCat === 'movies' ? 'movies' : searchCat === 'tv' ? 'tv' : null;
    if (want) {
      const c = cats.find((x) => kindOf(x) === want);
      if (c) return c;
    }
    const last = store.get('lastCat', null);
    return cats.find((x) => x.name === last) || cats.find((x) => kindOf(x) === 'movies') || cats[0];
  }

  function kindOf(c) {
    const s = `${c.name} ${c.savePath || ''}`;
    if (/serij|series|tv|show/i.test(s)) return 'tv';
    if (/film|movie/i.test(s)) return 'movies';
    return 'other';
  }

  function catRank(c) {
    return { movies: 0, tv: 1, other: 2 }[kindOf(c)];
  }

  return {
    el,
    render,
    async activate() {
      if (!current) setTimeout(() => { if (state.view === 'search' && !matchMedia('(pointer: coarse)').matches) input.focus(); }, 50);
      if (!pluginsChecked) {
        pluginsChecked = true;
        try {
          const plugins = await api.searchPlugins();
          pluginCount = plugins.filter((p) => p.enabled).length;
        } catch { /* ignore */ }
        renderResults();
      }
    },
  };
}

function trimSlash(p) {
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
}

function join(...parts) {
  return parts.filter(Boolean).join('/').replace(/\/{2,}/g, '/');
}
