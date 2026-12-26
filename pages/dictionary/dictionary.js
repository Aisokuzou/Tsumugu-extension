/* Tsumugu Standalone Japanese Dictionary Lookup & Management Page (v1.6)
   - Clean lookup-first experience: search, full rich-text multi-dict definitions,
     kanji info, real frequency & pitch accent, human pronunciation playback,
     status marking & card creation.
   - Reuses shared categorized LF.dictManager inside a collapsible panel.
   - Bulletproof file-only drag-and-drop overlay (never shown on load; auto-clears on
     drop, dragleave, dragend, window blur, visibilitychange, Escape, or click). */
(async function () {
  await LF.load();
  LF.applyTheme();
  const params = new URLSearchParams(location.search);
  let lang = params.get('lang') || LF.data.settings.targetLang || 'ja';
  let query = params.get('q') || '';
  let managerOpen = params.get('manage') === '1';
  let dictManagerApi = null;
  let searchToken = 0;

  const page = LF.ui.page({
    active: 'dictionary',
    title: LF.t('词典'),
    subtitle: LF.t('独立日语词典查询：还原词典原始富文本排版、音调、真实词频与真人发音。'),
    actions: [
      { label: managerOpen ? LF.t('收起词典库') : LF.t('管理词典库'), icon: 'book', onClick: () => setManagerOpen(!managerOpen) },
      { label: LF.t('打开播放器'), icon: 'play', variant: 'primary', onClick: () => openTab('player') }
    ]
  });

  function openTab(name) {
    const url = chrome.runtime.getURL('pages/' + name + '/index.html');
    if (chrome.tabs) chrome.tabs.create({ url });
    else location.href = '../' + name + '/index.html';
  }
  function esc(s) { return LF.escapeHtml(s); }
  function isDarkTheme() {
    return document.documentElement.dataset.theme !== 'light';
  }

  page.view.innerHTML =
    '<div class="lf-card lf-dict-manager" id="manage-drawer"' + (managerOpen ? '' : ' hidden') + '>' +
    '<div class="lf-card__head" style="margin-bottom:10px">' +
    '<div><h2 class="lf-card__title">' + LF.t('词典库与发音资源管理') + '</h2><div class="lf-card__hint">' + LF.t('在设置中心的「词典与查词」也可直接管理，所有更改实时同步') + '</div></div>' +
    '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" id="close-manage">' + LF.t('收起') + '</button>' +
    '</div>' +
    '<div id="dict-manager-host"></div>' +
    '</div>' +

    '<div class="lf-card lf-dict-search-card">' +
    '<div class="lf-row" style="gap:10px;flex-wrap:wrap">' +
    '<div class="lf-row lf-dict-search-wrap" style="flex:1;min-width:220px">' +
    LF.ui.rawIcon('search') +
    '<input id="q" class="lf-dict-search" placeholder="' + LF.t('输入日语单词、活用形或假名读音（按 / 聚焦）…') + '" value="' + esc(query) + '" autocomplete="off">' +
    '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" id="q-clear" hidden aria-label="' + LF.t('清空') + '">×</button>' +
    '<span class="lf-key">/</span></div>' +
    '<button type="button" class="lf-btn lf-btn--primary" id="q-go" style="height:44px">' + LF.t('查询') + '</button>' +
    '</div>' +
    '<div class="lf-row lf-row--between" style="margin-top:10px;flex-wrap:wrap;gap:8px">' +
    '<div class="lf-card__hint" id="count">' + LF.t('正在准备词典…') + '</div>' +
    '<div class="lf-row" style="gap:6px;flex-wrap:wrap">' +
    '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" id="quick-manage">' + LF.ui.rawIcon('book') + '<span>' + LF.t('管理词典库 / 下载推荐词典') + '</span></button>' +
    '</div></div></div>' +

    '<div id="lookup-stage"></div>' +
    '<div class="lf-card lf-card--pad0" id="results-card"><div id="results"></div></div>' +

    '<div class="lf-page-drop" id="page-drop" hidden aria-hidden="true">' +
    '<div class="lf-page-drop__box">' + LF.t('{0}<b>松开鼠标即可导入 Yomitan 词典 ZIP</b>', LF.ui.rawIcon('upload')) +
    '<span>' + LF.t('支持一次拖入多个 ZIP 词典；按 Esc 或移出窗口可随时取消') + '</span>' +
    '</div></div>';

  const qEl = document.getElementById('q');
  const qClear = document.getElementById('q-clear');
  const qGo = document.getElementById('q-go');
  const results = document.getElementById('results');
  const resultsCard = document.getElementById('results-card');
  const lookupStage = document.getElementById('lookup-stage');
  const countEl = document.getElementById('count');
  const manageDrawer = document.getElementById('manage-drawer');
  const manageHost = document.getElementById('dict-manager-host');
  const pageDrop = document.getElementById('page-drop');

  function setManagerOpen(open) {
    managerOpen = !!open;
    manageDrawer.hidden = !managerOpen;
    const headerBtn = page.actions ? page.actions.querySelector('.lf-btn') : null;
    if (headerBtn) {
      const span = headerBtn.querySelector('span:last-child');
      if (span) span.textContent = managerOpen ? LF.t('收起词典库') : LF.t('管理词典库');
    }
    if (managerOpen && !dictManagerApi && LF.dictManager) {
      dictManagerApi = LF.dictManager.mount(manageHost, {
        onChange: () => render()
      });
    }
  }
  if (managerOpen) setManagerOpen(true);

  document.getElementById('close-manage').addEventListener('click', () => setManagerOpen(false));
  document.getElementById('quick-manage').addEventListener('click', () => {
    setManagerOpen(true);
    manageDrawer.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---------------- Hardened Drag-and-Drop Overlay (P0 fix) ---------------- */
  let pageDragDepth = 0;
  function hideDropOverlay() {
    pageDragDepth = 0;
    pageDrop.hidden = true;
    pageDrop.setAttribute('aria-hidden', 'true');
  }
  function isExternalFileDrag(e) {
    const dt = e.dataTransfer;
    if (!dt || !dt.types) return false;
    const types = Array.from(dt.types);
    // Ignore internal drag-to-reorder operations (text/plain without Files)
    if (!types.includes('Files')) return false;
    return true;
  }
  document.addEventListener('dragenter', (e) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    pageDragDepth++;
    pageDrop.hidden = false;
    pageDrop.setAttribute('aria-hidden', 'false');
  });
  document.addEventListener('dragover', (e) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('dragleave', (e) => {
    if (!isExternalFileDrag(e)) return;
    pageDragDepth = Math.max(0, pageDragDepth - 1);
    if (pageDragDepth === 0 || (e.clientX <= 0 && e.clientY <= 0)) hideDropOverlay();
  });
  document.addEventListener('drop', (e) => {
    const isFile = isExternalFileDrag(e);
    hideDropOverlay();
    if (!isFile) return;
    e.preventDefault();
    const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    if (!files.length) return;
    setManagerOpen(true);
    if (dictManagerApi) dictManagerApi.importFiles(files);
  });
  window.addEventListener('dragend', hideDropOverlay);
  window.addEventListener('blur', hideDropOverlay);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hideDropOverlay(); });
  pageDrop.addEventListener('click', hideDropOverlay);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pageDrop.hidden) {
      e.preventDefault();
      hideDropOverlay();
    }
  });
  // Guarantee hidden on initial load
  hideDropOverlay();

  /* ---------------- Starter Entries Helper ---------------- */
  function entriesFor(langCode) {
    const raw = (window.LF_DICT && window.LF_DICT[langCode]) || {};
    return Object.keys(raw).map((surface) => {
      const e = raw[surface];
      const key = LF.wordKey(langCode, { surface, base: e[4] || null });
      return {
        surface: surface,
        reading: e[0] || '',
        meaning: LF.gloss(surface, e[1] || ''),
        pos: e[2] || '',
        freq: typeof e[3] === 'number' ? e[3] : null,
        key: key,
        lang: langCode,
        status: LF.statusOf(key),
        tracked: LF.isTracked(key),
        grammar: !!e[5],
        source: LF.t('内置入门词库')
      };
    });
  }

  async function analyzeQueryAsync(text) {
    if (!text || lang !== 'ja') return null;
    if (LF.analyzeLines) {
      try {
        const lines = await LF.analyzeLines([text], 'ja');
        const toks = (lines && lines[0]) || [];
        const main = toks.find((t) => t.isWord && !t.grammar);
        if (main) {
          return {
            surface: main.surface || text,
            base: main.base || text,
            reading: main.reading || '',
            pos: main.pos || '',
            inflected: !!(main.base && main.base !== text)
          };
        }
      } catch (e) {}
    }
    const u = LF.lookupInflected ? LF.lookupInflected(text, 'ja') : null;
    if (u && u.base && u.base !== text) {
      return { surface: text, base: u.base, reading: (u.entry && u.entry.reading) || '', pos: (u.entry && u.entry.pos) || '', inflected: true };
    }
    return null;
  }

  function renderRichLookupStage(q, info, lookupRes, kanjiList) {
    const term = (info && info.base) || q;
    const reading = (info && info.reading) || (lookupRes && lookupRes.reading) || '';
    const pos = (info && info.pos) || '';
    const key = LF.wordKey('ja', { surface: term, base: term });
    const status = LF.statusOf(key);
    const hasCard = LF.data.cards.some((c) => c.key === key);
    const dark = isDarkTheme();
    const groups = (lookupRes && lookupRes.groups) || [];
    const cands = (lookupRes && lookupRes.readingCandidates) || [];
    const pitches = (lookupRes && lookupRes.pitches) || [];
    const freqs = (lookupRes && lookupRes.frequencies) || [];
    const builtinEntry = LF.lookup ? LF.lookup(term, 'ja') : null;

    if (LF.ensureDictStyles) {
      LF.ensureDictStyles(document, groups.concat(cands), { dark: dark });
    }

    const freqChips = freqs.length
      ? freqs.slice(0, 6).map((f) => {
          const val = f.display || (f.frequencyMode === 'occurrence-based' ? LF.t('{0} 次', Math.round(f.rank || 0).toLocaleString(LF.locale())) : '#' + Math.round(f.rank || 0));
          return '<span class="lf-freq-badge"><b>' + esc(f.title || LF.t('词频')) + '</b><span>' + esc(val) + '</span></span>';
        }).join('')
      : '<span class="lf-pill">' + LF.t('词频未知') + '</span>';

    const pitchHtml = pitches.length ? LF.ui.pitchLines(pitches, reading) : '';
    const dictsHtml = LF.ui.dictSections(lookupRes, { dark: dark, defaultOpenCount: 4 });
    const kanjiHtml = kanjiList && kanjiList.length
      ? '<div class="lf-kanji-strip">' +
        '<div class="lf-kanji-strip__title">' + LF.t('汉字拆解') + '</div>' +
        '<div class="lf-kanji-strip__grid">' +
        kanjiList.map((k) => {
          const e = k.entries[0];
          return (
            '<div class="lf-kanji-card">' +
            '<div class="lf-kanji-card__ch">' + esc(k.character) + '</div>' +
            '<div class="lf-kanji-card__body">' +
            (e.onyomi && e.onyomi.length ? '<div><span>' + LF.t('音') + '</span> ' + esc(e.onyomi.slice(0, 4).join('・')) + '</div>' : '') +
            (e.kunyomi && e.kunyomi.length ? '<div><span>' + LF.t('训') + '</span> ' + esc(e.kunyomi.slice(0, 4).join('・')) + '</div>' : '') +
            (e.meanings && e.meanings.length ? '<div class="lf-kanji-card__m">' + esc(e.meanings.slice(0, 4).join(LF.t('；'))) + '</div>' : '') +
            '</div></div>'
          );
        }).join('') +
        '</div></div>'
      : '';

    lookupStage.innerHTML =
      '<div class="lf-card lf-dict-detail">' +
      '<div class="lf-dict-detail__head">' +
      '<div class="lf-dict-detail__id">' +
      '<div class="lf-dict-detail__word-row">' +
      '<span class="lf-dict-detail__word">' + esc(term) + '</span>' +
      (reading && reading !== term ? '<span class="lf-dict-detail__read">' + esc(reading) + '</span>' : '') +
      (info && info.inflected ? '<span class="lf-pill">← ' + esc(q) + '</span>' : '') +
      (pos ? '<span class="lf-tag-pill" data-cat="partOfSpeech">' + esc(pos) + '</span>' : '') +
      '</div>' +
      '<div class="lf-dict-detail__freqs">' + freqChips + '</div>' +
      '</div>' +
      '<div class="lf-dict-detail__ops">' +
      '<button type="button" class="lf-btn lf-btn--sm" id="detail-audio" title="' + LF.t('播放真人发音') + '">' + LF.ui.rawIcon('volume') + '<span>' + LF.t('真人发音') + '</span></button>' +
      '<select class="lf-select" id="detail-audio-pick" hidden style="height:30px;font-size:11.5px;max-width:170px"></select>' +
      '<button type="button" class="lf-btn lf-btn--sm lf-btn--primary" id="detail-card">' + (hasCard ? LF.t('✓ 已制卡') : LF.t('＋ 快捷制卡')) + '</button>' +
      '<button type="button" class="lf-btn lf-btn--sm" id="detail-custom-card">' + LF.t('自定义制卡') + '</button>' +
      '</div></div>' +
      '<div class="lf-dict-detail__status">' +
      Object.keys(LF.STATUS_LABEL).map((s) =>
        '<button type="button" class="lf-chip' + (status === s ? ' is-on' : '') + '" data-det-st="' + s + '">' + LF.STATUS_LABEL[s] + '</button>'
      ).join('') +
      '<span class="lf-card__hint" id="detail-audio-status" style="margin-left:auto"></span>' +
      '</div>' +
      (pitchHtml ? '<div class="lf-dict-detail__pitch">' + pitchHtml + '</div>' : '') +
      (dictsHtml ? '<div class="lf-dict-detail__dicts">' + dictsHtml + '</div>' : '') +
      (!groups.length && builtinEntry
        ? '<div class="lf-dict-detail__builtin"><div class="lf-dict-source">' + LF.t('内置入门词库') + '</div><div>' + esc(builtinEntry.meaning) + '</div></div>'
        : '') +
      kanjiHtml +
      '</div>';

    // Bind status pills
    lookupStage.querySelectorAll('[data-det-st]').forEach((b) => {
      b.addEventListener('click', async () => {
        const st = b.dataset.detSt;
        await LF.setStatus(key, st, { source: 'manual', word: term, reading: reading, meaning: builtinEntry ? builtinEntry.meaning : '', lang: 'ja' });
        lookupStage.querySelectorAll('[data-det-st]').forEach((x) => x.classList.toggle('is-on', x.dataset.detSt === st));
        LF.toast(LF.t('已标记为「{0}」', LF.STATUS_LABEL[st]));
      });
    });

    // Bind human audio resolution & playback
    const audioBtn = document.getElementById('detail-audio');
    const audioPick = document.getElementById('detail-audio-pick');
    const audioStatus = document.getElementById('detail-audio-status');
    let resolvedAudio = null;

    async function ensureAudioResolved() {
      if (resolvedAudio !== null) return resolvedAudio;
      if (!LF.audio) return [];
      resolvedAudio = await LF.audio.resolve({ term: term, reading: reading });
      if (resolvedAudio.length > 1) {
        audioPick.hidden = false;
        audioPick.innerHTML = resolvedAudio.map((c, idx) => '<option value="' + idx + '">' + esc(c.label || c.sourceName) + '</option>').join('');
      }
      return resolvedAudio;
    }

    audioBtn.addEventListener('click', async () => {
      audioBtn.disabled = true;
      audioStatus.textContent = LF.t('正在查找真人录音…');
      try {
        const cands = await ensureAudioResolved();
        const idx = audioPick.hidden ? undefined : Number(audioPick.value);
        const r = await LF.audio.play({ term: term, reading: reading, candidates: cands, index: idx });
        if (r.ok) {
          audioStatus.textContent = (r.isHuman ? LF.t('真人来源：') : LF.t('提示：')) + r.sourceName;
        } else {
          audioStatus.textContent = r.reason || LF.t('暂无真人发音');
          LF.toast(r.reason || LF.t('未找到该词的真人发音'), 'warn');
        }
      } finally {
        audioBtn.disabled = false;
      }
    });
    audioPick.addEventListener('change', () => audioBtn.click());

    // Bind card buttons
    document.getElementById('detail-card').addEventListener('click', async () => {
      const picked = await LF.cardMeaning(term, reading, builtinEntry ? builtinEntry.meaning : '', { lookupResult: lookupRes });
      const wordAudio = LF.audio ? await LF.audio.captureForCard({ term: term, reading: picked.reading || reading }) : null;
      const pv = pitches.length && LF.pitchView ? LF.pitchView(pitches[0], picked.reading || reading) : null;
      const r = await LF.createCard({
        key: key,
        word: term,
        base: term,
        reading: picked.reading || reading,
        meaning: picked.meaning || (builtinEntry ? builtinEntry.meaning : ''),
        pos: pos,
        freq: lookupRes && lookupRes.bestFrequency ? lookupRes.bestFrequency.rank : null,
        pitchPosition: pv && pv.position != null ? pv.position : null,
        pitchPattern: pv && pv.pattern ? pv.pattern : '',
        pitchReading: pv && pv.reading ? pv.reading : reading,
        sentence: '',
        translation: '',
        lang: 'ja',
        source: LF.t('词典查询'),
        anki: wordAudio ? { wordAudioData: wordAudio.dataUrl, wordAudioExt: wordAudio.ext } : {}
      });
      LF.toast(r.existing ? LF.t('已经在复习队列里了') : LF.t('已创建卡片：{0}', term));
      document.getElementById('detail-card').textContent = LF.t('✓ 已制卡');
    });

    document.getElementById('detail-custom-card').addEventListener('click', async () => {
      const picked = await LF.cardMeaning(term, reading, builtinEntry ? builtinEntry.meaning : '', { lookupResult: lookupRes });
      const pv = pitches.length && LF.pitchView ? LF.pitchView(pitches[0], picked.reading || reading) : null;
      LF.ui.openCardBuilder({
        container: document.body,
        payload: {
          key: key,
          word: term,
          base: term,
          reading: picked.reading || reading,
          pos: pos,
          meaning: picked.meaning || (builtinEntry ? builtinEntry.meaning : ''),
          pitchPosition: pv && pv.position != null ? pv.position : null,
          pitchPattern: pv && pv.pattern ? pv.pattern : '',
          freq: lookupRes && lookupRes.bestFrequency ? lookupRes.bestFrequency.rank : null,
          lang: 'ja',
          source: LF.t('词典查询')
        },
        lookupRes: lookupRes,
        builtinMeaning: builtinEntry ? builtinEntry.meaning : '',
        toast: LF.toast
      });
    });

    // Cross-reference click inside rich dictionary glossaries
    lookupStage.querySelectorAll('.lf-gloss-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        const nextTerm = link.dataset.term;
        if (!nextTerm) return;
        e.preventDefault();
        e.stopPropagation();
        query = nextTerm;
        qEl.value = nextTerm;
        render();
      });
    });
  }

  function compactResultRow(e) {
    const hasCard = LF.data.cards.some((c) => c.key === e.key);
    const previewText = e.glossary && LF.glossaryText ? LF.glossaryText(e.glossary).slice(0, 180) : (e.meaning || '—');
    return (
      '<div class="lf-dict-result" data-term="' + esc(e.surface) + '">' +
      '<div class="lf-row" style="gap:12px;align-items:center">' +
      '<div style="flex:1;min-width:0">' +
      '<div class="lf-dict-result__top">' +
      '<span class="lf-dict-result__word">' + esc(e.surface) + '</span>' +
      (e.reading && e.reading !== e.surface ? '<span class="lf-dict-result__reading">' + esc(e.reading) + '</span>' : '') +
      (e.pos ? '<span class="lf-tag-pill">' + esc(e.pos) + '</span>' : '') +
      '<span class="lf-dict-source">' + esc(e.source || '') + '</span>' +
      '</div>' +
      '<div class="lf-dict-result__def">' + esc(previewText) + '</div>' +
      '</div>' +
      '<div class="lf-dict-result__side">' +
      '<span class="lf-chip lf-chip--dot lf-chip--' + e.status.toLowerCase() + '">' + LF.STATUS_LABEL[e.status] + '</span>' +
      (hasCard ? '<span class="lf-pill" style="color:var(--lf-teal)">' + LF.t('已制卡') + '</span>' : '') +
      '</div></div></div>'
    );
  }

  async function render() {
    const q = query.trim();
    qClear.hidden = !q;
    const token = ++searchToken;
    const stats = LF.dict ? await LF.dict.stats().catch(() => ({ terms: 0, kanji: 0, frequency: 0, pitch: 0, total: 0 })) : { terms: 0, total: 0 };
    if (token !== searchToken) return;

    if (!q) {
      lookupStage.innerHTML = '';
      resultsCard.hidden = false;
      const list = entriesFor(lang)
        .filter((e) => !e.grammar)
        .sort((a, b) => (a.freq ?? 999999) - (b.freq ?? 999999) || a.surface.localeCompare(b.surface))
        .slice(0, 36);
      countEl.textContent = (stats.total
        ? LF.t('已安装 {0} 本词典（{1} 词条 · {2} 词频 · {3} 音调）· 点击任意词或输入搜索', stats.total, (stats.terms || 0).toLocaleString(LF.locale()), (stats.frequency || 0).toLocaleString(LF.locale()), (stats.pitch || 0).toLocaleString(LF.locale()))
        : LF.t('尚未导入外部词典 · 以下展示内置高频入门词，点右侧「管理词典库」导入或下载推荐词典'));
      results.innerHTML = list.map(compactResultRow).join('');
      bindListClicks();
      return;
    }

    const info = await analyzeQueryAsync(q);
    if (token !== searchToken) return;
    const lookupTerm = (info && info.base) || q;
    const lookupReading = (info && info.reading) || '';
    const lookupOpts = { surface: q, pos: info ? info.pos : '' };

    const [lookupRes, kanjiList, prefixHits] = await Promise.all([
      LF.dict ? LF.dict.lookup(lookupTerm, lookupReading, lookupOpts).catch(() => null) : Promise.resolve(null),
      LF.dict && LF.dict.lookupKanji ? LF.dict.lookupKanji(lookupTerm).catch(() => []) : Promise.resolve([]),
      LF.dict ? LF.dict.search(q, 30).catch(() => []) : Promise.resolve([])
    ]);
    if (token !== searchToken) return;

    renderRichLookupStage(q, info, lookupRes || { term: lookupTerm, reading: lookupReading, groups: [], readingCandidates: [], frequencies: [], pitches: [] }, kanjiList || []);

    // Related prefix/compound entries below the primary rich card
    const related = [];
    const seenTerm = new Set([lookupTerm]);
    (prefixHits || []).forEach((r) => {
      if (!r.term || seenTerm.has(r.term)) return;
      seenTerm.add(r.term);
      const k = LF.wordKey('ja', { surface: r.term, base: r.term });
      related.push({
        surface: r.term,
        reading: r.reading || '',
        glossary: r.glossary,
        pos: (r.tags || []).slice(0, 2).join(' · '),
        key: k,
        status: LF.statusOf(k),
        source: r.dictTitle || LF.t('导入词典')
      });
    });

    const exactCount = lookupRes && lookupRes.groups ? lookupRes.groups.reduce((s, g) => s + (g.entries ? g.entries.length : 0), 0) : 0;
    countEl.textContent = LF.t('「{0}」{1} · 命中 {2} 本词典（{3} 条精确释义）{4}', q, info && info.inflected ? ' ' + LF.t('→ 原形「{0}」', lookupTerm) : '', lookupRes && lookupRes.groups ? lookupRes.groups.length : 0, exactCount, related.length ? ' ' + LF.t('· 相关词条 {0} 个', related.length) : '');

    if (related.length) {
      resultsCard.hidden = false;
      results.innerHTML =
        '<div class="lf-word-head" style="padding:10px 16px;border-bottom:1px solid var(--lf-line)">' + LF.t('相关词条（点击查看完整富文本释义）') + '</div>' +
        related.slice(0, 24).map(compactResultRow).join('');
      bindListClicks();
    } else {
      resultsCard.hidden = true;
      results.innerHTML = '';
    }
  }

  function bindListClicks() {
    results.querySelectorAll('.lf-dict-result').forEach((row) => {
      row.addEventListener('click', () => {
        const t = row.dataset.term;
        if (!t) return;
        query = t;
        qEl.value = t;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  let timer = null;
  qEl.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      query = qEl.value;
      render();
    }, 180);
  });
  qEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(timer);
      query = qEl.value;
      render();
    }
  });
  qGo.addEventListener('click', () => {
    clearTimeout(timer);
    query = qEl.value;
    render();
  });
  qClear.addEventListener('click', () => {
    query = '';
    qEl.value = '';
    qEl.focus();
    render();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== qEl && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName)) {
      e.preventDefault();
      qEl.focus();
    }
  });

  if (params.get('card') === '1') {
    const pending = (await chrome.storage.local.get(['lf.pendingCard']))['lf.pendingCard'];
    if (pending && pending.word) {
      query = pending.word;
      qEl.value = pending.word;
      LF.toast(LF.t('从右键菜单选择了「{0}」', pending.word.slice(0, 24)));
      chrome.storage.local.remove('lf.pendingCard');
    }
  }

  function renderKeepScroll() {
    const main = document.querySelector('.lf-main');
    const winX = window.scrollX || 0;
    const winY = window.scrollY || 0;
    const mainTop = main ? main.scrollTop : 0;
    return Promise.resolve(render()).finally(() => {
      const restore = () => {
        if (main) main.scrollTop = mainTop;
        if (window.scrollY !== winY || window.scrollX !== winX) window.scrollTo(winX, winY);
      };
      restore();
      requestAnimationFrame(restore);
    });
  }

  window.addEventListener('lf-change', (e) => {
    if (e && e.detail && e.detail.what === 'settings') renderKeepScroll();
  });
  if (window.matchMedia) {
    try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => renderKeepScroll()); } catch (e) {}
  }

  await render();
  if (query) qEl.select();
})();
