// Opens every page of the built site in Chromium and fails on:
//   - uncaught script errors and console errors (CSP blocks show up here),
//   - requests to the site that fail or return 4xx/5xx,
//   - serious or critical accessibility problems found by axe that are
//     not already listed in a11y-baseline.json.
//
// a11y-baseline.json holds the problems the site had when this check was
// added, so the check blocks new problems without failing every pull
// request until the old ones are fixed:
//   "a11y":    page -> axe rule ids already failing there
//   "console": page -> text of console errors already known there, each
//              with the reason in "console_reasons"
// Fixing one and removing it from the baseline is always welcome. To
// rewrite the a11y part after fixes (the console part is kept):
//   node smoke.mjs ../../_site --update-baseline
//
// Pages that need a sign-in redirect to the login page; that is checked
// like any other page load.
//
// Usage: node tools/ci/smoke.mjs [_site] [--update-baseline]

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, readdirSync, writeFileSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || join(HERE, '../../_site'));
const UPDATE = process.argv.includes('--update-baseline');
const BASELINE_FILE = join(HERE, 'a11y-baseline.json');

// Third parties whose network failures are not the site's fault
// (analytics a CI runner may not reach, map tiles). A Content Security
// Policy block is always reported, whatever the host.
const IGNORE_HOSTS = [/(^|\.)umami\.(is|dev)$/, /(^|\.)basemaps\.cartocdn\.com$/, /(^|\.)tile\.openstreetmap\.org$/];
// Console noise that is not a site error.
const IGNORE_CONSOLE = [
  /Failed to load resource: net::ERR_(NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|BLOCKED_BY_CLIENT)/,
];
const isCsp = (t) => /Content Security Policy|ERR_BLOCKED_BY_CSP|^csp$/i.test(t);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.geojson': 'application/json', '.topojson': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.txt': 'text/plain',
  '.xml': 'application/xml', '.woff2': 'font/woff2',
};

// Serves _site/ the way GitHub Pages does: /login finds login.html,
// /folder/ finds folder/index.html.
function serve(root) {
  return createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    const candidates = p.endsWith('/') ? [p + 'index.html'] : [p, p + '.html', p + '/index.html'];
    for (const c of candidates) {
      const f = join(root, c);
      if (f.startsWith(root) && existsSync(f) && statSync(f).isFile()) {
        res.writeHead(200, { 'Content-Type': TYPES[extname(f).toLowerCase()] || 'application/octet-stream' });
        res.end(readFileSync(f));
        return;
      }
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
}

const ignoredHost = (u) => { try { const h = new URL(u).hostname; return IGNORE_HOSTS.some(r => r.test(h)); } catch { return false; } };

const pages = readdirSync(ROOT).filter(f => f.endsWith('.html')).sort();
const server = serve(ROOT);
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const errors = [];
let knownConsole = 0;
const found = {};   // page -> sorted list of axe rule ids (serious/critical)

for (const file of pages) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const mine = [];
  // axe re-fetches stylesheets to read them, which the page's own CSP
  // refuses; only what happens before axe runs is the page's behaviour.
  let collecting = true;
  page.on('pageerror', e => { if (collecting) mine.push(`uncaught error: ${e.message}`); });
  page.on('console', m => {
    if (!collecting || m.type() !== 'error') return;
    const t = m.text();
    if (IGNORE_CONSOLE.some(r => r.test(t))) return;
    const loc = m.location()?.url || '';
    if (loc && ignoredHost(loc) && !isCsp(t)) return;
    mine.push(`console error: ${t.slice(0, 300)}`);
  });
  page.on('requestfailed', r => {
    if (!collecting) return;
    const why = r.failure()?.errorText || '';
    if (ignoredHost(r.url()) && !isCsp(why)) return;
    if (/ERR_ABORTED/.test(why)) return;   // navigations away, cancelled fetches
    mine.push(`request failed: ${r.url()} (${why})`);
  });
  page.on('response', r => {
    if (collecting && r.url().startsWith(base) && r.status() >= 400) mine.push(`HTTP ${r.status()}: ${r.url().slice(base.length)}`);
  });

  try {
    await page.goto(`${base}/${file}`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    collecting = false;
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    found[file] = [...new Set(axe.violations
      .filter(v => v.impact === 'serious' || v.impact === 'critical')
      .map(v => v.id))].sort();
  } catch (e) {
    mine.push(`could not load: ${e.message.split('\n')[0]}`);
  }
  for (const m of mine) errors.push(`${file}: ${m}`);
  await context.close();
}

await browser.close();
server.close();

const stored = existsSync(BASELINE_FILE) ? JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) : {};
if (UPDATE) {
  const next = { ...stored, a11y: Object.fromEntries(Object.entries(found).filter(([, ids]) => ids.length)) };
  writeFileSync(BASELINE_FILE, JSON.stringify(next, null, 2) + '\n');
  console.log(`Wrote ${BASELINE_FILE}`);
  Object.assign(stored, next);
}
const baseA11y = stored.a11y || {};
const baseConsole = stored.console || {};

// Drop console errors already known on that page.
for (let i = errors.length - 1; i >= 0; i--) {
  const [file, ...rest] = errors[i].split(': ');
  const msg = rest.join(': ');
  if ((baseConsole[file] || []).some(t => msg.includes(t))) { errors.splice(i, 1); knownConsole++; }
}

const newA11y = [];
let known = 0;
for (const [file, ids] of Object.entries(found)) {
  for (const id of ids) {
    if ((baseA11y[file] || []).includes(id)) known++;
    else newA11y.push(`${file}: accessibility (${id}) - see https://dequeuniversity.com/rules/axe/4.10/${id}`);
  }
}

const all = [...errors, ...newA11y];
console.log(`Checked ${pages.length} pages. Known from the baseline: ${known} accessibility problem(s), ${knownConsole} console error(s).`);
if (all.length) {
  console.error(`${all.length} problem(s):\n` + all.map(p => '  ' + p).join('\n'));
  process.exit(1);
}
console.log('Browser checks passed.');
