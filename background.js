import './data/dictionary.js';
import './lib/fsrs.js';
import './lib/core.js';
import './lib/sites.js';
import './lib/voice-pack.js';
import './lib/sqlite-reader.js';
import './lib/zstd-lite.js';
import './lib/fushi-compat.js';
import './lib/dict-store.js';
import './lib/kuromoji-engine.js';
import './lib/ja-analyzer.js';

/* Tsumugu service worker: menus, shortcuts, badge, human audio resolver and helpers. */
const PLAYER_URL = 'pages/player/index.html';
const DICT_URL = 'pages/dictionary/index.html';

/* ------------------------------------------------ Human Audio Resolver --- */
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const audioBlobCache = new Map();

function isAllowedAudioUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(u.hostname)) return true;
    return false;
  } catch (e) {
    return false;
  }
}

/* Check active MV3 host permissions before firing cross-origin audio fetches so
   restricted site-access settings NEVER spam Chrome's extension error log with CORS failures. */
async function hasAudioOriginPermission(urls) {
  if (typeof chrome === 'undefined' || !chrome.permissions || !chrome.permissions.contains) return true;
  const origins = [];
  for (const raw of (Array.isArray(urls) ? urls : [urls])) {
    try {
      const u = new URL(String(raw || ''));
      if (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(u.hostname)) continue;
      origins.push(u.origin + '/*');
    } catch (e) {
      return false;
    }
  }
  if (!origins.length) return true;
  try {
    return await new Promise((resolve) => {
      chrome.permissions.contains({ origins: origins }, (granted) => {
        if (chrome.runtime && chrome.runtime.lastError) return resolve(false);
        resolve(!!granted);
      });
    });
  } catch (e) {
    return false;
  }
}

function kataToHiraAudio(s) {
  return String(s == null ? '' : s).replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

async function sha256Hex(buf) {
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function detectAudioMimeAndExt(u8, headerMime, url) {
  const ct = String(headerMime || '').split(';')[0].trim().toLowerCase();
  // Check magic bytes so HTML error pages are never mistaken for audio
  const isMp3 = u8.length >= 3 && ((u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) || (u8[0] === 0xff && (u8[1] & 0xe0) === 0xe0));
  const isOgg = u8.length >= 4 && u8[0] === 0x4f && u8[1] === 0x67 && u8[2] === 0x67 && u8[3] === 0x53;
  const isWav = u8.length >= 12 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x41;
  const isFlac = u8.length >= 4 && u8[0] === 0x66 && u8[1] === 0x4c && u8[2] === 0x61 && u8[3] === 0x43;
  const isMp4 = u8.length >= 8 && u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70;
  const isWebm = u8.length >= 4 && u8[0] === 0x1a && u8[1] === 0x45 && u8[2] === 0xdf && u8[3] === 0xa3;
  if (isMp3) return { mime: 'audio/mpeg', ext: 'mp3' };
  if (isOgg) return { mime: 'audio/ogg', ext: 'ogg' };
  if (isWav) return { mime: 'audio/wav', ext: 'wav' };
  if (isFlac) return { mime: 'audio/flac', ext: 'flac' };
  if (isMp4) return { mime: 'audio/mp4', ext: 'm4a' };
  if (isWebm) return { mime: 'audio/webm', ext: 'webm' };
  if (ct.startsWith('audio/')) {
    const ext = ct.includes('ogg') ? 'ogg' : ct.includes('wav') ? 'wav' : ct.includes('mp4') || ct.includes('m4a') ? 'm4a' : ct.includes('webm') ? 'webm' : 'mp3';
    return { mime: ct, ext: ext };
  }
  const m = String(url || '').toLowerCase().match(/\.(mp3|ogg|oga|wav|m4a|webm|opus|flac)(?:\?|$)/);
  if (m && ct && !ct.includes('html') && !ct.includes('text') && !ct.includes('json')) {
    const ext = m[1] === 'oga' ? 'ogg' : m[1];
    return { mime: 'audio/' + (ext === 'mp3' ? 'mpeg' : ext), ext: ext };
  }
  return null;
}

function bytesToBase64(u8) {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < u8.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CHUNK)));
  }
  return btoa(bin);
}

async function fetchTimed(url, timeoutMs) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 6500) : null;
  try {
    return await fetch(url, { signal: ctrl ? ctrl.signal : undefined, credentials: 'omit' });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchVerifiedAudio(url, sourceId) {
  if (String(url || '').startsWith('local-sqlite://')) {
    if (!LF.fushiCompat || !LF.fushiCompat.localAudio) throw new Error(LF.t('本地音频模块未就绪'));
    const fetched = await LF.fushiCompat.localAudio.fetchAudio(url);
    const u8 = fetched.bytes;
    if (!u8 || u8.byteLength < 200 || u8.byteLength > MAX_AUDIO_BYTES) {
      throw new Error(LF.t('本地音频体积异常'));
    }
    const info = detectAudioMimeAndExt(u8, '', fetched.file);
    if (!info) throw new Error(LF.t('本地音频数据格式无效'));
    const dataUrl = 'data:' + info.mime + ';base64,' + bytesToBase64(u8);
    return { ok: true, dataUrl, mime: info.mime, ext: info.ext, bytes: u8.byteLength };
  }
  if (!isAllowedAudioUrl(url)) throw new Error(LF.t('不允许的音频来源地址'));
  if (audioBlobCache.has(url)) return audioBlobCache.get(url);
  if (!(await hasAudioOriginPermission([url]))) {
    const err = new Error(LF.t('浏览器未授予该在线音源的跨站访问权限，建议在设置中关联本地真人发音库'));
    err.code = 'host-permission';
    throw err;
  }
  const resp = await fetchTimed(url, 8000);
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const buf = await resp.arrayBuffer();
  if (!buf || buf.byteLength < 600 || buf.byteLength > MAX_AUDIO_BYTES) {
    throw new Error(LF.t('音频体积异常'));
  }
  const u8 = new Uint8Array(buf);
  const info = detectAudioMimeAndExt(u8, resp.headers.get('content-type'), url);
  if (!info) throw new Error(LF.t('返回内容不是有效音频'));
  const dataUrl = 'data:' + info.mime + ';base64,' + bytesToBase64(u8);
  const out = { ok: true, dataUrl: dataUrl, mime: info.mime, ext: info.ext, bytes: buf.byteLength };
  if (audioBlobCache.size > 60) audioBlobCache.clear();
  audioBlobCache.set(url, out);
  return out;
}

async function resolveVoicePack(term, reading) {
  const hit = await LF.voicePack.find(term, reading).catch(() => null);
  if (!hit) return [];
  const u8 = new Uint8Array(hit.data);
  return [{
    sourceId: 'tofugu', sourceName: 'Tofugu / WaniKani', label: LF.t('Tofugu 真人 ({0})', hit.reading),
    url: 'https://github.com/tofugu/japanese-vocabulary-pronunciation-audio#' + encodeURIComponent(hit.key),
    dataUrl: 'data:audio/mpeg;base64,' + bytesToBase64(u8), mime: 'audio/mpeg', ext: 'mp3', bytes: u8.length, isHuman: true
  }];
}

async function resolveJisho(term, reading, diag) {
  const wantRead = kataToHiraAudio(reading || '');
  const urls = [];
  const searchUrl = 'https://jisho.org/search/' + encodeURIComponent(term);
  if (!(await hasAudioOriginPermission([searchUrl]))) {
    if (diag) diag.onlineErrors.push({ source: 'jisho', code: 'host-permission', message: LF.t('未授予 Jisho.org 访问权限') });
    return [];
  }
  try {
    const resp = await fetchTimed(searchUrl, 6000);
    if (!resp.ok) return [];
    const html = await resp.text();
    const audioRe = /<audio\b[^>]*id="audio_([^"]+)"[^>]*>([\s\S]*?)<\/audio>/gi;
    let m;
    while ((m = audioRe.exec(html)) !== null) {
      const idPart = m[1]; // format: "term:reading"
      const inner = m[2];
      const parts = idPart.split(':');
      const aTerm = (parts[0] || '').trim();
      const aRead = kataToHiraAudio((parts[1] || '').trim());
      // Strict match to avoid homograph / wrong-reading audio!
      if (aTerm && aTerm !== term && (!wantRead || aTerm !== wantRead)) continue;
      if (wantRead && aRead && aRead !== wantRead) continue;
      const srcMatch = inner.match(/src="((?:https?:)?\/\/[^"]+\.(?:mp3|ogg))"/i);
      if (srcMatch) {
        const src = srcMatch[1].startsWith('//') ? 'https:' + srcMatch[1] : srcMatch[1];
        if (isAllowedAudioUrl(src) && !urls.some((x) => x.url === src)) {
          urls.push({
            sourceId: 'jisho',
            sourceName: 'Jisho.org',
            label: LF.t('Jisho.org 真人{0}', aRead ? ' (' + aRead + ')' : ''),
            url: src,
            isHuman: true
          });
        }
      }
    }
  } catch (e) {}
  return urls.slice(0, 3);
}

async function resolveWiktionary(term, reading, diag) {
  const out = [];
  const wantRead = kataToHiraAudio(reading || '');
  const titles = Array.from(new Set([term, wantRead].filter(Boolean)));
  if (!(await hasAudioOriginPermission(['https://ja.wiktionary.org/', 'https://commons.wikimedia.org/']))) {
    if (diag) diag.onlineErrors.push({ source: 'wiktionary', code: 'host-permission', message: LF.t('未授予 Wiktionary 访问权限') });
    return [];
  }
  try {
    const fileTitles = new Set();
    for (let i = 0; i < titles.length && fileTitles.size < 4; i++) {
      const api = 'https://ja.wiktionary.org/w/api.php?action=query&titles=' + encodeURIComponent(titles[i]) + '&prop=images&imlimit=20&format=json&origin=*';
      const resp = await fetchTimed(api, 5500);
      if (!resp.ok) continue;
      const json = await resp.json();
      const pages = (json && json.query && json.query.pages) || {};
      Object.keys(pages).forEach((pid) => {
        const imgs = pages[pid] && pages[pid].images;
        if (!Array.isArray(imgs)) return;
        imgs.forEach((im) => {
          const t = String(im && im.title || '');
          if (!/\.(?:ogg|oga|wav|mp3|flac)$/i.test(t)) return;
          if (!/(?:Ja-|jpn|Japanese)/i.test(t)) return;
          // Ensure filename actually relates to term or reading
          if (t.includes(term) || (wantRead && t.includes(wantRead))) {
            /* Commons only knows the English prefix, not 「ファイル:」 */
            fileTitles.add('File:' + t.replace(/^[^:]+:/, ''));
          }
        });
      });
    }
    if (!fileTitles.size) return [];
    const infoUrl = 'https://commons.wikimedia.org/w/api.php?action=query&titles=' +
      encodeURIComponent(Array.from(fileTitles).slice(0, 4).join('|')) +
      '&prop=imageinfo&iiprop=url|mime|size&format=json&origin=*';
    const resp2 = await fetchTimed(infoUrl, 5500);
    if (!resp2.ok) return [];
    const j2 = await resp2.json();
    const p2 = (j2 && j2.query && j2.query.pages) || {};
    Object.keys(p2).forEach((pid) => {
      const ii = p2[pid] && p2[pid].imageinfo && p2[pid].imageinfo[0];
      if (!ii || !ii.url || !isAllowedAudioUrl(ii.url)) return;
      const name = String(p2[pid].title || '').replace(/^[^:]+:/, '');
      const isLingua = /LL-Q5287/i.test(name);
      out.push({
        sourceId: 'wiktionary',
        sourceName: isLingua ? 'Lingua Libre (CC)' : 'Wiktionary (CC)',
        label: (isLingua ? LF.t('Lingua Libre 真人') : LF.t('Wiktionary 真人')) + ' · ' + name.slice(0, 28),
        url: ii.url,
        isHuman: true
      });
    });
  } catch (e) {}
  return out.slice(0, 3);
}

async function resolveCustomOrLocal(src, term, reading) {
  const tpl = String(src && src.url || '').trim();
  if (!tpl) return [];
  const url = tpl
    .replace(/\{term\}/g, encodeURIComponent(term))
    .replace(/\{reading\}/g, encodeURIComponent(kataToHiraAudio(reading || term)));
  if (!isAllowedAudioUrl(url)) return [];
  try {
    const resp = await fetchTimed(url, 4500);
    if (!resp.ok) return [];
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('json')) {
      const json = await resp.json();
      const list = Array.isArray(json && json.audioSources) ? json.audioSources : [];
      return list
        .filter((x) => x && x.url && isAllowedAudioUrl(x.url))
        .slice(0, 5)
        .map((x) => ({
          sourceId: src.id,
          sourceName: src.name || LF.t('本地音频'),
          label: x.name ? (src.id === 'local-server' ? LF.t('本地 ·') + ' ' : '') + String(x.name) : (src.name || LF.t('本地音频')),
          url: String(x.url),
          isHuman: true
        }));
    }
    if (ct.startsWith('audio/')) {
      return [{
        sourceId: src.id,
        sourceName: src.name || LF.t('自定义音频'),
        label: src.name || LF.t('自定义音频'),
        url: url,
        isHuman: true
      }];
    }
  } catch (e) {}
  return [];
}

async function resolveAllAudio(term, reading, sources) {
  const list = Array.isArray(sources) ? sources : [];
  const diagnostics = { localStatus: null, onlineErrors: [], checked: [] };
  const merged = [];
  const seenUrl = new Set();
  const pushItems = (arr) => {
    (arr || []).forEach((item) => {
      if (!item || !item.url || seenUrl.has(item.url)) return;
      seenUrl.add(item.url);
      merged.push(item);
    });
  };

  /* 1. Run local-sqlite FIRST sequentially: if it returns verified local human recordings,
     short-circuit online fetches (2ms latency, zero unnecessary CORS/network traffic). */
  const localSqliteSrc = list.find((s) => s && s.id === 'local-sqlite' && s.enabled !== false);
  if (localSqliteSrc && LF.fushiCompat && LF.fushiCompat.localAudio) {
    diagnostics.checked.push('local-sqlite');
    try {
      const lr = await LF.fushiCompat.localAudio.resolve(term, reading, localSqliteSrc);
      if (lr && lr.status) diagnostics.localStatus = lr.status;
      if (lr && Array.isArray(lr.candidates) && lr.candidates.length) {
        pushItems(lr.candidates);
        return { candidates: merged, diagnostics: diagnostics };
      }
    } catch (e) {
      diagnostics.localStatus = { ok: false, error: String(e && e.message || e) };
    }
  }

  /* 2. Then the downloaded recordings, still without going online */
  if (list.some((s) => s && s.id === 'tofugu' && s.enabled !== false)) {
    diagnostics.checked.push('tofugu');
    pushItems(await resolveVoicePack(term, reading));
    if (merged.length) return { candidates: merged, diagnostics: diagnostics };
    diagnostics.canDownload = !(await LF.voicePack.installed());
  }

  /* 3. Ask the online sources only when nothing on this computer has the word */
  const otherSources = list.filter((s) => s && s.enabled !== false && !['local-sqlite', 'tofugu'].includes(s.id));
  const tasks = otherSources.map((src) => {
    diagnostics.checked.push(src.id);
    if (src.id === 'jisho') return resolveJisho(term, reading, diagnostics);
    if (src.id === 'wiktionary') return resolveWiktionary(term, reading, diagnostics);
    if (src.id === 'local-server' || src.id === 'custom') return resolveCustomOrLocal(src, term, reading);
    return Promise.resolve([]);
  });
  const settled = await Promise.all(tasks);
  settled.forEach(pushItems);
  return { candidates: merged, diagnostics: diagnostics };
}

function urlFor(path, query) {
  return chrome.runtime.getURL(path) + (query ? '?' + query : '');
}

/* Texts made here (errors, right-click menu) follow the language chosen in Tsumugu. */
async function useLanguage() {
  const got = await chrome.storage.local.get(['lf.settings']);
  return LF.loadLanguage(LF.withDefaults(got['lf.settings'] || {}));
}
let languageReady = useLanguage().catch(() => {});

async function updateBadge() {
  try {
    await languageReady;
    const got = await chrome.storage.local.get(['lf.cards']);
    const cards = got['lf.cards'] || [];
    const now = Date.now();
    const due = cards.filter((c) => !c.suspended && (!c.due || c.due <= now)).length;
    await chrome.action.setBadgeBackgroundColor({ color: '#d9534a' });
    await chrome.action.setBadgeText({ text: due ? (due > 99 ? '99+' : String(due)) : '' });
    await chrome.action.setTitle({ title: due ? LF.t('Tsumugu · {0} 张卡片待复习', due) : 'Tsumugu' });
  } catch (e) {
    /* action may be unavailable while the worker starts */
  }
}

/* The toolbar button follows the theme chosen in Tsumugu. */
async function updateIcon() {
  try {
    const got = await chrome.storage.local.get(['lf.settings', 'lf.systemLight']);
    const theme = (got['lf.settings'] && got['lf.settings'].theme) || 'dark';
    const dark = theme === 'system' ? got['lf.systemLight'] === false : theme !== 'light';
    const end = dark ? '-dark.png' : '.png';
    await chrome.action.setIcon({ path: { 16: '/icons/icon16' + end, 32: '/icons/icon32' + end, 48: '/icons/icon48' + end } });
  } catch (e) {
    /* action may be unavailable while the worker starts */
  }
}
updateIcon();

/* Everything the page scripts need, taken from the YouTube entry so there is one list. */
const PAGE = chrome.runtime.getManifest().content_scripts[1];
const VIDEO_ONLY = ['lib/speech.js', 'lib/timeshift.js', 'content/overlay.js'];

/* Keep Chrome's registered page scripts in step with the websites the person switched on. */
let syncing = Promise.resolve();
function syncSites() {
  syncing = syncing.then(async () => {
    const id = 'tsumugu-sites';
    const matches = await LF.sites.list();
    const have = (await chrome.scripting.getRegisteredContentScripts({ ids: [id] })).length > 0;
    if (!matches.length) {
      if (have) await chrome.scripting.unregisterContentScripts({ ids: [id] });
      return;
    }
    const script = { id, matches, excludeMatches: PAGE.matches, js: PAGE.js, css: PAGE.css, runAt: 'document_idle' };
    await chrome.scripting[have ? 'updateContentScripts' : 'registerContentScripts']([script]);
  }).catch((e) => console.warn('site scripts', e));
  return syncing;
}

async function inject(tabId, files) {
  const target = { tabId };
  await chrome.scripting.insertCSS({ target, files: PAGE.css });
  await chrome.scripting.executeScript({ target, files });
}

/* Start on the page that is already open, without a reload. */
async function startOnTab(tabId) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => ({ video: !!window.__lfOverlayLoaded, reader: !!window.__tsumuguReaderLoaded })
  });
  if (result.video) return;
  await inject(tabId, result.reader ? VIDEO_ONLY : PAGE.js);
}

/* Marking a page works anywhere: the click or shortcut itself lets Tsumugu into that one tab. */
async function toggleReader(tabId) {
  const msg = { type: 'lf-command', command: 'reader-toggle' };
  try {
    return await chrome.tabs.sendMessage(tabId, msg);
  } catch (e) {
    await inject(tabId, PAGE.js.filter((f) => !VIDEO_ONLY.includes(f)));
    return chrome.tabs.sendMessage(tabId, msg);
  }
}

chrome.permissions.onAdded.addListener(async () => {
  await syncSites();
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const pattern = tab && LF.sites.patternFor(tab.url);
  const on = await LF.sites.list();
  if (pattern && !LF.sites.isYouTube(tab.url) && (on.includes(pattern) || on.includes(LF.sites.ALL))) {
    startOnTab(tab.id).catch(() => {});
  }
});
chrome.permissions.onRemoved.addListener(syncSites);

chrome.runtime.onInstalled.addListener(async (details) => {
  updateBadge();
  syncSites();
  if (details.reason === 'install') chrome.tabs.create({ url: urlFor('index.html') });
  await languageReady;
  createMenus();
});

function createMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'lf-lookup',
      title: LF.t('用 Tsumugu 查询“%s”'),
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: 'lf-create-card',
      title: LF.t('用 Tsumugu 为“%s”制卡'),
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: 'lf-reader',
      title: LF.t('Tsumugu：标注本页日语'),
      contexts: ['page']
    });
  });
}

chrome.runtime.onStartup.addListener(() => { updateBadge(); updateIcon(); syncSites(); });

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'lf-reader') {
    if (tab && tab.id) toggleReader(tab.id).catch(() => {});
    return;
  }
  const text = (info.selectionText || '').trim();
  if (!text) return;
  if (info.menuItemId === 'lf-lookup') {
    chrome.tabs.create({ url: urlFor(DICT_URL, 'q=' + encodeURIComponent(text.slice(0, 80))) });
  } else if (info.menuItemId === 'lf-create-card') {
    chrome.storage.local.get(['lf.pendingCard']).then((got) => {
      chrome.storage.local.set({
        'lf.pendingCard': { word: text.slice(0, 120), created: Date.now(), source: tab ? tab.url : '' }
      });
      chrome.tabs.create({ url: urlFor(DICT_URL, 'q=' + encodeURIComponent(text.slice(0, 80)) + '&card=1') });
    });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const map = {
    'toggle-subtitles': 'toggle-subtitles',
    'create-card': 'create-card'
  };
  if (command === 'open-player') {
    chrome.tabs.create({ url: urlFor(PLAYER_URL) });
    return;
  }
  if (command === 'web-reader') {
    if (tab && tab.id) toggleReader(tab.id).catch(() => {});
    return;
  }
  if (tab && tab.id && map[command]) {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'lf-command', command: map[command] });
    } catch (e) {
      /* no overlay on this tab */
    }
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'lf-reader-toggle') {
    toggleReader(msg.tabId)
      .then((res) => sendResponse({ ok: true, active: !!(res && res.active) }))
      .catch((e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
    return true;
  }
  if (msg.type === 'lf-texts') {
    if (!LF.UI_LANGS.some((l) => l[0] === msg.lang)) return;
    LF.fetchTexts(msg.lang).then(sendResponse, () => sendResponse(null));
    return true;
  }
  if (msg.type === 'lf-ja-analyze') {
    const texts = Array.isArray(msg.texts) ? msg.texts : [String(msg.text || '')];
    LF.jaAnalyzer.analyzeLines(texts)
      .then((lines) => sendResponse({ ok: true, lines: lines }))
      .catch((e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
    return true;
  }
  if (msg.type === 'lf-dict-changed') {
    if (LF.dict && LF.dict.clearCache) LF.dict.clearCache();
    if (LF.jaAnalyzer && LF.jaAnalyzer.clearCache) LF.jaAnalyzer.clearCache();
    sendResponse({ ok: true });
    return;
  }
  if (msg.type === 'lf-dict-lookup') {
    LF.dict.lookup(msg.term, msg.reading, msg.opts).then(sendResponse).catch(() => sendResponse(null));
    return true;
  }
  if (msg.type === 'lf-dict-pitch') {
    LF.dict.pitchFor(msg.term, msg.reading).then(sendResponse).catch(() => sendResponse([]));
    return true;
  }
  if (msg.type === 'lf-dict-frequency') {
    LF.dict.frequencyFor(msg.term, msg.reading).then(sendResponse).catch(() => sendResponse(null));
    return true;
  }
  if (msg.type === 'lf-dict-batch-freq') {
    const items = Array.isArray(msg.items) ? msg.items : [];
    LF.dict.batchFrequencies(items)
      .then((map) => {
        const obj = Object.create(null);
        map.forEach((v, k) => { obj[k] = v; });
        sendResponse(obj);
      })
      .catch(() => sendResponse({}));
    return true;
  }
  if (msg.type === 'lf-dict-search') {
    LF.dict.search(msg.query, msg.limit).then(sendResponse).catch(() => sendResponse([]));
    return true;
  }
  if (msg.type === 'lf-dict-kanji') {
    LF.dict.lookupKanji(msg.text).then(sendResponse).catch(() => sendResponse([]));
    return true;
  }
  if (msg.type === 'lf-audio-resolve') {
    resolveAllAudio(String(msg.term || ''), String(msg.reading || ''), msg.sources || [])
      .then((res) => sendResponse({ ok: true, candidates: (res && res.candidates) || [], diagnostics: (res && res.diagnostics) || null }))
      .catch((e) => sendResponse({ ok: false, candidates: [], error: String(e && e.message || e) }));
    return true;
  }
  if (msg.type === 'lf-audio-fetch') {
    fetchVerifiedAudio(msg.url, msg.sourceId || '')
      .then((res) => sendResponse(res))
      .catch((e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
    return true;
  }
  if (msg.type === 'lf-local-audio-status') {
    if (LF.fushiCompat && LF.fushiCompat.localAudio) {
      LF.fushiCompat.localAudio.checkStatus()
        .then((st) => sendResponse({ ok: true, status: st }))
        .catch((e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
    } else {
      sendResponse({ ok: true, status: { linked: false } });
    }
    return true;
  }
  if (msg.type === 'lf-local-audio-reset') {
    audioBlobCache.clear();
    if (LF.fushiCompat && LF.fushiCompat.localAudio) LF.fushiCompat.localAudio.resetCache();
    sendResponse({ ok: true });
    return;
  }
  if (msg.type === 'lf-card-media-put') {
    LF.cardMedia.put(msg.id, msg.media).then((ok) => sendResponse({ ok: !!ok })).catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg.type === 'lf-card-media-get') {
    LF.cardMedia.get(msg.id).then((m) => sendResponse({ ok: true, media: m || null })).catch(() => sendResponse({ ok: false, media: null }));
    return true;
  }
  if (msg.type === 'lf-card-media-del') {
    LF.cardMedia.del(msg.id).then((ok) => sendResponse({ ok: !!ok })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'lf-card-media-all') {
    LF.cardMedia.getAll().then((items) => sendResponse({ ok: true, items: items || [] })).catch(() => sendResponse({ ok: false, items: [] }));
    return true;
  }
  if (msg.type === 'lf-card-media-clear') {
    LF.cardMedia.clear().then((ok) => sendResponse({ ok: !!ok })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'lf-card-media-prune') {
    LF.cardMedia.prune(msg.validIds || []).then((removed) => sendResponse({ ok: true, removed: removed || 0 })).catch(() => sendResponse({ ok: false, removed: 0 }));
    return true;
  }
  if (msg.type === 'lf-anki-request') {
    const rawUrl = String(msg.url || 'http://127.0.0.1:8765').replace(/\/+$/, '');
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch (e) {
      sendResponse({ ok: false, error: LF.t('无效的 AnkiConnect 地址') });
      return;
    }
    const localHosts = ['127.0.0.1', 'localhost', '[::1]', '::1'];
    if (parsed.protocol !== 'http:' || !localHosts.includes(parsed.hostname)) {
      sendResponse({ ok: false, error: LF.t('出于安全限制，AnkiConnect 仅允许连接本机地址（127.0.0.1 / localhost）') });
      return;
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), msg.timeout || 7000) : null;
    fetch(rawUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: msg.action, version: 6, params: msg.params || {} }),
      signal: ctrl ? ctrl.signal : undefined
    })
      .then((r) => r.json())
      .then((j) => {
        if (timer) clearTimeout(timer);
        if (j && j.error) sendResponse({ ok: false, error: String(j.error) });
        else sendResponse({ ok: true, result: j ? j.result : null });
      })
      .catch((e) => {
        if (timer) clearTimeout(timer);
        const message = e && e.name === 'AbortError'
          ? LF.t('连接 Anki 超时，请确认 Anki 已打开')
          : (e && e.message ? e.message : LF.t('无法连接 AnkiConnect'));
        sendResponse({ ok: false, error: message });
      });
    return true;
  }
  if (msg.type === 'lf-capture-tab' && sender.tab) {
    const windowId = sender.tab.windowId;
    chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        sendResponse({ error: chrome.runtime.lastError ? chrome.runtime.lastError.message : LF.t('无法截取画面') });
        return;
      }
      const rect = msg.rect;
      if (!rect || !rect.w || !rect.h) {
        sendResponse({ dataUrl: dataUrl });
        return;
      }
      (async () => {
        let bitmap = null;
        try {
          const blob = await (await fetch(dataUrl)).blob();
          bitmap = await createImageBitmap(blob);
          const scaleX = rect.vw > 0 ? bitmap.width / rect.vw : Math.max(1, Math.min(3, rect.dpr || 1));
          const scaleY = rect.vh > 0 ? bitmap.height / rect.vh : scaleX;
          const x0 = Math.max(0, Math.round(rect.x * scaleX));
          const y0 = Math.max(0, Math.round(rect.y * scaleY));
          const x1 = Math.min(bitmap.width, Math.round((rect.x + rect.w) * scaleX));
          const y1 = Math.min(bitmap.height, Math.round((rect.y + rect.h) * scaleY));
          const sw = x1 - x0;
          const sh = y1 - y0;
          if (sw <= 0 || sh <= 0) {
            sendResponse({ dataUrl: dataUrl });
            return;
          }
          const canvas = new OffscreenCanvas(sw, sh);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bitmap, x0, y0, sw, sh, 0, 0, sw, sh);
          const out = await canvas.convertToBlob({ type: 'image/png' });
          const reader = new FileReader();
          reader.onload = () => sendResponse({ dataUrl: String(reader.result) });
          reader.onerror = () => sendResponse({ dataUrl: dataUrl });
          reader.readAsDataURL(out);
        } catch (e) {
          sendResponse({ dataUrl: dataUrl, error: String(e) });
        } finally {
          if (bitmap && bitmap.close) try { bitmap.close(); } catch (e) {}
        }
      })();
    });
    return true;
  }
  if (msg.type === 'lf-get-overlay-css') {
    (async () => {
      try {
        if (typeof globalThis.__tsumuguOverlayCss !== 'string') {
          const r = await fetch(chrome.runtime.getURL('content/overlay.css'));
          if (!r.ok) throw new Error('HTTP ' + r.status);
          globalThis.__tsumuguOverlayCss = await r.text();
        }
        if (!globalThis.__tsumuguMarks) {
          const asDataUrl = async (file) => {
            const u8 = new Uint8Array(await (await fetch(chrome.runtime.getURL(file))).arrayBuffer());
            let bin = '';
            for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
            return 'data:image/png;base64,' + btoa(bin);
          };
          try {
            globalThis.__tsumuguMarks = { dark: await asDataUrl('icons/mark.png'), light: await asDataUrl('icons/mark-light.png') };
          } catch (ie) {}
        }
        sendResponse({
          ok: true,
          css: globalThis.__tsumuguOverlayCss,
          marks: globalThis.__tsumuguMarks || null
        });
      } catch (e) {
        sendResponse({ ok: false, error: String(e && e.message || e) });
      }
    })();
    return true;
  }
  if (msg.type === 'lf-open-player') {
    chrome.tabs.create({ url: urlFor(PLAYER_URL, msg.query || '') });
    sendResponse({ ok: true });
  } else if (msg.type === 'lf-open-page') {
    chrome.tabs.create({ url: urlFor(msg.page || DICT_URL, msg.query || '') });
    sendResponse({ ok: true });
  } else if (msg.type === 'lf-badge') {
    updateBadge();
    sendResponse({ ok: true });
  } else if (msg.type === 'lf-yt-enable' && sender.tab) {
    /* Turn on the site's own caption track from inside the page (the player
       object is only reachable in the page's world).  YouTube's timedtext
       endpoint is signature-gated, so following the rendered captions is the
       route that works without a token. */
    const want = String(msg.lang || 'ja');
    chrome.scripting
      .executeScript({
        target: { tabId: sender.tab.id },
        world: 'MAIN',
        func: (lang) => {
          try {
            const p = document.getElementById('movie_player');
            if (!p || !p.getOption) return { ok: false, reason: 'no-player' };
            let list = [];
            try {
              list = p.getOption('captions', 'tracklist') || [];
            } catch (e) {
              list = [];
            }
            const tracks = list.map((t) => ({
              lang: t.languageCode || '',
              kind: t.kind || '',
              name: t.displayName || t.languageName || ''
            }));
            const pick =
              list.find((t) => (t.languageCode || '') === lang && t.kind !== 'asr') ||
              list.find((t) => (t.languageCode || '') === lang) ||
              list.find((t) => (t.languageCode || '').startsWith(lang)) ||
              null;
            if (p.setOption) {
              /* The track list can still be empty while the player boots; the
                 player accepts a language code directly and fills it in. */
              const want = pick ? pick.languageCode : lang;
              try {
                p.setOption('captions', 'track', { languageCode: want });
              } catch (e) {}
            }
            const btn = document.querySelector('.ytp-subtitles-button');
            if (btn) {
              const on = btn.getAttribute('aria-pressed') === 'true' || btn.getAttribute('aria-checked') === 'true';
              if (!on) btn.click();
            }
            let now = null;
            try {
              now = p.getOption('captions', 'track') || null;
            } catch (e) {}
            const active = pick || (now && (now.languageCode || '').startsWith(lang) ? now : null);
            return {
              ok: !!active,
              lang: active ? active.languageCode || '' : '',
              kind: active ? active.kind || '' : '',
              name: active ? active.displayName || active.languageName || '' : '',
              tracks: tracks,
              hasPlayer: true
            };
          } catch (e) {
            return { ok: false, reason: String(e) };
          }
        },
        args: [want]
      })
      .then((r) => sendResponse((r && r[0] && r[0].result) || { ok: false }))
      .catch((e) => sendResponse({ ok: false, reason: String(e) }));
    return true;
  } else if (msg.type === 'lf-yt-tracks' && sender.tab) {
    chrome.scripting
      .executeScript({
        target: { tabId: sender.tab.id },
        world: 'MAIN',
        func: () => {
          try {
            const player = document.getElementById('movie_player');
            const r = (player && player.getPlayerResponse && player.getPlayerResponse()) || window.ytInitialPlayerResponse || null;
            const list = r && r.captions && r.captions.playerCaptionsTracklistRenderer && r.captions.playerCaptionsTracklistRenderer.captionTracks;
            return (list || []).map((t) => ({
              url: t.baseUrl,
              lang: t.languageCode || '',
              name: (t.name && (t.name.simpleText || (t.name.runs && t.name.runs[0] && t.name.runs[0].text))) || ''
            }));
          } catch (e) {
            return [];
          }
        }
      })
      .then((r) => sendResponse({ tracks: (r && r[0] && r[0].result) || [] }))
      .catch(() => sendResponse({ tracks: [] }));
    return true;
  }
});

if (chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes['lf.cards']) updateBadge();
    if (changes['lf.sites']) syncSites();
    const st = changes['lf.settings'];
    if (st && st.oldValue?.uiLang !== st.newValue?.uiLang) {
      languageReady = useLanguage().catch(() => {}).then(() => { createMenus(); updateBadge(); });
    }
    if (changes['lf.systemLight'] || (st && st.oldValue?.theme !== st.newValue?.theme)) updateIcon();
  });
}
