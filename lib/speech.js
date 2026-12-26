/* On-device speech recognition for videos without target-language subtitles.
   Uses Chrome's own local recognizer (processLocally), so audio never leaves the computer.
   It hears the video at playback speed; there is no way to transcribe ahead. */
(function (root) {
  const LF = root.LF;
  if (!LF) return;
  const LOCALES = { ja: 'ja-JP' };
  /* Text appears about this long after it is spoken (measured against official subtitles). */
  const LAG = 0.8;
  const ENDING = /^([はがをにでともへやのねよなかわぞ]|よね|から|けど|けども|ので|のに|って|です|でし|れる?|られる?|せる?|させる?|ない|なかっ|なく|た|て|てる|たら|たい|ば|ます|まし|ませ|ん|う|よう|っ.*)$/;

  const clean = (s) => String(s || '').replace(/\s+/g, '');
  const round = (n) => Math.round(n * 1000) / 1000;

  /* Split interim text into words; final results already arrive separated by spaces. */
  function splitWords(text, isFinal, lang) {
    const s = clean(text);
    if (!s) return [];
    const parts = isFinal && /\s/.test(text.trim()) ? text.trim().split(/\s+/)
      : typeof Intl !== 'undefined' && Intl.Segmenter
        ? Array.from(new Intl.Segmenter(lang, { granularity: 'word' }).segment(s), (x) => x.segment)
        : [s];
    /* Keep particles and verb endings with the word before them, so no line starts with の
       or breaks inside され|ない. */
    return parts.reduce((out, w) => {
      if (out.length && lang === 'ja' && ENDING.test(w)) out[out.length - 1] += w;
      else out.push(w);
      return out;
    }, []);
  }

  /* Turn timed words into the same phrase-sized, word-timed cues as YouTube's own captions. */
  function wordsToCues(words, lang) {
    if (!words.length) return [];
    const spoken = (w) => Math.min(1.2, 0.25 + 0.14 * w.text.length);
    const groups = [[words[0]]];
    for (let i = 1; i < words.length; i++) {
      const prev = words[i - 1];
      if (words[i].start - prev.start - spoken(prev) > 0.7) groups.push([]);
      groups[groups.length - 1].push(words[i]);
    }
    const events = groups.filter((g) => g.length > 1).map((g) => {
      const last = g[g.length - 1];
      return {
        tStartMs: Math.round(g[0].start * 1000),
        dDurationMs: Math.round((last.start + spoken(last) + 0.3 - g[0].start) * 1000),
        segs: g.map((w) => ({ utf8: w.text, tOffsetMs: Math.round((w.start - g[0].start) * 1000) }))
      };
    });
    /* The parser needs a later word to see that a stream is word-timed. */
    const timed = events.filter((e) => e.segs.some((s) => s.tOffsetMs > 0));
    const plain = groups.filter((g) => g.length === 1 || !(g[g.length - 1].start > g[0].start)).map((g) => {
      const last = g[g.length - 1];
      const text = g.map((w) => w.text).join('');
      return { start: g[0].start, end: last.start + spoken(last) + 0.3, text: text, wordTimes: [[last.start, text.length]] };
    });
    const cues = timed.length ? LF.parseYouTubeJson3({ events: timed }, { lang: lang, kind: 'asr' }) : [];
    return cues.concat(plain).sort((a, b) => a.start - b.start);
  }

  LF.speech = {
    supported() {
      const SR = root.SpeechRecognition;
      return !!(SR && typeof SR.available === 'function' && typeof SR.install === 'function' && 'processLocally' in SR.prototype);
    },

    /* Resolves once the local language pack is ready. Must be called from a click: Chrome
       only downloads a missing pack in response to one. */
    async prepare(lang, onDownload) {
      if (!this.supported()) throw new Error(LF.t('需要较新的 Chrome，请先更新浏览器'));
      const opts = { langs: [LOCALES[lang] || lang], processLocally: true };
      const state = await root.SpeechRecognition.available(opts);
      if (state === 'available') return;
      if (state === 'unavailable') throw new Error(LF.t('这台电脑的 Chrome 不能在本机识别{0}', LF.langName(lang)));
      if (onDownload) onDownload();
      if (!(await root.SpeechRecognition.install(opts))) throw new Error(LF.t('语音包没有准备好，请检查网络后再试'));
    },

    /* Listen to one continuous stretch of the video. Reports the cues heard so far through
       onUpdate(session); session.close() stops at the last heard moment. */
    listen(video, lang, handlers) {
      const audio = LF.captureVideoAudio(video);
      if (!audio) return null;
      const rec = new root.SpeechRecognition();
      const session = {
        start: video.currentTime, last: video.currentTime, heardAt: 0,
        cues: [], closed: false, error: '', openedAt: Date.now(), final: true
      };
      const done = [];
      const arrivals = new Map(); // result index -> time each character count was first reached
      rec.lang = LOCALES[lang] || lang;
      rec.processLocally = true;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        if (!session.closed) session.last = Math.max(session.last, video.currentTime);
        const now = session.last;
        const pending = [];
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const text = res[0] ? res[0].transcript : '';
          const seen = arrivals.get(i) || [];
          arrivals.set(i, seen);
          while (seen.length < clean(text).length) seen.push(now);
          let offset = 0;
          let prev = session.start;
          const words = splitWords(text, res.isFinal, lang).map((w) => {
            const start = Math.max(prev, round((seen[offset] ?? now) - LAG));
            offset += w.length;
            prev = start;
            return { text: w, start: start };
          });
          const cues = wordsToCues(words, lang);
          if (res.isFinal) { done.push(...cues); arrivals.delete(i); }
          else pending.push(...cues);
        }
        const before = session.cues[session.cues.length - 1];
        session.cues = done.concat(pending);
        session.final = !pending.length;
        const tail = session.cues[session.cues.length - 1];
        /* Chrome keeps resending unchanged text; only a longer or newer line counts as heard. */
        if (tail && (!before || tail.start !== before.start || tail.text.length > before.text.length)) session.heardAt = now;
        handlers.onUpdate(session);
      };
      rec.onerror = (e) => { session.error = e.error || 'unknown'; };
      rec.onend = () => {
        session.closed = true;
        audio.release();
        handlers.onEnd(session);
      };
      session.close = () => {
        if (session.closed) return;
        session.closed = true;
        try { rec.stop(); } catch (e) { /* already ended */ }
      };
      try {
        rec.start(audio.track);
      } catch (e) {
        audio.release();
        throw e;
      }
      return session;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
