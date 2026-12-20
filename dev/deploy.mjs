// Copies public/ to the folder qBittorrent serves, stamping a version into every asset URL.
// qBittorrent sends JS/CSS with "cache-control: max-age=43200", so without a new URL per deploy
// browsers keep running the old code for up to 12 hours.
//
// Run: node dev/deploy.mjs <target public folder>
//   e.g. node dev/deploy.mjs \\nas\docker\qbittorrent\downloads\public
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const target = process.argv[2];
if (!target) {
  console.error('Usage: node dev/deploy.mjs <target public folder>');
  process.exit(1);
}
if (!fs.existsSync(path.dirname(path.resolve(target)))) {
  console.error(`Parent folder of ${target} does not exist.`);
  process.exit(1);
}

const d = new Date();
const pad = (n) => String(n).padStart(2, '0');
const version = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
const STAMPED = new Set(['.html', '.js', '.css', '.json']);

let copied = 0;
const shipped = new Set();
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const from = path.join(dir, entry.name);
    const rel = path.relative(src, from);
    const to = path.join(target, rel);
    if (entry.isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      walk(from);
      continue;
    }
    shipped.add(rel);
    if (STAMPED.has(path.extname(entry.name))) {
      let text = fs.readFileSync(from, 'utf8').replaceAll('?v=dev', `?v=${version}`);
      if (entry.name === 'sw.js') text = text.replace("const VERSION = 'dev';", `const VERSION = '${version}';`);
      fs.writeFileSync(to, text);
    } else {
      fs.copyFileSync(from, to);
    }
    copied++;
  }
}

fs.mkdirSync(target, { recursive: true });
walk(src);

// files left in the target that public/ no longer has
const stale = [];
(function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) scan(full);
    else if (!shipped.has(path.relative(target, full))) stale.push(path.relative(target, full));
  }
})(target);

console.log(`Deployed ${copied} files to ${target} as version ${version}.`);
if (stale.length) console.log(`Not in public/ (left untouched): ${stale.join(', ')}`);
