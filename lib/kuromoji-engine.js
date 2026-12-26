/* Tsumugu MV3-native Kuromoji IPADIC morphological engine.
   Original clean-room browser/Service-Worker/Node runtime reading standard Kuromoji
   binary IPADIC dictionary files (`vendor/kuromoji/dict/*.dat.gz`, compiled from
   mecab-ipadic-2.7.0-20070801). Uses native DecompressionStream('gzip'),
   TextEncoder/TextDecoder, and flat TypedArray target maps (no XHR, no zlibjs,
   no WASM CSP relaxation).
   Dictionary format & data notices: vendor/kuromoji/LICENSE-2.0.txt (Apache-2.0)
   and vendor/kuromoji/NOTICE.md (Kuromoji & NAIST/ICOT IPADIC License). */
(function (root) {
  'use strict';
  const LF = (root.LF = root.LF || {});
  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');

  const DICT_FILES = [
    'base.dat.gz',
    'check.dat.gz',
    'tid.dat.gz',
    'tid_pos.dat.gz',
    'tid_map.dat.gz',
    'cc.dat.gz',
    'unk.dat.gz',
    'unk_pos.dat.gz',
    'unk_map.dat.gz',
    'unk_char.dat.gz',
    'unk_compat.dat.gz',
    'unk_invoke.dat.gz'
  ];

  async function defaultLoadFile(baseUrl, name) {
    const url = baseUrl.replace(/\/+$/, '') + '/' + name;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Failed to load Kuromoji dict ' + name + ' (' + resp.status + ')');
    if (typeof DecompressionStream !== 'undefined' && resp.body) {
      const ds = new DecompressionStream('gzip');
      const stream = resp.body.pipeThrough(ds);
      return await new Response(stream).arrayBuffer();
    }
    throw new Error('DecompressionStream(gzip) is unavailable');
  }

  /* Compact flat Int32 target map: trie_id/class_id -> slice in raw Int32Array */
  function buildTargetMap(arrayBuffer) {
    const raw = new Int32Array(arrayBuffer);
    const keyCount = raw.length > 0 ? raw[0] : 0;
    let maxKey = 0;
    let pos = 1;
    for (let n = 0; n < keyCount && pos + 1 < raw.length; n++) {
      const key = raw[pos];
      const count = raw[pos + 1];
      if (key > maxKey) maxKey = key;
      pos += 2 + count;
    }
    if (maxKey <= 4000000) {
      const offsets = new Int32Array(maxKey + 1);
      offsets.fill(-1);
      pos = 1;
      for (let n = 0; n < keyCount && pos + 1 < raw.length; n++) {
        const key = raw[pos];
        const count = raw[pos + 1];
        offsets[key] = pos + 1; // points to count; values follow immediately
        pos += 2 + count;
      }
      return { raw: raw, offsets: offsets, sparse: null };
    }
    const sparse = new Map();
    pos = 1;
    for (let n = 0; n < keyCount && pos + 1 < raw.length; n++) {
      const key = raw[pos];
      const count = raw[pos + 1];
      sparse.set(key, pos + 1);
      pos += 2 + count;
    }
    return { raw: raw, offsets: null, sparse: sparse };
  }

  function targetMapOffset(tmap, key) {
    if (tmap.offsets) {
      return key >= 0 && key < tmap.offsets.length ? tmap.offsets[key] : -1;
    }
    const v = tmap.sparse.get(key);
    return v == null ? -1 : v;
  }

  function readNullTerminatedUtf8(u8, start) {
    let end = start;
    const len = u8.length;
    while (end < len && u8[end] !== 0) end++;
    return { text: dec.decode(u8.subarray(start, end)), next: end + 1 };
  }

  function loadInvokeDef(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const list = [];
    const byName = Object.create(null);
    let pos = 0;
    while (pos + 6 < u8.length) {
      const id = list.length;
      const alwaysInvoke = u8[pos];
      const grouping = u8[pos + 1];
      const maxLen = dv.getInt32(pos + 2, true);
      const str = readNullTerminatedUtf8(u8, pos + 6);
      pos = str.next;
      if (!str.text) break;
      const cls = {
        class_id: id,
        class_name: str.text,
        is_always_invoke: alwaysInvoke,
        is_grouping: grouping,
        max_length: maxLen
      };
      list.push(cls);
      byName[str.text] = cls;
    }
    return { list: list, defaultClass: byName.DEFAULT || list[0] };
  }

  function createEngine(buffers) {
    const baseArr = new Int32Array(buffers['base.dat.gz']);
    const checkArr = new Int32Array(buffers['check.dat.gz']);
    const tidView = new DataView(buffers['tid.dat.gz']);
    const tidPos = new Uint8Array(buffers['tid_pos.dat.gz']);
    const tidMap = buildTargetMap(buffers['tid_map.dat.gz']);
    const ccArr = new Int16Array(buffers['cc.dat.gz']);
    const ccBwd = ccArr[1];

    const unkView = new DataView(buffers['unk.dat.gz']);
    const unkPos = new Uint8Array(buffers['unk_pos.dat.gz']);
    const unkMap = buildTargetMap(buffers['unk_map.dat.gz']);
    const unkChar = new Uint8Array(buffers['unk_char.dat.gz']);
    const unkInvoke = loadInvokeDef(new Uint8Array(buffers['unk_invoke.dat.gz']));

    const baseLen = baseArr.length;
    const checkLen = checkArr.length;

    function lookupCharClass(ch) {
      if (!ch) return unkInvoke.defaultClass;
      const code = ch.charCodeAt(0);
      if (ch.length > 1 || code >= unkChar.length) return unkInvoke.defaultClass;
      const cid = unkChar[code];
      return unkInvoke.list[cid] || unkInvoke.defaultClass;
    }

    function commonPrefixSearch(utf8Bytes, startByte, maxBytes) {
      const out = [];
      let parent = 0;
      const limit = Math.min(utf8Bytes.length, startByte + maxBytes);
      for (let i = startByte; i < limit; i++) {
        const child = baseArr[parent] + utf8Bytes[i];
        if (child < 0 || child >= checkLen || checkArr[child] !== parent) break;
        parent = child;
        // Check terminal transition (code 0)
        const tb = baseArr[child];
        if (tb >= 0 && tb < checkLen && checkArr[tb] === child) {
          const leafVal = baseArr[tb];
          if (leafVal <= 0) {
            out.push({ byteEnd: i + 1, trieId: -leafVal - 1 });
          }
        }
      }
      return out;
    }

    function getFeatures(view, posU8, tokenInfoId) {
      const posId = view.getInt32(tokenInfoId + 6, true);
      return readNullTerminatedUtf8(posU8, posId).text;
    }

    function tokenizeChunk(sentenceStr, baseOffset) {
      if (!sentenceStr) return [];
      const chars = Array.from(sentenceStr);
      const nChars = chars.length;
      // Map each codepoint index -> UTF-16 offset & UTF-8 byte offset
      const cpToU16 = new Int32Array(nChars + 1);
      const cpToByte = new Int32Array(nChars + 1);
      const byteToCp = new Map();
      let u16 = 0;
      let bOff = 0;
      const fullUtf8 = enc.encode(sentenceStr);
      for (let i = 0; i < nChars; i++) {
        cpToU16[i] = u16;
        cpToByte[i] = bOff;
        byteToCp.set(bOff, i);
        const cp = chars[i].codePointAt(0);
        u16 += chars[i].length;
        bOff += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
      }
      cpToU16[nChars] = u16;
      cpToByte[nChars] = bOff;
      byteToCp.set(bOff, nChars);

      // Build Viterbi lattice: nodesEndAt[pos] (1..nChars), BOS at 0, EOS at nChars+1
      const nodesEndAt = new Array(nChars + 2);
      nodesEndAt[0] = [{
        id: -1, cost: 0, start: 0, len: 0, type: 0, // 0=BOS, 1=KNOWN, 2=UNKNOWN, 3=EOS
        leftId: 0, rightId: 0, prev: null, shortest: 0, surface: ''
      }];

      for (let pos = 0; pos < nChars; pos++) {
        const startByte = cpToByte[pos];
        const matches = commonPrefixSearch(fullUtf8, startByte, 96);
        let foundKnown = false;
        for (let m = 0; m < matches.length; m++) {
          const endCp = byteToCp.get(matches[m].byteEnd);
          if (endCp == null || endCp <= pos) continue;
          const off = targetMapOffset(tidMap, matches[m].trieId);
          if (off < 0) continue;
          const count = tidMap.raw[off];
          const surf = sentenceStr.slice(cpToU16[pos], cpToU16[endCp]);
          const endIdx = endCp;
          let bucket = nodesEndAt[endIdx];
          if (!bucket) bucket = nodesEndAt[endIdx] = [];
          for (let k = 0; k < count; k++) {
            const tid = tidMap.raw[off + 1 + k];
            bucket.push({
              id: tid,
              cost: tidView.getInt16(tid + 4, true),
              start: pos + 1,
              len: endCp - pos,
              type: 1,
              leftId: tidView.getInt16(tid, true),
              rightId: tidView.getInt16(tid + 2, true),
              prev: null,
              shortest: 1e15,
              surface: surf
            });
          }
          foundKnown = true;
        }

        const headClass = lookupCharClass(chars[pos]);
        if (!foundKnown || headClass.is_always_invoke === 1) {
          let unkEnd = pos + 1;
          if (headClass.is_grouping === 1) {
            while (unkEnd < nChars) {
              const nextClass = lookupCharClass(chars[unkEnd]);
              if (nextClass.class_name !== headClass.class_name) break;
              unkEnd++;
            }
          }
          const off = targetMapOffset(unkMap, headClass.class_id);
          if (off >= 0) {
            const count = unkMap.raw[off];
            const surf = sentenceStr.slice(cpToU16[pos], cpToU16[unkEnd]);
            let bucket = nodesEndAt[unkEnd];
            if (!bucket) bucket = nodesEndAt[unkEnd] = [];
            for (let k = 0; k < count; k++) {
              const uid = unkMap.raw[off + 1 + k];
              bucket.push({
                id: uid,
                cost: unkView.getInt16(uid + 4, true),
                start: pos + 1,
                len: unkEnd - pos,
                type: 2,
                leftId: unkView.getInt16(uid, true),
                rightId: unkView.getInt16(uid + 2, true),
                prev: null,
                shortest: 1e15,
                surface: surf
              });
            }
          }
        }
      }

      // EOS
      const eosNode = {
        id: -1, cost: 0, start: nChars + 1, len: 0, type: 3,
        leftId: 0, rightId: 0, prev: null, shortest: 1e15, surface: ''
      };
      nodesEndAt[nChars + 1] = [eosNode];

      // Forward pass
      for (let i = 1; i <= nChars + 1; i++) {
        const nodes = nodesEndAt[i];
        if (!nodes) continue;
        for (let j = 0; j < nodes.length; j++) {
          const node = nodes[j];
          const prevNodes = nodesEndAt[node.start - 1];
          if (!prevNodes) continue;
          let bestCost = 1e15;
          let bestPrev = null;
          const nLeft = node.leftId;
          const nCost = node.cost;
          for (let k = 0; k < prevNodes.length; k++) {
            const p = prevNodes[k];
            if (p.shortest >= 1e14) continue;
            const edge = ccArr[p.rightId * ccBwd + nLeft + 2];
            const c = p.shortest + edge + nCost;
            if (c < bestCost) {
              bestCost = c;
              bestPrev = p;
            }
          }
          node.prev = bestPrev;
          node.shortest = bestCost;
        }
      }

      // Backward pass
      const path = [];
      let cur = eosNode.prev;
      while (cur && cur.type !== 0) {
        path.push(cur);
        cur = cur.prev;
      }
      path.reverse();

      // Strict character-preservation fallback if lattice failed to connect
      if (!path.length || cur == null) {
        return [{
          surface_form: sentenceStr,
          word_type: 'UNKNOWN',
          word_position: baseOffset + 1,
          start: baseOffset,
          end: baseOffset + sentenceStr.length,
          pos: '名詞',
          pos_detail_1: '一般',
          pos_detail_2: '*',
          pos_detail_3: '*',
          conjugated_type: '*',
          conjugated_form: '*',
          basic_form: sentenceStr,
          reading: '*',
          pronunciation: '*'
        }];
      }

      const tokens = new Array(path.length);
      for (let i = 0; i < path.length; i++) {
        const node = path[i];
        const rawFeat = node.type === 1
          ? getFeatures(tidView, tidPos, node.id)
          : getFeatures(unkView, unkPos, node.id);
        const f = rawFeat.split(',');
        // IPADIC CSV: [surface, pos, pos1, pos2, pos3, ctype, cform, basic, reading, pron]
        const startU16 = baseOffset + cpToU16[node.start - 1];
        const endU16 = baseOffset + cpToU16[node.start - 1 + node.len];
        tokens[i] = {
          surface_form: node.surface,
          word_type: node.type === 1 ? 'KNOWN' : 'UNKNOWN',
          word_position: startU16 + 1,
          start: startU16,
          end: endU16,
          pos: f[1] || '名詞',
          pos_detail_1: f[2] || '*',
          pos_detail_2: f[3] || '*',
          pos_detail_3: f[4] || '*',
          conjugated_type: f[5] || '*',
          conjugated_form: f[6] || '*',
          basic_form: f[7] || '*',
          reading: f[8] || '*',
          pronunciation: f[9] || '*'
        };
      }
      return tokens;
    }

    /* Split very long strings at Japanese/ASCII sentence boundaries for speed,
       while preserving EVERY single character (including whitespace/newlines). */
    function tokenize(text) {
      const s = String(text == null ? '' : text);
      if (!s) return [];
      if (s.length <= 200) return tokenizeChunk(s, 0);
      const out = [];
      const re = /[^。！？!?\n]+[。！？!?\n]*/g;
      let m;
      let lastEnd = 0;
      while ((m = re.exec(s)) !== null) {
        if (m.index > lastEnd) {
          out.push.apply(out, tokenizeChunk(s.slice(lastEnd, m.index), lastEnd));
        }
        out.push.apply(out, tokenizeChunk(m[0], m.index));
        lastEnd = m.index + m[0].length;
      }
      if (lastEnd < s.length) {
        out.push.apply(out, tokenizeChunk(s.slice(lastEnd), lastEnd));
      }
      return out;
    }

    return {
      tokenize: tokenize,
      hasSurface: function (surface) {
        if (!surface) return false;
        const bytes = enc.encode(surface);
        let parent = 0;
        for (let i = 0; i < bytes.length; i++) {
          const child = baseArr[parent] + bytes[i];
          if (child < 0 || child >= checkLen || checkArr[child] !== parent) return false;
          parent = child;
        }
        const tb = baseArr[parent];
        return tb >= 0 && tb < checkLen && checkArr[tb] === parent && baseArr[tb] <= 0;
      }
    };
  }

  let instance = null;
  let loadPromise = null;
  let idleTimer = null;
  const IDLE_MS = 10 * 60 * 1000; // release after 10 min idle to stay gentle on 8GB laptops

  function touchIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    if (typeof setTimeout === 'function') {
      idleTimer = setTimeout(() => {
        K.release();
      }, IDLE_MS);
      if (idleTimer && typeof idleTimer.unref === 'function') idleTimer.unref();
    }
  }

  const K = (LF.kuromoji = LF.kuromoji || {});

  K.isReady = function () {
    return !!instance;
  };

  K.release = function () {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    instance = null;
    loadPromise = null;
  };

  K.load = function (opts) {
    if (instance) {
      touchIdle();
      return Promise.resolve(instance);
    }
    if (loadPromise) return loadPromise;
    const o = opts || {};
    const baseUrl =
      o.dicPath ||
      (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL
        ? chrome.runtime.getURL('vendor/kuromoji/dict')
        : 'vendor/kuromoji/dict');
    const loader = o.loadFile || ((name) => defaultLoadFile(baseUrl, name));
    loadPromise = Promise.all(
      DICT_FILES.map((name) => loader(name).then((buf) => [name, buf]))
    )
      .then((pairs) => {
        const map = Object.create(null);
        for (let i = 0; i < pairs.length; i++) map[pairs[i][0]] = pairs[i][1];
        instance = createEngine(map);
        touchIdle();
        return instance;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
    return loadPromise;
  };

  K.tokenizeSync = function (text) {
    if (!instance) return null;
    touchIdle();
    return instance.tokenize(text);
  };

  K.tokenize = async function (text, opts) {
    const eng = await K.load(opts);
    touchIdle();
    return eng.tokenize(text);
  };
})(typeof window !== 'undefined' ? window : globalThis);
