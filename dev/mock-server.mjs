// Mock qBittorrent WebAPI for developing the UI without a real qBittorrent.
// Run: node dev/mock-server.mjs [port]   (login: admin / test)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const port = Number(process.argv[2] || process.env.PORT || 5173);
const SID = 'mock-session';
const OUR_UI = '/config/downloads';
let altPath = OUR_UI;
let altEnabled = true; // false = qBittorrent's built-in WebUI, shown as a stand-in page

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

const categories = {
  Movies: { name: 'Movies', savePath: '/media/Movies' },
  'TV Shows': { name: 'TV Shows', savePath: '/media/TV Shows' },
  Other: { name: 'Other', savePath: '/media/Downloads' },
};

// Only freely shareable titles here (public domain, Creative Commons, Linux ISOs):
// the mock data ends up in the README screenshots.
const dirs = {
  '/media/Movies': ['Big Buck Bunny (2008)', 'Elephants Dream (2006)', 'Nosferatu (1922)', 'Sintel (2010)'],
  '/media/TV Shows': ['Bonanza', 'Pioneer One', 'The Beverly Hillbillies'],
  '/media/TV Shows/Pioneer One': ['Season 1'],
  '/media/TV Shows/The Beverly Hillbillies': ['Season 1', 'Season 2'],
  '/media/Downloads': ['incomplete', 'Linux ISO'],
};

const now = () => Math.floor(Date.now() / 1000);
let seq = 0;
const torrents = new Map();
function addTorrent(t) {
  const hash = (t.hash || `h${++seq}`.padEnd(40, '0'));
  torrents.set(hash, {
    hash, name: t.name, size: t.size, total_size: t.size, progress: t.progress ?? 0, dlspeed: 0, upspeed: 0,
    eta: 8640000, state: t.state || 'downloading', category: t.category || '', save_path: t.save_path || '/media/Downloads',
    added_on: t.added_on || now(), completion_on: t.completion_on ?? -1, num_seeds: 12, ratio: t.ratio ?? 0,
    _rate: t.rate ?? 0,
  });
}
addTorrent({ name: 'Pioneer.One.S01E04.720p.WEB.x264.AAC2.0', size: 1.4e9, progress: 0.42, category: 'TV Shows', save_path: '/media/TV Shows/Pioneer One/Season 1', rate: 0.0009 });
addTorrent({ name: 'Tears.of.Steel.2012.2160p.WEB.x265.10bit.HDR.DDP5.1', size: 18.6e9, progress: 0.08, category: 'Movies', save_path: '/media/Movies', rate: 0.00025 });
addTorrent({ name: 'Night.of.the.Living.Dead.1968.1080p.BluRay.x264.FLAC.2.0', size: 7.9e9, progress: 0.13, category: 'Movies', state: 'stalledDL', save_path: '/media/Movies' });
addTorrent({ name: 'Ubuntu 24.04.1 Desktop amd64', size: 6.1e9, progress: 0.66, category: 'Other', state: 'stoppedDL' });
addTorrent({ name: 'The.Beverly.Hillbillies.S01.COMPLETE.480p.DVDRip.x264.AAC', size: 9.8e9, progress: 1, category: 'TV Shows', state: 'stalledUP', completion_on: now() - 3600 * 5, save_path: '/media/TV Shows/The Beverly Hillbillies/Season 1', ratio: 0.4 });
addTorrent({ name: 'Sintel.2010.1080p.BluRay.x264.DTS-HD.MA.5.1', size: 4.2e9, progress: 1, category: 'Movies', state: 'uploading', completion_on: now() - 86400 * 3, save_path: '/media/Movies', ratio: 1.2 });
addTorrent({ name: 'Big Buck Bunny (2008) [1080p] [5.1]', size: 0.9e9, progress: 1, category: 'Movies', state: 'stoppedUP', completion_on: now() - 86400 * 21, save_path: '/media/Movies', ratio: 2.1 });

let lastTick = Date.now();
function tick() {
  const dt = (Date.now() - lastTick) / 1000;
  lastTick = Date.now();
  for (const t of torrents.values()) {
    if (t.state === 'downloading' || t.state === 'metaDL') {
      t.state = 'downloading';
      t.progress = Math.min(1, t.progress + (t._rate || 0.003) * dt * (0.7 + Math.random() * 0.6));
      t.dlspeed = Math.round(t.size * (t._rate || 0.003) * (0.7 + Math.random() * 0.6));
      t.eta = t.dlspeed ? Math.round((1 - t.progress) * t.size / t.dlspeed) : 8640000;
      if (t.progress >= 1) { t.state = 'uploading'; t.completion_on = now(); t.dlspeed = 0; t.eta = 8640000; }
    } else {
      t.dlspeed = 0;
      t.upspeed = t.state === 'uploading' ? Math.round(200000 + Math.random() * 400000) : 0;
    }
  }
}

let rid = 0;
const removed = [];
function maindata(clientRid) {
  tick();
  rid++;
  const strip = (t) => { const { _rate, ...rest } = t; return rest; };
  const ts = Object.fromEntries([...torrents.values()].map((t) => [t.hash, strip(t)]));
  const server_state = {
    dl_info_speed: [...torrents.values()].reduce((a, t) => a + t.dlspeed, 0),
    up_info_speed: [...torrents.values()].reduce((a, t) => a + t.upspeed, 0),
    free_space_on_disk: 1.73e12, connection_status: 'connected',
  };
  if (!clientRid || clientRid === '0') {
    removed.length = 0;
    return { rid, full_update: true, torrents: ts, categories, server_state };
  }
  // Partial update: only fields that change often, to exercise the merge logic in the UI.
  const partial = {};
  for (const t of torrents.values()) partial[t.hash] = { progress: t.progress, dlspeed: t.dlspeed, upspeed: t.upspeed, eta: t.eta, state: t.state, completion_on: t.completion_on, name: t.name, size: t.size, category: t.category, save_path: t.save_path, added_on: t.added_on };
  const out = { rid, torrents: partial, server_state };
  if (removed.length) out.torrents_removed = removed.splice(0);
  return out;
}

// --- search ---
const searches = new Map();
let searchSeq = 0;
const QUALS = [
  '2160p.UHD.BluRay.x265.10bit.HDR.DTS-HD.MA.7.1', '1080p.BluRay.x264.DTS-HD.MA.5.1', '1080p.WEB-DL.DDP5.1.H.264',
  '1080p.WEBRip.x265.10bit.AAC5.1', '720p.BluRay.x264', '720p.WEBRip.x264.AAC', '1080p.WEB.x264.FLAC.2.0', '2160p.WEB-DL.DV.HDR10.HEVC',
  'DVDRip.XviD', '1080p.WEB-DL.DDP5.1.H.264',
];
// Release years of the freely shareable titles used in the README screenshots
const YEARS = {
  'big buck bunny': 2008, sintel: 2010, 'tears of steel': 2012, 'elephants dream': 2006, 'cosmos laundromat': 2015,
  'night of the living dead': 1968, nosferatu: 1922, metropolis: 1927, 'sita sings the blues': 2008,
};
function makeResults(pattern, category) {
  const small = new Set(['of', 'the', 'a', 'an', 'and', 'in', 'on', 'to']);
  const base = pattern.trim().split(/\s+/)
    .map((w, i) => (i > 0 && small.has(w.toLowerCase()) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1)))
    .join('.');
  const year = YEARS[pattern.trim().toLowerCase()] || 2010;
  const out = [];
  const tv = category === 'tv' || /pioneer|hillbillies|bonanza/i.test(pattern);
  for (let i = 0; i < 34; i++) {
    const q = QUALS[i % QUALS.length];
    let name;
    if (tv) {
      const s = /pioneer/i.test(pattern) ? 1 : 1 + (i % 2); // Pioneer One has a single season
      name = i % 4 === 0 ? `${base}.S0${s}.COMPLETE.${q}` : `${base}.S0${s}E${String(1 + (i % 6)).padStart(2, '0')}.${q}`;
    } else {
      // every 7th name in the "[ site ] - Title (year) …" style, to exercise the name cleanup
      name = i % 7 === 3 ? `[ example.org ] - ${base.replace(/\./g, ' ')} (${year}) ${q.replace(/\./g, ' ')}` : `${base}.${year}.${q}`;
    }
    const seeds = i % 6 === 5 ? 0 : Math.round(3000 / (1 + i * 0.8) * Math.random());
    out.push({
      fileName: name, fileUrl: `magnet:?xt=urn:btih:${String(i).padStart(40, 'a')}&dn=${encodeURIComponent(name)}`,
      fileSize: Math.round((q.startsWith('2160') ? 40e9 : q.startsWith('1080') ? 6e9 : 1.5e9) * (0.5 + Math.random())),
      nbSeeders: seeds, nbLeechers: Math.round(seeds / 3), engineName: ['example', 'sample', 'demo', 'test'][i % 4],
      siteUrl: 'https://example.org', descrLink: `https://example.org/t/${i}`, pubDate: now() - Math.round(Math.random() * 86400 * 900),
    });
  }
  // a duplicate with fewer seeders, to check dedupe
  out.push({ ...out[1], nbSeeders: 1, engineName: 'demo' });
  return out;
}

function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && body !== null && !Buffer.isBuffer(body);
  res.writeHead(status, { 'Content-Type': isObj ? 'application/json' : 'text/plain; charset=utf-8', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('application/x-www-form-urlencoded')) return resolve(Object.fromEntries(new URLSearchParams(data)));
      if (ct.includes('multipart/form-data')) {
        const out = {};
        for (const m of data.matchAll(/name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n--/g)) out[m[1]] = m[2];
        return resolve(out);
      }
      resolve({});
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  if (p.startsWith('/api/v2/')) {
    const ep = p.slice('/api/v2/'.length);
    const body = req.method === 'POST' ? await readBody(req) : {};
    const q = { ...Object.fromEntries(url.searchParams), ...body };
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 120));

    if (ep === 'auth/login') {
      // behaves like qBittorrent 5.3+: 204 on success, 401 on wrong credentials
      if (q.username === 'admin' && q.password === 'test') {
        res.writeHead(204, { 'Set-Cookie': `SID=${SID}; HttpOnly; Path=/; SameSite=Strict` });
        return res.end();
      }
      return send(res, 401, 'Unauthorized');
    }
    const authed = (req.headers.cookie || '').includes(`SID=${SID}`);
    if (!authed) return send(res, 403, 'Forbidden');

    switch (ep) {
      case 'auth/logout': return send(res, 200, '', { 'Set-Cookie': 'SID=; Path=/; Max-Age=0' });
      case 'app/version': return send(res, 200, 'v5.1.2');
      case 'app/webapiVersion': return send(res, 200, '2.11.4');
      case 'app/preferences': return send(res, 200, { save_path: '/media/Downloads', temp_path: '/media/Downloads/incomplete', alternative_webui_enabled: altEnabled, alternative_webui_path: altPath });
      case 'app/setPreferences': { const prefs = JSON.parse(q.json || '{}'); if (prefs.alternative_webui_path) altPath = prefs.alternative_webui_path; if ('alternative_webui_enabled' in prefs) altEnabled = !!prefs.alternative_webui_enabled; console.log('setPreferences', prefs); return send(res, 200, ''); }
      case 'app/getDirectoryContent': {
        const d = (q.dirPath || '').replace(/\/+$/, '');
        if (!(d in dirs)) return send(res, d.startsWith('/media') ? 200 : 400, d.startsWith('/media') ? [] : 'Invalid path');
        return send(res, 200, dirs[d].map((n) => `${d}/${n}`));
      }
      case 'sync/maindata': return send(res, 200, maindata(q.rid));
      case 'torrents/categories': return send(res, 200, categories);
      case 'torrents/add': {
        const name = decodeURIComponent((q.urls.match(/dn=([^&]+)/) || [])[1] || 'Novi torrent');
        const sp = q.savepath || categories[q.category]?.savePath || '/media/Downloads';
        if (q.savepath) { (dirs[path.posix.dirname(sp)] ||= []); const leaf = path.posix.basename(sp); if (!dirs[path.posix.dirname(sp)].includes(leaf)) dirs[path.posix.dirname(sp)].push(leaf); }
        addTorrent({ name, size: 2e9 + Math.random() * 6e9, progress: 0, category: q.category, state: 'metaDL', save_path: sp, rate: 0.0008 });
        console.log('add', { category: q.category, savepath: q.savepath, autoTMM: q.autoTMM });
        return send(res, 200, 'Ok.');
      }
      case 'torrents/delete': {
        for (const h of q.hashes.split('|')) { if (torrents.delete(h)) removed.push(h); }
        console.log('delete', q);
        return send(res, 200, '');
      }
      case 'torrents/stop': case 'torrents/start': {
        for (const h of q.hashes.split('|')) {
          const t = torrents.get(h);
          if (!t) continue;
          const done = t.progress >= 1;
          t.state = ep.endsWith('stop') ? (done ? 'stoppedUP' : 'stoppedDL') : (done ? 'uploading' : 'downloading');
        }
        return send(res, 200, '');
      }
      case 'search/plugins': return send(res, 200, ['example', 'sample', 'demo', 'test'].map((name) => ({ name, fullName: name, enabled: true, supportedCategories: [] })));
      case 'search/start': {
        const id = ++searchSeq;
        searches.set(id, { started: Date.now(), results: makeResults(q.pattern || '', q.category), stopped: false });
        return send(res, 200, { id });
      }
      case 'search/status': {
        const s = searches.get(Number(q.id));
        if (!s) return send(res, 404, 'Not found');
        return send(res, 200, [{ id: Number(q.id), status: s.stopped || Date.now() - s.started > 3500 ? 'Stopped' : 'Running', total: s.results.length }]);
      }
      case 'search/results': {
        const s = searches.get(Number(q.id));
        if (!s) return send(res, 404, 'Not found');
        const elapsed = Date.now() - s.started;
        const done = s.stopped || elapsed > 3500;
        const available = done ? s.results.length : Math.floor(s.results.length * Math.min(1, elapsed / 3500));
        const offset = Number(q.offset || 0);
        const limit = Number(q.limit || 500);
        return send(res, 200, { results: s.results.slice(offset, Math.min(available, offset + limit)), status: done ? 'Stopped' : 'Running', total: available });
      }
      case 'search/stop': { const s = searches.get(Number(q.id)); if (s) s.stopped = true; return send(res, 200, ''); }
      case 'search/delete': searches.delete(Number(q.id)); return send(res, 200, '');
      default: return send(res, 404, 'Not found');
    }
  }

  if (p === '/__restore') { altPath = OUR_UI; altEnabled = true; res.writeHead(302, { Location: '/' }); return res.end(); }
  if (!altEnabled || altPath !== OUR_UI) return send(res, 200, `<!DOCTYPE html><body style="font:16px system-ui;background:#111;color:#eee;padding:40px"><h1>qBittorrent built-in WebUI (mock)</h1><p>Alternative WebUI: ${altEnabled ? altPath : 'off'}.</p><p><a style="color:#ff8a3d" href="/__restore">Switch back to /config/downloads</a></p>`, { 'Content-Type': 'text/html; charset=utf-8' });
  // static files, like qBittorrent serves an alternative WebUI's public folder
  let file = path.join(root, decodeURIComponent(p === '/' ? '/index.html' : p));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'Not found');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, () => console.log(`Mock qBittorrent on http://localhost:${port}  (admin / test)`));
