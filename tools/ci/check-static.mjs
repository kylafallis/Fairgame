// Static checks on the built site (_site/). No dependencies.
//
//  1. Every page has a Content-Security-Policy meta tag.
//  2. Every script or stylesheet from another host has an integrity hash
//     and crossorigin, except hosts that serve an unversioned file that
//     cannot be pinned (ALLOW_NO_SRI).
//  3. Every internal link, script, stylesheet and image in a page points
//     to a file that is in the published site. Clean addresses (/login
//     for login.html) and folder indexes are understood.
//  4. Paths the scripts fetch (fetch('/data/...'), href = '/x.html') are
//     checked the same way where they are plain strings.
//
// Usage: node tools/ci/check-static.mjs [_site]

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative, posix, sep } from 'node:path';

const ROOT = process.argv[2] || '_site';
const ALLOW_NO_SRI = new Set(['cloud.umami.is', 'fonts.googleapis.com']);
const SITE_HOSTS = new Set(['fairgameinitiative.org', 'www.fairgameinitiative.org']);

if (!existsSync(ROOT)) { console.error(`No ${ROOT}/ - run tools/ci/build-site.sh first.`); process.exit(2); }

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const files = walk(ROOT).map(p => relative(ROOT, p).split(sep).join('/'));
const fileSet = new Set(files);
const pages = files.filter(f => f.endsWith('.html'));
const scripts = files.filter(f => f.endsWith('.js') && !f.startsWith('data/') && !f.startsWith('files/'));

const problems = [];
const add = (file, msg) => problems.push(`${file}: ${msg}`);

// Does a site path (no query or hash) resolve to a published file?
function resolves(path) {
  let p = decodeURI(path).replace(/^\/+/, '');
  if (p === '' ) return fileSet.has('index.html');
  if (fileSet.has(p)) return true;
  if (p.endsWith('/')) return fileSet.has(p + 'index.html');
  return fileSet.has(p + '.html') || fileSet.has(p + '/index.html');
}

function checkRef(file, raw, what) {
  if (!raw) return;
  const ref = raw.trim();
  if (!ref || ref.startsWith('#') || ref.includes('${') || ref.includes('{{')) return;
  if (/^(mailto:|tel:|javascript:|data:|blob:|sms:)/i.test(ref)) return;
  let path;
  if (/^https?:\/\//i.test(ref) || ref.startsWith('//')) {
    let u;
    try { u = new URL(ref.startsWith('//') ? 'https:' + ref : ref); } catch { add(file, `bad URL in ${what}: ${ref}`); return; }
    if (!SITE_HOSTS.has(u.hostname)) return;   // other sites are not checked here
    path = u.pathname;
  } else {
    const clean = ref.split('#')[0].split('?')[0];
    if (!clean) return;
    path = clean.startsWith('/') ? clean : posix.join(posix.dirname('/' + file), clean);
  }
  if (!resolves(path)) add(file, `broken ${what}: ${ref}`);
}

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null;
};

for (const page of pages) {
  const html = readFileSync(join(ROOT, page), 'utf8');
  // Drop comments, and the bodies of inline scripts (markup built in
  // JavaScript strings is not a real link), so only page markup is checked.
  const live = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2');

  if (!/<meta[^>]+http-equiv\s*=\s*["']?Content-Security-Policy/i.test(live)) {
    add(page, 'no Content-Security-Policy meta tag');
  }

  for (const tag of live.match(/<script\b[^>]*>/gi) ?? []) {
    const src = attr(tag, 'src');
    if (!src) continue;
    if (/^(https?:)?\/\//i.test(src)) {
      const host = new URL(src.startsWith('//') ? 'https:' + src : src).hostname;
      if (!SITE_HOSTS.has(host) && !ALLOW_NO_SRI.has(host)) {
        if (!attr(tag, 'integrity')) add(page, `script from ${host} has no integrity hash: ${src}`);
        if (attr(tag, 'crossorigin') === null) add(page, `script from ${host} has no crossorigin: ${src}`);
      }
    }
    checkRef(page, src, 'script');
  }

  for (const tag of live.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = (attr(tag, 'rel') || '').toLowerCase();
    const href = attr(tag, 'href');
    if (!href) continue;
    if (rel.includes('stylesheet') && /^(https?:)?\/\//i.test(href)) {
      const host = new URL(href.startsWith('//') ? 'https:' + href : href).hostname;
      if (!SITE_HOSTS.has(host) && !ALLOW_NO_SRI.has(host) && !attr(tag, 'integrity')) {
        add(page, `stylesheet from ${host} has no integrity hash: ${href}`);
      }
    }
    if (rel.includes('preconnect') || rel.includes('dns-prefetch')) continue;
    checkRef(page, href, `link rel=${rel || '?'}`);
  }

  for (const tag of live.match(/<a\b[^>]*>/gi) ?? []) checkRef(page, attr(tag, 'href'), 'link');
  for (const tag of live.match(/<(img|source|iframe|video|audio)\b[^>]*>/gi) ?? []) {
    checkRef(page, attr(tag, 'src'), 'image or media');
  }
  for (const tag of live.match(/<form\b[^>]*>/gi) ?? []) checkRef(page, attr(tag, 'action'), 'form action');
}

// Plain-string site paths in scripts: fetch('/x'), location.href = '/x.html',
// and quoted '/files/...', '/data/...', '/images/...' paths.
const JS_PATH = /(?:fetch\(\s*|(?:href|location)\s*=\s*|['"`])(\/(?:files|data|images)\/[^'"`\s)?#]+|\/[a-z0-9-]+\.html)(?=['"`?#])/gi;
for (const js of scripts) {
  const src = readFileSync(join(ROOT, js), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  for (const m of src.matchAll(JS_PATH)) {
    if (m[1].includes('${') || m[1].endsWith('/')) continue;   // templates and folder prefixes
    checkRef(js, m[1], 'path in script');
  }
}

if (problems.length) {
  console.error(`${problems.length} problem(s):\n` + problems.map(p => '  ' + p).join('\n'));
  process.exit(1);
}
console.log(`Static checks passed: ${pages.length} pages, ${scripts.length} scripts, ${files.length} files.`);
