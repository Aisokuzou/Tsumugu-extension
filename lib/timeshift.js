/* Plays a page's <video> a few seconds late, so on-device speech recognition can hear a line
   before the viewer does. The real video runs ahead, muted and covered by a canvas; its picture
   is kept re-compressed and its sound as PCM, for the last KEEP seconds. Replays inside that
   window come from memory and never disturb the real video, or the recognizer listening to it.

   Two clocks: "tape" seconds count recorded sound and drive playback; "media" seconds are the
   video's own currentTime. Every stored frame carries both. */
(function (root) {
  const LF = root.LF;
  if (!LF) return;
  const DELAY = 5;
  const KEEP = 60;
  /* After replays the viewer falls further behind; past this the real video waits. */
  const MAX_LAG = 20;
  const MAX_HEIGHT = 1080;
  /* Captured sound reaches us slightly before the matching picture (measured with a flash/beep video). */
  const SOUND_TRIM = 0.06;
  /* The real video waits this far before its end until the viewer has caught up, so the page
     does not show its end screen, or move on to the next video, over the last seconds. */
  const END_GAP = 0.6;
  const now = () => performance.now();
  let warmTime = 4000; // how long preparing took last time

  function encoderConfig(w, h) {
    return {
      codec: 'avc1.640033', width: w, height: h, framerate: 30, latencyMode: 'realtime',
      bitrate: Math.round(Math.max(2.5e6, Math.min(12e6, w * h * 6))),
      hardwareAcceleration: 'prefer-hardware', avc: { format: 'avc' }
    };
  }

  function fitSize(video) {
    const k = Math.min(1, MAX_HEIGHT / video.videoHeight);
    return [Math.round(video.videoWidth * k / 2) * 2, Math.round(video.videoHeight * k / 2) * 2];
  }

  class TimeShift {
    constructor(video, handlers) {
      this.v = video;
      this.on = handlers;
      this.frames = []; // {tape, media, wall, key, chunk, cfg}
      this.sound = []; // {tape, data: Int16Array[], length}
      this.tapeEnd = 0;
      this.anchor = null; // last recorded sound: {tape, wall}
      this.clockOffset = Infinity;
      this.unplaced = [];
      this.byStamp = new Map();
      this.ready = []; // decoded frames
      this.cursor = 0;
      this.head = 0; // tape position being watched while stopped
      this.playing = null; // {tape, ctx} while sound is coming out
      this.sources = new Set();
      this.scheduled = 0;
      this.filling = true;
      this.paused = video.paused;
      this.holding = false;
      this.own = { play: 0, pause: 0, seek: '' };
      this.keyAt = -1e9;
      this.directUntil = 0;
      this.poster = true;
      this.stalled = false;
      this.liveTime = video.currentTime;
      this.shownMedia = video.currentTime;
      this.stats = { maxGap: 0, drawn: 0, late: 0 };
    }

    async start() {
      const v = this.v;
      this.userMuted = v.muted;
      this.volume = v.volume;
      this.audio = LF.captureVideoAudio(v);
      if (!this.audio) throw new Error('no audio');
      this.probe(); // throws for protected or cross-origin pictures
      /* Turning it on means "play this in sync": it starts by itself unless paused meanwhile. */
      this.wantPlay = true;
      this.preparing = now();
      this.paused = false;
      this.share();
      if (this.on.onPlayState) this.on.onPlayState(true);
      this.timer = setInterval(() => {
        /* Animation frames stop in a background tab; sound must not. */
        if (this.preparing) this.status();
        else if (document.hidden) this.tick(now());
      }, 250);
      this.listen();
      this.hold();
      this.makeCanvas();
      await this.warmUp();
      if (this.closed) return;
      const settings = this.audio.track.getSettings ? this.audio.track.getSettings() : {};
      this.ctx = new AudioContext(settings.sampleRate ? { sampleRate: settings.sampleRate } : {});
      this.gain = this.ctx.createGain();
      this.gain.connect(this.ctx.destination);
      this.mute();
      await this.ctx.resume();
      if (this.closed) return;
      warmTime = now() - this.preparing;
      this.preparing = 0;
      this.readSound();
      this.grabNext();
      this.raf = requestAnimationFrame((t) => this.tick(t));
      this.paused = !this.wantPlay;
      /* The viewer may have moved to a part that is already known while this was starting. */
      if (!this.land(this.v.currentTime) && !this.paused) this.release();
      this.status();
    }

    probe() {
      const f = new VideoFrame(this.v, { timestamp: 0 });
      f.close();
    }

    listen() {
      this.onVolume = () => {
        /* We silence the video with volume 0, so its mute flag and any other volume are the page's. */
        const v = this.v;
        this.userMuted = v.muted;
        if (this.ad || this.direct) this.volume = v.volume;
        else if (v.volume > 0) { this.volume = v.volume; if (!this.preparing) v.volume = 0; }
        this.applyVolume();
      };
      this.onKey = () => { this.keyAt = now(); };
      window.addEventListener('keydown', this.onKey, true);
      this.onAsk = (e) => this.pageAsks(JSON.parse(e.detail));
      this.v.addEventListener('tsumugu-sync-ask', this.onAsk);
      /* While the page is shown the delayed view, the real video's own events would contradict it. */
      this.onReal = (e) => {
        if (e.target !== this.v || !e.isTrusted) return;
        if (e.type === 'seeked') {
          this.own.seek = '';
          if (this.preparing) this.drawLive();
        }
        if (!this.covering()) return;
        e.stopImmediatePropagation();
        if (e.type === 'play' || e.type === 'pause') this.pageEvent(e.type);
        else if (e.type === 'waiting') this.onWait(e);
        else if (e.type === 'playing') this.onGo(e);
        else if (e.type === 'seeking' && !this.own.seek) this.on.onMoved(this.pageSeek());
      };
      this.realTypes = ['play', 'pause', 'playing', 'waiting', 'seeking', 'seeked', 'timeupdate'];
      this.realTypes.forEach((type) => window.addEventListener(type, this.onReal, true));
      this.onWait = (e) => {
        if (!e.isTrusted) return;
        this.stalled = true;
        this.anchor = null;
      };
      this.onGo = (e) => {
        if (!e.isTrusted) return;
        this.stalled = false;
        if (this.reloading) return; // tick() sees when it really runs
        if (!this.preparing && this.audio.track.readyState === 'ended') this.listenAgain();
      };
      /* The page swapped the video's source, most often for another quality. Playback carries on
         from memory while the real video finds its place again. */
      this.onEmptied = () => {
        if (this.direct) return;
        if (this.preparing) return this.fail(new Error('reloaded'));
        if (this.reloading) return;
        this.reloading = { time: this.liveTime };
        const wait = this.reloading;
        /* The page could not load it again; get out of the way of its own message. */
        setTimeout(() => { if (this.reloading === wait && this.v.readyState === 0) this.fail(new Error('not reloaded')); }, 8000);
        this.anchor = null;
      };
      this.v.addEventListener('emptied', this.onEmptied);
      /* The page believes it is already in the right place, so moving on is up to us. */
      this.onLoaded = () => {
        if (!this.reloading || !this.covering()) return;
        this.v.currentTime = this.reloading.time;
        if (!this.paused && !this.holding) this.runLive();
      };
      this.v.addEventListener('loadedmetadata', this.onLoaded);
      this.onVisible = () => {
        cancelAnimationFrame(this.raf);
        if (!document.hidden && !this.preparing) this.raf = requestAnimationFrame((t) => this.tick(t));
      };
      document.addEventListener('visibilitychange', this.onVisible);
      this.v.addEventListener('volumechange', this.onVolume);
      this.v.addEventListener('waiting', this.onWait);
      this.v.addEventListener('playing', this.onGo);
    }

    /* The page is told what the viewer sees, except when it is the real video that is seen. */
    covering() {
      return !!this.on.page && !this.closed && !this.ad && !this.direct;
    }

    share(moved) {
      if (!this.on.page) return;
      const on = this.covering();
      if (!on && !this.shared) return;
      this.shared = on;
      this.sharedAt = now();
      const state = on ? {
        on: true, time: this.time, at: now(), rate: this.v.playbackRate, moved: !!moved,
        run: !!this.playing && !this.preparing, paused: this.paused
      } : { on: false };
      this.sharedRun = state.run;
      this.v.dispatchEvent(new CustomEvent('tsumugu-sync-state', { bubbles: true, detail: JSON.stringify(state) }));
    }

    /* The page's own controls, while it is shown the delayed view. */
    pageAsks(ask) {
      const v = this.v;
      if (!this.covering() || (this.on.isAd && this.on.isAd())) {
        /* An ad is loading into the same element: let the page work on the real one. */
        if (ask.cmd === 'seek') v.currentTime = ask.time;
        else if (ask.cmd === 'play') v.play().catch(() => {});
        else v.pause();
        return;
      }
      if (ask.cmd === 'play') this.play();
      else if (ask.cmd === 'pause') this.pause();
      else {
        const kind = this.goTo(Math.max(0, Math.min(ask.time, v.duration || ask.time)));
        if (kind !== 'none') this.on.onMoved(kind);
        this.share(true);
        return;
      }
      this.share();
    }

    goTo(t) {
      const v = this.v;
      if (this.preparing) {
        v.currentTime = t;
        this.liveTime = this.shownMedia = t;
        this.poster = true;
        return 'far';
      }
      if (v.readyState === 0 && !this.reloading) this.onEmptied();
      if (this.reloading) {
        /* Reloaded at what the page believes is the current moment: go on recording from the real one. */
        const same = Math.abs(t - this.time) < 1.5 || Math.abs(t - this.reloading.time) < 1.5;
        if (!same) { this.reloading.time = t; this.flush(); this.shownMedia = t; }
        v.currentTime = this.reloading.time;
        return same ? 'none' : 'far';
      }
      /* Players nudge a video that seems stuck. */
      if (Math.abs(t - this.time) < (this.filling ? 0.5 : 0.1)) return 'none';
      return this.seek(t) ? 'near' : 'far';
    }

    afterReload() {
      const from = this.reloading.time;
      this.reloading = null;
      if (!this.listenAgain()) return;
      this.liveTime = this.v.currentTime;
      if (Math.abs(this.liveTime - from) > 1.5) this.flush();
    }

    listenAgain(fresh) {
      this.audio.release();
      this.audio = LF.captureVideoAudio(this.v, fresh);
      if (this.audio) this.readSound();
      else this.fail(new Error('no audio'));
      return !!this.audio;
    }

    mute() {
      this.v.volume = 0;
      this.applyVolume();
    }

    applyVolume() {
      if (this.gain) this.gain.gain.value = this.userMuted || this.ad || this.direct ? 0 : this.volume;
    }

    makeCanvas() {
      const v = this.v;
      const c = (this.canvas = document.createElement('canvas'));
      c.className = 'lf-sync-canvas';
      c.style.cssText = 'position:absolute;pointer-events:none;background:#000;margin:0;object-fit:contain;';
      v.after(c);
      this.g = c.getContext('2d', { alpha: false });
      this.place = () => {
        c.style.left = v.offsetLeft + 'px';
        c.style.top = v.offsetTop + 'px';
        c.style.width = v.offsetWidth + 'px';
        c.style.height = v.offsetHeight + 'px';
      };
      this.place();
      this.resize = new ResizeObserver(this.place);
      this.resize.observe(v);
      this.drawLive();
    }

    drawLive() {
      if (!this.v.videoWidth) return;
      const [w, h] = fitSize(this.v);
      if (this.canvas.width !== w || this.canvas.height !== h) Object.assign(this.canvas, { width: w, height: h });
      this.g.drawImage(this.v, 0, 0, w, h);
      this.shownMedia = this.v.currentTime;
      this.poster = false;
    }

    /* The first hardware encoder blocks video decoding for seconds, so start it behind the still picture. */
    async warmUp() {
      const [w, h] = fitSize(this.v);
      const cfg = encoderConfig(w, h);
      if (!(await VideoEncoder.isConfigSupported(cfg)).supported) throw new Error('no encoder');
      this.makeEncoder(w, h);
      const blank = new OffscreenCanvas(w, h);
      blank.getContext('2d').fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        const f = new VideoFrame(blank, { timestamp: i });
        this.encoder.encode(f);
        f.close();
      }
      await this.encoder.flush();
    }

    makeEncoder(w, h) {
      if (this.encoder && this.encoder.state !== 'closed') this.encoder.close();
      this.size = [w, h];
      this.count = 0;
      const enc = new VideoEncoder({
        output: (chunk, meta) => {
          if (meta && meta.decoderConfig) enc.cfg = Object.assign({}, meta.decoderConfig, { optimizeForLatency: true });
          const e = this.byStamp.get(chunk.timestamp);
          if (!e) return;
          e.chunk = chunk;
          e.key = chunk.type === 'key';
          e.cfg = enc.cfg;
          this.frames.push(e);
        },
        error: (e) => this.fail(e)
      });
      enc.configure(encoderConfig(w, h));
      this.encoder = enc;
    }

    /* ------------------------------------------------------------- recording */
    recording() {
      const v = this.v;
      return !this.closed && !this.preparing && !this.ad && !this.direct && !this.finishing && !v.paused && !v.seeking && !this.stalled && !this.own.seek && !this.reloading;
    }

    async readSound() {
      const audio = this.audio;
      const reader = (this.reader = new MediaStreamTrackProcessor({ track: audio.track }).readable.getReader());
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done || this.closed || audio !== this.audio) { if (value) value.close(); break; }
          this.addSound(value);
          value.close();
        }
      } catch (e) { /* the track ended */ }
      if (!this.closed && audio === this.audio && !this.reloading && !this.v.ended) this.fail(new Error('audio ended'));
    }

    addSound(d) {
      if (!this.recording()) { this.anchor = null; return; }
      this.deaf = 0;
      const length = d.numberOfFrames;
      const endStamp = d.timestamp / 1000 + (length / d.sampleRate) * 1000;
      if (!this.anchor) this.clockOffset = Infinity;
      /* Arrival times jitter with page load; the smallest offset seen is the true one. */
      this.clockOffset = Math.min(this.clockOffset + 0.002, now() - endStamp);
      const data = [];
      const f = new Float32Array(length);
      for (let ch = 0; ch < Math.min(2, d.numberOfChannels); ch++) {
        d.copyTo(f, { planeIndex: ch, format: 'f32-planar' });
        data.push(Int16Array.from(f, (x) => Math.max(-1, Math.min(1, x)) * 32767));
      }
      this.rate = d.sampleRate;
      let block = this.sound[this.sound.length - 1];
      if (!block || block.full) {
        block = { tape: this.tapeEnd, parts: [], length: 0, full: false };
        this.sound.push(block);
      }
      block.parts.push(data);
      block.length += length;
      if (block.length >= d.sampleRate / 10) this.seal(block);
      this.tapeEnd += length / d.sampleRate;
      this.anchor = { tape: this.tapeEnd, wall: endStamp + this.clockOffset };
      if (this.unplaced.length) this.unplaced.splice(0).forEach((e) => this.placeOnTape(e));
    }

    seal(block) {
      const channels = Math.min(...block.parts.map((p) => p.length));
      block.data = Array.from({ length: channels }, (_, ch) => {
        const out = new Int16Array(block.length);
        let at = 0;
        block.parts.forEach((p) => { out.set(p[ch], at); at += p[ch].length; });
        return out;
      });
      block.parts = null;
      block.full = true;
    }

    placeOnTape(e) {
      const t = this.anchor.tape + (e.wall - this.anchor.wall) / 1000 - SOUND_TRIM;
      this.lastTape = Math.max(t, (this.lastTape || 0) + 0.001);
      e.tape = this.lastTape;
    }

    grabNext() {
      if (this.closed) return;
      this.v.requestVideoFrameCallback((t, m) => {
        if (this.closed) return;
        try { this.grab(m); } catch (e) { return this.fail(e); }
        this.grabNext();
      });
    }

    grab(m) {
      if (this.poster && !this.ad && !this.v.seeking) this.drawLive();
      if (!this.recording() || (this.on.isAd && this.on.isAd())) return;
      const v = this.v;
      const last = this.frames[this.frames.length - 1];
      /* A jump nobody announced is another video (an ad starting or ending), not this one.
         A background tab gives no pictures, so allow for the sound recorded meanwhile. */
      const heard = last && last.tape != null ? Math.max(0, this.tapeEnd - last.tape) * v.playbackRate : 0;
      if (last && Math.abs(m.mediaTime - last.media - heard) > 2) {
        if (!this.oddFrames) this.oddFrom = m.mediaTime;
        this.oddFrames = (this.oddFrames || 0) + 1;
        if (this.oddFrames < 45) return;
        /* It is here to stay: start over from where it began, so nothing is skipped. */
        this.moveLive(this.oddFrom, 'far');
        this.flush();
        return;
      }
      this.oddFrames = 0;
      const [w, h] = fitSize(v);
      if (w !== this.size[0] || h !== this.size[1]) this.makeEncoder(w, h);
      if (this.encoder.encodeQueueSize > 8) return;
      const e = { media: m.mediaTime, wall: m.expectedDisplayTime, tape: null };
      const stamp = (this.stamp = Math.max((this.stamp || 0) + 1000, Math.round(now() * 1000)));
      e.stamp = stamp;
      if (this.anchor) this.placeOnTape(e); else this.unplaced.push(e);
      this.byStamp.set(stamp, e);
      let frame;
      if (v.videoWidth === w) frame = new VideoFrame(v, { timestamp: stamp });
      else {
        if (!this.scaler || this.scaler.width !== w) this.scaler = new OffscreenCanvas(w, h);
        this.scaler.getContext('2d', { alpha: false }).drawImage(v, 0, 0, w, h);
        frame = new VideoFrame(this.scaler, { timestamp: stamp });
      }
      this.encoder.encode(frame, { keyFrame: this.count++ % 30 === 0 });
      frame.close();
    }

    trim() {
      const old = Math.min(this.tapeEnd - KEEP, this.position() - 1);
      let cut = 0;
      for (let i = 1; i < this.frames.length && this.frames[i].tape != null && this.frames[i].tape <= old; i++) if (this.frames[i].key) cut = i;
      cut = Math.min(cut, this.cursor);
      while (cut > 0 && !this.frames[cut].key) cut--;
      if (cut > 0) {
        this.frames.splice(0, cut).forEach((e) => this.byStamp.delete(e.stamp));
        this.cursor -= cut;
      }
      while (this.sound.length && this.sound[0].tape + 1 < old) this.sound.shift();
    }

    /* Forget everything recorded; what comes next is a different part of the video. */
    flush() {
      this.silence();
      this.frames = [];
      this.sound = [];
      this.unplaced = [];
      this.byStamp.clear();
      this.clearReady();
      this.cursor = 0;
      this.target = 0;
      this.count = 0;
      this.head = this.tapeEnd;
      this.anchor = null;
      this.lastTape = this.tapeEnd;
      this.filling = true;
      this.finishing = false;
      this.poster = true;
      this.oddFrames = 0;
      if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
      this.decoder = null;
      this.status();
    }

    /* -------------------------------------------------------------- playback */
    position() {
      if (!this.playing) return this.head;
      return this.playing.tape + Math.max(0, this.ctx.currentTime - this.playing.ctx);
    }

    lag() {
      return this.tapeEnd - this.position();
    }

    silence() {
      if (this.playing) this.head = Math.min(this.tapeEnd, this.position());
      this.playing = null;
      this.sources.forEach((s) => { try { s.stop(); } catch (e) { /* not started */ } });
      this.sources.clear();
    }

    schedule() {
      const until = this.position() + (document.hidden ? 2.5 : 0.35);
      for (const b of this.sound) {
        if (!b.full || b.tape + b.length / this.rate <= this.scheduled + 1e-4) continue;
        if (b.tape > until) break;
        const skip = Math.max(0, this.scheduled - b.tape);
        const buf = this.ctx.createBuffer(b.data.length, b.length, this.rate);
        b.data.forEach((d, ch) => buf.copyToChannel(Float32Array.from(d, (x) => x / 32767), ch));
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.gain);
        const at = this.playing.ctx + (b.tape + skip - this.playing.tape);
        const late = Math.max(0, this.ctx.currentTime - at);
        src.onended = () => this.sources.delete(src);
        this.sources.add(src);
        src.start(at + late, skip + late);
        this.scheduled = b.tape + b.length / this.rate;
      }
    }

    tick(t) {
      if (this.closed) return;
      if (!document.hidden) this.raf = requestAnimationFrame((x) => this.tick(x));
      const v = this.v;
      if (this.direct) {
        if (!v.seeking && v.readyState > 0) this.liveTime = v.currentTime;
        this.status();
        if (this.directUntil && !v.paused && !v.seeking && !v.ended && v.currentTime >= this.directUntil) {
          this.leaveDirect();
          this.flush();
          this.share();
        }
        return;
      }
      const ad = !!(this.on.isAd && this.on.isAd());
      if (ad !== !!this.ad) this.setAd(ad);
      if (ad) return;
      if (this.reloading && !v.paused && !v.seeking && v.readyState >= 3) {
        /* Sound taken before the video really moves stays silent. */
        if (this.reloading.seen == null) this.reloading.seen = v.currentTime;
        else if (v.currentTime - this.reloading.seen > 0.15) {
          this.afterReload();
          if (this.closed) return;
        }
      }
      if (!this.recording()) this.deafSince = 0;
      else if (!this.deafSince || this.anchor) this.deafSince = now();
      else if (now() - this.deafSince > 500 && !document.hidden) {
        /* Running without sound arriving: capture anew, from the last moment that was recorded. */
        this.deafSince = 0;
        const last = this.frames.findLast((e) => e.tape != null);
        this.deaf = (this.deaf || 0) + 1;
        if (this.deaf > 5) return this.fail(new Error('no sound'));
        if (this.on.onDeaf) this.on.onDeaf();
        if (!this.listenAgain(true)) return;
        this.unplaced = [];
        this.moveLive(last ? last.media : this.shownMedia, 'back');
      }
      /* readyState 0: the source was just swapped and the time briefly reads 0. */
      if (v.readyState > 0 && !v.seeking && !this.own.seek && !this.reloading) this.liveTime = v.currentTime;
      if (!v.loop && !v.ended && !this.paused && !this.reloading && !v.seeking && !this.own.seek && v.readyState > 0 &&
          (this.finishing ? now() > (this.wakeUntil || 0) : v.duration - v.currentTime < (document.hidden ? 2 : END_GAP)) && !v.paused) {
        this.finishing = true;
        this.anchor = null;
        const open = this.sound[this.sound.length - 1];
        if (open && !open.full) this.seal(open);
        this.hold();
      }
      const lag = this.lag();
      if (this.finishing && !this.paused && lag < (this.playing ? 0.04 : 0.3)) return this.goDirect();
      if (this.filling && (lag >= DELAY || ((v.ended || this.finishing) && lag > 0.3))) {
        this.filling = false;
        this.status();
      }
      if (this.playing && lag < 0.25 && !this.finishing) {
        this.silence();
        if (v.ended) {
          this.setPaused(true);
        } else {
          this.filling = true;
          this.status();
        }
      }
      if (!this.playing && !this.paused && !this.filling) {
        this.playing = { tape: this.head, ctx: this.ctx.currentTime + 0.05 };
        this.scheduled = this.head;
      }
      if (this.playing) this.schedule();
      if (!this.paused && !this.holding && lag > MAX_LAG && !v.ended) this.hold();
      if (this.holding && !this.finishing && !this.paused && (lag < DELAY + 1 || this.filling)) this.release();
      this.draw(t);
      this.status();
      if (now() - (this.sharedAt || 0) > 250 || this.sharedRun !== !!this.playing) this.share();
      if (!this.trimmed || t - this.trimmed > 1000) { this.trimmed = t; this.trim(); }
    }

    /* Caught up with the real video just before its end: show the rest of it directly. */
    goDirect() {
      const at = this.time;
      this.silence();
      this.uncover(0);
      if (Math.abs(this.v.currentTime - at) > 0.2) this.moveLive(at, 'back');
      this.runLive();
    }

    /* Show the real video itself. */
    uncover(until) {
      this.direct = true;
      this.directUntil = until;
      this.holding = false;
      this.canvas.style.visibility = 'hidden';
      this.v.volume = this.volume;
      this.applyVolume();
      this.status();
      this.share();
    }

    /* Arrived somewhere new. Where the lines are already known there is nothing to wait for. */
    land(t) {
      this.shownMedia = t;
      const until = this.on.knownUntil ? this.on.knownUntil(t) : 0;
      if (until - t < 3) return false;
      this.uncover(until);
      if (!this.paused) this.runLive();
      return true;
    }

    leaveDirect() {
      this.direct = false;
      this.directUntil = 0;
      this.canvas.style.visibility = 'visible';
      this.mute();
    }

    /* Continue from a stored moment. */
    jump(tape) {
      if (this.direct) {
        this.leaveDirect();
        this.finishing = true;
        /* Let it run for a moment, so the page takes its end screen away, before it waits again. */
        this.moveLive(Math.max(0, this.v.duration - 2.5), 'back');
        this.runLive();
        this.wakeUntil = now() + 900;
      }
      this.silence();
      this.head = tape;
      this.aim();
    }

    clearReady() {
      this.ready.forEach((x) => x.frame.close());
      this.ready = [];
    }

    aim() {
      this.clearReady();
      if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
      this.decoder = null;
      let i = this.frames.findLastIndex((e) => e.tape != null && e.tape <= this.head + 0.01);
      /* Decoding starts at a key frame; show nothing from before the target. */
      this.target = i >= 0 ? this.frames[i].tape : 0;
      while (i > 0 && !this.frames[i].key) i--;
      this.cursor = Math.max(0, i);
      this.redraw = true;
    }

    decode(e) {
      if (!this.decoder || this.decoder.cfg !== e.cfg) {
        if (!e.key) return;
        const old = this.decoder;
        const dec = new VideoDecoder({
          output: (frame) => {
            const entry = this.byStamp.get(frame.timestamp);
            if (dec !== this.decoder && !dec.draining) return frame.close();
            if (!entry || (this.target && entry.tape < this.target)) return frame.close();
            this.ready.push({ frame, entry });
          },
          error: (err) => { if (dec === this.decoder) this.fail(err); }
        });
        dec.cfg = e.cfg;
        dec.configure(e.cfg);
        this.decoder = dec;
        if (old) {
          old.draining = true;
          old.flush().catch(() => {}).then(() => { if (old.state !== 'closed') old.close(); });
        }
      }
      this.decoder.decode(e.chunk);
    }

    draw(t) {
      /* What the ear hears now left the audio graph a moment ago. */
      const at = this.position() - (this.playing ? this.ctx.outputLatency || 0 : 0);
      while (this.cursor < this.frames.length) {
        const e = this.frames[this.cursor];
        if (e.tape == null || e.tape > at + 0.25) break;
        if (this.decoder && this.decoder.decodeQueueSize > 12) break;
        this.decode(e);
        this.cursor++;
      }
      let show = null;
      while (this.ready.length && this.ready[0].entry.tape <= at + 0.008) {
        if (show) show.frame.close();
        show = this.ready.shift();
      }
      if (!show) return;
      const { frame, entry } = show;
      if (this.canvas.width !== frame.displayWidth || this.canvas.height !== frame.displayHeight) {
        Object.assign(this.canvas, { width: frame.displayWidth, height: frame.displayHeight });
      }
      this.g.drawImage(frame, 0, 0, this.canvas.width, this.canvas.height);
      frame.close();
      if (this.playing && this.drawnAt && !this.redraw) this.stats.maxGap = Math.max(this.stats.maxGap, t - this.drawnAt);
      this.redraw = !this.playing;
      this.drawnAt = t;
      this.stats.drawn++;
      this.stats.late = at - entry.tape;
      this.shownMedia = entry.media;
      if (this.on.onDraw) this.on.onDraw(entry, this.g);
    }

    /* Media time <-> tape position, through the stored frames. */
    get time() {
      if (this.direct) return this.liveTime;
      if (this.ad || !this.frames.length) return this.shownMedia;
      const at = this.position();
      const i = this.frames.findLastIndex((e) => e.tape != null && e.tape <= at);
      if (i < 0) return this.shownMedia;
      const a = this.frames[i];
      const b = this.frames[i + 1];
      const run = (at - a.tape) * (this.v.playbackRate || 1);
      return b && b.tape != null ? Math.min(b.media, a.media + run) : a.media + run;
    }

    tapeAt(media) {
      const f = this.frames;
      const placed = f.filter((e) => e.tape != null);
      if (!placed.length || media < placed[0].media - 0.05 || media > placed[placed.length - 1].media) return null;
      const i = Math.max(0, placed.findLastIndex((e) => e.media <= media));
      const a = placed[i];
      const b = placed[i + 1];
      if (!b || b.media <= a.media) return a.tape;
      return a.tape + (b.tape - a.tape) * Math.max(0, Math.min(1, (media - a.media) / (b.media - a.media)));
    }

    /* ------------------------------------------------------------- controls */
    /* Move to a media time. True if it came from memory, false if the real video had to jump. */
    seek(media) {
      const tape = this.tapeAt(media);
      if (tape != null && this.tapeEnd - tape > (this.v.ended ? 0 : 1)) {
        this.jump(tape);
        return true;
      }
      if (this.direct) this.restart(media);
      this.moveLive(media, 'far');
      this.flush();
      if (this.land(media)) this.reloading = null;
      return false;
    }

    /* Leaving the end for a part no longer in memory; the sound may need capturing anew. */
    restart(media) {
      this.leaveDirect();
      this.reloading = { time: media };
    }

    moveLive(media, kind) {
      this.own.seek = kind;
      this.anchor = null;
      this.v.currentTime = Math.max(0, media);
      this.liveTime = this.v.currentTime;
    }

    /* The page's own controls moved the real video. Says what that meant for the viewer:
       'none' (our own move), 'near' (served from memory) or 'far' (starts over there). */
    pageSeek() {
      const kind = this.followSeek();
      if (kind !== 'none') this.share(true);
      return kind;
    }

    followSeek() {
      if (this.ad || this.preparing || (this.direct && this.on.isAd && this.on.isAd())) return 'none';
      this.seekedAt = now();
      if (this.reloading) {
        const jump = this.v.currentTime - this.reloading.time;
        this.own.seek = '';
        if (Math.abs(jump) < 1.5) return 'none';
        this.reloading.time = this.v.currentTime;
        this.flush();
        return 'far';
      }
      if (this.own.seek) {
        const kind = this.own.seek;
        this.own.seek = '';
        return kind === 'back' ? 'none' : 'far';
      }
      const target = this.v.currentTime;
      const before = this.liveTime;
      const step = target - before;
      const view = this.time;
      /* Arrow and J/L keys jump relative to the real video, but the viewer means "from here". */
      const relative = now() - this.keyAt < 400 && (Math.abs(Math.abs(step) - 5) < 0.4 || Math.abs(Math.abs(step) - 10) < 0.4);
      const goal = relative ? view + step : target;
      const tape = goal < view || relative ? this.tapeAt(goal) : null;
      if (tape != null && this.tapeEnd - tape > 1) {
        if (!this.direct) this.moveLive(before, 'back');
        else if (this.v.ended || this.paused) this.setPaused(false);
        this.jump(tape);
        return 'near';
      }
      if (this.direct) this.restart(target);
      else if (relative && Math.abs(goal - target) > 0.5) this.moveLive(goal, 'far');
      this.flush();
      if (this.land(this.v.currentTime)) this.reloading = null;
      return 'far';
    }

    setPaused(paused) {
      if (this.paused === paused) return;
      this.paused = paused;
      if (paused) this.silence();
      this.status();
      this.share();
      if (this.on.onPlayState) this.on.onPlayState(!paused);
    }

    pause() {
      if (this.preparing) { this.wantPlay = false; return this.setPaused(true); }
      if (this.direct) return this.v.pause();
      if (!this.v.paused) { this.own.pause++; this.v.pause(); }
      this.setPaused(true);
    }

    play() {
      if (this.preparing) { this.wantPlay = true; this.setPaused(false); return Promise.resolve(); }
      if (this.direct && !this.v.ended) return this.v.play();
      if (this.v.ended && (this.direct || this.lag() < 0.3)) this.seek(0);
      if (!this.holding && !this.finishing && this.v.paused && !this.v.ended) this.runLive();
      this.setPaused(false);
      return Promise.resolve();
    }

    runLive() {
      if (!this.v.paused) return;
      this.own.play++;
      this.v.play().catch(() => { this.own.play = Math.max(0, this.own.play - 1); });
    }

    hold() {
      this.holding = true;
      if (!this.v.paused) { this.own.pause++; this.v.pause(); }
    }

    release() {
      this.holding = false;
      if (this.v.paused && !this.v.ended) this.runLive();
    }

    /* The real video's play/pause events; those the page or the viewer caused steer playback. */
    pageEvent(type) {
      if (this.own[type] > 0) { this.own[type]--; return; }
      /* Events arrive late; one the video has since moved on from means nothing. */
      if ((type === 'play') === this.v.paused) return;
      if (this.ad) return;
      if (this.preparing) {
        /* The page shows it paused, so pressing play can only mean play. */
        if (type === 'play') { this.play(); this.hold(); }
        return;
      }
      if (this.direct) return this.setPaused(type === 'pause');
      if (type === 'play' && this.holding && !this.paused && now() - (this.seekedAt || 0) < 800) return this.hold();
      if (type === 'pause') {
        if (!this.v.ended) this.setPaused(true);
      } else if (this.holding && !this.paused) {
        /* The page showed "paused" while we were catching up: the viewer pressed to pause. */
        this.holding = false;
        this.pause();
      } else {
        this.holding = false;
        this.setPaused(false);
      }
    }

    /* Ads play normally, uncovered; the delayed picture waits and then carries on. */
    setAd(ad) {
      this.ad = ad;
      this.anchor = null;
      this.silence();
      this.canvas.style.visibility = ad ? 'hidden' : 'visible';
      if (ad) {
        this.v.volume = this.volume;
      } else {
        this.mute();
        this.holding = false;
        this.paused = this.v.paused;
        if (this.on.onPlayState) this.on.onPlayState(!this.paused);
        this.oddFrames = 0;
      }
      this.applyVolume();
      this.status();
      this.share();
    }

    status() {
      if (!this.on.onStatus) return;
      let text = '';
      /* A short wait is not worth a word. */
      const idle = this.direct && !this.v.paused && !this.v.ended && this.v.readyState < 3;
      if (!idle) this.idleSince = 0;
      else if (!this.idleSince) this.idleSince = now();
      if (idle && now() - this.idleSince > 400) text = LF.t('正在加载视频，马上继续…');
      if (this.preparing || (this.filling && !this.paused && !this.ad && !this.direct)) {
        const left = DELAY - (this.preparing ? 0 : this.lag()) + (this.preparing ? Math.max(0, warmTime - now() + this.preparing) / 1000 : 0);
        const wait = Math.max(1, Math.ceil(left));
        text = this.preparing && this.v.seeking ? LF.t('正在加载视频，之后自动播放')
          : this.preparing && this.paused ? LF.t('正在准备同步字幕…')
          : this.stalled ? LF.t('正在等视频加载，之后自动播放')
            : LF.t('正在准备同步字幕，约 {0} 秒后自动播放', wait);
      }
      else if (this.playing && !this.ad && !document.hidden) {
        /* Browsers give no pictures while a tab is in the background, only sound. */
        const next = this.frames[this.cursor];
        const wait = (next && next.tape != null ? next.tape : this.tapeEnd) - this.position();
        if (wait > 0.8 && !this.ready.length) text = LF.t('画面 {0} 秒后恢复', Math.ceil(wait));
      }
      if (text !== this.lastStatus) { this.lastStatus = text; this.on.onStatus(text); }
    }

    /* The sound of one stretch, from memory, without touching what is playing. */
    async clip(start, end) {
      const from = this.tapeAt(start);
      let to = this.tapeAt(end);
      if (to == null && this.frames.length && end > this.frames[this.frames.length - 1].media) to = this.tapeEnd;
      if (from == null || to == null || to - from < 0.3) return null;
      const n = Math.round((to - from) * this.rate);
      const out = this.ctx.createBuffer(2, n, this.rate);
      for (const b of this.sound) {
        if (!b.full) continue;
        const at = Math.round((b.tape - from) * this.rate);
        if (at >= n || at + b.length <= 0) continue;
        for (let ch = 0; ch < 2; ch++) {
          const src = b.data[Math.min(ch, b.data.length - 1)];
          const dst = out.getChannelData(ch);
          for (let i = Math.max(0, -at); i < b.length && at + i < n; i++) dst[at + i] = src[i] / 32767;
        }
      }
      const dest = this.ctx.createMediaStreamDestination();
      const node = this.ctx.createBufferSource();
      node.buffer = out;
      node.connect(dest);
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const rec = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined);
      const parts = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      const stopped = new Promise((resolve) => { rec.onstop = resolve; });
      rec.start();
      node.start();
      await new Promise((resolve) => { node.onended = resolve; });
      setTimeout(() => rec.stop(), 120);
      await stopped;
      const blob = new Blob(parts, { type: mime || 'audio/webm' });
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error(LF.t('无法读取录音')));
        r.readAsDataURL(blob);
      });
      return { dataUrl, ext: mime.indexOf('mp4') >= 0 ? 'm4a' : 'webm' };
    }

    fail(error) {
      if (this.closed) return;
      this.stop();
      if (this.on.onFail) this.on.onFail(error);
    }

    /* Give the page its video back, at the moment being watched if it is still the same video. */
    stop(sameVideo) {
      if (this.closed) return;
      const v = this.v;
      const time = this.time;
      const play = this.preparing ? this.wantPlay : !this.paused;
      const inAd = this.ad;
      this.closed = true;
      this.share();
      cancelAnimationFrame(this.raf);
      clearInterval(this.timer);
      this.silence();
      this.clearReady();
      document.removeEventListener('visibilitychange', this.onVisible);
      v.removeEventListener('volumechange', this.onVolume);
      window.removeEventListener('keydown', this.onKey, true);
      v.removeEventListener('tsumugu-sync-ask', this.onAsk);
      (this.realTypes || []).forEach((type) => window.removeEventListener(type, this.onReal, true));
      v.removeEventListener('emptied', this.onEmptied);
      v.removeEventListener('loadedmetadata', this.onLoaded);
      v.removeEventListener('waiting', this.onWait);
      v.removeEventListener('playing', this.onGo);
      if (this.reader) this.reader.cancel().catch(() => {});
      if (this.audio) this.audio.release();
      [this.encoder, this.decoder].forEach((c) => { if (c && c.state !== 'closed') c.close(); });
      if (this.resize) this.resize.disconnect();
      if (this.canvas) this.canvas.remove();
      if (this.ctx) this.ctx.close();
      this.frames = [];
      this.sound = [];
      if (!this.preparing) v.volume = this.volume;
      if (sameVideo !== false && !inAd && !this.direct) {
        if (Math.abs(v.currentTime - time) > 0.3) v.currentTime = time;
        if (play && v.paused) v.play().catch(() => {});
        if (!play && !v.paused) v.pause();
      }
      if (this.on.onStatus) this.on.onStatus('');
    }
  }

  LF.timeshift = {
    DELAY: DELAY,
    get LOADING() { return LF.t('正在加载视频，马上继续…'); },
    supported() {
      return typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function' &&
        typeof MediaStreamTrackProcessor === 'function' && typeof HTMLVideoElement !== 'undefined' &&
        'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    },
    create: (video, handlers) => new TimeShift(video, handlers || {})
  };
})(typeof window !== 'undefined' ? window : globalThis);
