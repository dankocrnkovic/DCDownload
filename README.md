# DC Download

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/dankocrnkovic)

A simple, modern, dark-themed, mobile-first interface for **qBittorrent**, installable as an app (PWA).
It runs as qBittorrent's *alternative WebUI*, so it needs no extra container or server.

<p>
  <img src="docs/screenshots/mobile-search.png" width="240" alt="Search">
  <img src="docs/screenshots/mobile-download.png" width="240" alt="Choosing a download folder">
  <img src="docs/screenshots/mobile-downloads.png" width="240" alt="Active downloads">
</p>

## Features

**Search**
- Searches through qBittorrent's search plugins, filtered by All, Movies or TV shows.
- Readable titles: `Pioneer.One.S01E04.720p.WEB.x264.AAC2.0` is shown as **Pioneer One** with the tags `S01E04` `720p` `AAC 2.0`.
- Tags for episode or season, resolution (4K, 1080p, 720p, SD), HDR, HEVC and audio (Atmos, TrueHD, DTS-HD, DD+, AAC…), plus a **CAM** warning.
- Results without seeders and duplicates are hidden. Sort by seeders, size or date, with a list of recent searches.

**Download**
- Pick a category (Movies, TV shows, Other) and a **subfolder** inside it.
- For TV shows it suggests the show's folder and season, e.g. `TV Shows / Pioneer One / Season 1`.
- Create a new folder with the name already filled in, e.g. "Night of the Living Dead (1968)".

**Downloads**
- Active: percentage, time left, estimated finish time, speed, pause and resume.
- History: finished downloads. Removing an item from the history **keeps the files**; deleting them from disk is a separate option.

**Other**
- PWA: install it on a phone or computer, with an icon on the home screen.
- A **Settings** button switches to qBittorrent's built-in WebUI for editing settings, with instructions on how to switch back.

<p>
  <img src="docs/screenshots/desktop-search.png" width="720" alt="Search on desktop">
</p>

<p>
  <img src="docs/screenshots/mobile-history.png" width="240" alt="Download history">
  <img src="docs/screenshots/desktop-settings.png" width="480" alt="Switching to the built-in WebUI for settings">
</p>

## Requirements

- qBittorrent **5.0 or newer** with the WebUI enabled. Tested against the WebAPI of 5.1 and 5.3. Folder browsing uses `app/getDirectoryContent`, available since 5.0.
- For search: search plugins installed and Python available (the linuxserver image includes it).
- For installing as a PWA: access over **HTTPS**, e.g. behind Nginx Proxy Manager.
- Categories in qBittorrent with save paths, e.g. `Movies` → `/media/Movies`, `TV Shows` → `/media/TV Shows`, `Other` → `/media/Downloads`. The category buttons and the folder list come from these.

## Installation

1. Deploy the `public` folder into qBittorrent's config folder so that you get `<config>/downloads/public/index.html`:
   ```
   node dev/deploy.mjs <config>/downloads/public
   ```
   For the linuxserver container that is e.g. `docker/qbittorrent/downloads/public` on the NAS.
2. In qBittorrent: **Options → Web UI → Use alternative WebUI**, path `/config/downloads`, then **Save**.
3. Reload the page and sign in with your qBittorrent WebUI username and password.
4. On a phone: Chrome → ⋮ → *Install app*, or Safari → Share → *Add to Home Screen*.

**Switching back to another interface:** use the *Settings* button in the app, or set `WebUI\AlternativeUIEnabled=false` in `qBittorrent.conf` while the container is stopped.

**Updating:** run `dev/deploy.mjs` again. It stamps a new version into every file URL, because qBittorrent lets browsers cache scripts and styles for 12 hours; with new URLs, browsers and the installed app load the new version on the next page load.

## Development

No build step and no dependencies: `public/` is plain HTML, CSS and JavaScript (ES modules). You only need Node.js 18+.

```
node dev/mock-server.mjs 5181
```

Starts a fake qBittorrent API at `http://localhost:5181` (sign in with `admin` / `test`), with progressing downloads, search, categories and folders.

| File | Contents |
|---|---|
| `public/js/app.js` | sign-in, navigation, sync with qBittorrent (`sync/maindata`) |
| `public/js/search.js` | search and the *Download* sheet with the folder picker |
| `public/js/downloads.js` | active downloads and history |
| `public/js/names.js` | readable titles and tags from release names |
| `public/js/settings.js` | switching to the built-in WebUI for settings |
| `public/js/api.js` | qBittorrent WebAPI v2 |
| `public/js/ui.js` | DOM helpers, icons, formatting, sheet and toast |
| `public/sw.js` | service worker (PWA) |

## Note

DC Download is only an interface for qBittorrent; it does not contain or provide any content. Use it to download content you have the right to download, such as public domain works, openly licensed media or Linux distributions.

## License

[MIT](LICENSE)
