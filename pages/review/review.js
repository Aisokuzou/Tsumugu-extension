(async function () {
  await LF.load();
  const session = {
    total: 0,
    completed: 0,
    again: 0,
    started: Date.now(),
    cardShownAt: Date.now(),
    revealed: false,
    queue: [],
    completedIds: new Set(),
    undoStack: [],
    counts: { learning: 0, review: 0, new: 0, cappedNew: 0, cappedReview: 0 },
    ignoreLimits: false
  };
  let activeAudio = null;

  const page = LF.ui.page({
    active: 'review',
    title: LF.t('复习'),
    subtitle: LF.t('快忘的时候再出现一次，记得越牢，间隔越长。'),
    actions: [
      { label: LF.t('复习设置'), icon: 'settings', onClick: () => openTab('settings') },
      { label: LF.t('打开播放器'), icon: 'play', variant: 'primary', onClick: () => openTab('player') }
    ]
  });

  function openTab(name) {
    const url = chrome.runtime.getURL('pages/' + name + '/index.html');
    if (chrome.tabs) chrome.tabs.create({ url });
    else location.href = '../' + name + '/index.html';
  }

  function stopAudio() {
    if (activeAudio) {
      try { activeAudio.pause(); } catch (e) {}
      activeAudio = null;
    }
  }

  function start(ignoreLimits) {
    stopAudio();
    session.ignoreLimits = !!ignoreLimits;
    if (ignoreLimits) {
      session.queue = LF.dueCards().slice();
      session.counts = { learning: 0, review: session.queue.length, new: 0, cappedNew: 0, cappedReview: 0 };
    } else {
      const dq = LF.dueQueue();
      session.queue = dq.queue.slice();
      session.counts = dq.counts;
    }
    session.total = session.queue.length;
    session.completed = 0;
    session.again = 0;
    session.completedIds = new Set();
    session.undoStack = [];
    session.revealed = false;
    session.started = Date.now();
    session.cardShownAt = Date.now();
    render();
  }

  function current() {
    return session.queue[0];
  }

  function blankSentence(card) {
    const sentence = card.sentence || '';
    if (!sentence) return '';
    if (!card.word) return LF.escapeHtml(sentence);
    const parts = sentence.split(card.word);
    return parts.map((p) => LF.escapeHtml(p)).join('<span class="lf-cloze">＿＿</span>');
  }

  function highlightSentence(card) {
    const sentence = card.sentence || '';
    if (!sentence || !card.word) return LF.escapeHtml(sentence);
    return sentence
      .split(card.word)
      .map((p) => LF.escapeHtml(p))
      .join('<mark class="lf-mark">' + LF.escapeHtml(card.word) + '</mark>');
  }

  function pitchHtmlFor(card) {
    if (card.pitchPosition != null && (card.pitchReading || card.reading)) {
      const rd = card.pitchReading || card.reading;
      const morae = LF.morae ? LF.morae(rd) : [];
      if (morae.length) {
        return LF.ui.pitchLine({
          reading: rd,
          morae: morae,
          position: card.pitchPosition,
          pattern: card.pitchPattern || (LF.patternFromPosition ? LF.patternFromPosition(card.pitchPosition, morae.length) : '')
        });
      }
    }
    const bp = LF.builtinPitch ? LF.builtinPitch(card.base || card.word) : null;
    if (bp) {
      const morae = LF.morae(bp.reading);
      return LF.ui.pitchLine({
        reading: bp.reading,
        morae: morae,
        position: bp.position,
        pattern: LF.patternFromPosition(bp.position, morae.length),
        source: LF.t('内置音调')
      });
    }
    return '';
  }

  function fsrsMetaHtml(card) {
    const st = LF.fsrs ? LF.fsrs.migrateCard(card) : null;
    const freq = card.freq != null ? card.freq : (LF.lookup(card.base || card.word, card.lang || 'ja') || {}).freq;
    const parts = [];
    const level = LF.freqLevel(freq);
    if (level) parts.push('<span>' + level.name + ' #' + freq + '</span>');
    if (card.pos) parts.push('<span>' + LF.escapeHtml(card.pos) + '</span>');
    parts.push('<span>' + LF.t('复习 {0} 次', card.reps || 0) + '</span>');
    if (st && st.stability > 0) {
      const r = LF.fsrs.retrievability(card);
      parts.push('<span>' + LF.t('稳定度') + ' ' + st.stability.toFixed(1) + 'd</span>');
      parts.push('<span>' + LF.t('难度') + ' ' + st.difficulty.toFixed(1) + '</span>');
      if (r != null) parts.push('<span>' + LF.t('回忆率') + ' ' + Math.round(r * 100) + '%</span>');
    } else {
      parts.push('<span>' + LF.t('新卡') + '</span>');
    }
    return parts.join('');
  }

  function editCardModal(card) {
    const back = document.createElement('div');
    back.className = 'lf-modal-back';
    back.innerHTML =
      '<div class="lf-modal" style="width:min(480px,92vw)"><h3>' + LF.t('编辑卡片') + '</h3>' +
      '<div class="lf-stack" style="gap:9px;margin-top:10px">' +
      '<input class="lf-input" data-f="word" placeholder="' + LF.t('单词') + '" value="' + LF.escapeHtml(card.word || '') + '">' +
      '<input class="lf-input" data-f="reading" placeholder="' + LF.t('读音（假名）') + '" value="' + LF.escapeHtml(card.reading || '') + '">' +
      '<textarea class="lf-textarea" data-f="meaning" rows="2" placeholder="' + LF.t('释义') + '">' + LF.escapeHtml(card.meaning || '') + '</textarea>' +
      '<textarea class="lf-textarea" data-f="sentence" rows="2" placeholder="' + LF.t('例句') + '">' + LF.escapeHtml(card.sentence || '') + '</textarea>' +
      '<input class="lf-input" data-f="translation" placeholder="' + LF.t('例句翻译') + '" value="' + LF.escapeHtml(card.translation || '') + '">' +
      '<textarea class="lf-textarea" data-f="note" rows="2" placeholder="' + LF.t('个人笔记（语法提示、助记等）') + '">' + LF.escapeHtml(card.note || '') + '</textarea>' +
      '</div>' +
      '<div class="lf-row" style="justify-content:flex-end;gap:8px;margin-top:14px">' +
      '<button class="lf-btn" data-no>' + LF.t('取消') + '</button>' +
      '<button class="lf-btn lf-btn--primary" data-ok>' + LF.t('保存修改') + '</button></div></div>';
    document.body.appendChild(back);
    back.querySelector('[data-no]').addEventListener('click', () => back.remove());
    back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
    back.querySelector('[data-ok]').addEventListener('click', async () => {
      card.word = back.querySelector('[data-f="word"]').value.trim() || card.word;
      card.reading = back.querySelector('[data-f="reading"]').value.trim();
      card.meaning = back.querySelector('[data-f="meaning"]').value.trim();
      card.sentence = back.querySelector('[data-f="sentence"]').value.trim();
      card.translation = back.querySelector('[data-f="translation"]').value.trim();
      card.note = back.querySelector('[data-f="note"]').value.trim();
      await LF.save('cards');
      back.remove();
      LF.toast(LF.t('卡片已更新'));
      render();
    });
  }

  let cachedWordAudioData = '';

  async function hydrateCardMedia(card) {
    cachedWordAudioData = '';
    if (!card || (!card.hasImage && !card.hasAudio && !card.hasWordAudio)) return;
    const media = await LF.cardMedia.get(card.id);
    if (!media || current() !== card) return;
    if (media.wordAudioData && LF.isSafeCardAudioData(media.wordAudioData)) {
      cachedWordAudioData = media.wordAudioData;
    }
    const imgBox = document.getElementById('lf-card-img');
    if (imgBox && media.imageData && LF.isSafeCardImageData(media.imageData)) {
      imgBox.textContent = '';
      const img = document.createElement('img');
      img.className = 'lf-flash__img';
      img.alt = LF.t('视频截图');
      img.src = media.imageData;
      imgBox.appendChild(img);
      imgBox.hidden = false;
    }
    /* sentence video clip ONLY in video context area, NEVER in headword audio */
    const sentAudioBtn = document.getElementById('lf-card-sentence-audio');
    if (sentAudioBtn && media.audioData && LF.isSafeCardAudioData(media.audioData)) {
      sentAudioBtn.hidden = false;
      sentAudioBtn.onclick = () => {
        stopAudio();
        try {
          activeAudio = new Audio(media.audioData);
          activeAudio.play().catch(() => LF.toast(LF.t('例句原声播放失败'), 'warn'));
        } catch (e) {
          LF.toast(LF.t('例句原声播放失败'), 'warn');
        }
      };
    }
  }

  function isDarkTheme() {
    return document.documentElement.dataset.theme !== 'light';
  }

  /* Render structured multi-dict definitions with full backward compatibility
     for legacy plain-text cards. */
  function renderCardDefinitions(card) {
    const dark = isDarkTheme();
    if (Array.isArray(card.meaningSections) && card.meaningSections.length) {
      if (LF.ensureDictStyles) {
        const cssGroups = card.meaningSections
          .filter((s) => s && s.dictId && s.styles)
          .map((s) => ({ id: s.dictId, styles: s.styles }));
        if (cssGroups.length) LF.ensureDictStyles(document, cssGroups, { dark: dark });
      }
      return (
        '<div class="lf-flash__defs">' +
        card.meaningSections
          .map((sec, idx) => {
            if (!sec) return '';
            const bodyHtml = sec.glossary && LF.glossaryHtml
              ? LF.glossaryHtml(sec.glossary, null, { dark: dark })
              : LF.escapeHtml(sec.text || '').replace(/\n/g, '<br>');
            const plainLen = String(sec.text || '').length;
            const shouldFold = idx >= 1 && plainLen > 240;
            const scopeAttr = sec.dictId ? ' data-dict-id="' + LF.escapeHtml(sec.dictId) + '"' : '';
            return (
              '<details class="lf-flash__dict-sec"' + (shouldFold ? '' : ' open') + '>' +
              '<summary class="lf-flash__dict-head"><span>' + LF.escapeHtml(sec.dictTitle || LF.t('词典释义')) + '</span></summary>' +
              '<div class="lf-flash__dict-body lf-dict-scope lf-gloss-rich"' + scopeAttr + '>' + bodyHtml + '</div>' +
              '</details>'
            );
          })
          .join('') +
        '</div>'
      );
    }

    const raw = String(card.meaning || '').trim();
    if (!raw) {
      return '<div class="lf-flash__meaning lf-flash__meaning--empty">' + LF.t('还没有释义（点上方「编辑」补充）') + '</div>';
    }
    /* Parse legacy multi-dict plain-text format: 【词典名】释义 */
    const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const hasTaggedDicts = lines.some((l) => /^【[^】]+】/.test(l));
    if (hasTaggedDicts) {
      const grouped = [];
      lines.forEach((line) => {
        const m = /^【([^】]+)】\s*(.*)$/.exec(line);
        if (m) grouped.push({ title: m[1], lines: m[2] ? [m[2]] : [] });
        else if (grouped.length) grouped[grouped.length - 1].lines.push(line);
        else grouped.push({ title: LF.t('释义'), lines: [line] });
      });
      return (
        '<div class="lf-flash__defs">' +
        grouped
          .map((g, idx) => {
            const text = g.lines.join('\n');
            const shouldFold = idx >= 1 && text.length > 260;
            return (
              '<details class="lf-flash__dict-sec"' + (shouldFold ? '' : ' open') + '>' +
              '<summary class="lf-flash__dict-head"><span>' + LF.escapeHtml(g.title) + '</span></summary>' +
              '<div class="lf-flash__dict-body lf-flash__dict-plain">' + LF.escapeHtml(text).replace(/\n/g, '<br>') + '</div>' +
              '</details>'
            );
          })
          .join('') +
        '</div>'
      );
    }
    return '<div class="lf-flash__meaning">' + LF.escapeHtml(raw).replace(/\n/g, '<br>') + '</div>';
  }

  function render() {
    stopAudio();
    const view = page.view;
    if (!LF.data.cards.length) {
      view.innerHTML =
        '<div class="lf-card" style="padding:46px 24px">' +
        LF.ui.empty(LF.t('还没有卡片'), LF.t('在字幕里点开一个词，按「创建卡片」，之后会在快忘记时提醒你复习。也可以先用示例课程试一次。')) +
        '<div class="lf-row" style="justify-content:center;gap:10px;margin-top:4px">' +
        '<button class="lf-btn lf-btn--primary" data-go="player">' + LF.ui.rawIcon('play') + '<span>' + LF.t('去示例课程') + '</span></button>' +
        '<button class="lf-btn" data-go="dictionary">' + LF.ui.rawIcon('book') + '<span>' + LF.t('在词典里找词') + '</span></button>' +
        '</div></div>';
      bindGo();
      return;
    }
    if (!current()) {
      const secs = Math.round((Date.now() - session.started) / 1000);
      const ret = LF.retentionStats(30);
      const hasMore = (session.counts.cappedNew || 0) + (session.counts.cappedReview || 0) > 0;
      view.innerHTML =
        '<div class="lf-card lf-review-done">' +
        '<div class="lf-review-done__mark">' + LF.ui.rawIcon('spark') + '</div>' +
        '<h2>' + LF.t('今天的复习完成了') + '</h2>' +
        '<p>' + (session.total ? LF.t('完成了 {0} 张卡片，用时 {1} 分钟。', session.completed, Math.max(1, Math.round(secs / 60))) : LF.t('当前没有到期的卡片。')) +
        (hasMore ? LF.t('（另有 {0} 张待学习卡片因每日上限延后）', session.counts.cappedNew + session.counts.cappedReview) : '') + '</p>' +
        '<div class="lf-grid lf-grid--4" style="max-width:640px;margin:25px auto 25px">' +
        '<div class="lf-stat"><div class="lf-stat__label">' + LF.t('本次完成') + '</div><div class="lf-stat__value">' + session.completed + '</div></div>' +
        '<div class="lf-stat"><div class="lf-stat__label">' + LF.t('重来') + '</div><div class="lf-stat__value">' + session.again + '</div></div>' +
        '<div class="lf-stat"><div class="lf-stat__label">' + LF.t('30天留存率') + '</div><div class="lf-stat__value">' + (ret.retentionPct != null ? ret.retentionPct + '%' : '—') + '</div></div>' +
        '<div class="lf-stat"><div class="lf-stat__label">' + LF.t('连续学习') + '</div><div class="lf-stat__value">' + LF.streak() + '<small>' + LF.t('天', LF.streak()) + '</small></div></div>' +
        '</div>' +
        '<div class="lf-row" style="justify-content:center;gap:10px;flex-wrap:wrap">' +
        (hasMore ? '<button class="lf-btn" id="study-more">' + LF.t('继续复习超出上限的卡片') + '</button>' : '') +
        (session.undoStack.length ? '<button class="lf-btn" id="undo-done">' + LF.t('撤销上一张') + '</button>' : '') +
        '<button class="lf-btn lf-btn--primary" data-go="player">' + LF.ui.rawIcon('play') + '<span>' + LF.t('继续看视频') + '</span></button>' +
        '<button class="lf-btn" data-go="dashboard">' + LF.t('看看学习数据') + '</button>' +
        '</div></div>';
      const moreBtn = document.getElementById('study-more');
      if (moreBtn) moreBtn.addEventListener('click', () => start(true));
      const undoDone = document.getElementById('undo-done');
      if (undoDone) undoDone.addEventListener('click', undoLast);
      bindGo();
      return;
    }

    const card = current();
    session.cardShownAt = Date.now();
    const previews = LF.previewGrades(card);
    const pct = session.total ? Math.min(100, (session.completed / session.total) * 100) : 0;
    const pitchHtml = pitchHtmlFor(card);

    view.innerHTML =
      '<div class="lf-review">' +
      '<div class="lf-review__bar"><span>' + LF.t('进度 <b>{0}</b> / {1}（剩余 {2}）', session.completed, session.total, session.queue.length) + '</span>' +
      '<div class="lf-review__progress"><i style="width:' + pct + '%"></i></div>' +
      '<button class="lf-btn lf-btn--sm lf-btn--ghost" id="undo" title="' + LF.t('撤销上一张 (Z)') + '"' + (session.undoStack.length ? '' : ' disabled') + '>' + LF.t('撤销') + '</button>' +
      '<button class="lf-btn lf-btn--sm lf-btn--ghost" id="edit" title="' + LF.t('编辑卡片 (E)') + '">' + LF.t('编辑') + '</button>' +
      '<button class="lf-btn lf-btn--sm lf-btn--ghost" id="del" title="' + LF.t('删除这张卡片') + '">' + LF.ui.rawIcon('trash') + '</button></div>' +
      '<div class="lf-card lf-flash' + (session.revealed ? ' is-revealed' : '') + '">' +
      '<div class="lf-flash__inner">' +
      '<div class="lf-flash__front">' +
      '<div class="lf-flash__eyebrow">' + LF.escapeHtml(card.source || LF.t('视频学习')) + ' · ' + (card.sentence ? LF.t('在句子里理解') : LF.t('单词卡')) + '</div>' +
      (card.sentence ? '<div class="lf-flash__sentence">' + blankSentence(card) + '</div>' : '<div class="lf-flash__sentence lf-flash__sentence--empty">' + LF.escapeHtml(card.word) + '</div>') +
      '<div class="lf-flash__prompt">' + LF.t('这个词在这里是什么意思？') + '</div>' +
      '<button class="lf-btn lf-btn--primary" id="reveal">' + LF.t('显示答案') + ' <span class="lf-key" style="color:rgba(255,255,255,.8)">' + LF.t('空格') + '</span></button>' +
      '</div>' +
      '<div class="lf-flash__back">' +
      /* Zone A: 核心单词区 */
      '<section class="lf-flash__zone-head">' +
      '<div class="lf-row" style="justify-content:center;gap:10px;flex-wrap:wrap">' +
      '<div class="lf-flash__word">' + LF.escapeHtml(card.word) + '</div>' +
      '<button class="lf-btn lf-btn--sm lf-btn--soft" id="lf-card-word-audio" title="' + LF.t('播放单词真人发音') + '">' + LF.ui.rawIcon('volume') + '<span>' + LF.t('单词发音') + '</span></button>' +
      '</div>' +
      '<div class="lf-flash__reading">' + LF.escapeHtml([card.reading, card.base && card.base !== card.word ? LF.t('原形 {0}', card.base) : '', card.pos].filter(Boolean).join(' · ')) + '</div>' +
      (pitchHtml ? '<div class="lf-flash__pitch">' + pitchHtml + '</div>' : '') +
      '</section>' +
      /* Zone B: 词典释义区（结构化富文本 / 兼容旧纯文本卡片） */
      '<section class="lf-flash__zone-defs">' +
      '<div class="lf-flash__zone-label">' + LF.t('词典释义') + '</div>' +
      renderCardDefinitions(card) +
      '</section>' +
      /* Zone C: 视频语境区（截图 + 原句 + 例句原声 + 翻译） */
      (card.sentence || card.hasImage || card.hasAudio
        ? '<section class="lf-flash__zone-ctx">' +
          '<div class="lf-flash__zone-label">' + LF.t('视频语境') + '</div>' +
          '<div id="lf-card-img" class="lf-flash__img-wrap" hidden></div>' +
          '<div class="lf-flash__ctx">' +
          (card.sentence ? '<div class="lf-flash__ctx-sent">' + highlightSentence(card) + '</div>' : '') +
          (card.translation ? '<small>' + LF.escapeHtml(card.translation) + '</small>' : '') +
          '<div class="lf-flash__ctx-ops"><button class="lf-btn lf-btn--sm lf-btn--soft" id="lf-card-sentence-audio" hidden title="' + LF.t('播放视频例句原声') + '">' + LF.ui.rawIcon('volume') + '<span>' + LF.t('例句原声') + '</span></button></div>' +
          '</div></section>'
        : '<div id="lf-card-img" class="lf-flash__img-wrap" hidden></div>') +
      /* Zone D: 个人笔记与来源信息 */
      (card.note ? '<section class="lf-flash__note"><div class="lf-flash__note-lbl">' + LF.t('个人笔记') + '</div><div class="lf-flash__note-body">' + LF.escapeHtml(card.note) + '</div></section>' : '') +
      '<div class="lf-flash__meta">' +
      (card.source ? '<span>' + LF.t('来源：') + LF.escapeHtml(card.source) + (card.sourceTime ? ' · ' + LF.escapeHtml(card.sourceTime) : '') + '</span>' : '') +
      fsrsMetaHtml(card) +
      '<button class="lf-btn lf-btn--sm lf-btn--ghost" id="known">' + LF.t('标记为已掌握') + '</button></div>' +
      '</div></div></div>' +
      '<div class="lf-review__grades' + (session.revealed ? ' is-on' : '') + '">' +
      '<button class="lf-grade" data-grade="again"><b>' + LF.t('重来') + '</b><span>' + LF.escapeHtml(previews.again.label) + '</span><em>' + LF.t('完全没想起来') + '</em></button>' +
      '<button class="lf-grade" data-grade="hard"><b>' + LF.t('困难') + '</b><span>' + LF.escapeHtml(previews.hard.label) + '</span><em>' + LF.t('想得很费力') + '</em></button>' +
      '<button class="lf-grade lf-grade--good" data-grade="good"><b>' + LF.t('良好') + '</b><span>' + LF.escapeHtml(previews.good.label) + '</span><em>' + LF.t('正常想起来了') + '</em></button>' +
      '<button class="lf-grade" data-grade="easy"><b>' + LF.t('简单') + '</b><span>' + LF.escapeHtml(previews.easy.label) + '</span><em>' + LF.t('一眼就会') + '</em></button>' +
      '</div>' +
      '<div class="lf-review__hint">' + LF.t('按') + ' <span class="lf-key">' + LF.t('空格') + '</span> ' + LF.t('看答案 ·') + ' <span class="lf-key">1</span>–<span class="lf-key">4</span> ' + LF.t('评分 ·') + ' <span class="lf-key">E</span> ' + LF.t('编辑 ·') + ' <span class="lf-key">Z</span> ' + LF.t('撤销') + '</div>' +
      '</div>';

    document.getElementById('reveal')?.addEventListener('click', reveal);
    document.getElementById('undo')?.addEventListener('click', undoLast);
    document.getElementById('edit')?.addEventListener('click', () => editCardModal(card));
    document.getElementById('lf-card-word-audio')?.addEventListener('click', async () => {
      if (cachedWordAudioData) {
        stopAudio();
        try {
          activeAudio = new Audio(cachedWordAudioData);
          await activeAudio.play();
          return;
        } catch (e) {}
      }
      if (LF.audio && LF.audio.play) {
        const r = await LF.audio.play({ term: card.base || card.word, reading: card.reading || '', lang: card.lang || 'ja' });
        if (!r.ok) LF.toast(r.reason || LF.t('未找到该词的真人发音'), 'warn');
      } else {
        LF.toast(LF.t('未找到该词的真人发音'), 'warn');
      }
    });
    document.getElementById('del')?.addEventListener('click', async () => {
      if (!(await LF.ui.confirm(LF.t('删除这张卡片？'), LF.t('词会保留在单词本里，但不再进入复习。'), LF.t('删除')))) return;
      await LF.deleteCard(card.id);
      session.queue.shift();
      session.total = Math.max(session.completed, session.total - 1);
      render();
    });
    document.getElementById('known')?.addEventListener('click', async () => {
      await LF.setStatus(card.key, LF.STATUS.KNOWN, { tracked: false, source: 'card', word: card.word, reading: card.reading, meaning: card.meaning, lang: card.lang });
      await LF.deleteCard(card.id);
      session.queue.shift();
      if (!session.completedIds.has(card.id)) {
        session.completedIds.add(card.id);
        session.completed++;
      }
      LF.toast(LF.t('已标记为已掌握，不再复习'));
      render();
    });
    view.querySelectorAll('[data-grade]').forEach((b) => b.addEventListener('click', () => grade(b.dataset.grade)));
    bindGo();
    hydrateCardMedia(card);
  }

  function bindGo() {
    page.view.querySelectorAll('[data-go]').forEach((b) =>
      b.addEventListener('click', () => openTab(b.dataset.go))
    );
  }

  function reveal() {
    if (session.revealed) return;
    session.revealed = true;
    const card = page.view.querySelector('.lf-flash');
    if (card) card.classList.add('is-revealed');
    page.view.querySelector('.lf-review__grades')?.classList.add('is-on');
    document.getElementById('reveal')?.remove();
  }

  async function undoLast() {
    const snap = session.undoStack.pop();
    if (!snap) return;
    const card = LF.data.cards.find((c) => c.id === snap.cardId);
    if (card) {
      Object.assign(card, snap.cardCopy);
      await LF.save('cards');
    }
    if (LF.data.reviewLog && LF.data.reviewLog.length && snap.loggedTs) {
      const idx = LF.data.reviewLog.findIndex((r) => r.ts === snap.loggedTs);
      if (idx >= 0) {
        LF.data.reviewLog.splice(idx, 1);
        await LF.save('reviewLog');
      }
    }
    session.queue = snap.queueIds.map((id) => LF.data.cards.find((c) => c.id === id)).filter(Boolean);
    session.completed = snap.completed;
    session.again = snap.again;
    session.completedIds = new Set(snap.completedIds);
    session.revealed = false;
    LF.toast(LF.t('已撤销上一次评分'));
    render();
  }

  async function grade(g) {
    if (!session.revealed) {
      reveal();
      return;
    }
    const card = current();
    if (!card) return;
    const prevState = LF.fsrs ? Object.assign({}, LF.fsrs.migrateCard(card)) : null;
    const wasNew = prevState ? prevState.state === 0 : LF.isNewCard(card);
    const snap = {
      cardId: card.id,
      cardCopy: JSON.parse(JSON.stringify(card)),
      queueIds: session.queue.map((c) => c.id),
      completed: session.completed,
      again: session.again,
      completedIds: Array.from(session.completedIds),
      loggedTs: 0
    };

    const elapsed = Date.now() - (session.cardShownAt || Date.now());
    LF.gradeCard(card, g);
    const requeue = !!card._requeue;
    delete card._requeue;
    await LF.save('cards');

    const beforeLen = (LF.data.reviewLog || []).length;
    await LF.recordReview(card, g, prevState, elapsed);
    if ((LF.data.reviewLog || []).length > beforeLen) {
      snap.loggedTs = LF.data.reviewLog[LF.data.reviewLog.length - 1].ts;
    }
    session.undoStack.push(snap);
    if (session.undoStack.length > 30) session.undoStack.shift();

    LF.touch('reviews');
    if (!requeue && !session.completedIds.has(card.id)) {
      session.completedIds.add(card.id);
      session.completed++;
      LF.touch(wasNew ? 'newCards' : 'reviewCards');
    }
    if (g === 'again') session.again++;

    const head = session.queue.shift();
    if (requeue && head) {
      /* Reinsert a few cards ahead so learning/relearning cards are actually reviewed again */
      const insertAt = Math.min(session.queue.length, g === 'again' ? 2 : 4);
      session.queue.splice(insertAt, 0, head);
    }
    session.revealed = false;
    LF.toast(requeue ? (g === 'again' ? LF.t('稍后再复习一次') : LF.t('已重新安排到本轮稍后')) : LF.t('下次复习：{0}', LF.fsrs.formatInterval(card.due, Date.now(), card.intervalDays)));
    render();
  }

  document.addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '')) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!session.revealed) reveal();
    } else if (['1', '2', '3', '4'].includes(e.key)) {
      e.preventDefault();
      grade(['again', 'hard', 'good', 'easy'][Number(e.key) - 1]);
    } else if ((e.key === 'z' || e.key === 'Z') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      undoLast();
    } else if ((e.key === 'e' || e.key === 'E') && !e.metaKey && !e.ctrlKey) {
      const c = current();
      if (c) { e.preventDefault(); editCardModal(c); }
    }
  });

  window.addEventListener('lf-change', (e) => {
    if (e && e.detail && e.detail.what === 'settings') {
      LF.applyTheme();
      if (session.revealed) render();
    }
  });

  start(false);
})();
