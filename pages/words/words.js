(async function () {
  await LF.load();
  let tab = 'all';
  let query = '';
  let sort = 'recent';
  let pageNum = 1;
  let pageSize = 60;
  const selected = new Set();

  const page = LF.ui.page({
    active: 'words',
    title: '单词本',
    subtitle: '管理已标记的日语词汇：支持连接 Anki 同步学习进度、分页筛选与批量操作。',
    actions: [
      { label: '从 Anki 导入进度', icon: 'download', onClick: () => openAnkiSyncModal() },
      { label: '发送卡片到 Anki', icon: 'upload', onClick: () => syncAllToAnki() },
      { label: '开始复习', icon: 'cards', variant: 'primary', onClick: () => openTab('review') }
    ]
  });

  let ankiState = { connected: false, checking: false, decks: [], error: '' };
  let refreshing = false;

  function showRefreshPercent(p) {
    const label = document.querySelector('#words-anki-import > span:last-child');
    if (refreshing && label) label.textContent = '刷新中 ' + p.percent + '%';
  }

  /* Update study progress in place. force = the user pressed the button. */
  async function refreshProgress(force) {
    if (refreshing || !LF.anki || !LF.anki.enabled()) return;
    refreshing = true;
    let res = null;
    try {
      if (force) {
        renderAnkiBar();
        const prev = await LF.anki.scanProgress(LF.anki.getImportDecks(), showRefreshPercent);
        res = await LF.anki.executeImport(prev);
        LF.toast(res.words ? '学习进度已更新 ' + res.words + ' 个词' : '学习进度已是最新');
      } else {
        res = await LF.anki.syncProgressIfDue((p) => {
          const btn = document.getElementById('words-anki-import');
          if (btn) btn.disabled = true;
          showRefreshPercent(p);
        });
        if (res.words > 0) LF.toast('已自动更新 ' + res.words + ' 个词的学习进度');
      }
    } catch (e) {
      LF.toast('刷新失败：' + ((e && e.message) || e), 'warn');
    } finally {
      refreshing = false;
      /* Only a refresh that was not due leaves the bar untouched. */
      if (!res || !res.reason || res.reason === 'error') renderAnkiBar();
    }
    if (res && res.words > 0) {
      renderSummary();
      renderTabs();
      renderList();
    }
  }

  function fmtSyncTime(ts) {
    if (!ts) return '尚未同步';
    const d = new Date(ts);
    return d.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  async function checkAnkiConnection() {
    if (!LF.anki || !LF.anki.enabled()) {
      ankiState = { connected: false, checking: false, decks: [], error: '未开启 AnkiConnect' };
      renderAnkiBar();
      return;
    }
    ankiState.checking = true;
    renderAnkiBar();
    try {
      const decks = await LF.anki.decks();
      ankiState = { connected: true, checking: false, decks: decks || [], error: '' };
    } catch (e) {
      ankiState = { connected: false, checking: false, decks: [], error: (e && e.message) || 'Anki 未运行或无法连接' };
    }
    renderAnkiBar();
    if (ankiState.connected) refreshProgress(false);
  }

  function renderAnkiBar() {
    const host = document.getElementById('anki-bar');
    if (!host) return;
    const cfg = LF.anki ? LF.anki.config() : {};
    const importDecks = LF.anki && LF.anki.getImportDecks ? LF.anki.getImportDecks() : [];
    const deckLabel = importDecks.length ? importDecks.join('、') : '尚未选择来源牌组';
    const lastSum = cfg.lastImportSummary;
    /* Before the first confirmed import the button opens the picker with its preview. */
    const canRefresh = importDecks.length > 0 && !!cfg.lastImportAt;
    const lastText = cfg.lastImportAt
      ? '上次同步 ' + fmtSyncTime(cfg.lastImportAt) + (lastSum ? '（' + (lastSum.words ? '更新 ' + lastSum.words + ' 词 · 已掌握 ' + lastSum.toKnown + ' · 学习中 ' + lastSum.toLearning : '没有变化') + '）' : '')
      : '尚未从 Anki 导入学习进度';
    const totalWords = LF.allKnownWords().length;
    const showFirstGuide = ankiState.connected && totalWords === 0 && !cfg.lastImportAt;

    const statusBadge = !cfg.enabled
      ? '<span class="lf-pill">AnkiConnect 未开启</span>'
      : ankiState.checking
        ? '<span class="lf-pill">正在连接 Anki…</span>'
        : ankiState.connected
          ? '<span class="lf-pill" style="color:var(--lf-teal)">● Anki 已连接 · ' + ankiState.decks.length + ' 个牌组</span>'
          : '<span class="lf-pill" style="color:var(--lf-pink)">● Anki 未连接：' + LF.escapeHtml(ankiState.error || '请确认桌面端 Anki 已打开') + '</span>';

    host.innerHTML =
      '<div class="lf-card lf-anki-bar">' +
      '<div class="lf-anki-bar__top">' +
      '<div class="lf-anki-bar__info">' +
      '<div class="lf-row" style="gap:8px;flex-wrap:wrap">' +
      '<b class="lf-anki-bar__title">Anki 学习进度同步（Anki → Tsumugu 只读）</b>' +
      statusBadge +
      '</div>' +
      '<div class="lf-anki-bar__meta">' +
      '<span>来源牌组：<b>' + LF.escapeHtml(deckLabel) + '</b></span> · ' +
      '<span>' + LF.escapeHtml(lastText) + '</span>' +
      (cfg.autoImportProgress ? ' · <span style="color:var(--lf-teal)">自动刷新已开启</span>' : '') +
      '</div></div>' +
      '<div class="lf-row" style="gap:7px;flex-wrap:wrap">' +
      (cfg.enabled
        ? '<button type="button" class="lf-btn lf-btn--primary lf-btn--sm" id="words-anki-import"' + (refreshing ? ' disabled' : '') + '>' + LF.ui.rawIcon('download') + '<span>' + (refreshing ? '刷新中…' : canRefresh ? '刷新学习进度' : '选择牌组并导入进度') + '</span></button>' +
          '<button type="button" class="lf-btn lf-btn--sm" id="words-anki-retry">重新检测连接</button>'
        : '<button type="button" class="lf-btn lf-btn--sm" id="words-anki-settings">前往开启 AnkiConnect</button>') +
      '</div></div>' +
      (showFirstGuide
        ? '<div class="lf-anki-bar__guide">' +
          '<b>首次同步引导：</b>已检测到本机 Anki（' + ankiState.decks.length + ' 个牌组），但单词本目前为空。点击上方「选择牌组并导入进度」选择你的背词牌组，系统会先只读扫描并预览卡片分布，默认跳过未学新卡。' +
          '</div>'
        : '') +
      '</div>';

    document.getElementById('words-anki-import')?.addEventListener('click', () => (canRefresh ? refreshProgress(true) : openAnkiSyncModal()));
    document.getElementById('words-anki-retry')?.addEventListener('click', () => checkAnkiConnection());
    document.getElementById('words-anki-settings')?.addEventListener('click', () => {
      const url = chrome.runtime.getURL('pages/settings/index.html#anki');
      if (chrome.tabs) chrome.tabs.create({ url });
      else location.href = '../settings/index.html#anki';
    });
  }

  async function openAnkiSyncModal() {
    if (!LF.anki || !LF.anki.enabled()) {
      LF.toast('请先在「设置中心 → 制卡与 Anki」开启 AnkiConnect', 'warn');
      return;
    }
    if (!ankiState.connected) {
      await checkAnkiConnection();
      if (!ankiState.connected) {
        LF.toast('无法连接 Anki：' + (ankiState.error || '请确认桌面端 Anki 已打开并安装 AnkiConnect'), 'warn');
        return;
      }
    }
    const cfg = LF.anki.config();
    const savedDecks = LF.anki.getImportDecks();
    const selectedDecks = new Set(savedDecks.length ? savedDecks : []);
    let lastPreview = null;

    const introHtml = '<div class="lf-anki-preview">请选择一个或多个学习牌组后点击「扫描卡片状态」，确认分布后再更新本地单词本。</div>';
    const back = document.createElement('div');
    back.className = 'lf-modal-back';
    back.innerHTML =
      '<div class="lf-modal lf-cb" style="width:min(660px,94vw)">' +
      '<div class="lf-cb__head">' +
      '<div><h3>从 Anki 导入学习进度（Anki → Tsumugu）</h3>' +
      '<p>只读读取所选牌组的卡片学习进度，不修改 Anki 卡片，默认跳过未学新卡并保护你的手动标记。</p></div>' +
      '<button type="button" class="lf-lookup__x" data-close aria-label="关闭">×</button>' +
      '</div>' +
      '<div class="lf-cb__body">' +
      '<div class="lf-cb__section">' +
      '<div class="lf-cb__sec-head"><b>第 1 步：选择学习进度来源牌组（可多选，与制卡目标牌组相互独立）</b>' +
      '<span class="lf-card__hint">当前制卡目标：' + LF.escapeHtml(cfg.deck || 'Default') + '</span></div>' +
      '<div class="lf-deck-picker" data-deck-picker>' +
      ankiState.decks.map((d) =>
        '<label class="lf-deck-opt"><input type="checkbox" class="lf-check" data-deck-chk="' + LF.escapeHtml(d) + '"' + (selectedDecks.has(d) ? ' checked' : '') + '><span>' + LF.escapeHtml(d) + '</span></label>'
      ).join('') +
      '</div></div>' +
      '<div class="lf-row" style="gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="lf-btn lf-btn--primary" data-scan>第 2 步：扫描卡片状态</button>' +
      '<button type="button" class="lf-btn" data-confirm disabled>第 3 步：确认导入到本地单词本</button>' +
      '<a class="lf-btn lf-btn--sm lf-btn--ghost" href="../settings/index.html#anki" style="margin-left:auto">调整状态映射与成熟天数 ↗</a>' +
      '</div>' +
      '<div data-preview-host></div>' +
      '</div>' +
      '<div class="lf-cb__foot"><span class="lf-card__hint">导入前自动保存状态快照，随时可在「设置 → 数据与恢复」撤销</span>' +
      '<button type="button" class="lf-btn" data-close>关闭</button></div>' +
      '</div>';

    const close = () => back.remove();
    back.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });

    const scanBtn = back.querySelector('[data-scan]');
    const confirmBtn = back.querySelector('[data-confirm]');
    const prevHost = back.querySelector('[data-preview-host]');

    const currentSelected = () => Array.from(back.querySelectorAll('[data-deck-chk]:checked')).map((el) => el.dataset.deckChk);

    /* A scan outlives this dialog: reopening picks up its progress or its result. */
    let view = 0;
    const showSavedScan = () => {
      view++;
      lastPreview = null;
      confirmBtn.disabled = true;
      scanBtn.disabled = false;
      scanBtn.textContent = '第 2 步：扫描卡片状态';
      prevHost.innerHTML = introHtml;
      const saved = LF.anki.getScan(currentSelected());
      if (saved && saved.running) runScan();
      else if (saved && saved.preview) showPreview(LF.anki.refreshImpact(saved.preview), saved.at);
    };
    back.querySelectorAll('[data-deck-chk]').forEach((chk) => chk.addEventListener('change', showSavedScan));

    scanBtn.addEventListener('click', async () => {
      const decks = currentSelected();
      if (!decks.length) return LF.toast('请至少选择一个学习进度来源牌组', 'warn');
      await LF.setSetting('anki.importDecks', decks);
      runScan();
    });

    async function runScan() {
      const mine = ++view;
      const decks = currentSelected();
      confirmBtn.disabled = true;
      scanBtn.disabled = true;
      scanBtn.textContent = '扫描中…';
      prevHost.innerHTML = '<div class="lf-anki-preview">正在只读扫描 Anki 卡片状态并还原日语词形…</div>';
      try {
        const prev = await LF.anki.scanProgress(decks, (p) => {
          if (mine === view) scanBtn.textContent = '扫描 ' + p.percent + '%…';
        });
        if (mine === view) showPreview(prev, Date.now());
      } catch (e) {
        if (mine !== view) return;
        prevHost.innerHTML = '<div class="lf-anki-preview" style="border-color:rgba(217,83,74,.45)">扫描失败：' + LF.escapeHtml(e && e.message ? e.message : String(e)) + '</div>';
        scanBtn.disabled = false;
        scanBtn.textContent = '重新扫描卡片状态';
      }
    }

    function showPreview(prev, at) {
      lastPreview = prev;
      const sc = prev.stateCounts;
      const imp = prev.impact;
      confirmBtn.disabled = imp.willUpdate === 0;
      prevHost.innerHTML =
        '<div class="lf-anki-preview">' +
        '<b>扫描预览（尚未写入任何本地数据）· ' + fmtSyncTime(at) + ' 扫描</b>' +
        '<div class="lf-anki-preview__grid">' +
        '<div class="lf-anki-preview__cell"><b>' + prev.totalCards.toLocaleString('zh-CN') + '</b><span>卡片总数（' + prev.uniqueWords.toLocaleString('zh-CN') + ' 唯一词）</span></div>' +
        '<div class="lf-anki-preview__cell"><b style="color:var(--lf-teal)">' + imp.toKnown.toLocaleString('zh-CN') + '</b><span>预计标为「已掌握」</span></div>' +
        '<div class="lf-anki-preview__cell"><b style="color:var(--lf-orange)">' + imp.toLearning.toLocaleString('zh-CN') + '</b><span>预计标为「学习中」</span></div>' +
        '<div class="lf-anki-preview__cell"><b>' + imp.skippedByRule.toLocaleString('zh-CN') + '</b><span>跳过（含未学新卡 ' + sc.new.toLocaleString('zh-CN') + '）</span></div>' +
        '</div>' +
        '<div>状态分布：新卡 <b>' + sc.new + '</b> · 学习中 <b>' + sc.learning + '</b> · 重学 <b>' + sc.relearning + '</b> · 年轻复习 <b>' + sc.young + '</b> · 成熟(≥' + prev.rules.matureDays + '天) <b>' + sc.mature + '</b> · 暂停 <b>' + sc.suspended + '</b> · 埋藏 <b>' + sc.buried + '</b></div>' +
        '<div style="margin-top:4px">受保护不变：手动标记 <b>' + imp.protectedManual + '</b> · 本地复习卡 <b>' + imp.protectedCard + '</b> · 无变化 <b>' + imp.unchanged + '</b></div>' +
        (imp.samplesKnown.length ? '<div style="margin-top:4px;color:var(--lf-muted)">已掌握示例：' + LF.escapeHtml(imp.samplesKnown.join('、')) + '</div>' : '') +
        (imp.samplesLearning.length ? '<div style="margin-top:2px;color:var(--lf-muted)">学习中示例：' + LF.escapeHtml(imp.samplesLearning.join('、')) + '</div>' : '') +
        (imp.willUpdate === 0 ? '<div style="margin-top:6px;color:var(--lf-teal)">本地单词本已与所选牌组最新学习状态一致，无需更新。</div>' : '') +
        '</div>';
      scanBtn.disabled = false;
      scanBtn.textContent = '重新扫描卡片状态';
    }

    confirmBtn.addEventListener('click', async () => {
      if (!lastPreview) return;
      confirmBtn.disabled = true;
      confirmBtn.textContent = '导入中…';
      try {
        const res = await LF.anki.executeImport(lastPreview);
        LF.toast('学习进度已同步：更新 ' + res.words + ' 词（已掌握 ' + res.toKnown + ' · 学习中 ' + res.toLearning + '）');
        renderAnkiBar();
        renderSummary();
        renderTabs();
        renderList();
        close();
      } catch (e) {
        LF.toast('导入失败：' + (e && e.message ? e.message : e), 'warn');
        confirmBtn.disabled = false;
        confirmBtn.textContent = '第 3 步：确认导入到本地单词本';
      }
    });

    showSavedScan();
    document.body.appendChild(back);
  }

  async function syncAllToAnki(keysFilter) {
    if (!LF.anki || !LF.anki.enabled()) {
      LF.toast('先在设置里开启 AnkiConnect', 'warn');
      return;
    }
    try {
      LF.toast('正在同步卡片到 Anki…');
      if (keysFilter && keysFilter.size) {
        const cards = LF.data.cards.filter((c) => keysFilter.has(c.key) && !c.ankiNoteId);
        let done = 0, failed = 0;
        for (const card of cards) {
          try { await LF.anki.addCard(card, {}); done++; } catch (e) { failed++; }
        }
        LF.toast('选中同步完成：' + done + ' 张成功' + (failed ? '，' + failed + ' 张失败' : ''));
      } else {
        const r = await LF.anki.syncAll();
        LF.toast('Anki 同步完成：' + r.done + ' 张成功' + (r.failed ? '，' + r.failed + ' 张失败' : ''));
      }
      renderList();
    } catch (e) {
      LF.toast('Anki：' + (e.message || e), 'warn');
    }
  }

  function openTab(name) {
    const url = chrome.runtime.getURL('pages/' + name + '/index.html');
    if (chrome.tabs) chrome.tabs.create({ url });
    else location.href = '../' + name + '/index.html';
  }

  const counts = () => {
    const all = LF.allKnownWords();
    const c = { all: all.length, UNKNOWN: 0, LEARNING: 0, KNOWN: 0, IGNORED: 0 };
    all.forEach((w) => c[w.status]++);
    return c;
  };

  page.view.innerHTML =
    '<div id="anki-bar" style="margin-bottom:16px"></div>' +
    '<div class="lf-grid lf-grid--4" style="margin-bottom:18px" id="summary"></div>' +
    '<div class="lf-card lf-card--pad0">' +
    '<div class="lf-row" style="padding:14px 16px;gap:10px;flex-wrap:wrap;border-bottom:1px solid var(--lf-line)">' +
    '<div class="lf-row lf-words-search" style="flex:1;min-width:200px">' +
    LF.ui.rawIcon('search') + '<input id="q" class="lf-dict-search" placeholder="搜索已标记的单词、读音或释义…"></div>' +
    '<select class="lf-select" id="sort" style="height:38px"><option value="recent">最近标记</option><option value="freq">按词频</option><option value="alpha">按字母</option></select>' +
    '<select class="lf-select" id="psize" style="height:38px" title="每页条数"><option value="60">60 条/页</option><option value="120">120 条/页</option><option value="250">250 条/页</option></select>' +
    '</div>' +
    '<div class="lf-row" id="tabs" style="padding:10px 16px;gap:6px;flex-wrap:wrap;border-bottom:1px solid var(--lf-line)"></div>' +
    '<div class="lf-batch-bar" id="batch-bar" hidden></div>' +
    '<div id="list"></div>' +
    '<div class="lf-pager" id="pager"></div>' +
    '</div>';

  function renderSummary() {
    const c = counts();
    document.getElementById('summary').innerHTML = [
      ['全部', c.all, ''],
      ['学习中', c.LEARNING, 'lf-n-learning'],
      ['已掌握', c.KNOWN, 'lf-n-known'],
      ['待复习', LF.dueCount(), '']
    ]
      .map(
        (x) =>
          '<div class="lf-card" style="padding:16px 18px"><div class="lf-stat"><div class="lf-stat__label">' +
          x[0] + '</div><div class="lf-stat__value ' + x[2] + '">' + x[1] + '</div></div></div>'
      )
      .join('');
  }

  function renderTabs() {
    const c = counts();
    const tabs = [
      ['all', '全部', c.all],
      ['UNKNOWN', '生词', c.UNKNOWN],
      ['LEARNING', '学习中', c.LEARNING],
      ['KNOWN', '已掌握', c.KNOWN],
      ['IGNORED', '忽略', c.IGNORED]
    ];
    document.getElementById('tabs').innerHTML = tabs
      .map((t) => '<button class="lf-chip' + (tab === t[0] ? ' is-on' : '') + '" data-tab="' + t[0] + '">' + t[1] + ' <b style="opacity:.6;font-weight:500">' + t[2] + '</b></button>')
      .join('');
    document.querySelectorAll('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        tab = b.dataset.tab;
        pageNum = 1;
        renderTabs();
        renderList();
      })
    );
  }

  function filteredWords() {
    let words = LF.allKnownWords();
    if (tab !== 'all') words = words.filter((w) => w.status === tab);
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      words = words.filter(
        (w) =>
          w.word.toLowerCase().includes(q) ||
          (w.reading || '').toLowerCase().includes(q) ||
          (w.meaning || '').toLowerCase().includes(q)
      );
    }
    if (sort === 'freq') words.sort((a, b) => (a.freq ?? 999999) - (b.freq ?? 999999));
    else if (sort === 'alpha') words.sort((a, b) => a.word.localeCompare(b.word));
    else words.sort((a, b) => (b.updated || 0) - (a.updated || 0));
    return words;
  }

  function renderBatchBar(allFiltered, pageSlice) {
    const bar = document.getElementById('batch-bar');
    if (!bar) return;
    if (!selected.size) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.innerHTML =
      '<span>已选 <b>' + selected.size + '</b> 词</span>' +
      '<button class="lf-btn lf-btn--sm" data-batch-st="KNOWN">标为已掌握</button>' +
      '<button class="lf-btn lf-btn--sm" data-batch-st="LEARNING">标为学习中</button>' +
      '<button class="lf-btn lf-btn--sm" data-batch-st="IGNORED">标为忽略</button>' +
      '<button class="lf-btn lf-btn--sm" data-batch-st="UNKNOWN">重置为生词</button>' +
      '<button class="lf-btn lf-btn--sm lf-btn--primary" data-batch-cards>批量建卡</button>' +
      (LF.anki && LF.anki.enabled() ? '<button class="lf-btn lf-btn--sm" data-batch-anki>同步所选至 Anki</button>' : '') +
      '<span class="lf-spacer"></span>' +
      '<button class="lf-btn lf-btn--sm lf-btn--ghost" data-batch-all>全选筛选结果 (' + allFiltered.length + ')</button>' +
      '<button class="lf-btn lf-btn--sm lf-btn--ghost" data-batch-clear>取消选择</button>';

    bar.querySelectorAll('[data-batch-st]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const st = btn.dataset.batchSt;
        const now = Date.now();
        let changed = 0;
        selected.forEach((key) => {
          const cur = LF.data.statuses[key] || {};
          LF.data.statuses[key] = Object.assign({}, cur, {
            status: st,
            tracked: cur.tracked != null ? !!cur.tracked : false,
            source: 'manual',
            updated: now
          });
          changed++;
        });
        if (changed) await LF.save('statuses');
        selected.clear();
        LF.toast('已批量更新 ' + changed + ' 个词为「' + LF.STATUS_LABEL[st] + '」');
        renderSummary();
        renderTabs();
        renderList();
      });
    });
    bar.querySelector('[data-batch-cards]').addEventListener('click', async () => {
      const byKey = new Map(allFiltered.map((w) => [w.key, w]));
      let created = 0;
      for (const key of selected) {
        const w = byKey.get(key);
        if (!w) continue;
        const r = await LF.createCard({
          key: w.key, word: w.word, base: w.word, reading: w.reading, meaning: w.meaning,
          pos: w.pos || '', freq: w.freq, sentence: '', translation: '', lang: w.lang || 'ja', source: '单词本批量'
        });
        if (!r.existing) created++;
      }
      selected.clear();
      LF.toast('已批量创建 ' + created + ' 张卡片');
      renderSummary();
      renderList();
    });
    bar.querySelector('[data-batch-anki]')?.addEventListener('click', () => syncAllToAnki(selected));
    bar.querySelector('[data-batch-all]').addEventListener('click', () => {
      allFiltered.forEach((w) => selected.add(w.key));
      renderList();
    });
    bar.querySelector('[data-batch-clear]').addEventListener('click', () => {
      selected.clear();
      renderList();
    });
  }

  function renderList() {
    const words = filteredWords();
    const totalPages = Math.max(1, Math.ceil(words.length / pageSize));
    if (pageNum > totalPages) pageNum = totalPages;
    const startIdx = (pageNum - 1) * pageSize;
    const slice = words.slice(startIdx, startIdx + pageSize);

    /* O(1) card lookup map instead of O(N*M) Array.some/find per row */
    const cardByKey = new Map();
    LF.data.cards.forEach((c) => {
      if (!cardByKey.has(c.key) || c.ankiNoteId) cardByKey.set(c.key, c);
    });

    renderBatchBar(words, slice);

    const list = document.getElementById('list');
    const pager = document.getElementById('pager');
    if (!words.length) {
      list.innerHTML = LF.ui.empty(
        query ? '没有匹配的词' : tab === 'all' ? '还没有标记任何单词' : '这里还是空的',
        tab === 'all' && !query ? '在视频字幕里点开一个词，标记为「学习中」或「已掌握」，它就会出现在这里。' : '换个筛选条件试试。'
      );
      pager.innerHTML = '';
      return;
    }

    const allPageSelected = slice.length > 0 && slice.every((w) => selected.has(w.key));
    const headRow =
      '<div class="lf-list__row lf-word-head">' +
      '<input type="checkbox" class="lf-check" id="sel-page"' + (allPageSelected ? ' checked' : '') + ' title="全选当前页">' +
      '<span>当前显示第 ' + (startIdx + 1) + '–' + (startIdx + slice.length) + ' 条，共 ' + words.length + ' 个词</span>' +
      '</div>';

    const byKey = new Map(slice.map((w) => [w.key, w]));
    list.innerHTML = headRow + slice
      .map((w) => {
        const card = cardByKey.get(w.key);
        const date = w.updated ? new Date(w.updated) : null;
        return (
          '<div class="lf-list__row lf-word-row" data-key="' + LF.escapeHtml(w.key) + '">' +
          '<input type="checkbox" class="lf-check" data-sel="' + LF.escapeHtml(w.key) + '"' + (selected.has(w.key) ? ' checked' : '') + '>' +
          '<span class="lf-word-status" data-s="' + w.status + '" title="' + LF.STATUS_LABEL[w.status] + '"></span>' +
          '<div style="min-width:150px"><div class="lf-list__word">' + LF.escapeHtml(w.word) +
          (w.reading && w.reading !== w.word ? '<span class="lf-dict-reading">' + LF.escapeHtml(w.reading) + '</span>' : '') +
          '</div><div class="lf-list__reading">' + LF.escapeHtml(w.pos || LF.langName(w.lang)) + '</div></div>' +
          '<div class="lf-list__meaning" style="flex:1">' + LF.escapeHtml(w.meaning || '点开补一条释义') + '</div>' +
          '<div style="flex:none;min-width:58px;text-align:right">' + LF.ui.freqTag(w.freq) + '</div>' +
          '<select class="lf-select lf-status-select" data-status="' + LF.escapeHtml(w.key) + '" style="height:30px;font-size:11.5px;flex:none">' +
          Object.keys(LF.STATUS_LABEL).map((s) => '<option value="' + s + '"' + (s === w.status ? ' selected' : '') + '>' + LF.STATUS_LABEL[s] + '</option>').join('') +
          '</select>' +
          (card
            ? '<span class="lf-pill" style="color:var(--lf-teal);flex:none">' + LF.ui.rawIcon('check') + '卡片' +
              (card.ankiNoteId ? ' · Anki' : '') + '</span>'
            : '<button class="lf-btn lf-btn--sm" data-add="' + LF.escapeHtml(w.key) + '">' + LF.ui.rawIcon('plus') + '</button>') +
          '<span class="lf-word-date">' + (date ? date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) : '') + '</span>' +
          '</div>'
        );
      })
      .join('');

    pager.innerHTML = totalPages > 1
      ? '<button class="lf-btn lf-btn--sm" id="pg-prev"' + (pageNum <= 1 ? ' disabled' : '') + '>上一页</button>' +
        '<span class="lf-pager__info">第 <b>' + pageNum + '</b> / ' + totalPages + ' 页</span>' +
        '<button class="lf-btn lf-btn--sm" id="pg-next"' + (pageNum >= totalPages ? ' disabled' : '') + '>下一页</button>'
      : '';

    document.getElementById('pg-prev')?.addEventListener('click', () => { if (pageNum > 1) { pageNum--; renderList(); } });
    document.getElementById('pg-next')?.addEventListener('click', () => { if (pageNum < totalPages) { pageNum++; renderList(); } });
    document.getElementById('sel-page')?.addEventListener('change', (e) => {
      slice.forEach((w) => (e.target.checked ? selected.add(w.key) : selected.delete(w.key)));
      renderList();
    });
    list.querySelectorAll('[data-sel]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        e.stopPropagation();
        if (cb.checked) selected.add(cb.dataset.sel);
        else selected.delete(cb.dataset.sel);
        renderBatchBar(words, slice);
      });
    });

    list.querySelectorAll('.lf-word-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('select') || e.target.closest('button') || e.target.closest('input')) return;
        const w = byKey.get(row.dataset.key);
        if (!w) return;
        LF.ui.showLookup({
          token: Object.assign({}, w, { surface: w.word, base: null }),
          lang: w.lang,
          anchor: row,
          sentence: '',
          translation: '',
          source: '单词本',
          onStatus: (st) => {
            w.status = st;
            renderSummary();
            renderTabs();
            renderList();
          }
        });
      });
    });
    list.querySelectorAll('[data-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const key = sel.dataset.status;
        const w = byKey.get(key);
        await LF.setStatus(key, sel.value, {
          tracked: sel.value === LF.STATUS.LEARNING,
          word: w ? w.word : '', reading: w ? w.reading : '', meaning: w ? w.meaning : '', lang: w ? w.lang : ''
        });
        LF.toast('已标记为「' + LF.STATUS_LABEL[sel.value] + '」');
        renderSummary();
        renderTabs();
        renderList();
      });
    });
    list.querySelectorAll('[data-add]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const w = byKey.get(btn.dataset.add);
        if (!w) return;
        const picked = await LF.cardMeaning(w.word, w.reading, w.meaning);
        const r = await LF.createCard({
          key: w.key, word: w.word, base: w.word, reading: picked.reading, meaning: picked.meaning,
          pos: w.pos || '', freq: w.freq, sentence: '', translation: '', lang: w.lang || 'ja', source: '单词本'
        });
        LF.toast(r.existing ? '已经在复习队列里了' : '已创建卡片');
        renderSummary();
        renderList();
      });
    });
  }

  document.getElementById('q').addEventListener('input', (e) => {
    query = e.target.value;
    pageNum = 1;
    renderList();
  });
  document.getElementById('sort').addEventListener('change', (e) => {
    sort = e.target.value;
    pageNum = 1;
    renderList();
  });
  document.getElementById('psize').addEventListener('change', (e) => {
    pageSize = Number(e.target.value) || 60;
    pageNum = 1;
    renderList();
  });

  renderAnkiBar();
  renderSummary();
  renderTabs();
  renderList();
  checkAnkiConnection();
  /* Coming back from Anki, or leaving the page open, also picks up new progress. */
  const refreshIfVisible = () => { if (!document.hidden) refreshProgress(false); };
  document.addEventListener('visibilitychange', refreshIfVisible);
  setInterval(refreshIfVisible, 60000);
  window.addEventListener('lf-change', (e) => {
    if (e.detail && ['statuses', 'cards', 'defs', 'settings'].includes(e.detail.what)) {
      const main = document.querySelector('.lf-main');
      const winX = window.scrollX || 0;
      const winY = window.scrollY || 0;
      const mainTop = main ? main.scrollTop : 0;
      renderAnkiBar();
      renderSummary();
      renderTabs();
      renderList();
      const restore = () => {
        if (main) main.scrollTop = mainTop;
        if (window.scrollY !== winY || window.scrollX !== winX) window.scrollTo(winX, winY);
      };
      restore();
      requestAnimationFrame(restore);
    }
  });
})();
