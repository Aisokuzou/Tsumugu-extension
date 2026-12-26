/* Build/validation for the Tsumugu Chrome extension.
   There is no bundler: the shipped files are the source. This script validates the
   manifest, syntax-checks every script, checks the CSP-friendly markup, and copies the
   runtime files into dist/ so the folder can be loaded unpacked or served as static
   preview pages. It exits non-zero on any problem. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const CHECK_ONLY = process.argv.includes('--check');
const errors = [];
const notes = [];

function fail(msg) { errors.push(msg); }
function exists(rel) { return fs.existsSync(path.join(ROOT, rel)); }
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const ALLOWED_UNDERSCORE_DIRS = new Set(['_locales', '_metadata', '_platform_specific']);
const DIST_FILES = ['manifest.json', 'background.js', 'welcome.js', 'welcome.css', 'index.html', 'LICENSES.txt'];
const DIST_DIRS = ['lib', 'content', 'data', 'pages', 'icons', 'vendor'];
const ALLOWED_DIST_ITEMS = new Set([...DIST_FILES, ...DIST_DIRS, ...ALLOWED_UNDERSCORE_DIRS]);
function checkDistHygiene(distDir) {
  function scan(dir, depth) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name;
      const full = path.join(dir, name);
      const rel = path.relative(distDir, full);
      if (depth === 0 && name !== '.DS_Store' && !ALLOWED_DIST_ITEMS.has(name)) {
        fail('dist/ contains something the extension does not need: ' + rel);
        continue;
      }
      if (name === '.DS_Store') {
        fail('dist/ contains macOS metadata file: ' + rel);
        continue;
      }
      if (name.startsWith('_') && !(depth === 0 && entry.isDirectory() && ALLOWED_UNDERSCORE_DIRS.has(name))) {
        fail('dist/ contains Chrome-forbidden "_" filename: ' + rel);
        continue;
      }
      if (name.endsWith('.pyc') || name.endsWith('.pyo')) {
        fail('dist/ contains Python bytecode file: ' + rel);
        continue;
      }
      if (entry.isDirectory()) scan(full, depth + 1);
    }
  }
  scan(distDir, 0);
}

/* Soft heads-up only for app/ root (never blocks normal dev files in tools/, docs/, etc.) */
function warnRootUnderscoreClutter(rootDir) {
  if (!fs.existsSync(rootDir)) return;
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const name = entry.name;
    if (name.startsWith('_') && !(entry.isDirectory() && ALLOWED_UNDERSCORE_DIRS.has(name))) {
      notes.push('⚠ app/ root has "' + name + '" (harmless for app/dist/, but Chrome rejects it if app/ is loaded unpacked)');
    }
  }
}

/* ---------------------------------------------------------- filename hygiene */
warnRootUnderscoreClutter(ROOT);

/* ---------------------------------------------------------------- manifest */
let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
} catch (e) {
  console.error('manifest.json is not valid JSON:', e.message);
  process.exit(1);
}
if (manifest.manifest_version !== 3) fail('manifest_version must be 3');
if (!manifest.name || !manifest.version) fail('manifest needs name and version');
if (!manifest.action || !manifest.action.default_popup) fail('manifest needs action.default_popup');
if (!manifest.background || !manifest.background.service_worker) fail('manifest needs a service worker');

const refs = [];
Object.values(manifest.icons || {}).forEach((p) => refs.push(p));
if (manifest.action.default_icon) Object.values(manifest.action.default_icon).forEach((p) => refs.push(p));
refs.push(manifest.action.default_popup);
if (manifest.options_page) refs.push(manifest.options_page);
refs.push(manifest.background.service_worker);
(manifest.content_scripts || []).forEach((c) => {
  (c.js || []).forEach((p) => refs.push(p));
  (c.css || []).forEach((p) => refs.push(p));
});
(manifest.web_accessible_resources || []).forEach((w) => (w.resources || []).forEach((p) => {
  if (!p.includes('*')) refs.push(p);
}));
refs.forEach((p) => { if (!exists(p)) fail('manifest references a missing file: ' + p); });

/* ------------------------------------------------------------------ scripts */
const scripts = [
  ...walk(path.join(ROOT, 'lib')),
  ...walk(path.join(ROOT, 'content')),
  ...walk(path.join(ROOT, 'data')),
  ...walk(path.join(ROOT, 'pages')),
  path.join(ROOT, 'background.js'),
  path.join(ROOT, 'welcome.js')
].filter((p) => p.endsWith('.js'));
for (const file of scripts) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) fail('syntax error in ' + path.relative(ROOT, file) + ':\n' + (res.stderr || '').trim());
}
if (!scripts.some((p) => p.endsWith('content/overlay.js'))) fail('content/overlay.js is missing');

/* -------------------------------------------------------------------- pages */
const pages = [
  'index.html',
  'pages/menu/index.html',
  'pages/player/index.html',
  'pages/dictionary/index.html',
  'pages/words/index.html',
  'pages/review/index.html',
  'pages/dashboard/index.html',
  'pages/settings/index.html'
];
pages.forEach((p) => { if (!exists(p)) fail('missing page: ' + p); });
for (const p of pages) {
  if (!exists(p)) continue;
  const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
  if (/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html)) {
    fail(p + ' contains an inline script, which the extension CSP blocks');
  }
  if (/<[^>]*\son[a-z]+\s*=/i.test(html)) fail(p + ' contains an inline event handler');
}

/* ------------------------------------------------------------------ copy out */
if (!CHECK_ONLY) {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  for (const item of DIST_FILES) {
    if (exists(item)) fs.copyFileSync(path.join(ROOT, item), path.join(DIST, item));
  }
  const copyFilter = (src) => {
    const base = path.basename(src);
    if (base === '.DS_Store' || base === '__pycache__' || base.endsWith('.pyc') || base.endsWith('.pyo')) return false;
    if (base.startsWith('_') && !ALLOWED_UNDERSCORE_DIRS.has(base)) return false;
    return true;
  };
  for (const dir of DIST_DIRS) {
    const srcDir = path.join(ROOT, dir);
    if (!fs.existsSync(srcDir)) continue;
    fs.cpSync(srcDir, path.join(DIST, dir), { recursive: true, filter: copyFilter });
  }
  checkDistHygiene(DIST);
  const files = walk(DIST).length;
  notes.push('copied ' + files + ' files to dist/');
} else if (fs.existsSync(DIST)) {
  checkDistHygiene(DIST);
}

/* --------------------------------------------------------------------- done */
if (errors.length) {
  console.error('Tsumugu build failed:');
  errors.forEach((e) => console.error('  ✗ ' + e));
  process.exit(1);
}
console.log('Tsumugu extension validated: ' + scripts.length + ' scripts, ' + pages.length + ' pages, manifest V' + manifest.manifest_version + '.');
notes.forEach((n) => console.log('  · ' + n));
if (!CHECK_ONLY) console.log('Load app/dist/ via chrome://extensions → Load unpacked.');
