/* Tsumugu in-page overlay: a subtitle strip + lookup + toolbar on any
   page that plays a <video>. Everything lives inside an isolated open shadow root.
   Supports zero-flash millisecond YouTube timedtext capture (via MAIN-world yt-hook.js),
   bilingual secondary track merging, HTML5 <track> captions, hardened transcript &
   live CC fallbacks, SPA navigation race guards, and playback modes. */
(function () {
  'use strict';
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) return;
  if (window.__lfOverlayLoaded) return;
  window.__lfOverlayLoaded = true;

  const LF = window.LF;
  if (!LF) return;

  const YT_NS = 'tsumugu-yt-v1';
  const CACHE_SCHEMA = 6;
  let cachedOverlayCss = null;
  let overlayCssPromise = null;
  let contextDead = false;

  function isContextValid() {
    if (contextDead) return false;
    try {
      return typeof chrome !== 'undefined' && !!chrome.runtime && !!chrome.runtime.id;
    } catch (e) {
      contextDead = true;
      return false;
    }
  }

  function fetchOverlayCssOnce() {
    if (!isContextValid()) return Promise.resolve(null);
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      };
      const timer = setTimeout(() => done(null), 2500);
      try {
        chrome.runtime.sendMessage({ type: 'lf-get-overlay-css' }, (res) => {
          if (!isContextValid()) {
            contextDead = true;
            done(null);
            return;
          }
          if (chrome.runtime.lastError) {
            done(null);
            return;
          }
          if (res && res.ok && typeof res.css === 'string' && res.css.length > 0) {
            cachedOverlayCss = res.css;
            if (res.marks && LF.ui) LF.ui._brandMarks = res.marks;
            done(cachedOverlayCss);
          } else {
            done(null);
          }
        });
      } catch (e) {
        contextDead = true;
        done(null);
      }
    });
  }

  function fetchOverlayCss() {
    if (cachedOverlayCss) return Promise.resolve(cachedOverlayCss);
    if (!isContextValid()) return Promise.resolve(null);
    if (overlayCssPromise) return overlayCssPromise;
    overlayCssPromise = (async () => {
      const delays = [0, 180, 450];
      for (let i = 0; i < delays.length; i++) {
        if (delays[i] > 0) await new Promise((r) => setTimeout(r, delays[i]));
        if (!isContextValid()) break;
        const css = await fetchOverlayCssOnce();
        if (css) return css;
      }
      return null;
    })().finally(() => {
      overlayCssPromise = null;
    });
    return overlayCssPromise;
  }

  function applyShadowCss(shadow, cssText) {
    if (!shadow || !cssText) return false;
    try {
      if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in shadow) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(cssText);
        shadow.adoptedStyleSheets = [sheet];
        return true;
      }
    } catch (e) {}
    try {
      const style = document.createElement('style');
      style.textContent = cssText;
      shadow.insertBefore(style, shadow.firstChild);
      return true;
    } catch (e) {
      return false;
    }
  }

  const S = {
    host: null,
    shadow: null,
    wrap: null,
    frame: null,
    layer: null,
    video: null,
    cues: [],
    raw: [],
    primaryRaw: [],
    secondaryRaw: [],
    lang: 'ja',
    cueIndex: -1,
    playing: false,
    showSubs: true,
    collapsed: false,
    panelOpen: false,
    pointerAt: 0,
    userActAt: -1e9,
    toolbarIdle: false,
    source: '',
    sourceLabel: '',
    subOffset: 0,
    firedBefore: new Set(),
    firedAfter: new Set(),
    autoPaused: false,
    stoppedAt: -1, // the sentence playback last stopped on by itself
    stopRule: '',
    subtitleLookup: null,
    resumeTimer: null,
    live: { on: false, current: null, lastText: '', lastLines: [], emptySince: 0, lastPoll: 0 },
    yt: {
      active: false,
      timer: null,
      videoId: '',
      tracks: [],
      primaryKey: '',
      secondaryKey: '',
      captured: new Map(), // key -> { videoId, lang, kind, tlang, fmt, body }
      waiters: [] // { videoId, lang, kind, resolve }
    },
    sync: null,
    speech: { on: false, starting: false, session: null, base: [], ended: [], covered: [], edits: [], key: '', timer: null, fails: 0, seq: 0 },
    htmlTracks: [],
    htmlTrackIdx: -1,
    transcriptLoading: false,
    loopLine: false,
    nativeHidden: false,
    noTargetSubs: false,
    lastPlace: 0,
    lastFrame: null,
    mounted: false,
    mounting: false,
    raf: 0,
    lastSave: 0,
    hintShown: false,
    siteKey: '',
    navGen: 0,
    compStats: null
  };

  const toast = (msg, action, detail) => {
    if (!S.shadow) return;
    const el = S.shadow.getElementById('toast');
    if (!el) return;
    const hide = () => el.classList.remove('is-on');
    el.textContent = msg;
    el.classList.toggle('has-detail', !!detail);
    if (detail) {
      const p = document.createElement('p');
      p.textContent = detail;
      el.appendChild(p);
    }
    [].concat(action || []).forEach((a) => {
      const btn = document.createElement('button');
      btn.textContent = a.label;
      btn.addEventListener('click', () => { hide(); a.run(); });
      el.appendChild(btn);
    });
    el.classList.add('is-on');
    clearTimeout(el._t);
    el._t = setTimeout(hide, detail ? 20000 : action ? 7000 : 2800);
  };

  /* With synced subtitles on, the viewer is a few seconds behind the real video: everything
     that follows or moves what is on screen goes through these. Recognition uses S.video. */
  const viewTime = () => (S.sync ? S.sync.time : S.video.currentTime);
  const viewPaused = () => (S.sync ? S.sync.paused : S.video.paused);
  const viewPlay = () => (S.sync ? S.sync.play() : S.video.play());
  const viewPause = () => (S.sync ? S.sync.pause() : S.video.pause());
  /* internal: a loop or replay of the current line, which keeps the line's state. */
  function viewSeek(t, internal) {
    const to = Math.max(0, t);
    if (S.sync && S.sync.seek(to)) {
      if (!internal) onViewMoved();
      return;
    }
    if (S.sync) return;
    if (internal) S.internalSeek = true;
    S.video.currentTime = to;
  }

  function isYouTube() {
    return /(^|\.)youtube\.com$/.test(location.hostname) || /(^|\.)youtu\.be$/.test(location.hostname);
  }

  function isYouTubeWatchPage() {
    if (!isYouTube()) return false;
    try {
      const u = new URL(location.href);
      if (/(^|\.)youtu\.be$/.test(u.hostname)) return u.pathname.length > 1;
      if (u.pathname === '/watch') return !!u.searchParams.get('v');
      return /^\/(?:shorts|live|embed)\/[^/?#]+/.test(u.pathname);
    } catch (e) {
      return false;
    }
  }

  function isYouTubeAdShowing() {
    if (!isYouTube()) return false;
    const mp = document.getElementById('movie_player');
    if (mp && mp.classList && mp.classList.contains('ad-showing')) return true;
    return false;
  }

  function isYouTubePreviewOrAuxVideo(v) {
    if (!v || !isYouTube()) return false;
    if (v.closest('#inline-preview-player, ytd-video-preview, ytd-miniplayer, #miniplayer, .ytdVideoPreviewPlayerContainer, .ytp-inline-preview-ui, ytd-channel-video-player-renderer, #c4-player')) {
      return true;
    }
    const inMainPlayer = v.closest('#movie_player, #shorts-player, ytd-player#ytd-player .html5-video-player, ytd-watch-flexy .html5-video-player, #player-container .html5-video-player, .html5-video-player.ytp-embed');
    if (!inMainPlayer || inMainPlayer.id === 'inline-preview-player') return true;
    return false;
  }

  function currentYouTubeVideoId() {
    if (!isYouTube()) return '';
    try {
      const u = new URL(location.href);
      const v = u.searchParams.get('v');
      if (v) return v;
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
      if (m) return m[1];
    } catch (e) {}
    return '';
  }

  function siteKey() {
    try {
      const u = new URL(location.href);
      const v = u.searchParams.get('v');
      return u.origin + u.pathname + (v ? '?v=' + v : '');
    } catch (e) {
      return location.origin + location.pathname;
    }
  }

  function setNativeHidden(hide) {
    if (!isYouTube() || S.nativeHidden === hide) return;
    S.nativeHidden = hide;
    document.documentElement.classList.toggle('lf-yt-hide-captions', hide);
  }

  /* ------------------------------------------------- MAIN-world YouTube bridge */
  let ytCmdSeq = 0;
  const ytCmdPending = new Map();

  function trackKey(t) {
    if (!t) return '';
    return [t.lang || '', t.kind || '', t.vssId || ''].join('|');
  }

  function captureKey(c) {
    return [c.videoId || '', c.lang || '', c.kind || '', c.tlang || ''].join('|');
  }

  function sendYtCmd(cmd, payload, timeoutMs) {
    if (!isYouTube()) return Promise.resolve(null);
    return new Promise((resolve) => {
      const id = ++ytCmdSeq;
      const timer = setTimeout(() => {
        ytCmdPending.delete(id);
        resolve(null);
      }, timeoutMs || 2500);
      ytCmdPending.set(id, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      try {
        window.postMessage({ ns: YT_NS, dir: 'to-main', id: id, cmd: cmd, payload: payload || {} }, '*');
      } catch (e) {
        clearTimeout(timer);
        ytCmdPending.delete(id);
        resolve(null);
      }
    });
  }

  function parseCapturedPayload(cap, langOverride) {
    if (!cap || !cap.body) return [];
    const body = String(cap.body).trim();
    const lang = langOverride || (cap.lang || S.lang).split('-')[0];
    const opts = { lang: lang, kind: cap.kind || '' };
    if (cap.srv3Body) {
      const timed = LF.parseYouTubeXml(cap.srv3Body, opts);
      if (timed.some((cue) => cue.wordTimes?.length)) return timed;
    }
    /* Prefer srv1Body when yt-hook passively verified it has finer authentic line-level
       timestamps than a coarse block-level json3 ASR payload (e.g. VRejS5b3T4E). */
    if (cap.srv1Body && String(cap.srv1Body).includes('<text ')) {
      const srvCues = LF.parseYouTubeXml(cap.srv1Body, opts);
      if (srvCues.length) return srvCues;
    }
    if (body.startsWith('{')) {
      return LF.parseYouTubeJson3(body, opts);
    }
    if (body.startsWith('<')) {
      return LF.parseYouTubeXml(body, opts);
    }
    if (body.startsWith('WEBVTT') || body.includes('-->')) {
      return LF.parseSubs(body);
    }
    return [];
  }

  function isCoarseAsrPayload(cap) {
    if (!cap || cap.kind !== 'asr') return false;
    return !/"tOffsetMs"\s*:\s*[1-9]\d*/.test(String(cap.body || ''));
  }

  function captureTimingRank(cap) {
    if (cap?.srv3Body || !isCoarseAsrPayload(cap)) return 3;
    return cap.srv1Body ? 2 : 1;
  }

  function storeCapture(cap) {
    if (!cap || !cap.body || !cap.videoId) return;
    /* tlang marks YouTube machine translation: its text is not what is being said. */
    if (cap.tlang) return;
    const key = captureKey(cap);
    const previous = S.yt.captured.get(key);
    if (previous && captureTimingRank(previous) > captureTimingRank(cap)) return;
    S.yt.captured.set(key, cap);
    /* Notify any pending waiters for this videoId/lang */
    for (let i = S.yt.waiters.length - 1; i >= 0; i--) {
      const w = S.yt.waiters[i];
      if (w.videoId && cap.videoId !== w.videoId) continue;
      const capLang = (cap.lang || '').toLowerCase();
      const wantLang = (w.lang || '').toLowerCase();
      const langOk = !wantLang || capLang === wantLang || capLang.startsWith(wantLang + '-') || wantLang.startsWith(capLang + '-');
      const kindOk = w.kind == null || w.kind === '' ? true : (cap.kind || '') === w.kind;
      if (langOk && kindOk) {
        S.yt.waiters.splice(i, 1);
        w.resolve(cap);
      }
    }
    /* Absorb incoming timedtext passively whenever no timedtext loaded yet
       (and upgrade over lower-precision fallback transcript / live CC sources,
       while never overwriting user-imported file or pasted subtitles). */
    const curVid = currentYouTubeVideoId();
    const canImproveTiming = S.source === 'youtube-timedtext' && cap.kind === 'asr' &&
      captureTimingRank(cap) > (S.yt.primaryTimingRank || 0);
    const canUpgrade = !S.primaryRaw.length || canImproveTiming || S.source === 'youtube-transcript' || S.source === 'live' || S.source === 'youtube-live';
    if (curVid && cap.videoId === curVid && canUpgrade && S.source !== 'file' && S.source !== 'paste') {
      const capLang = (cap.lang || '').toLowerCase();
      if (capLang === S.lang || capLang.startsWith(S.lang + '-')) {
        const cues = parseCapturedPayload(cap, S.lang);
        if (cues.length) {
          applyYouTubePrimary(cues, cap, S.navGen);
        }
      }
    }
  }

  function findCaptured(videoId, lang, kind) {
    const want = String(lang || '').toLowerCase();
    let fallback = null;
    for (const cap of S.yt.captured.values()) {
      if (videoId && cap.videoId !== videoId) continue;
      const cl = (cap.lang || '').toLowerCase();
      const langMatch = cl === want || cl.startsWith(want + '-') || want.startsWith(cl + '-');
      if (!langMatch) continue;
      if (kind != null && (cap.kind || '') === kind) return cap;
      if (kind == null && cap.kind !== 'asr') return cap;
      if (!fallback) fallback = cap;
    }
    return fallback;
  }

  function waitForCapture(videoId, lang, kind, timeoutMs) {
    const existing = findCaptured(videoId, lang, kind);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve) => {
      const waiter = { videoId: videoId, lang: lang, kind: kind, resolve: null };
      const timer = setTimeout(() => {
        const idx = S.yt.waiters.indexOf(waiter);
        if (idx >= 0) S.yt.waiters.splice(idx, 1);
        resolve(findCaptured(videoId, lang, null));
      }, timeoutMs || 3800);
      waiter.resolve = (cap) => {
        clearTimeout(timer);
        resolve(cap);
      };
      S.yt.waiters.push(waiter);
    });
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.ns !== YT_NS) return;
    if (e.data.dir === 'from-main' && e.data.id && ytCmdPending.has(e.data.id)) {
      const fn = ytCmdPending.get(e.data.id);
      ytCmdPending.delete(e.data.id);
      fn(e.data.result);
    } else if (e.data.type === 'timedtext') {
      storeCapture(e.data);
    } else if (e.data.type === 'nav') {
      onYouTubeNavigate();
    }
  });

  function isTargetLang(lang) {
    const l = String(lang || '').toLowerCase();
    return l === S.lang || l.startsWith(S.lang + '-');
  }

  /* Leaves the site's own captions visible and offers no other language as study text. */
  function showNoTargetSubs(manual) {
    const notified = S.noTargetSubs;
    S.noTargetSubs = true;
    if (S.speech.on || S.speech.starting) return;
    if (S.live.on) stopLive();
    const message = LF.t('这个视频没有{0}字幕', LF.langName(S.lang));
    if (!S.raw.length) {
      S.source = '';
      S.sourceLabel = message;
      setNativeHidden(false);
    }
    if (S.panelOpen) renderPanel();
    /* The open panel already explains this and has its own load button. */
    if (!S.panelOpen && (manual || !notified)) {
      const actions = [{ label: LF.t('加载字幕'), run: () => S.shadow?.getElementById('file').click() }];
      if (canUseSpeech()) actions.unshift({ label: LF.t('识别语音'), run: startSpeech });
      toast(message, actions);
    }
  }

  function pickBestTrack(tracks, targetLang) {
    if (!Array.isArray(tracks) || !tracks.length) return null;
    const t = String(targetLang || 'ja').toLowerCase();
    return (
      tracks.find((x) => (x.lang || '').toLowerCase() === t && x.kind !== 'asr') ||
      tracks.find((x) => (x.lang || '').toLowerCase().startsWith(t + '-') && x.kind !== 'asr') ||
      tracks.find((x) => (x.lang || '').toLowerCase() === t) ||
      tracks.find((x) => (x.lang || '').toLowerCase().startsWith(t)) ||
      null
    );
  }

  function applyYouTubePrimary(cues, cap, gen) {
    if (gen !== S.navGen || !cues || !cues.length) return;
    stopLive(true);
    S.primaryRaw = cues;
    const wordTimed = cues.some((cue) => cue.wordTimes?.length);
    S.yt.primaryTimingRank = wordTimed || !isCoarseAsrPayload(cap) ? 3 : (cap?.srv1Body ? 2 : 1);
    const merged = S.secondaryRaw.length ? LF.mergeBilingualTracks(S.primaryRaw, S.secondaryRaw) : S.primaryRaw;
    const timingNote = wordTimed
      ? LF.t('自动生成 · 逐词同步')
      : isCoarseAsrPayload(cap)
      ? (cap && cap.srv1Body ? LF.t('自动生成 · 行级时间轴') : LF.t('自动生成 · 粗时间轴'))
      : (cap && cap.kind === 'asr' ? LF.t('自动生成') : (cap && cap.name) || LF.langName(S.lang));
    const label = LF.t('YouTube 字幕 · {0} · {1} 句', timingNote, merged.length);
    setRaw(merged, { source: 'youtube-timedtext', label: label });
    setNativeHidden(true);
    saveSiteSoon(true);
    if (S.panelOpen) renderPanel();
  }

  function applyYouTubeSecondary(secCues, secTrack, gen) {
    if (gen !== S.navGen || !S.primaryRaw.length) return;
    S.secondaryRaw = secCues || [];
    S.yt.secondaryKey = secTrack ? trackKey(secTrack) : '';
    const merged = S.secondaryRaw.length ? LF.mergeBilingualTracks(S.primaryRaw, S.secondaryRaw) : S.primaryRaw;
    /* Update translations in-place without clearing S.cueIndex or re-running Kuromoji */
    if (S.cues.length === merged.length) {
      for (let i = 0; i < S.cues.length; i++) {
        S.cues[i].translation = merged[i].translation || '';
      }
      S.raw = merged;
      renderCurrentCue(true);
      if (S.panelOpen) renderPanel();
      saveSiteSoon(true);
    } else {
      setRaw(merged, { source: S.source, label: S.sourceLabel });
    }
  }

  async function loadYouTubeTrack(track, gen, isSecondary) {
    if (!track || gen !== S.navGen) return null;
    const vid = currentYouTubeVideoId();
    if (!vid) return null;
    const existing = findCaptured(vid, track.lang, track.kind || '');
    if (existing) {
      const cues = parseCapturedPayload(existing, isSecondary ? track.lang : S.lang);
      if (cues.length) return { cap: existing, cues: cues };
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      await waitForAdEnd(gen);
      if (gen !== S.navGen || !S.mounted) return null;
      const waiter = waitForCapture(vid, track.lang, track.kind || '', attempt === 0 ? 2400 : 3000);
      const sel = await sendYtCmd('select-track', {
        lang: track.lang,
        kind: track.kind || '',
        vssId: track.vssId || '',
        ensureCC: true,
        forceRefetch: true,
        nudgeButton: attempt > 0
      });
      if (sel && sel.moduleReady === false && attempt < 2) {
        /* On SPA navigation from homepage/search, YouTube's captions module loads asynchronously */
        await sleep(750);
      }
      const cap = await waiter;
      if (gen !== S.navGen || !S.mounted) return null;
      if (cap) {
        const cues = parseCapturedPayload(cap, isSecondary ? track.lang : S.lang);
        if (cues.length) return { cap: cap, cues: cues };
      }
      if (isYouTubeAdShowing()) attempt--;
    }
    return null;
  }

  async function fetchYouTubeTracksWithRetry(gen) {
    let last = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      await waitForAdEnd(gen);
      if (gen !== S.navGen) return null;
      const info = await sendYtCmd('get-tracks', {}, 1500);
      if (gen !== S.navGen) return null;
      if (info && Array.isArray(info.cached)) {
        info.cached.forEach((c) => storeCapture(c));
      }
      if (info && info.tracks && info.tracks.length && (!info.activeVideoId || info.activeVideoId === currentYouTubeVideoId())) {
        S.yt.videoId = info.videoId || currentYouTubeVideoId();
        S.yt.tracks = info.tracks;
        return info;
      }
      last = info;
      if (isYouTubeAdShowing()) attempt--;
      await sleep(550);
    }
    /* The player finished loading this video and lists no captions in any language. */
    return last && last.hasResponse && last.activeVideoId === currentYouTubeVideoId() ? last : null;
  }

  /* An ad can start before or during caption loading, and the ad player never requests
     captions for the main video. Hold the load in place so ad time uses up no retries. */
  async function waitForAdEnd(gen) {
    if (!isYouTubeAdShowing()) return;
    if (!S.raw.length) {
      S.sourceLabel = LF.t('等待广告结束…');
      if (S.panelOpen) renderPanel();
    }
    while (gen === S.navGen && isYouTubeAdShowing()) await sleep(250);
    await sleep(350);
    if (gen !== S.navGen || S.raw.length) return;
    S.sourceLabel = LF.t('正在载入 YouTube 字幕…');
    if (S.panelOpen) renderPanel();
  }

  async function beginYouTube(auto) {
    if (!isYouTube() || !isYouTubeWatchPage() || !isContextValid()) return;
    const gen = S.navGen;
    const vid = currentYouTubeVideoId();
    if (!vid) return;
    if (auto && S.raw.length && S.source === 'youtube-timedtext') return;
    if (S.yt.inFlightGen === gen && (auto || isYouTubeAdShowing())) return;
    /* An automatic retry keeps the loaded transcript in place and never reopens its panel. */
    const hasTranscript = auto && S.source === 'youtube-transcript' && S.raw.length > 0;
    /* Subtitles the user imports while this load is waiting must win over automatic ones. */
    const hasUserSubs = () => S.speech.on || (S.raw.length > 0 && (S.source === 'file' || S.source === 'paste' || S.source === 'speech'));
    const replacesUserSubs = !auto && hasUserSubs();
    const isStale = () => gen !== S.navGen || !S.mounted || (hasUserSubs() && !replacesUserSubs);
    if (isStale()) return;
    S.yt.inFlightGen = gen;
    S.yt.active = true;
    if (!hasTranscript && !(auto && S.noTargetSubs)) {
      S.sourceLabel = LF.t('正在载入 YouTube 字幕…');
      if (S.panelOpen) renderPanel();
    }
    clearTimeout(S.yt.timer);
    if (!auto) toast(LF.t('正在载入 YouTube {0} 字幕…', LF.langName(S.lang)));

    try {
    /* Tier 1: Zero-flash millisecond timedtext capture via MAIN-world hook */
    let info = await fetchYouTubeTracksWithRetry(gen);
    if (isStale()) return;
    let primaryTrack = info ? pickBestTrack(info.tracks, S.lang) : null;
    if (info && info.tracks.length && !primaryTrack) {
      /* The list can still belong to the previous video right after navigation; read it twice. */
      await sleep(1200);
      info = await fetchYouTubeTracksWithRetry(gen);
      if (isStale()) return;
      primaryTrack = info ? pickBestTrack(info.tracks, S.lang) : null;
    }
    if (info && !primaryTrack) {
      showNoTargetSubs(!auto);
      return;
    }
    if (primaryTrack) {
      S.noTargetSubs = false;
      S.yt.primaryKey = trackKey(primaryTrack);
      setNativeHidden(true);
      const res = await loadYouTubeTrack(primaryTrack, gen, false);
      if (isStale()) return;
      if (res && res.cues.length) {
        applyYouTubePrimary(res.cues, res.cap, gen);
        if (!auto) toast(LF.t('已载入 {0} 句精准字幕', res.cues.length));
        return;
      }
    }

    if (hasTranscript) return;

    /* Tier 2: Hardened Transcript Panel fallback (only when Tier 1 returned empty, e.g. unusual YT state) */
    if (LF.data.settings.video.autoTranscript !== false && !document.fullscreenElement) {
      const ok = await useFullTranscript(false, gen);
      if (ok) return;
    }

    /* Tier 3: Hardened Live CC DOM fallback */
    if (isStale()) return;
    if (!S.live.on) startLive(true);
    S.yt.timer = setTimeout(() => enableYouTubeCaptionsFallback(0, gen), 300);
    } finally {
      if (S.yt.inFlightGen === gen) S.yt.inFlightGen = -1;
    }
  }

  function enableYouTubeCaptionsFallback(attempt, gen) {
    if (!isYouTube() || gen !== S.navGen) return;
    if (S.source === 'youtube-timedtext' && S.raw.length) return;
    chrome.runtime.sendMessage({ type: 'lf-yt-enable', lang: S.lang }, (res) => {
      if (chrome.runtime.lastError || gen !== S.navGen) return;
      if (res && res.ok) {
        S.source = 'youtube-live';
        S.sourceLabel =
          LF.t('YouTube 字幕 · {0}（实时跟随）', res.kind === 'asr' ? LF.t('自动生成') : res.name || res.lang || '');
        if (!S.live.on) startLive(true);
        if (S.panelOpen) renderPanel();
        return;
      }
      const n = attempt || 0;
      if (n < 5) S.yt.timer = setTimeout(() => enableYouTubeCaptionsFallback(n + 1, gen), 800);
      else toast(LF.t('没有找到{0}字幕轨，可在字幕面板手动加载或切换', LF.langName(S.lang)));
    });
  }

  /* --------------------------------------------------- Generic HTML5 <track> */
  function scanHtml5Tracks() {
    if (!S.video || isYouTube()) return;
    const list = S.video.textTracks ? Array.from(S.video.textTracks) : [];
    const captions = list.filter((t) => t && (t.kind === 'subtitles' || t.kind === 'captions' || !t.kind));
    /* A track without a language label may still be Japanese, so only labelled ones are ruled out. */
    const usable = captions.filter((t) => !t.language || t.language === 'und' || isTargetLang(t.language));
    S.htmlTracks = usable;
    if (S.raw.length && (S.source === 'file' || S.source === 'paste')) return;
    if (!usable.length) {
      if (captions.length && !S.live.on && !S.raw.length && !S.noTargetSubs) showNoTargetSubs(false);
      return;
    }
    S.noTargetSubs = false;
    /* Prefer Japanese track if available */
    let idx = usable.findIndex((t) => (t.language || '').toLowerCase().startsWith(S.lang));
    if (idx < 0) idx = usable.findIndex((t) => t.mode === 'showing');
    if (idx < 0) idx = 0;
    loadHtml5Track(idx);
  }

  function loadHtml5Track(idx) {
    const tr = S.htmlTracks[idx];
    if (!tr) return;
    S.htmlTrackIdx = idx;
    const gen = S.navGen;
    try {
      tr.mode = 'hidden';
    } catch (e) {}
    const extract = () => {
      if (gen !== S.navGen) return;
      const cueList = tr.cues ? Array.from(tr.cues) : [];
      if (!cueList.length) return;
      const raw = cueList
        .map((c) => ({
          start: Number(c.startTime) || 0,
          end: Number(c.endTime) || (Number(c.startTime) || 0) + 2.5,
          text: String(c.text || '').replace(/<[^>]*>/g, '').trim()
        }))
        .filter((c) => c.text);
      const norm = LF.normalizeCues(raw);
      if (norm.length) {
        setRaw(norm, {
          source: 'html5-track',
          label: LF.t('网页字幕轨 · {0} · {1} 句', tr.label || tr.language || LF.t('轨道 {0}', idx + 1), norm.length)
        });
      }
    };
    extract();
    setTimeout(extract, 600);
    if (!tr.__lfBound) {
      tr.__lfBound = true;
      tr.addEventListener('cuechange', () => {
        if (S.htmlTrackIdx === idx && (!S.raw.length || S.source === 'html5-track')) {
          const n = tr.cues ? tr.cues.length : 0;
          if (n > S.raw.length) extract();
        }
      });
    }
  }

  /* --------------------------------------------------------------- positioning */
  function visibleEnough(r) {
    if (!r || r.width < 200 || r.height < 110) return false;
    if (r.bottom < 40 || r.top > window.innerHeight - 40) return false;
    const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
    return visible >= Math.min(r.height * 0.25, 120);
  }

  function videoRect() {
    if (!S.video) return null;
    const r = S.video.getBoundingClientRect();
    if (visibleEnough(r)) return r;
    const host =
      S.video.closest('#movie_player, .html5-video-player, ytd-player, .video-player, [class*="player-container"]') ||
      S.video.parentElement;
    if (host) {
      const hr = host.getBoundingClientRect();
      if (visibleEnough(hr)) return hr;
    }
    return null;
  }

  function placeFrame() {
    if (!S.frame) return;
    const r = videoRect();
    if (!r) {
      S.frame.style.display = 'none';
      return;
    }
    S.frame.style.display = 'block';
    S.frame.style.left = Math.round(r.left) + 'px';
    S.frame.style.top = Math.round(r.top) + 'px';
    S.frame.style.width = Math.round(r.width) + 'px';
    S.frame.style.height = Math.round(r.height) + 'px';
    S.frame.classList.toggle('is-compact', r.width < 620);
    const key = Math.round(r.width) + 'x' + Math.round(r.height);
    if (S.lastFrame !== key) {
      S.lastFrame = key;
      S.shadow.getElementById('bar')?.classList.toggle('is-narrow', r.width < 520);
      applySubtitlePositionClamped();
      S.subtitleLookup?.reposition();
    }
  }

  function clampSubtitleCoords(posY, offX, fine) {
    const round = (n) => (fine ? Math.round(n * 20) / 20 : Math.round(n));
    let y = Math.max(2, Math.min(85, round(Number(posY) || 15)));
    let x = Math.max(-42, Math.min(42, round(Number(offX) || 0)));
    if (S.frame && S.shadow) {
      const fr = S.frame.getBoundingClientRect();
      const box = S.shadow.getElementById('sub-box');
      if (fr.width > 120 && fr.height > 80 && box) {
        const br = box.getBoundingClientRect();
        if (br.width > 0 && br.height > 0) {
          const maxX = Math.max(0, Math.floor((((fr.width - br.width) / 2 - 8) / fr.width) * 100));
          const maxY = Math.max(2, Math.min(85, Math.floor(((fr.height - br.height - 14) / fr.height) * 100)));
          x = Math.max(-maxX, Math.min(maxX, x));
          y = Math.max(2, Math.min(maxY, y));
        }
      }
    }
    return { y, x };
  }

  function applySubtitlePositionClamped() {
    if (!S.shadow) return;
    const subsEl = S.shadow.getElementById('subs');
    if (!subsEl) return;
    const s = LF.data.settings;
    const clamped = clampSubtitleCoords(s.look.web.bottom, s.look.web.shift);
    subsEl.style.bottom = clamped.y + '%';
    subsEl.style.transform = clamped.x ? 'translateX(' + clamped.x + '%)' : '';
    return clamped;
  }

  function unmountOverlay() {
    if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
    clearTimeout(S.yt.timer);
    clearTimeout(S.resumeTimer);
    clearTimeout(previewCueTimer);
    S.subtitleLookup?.close(false);
    S.subtitleLookup = null;
    S.subtitleReveal = null;
    stopLive(false);
    setNativeHidden(false);
    document.removeEventListener('fullscreenchange', onFullscreen);
    document.removeEventListener('webkitfullscreenchange', onFullscreen);
    if (S.host && S.host.parentNode) S.host.parentNode.removeChild(S.host);
    S.host = null;
    S.shadow = null;
    S.wrap = null;
    S.frame = null;
    S.layer = null;
    S.video = null;
    S.mounted = false;
    S.mounting = false;
    S.panelOpen = false;
    S.collapsed = false;
    S.cues = [];
    S.raw = [];
    S.primaryRaw = [];
    S.secondaryRaw = [];
    S.cueIndex = -1;
    S.autoPaused = false;
    S.stoppedAt = -1;
    S.compStats = null;
    S.lastFrame = null;
    S.source = '';
    S.sourceLabel = LF.t('未加载字幕');
    S.yt.tracks = [];
    S.noTargetSubs = false;
    S.yt.primaryKey = '';
    S.yt.primaryTimingRank = 0;
    S.yt.secondaryKey = '';
    S.yt.videoId = '';
    S.yt.active = false;
    S.navGen++;
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function teardownOrphaned() {
    contextDead = true;
    stopPolling();
    unmountOverlay();
  }

  function chooseVideo() {
    if (!isContextValid()) {
      teardownOrphaned();
      return;
    }
    if (isYouTube()) {
      if (!isYouTubeWatchPage()) {
        if (S.mounted || S.mounting) unmountOverlay();
        stopPolling();
        return;
      }
      if (S.mounted) {
        const k = siteKey();
        if (k !== S.siteKey) onYouTubeNavigate();
      }
    }
    const list = Array.from(document.querySelectorAll('video'));
    let best = null;
    let area = 0;
    list.forEach((v) => {
      if (isYouTube() && isYouTubePreviewOrAuxVideo(v)) return;
      const r = v.getBoundingClientRect();
      if (r.width < 200 || r.height < 110) return;
      if (v.offsetParent === null && getComputedStyle(v).position !== 'fixed') return;
      const a = r.width * r.height;
      if (a > area) {
        area = a;
        best = v;
      }
    });
    if (S.mounted && (!S.host || !S.host.isConnected)) {
      S.subtitleLookup?.close(false);
      S.subtitleLookup = null;
      S.mounted = false;
      S.host = null;
      S.shadow = null;
    }
    if (best) {
      if (best !== S.video) {
        S.subtitleLookup?.close(false);
        S.video = best;
        attachVideo();
      }
      if (!S.mounted && !S.mounting) {
        mount();
      }
      if (!isYouTube() && !S.raw.length) scanHtml5Tracks();
    } else if (S.video && !S.video.isConnected) {
      S.subtitleLookup?.close(false);
      S.video = null;
    }
    placeFrame();
  }

  function attachVideo() {
    if (!S.video || S.video.__lfBound) return;
    S.video.__lfBound = true;
    const maybeUpgradeTimedtext = () => {
      if (isYouTube() && S.mounted && !isYouTubeAdShowing() &&
          S.source !== 'youtube-timedtext' && S.source !== 'file' && S.source !== 'paste' && S.source !== 'speech') {
        const g = S.navGen;
        setTimeout(() => {
          if (g === S.navGen && S.mounted && S.source !== 'youtube-timedtext' && !isYouTubeAdShowing()) {
            beginYouTube(true);
          }
        }, 450);
      }
    };
    S.video.addEventListener('loadeddata', maybeUpgradeTimedtext);
    S.video.addEventListener('play', (e) => {
      if (e.currentTarget !== S.video) return;
      if (S.sync) return e.isTrusted && S.sync.pageEvent('play');
      onPlayState(true);
      maybeUpgradeTimedtext();
    });
    S.video.addEventListener('pause', (e) => {
      if (S.sync) e.isTrusted && S.sync.pageEvent('pause');
      else onPlayState(false);
    });
    S.video.addEventListener('seeking', (e) => {
      if (S.sync) {
        if (!e.isTrusted) return;
        S.syncSeek = S.sync.pageSeek();
        if (S.syncSeek !== 'none') onViewMoved();
        return;
      }
      if (S.internalSeek) {
        S.internalSeek = false;
        return;
      }
      onViewMoved();
    });
    S.video.addEventListener('ratechange', () => {
      const sel = S.shadow && S.shadow.getElementById('b-speed');
      if (sel) sel.value = String(S.video.playbackRate);
    });
    if (S.video.textTracks && typeof S.video.textTracks.addEventListener === 'function') {
      S.video.textTracks.addEventListener('addtrack', () => {
        if (!isYouTube()) scanHtml5Tracks();
      });
    }
  }

  /* The toolbar follows the pointer like a player's own controls: gone while the video plays untouched. */
  function toolbarMode() {
    const mode = LF.data.settings.video.toolbar;
    return mode === 'always' || mode === 'hidden' ? mode : 'auto';
  }
  function selectOpen(bar) {
    const el = S.shadow.activeElement;
    if (!el || !bar.contains(el)) return false;
    if (el.matches(':focus-visible')) return true;
    try { return el.matches(':open'); } catch (e) { return false; }
  }
  function updateToolbarIdle(now) {
    const bar = S.shadow && S.shadow.getElementById('bar');
    if (!bar) return;
    const idle = toolbarMode() === 'auto' && S.playing && !S.panelOpen && now - S.pointerAt > 2500 &&
      !bar.matches(':hover') && !S.shadow.getElementById('launcher').matches(':hover') && !selectOpen(bar);
    if (idle !== S.toolbarIdle) {
      S.toolbarIdle = idle;
      S.frame.classList.toggle('is-idle', idle);
    }
  }
  function onPointer(e) {
    if (!S.mounted || !S.frame) return;
    const r = S.frame.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (inside) S.pointerAt = performance.now();
    if (e.type === 'pointerdown' && !e.composedPath().includes(S.shadow.getElementById('panel'))) S.userActAt = performance.now();
  }
  window.addEventListener('pointermove', onPointer, { capture: true, passive: true });
  window.addEventListener('pointerdown', onPointer, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => {
    if (S.panelOpen && !e.composedPath().includes(S.shadow.getElementById('panel'))) S.userActAt = performance.now();
  }, true);

  function onPlayState(playing) {
    /* Pressing play means "back to the video". Playback that resumes by itself leaves the panel alone. */
    if (playing && !S.playing && S.panelOpen && performance.now() - S.userActAt < 900) togglePanel();
    S.playing = playing;
    if (playing) {
      S.autoPaused = false;
      S.subtitleLookup?.playbackStarted();
      clearTimeout(S.resumeTimer);
    } else saveSiteSoon();
    updatePlayIcon();
    renderCurrentCue(false);
  }

  function onViewMoved() {
    S.cueIndex = -1;
    S.firedBefore.clear();
    S.firedAfter.clear();
    S.autoPaused = false;
    S.stoppedAt = -1;
    S.live.current = null;
    S.live.lastText = '';
    S.live.lastLines = [];
    S.live.emptySince = 0;
    if (S.video && S.cues.length) {
      S.cueIndex = LF.findCue(S.cues, viewTime() - S.subOffset);
    }
    renderCurrentCue(true);
  }

  function applyOverlayVisualSettings() {
    if (!S.wrap || !S.shadow) return;
    const s = LF.data.settings;
    LF.ui.applyDisplayClasses(S.wrap);
    S.wrap.classList.toggle('is-light', LF.resolvedTheme() === 'light');
    S.shadow.querySelectorAll('.lf-bar__logo img, .lf-launcher__dot img').forEach((img) => {
      const src = LF.ui.brandIconUrl(26);
      if (img.getAttribute('src') !== src) img.src = src;
    });
    LF.ui.applyLook(S.wrap, S.shadow.getElementById('sub-box'), s.look.web);
    const subsEl = S.shadow.getElementById('subs');
    if (subsEl) {
      applySubtitlePositionClamped();
      subsEl.classList.toggle('is-off', !S.showSubs);
    }
    S.shadow.getElementById('b-cc')?.classList.toggle('is-on', S.showSubs);
    S.frame.classList.toggle('no-toolbar', toolbarMode() === 'hidden');
    if (toolbarMode() === 'hidden' && S.panelOpen) togglePanel();
  }

  let previewCueTimer = null;
  function showAppearancePreviewCueIfEmpty() {
    if (!S.shadow) return;
    if (S.cueIndex >= 0 && S.cues[S.cueIndex]) return;
    const line = S.shadow.getElementById('sub-line');
    const sec = S.shadow.getElementById('sub-sec');
    const badge = S.shadow.getElementById('sub-badge');
    const box = S.shadow.getElementById('sub-box');
    const subs = S.shadow.getElementById('subs');
    if (!line || !box || !subs) return;
    S.showSubs = true;
    subs.classList.remove('is-off');
    box.style.visibility = 'visible';
    const sample = LF.line('今日はちょっと疲れたな。', S.lang || 'ja');
    LF.ui.renderLine(line, sample, S.lang || 'ja', { markRecommended: true, text: '今日はちょっと疲れたな。' });
    line.dataset.cue = '__appearance_preview__';
    if (sec) sec.textContent = LF.data.settings.showSecondary !== false ? LF.t('今天有点累了啊。（外观实时预览）') : '';
    if (badge) badge.textContent = LF.t('外观预览 · 当前无台词');
    clearTimeout(previewCueTimer);
    previewCueTimer = setTimeout(() => {
      if (line.dataset.cue === '__appearance_preview__' && (!S.panelOpen || S.panelTab !== 'appearance')) {
        line.dataset.cue = '';
        renderCurrentCue(true);
      }
    }, 6000);
  }

  async function mount() {
    if (S.mounted || S.mounting) return;
    if (!isContextValid()) {
      teardownOrphaned();
      return;
    }
    if (isYouTube() && !isYouTubeWatchPage()) return;
    S.sourceLabel = S.sourceLabel || LF.t('未加载字幕');
    S.mounting = true;
    const mountGen = S.navGen;
    const cssText = await fetchOverlayCss();
    S.mounting = false;
    if (S.mounted || !isContextValid()) return;
    if (isYouTube() && !isYouTubeWatchPage()) return;
    if (mountGen !== S.navGen || !S.video) {
      /* Navigation or video swap occurred mid-mount: immediately retry instead of stalling */
      setTimeout(chooseVideo, 80);
      return;
    }

    /* Remove any stale host left behind by a prior reloaded extension lifecycle */
    const staleHost = document.getElementById('lf-root');
    if (staleHost && staleHost.parentNode) staleHost.parentNode.removeChild(staleHost);

    S.mounted = true;
    const host = document.createElement('div');
    host.id = 'lf-root';
    host.lang = LF.uiLang;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;';
    const shadow = host.attachShadow({ mode: 'open' });
    S.host = host;
    S.shadow = shadow;
    let cssApplied = cssText ? applyShadowCss(shadow, cssText) : false;
    if (!cssApplied) {
      /* Fallback to extension <link> ONLY when extension context is still valid and URL matches our own extension ID */
      if (!isContextValid()) {
        S.mounted = false;
        S.host = null;
        S.shadow = null;
        teardownOrphaned();
        return;
      }
      const cssUrl = chrome.runtime.getURL('content/overlay.css');
      const expectedPrefix = 'chrome-extension://' + chrome.runtime.id + '/';
      if (!cssUrl || !cssUrl.startsWith(expectedPrefix)) {
        S.mounted = false;
        S.host = null;
        S.shadow = null;
        teardownOrphaned();
        return;
      }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = cssUrl;
      link.addEventListener('error', () => {
        if (S.host === host) unmountOverlay();
      });
      shadow.appendChild(link);
    }
    const wrap = document.createElement('div');
    wrap.className = 'lf-wrap';
    wrap.innerHTML =
      '<div class="lf-frame" id="frame" style="display:none">' +
      '<div class="lf-subs" id="subs"><div class="lf-sub-badge" id="sub-badge"></div>' +
      '<div class="lf-sub-box" id="sub-box" style="visibility:hidden"><div class="lf-sub-drag" id="sub-drag" title="' + LF.t('拖动调整字幕位置（双击恢复默认位置）') + '">⋮⋮</div><div class="lf-sub-line" id="sub-line"></div><div class="lf-sub-sec" id="sub-sec"></div></div></div>' +
      '<div class="lf-launcher" id="launcher"><span class="lf-launcher__dot">' + LF.ui.brandMark(20) + '</span>Tsumugu<button class="lf-launcher__x" id="launcher-hide" title="' + LF.t('不再显示') + '" aria-label="' + LF.t('不再显示') + '">' + LF.ui.rawIcon('close') + '</button></div>' +
      '<div class="lf-bar" id="bar">' +
      '<div class="lf-bar__logo" id="b-logo" title="' + LF.t('Tsumugu · 字幕与外观设置') + '">' + LF.ui.brandMark(26) + '</div>' +
      '<button class="lf-bar__btn" id="b-cc" title="' + LF.t('显示 / 隐藏字幕 (Alt+S)') + '">' + LF.ui.rawIcon('cc') + '</button>' +
      '<span class="lf-bar__sep"></span>' +
      '<button class="lf-bar__btn" id="b-prev" title="' + LF.t('上一句 (Alt+←)') + '">' + LF.ui.rawIcon('back') + '</button>' +
      '<button class="lf-bar__btn" id="b-play" title="' + LF.t('播放 / 暂停') + '">' + LF.ui.rawIcon('play') + '</button>' +
      '<button class="lf-bar__btn" id="b-next" title="' + LF.t('下一句 (Alt+→)') + '">' + LF.ui.rawIcon('next') + '</button>' +
      '<button class="lf-bar__btn" id="b-replay" title="' + LF.t('重播这句 (Alt+R)') + '">' + LF.ui.rawIcon('replay') + '</button>' +
      '<button class="lf-bar__btn" id="b-loop" title="' + LF.t('循环这句 (Alt+L)') + '">' + LF.ui.rawIcon('loop') + '</button>' +
      '<button class="lf-bar__btn" id="b-edit" title="' + LF.t('编辑这句字幕 (Alt+E)') + '">' + LF.ui.rawIcon('pencil') + '</button>' +
      '<span class="lf-bar__sep"></span>' +
      '<select class="lf-bar__select" id="b-speed" title="' + LF.t('播放速度') + '">' +
      [0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => '<option value="' + r + '">' + r + '×</option>').join('') +
      '</select>' +
      '<select class="lf-bar__select" id="b-stop" title="' + LF.t('自动暂停') + '"></select>' +
      '<span class="lf-bar__sep"></span>' +
      '<button class="lf-bar__btn" id="b-panel" title="' + LF.t('字幕来源与设置') + '">' + LF.ui.rawIcon('settings') + '</button>' +
      '<button class="lf-bar__btn" id="b-collapse" title="' + LF.t('收起') + '">' + LF.ui.rawIcon('close') + '</button>' +
      '</div>' +
      '<div class="lf-sync-note" id="sync-note"></div>' +
      '<div class="lf-panel" id="panel"></div>' +
      '<div class="lf-toast lf-toast--video" id="toast"></div>' +
      '</div>' +
      '<div class="lf-layer" id="layer"></div>' +
      '<input type="file" id="file" accept=".srt,.vtt,.txt" hidden>';
    shadow.appendChild(wrap);
    S.wrap = wrap;
    S.frame = shadow.getElementById('frame');
    S.pointerAt = performance.now();
    S.toolbarIdle = false;
    S.layer = shadow.getElementById('layer');
    if (!S.raf) S.raf = requestAnimationFrame(tick);
    if (document.fullscreenElement) document.fullscreenElement.appendChild(host);
    else document.documentElement.appendChild(host);

    S.lang = LF.data.settings.targetLang || 'ja';
    S.showSubs = LF.data.settings.video.showSubtitles;
    S.subOffset = Number(LF.data.settings.subtitleOffset) || 0;
    applyOverlayVisualSettings();
    S.stopRule = LF.data.settings.practice.stop;
    shadow.getElementById('b-stop').innerHTML = LF.PRACTICE_STOPS.map(([id, name]) => '<option value="' + id + '">' + name + '</option>').join('');
    shadow.getElementById('b-stop').value = S.stopRule;
    shadow.getElementById('b-speed').value = String(S.video ? S.video.playbackRate || 1 : 1);
    bindUI();
    placeFrame();
    S.siteKey = siteKey();
    S.navGen++;
    restoreSiteSubs(S.navGen).then((restoredFresh) => {
      if (isYouTube()) {
        if (!restoredFresh) setTimeout(() => beginYouTube(true), 450);
        else {
          /* Still fetch track list silently so user can switch languages in panel */
          fetchYouTubeTracksWithRetry(S.navGen);
        }
      } else {
        scanHtml5Tracks();
        if (!S.raw.length && !S.hintShown) {
          S.hintShown = true;
          setTimeout(() => toast(LF.t('Tsumugu 就绪：点工具栏上的齿轮加载字幕')), 900);
        }
      }
    });
  }

  /* ------------------------------------------------------------------ render */
  function buildTokenLine(cue) {
    const line = S.shadow.getElementById('sub-line');
    LF.ui.renderLine(line, cue.tokens, S.lang, { markRecommended: true, text: cue.text });
    const times = LF.captionTokenTimes(cue);
    S.subtitleReveal = times ? { times, nodes: Array.from(line.children), count: times.length } : null;
    revealTimedSubtitle();
    const st = LF.lineStats(cue.tokens);
    const badge = S.shadow.getElementById('sub-badge');
    if (LF.isRecommended(cue.tokens, cue.text)) {
      badge.className = 'lf-sub-badge';
      badge.textContent = LF.t('适合学习 · 1 个生词');
    } else if (st.uniqueUnknown > 0) {
      badge.className = 'lf-sub-badge';
      badge.textContent = LF.t('{0} 个生词', st.uniqueUnknown);
    } else {
      badge.textContent = '';
    }
    const sec = S.shadow.getElementById('sub-sec');
    sec.textContent = LF.data.settings.showSecondary !== false && cue.translation ? cue.translation : '';
    coverLine(cue);
  }

  function revealTimedSubtitle() {
    const reveal = S.subtitleReveal;
    if (!reveal || !S.video) return;
    const studyPause = S.autoPaused && S.stoppedAt === S.cueIndex;
    const time = studyPause || S.sync ? Infinity : viewTime() - S.subOffset;
    let count = reveal.times.findIndex((start) => start > time);
    if (count < 0) count = reveal.times.length;
    if (count === reveal.count) return;
    const from = Math.min(count, reveal.count);
    const to = Math.max(count, reveal.count);
    for (let i = from; i < to; i++) reveal.nodes[i].hidden = i >= count;
    reveal.count = count;
    S.subtitleLookup?.refresh();
  }

  function renderCurrentCue(force) {
    if (!S.shadow) return;
    const box = S.shadow.getElementById('sub-box');
    const cue = S.cueIndex >= 0 ? S.cues[S.cueIndex] : null;
    if (!cue) {
      if (force) {
        S.subtitleReveal = null;
        const line = S.shadow.getElementById('sub-line');
        line.innerHTML = '';
        line.dataset.cue = '';
        S.shadow.getElementById('sub-sec').textContent = '';
        S.shadow.getElementById('sub-badge').textContent = '';
        box.style.visibility = 'hidden';
        S.subtitleLookup?.refresh();
      }
      return;
    }
    box.style.visibility = 'visible';
    const line = S.shadow.getElementById('sub-line');
    if (force || line.dataset.cue !== String(S.cueIndex) || line.dataset.lang !== S.lang) {
      line.dataset.cue = String(S.cueIndex);
      line.dataset.lang = S.lang;
      buildTokenLine(cue);
      S.subtitleLookup?.refresh();
    } else {
      coverLine(cue);
    }
  }

  function tick(ts) {
    if (!S.mounted || !isContextValid()) {
      S.raf = 0;
      if (!isContextValid()) teardownOrphaned();
      return;
    }
    const now = typeof ts === 'number' ? ts : performance.now();
    updateToolbarIdle(now);
    if (S.video) {
      if (isYouTube() && isYouTubeAdShowing()) {
        const box = S.shadow && S.shadow.getElementById('sub-box');
        if (box && box.style.visibility !== 'hidden') box.style.visibility = 'hidden';
      } else {
        let t = viewTime();
        if (S.loopLine && !viewPaused() && S.cueIndex >= 0 && S.cues[S.cueIndex]) {
          const cue = S.cues[S.cueIndex];
          if (t >= cue.end + S.subOffset - 0.04) {
            viewSeek(cue.start + S.subOffset + 0.01, true);
            t = viewTime();
          }
        }
        /* After stopping at the end of a sentence, stay on it although the time has just passed it. */
        const idx = S.autoPaused && S.stoppedAt === S.cueIndex ? S.cueIndex : LF.findCue(S.cues, t - S.subOffset);
        if (idx !== S.cueIndex) {
          const prev = S.cueIndex;
          const holdPrev = onCueChange(prev, idx);
          if (!holdPrev) S.cueIndex = idx;
          renderCurrentCue(true);
        } else {
          revealTimedSubtitle();
        }
        if (S.live.on && now - lastLivePoll > 100) {
          lastLivePoll = now;
          pollLive();
        }
      }
    }
    if (now - S.lastPlace > 150) {
      S.lastPlace = now;
      placeFrame();
    }
    S.raf = requestAnimationFrame(tick);
  }

  /* Cover the sentence and its translation while the practice settings say so. */
  function coverLine(cue) {
    const covered = LF.coversText(cue, S.playing, S.stoppedAt === S.cueIndex);
    S.shadow.getElementById('sub-line').classList.toggle('is-obscured', covered);
    S.shadow.getElementById('sub-sec').classList.toggle('is-obscured', covered);
  }

  /* Returns true while playback stays on the sentence that just ended. */
  function onCueChange(prev, next) {
    const ended = S.cues[prev];
    if (ended && !S.firedAfter.has(prev) && LF.stopsAt(ended, 'end')) {
      S.firedAfter.add(prev);
      S.cueIndex = prev;
      if (LF.data.settings.practice.replay) viewSeek(ended.start + S.subOffset - (S.live.on ? 0.6 : 0) + 0.02, true);
      stopOn(prev);
      return true;
    }
    const begins = S.cues[next];
    if (begins && !S.firedBefore.has(next) && LF.stopsAt(begins, 'start')) {
      S.firedBefore.add(next);
      S.cueIndex = next;
      stopOn(next);
    }
    return false;
  }

  function stopOn(index) {
    if (!S.video) return;
    viewPause();
    S.autoPaused = true;
    S.stoppedAt = index;
    renderCurrentCue(true);
    clearTimeout(S.resumeTimer);
    const wait = LF.data.settings.practice.resumeSeconds;
    if (wait > 0) {
      S.resumeTimer = setTimeout(() => {
        if (S.autoPaused && S.video && !S.subtitleLookup?.current?.sticky) viewPlay();
      }, wait * 1000);
    }
  }

  function updatePlayIcon() {
    if (!S.shadow) return;
    S.shadow.getElementById('b-play').innerHTML = LF.ui.rawIcon(S.playing ? 'pause' : 'play');
  }

  /* ------------------------------------------------------------------ lookups */
  function lookupContext(cue) {
    return {
      lang: S.lang,
      sentence: cue && LF.data.settings.dictionary.showSentence ? cue.text : '',
      translation: cue ? cue.translation : '',
      source: cardSource(),
      toast,
      captureMedia: () => LF.anki && LF.anki.captureMedia
        ? LF.anki.captureMedia({ frame: captureFrame, video: S.video, clip: syncClip(), cue: cue || S.cues[S.cueIndex], offset: S.subOffset, toast: toast })
        : Promise.resolve({}),
      onStatus: refreshTokens
    };
  }

  /* While synced, a line's sound comes from memory: the real video is muted and runs ahead. */
  function syncClip() {
    const sync = S.sync;
    return sync ? async (from, to) => {
      const clip = await sync.clip(from, to);
      if (!clip) throw new Error(LF.t('这句原声已不在缓存中，请重播这一句后再试'));
      return clip;
    } : null;
  }

  const cardSource = () => (S.source === 'speech' ? LF.t('语音识别') : S.sourceLabel);

  async function captureFrame() {
    if (!S.video) return null;
    const r = S.video.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return null;
    /* While subtitles are being synced the person sees the delayed picture, not the video. */
    const still = LF.anki.grabFrame(S.sync?.canvas || S.video);
    if (still) return still;
    /* Not visibility: the subtitle box sets its own and would stay in the picture. */
    const prevOpacity = S.host ? S.host.style.opacity : '';
    try {
      if (S.host) S.host.style.opacity = '0';
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 45))));
      return await new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage(
            {
              type: 'lf-capture-tab',
              rect: {
                x: r.left, y: r.top, w: r.width, h: r.height,
                dpr: window.devicePixelRatio || 1,
                vw: window.innerWidth, vh: window.innerHeight
              }
            },
            (res) => {
              if (chrome.runtime && chrome.runtime.lastError) return resolve(null);
              resolve(res && res.dataUrl ? res.dataUrl : null);
            }
          );
        } catch (e) {
          resolve(null);
        }
      });
    } finally {
      if (S.host) S.host.style.opacity = prevOpacity;
    }
  }

  function editCurrentCue() {
    const cue = S.cues[S.cueIndex];
    if (!cue) { toast(LF.t('先播放到一句字幕')); return; }
    const back = document.createElement('div');
    back.className = 'lf-modal-back';
    back.innerHTML =
      '<div class="lf-modal"><h3>' + LF.t('编辑这句字幕') + '</h3><p>' + LF.t('只影响当前页面上的显示，不会修改视频网站的字幕。') + '</p>' +
      '<textarea class="lf-textarea" data-text rows="3">' + LF.escapeHtml(cue.text) + '</textarea>' +
      '<input class="lf-input" data-translation style="margin-top:9px" placeholder="' + LF.t('翻译（可留空）') + '" value="' + LF.escapeHtml(cue.translation || '') + '">' +
      '<div class="lf-modal__row"><button class="lf-modal__btn" data-cancel>' + LF.t('取消') + '</button><button class="lf-modal__btn lf-modal__btn--primary" data-ok>' + LF.t('保存这句') + '</button></div></div>';
    S.layer.appendChild(back);
    const ta = back.querySelector('[data-text]');
    ta.focus();
    ta.select();
    const done = (save) => {
      if (save && ta.value.trim()) {
        const text = ta.value.trim();
        if (cue.text !== text) delete cue.wordTimes;
        cue.text = text;
        cue.translation = back.querySelector('[data-translation]').value.trim();
        cue.tokens = LF.line(cue.text, S.lang);
        if (S.raw[S.cueIndex]) {
          S.raw[S.cueIndex].text = cue.text;
          S.raw[S.cueIndex].translation = cue.translation;
          if (!cue.wordTimes) delete S.raw[S.cueIndex].wordTimes;
        }
        renderCurrentCue(true);
        if (S.lang === 'ja' && LF.analyzeLines) {
          const editedText = cue.text;
          LF.analyzeLines([editedText], 'ja').then((lines) => {
            if (lines && lines[0] && cue.text === editedText) {
              cue.tokens = lines[0];
              renderCurrentCue(true);
            }
          });
        }
        if (S.speech.on) S.speech.edits.push({ start: cue.start, text: cue.text, translation: cue.translation });
        saveSiteSoon(true);
        toast(LF.t('这一句已更新'));
      }
      back.remove();
    };
    back.querySelector('[data-cancel]').addEventListener('click', () => done(false));
    back.addEventListener('click', (e) => { if (e.target === back) done(false); });
    back.querySelector('[data-ok]').addEventListener('click', () => done(true));
  }

  function recomputeCompStats() {
    S.compStats = S.cues.length ? LF.lessonStats(S.cues) : null;
  }

  function refreshTokens() {
    S.cues.forEach((c) => LF.decorate(c.tokens, S.lang));
    recomputeCompStats();
    const line = S.shadow.getElementById('sub-line');
    line.dataset.cue = '';
    renderCurrentCue(true);
    if (S.panelOpen) renderPanel();
  }

  /* --------------------------------------------------------------- subtitle io */
  let rawSeq = 0;
  function setRaw(raw, meta) {
    S.subtitleLookup?.close();
    const seq = ++rawSeq;
    const gen = S.navGen;
    S.raw = LF.normalizeCues(raw);
    S.cues = LF.prepareCues(S.raw, S.lang);
    S.firedBefore.clear();
    S.firedAfter.clear();
    if (meta) {
      S.source = meta.source || S.source;
      S.sourceLabel = meta.label || S.sourceLabel;
    }
    /* Immediately locate current cue without flashing hidden */
    S.cueIndex = S.video ? LF.findCue(S.cues, viewTime() - S.subOffset) : -1;
    recomputeCompStats();
    renderCurrentCue(true);
    if (S.panelOpen) renderPanel();
    if (S.lang === 'ja' && LF.analyzeLines) {
      LF.analyzeLines(S.cues.map((c) => c.text), 'ja').then((lines) => {
        if (seq !== rawSeq || gen !== S.navGen) return;
        let changed = false;
        for (let i = 0; i < S.cues.length && i < lines.length; i++) {
          if (lines[i] && lines[i].length) {
            S.cues[i].tokens = lines[i];
            changed = true;
          }
        }
        if (changed) {
          recomputeCompStats();
          /* Update active cue in-place without clearing if active */
          if (S.cueIndex >= 0 && S.cues[S.cueIndex]) renderCurrentCue(true);
          if (S.panelOpen) renderPanel();
        }
      });
    } else {
      LF.enrichFrequencies(S.cues.flatMap((c) => c.tokens)).then((n) => {
        if (seq !== rawSeq || gen !== S.navGen) return;
        if (n) {
          recomputeCompStats();
          if (S.cueIndex >= 0 && S.cues[S.cueIndex]) renderCurrentCue(true);
          if (S.panelOpen) renderPanel();
        }
      });
    }
  }

  function saveSiteSoon(immediate, keyOverride) {
    if (!S.raw.length || !isContextValid()) return;
    /* Never persist temporary low-precision YouTube transcript/live fallbacks into cache,
       so reopening the video always fetches authoritative timedtext (json3/srv1). */
    if (isYouTube() && (S.source === 'youtube-transcript' || S.source === 'youtube-live' || S.source === 'live')) return;
    const now = Date.now();
    if (!immediate && now - S.lastSave < 10000) return;
    S.lastSave = now;
    const key = keyOverride || S.siteKey || siteKey();
    /* Taken now: the page may already show another video when storage answers. */
    const long = ['youtube-timedtext', 'youtube-transcript', 'file', 'speech'].includes(S.source);
    const rec = {
      schema: CACHE_SCHEMA,
      title: document.title.slice(0, 120),
      label: S.source === 'speech' ? speechLabel() : S.sourceLabel,
      lang: S.lang,
      source: S.source,
      lines: S.raw.slice(-(long ? 2400 : 500)),
      savedAt: now
    };
    if (S.source === 'youtube-timedtext') {
      rec.timingRank = S.yt.primaryTimingRank;
      rec.secondaryKey = S.yt.secondaryKey;
    }
    if (S.source === 'speech') {
      const live = S.speech.session;
      rec.speechRanges = S.speech.covered.map((r) => r.slice());
      if (live && live.heardAt > live.start) rec.speechRanges.push([live.start, live.heardAt]);
    }
    try {
      chrome.storage.local.get(['lf.siteSubs'], (got) => {
        if (!isContextValid() || chrome.runtime.lastError) return;
        const map = (got && got['lf.siteSubs']) || {};
        const previous = map[key];
        map[key] = rec;
        /* Older automatic caches can include inline edits without an edit marker. Keep their text in the backup. */
        const previousLines = previous?.previousLines ||
          (previous?.source === 'youtube-timedtext' && (previous.schema !== CACHE_SCHEMA || autoSecondary(previous)) ? previous.lines : null);
        if (previousLines) map[key].previousLines = previousLines;
        const keys = Object.keys(map).sort((a, b) => (map[b].savedAt || 0) - (map[a].savedAt || 0));
        keys.slice(12).forEach((k) => delete map[k]);
        chrome.storage.local.set({ 'lf.siteSubs': map });
      });
    } catch (e) {
      contextDead = true;
    }
  }

  /* Saved before the second line became a choice: its translations were added without asking.
     A few translated lines are the learner's own edits instead. */
  function autoSecondary(rec) {
    return rec.source === 'youtube-timedtext' && rec.secondaryKey == null &&
      rec.lines.filter((c) => c.translation).length > rec.lines.length / 2;
  }

  function restoreSiteSubs(gen) {
    const key = S.siteKey || siteKey();
    return new Promise((resolve) => {
      chrome.storage.local.get(['lf.siteSubs'], (got) => {
        if (gen !== S.navGen) return resolve(false);
        const map = (got && got['lf.siteSubs']) || {};
        const rec = map[key];
        /* Ignore stale or low-precision YouTube transcript/live caches so fresh timedtext (json3/srv1) always wins */
        const isFallbackYt = isYouTube() && rec && (rec.source === 'youtube-transcript' || rec.source === 'youtube-live' || rec.source === 'live');
        const isStaleYt = isYouTube() && rec && rec.schema !== CACHE_SCHEMA && rec.source !== 'file' && rec.source !== 'paste';
        if (rec && !isStaleYt && !isFallbackYt && rec.lines && rec.lines.length) {
          S.lang = rec.lang || S.lang;
          const chosen = rec.source === 'youtube-timedtext' && rec.secondaryKey;
          const plain = () => rec.lines.map((c) => Object.assign({}, c, { translation: '' }));
          const lines = autoSecondary(rec) ? plain() : rec.lines;
          S.primaryRaw = chosen ? plain() : lines.slice();
          S.secondaryRaw = chosen ? rec.lines.filter((c) => c.translation).map((c) => ({ start: c.start, end: c.end, text: c.translation })) : [];
          S.yt.secondaryKey = chosen || '';
          S.yt.primaryTimingRank = Number(rec.timingRank) || 0;
          setRaw(lines, { source: rec.source || 'saved', label: rec.source === 'speech' ? LF.t('上次识别的字幕 · {0} 句', rec.lines.length) : rec.label || (LF.t('已缓存字幕 · {0} 句', rec.lines.length)) });
          if (isYouTube()) setNativeHidden(true);
          S.speech.covered = rec.source === 'speech' && Array.isArray(rec.speechRanges) ? rec.speechRanges : [];
          toast(rec.source === 'speech' ? LF.t('已显示上次识别的字幕：{0} 句', rec.lines.length) : LF.t('已恢复缓存字幕：{0} 句', rec.lines.length), rec.source === 'speech' && canUseSpeech() ? { label: LF.t('继续识别'), run: startSpeech } : null);
          return resolve(true);
        }
        if (LF.data.settings.targetLang && LF.data.settings.targetLang !== S.lang) {
          S.lang = LF.data.settings.targetLang;
        }
        resolve(false);
      });
    });
  }

  /* ---------------------------------------------- Tier 2: Hardened Transcript */
  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function transcriptTime(s) {
    const m = String(s || '').trim().match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
    if (!m) return null;
    return m[3] ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
  }

  function transcriptPanel() {
    return (
      document.querySelector('ytd-engagement-panel-section-list-renderer[target-id*="transcript"]') ||
      document.querySelector('ytd-transcript-renderer')
    );
  }

  function closeTranscriptPanel() {
    const panel = transcriptPanel();
    if (panel) {
      /* Structural close button selector first (locale-independent) */
      const visBtn = panel.querySelector('#visibility-button button, ytd-engagement-panel-title-header-renderer #visibility-button button');
      if (visBtn) {
        visBtn.click();
        return;
      }
      const header = panel.querySelector('#header') || panel;
      const buttons = Array.from(header.querySelectorAll('button'));
      const ariaMatch = buttons.find((b) => /(关闭|Close|閉じる|Fermer|Schließen|Cerrar|닫기)/i.test((b.getAttribute('aria-label') || '').trim()));
      if (ariaMatch) {
        ariaMatch.click();
        return;
      }
      if (buttons.length) {
        buttons[buttons.length - 1].click();
        return;
      }
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }

  async function closeTranscriptAndWait() {
    for (let i = 0; i < 4; i++) {
      closeTranscriptPanel();
      await sleep(300);
      const panel = transcriptPanel();
      if (!panel || panel.getAttribute('visibility') !== 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED') return;
    }
  }

  async function readTranscript(gen) {
    const snapKey = siteKey();
    let section = document.querySelector('ytd-video-description-transcript-section-renderer');
    if (!section) {
      const exp = document.querySelector('#expand');
      if (exp) exp.click();
      await sleep(750);
      if (gen !== S.navGen || siteKey() !== snapKey) return null;
      section = document.querySelector('ytd-video-description-transcript-section-renderer');
    }
    if (!section) return null;
    const openPanel = transcriptPanel();
    if (openPanel && openPanel.getAttribute('visibility') === 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED') {
      await closeTranscriptAndWait();
    }
    if (gen !== S.navGen || siteKey() !== snapKey) return null;
    const btn = section.querySelector('button');
    if (!btn) return null;
    btn.click();
    let segs = [];
    for (let i = 0; i < 24; i++) {
      await sleep(250);
      if (gen !== S.navGen || siteKey() !== snapKey) {
        await closeTranscriptAndWait();
        return null;
      }
      const panel = transcriptPanel();
      const scope = panel || document;
      segs = Array.from(scope.querySelectorAll('transcript-segment-view-model, ytd-transcript-segment-renderer'));
      if (segs.length) break;
    }
    if (!segs.length) {
      await closeTranscriptAndWait();
      return null;
    }
    await sleep(500);
    if (gen !== S.navGen || siteKey() !== snapKey) {
      await closeTranscriptAndWait();
      return null;
    }
    const panel = transcriptPanel();
    segs = Array.from((panel || document).querySelectorAll('transcript-segment-view-model, ytd-transcript-segment-renderer'));
    const raw = [];
    segs.forEach((n) => {
      const tsEl = n.querySelector('.ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp');
      const textEl = n.querySelector('span[role="text"], .segment-text');
      const text = (textEl ? textEl.textContent : n.textContent || '').replace(/\s+/g, ' ').trim();
      const start = transcriptTime(tsEl ? tsEl.textContent : '');
      if (text && start != null) raw.push({ start: start, end: start + 4, text: text });
    });
    await closeTranscriptAndWait();
    if (!raw.length || gen !== S.navGen || siteKey() !== snapKey) return null;
    raw.sort((a, b) => a.start - b.start);
    /* Avoid stretching cues across long silence gaps: cap fallback duration at 8s */
    for (let i = 0; i < raw.length - 1; i++) {
      const gap = raw[i + 1].start - raw[i].start;
      raw[i].end = gap > 0 ? raw[i].start + Math.min(gap, 8) : raw[i].start + 1;
    }
    const hasManualTrack = S.yt.tracks.some((t) => (t.lang || '').toLowerCase().startsWith(S.lang) && t.kind !== 'asr');
    return LF.normalizeCues(hasManualTrack ? raw.flatMap((c) => LF.splitCueText(c.text, c.start, c.end, S.lang)) : raw);
  }

  function transcriptMatchesLang(raw) {
    const sample = raw.slice(0, 24).map((c) => c.text).join('');
    if (LF.langMeta(S.lang).script === 'japanese') return /[\u3040-\u30ff]/.test(sample);
    if (LF.isCJK(S.lang)) return /[\u3400-\u9fff\uac00-\ud7af]/.test(sample);
    return /[A-Za-z]/.test(sample);
  }

  async function useFullTranscript(manual, genArg) {
    if (!isYouTube() || S.transcriptLoading) return false;
    const gen = genArg != null ? genArg : S.navGen;
    S.transcriptLoading = true;
    try {
      const raw = await readTranscript(gen);
      if (gen !== S.navGen) return false;
      if (!raw || !raw.length) {
        if (manual) toast(LF.t('这个视频没有可读的转写文稿'));
        return false;
      }
      if (!transcriptMatchesLang(raw)) {
        if (manual) toast(LF.t('转写文稿语言不是{0}，请在轨道列表中切换', LF.langName(S.lang)));
        return false;
      }
      stopLive(true);
      S.primaryRaw = raw;
      setRaw(raw, { source: 'youtube-transcript', label: LF.t('YouTube 转写文稿 · {0} 句', raw.length) });
      setNativeHidden(true);
      saveSiteSoon(true);
      if (S.panelOpen) renderPanel();
      toast(LF.t('已载入 {0} 句转写字幕', raw.length));
      return true;
    } catch (e) {
      return false;
    } finally {
      S.transcriptLoading = false;
    }
  }

  async function loadYouTube() {
    if (!isYouTube()) {
      scanHtml5Tracks();
      if (!S.raw.length) toast(LF.t('这个按钮用于 YouTube；其他网站可加载 SRT/VTT 或开启页面 CC'));
      return;
    }
    await beginYouTube(false);
  }

  /* ------------------------------------------------- Tier 3: Hardened Live CC */
  let lastLivePoll = 0;

  function startLive(quiet) {
    if (S.live.on) return;
    if (isYouTube() && (S.noTargetSubs || (S.yt.tracks.length && !pickBestTrack(S.yt.tracks, S.lang)))) {
      showNoTargetSubs(true);
      return;
    }
    S.live.on = true;
    S.live.rejectedText = '';
    S.live.lastText = '';
    S.live.lastLines = [];
    S.live.current = null;
    S.live.emptySince = 0;
    S.live.lastPoll = 0;
    if (!S.raw.length) {
      S.source = 'live';
      S.sourceLabel = isYouTube() ? LF.t('YouTube 播放器字幕（实时）') : LF.t('跟随页面字幕（实时）');
    }
    if (!quiet) {
      toast(isYouTube() ? LF.t('正在跟随 YouTube 的 CC 字幕…') : LF.t('已开启跟随页面字幕：请打开网站自带的 CC 字幕'));
    }
    if (S.panelOpen) renderPanel();
  }

  function captionLines() {
    const win = document.querySelector('.ytp-caption-window-container');
    if (win) {
      const segs = Array.from(win.querySelectorAll('.ytp-caption-segment'))
        .map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (segs.length) return segs;
      const t = (win.textContent || '').replace(/\s+/g, ' ').trim();
      if (t) return [t];
    }
    const candidates = ['.player-timedtext-text-container', '.player-timedtext', '[data-uia="player-subtitle"]'];
    for (const sel of candidates) {
      const nodes = document.querySelectorAll(sel);
      if (!nodes.length) continue;
      const lines = Array.from(nodes)
        .map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (lines.length) return lines;
    }
    return [];
  }

  /* Deduplicate rolling 2-line YouTube ASR captions where line 2 shifts up to line 1
     (including when the rolled-up line grows by 1-2 characters in the same tick). */
  function deduplicateRollingText(lines) {
    if (!lines.length) return '';
    const prevLines = S.live.lastLines || [];
    const joiner = LF.isCJK(S.lang) ? '' : ' ';
    let effective = lines.slice();
    if (effective.length >= 2 && prevLines.length >= 1) {
      const prevTail = prevLines[prevLines.length - 1];
      if (prevTail) {
        if (effective[0] === prevTail || prevTail.endsWith(effective[0])) {
          effective = effective.slice(1);
        } else if (prevTail.length >= 4 && effective[0].startsWith(prevTail)) {
          const remainder = effective[0].slice(prevTail.length).trim();
          effective = remainder ? [remainder].concat(effective.slice(1)) : effective.slice(1);
        }
      }
    }
    let out = effective.join(joiner).trim();
    const prevFull = S.live.lastText || '';
    if (prevFull && out && out !== prevFull && !out.startsWith(prevFull)) {
      const maxOv = Math.min(prevFull.length, out.length);
      for (let len = maxOv; len >= 6; len--) {
        if (prevFull.endsWith(out.slice(0, len))) {
          out = out.slice(len).trim();
          break;
        }
      }
    }
    return out;
  }

  /* Strictly monotonic non-overlapping live cue insertion */
  function insertLiveCueMonotonic(cue) {
    let lo = 0;
    let hi = S.cues.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (S.cues[mid].start < cue.start) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && S.cues[lo - 1].end > cue.start) {
      S.cues[lo - 1].end = cue.start;
      if (S.cues[lo - 1].raw) S.cues[lo - 1].raw.end = cue.start;
    }
    if (lo < S.cues.length && cue.end > S.cues[lo].start) {
      cue.end = Math.max(cue.start + 0.1, S.cues[lo].start);
      if (cue.raw) cue.raw.end = cue.end;
    }
    S.cues.splice(lo, 0, cue);
    if (S.cues.length > 1600) S.cues.splice(0, S.cues.length - 1600);
    return lo;
  }

  function pushLiveCue(text, lines, now) {
    const tAdj = Math.max(0, now - S.subOffset);
    const cur = S.live.current;
    if (cur && cur.raw && cur.raw.text === text) {
      cur.end = Math.max(cur.end, tAdj + 0.9);
      if (cur.raw) cur.raw.end = cur.end;
      return;
    }
    /* Growing same cue in-place (ASR word-by-word growth), capped at 4.5s and maxLen */
    const maxLiveChars = (LF.data.settings && LF.data.settings.video && Number(LF.data.settings.video.maxCueChars)) || 26;
    if (
      cur &&
      (text.startsWith(cur.text) || cur.text.startsWith(text)) &&
      Math.abs(tAdj - cur.start) < 4.5 &&
      Array.from(text).length <= maxLiveChars
    ) {
      const bi = LF.splitBilingual(text, S.lang);
      cur.text = bi.text;
      cur.translation = bi.translation || '';
      cur.tokens = LF.line(bi.text, S.lang);
      cur.end = Math.max(cur.start + 0.6, tAdj + 0.9);
      if (cur.raw) {
        cur.raw.text = text;
        cur.raw.end = cur.end;
      }
      S.live.lastText = text;
      S.live.lastLines = lines.slice();
      renderCurrentCue(true);
      if (S.lang === 'ja' && LF.analyzeLines) {
        const snap = bi.text;
        const gen = S.navGen;
        LF.analyzeLines([snap], 'ja').then((res) => {
          if (gen === S.navGen && res && res[0] && cur.text === snap) {
            cur.tokens = res[0];
            renderCurrentCue(true);
          }
        });
      }
      return;
    }
    /* Close previous cue strictly at or before new cue's start */
    const newStart = Math.max(0, tAdj - 0.08);
    if (cur) {
      cur.end = Math.max(cur.start + 0.15, Math.min(cur.end, newStart));
      if (cur.raw) cur.raw.end = cur.end;
    }
    const bi = LF.splitBilingual(text, S.lang);
    const cue = {
      start: newStart,
      end: newStart + 2.4,
      text: bi.text,
      translation: bi.translation || '',
      tokens: LF.line(bi.text, S.lang)
    };
    cue.raw = { start: cue.start, end: cue.end, text: text, translation: cue.translation };
    S.raw.push(cue.raw);
    if (S.raw.length > 1600) S.raw.shift();
    S.live.current = cue;
    S.live.lastText = text;
    S.live.lastLines = lines.slice();
    const insertedIdx = insertLiveCueMonotonic(cue);
    setNativeHidden(true);
    const prev = S.cueIndex;
    S.cueIndex = insertedIdx;
    if (insertedIdx !== prev) {
      onCueChange(prev, insertedIdx);
      renderCurrentCue(true);
    }
    if (S.lang === 'ja' && LF.analyzeLines) {
      const snap = cue.text;
      const gen = S.navGen;
      LF.analyzeLines([snap], 'ja').then((res) => {
        if (gen === S.navGen && res && res[0] && cue.text === snap) {
          cue.tokens = res[0];
          if (S.cues[S.cueIndex] === cue) renderCurrentCue(true);
        }
      });
    }
    if (S.panelOpen) renderPanel();
    saveSiteSoon();
  }

  function pollLive() {
    if (!S.live.on || !S.video) return;
    const now = S.video.currentTime;
    const tAdj = Math.max(0, now - S.subOffset);
    const lines = captionLines();
    if (!lines.length) {
      /* 280ms grace debounce distinguishes brief YouTube DOM swap flickers from real silence */
      if (S.live.current) {
        if (!S.live.emptySince) S.live.emptySince = performance.now();
        if (performance.now() - S.live.emptySince >= 280) {
          S.live.current.end = Math.max(S.live.current.start + 0.25, tAdj);
          if (S.live.current.raw) S.live.current.raw.end = S.live.current.end;
          S.live.current = null;
          S.live.lastText = '';
          S.live.lastLines = [];
          S.live.emptySince = 0;
        }
      }
      return;
    }
    S.live.emptySince = 0;
    const fullText = lines.join(LF.isCJK(S.lang) ? '' : ' ').trim();
    if (fullText === S.live.lastText) {
      /* Keep active live cue alive as long as YouTube displays this exact caption */
      if (S.live.current) {
        S.live.current.end = Math.max(S.live.current.start + 0.6, tAdj + 0.9);
        if (S.live.current.raw) S.live.current.raw.end = S.live.current.end;
      }
      return;
    }
    const deduped = deduplicateRollingText(lines);
    if (!deduped) return;
    if (!isYouTube()) {
      pushLiveCue(deduped, lines, now);
      return;
    }
    /* The viewer can switch the player's captions at any time, so check each new line. */
    if (S.live.checking || fullText === S.live.rejectedText) return;
    S.live.checking = true;
    const gen = S.navGen;
    sendYtCmd('active-caption', {}, 800).then((active) => {
      S.live.checking = false;
      if (gen !== S.navGen || !S.live.on) return;
      if (active && !active.translated && isTargetLang(active.lang)) pushLiveCue(deduped, lines, now);
      else if (active) {
        S.live.rejectedText = fullText;
        S.live.current = null;
        setNativeHidden(false);
      }
    });
  }

  /* ------------------------------------------- On-device speech recognition */
  function canUseSpeech() {
    return S.lang === 'ja' && !!(LF.speech && LF.speech.supported());
  }

  async function startSpeech() {
    const sp = S.speech;
    if (sp.on || sp.starting || !S.video) return;
    const gen = S.navGen;
    sp.starting = true;
    if (S.panelOpen) renderPanel();
    let error = null;
    try {
      await LF.speech.prepare(S.lang, () => toast(LF.t('正在准备日语语音包，首次使用需要下载约 170 MB…')));
    } catch (e) {
      error = e;
    }
    sp.starting = false;
    if (gen !== S.navGen || !S.mounted) return;
    if (error) {
      toast(LF.t('无法识别语音：{0}', error.message || error));
      if (S.panelOpen) renderPanel();
      return;
    }
    const resume = S.source === 'speech' && S.raw.length > 0;
    const covered = resume ? sp.covered : [];
    const base = resume ? S.raw.slice() : [];
    stopLive(true);
    if (!resume) setRaw([], {});
    Object.assign(sp, { on: true, noSync: false, session: null, base: base, ended: [], covered: covered, edits: [], unsaved: false, video: S.video, key: S.siteKey || siteKey(), fails: 0, noTrack: 0 });
    S.source = 'speech';
    S.sourceLabel = LF.t('正在识别语音…');
    setNativeHidden(true);
    S.video.addEventListener('seeking', onSpeechSeek);
    S.video.addEventListener('emptied', onSpeechReload);
    sp.timer = setInterval(speechTick, 400);
    speechTick();
    applySync();
    toast(S.video.playbackRate > 1.25 ? LF.t('正在识别语音。倍速播放容易漏字，建议用 1 倍速') : LF.data.settings.video.syncSubtitles && canSync() ? LF.t('正在识别语音') : S.video.paused ? LF.t('播放视频即可开始识别') : LF.t('正在识别语音，字幕会比声音晚约 1 秒'));
    if (S.panelOpen) renderPanel();
  }

  function stopSpeech(message) {
    const sp = S.speech;
    if (!sp.on) return;
    stopSync((S.siteKey || siteKey()) === sp.key && siteKey() === sp.key && S.video === sp.video);
    endSpeechSession();
    sp.on = false;
    sp.seq++;
    clearInterval(sp.timer);
    showSyncStatus('');
    sp.video.removeEventListener('seeking', onSpeechSeek);
    sp.video.removeEventListener('emptied', onSpeechReload);
    if (S.source === 'speech') {
      S.sourceLabel = S.raw.length ? speechLabel() : LF.t('未加载字幕');
      if (S.raw.length) saveSiteSoon(true, sp.key);
      else S.source = '';
    }
    if (message) toast(message);
    if (S.panelOpen) renderPanel();
  }

  const speechLabel = () => LF.t('上次识别的字幕 · {0} 句', S.raw.length);

  /* Already heard, so replaying it shows the saved lines instead of listening again. */
  const speechCovers = (t) => knownUntil(t, S.speech.covered) > t;

  /* How far from t the lines are already there, or 0. */
  function knownUntil(t, saved) {
    const live = S.speech.session;
    const ranges = saved ? saved : live && live.heardAt > live.start ? S.speech.covered.concat([[live.start, live.heardAt]]) : S.speech.covered;
    /* Heard almost to the end is heard to the end: nothing is worth starting up for. */
    const until = (r) => (S.video && r[1] > S.video.duration - 2 ? Infinity : r[1] - 0.5);
    return ranges.reduce((end, r) => (t >= r[0] - 0.2 && t < until(r) ? Math.max(end, until(r)) : end), 0);
  }

  function onSpeechSeek(e) {
    if (e && S.sync && !e.isTrusted) return;
    /* A replay from memory leaves the real video, and so the recognizer, where it was. */
    if (!S.sync || S.syncSeek === 'far') endSpeechSession('seek');
  }

  /* The video was reloaded, at another quality for example: listen to its new sound. */
  function onSpeechReload() {
    endSpeechSession('reload');
  }

  /* --------------------------------------------------------- Synced subtitles */
  function canSync() {
    return !!(LF.timeshift && LF.timeshift.supported());
  }

  function applySync() {
    const enabled = !!LF.data.settings.video.syncSubtitles;
    if (!enabled) S.speech.noSync = false; // switching it off and on tries again
    const want = S.speech.on && enabled && !S.speech.noSync;
    /* A video that has never played has no picture to work with yet. */
    const v = S.video;
    /* Lines heard before are already in place; only new parts need the delay. */
    if (want && !S.sync && !speechCovers(v.currentTime) && v.played.length && v.readyState >= 2 &&
        !v.ended && !(v.duration - v.currentTime < 6)) startSync();
    else if (!want && S.sync) stopSync();
  }

  async function startSync() {
    if (!canSync()) {
      toast(LF.t('这个网页或浏览器不能用同步字幕'));
      LF.setSetting('video.syncSubtitles', false);
      return;
    }
    const failed = () => {
      if (S.sync === sync) S.sync = null;
      if (!S.mounted) return;
      showSyncStatus('');
      onPlayState(!S.video.paused);
      S.speech.noSync = true;
      toast(LF.t('这个视频不能用同步字幕，已恢复普通播放'));
    };
    const sync = LF.timeshift.create(S.video, {
      isAd: () => isYouTube() && isYouTubeAdShowing(),
      onPlayState: onPlayState,
      /* YouTube's own controls follow the delayed picture (see the end of yt-hook.js). */
      page: isYouTube(),
      onMoved: (kind) => {
        if (kind === 'none') return;
        S.syncSeek = kind;
        onSpeechSeek();
        onViewMoved();
      },
      knownUntil: knownUntil,
      onDeaf: onSpeechReload,
      onStatus: showSyncStatus,
      onFail: failed
    });
    S.sync = sync;
    try {
      await sync.start();
      if (S.sync === sync) showSpeech();
    } catch (e) {
      sync.stop();
      if (S.sync === sync) failed();
    }
  }

  function stopSync(sameVideo) {
    const sync = S.sync;
    if (!sync) return;
    S.sync = null;
    sync.stop(sameVideo);
    if (S.shadow && S.video) onPlayState(!S.video.paused);
  }

  function showSyncStatus(text) {
    const el = S.shadow && S.shadow.getElementById('sync-note');
    if (!el) return;
    if (text) el.textContent = text;
    el.classList.toggle('is-on', !!text);
  }

  /* Said once, when the first recognized line shows up late. */
  function showSyncHint() {
    if (S.sync || !canSync() || S.panelOpen || LF.data.settings.video.syncHintSeen) return;
    LF.setSetting('video.syncHintSeen', true);
    toast(LF.t('字幕会比声音晚约 1 秒'), [
      { label: LF.t('打开同步字幕'), run: () => LF.setSetting('video.syncSubtitles', true) },
      { label: LF.t('知道了'), run: () => {} }
    ], LF.t('因为要先听到声音，才能识别出文字。打开「同步字幕」可以对齐：先准备约 10 秒，然后自动播放，不会漏掉内容，但更耗电。'));
  }

  function endSpeechSession(why) {
    const sp = S.speech;
    const cur = sp.session;
    if (!cur) return;
    sp.session = null;
    sp.ended.push(cur);
    cur.close();
    /* Cut off in the middle of a line (a replay, or recording a card's audio): leave that line
       open, so it is heard again from its beginning instead of staying split in two. */
    const tail = cur.cues[cur.cues.length - 1];
    const cutOff = why !== 'caught-up' && why !== 'finished' && tail && !cur.final && cur.last - cur.heardAt < 1;
    const end = cutOff ? Math.max(cur.start, tail.start) : cur.last;
    if (end - cur.start < 0.5) return;
    /* Join stretches that touch, so the list stays short. */
    const merged = [];
    sp.covered.concat([[cur.start, end]]).sort((a, b) => a[0] - b[0]).forEach((r) => {
      const prev = merged[merged.length - 1];
      if (prev && r[0] <= prev[1] + 0.6) prev[1] = Math.max(prev[1], r[1]);
      else merged.push(r.slice());
    });
    sp.covered = merged;
  }

  function speechTick() {
    const sp = S.speech;
    const v = S.video;
    if (!sp.on || !v) return;
    if (!isContextValid() || v !== sp.video) return stopSpeech();
    /* Chrome may take a minute to finalize a stretch, so save along the way. */
    if (sp.unsaved && Date.now() - S.lastSave >= 10000) {
      sp.unsaved = false;
      saveSiteSoon(true, sp.key);
    }
    const ad = isYouTube() && isYouTubeAdShowing();
    if (!ad) applySync();
    if (!S.sync) showSyncStatus(!ad && !v.paused && !v.ended && v.readyState < 3 ? LF.timeshift.LOADING : '');
    if (sp.session) {
      if (ad) endSpeechSession('ad');
      else if (speechCovers(v.currentTime)) endSpeechSession('caught-up');
      else if (!v.seeking) sp.session.last = Math.max(sp.session.last, v.currentTime);
      return;
    }
    if (ad || v.paused || v.seeking || v.ended || v.readyState < 3 || speechCovers(v.currentTime)) return;
    try {
      sp.session = LF.speech.listen(v, S.lang, { onUpdate: showSpeech, onEnd: speechEnded });
    } catch (e) {
      return stopSpeech(LF.t('这个视频的声音受保护，无法识别'));
    }
    if (!sp.session && ++sp.noTrack > 12) stopSpeech(LF.t('这个视频没有可以识别的声音'));
  }

  function speechEnded(session) {
    const sp = S.speech;
    if (sp.session === session) endSpeechSession('finished');
    if (!sp.ended.includes(session)) return;
    /* Chrome ends a stretch by itself now and then; only repeated instant failures are fatal. */
    const broken = session.error && !['aborted', 'no-speech'].includes(session.error) && Date.now() - session.openedAt < 2000;
    sp.fails = broken ? sp.fails + 1 : 0;
    if (sp.on && sp.fails >= 3) stopSpeech(LF.t('语音识别没有启动成功，请稍后再试'));
  }

  /* Merge what was just heard into the subtitles, keeping unchanged lines (and the words the
     user is looking at) untouched. */
  let speechBusy = false;
  let speechDirty = false;
  async function showSpeech() {
    speechDirty = true;
    if (speechBusy) return;
    speechBusy = true;
    try {
      while (speechDirty) {
        speechDirty = false;
        await mergeSpeech();
        await sleep(200);
      }
    } finally {
      speechBusy = false;
    }
  }

  async function mergeSpeech() {
    const sp = S.speech;
    if (!sp.on || !S.shadow) return;
    const seq = sp.seq;
    const sessions = sp.ended.concat(sp.session || []);
    /* Whatever was heard later replaces older lines in the same stretch, once it has words. */
    const replaced = (c, later) => later.some((x) => x.cues.length && c.start >= x.start - 0.1 && c.start < x.heardAt);
    const heard = sp.base.filter((c) => !replaced(c, sessions))
      .concat(sessions.flatMap((x, i) => x.cues.filter((c) => !replaced(c, sessions.slice(i + 1)))));
    const raw = LF.normalizeCues(heard).map((c, i, all) => {
      /* Listening resumes half a second early; drop the words the previous line already has. */
      const prev = all[i - 1];
      if (!prev || !sessions.some((x) => x.cues[0] && x.cues[0].start === c.start && c.start - x.start < 1.5)) return c;
      let n = Math.min(prev.text.length, c.text.length - 1, 6);
      while (n > 0 && !prev.text.endsWith(c.text.slice(0, n))) n--;
      if (!n || prev.end < c.start - 0.5) return c;
      const cut = Object.assign({}, c, { text: c.text.slice(n) });
      if (c.wordTimes) cut.wordTimes = c.wordTimes.map((w) => [w[0], w[1] - n]).filter((w) => w[1] > 0);
      return cut;
    }).map((c) => {
      /* The user's own correction wins over anything recognized later. */
      const edit = sp.edits.findLast((e) => Math.abs(e.start - c.start) < 0.3);
      return edit ? { start: c.start, end: c.end, text: edit.text, translation: edit.translation } : c;
    });
    if (!raw.length) return;
    const id = (c) => c.start + '|' + c.text;
    const known = new Map(S.cues.map((c) => [id(c), c]));
    const fresh = raw.filter((c) => !known.has(id(c)));
    const prepared = LF.prepareCues(fresh, S.lang);
    const lines = LF.analyzeLines && fresh.length ? await LF.analyzeLines(prepared.map((c) => c.text), S.lang).catch(() => null) : null;
    if (!sp.on || seq !== sp.seq || !S.shadow) return;
    prepared.forEach((c, i) => {
      if (lines && lines[i] && lines[i].length) c.tokens = lines[i];
      known.set(id(fresh[i]), c);
    });
    const cues = raw.map((c) => Object.assign(known.get(id(c)), { end: c.end }));
    /* Recognition runs behind the voice: hold the newest line on screen while it grows. */
    const live = sp.session;
    if (live && live.cues.length && !S.sync) {
      const tail = cues[cues.length - 1];
      if (tail.start <= live.heardAt) tail.end = Math.max(tail.end, live.heardAt + 2);
    }
    const current = S.cues[S.cueIndex];
    rawSeq++;
    S.raw = raw;
    S.primaryRaw = raw;
    S.cues = cues;
    S.cueIndex = current ? cues.findIndex((c) => Math.abs(c.start - current.start) < 0.05) : -1;
    S.sourceLabel = LF.t('正在识别语音 · {0} 句', S.raw.length);
    if (cues[S.cueIndex] !== current) renderCurrentCue(true);
    if (live && live.cues.length) showSyncHint();
    sp.unsaved = true;
    if (!live || live.final) {
      recomputeCompStats();
      if (S.panelOpen && S.panelTab !== 'appearance') renderPanel();
    }
  }

  function stopLive(keepNativeHidden) {
    stopSpeech();
    S.live.on = false;
    S.live.current = null;
    S.live.lastText = '';
    S.live.lastLines = [];
    S.live.emptySince = 0;
    if (!keepNativeHidden) setNativeHidden(false);
    if (S.panelOpen) renderPanel();
  }

  function loadFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const cues = LF.parseSubs(String(reader.result || ''));
      if (!cues.length) {
        toast(LF.t('没有解析到字幕，请确认是 SRT / VTT。'));
        return;
      }
      stopLive(true);
      S.primaryRaw = cues;
      setRaw(cues, { source: 'file', label: LF.t('{0} · {1} 句', file.name, cues.length) });
      if (isYouTube()) setNativeHidden(true);
      saveSiteSoon(true);
      toast(LF.t('已加载 {0} 句字幕', cues.length));
    };
    reader.readAsText(file, 'utf-8');
  }

  /* --------------------------------------------------------------------- panel */
  function renderPanel() {
    const panel = S.shadow.getElementById('panel');
    if (!panel) return;
    const s = LF.data.settings;
    const comp = S.compStats;

    const fmtTrackLabel = (t) => {
      const base = t.name || t.lang;
      if (t.kind === 'asr' && !/自动生成|auto/i.test(base)) return LF.t('{0} · 自动生成', base);
      return base;
    };
    let tracksHtml = '';
    const primaryTracks = S.yt.tracks.filter((t) => isTargetLang(t.lang));
    if (isYouTube() && S.yt.tracks.length && (primaryTracks.length || S.raw.length)) {
      tracksHtml =
        (primaryTracks.length
          ? '<div class="lf-panel__label">' + LF.t('主字幕轨道（{0}）', LF.escapeHtml(LF.langName(S.lang))) + '</div>' +
        '<select class="lf-panel__select" data-yt-primary>' +
        primaryTracks.map((t) => {
          const k = trackKey(t);
          return '<option value="' + LF.escapeHtml(k) + '"' + (k === S.yt.primaryKey ? ' selected' : '') + '>' + LF.escapeHtml(fmtTrackLabel(t)) + '</option>';
        }).join('') +
        '</select>' : '') +
        '<div class="lf-panel__label">' + LF.t('副字幕轨道（双语对照）') + '</div>' +
        '<select class="lf-panel__select" data-yt-secondary><option value="">' + LF.t('不叠加副字幕') + '</option>' +
        S.yt.tracks.map((t) => {
          const k = trackKey(t);
          return '<option value="' + LF.escapeHtml(k) + '"' + (k === S.yt.secondaryKey ? ' selected' : '') + '>' + LF.escapeHtml(fmtTrackLabel(t)) + '</option>';
        }).join('') +
        '</select>';
    } else if (!isYouTube() && S.htmlTracks.length) {
      tracksHtml =
        '<div class="lf-panel__label">' + LF.t('HTML5 视频字幕轨') + '</div>' +
        '<select class="lf-panel__select" data-html-track>' +
        S.htmlTracks.map((t, i) => '<option value="' + i + '"' + (i === S.htmlTrackIdx ? ' selected' : '') + '>' + LF.escapeHtml(t.label || t.language || LF.t('轨道 {0}', i + 1)) + '</option>').join('') +
        '</select>';
    }

    const compHtml = comp
      ? '<div class="lf-panel__comp"><span>' + LF.t('理解度 {0}{1}% {2}</b>', '<b style="color:' + comp.rating.color + '">', comp.score, LF.escapeHtml(comp.rating.label)) + '</span><span>' + LF.t('适合学习 {0} 句 · 生词 {1} 个', comp.recommended, comp.unknown) + '</span></div>'
      : '';

    const tab = S.panelTab || 'tracks';
    const noCueNow = !(S.cueIndex >= 0 && S.cues[S.cueIndex]);
    const look = s.look.web;
    const swHtml = (attr, cur, list) =>
      '<div class="lf-panel__colors">' +
      list.map((c) => '<button type="button" class="lf-panel__swatch' + (cur.toLowerCase() === c.toLowerCase() ? ' is-on' : '') + '" data-' + attr + '="' + c + '" style="background:' + c + '" title="' + c + '"></button>').join('') +
      '<input type="color" class="lf-panel__color-input" data-' + attr + '-pick value="' + LF.escapeHtml(cur) + '" title="' + LF.t('自定义颜色') + '"></div>';

    let bodyHtml = '';
    const speechHtml = canUseSpeech() && (S.speech.on || !S.raw.length || S.source === 'speech')
      ? '<div class="lf-panel__label">' + LF.t('识别日语语音（试用）') + '</div>' +
        '<div class="lf-panel__row"><button class="lf-panel__btn" data-speech' + (S.speech.starting ? ' disabled' : '') + '>' +
        (S.speech.on ? LF.t('停止识别') : S.speech.starting ? LF.t('正在准备…') : S.raw.length ? LF.t('继续识别') : LF.t('开始识别')) + '</button></div>' +
        '<div class="lf-panel__hint" style="margin:6px 2px 10px">' + LF.t('边播放边生成字幕，会有听错的地方。识别在这台电脑上完成，声音不会上传。首次使用需要下载约 170 MB 语音包。') + '</div>' +
        (canSync() ? '<div class="lf-panel__toggle"><div>' + LF.t('同步字幕') + '<small>' + LF.t('让字幕和声音对齐。打开后先准备约 10 秒，然后自动播放，也更耗电。最近 1 分钟内的重播不用等') + '</small></div><label class="lf-switch"><input type="checkbox" data-set="video.syncSubtitles"' + (s.video.syncSubtitles ? ' checked' : '') + '><i></i></label></div>' : '')
      : '';
    if (tab === 'tracks') {
      bodyHtml =
        '<div class="lf-panel__src">' + LF.t('当前 <b>{0}</b>', LF.escapeHtml(S.sourceLabel)) + '</div>' +
        (S.noTargetSubs && !S.raw.length ? '<div class="lf-panel__hint" style="margin:8px 2px 10px" data-no-target>' + LF.t('其他语言和自动翻译的字幕与原话不同，不会用来学习。') + '</div>' : '') +
        speechHtml +
        compHtml +
        tracksHtml +
        '<div class="lf-panel__row" style="margin-top:8px">' +
        '<button class="lf-panel__btn lf-panel__btn--primary" data-file>' + LF.t('{0}加载字幕文件', LF.ui.rawIcon('upload')) + '</button>' +
        '<button class="lf-panel__btn" data-paste>' + LF.t('粘贴字幕') + '</button></div>' +
        '<div class="lf-panel__label">' + LF.t('视频字幕操作') + '</div>' +
        '<div class="lf-panel__row"><button class="lf-panel__btn" data-yt>' + LF.t('{0}重新载入字幕', LF.ui.rawIcon('cc')) + '</button>' +
        '<button class="lf-panel__btn" data-clear>' + LF.t('清除') + '</button></div>' +
        '<div class="lf-panel__toggle" style="margin-top:8px"><div>' + LF.t('跟随页面字幕') + '<small>' + (isYouTube() ? LF.t('无整段轨道时的实时 CC 回退模式') : LF.t('打开网站自带 CC，边看边抓取')) + '</small></div>' +
        '<label class="lf-switch"><input type="checkbox" data-live' + (S.live.on ? ' checked' : '') + '><i></i></label></div>' +
        '<div class="lf-panel__label">' + LF.t('字幕时间偏移') + ' <span style="color:var(--lf-text)">' + (S.subOffset > 0 ? '+' : '') + S.subOffset.toFixed(1) + 's</span></div>' +
        '<div class="lf-panel__row"><button class="lf-panel__btn" data-offset="-0.2">−0.2s</button><button class="lf-panel__btn" data-offset="-0.1">−0.1</button>' +
        '<button class="lf-panel__btn" data-offset="reset">' + LF.t('归零') + '</button><button class="lf-panel__btn" data-offset="0.1">+0.1</button><button class="lf-panel__btn" data-offset="0.2">+0.2s</button></div>';
    } else if (tab === 'appearance') {
      bodyHtml =
        ((noCueNow ? '<div class="lf-panel__notice">' + LF.t('当前视频画面暂无字幕，拖动滑块时将在视频上临时显示示例句便于实时预览。') + '</div>' : '') +
        LF.LOOK_SLIDERS.map(([key, name, min, max, step]) =>
          '<div class="lf-panel__slider"><div class="lf-panel__slider-top"><span>' + name + '</span><b data-val="' + key + '">' + LF.lookText(key, look[key]) + '</b></div>' +
          '<input class="lf-panel__range" type="range" data-range="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + look[key] + '"></div>').join('')) +
        '<div class="lf-panel__hint">' + LF.t('位置也可以直接拖动视频上的字幕来调。') + '</div>' +
        '<div class="lf-panel__label">' + LF.t('日文颜色') + '</div>' + swHtml('subcol', look.color, ['#ffffff', '#fff7d6', '#e8f4ff', '#ffd6e0', '#d6ffe9']) +
        '<div class="lf-panel__label">' + LF.t('译文颜色') + '</div>' + swHtml('seccol', look.translationColor, ['#e2ddf0', '#ffffff', '#ffdcb8', '#b8e0ff', '#c9d1df']) +
        '<div class="lf-panel__row" style="margin-top:11px">' +
        '<button class="lf-panel__btn" data-reset-pos>' + LF.t('恢复默认位置') + '</button>' +
        '<button class="lf-panel__btn" data-reset-appearance>' + LF.t('恢复默认外观') + '</button>' +
        '<button class="lf-panel__btn" data-open-settings="subtitles">' + LF.t('更多设置 →') + '</button></div>';
    } else {
      bodyHtml =
        '<div class="lf-panel__label">' + LF.t('学习显示') + '</div>' +
        '<div class="lf-panel__toggle"><div>' + LF.t('学习状态下划线') + '</div><label class="lf-switch"><input type="checkbox" data-set="display.marks"' + (s.display.marks ? ' checked' : '') + '><i></i></label></div>' +
        '<div class="lf-panel__toggle"><div>' + LF.t('生词着色') + '</div><label class="lf-switch"><input type="checkbox" data-set="display.tintWords"' + (s.display.tintWords ? ' checked' : '') + '><i></i></label></div>' +
        '<div class="lf-panel__toggle"><div>' + LF.t('显示双语副字幕') + '</div><label class="lf-switch"><input type="checkbox" data-set="showSecondary"' + (s.showSecondary !== false ? ' checked' : '') + '><i></i></label></div>' +
        '<div class="lf-panel__label">' + LF.t('振假名读音') + '</div>' +
        '<select class="lf-panel__select" data-select-set="display.furigana">' +
        [['unknown', LF.t('只显示生词')], ['all', LF.t('全部显示')], ['hover', LF.t('悬停显示')], ['none', LF.t('不显示')]].map((o) => '<option value="' + o[0] + '"' + ((s.display.furigana || 'unknown') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
        '</select>' +
        '<div class="lf-panel__label">' + LF.t('播放与交互') + '</div>' +
        [['stop', LF.t('自动暂停'), LF.PRACTICE_STOPS], ['text', LF.t('字幕什么时候显示'), LF.PRACTICE_TEXT]].map(([key, name, list]) =>
          '<label class="lf-panel__label" for="practice-' + key + '">' + name + '</label>' +
          '<select class="lf-panel__select" id="practice-' + key + '" data-select-set="practice.' + key + '">' +
          list.map(([id, text]) => '<option value="' + id + '"' + (s.practice[key] === id ? ' selected' : '') + '>' + text + '</option>').join('') +
          '</select>').join('') +
        (isYouTube() ? '<label class="lf-panel__label" for="video-lookup-trigger">' + LF.t('字幕查词方式') + '</label>' +
        '<select class="lf-panel__select" id="video-lookup-trigger" data-select-set="dictionary.videoLookupTrigger">' +
        '<option value="click">' + LF.t('点击查词（默认）') + '</option><option value="hover"' + (LF.videoLookupTrigger() === 'hover' ? ' selected' : '') + '>' + LF.t('悬停查词') + '</option></select>' :
        '<div class="lf-panel__toggle"><div>' + LF.t('悬停查词') + '</div><label class="lf-switch"><input type="checkbox" data-set="web.hoverLookup"' + (s.web.hoverLookup ? ' checked' : '') + '><i></i></label></div>') +
        '<div class="lf-panel__toggle"><div>' + LF.t('鼠标停在日文上时暂停') + '</div><label class="lf-switch"><input type="checkbox" data-set="video.pause.onText"' + (s.video.pause.onText ? ' checked' : '') + '><i></i></label></div>' +
        '<label class="lf-panel__label" for="toolbar-mode">' + LF.t('视频上的工具栏') + '</label>' +
        '<select class="lf-panel__select" id="toolbar-mode" data-select-set="video.toolbar">' +
        [['auto', LF.t('播放时自动隐藏')], ['always', LF.t('一直显示')], ['hidden', LF.t('不显示（可从浏览器右上角的图标打开）')]].map((o) => '<option value="' + o[0] + '"' + (toolbarMode() === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
        '</select>' +
        '<div class="lf-panel__label">' + LF.t('快捷键') + '</div>' +
        '<div class="lf-panel__hint">' + LF.t('Alt + ←/→ 切句 · Alt + R 重播 · Alt + L 循环 · Alt + E 编辑 · Alt + B 双语 · Alt + S 显隐 · Alt + Q 制卡 · Esc 关闭卡片') + '</div>';
    }

    panel.innerHTML =
      '<div class="lf-panel__head"><span class="lf-panel__title">' + LF.t('Tsumugu 快捷设置') + '</span><button class="lf-panel__x" data-close title="' + LF.t('关闭') + '">×</button></div>' +
      '<div class="lf-panel__tabs">' +
      '<button type="button" class="lf-panel__tab' + (tab === 'tracks' ? ' is-on' : '') + '" data-ptab="tracks">' + LF.t('字幕轨道') + '</button>' +
      '<button type="button" class="lf-panel__tab' + (tab === 'appearance' ? ' is-on' : '') + '" data-ptab="appearance">' + LF.t('字幕外观') + '</button>' +
      '<button type="button" class="lf-panel__tab' + (tab === 'study' ? ' is-on' : '') + '" data-ptab="study">' + LF.t('播放学习') + '</button>' +
      '</div>' +
      bodyHtml +
      '<div class="lf-panel__foot"><span class="lf-panel__link" data-open-settings="">' + LF.t('全部设置') + '</span><span class="lf-panel__link" data-player>' + LF.t('打开播放器 →') + '</span></div>';

    panel.querySelector('[data-close]').addEventListener('click', togglePanel);
    panel.querySelectorAll('[data-ptab]').forEach((b) => {
      b.addEventListener('click', () => {
        S.panelTab = b.dataset.ptab;
        renderPanel();
        if (S.panelTab === 'appearance') showAppearancePreviewCueIfEmpty();
      });
    });
    panel.querySelectorAll('[data-open-settings]').forEach((el) => {
      el.addEventListener('click', () => {
        const hash = el.dataset.openSettings ? '#' + el.dataset.openSettings : '';
        chrome.runtime.sendMessage({ type: 'lf-open-page', page: 'pages/settings/index.html' + hash });
      });
    });

    const fileBtn = panel.querySelector('[data-file]');
    if (fileBtn) fileBtn.addEventListener('click', () => S.shadow.getElementById('file').click());
    const pasteBtn = panel.querySelector('[data-paste]');
    if (pasteBtn) pasteBtn.addEventListener('click', openPaste);
    const speechBtn = panel.querySelector('[data-speech]');
    if (speechBtn) speechBtn.addEventListener('click', () => (S.speech.on ? stopSpeech(LF.t('已停止识别，字幕已保存')) : startSpeech()));
    const ytBtn = panel.querySelector('[data-yt]');
    if (ytBtn) ytBtn.addEventListener('click', loadYouTube);
    const clearBtn = panel.querySelector('[data-clear]');
    if (clearBtn) clearBtn.addEventListener('click', () => {
      stopLive();
      S.raw = [];
      S.primaryRaw = [];
      S.secondaryRaw = [];
      S.yt.secondaryKey = '';
      S.cues = [];
      S.cueIndex = -1;
      S.compStats = null;
      S.sourceLabel = LF.t('未加载字幕');
      renderCurrentCue(true);
      renderPanel();
      chrome.storage.local.get(['lf.siteSubs'], (got) => {
        const map = (got && got['lf.siteSubs']) || {};
        delete map[S.siteKey];
        chrome.storage.local.set({ 'lf.siteSubs': map });
      });
      toast(LF.t('已清除本页字幕'));
    });

    /* Live appearance sliders & color pickers — instant update with debounced persistence */
    let saveTimer = null;
    const saveLook = (key, val) => {
      LF.data.settings.look.web[key] = val;
      applyOverlayVisualSettings();
      showAppearancePreviewCueIfEmpty();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { LF.save('settings'); }, 120);
    };
    panel.querySelectorAll('[data-range]').forEach((inp) => {
      const key = inp.dataset.range;
      inp.addEventListener('input', () => {
        const val = Number(inp.value);
        panel.querySelector('[data-val="' + key + '"]').textContent = LF.lookText(key, val);
        saveLook(key, val);
      });
    });
    panel.querySelectorAll('[data-subcol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        saveLook('color', btn.dataset.subcol);
        panel.querySelectorAll('[data-subcol]').forEach((x) => x.classList.toggle('is-on', x === btn));
        const pick = panel.querySelector('[data-subcol-pick]');
        if (pick) pick.value = btn.dataset.subcol;
      });
    });
    const subColPick = panel.querySelector('[data-subcol-pick]');
    if (subColPick) subColPick.addEventListener('input', () => saveLook('color', subColPick.value));
    panel.querySelectorAll('[data-seccol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        saveLook('translationColor', btn.dataset.seccol);
        panel.querySelectorAll('[data-seccol]').forEach((x) => x.classList.toggle('is-on', x === btn));
        const pick = panel.querySelector('[data-seccol-pick]');
        if (pick) pick.value = btn.dataset.seccol;
      });
    });
    const secColPick = panel.querySelector('[data-seccol-pick]');
    if (secColPick) secColPick.addEventListener('input', () => saveLook('translationColor', secColPick.value));
    const resetPosBtn = panel.querySelector('[data-reset-pos]');
    if (resetPosBtn) {
      resetPosBtn.addEventListener('click', async () => {
        LF.resetLook(LF.data.settings.look.web, ['bottom', 'shift']);
        await LF.save('settings');
        applyOverlayVisualSettings();
        renderPanel();
        toast(LF.t('已恢复默认字幕位置'));
      });
    }
    const resetAppBtn = panel.querySelector('[data-reset-appearance]');
    if (resetAppBtn) {
      resetAppBtn.addEventListener('click', async () => {
        LF.resetLook(LF.data.settings.look.web);
        await LF.save('settings');
        applyOverlayVisualSettings();
        renderPanel();
        toast(LF.t('已恢复默认字幕外观'));
      });
    }
    panel.querySelectorAll('[data-select-set]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        await LF.setSetting(sel.dataset.selectSet, sel.value);
        applyOverlayVisualSettings();
      });
    });

    const ytPri = panel.querySelector('[data-yt-primary]');
    if (ytPri) {
      ytPri.addEventListener('change', async () => {
        const tr = S.yt.tracks.find((x) => trackKey(x) === ytPri.value);
        if (!tr) return;
        S.yt.primaryKey = ytPri.value;
        toast(LF.t('正在切换字幕轨：{0}…', tr.name || tr.lang));
        const res = await loadYouTubeTrack(tr, S.navGen, false);
        if (res && res.cues.length) {
          applyYouTubePrimary(res.cues, res.cap, S.navGen);
          toast(LF.t('已切换：{0}（{1} 句）', tr.name || tr.lang, res.cues.length));
        } else {
          toast(LF.t('该轨道暂未获取到数据，请稍后重试'));
        }
      });
    }
    const ytSec = panel.querySelector('[data-yt-secondary]');
    if (ytSec) {
      ytSec.addEventListener('change', async () => {
        if (!ytSec.value) {
          applyYouTubeSecondary([], null, S.navGen);
          toast(LF.t('已关闭副字幕轨道'));
          return;
        }
        const tr = S.yt.tracks.find((x) => trackKey(x) === ytSec.value);
        if (!tr) return;
        toast(LF.t('正在加载副字幕：{0}…', tr.name || tr.lang));
        const res = await loadYouTubeTrack(tr, S.navGen, true);
        if (res && res.cues.length) {
          applyYouTubeSecondary(res.cues, tr, S.navGen);
          if (LF.data.settings.showSecondary === false) LF.setSetting('showSecondary', true).then(() => renderCurrentCue(true));
          toast(LF.t('已叠加副字幕：{0}', tr.name || tr.lang));
        } else {
          toast(LF.t('未能加载该副字幕轨道'));
        }
        const pri = S.yt.tracks.find((x) => trackKey(x) === S.yt.primaryKey);
        if (pri) sendYtCmd('select-track', { lang: pri.lang, kind: pri.kind || '', vssId: pri.vssId || '', ensureCC: false });
      });
    }
    const htmlTr = panel.querySelector('[data-html-track]');
    if (htmlTr) {
      htmlTr.addEventListener('change', () => {
        loadHtml5Track(Number(htmlTr.value));
        toast(LF.t('已切换网页字幕轨'));
      });
    }

    const liveEl = panel.querySelector('[data-live]');
    if (liveEl) {
      liveEl.addEventListener('change', (e) => {
        if (e.target.checked) startLive();
        else stopLive();
        renderPanel();
      });
    }
    panel.querySelectorAll('[data-set]').forEach((input) => {
      input.addEventListener('change', async () => {
        const path = input.dataset.set;
        const value = input.checked;
        await LF.setSetting(path, value);
        if (path === 'showSecondary') {
          S.shadow.getElementById('sub-line').dataset.cue = '';
        }
        applyOverlayVisualSettings();
        renderCurrentCue(true);
        if (path === 'video.syncSubtitles' && value && !S.sync) {
          if (S.source === 'speech' && speechCovers(S.video.currentTime)) toast(LF.t('这一段已经识别过，字幕本来就是对齐的'));
          if (!S.speech.on && canUseSpeech() && (S.source === 'speech' || !S.raw.length)) startSpeech();
        }
      });
    });
    panel.querySelectorAll('[data-offset]').forEach((b) => {
      b.addEventListener('click', async () => {
        S.subOffset = b.dataset.offset === 'reset' ? 0 : Math.round((S.subOffset + Number(b.dataset.offset)) * 10) / 10;
        await LF.setSetting('subtitleOffset', S.subOffset);
        renderCurrentCue(true);
        renderPanel();
      });
    });
    const playerLink = panel.querySelector('[data-player]');
    if (playerLink) {
      playerLink.addEventListener('click', () => {
        const url = chrome.runtime.getURL('pages/player/index.html');
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.click();
      });
    }
  }

  function togglePanel() {
    S.panelOpen = !S.panelOpen;
    if (S.panelOpen) renderPanel();
    else {
      const line = S.shadow && S.shadow.getElementById('sub-line');
      if (line && line.dataset.cue === '__appearance_preview__') {
        line.dataset.cue = '';
        renderCurrentCue(true);
      }
    }
    S.shadow.getElementById('panel').classList.toggle('is-open', S.panelOpen);
    S.shadow.getElementById('bar').classList.toggle('is-open', S.panelOpen);
  }

  function openPaste() {
    const back = document.createElement('div');
    back.className = 'lf-modal-back';
    back.innerHTML =
      '<div class="lf-modal"><h3>' + LF.t('粘贴字幕') + '</h3><p>' + LF.t('支持 SRT / WebVTT，也可以直接粘贴纯文本台词（会自动按行分句）。') + '</p>' +
      '<textarea class="lf-textarea" data-ta placeholder="1&#10;00:00:01,000 --> 00:00:03,500&#10;今日はちょっと疲れたな。"></textarea>' +
      '<div class="lf-modal__row"><button class="lf-modal__btn" data-cancel>' + LF.t('取消') + '</button><button class="lf-modal__btn lf-modal__btn--primary" data-ok>' + LF.t('加载') + '</button></div></div>';
    S.layer.appendChild(back);
    back.querySelector('[data-ta]').focus();
    back.querySelector('[data-cancel]').addEventListener('click', () => back.remove());
    back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
    back.querySelector('[data-ok]').addEventListener('click', () => {
      const text = back.querySelector('[data-ta]').value;
      let cues = LF.parseSubs(text);
      if (!cues.length && text.trim()) {
        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        const dur = S.video ? S.video.duration : lines.length * 4;
        const step = (dur || lines.length * 4) / Math.max(1, lines.length);
        cues = lines.map((l, i) => ({ start: i * step, end: (i + 1) * step, text: l }));
      }
      if (!cues.length) { toast(LF.t('没有可用的字幕')); return; }
      stopLive(true);
      S.primaryRaw = cues;
      setRaw(cues, { source: 'paste', label: LF.t('粘贴的字幕 · {0} 句', cues.length) });
      saveSiteSoon(true);
      back.remove();
      toast(LF.t('已加载 {0} 句字幕', cues.length));
    });
  }

  /* ------------------------------------------------------------------------ UI */
  function toggleSubs() {
    S.showSubs = !S.showSubs;
    if (!S.shadow) return;
    S.shadow.getElementById('b-cc').classList.toggle('is-on', S.showSubs);
    S.shadow.getElementById('subs').classList.toggle('is-off', !S.showSubs);
  }

  function bindUI() {
    const sh = S.shadow;
    sh.getElementById('file').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) loadFile(f);
      e.target.value = '';
    });
    sh.getElementById('b-logo').addEventListener('click', togglePanel);
    sh.getElementById('b-panel').addEventListener('click', togglePanel);
    sh.getElementById('b-collapse').addEventListener('click', () => {
      S.collapsed = true;
      sh.getElementById('bar').classList.add('is-hidden');
      sh.getElementById('launcher').classList.add('is-on');
    });
    sh.getElementById('launcher-hide').addEventListener('click', async (e) => {
      e.stopPropagation();
      await LF.setSetting('video.toolbar', 'hidden');
      applyOverlayVisualSettings();
      toast(LF.t('工具栏已隐藏。想再打开，点浏览器右上角的 Tsumugu 图标'));
    });
    sh.getElementById('launcher').addEventListener('click', () => {
      S.collapsed = false;
      sh.getElementById('bar').classList.remove('is-hidden');
      sh.getElementById('launcher').classList.remove('is-on');
    });
    sh.getElementById('b-cc').addEventListener('click', toggleSubs);
    sh.getElementById('b-play').addEventListener('click', () => {
      if (!S.video) return;
      if (viewPaused()) viewPlay(); else viewPause();
    });
    sh.getElementById('b-prev').addEventListener('click', () => stepCue(-1));
    sh.getElementById('b-next').addEventListener('click', () => stepCue(1));
    sh.getElementById('b-replay').addEventListener('click', replayLine);
    sh.getElementById('b-loop').addEventListener('click', () => {
      S.loopLine = !S.loopLine;
      sh.getElementById('b-loop').classList.toggle('is-on', S.loopLine);
      toast(S.loopLine ? LF.t('循环当前这句') : LF.t('已关闭逐句循环'));
    });
    sh.getElementById('b-edit').addEventListener('click', editCurrentCue);
    sh.getElementById('b-speed').addEventListener('change', (e) => {
      if (S.video) S.video.playbackRate = Number(e.target.value);
    });
    sh.getElementById('b-stop').addEventListener('change', async (e) => {
      await LF.setSetting('practice.stop', e.target.value);
      if (S.panelOpen) renderPanel();
      toast(LF.practiceName(LF.PRACTICE_STOPS, e.target.value));
    });

    const subBox = sh.getElementById('sub-box');
    LF.ui.bindSubtitleDrag(subBox, sh.getElementById('sub-drag'), {
      look: () => LF.data.settings.look.web,
      area: () => S.frame && S.frame.getBoundingClientRect(),
      clamp: clampSubtitleCoords,
      setDragging: (on) => {
        S.draggingSub = on;
        if (on) S.subtitleLookup.dragStarted();
      },
      place: (at) => {
        const subsEl = sh.getElementById('subs');
        subsEl.style.bottom = at.y + '%';
        subsEl.style.transform = at.x ? 'translateX(' + at.x + '%)' : '';
      },
      onMove: (at, offsetText) => {
        if (!S.panelOpen || S.panelTab !== 'appearance') return;
        const panel = sh.getElementById('panel');
        panel.querySelector('[data-range="bottom"]').value = String(at.y);
        panel.querySelector('[data-val="bottom"]').textContent = at.y + '%';
        panel.querySelector('[data-range="shift"]').value = String(at.x);
        panel.querySelector('[data-val="shift"]').textContent = offsetText;
      },
      onReset: () => {
        applyOverlayVisualSettings();
        if (S.panelOpen && S.panelTab === 'appearance') renderPanel();
      },
      toast
    });
    const line = sh.getElementById('sub-line');
    S.subtitleLookup = LF.ui.bindVideoLookup(line, subBox, {
      container: S.layer,
      context: lookupContext,
      trigger: isYouTube() ? LF.videoLookupTrigger : () => LF.getSetting('web.hoverLookup') ? 'hover' : 'click',
      manualAudio: isYouTube(),
      getCue: () => S.cues[S.cueIndex],
      isDragging: () => S.draggingSub,
      isPlaying: () => !!S.video && !viewPaused(),
      pause: () => S.video && viewPause(),
      play: () => S.video && viewPlay().catch(() => {})
    });
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('webkitfullscreenchange', onFullscreen);
  }

  function onFullscreen() {
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (!S.host) return;
    if (S.sync && fs === S.video) {
      S.speech.noSync = true;
      stopSync();
      toast(LF.t('这种全屏方式不能用同步字幕，已恢复普通播放'));
    }
    if (fs) {
      if (S.host.parentNode !== fs) fs.appendChild(S.host);
    } else if (S.host.parentNode !== document.documentElement) {
      document.documentElement.appendChild(S.host);
    }
    placeFrame();
    S.subtitleLookup?.reposition();
  }

  function stepCue(dir) {
    if (!S.cues.length || !S.video) return;
    const t = viewTime() - S.subOffset;
    const i = LF.findCue(S.cues, t);
    let target;
    if (dir < 0) {
      if (i >= 0) target = t - S.cues[i].start < 1.0 ? i - 1 : i;
      else target = S.cues.filter((c) => c.start < t).length - 1;
      if (target < 0) target = 0;
    } else {
      target = i >= 0 ? i + 1 : S.cues.findIndex((c) => c.start > t);
      if (target < 0) target = S.cues.length - 1;
    }
    const cue = S.cues[Math.max(0, Math.min(S.cues.length - 1, target))];
    if (cue) {
      viewSeek(cue.start + S.subOffset + 0.01);
      S.firedBefore.clear();
      S.firedAfter.clear();
      renderCurrentCue(true);
    }
  }

  function replayLine() {
    if (!S.video) return;
    let cue = S.cues[S.cueIndex];
    if (!cue) {
      const t = viewTime() - S.subOffset;
      const before = S.cues.filter((c) => c.start <= t);
      cue = before[before.length - 1];
    }
    if (!cue) return;
    viewSeek(cue.start + S.subOffset + 0.01);
    viewPlay();
    renderCurrentCue(true);
  }

  /* ------------------------------------------------------------------- events */
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg) return;
    if (msg.type === 'lf-ping') {
      sendResponse({ ok: !!S.mounted, hasVideo: !!S.video, cues: S.cues.length, source: S.source });
      return true;
    }
    if (msg.type === 'lf-command') {
      if (msg.command === 'toggle-subtitles') {
        toggleSubs();
      } else if (msg.command === 'replay-line') {
        replayLine();
      } else if (msg.command === 'create-card') {
        const lookup = S.subtitleLookup?.current;
        const cue = lookup?.cue || S.cues[S.cueIndex];
        const tok = lookup?.token || (cue && cue.tokens.find((t) => t.isWord && !t.grammar && t.status === LF.STATUS.UNKNOWN));
        if (tok) {
          (async () => {
            const media = LF.anki && LF.anki.captureMedia
              ? await LF.anki.captureMedia({ frame: captureFrame, video: S.video, clip: syncClip(), cue: cue, offset: S.subOffset, toast: toast })
              : {};
            const term = tok.base && tok.base !== tok.surface ? tok.base : tok.surface;
            const picked = await Promise.race([
              LF.cardMeaning(term, tok.reading, tok.meaning),
              new Promise((r) => setTimeout(() => r({ meaning: tok.meaning, reading: tok.reading }), 700))
            ]);
            await LF.createCard({
              key: tok.key, word: tok.surface, base: tok.base || tok.surface,
              reading: picked.reading, meaning: picked.meaning, pos: tok.pos || '', freq: tok.freq,
              sentence: cue ? cue.text : '', translation: cue ? cue.translation : '',
              lang: S.lang, source: cardSource(), anki: media
            });
            toast(LF.t('已创建卡片：{0}', tok.surface));
            refreshTokens();
          })();
        }
      }
      sendResponse({ ok: true });
      return true;
    }
  });

  window.addEventListener('lf-change', (e) => {
    if (!S.mounted) return;
    if (e.detail && e.detail.what === 'language') {
      /* Everything on the video is drawn again in the new language. */
      unmountOverlay();
      startOverlayBoot();
      return;
    }
    if (e.detail && e.detail.what === 'settings') {
      const s = LF.data.settings;
      S.subtitleLookup?.syncMode();
      const trigger = S.shadow.getElementById('video-lookup-trigger');
      if (trigger) trigger.value = LF.videoLookupTrigger();
      S.showSubs = s.video.showSubtitles;
      applySync();
      S.subOffset = Number(s.subtitleOffset) || 0;
      applyOverlayVisualSettings();
      S.shadow.getElementById('b-stop').value = s.practice.stop;
      if (S.stopRule !== s.practice.stop) {
        S.stopRule = s.practice.stop;
        S.firedBefore.clear();
        S.firedAfter.clear();
      }
      if (s.targetLang && s.targetLang !== S.lang) {
        S.lang = s.targetLang;
        S.cues = LF.prepareCues(S.raw, S.lang);
        S.cueIndex = S.video ? LF.findCue(S.cues, viewTime() - S.subOffset) : -1;
        renderCurrentCue(true);
      } else {
        renderCurrentCue(true);
      }
    } else {
      refreshTokens();
    }
  });

  window.addEventListener('pagehide', () => saveSiteSoon(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveSiteSoon(); });

  /* SPA navigation with strict navGen race protection & clean watch-page lifecycle */
  let lastYtHref = location.href;
  function onYouTubeNavigate() {
    if (!isYouTube()) return;
    lastYtHref = location.href;
    if (!isContextValid()) {
      teardownOrphaned();
      return;
    }
    if (!isYouTubeWatchPage()) {
      if (S.mounted || S.mounting) unmountOverlay();
      stopPolling();
      S.siteKey = siteKey();
      return;
    }
    if (!S.mounted) {
      startOverlayBoot();
      return;
    }
    const key = siteKey();
    if (key === S.siteKey) return;
    S.siteKey = key;
    S.navGen++;
    const gen = S.navGen;
    clearTimeout(S.yt.timer);
    clearTimeout(S.resumeTimer);
    S.subtitleLookup?.close(false);
    stopLive();
    S.raw = [];
    S.primaryRaw = [];
    S.secondaryRaw = [];
    S.cues = [];
    S.cueIndex = -1;
    S.autoPaused = false;
    S.stoppedAt = -1;
    S.compStats = null;
    S.yt.tracks = [];
    S.noTargetSubs = false;
    S.yt.primaryKey = '';
    S.yt.primaryTimingRank = 0;
    S.yt.secondaryKey = '';
    S.yt.videoId = currentYouTubeVideoId();
    S.source = '';
    S.sourceLabel = LF.t('正在检测字幕…');
    setNativeHidden(false);
    renderCurrentCue(true);
    if (S.panelOpen) renderPanel();
    restoreSiteSubs(gen).then((restored) => {
      if (gen !== S.navGen || !S.mounted) return;
      if (!restored) setTimeout(() => { if (gen === S.navGen && S.mounted) beginYouTube(true); }, 700);
      else fetchYouTubeTracksWithRetry(gen);
    });
  }
  document.addEventListener('yt-navigate-finish', onYouTubeNavigate);
  document.addEventListener('yt-page-data-updated', () => setTimeout(onYouTubeNavigate, 350));
  window.addEventListener('yt-navigate-finish', onYouTubeNavigate);
  window.addEventListener('yt-page-data-updated', () => setTimeout(onYouTubeNavigate, 350));
  window.addEventListener('popstate', () => { if (isYouTube()) setTimeout(onYouTubeNavigate, 180); });
  if (isYouTube()) {
    try {
      if (window.navigation && typeof window.navigation.addEventListener === 'function') {
        window.navigation.addEventListener('navigatesuccess', () => setTimeout(onYouTubeNavigate, 120));
      }
    } catch (e) {}
    /* Lightweight <title> observer catches silent YouTube SPA URL transitions with zero idle polling */
    const titleEl = document.querySelector('title');
    if (titleEl) {
      const titleObs = new MutationObserver(() => {
        if (location.href !== lastYtHref) onYouTubeNavigate();
      });
      titleObs.observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
  }

  /* Keyboard shortcuts */
  document.addEventListener('keydown', (e) => {
    if (!S.mounted) return;
    if (e.key === 'Escape') {
      if (S.subtitleLookup?.current) e.preventDefault();
      else if (S.panelOpen) togglePanel();
      S.subtitleLookup?.close();
      return;
    }
    if (!e.altKey || e.metaKey || e.ctrlKey) return;
    const el = e.target;
    const tag = el && el.tagName ? el.tagName : '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (el && el.isContentEditable)) return;
    /* With Alt held a Mac types another character, so go by the key itself. */
    const hit = (c) => e.code === 'Key' + c || e.key.toUpperCase() === c;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepCue(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepCue(1);
    } else if (hit('R')) {
      e.preventDefault();
      replayLine();
    } else if (hit('L')) {
      e.preventDefault();
      S.loopLine = !S.loopLine;
      S.shadow.getElementById('b-loop')?.classList.toggle('is-on', S.loopLine);
      toast(S.loopLine ? LF.t('循环当前这句') : LF.t('已关闭逐句循环'));
    } else if (hit('E')) {
      e.preventDefault();
      editCurrentCue();
    } else if (hit('B')) {
      e.preventDefault();
      const next = LF.data.settings.showSecondary === false;
      LF.setSetting('showSecondary', next).then(() => {
        S.shadow.getElementById('sub-line').dataset.cue = '';
        renderCurrentCue(true);
        toast(next ? LF.t('已显示双语副字幕') : LF.t('已隐藏双语副字幕'));
      });
    }
  });

  window.addEventListener('resize', placeFrame);
  window.addEventListener('scroll', placeFrame, { passive: true });

  /* On-demand boot:
     - On YouTube: ONLY boot & poll on actual watch/shorts/live/embed pages (never on
       homepage, search results, feeds, or thumbnail hover previews). SPA navigation
       listeners above activate automatically when entering a watch page and unmount
       cleanly when leaving.
     - On other sites: boot when a <video> is present or inserted via MutationObserver. */
  let pollTimer = null;
  let settingsLoaded = false;
  function startOverlayBoot() {
    if (!isContextValid()) return;
    if (isYouTube() && !isYouTubeWatchPage()) return;
    const go = () => {
      if (!isContextValid()) return;
      if (isYouTube() && !isYouTubeWatchPage()) return;
      chooseVideo();
      if (S.mounted) {
        applyOverlayVisualSettings();
        if (!S.raf) S.raf = requestAnimationFrame(tick);
      } else if (isYouTube()) {
        /* Fast burst retries during async YouTube player hydration (avoid 1.8s blank wait) */
        [180, 550, 1100].forEach((ms) => setTimeout(() => {
          if (isContextValid() && isYouTubeWatchPage() && !S.mounted) chooseVideo();
        }, ms));
      }
      if (!pollTimer) pollTimer = setInterval(chooseVideo, 1800);
    };
    if (settingsLoaded) {
      go();
    } else {
      LF.load().then(() => {
        settingsLoaded = true;
        go();
      });
    }
  }

  if (isYouTube()) {
    if (isYouTubeWatchPage()) startOverlayBoot();
  } else if (document.querySelector('video')) {
    startOverlayBoot();
  } else if (document.documentElement) {
    const mo = new MutationObserver((muts) => {
      for (let i = 0; i < muts.length; i++) {
        const added = muts[i].addedNodes;
        for (let j = 0; j < added.length; j++) {
          const n = added[j];
          if (n.nodeType === 1 && (n.tagName === 'VIDEO' || (n.querySelector && n.querySelector('video')))) {
            mo.disconnect();
            startOverlayBoot();
            return;
          }
        }
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
