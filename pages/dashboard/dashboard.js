(async function () {
  await LF.load();
  const page = LF.ui.page({
    active: 'dashboard',
    title: LF.t('学习数据'),
    subtitle: LF.t('看过的视频、学过的词和复习记录，都在这里。')
  });

  function openTab(name, query) {
    const url = chrome.runtime.getURL('pages/' + name + '/index.html') + (query ? '?' + query : '');
    if (chrome.tabs) chrome.tabs.create({ url });
    else location.href = '../' + name + '/index.html' + (query ? '?' + query : '');
  }

  const all = LF.allKnownWords();
  const c = { KNOWN: 0, LEARNING: 0, IGNORED: 0, UNKNOWN: 0 };
  all.forEach((w) => c[w.status]++);
  const marked = all.length;
  const mastery = marked ? Math.round((c.KNOWN / marked) * 100) : 0;
  const days = LF.last7();
  const total = days.reduce((a, d) => a + d.reviews + d.cards + d.lookups, 0);
  const lessons = LF.data.lessons.slice(0, 5);
  const cards = LF.data.cards.slice(0, 5);
  const art = '<div class="lf-hero__art"><img src="silk.webp" alt=""></div>';
  const fresh = !marked && !LF.data.cards.length && !total;
  const ret = LF.retentionStats ? LF.retentionStats(30) : { retentionPct: null, totalReviews: 0 };

  page.view.innerHTML =
    (fresh ? welcome() : todayBar()) +
    (fresh ? startSteps() : stats());


  function videoButtons(primary) {
    return (
      '<a class="lf-btn' + (primary ? ' lf-btn--primary' : '') + '" id="hero-yt" href="https://www.youtube.com/' + (fresh ? 'watch?v=YyBOEGdzFAU' : '') + '" target="_blank" rel="noopener noreferrer">' + LF.ui.rawIcon('play') + '<span>' + LF.t('去 YouTube 看视频') + '</span></a>' +
      '<button class="lf-btn" id="hero-open">' + LF.t('打开本地视频') + '</button>'
    );
  }

  function welcome() {
    return (
      '<section class="lf-hero"><div class="lf-hero__copy">' +
      '<div class="lf-hero__name" lang="ja">' + '日常の中で、言葉を<b>紡ぐ</b>。' + '</div>' +
      '<h2>' + LF.t('看日语视频，一次记住一个新词') + '</h2>' +
      '<p>' + LF.t('点字幕里的词，就能查意思、听发音、做成卡片。') + '</p>' +
      '<div class="lf-row" style="gap:9px;flex-wrap:wrap">' + videoButtons(true) + '</div></div>' +
      art +
      '</section>'
    );
  }

  function todayBar() {
    const due = LF.dueCount();
    return (
      '<section class="lf-hero lf-hero--today"><div class="lf-hero__copy">' +
      '<h2>' + (due ? LF.t('有 {0} 张卡片该复习了', due) : LF.data.cards.length ? LF.t('今天的复习完成了') : LF.t('今天想看点什么？')) + '</h2>' +
      '<div class="lf-row" style="gap:9px;flex-wrap:wrap">' + (due ? '<button class="lf-btn lf-btn--primary" id="hero-review">' + LF.ui.rawIcon('cards') + '<span>' + LF.t('开始复习') + '</span></button>' : '') + videoButtons(!due) + '</div></div>' +
      art +
      '</section>'
    );
  }

  function startSteps() {
    const step = (n, title, text) => '<section class="lf-card lf-start__step"><span class="lf-start__n">' + n + '</span><div><b>' + title + '</b><p>' + text + '</p></div></section>';
    return (
      '<div class="lf-start" style="margin-top:18px">' +
      step(1, LF.t('打开一个日语视频'), LF.t('YouTube 和本地视频都可以。')) +
      step(2, LF.t('点一个不认识的词'), LF.t('意思、读音和发音会直接出现在视频旁边。')) +
      step(3, LF.t('做成卡片，隔几天复习'), LF.t('之后的学习进度会显示在这里。')) +
      '</div>' +
      (lessons.length ? '<div style="margin-top:18px">' + lessonCard() + '</div>' : '')
    );
  }

  function stats() {
    return (
    '<div class="lf-grid lf-grid--4" style="margin-top:18px">' +
    statCard(LF.t('连续学习'), LF.streak(), LF.t('天', LF.streak()), 'flame') +
    statCard(LF.t('已掌握单词'), c.KNOWN, '', 'check') +
    statCard(LF.t('复习卡片'), LF.data.cards.length, '', 'cards') +
    statCard(LF.t('待复习'), LF.dueCount(), '', 'clock') +
    '</div>' +

    '<div class="lf-grid lf-grid--2" style="margin-top:18px">' +
    '<section class="lf-card"><div class="lf-card__head"><h2 class="lf-card__title">' + LF.t('最近 7 天') + '</h2><span class="lf-card__hint">' + (total ? LF.t('共 {0} 次', total) : LF.t('还没有学习记录')) + (ret.retentionPct != null ? ' ' + LF.t('· 近 30 天记住率 {0}%', ret.retentionPct) : '') + '</span></div>' +
    LF.ui.dayBars(days) +
    '</section>' +

    '<section class="lf-card lf-mastery"><div class="lf-card__head"><h2 class="lf-card__title">' + LF.t('词汇掌握度') + '</h2><span class="lf-card__hint">' + LF.t('已标记 {0} 个词', marked) + '</span></div>' +
    '<div class="lf-row" style="gap:22px">' + LF.ui.ring(mastery, 'var(--lf-teal)', LF.t('掌握度')) +
    '<div class="lf-vocab-bars">' +
    vocabBar(LF.t('已掌握'), c.KNOWN, marked, 'var(--lf-teal)') +
    vocabBar(LF.t('学习中'), c.LEARNING, marked, 'var(--lf-orange)') +
    vocabBar(LF.t('已忽略'), c.IGNORED, marked, 'var(--lf-dim)') +
    '</div></div>' +
    '<p class="lf-field__hint" style="margin:12px 0 0">' + (marked ? LF.t('掌握度 = 已掌握 ÷ 已标记。') : LF.t('还没有标记单词。去视频里点开一个词试试。')) + '</p>' +
    '</section></div>' +

    '<div class="lf-grid lf-grid--2" style="margin-top:18px">' +
    lessonCard() +

    '<section class="lf-card lf-card--pad0"><div class="lf-card__head" style="padding:18px 20px 12px"><h2 class="lf-card__title">' + LF.t('最近的卡片') + '</h2><span class="lf-card__hint">' + LF.t('{0} 张', LF.data.cards.length) + '</span></div>' +
    (cards.length
      ? cards.map(cardRow).join('')
      : LF.ui.empty(LF.t('还没有卡片'), LF.t('在字幕里点「创建卡片」开始收集。'))) +
    '</section></div>' +

    '<div class="lf-card lf-tip" style="margin-top:18px">' +
    '<div class="lf-tip__icon">' + LF.ui.rawIcon('lightning') + '</div>' +
    '<div><b>' + LF.t('怎么用最省力') + '</b><p>' + LF.t('把「自动暂停」设成每句说完后停，一句一句看，把生词点开；只把真正想记的词做成卡片。等这个词在下一集再出现时，把它标成「已掌握」。字幕会越来越干净。') + '</p></div>' +
    '<div class="lf-spacer"></div><span class="lf-chip">' + LF.t('建议每天 10 分钟') + '</span>' +
    '</div>'
    );
  }

  function lessonCard() {
    return (
      '<section class="lf-card lf-card--pad0"><div class="lf-card__head" style="padding:18px 20px 12px"><h2 class="lf-card__title">' + LF.t('最近看过') + '</h2><span class="lf-card__hint">' + LF.t('{0} 个', LF.data.lessons.length) + '</span></div>' +
      (lessons.length
        ? lessons.map(lessonRow).join('')
        : LF.ui.empty(LF.t('还没有看过视频'), LF.t('打开示例课程或加载一个字幕文件，就会记录在这里。'))) +
      '</section>'
    );
  }

  function statCard(label, value, unit, icon) {
    return (
      '<div class="lf-card"><div class="lf-stat"><div class="lf-row lf-row--between"><div class="lf-stat__label">' + label + '</div>' +
      '<span style="color:var(--lf-accent)">' + LF.ui.rawIcon(icon) + '</span></div>' +
      '<div class="lf-stat__value">' + value + (unit ? '<small>' + unit + '</small>' : '') + '</div></div></div>'
    );
  }

  function vocabBar(label, n, total, color) {
    return (
      '<div class="lf-bar-row"><span>' + label + '</span><div class="lf-bar"><i style="width:' + (total ? (n / total) * 100 : 0) + '%;background:' + color + '"></i></div><b>' + n + '</b></div>'
    );
  }

  function lessonRow(l) {
    const date = new Date(l.savedAt || Date.now());
    return (
      '<div class="lf-list__row lf-lesson-row" data-url="' + LF.escapeHtml(l.url || '') + '">' +
      '<div class="lf-lesson-ico">' + LF.ui.rawIcon('play') + '</div>' +
      '<div class="lf-list__main"><div class="lf-list__word" style="font-size:14px">' + LF.escapeHtml(l.title || LF.t('未命名课程')) + '</div>' +
      '<div class="lf-list__reading">' + LF.t('{0} · {1} 句 · {2}', LF.langName(l.lang), l.count || 0, date.toLocaleDateString(LF.locale(), { month: 'numeric', day: 'numeric' })) + '</div></div>' +
      '<span class="lf-lesson-dur">' + (l.duration ? LF.t('{0} 分', Math.round(l.duration / 60)) : '') + '</span>' +
      '</div>'
    );
  }

  function cardRow(card) {
    const due = !card.due || card.due <= Date.now();
    return (
      '<div class="lf-list__row">' +
      '<span class="lf-word-status" data-s="' + (card.due && card.due > Date.now() ? 'KNOWN' : 'LEARNING') + '"></span>' +
      '<div class="lf-list__main"><div class="lf-list__word" style="font-size:15px">' + LF.escapeHtml(card.word) + '<span class="lf-dict-reading">' + LF.escapeHtml(card.reading || '') + '</span></div>' +
      '<div class="lf-list__reading">' + LF.escapeHtml(card.meaning || '') + '</div></div>' +
      '<span class="lf-lesson-dur" style="color:' + (due ? 'var(--lf-orange)' : 'var(--lf-dim)') + '">' + (due ? LF.t('待复习') : LF.t('已排期')) + '</span>' +
      '</div>'
    );
  }

  const review = document.getElementById('hero-review');
  if (review) review.addEventListener('click', () => openTab('review'));
  document.getElementById('hero-open').addEventListener('click', () => openTab('player'));
  page.view.querySelectorAll('.lf-lesson-row').forEach((row) => {
    row.addEventListener('click', () => {
      const url = row.dataset.url || '';
      if (/^https?:/.test(url)) {
        if (chrome.tabs) chrome.tabs.create({ url });
        else window.open(url, '_blank');
      } else if (url.startsWith('demo:')) {
        openTab('player', 'demo=' + url.slice(5) + '&t=0.7&paused=1');
      } else {
        openTab('player');
      }
    });
  });
})();
