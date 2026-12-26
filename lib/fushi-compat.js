/* Tsumugu Local High-Quality Dictionary & Audio Compatibility Layer
   Strictly independent (no external app/daemon required, zero hardcoded personal paths,
   zero copying of commercial media/audio databases):
   - Zero-copy read-only SQLite audio database via FileSystemFileHandle + TsumuguSqliteReader
   - Zero-copy on-demand media.idx / media.bin image & sanitized SVG gaiji loader
   - Streaming importer for .fushidicts_3 unpacked dictionary directories (blobs.bin + dict.zstd / blobs3.bin)
   - Generic user-selected local directory scanner (standard Yomitan .zip + .fushidicts_3 dirs) */
(function (root) {
  'use strict';
  const LF = (root.LF = root.LF || {});
  const FC = (LF.fushiCompat = LF.fushiCompat || {});

  const HANDLE_DB_NAME = 'tsumugu-local-handles';
  const HANDLE_DB_VERSION = 1;
  const HANDLE_STORE = 'handles';
  const AUDIO_HANDLE_KEY = 'local-audio-db';
  const ZSTD_MAGIC = 0xfd2fb528;

  const SUB_SOURCES = [
    { id: 'nhk16', name: 'NHK 2016', get hint() { return LF.t('NHK 日本语发音词典真人录音'); } },
    { id: 'shinmeikai8', get name() { return LF.t('新明解第八版'); }, get hint() { return LF.t('新明解国语辞典真人录音'); } },
    { id: 'daijisen', get name() { return LF.t('大辞泉'); }, get hint() { return LF.t('小学馆大辞泉真人录音'); } },
    { id: 'jpod', name: 'JapanesePod101', get hint() { return LF.t('本地离线 JPod101 真人录音'); } },
    { id: 'forvo', name: 'Forvo', get hint() { return LF.t('Forvo 母语者真人录音'); } },
    { id: 'taas', name: 'TAAS', get hint() { return LF.t('东京标准音真人录音'); } },
    { id: 'ozk5', get name() { return LF.t('旺文社'); }, get hint() { return LF.t('旺文社词典真人录音'); } },
    { id: 'forvo_ext', get name() { return LF.t('Forvo 扩展'); }, get hint() { return LF.t('Forvo 补充母语者录音'); } },
    { id: 'forvo_ext2', get name() { return LF.t('Forvo 扩展 2'); }, get hint() { return LF.t('Forvo 补充母语者录音'); } }
  ];
  const SUB_SOURCE_MAP = new Map(SUB_SOURCES.map((s) => [s.id, s]));
  FC.SUB_SOURCES = SUB_SOURCES;

  const RASTER_MIMES = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif'
  };

  const utf8Dec = new TextDecoder('utf-8');

  function kataToHira(s) {
    return String(s == null ? '' : s).replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }
  function bytesToBase64(u8) {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < u8.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CHUNK)));
    }
    return btoa(bin);
  }
  function readU16LE(b, p) { return b[p] | (b[p + 1] << 8); }
  function readU32LE(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0; }
  function readU64LE(b, p) {
    const lo = readU32LE(b, p);
    const hi = readU32LE(b, p + 4);
    return hi * 4294967296 + lo;
  }

  /* --------------------------------------------------- Handle IndexedDB --- */
  let handleDbPromise = null;
  function openHandleDb() {
    if (handleDbPromise) return handleDbPromise;
    handleDbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(HANDLE_DB_NAME, HANDLE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HANDLE_STORE)) {
          db.createObjectStore(HANDLE_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try { db.close(); } catch (e) {}
          handleDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        handleDbPromise = null;
        reject(req.error || new Error(LF.t('无法打开本地句柄存储')));
      };
    });
    return handleDbPromise;
  }
  function reqP(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error(LF.t('句柄数据库操作失败')));
    });
  }
  async function putHandleRecord(rec) {
    const db = await openHandleDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      tx.objectStore(HANDLE_STORE).put(rec);
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => reject(tx.error || new Error(LF.t('保存本地句柄失败')));
    });
  }
  async function getHandleRecord(key, strict) {
    try {
      const db = await openHandleDb();
      return await reqP(db.transaction(HANDLE_STORE, 'readonly').objectStore(HANDLE_STORE).get(key));
    } catch (e) {
      if (strict) throw e;
      return null;
    }
  }
  async function delHandleRecord(key) {
    try {
      const db = await openHandleDb();
      return new Promise((resolve) => {
        const tx = db.transaction(HANDLE_STORE, 'readwrite');
        tx.objectStore(HANDLE_STORE).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) {
      return false;
    }
  }

  /* -------------------------------------------- Local SQLite Audio DB ---- */
  let cachedAudioOpen = null;
  const AUDIO_ERRORS = {
    get picker() { return LF.t('无法打开音频库选择窗口'); },
    get permission() { return LF.t('本地真人发音库需要读取授权'); },
    get missing() { return LF.t('音频库文件已移动或缺失，请重新选择'); },
    get read() { return LF.t('无法读取所选音频库'); },
    get header() { return LF.t('所选文件不是有效的 SQLite 数据库'); },
    get schema() { return LF.t('数据库结构与本地真人发音库不兼容'); },
    get query() { return LF.t('无法使用数据库中的录音查询索引'); },
    get save() { return LF.t('无法保存音频库的文件关联'); },
    get restore() { return LF.t('无法恢复已保存的音频库关联'); },
    get recording() { return LF.t('未找到对应录音'); }
  };

  function audioError(stage, diagnostic) {
    const error = new Error(AUDIO_ERRORS[stage]);
    error.diagnostic = Object.assign({}, diagnostic, { stage });
    return error;
  }

  function fileError(error) {
    if (error.name === 'NotFoundError') return 'missing';
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'permission';
    return 'read';
  }

  function audioFailure(error) {
    const diagnostic = error.diagnostic || { stage: 'read' };
    return Object.assign({}, diagnostic, {
      ok: false,
      error: error.message,
      invalid: ['header', 'schema', 'query'].includes(diagnostic.stage),
      needsPermission: diagnostic.stage === 'permission',
      missing: diagnostic.stage === 'missing',
      diagnostic
    });
  }

  async function readAudioFile(handle, diagnostic) {
    try {
      diagnostic.permission = await handle.queryPermission({ mode: 'read' });
      if (diagnostic.permission !== 'granted') throw audioError('permission', diagnostic);
      const file = await handle.getFile();
      Object.assign(diagnostic, { fileName: file.name, fileSize: file.size });
      return file;
    } catch (e) {
      throw e.diagnostic ? e : audioError(fileError(e), diagnostic);
    }
  }

  async function openAudioFile(file, diagnostic) {
    const SqliteReader = root.TsumuguSqliteReader || LF.SqliteSliceReader;
    let reader;
    try {
      const magic = await file.slice(0, 16).text();
      diagnostic.header = magic === 'SQLite format 3\0';
      if (!diagnostic.header) throw audioError('header', diagnostic);
      reader = await SqliteReader.fromBlob(file);
    } catch (e) {
      if (e.diagnostic) throw e;
      throw audioError(e instanceof DOMException ? fileError(e) : 'schema', diagnostic);
    }
    diagnostic.tables = [...reader.schema.tables.keys()].slice(0, 12).map((name) => name.slice(0, 64));
    const layout = reader.audioLayout();
    diagnostic.indexes = [layout.entriesIndex, layout.androidIndex].filter(Boolean).map((name) => name.slice(0, 64));
    if (!layout.entriesColumns || !layout.androidColumns || diagnostic.indexes.length !== 2) {
      throw audioError('schema', diagnostic);
    }
    return reader;
  }

  async function inspectAudioHandle(handle) {
    const diagnostic = { fileName: handle.name || '', queryable: false };
    const file = await readAudioFile(handle, diagnostic);
    const reader = await openAudioFile(file, diagnostic);
    try {
      const rows = await reader.scanTable(reader.schema.tables.get('entries').rootPage, 32);
      const values = rows.map((row) => row.values);
      const japanese = values.filter((v) => SUB_SOURCE_MAP.has(v[3]) || /[\u3040-\u30ff]/.test(v[1] + ' ' + v[2])).length;
      const english = values.filter((v) => v[3] === 'oald10' ||
        (/^[\x20-\x7e]+$/.test(v[1]) && /[a-z]/i.test(v[1]))).length;
      diagnostic.language = japanese > values.length / 2 ? 'ja' : english > values.length / 2 ? 'en' : '';
      for (const v of values) {
        const entries = await reader.queryAudioEntries(v[1], v[2]);
        if (!entries.some((entry) => entry.file === v[6] && entry.source === v[3])) continue;
        const recording = await reader.getAudioBlob(v[6], v[3]);
        if (recording?.length >= 200) {
          diagnostic.queryable = true;
          break;
        }
      }
    } catch (e) {
      throw audioError(e instanceof DOMException ? fileError(e) : 'query', diagnostic);
    }
    if (!diagnostic.queryable) throw audioError('query', diagnostic);
    diagnostic.stage = 'ready';
    return { diagnostic, file };
  }

  async function audioRecord() {
    try {
      return await getHandleRecord(AUDIO_HANDLE_KEY, true);
    } catch (e) {
      throw audioError('restore');
    }
  }

  function resetAudioReaderCache() {
    cachedAudioOpen = null;
  }

  async function openLinkedAudioReader() {
    try {
      const rec = await audioRecord();
      if (!rec) return { ok: false, unlinked: true };
      const diagnostic = { fileName: rec.fileName, fileSize: rec.fileSize };
      if (!rec.handle) throw audioError('restore', diagnostic);
      const file = await readAudioFile(rec.handle, diagnostic);
      const metaKey = JSON.stringify([rec.linkedAt, file.name, file.size, file.lastModified]);
      if (cachedAudioOpen?.key !== metaKey) {
        cachedAudioOpen = { key: metaKey, reader: openAudioFile(file, diagnostic) };
      }
      const reader = await cachedAudioOpen.reader;
      return { ok: true, reader, fileName: file.name, fileSize: file.size };
    } catch (e) {
      resetAudioReaderCache();
      return audioFailure(e);
    }
  }

  FC.localAudio = {
    resetCache: resetAudioReaderCache,

    async linkedHandle() {
      return (await audioRecord())?.handle || null;
    },

    async checkStatus() {
      let rec;
      let diagnostic;
      try {
        rec = await audioRecord();
        if (!rec) return { linked: false, permission: 'none', fileName: '', fileSize: 0, missing: false };
        diagnostic = { fileName: rec.fileName, fileSize: rec.fileSize };
        if (!rec.handle) throw audioError('restore', diagnostic);
        const file = await readAudioFile(rec.handle, diagnostic);
        if (!rec.diagnostic || rec.fileSize !== file.size || rec.lastModified !== file.lastModified) {
          diagnostic = (await inspectAudioHandle(rec.handle)).diagnostic;
        } else {
          diagnostic = Object.assign({}, rec.diagnostic, diagnostic);
        }
        return Object.assign({}, diagnostic, { linked: true, missing: false, diagnostic });
      } catch (e) {
        return Object.assign({}, audioFailure(e), { linked: !!rec });
      }
    },

    async linkFile(confirmSelection) {
      if (typeof root.showOpenFilePicker !== 'function') {
        throw new Error(LF.t('当前浏览器不支持 File System Access API，请升级 Chrome'));
      }
      let handle;
      try {
        [handle] = await root.showOpenFilePicker({
          multiple: false,
          types: [{ description: LF.t('本地 SQLite 音频数据库'), accept: { 'application/octet-stream': ['.db', '.sqlite', '.sqlite3'] } }]
        });
      } catch (e) {
        if (e.name === 'AbortError') return null;
        throw audioError('picker');
      }
      if (!handle) return null;
      return FC.localAudio.linkHandle(handle, confirmSelection);
    },

    async linkHandle(handle, confirmSelection) {
      const { file, diagnostic } = await inspectAudioHandle(handle);
      if (confirmSelection && !(await confirmSelection(diagnostic))) return null;
      const currentFile = await readAudioFile(handle, diagnostic);
      if (currentFile.size !== file.size || currentFile.lastModified !== file.lastModified) {
        throw audioError('read', diagnostic);
      }
      try {
        await putHandleRecord({
          key: AUDIO_HANDLE_KEY, handle, fileName: file.name, fileSize: file.size,
          lastModified: file.lastModified, linkedAt: Date.now(), diagnostic
        });
      } catch (e) {
        throw audioError('save', diagnostic);
      }
      resetAudioReaderCache();
      try {
        if (LF.bg) await LF.bg('lf-local-audio-reset', {});
      } catch (e) {}
      return { ok: true, fileName: file.name, fileSize: file.size, diagnostic };
    },

    async requestPermission() {
      const rec = await audioRecord();
      if (!rec || !rec.handle) return { ok: false, error: LF.t('尚未关联本地音频数据库') };
      const perm = await rec.handle.requestPermission({ mode: 'read' }).catch((e) => {
        throw audioError(fileError(e), { fileName: rec.fileName, fileSize: rec.fileSize });
      });
      resetAudioReaderCache();
      try {
        if (LF.bg) await LF.bg('lf-local-audio-reset', {});
      } catch (e) {}
      return { ok: perm === 'granted', permission: perm };
    },

    async unlink() {
      if (!(await delHandleRecord(AUDIO_HANDLE_KEY))) throw audioError('save');
      resetAudioReaderCache();
      try {
        if (LF.bg) await LF.bg('lf-local-audio-reset', {});
      } catch (e) {}
      return true;
    },

    async resolve(term, reading, srcCfg) {
      const opened = await openLinkedAudioReader();
      if (!opened.ok) {
        return { candidates: [], status: opened };
      }
      const { reader, ...status } = opened;
      const t = String(term || '').trim();
      const r = kataToHira(String(reading || '').trim());
      if (!t) return { candidates: [], status };

      let rows = [];
      try {
        // Strict (expression, reading) exact match first — prevents homograph confusion (e.g. 橋 vs 箸)
        if (t && r) {
          rows = await reader.queryAudioEntries(t, r);
          if (!rows.length && reading && reading !== r) {
            rows = await reader.queryAudioEntries(t, String(reading).trim());
          }
        }
        if (!rows.length && t && !r) {
          rows = await reader.queryAudioEntries(t, null);
        }
        // The expression-only index can match alternate kana encodings of the requested reading.
        if (!rows.length && t && r) {
          const allExpr = await reader.queryAudioEntries(t, null);
          rows = allExpr.filter((row) => kataToHira(row.reading) === r);
        }
      } catch (e) {
        resetAudioReaderCache();
        return { candidates: [], status: audioFailure(audioError(e instanceof DOMException ? fileError(e) : 'query', status)) };
      }

      const cfg = srcCfg || {};
      const orderList = Array.isArray(cfg.subSources) && cfg.subSources.length
        ? cfg.subSources
        : SUB_SOURCES.map((s) => s.id);
      const disabledSet = new Set(Array.isArray(cfg.disabledSubSources) ? cfg.disabledSubSources : []);
      const orderRank = new Map(orderList.map((id, i) => [id, i]));

      const filtered = rows.filter((row) => row && row.file && row.source && !disabledSet.has(row.source));
      filtered.sort((a, b) => {
        const ra = orderRank.has(a.source) ? orderRank.get(a.source) : 999;
        const rb = orderRank.has(b.source) ? orderRank.get(b.source) : 999;
        return ra - rb || String(a.display || '').localeCompare(String(b.display || ''));
      });

      const seen = new Set();
      const candidates = [];
      for (let i = 0; i < filtered.length && candidates.length < 10; i++) {
        const row = filtered[i];
        const key = row.source + '|' + row.file;
        if (seen.has(key)) continue;
        seen.add(key);
        const subMeta = SUB_SOURCE_MAP.get(row.source);
        const subName = subMeta ? subMeta.name : row.source;
        const detail = [row.speaker, row.display].filter(Boolean).join(' · ');
        candidates.push({
          sourceId: 'local-sqlite',
          subSource: row.source,
          sourceName: LF.t('本地真人 · {0}', subName),
          label: subName + (detail ? ' (' + detail + ')' : ''),
          url: 'local-sqlite://' + encodeURIComponent(row.source) + '/' + encodeURIComponent(row.file),
          isHuman: true
        });
      }
      return { candidates, status };
    },

    async fetchAudio(localUrl) {
      const m = String(localUrl || '').match(/^local-sqlite:\/\/([^/]+)\/(.+)$/);
      if (!m) throw new Error(LF.t('无效的本地音频地址'));
      const source = decodeURIComponent(m[1]);
      const file = decodeURIComponent(m[2]);
      const opened = await openLinkedAudioReader();
      if (!opened.ok) {
        if (opened.needsPermission) throw new Error(LF.t('本地音频库需要恢复读取授权'));
        if (opened.missing) throw new Error(LF.t('本地音频数据库文件已移动或删除'));
        throw new Error(opened.error || LF.t('本地音频数据库未就绪'));
      }
      let bytes;
      try {
        bytes = await opened.reader.getAudioBlob(file, source);
      } catch (e) {
        resetAudioReaderCache();
        throw audioError(e instanceof DOMException ? fileError(e) : 'query');
      }
      if (!bytes || bytes.length < 200) throw audioError('recording');
      return { bytes: bytes, file: file, source: source };
    }
  };

  /* --------------------------------------- On-Demand media.idx/media.bin -- */
  const mediaIndexCache = new Map();

  async function buildMediaBinIndex(idxFile, binFile) {
    const idxBuf = new Uint8Array(await idxFile.arrayBuffer());
    if (idxBuf.length < 4) return {};
    const count = readU32LE(idxBuf, 0);
    const map = Object.create(null);
    const offsets = [];
    for (let i = 0; i < count && 4 + (i + 1) * 8 <= idxBuf.length; i++) {
      offsets.push(readU64LE(idxBuf, 4 + i * 8));
    }
    // Batch-read tiny headers (<= 160 bytes per offset) without ever loading image payloads!
    const BATCH = 64;
    for (let i = 0; i < offsets.length; i += BATCH) {
      const sliceBatch = offsets.slice(i, i + BATCH);
      const hdrs = await Promise.all(sliceBatch.map((off) =>
        binFile.slice(off, Math.min(binFile.size, off + 192)).arrayBuffer().then((ab) => new Uint8Array(ab)).catch(() => null)
      ));
      for (let j = 0; j < sliceBatch.length; j++) {
        const off = sliceBatch[j];
        let hdr = hdrs[j];
        if (!hdr || hdr.length < 6) continue;
        const pLen = readU16LE(hdr, 0);
        if (2 + pLen + 4 > hdr.length) {
          hdr = new Uint8Array(await binFile.slice(off, Math.min(binFile.size, off + 2 + pLen + 4)).arrayBuffer());
        }
        if (2 + pLen + 4 > hdr.length) continue;
        const rel = utf8Dec.decode(hdr.subarray(2, 2 + pLen)).replace(/^\.\/+/, '').replace(/^\/+/, '');
        const dataLen = readU32LE(hdr, 2 + pLen);
        const dataOff = off + 2 + pLen + 4;
        if (rel && dataLen > 0 && dataOff + dataLen <= binFile.size) {
          map[rel] = [dataOff, dataLen];
        }
      }
    }
    return map;
  }

  function mediaBytesToSafeDataUri(relPath, bytes) {
    const extM = String(relPath || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    const ext = extM ? extM[1] : '';
    if (ext === 'svg') {
      return LF.sanitizeSvgToDataUri ? LF.sanitizeSvgToDataUri(bytes) : '';
    }
    const mime = RASTER_MIMES[ext];
    if (!mime) return '';
    return 'data:' + mime + ';base64,' + bytesToBase64(bytes);
  }

  FC.resolveOnDemandMedia = async function (dictId, paths) {
    const out = Object.create(null);
    if (!dictId || !Array.isArray(paths) || !paths.length) return out;
    const rec = await getHandleRecord('media-dir:' + dictId);
    if (!rec || !rec.handle) return out;
    let perm = 'prompt';
    try { perm = await rec.handle.queryPermission({ mode: 'read' }); } catch (e) { return out; }
    if (perm !== 'granted') return out;
    let binFile;
    try {
      const binHandle = await rec.handle.getFileHandle('media.bin');
      binFile = await binHandle.getFile();
    } catch (e) {
      return out;
    }
    let idxMap = rec.mediaIndex || mediaIndexCache.get(dictId);
    if (!idxMap) {
      try {
        const idxHandle = await rec.handle.getFileHandle('media.idx');
        const idxFile = await idxHandle.getFile();
        idxMap = await buildMediaBinIndex(idxFile, binFile);
        mediaIndexCache.set(dictId, idxMap);
      } catch (e) {
        return out;
      }
    }
    const tasks = paths.map(async (rawPath) => {
      const norm = String(rawPath || '').replace(/^\.\/+/, '').replace(/^\/+/, '');
      const hit = idxMap[norm] || idxMap[rawPath];
      if (!hit) return;
      const [off, len] = hit;
      if (len <= 0 || len > 8 * 1024 * 1024) return;
      try {
        const u8 = new Uint8Array(await binFile.slice(off, off + len).arrayBuffer());
        const uri = mediaBytesToSafeDataUri(norm, u8);
        if (uri) out[norm] = uri;
      } catch (e) {}
    });
    await Promise.all(tasks);
    return out;
  };

  FC.removeMediaDirHandle = async function (dictId) {
    mediaIndexCache.delete(dictId);
    return delHandleRecord('media-dir:' + dictId);
  };

  /* ------------------------------------- Directory Scanner (.zip + dir) --- */
  function isLikelyJapaneseDict(title, index) {
    const t = String(title || '');
    const srcLang = String((index && index.sourceLanguage) || '').toLowerCase();
    const tgtLang = String((index && index.targetLanguage) || '').toLowerCase();
    if (srcLang && srcLang !== 'ja' && srcLang !== 'jpn') return false;
    if (/\b(?:En-Cn|En-Zh|AR-AR|Almaany|OALDPE|Oxford|Merriam|Longman|Collins|Cambridge|Deutsch|Français|Español|Korean|한국어)\b/i.test(t)) {
      return false;
    }
    if (/[\u0600-\u06ff\u0400-\u04ff\uac00-\ud7af]/.test(t)) return false;
    if (srcLang === 'ja' || srcLang === 'jpn' || tgtLang === 'ja') return true;
    if (/[\u3040-\u30ff\u4e00-\u9fff]|BCCWJ|JPDB|NHK|JMdict|Jitendex|Kanjium|KANJIDIC/i.test(t)) return true;
    return true;
  }

  async function safeGetFile(dirHandle, name) {
    try {
      const fh = await dirHandle.getFileHandle(name);
      return await fh.getFile();
    } catch (e) {
      return null;
    }
  }

  async function peekFushiDir(dirHandle, dirName) {
    const idxFile = await safeGetFile(dirHandle, 'index.json');
    if (!idxFile) return null;
    let index;
    try {
      index = JSON.parse(await idxFile.text());
    } catch (e) {
      return null;
    }
    const blobsFile = await safeGetFile(dirHandle, 'blobs.bin');
    const blobs3File = await safeGetFile(dirHandle, 'blobs3.bin');
    if (!blobsFile && !blobs3File) return null;

    let kind = 'terms';
    if (!blobsFile && blobs3File) {
      // Peek first record's mode string ("pitch" or "freq")
      const head = new Uint8Array(await blobs3File.slice(0, 256).arrayBuffer());
      if (head.length > 6 && head[0] === 3) {
        const tLen = readU16LE(head, 1);
        const mPos = 3 + tLen;
        if (mPos + 1 < head.length) {
          const mLen = head[mPos];
          const mode = utf8Dec.decode(head.subarray(mPos + 1, mPos + 1 + mLen));
          if (mode === 'pitch') kind = 'pitch';
          else if (mode === 'freq' || mode === 'frequency') kind = 'frequency';
        }
      }
    }
    const stylesFile = await safeGetFile(dirHandle, 'styles.css');
    const optCssFile = await safeGetFile(dirHandle, 'optional.css');
    const mediaBinFile = await safeGetFile(dirHandle, 'media.bin');
    const mediaIdxFile = await safeGetFile(dirHandle, 'media.idx');
    const dictZstdFile = await safeGetFile(dirHandle, 'dict.zstd');
    const title = String(index.title || dirName || LF.t('未命名词典'));
    return {
      id: 'dir:' + dirName,
      format: 'fushi-dir',
      dirName: dirName,
      handle: dirHandle,
      title: title,
      revision: String(index.revision || ''),
      author: String(index.author || ''),
      kind: kind,
      textBytes: blobsFile ? blobsFile.size : blobs3File.size,
      mediaBytes: mediaBinFile ? mediaBinFile.size : 0,
      hasMedia: !!(mediaBinFile && mediaIdxFile && mediaBinFile.size > 0),
      hasStyles: !!(stylesFile || optCssFile),
      hasTrainedDict: !!dictZstdFile,
      isJapanese: isLikelyJapaneseDict(title, index)
    };
  }

  async function peekAudioDbFile(fileHandle, relName, showInvalid) {
    try {
      const { diagnostic } = await inspectAudioHandle(fileHandle);
      return {
        handle: fileHandle,
        name: diagnostic.fileName,
        relName,
        size: diagnostic.fileSize,
        language: diagnostic.language,
        diagnostic
      };
    } catch (e) {
      return showInvalid ? { name: fileHandle.name, relName, error: e.message, diagnostic: e.diagnostic } : null;
    }
  }

  async function getResourceDir(dir, path) {
    try {
      for (const segment of path) dir = await dir.getDirectoryHandle(segment);
      return dir;
    } catch (e) {
      if (e.name !== 'NotFoundError' && e.name !== 'TypeMismatchError') throw e;
      return null;
    }
  }

  FC.inspectDirectoryHandle = async function (rootDirHandle, existingMetas) {
    const installed = Array.isArray(existingMetas) ? existingMetas : (LF.dict ? await LF.dict.list() : []);
    const found = [];
    const audioDbs = [];
    const scan = async (dir, prefix, kind) => {
      for await (const [name, handle] of dir.entries()) {
        if (name.startsWith('.')) continue;
        const relName = prefix + name;
        if (handle.kind === 'directory' && kind !== 'support') {
          const item = await peekFushiDir(handle, relName);
          if (item) found.push(item);
        } else if (handle.kind === 'file' && kind !== 'dictionaries' && /\.(db|sqlite|sqlite3)$/i.test(name)) {
          // Fushi's support folder also contains unrelated application and study databases.
          const fushiAudioName = /^local_audio(?:[_-].+)?\.(db|sqlite|sqlite3)$/i.test(name);
          if (kind === 'support' && !fushiAudioName) continue;
          const dbInfo = await peekAudioDbFile(handle, relName, fushiAudioName);
          if (dbInfo) audioDbs.push(dbInfo);
        } else if (handle.kind === 'file' && kind !== 'support' && /\.zip$/i.test(name)) {
          try {
            const file = await handle.getFile();
            const peek = LF.dict && LF.dict._internal && LF.dict._internal.peekZipMeta
              ? await LF.dict._internal.peekZipMeta(file)
              : null;
            if (peek) {
              found.push({
                id: 'zip:' + relName,
                format: 'yomitan-zip',
                dirName: name,
                handle: handle,
                title: peek.title,
                revision: peek.revision,
                author: peek.author,
                kind: peek.kind,
                textBytes: file.size,
                mediaBytes: peek.mediaBytes || 0,
                hasMedia: (peek.mediaCount || 0) > 0,
                hasStyles: !!peek.hasStyles,
                hasTrainedDict: false,
                isJapanese: isLikelyJapaneseDict(peek.title, peek.index)
              });
            }
          } catch (e) {
            /* skip non-dictionary ZIP */
          }
        }
      }
    };

    const scopes = {
      fushi: [['dictionaries', 'data/documents/dictionaryResources'], ['support', 'data/support']],
      data: [['dictionaries', 'documents/dictionaryResources'], ['support', 'support']],
      documents: [['dictionaries', 'dictionaryResources']],
      dictionaryresources: [['dictionaries', '']],
      support: [['support', '']]
    };
    const scope = scopes[rootDirHandle.name.toLowerCase()];
    if (Array.isArray(scope)) {
      for (const [kind, path] of scope) {
        const dir = path ? await getResourceDir(rootDirHandle, path.split('/')) : rootDirHandle;
        if (dir) await scan(dir, path ? path + '/' : '', kind);
      }
    } else {
      const selfItem = await peekFushiDir(rootDirHandle, rootDirHandle.name || LF.t('词典目录'));
      if (selfItem) {
        found.push(selfItem);
      } else {
        await scan(rootDirHandle, '', 'generic');
        for (const name of ['support', 'audio', 'dictionaryResources']) {
          const dir = await getResourceDir(rootDirHandle, [name]);
          if (dir) await scan(dir, name + '/', name === 'dictionaryResources' ? 'dictionaries' : name);
        }
      }
    }

    // Annotate duplicate / CSS patch state against already installed dicts
    found.forEach((item) => {
      const match = installed.find((m) =>
        m.kind === item.kind &&
        String(m.title || '').trim() === String(item.title || '').trim()
      );
      item.alreadyInstalled = !!match;
      item.installedId = match ? match.id : '';
      item.installedSameRev = !!(match && String(match.revision || '') === item.revision);
      item.installedRevision = match ? String(match.revision || '') : '';
      item.canPatchCss = !!(item.installedSameRev && item.kind === 'terms' && item.hasStyles && !match.styles);
      // Default selection: Japanese, not already installed
      item.selected = item.isJapanese && !item.alreadyInstalled;
    });

    // Sort: pitch/freq first (fast & high value), then Japanese terms, then non-Japanese
    const kindOrder = { pitch: 0, frequency: 1, terms: 2, kanji: 3 };
    found.sort((a, b) =>
      (a.isJapanese === b.isJapanese ? 0 : a.isJapanese ? -1 : 1) ||
      (a.alreadyInstalled === b.alreadyInstalled ? 0 : a.alreadyInstalled ? 1 : -1) ||
      ((kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9)) ||
      a.textBytes - b.textBytes
    );
    audioDbs.sort((a, b) => Number(!!a.error) - Number(!!b.error) ||
      Number(b.language === 'ja') - Number(a.language === 'ja') || a.name.localeCompare(b.name));
    found.audioDbs = audioDbs;
    return found;
  };

  FC.scanDirectory = async function () {
    if (typeof root.showDirectoryPicker !== 'function') {
      throw new Error(LF.t('当前浏览器不支持目录选择（File System Access API）'));
    }
    const dirHandle = await root.showDirectoryPicker({ mode: 'read' });
    const items = await FC.inspectDirectoryHandle(dirHandle);
    return { dirName: dirHandle.name, dirHandle: dirHandle, items: items, audioDbs: items.audioDbs || [] };
  };

  /* ------------------------------------ Streaming .fushidicts_3 Importer -- */
  function skipZstdFramesInBuf(buf, startPos) {
    let pos = startPos;
    const n = buf.length;
    while (pos + 4 <= n) {
      if (readU32LE(buf, pos) !== ZSTD_MAGIC) break;
      const frameStart = pos;
      pos += 4;
      if (pos >= n) return { pos: frameStart, truncated: true };
      const fhd = buf[pos++];
      const fcsFlag = (fhd >> 6) & 3;
      const singleSeg = (fhd >> 5) & 1;
      const contentChecksum = (fhd >> 2) & 1;
      const dictIdFlag = fhd & 3;
      if (!singleSeg) pos += 1;
      pos += dictIdFlag === 0 ? 0 : dictIdFlag === 1 ? 1 : dictIdFlag === 2 ? 2 : 4;
      pos += fcsFlag === 0 ? (singleSeg ? 1 : 0) : fcsFlag === 1 ? 2 : fcsFlag === 2 ? 4 : 8;
      if (pos > n) return { pos: frameStart, truncated: true };
      let lastBlock = 0;
      while (!lastBlock) {
        if (pos + 3 > n) return { pos: frameStart, truncated: true };
        const bh = buf[pos] | (buf[pos + 1] << 8) | (buf[pos + 2] << 16);
        pos += 3;
        lastBlock = bh & 1;
        const btype = (bh >> 1) & 3;
        const bsize = bh >> 3;
        if (btype === 1) pos += 1;
        else if (btype === 0 || btype === 2) pos += bsize;
        else throw new Error(LF.t('无效的 Zstandard 块类型'));
        if (pos > n) return { pos: frameStart, truncated: true };
      }
      if (contentChecksum) {
        if (pos + 4 > n) return { pos: frameStart, truncated: true };
        pos += 4;
      }
    }
    return { pos: pos, truncated: false };
  }

  async function readCombinedFushiCss(dirHandle) {
    const parts = [];
    const s1 = await safeGetFile(dirHandle, 'styles.css');
    if (s1 && s1.size <= 512 * 1024) parts.push(await s1.text());
    const s2 = await safeGetFile(dirHandle, 'optional.css');
    if (s2 && s2.size <= 512 * 1024) parts.push(await s2.text());
    return parts.filter(Boolean).join('\n\n');
  }

  FC.patchStylesFromFushiDir = async function (dictId, dirHandle) {
    const internal = LF.dict && LF.dict._internal;
    if (!internal) throw new Error(LF.t('词典引擎未就绪'));
    const css = await readCombinedFushiCss(dirHandle);
    if (!css) return { updated: false, message: LF.t('目录中不包含 styles.css 或 optional.css') };
    const metas = await internal.allMeta();
    const target = metas.find((m) => m.id === dictId);
    if (!target) throw new Error(LF.t('未找到目标词典'));
    target.styles = css;
    await internal.addMeta(target);
    internal.notifyDictChanged();
    return { updated: true, bytes: css.length };
  };

  async function importBlobs3Meta(dirHandle, index, blobs3File, onProgress, signal) {
    const internal = LF.dict._internal;
    const progress = onProgress || function () {};
    const fileSize = blobs3File.size;
    const title = String(index.title || dirHandle.name || LF.t('未命名词典'));
    const freqMode = index.frequencyMode === 'occurrence-based' ? 'occurrence-based' : 'rank-based';
    const baseId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

    // Peek first record to determine kind
    const head = new Uint8Array(await blobs3File.slice(0, 256).arrayBuffer());
    let kind = 'frequency';
    if (head.length > 6 && head[0] === 3) {
      const tLen = readU16LE(head, 1);
      const mPos = 3 + tLen;
      const mLen = head[mPos];
      const mode = utf8Dec.decode(head.subarray(mPos + 1, mPos + 1 + mLen));
      if (mode === 'pitch') kind = 'pitch';
    }
    const storeName = kind === 'pitch' ? internal.STORES.pitch : internal.STORES.freq;
    const common = {
      id: baseId,
      title: title,
      kind: kind,
      importedAt: Date.now(),
      revision: String(index.revision || ''),
      author: String(index.author || ''),
      description: String(index.description || ''),
      attribution: String(index.attribution || ''),
      url: String(index.url || ''),
      format: Number(index.format) || 3,
      frequencyMode: freqMode,
      sourceFormat: 'fushidicts_3',
      fileName: dirHandle.name || title,
      fileSize: fileSize,
      enabled: true,
      priority: 0,
      count: 0,
      status: 'importing'
    };

    await internal.addMeta(common);
    let totalCount = 0;
    let freqMax = 0;

    try {
      let fileOffset = 0;
      let carry = new Uint8Array(0);
      const READ_CHUNK = 4 * 1024 * 1024;
      const batch = [];
      let done = false;

      while (!done && (fileOffset < fileSize || carry.length > 0)) {
        if (signal && signal.aborted) throw new Error(LF.t('已取消导入'));
        let buf = carry;
        if (fileOffset < fileSize) {
          const nextSlice = new Uint8Array(await blobs3File.slice(fileOffset, Math.min(fileSize, fileOffset + READ_CHUNK)).arrayBuffer());
          fileOffset += nextSlice.length;
          if (carry.length) {
            buf = new Uint8Array(carry.length + nextSlice.length);
            buf.set(carry, 0);
            buf.set(nextSlice, carry.length);
          } else {
            buf = nextSlice;
          }
          carry = new Uint8Array(0);
        }

        let p = 0;
        const n = buf.length;
        const isEof = fileOffset >= fileSize;

        while (p < n) {
          const tag = buf[p];
          if (tag !== 3) {
            done = true;
            break;
          }
          // Need enough bytes or save remainder as carry
          let q = p + 1;
          if (q + 2 > n) { carry = buf.subarray(p); break; }
          const termLen = readU16LE(buf, q); q += 2;
          if (q + termLen + 1 > n) { carry = buf.subarray(p); break; }
          const termStart = q; q += termLen;
          const modeLen = buf[q++];
          if (q + modeLen + 2 > n) { carry = buf.subarray(p); break; }
          const modeStart = q; q += modeLen;
          const readLen = readU16LE(buf, q); q += 2;
          if (q + readLen > n) { carry = buf.subarray(p); break; }
          const readStart = q; q += readLen;

          const mode = utf8Dec.decode(buf.subarray(modeStart, modeStart + modeLen));
          if (mode === 'freq' || mode === 'frequency') {
            if (q + 6 > n) { carry = buf.subarray(p); break; }
            const val = readU32LE(buf, q); q += 4;
            const dispLen = readU16LE(buf, q); q += 2;
            if (q + dispLen > n) { carry = buf.subarray(p); break; }
            const display = dispLen ? utf8Dec.decode(buf.subarray(q, q + dispLen)) : String(val);
            q += dispLen;
            const term = utf8Dec.decode(buf.subarray(termStart, termStart + termLen));
            const reading = readLen ? utf8Dec.decode(buf.subarray(readStart, readStart + readLen)) : '';
            const effTerm = term || reading;
            if (effTerm) {
              if (val > freqMax) freqMax = val;
              batch.push({ dictId: baseId, term: effTerm, reading: reading, rank: val, display: display || String(val) });
            }
            p = q;
          } else if (mode === 'pitch') {
            if (q + 2 > n) { carry = buf.subarray(p); break; }
            const pCount = readU16LE(buf, q); q += 2;
            const pitches = [];
            let truncated = false;
            for (let pi = 0; pi < pCount; pi++) {
              if (q + 6 > n) { truncated = true; break; }
              const pos = readU32LE(buf, q); q += 4;
              const tagsLen = readU16LE(buf, q); q += 2;
              const tags = [];
              for (let ti = 0; ti < tagsLen; ti++) {
                if (q + 2 > n) { truncated = true; break; }
                const sLen = readU16LE(buf, q); q += 2;
                if (q + sLen > n) { truncated = true; break; }
                tags.push(utf8Dec.decode(buf.subarray(q, q + sLen)));
                q += sLen;
              }
              if (truncated || q + 2 > n) { truncated = true; break; }
              const nasalLen = readU16LE(buf, q); q += 2;
              if (q + nasalLen * 4 + 2 > n) { truncated = true; break; }
              const nasal = [];
              for (let ni = 0; ni < nasalLen; ni++) { nasal.push(readU32LE(buf, q)); q += 4; }
              const devLen = readU16LE(buf, q); q += 2;
              if (q + devLen * 4 > n) { truncated = true; break; }
              const devoice = [];
              for (let di = 0; di < devLen; di++) { devoice.push(readU32LE(buf, q)); q += 4; }
              const item = { position: pos };
              if (tags.length) item.tags = tags;
              if (nasal.length) item.nasal = nasal;
              if (devoice.length) item.devoice = devoice;
              pitches.push(item);
            }
            if (truncated) {
              if (isEof) { done = true; break; }
              carry = buf.subarray(p);
              break;
            }
            const term = utf8Dec.decode(buf.subarray(termStart, termStart + termLen));
            const reading = readLen ? utf8Dec.decode(buf.subarray(readStart, readStart + readLen)) : '';
            const effTerm = term || reading;
            if (effTerm && pitches.length) {
              batch.push({ dictId: baseId, term: effTerm, reading: reading, pitches: pitches });
            }
            p = q;
          } else {
            done = true;
            break;
          }

          if (batch.length >= 4000) {
            totalCount += batch.length;
            await internal.addRows(storeName, batch, null, 4000);
            batch.length = 0;
            progress({
              phase: 'meta',
              label: LF.t('已写入 {0} 条{1}…', totalCount.toLocaleString(LF.locale()), kind === 'pitch' ? LF.t('音调') : LF.t('词频')),
              done: Math.min(fileOffset, fileSize),
              total: fileSize
            });
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        if (isEof && carry.length && p === 0) break;
      }

      if (batch.length) {
        totalCount += batch.length;
        await internal.addRows(storeName, batch, null, 4000);
        batch.length = 0;
      }

      if (!totalCount) throw new Error(LF.t('该元数据词典未解析出有效词频或音调条目'));

      const existing = await internal.allMeta();
      const nextPrio = existing.length ? Math.min.apply(null, existing.map((m) => Number(m.priority) || 0)) - 1 : 100;
      const finalMeta = Object.assign({}, common, {
        count: totalCount,
        maxValue: freqMax,
        priority: nextPrio,
        status: 'ready'
      });
      await internal.addMeta(finalMeta);
      internal.notifyDictChanged();
      progress({ phase: 'done', label: LF.t('导入完成'), done: 1, total: 1 });
      return [finalMeta];
    } catch (err) {
      try { await LF.dict.remove(baseId); } catch (e) {}
      throw err;
    }
  }

  async function importBlobsTerms(dirHandle, index, blobsFile, onProgress, signal) {
    const internal = LF.dict._internal;
    const zstd = root.TsumuguZstd || (LF && LF.zstd);
    if (!zstd) throw new Error(LF.t('Zstandard 解压模块未加载'));
    const progress = onProgress || function () {};
    const fileSize = blobsFile.size;
    const title = String(index.title || dirHandle.name || LF.t('未命名词典'));
    const baseId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

    // Optional trained Zstd dictionary
    const dictZstdFile = await safeGetFile(dirHandle, 'dict.zstd');
    const parsedDict = dictZstdFile ? zstd.parseDictionary(new Uint8Array(await dictZstdFile.arrayBuffer())) : null;

    // Styles (styles.css + optional.css)
    const dictStyles = await readCombinedFushiCss(dirHandle);

    // Optional zero-copy on-demand media.idx / media.bin registration
    const mediaIdxFile = await safeGetFile(dirHandle, 'media.idx');
    const mediaBinFile = await safeGetFile(dirHandle, 'media.bin');
    let mediaCount = 0;
    let onDemandMedia = false;
    if (mediaIdxFile && mediaBinFile && mediaBinFile.size > 0) {
      progress({ phase: 'media', label: LF.t('正在建立图片索引…'), indeterminate: true });
      const mediaIndex = await buildMediaBinIndex(mediaIdxFile, mediaBinFile);
      mediaCount = Object.keys(mediaIndex).length;
      if (mediaCount > 0) {
        onDemandMedia = true;
        await putHandleRecord({
          key: 'media-dir:' + baseId,
          dictId: baseId,
          handle: dirHandle,
          dirName: dirHandle.name || title,
          mediaIndex: mediaIndex,
          linkedAt: Date.now()
        });
      }
    }

    const common = {
      id: baseId,
      title: title,
      kind: 'terms',
      importedAt: Date.now(),
      revision: String(index.revision || ''),
      author: String(index.author || ''),
      description: String(index.description || ''),
      attribution: String(index.attribution || ''),
      url: String(index.url || ''),
      format: Number(index.format) || 3,
      tagMap: {},
      styles: dictStyles,
      sourceFormat: 'fushidicts_3',
      onDemandMedia: onDemandMedia,
      mediaCount: mediaCount,
      fileName: dirHandle.name || title,
      fileSize: fileSize,
      enabled: true,
      priority: 0,
      count: 0,
      status: 'importing'
    };

    await internal.addMeta(common);
    let totalTerms = 0;

    try {
      let pos = 0;
      let tailExtra4 = null;
      const chunkTerms = [];
      let currentZstdStart = 0;
      let currentZstdEnd = 0;
      let currentZstdBuf = null;
      const glossCache = new Map();

      const flushChunkTerms = async () => {
        if (!chunkTerms.length) return;
        const rows = [];
        for (let i = 0; i < chunkTerms.length; i++) {
          if (signal && signal.aborted) throw new Error(LF.t('已取消导入'));
          const rec = chunkTerms[i];
          const gKey = rec.gOff + ':' + rec.gLen;
          let glossary = glossCache.get(gKey);
          if (glossary === undefined) {
            let frameBytes;
            if (currentZstdBuf && rec.gOff >= currentZstdStart && rec.gOff + rec.gLen <= currentZstdEnd) {
              frameBytes = currentZstdBuf.subarray(rec.gOff - currentZstdStart, rec.gOff - currentZstdStart + rec.gLen);
            } else {
              frameBytes = new Uint8Array(await blobsFile.slice(rec.gOff, rec.gOff + rec.gLen).arrayBuffer());
            }
            try {
              const raw = zstd.decompress(frameBytes, parsedDict);
              glossary = JSON.parse(utf8Dec.decode(raw));
            } catch (e) {
              glossary = '';
            }
            if (glossCache.size > 6000) glossCache.clear();
            glossCache.set(gKey, glossary);
          }
          rows.push({
            dictId: baseId,
            term: rec.term,
            termLower: rec.term.toLowerCase(),
            reading: rec.reading,
            tags: rec.defTags ? rec.defTags.split(/\s+/).filter(Boolean) : [],
            rules: rec.rules ? rec.rules.split(/\s+/).filter(Boolean) : [],
            score: 0,
            glossary: glossary,
            sequence: 0,
            termTags: rec.termTags ? rec.termTags.split(/\s+/).filter(Boolean) : []
          });
          if (rows.length >= 2000) {
            totalTerms += rows.length;
            await internal.addRows(internal.STORES.terms, rows, null, 2000);
            rows.length = 0;
            progress({
              phase: 'terms',
              label: LF.t('已写入 {0} 词条…', totalTerms.toLocaleString(LF.locale())),
              done: Math.min(pos, fileSize),
              total: fileSize
            });
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        if (rows.length) {
          totalTerms += rows.length;
          await internal.addRows(internal.STORES.terms, rows, null, 2000);
          progress({
            phase: 'terms',
            label: LF.t('已写入 {0} 词条…', totalTerms.toLocaleString(LF.locale())),
            done: Math.min(pos, fileSize),
            total: fileSize
          });
        }
        chunkTerms.length = 0;
        glossCache.clear();
      };

      // Walk blobs.bin streamingly: Zstd chunk -> term record chunk -> next Zstd chunk -> posting table (stop)
      const WIN_SIZE = 8 * 1024 * 1024;
      while (pos < fileSize) {
        if (signal && signal.aborted) throw new Error(LF.t('已取消导入'));
        const head4 = new Uint8Array(await blobsFile.slice(pos, Math.min(fileSize, pos + 4)).arrayBuffer());
        if (head4.length < 4) break;
        const magic = readU32LE(head4, 0);

        if (magic === ZSTD_MAGIC) {
          // Flush any pending terms from previous chunk before moving Zstd window
          await flushChunkTerms();
          currentZstdStart = pos;
          let zPos = pos;
          while (zPos < fileSize) {
            const winEnd = Math.min(fileSize, zPos + WIN_SIZE);
            const win = new Uint8Array(await blobsFile.slice(zPos, winEnd).arrayBuffer());
            const r = skipZstdFramesInBuf(win, 0);
            if (r.pos === 0 && r.truncated) {
              // Single frame > 8MB (extremely rare); double window
              const bigWin = new Uint8Array(await blobsFile.slice(zPos, Math.min(fileSize, zPos + 32 * 1024 * 1024)).arrayBuffer());
              const r2 = skipZstdFramesInBuf(bigWin, 0);
              if (r2.pos === 0) throw new Error(LF.t('Zstd 帧结构异常'));
              zPos += r2.pos;
              if (!r2.truncated) break;
            } else {
              zPos += r.pos;
              if (!r.truncated) break;
            }
          }
          currentZstdEnd = zPos;
          // Load chunk's Zstd region into RAM only if <= 24 MB (typical chunk is 0.5–8 MB); otherwise slice on demand
          currentZstdBuf = (currentZstdEnd - currentZstdStart <= 24 * 1024 * 1024)
            ? new Uint8Array(await blobsFile.slice(currentZstdStart, currentZstdEnd).arrayBuffer())
            : null;
          pos = zPos;
          continue;
        }

        if (head4[0] === 0) {
          // Parse term records starting at pos via 4 MB sliding reads
          let termDone = false;
          while (!termDone && pos < fileSize) {
            if (signal && signal.aborted) throw new Error(LF.t('已取消导入'));
            const win = new Uint8Array(await blobsFile.slice(pos, Math.min(fileSize, pos + 4 * 1024 * 1024)).arrayBuffer());
            const wn = win.length;
            let wp = 0;

            if (tailExtra4 === null) {
              const probeScore = (hasExtra) => {
                let q = 0;
                let parsed = 0;
                for (let k = 0; k < 32 && q < wn; k++) {
                  if (win[q] !== 0) {
                    if (q + 4 <= wn && readU32LE(win, q) === ZSTD_MAGIC) return parsed + 100;
                    return parsed;
                  }
                  q += 1;
                  if (q + 2 > wn) return parsed;
                  const tl = readU16LE(win, q);
                  if (tl === 0 || tl > 512 || q + 2 + tl + 2 > wn) return -1;
                  q += 2 + tl;
                  const rl = readU16LE(win, q);
                  if (rl > 512 || q + 2 + rl + 15 > wn) return -1;
                  q += 2 + rl;
                  const gOff = readU64LE(win, q);
                  const gLen = readU32LE(win, q + 8);
                  if (gLen === 0 || gLen > 16 * 1024 * 1024 || gOff + gLen > fileSize) return -1;
                  q += 12;
                  const l1 = win[q++]; if (q + l1 >= wn) return -1; q += l1;
                  const l2 = win[q++]; if (q + l2 >= wn) return -1; q += l2;
                  const l3 = win[q++]; if (q + l3 + (hasExtra ? 4 : 0) > wn) return -1; q += l3;
                  if (hasExtra) q += 4;
                  parsed++;
                }
                return parsed;
              };
              const s0 = probeScore(false);
              const s4 = probeScore(true);
              tailExtra4 = s4 > s0;
            }

            while (wp < wn) {
              if (win[wp] !== 0) {
                termDone = true;
                break;
              }
              let q = wp + 1;
              if (q + 2 > wn) break;
              const tl = readU16LE(win, q); q += 2;
              if (q + tl + 2 > wn) break;
              const term = utf8Dec.decode(win.subarray(q, q + tl)); q += tl;
              const rl = readU16LE(win, q); q += 2;
              if (q + rl + 12 + 3 > wn) break;
              const reading = rl ? utf8Dec.decode(win.subarray(q, q + rl)) : ''; q += rl;
              const gOff = readU64LE(win, q); q += 8;
              const gLen = readU32LE(win, q); q += 4;
              const l1 = win[q++];
              if (q + l1 + 1 > wn) break;
              const defTags = l1 ? utf8Dec.decode(win.subarray(q, q + l1)) : ''; q += l1;
              const l2 = win[q++];
              if (q + l2 + 1 > wn) break;
              const rules = l2 ? utf8Dec.decode(win.subarray(q, q + l2)) : ''; q += l2;
              const l3 = win[q++];
              if (q + l3 + (tailExtra4 ? 4 : 0) > wn) break;
              const termTags = l3 ? utf8Dec.decode(win.subarray(q, q + l3)) : ''; q += l3;
              if (tailExtra4) q += 4;
              chunkTerms.push({ term, reading, gOff, gLen, defTags, rules, termTags });
              wp = q;
            }
            if (wp === 0) break;
            pos += wp;
            if (chunkTerms.length >= 6000) {
              await flushChunkTerms();
            }
          }
          continue;
        }

        // Reached posting table (end of Zstd/term chunks)
        break;
      }

      await flushChunkTerms();
      currentZstdBuf = null;

      if (!totalTerms) throw new Error(LF.t('该词典目录未解析出有效词条'));

      const existing = await internal.allMeta();
      const nextPrio = existing.length ? Math.min.apply(null, existing.map((m) => Number(m.priority) || 0)) - 1 : 100;
      const finalMeta = Object.assign({}, common, {
        count: totalTerms,
        priority: nextPrio,
        status: 'ready'
      });
      await internal.addMeta(finalMeta);
      internal.notifyDictChanged();
      progress({ phase: 'done', label: LF.t('导入完成'), done: 1, total: 1 });
      return [finalMeta];
    } catch (err) {
      try { await LF.dict.remove(baseId); } catch (e) {}
      try { await FC.removeMediaDirHandle(baseId); } catch (e) {}
      throw err;
    }
  }

  FC.importFushiDir = async function (dirHandle, onProgress, signal) {
    if (!dirHandle) throw new Error(LF.t('无效的词典目录'));
    const idxFile = await safeGetFile(dirHandle, 'index.json');
    if (!idxFile) throw new Error(LF.t('目录中缺少 index.json'));
    const index = JSON.parse(await idxFile.text());
    const blobsFile = await safeGetFile(dirHandle, 'blobs.bin');
    const blobs3File = await safeGetFile(dirHandle, 'blobs3.bin');
    if (blobsFile) {
      return importBlobsTerms(dirHandle, index, blobsFile, onProgress, signal);
    }
    if (blobs3File) {
      return importBlobs3Meta(dirHandle, index, blobs3File, onProgress, signal);
    }
    throw new Error(LF.t('目录中缺少 blobs.bin 或 blobs3.bin'));
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
