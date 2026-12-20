// Takes the README screenshots: starts the mock server and a headless Edge/Chrome,
// clicks through the UI over the DevTools protocol and saves PNGs to docs/screenshots.
// Run: node dev/screenshots.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '..', 'docs', 'screenshots');
const PORT = 5199;
const DEBUG_PORT = 9333;
const BASE = `http://127.0.0.1:${PORT}/`;

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const browserPath = process.env.BROWSER || BROWSERS.find((p) => fs.existsSync(p));
if (!browserPath) throw new Error('No Chrome or Edge found; set BROWSER=path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    if (Date.now() > end) throw new Error('timeout');
    await sleep(200);
  }
}

// ---------- start mock server and browser ----------
const server = spawn(process.execPath, [path.join(here, 'mock-server.mjs'), String(PORT)], { stdio: 'ignore' });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-download-shots-'));
const browser = spawn(browserPath, [
  '--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--lang=hr', 'about:blank',
], { stdio: 'ignore' });

let ws;
try {
  await waitFor(() => fetch(BASE).then((r) => r.ok));
  const target = await waitFor(async () => {
    const list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((r) => r.json());
    return list.find((t) => t.type === 'page');
  });

  // ---------- minimal DevTools protocol client ----------
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    }
  };
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expr) => {
    const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const until = (expr, ms) => waitFor(() => run(expr), ms);

  async function viewport(width, height, mobile) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 3 : 1.5, mobile });
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  }
  async function shot(name) {
    await sleep(700); // let transitions settle
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(outDir, `${name}.png`), Buffer.from(data, 'base64'));
    console.log('saved', name);
  }
  async function open() {
    await cdp('Page.navigate', { url: BASE });
    await until(`document.readyState === 'complete' && !!document.querySelector('#app').childElementCount`);
  }
  async function search(q) {
    await run(`document.querySelector('.nav-btn').click()`);
    await run(`(() => { const i = document.querySelector('.searchbar input'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input')); document.querySelector('.searchbar').requestSubmit(); })()`);
    await until(`!document.querySelector('.progress.on') && document.querySelectorAll('.result').length > 5`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  await cdp('Page.enable');
  await cdp('Runtime.enable');

  // fresh state and login (mock: admin / test)
  await viewport(390, 844, true);
  await open();
  await run(`localStorage.clear(); fetch('api/v2/auth/login', { method: 'POST', body: new URLSearchParams({ username: 'admin', password: 'test' }) }).then((r) => r.status)`);
  await run(`localStorage.setItem('qbui.view', '"search"'); localStorage.setItem('qbui.recent', '["sintel","nosferatu"]')`);
  await open();
  await sleep(1500);

  // 1. search results on a phone
  await search('pioneer one');
  await shot('mobile-search');

  // 2. download sheet with folder picker and suggestion
  await run(`document.querySelector('.result').click()`);
  await until(`document.querySelectorAll('.crumb').length >= 3`);
  await shot('mobile-download');
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await sleep(500);

  // 3. active downloads
  await run(`document.querySelectorAll('.nav-btn')[1].click()`);
  await sleep(2500);
  await shot('mobile-downloads');

  // 4. history
  await run(`document.querySelectorAll('.view-downloads .seg-btn')[1].click()`);
  await sleep(800);
  await shot('mobile-history');
  await run(`document.querySelectorAll('.view-downloads .seg-btn')[0].click()`);

  // 5. desktop search
  await viewport(1280, 820, false);
  await search('night of the living dead');
  await shot('desktop-search');

  // 6. settings dialog on desktop
  await run(`document.querySelector('.top-actions .icon-btn').click()`);
  await sleep(600);
  await shot('desktop-settings');
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  browser.kill();
  server.kill();
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* browser may still hold files */ }
}
