# CLAUDE.md

DC Download is an alternative WebUI for qBittorrent: a dark, mobile-first PWA for searching (via qBittorrent search plugins), downloading into a chosen category/subfolder, and managing downloads.

## Ground rules

- **No build step, no dependencies.** `public/` is served as-is by qBittorrent: plain HTML, CSS and ES modules. Don't add npm packages, bundlers, frameworks, CDNs or web fonts.
- **Everything is in English**: UI text, docs, code and comments. Dates and numbers are formatted with `en-GB` (24-hour clock, day/month dates). The app name is **DC Download**.
- Keep it simple and readable for phones: few fields, no clutter. The user wants search to be the clearest part.
- Palette: dark theme, orange accent (`--accent` / `--accent-2` in `public/app.css`). Tag colours: episodes green, quality orange, audio blue, CAM red.
- **Mock data and screenshots use only freely shareable titles**: public domain (e.g. *Night of the Living Dead*, *Nosferatu*), Creative Commons (Blender open movies, *Pioneer One*) or Linux ISOs. Never real copyrighted films/series, real scene group tags or real torrent site names in mock data, examples, docs or screenshots.
- Avoid JS syntax that older Safari can't parse (e.g. regex lookbehind `(?<=` / `(?<!`): one parse error stops the whole module graph. `public/boot-check.js` shows an error instead of a blank page if that happens.

## Layout

- `public/index.html`: shell; loads `boot-check.js` (classic script) and `js/app.js` (module).
- `public/js/app.js`: login, nav, polling of `sync/maindata` (incremental merge by `rid`).
- `public/js/search.js`: search lifecycle (`search/start` → poll `search/results` → stop/delete), result list, *Download* sheet with folder picker and suggestions.
- `public/js/downloads.js`: active list and history (history = `progress >= 1`).
- `public/js/names.js`: release-name parsing (title, year, extra text, tags incl. audio). Test it on real release names when changing.
- `public/js/settings.js`: after consent, switches qBittorrent to its built-in WebUI for settings (`app/setPreferences` → `alternative_webui_enabled: false`; the path stays saved, so switching back is one checkbox).
- `public/js/api.js`: all WebAPI calls. `public/js/ui.js`: `h()` DOM helper, icons (inline SVG), keyed `syncList`, formatting, sheet, toast, `store` (localStorage, prefix `qbui.`).
- `public/sw.js`: network-first service worker; never touches `/api/`; its cache name comes from `VERSION`, which `dev/deploy.mjs` stamps.
- `dev/mock-server.mjs`: fake qBittorrent API + static server (login `admin` / `test`). Behaves like qBittorrent 5.3 (login 204/401).
- `dev/screenshots.mjs`: headless Edge/Chrome over the DevTools protocol; writes `docs/screenshots/*.png` for the README.
- `dev/deploy.mjs <target>`: copies `public/` to the target folder and stamps the version.

## qBittorrent API notes

- Target: qBittorrent 5.x (the user runs 5.3.1). Login: 5.3 returns **204** on success and **401** on wrong credentials; ≤5.1 returned 200 `Ok.` / `Fails.`. 403 = IP banned. Handle both.
- WebAPI ≥ 2.11 uses `torrents/stop` / `torrents/start` (older: `pause` / `resume`); `api.init()` picks by `app/webapiVersion`.
- State-changing endpoints are POST-only (`auth/*`, `torrents/add|delete|start|stop`, `search/start|stop|delete`, `app/setPreferences`); reads accept GET.
- `app/getDirectoryContent?dirPath=…&mode=dirs` lists subfolders as full paths; 404 if the folder doesn't exist yet.
- Adding into a chosen subfolder needs `autoTMM=false` + `savepath`, otherwise the category path wins. In the category's own folder use `autoTMM=true`.
- The alternative WebUI folder must contain `public/` (qBittorrent serves `public/` before login and falls back to it after). Alt UIs get no CSP from qBittorrent.

## Run and check

```
node dev/mock-server.mjs 5181     # http://localhost:5181, admin / test
node dev/screenshots.mjs          # refresh README screenshots
```

Check UI changes in the browser on a phone-sized viewport (375–390 px) and on desktop. There are no automated tests; at least run `node --check` on changed JS files.

## Deploy

qBittorrent runs in Docker on a NAS (linuxserver image, `/config` = `docker/qbittorrent`). Deploy with `node dev/deploy.mjs <NAS share>\docker\qbittorrent\downloads\public` (served as `/config/downloads`). Never copy `public/` by hand: the files would keep `?v=dev` and browsers would keep stale code. The app is reached over HTTPS behind Nginx Proxy Manager.

The actual NAS address, deploy path and public URL are in `CLAUDE.local.md` (not committed). Keep host names, IP addresses and domains out of committed files.
