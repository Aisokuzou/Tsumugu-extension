/* Tsumugu dictionary store — Independent Yomitan/Yomichan term, frequency, pitch & media engine.
   - Full Yomitan v1/v2/v3 nested frequency format ({ reading, frequency: { value, displayValue } })
   - Both rank-based and occurrence-based frequency modes with accurate aggregation
   - tag_bank_*.json metadata parsing and tooltip badges
   - Safe ZIP raster image extraction into IndexedDB media store (no SVG) + data URI resolution
   - Multi-reading, multi-pitch (nasal/devoice/tags) and multi-dictionary priority preservation
   - Fixed multi-bank priority ordering, cross-context cache invalidation, and hardened ZIP security */
(function (root) {
  'use strict';
  const LF = root.LF;
  if (!LF) return;
  const D = (LF.dict = LF.dict || {});
  const DB_NAME = 'tsumugu-dicts';
  const DB_VERSION = 3;
  const STORES = { meta: 'meta', terms: 'terms', freq: 'freq', pitch: 'pitch', media: 'media', kanji: 'kanji' };

  /* Security limits against ZIP bombs and malformed archives */
  const MAX_ARCHIVE_BYTES = 1024 * 1024 * 1024;     // 1 GB ZIP file limit
  const MAX_ENTRY_BYTES = 192 * 1024 * 1024;        // 192 MB per single decompressed bank
  const MAX_TOTAL_DECOMPRESSED = 2560 * 1024 * 1024; // 2.5 GB total archive inflation cap
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;          // 5 MB per embedded image
  const MAX_STYLES_BYTES = 512 * 1024;              // 512 KB per dictionary styles.css
  const MAX_TOTAL_MEDIA_BYTES = 256 * 1024 * 1024;  // 256 MB total images per dictionary
  const MAX_INFLATION_RATIO = 120;                  // guard against high-ratio ZIP bombs

  const ALLOWED_IMAGE_MIME = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    svg: 'image/svg+xml'
  };

  let dbPromise = null;
  let syncChannel = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      syncChannel = new BroadcastChannel('tsumugu-dict-sync');
      syncChannel.onmessage = () => {
        D.clearCache();
        if (LF.jaAnalyzer && LF.jaAnalyzer.clearCache) LF.jaAnalyzer.clearCache();
      };
    }
  } catch (e) {}

  function notifyDictChanged() {
    D.clearCache();
    if (LF.jaAnalyzer && LF.jaAnalyzer.clearCache) LF.jaAnalyzer.clearCache();
    try {
      if (syncChannel) syncChannel.postMessage({ type: 'changed', at: Date.now() });
    } catch (e) {}
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'lf-dict-changed' }, () => {
          void chrome.runtime.lastError;
        });
      }
    } catch (e) {}
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      D.lastError = '';
      D.lastStage = 'opening';
      req.onupgradeneeded = () => {
        D.lastStage = 'upgrade';
        try {
          const db = req.result;
          const tx = req.transaction;
          if (!db.objectStoreNames.contains(STORES.meta)) {
            db.createObjectStore(STORES.meta, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORES.terms)) {
            const s = db.createObjectStore(STORES.terms, { keyPath: 'id', autoIncrement: true });
            s.createIndex('dict', 'dictId', { unique: false });
            s.createIndex('term', 'term', { unique: false });
            s.createIndex('termLower', 'termLower', { unique: false });
            s.createIndex('reading', 'reading', { unique: false });
          } else {
            const s = tx.objectStore(STORES.terms);
            if (s.indexNames.contains('readingLower')) s.deleteIndex('readingLower');
          }
          const ensureMetaStore = (name) => {
            if (!db.objectStoreNames.contains(name)) {
              const s = db.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
              s.createIndex('dict', 'dictId', { unique: false });
              s.createIndex('term', 'term', { unique: false });
              s.createIndex('reading', 'reading', { unique: false });
            } else {
              const s = tx.objectStore(name);
              if (s.indexNames.contains('termLower')) s.deleteIndex('termLower');
              if (s.indexNames.contains('readingLower')) s.deleteIndex('readingLower');
            }
          };
          ensureMetaStore(STORES.freq);
          ensureMetaStore(STORES.pitch);
          if (!db.objectStoreNames.contains(STORES.media)) {
            const ms = db.createObjectStore(STORES.media, { keyPath: 'key' });
            ms.createIndex('dict', 'dictId', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.kanji)) {
            const ks = db.createObjectStore(STORES.kanji, { keyPath: 'id', autoIncrement: true });
            ks.createIndex('dict', 'dictId', { unique: false });
            ks.createIndex('character', 'character', { unique: false });
          }
          D.lastStage = 'upgraded:' + Array.from(db.objectStoreNames).join(',');
        } catch (e) {
          D.lastError = 'upgrade:' + (e.message || e);
          reject(e);
        }
      };
      req.onsuccess = () => {
        D.lastStage = 'open-ok';
        const db = req.result;
        db.onversionchange = () => {
          try { db.close(); } catch (e) {}
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        D.lastError = 'open:' + (req.error && req.error.message);
        dbPromise = null;
        reject(req.error || new Error(LF.t('无法打开词典数据库')));
      };
      req.onblocked = () => { D.lastError = 'blocked'; };
    });
    return dbPromise;
  }

  function requestP(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error(LF.t('数据库操作失败')));
    });
  }
  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error(LF.t('数据库写入失败')));
      tx.onabort = () => reject(tx.error || new Error(LF.t('数据库写入被中止')));
    });
  }

  let metaCache = null;
  async function allMeta() {
    if (metaCache) return metaCache.slice();
    D.lastStage = 'allMeta';
    const db = await openDb();
    D.lastStage = 'allMeta-open';
    const rows = await requestP(db.transaction(STORES.meta, 'readonly').objectStore(STORES.meta).getAll());
    D.lastStage = 'allMeta-get';
    const clean = rows
      .filter((m) => m && m.status !== 'importing')
      .sort((a, b) => (b.priority || 0) - (a.priority || 0) || (a.importedAt || 0) - (b.importedAt || 0) || String(a.id).localeCompare(String(b.id)));
    metaCache = clean;
    return clean.slice();
  }
  async function enabledMeta() {
    return (await allMeta()).filter((m) => m.enabled !== false);
  }

  function lower(s) {
    return String(s == null ? '' : s).toLowerCase();
  }
  function normKana(s) {
    return String(s == null ? '' : s).replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  }
  function asList(v) {
    if (v == null) return [];
    return Array.isArray(v) ? v.map(String).filter(Boolean) : String(v).split(/\s+/).filter(Boolean);
  }
  function naturalSort(a, b) {
    const na = parseInt((a.match(/(\d+)/) || [])[1] || '0', 10);
    const nb = parseInt((b.match(/(\d+)/) || [])[1] || '0', 10);
    return na - nb || a.localeCompare(b);
  }
  function sanitizeZipPath(rawName) {
    const s = String(rawName || '').replace(/\\/g, '/');
    if (!s || s.indexOf('\0') >= 0 || s.startsWith('/')) return null;
    const parts = s.split('/');
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] === '..') return null;
    }
    return parts.filter(Boolean).join('/');
  }
  function imageMimeFor(pathStr) {
    const m = String(pathStr || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? ALLOWED_IMAGE_MIME[m[1]] || '' : '';
  }

  /* ---------------------------------------------------------------- ZIP reader
     True streaming File.slice() / Blob.slice() ZIP parser.
     Reads ONLY the EOCD tail (<=66KB) and Central Directory slice, then streams
     each bank on demand via Blob.slice().stream() -> DecompressionStream without
     ever loading a 100-512MB archive into RAM. */
  async function zipEntriesFromBlob(blob) {
    const len = blob.size;
    if (len < 22) throw new Error(LF.t('不是有效的 ZIP 文件'));
    const tailLen = Math.min(len, 66000);
    const tailBuf = await blob.slice(len - tailLen, len).arrayBuffer();
    const tailDv = new DataView(tailBuf);
    let eocdInTail = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tailDv.getUint32(i, true) === 0x06054b50) {
        eocdInTail = i;
        break;
      }
    }
    if (eocdInTail < 0) throw new Error(LF.t('不是有效的 ZIP 文件'));
    const count = tailDv.getUint16(eocdInTail + 10, true);
    const cdSize = tailDv.getUint32(eocdInTail + 12, true);
    const cdOff = tailDv.getUint32(eocdInTail + 16, true);
    if (cdOff === 0xffffffff || count === 0xffff || cdSize === 0xffffffff) {
      throw new Error(LF.t('暂不支持 ZIP64 词典'));
    }
    if (cdOff + cdSize > len) throw new Error(LF.t('ZIP 中央目录偏移越界，文件可能已损坏'));
    const cdBuf = await blob.slice(cdOff, cdOff + cdSize).arrayBuffer();
    const dv = new DataView(cdBuf);
    const out = [];
    let p = 0;
    let totalDeclared = 0;
    const td = new TextDecoder('utf-8');
    for (let i = 0; i < count; i++) {
      if (p + 46 > cdSize || dv.getUint32(p, true) !== 0x02014b50) {
        throw new Error(LF.t('ZIP 中央目录结构损坏'));
      }
      const flags = dv.getUint16(p + 8, true);
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const usize = dv.getUint32(p + 24, true);
      const fnLen = dv.getUint16(p + 28, true);
      const exLen = dv.getUint16(p + 30, true);
      const coLen = dv.getUint16(p + 32, true);
      const localOff = dv.getUint32(p + 42, true);
      if (p + 46 + fnLen + exLen + coLen > cdSize) throw new Error(LF.t('ZIP 条目元信息越界'));
      const rawName = td.decode(new Uint8Array(cdBuf, p + 46, fnLen));
      p += 46 + fnLen + exLen + coLen;
      if (rawName.endsWith('/')) continue;
      if (flags & 1) throw new Error(LF.t('不支持加密的 ZIP 词典'));
      const safePath = sanitizeZipPath(rawName);
      if (!safePath) throw new Error(LF.t('词典 ZIP 包含非法路径：{0}', rawName.slice(0, 60)));
      if (localOff + 30 > len || localOff + 30 + csize > len) {
        throw new Error(LF.t('词典 ZIP 数据偏移越界：{0}', safePath));
      }
      if (usize > MAX_ENTRY_BYTES) {
        throw new Error(LF.t('词典单文件体积超出安全限制（192 MB）：{0}', safePath));
      }
      if (csize > 0 && usize / csize > MAX_INFLATION_RATIO && usize > 4 * 1024 * 1024) {
        throw new Error(LF.t('检测到异常高压缩比（疑似 ZIP 炸弹）：{0}', safePath));
      }
      totalDeclared += usize;
      if (totalDeclared > MAX_TOTAL_DECOMPRESSED) {
        throw new Error(LF.t('词典解压后总体积超出安全限制（2.5 GB）'));
      }
      out.push({
        name: safePath,
        baseName: safePath.replace(/^.*\//, ''),
        method: method,
        csize: csize,
        usize: usize,
        localOff: localOff
      });
    }
    return out;
  }

  async function readStreamWithCap(readable, maxBytes, label) {
    const reader = readable.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const res = await reader.read();
        if (res.done) break;
        const val = res.value;
        total += val.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch (e) {}
          throw new Error(LF.t('解压体积超出安全上限：{0}', label));
        }
        chunks.push(val);
      }
    } finally {
      try { reader.releaseLock(); } catch (e) {}
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      merged.set(chunks[i], offset);
      offset += chunks[i].byteLength;
    }
    return merged;
  }

  async function entryBytesFromBlob(blob, entry, maxBytes) {
    const lo = entry.localOff;
    if (lo + 30 > blob.size) throw new Error(LF.t('词典 ZIP 数据损坏：{0}', entry.name));
    const hdrBuf = await blob.slice(lo, lo + 30).arrayBuffer();
    const dv = new DataView(hdrBuf);
    if (dv.getUint32(0, true) !== 0x04034b50) {
      throw new Error(LF.t('词典 ZIP 数据损坏：{0}', entry.name));
    }
    const fnLen = dv.getUint16(26, true);
    const exLen = dv.getUint16(28, true);
    const start = lo + 30 + fnLen + exLen;
    if (start + entry.csize > blob.size) {
      throw new Error(LF.t('词典 ZIP 内容越界：{0}', entry.name));
    }
    const cap = maxBytes || MAX_ENTRY_BYTES;
    const rawBlob = blob.slice(start, start + entry.csize);
    if (entry.method === 0) {
      if (rawBlob.size > cap) throw new Error(LF.t('解压体积超出安全上限：{0}', entry.name));
      return new Uint8Array(await rawBlob.arrayBuffer());
    }
    if (entry.method !== 8) throw new Error(LF.t('不支持的 ZIP 压缩方式：{0}', entry.method));
    if (typeof DecompressionStream === 'undefined') throw new Error(LF.t('当前浏览器不支持解压词典，请升级 Chrome'));
    const stream = rawBlob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return readStreamWithCap(stream, cap, entry.name);
  }

  async function entryTextFromBlob(blob, entry) {
    const u8 = await entryBytesFromBlob(blob, entry, MAX_ENTRY_BYTES);
    return new TextDecoder('utf-8').decode(u8);
  }

  /* --------------------------------------------------------------- normalise */
  function normalizeTerm(entry, dictId) {
    if (!Array.isArray(entry) || !entry[0]) return null;
    const glossary = entry.length > 5 ? entry[5] : '';
    return {
      dictId: dictId,
      term: String(entry[0]),
      termLower: lower(entry[0]),
      reading: String(entry[1] || ''),
      tags: asList(entry[2]),
      rules: asList(entry[3]),
      score: Number(entry[4]) || 0,
      glossary: glossary,
      sequence: Number(entry[6]) || 0,
      termTags: asList(entry[7])
    };
  }

  function parseNumeric(val) {
    if (typeof val === 'number' && isFinite(val)) return val;
    if (typeof val === 'string') {
      const m = val.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
      if (m) return Number(m[0]);
    }
    return null;
  }

  /* Fully compliant Yomitan v1/v2/v3 frequency parser:
     Handles:
     - 42
     - "42" / "1,234"
     - { value: 42, displayValue: "42㋕" }
     - { reading: "たべる", frequency: 42 }
     - { reading: "たべる", frequency: { value: 42, displayValue: "42㋕" } }
     Never emits "[object Object]". */
  function normalizeFrequency(term, reading, data) {
    let rank = null;
    let display = '';
    let read = String(reading || '');

    if (typeof data === 'number' && isFinite(data)) {
      rank = data;
      display = String(data);
    } else if (typeof data === 'string') {
      display = data.trim();
      rank = parseNumeric(data);
    } else if (data && typeof data === 'object') {
      if (data.reading) read = String(data.reading);
      const inner = data.frequency != null ? data.frequency : data.freq != null ? data.freq : null;
      if (inner && typeof inner === 'object') {
        if (inner.displayValue != null && typeof inner.displayValue !== 'object') display = String(inner.displayValue);
        else if (inner.display != null && typeof inner.display !== 'object') display = String(inner.display);
        rank = parseNumeric(inner.value != null ? inner.value : inner.rank != null ? inner.rank : inner.frequency);
        if (!display && rank != null) display = String(rank);
      } else if (inner != null) {
        rank = parseNumeric(inner);
        if (typeof inner === 'string') display = inner.trim();
      }
      if (rank == null) {
        rank = parseNumeric(data.value != null ? data.value : data.rank);
      }
      if (!display) {
        if (data.displayValue != null && typeof data.displayValue !== 'object') display = String(data.displayValue);
        else if (data.display != null && typeof data.display !== 'object') display = String(data.display);
        else if (rank != null) display = String(rank);
      }
    }
    return {
      term: String(term || ''),
      reading: read,
      rank: rank,
      display: display || (rank != null ? String(rank) : '')
    };
  }

  function asNumArray(v) {
    if (v == null) return [];
    if (typeof v === 'number' && isFinite(v)) return [v];
    if (Array.isArray(v)) return v.map(Number).filter((n) => isFinite(n));
    return [];
  }

  function pitchItems(data) {
    let reading = '';
    let list = [];
    if (data == null) return { reading: '', items: [] };
    if (typeof data === 'string' || typeof data === 'number') list = [data];
    else if (Array.isArray(data)) list = data;
    else if (typeof data === 'object') {
      reading = String(data.reading || '');
      if (Array.isArray(data.pitches)) list = data.pitches;
      else if (Array.isArray(data.pitch)) list = data.pitch;
      else if (data.pattern || data.position != null) list = [data];
      else if (data.value) list = [data.value];
    }
    const items = [];
    list.forEach((item) => {
      if (item == null) return;
      if (typeof item === 'string') {
        if (/^[HL]+$/i.test(item)) items.push({ pattern: item.toUpperCase() });
        else {
          const m = item.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
          if (m) items.push({ position: Number(m[0]) });
        }
      } else if (typeof item === 'number' && isFinite(item)) {
        items.push({ position: item });
      } else if (typeof item === 'object') {
        const pattern = item.pattern || item.pitch || item.value;
        const rawPos = item.position != null ? item.position : item.accent;
        const pos = rawPos != null && isFinite(Number(rawPos)) ? Number(rawPos) : undefined;
        const nasal = asNumArray(item.nasal);
        const devoice = asNumArray(item.devoice);
        const tags = asList(item.tags);
        const out = {};
        if (typeof pattern === 'string' && /^[HL]+$/i.test(pattern)) out.pattern = pattern.toUpperCase();
        if (pos !== undefined) out.position = pos;
        if (nasal.length) out.nasal = nasal;
        if (devoice.length) out.devoice = devoice;
        if (tags.length) out.tags = tags;
        if (out.pattern || out.position !== undefined) items.push(out);
      }
    });
    return { reading: reading, items: items };
  }

  function normalizePitch(term, data) {
    const p = pitchItems(data);
    return {
      term: String(term || ''),
      reading: p.reading,
      pitches: p.items
    };
  }

  /* ---------------------------------------------------------------- import */
  async function addRows(store, rows, onProgress, chunkSize) {
    if (!rows.length) return;
    const db = await openDb();
    const CHUNK = chunkSize || (store === STORES.terms ? 1500 : store === STORES.media ? 60 : 2500);
    for (let i = 0; i < rows.length; i += CHUNK) {
      const tx = db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      const end = Math.min(i + CHUNK, rows.length);
      for (let k = i; k < end; k++) os.put(rows[k]);
      await txDone(tx);
      if (onProgress) onProgress(end, rows.length);
    }
  }

  async function addMeta(meta) {
    const db = await openDb();
    const tx = db.transaction(STORES.meta, 'readwrite');
    tx.objectStore(STORES.meta).put(meta);
    await txDone(tx);
    metaCache = null;
  }

  let orphanCleanDone = false;
  D.cleanupOrphans = async function () {
    const db = await openDb();
    const rows = await requestP(db.transaction(STORES.meta, 'readonly').objectStore(STORES.meta).getAll());
    const orphans = rows.filter((m) => m && m.status === 'importing');
    for (let i = 0; i < orphans.length; i++) {
      try { await D.remove(orphans[i].id); } catch (e) {}
    }
    return orphans.length;
  };

  D.importFile = async function (file, onProgress) {
    if (!file) throw new Error(LF.t('没有选择文件'));
    if (file.size > MAX_ARCHIVE_BYTES) throw new Error(LF.t('词典文件超过 1 GB，暂不支持'));
    const progress = onProgress || function () {};
    progress({ phase: 'reading', label: LF.t('正在解析词典 ZIP 目录…'), indeterminate: true });
    let entries;
    try {
      entries = await zipEntriesFromBlob(file);
    } catch (e) {
      throw new Error(e.message || LF.t('无法读取 ZIP'));
    }
    const byBase = Object.create(null);
    entries.forEach((e) => {
      if (!byBase[e.baseName]) byBase[e.baseName] = e;
    });
    // Multi-ZIP bundle support: a wrapper .zip containing multiple Yomitan .zip dictionaries
    if (!byBase['index.json']) {
      const nestedZips = entries.filter((e) => /\.zip$/i.test(e.baseName) && !e.name.startsWith('__MACOSX/'));
      if (nestedZips.length) {
        const allMetas = [];
        for (let ni = 0; ni < nestedZips.length; ni++) {
          const nz = nestedZips[ni];
          progress({ phase: 'reading', label: LF.t('正在解压合集包 ({0}/{1})：{2}', ni + 1, nestedZips.length, nz.baseName), done: ni, total: nestedZips.length });
          const bytes = await entryBytesFromBlob(file, nz, MAX_ARCHIVE_BYTES);
          const subFile = new File([bytes], nz.baseName, { type: 'application/zip' });
          const subMetas = await D.importFile(subFile, progress);
          subMetas.forEach((m) => allMetas.push(m));
        }
        return allMetas;
      }
      throw new Error(LF.t('ZIP 里没有 index.json，不是 Yomitan 词典'));
    }
    let index;
    try {
      index = JSON.parse(await entryTextFromBlob(file, byBase['index.json']));
    } catch (e) {
      throw new Error(LF.t('index.json 解析失败：{0}', e.message || e));
    }
    if (!index || typeof index !== 'object' || Array.isArray(index)) {
      throw new Error(LF.t('index.json 格式无效'));
    }
    const baseNames = Object.keys(byBase);
    const termBanks = baseNames.filter((n) => /^term_bank_\d+\.json$/.test(n)).sort(naturalSort);
    const metaBanks = baseNames.filter((n) => /^term_meta_bank_\d+\.json$/.test(n)).sort(naturalSort);
    const kanjiBanks = baseNames.filter((n) => /^kanji_bank_\d+\.json$/.test(n)).sort(naturalSort);
    const tagBanks = baseNames.filter((n) => /^tag_bank_\d+\.json$/.test(n)).sort(naturalSort);
    const stylesEntry = entries.find((e) => e.baseName.toLowerCase() === 'styles.css');
    const optionalCssEntry = entries.find((e) => e.baseName.toLowerCase() === 'optional.css');
    const imageEntries = entries.filter((e) => !!imageMimeFor(e.name));
    if (!termBanks.length && !metaBanks.length && !kanjiBanks.length) {
      throw new Error(LF.t('词典里没有 term_bank、kanji_bank 或 term_meta_bank'));
    }

    // Read optional dictionary styles.css + optional.css (Yomitan v3 standard styling)
    const cssParts = [];
    if (stylesEntry && stylesEntry.usize <= MAX_STYLES_BYTES) {
      try { cssParts.push(await entryTextFromBlob(file, stylesEntry)); } catch (e) {}
    }
    if (optionalCssEntry && optionalCssEntry.usize <= MAX_STYLES_BYTES) {
      try { cssParts.push(await entryTextFromBlob(file, optionalCssEntry)); } catch (e) {}
    }
    const dictStyles = cssParts.filter(Boolean).join('\n\n');

    // Parse tag_bank_*.json metadata into compact map
    const tagMap = Object.create(null);
    for (let ti = 0; ti < tagBanks.length; ti++) {
      try {
        const arr = JSON.parse(await entryTextFromBlob(file, byBase[tagBanks[ti]]));
        if (Array.isArray(arr)) {
          arr.forEach((t) => {
            if (!Array.isArray(t) || !t[0]) return;
            tagMap[String(t[0])] = {
              category: String(t[1] || ''),
              order: Number(t[2]) || 0,
              notes: String(t[3] || ''),
              score: Number(t[4]) || 0
            };
          });
        }
      } catch (e) {
        /* ignore optional malformed tag bank */
      }
    }

    const baseId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const title = String(index.title || file.name.replace(/\.zip$/i, '') || LF.t('未命名词典'));
    const freqMode = index.frequencyMode === 'occurrence-based' ? 'occurrence-based' : 'rank-based';
    const common = {
      importedAt: Date.now(),
      revision: String(index.revision || ''),
      author: String(index.author || ''),
      description: String(index.description || ''),
      attribution: String(index.attribution || ''),
      url: String(index.url || ''),
      format: Number(index.format) || 3,
      frequencyMode: freqMode,
      tagMap: tagMap,
      styles: dictStyles,
      fileName: String(file.name || ''),
      fileSize: Number(file.size) || 0,
      enabled: true,
      priority: 0
    };

    const createdIds = [];
    const rollback = async () => {
      for (let i = 0; i < createdIds.length; i++) {
        try { await D.remove(createdIds[i]); } catch (e) {}
      }
    };

    try {
      let hasTerm = false;
      let hasKanji = false;
      let termCount = 0;
      let kanjiCount = 0;
      let freqCount = 0;
      let pitchCount = 0;
      let freqMax = 0;
      let mediaCount = 0;

      const kanjiId = termBanks.length ? baseId + '-kanji' : baseId;
      const freqId = (termBanks.length || kanjiBanks.length) ? baseId + '-freq' : baseId;
      const pitchId = (termBanks.length || kanjiBanks.length) ? baseId + '-pitch' : baseId;

      if (termBanks.length) {
        hasTerm = true;
        createdIds.push(baseId);
        await addMeta(Object.assign({}, common, { id: baseId, title: title, kind: 'terms', count: 0, status: 'importing' }));
        for (let bi = 0; bi < termBanks.length; bi++) {
          const bank = termBanks[bi];
          progress({ phase: 'terms', label: LF.t('流式导入词条 {0}/{1}…', bi + 1, termBanks.length), done: bi, total: termBanks.length });
          let arr;
          try {
            arr = JSON.parse(await entryTextFromBlob(file, byBase[bank]));
          } catch (e) {
            throw new Error(LF.t('词条文件损坏：{0}（{1}）', bank, e.message));
          }
          if (!Array.isArray(arr)) continue;
          const rows = [];
          for (let k = 0; k < arr.length; k++) {
            const row = normalizeTerm(arr[k], baseId);
            if (row) rows.push(row);
          }
          termCount += rows.length;
          await addRows(STORES.terms, rows, (done, total) => {
            progress({ phase: 'terms', label: LF.t('写入词条 {0}/{1}…', bi + 1, termBanks.length), done: bi * 100000 + Math.round((done / Math.max(1, total)) * 100000), total: termBanks.length * 100000 });
          });
          // Yield to event loop so UI stays responsive on large dictionaries
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      // Extract safe raster images & strictly sanitized SVG gaiji referenced by term dictionary
      if (hasTerm && imageEntries.length) {
        let totalMediaBytes = 0;
        const mediaBatch = [];
        for (let ii = 0; ii < imageEntries.length; ii++) {
          const ie = imageEntries[ii];
          if (ie.usize > MAX_IMAGE_BYTES) continue;
          if (totalMediaBytes + ie.usize > MAX_TOTAL_MEDIA_BYTES) break;
          try {
            const bytes = await entryBytesFromBlob(file, ie, MAX_IMAGE_BYTES);
            const mime = imageMimeFor(ie.name);
            const rel = ie.name.replace(/^\.\/+/, '').replace(/^\/+/, '');
            if (mime === 'image/svg+xml') {
              const safeUri = LF.sanitizeSvgToDataUri ? LF.sanitizeSvgToDataUri(bytes) : '';
              if (!safeUri) continue;
              const b64 = safeUri.slice('data:image/svg+xml;base64,'.length);
              const bin = atob(b64);
              const cleanU8 = new Uint8Array(bin.length);
              for (let c = 0; c < bin.length; c++) cleanU8[c] = bin.charCodeAt(c);
              totalMediaBytes += cleanU8.byteLength;
              mediaBatch.push({
                key: baseId + '/' + rel,
                dictId: baseId,
                path: rel,
                mime: 'image/svg+xml',
                blob: new Blob([cleanU8], { type: 'image/svg+xml' })
              });
            } else {
              totalMediaBytes += bytes.byteLength;
              mediaBatch.push({
                key: baseId + '/' + rel,
                dictId: baseId,
                path: rel,
                mime: mime,
                blob: new Blob([bytes], { type: mime })
              });
            }
            mediaCount++;
            if (mediaBatch.length >= 60) {
              await addRows(STORES.media, mediaBatch, null, 60);
              mediaBatch.length = 0;
            }
          } catch (e) {
            /* skip unreadable single image */
          }
        }
        if (mediaBatch.length) await addRows(STORES.media, mediaBatch, null, 60);
      }

      if (metaBanks.length) {
        let registeredFreq = false;
        let registeredPitch = false;
        for (let bi = 0; bi < metaBanks.length; bi++) {
          const bank = metaBanks[bi];
          progress({ phase: 'meta', label: LF.t('正在读取词频和音调…'), done: bi, total: metaBanks.length });
          /* Some lists are one file of a million rows, so progress follows the rows. */
          const saved = (n, total) => progress({
            phase: 'meta',
            label: LF.t('已保存 {0} / {1} 条', n.toLocaleString(LF.locale()), total.toLocaleString(LF.locale())),
            done: bi + n / total,
            total: metaBanks.length
          });
          let arr;
          try {
            arr = JSON.parse(await entryTextFromBlob(file, byBase[bank]));
          } catch (e) {
            throw new Error(LF.t('词频 / 音调文件损坏：{0}', bank));
          }
          if (!Array.isArray(arr)) continue;
          const bankFreq = [];
          const bankPitch = [];
          for (let k = 0; k < arr.length; k++) {
            const e = arr[k];
            if (!Array.isArray(e) || e.length < 3) continue;
            const key = String(e[1] || '').toLowerCase();
            if (key === 'freq' || key === 'frequency') {
              const row = normalizeFrequency(e[0], '', e[2]);
              if (row.term) {
                row.dictId = freqId;
                if (typeof row.rank === 'number' && isFinite(row.rank) && row.rank > freqMax) freqMax = row.rank;
                bankFreq.push(row);
              }
            } else if (key === 'pitch' || key === 'pitchaccent' || key === 'accent') {
              const row = normalizePitch(e[0], e[2]);
              if (row.term && row.pitches.length) {
                row.dictId = pitchId;
                bankPitch.push(row);
              }
            }
          }
          if (bankFreq.length) {
            if (!registeredFreq) {
              registeredFreq = true;
              if (!createdIds.includes(freqId)) createdIds.push(freqId);
              await addMeta(Object.assign({}, common, { id: freqId, title: title + (hasTerm ? ' ' + LF.t('· 词频') : ''), kind: 'frequency', count: 0, status: 'importing' }));
            }
            freqCount += bankFreq.length;
            await addRows(STORES.freq, bankFreq, saved, 2500);
          }
          if (bankPitch.length) {
            if (!registeredPitch) {
              registeredPitch = true;
              if (!createdIds.includes(pitchId)) createdIds.push(pitchId);
              await addMeta(Object.assign({}, common, { id: pitchId, title: title + (hasTerm ? ' ' + LF.t('· 音调') : ''), kind: 'pitch', count: 0, status: 'importing' }));
            }
            pitchCount += bankPitch.length;
            await addRows(STORES.pitch, bankPitch, saved, 2500);
          }
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (kanjiBanks.length) {
        hasKanji = true;
        if (!createdIds.includes(kanjiId)) createdIds.push(kanjiId);
        await addMeta(Object.assign({}, common, {
          id: kanjiId, title: title + (hasTerm ? ' ' + LF.t('· 汉字') : ''), kind: 'kanji', count: 0, status: 'importing'
        }));
        for (let bi = 0; bi < kanjiBanks.length; bi++) {
          const bank = kanjiBanks[bi];
          progress({ phase: 'kanji', label: LF.t('流式导入汉字词典 {0}/{1}…', bi + 1, kanjiBanks.length), done: bi, total: kanjiBanks.length });
          let arr;
          try {
            arr = JSON.parse(await entryTextFromBlob(file, byBase[bank]));
          } catch (e) {
            throw new Error(LF.t('汉字文件损坏：{0}', bank));
          }
          if (!Array.isArray(arr)) continue;
          const rows = [];
          for (let k = 0; k < arr.length; k++) {
            const e = arr[k];
            if (!Array.isArray(e) || !e[0]) continue;
            rows.push({
              dictId: kanjiId,
              character: String(e[0]),
              onyomi: asList(e[1]),
              kunyomi: asList(e[2]),
              tags: asList(e[3]),
              meanings: Array.isArray(e[4]) ? e[4].map(String) : [String(e[4] || '')].filter(Boolean),
              stats: e[5] && typeof e[5] === 'object' ? e[5] : {}
            });
          }
          kanjiCount += rows.length;
          await addRows(STORES.kanji, rows, null, 2000);
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (!hasTerm && !hasKanji && !freqCount && !pitchCount) {
        throw new Error(LF.t('词典里没有可导入的日语词条、汉字、词频或音调数据'));
      }

      const metas = [];
      if (hasTerm) {
        metas.push(Object.assign({}, common, {
          id: baseId, title: title, kind: 'terms', count: termCount, mediaCount: mediaCount, status: 'ready'
        }));
      }
      if (hasKanji && kanjiCount) {
        metas.push(Object.assign({}, common, {
          id: kanjiId, title: title + (hasTerm ? ' ' + LF.t('· 汉字') : ''), kind: 'kanji', count: kanjiCount, status: 'ready'
        }));
      }
      if (freqCount) {
        metas.push(Object.assign({}, common, {
          id: freqId, title: title + (hasTerm || hasKanji ? ' ' + LF.t('· 词频') : ''), kind: 'frequency', count: freqCount,
          frequencyMode: freqMode, maxValue: freqMax, status: 'ready'
        }));
      }
      if (pitchCount) {
        metas.push(Object.assign({}, common, {
          id: pitchId, title: title + (hasTerm || hasKanji ? ' ' + LF.t('· 音调') : ''), kind: 'pitch', count: pitchCount, status: 'ready'
        }));
      }

      /* Strictly unique descending priority — never collides with existing dicts. */
      const existing = await allMeta();
      let nextPrio = existing.length
        ? Math.min.apply(null, existing.map((m) => Number(m.priority) || 0)) - 1
        : 100;
      for (let i = 0; i < metas.length; i++) {
        metas[i].priority = nextPrio--;
        await addMeta(metas[i]);
      }
      notifyDictChanged();
      progress({ phase: 'done', label: LF.t('导入完成'), done: 1, total: 1 });
      return metas;
    } catch (err) {
      await rollback();
      throw err;
    }
  };

  D.list = async function () {
    if (!orphanCleanDone) {
      orphanCleanDone = true;
      try { await D.cleanupOrphans(); } catch (e) {}
    }
    return allMeta();
  };

  D.setEnabled = async function (id, enabled) {
    const metas = await allMeta();
    const m = metas.find((x) => x.id === id);
    if (!m) return false;
    m.enabled = !!enabled;
    await addMeta(m);
    notifyDictChanged();
    return true;
  };

  D.move = async function (id, dir) {
    const metas = await allMeta();
    const i = metas.findIndex((x) => x.id === id);
    if (i < 0) return false;
    const j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || j >= metas.length) return false;
    // Swap in sorted list and reassign strictly unique descending priorities (heals any legacy collisions)
    const tmp = metas[i];
    metas[i] = metas[j];
    metas[j] = tmp;
    const basePrio = metas.length * 10;
    const db = await openDb();
    const tx = db.transaction(STORES.meta, 'readwrite');
    const os = tx.objectStore(STORES.meta);
    for (let k = 0; k < metas.length; k++) {
      metas[k].priority = basePrio - k * 10;
      os.put(metas[k]);
    }
    await txDone(tx);
    metaCache = null;
    notifyDictChanged();
    return true;
  };

  /* Reorder dictionaries cleanly (supports drag-and-drop within a category or globally) */
  D.reorder = async function (orderedIds) {
    if (!Array.isArray(orderedIds) || !orderedIds.length) return false;
    const metas = await allMeta();
    const byId = new Map(metas.map((m) => [m.id, m]));
    const next = [];
    const seen = new Set();
    orderedIds.forEach((id) => {
      if (byId.has(id) && !seen.has(id)) {
        seen.add(id);
        next.push(byId.get(id));
      }
    });
    metas.forEach((m) => {
      if (!seen.has(m.id)) next.push(m);
    });
    const basePrio = next.length * 10;
    const db = await openDb();
    const tx = db.transaction(STORES.meta, 'readwrite');
    const os = tx.objectStore(STORES.meta);
    for (let k = 0; k < next.length; k++) {
      next[k].priority = basePrio - k * 10;
      os.put(next[k]);
    }
    await txDone(tx);
    metaCache = null;
    notifyDictChanged();
    return true;
  };

  /* Safely supplement styles.css + optional.css for a historically imported dictionary without touching entries */
  D.patchStylesFromFile = async function (dictId, file) {
    if (!dictId || !file) throw new Error(LF.t('请选择对应的词典 ZIP 文件'));
    const metas = await allMeta();
    const target = metas.find((m) => m.id === dictId);
    if (!target) throw new Error(LF.t('未找到目标词典'));
    const entries = await zipEntriesFromBlob(file);
    const stylesEntry = entries.find((e) => e.baseName.toLowerCase() === 'styles.css');
    const optionalEntry = entries.find((e) => e.baseName.toLowerCase() === 'optional.css');
    if (!stylesEntry && !optionalEntry) return { updated: false, message: LF.t('该 ZIP 词典不包含 styles.css 或 optional.css（其样式已完整内嵌在词条结构中）') };
    const parts = [];
    if (stylesEntry) {
      if (stylesEntry.usize > MAX_STYLES_BYTES) throw new Error(LF.t('styles.css 超过 512 KB 限制'));
      parts.push(await entryTextFromBlob(file, stylesEntry));
    }
    if (optionalEntry && optionalEntry.usize <= MAX_STYLES_BYTES) {
      try { parts.push(await entryTextFromBlob(file, optionalEntry)); } catch (e) {}
    }
    const cssText = parts.filter(Boolean).join('\n\n');
    target.styles = cssText;
    if (!target.fileSize && file.size) target.fileSize = file.size;
    await addMeta(target);
    notifyDictChanged();
    return { updated: true, bytes: cssText.length };
  };

  D.storageEstimate = async function () {
    try {
      if (navigator && navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        return { usage: est.usage || 0, quota: est.quota || 0 };
      }
    } catch (e) {}
    return { usage: 0, quota: 0 };
  };

  D.lookupKanji = async function (text) {
    const chars = Array.from(String(text || '')).filter((ch) => /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(ch));
    const uniq = Array.from(new Set(chars)).slice(0, 8);
    if (!uniq.length) return [];
    const metas = (await enabledMeta()).filter((m) => m.kind === 'kanji');
    if (!metas.length) return [];
    const byId = new Map(metas.map((m) => [m.id, m]));
    const db = await openDb();
    if (!db.objectStoreNames.contains(STORES.kanji)) return [];
    const tx = db.transaction(STORES.kanji, 'readonly');
    const idx = tx.objectStore(STORES.kanji).index('character');
    const lists = await Promise.all(uniq.map((ch) => requestP(idx.getAll(ch)).catch(() => [])));
    const out = [];
    for (let i = 0; i < uniq.length; i++) {
      const rows = (lists[i] || []).filter((r) => byId.has(r.dictId));
      rows.sort((a, b) => (byId.get(b.dictId).priority || 0) - (byId.get(a.dictId).priority || 0));
      if (rows.length) {
        out.push({
          character: uniq[i],
          entries: rows.map((r) => Object.assign({ dictTitle: byId.get(r.dictId).title }, r))
        });
      }
    }
    return out;
  };

  async function removeFromStore(store, id) {
    const db = await openDb();
    /* Fetch only primary keys via dict index (zero value deserialization), then
       coalesce strictly consecutive integer keys into IDBKeyRange.bound runs so
       deleting a 500,000-entry dictionary executes in seconds instead of minutes. */
    const keys = await requestP(
      db.transaction(store, 'readonly').objectStore(store).index('dict').getAllKeys(IDBKeyRange.only(id))
    );
    if (!keys || !keys.length) return;

    const numeric = typeof keys[0] === 'number';
    if (numeric) {
      keys.sort((a, b) => a - b);
      const ranges = [];
      let start = keys[0];
      let end = keys[0];
      for (let i = 1; i < keys.length; i++) {
        if (keys[i] === end + 1) {
          end = keys[i];
        } else {
          ranges.push([start, end]);
          start = end = keys[i];
        }
      }
      ranges.push([start, end]);
      const CHUNK = 1500;
      for (let i = 0; i < ranges.length; i += CHUNK) {
        const tx = db.transaction(store, 'readwrite');
        const os = tx.objectStore(store);
        const stop = Math.min(i + CHUNK, ranges.length);
        for (let k = i; k < stop; k++) {
          const r = ranges[k];
          os.delete(r[0] === r[1] ? r[0] : IDBKeyRange.bound(r[0], r[1]));
        }
        await txDone(tx);
      }
      return;
    }

    // String primary keys (e.g. `media` store)
    const CHUNK = 2000;
    for (let i = 0; i < keys.length; i += CHUNK) {
      const tx = db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      const stop = Math.min(i + CHUNK, keys.length);
      for (let k = i; k < stop; k++) os.delete(keys[k]);
      await txDone(tx);
    }
  }

  D.remove = async function (id) {
    for (const store of [STORES.terms, STORES.freq, STORES.pitch, STORES.media, STORES.kanji]) {
      try { await removeFromStore(store, id); } catch (e) {}
    }
    if (LF.fushiCompat && LF.fushiCompat.removeMediaDirHandle) {
      try { await LF.fushiCompat.removeMediaDirHandle(id); } catch (e) {}
    }
    const db = await openDb();
    const tx = db.transaction(STORES.meta, 'readwrite');
    tx.objectStore(STORES.meta).delete(id);
    await txDone(tx);
    metaCache = null;
    notifyDictChanged();
    return true;
  };

  /* -------------------------------------------------------------- lookup API */
  const cache = new Map();
  const mediaUriCache = new Map();
  const freqCache = new Map();
  const termExistsCache = new Map();

  D.clearCache = function () {
    cache.clear();
    freqCache.clear();
    termExistsCache.clear();
    metaCache = null;
    if (mediaUriCache.size > 400) mediaUriCache.clear();
  };

  function collectImagePaths(node, out, depth) {
    if (depth > 40 || node == null) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) collectImagePaths(node[i], out, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    if (node.type === 'image' || (node.tag && String(node.tag).toLowerCase() === 'img')) {
      const p = String(node.path || (node.data && node.data.path) || '').trim();
      if (p && !/^data:/i.test(p)) out.add(p.replace(/^\.\/+/, '').replace(/^\/+/, ''));
    }
    if (node.content != null) collectImagePaths(node.content, out, depth + 1);
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve) => {
      if (!blob) return resolve('');
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  }

  async function resolveMediaMap(db, groups) {
    const needed = [];
    const onDemandByDict = new Map();
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (!g.meta || (!g.meta.mediaCount && !g.meta.onDemandMedia)) continue;
      const paths = new Set();
      for (let j = 0; j < g.entries.length; j++) {
        collectImagePaths(g.entries[j].glossary, paths, 0);
      }
      paths.forEach((p) => {
        const item = { dictId: g.id, path: p, key: g.id + '/' + p, onDemand: !!g.meta.onDemandMedia };
        needed.push(item);
      });
    }
    if (!needed.length) return {};
    const mediaMap = Object.create(null);
    const toFetch = [];
    for (let i = 0; i < needed.length; i++) {
      const item = needed[i];
      if (mediaUriCache.has(item.key)) {
        mediaMap[item.path] = mediaUriCache.get(item.key);
      } else if (item.onDemand) {
        if (!onDemandByDict.has(item.dictId)) onDemandByDict.set(item.dictId, []);
        onDemandByDict.get(item.dictId).push(item.path);
      } else {
        toFetch.push(item);
      }
    }
    if (toFetch.length) {
      const tx = db.transaction(STORES.media, 'readonly');
      const ms = tx.objectStore(STORES.media);
      const recs = await Promise.all(toFetch.map((it) => requestP(ms.get(it.key)).catch(() => null)));
      for (let i = 0; i < toFetch.length; i++) {
        const rec = recs[i];
        if (!rec || !rec.blob) continue;
        const dataUrl = await blobToDataUrl(rec.blob);
        if (dataUrl) {
          if (mediaUriCache.size > 400) mediaUriCache.clear();
          mediaUriCache.set(toFetch[i].key, dataUrl);
          mediaMap[toFetch[i].path] = dataUrl;
        }
      }
    }
    if (onDemandByDict.size && LF.fushiCompat && LF.fushiCompat.resolveOnDemandMedia) {
      for (const [dictId, paths] of onDemandByDict.entries()) {
        try {
          const resolved = await LF.fushiCompat.resolveOnDemandMedia(dictId, paths);
          Object.keys(resolved).forEach((p) => {
            const uri = resolved[p];
            if (!uri) return;
            if (mediaUriCache.size > 400) mediaUriCache.clear();
            mediaUriCache.set(dictId + '/' + p, uri);
            mediaMap[p] = uri;
          });
        } catch (e) {}
      }
    }
    return mediaMap;
  }

  function isPureKana(s) {
    const v = String(s || '').trim();
    return !!v && /^[\u3040-\u309f\u30a0-\u30ffー・\s]+$/.test(v);
  }

  function exactCandidates(term, pureKana) {
    const out = [];
    const add = (v) => {
      if (v && out.indexOf(v) < 0) out.push(v);
    };
    add(term);
    const lt = lower(term);
    if (lt !== term) add(lt);
    if (pureKana) {
      const nr = normKana(term);
      if (nr !== term) add(nr);
    }
    return out;
  }

  function isExactTermRow(row, term, pureKana) {
    if (!row || !row.term) return false;
    if (row.term === term) return true;
    if (lower(row.term) === lower(term)) return true;
    if (pureKana && normKana(row.term) === normKana(term)) return true;
    return false;
  }

  /* Score POS affinity between a dictionary entry and the analyzed token POS.
     Returns 0 (strong match), 1 (neutral/secondary/aux), or 2 (mismatch) so main verb
     senses (e.g. やる main verb) rank ahead of auxiliary/suffix/unrelated POS entries
     without hiding any valid dictionary sense. */
  function entryPosRank(entry, wantPos) {
    if (!wantPos) return 1;
    const w = String(wantPos).toLowerCase();
    const tokens = []
      .concat(entry.rules || [])
      .concat(entry.tags || [])
      .concat(entry.termTags || [])
      .join(' ')
      .toLowerCase();
    const glossLead = LF.glossaryText ? LF.glossaryText(entry.glossary).slice(0, 48) : '';
    const isAuxOrSuffix = /\b(?:aux|aux-v|aux-adj|suf|pref|prt|conj|int|exp)\b/.test(tokens) ||
      /(?:^|[\s〔〈【（\[])(?:助動|助詞|補助|接尾|接頭|感嘆|感動)/.test(glossLead);
    const isVerb = /\b(?:v1|v5|vs|vk|vz|vi|vt|verb)\b/.test(tokens) ||
      /(?:^|[\s〔〈【（\[])(?:自五|他五|自他五|自一|他一|自他一|動五|動一|動詞|サ変|カ変|自サ|他サ)/.test(glossLead);
    const isAdj = /\b(?:adj-i|adj-na|adj|adjective)\b/.test(tokens) ||
      /(?:^|[\s〔〈【（\[])(?:形|形動|形容詞|形容動詞)/.test(glossLead);
    const isNoun = /\b(?:n|noun|pn|n-adv|n-t)\b/.test(tokens) ||
      /(?:^|[\s〔〈【（\[])(?:名|名詞|固有名詞|代名)/.test(glossLead);
    const isAdv = /\b(?:adv|adverb)\b/.test(tokens) ||
      /(?:^|[\s〔〈【（\[])(?:副|副詞)/.test(glossLead);

    if (w === 'v') {
      if (isVerb && !isAuxOrSuffix) return 0;
      if (isAuxOrSuffix) return 1;
      if (isNoun || isAdj || isAdv) return 2;
      return 1;
    }
    if (w === 'adj') {
      if (isAdj && !isAuxOrSuffix) return 0;
      if (isVerb || isNoun) return 2;
      return 1;
    }
    if (w === 'n' || w === 'prop' || w === 'pron') {
      if (isNoun && !isAuxOrSuffix) return 0;
      if (isVerb || isAuxOrSuffix) return 2;
      return 1;
    }
    if (w === 'adv') {
      if (isAdv) return 0;
      if (isVerb) return 2;
      return 1;
    }
    if (w === 'aux' || w === 'prt') {
      return isAuxOrSuffix ? 0 : 1;
    }
    return 1;
  }

  /* Compute best frequency across rank-based and occurrence-based dictionaries.
     Respects dictionary.freqDisplayMode ('priority' | 'best-rank' | 'all') and
     NEVER mixes/averages incompatible corpus scales. */
  function computeBestFrequency(frequencies, wantRead, displayMode) {
    if (!frequencies || !frequencies.length) return null;
    const normWant = normKana(wantRead);
    const valid = frequencies.filter((f) => typeof f.rank === 'number' && isFinite(f.rank));
    if (!valid.length) return null;

    // Prefer exact reading match when reading is provided
    const readExact = normWant
      ? valid.filter((f) => !f.reading || normKana(f.reading) === normWant)
      : valid;
    const pool = readExact.length ? readExact : valid;
    const mode = displayMode || (LF.getSetting ? LF.getSetting('dictionary.freqDisplayMode', 'priority') : 'priority');

    if (mode === 'priority') {
      const sorted = pool.slice().sort((a, b) => {
        const aExact = normWant && a.reading && normKana(a.reading) === normWant ? 0 : 1;
        const bExact = normWant && b.reading && normKana(b.reading) === normWant ? 0 : 1;
        return aExact - bExact || (b.priority || 0) - (a.priority || 0) || (a.rank - b.rank);
      });
      const top = sorted[0];
      if (top.frequencyMode === 'occurrence-based') {
        const maxV = Math.max(top.maxValue || 100000, top.rank, 100);
        const ratio = Math.log1p(top.rank) / Math.log1p(maxV);
        const estRank = Math.max(1, Math.round(60000 * Math.pow(1 - Math.min(1, ratio), 2.4)));
        return {
          rank: estRank,
          occurrence: top.rank,
          display: top.display || (LF.t('{0} 次', Math.round(top.rank).toLocaleString(LF.locale()))),
          mode: 'occurrence-based',
          title: top.title || '',
          entries: frequencies
        };
      }
      return {
        rank: top.rank,
        display: top.display || ('#' + Math.round(top.rank)),
        mode: 'rank-based',
        title: top.title || '',
        entries: frequencies
      };
    }

    const rankBased = pool.filter((f) => f.frequencyMode !== 'occurrence-based' && f.rank > 0);
    const occBased = pool.filter((f) => f.frequencyMode === 'occurrence-based' && f.rank >= 0);

    if (rankBased.length) {
      // Rank-based: smaller rank = more frequent; tie-break by exact reading then dict priority
      rankBased.sort((a, b) => {
        const aExact = normWant && a.reading && normKana(a.reading) === normWant ? 0 : 1;
        const bExact = normWant && b.reading && normKana(b.reading) === normWant ? 0 : 1;
        return aExact - bExact || a.rank - b.rank || (b.priority || 0) - (a.priority || 0);
      });
      return {
        rank: rankBased[0].rank,
        display: rankBased[0].display || ('#' + Math.round(rankBased[0].rank)),
        mode: 'rank-based',
        title: rankBased[0].title || '',
        entries: frequencies
      };
    }

    if (occBased.length) {
      // Occurrence-based (e.g. Innocent Corpus): LARGER count = more frequent!
      occBased.sort((a, b) => {
        const aExact = normWant && a.reading && normKana(a.reading) === normWant ? 0 : 1;
        const bExact = normWant && b.reading && normKana(b.reading) === normWant ? 0 : 1;
        return aExact - bExact || b.rank - a.rank || (b.priority || 0) - (a.priority || 0);
      });
      const top = occBased[0];
      const maxV = Math.max(top.maxValue || 100000, top.rank, 100);
      const ratio = Math.log1p(top.rank) / Math.log1p(maxV);
      const estRank = Math.max(1, Math.round(60000 * Math.pow(1 - Math.min(1, ratio), 2.4)));
      return {
        rank: estRank,
        occurrence: top.rank,
        display: top.display || (LF.t('{0} 次', Math.round(top.rank).toLocaleString(LF.locale()))),
        mode: 'occurrence-based',
        title: top.title || '',
        entries: frequencies
      };
    }
    return null;
  }

  D.lookup = async function (term, reading, opts) {
    term = String(term || '').trim();
    reading = String(reading || '').trim();
    const o = opts || {};
    const surface = String(o.surface || '').trim();
    const wantPos = String(o.pos || '').trim();
    if (!term) {
      return {
        term: '', reading: '', matchType: 'none',
        groups: [], readingCandidates: [], frequencies: [], bestFrequency: null, pitches: [], mediaMap: {}
      };
    }
    const key = 'L|' + term + '|' + reading + '|' + (surface && surface !== term ? surface : '') + '|' + wantPos;
    if (cache.has(key)) return cache.get(key);

    const metas = await enabledMeta();
    const byId = new Map(metas.map((m) => [m.id, m]));
    const db = await openDb();
    const pureKana = isPureKana(term);
    const normTermKana = pureKana ? normKana(term) : '';
    const normWant = normKana(reading || (pureKana ? term : ''));
    const cands = exactCandidates(term, pureKana);

    /* Phase 1: Single multi-store readonly transaction.
       For kanji/mixed words (e.g. 京都), NEVER query the reading index into primary
       terms/freq/pitch — otherwise homophones (凶徒/兇徒/教徒) contaminate main results,
       pitch accent, frequency, and card definitions!
       For pure-kana queries (e.g. きょうと / たべる), reading index matches are legitimate. */
    const tx = db.transaction([STORES.terms, STORES.freq, STORES.pitch], 'readonly');
    const termStore = tx.objectStore(STORES.terms);
    const freqStore = tx.objectStore(STORES.freq);
    const pitchStore = tx.objectStore(STORES.pitch);

    const termReqs = [];
    const freqReqs = [];
    const pitchReqs = [];

    for (let i = 0; i < cands.length; i++) {
      const v = cands[i];
      termReqs.push(requestP(termStore.index('term').getAll(v)));
      freqReqs.push(requestP(freqStore.index('term').getAll(v)));
      pitchReqs.push(requestP(pitchStore.index('term').getAll(v)));
    }
    const lt = lower(term);
    if (lt !== term) {
      termReqs.push(requestP(termStore.index('termLower').getAll(lt)));
    }
    if (pureKana) {
      termReqs.push(requestP(termStore.index('reading').getAll(term)));
      freqReqs.push(requestP(freqStore.index('reading').getAll(term)));
      pitchReqs.push(requestP(pitchStore.index('reading').getAll(term)));
      if (normTermKana && normTermKana !== term) {
        termReqs.push(requestP(termStore.index('reading').getAll(normTermKana)));
        freqReqs.push(requestP(freqStore.index('reading').getAll(normTermKana)));
        pitchReqs.push(requestP(pitchStore.index('reading').getAll(normTermKana)));
      }
    }

    const [termLists, freqLists, pitchLists] = await Promise.all([
      Promise.all(termReqs),
      Promise.all(freqReqs),
      Promise.all(pitchReqs)
    ]);

    const seenTerm = new Set();
    const entries = [];
    for (let i = 0; i < termLists.length; i++) {
      const rows = termLists[i];
      for (let j = 0; j < rows.length; j++) {
        const r = rows[j];
        if (!byId.has(r.dictId) || seenTerm.has(r.id)) continue;
        if (!pureKana && !isExactTermRow(r, term, false)) continue;
        seenTerm.add(r.id);
        entries.push(r);
      }
    }

    const groupsMap = new Map();
    entries.forEach((r) => {
      const m = byId.get(r.dictId);
      if (!m) return;
      if (!groupsMap.has(m.id)) {
        groupsMap.set(m.id, {
          id: m.id,
          title: m.title,
          kind: m.kind,
          meta: m,
          tagMap: m.tagMap || {},
          styles: m.styles || '',
          entries: []
        });
      }
      groupsMap.get(m.id).entries.push(r);
    });
    const groups = Array.from(groupsMap.values()).sort((a, b) => (b.meta.priority || 0) - (a.meta.priority || 0));
    groups.forEach((g) => {
      g.entries.sort((a, b) => {
        const aPos = entryPosRank(a, wantPos);
        const bPos = entryPosRank(b, wantPos);
        const aExactTerm = isExactTermRow(a, term, pureKana) ? 0 : 1;
        const bExactTerm = isExactTermRow(b, term, pureKana) ? 0 : 1;
        const aReadEmpty = !a.reading ? 0 : 1;
        const bReadEmpty = !b.reading ? 0 : 1;
        const aExactRead = normWant
          ? ((!a.reading || normKana(a.reading) === normWant) ? 0 : 1)
          : aReadEmpty;
        const bExactRead = normWant
          ? ((!b.reading || normKana(b.reading) === normWant) ? 0 : 1)
          : bReadEmpty;
        return aPos - bPos || aExactTerm - bExactTerm || aExactRead - bExactRead || (b.score || 0) - (a.score || 0) || a.term.length - b.term.length;
      });
    });

    /* Segregated reading-only candidates (homophones) ONLY when a non-kana word
       has ZERO exact term matches in enabled term dicts. Never mixed into `groups`,
       `frequencies`, `bestFrequency`, `pitches`, or `LF.cardMeaning`. */
    const readingCandidates = [];
    if (!pureKana && !groups.length && normWant) {
      const candTx = db.transaction(STORES.terms, 'readonly');
      const candStore = candTx.objectStore(STORES.terms);
      const rReqs = [requestP(candStore.index('reading').getAll(normWant)).catch(() => [])];
      if (reading && reading !== normWant) {
        rReqs.push(requestP(candStore.index('reading').getAll(reading)).catch(() => []));
      }
      rReqs.push(requestP(candStore.index('term').getAll(normWant)).catch(() => []));
      const rLists = await Promise.all(rReqs);
      const seenCand = new Set();
      const candMap = new Map();
      let totalCand = 0;
      for (let i = 0; i < rLists.length && totalCand < 24; i++) {
        const rows = rLists[i] || [];
        for (let j = 0; j < rows.length && totalCand < 24; j++) {
          const r = rows[j];
          const m = byId.get(r.dictId);
          if (!m || seenCand.has(r.id)) continue;
          seenCand.add(r.id);
          if (!candMap.has(m.id)) {
            candMap.set(m.id, { id: m.id, title: m.title, kind: m.kind, meta: m, tagMap: m.tagMap || {}, entries: [] });
          }
          if (candMap.get(m.id).entries.length < 4) {
            candMap.get(m.id).entries.push(r);
            totalCand++;
          }
        }
      }
      candMap.forEach((g) => readingCandidates.push(g));
      readingCandidates.sort((a, b) => (b.meta.priority || 0) - (a.meta.priority || 0));
    }

    // Deduplicate frequencies by (dictId, term, reading) — strict term match for kanji words!
    const seenFreq = new Set();
    const frequencies = [];
    for (let i = 0; i < freqLists.length; i++) {
      const rows = freqLists[i];
      for (let j = 0; j < rows.length; j++) {
        const r = rows[j];
        const m = byId.get(r.dictId);
        if (!m) continue;
        if (!pureKana && !isExactTermRow(r, term, false)) continue;
        const dk = r.dictId + '|' + r.term + '|' + normKana(r.reading);
        if (seenFreq.has(dk)) continue;
        seenFreq.add(dk);
        frequencies.push(Object.assign({
          title: m.title,
          priority: m.priority || 0,
          frequencyMode: m.frequencyMode || 'rank-based',
          maxValue: m.maxValue || 0
        }, r));
      }
    }
    frequencies.sort((a, b) => {
      const aTerm = isExactTermRow(a, term, pureKana) ? 0 : 1;
      const bTerm = isExactTermRow(b, term, pureKana) ? 0 : 1;
      const aRead = normWant && a.reading && normKana(a.reading) === normWant ? 0 : 1;
      const bRead = normWant && b.reading && normKana(b.reading) === normWant ? 0 : 1;
      return aTerm - bTerm || aRead - bRead || (b.priority || 0) - (a.priority || 0);
    });

    // Deduplicate pitches by (dictId, term, reading) — strict term match for kanji words!
    const seenPitch = new Set();
    const pitches = [];
    for (let i = 0; i < pitchLists.length; i++) {
      const rows = pitchLists[i];
      for (let j = 0; j < rows.length; j++) {
        const r = rows[j];
        const m = byId.get(r.dictId);
        if (!m) continue;
        if (!pureKana && !isExactTermRow(r, term, false)) continue;
        const dk = r.dictId + '|' + r.term + '|' + normKana(r.reading);
        if (seenPitch.has(dk)) continue;
        seenPitch.add(dk);
        pitches.push(Object.assign({ title: m.title, priority: m.priority || 0 }, r));
      }
    }
    pitches.sort((a, b) => {
      const aTerm = isExactTermRow(a, term, pureKana) ? 0 : 1;
      const bTerm = isExactTermRow(b, term, pureKana) ? 0 : 1;
      const aRead = normWant && a.reading && normKana(a.reading) === normWant ? 0 : 1;
      const bRead = normWant && b.reading && normKana(b.reading) === normWant ? 0 : 1;
      return aTerm - bTerm || aRead - bRead || (b.priority || 0) - (a.priority || 0);
    });

    // Fallback to builtin starter pitch only if no imported pitch dict matched exact term
    let finalPitches = pitches;
    if (!finalPitches.length) {
      const b = D.builtinPitch(term);
      if (b && (!normWant || normKana(b.reading) === normWant)) {
        finalPitches = [{ title: LF.t('内置示例音调'), builtin: true, term: term, reading: b.reading, pitches: [{ position: b.position }] }];
      }
    }

    const bestFrequency = computeBestFrequency(frequencies, reading);
    const mediaMap = await resolveMediaMap(db, groups.concat(readingCandidates));
    const matchType = groups.length
      ? (pureKana ? 'kana' : (surface && surface !== term ? 'inflected' : 'exact'))
      : 'none';

    const result = {
      term: term,
      reading: reading,
      surface: surface || term,
      matchType: matchType,
      groups: groups,
      readingCandidates: readingCandidates,
      frequencies: frequencies,
      bestFrequency: bestFrequency,
      pitches: finalPitches,
      mediaMap: mediaMap
    };
    if (cache.size > 1200) cache.clear();
    cache.set(key, result);
    return result;
  };

  D.frequencyFor = async function (term, reading) {
    const map = await D.batchFrequencies([{ term: term, reading: reading }]);
    return map.get(String(term || '').trim() + '|' + String(reading || '').trim()) || null;
  };

  /* Single-transaction batched frequency enrichment (eliminates 1,800 IDB tx/video storm
     and removes the legacy 120-word cutoff). Queries ONLY the `freq` store. */
  D.batchFrequencies = async function (items) {
    const out = new Map();
    if (!Array.isArray(items) || !items.length) return out;
    const metas = await enabledMeta();
    const freqMetas = metas.filter((m) => m.kind === 'frequency');
    if (!freqMetas.length) return out;
    const byId = new Map(freqMetas.map((m) => [m.id, m]));

    const misses = [];
    const uniqueTerms = new Set();
    for (let i = 0; i < items.length; i++) {
      const term = String(items[i].term || '').trim();
      const reading = String(items[i].reading || '').trim();
      if (!term) continue;
      const k = term + '|' + reading;
      if (out.has(k)) continue;
      if (freqCache.has(k)) {
        const cached = freqCache.get(k);
        if (cached) out.set(k, cached);
        continue;
      }
      misses.push({ key: k, term: term, reading: reading });
      uniqueTerms.add(term);
    }
    if (!misses.length) return out;

    const db = await openDb();
    const tx = db.transaction(STORES.freq, 'readonly');
    const idx = tx.objectStore(STORES.freq).index('term');
    const termList = Array.from(uniqueTerms);
    const rawLists = await Promise.all(termList.map((t) => requestP(idx.getAll(t)).catch(() => [])));
    const rowsByTerm = new Map();
    for (let i = 0; i < termList.length; i++) {
      const valid = [];
      const rows = rawLists[i];
      for (let j = 0; j < rows.length; j++) {
        const r = rows[j];
        const m = byId.get(r.dictId);
        if (!m) continue;
        valid.push(Object.assign({
          title: m.title,
          priority: m.priority || 0,
          frequencyMode: m.frequencyMode || 'rank-based',
          maxValue: m.maxValue || 0
        }, r));
      }
      if (valid.length) rowsByTerm.set(termList[i], valid);
    }

    for (let i = 0; i < misses.length; i++) {
      const item = misses[i];
      const rows = rowsByTerm.get(item.term);
      const best = rows ? computeBestFrequency(rows, item.reading) : null;
      if (freqCache.size > 8000) freqCache.clear();
      freqCache.set(item.key, best);
      if (best) out.set(item.key, best);
    }
    return out;
  };

  /* Single-transaction key-only existence check for Kuromoji compound word linkage.
     Checks if candidate compounds exist in enabled Yomitan term dictionaries without
     deserializing glossary trees when all term dicts are enabled. */
  D.batchHasTerms = async function (terms) {
    const hit = new Set();
    if (!Array.isArray(terms) || !terms.length) return hit;
    const allM = await allMeta();
    const termDicts = allM.filter((m) => m.kind === 'terms');
    const enabledTermDicts = termDicts.filter((m) => m.enabled !== false);
    if (!enabledTermDicts.length) return hit;
    const allEnabled = enabledTermDicts.length === termDicts.length;
    const enabledSet = new Set(enabledTermDicts.map((m) => m.id));

    const misses = [];
    for (let i = 0; i < terms.length; i++) {
      const t = String(terms[i] || '').trim();
      if (!t) continue;
      if (termExistsCache.has(t)) {
        if (termExistsCache.get(t)) hit.add(t);
      } else {
        misses.push(t);
      }
    }
    if (!misses.length) return hit;

    const db = await openDb();
    const tx = db.transaction(STORES.terms, 'readonly');
    const idx = tx.objectStore(STORES.terms).index('term');
    if (allEnabled) {
      const keys = await Promise.all(misses.map((t) => requestP(idx.getKey(t)).catch(() => undefined)));
      for (let i = 0; i < misses.length; i++) {
        const exists = keys[i] !== undefined;
        if (termExistsCache.size > 12000) termExistsCache.clear();
        termExistsCache.set(misses[i], exists);
        if (exists) hit.add(misses[i]);
      }
    } else {
      const lists = await Promise.all(misses.map((t) => requestP(idx.getAll(t, 8)).catch(() => [])));
      for (let i = 0; i < misses.length; i++) {
        const exists = lists[i].some((r) => enabledSet.has(r.dictId));
        if (termExistsCache.size > 12000) termExistsCache.clear();
        termExistsCache.set(misses[i], exists);
        if (exists) hit.add(misses[i]);
      }
    }
    return hit;
  };

  D.pitchFor = async function (term, reading) {
    const r = await D.lookup(term, reading);
    return r.pitches || [];
  };

  D.stats = async function () {
    const metas = await allMeta();
    const counts = {
      terms: 0, kanji: 0, frequency: 0, pitch: 0, total: metas.length,
      byKind: { terms: 0, kanji: 0, frequency: 0, pitch: 0 },
      enabledByKind: { terms: 0, kanji: 0, frequency: 0, pitch: 0 },
      enabledTotal: 0
    };
    metas.forEach((m) => {
      const k = m.kind;
      if (k in counts.byKind) counts.byKind[k]++;
      if (m.enabled !== false) {
        counts.enabledTotal++;
        if (k in counts.enabledByKind) counts.enabledByKind[k]++;
      }
      if (k === 'terms') counts.terms += m.count || 0;
      if (k === 'kanji') counts.kanji += m.count || 0;
      if (k === 'frequency') counts.frequency += m.count || 0;
      if (k === 'pitch') counts.pitch += m.count || 0;
    });
    return counts;
  };

  D.search = async function (query, limit) {
    query = String(query || '').trim();
    if (!query) return [];
    limit = Math.max(1, Math.min(500, limit || 80));
    const metas = await enabledMeta();
    const byId = new Map(metas.map((m) => [m.id, m]));
    const db = await openDb();
    const out = [];
    const seen = new Set();
    const prefix = lower(query);
    const upper = prefix + '\uffff';
    const readingPrefix = query;
    const readingUpper = query + '\uffff';
    const scan = (indexName, lo, hi) =>
      new Promise((resolve) => {
        const store = db.transaction(STORES.terms, 'readonly').objectStore(STORES.terms);
        const idx = store.index(indexName);
        const range = IDBKeyRange.bound(lo, hi);
        const req = idx.openCursor(range);
        req.onsuccess = () => {
          const cur = req.result;
          if (!cur || out.length >= limit) return resolve();
          const r = cur.value;
          if (byId.has(r.dictId) && !seen.has(r.id)) {
            seen.add(r.id);
            out.push(r);
          }
          cur.continue();
        };
        req.onerror = () => resolve();
      });
    await scan('termLower', prefix, upper);
    if (out.length < limit && isPureKana(query)) await scan('reading', readingPrefix, readingUpper);
    out.sort((a, b) =>
      (a.term === query ? 0 : 1) - (b.term === query ? 0 : 1) ||
      (a.term.startsWith(query) ? 0 : 1) - (b.term.startsWith(query) ? 0 : 1) ||
      (a.term.length - b.term.length) ||
      (byId.get(b.dictId).priority || 0) - (byId.get(a.dictId).priority || 0) ||
      (b.score || 0) - (a.score || 0) ||
      a.term.localeCompare(b.term)
    );
    const sliced = out.slice(0, limit);
    // Resolve any media images for matched search results
    const fakeGroups = [];
    const byDict = new Map();
    sliced.forEach((r) => {
      const m = byId.get(r.dictId);
      if (!m || !m.mediaCount) return;
      if (!byDict.has(m.id)) {
        const g = { id: m.id, meta: m, entries: [] };
        byDict.set(m.id, g);
        fakeGroups.push(g);
      }
      byDict.get(m.id).entries.push(r);
    });
    const mediaMap = fakeGroups.length ? await resolveMediaMap(db, fakeGroups) : {};
    return sliced.map((r) => {
      const m = byId.get(r.dictId);
      return Object.assign({
        dictTitle: m.title,
        dictKind: m.kind,
        dictStyles: m.styles || '',
        tagMap: m.tagMap || {},
        mediaMap: mediaMap
      }, r);
    });
  };

  /* ------------------------------------------------------- rich definitions */
  D.glossaryHtml = function (glossary, mediaMap, opts) {
    return LF.glossaryHtml ? LF.glossaryHtml(glossary, mediaMap, opts) : '';
  };

  /* Internal helpers exposed cleanly for local compatibility importers (e.g. fushi-compat.js) */
  D._internal = {
    STORES: STORES,
    openDb: openDb,
    addRows: addRows,
    addMeta: addMeta,
    allMeta: allMeta,
    notifyDictChanged: notifyDictChanged,
    peekZipMeta: async function (file) {
      const entries = await zipEntriesFromBlob(file);
      const byBase = Object.create(null);
      entries.forEach((e) => { if (!byBase[e.baseName]) byBase[e.baseName] = e; });
      if (!byBase['index.json']) return null;
      const index = JSON.parse(await entryTextFromBlob(file, byBase['index.json']));
      const names = Object.keys(byBase);
      const hasTerms = names.some((n) => /^term_bank_\d+\.json$/.test(n));
      const hasKanji = names.some((n) => /^kanji_bank_\d+\.json$/.test(n));
      const hasMeta = names.some((n) => /^term_meta_bank_\d+\.json$/.test(n));
      let kind = hasTerms ? 'terms' : hasKanji ? 'kanji' : 'frequency';
      if (!hasTerms && !hasKanji && hasMeta) {
        const firstMeta = names.find((n) => /^term_meta_bank_\d+\.json$/.test(n));
        if (firstMeta) {
          try {
            const sample = await entryTextFromBlob(file, byBase[firstMeta]);
            if (/"pitch"/i.test(sample.slice(0, 600))) kind = 'pitch';
          } catch (e) {}
        }
      }
      const imgs = entries.filter((e) => !!imageMimeFor(e.name));
      return {
        index: index,
        title: String(index.title || file.name.replace(/\.zip$/i, '') || LF.t('未命名词典')),
        revision: String(index.revision || ''),
        author: String(index.author || ''),
        kind: kind,
        hasStyles: entries.some((e) => e.baseName.toLowerCase() === 'styles.css' || e.baseName.toLowerCase() === 'optional.css'),
        mediaCount: imgs.length,
        mediaBytes: imgs.reduce((acc, it) => acc + (it.usize || 0), 0)
      };
    }
  };

  /* ---------------------------------------------------------------- pitch */
  D.morae = LF.morae;
  D.patternFromPosition = LF.patternFromPosition;
  D.positionFromPattern = LF.positionFromPattern;
  D.pitchView = LF.pitchView;
  D.pitchViews = LF.pitchViews;
  D.accentNumber = LF.accentNumber;
  D.builtinPitch = LF.builtinPitch;
  D.BUILTIN_PITCH_COUNT = Object.keys(LF.BUILTIN_PITCH || {}).length;
})(typeof window !== 'undefined' ? window : globalThis);
