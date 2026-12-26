/* Tsumugu pure-JS RFC 8878 Zstandard decompressor (with trained dictionary support).
   Zero dependencies, zero WASM, zero CSP relaxation. Designed for decompressing
   individual Yomitan/Fushi dictionary glossary frames (0.2–64 KB) on demand or
   during streaming import, including frames compressed with a Zstandard trained
   dictionary (magic 0xEC30A437). */
(function (root) {
  'use strict';

  const ZSTD_MAGIC = 0xfd2fb528;
  const ZSTD_DICT_MAGIC = 0xec30a437;
  const MAX_BLOCK_SIZE = 128 * 1024;
  const MAX_DECOMPRESS_BYTES = 32 * 1024 * 1024;

  // RFC 8878 Section 3.1.1.3.2.2 Predefined FSE distributions
  const LL_DEFAULT_DIST = [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1];
  const OF_DEFAULT_DIST = [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1];
  const ML_DEFAULT_DIST = [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1];

  // RFC 8878 Section 3.1.1.3.2.1.1 Baseline & Extra Bits tables
  const LL_BASE = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,18,20,22,24,28,32,40,48,64,128,256,512,1024,2048,4096,8192,16384,32768,65536];
  const LL_BITS = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,2,2,3,3,4,6,7,8,9,10,11,12,13,14,15,16];
  const ML_BASE = [3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,37,39,41,43,47,51,59,67,83,99,131,259,515,1027,2051,4099,8195,16387,32771,65539];
  const ML_BITS = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,2,2,3,3,4,4,5,7,8,9,10,11,12,13,14,15,16];

  function readU16LE(b, p) { return b[p] | (b[p + 1] << 8); }
  function readU24LE(b, p) { return b[p] | (b[p + 1] << 8) | (b[p + 2] << 16); }
  function readU32LE(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0; }
  function highBit(v) { return 31 - Math.clz32(v); }

  function buildFseTable(norm, accuracyLog) {
    const tableSize = 1 << accuracyLog;
    const sym = new Uint8Array(tableSize);
    const numBits = new Uint8Array(tableSize);
    const baseline = new Uint16Array(tableSize);
    const nextState = new Uint16Array(norm.length);

    let highThreshold = tableSize - 1;
    for (let s = 0; s < norm.length; s++) {
      if (norm[s] === -1) {
        sym[highThreshold--] = s;
        nextState[s] = 1;
      } else if (norm[s] > 0) {
        nextState[s] = norm[s];
      }
    }

    const step = (tableSize >>> 1) + (tableSize >>> 3) + 3;
    const mask = tableSize - 1;
    let pos = 0;
    for (let s = 0; s < norm.length; s++) {
      const freq = norm[s];
      if (freq <= 0) continue;
      for (let i = 0; i < freq; i++) {
        sym[pos] = s;
        do {
          pos = (pos + step) & mask;
        } while (pos > highThreshold);
      }
    }

    for (let i = 0; i < tableSize; i++) {
      const s = sym[i];
      const ns = nextState[s]++;
      const nb = accuracyLog - highBit(ns);
      numBits[i] = nb;
      baseline[i] = (ns << nb) - tableSize;
    }
    return { accuracyLog, sym, numBits, baseline };
  }

  function buildRleFseTable(symbol) {
    return {
      accuracyLog: 0,
      sym: new Uint8Array([symbol]),
      numBits: new Uint8Array([0]),
      baseline: new Uint16Array([0])
    };
  }

  const DEFAULT_LL_TABLE = buildFseTable(LL_DEFAULT_DIST, 6);
  const DEFAULT_OF_TABLE = buildFseTable(OF_DEFAULT_DIST, 5);
  const DEFAULT_ML_TABLE = buildFseTable(ML_DEFAULT_DIST, 6);

  // Read FSE normalized distribution header (RFC 8878 Section 4.1.1)
  function readFseTable(src, pos, maxSymbol, maxAccLog) {
    let bitPos = 0;
    const peekBits = (n) => {
      const byteOff = pos + (bitPos >>> 3);
      const shift = bitPos & 7;
      let val = 0;
      for (let k = 0; k < 4 && byteOff + k < src.length; k++) {
        val |= src[byteOff + k] << (k * 8);
      }
      return (val >>> shift) & ((1 << n) - 1);
    };

    const accLog = peekBits(4) + 5;
    if (accLog > maxAccLog) throw new Error('Zstd: FSE accuracyLog ' + accLog + ' > ' + maxAccLog);
    bitPos += 4;

    let remaining = (1 << accLog) + 1;
    let threshold = 1 << accLog;
    let nbBits = accLog + 1;
    const norm = [];
    let symbol = 0;
    let prevIsZero = false;

    while (remaining > 1 && symbol <= maxSymbol) {
      if (prevIsZero) {
        let repeat;
        do {
          repeat = peekBits(2);
          bitPos += 2;
          for (let r = 0; r < repeat && symbol <= maxSymbol; r++) {
            norm[symbol++] = 0;
          }
        } while (repeat === 3 && symbol <= maxSymbol);
        prevIsZero = false;
        if (symbol > maxSymbol) break;
      }

      const maxVal = (2 * threshold - 1) - remaining;
      let val = peekBits(nbBits - 1);
      if (val < maxVal) {
        bitPos += nbBits - 1;
      } else {
        val = peekBits(nbBits);
        if (val >= threshold) val -= maxVal;
        bitPos += nbBits;
      }

      const count = val - 1;
      norm[symbol++] = count;
      if (count === -1) remaining -= 1;
      else remaining -= count;
      prevIsZero = count === 0;

      while (remaining < threshold) {
        nbBits--;
        threshold >>>= 1;
      }
    }

    if (remaining !== 1) throw new Error('Zstd: corrupted FSE table (remaining=' + remaining + ')');
    const bytesUsed = (bitPos + 7) >>> 3;
    return { table: buildFseTable(norm, accLog), nextPos: pos + bytesUsed };
  }

  // Backward bit reader for FSE/Huffman streams (MSB-first from end of buffer, past sentinel 1-bit)
  class RevBitReader {
    constructor(src, start, end) {
      this.src = src;
      this.start = start;
      if (end <= start) throw new Error('Zstd: empty bitstream');
      const last = src[end - 1];
      if (last === 0) throw new Error('Zstd: invalid bitstream sentinel 0');
      const topBit = highBit(last); // 0..7
      // bitIndex counts bits remaining from `start * 8` up to sentinel bit
      this.bitRemaining = (end - start - 1) * 8 + topBit;
    }

    readBits(n) {
      if (n === 0) return 0;
      let rem = this.bitRemaining;
      if (n > rem) {
        // RFC 8878 allows zero-padding past start of Huffman stream
        const avail = rem;
        const v = avail > 0 ? this._readExact(avail) : 0;
        this.bitRemaining = 0;
        return v << (n - avail);
      }
      return this._readExact(n);
    }

    _readExact(n) {
      const endBit = this.bitRemaining;
      const startBit = endBit - n;
      this.bitRemaining = startBit;
      const baseByte = this.start + (startBit >>> 3);
      const shift = startBit & 7;
      let acc = 0;
      const needBytes = ((shift + n + 7) >>> 3);
      if (n <= 24) {
        for (let i = 0; i < needBytes; i++) acc |= this.src[baseByte + i] << (i * 8);
        return (acc >>> shift) & ((1 << n) - 1);
      }
      // Up to 32 bits (use BigInt only for >24-bit offsets)
      let big = 0n;
      for (let i = 0; i < needBytes; i++) big |= BigInt(this.src[baseByte + i]) << BigInt(i * 8);
      return Number((big >> BigInt(shift)) & ((1n << BigInt(n)) - 1n));
    }

    peekBits(n) {
      if (n === 0) return 0;
      const rem = this.bitRemaining;
      if (rem <= 0) return 0;
      if (n > rem) {
        const saved = this.bitRemaining;
        const v = this._readExact(rem);
        this.bitRemaining = saved;
        return v << (n - rem);
      }
      const saved = this.bitRemaining;
      const v = this._readExact(n);
      this.bitRemaining = saved;
      return v;
    }

    skipBits(n) {
      this.bitRemaining -= n;
      if (this.bitRemaining < 0) this.bitRemaining = 0;
    }
  }

  // Build Huffman decoding table from weights array (RFC 8878 Section 4.2.1)
  function buildHuffTable(weights) {
    let weightSum = 0;
    for (let i = 0; i < weights.length; i++) {
      if (weights[i] > 0) weightSum += 1 << (weights[i] - 1);
    }
    if (weightSum === 0) throw new Error('Zstd: empty Huffman weights');
    const maxBits = highBit(weightSum) + 1;
    const leftOver = (1 << maxBits) - weightSum;
    if ((leftOver & (leftOver - 1)) !== 0) throw new Error('Zstd: invalid Huffman weight sum');
    const lastWeight = highBit(leftOver) + 1;
    const allWeights = new Uint8Array(weights.length + 1);
    allWeights.set(weights, 0);
    allWeights[weights.length] = lastWeight;

    const rankCount = new Int32Array(maxBits + 2);
    for (let i = 0; i < allWeights.length; i++) {
      if (allWeights[i] > 0) rankCount[allWeights[i]]++;
    }
    const rankStart = new Int32Array(maxBits + 2);
    let nextIdx = 0;
    for (let w = 1; w <= maxBits; w++) {
      rankStart[w] = nextIdx;
      nextIdx += rankCount[w] * (1 << (w - 1));
    }

    const tableSize = 1 << maxBits;
    const sym = new Uint8Array(tableSize);
    const bits = new Uint8Array(tableSize);
    for (let s = 0; s < allWeights.length; s++) {
      const w = allWeights[s];
      if (w === 0) continue;
      const nb = maxBits + 1 - w;
      const span = 1 << (w - 1);
      const start = rankStart[w];
      rankStart[w] = start + span;
      for (let j = 0; j < span; j++) {
        sym[start + j] = s;
        bits[start + j] = nb;
      }
    }
    return { maxBits, sym, bits };
  }

  function readHuffTable(src, pos) {
    const hByte = src[pos++];
    let weights;
    if (hByte >= 128) {
      const numWeights = hByte - 127;
      const numBytes = (numWeights + 1) >>> 1;
      weights = new Uint8Array(numWeights);
      for (let i = 0; i < numWeights; i++) {
        const b = src[pos + (i >>> 1)];
        weights[i] = (i & 1) === 0 ? (b >>> 4) : (b & 0x0f);
      }
      pos += numBytes;
    } else {
      const compSize = hByte;
      const compEnd = pos + compSize;
      const { table, nextPos } = readFseTable(src, pos, 12, 6);
      const br = new RevBitReader(src, nextPos, compEnd);
      const out = [];
      let st1 = br.readBits(table.accuracyLog);
      let st2 = br.readBits(table.accuracyLog);
      while (true) {
        out.push(table.sym[st1]);
        const nb1 = table.numBits[st1];
        if (br.bitRemaining < nb1) {
          out.push(table.sym[st2]);
          break;
        }
        st1 = table.baseline[st1] + br.readBits(nb1);

        out.push(table.sym[st2]);
        const nb2 = table.numBits[st2];
        if (br.bitRemaining < nb2) {
          out.push(table.sym[st1]);
          break;
        }
        st2 = table.baseline[st2] + br.readBits(nb2);
      }
      weights = new Uint8Array(out);
      pos = compEnd;
    }
    return { table: buildHuffTable(weights), nextPos: pos };
  }

  function decodeHuffStream(src, start, end, huff, dst, dstOff, expectedLen) {
    const br = new RevBitReader(src, start, end);
    const maxBits = huff.maxBits;
    const sym = huff.sym;
    const bits = huff.bits;
    let written = 0;
    while (written < expectedLen && br.bitRemaining > 0) {
      const code = br.peekBits(maxBits);
      dst[dstOff + written++] = sym[code];
      br.skipBits(bits[code]);
    }
    if (written !== expectedLen) {
      throw new Error('Zstd: Huffman stream length mismatch (' + written + ' != ' + expectedLen + ')');
    }
  }

  /**
   * Parse a Zstandard trained dictionary (RFC 8878 Section 5, magic 0xEC30A437).
   */
  function parseDictionary(dictBytes) {
    const src = dictBytes instanceof Uint8Array ? dictBytes : new Uint8Array(dictBytes);
    if (src.length < 8) throw new Error('Zstd: dictionary too small');
    if (readU32LE(src, 0) !== ZSTD_DICT_MAGIC) {
      // Raw content-only dictionary
      return { dictId: 0, huff: null, ofTable: null, mlTable: null, llTable: null, offsets: [1, 4, 8], content: src };
    }
    const dictId = readU32LE(src, 4);
    let pos = 8;
    const hRes = readHuffTable(src, pos);
    pos = hRes.nextPos;
    const ofRes = readFseTable(src, pos, 31, 8);
    pos = ofRes.nextPos;
    const mlRes = readFseTable(src, pos, 52, 9);
    pos = mlRes.nextPos;
    const llRes = readFseTable(src, pos, 35, 9);
    pos = llRes.nextPos;
    const o1 = readU32LE(src, pos);
    const o2 = readU32LE(src, pos + 4);
    const o3 = readU32LE(src, pos + 8);
    pos += 12;
    const content = src.subarray(pos);
    return {
      dictId,
      huff: hRes.table,
      ofTable: ofRes.table,
      mlTable: mlRes.table,
      llTable: llRes.table,
      offsets: [o1, o2, o3],
      content
    };
  }

  function decodeLiteralsSection(src, pos, state) {
    const header0 = src[pos];
    const litType = header0 & 3;
    const sizeFmt = (header0 >>> 2) & 3;

    if (litType === 0 || litType === 1) {
      let regenSize;
      if (sizeFmt === 0 || sizeFmt === 2) {
        regenSize = header0 >>> 3;
        pos += 1;
      } else if (sizeFmt === 1) {
        regenSize = readU16LE(src, pos) >>> 4;
        pos += 2;
      } else {
        regenSize = readU24LE(src, pos) >>> 4;
        pos += 3;
      }
      if (litType === 0) {
        const lits = src.subarray(pos, pos + regenSize);
        return { lits, nextPos: pos + regenSize };
      } else {
        const lits = new Uint8Array(regenSize);
        lits.fill(src[pos]);
        return { lits, nextPos: pos + 1 };
      }
    }

    // Compressed (2) or Treeless (3)
    let regenSize, compSize, numStreams;
    if (sizeFmt === 0 || sizeFmt === 1) {
      numStreams = sizeFmt === 0 ? 1 : 4;
      const v = readU24LE(src, pos);
      regenSize = (v >>> 4) & 0x3ff;
      compSize = (v >>> 14) & 0x3ff;
      pos += 3;
    } else if (sizeFmt === 2) {
      numStreams = 4;
      const v = readU32LE(src, pos);
      regenSize = (v >>> 4) & 0x3fff;
      compSize = (v >>> 18) & 0x3fff;
      pos += 4;
    } else {
      numStreams = 4;
      const lo = readU32LE(src, pos);
      const hi = src[pos + 4];
      regenSize = (lo >>> 4) & 0x3ffff;
      compSize = ((lo >>> 22) | (hi << 10)) & 0x3ffff;
      pos += 5;
    }

    const compEnd = pos + compSize;
    let huff;
    if (litType === 2) {
      const hRes = readHuffTable(src, pos);
      huff = hRes.table;
      state.huff = huff;
      pos = hRes.nextPos;
    } else {
      huff = state.huff;
      if (!huff) throw new Error('Zstd: treeless literals without prior Huffman table');
    }

    const lits = new Uint8Array(regenSize);
    if (numStreams === 1) {
      decodeHuffStream(src, pos, compEnd, huff, lits, 0, regenSize);
    } else {
      const s1 = readU16LE(src, pos);
      const s2 = readU16LE(src, pos + 2);
      const s3 = readU16LE(src, pos + 4);
      pos += 6;
      const p1 = pos + s1;
      const p2 = p1 + s2;
      const p3 = p2 + s3;
      const segLen = (regenSize + 3) >>> 2;
      const lastLen = regenSize - segLen * 3;
      decodeHuffStream(src, pos, p1, huff, lits, 0, segLen);
      decodeHuffStream(src, p1, p2, huff, lits, segLen, segLen);
      decodeHuffStream(src, p2, p3, huff, lits, segLen * 2, segLen);
      decodeHuffStream(src, p3, compEnd, huff, lits, segLen * 3, lastLen);
    }
    return { lits, nextPos: compEnd };
  }

  function selectSeqTable(mode, src, pos, maxSym, maxAcc, defaultTbl, prevTbl) {
    if (mode === 0) return { table: defaultTbl, nextPos: pos };
    if (mode === 1) return { table: buildRleFseTable(src[pos]), nextPos: pos + 1 };
    if (mode === 2) return readFseTable(src, pos, maxSym, maxAcc);
    if (!prevTbl) throw new Error('Zstd: repeat FSE table mode without prior table');
    return { table: prevTbl, nextPos: pos };
  }

  function decodeCompressedBlock(src, pos, blockEnd, state, outChunks, dictContent) {
    const { lits, nextPos } = decodeLiteralsSection(src, pos, state);
    pos = nextPos;

    // Sequences section header
    const b0 = src[pos++];
    let numSeq;
    if (b0 === 0) {
      numSeq = 0;
    } else if (b0 < 128) {
      numSeq = b0;
    } else if (b0 < 255) {
      numSeq = ((b0 - 128) << 8) + src[pos++];
    } else {
      numSeq = readU16LE(src, pos) + 0x7f00;
      pos += 2;
    }

    if (numSeq === 0) {
      if (lits.length) outChunks.push(lits);
      return;
    }

    const modes = src[pos++];
    const llMode = (modes >>> 6) & 3;
    const ofMode = (modes >>> 4) & 3;
    const mlMode = (modes >>> 2) & 3;

    const llRes = selectSeqTable(llMode, src, pos, 35, 9, DEFAULT_LL_TABLE, state.llTable);
    pos = llRes.nextPos;
    state.llTable = llRes.table;

    const ofRes = selectSeqTable(ofMode, src, pos, 31, 8, DEFAULT_OF_TABLE, state.ofTable);
    pos = ofRes.nextPos;
    state.ofTable = ofRes.table;

    const mlRes = selectSeqTable(mlMode, src, pos, 52, 9, DEFAULT_ML_TABLE, state.mlTable);
    pos = mlRes.nextPos;
    state.mlTable = mlRes.table;

    const br = new RevBitReader(src, pos, blockEnd);
    let llState = br.readBits(state.llTable.accuracyLog);
    let ofState = br.readBits(state.ofTable.accuracyLog);
    let mlState = br.readBits(state.mlTable.accuracyLog);

    const offsets = state.offsets;
    let litPos = 0;

    // Maintain linear output buffer for fast back-reference copies
    let outLen = 0;
    for (let i = 0; i < outChunks.length; i++) outLen += outChunks[i].length;
    let cap = Math.max(outLen + lits.length + 1024, outLen * 2);
    let buf = new Uint8Array(cap);
    let writePos = 0;
    for (let i = 0; i < outChunks.length; i++) {
      buf.set(outChunks[i], writePos);
      writePos += outChunks[i].length;
    }
    outChunks.length = 0;

    const ensureCap = (need) => {
      if (writePos + need <= buf.length) return;
      let nextCap = buf.length * 2;
      while (nextCap < writePos + need) nextCap *= 2;
      const nb = new Uint8Array(nextCap);
      nb.set(buf.subarray(0, writePos), 0);
      buf = nb;
    };

    const llTbl = state.llTable;
    const ofTbl = state.ofTable;
    const mlTbl = state.mlTable;

    for (let i = 0; i < numSeq; i++) {
      const ofCode = ofTbl.sym[ofState];
      const mlCode = mlTbl.sym[mlState];
      const llCode = llTbl.sym[llState];

      // RFC 8878 Section 3.1.1.3.2.1.2: read extra bits in order: OF, ML, LL
      const ofExtra = br.readBits(ofCode);
      const mlExtra = br.readBits(ML_BITS[mlCode]);
      const llExtra = br.readBits(LL_BITS[llCode]);

      const rawOffset = (1 << ofCode) + ofExtra;
      const matchLen = ML_BASE[mlCode] + mlExtra;
      const litLen = LL_BASE[llCode] + llExtra;

      // Update FSE states for all sequences except the last
      if (i + 1 < numSeq) {
        llState = llTbl.baseline[llState] + br.readBits(llTbl.numBits[llState]);
        mlState = mlTbl.baseline[mlState] + br.readBits(mlTbl.numBits[mlState]);
        ofState = ofTbl.baseline[ofState] + br.readBits(ofTbl.numBits[ofState]);
      }

      // Resolve repeat offsets (RFC 8878 Section 3.1.1.5)
      let actualOffset;
      if (ofCode > 1) {
        actualOffset = rawOffset - 3;
        offsets[2] = offsets[1];
        offsets[1] = offsets[0];
        offsets[0] = actualOffset;
      } else {
        let repIdx = rawOffset - 1;
        if (litLen === 0) repIdx++;
        if (repIdx === 0) {
          actualOffset = offsets[0];
        } else if (repIdx === 1) {
          actualOffset = offsets[1];
          offsets[1] = offsets[0];
          offsets[0] = actualOffset;
        } else if (repIdx === 2) {
          actualOffset = offsets[2];
          offsets[2] = offsets[1];
          offsets[1] = offsets[0];
          offsets[0] = actualOffset;
        } else {
          // repIdx === 3: offsets[0] - 1
          actualOffset = offsets[0] - 1;
          if (actualOffset === 0) throw new Error('Zstd: corrupted repeat offset 0');
          offsets[2] = offsets[1];
          offsets[1] = offsets[0];
          offsets[0] = actualOffset;
        }
      }

      ensureCap(litLen + matchLen);
      if (litLen > 0) {
        buf.set(lits.subarray(litPos, litPos + litLen), writePos);
        litPos += litLen;
        writePos += litLen;
      }

      if (matchLen > 0) {
        if (actualOffset <= writePos) {
          let srcOff = writePos - actualOffset;
          for (let m = 0; m < matchLen; m++) {
            buf[writePos++] = buf[srcOff++];
          }
        } else if (dictContent && actualOffset <= writePos + dictContent.length) {
          let dictOff = dictContent.length - (actualOffset - writePos);
          let rem = matchLen;
          while (rem > 0 && dictOff < dictContent.length) {
            buf[writePos++] = dictContent[dictOff++];
            rem--;
          }
          let srcOff = 0;
          while (rem > 0) {
            buf[writePos++] = buf[srcOff++];
            rem--;
          }
        } else {
          throw new Error('Zstd: match offset ' + actualOffset + ' exceeds history ' + writePos);
        }
      }
    }

    // Trailing literals
    const remLits = lits.length - litPos;
    if (remLits > 0) {
      ensureCap(remLits);
      buf.set(lits.subarray(litPos), writePos);
      writePos += remLits;
    }
    outChunks.push(buf.subarray(0, writePos));
  }

  /**
   * Decompress a single Zstandard frame starting at offset `startOffset` (default 0).
   * Returns `{ data: Uint8Array, nextOffset: number }`.
   */
  function decompressFrame(input, parsedDict, startOffset) {
    const src = input instanceof Uint8Array ? input : new Uint8Array(input);
    let pos = startOffset || 0;
    if (pos + 4 > src.length) throw new Error('Zstd: truncated frame');
    const magic = readU32LE(src, pos);
    pos += 4;
    if (magic !== ZSTD_MAGIC) {
      // Handle skippable frames 0x184D2A50..0x184D2A5F
      if (magic >= 0x184d2a50 && magic <= 0x184d2a5f) {
        const skipLen = readU32LE(src, pos);
        return { data: new Uint8Array(0), nextOffset: pos + 4 + skipLen };
      }
      throw new Error('Zstd: invalid magic 0x' + magic.toString(16));
    }

    const fhd = src[pos++];
    const fcsFlag = (fhd >>> 6) & 3;
    const singleSegment = ((fhd >>> 5) & 1) === 1;
    const hasChecksum = ((fhd >>> 2) & 1) === 1;
    const dictIdFlag = fhd & 3;

    if (!singleSegment) pos += 1; // Window_Descriptor

    let frameDictId = 0;
    if (dictIdFlag === 1) { frameDictId = src[pos]; pos += 1; }
    else if (dictIdFlag === 2) { frameDictId = readU16LE(src, pos); pos += 2; }
    else if (dictIdFlag === 3) { frameDictId = readU32LE(src, pos); pos += 4; }

    // Frame_Content_Size
    if (fcsFlag === 0) {
      if (singleSegment) pos += 1;
    } else if (fcsFlag === 1) {
      pos += 2;
    } else if (fcsFlag === 2) {
      pos += 4;
    } else {
      pos += 8;
    }

    const useDict = parsedDict && (frameDictId === 0 || parsedDict.dictId === 0 || parsedDict.dictId === frameDictId)
      ? parsedDict
      : null;

    const state = {
      huff: useDict ? useDict.huff : null,
      ofTable: useDict ? useDict.ofTable : null,
      mlTable: useDict ? useDict.mlTable : null,
      llTable: useDict ? useDict.llTable : null,
      offsets: useDict ? useDict.offsets.slice() : [1, 4, 8]
    };
    const dictContent = useDict ? useDict.content : null;

    const outChunks = [];
    let totalOutBytes = 0;
    let lastBlock = false;
    while (!lastBlock) {
      if (pos + 3 > src.length) throw new Error('Zstd: truncated block header');
      const bh = readU24LE(src, pos);
      pos += 3;
      lastBlock = (bh & 1) === 1;
      const blockType = (bh >>> 1) & 3;
      const blockSize = bh >>> 3;
      if (blockSize > MAX_BLOCK_SIZE) {
        throw new Error('Zstd: block size exceeds 128 KiB RFC limit (' + blockSize + ')');
      }

      if (blockType === 0) {
        // Raw block
        if (pos + blockSize > src.length) throw new Error('Zstd: truncated raw block');
        outChunks.push(src.subarray(pos, pos + blockSize));
        totalOutBytes += blockSize;
        pos += blockSize;
      } else if (blockType === 1) {
        // RLE block
        if (pos >= src.length) throw new Error('Zstd: truncated RLE block');
        const rle = new Uint8Array(blockSize);
        rle.fill(src[pos++]);
        outChunks.push(rle);
        totalOutBytes += blockSize;
      } else if (blockType === 2) {
        // Compressed block
        if (pos + blockSize > src.length) throw new Error('Zstd: truncated compressed block');
        const beforeLen = outChunks.length;
        decodeCompressedBlock(src, pos, pos + blockSize, state, outChunks, dictContent);
        for (let ci = beforeLen; ci < outChunks.length; ci++) totalOutBytes += outChunks[ci].length;
        pos += blockSize;
      } else {
        throw new Error('Zstd: reserved block type 3');
      }
      if (totalOutBytes > MAX_DECOMPRESS_BYTES) {
        throw new Error('Zstd: decompressed output exceeds 32 MiB safety cap');
      }
    }

    if (hasChecksum) pos += 4;

    if (outChunks.length === 1) {
      return { data: outChunks[0], nextOffset: pos };
    }
    let total = 0;
    for (let i = 0; i < outChunks.length; i++) total += outChunks[i].length;
    const merged = new Uint8Array(total);
    let off = 0;
    for (let i = 0; i < outChunks.length; i++) {
      merged.set(outChunks[i], off);
      off += outChunks[i].length;
    }
    return { data: merged, nextOffset: pos };
  }

  function decompress(input, parsedDict) {
    return decompressFrame(input, parsedDict, 0).data;
  }

  const api = { parseDictionary, decompressFrame, decompress };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TsumuguZstd = api;
    if (root.LF) root.LF.zstd = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
