/* Tsumugu YouTube MAIN-world caption bridge.
   Passively observes YouTube's own legitimate /api/timedtext responses (preserving
   exact millisecond timestamps and multi-track support without panel flashing or
   bypassing any access control), and exposes player track listing / switching to
   the isolated content script via window.postMessage. */
(function () {
  'use strict';
  if (window.__tsumuguYtHookLoaded) return;
  window.__tsumuguYtHookLoaded = true;

  const NS = 'tsumugu-yt-v1';
  const MAX_CACHE = 24;
  const cache = new Map(); // cacheKey -> payload
  const utf8Dec = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

  function currentVideoId() {
    try {
      const p = document.getElementById('movie_player');
      if (p && typeof p.getVideoData === 'function') {
        const d = p.getVideoData();
        if (d && d.video_id) return String(d.video_id);
      }
      const u = new URL(location.href);
      const v = u.searchParams.get('v');
      if (v) return v;
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
      if (m) return m[1];
    } catch (e) {}
    return '';
  }

  function parseTimedTextUrl(rawUrl) {
    try {
      const u = new URL(rawUrl, location.origin);
      if (!u.pathname.includes('/api/timedtext')) return null;
      return {
        url: u.href,
        videoId: u.searchParams.get('v') || currentVideoId(),
        lang: u.searchParams.get('lang') || '',
        kind: u.searchParams.get('kind') || '',
        tlang: u.searchParams.get('tlang') || '',
        name: u.searchParams.get('name') || '',
        fmt: u.searchParams.get('fmt') || ''
      };
    } catch (e) {
      return null;
    }
  }

  function cacheKeyOf(meta) {
    return [meta.videoId || '', meta.lang || '', meta.kind || '', meta.tlang || '', meta.name || ''].join('|');
  }

  function emitCapture(meta, body) {
    if (!body || body.length < 16) return;
    /* Keep prefetched main-video timedtext even if an ad is currently showing:
       meta.videoId from URL ?v= uniquely identifies the real video vs ad video. */
    const vid = meta.videoId || currentVideoId();
    const payload = {
      ns: NS,
      type: 'timedtext',
      videoId: vid,
      lang: meta.lang,
      kind: meta.kind,
      tlang: meta.tlang,
      name: meta.name,
      fmt: meta.fmt,
      body: body,
      srv1Body: '',
      srv3Body: '',
      capturedAt: Date.now()
    };
    const key = cacheKeyOf(payload);
    cache.set(key, payload);
    if (cache.size > MAX_CACHE) {
      const firstKey = cache.keys().next().value;
      if (firstKey !== undefined) cache.delete(firstKey);
    }
    try {
      window.postMessage(payload, '*');
    } catch (e) {}

    /* For coarse block-level ASR json3 payloads that lack word-level tOffsetMs,
       passively request fmt=srv1 from the exact same legal signed timedtext URL:
       YouTube's srv1 XML often preserves 2x finer authentic line-level timestamps
       (e.g. 0.44s / 3.24s instead of a single 8.4s block). */
    const trimmed = body.trim();
    const looksCoarseAsrJson3 =
      trimmed.startsWith('{') &&
      (meta.kind === 'asr' || trimmed.includes('"acAsrConf"')) &&
      !/"tOffsetMs"\s*:\s*[1-9]\d*/.test(trimmed) &&
      meta.url &&
      typeof origFetch === 'function';
    if (looksCoarseAsrJson3) {
      const jsonEvCount = (trimmed.match(/"segs"\s*:/g) || []).length;
      for (const fmt of ['srv1', 'srv3']) {
        try {
          const srvUrl = new URL(meta.url, location.origin);
          srvUrl.searchParams.set('fmt', fmt);
          origFetch(srvUrl.href, { credentials: 'same-origin' })
            .then((r) => (r && r.ok ? r.text() : ''))
            .then((xml) => {
              const current = cache.get(key);
              if (!xml || current?.body !== body) return;
              const betterTiming = fmt === 'srv3'
                ? Array.from(xml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)).some((p) =>
                    (p[1].match(/<s\b/g) || []).length > 1 && /<s\b[^>]*\st="[1-9]\d*"/.test(p[1]))
                : (xml.match(/<text\b/g) || []).length > jsonEvCount;
              if (!betterTiming) return;
              const upgraded = { ...current, [fmt + 'Body']: xml, capturedAt: Date.now() };
              cache.set(key, upgraded);
              try { window.postMessage(upgraded, '*'); } catch (e) {}
            })
            .catch(() => {});
        } catch (e) {}
      }
    }
  }

  /* Passive fetch tap */
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      const url = typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : (input && input.url) || '';
      const meta = url.includes('/api/timedtext') ? parseTimedTextUrl(url) : null;
      const promise = origFetch.apply(this, arguments);
      if (meta) {
        promise
          .then((resp) => {
            if (!resp || !resp.ok) return;
            try {
              const clone = resp.clone();
              clone.text().then((txt) => emitCapture(meta, txt)).catch(() => {});
            } catch (e) {}
          })
          .catch(() => {});
      }
      return promise;
    };
  }

  /* Passive XHR tap — supports all responseType values (text, '', json, arraybuffer, blob) */
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      const s = typeof url === 'string' ? url : (url && url.href) || String(url || '');
      this.__tsumuguTtMeta = s.includes('/api/timedtext') ? parseTimedTextUrl(s) : null;
    } catch (e) {
      this.__tsumuguTtMeta = null;
    }
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (this.__tsumuguTtMeta) {
      const meta = this.__tsumuguTtMeta;
      this.addEventListener('load', function () {
        try {
          if (this.status < 200 || this.status >= 300) return;
          const rt = this.responseType || '';
          if (rt === '' || rt === 'text') {
            if (typeof this.responseText === 'string' && this.responseText.length >= 16) {
              emitCapture(meta, this.responseText);
            }
          } else if (rt === 'json' && this.response) {
            emitCapture(meta, JSON.stringify(this.response));
          } else if (rt === 'arraybuffer' && this.response && utf8Dec) {
            const txt = utf8Dec.decode(new Uint8Array(this.response));
            emitCapture(meta, txt);
          } else if (rt === 'blob' && this.response && typeof this.response.text === 'function') {
            this.response.text().then((txt) => emitCapture(meta, txt)).catch(() => {});
          }
        } catch (e) {}
      });
    }
    return origSend.apply(this, arguments);
  };

  function getTrackList() {
    const vid = currentVideoId();
    const p = document.getElementById('movie_player');
    const isAdShowing = !!(p && p.classList && p.classList.contains('ad-showing'));
    let activeVideoId = '';
    try {
      if (p && typeof p.getVideoData === 'function') {
        const d = p.getVideoData();
        if (d && d.video_id) activeVideoId = String(d.video_id);
      }
    } catch (e) {}
    let pr = null;
    try {
      if (p && typeof p.getPlayerResponse === 'function') pr = p.getPlayerResponse();
    } catch (e) {}
    if (!pr || (pr.videoDetails && vid && pr.videoDetails.videoId && pr.videoDetails.videoId !== vid)) {
      if (window.ytInitialPlayerResponse) {
        const ipr = window.ytInitialPlayerResponse;
        if (!vid || !ipr.videoDetails || ipr.videoDetails.videoId === vid) pr = ipr;
      }
    }
    const rawTracks = (pr && pr.captions && pr.captions.playerCaptionsTracklistRenderer && pr.captions.playerCaptionsTracklistRenderer.captionTracks) || [];
    let playerTracks = [];
    let active = null;
    try {
      if (p && typeof p.getOption === 'function') {
        playerTracks = p.getOption('captions', 'tracklist') || [];
        if (!playerTracks.length && !isAdShowing && typeof p.loadModule === 'function') {
          p.loadModule('captions');
          playerTracks = p.getOption('captions', 'tracklist') || [];
        }
        active = p.getOption('captions', 'track') || null;
      }
    } catch (e) {}

    const byKey = new Map();
    const pushTrack = (t) => {
      if (!t || !t.lang) return;
      const key = t.lang.toLowerCase() + '|' + (t.kind || '');
      const prev = byKey.get(key);
      if (!prev) {
        byKey.set(key, t);
      } else {
        if (!prev.vssId && t.vssId) prev.vssId = t.vssId;
        if (!prev.name && t.name) prev.name = t.name;
        if (t.isTranslatable) prev.isTranslatable = true;
      }
    };
    /* When movie_player's live tracklist is ready, treat it as authoritative so we never
       expose shadowed tracks (e.g. a.ja when manual .ja exists) that setOption ignores. */
    if (playerTracks.length) {
      playerTracks.forEach((t) => {
        pushTrack({
          lang: t.languageCode || '',
          kind: t.kind || '',
          name: t.displayName || t.languageName || t.languageCode || '',
          vssId: t.vssId || '',
          isTranslatable: !!t.isTranslatable
        });
      });
    } else {
      rawTracks.forEach((t) => {
        const name = (t.name && (t.name.simpleText || (t.name.runs && t.name.runs.map((r) => r.text).join('')))) || t.languageCode || '';
        pushTrack({
          lang: t.languageCode || '',
          kind: t.kind || '',
          name: name,
          vssId: t.vssId || '',
          isTranslatable: !!t.isTranslatable
        });
      });
    }
    return {
      videoId: vid,
      activeVideoId: activeVideoId,
      isAdShowing: isAdShowing,
      hasPlayer: !!p,
      tracks: Array.from(byKey.values()),
      active: active ? {
        lang: active.languageCode || '',
        kind: active.kind || '',
        name: active.displayName || active.languageName || '',
        vssId: active.vssId || ''
      } : null,
      hasResponse: !!pr
    };
  }

  /* What the player is showing now. "Chinese >> Japanese" keeps the source track's
     languageCode and adds translationLanguage. */
  function getActiveCaption() {
    let track = null;
    try { track = document.getElementById('movie_player').getOption('captions', 'track') || null; } catch (e) {}
    if (!track || !track.languageCode) return null;
    return { lang: track.languageCode, translated: !!(track.translationLanguage && track.translationLanguage.languageCode) };
  }

  function selectTrack(req) {
    const p = document.getElementById('movie_player');
    if (!p) return { ok: false, reason: 'no-player' };
    try {
      if (typeof p.loadModule === 'function') p.loadModule('captions');
    } catch (e) {}
    let list = [];
    try {
      if (typeof p.getOption === 'function') list = p.getOption('captions', 'tracklist') || [];
    } catch (e) {}

    const lang = String(req.lang || 'ja');
    const kind = req.kind != null ? String(req.kind) : null;
    const vssId = req.vssId ? String(req.vssId) : '';
    let pick = null;
    if (vssId) pick = list.find((t) => t.vssId === vssId);
    if (!pick && kind !== null) {
      pick = list.find((t) => (t.languageCode || '').toLowerCase() === lang.toLowerCase() && (t.kind || '') === kind);
    }
    /* Only fall back to any matching language when caller did NOT explicitly request ASR */
    if (!pick && kind !== 'asr') {
      pick =
        list.find((t) => (t.languageCode || '').toLowerCase() === lang.toLowerCase() && t.kind !== 'asr') ||
        list.find((t) => (t.languageCode || '').toLowerCase() === lang.toLowerCase()) ||
        list.find((t) => (t.languageCode || '').toLowerCase().startsWith(lang.toLowerCase()) && t.kind !== 'asr') ||
        list.find((t) => (t.languageCode || '').toLowerCase().startsWith(lang.toLowerCase())) ||
        null;
    }

    const trackArg = pick
      ? Object.assign({}, pick)
      : (kind === 'asr' ? { languageCode: lang, kind: 'asr' } : { languageCode: lang });
    if (req.translationLanguage) {
      trackArg.translationLanguage = { languageCode: req.translationLanguage };
    }

    /* Check if player already has this track active — if so, toggle briefly to force a fresh fetch if not cached */
    let activeNow = null;
    try {
      if (typeof p.getOption === 'function') activeNow = p.getOption('captions', 'track') || null;
    } catch (e) {}
    const sameActive = activeNow &&
      (activeNow.languageCode || '').toLowerCase() === (trackArg.languageCode || '').toLowerCase() &&
      (activeNow.kind || '') === (trackArg.kind || '');

    let toggledOn = false;
    if (req.ensureCC !== false) {
      const btn = document.querySelector('.ytp-subtitles-button');
      if (btn) {
        const on = btn.getAttribute('aria-pressed') === 'true' || btn.getAttribute('aria-checked') === 'true';
        if (!on) {
          try { btn.click(); toggledOn = true; } catch (e) {}
        }
      }
    }

    try {
      if (typeof p.setOption === 'function') {
        if (sameActive && req.forceRefetch && !toggledOn) {
          p.setOption('captions', 'track', {});
          setTimeout(() => {
            try { p.setOption('captions', 'track', trackArg); } catch (e) {}
          }, 90);
        } else {
          p.setOption('captions', 'track', trackArg);
        }
      }
    } catch (e) {}
    /* If captions module wasn't ready yet on retry, toggle CC button cleanly to nudge a fresh fetch */
    if (req.nudgeButton && !toggledOn) {
      const btn = document.querySelector('.ytp-subtitles-button');
      if (btn && (btn.getAttribute('aria-pressed') === 'true' || btn.getAttribute('aria-checked') === 'true')) {
        try {
          btn.click();
          setTimeout(() => {
            try {
              btn.click();
              if (typeof p.setOption === 'function') p.setOption('captions', 'track', trackArg);
            } catch (e) {}
          }, 140);
        } catch (e) {}
      }
    }

    let now = null;
    try {
      if (typeof p.getOption === 'function') now = p.getOption('captions', 'track') || null;
    } catch (e) {}
    return {
      ok: !!(pick || (now && now.languageCode)),
      moduleReady: list.length > 0,
      videoId: currentVideoId(),
      selected: pick
        ? { lang: pick.languageCode || '', kind: pick.kind || '', name: pick.displayName || pick.languageName || '', vssId: pick.vssId || '' }
        : now
          ? { lang: now.languageCode || '', kind: now.kind || '', name: now.displayName || now.languageName || '', vssId: now.vssId || '' }
          : null
    };
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.ns !== NS || e.data.dir !== 'to-main') return;
    const { id, cmd, payload } = e.data;
    let result = null;
    try {
      if (cmd === 'get-tracks') {
        result = getTrackList();
        const vid = result.videoId;
        const cached = [];
        cache.forEach((v) => {
          if (!vid || v.videoId === vid) cached.push(v);
        });
        result.cached = cached;
      } else if (cmd === 'active-caption') {
        result = getActiveCaption();
      } else if (cmd === 'select-track') {
        result = selectTrack(payload || {});
      }
    } catch (err) {
      result = { ok: false, error: String(err && err.message || err) };
    }
    try {
      window.postMessage({ ns: NS, dir: 'from-main', id: id, result: result }, '*');
    } catch (err) {}
  });

  /* Passive SPA navigation notifier for isolated content script:
     catches history.pushState/replaceState, popstate, and document/window YouTube events
     so navigating from homepage/search/sidebar -> /watch ALWAYS activates immediately. */
  let lastNotifiedHref = location.href;
  function notifyNav(reason) {
    const href = location.href;
    if (href === lastNotifiedHref && reason !== 'yt-navigate-finish') return;
    lastNotifiedHref = href;
    try {
      window.postMessage({ ns: NS, type: 'nav', href: href, videoId: currentVideoId(), reason: reason || '' }, '*');
    } catch (e) {}
  }
  try {
    const origPush = history.pushState;
    if (typeof origPush === 'function') {
      history.pushState = function () {
        const ret = origPush.apply(this, arguments);
        notifyNav('pushState');
        return ret;
      };
    }
    const origReplace = history.replaceState;
    if (typeof origReplace === 'function') {
      history.replaceState = function () {
        const ret = origReplace.apply(this, arguments);
        notifyNav('replaceState');
        return ret;
      };
    }
  } catch (e) {}
  window.addEventListener('popstate', () => notifyNav('popstate'));
  document.addEventListener('yt-navigate-finish', () => notifyNav('yt-navigate-finish'));
  document.addEventListener('yt-page-data-updated', () => notifyNav('yt-page-data-updated'));
  window.addEventListener('yt-navigate-finish', () => notifyNav('yt-navigate-finish'));
})();

/* Synced subtitles (lib/timeshift.js) show the video a few seconds late, while the real <video>
   runs ahead. While that is on, YouTube is told what the viewer sees: its progress bar, pause
   state and seeking all refer to the delayed picture, never to the hidden real position. */
(function () {
  'use strict';
  const STATE = 'tsumugu-sync-state';
  const ASK = 'tsumugu-sync-ask';
  const shown = new WeakMap(); // video -> what the viewer sees
  const seeking = new WeakMap(); // video -> until when a seek appears to take

  const time = (el, s) => {
    const t = s.time + (s.run ? ((performance.now() - s.at) / 1000) * s.rate : 0);
    return el.duration > 0 ? Math.min(t, el.duration) : t;
  };

  const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState').get;

  function cover(el) {
    const ask = (cmd, value) => el.dispatchEvent(new CustomEvent(ASK, { detail: JSON.stringify({ cmd: cmd, time: value }) }));
    const define = (name, get, set) => Object.defineProperty(el, name, { configurable: true, get: get, set: set });
    define('currentTime', () => time(el, shown.get(el)), (t) => { if (Number.isFinite(+t)) ask('seek', +t); });
    define('paused', () => shown.get(el).paused);
    define('ended', () => false);
    define('seeking', () => performance.now() < (seeking.get(el) || 0));
    define('readyState', () => Math.max(4 * (native.call(el) > 0), native.call(el)));
    Object.defineProperty(el, 'play', { configurable: true, value: () => { ask('play'); return Promise.resolve(); } });
    Object.defineProperty(el, 'pause', { configurable: true, value: () => { ask('pause'); } });
  }

  window.addEventListener(STATE, (e) => {
    const el = e.target;
    let next;
    try { next = JSON.parse(e.detail); } catch (err) { return; }
    if (!(el instanceof HTMLVideoElement) || !next) return;
    const before = shown.get(el);
    if (!next.on) {
      if (!before) return;
      shown.delete(el);
      ['currentTime', 'paused', 'ended', 'seeking', 'readyState', 'play', 'pause'].forEach((name) => { delete el[name]; });
      return;
    }
    shown.set(el, next);
    if (!before) cover(el);
    /* Like the browser's own, these arrive after the call that caused them has returned. */
    const tell = (types, wait) => setTimeout(() => {
      if (shown.has(el)) types.forEach((type) => el.dispatchEvent(new Event(type)));
    }, wait || 0);
    if (next.moved) {
      seeking.set(el, performance.now() + 30);
      tell(['seeking']);
      tell(['seeked', 'canplay', 'timeupdate'].concat(next.paused ? [] : ['playing']), 40);
    }
    if (before && before.paused !== next.paused) tell(next.paused ? ['pause'] : ['play', 'playing']);
    tell(['timeupdate']);
  }, true);
})();
