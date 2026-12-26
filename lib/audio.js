/* Tsumugu Human Pronunciation Audio System (v1.6)
   Prioritizes verified human Japanese recordings over browser TTS:
   - Tofugu / WaniKani recordings, once downloaded (lib/voice-pack.js)
   - Jisho.org (exact term:reading audio element matching)
   - Wiktionary / Wikimedia Commons / Lingua Libre (CC BY-SA human recordings)
   - Yomitan-compatible local audio server (e.g. 127.0.0.1:5050) & custom sources
   - Browser TTS is NEVER silently substituted; opt-in only and explicitly labeled. */
(function (root) {
  'use strict';
  const LF = (root.LF = root.LF || {});
  const AU = (LF.audio = LF.audio || {});

  /* A copy of the video's audio. Stopping one capture of a video silences every other capture
     of it, so recording and recognition share one and it ends when the last user releases it.
     Returns null if the video has no live audio; throws if the browser refuses (protected).
     fresh: the shared capture has gone silent, start a new one. */
  const captures = new WeakMap();
  LF.captureVideoAudio = function (video, fresh) {
    let cap = captures.get(video);
    if (fresh && cap) cap.stop();
    const live = () => cap.stream.getAudioTracks().find((t) => t.readyState === 'live');
    if (!cap || cap.stopped || !live()) {
      /* Its tracks ended with the video; close it before the new capture, not after. */
      if (cap && !cap.stopped) cap.stop();
      cap = { stream: video.captureStream(), users: 0 };
      captures.set(video, cap);
    }
    const stop = () => {
      /* Once only: after a reload the old stream picks up the new tracks too. */
      if (cap.stopped) return;
      cap.stopped = true;
      cap.unwatch();
      cap.stream.getTracks().forEach((t) => t.stop());
      if (captures.get(video) === cap) captures.delete(video);
    };
    if (!cap.users) {
      cap.stop = stop;
      /* A reload (YouTube changing quality, say) leaves these tracks live but silent for good.
         End them now: ending them later would silence the capture that replaces them. */
      video.addEventListener('emptied', stop, { once: true });
      cap.unwatch = () => video.removeEventListener('emptied', stop);
    }
    const source = live();
    if (!source) {
      stop();
      return null;
    }
    const track = source.clone();
    let released = false;
    cap.users++;
    return {
      track: track,
      release() {
        if (released) return;
        released = true;
        track.stop();
        if (--cap.users === 0) stop();
      }
    };
  };

  const DEFAULT_SQLITE_SUB_SOURCES = ['nhk16', 'shinmeikai8', 'daijisen', 'jpod', 'forvo', 'taas', 'ozk5', 'forvo_ext', 'forvo_ext2'];

  const DEFAULT_SOURCES = [
    {
      id: 'local-sqlite',
      get name() { return LF.t('本地真人发音库'); },
      enabled: false,
      kind: 'local-sqlite',
      subSources: DEFAULT_SQLITE_SUB_SOURCES.slice(),
      disabledSubSources: [],
      get license() { return LF.t('使用你电脑上已有的日语发音库，优先播放'); }
    },
    { id: 'tofugu', get name() { return LF.t('Tofugu 真人发音'); }, enabled: true, kind: 'pack', get license() { return LF.t('下载后离线使用 · Tofugu / WaniKani · CC BY-SA 4.0'); } },
    { id: 'jisho', get name() { return LF.t('Jisho.org 真人发音'); }, enabled: false, kind: 'online', get license() { return LF.t('在线真人录音，仅供自己学习使用'); } },
    { id: 'wiktionary', name: 'Wiktionary / Lingua Libre', enabled: true, kind: 'online', get license() { return LF.t('开源真人录音（CC BY-SA）'); } },
    { id: 'local-server', get name() { return LF.t('本地音频服务（Yomitan 兼容）'); }, enabled: false, kind: 'local', url: 'http://127.0.0.1:5050/?term={term}&reading={reading}', get license() { return LF.t('用户本机音频库'); } },
    { id: 'custom', get name() { return LF.t('自定义音频来源'); }, enabled: false, kind: 'custom', url: '', format: 'json', get license() { return LF.t('用户自定义来源'); } }
  ];

  AU.DEFAULT_SOURCES = DEFAULT_SOURCES;
  AU.DEFAULT_SQLITE_SUB_SOURCES = DEFAULT_SQLITE_SUB_SOURCES;

  let currentAudio = null;
  const resolveCache = new Map();
  const dataCache = new Map();
  AU.lastDiagnostics = null;

  AU.describeFailure = function (diag, hadCandidates) {
    if (hadCandidates) return LF.t('真人音频解码或播放失败');
    const d = diag || AU.lastDiagnostics || {};
    const ls = d.localStatus || null;
    if (ls && ls.needsPermission) return LF.t('本地真人发音库需要恢复读取授权（设置 → 词典与查词 → 发音资源）');
    if (ls && ls.missing) return LF.t('本地真人发音库文件已移动或缺失，请重新选择');
    if (ls && ls.error) return ls.error;
    const isLocalLinked = !!(ls && (ls.ok || (ls.linked && !ls.unlinked && !ls.missing)));
    const errs = Array.isArray(d.onlineErrors) ? d.onlineErrors : [];
    const permBlocked = errs.length > 0 && errs.some((e) => e && e.code === 'host-permission');
    if (permBlocked) {
      return isLocalLinked ? LF.t('在线音源受浏览器站点权限限制，本地发音库也未收录该词') : LF.t('在线音源受浏览器站点权限限制');
    }
    if (errs.length > 0) return LF.t('在线音源暂不可用，未找到对应录音');
    return d.canDownload && !isLocalLinked
      ? LF.t('没有找到录音。可以在「设置 → 词典与查词」下载真人发音')
      : LF.t('未找到对应录音');
  };

  function kataToHira(s) {
    return String(s == null ? '' : s).replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  AU.config = function () {
    const cfg = (LF.data && LF.data.settings && LF.data.settings.audio) || {};
    const saved = Array.isArray(cfg.sources) && cfg.sources.length ? cfg.sources : [];
    const byId = new Map(DEFAULT_SOURCES.map((s) => [s.id, Object.assign({}, s)]));
    const merged = [];
    const seen = new Set();
    saved.forEach((s) => {
      if (!s || !s.id || !byId.has(s.id) || seen.has(s.id)) return;
      seen.add(s.id);
      const known = byId.get(s.id);
      merged.push(Object.assign({}, known, s, { name: known.name, license: known.license }));
    });
    DEFAULT_SOURCES.forEach((s) => {
      if (!seen.has(s.id)) {
        // Place local-sqlite at highest priority when newly introduced
        if (s.id === 'local-sqlite') merged.unshift(Object.assign({}, s));
        else if (s.id === 'tofugu') merged.splice(merged[0]?.id === 'local-sqlite' ? 1 : 0, 0, Object.assign({}, s));
        else merged.push(Object.assign({}, s));
      }
    });
    return {
      autoPlayOnLookup: !!cfg.autoPlayOnLookup,
      allowTtsFallback: !!cfg.allowTtsFallback,
      volume: typeof cfg.volume === 'number' && isFinite(cfg.volume) ? Math.max(0.1, Math.min(1, cfg.volume)) : 1,
      sources: merged
    };
  };

  AU.clearCache = function () {
    resolveCache.clear();
    dataCache.clear();
  };

  function releaseAudio(el) {
    if (currentAudio !== el) return;
    currentAudio = null;
    el.pause();
    el.removeAttribute('src');
    el.load();
  }

  AU.stop = function () {
    if (currentAudio) releaseAudio(currentAudio);
    try {
      if (root.speechSynthesis) root.speechSynthesis.cancel();
    } catch (e) {}
  };

  /* Resolve ordered human pronunciation candidates for (term, reading).
     Always goes via background.js to avoid CORS / mixed-content blocks on web pages. */
  AU.resolve = async function (opts) {
    const o = opts || {};
    const term = String(o.term || o.base || o.surface || '').trim();
    const reading = kataToHira(String(o.reading || '').trim());
    if (!term && !reading) return [];
    const cfg = AU.config();
    const activeSources = cfg.sources.filter((s) => s.enabled !== false);
    if (!activeSources.length) {
      AU.lastDiagnostics = null;
      return [];
    }
    const cacheable = !activeSources.some((s) => s.id === 'local-sqlite');

    const cacheKey = term + '|' + reading + '|' + activeSources.map((s) =>
      s.id + ':' + (s.url || '') + ':' + (Array.isArray(s.subSources) ? s.subSources.join('.') : '') + ':' + (Array.isArray(s.disabledSubSources) ? s.disabledSubSources.join('.') : '')
    ).join(',');
    if (cacheable && !o.noCache && resolveCache.has(cacheKey)) {
      const hit = resolveCache.get(cacheKey);
      if (Date.now() - hit.at < 30 * 60 * 1000) {
        AU.lastDiagnostics = hit.diagnostics || null;
        return hit.list.slice();
      }
    }

    let list = [];
    let diagnostics = null;
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id && LF.bg) {
      try {
        const res = await LF.bg('lf-audio-resolve', {
          term: term,
          reading: reading,
          sources: activeSources
        });
        if (res && res.diagnostics) diagnostics = res.diagnostics;
        if (res && res.ok && Array.isArray(res.candidates)) {
          list = res.candidates;
        }
      } catch (e) {
        list = [];
      }
    }
    AU.lastDiagnostics = diagnostics;
    if (cacheable) {
      if (resolveCache.size > 300) resolveCache.clear();
      resolveCache.set(cacheKey, { at: Date.now(), list: list, diagnostics: diagnostics });
    }
    return list.slice();
  };

  /* Fetch verified audio Data URL for a candidate (cached in memory) */
  AU.fetchCandidate = async function (candidate) {
    if (!candidate) return null;
    const local = candidate.sourceId === 'local-sqlite';
    if (!local && candidate.dataUrl && LF.isSafeCardAudioData && LF.isSafeCardAudioData(candidate.dataUrl)) {
      return candidate;
    }
    const url = String(candidate.url || '').trim();
    if (!url) return null;
    if (!local && dataCache.has(url)) return Object.assign({}, candidate, dataCache.get(url));
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id && LF.bg) {
      const res = await LF.bg('lf-audio-fetch', { url: url, sourceId: candidate.sourceId || '' });
      if (res && res.ok && res.dataUrl) {
        const packed = { dataUrl: res.dataUrl, mime: res.mime || 'audio/mpeg', ext: res.ext || 'mp3', bytes: res.bytes || 0 };
        if (!local) {
          if (dataCache.size > 80) dataCache.clear();
          dataCache.set(url, packed);
        }
        return Object.assign({}, candidate, packed);
      }
      if (local) throw new Error(res?.error || LF.t('无法从扩展后台读取本地录音'));
    }
    return null;
  };

  function playDataUrl(dataUrl, volume) {
    return new Promise((resolve, reject) => {
      AU.stop();
      const el = new Audio(dataUrl);
      el.volume = typeof volume === 'number' ? volume : 1;
      currentAudio = el;
      let settled = false;
      const done = (ok, err) => {
        if (settled) return;
        settled = true;
        if (ok) resolve(true);
        else reject(err || new Error(LF.t('音频播放失败')));
      };
      el.addEventListener('playing', () => done(true), { once: true });
      el.addEventListener('ended', () => releaseAudio(el), { once: true });
      el.addEventListener('error', () => {
        done(false, new Error(LF.t('无法解码录音')));
        releaseAudio(el);
      }, { once: true });
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => done(true)).catch((err) => {
          done(false, new Error(LF.t('浏览器无法播放录音')));
          releaseAudio(el);
        });
      }
    });
  }

  /* Play human pronunciation for a word.
     - Tries verified human sources in priority order (or specific candidate index).
     - Never silently substitutes browser TTS when human audio is unavailable.
     - Only uses browser TTS if user explicitly enabled `audio.allowTtsFallback` (or `allowTts: true`),
       and explicitly returns `isHuman: false, sourceName: '浏览器合成语音（备用）'`. */
  AU.play = async function (opts) {
    const o = opts || {};
    const cfg = AU.config();
    const candidates = Array.isArray(o.candidates) ? o.candidates : await AU.resolve(o);
    const startIdx = typeof o.index === 'number' && o.index >= 0 && o.index < candidates.length ? o.index : 0;

    // Try selected candidate first, then fallback to remaining human candidates if user didn't lock a specific index
    const order = typeof o.index === 'number'
      ? [startIdx]
      : candidates.map((_, idx) => idx);
    let failure = '';

    for (let k = 0; k < order.length; k++) {
      const idx = order[k];
      const cand = candidates[idx];
      if (!cand) continue;
      try {
        const fetched = await AU.fetchCandidate(cand);
        if (!fetched || !fetched.dataUrl) continue;
        if (o.isCurrent && !o.isCurrent()) return { ok: false };
        await playDataUrl(fetched.dataUrl, cfg.volume);
        return {
          ok: true,
          isHuman: true,
          sourceId: fetched.sourceId,
          sourceName: fetched.sourceName || fetched.label || LF.t('真人发音'),
          label: fetched.label || fetched.sourceName || LF.t('真人发音'),
          selectedIndex: idx,
          candidates: candidates,
          candidate: fetched
        };
      } catch (e) {
        failure ||= e.message;
      }
    }

    // Explicit opt-in browser TTS fallback ONLY (never silent!)
    const localStatus = AU.lastDiagnostics?.localStatus;
    const canTts = o.forceTts || (!candidates.length && !localStatus?.error &&
      o.allowTts !== false && cfg.allowTtsFallback);
    if (canTts && LF.speakTts) {
      const text = String(o.reading || o.term || o.surface || '').trim();
      if (text && LF.speakTts(text, o.lang || 'ja')) {
        return {
          ok: true,
          isHuman: false,
          sourceId: 'tts',
          sourceName: LF.t('合成语音（非真人备用）'),
          label: LF.t('浏览器合成语音（备用）'),
          selectedIndex: -1,
          candidates: candidates
        };
      }
    }

    return {
      ok: false,
      isHuman: false,
      sourceId: '',
      sourceName: '',
      candidates: candidates,
      diagnostics: AU.lastDiagnostics,
      reason: failure || AU.describeFailure(AU.lastDiagnostics, candidates.length > 0)
    };
  };

  /* Capture verified HUMAN word pronunciation for Anki {wordAudio} field.
     Strictly never returns synthetic browser TTS. */
  AU.captureForCard = async function (opts) {
    const o = opts || {};
    const candidates = Array.isArray(o.candidates) ? o.candidates : await AU.resolve(o);
    if (!candidates.length) return null;
    const idx = typeof o.index === 'number' && o.index >= 0 && o.index < candidates.length ? o.index : 0;
    const order = [idx].concat(candidates.map((_, i) => i).filter((i) => i !== idx));
    for (let k = 0; k < order.length; k++) {
      const cand = candidates[order[k]];
      try {
        const fetched = await AU.fetchCandidate(cand);
        if (fetched && fetched.dataUrl) {
          return {
            dataUrl: fetched.dataUrl,
            ext: fetched.ext || 'mp3',
            mime: fetched.mime || 'audio/mpeg',
            sourceName: fetched.sourceName || fetched.label || LF.t('真人发音'),
            isHuman: true
          };
        }
      } catch (e) {}
    }
    return null;
  };
})(typeof window !== 'undefined' ? window : globalThis);
