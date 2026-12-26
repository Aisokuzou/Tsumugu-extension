/* Tsumugu pure-JS read-only SQLite 3 B-Tree reader (zero WASM, zero copy).
   Implements the public SQLite 3 file format (https://www.sqlite.org/fileformat2.html)
   strictly over random-access byte slices (File.slice / fs.read), allowing instant
   indexed lookups into multi-gigabyte read-only audio SQLite databases (e.g. 5.8 GB
   Yomitan Local Audio DB) using < 2 MB RAM and 0 bytes of disk copying. */
(function (root) {
  'use strict';

  const utf8Dec = new TextDecoder('utf-8');
  const utf8Enc = new TextEncoder();

  function readVarint(buf, offset) {
    let v = 0n;
    for (let i = 0; i < 8; i++) {
      const b = buf[offset + i];
      v = (v << 7n) | BigInt(b & 0x7f);
      if ((b & 0x80) === 0) return { value: Number(v), bytes: i + 1 };
    }
    const b8 = buf[offset + 8];
    v = (v << 8n) | BigInt(b8);
    // 64-bit signed conversion if needed
    if (v >= (1n << 63n)) v -= (1n << 64n);
    return { value: Number(v), bytes: 9 };
  }

  function readSignedInt(buf, offset, len) {
    if (len === 1) return (buf[offset] << 24) >> 24;
    if (len === 2) return ((buf[offset] << 24) | (buf[offset + 1] << 16)) >> 16;
    if (len === 3) return ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8)) >> 8;
    if (len === 4) return (buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3];
    let v = 0n;
    for (let i = 0; i < len; i++) v = (v << 8n) | BigInt(buf[offset + i]);
    const signBit = 1n << BigInt(len * 8 - 1);
    if (v >= signBit) v -= 1n << BigInt(len * 8);
    return Number(v);
  }

  function readU16BE(buf, off) {
    return (buf[off] << 8) | buf[off + 1];
  }

  function readU32BE(buf, off) {
    return ((buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3]) >>> 0;
  }

  function typeRank(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return 1;
    if (typeof v === 'string') return 2;
    return 3; // Uint8Array blob
  }

  function compareUtf8(a, b) {
    if (a === b) return 0;
    const ba = utf8Enc.encode(a);
    const bb = utf8Enc.encode(b);
    const n = Math.min(ba.length, bb.length);
    for (let i = 0; i < n; i++) {
      if (ba[i] !== bb[i]) return ba[i] < bb[i] ? -1 : 1;
    }
    return ba.length < bb.length ? -1 : ba.length > bb.length ? 1 : 0;
  }

  function compareSqliteValue(a, b) {
    const ra = typeRank(a);
    const rb = typeRank(b);
    if (ra !== rb) return ra < rb ? -1 : 1;
    if (ra === 0) return 0;
    if (ra === 1) return a < b ? -1 : a > b ? 1 : 0;
    if (ra === 2) return compareUtf8(a, b);
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) {
      if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
  }

  function comparePrefix(recVals, prefixVals) {
    for (let i = 0; i < prefixVals.length; i++) {
      const c = compareSqliteValue(recVals[i], prefixVals[i]);
      if (c !== 0) return c;
    }
    return 0;
  }

  const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;
  const MAX_BTREE_DEPTH = 32;

  function decodeRecord(payload, maxCols) {
    if (!payload || payload.length < 1) return [];
    const hdrInfo = readVarint(payload, 0);
    const hdrSize = hdrInfo.value;
    if (hdrSize < hdrInfo.bytes || hdrSize > payload.length) {
      throw new Error(LF.t('SQLite 记录头长度越界'));
    }
    let hOff = hdrInfo.bytes;
    const serialTypes = [];
    while (hOff < hdrSize) {
      const st = readVarint(payload, hOff);
      serialTypes.push(st.value);
      hOff += st.bytes;
    }
    let dOff = hdrSize;
    const limit = maxCols != null ? Math.min(maxCols, serialTypes.length) : serialTypes.length;
    const values = new Array(limit);
    for (let i = 0; i < limit; i++) {
      const st = serialTypes[i];
      if (st === 0) {
        values[i] = null;
      } else if (st >= 1 && st <= 4) {
        if (dOff + st > payload.length) throw new Error(LF.t('SQLite 记录字段越界'));
        values[i] = readSignedInt(payload, dOff, st);
        dOff += st;
      } else if (st === 5) {
        if (dOff + 6 > payload.length) throw new Error(LF.t('SQLite 记录字段越界'));
        values[i] = readSignedInt(payload, dOff, 6);
        dOff += 6;
      } else if (st === 6) {
        if (dOff + 8 > payload.length) throw new Error(LF.t('SQLite 记录字段越界'));
        values[i] = readSignedInt(payload, dOff, 8);
        dOff += 8;
      } else if (st === 7) {
        if (dOff + 8 > payload.length) throw new Error(LF.t('SQLite 记录字段越界'));
        const dv = new DataView(payload.buffer, payload.byteOffset + dOff, 8);
        values[i] = dv.getFloat64(0, false);
        dOff += 8;
      } else if (st === 8) {
        values[i] = 0;
      } else if (st === 9) {
        values[i] = 1;
      } else if (st >= 12) {
        const len = (st - (st & 1 ? 13 : 12)) / 2;
        if (len < 0 || dOff + len > payload.length) throw new Error(LF.t('SQLite 变长字段越界'));
        if (st & 1) {
          values[i] = utf8Dec.decode(payload.subarray(dOff, dOff + len));
        } else {
          values[i] = payload.slice(dOff, dOff + len);
        }
        dOff += len;
      } else {
        values[i] = null;
      }
    }
    return values;
  }

  class SqliteSliceReader {
    /**
     * @param {(offset: number, length: number) => Promise<Uint8Array>} readRange
     * @param {number} fileSize
     */
    constructor(readRange, fileSize, opts) {
      this._readRange = readRange;
      this.fileSize = fileSize;
      this.maxCachePages = (opts && opts.maxCachePages) || 256;
      this._cache = new Map();
      this.pageSize = 4096;
      this.usableSize = 4096;
      this.pageCount = 0;
      this.schema = null;
      this.pagesRead = 0;
    }

    async init() {
      if (!this.fileSize || this.fileSize < 100) {
        throw new Error(LF.t('SQLite 数据库文件过小或已截断'));
      }
      const hdr = await this._readRange(0, 100);
      if (hdr.length < 100 || utf8Dec.decode(hdr.subarray(0, 16)) !== 'SQLite format 3\0') {
        throw new Error(LF.t('不是有效的 SQLite 3 数据库文件'));
      }
      const rawPageSize = readU16BE(hdr, 16);
      this.pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
      if (this.pageSize < 512 || this.pageSize > 65536 || (this.pageSize & (this.pageSize - 1)) !== 0) {
        throw new Error(LF.t('SQLite 页大小非法：{0}', this.pageSize));
      }
      const reserved = hdr[20];
      this.usableSize = this.pageSize - reserved;
      if (this.usableSize < 480) {
        throw new Error(LF.t('SQLite 可用页空间异常：{0}', this.usableSize));
      }
      const maxPagesFromFile = Math.floor(this.fileSize / this.pageSize);
      const hdrPageCount = readU32BE(hdr, 28);
      this.pageCount = hdrPageCount > 0 ? Math.min(hdrPageCount, maxPagesFromFile || hdrPageCount) : maxPagesFromFile;
      if (this.pageCount < 1) throw new Error(LF.t('SQLite 数据库页数为 0'));
      const encoding = readU32BE(hdr, 56);
      if (encoding !== 1) throw new Error(LF.t('暂仅支持 UTF-8 编码的 SQLite 数据库'));

      this.schema = { tables: new Map(), indexes: new Map() };
      const rows = await this.scanTable(1, 200);
      for (const r of rows) {
        const vals = r.values;
        const type = vals[0];
        const name = vals[1];
        const tblName = vals[2];
        const rootPage = vals[3];
        const sql = vals[4] || '';
        if (type === 'table' && name && rootPage) {
          this.schema.tables.set(name, { name, rootPage, sql });
        } else if (type === 'index' && name && rootPage) {
          this.schema.indexes.set(name, { name, tblName, rootPage, sql });
        }
      }
      return this.schema;
    }

    async readPage(pageNo) {
      if (pageNo < 1 || pageNo > this.pageCount) throw new Error('SQLite page out of range: ' + pageNo);
      const hit = this._cache.get(pageNo);
      if (hit) {
        this._cache.delete(pageNo);
        this._cache.set(pageNo, hit);
        return hit;
      }
      const off = (pageNo - 1) * this.pageSize;
      const page = await this._readRange(off, this.pageSize);
      this.pagesRead++;
      this._cache.set(pageNo, page);
      if (this._cache.size > this.maxCachePages) {
        const oldest = this._cache.keys().next().value;
        this._cache.delete(oldest);
      }
      return page;
    }

    async readPayload(page, startOff, totalLen, isTableLeaf) {
      if (totalLen < 0 || totalLen > MAX_PAYLOAD_BYTES) {
        throw new Error(LF.t('SQLite 记录体积超出安全上限：{0}', totalLen));
      }
      const U = this.usableSize;
      const X = isTableLeaf ? U - 35 : (((U - 12) * 64 / 255) | 0) - 23;
      if (totalLen <= X) {
        if (startOff + totalLen > page.length) throw new Error(LF.t('SQLite 页内载荷越界'));
        return page.subarray(startOff, startOff + totalLen);
      }
      const M = (((U - 12) * 32 / 255) | 0) - 23;
      const K = M + ((totalLen - M) % (U - 4));
      const localLen = K <= X ? K : M;
      if (startOff + localLen + 4 > page.length) throw new Error(LF.t('SQLite 溢出页指针越界'));
      const out = new Uint8Array(totalLen);
      out.set(page.subarray(startOff, startOff + localLen), 0);
      let written = localLen;
      let nextPage = readU32BE(page, startOff + localLen);
      const visitedOverflow = new Set();
      let guard = 0;
      while (nextPage !== 0 && written < totalLen && guard++ < 4096) {
        if (visitedOverflow.has(nextPage)) {
          throw new Error(LF.t('检测到 SQLite 溢出页循环引用：page {0}', nextPage));
        }
        visitedOverflow.add(nextPage);
        const ov = await this.readPage(nextPage);
        if (ov.length < 4) throw new Error(LF.t('SQLite 溢出页数据截断'));
        nextPage = readU32BE(ov, 0);
        const take = Math.min(U - 4, totalLen - written, ov.length - 4);
        out.set(ov.subarray(4, 4 + take), written);
        written += take;
      }
      if (written < totalLen) {
        throw new Error(LF.t('SQLite 溢出页链提前结束（已读 {0}/{1}）', written, totalLen));
      }
      return out;
    }

    async scanTable(rootPage, limit) {
      const results = [];
      const visitedPages = new Set();
      const walk = async (pageNo, depth) => {
        if (limit && results.length >= limit) return;
        if (depth > MAX_BTREE_DEPTH || visitedPages.has(pageNo)) {
          throw new Error(LF.t('SQLite B-Tree 深度越界或存在页循环'));
        }
        visitedPages.add(pageNo);
        const page = await this.readPage(pageNo);
        const hdrOff = pageNo === 1 ? 100 : 0;
        const pType = page[hdrOff];
        const cellCount = readU16BE(page, hdrOff + 3);
        if (pType === 0x05) {
          const ptrBase = hdrOff + 12;
          for (let i = 0; i < cellCount; i++) {
            const cellOff = readU16BE(page, ptrBase + i * 2);
            const leftChild = readU32BE(page, cellOff);
            await walk(leftChild, depth + 1);
            if (limit && results.length >= limit) return;
          }
          const rightMost = readU32BE(page, hdrOff + 8);
          await walk(rightMost, depth + 1);
        } else if (pType === 0x0d) {
          const ptrBase = hdrOff + 8;
          for (let i = 0; i < cellCount; i++) {
            if (limit && results.length >= limit) return;
            const cellOff = readU16BE(page, ptrBase + i * 2);
            const pLen = readVarint(page, cellOff);
            const rowId = readVarint(page, cellOff + pLen.bytes);
            const payload = await this.readPayload(page, cellOff + pLen.bytes + rowId.bytes, pLen.value, true);
            results.push({ rowId: rowId.value, values: decodeRecord(payload) });
          }
        }
      };
      await walk(rootPage, 0);
      return results;
    }

    async getTableRowByRowId(rootPage, targetRowId) {
      let pageNo = rootPage;
      let depth = 0;
      while (depth++ < 32) {
        const page = await this.readPage(pageNo);
        const hdrOff = pageNo === 1 ? 100 : 0;
        const pType = page[hdrOff];
        const cellCount = readU16BE(page, hdrOff + 3);
        if (pType === 0x05) {
          const ptrBase = hdrOff + 12;
          let lo = 0, hi = cellCount - 1, nextChild = null;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const cellOff = readU16BE(page, ptrBase + mid * 2);
            const key = readVarint(page, cellOff + 4).value;
            if (targetRowId <= key) {
              nextChild = readU32BE(page, cellOff);
              hi = mid - 1;
            } else {
              lo = mid + 1;
            }
          }
          pageNo = nextChild != null ? nextChild : readU32BE(page, hdrOff + 8);
        } else if (pType === 0x0d) {
          const ptrBase = hdrOff + 8;
          let lo = 0, hi = cellCount - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const cellOff = readU16BE(page, ptrBase + mid * 2);
            const pLen = readVarint(page, cellOff);
            const rowId = readVarint(page, cellOff + pLen.bytes);
            if (rowId.value === targetRowId) {
              const payload = await this.readPayload(page, cellOff + pLen.bytes + rowId.bytes, pLen.value, true);
              return { rowId: rowId.value, values: decodeRecord(payload) };
            }
            if (targetRowId < rowId.value) hi = mid - 1;
            else lo = mid + 1;
          }
          return null;
        } else {
          return null;
        }
      }
      return null;
    }

    /**
     * Find all index records whose leading columns match `prefixValues`.
     * Returns an array of decoded index column arrays (last element is table rowId).
     */
    async searchIndex(rootPage, prefixValues, maxResults) {
      const cap = maxResults || 64;
      const out = [];

      const searchPage = async (pageNo) => {
        if (out.length >= cap) return;
        const page = await this.readPage(pageNo);
        const hdrOff = pageNo === 1 ? 100 : 0;
        const pType = page[hdrOff];
        const cellCount = readU16BE(page, hdrOff + 3);
        if (pType === 0x02) {
          const ptrBase = hdrOff + 12;
          // Lower-bound binary search for first key >= prefixValues
          let lo = 0, hi = cellCount;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            const cellOff = readU16BE(page, ptrBase + mid * 2);
            const pLen = readVarint(page, cellOff + 4);
            const payload = await this.readPayload(page, cellOff + 4 + pLen.bytes, pLen.value, false);
            const vals = decodeRecord(payload, prefixValues.length);
            if (comparePrefix(vals, prefixValues) < 0) lo = mid + 1;
            else hi = mid;
          }
          // Walk children starting at `lo` while keys remain == prefixValues
          for (let i = lo; i < cellCount && out.length < cap; i++) {
            const cellOff = readU16BE(page, ptrBase + i * 2);
            const leftChild = readU32BE(page, cellOff);
            await searchPage(leftChild);
            if (out.length >= cap) return;
            const pLen = readVarint(page, cellOff + 4);
            const payload = await this.readPayload(page, cellOff + 4 + pLen.bytes, pLen.value, false);
            const fullVals = decodeRecord(payload);
            const cmp = comparePrefix(fullVals, prefixValues);
            if (cmp === 0) {
              out.push(fullVals);
            } else if (cmp > 0) {
              return;
            }
          }
          if (out.length < cap) {
            const rightMost = readU32BE(page, hdrOff + 8);
            await searchPage(rightMost);
          }
        } else if (pType === 0x0a) {
          const ptrBase = hdrOff + 8;
          let lo = 0, hi = cellCount;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            const cellOff = readU16BE(page, ptrBase + mid * 2);
            const pLen = readVarint(page, cellOff);
            const payload = await this.readPayload(page, cellOff + pLen.bytes, pLen.value, false);
            const vals = decodeRecord(payload, prefixValues.length);
            if (comparePrefix(vals, prefixValues) < 0) lo = mid + 1;
            else hi = mid;
          }
          for (let i = lo; i < cellCount && out.length < cap; i++) {
            const cellOff = readU16BE(page, ptrBase + i * 2);
            const pLen = readVarint(page, cellOff);
            const payload = await this.readPayload(page, cellOff + pLen.bytes, pLen.value, false);
            const fullVals = decodeRecord(payload);
            const cmp = comparePrefix(fullVals, prefixValues);
            if (cmp === 0) out.push(fullVals);
            else break;
          }
        }
      };

      await searchPage(rootPage);
      return out;
    }

    /**
     * High-level helper for Yomitan / Fushi local audio SQLite databases:
     * Queries `entries(expression, reading)` -> returns metadata candidates,
     * and `getAudioBlob(file, source)` -> returns raw audio Uint8Array from `android` table.
     */
    isLocalAudioDb() {
      return !!(this.schema && this.schema.tables.has('entries') && this.schema.tables.has('android'));
    }

    audioLayout() {
      const tables = this.schema.tables;
      const hasColumns = (name, columns) => {
        const sql = tables.get(name)?.sql || '';
        const definitions = sql.slice(sql.indexOf('(') + 1).split(',');
        return columns.every((column, i) => {
          const definition = definitions[i]?.trim() || '';
          return definition.split(/[\s)]/, 1)[0].replace(/\W/g, '').toLowerCase() === column;
        });
      };
      return {
        entriesColumns: hasColumns('entries', ['id', 'expression', 'reading', 'source', 'speaker', 'display', 'file']),
        androidColumns: hasColumns('android', ['id', 'file', 'source', 'data']),
        entriesIndex: this._pickEntriesIndex()?.name || '',
        androidIndex: this._pickAndroidIndex()?.name || ''
      };
    }

    _pickEntriesIndex() {
      for (const idx of this.schema.indexes.values()) {
        if (idx.tblName === 'entries' && this._hasIndexPrefix(idx, 'expression', 'reading')) return idx;
      }
      return null;
    }

    _pickAndroidIndex() {
      for (const idx of this.schema.indexes.values()) {
        if (idx.tblName === 'android' && this._hasIndexPrefix(idx, 'file', 'source')) return idx;
      }
      return null;
    }

    _hasIndexPrefix(index, first, second) {
      const sql = index.sql;
      if (!sql || /\)\s*WHERE\b/i.test(sql)) return false;
      const columns = sql.slice(sql.indexOf('(') + 1).split(/[,)]/, 2);
      return [first, second].every((name, i) =>
        columns[i]?.trim().toLowerCase().replace(/["\x60[\]]/g, '').replace(/\s+(?:collate\s+binary(?:\s+asc)?|asc)$/, '') === name);
    }

    async queryAudioEntries(expression, reading, maxResults) {
      if (!this.isLocalAudioDb()) return [];
      const tbl = this.schema.tables.get('entries');
      const idx = this._pickEntriesIndex();
      if (!tbl || !idx) return [];
      const prefix = reading ? [expression, reading] : [expression];
      const hits = await this.searchIndex(idx.rootPage, prefix, maxResults || 32);
      const rows = [];
      for (const h of hits) {
        const rowId = h[h.length - 1];
        const row = await this.getTableRowByRowId(tbl.rootPage, rowId);
        if (!row) continue;
        // entries: id(0=rowid/null), expression(1), reading(2), source(3), speaker(4), display(5), file(6)
        const v = row.values;
        rows.push({
          id: row.rowId,
          expression: v[1] || '',
          reading: v[2] || '',
          source: v[3] || '',
          speaker: v[4] || '',
          display: v[5] || '',
          file: v[6] || ''
        });
      }
      return rows;
    }

    async getAudioBlob(file, source) {
      if (!this.isLocalAudioDb()) return null;
      const tbl = this.schema.tables.get('android');
      const idx = this._pickAndroidIndex();
      if (!tbl || !idx) return null;
      const hits = await this.searchIndex(idx.rootPage, [file, source], 2);
      if (!hits.length) return null;
      const rowId = hits[0][hits[0].length - 1];
      const row = await this.getTableRowByRowId(tbl.rootPage, rowId);
      if (!row) return null;
      // android: id(0=rowid/null), file(1), source(2), data(3=Uint8Array)
      const data = row.values[3];
      return data instanceof Uint8Array ? data : null;
    }
  }

  /**
   * Create a SqliteSliceReader backed by a browser File / Blob (zero copy).
   */
  SqliteSliceReader.fromBlob = async function (blob, opts) {
    const reader = new SqliteSliceReader(async (offset, length) => {
      const ab = await blob.slice(offset, offset + length).arrayBuffer();
      return new Uint8Array(ab);
    }, blob.size, opts);
    await reader.init();
    return reader;
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { SqliteSliceReader };
  }
  if (root) {
    root.TsumuguSqliteReader = SqliteSliceReader;
    if (root.LF) root.LF.SqliteSliceReader = SqliteSliceReader;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
