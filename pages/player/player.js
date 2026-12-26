(async function () {
  await LF.load();
  LF.applyTheme();
  const params = new URLSearchParams(location.search);
  const startTab = params.get('tab');
  const el = (id) => document.getElementById(id);
  const app = el('app');
  let settings = LF.data.settings;

  const S = {
    kind: 'demo',
    demo: null,
    demoId: null,
    duration: 0,
    t: 0,
    playing: false,
    rate: 1,
    cues: [],
    cueIndex: -1,
    lang: settings.targetLang,
    subOffset: Number(settings.subtitleOffset) || 0,
    showSubs: settings.video.showSubtitles,
    showSecondary: settings.showSecondary !== false,
    sidebar: ['vocab', 'lines', 'stats'].indexOf(startTab) >= 0 ? startTab : 'vocab',
    autoPaused: false,
    stoppedAt: -1, // the sentence playback last stopped on by itself
    stopRule: settings.practice.stop,
    manualReveal: false,
    firedBefore: new Set(),
    firedAfter: new Set(),
    videoReady: false,
    loopLine: false,
    lessonTitle: '',
    lessonSub: ''
  };

  const demoParam = params.get('demo');
  const wantT = params.has('t') ? parseFloat(params.get('t')) : null;

  /* ------------------------------------------------------------------ shell */
  app.innerHTML =
    '<div class="pl">' +
    '<header class="pl__top">' +
    '<a class="pl__brand" href="../dashboard/index.html" title="' + LF.t('学习数据') + '">' +
    '<div class="pl__mark">' + LF.ui.brandMark(30) + '</div><div class="pl__wordmark">Tsumugu <small class="pl__jp">紡ぐ</small></div></a>' +
    '<div class="pl__lesson"><b id="lesson-title">' + LF.t('本地视频播放器') + '</b><span id="lesson-sub">' + LF.t('拖入本地视频与 SRT / VTT 字幕，或前往 YouTube 观看日语视频') + '</span></div>' +
    '<div class="pl__top-actions">' +
    (LF_DEMOS && LF_DEMOS.length ? '<select class="lf-select pl__demo" id="demo-select" title="' + LF.t('切换示例课程') + '"></select>' : '<select class="lf-select pl__demo" id="demo-select" hidden></select>') +
    '<button class="lf-btn" id="btn-video">' + LF.ui.rawIcon('upload') + '<span>' + LF.t('打开视频') + '</span></button>' +
    '<button class="lf-btn lf-btn--primary" id="btn-subs">' + LF.ui.rawIcon('cc') + '<span>' + LF.t('加载字幕') + '</span></button>' +
    '<button class="lf-btn lf-btn--icon lf-btn--ghost" id="btn-settings" title="' + LF.t('设置') + '">' + LF.ui.rawIcon('settings') + '</button>' +
    '</div></header>' +

    '<div class="pl__body">' +
    '<main class="pl__stage-wrap">' +
    '<div class="pl__stage is-paused" id="stage">' +
    '<canvas id="demo-canvas"></canvas>' +
    '<video id="video" playsinline></video>' +
    '<audio id="demo-audio" preload="auto"></audio>' +
    '<div class="pl__empty" id="empty"><div class="pl__empty-card">' +
    '<div class="pl__empty-eyebrow">' + LF.t('本地视频沉浸学习') + '</div>' +
    '<h2>' + LF.t('拖入视频与字幕，开始沉浸学习') + '</h2>' +
    '<p>' + LF.t('支持 MP4 / WebM 本地视频与 SRT / VTT 日语字幕（也支持粘贴字幕），提供分词查词、真人发音、逐句循环、画面截图与原声制卡。') + '</p>' +
    '<div class="pl__empty-actions">' +
    (LF_DEMOS && LF_DEMOS.length
      ? '<button type="button" class="lf-btn lf-btn--primary" id="empty-play-sample">' + LF.ui.rawIcon('play') + '<span>' + LF.t('体验示例课程') + '</span></button>'
      : '') +
    '<button type="button" class="lf-btn' + (LF_DEMOS && LF_DEMOS.length ? '' : ' lf-btn--primary') + '" id="empty-pick-video">' + LF.ui.rawIcon('upload') + '<span>' + LF.t('选择本地视频') + '</span></button>' +
    '<button type="button" class="lf-btn" id="empty-pick-subs">' + LF.ui.rawIcon('cc') + '<span>' + LF.t('加载字幕文件') + '</span></button>' +
    '</div>' +
    (LF_DEMOS && LF_DEMOS.length
      ? '<div class="pl__real-links" style="margin-bottom:10px">' +
        '<div class="pl__real-title">' + LF.t('示例课程') + '</div>' +
        LF_DEMOS.map((d) =>
          '<a class="pl__real-item" href="?demo=' + encodeURIComponent(d.id) + '" data-launch-demo="' + LF.escapeHtml(d.id) + '">' +
          '<div><b>' + LF.escapeHtml(d.title) + '</b><span>' + LF.escapeHtml(d.desc || d.subtitle) + '</span></div>' +
          '<span class="pl__real-go">' + LF.t('开始学习 ▶') + '</span></a>'
        ).join('') +
        '</div>'
      : '') +
    '<div class="pl__real-links">' +
    '<div class="pl__real-title">' + LF.t('推荐日语视频') + '</div>' +
    (window.LF_REAL_VIDEOS || []).map((v) =>
      '<a class="pl__real-item" href="' + LF.escapeHtml(v.url) + '" target="_blank" rel="noopener noreferrer">' +
      '<div><b>' + LF.escapeHtml(v.title) + '</b><span>' + LF.escapeHtml(v.desc) + '</span></div>' +
      '<span class="pl__real-go">' + LF.t('前往观看 ↗') + '</span></a>'
    ).join('') +
    '</div></div></div>' +
    '<div class="pl__drop">' + LF.t('松开即可打开') + '</div>' +
    '<div class="pl__style-pop" id="style-pop" hidden></div>' +
    '<div class="lf-subtitle-layer" id="subs-layer">' +
    '<div class="lf-sub-badge" id="sub-badge"></div>' +
    '<div class="lf-sub-box" id="sub-box"><div class="lf-sub-drag" id="sub-drag" title="' + LF.t('拖动调整字幕位置（双击恢复默认位置）') + '">⋮⋮</div><div class="lf-sub-line" id="sub-line"></div><div class="lf-sub-secondary" id="sub-secondary"></div></div>' +
    '</div>' +
    '<button class="pl__bigplay" id="bigplay" title="' + LF.t('播放 / 暂停') + '">' + LF.ui.rawIcon('play') + '</button>' +
    '<div class="pl__hint"><span class="lf-key">' + LF.t('空格') + '</span> ' + LF.t('播放 ·') + ' <span class="lf-key">←</span><span class="lf-key">→</span> ' + LF.t('切句 ·') + ' <span class="lf-key">R</span> ' + LF.t('重播 ·') + ' <span class="lf-key">L</span> ' + LF.t('循环 ·') + ' <span class="lf-key">E</span> ' + LF.t('编辑 ·') + ' <span class="lf-key">B</span> ' + LF.t('双语 ·') + ' <span class="lf-key">H</span> ' + LF.t('透视') + '</div>' +
    '</div>' +
    '<div class="pl__controls">' +
    '<button class="lf-btn lf-btn--icon lf-btn--ghost" id="c-prev" title="' + LF.t('上一句') + '">' + LF.ui.rawIcon('back') + '</button>' +
    '<button class="lf-btn lf-btn--icon" id="c-play" title="' + LF.t('播放 / 暂停') + '">' + LF.ui.rawIcon('play') + '</button>' +
    '<button class="lf-btn lf-btn--icon lf-btn--ghost" id="c-next" title="' + LF.t('下一句') + '">' + LF.ui.rawIcon('next') + '</button>' +
    '<button class="lf-btn lf-btn--icon lf-btn--ghost" id="c-replay" title="' + LF.t('重播这句') + '">' + LF.ui.rawIcon('replay') + '</button>' +
    '<button class="lf-btn lf-btn--sm lf-btn--ghost" id="c-loop" title="' + LF.t('循环这句') + '">' + LF.t('循环') + '</button>' +
    '<button class="lf-btn lf-btn--sm lf-btn--ghost" id="c-edit" title="' + LF.t('编辑字幕') + '">' + LF.t('编辑') + '</button>' +
    '<div class="pl__timeline" id="timeline"><div class="pl__track"><div class="pl__played" id="played"></div><div class="pl__cue-marks" id="cue-marks"></div></div></div>' +
    '<div class="pl__time" id="time">0:00 / 0:00</div>' +
    '<div class="pl__ctrl">' +
    '<select class="lf-select pl__speed" id="speed" title="' + LF.t('播放速度') + '">' +
    [0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => '<option value="' + r + '"' + (r === 1 ? ' selected' : '') + '>' + r + '×</option>').join('') +
    '</select>' +
    '<select class="lf-select pl__mode" id="stop" title="' + LF.t('自动暂停') + '"></select>' +
    '<button class="lf-btn lf-btn--sm is-on" id="c-cc" title="' + LF.t('显示字幕') + '">' + LF.ui.rawIcon('cc') + '</button>' +
    '<button class="lf-btn lf-btn--sm is-on" id="c-secondary" title="' + LF.t('显示翻译') + '">' + LF.t('译') + '</button>' +
    '<button class="lf-btn lf-btn--sm" id="c-style" title="' + LF.t('字幕外观快捷设置') + '">' + LF.t('外观') + '</button>' +
    '<button class="lf-btn lf-btn--sm is-on" id="c-side" title="' + LF.t('侧边栏') + '">' + LF.ui.rawIcon('words') + '</button>' +
    '</div></div>' +
    '</main>' +

    '<aside class="pl__side" id="side">' +
    '<div class="pl__tabs">' +
    '<button class="pl__tab' + (S.sidebar === 'vocab' ? ' is-on' : '') + '" data-tab="vocab">' + LF.t('本课词汇') + '</button>' +
    '<button class="pl__tab' + (S.sidebar === 'lines' ? ' is-on' : '') + '" data-tab="lines">' + LF.t('字幕') + '</button>' +
    '<button class="pl__tab' + (S.sidebar === 'stats' ? ' is-on' : '') + '" data-tab="stats">' + LF.t('理解度') + '</button>' +
    '</div>' +
    '<div class="pl__side-body" id="side-body"></div>' +
    '<div class="pl__side-foot">' +
    '<button class="lf-btn lf-btn--sm" id="btn-paste">' + LF.t('粘贴字幕') + '</button>' +
    '<button class="lf-btn lf-btn--sm" id="btn-save-note">' + LF.t('记录一句') + '</button>' +
    '</div>' +
    '</aside>' +
    '</div></div>';

  const stage = el('stage');
  const canvas = el('demo-canvas');
  const ctx2d = canvas.getContext('2d');
  const video = el('video');
  const demoAudio = el('demo-audio');
  const stylePop = el('style-pop');

  function clampPlayerSubtitleCoords(posY, offX, fine) {
    const round = (n) => (fine ? Math.round(n * 20) / 20 : Math.round(n));
    let y = Math.max(2, Math.min(85, round(Number(posY) || 15)));
    let x = Math.max(-42, Math.min(42, round(Number(offX) || 0)));
    const sr = stage.getBoundingClientRect();
    const box = el('sub-box');
    if (sr.width > 120 && sr.height > 80 && box) {
      const br = box.getBoundingClientRect();
      if (br.width > 0 && br.height > 0) {
        const maxX = Math.max(0, Math.floor((((sr.width - br.width) / 2 - 8) / sr.width) * 100));
        const maxY = Math.max(2, Math.min(85, Math.floor(((sr.height - br.height - 14) / sr.height) * 100)));
        x = Math.max(-maxX, Math.min(maxX, x));
        y = Math.max(2, Math.min(maxY, y));
      }
    }
    return { y, x };
  }

  function applySubtitleAppearance(curSettings) {
    const cur = curSettings || LF.data.settings;
    const look = cur.look.player;
    LF.ui.applyDisplayClasses(document.body, cur);
    const layer = el('subs-layer');
    LF.ui.applyLook(layer, el('sub-box'), look);
    const clamped = clampPlayerSubtitleCoords(look.bottom, look.shift);
    layer.style.bottom = clamped.y + '%';
    layer.style.transform = clamped.x ? 'translateX(' + clamped.x + '%)' : '';
  }
  window.addEventListener('resize', () => applySubtitleAppearance(LF.data.settings));
  applySubtitleAppearance(settings);
  el('c-cc').classList.toggle('is-on', S.showSubs);
  el('c-secondary').classList.toggle('is-on', S.showSecondary);
  el('c-side').classList.toggle('is-on', true);

  el('demo-select').innerHTML =
    '<option value="home">' + LF.t('播放器首页…') + '</option>' +
    LF_DEMOS.map((d) => '<option value="' + d.id + '">' + LF.t('示例：') + LF.escapeHtml(d.title) + '</option>').join('') +
    '<option value="file">' + LF.t('打开本地视频…') + '</option>';
  const choices = (list, now) => list.map(([id, name]) => '<option value="' + id + '"' + (id === now ? ' selected' : '') + '>' + name + '</option>').join('');
  el('stop').innerHTML = choices(LF.PRACTICE_STOPS, settings.practice.stop);

  /* --------------------------------------------------------------- subtitles */
  function currentCue() {
    if (S.cueIndex < 0 || !S.cues[S.cueIndex]) return null;
    return S.cues[S.cueIndex];
  }
  function cueAt(t) {
    const i = LF.findCue(S.cues, t - S.subOffset);
    return i;
  }

  let cuesSeq = 0;
  function setCues(cues, meta) {
    subtitleLookup.close();
    const seq = ++cuesSeq;
    S.cues = cues.map((c) => ({
      start: c.start,
      end: c.end,
      text: c.text,
      translation: c.translation || '',
      tokens: c.tokens || LF.line(c.text, S.lang)
    }));
    S.cueIndex = -1;
    S.firedBefore.clear();
    S.firedAfter.clear();
    if (meta && meta.title) {
      S.lessonTitle = meta.title;
      S.lessonSub = meta.sub || '';
      el('lesson-title').textContent = S.lessonTitle;
      el('lesson-sub').textContent = S.lessonSub;
    }
    renderMarks();
    el('sub-line').innerHTML = '';
    el('sub-secondary').textContent = '';
    updateSubtitle(true);
    renderSide();
    if (S.lang === 'ja' && LF.analyzeLines) {
      LF.analyzeLines(S.cues.map((c) => c.text), 'ja').then((lines) => {
        if (seq !== cuesSeq) return;
        let changed = false;
        for (let i = 0; i < S.cues.length && i < lines.length; i++) {
          if (lines[i] && lines[i].length) {
            S.cues[i].tokens = lines[i];
            changed = true;
          }
        }
        if (changed) {
          renderMarks();
          renderSide();
          updateSubtitle(true);
        }
      });
    } else {
      LF.enrichFrequencies(S.cues.flatMap((c) => c.tokens)).then((n) => {
        if (seq !== cuesSeq) return;
        if (n) {
          renderSide();
          updateSubtitle(true);
        }
      });
    }
  }

  function applyCue(force) {
    const cue = currentCue();
    const line = el('sub-line');
    const sec = el('sub-secondary');
    if (!cue || !S.showSubs) {
      line.innerHTML = '';
      line.dataset.cue = '';
      sec.textContent = '';
      el('sub-badge').textContent = '';
      el('sub-box').style.visibility = 'hidden';
      subtitleLookup.refresh();
      return;
    }
    el('sub-box').style.visibility = 'visible';
    if (force || line.dataset.cue !== String(S.cueIndex)) {
      line.dataset.cue = String(S.cueIndex);
      LF.ui.renderLine(line, cue.tokens, S.lang, { markRecommended: true, text: cue.text });
      subtitleLookup.refresh();
      const st = LF.lineStats(cue.tokens);
      const rec = LF.isRecommended(cue.tokens, cue.text);
      const badge = el('sub-badge');
      if (rec) {
        badge.className = 'lf-sub-badge';
        badge.textContent = LF.t('适合学习 · 1 个生词');
      } else if (st.uniqueUnknown > 0) {
        badge.className = 'lf-sub-badge lf-sub-badge--new';
        badge.textContent = LF.t('{0} 个生词', st.uniqueUnknown);
      } else if (st.total > 0) {
        badge.className = 'lf-sub-badge';
        badge.textContent = LF.t('这句全认识');
      } else {
        badge.textContent = '';
      }
      sec.textContent = S.showSecondary && cue.translation ? cue.translation : '';
    }
    coverLine();
  }

  function updateSubtitle(force) {
    /* After stopping at the end of a sentence, stay on it although the time has just passed it. */
    const i = S.autoPaused && S.stoppedAt === S.cueIndex ? S.cueIndex : cueAt(S.t);
    const changed = i !== S.cueIndex;
    if (!force && !changed) {
      coverLine();
      return;
    }
    if (changed) {
      const prev = S.cueIndex;
      const holdPrev = S.initialized ? onCueChange(prev, i) : false;
      if (!holdPrev) S.cueIndex = i;
    }
    applyCue(force || changed);
    renderSideActive();
  }

  /* Cover the sentence and its translation while the practice settings say so. */
  function coverLine() {
    const cue = currentCue();
    if (!cue) return;
    const covered = !S.manualReveal && LF.coversText(cue, S.playing, S.stoppedAt === S.cueIndex);
    el('sub-line').classList.toggle('is-obscured', covered);
    el('sub-secondary').classList.toggle('is-obscured', covered);
  }

  /* Returns true while playback stays on the sentence that just ended. */
  function onCueChange(prev, next) {
    const ended = S.cues[prev];
    if (ended && !S.firedAfter.has(prev) && LF.stopsAt(ended, 'end')) {
      S.firedAfter.add(prev);
      S.cueIndex = prev;
      if (LF.data.settings.practice.replay) {
        seek(ended.start + S.subOffset + 0.02, true);
        S.cueIndex = prev;
      }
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
    S.stoppedAt = index;
    S.autoPaused = true;
    pause();
    const wait = LF.data.settings.practice.resumeSeconds;
    if (wait > 0) {
      S.resumeTimer = setTimeout(() => {
        if (S.autoPaused && !subtitleLookup.current?.sticky) play();
      }, wait * 1000);
    }
  }

  /* ---------------------------------------------------------------- rendering */
  function renderMarks() {
    const box = el('cue-marks');
    box.innerHTML = '';
    if (!S.duration) return;
    S.cues.forEach((c) => {
      const m = document.createElement('div');
      m.className = 'pl__cue-mark';
      m.style.left = Math.min(99.9, (c.start / S.duration) * 100) + '%';
      box.appendChild(m);
    });
  }

  const speakerNames = {};
  function renderSide() {
    const body = el('side-body');
    const stats = LF.lessonStats(S.cues);
    if (S.sidebar === 'vocab') body.innerHTML = vocabMarkup(stats);
    else if (S.sidebar === 'lines') body.innerHTML = linesMarkup();
    else body.innerHTML = statsMarkup(stats);
    bindSide(body, stats);
  }

  function vocabMarkup(stats) {
    let words = stats.unique.slice();
    const unknown = words.filter((w) => w.status === LF.STATUS.UNKNOWN || w.status === LF.STATUS.LEARNING);
    unknown.sort((a, b) => (a.freq ?? 99999) - (b.freq ?? 99999));
    const rating = LF.rating(stats.score);
    if (!stats.lines.length) return '<div class="lf-empty" style="padding:48px 16px">' + LF.t('<b>还没有打开视频</b>打开后，这里会列出这一课的生词。') + '</div>';
    return (
      '<div class="pl__comp">' + LF.ui.ring(stats.score, rating.color) +
      '<div class="pl__comp-meta"><b>' + rating.label + ' · ' + stats.score + '%</b><span>' + LF.t('{0} 个词 · {1} 个生词<br>{2} 句台词 · {3} 句适合学习', stats.totalTokens, stats.unknown, stats.lines.length, stats.recommended) + '</span></div></div>' +
      '<div class="pl__section-title"><b>' + LF.t('本课生词') + '</b><span>' + LF.t('{0} 个##词', unknown.length) + '</span></div>' +
      (unknown.length
        ? unknown.slice(0, 40).map(wordRow).join('')
        : '<div class="lf-empty" style="padding:22px 8px">' + LF.ui.rawIcon('spark') + '<div style="margin-top:8px">' + LF.t('这一课没有生词。换一个更难的示例，或者打开自己的视频。') + '</div></div>')
    );
  }

  function wordRow(t) {
    const hasCard = LF.data.cards.some((c) => c.key === t.key);
    return (
      '<div class="pl__word" data-key="' + LF.escapeHtml(t.key) + '">' +
      '<span class="pl__word-dot" data-s="' + (t.status || 'UNKNOWN') + '"></span>' +
      '<div class="pl__word-main"><div class="pl__word-w">' + LF.escapeHtml(t.surface) +
      (t.reading && t.reading !== t.surface ? ' <span style="font-size:10px;color:var(--lf-dim);font-weight:400">' + LF.escapeHtml(t.reading) + '</span>' : '') +
      '</div><div class="pl__word-m">' + LF.escapeHtml(t.meaning || LF.t('点开添加释义')) + '</div></div>' +
      (hasCard
        ? '<button class="pl__word-plus" title="' + LF.t('已在复习中') + '" style="color:var(--lf-teal);border-color:rgba(98,187,140,.45)">✓</button>'
        : '<button class="pl__word-plus" data-add="' + LF.escapeHtml(t.key) + '" title="' + LF.t('创建卡片') + '">' + LF.ui.rawIcon('plus') + '</button>') +
      '</div>'
    );
  }

  function linesMarkup() {
    return (
      '<div class="pl__section-title"><b>' + LF.t('字幕') + '</b><span>' + LF.t('{0} 句 · {1}', S.cues.length, LF.formatTime(S.duration)) + '</span></div>' +
      '<div class="pl__offset"><span>' + LF.t('字幕同步') + '</span>' +
      '<button class="lf-btn lf-btn--sm" data-offset="-0.2">−0.2s</button>' +
      '<button class="lf-btn lf-btn--sm" data-offset="-0.1">−0.1</button>' +
      '<button class="lf-btn lf-btn--sm" data-offset="0.1">+0.1</button>' +
      '<button class="lf-btn lf-btn--sm" data-offset="0.2">+0.2s</button></div>' +
      '<div style="margin-top:10px">' +
      S.cues
        .map(
          (c, i) =>
            '<div class="pl__cue' + (i === S.cueIndex ? ' is-on' : '') + '" data-cue="' + i + '">' +
            '<span class="pl__cue-time">' + LF.formatTime(c.start) + '</span>' +
            '<div style="flex:1;min-width:0"><div class="pl__cue-text">' + LF.escapeHtml(c.text) + '</div>' +
            (c.translation ? '<div class="pl__cue-trans">' + LF.escapeHtml(c.translation) + '</div>' : '') +
            '</div>' + (LF.isRecommended(c.tokens, c.text) ? '<span class="pl__cue-pick">' + LF.t('适合学习') + '</span>' : '') +
            '</div>'
        )
        .join('') +
      '</div>'
    );
  }

  function statsMarkup(stats) {
    const rating = LF.rating(stats.score);
    const bars = [
      { label: LF.t('已掌握'), n: stats.known, color: 'var(--lf-teal)' },
      { label: LF.t('学习中'), n: stats.learning, color: 'var(--lf-orange)' },
      { label: LF.t('忽略'), n: stats.ignored, color: 'var(--lf-dim)' },
      { label: LF.t('未知'), n: stats.unknown, color: 'var(--lf-pink)' }
    ];
    return (
      '<div class="pl__section-title"><b>' + LF.t('理解度') + '</b><span>' + rating.label + ' · ' + stats.score + '%</span></div>' +
      '<div class="pl__comp">' + LF.ui.ring(stats.score, rating.color) +
      '<div class="pl__comp-meta"><b>' + LF.t('{0} / {1} 词', stats.known, stats.uniqueTotal) + '</b><span>' + LF.t('台词里认识的词占 {0}%。<br>全认识 {1}% · 1 个生词 {2}% · 2+ 生词 {3}%', stats.coverage, stats.pcts.onlyKnown, stats.pcts.oneT, stats.pcts.multiple) + '</span></div></div>' +
      '<div class="pl__bars">' +
      bars.map((b) => '<div class="pl__bar-row"><span>' + b.label + '</span><div class="pl__bar"><i style="width:' + (stats.uniqueTotal ? Math.round((b.n / stats.uniqueTotal) * 100) : 0) + '%;background:' + b.color + '"></i></div><b>' + b.n + '</b></div>').join('') +
      '</div>' +
      '<div class="pl__section-title"><b>' + LF.t('句子') + '</b></div>' +
      '<div class="pl__bars">' +
      '<div class="pl__bar-row"><span>' + LF.t('1 个生词') + '</span><div class="pl__bar"><i style="width:' + (stats.lines.length ? Math.round((stats.oneT / stats.lines.length) * 100) : 0) + '%;background:var(--lf-orange)"></i></div><b>' + stats.oneT + '</b></div>' +
      '<div class="pl__bar-row"><span>' + LF.t('全认识') + '</span><div class="pl__bar"><i style="width:' + (stats.lines.length ? Math.round((stats.knownLines / stats.lines.length) * 100) : 0) + '%;background:var(--lf-teal)"></i></div><b>' + stats.knownLines + '</b></div>' +
      '<div class="pl__bar-row"><span>' + LF.t('2+ 生词') + '</span><div class="pl__bar"><i style="width:' + (stats.lines.length ? Math.round(((stats.multiUnknownLines ?? 0) / stats.lines.length) * 100) : 0) + '%;background:var(--lf-pink)"></i></div><b>' + (stats.multiUnknownLines ?? 0) + '</b></div>' +
      '</div>' +
      '<div class="pl__section-title"><b>' + LF.t('建议') + '</b></div>' +
      '<div style="color:var(--lf-muted);font-size:12px;line-height:1.75">' +
      (stats.recommended ? LF.t('这一课有 {0}{1}</b> 句适合学习：只有 1 个生词，其他词你都认识。', '<b style="color:var(--lf-orange)">', stats.recommended) : LF.t('先把生词点开、加进复习，或者换更简单的视频。')) +
      '</div>'
    );
  }

  function renderSideActive() {
    const b = el('side-body');
    b.querySelectorAll('.pl__cue').forEach((n) => n.classList.toggle('is-on', Number(n.dataset.cue) === S.cueIndex));
  }

  function bindSide(body, stats) {
    const byKey = new Map(stats.unique.map((t) => [t.key, t]));
    body.querySelectorAll('.pl__word').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-add]')) return;
        const t = byKey.get(row.dataset.key);
        if (!t) return;
        const cue = S.cues.find((c) => c.tokens.some((x) => x.key === t.key));
        subtitleLookup.open(t, row, cue, true);
      });
    });
    body.querySelectorAll('[data-add]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const t = byKey.get(btn.dataset.add);
        if (!t) return;
        const cue = S.cues.find((c) => c.tokens.some((x) => x.key === t.key));
        const term = t.base && t.base !== t.surface ? t.base : t.surface;
        const picked = await Promise.race([
          LF.cardMeaning(term, t.reading, t.meaning),
          new Promise((r) => setTimeout(() => r({ meaning: t.meaning, reading: t.reading }), 700))
        ]);
        const r = await LF.createCard({
          key: t.key, word: t.surface, base: t.base || t.surface,
          reading: picked.reading, meaning: picked.meaning,
          pos: t.pos || '', freq: t.freq,
          sentence: cue ? cue.text : '', translation: cue ? cue.translation : '',
          lang: S.lang, source: S.lessonTitle
        });
        LF.toast(r.existing ? LF.t('已经在复习队列里了') : LF.t('已创建卡片：{0}', t.surface));
        refreshStatuses();
      });
    });
    body.querySelectorAll('[data-cue]').forEach((row) => {
      row.addEventListener('click', () => {
        const i = Number(row.dataset.cue);
        seek(S.cues[i].start + S.subOffset + 0.01);
        if (S.playing) pause();
      });
    });
    body.querySelectorAll('[data-offset]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        S.subOffset = Math.round((S.subOffset + Number(btn.dataset.offset)) * 10) / 10;
        await LF.setSetting('subtitleOffset', S.subOffset);
        updateSubtitle(true);
        renderSide();
        LF.toast(LF.t('字幕同步 {0}{1} 秒', S.subOffset > 0 ? '+' : '', S.subOffset.toFixed(1)));
      });
    });
  }

  function refreshStatuses() {
    S.cues.forEach((c) => LF.decorate(c.tokens, S.lang));
    el('sub-line').dataset.cue = '';
    updateSubtitle(true);
    renderSide();
  }

  /* ---------------------------------------------------------------- playback */
  function setPlayingUI() {
    stage.classList.toggle('is-paused', !S.playing);
    stage.classList.toggle('is-playing', S.playing);
    el('c-play').innerHTML = LF.ui.rawIcon(S.playing ? 'pause' : 'play');
    el('bigplay').innerHTML = LF.ui.rawIcon(S.playing ? 'pause' : 'play');
    if (video && S.kind === 'video') {
      if (S.playing && video.paused) video.play().catch(() => {});
      if (!S.playing && !video.paused) video.pause();
    }
    if (demoAudio && S.kind === 'demo' && demoAudio.src) {
      if (S.playing && demoAudio.paused) demoAudio.play().catch(() => {});
      if (!S.playing && !demoAudio.paused) demoAudio.pause();
    }
  }
  function play() {
    if (!S.duration) return;
    subtitleLookup.playbackStarted();
    if (S.t >= S.duration - 0.05) S.t = 0;
    S.playing = true;
    S.autoPaused = false;
    S.manualReveal = false;
    clearTimeout(S.resumeTimer);
    if (video && S.kind === 'video') {
      video.currentTime = S.t;
      video.play().catch(() => {});
    }
    if (demoAudio && S.kind === 'demo' && demoAudio.src) {
      try {
        demoAudio.playbackRate = S.rate;
        demoAudio.currentTime = Math.min(S.t, isFinite(demoAudio.duration) ? Math.max(0, demoAudio.duration - 0.05) : S.t);
      } catch (e) {}
      demoAudio.play().catch(() => {});
    }
    setPlayingUI();
    updateSubtitle(true);
  }
  function pause() {
    S.playing = false;
    clearTimeout(S.resumeTimer);
    if (video && S.kind === 'video') video.pause();
    if (demoAudio && S.kind === 'demo') demoAudio.pause();
    setPlayingUI();
    updateSubtitle(true);
  }
  function toggle() {
    if (S.playing) {
      S.autoPaused = false;
      pause();
    } else play();
  }
  function seek(t, keepFired) {
    S.t = Math.max(0, Math.min(S.duration, t));
    if (video && S.kind === 'video') video.currentTime = S.t;
    if (demoAudio && S.kind === 'demo' && demoAudio.src) {
      try {
        demoAudio.currentTime = Math.min(S.t, isFinite(demoAudio.duration) ? Math.max(0, demoAudio.duration - 0.05) : S.t);
      } catch (e) {}
    }
    if (S.kind === 'demo') drawScene(S.t);
    if (!keepFired) {
      S.firedBefore.clear();
      S.firedAfter.clear();
      S.stoppedAt = -1;
      S.cueIndex = cueAt(S.t); // jumping away from a sentence is not the end of it
    }
    S.autoPaused = false;
    if (!keepFired) updateSubtitle(true);
    updateProgress();
  }
  function cueStartIndex() {
    if (S.cueIndex >= 0) return S.cueIndex;
    const i = cueAt(S.t);
    return i >= 0 ? i : 0;
  }
  function prevCue() {
    const i = cueAt(S.t);
    let target = i;
    if (i < 0) {
      for (let k = S.cues.length - 1; k >= 0; k--) if (S.cues[k].start <= S.t) { target = k; break; }
    } else if (S.t - S.cues[i].start < 1.2) {
      target = Math.max(0, i - 1);
    }
    if (target >= 0) {
      pause();
      seek(S.cues[target].start + S.subOffset + 0.01);
    }
  }
  function nextCue() {
    const i = cueAt(S.t);
    let target = i + 1;
    if (i < 0) {
      target = S.cues.findIndex((c) => c.start + S.subOffset > S.t);
    }
    if (target >= 0 && target < S.cues.length) {
      pause();
      seek(S.cues[target].start + S.subOffset + 0.01);
    }
  }
  function replay() {
    const cue = currentCue();
    if (cue) {
      S.autoPaused = false;
      pause();
      seek(cue.start + S.subOffset + 0.01);
      if (S.kind === 'demo') {
        play();
      } else {
        play();
      }
    }
  }

  function loopBackIfNeeded() {
    if (!S.loopLine) return false;
    const cue = currentCue();
    if (!cue) return false;
    const end = cue.end + S.subOffset;
    if (S.t < end - 0.03) return false;
    S.t = Math.max(0, cue.start + S.subOffset + 0.01);
    if (video && S.kind === 'video') {
      video.currentTime = S.t;
      if (S.playing) video.play().catch(() => {});
    }
    if (demoAudio && S.kind === 'demo' && demoAudio.src) {
      try { demoAudio.currentTime = S.t; } catch (e) {}
      if (S.playing) demoAudio.play().catch(() => {});
    }
    updateSubtitle(true);
    updateProgress();
    return true;
  }

  function editCurrentCue() {
    const cue = currentCue();
    if (!cue) { LF.toast(LF.t('先播放到一句字幕'), 'warn'); return; }
    const wasPlaying = S.playing;
    if (wasPlaying) pause();
    const back = document.createElement('div');
    back.className = 'lf-modal-back';
    back.innerHTML =
      '<div class="lf-modal"><h3>' + LF.t('编辑这句字幕') + '</h3><p>' + LF.t('修改只影响当前这次播放；原文与时间轴不会被覆盖。') + '</p>' +
      '<textarea class="lf-textarea" data-text rows="3">' + LF.escapeHtml(cue.text) + '</textarea>' +
      '<input class="lf-input" data-translation style="margin-top:9px" placeholder="' + LF.t('翻译（可留空）') + '" value="' + LF.escapeHtml(cue.translation || '') + '">' +
      '<div class="lf-row" style="justify-content:flex-end;margin-top:14px"><button class="lf-btn" data-cancel>' + LF.t('取消') + '</button><button class="lf-btn lf-btn--primary" data-ok>' + LF.t('保存这句') + '</button></div></div>';
    document.body.appendChild(back);
    const ta = back.querySelector('[data-text]');
    ta.focus();
    ta.select();
    const done = (save) => {
      if (save) {
        const text = ta.value.trim();
        if (text) {
          cue.text = text;
          cue.translation = back.querySelector('[data-translation]').value.trim();
          cue.tokens = LF.line(text, S.lang);
          updateSubtitle(true);
          renderSide();
          if (S.lang === 'ja' && LF.analyzeLines) {
            LF.analyzeLines([text], 'ja').then((lines) => {
              if (lines && lines[0] && cue.text === text) {
                cue.tokens = lines[0];
                updateSubtitle(true);
                renderSide();
              }
            });
          }
          LF.toast(LF.t('这一句已更新'));
        }
      }
      back.remove();
      if (wasPlaying) play();
    };
    back.querySelector('[data-cancel]').addEventListener('click', () => done(false));
    back.addEventListener('click', (e) => { if (e.target === back) done(false); });
    back.querySelector('[data-ok]').addEventListener('click', () => done(true));
    ta.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(false); if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') done(true); });
  }

  function captureFrame() {
    if (S.kind === 'demo') {
      try { return Promise.resolve(canvas.toDataURL('image/png')); } catch (e) { return Promise.resolve(null); }
    }
    if (S.kind === 'video' && video && video.videoWidth) {
      try {
        const c = document.createElement('canvas');
        c.width = video.videoWidth;
        c.height = video.videoHeight;
        c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
        return Promise.resolve(c.toDataURL('image/png'));
      } catch (e) {
        return Promise.resolve(null);
      }
    }
    return Promise.resolve(null);
  }

  function updateProgress() {
    const d = S.duration || 1;
    el('played').style.width = Math.min(100, (S.t / d) * 100) + '%';
    el('time').textContent = LF.formatTime(S.t) + ' / ' + LF.formatTime(S.duration);
  }

  /* -------------------------------------------------------------- demo scene */
  let lastTs = 0;
  function frame(ts) {
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    if (S.kind === 'demo' && S.playing) {
      if (demoAudio && demoAudio.src && demoAudio.readyState >= 2 && !demoAudio.paused) {
        S.t = demoAudio.currentTime;
      } else {
        S.t += dt * S.rate;
      }
      if (S.t >= S.duration || (demoAudio && demoAudio.ended)) {
        S.t = S.duration;
        S.playing = false;
        if (demoAudio) demoAudio.pause();
        setPlayingUI();
      }
      loopBackIfNeeded();
      updateSubtitle();
      updateProgress();
      drawScene(S.t);
    }
    if (S.kind === 'video' && S.playing) {
      const vt = video.currentTime;
      if (Math.abs(vt - S.t) > 0.0005) S.t = vt;
      loopBackIfNeeded();
      updateSubtitle();
      updateProgress();
    }
    requestAnimationFrame(frame);
  }

  function resizeCanvas() {
    const r = stage.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(2, Math.round(r.width * dpr));
    canvas.height = Math.max(2, Math.round(r.height * dpr));
    canvas.style.width = r.width + 'px';
    canvas.style.height = r.height + 'px';
    if (S.kind === 'demo') drawScene(S.t);
  }

  function drawScene(t) {
    const w = canvas.width / (Math.min(2, window.devicePixelRatio || 1));
    const h = canvas.height / (Math.min(2, window.devicePixelRatio || 1));
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, w, h);
    const kind = S.demo ? S.demo.scene : 'ramen';
    if (kind === 'morning') drawMorning(ctx2d, w, h, t);
    else drawRamen(ctx2d, w, h, t);
  }

  function drawRamen(c, w, h, t) {
    const zoom = 1.015 + Math.sin(t * 0.09) * 0.008;
    c.save();
    c.translate(w / 2, h / 2);
    c.scale(zoom, zoom);
    c.translate(-w / 2, -h / 2);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#140f26');
    g.addColorStop(0.55, '#241426');
    g.addColorStop(1, '#0d0a14');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);

    /* back wall panels */
    c.fillStyle = 'rgba(255,255,255,0.025)';
    for (let i = 0; i < 6; i++) c.fillRect(w * 0.08 + i * w * 0.15, h * 0.16, w * 0.11, h * 0.4);
    /* shelves */
    c.fillStyle = 'rgba(0,0,0,0.28)';
    for (let s = 0; s < 2; s++) c.fillRect(w * 0.08, h * (0.24 + s * 0.16), w * 0.4, 6);
    for (let i = 0; i < 9; i++) {
      const bx = w * (0.1 + (i % 5) * 0.075);
      const by = h * (0.19 + Math.floor(i / 5) * 0.16);
      c.fillStyle = ['#7a4a2a', '#3d2a3f', '#5b3a2c', '#2f3b4a'][i % 4];
      c.beginPath();
      c.roundRect(bx, by, 9, 18, 3);
      c.fill();
    }
    /* warm glow */
    const glow = c.createRadialGradient(w * 0.5, h * 0.28, 10, w * 0.5, h * 0.28, w * 0.45);
    glow.addColorStop(0, 'rgba(255,170,90,0.28)');
    glow.addColorStop(1, 'rgba(255,120,60,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);

    /* noren curtains */
    for (let i = 0; i < 5; i++) {
      const px = w * 0.12 + i * w * 0.152;
      const pw = w * 0.138;
      c.fillStyle = i === 2 ? '#2a2048' : '#241b3f';
      c.beginPath();
      c.moveTo(px, 0);
      c.lineTo(px + pw, 0);
      c.lineTo(px + pw, h * 0.19);
      c.quadraticCurveTo(px + pw / 2, h * 0.225 + Math.sin(t * 0.6 + i) * 2, px, h * 0.19);
      c.closePath();
      c.fill();
    }
    c.strokeStyle = 'rgba(138,164,255,0.6)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(w * 0.5, h * 0.105, Math.min(w, h) * 0.036, 0, Math.PI * 2);
    c.stroke();

    /* lanterns */
    [[0.13, 0.34], [0.87, 0.29]].forEach((p, i) => {
      const lx = w * p[0] + Math.sin(t * 0.7 + i * 2) * 4;
      const ly = h * p[1];
      c.strokeStyle = 'rgba(0,0,0,0.5)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(lx, 0);
      c.lineTo(lx, ly - 26);
      c.stroke();
      const lg = c.createRadialGradient(lx, ly, 3, lx, ly, 52);
      lg.addColorStop(0, 'rgba(255,190,110,0.55)');
      lg.addColorStop(1, 'rgba(255,120,60,0)');
      c.fillStyle = lg;
      c.beginPath(); c.arc(lx, ly, 54, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#d9703f';
      c.beginPath(); c.ellipse(lx, ly, 15, 21, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(255,220,170,0.55)';
      c.lineWidth = 1;
      for (let k = -1; k <= 1; k++) { c.beginPath(); c.ellipse(lx, ly, 15 - Math.abs(k) * 5, 21, 0, 0, Math.PI * 2); c.stroke(); }
    });

    /* shoji window on the right wall */
    c.fillStyle = 'rgba(255,205,150,0.05)';
    c.beginPath(); c.roundRect(w * 0.71, h * 0.18, w * 0.16, h * 0.22, 4); c.fill();
    c.strokeStyle = 'rgba(255,210,160,0.16)';
    c.lineWidth = 1;
    c.strokeRect(w * 0.71, h * 0.18, w * 0.16, h * 0.22);
    for (let i = 1; i < 4; i++) {
      c.beginPath(); c.moveTo(w * 0.71 + (w * 0.16 * i) / 4, h * 0.18); c.lineTo(w * 0.71 + (w * 0.16 * i) / 4, h * 0.4); c.stroke();
    }
    c.beginPath(); c.moveTo(w * 0.71, h * 0.29); c.lineTo(w * 0.87, h * 0.29); c.stroke();

    /* counter */
    const counterY = h * 0.6;
    const cg = c.createLinearGradient(0, counterY, 0, h);
    cg.addColorStop(0, '#3a2420');
    cg.addColorStop(1, '#140d10');
    c.fillStyle = cg;
    c.fillRect(0, counterY, w, h - counterY);
    c.fillStyle = 'rgba(255,180,110,0.10)';
    c.fillRect(0, counterY, w, 2);

    /* bowls */
    const bowls = [
      { x: w * 0.34, y: h * 0.72, r: Math.min(w, h) * 0.105, hue: '#c9452f' },
      { x: w * 0.61, y: h * 0.755, r: Math.min(w, h) * 0.115, hue: '#b23d2c' }
    ];
    bowls.forEach((b, bi) => {
      c.save();
      c.translate(b.x, b.y);
      /* shadow */
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.beginPath(); c.ellipse(0, b.r * 0.38, b.r * 1.15, b.r * 0.25, 0, 0, Math.PI * 2); c.fill();
      /* bowl body */
      const bg = c.createLinearGradient(0, -b.r * 0.4, 0, b.r * 0.5);
      bg.addColorStop(0, b.hue);
      bg.addColorStop(1, '#6d2118');
      c.fillStyle = bg;
      c.beginPath();
      c.moveTo(-b.r, -b.r * 0.2);
      c.quadraticCurveTo(-b.r * 0.8, b.r * 0.55, 0, b.r * 0.55);
      c.quadraticCurveTo(b.r * 0.8, b.r * 0.55, b.r, -b.r * 0.2);
      c.closePath();
      c.fill();
      /* rim */
      c.strokeStyle = 'rgba(255,235,210,0.9)';
      c.lineWidth = 2.2;
      c.beginPath(); c.ellipse(0, -b.r * 0.2, b.r, b.r * 0.24, 0, 0, Math.PI * 2); c.stroke();
      /* broth */
      c.fillStyle = '#d9a05e';
      c.beginPath(); c.ellipse(0, -b.r * 0.19, b.r * 0.92, b.r * 0.2, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f0c987';
      c.beginPath(); c.ellipse(-b.r * 0.18, -b.r * 0.22, b.r * 0.38, b.r * 0.1, 0.2, 0, Math.PI * 2); c.fill();
      /* egg */
      c.fillStyle = '#f7e9cf';
      c.beginPath(); c.ellipse(b.r * 0.3, -b.r * 0.2, b.r * 0.22, b.r * 0.12, -0.3, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f0b13d';
      c.beginPath(); c.ellipse(b.r * 0.31, -b.r * 0.2, b.r * 0.09, b.r * 0.06, -0.3, 0, Math.PI * 2); c.fill();
      /* nori */
      c.fillStyle = '#1d2a26';
      c.save(); c.rotate(-0.22); c.fillRect(-b.r * 0.42, -b.r * 0.62, b.r * 0.34, b.r * 0.42); c.restore();
      /* steam */
      for (let s = 0; s < 3; s++) {
        const phase = t * 0.55 + s * 1.9 + bi;
        c.strokeStyle = 'rgba(255,255,255,' + (0.09 + 0.05 * Math.sin(phase)) + ')';
        c.lineWidth = 7;
        c.lineCap = 'round';
        c.beginPath();
        const sx = -b.r * 0.3 + s * b.r * 0.3;
        c.moveTo(sx, -b.r * 0.45);
        c.bezierCurveTo(sx + Math.sin(phase) * 16, -b.r * 1.1, sx - Math.sin(phase) * 20, -b.r * 1.6, sx + Math.sin(phase + 1) * 12, -b.r * 2.1);
        c.stroke();
      }
      c.restore();
    });

    /* chopsticks */
    c.save();
    c.translate(w * 0.72, h * 0.7);
    c.rotate(-0.32);
    c.fillStyle = '#8b5a3c';
    c.fillRect(0, 0, w * 0.14, 4);
    c.fillRect(0, 9, w * 0.14, 4);
    c.restore();

    /* bokeh */
    for (let i = 0; i < 14; i++) {
      const bx = ((i * 137.5 + t * (4 + (i % 3))) % (w + 60)) - 30;
      const by = h * (0.12 + ((i * 53) % 50) / 100);
      const r = 1.2 + (i % 4) * 1.3;
      c.fillStyle = 'rgba(255,190,130,' + (0.06 + (i % 3) * 0.03) + ')';
      c.beginPath(); c.arc(bx, by, r, 0, Math.PI * 2); c.fill();
    }
    /* vignette */
    const vg = c.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.35, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = vg;
    c.fillRect(0, 0, w, h);
    c.restore();
  }

  function drawMorning(c, w, h, t) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#13233f');
    g.addColorStop(0.42, '#5b5570');
    g.addColorStop(0.62, '#d98a63');
    g.addColorStop(1, '#f3c08a');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    /* sun */
    const sy = h * 0.5;
    const sg = c.createRadialGradient(w * 0.68, sy, 4, w * 0.68, sy, 90);
    sg.addColorStop(0, 'rgba(255,230,180,0.95)');
    sg.addColorStop(0.4, 'rgba(255,180,110,0.4)');
    sg.addColorStop(1, 'rgba(255,160,100,0)');
    c.fillStyle = sg;
    c.beginPath(); c.arc(w * 0.68, sy, 90, 0, Math.PI * 2); c.fill();
    /* skyline */
    c.fillStyle = 'rgba(20,18,36,0.72)';
    let x = 0;
    let i = 0;
    while (x < w) {
      const bw = 30 + ((i * 37) % 50);
      const bh = 40 + ((i * 53) % 110);
      c.fillRect(x, h * 0.58 - bh, bw, bh + 10);
      c.fillStyle = 'rgba(255,200,130,0.5)';
      for (let wy = 0; wy < 3; wy++) for (let wx = 0; wx < 2; wx++) if ((i + wx + wy) % 3) c.fillRect(x + 8 + wx * 13, h * 0.58 - bh + 10 + wy * 18, 6, 7);
      c.fillStyle = 'rgba(20,18,36,0.72)';
      x += bw + 6;
      i++;
    }
    /* window frame */
    const frame = 'rgba(30,20,28,0.9)';
    c.fillStyle = frame;
    c.fillRect(0, 0, w, h * 0.06);
    c.fillRect(0, 0, w * 0.05, h);
    c.fillRect(0, h * 0.9, w, h * 0.1);
    c.fillRect(w * 0.95, 0, w * 0.05, h);
    c.fillRect(w * 0.48, 0, 8, h * 0.9);
    c.fillRect(0, h * 0.42, w, 8);
    /* light rays */
    c.save();
    c.globalAlpha = 0.1 + Math.sin(t * 0.4) * 0.02;
    c.fillStyle = '#ffe0b0';
    c.beginPath();
    c.moveTo(w * 0.66, h * 0.5);
    c.lineTo(w * 0.2, h);
    c.lineTo(w * 0.52, h);
    c.lineTo(w * 0.76, h * 0.5);
    c.closePath(); c.fill();
    c.restore();
    /* table + cup */
    c.fillStyle = '#2a1b1c';
    c.beginPath();
    c.moveTo(0, h * 0.9);
    c.lineTo(w, h * 0.9);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.closePath(); c.fill();
    const cx = w * 0.28, cy = h * 0.85;
    c.fillStyle = '#efe6db';
    c.beginPath(); c.ellipse(cx, cy, 36, 12, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.roundRect(cx - 26, cy - 26, 52, 28, [4, 4, 12, 12]); c.fill();
    c.fillStyle = '#5b3520';
    c.beginPath(); c.ellipse(cx, cy - 26, 26, 8, 0, 0, Math.PI * 2); c.fill();
    /* steam */
    for (let s = 0; s < 2; s++) {
      const ph = t * 0.7 + s * 2;
      c.strokeStyle = 'rgba(255,255,255,0.22)';
      c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(cx - 8 + s * 14, cy - 32);
      c.bezierCurveTo(cx - 8 + s * 14 + Math.sin(ph) * 10, cy - 60, cx - 8 + s * 14 - Math.sin(ph) * 12, cy - 76, cx - 8 + s * 14 + Math.sin(ph) * 7, cy - 96);
      c.stroke();
    }
    /* plant */
    c.fillStyle = '#3a2a22';
    c.beginPath(); c.roundRect(w * 0.82, h * 0.76, 42, 46, [4, 4, 10, 10]); c.fill();
    c.fillStyle = '#2f5c48';
    for (let p = 0; p < 5; p++) {
      c.save();
      c.translate(w * 0.82 + 21, h * 0.76);
      c.rotate(-0.7 + p * 0.34 + Math.sin(t * 0.4 + p) * 0.03);
      c.beginPath(); c.ellipse(0, -30, 9, 26, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    /* vignette */
    const vg = c.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.4, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.4)');
    c.fillStyle = vg;
    c.fillRect(0, 0, w, h);
  }

  /* ---------------------------------------------------------------- lookups */
  function lookupContext(cue) {
    return {
      lang: S.lang,
      sentence: cue && LF.data.settings.dictionary.showSentence ? cue.text : '',
      translation: cue ? cue.translation : '',
      source: S.lessonTitle,
      captureMedia: () => LF.anki && LF.anki.captureMedia
        ? LF.anki.captureMedia({ frame: captureFrame, video: S.kind === 'video' ? video : null, cue: cue || S.cues[S.cueIndex], offset: S.subOffset, toast: LF.toast })
        : Promise.resolve({}),
      onStatus: refreshStatuses
    };
  }

  const subBox = el('sub-box');
  const subtitleLookup = LF.ui.bindVideoLookup(el('sub-line'), subBox, {
    context: lookupContext,
    getCue: currentCue,
    isDragging: () => S.draggingSub,
    isPlaying: () => S.playing,
    pause,
    play
  });
  LF.ui.bindSubtitleDrag(subBox, el('sub-drag'), {
    look: () => LF.data.settings.look.player,
    area: () => stage.getBoundingClientRect(),
    clamp: clampPlayerSubtitleCoords,
    setDragging: (on) => {
      S.draggingSub = on;
      if (on) subtitleLookup.dragStarted();
    },
    place: (at) => {
      const layer = el('subs-layer');
      layer.style.bottom = at.y + '%';
      layer.style.transform = at.x ? 'translateX(' + at.x + '%)' : '';
    },
    onMove: (at, offsetText) => {
      if (stylePop.hidden) return;
      stylePop.querySelector('[data-sp-range="bottom"]').value = String(at.y);
      stylePop.querySelector('[data-sp-val="bottom"]').textContent = at.y + '%';
      stylePop.querySelector('[data-sp-range="shift"]').value = String(at.x);
      stylePop.querySelector('[data-sp-val="shift"]').textContent = offsetText;
    },
    onReset: () => {
      applySubtitleAppearance(LF.data.settings);
      if (!stylePop.hidden) renderStylePop();
    },
    toast: LF.toast
  });
  /* ----------------------------------------------------------------- controls */
  function openPage(path) {
    const url = chrome.runtime.getURL(path);
    if (chrome.tabs) chrome.tabs.create({ url });
    else window.open(url, '_blank');
  }
  el('btn-settings').addEventListener('click', () => openPage('pages/settings/index.html'));
  el('btn-video').addEventListener('click', () => el('file-video').click());
  el('btn-subs').addEventListener('click', () => el('file-subs').click());
  el('bigplay').addEventListener('click', toggle);
  el('c-play').addEventListener('click', toggle);
  el('c-prev').addEventListener('click', prevCue);
  el('c-next').addEventListener('click', nextCue);
  el('c-replay').addEventListener('click', replay);
  el('c-loop').addEventListener('click', () => {
    S.loopLine = !S.loopLine;
    el('c-loop').classList.toggle('is-on', S.loopLine);
    LF.toast(S.loopLine ? LF.t('循环当前这句') : LF.t('已关闭逐句循环'));
  });
  el('c-edit').addEventListener('click', editCurrentCue);
  el('speed').addEventListener('change', (e) => {
    S.rate = Number(e.target.value);
    video.playbackRate = S.rate;
    if (demoAudio) demoAudio.playbackRate = S.rate;
  });
  const setPractice = async (key, value, list) => {
    S.manualReveal = false;
    await LF.setSetting('practice.' + key, value);
    renderSide();
    LF.toast(LF.practiceName(list, value));
  };
  el('stop').addEventListener('change', (e) => setPractice('stop', e.target.value, LF.PRACTICE_STOPS));
  el('c-cc').addEventListener('click', () => {
    S.showSubs = !S.showSubs;
    el('c-cc').classList.toggle('is-on', S.showSubs);
    applyCue();
  });
  el('c-secondary').addEventListener('click', () => {
    S.showSecondary = !S.showSecondary;
    el('c-secondary').classList.toggle('is-on', S.showSecondary);
    el('sub-line').dataset.cue = '';
    applyCue();
  });
  let styleSaveTimer = null;
  function renderStylePop() {
    const look = LF.data.settings.look.player;
    stylePop.innerHTML =
      '<div class="pl__style-head"><b>' + LF.t('播放器字幕外观') + '</b><button class="lf-lookup__x" data-sp-close>×</button></div>' +
      LF.LOOK_SLIDERS.map(([key, name, min, max, step]) =>
        '<label class="pl__style-row"><span>' + name + ' <b data-sp-val="' + key + '">' + LF.lookText(key, look[key]) + '</b></span>' +
        '<input type="range" data-sp-range="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + look[key] + '"></label>').join('') +
      '<label class="pl__style-row"><span>' + LF.t('字幕什么时候显示') + '</span><select class="lf-select" id="text">' + choices(LF.PRACTICE_TEXT, LF.data.settings.practice.text) + '</select></label>' +
      '<div class="pl__style-colors">' +
      '<label><span>' + LF.t('日文颜色') + '</span><input type="color" data-sp-color="color" value="' + LF.escapeHtml(look.color) + '"></label>' +
      '<label><span>' + LF.t('译文颜色') + '</span><input type="color" data-sp-color="translationColor" value="' + LF.escapeHtml(look.translationColor) + '"></label>' +
      '</div>' +
      '<div class="lf-row" style="justify-content:space-between;margin-top:8px;gap:6px">' +
      '<button class="lf-btn lf-btn--sm" data-sp-reset-pos>' + LF.t('恢复位置') + '</button>' +
      '<button class="lf-btn lf-btn--sm" data-sp-reset>' + LF.t('恢复默认') + '</button>' +
      '<button class="lf-btn lf-btn--sm lf-btn--ghost" data-sp-more>' + LF.t('更多设置 →') + '</button></div>';
    const commit = (key, val) => {
      LF.data.settings.look.player[key] = val;
      applySubtitleAppearance(LF.data.settings);
      clearTimeout(styleSaveTimer);
      styleSaveTimer = setTimeout(() => LF.save('settings'), 120);
    };
    el('text').addEventListener('change', (e) => setPractice('text', e.target.value, LF.PRACTICE_TEXT));
    stylePop.querySelector('[data-sp-close]').addEventListener('click', () => {
      stylePop.hidden = true;
      el('c-style').classList.remove('is-on');
    });
    stylePop.querySelectorAll('[data-sp-range]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.spRange;
        const val = Number(inp.value);
        stylePop.querySelector('[data-sp-val="' + key + '"]').textContent = LF.lookText(key, val);
        commit(key, val);
      });
    });
    stylePop.querySelectorAll('[data-sp-color]').forEach((inp) => {
      inp.addEventListener('input', () => commit(inp.dataset.spColor, inp.value));
    });
    stylePop.querySelector('[data-sp-reset-pos]').addEventListener('click', async () => {
      LF.resetLook(LF.data.settings.look.player, ['bottom', 'shift']);
      await LF.save('settings');
      applySubtitleAppearance(LF.data.settings);
      renderStylePop();
      LF.toast(LF.t('已恢复默认字幕位置'));
    });
    stylePop.querySelector('[data-sp-reset]').addEventListener('click', async () => {
      LF.resetLook(LF.data.settings.look.player);
      await LF.save('settings');
      applySubtitleAppearance(LF.data.settings);
      renderStylePop();
      LF.toast(LF.t('已恢复默认字幕外观'));
    });
    stylePop.querySelector('[data-sp-more]').addEventListener('click', () => openPage('pages/settings/index.html#subtitles-player'));
  }
  el('c-style').addEventListener('click', () => {
    const open = stylePop.hidden;
    stylePop.hidden = !open;
    el('c-style').classList.toggle('is-on', open);
    if (open) renderStylePop();
  });
  el('c-side').addEventListener('click', () => {
    el('side').classList.toggle('is-hidden');
    el('c-side').classList.toggle('is-on', !el('side').classList.contains('is-hidden'));
    resizeCanvas();
  });

  const timeline = el('timeline');
  function seekFromEvent(e) {
    const r = timeline.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    pause();
    seek(p * S.duration);
  }
  let dragging = false;
  timeline.addEventListener('pointerdown', (e) => {
    dragging = true;
    timeline.setPointerCapture(e.pointerId);
    seekFromEvent(e);
  });
  timeline.addEventListener('pointermove', (e) => { if (dragging) seekFromEvent(e); });
  timeline.addEventListener('pointerup', () => { dragging = false; });
  timeline.addEventListener('pointercancel', () => { dragging = false; });

  el('file-video').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) openVideo(f);
    e.target.value = '';
  });
  el('file-subs').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) loadSubtitleFile(f);
    e.target.value = '';
  });
  el('demo-select').addEventListener('change', (e) => {
    if (e.target.value === 'home') {
      showEmptyStage();
      return;
    }
    if (e.target.value === 'file') {
      el('file-video').click();
      e.target.value = S.demoId || 'home';
      return;
    }
    loadDemo(e.target.value, { paused: false });
  });

  ['dragenter', 'dragover'].forEach((ev) =>
    stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.add('is-dragging'); })
  );
  ['dragleave', 'drop'].forEach((ev) =>
    stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.remove('is-dragging'); })
  );
  stage.addEventListener('drop', (e) => {
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    if (!files.length) return;
    const isVideoFile = (f) => /^video\//.test(f.type) || /\.(mp4|webm|mkv|mov|m4v|ogv)$/i.test(f.name);
    const isSubFile = (f) => /\.(srt|vtt|txt)$/i.test(f.name) || /^text\//.test(f.type);
    const vidFile = files.find(isVideoFile);
    const subFile = files.find((f) => f !== vidFile && isSubFile(f));
    if (vidFile) openVideo(vidFile, !!subFile);
    if (subFile) loadSubtitleFile(subFile);
    if (!vidFile && !subFile) LF.toast(LF.t('不支持的文件格式，请拖入视频（MP4/WebM/MKV）或字幕（SRT/VTT）'), 'warn');
  });

  document.addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test((e.target.tagName || '')) || e.target.isContentEditable) return;
    if (e.key === ' ') { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prevCue(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nextCue(); }
    else if (e.key === 'r' || e.key === 'R') replay();
    else if (e.key === 'l' || e.key === 'L') {
      S.loopLine = !S.loopLine;
      el('c-loop').classList.toggle('is-on', S.loopLine);
      LF.toast(S.loopLine ? LF.t('循环当前这句') : LF.t('已关闭逐句循环'));
    }
    else if (e.key === 'e' || e.key === 'E') editCurrentCue();
    else if (e.key === 'b' || e.key === 'B') {
      S.showSecondary = !S.showSecondary;
      el('c-secondary').classList.toggle('is-on', S.showSecondary);
      el('sub-line').dataset.cue = '';
      applyCue(true);
      LF.toast(S.showSecondary ? LF.t('已显示双语副字幕') : LF.t('已隐藏双语副字幕'));
    }
    else if (e.key === 'h' || e.key === 'H') {
      S.manualReveal = !S.manualReveal;
      coverLine();
      LF.toast(S.manualReveal ? LF.t('先显示字幕，继续播放后恢复') : LF.t('已恢复原来的显示方式'));
    }
    else if (e.key === 'c' || e.key === 'C') {
      const lookup = subtitleLookup.current;
      if (lookup) {
        const tok = lookup.token;
        const cue = lookup.cue || currentCue();
        (async () => {
          const media = LF.anki && LF.anki.captureMedia
            ? await LF.anki.captureMedia({ frame: captureFrame, video: S.kind === 'video' ? video : null, cue: cue, offset: S.subOffset, toast: LF.toast })
            : {};
          const picked = await LF.cardMeaning(tok.base || tok.surface, tok.reading, tok.meaning);
          await LF.createCard({
            key: tok.key, word: tok.surface, base: tok.base || tok.surface,
            reading: picked.reading, meaning: picked.meaning, pos: tok.pos || '', freq: tok.freq,
            sentence: cue ? cue.text : '', translation: cue ? cue.translation : '',
            lang: S.lang, source: S.lessonTitle, anki: media
          });
          LF.toast(LF.t('已创建卡片：{0}', tok.surface));
          refreshStatuses();
        })();
      } else if (S.cueIndex >= 0) {
        const unk = S.cues[S.cueIndex].tokens.find((t) => t.isWord && !t.grammar && t.status === LF.STATUS.UNKNOWN);
        if (unk) subtitleLookup.open(unk, el('sub-line'), S.cues[S.cueIndex], true);
      }
    } else if (e.key === 's' || e.key === 'S') {
      S.showSubs = !S.showSubs;
      el('c-cc').classList.toggle('is-on', S.showSubs);
      applyCue(true);
    } else if (e.key === 'Escape') subtitleLookup.close();
  });

  /* ------------------------------------------------------------------ loaders */
  function showEmptyStage() {
    S.kind = 'empty';
    S.demo = null;
    S.demoId = null;
    S.duration = 0;
    S.t = 0;
    S.playing = false;
    stage.classList.remove('is-video');
    stage.classList.add('is-empty');
    el('lesson-title').textContent = LF.t('本地视频播放器');
    el('lesson-sub').textContent = LF.t('拖入本地视频与 SRT / VTT 字幕，或前往 YouTube 观看日语视频');
    el('sub-box').style.visibility = 'hidden';
    el('demo-select').value = 'home';
    setPlayingUI();
    renderSide();
  }

  function loadDemo(id, opts) {
    if (!LF_DEMOS || !LF_DEMOS.length) {
      showEmptyStage();
      return;
    }
    const demo = LF_DEMOS.find((d) => d.id === id) || LF_DEMOS[0];
    subtitleLookup.close(false);
    if (S.videoObjectUrl) {
      try { URL.revokeObjectURL(S.videoObjectUrl); } catch (e) {}
      S.videoObjectUrl = null;
    }
    S.demo = demo;
    S.demoId = demo.id;
    S.lang = demo.lang || 'ja';
    S.duration = demo.duration || (demo.lines[demo.lines.length - 1].end + 0.8);

    const cues = demo.lines.map((l) => ({ start: l.start, end: l.end, text: l.text, translation: l.translation }));
    const prepared = LF.prepareCues(cues, S.lang);
    setCues(prepared, { title: demo.title, sub: demo.subtitle });
    S.initialized = true;
    S.playing = false;
    el('demo-select').value = demo.id;

    // Real open-licensed native Japanese video path (plays through genuine <video> element)
    if (demo.video) {
      S.kind = 'video';
      if (demoAudio) { demoAudio.pause(); demoAudio.removeAttribute('src'); }
      stage.classList.add('is-video');
      stage.classList.remove('is-empty');
      const startT = opts && typeof opts.t === 'number' ? opts.t : 0.2;
      S.t = startT;
      video.src = demo.video;
      video.load();
      video.onloadedmetadata = () => {
        if (S.demoId !== demo.id) return;
        if (isFinite(video.duration) && video.duration > 1) S.duration = video.duration;
        S.rate = Number(el('speed').value) || 1;
        video.playbackRate = S.rate;
        try { video.currentTime = Math.min(S.t, Math.max(0, S.duration - 0.1)); } catch (e) {}
        renderMarks();
        updateProgress();
        updateSubtitle(true);
        if (opts && opts.paused === false) play();
      };
      video.onended = () => {
        if (S.demoId === demo.id) { S.playing = false; setPlayingUI(); }
      };
      video.onerror = () => LF.toast(LF.t('示例视频加载失败，请检查扩展文件完整性'), 'warn');
      setPlayingUI();
      updateSubtitle(true);
      LF.saveLesson({ id: 'demo:' + demo.id, title: demo.title, url: 'demo:' + demo.id, lang: S.lang, lines: cues });
      return;
    }

    S.kind = 'demo';
    stage.classList.remove('is-video', 'is-empty');
    video.pause();
    video.removeAttribute('src');
    if (demoAudio) {
      demoAudio.pause();
      if (demo.audio) {
        demoAudio.src = demo.audio;
        demoAudio.playbackRate = S.rate;
        if ('preservesPitch' in demoAudio) demoAudio.preservesPitch = true;
        demoAudio.onloadedmetadata = () => {
          if (S.kind === 'demo' && S.demoId === demo.id && isFinite(demoAudio.duration) && demoAudio.duration > 1) {
            S.duration = Math.max(demoAudio.duration, demo.lines[demo.lines.length - 1].end + 0.4);
            renderMarks();
            updateProgress();
          }
        };
        demoAudio.onended = () => {
          if (S.kind === 'demo' && S.demoId === demo.id) {
            S.playing = false;
            setPlayingUI();
          }
        };
        demoAudio.load();
      } else {
        demoAudio.removeAttribute('src');
      }
    }
    const t = opts && typeof opts.t === 'number' ? opts.t : 0.46;
    seek(t);
    if (opts && opts.paused === false) play();
    else { setPlayingUI(); updateSubtitle(true); }
    resizeCanvas();
    drawScene(S.t);
    LF.saveLesson({ id: 'demo:' + demo.id, title: demo.title, url: 'demo:' + demo.id, lang: S.lang, lines: cues });
  }

  function openVideo(file, hasDroppedSubs) {
    subtitleLookup.close(false);
    if (S.videoObjectUrl) {
      try { URL.revokeObjectURL(S.videoObjectUrl); } catch (e) {}
      S.videoObjectUrl = null;
    }
    S.kind = 'video';
    S.demo = null;
    S.demoId = null;
    if (demoAudio) { demoAudio.pause(); demoAudio.removeAttribute('src'); }
    S.duration = 0;
    S.t = 0;
    S.playing = false;
    S.cues = [];
    S.cueIndex = -1;
    el('sub-line').innerHTML = '';
    el('sub-secondary').textContent = '';
    el('sub-badge').textContent = '';
    el('sub-box').style.visibility = 'hidden';
    renderSide();
    stage.classList.add('is-video');
    stage.classList.remove('is-empty');
    const url = URL.createObjectURL(file);
    S.videoObjectUrl = url;
    video.src = url;
    video.load();
    el('lesson-title').textContent = file.name.replace(/\.[^.]+$/, '');
    el('lesson-sub').textContent = LF.t('本地视频');
    S.lessonTitle = file.name;
    el('demo-select').value = 'file';
    video.onloadedmetadata = () => {
      S.duration = video.duration || 0;
      S.rate = Number(el('speed').value) || 1;
      video.playbackRate = S.rate;
      renderMarks();
      updateProgress();
      if (!S.cues.length && !hasDroppedSubs) {
        el('sub-line').innerHTML = '';
        LF.toast(LF.t('视频已打开。现在加载 SRT / VTT 字幕。'));
        el('file-subs').click();
      } else {
        updateSubtitle(true);
      }
    };
    video.onended = () => { S.playing = false; setPlayingUI(); };
    video.onerror = () => LF.toast(LF.t('这个视频格式没法直接播放，试试 MP4 / WebM。'), 'warn');
    setPlayingUI();
    LF.toast(LF.t('已打开：{0}', file.name));
  }

  function loadSubtitleFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const cues = LF.parseSubs(String(reader.result || ''));
      if (!cues.length) {
        LF.toast(LF.t('没有解析到字幕。请确认是 SRT 或 VTT 文件。'), 'warn');
        return;
      }
      const prepared = LF.prepareCues(cues, S.lang);
      const title = file.name.replace(/\.(srt|vtt|txt)$/i, '');
      setCues(prepared, { title: title, sub: S.kind === 'video' ? LF.t('本地视频 · 已加载字幕') : LF.t('字幕文件') });
      S.initialized = true;
      updateSubtitle(true);
      LF.toast(LF.t('已加载 {0} 句字幕', prepared.length));
      LF.saveLesson({ title: title, url: 'file:' + file.name, lang: S.lang, lines: cues });
    };
    reader.readAsText(file, 'utf-8');
  }

  el('btn-paste').addEventListener('click', () => {
    const back = document.createElement('div');
    back.className = 'lf-modal-back';
    back.innerHTML =
      '<div class="lf-modal"><h3>' + LF.t('粘贴字幕') + '</h3><p>' + LF.t('支持 SRT 或 WebVTT。把字幕全文贴进来即可，时间轴会保留。') + '</p>' +
      '<textarea class="lf-textarea" data-ta rows="9" placeholder="1&#10;00:00:01,000 --> 00:00:03,500&#10;今日はちょっと疲れたな。"></textarea>' +
      '<div class="lf-row" style="justify-content:flex-end;margin-top:14px"><button class="lf-btn" data-cancel>' + LF.t('取消') + '</button><button class="lf-btn lf-btn--primary" data-ok>' + LF.t('加载字幕') + '</button></div></div>';
    document.body.appendChild(back);
    const ta = back.querySelector('[data-ta]');
    ta.focus();
    back.querySelector('[data-cancel]').addEventListener('click', () => back.remove());
    back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
    back.querySelector('[data-ok]').addEventListener('click', () => {
      const cues = LF.parseSubs(ta.value);
      if (!cues.length) { LF.toast(LF.t('没有解析到字幕'), 'warn'); return; }
      const prepared = LF.prepareCues(cues, S.lang);
      setCues(prepared, { title: LF.t('粘贴的字幕'), sub: LF.t('手动粘贴') });
      S.initialized = true;
      updateSubtitle(true);
      back.remove();
      LF.toast(LF.t('已加载 {0} 句字幕', prepared.length));
    });
  });

  el('btn-save-note').addEventListener('click', () => {
    const cue = currentCue();
    if (!cue) return;
    const text = cue.text + (cue.translation ? '  //  ' + cue.translation : '');
    navigator.clipboard && navigator.clipboard.writeText(text).then(
      () => LF.toast(LF.t('这一句已复制到剪贴板')),
      () => LF.toast(LF.t('复制失败，请手动选择字幕文字'))
    );
  });

  el('side-body').addEventListener('click', (e) => {
    const tab = e.target.closest('.pl__tab');
    if (tab) return;
  });
  document.querySelectorAll('.pl__tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.pl__tab').forEach((t) => t.classList.toggle('is-on', t === tab));
      S.sidebar = tab.dataset.tab;
      renderSide();
    });
  });

  function showWelcome() {
    const box = document.createElement('div');
    box.className = 'pl__welcome';
    box.innerHTML =
      '<div class="pl__welcome-card"><h2>' + LF.t('欢迎来到 Tsumugu 紡ぐ') + '</h2>' +
      '<p>' + LF.t('专注日语视频沉浸式学习。推荐直接打开 YouTube 日语视频，或把本地视频与字幕拖入播放器。') + '</p>' +
      '<div class="pl__steps">' +
      '<div class="pl__step"><b>1</b><div>' + LF.t('在 YouTube 播放任意带字幕的日语视频，会自动显示可以点词查询的日语字幕。') + '</div></div>' +
      '<div class="pl__step"><b>2</b><div>' + LF.t('点击字幕中的任意词，查阅词典释义、词频、标准音调与真人发音，一键标记状态或制卡。') + '</div></div>' +
      '<div class="pl__step"><b>3</b><div>' + LF.t('在「单词本」连接 Anki 同步学习进度，或在「设置 → 词典与查词」管理词典与发音资源。') + '</div></div>' +
      '</div><div class="lf-row" style="justify-content:flex-end;gap:8px"><button class="lf-btn" data-later>' + LF.t('先留在播放器') + '</button>' +
      '<a class="lf-btn lf-btn--primary" href="https://www.youtube.com/watch?v=YyBOEGdzFAU" target="_blank" rel="noopener noreferrer" data-go>' + LF.t('前往 YouTube 观看 ↗') + '</a></div></div>';
    stage.appendChild(box);
    box.querySelector('[data-go]').addEventListener('click', () => { box.remove(); });
    box.querySelector('[data-later]').addEventListener('click', () => box.remove());
  }

  window.addEventListener('resize', () => {
    resizeCanvas();
    subtitleLookup.reposition();
  });
  window.addEventListener('lf-change', (e) => {
    if (!e.detail || ['statuses', 'settings', 'defs', 'cards'].includes(e.detail.what)) {
      const cur = LF.data.settings;
      settings = cur;
      subtitleLookup.syncMode();
      S.showSubs = cur.video.showSubtitles;
      S.showSecondary = cur.showSecondary !== false;
      el('c-cc').classList.toggle('is-on', S.showSubs);
      el('c-secondary').classList.toggle('is-on', S.showSecondary);
      applySubtitleAppearance(cur);
      el('stop').value = cur.practice.stop;
      if (S.stopRule !== cur.practice.stop) {
        S.stopRule = cur.practice.stop;
        S.firedBefore.clear();
        S.firedAfter.clear();
      }
      refreshStatuses();
    }
  });

  /* A video file the learner opened would be lost if the page reloaded in another language. */
  Object.defineProperty(LF, 'keepPage', { get: () => !!S.videoObjectUrl });

  /* -------------------------------------------------------------------- boot */
  el('empty-play-sample')?.addEventListener('click', () => {
    if (LF_DEMOS && LF_DEMOS.length) loadDemo(LF_DEMOS[0].id, { paused: false, t: 0 });
  });
  document.querySelectorAll('[data-launch-demo]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      loadDemo(a.dataset.launchDemo, { paused: false, t: 0 });
    });
  });
  el('empty-pick-video')?.addEventListener('click', () => el('file-video').click());
  el('empty-pick-subs')?.addEventListener('click', () => el('file-subs').click());
  resizeCanvas();
  if (demoParam && LF_DEMOS && LF_DEMOS.length) {
    loadDemo(demoParam, {
      t: wantT != null ? wantT : 0.2,
      paused: wantT != null ? true : params.get('paused') !== '0'
    });
  } else {
    showEmptyStage();
  }
  if (params.get('welcome') === '1') showWelcome();
  const wantLookup = params.get('lookup');
  if (wantLookup) {
    const allTokens = S.cues.flatMap((c) => c.tokens);
    const token = allTokens.find((t) => t.isWord && (t.surface === wantLookup || t.base === wantLookup)) ||
      allTokens.find((t) => t.isWord && t.isWord && (t.surface.indexOf(wantLookup) >= 0));
    if (token) {
      const cue = S.cues.find((c) => c.tokens.indexOf(token) >= 0);
      subtitleLookup.open(token, el('sub-line'), cue, true);
      document.title = LF.t('Tsumugu · 查词：{0}', wantLookup);
    }
  }
  requestAnimationFrame(frame);
})();
