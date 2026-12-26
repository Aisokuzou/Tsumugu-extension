/* Optional download: recorded Japanese words published by Tofugu / WaniKani under CC BY-SA 4.0.
   The archive is read as it arrives and each recording goes straight into IndexedDB, so the
   whole file is never held in memory. */
(function (root) {
  'use strict';
  const LF = (root.LF = root.LF || {});
  const DB = 'tsumugu-voice-pack';
  const COUNT = 6355;
  const SHA = '9725e0e7d628ab616e8b14e126d3daa33eba8d36';
  const URL_ZIP = 'https://codeload.github.com/tofugu/japanese-vocabulary-pronunciation-audio/zip/' + SHA;
  const hira = (s) => String(s || '').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const wait = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });

  function open() {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('clips', { keyPath: 'key' }).createIndex('term', 'term');
      req.result.createObjectStore('meta');
    };
    return wait(req);
  }
  async function use(mode, fn) {
    const db = await open();
    try {
      const tx = db.transaction(['clips', 'meta'], mode);
      const done = new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
      const out = await fn(tx.objectStore('clips'), tx.objectStore('meta'));
      await done;
      return out;
    } finally {
      db.close();
    }
  }

  /* Hands out exact byte counts from a stream of arbitrary chunks. */
  function byteReader(stream) {
    const src = stream.getReader();
    let chunks = [];
    let have = 0;
    return {
      async take(n) {
        while (have < n) {
          const { done, value } = await src.read();
          if (done) throw new Error(LF.t('下载中断，请重试'));
          chunks.push(value);
          have += value.length;
        }
        const out = new Uint8Array(n);
        let at = 0;
        while (at < n) {
          const c = chunks[0];
          const part = c.subarray(0, n - at);
          out.set(part, at);
          at += part.length;
          if (part.length === c.length) chunks.shift();
          else chunks[0] = c.subarray(part.length);
        }
        have -= n;
        return out;
      },
      cancel: () => src.cancel().catch(() => {})
    };
  }

  const VP = (LF.voicePack = {
    COUNT,
    async installed() {
      try {
        return !!(await use('readonly', (clips, meta) => wait(meta.get('done'))));
      } catch (e) {
        return false;
      }
    },
    async install(onProgress, signal) {
      const resp = await fetch(VP.url, { signal, credentials: 'omit' });
      if (!resp.ok) throw new Error(LF.t('下载失败（{0}）', resp.status));
      await use('readwrite', (clips, meta) => { clips.clear(); meta.clear(); });
      const bytes = byteReader(resp.body);
      let batch = [];
      let count = 0;
      const flush = async () => {
        const items = batch;
        batch = [];
        await use('readwrite', (clips) => { items.forEach((x) => clips.put(x)); });
        onProgress({ done: count, total: COUNT, label: LF.t('已保存 {0} / {1} 个录音', count, COUNT) });
      };
      for (;;) {
        const head = await bytes.take(30);
        const v = new DataView(head.buffer);
        if (v.getUint32(0, true) !== 0x04034b50) break; /* past the last file */
        const packed = v.getUint8(8) === 8;
        const size = v.getUint32(18, true);
        const name = new TextDecoder().decode(await bytes.take(v.getUint16(26, true)));
        await bytes.take(v.getUint16(28, true));
        const body = await bytes.take(size);
        if (name.includes('/lib/ogg/')) break; /* the same words again in another format */
        const m = /\/lib\/mp3\/(.+)【(.+)】\.mp3$/.exec(name.normalize('NFC'));
        if (!m) continue;
        const data = packed
          ? await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
          : body.buffer;
        const term = m[1].replace(/〜/g, '');
        batch.push({ key: term + '|' + hira(m[2]), term, reading: m[2], data });
        count++;
        if (batch.length >= 100) await flush();
      }
      bytes.cancel();
      if (batch.length) await flush();
      if (count < VP.enough) throw new Error(LF.t('下载不完整，请重试'));
      await use('readwrite', (clips, meta) => { meta.put(count, 'done'); });
      return count;
    },
    remove: () => wait(indexedDB.deleteDatabase(DB)),
    async find(term, reading) {
      if (!(await VP.installed())) return null;
      const want = hira(reading);
      return use('readonly', async (clips) => {
        if (want) return (await wait(clips.get(term + '|' + want))) || null;
        const all = await wait(clips.index('term').getAll(term));
        return all.length === 1 ? all[0] : null; /* several readings: better silent than wrong */
      });
    }
  });
  VP.url = URL_ZIP;
  VP.enough = COUNT - 50;
})(typeof window !== 'undefined' ? window : globalThis);
