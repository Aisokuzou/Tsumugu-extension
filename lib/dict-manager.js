/* Tsumugu Shared Categorized Dictionary Manager & Recommended Resource Catalog (v1.6)
   Reused by Settings -> 词典与查词 (embedded) and Dictionary page (collapsible drawer).
   Inspired by Fushi's categorized management & Yomitan's recommended open dictionaries. */
(function (root) {
  'use strict';
  const LF = (root.LF = root.LF || {});
  const DM = (LF.dictManager = LF.dictManager || {});

  /* Curated open-licensed recommended resources (each license & attribution verified).
     Commercial dictionaries (e.g. 明镜/小学馆/大辞林) are NEVER hosted or redistributed here;
     users may import their own Yomitan-format ZIP files locally. */
  DM.RECOMMENDED = [
    {
      id: 'tofugu-voice',
      kind: 'audio',
      get name() { return LF.t('Tofugu 真人发音（6300 多个单词）'); },
      get lang() { return LF.t('真人发音'); },
      version: '2019',
      get sizeLabel() { return LF.t('约 160 MB'); },
      source: 'Tofugu / WaniKani',
      get license() { return LF.t('CC BY-SA 4.0（Tofugu / WaniKani）'); },
      get desc() { return LF.t('日语母语者录制的常用单词发音。下载后离线使用，制卡时会一起放进卡片。'); },
      downloadUrls: ['https://codeload.github.com/tofugu/japanese-vocabulary-pronunciation-audio/zip/'],
      homepage: 'https://github.com/tofugu/japanese-vocabulary-pronunciation-audio',
      matchTitle: /^$/
    },
    {
      id: 'wty-ja-zh',
      kind: 'terms',
      get name() { return LF.t('Wiktionary 日汉词典（维基词典）'); },
      get lang() { return LF.t('日 → 中'); },
      version: '2025-04',
      get sizeLabel() { return LF.t('约 7 MB'); },
      source: 'yomidevs / wiktionary-to-yomitan',
      get license() { return LF.t('CC BY-SA 4.0（Wiktionary / Kaikki）'); },
      get desc() { return LF.t('基于维基词典与 Kaikki 构建的开源日汉释义词典，适合中文母语学习者作为合法开源基础词典。'); },
      downloadUrls: [
        'https://github.com/yomidevs/wiktionary-to-yomitan/releases/download/v2025-04-08-10-54-36-00-00/kty-ja-zh.zip'
      ],
      homepage: 'https://yomidevs.github.io/wiktionary-to-yomitan/download/',
      matchTitle: /wiktionary|kaikki|kty-ja-zh|wty-ja-zh/i
    },
    {
      id: 'wty-ja-ja',
      kind: 'terms',
      get name() { return LF.t('Wiktionary 日语国语词典（日 → 日）'); },
      get lang() { return LF.t('日 → 日'); },
      version: '2025-04',
      get sizeLabel() { return LF.t('约 8 MB'); },
      source: 'yomidevs / wiktionary-to-yomitan',
      get license() { return LF.t('CC BY-SA 4.0（Wiktionary / Kaikki）'); },
      get desc() { return LF.t('开源日语单语释义词典，适合中高级学习者过渡到日日查词。'); },
      downloadUrls: [
        'https://github.com/yomidevs/wiktionary-to-yomitan/releases/download/v2025-04-08-10-54-36-00-00/kty-ja-ja.zip'
      ],
      homepage: 'https://yomidevs.github.io/wiktionary-to-yomitan/download/',
      matchTitle: /kty-ja-ja|wty-ja-ja/i
    },
    {
      id: 'jmdict-en',
      kind: 'terms',
      get name() { return LF.t('JMdict 日英综合词典（官方 Yomitan 构建）'); },
      get lang() { return LF.t('日 → 英'); },
      get version() { return LF.t('每日自动构建'); },
      get sizeLabel() { return LF.t('约 17 MB'); },
      source: 'yomidevs / jmdict-yomitan',
      get license() { return LF.t('CC BY-SA 4.0（EDRDG JMdict）'); },
      get desc() { return LF.t('覆盖 20 万+ 现代日语词条与词性标注的权威开源日英词典，查词与词形覆盖极广。'); },
      downloadUrls: [
        'https://github.com/yomidevs/jmdict-yomitan/releases/latest/download/JMdict_english.zip'
      ],
      homepage: 'https://github.com/yomidevs/jmdict-yomitan/releases',
      matchTitle: /^jmdict/i
    },
    {
      id: 'jitendex',
      kind: 'terms',
      get name() { return LF.t('Jitendex（增强排版 JMdict + 例句）'); },
      get lang() { return LF.t('日 → 英'); },
      get version() { return LF.t('持续更新'); },
      get sizeLabel() { return LF.t('约 39 MB'); },
      source: 'jitendex.org',
      get license() { return LF.t('CC BY-SA 4.0 / CC BY 2.0（EDRDG + Tatoeba）'); },
      get desc() { return LF.t('Yomitan 社区首推的现代结构化排版词典，自带精美 styles.css、词性标签与 Tatoeba 例句。'); },
      downloadUrls: [
        'https://github.com/stephenmk/stephenmk.github.io/releases/latest/download/jitendex-yomitan.zip'
      ],
      homepage: 'https://jitendex.org/pages/downloads.html',
      matchTitle: /jitendex/i
    },
    {
      id: 'jmnedict',
      kind: 'terms',
      get name() { return LF.t('JMnedict 日语专有名词词典（人名/地名）'); },
      get lang() { return LF.t('日 → 英'); },
      get version() { return LF.t('每日自动构建'); },
      get sizeLabel() { return LF.t('约 20 MB'); },
      source: 'yomidevs / jmdict-yomitan',
      get license() { return LF.t('CC BY-SA 4.0（EDRDG JMnedict）'); },
      get desc() { return LF.t('覆盖大量日本地名、人名、车站与机构名称（如京都、浅草、各姓氏读音）。'); },
      downloadUrls: [
        'https://github.com/yomidevs/jmdict-yomitan/releases/latest/download/JMnedict.zip'
      ],
      homepage: 'https://github.com/yomidevs/jmdict-yomitan/releases',
      matchTitle: /jmnedict/i
    },
    {
      id: 'kanjidic-en',
      kind: 'kanji',
      get name() { return LF.t('KANJIDIC 汉字词典（音读/训读/笔画/释义）'); },
      get lang() { return LF.t('汉字'); },
      get version() { return LF.t('每日自动构建'); },
      get sizeLabel() { return LF.t('约 2.5 MB'); },
      source: 'yomidevs / jmdict-yomitan',
      get license() { return LF.t('CC BY-SA 4.0（EDRDG KANJIDIC2）'); },
      get desc() { return LF.t('标准开源日语汉字数据库，提供音读、训读、常用汉字分级、JLPT 等级与笔画数。'); },
      downloadUrls: [
        'https://github.com/yomidevs/jmdict-yomitan/releases/latest/download/KANJIDIC_english.zip'
      ],
      homepage: 'https://github.com/yomidevs/jmdict-yomitan/releases',
      matchTitle: /kanjidic/i
    },
    {
      id: 'kanjium-pitch',
      kind: 'pitch',
      get name() { return LF.t('Kanjium 日语音调词典（12 万+ 词条）'); },
      get lang() { return LF.t('音调'); },
      version: '1.0.0',
      get sizeLabel() { return LF.t('约 2.6 MB'); },
      source: 'Kanjium / toasted-nutbread',
      get license() { return LF.t('CC BY-SA 4.0（Kanjium）'); },
      get desc() { return LF.t('开源日语标准东京音调数据库，支持平板/头高/中高/尾高音调线与多读音音调标注。'); },
      downloadUrls: [
        'https://github.com/toasted-nutbread/yomichan-pitch-accent-dictionary/releases/download/1.0.0/kanjium_pitch_accents.zip'
      ],
      homepage: 'https://github.com/toasted-nutbread/yomichan-pitch-accent-dictionary',
      matchTitle: /kanjium|pitch/i
    },
    {
      id: 'jpdb-freq',
      kind: 'frequency',
      get name() { return LF.t('JPDB v2.2 沉浸媒体词频库'); },
      get lang() { return LF.t('词频 · 排名'); },
      version: 'v2.2',
      get sizeLabel() { return LF.t('约 6 MB'); },
      source: 'MarvNC / jpdb-freq-list',
      get license() { return LF.t('社区整理，来源未标明许可证'); },
      get desc() { return LF.t('基于动画、日剧、轻小说与影视语料统计的日语常用度排名，非常适合视频沉浸式学习。'); },
      downloadUrls: [
        'https://github.com/Kuuuube/yomitan-dictionaries/releases/download/yomitan-permalink/JPDB_v2.2_Frequency_Kana.zip'
      ],
      homepage: 'https://github.com/MarvNC/yomitan-dictionaries',
      matchTitle: /jpdb/i
    },
    {
      id: 'jiten-freq',
      kind: 'frequency',
      get name() { return LF.t('Jiten 词频'); },
      get lang() { return LF.t('词频 · 排名'); },
      get version() { return LF.t('持续更新'); },
      get sizeLabel() { return LF.t('约 8 MB'); },
      source: 'jiten.moe',
      get license() { return LF.t('来源未标明许可证'); },
      get desc() { return LF.t('根据 jiten.moe 收录的动画、小说、游戏等作品统计。约 61 万条，导入要 1 分钟左右。'); },
      downloadUrls: ['https://api.jiten.moe/api/frequency-list/download?downloadType=yomitan'],
      homepage: 'https://jiten.moe/other',
      matchTitle: /^jiten\b/i
    },
    {
      id: 'bccwj-freq',
      kind: 'frequency',
      get name() { return LF.t('BCCWJ 书面语词频'); },
      get lang() { return LF.t('词频 · 排名'); },
      version: '1',
      get sizeLabel() { return LF.t('约 19 MB'); },
      get source() { return LF.t('国立国语研究所 / Kuuuube'); },
      get license() { return LF.t('版权归国立国语研究所，来源未标明许可证'); },
      get desc() { return LF.t('统计书籍、杂志、报纸、博客和论坛等现代书面日语，适合阅读。约 100 万条，导入要 1～2 分钟。'); },
      downloadUrls: ['https://github.com/Kuuuube/yomitan-dictionaries/releases/download/yomitan-permalink/BCCWJ_SUW_LUW_combined.zip'],
      homepage: 'https://github.com/Kuuuube/yomitan-dictionaries#bccwj-suw-luw-combined',
      matchTitle: /bccwj/i
    }
  ];

  const ALLOWED_DOWNLOAD_HOSTS = new Set([
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'raw.githubusercontent.com',
    'jitendex.org',
    'yomidevs.github.io',
    'cdn.jsdelivr.net',
    'api.jiten.moe'
  ]);

  function esc(s) {
    return LF.escapeHtml ? LF.escapeHtml(s) : String(s == null ? '' : s);
  }
  function fmtBytes(bytes) {
    const n = Number(bytes) || 0;
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GiB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function audioLanguage(code) {
    return code === 'ja' ? LF.t('日语') : code === 'en' ? LF.t('英语') : LF.t('语言未识别');
  }

  function audioDetails(d) {
    if (!d) return '';
    const stages = {
      ready: LF.t('校验通过'), picker: LF.t('选择文件'), permission: LF.t('读取授权'), missing: LF.t('查找文件'), read: LF.t('读取文件'),
      header: LF.t('检查 SQLite 文件头'), schema: LF.t('检查数据表和索引'), query: LF.t('试查录音'),
      save: LF.t('保存关联'), restore: LF.t('恢复关联')
    };
    const permission = { granted: LF.t('已授权'), prompt: LF.t('待授权'), denied: LF.t('已拒绝') };
    const fields = [
      [LF.t('文件'), d.fileName],
      [LF.t('大小'), d.fileSize == null ? '' : LF.t('{0} 字节', Number(d.fileSize).toLocaleString(LF.locale()))],
      [LF.t('读取授权'), permission[d.permission] || LF.t('未检测')],
      [LF.t('SQLite 文件头'), d.header == null ? LF.t('未检测') : d.header ? LF.t('有效') : LF.t('无效')],
      [LF.t('数据表'), d.tables == null ? LF.t('未检测') : d.tables.join(LF.t('、')) || LF.t('无')],
      [LF.t('查询索引'), d.indexes == null ? LF.t('未检测') : d.indexes.join(LF.t('、')) || LF.t('无')],
      [LF.t('录音查询'), d.queryable ? LF.t('通过') : LF.t('未验证')],
      [LF.t('检查阶段'), stages[d.stage]]
    ];
    return '<details class="lf-import-note"><summary>' + LF.t('查看诊断') + '</summary><dl>' +
      fields.filter(([, value]) => value).map(([label, value]) =>
        '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join('') + '</dl></details>';
  }

  /* Ask for the download site only when a dictionary is actually wanted. Call it first in the click. */
  function askForHosts(urls) {
    const origins = new Set();
    for (const url of urls || []) {
      const host = new URL(url).hostname;
      origins.add('https://' + host + '/*');
      if (host === 'github.com') origins.add('https://*.githubusercontent.com/*');
    }
    if (!origins.size || typeof chrome === 'undefined' || !chrome.permissions) return Promise.resolve(true);
    return chrome.permissions.request({ origins: [...origins] }).catch(() => false);
  }

  async function downloadZipWithProgress(urls, fileName, onProgress, signal) {
    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' || !ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname)) {
          throw new Error(LF.t('不受信任的下载地址'));
        }
        onProgress({ phase: 'download', label: LF.t('正在连接下载源…'), indeterminate: true });
        const resp = await fetch(url, { signal: signal, credentials: 'omit' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const total = Number(resp.headers.get('content-length')) || 0;
        if (!resp.body || !resp.body.getReader) {
          const blob = await resp.blob();
          return new File([blob], fileName, { type: 'application/zip' });
        }
        const reader = resp.body.getReader();
        const chunks = [];
        let received = 0;
        const MAX_DL = 180 * 1024 * 1024;
        while (true) {
          const step = await reader.read();
          if (step.done) break;
          chunks.push(step.value);
          received += step.value.byteLength;
          if (received > MAX_DL) {
            try { await reader.cancel(); } catch (e) {}
            throw new Error(LF.t('下载文件超过 180 MB 限制'));
          }
          if (total > 0) {
            onProgress({
              phase: 'download',
              label: LF.t('正在下载 {0} / {1}…', fmtBytes(received), fmtBytes(total)),
              done: received,
              total: total
            });
          } else {
            onProgress({
              phase: 'download',
              label: LF.t('正在下载 {0}…', fmtBytes(received)),
              indeterminate: true
            });
          }
        }
        const blob = new Blob(chunks, { type: 'application/zip' });
        if (blob.size < 100) throw new Error(LF.t('下载内容为空或无效'));
        return new File([blob], fileName, { type: 'application/zip' });
      } catch (e) {
        if (e && e.name === 'AbortError') throw new Error(LF.t('已取消下载'));
        lastErr = e;
      }
    }
    throw lastErr || new Error(LF.t('无法从下载源获取词典'));
  }

  DM.askForHosts = askForHosts;
  /* Download one recommended item and put it to use. The caller asks for the site first. */
  DM.install = async function (item, onProgress, signal) {
    if (item.kind === 'audio') {
      onProgress({ label: LF.t('正在连接下载网站…'), indeterminate: true });
      const count = await LF.voicePack.install(onProgress, signal);
      if (LF.audio) LF.audio.clearCache();
      return [{ title: item.name, count, kind: 'audio' }];
    }
    const file = await downloadZipWithProgress(item.downloadUrls, item.id + '.zip', onProgress, signal);
    onProgress({ label: LF.t('下载完成，正在导入…'), indeterminate: true, importing: true });
    const metas = await LF.dict.importFile(file, (p) => onProgress(Object.assign({ importing: true }, p)));
    if (LF.dict.clearCache) LF.dict.clearCache();
    return metas;
  };
  DM.has = async (item) => item.kind === 'audio'
    ? LF.voicePack.installed()
    : (await LF.dict.list()).some((m) => item.matchTitle.test(m.title || ''));

  /* Mount the full categorized dictionary manager into any container element.
     opts: { compact?: boolean, onChange?: () => void, initialTab?: string } */
  DM.mount = function (container, opts) {
    if (!container) return null;
    const o = opts || {};
    let activeTab = o.initialTab || 'terms';
    let showCatalog = false;
    let catalogFilter = 'all';
    let scanResult = null;
    let localAudioStatus = { linked: false, permission: 'none', fileName: '', fileSize: 0, missing: false };
    let lastAudioDiagnostic = null;
    let isChoosingAudio = false;
    let dictMetas = [];
    let dictStats = { terms: 0, kanji: 0, frequency: 0, pitch: 0, total: 0, byKind: { terms: 0, kanji: 0, frequency: 0, pitch: 0 }, enabledByKind: { terms: 0, kanji: 0, frequency: 0, pitch: 0 }, enabledTotal: 0 };
    let storageEst = { usage: 0, quota: 0 };
    let hasVoicePack = false;
    let isBusy = false;
    let activeAbort = null;
    let lastFailedAction = null;
    let dragSourceId = null;

    container.innerHTML =
      '<div class="lf-dm' + (o.compact ? ' lf-dm--compact' : '') + '">' +
      '<div class="lf-dm__toolbar">' +
      '<div class="lf-row" style="gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="lf-btn lf-btn--primary lf-btn--sm" data-dm-import>' + LF.ui.rawIcon('upload') + '<span>' + LF.t('导入词典 ZIP') + '</span></button>' +
      (LF.fushiCompat && typeof root.showDirectoryPicker === 'function'
        ? '<button type="button" class="lf-btn lf-btn--sm" data-dm-scan>' + LF.ui.rawIcon('folder') + '<span>' + LF.t('扫描本地资源') + '</span></button>'
        : '') +
      '<button type="button" class="lf-btn lf-btn--sm" data-dm-catalog>' + LF.ui.rawIcon('download') + '<span>' + LF.t('下载推荐资源') + '</span></button>' +
      '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-dm-refresh>' + LF.t('刷新') + '</button>' +
      '</div>' +
      '<div class="lf-dm__summary" data-dm-summary>' + LF.t('正在读取词典库…') + '</div>' +
      '</div>' +
      '<div class="lf-import-banner" data-dm-banner hidden>' +
      '<div class="lf-import-banner__top">' +
      '<div class="lf-import-banner__title" data-dm-btitle>' + LF.t('准备导入…') + '</div>' +
      '<div class="lf-row" style="gap:6px"><span class="lf-import-banner__pct" data-dm-bpct></span>' +
      '<button type="button" class="lf-btn lf-btn--sm" data-dm-cancel hidden>' + LF.t('取消') + '</button>' +
      '<button type="button" class="lf-btn lf-btn--sm" data-dm-retry hidden>' + LF.t('重试') + '</button>' +
      '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-dm-dismiss hidden>' + LF.t('关闭') + '</button></div>' +
      '</div>' +
      '<div class="lf-progress" data-dm-prog><i style="width:0%"></i></div>' +
      '<div class="lf-import-note" data-dm-blabel></div>' +
      '</div>' +
      '<div class="lf-dm__scan" data-dm-scan-box hidden></div>' +
      '<div class="lf-dm__catalog" data-dm-catalog-box hidden></div>' +
      '<div class="lf-dm__layout">' +
      '<div class="lf-dm__main">' +
      '<div class="lf-dm__tabs" data-dm-tabs role="tablist"></div>' +
      '<div class="lf-dm__list-head" data-dm-list-head></div>' +
      '<div class="lf-dm__list" data-dm-list></div>' +
      '<div class="lf-dropzone lf-dm__drop" data-dm-drop>' + LF.t('拖入一个或多个 Yomitan / Yomichan 词典 <code>.zip</code> 即可批量导入（支持释义、汉字、词频、音调及 <code>styles.css</code>）') + '</div>' +
      '</div>' +
      '<aside class="lf-dm__aside" data-dm-aside></aside>' +
      '</div>' +
      '<input type="file" data-dm-file accept=".zip,application/zip" multiple hidden>' +
      '<input type="file" data-dm-style-file accept=".zip,application/zip" hidden>' +
      '</div>';

    const banner = container.querySelector('[data-dm-banner]');
    const bTitle = container.querySelector('[data-dm-btitle]');
    const bPct = container.querySelector('[data-dm-bpct]');
    const bProg = container.querySelector('[data-dm-prog]');
    const bBar = bProg.querySelector('i');
    const bLabel = container.querySelector('[data-dm-blabel]');
    const cancelBtn = container.querySelector('[data-dm-cancel]');
    const retryBtn = container.querySelector('[data-dm-retry]');
    const dismissBtn = container.querySelector('[data-dm-dismiss]');
    const fileInput = container.querySelector('[data-dm-file]');
    const styleFileInput = container.querySelector('[data-dm-style-file]');
    const scanBox = container.querySelector('[data-dm-scan-box]');
    const catalogBox = container.querySelector('[data-dm-catalog-box]');
    const tabsEl = container.querySelector('[data-dm-tabs]');
    const listHeadEl = container.querySelector('[data-dm-list-head]');
    const listEl = container.querySelector('[data-dm-list]');
    const asideEl = container.querySelector('[data-dm-aside]');
    const summaryEl = container.querySelector('[data-dm-summary]');
    const dropEl = container.querySelector('[data-dm-drop]');
    let pendingStyleDictId = '';

    function setBannerRunning(title, label, pct, canCancel) {
      banner.hidden = false;
      banner.dataset.state = 'running';
      bTitle.textContent = title;
      bLabel.textContent = label || '';
      cancelBtn.hidden = !canCancel;
      retryBtn.hidden = true;
      dismissBtn.hidden = true;
      if (typeof pct === 'number' && isFinite(pct)) {
        bProg.classList.remove('is-indeterminate');
        bBar.style.width = Math.max(1, Math.min(99, pct)) + '%';
        bPct.textContent = Math.round(pct) + '%';
      } else {
        bProg.classList.add('is-indeterminate');
        bBar.style.width = '';
        bPct.textContent = LF.t('处理中');
      }
    }
    function setBannerDone(title, label) {
      banner.hidden = false;
      banner.dataset.state = 'done';
      bTitle.textContent = title;
      bLabel.textContent = label || '';
      bProg.classList.remove('is-indeterminate');
      bBar.style.width = '100%';
      bPct.textContent = '100%';
      cancelBtn.hidden = true;
      retryBtn.hidden = true;
      dismissBtn.hidden = false;
    }
    function setBannerError(title, reason) {
      banner.hidden = false;
      banner.dataset.state = 'error';
      bTitle.textContent = title;
      bLabel.textContent = LF.t('原因：{0}', reason || LF.t('未知错误'));
      bProg.classList.remove('is-indeterminate');
      bBar.style.width = '0%';
      bPct.textContent = LF.t('失败');
      cancelBtn.hidden = true;
      retryBtn.hidden = !lastFailedAction;
      dismissBtn.hidden = false;
    }

    function captureScroll() {
      const main = document.querySelector('.lf-main');
      const scanList = scanBox ? scanBox.querySelector('.lf-dm__scan-list') : null;
      return {
        winX: window.scrollX || 0,
        winY: window.scrollY || 0,
        mainTop: main ? main.scrollTop : 0,
        scanTop: scanList ? scanList.scrollTop : 0
      };
    }
    function restoreScroll(snap) {
      if (!snap) return;
      const apply = () => {
        const main = document.querySelector('.lf-main');
        const scanList = scanBox ? scanBox.querySelector('.lf-dm__scan-list') : null;
        if (main) main.scrollTop = snap.mainTop;
        if (scanList) scanList.scrollTop = snap.scanTop;
        if (window.scrollY !== snap.winY || window.scrollX !== snap.winX) {
          window.scrollTo(snap.winX, snap.winY);
        }
      };
      apply();
      requestAnimationFrame(apply);
    }

    async function loadData(keepScroll) {
      if (!LF.dict) return;
      const snap = keepScroll ? captureScroll() : null;
      try {
        const tasks = [
          LF.dict.list(),
          LF.dict.stats(),
          LF.dict.storageEstimate ? LF.dict.storageEstimate() : Promise.resolve({ usage: 0, quota: 0 }),
          LF.fushiCompat && LF.fushiCompat.localAudio
            ? LF.fushiCompat.localAudio.checkStatus().catch(() => ({ linked: false }))
            : Promise.resolve({ linked: false }),
          LF.voicePack.installed()
        ];
        [dictMetas, dictStats, storageEst, localAudioStatus, hasVoicePack] = await Promise.all(tasks);
      } catch (e) {}
      renderAll();
      if (snap) restoreScroll(snap);
    }

    function audioEnabledCount() {
      const cfg = LF.audio ? LF.audio.config() : { sources: [] };
      return cfg.sources.filter((s) => s.enabled !== false).length;
    }

    function renderTabs() {
      const bk = dictStats.byKind || { terms: 0, kanji: 0, frequency: 0, pitch: 0 };
      const auCount = LF.audio ? LF.audio.config().sources.length : 0;
      const defs = [
        ['terms', LF.t('释义词典'), bk.terms || 0],
        ['kanji', LF.t('汉字词典'), bk.kanji || 0],
        ['frequency', LF.t('词频词典'), bk.frequency || 0],
        ['pitch', LF.t('音调词典'), bk.pitch || 0],
        ['audio', LF.t('发音资源'), auCount]
      ];
      tabsEl.innerHTML = defs
        .map((t) =>
          '<button type="button" class="lf-dm__tab' + (activeTab === t[0] ? ' is-on' : '') + '" data-tab="' + t[0] + '" role="tab" aria-selected="' + (activeTab === t[0] ? 'true' : 'false') + '">' +
          '<span>' + t[1] + '</span><b>' + t[2] + '</b></button>'
        )
        .join('');
      tabsEl.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeTab = btn.dataset.tab;
          renderTabs();
          renderList();
        });
      });
    }

    function renderAside() {
      const bk = dictStats.byKind || { terms: 0, kanji: 0, frequency: 0, pitch: 0 };
      const ek = dictStats.enabledByKind || { terms: 0, kanji: 0, frequency: 0, pitch: 0 };
      const auCfg = LF.audio ? LF.audio.config() : { sources: [] };
      const auEnabled = auCfg.sources.filter((s) => s.enabled !== false).length;
      const usageText = storageEst.usage ? fmtBytes(storageEst.usage) + (storageEst.quota ? ' / ' + fmtBytes(storageEst.quota) : '') : LF.t('本地 IndexedDB');
      summaryEl.textContent = dictMetas.length
        ? LF.t('共 {0} 本 · 已启用 {1} 本 · {2} 词条', dictMetas.length, dictStats.enabledTotal || 0, (dictStats.terms || 0).toLocaleString(LF.locale()))
        : LF.t('尚未导入外部词典（内置 663 词入门库可用）');
      asideEl.innerHTML =
        '<div class="lf-dm__overview">' +
        '<div class="lf-dm__ov-title">' + LF.t('词典库概览') + '</div>' +
        '<div class="lf-dm__ov-sub">' + LF.t('共 {0} 本词典 · 已启用 {1} 本', dictMetas.length, dictStats.enabledTotal || 0) + '</div>' +
        '<div class="lf-dm__ov-grid">' +
        '<div class="lf-dm__ov-cell" data-jump-tab="terms"><b>' + (bk.terms || 0) + '</b><span>' + LF.t('释义（启用 {0}）', ek.terms || 0) + '</span></div>' +
        '<div class="lf-dm__ov-cell" data-jump-tab="kanji"><b>' + (bk.kanji || 0) + '</b><span>' + LF.t('汉字（启用 {0}）', ek.kanji || 0) + '</span></div>' +
        '<div class="lf-dm__ov-cell" data-jump-tab="frequency"><b>' + (bk.frequency || 0) + '</b><span>' + LF.t('词频（启用 {0}）', ek.frequency || 0) + '</span></div>' +
        '<div class="lf-dm__ov-cell" data-jump-tab="pitch"><b>' + (bk.pitch || 0) + '</b><span>' + LF.t('音调（启用 {0}）', ek.pitch || 0) + '</span></div>' +
        '</div>' +
        '<div class="lf-dm__ov-meta">' +
        '<div>' + LF.t('真人发音源：<b>{0} / {1}</b> 已启用', auEnabled, auCfg.sources.length) + '</div>' +
        '<div>' + LF.t('词条总量：<b>{0}</b>', (dictStats.terms || 0).toLocaleString(LF.locale())) + '</div>' +
        '<div>' + LF.t('词频 / 音调：<b>{0}</b> / <b>{1}</b>', (dictStats.frequency || 0).toLocaleString(LF.locale()), (dictStats.pitch || 0).toLocaleString(LF.locale())) + '</div>' +
        '<div>' + LF.t('扩展本地占用：<b>{0}</b>', esc(usageText)) + '</div>' +
        '</div></div>';
      asideEl.querySelectorAll('[data-jump-tab]').forEach((cell) => {
        cell.addEventListener('click', () => {
          activeTab = cell.dataset.jumpTab;
          renderTabs();
          renderList();
        });
      });
    }

    let audioTestWord = '京都|きょうと';
    const AUDIO_TEST_SAMPLES = [
      ['京都|きょうと', '京都（きょうと）'],
      ['今日|きょう', '今日（きょう）'],
      ['動画|どうが', '動画（どうが）'],
      ['橋|はし', '橋（はし・尾高）'],
      ['箸|はし', '箸（はし・頭高）'],
      ['食べる|たべる', '食べる（たべる）']
    ];

    async function refreshLinkedScanAudio() {
      if (!scanResult) return;
      const audio = LF.fushiCompat.localAudio;
      const dbs = scanResult.audioDbs;
      const linked = await audio.linkedHandle().catch(() => null);
      for (const db of dbs) {
        db.linked = !!(db.handle && linked && await db.handle.isSameEntry(linked).catch(() => false));
      }
    }

    async function applyAudioLink(result, previousLinked) {
      const audio = LF.fushiCompat.localAudio;
      lastAudioDiagnostic = null;
      localAudioStatus = await audio.checkStatus();
      if (!previousLinked && result.diagnostic.language === 'ja' && LF.audio) {
        const sources = LF.audio.config().sources.map((src) =>
          src.id === 'local-sqlite' ? Object.assign({}, src, { enabled: true }) : src);
        await LF.setSetting('audio.sources', sources);
      }
      if (LF.audio) LF.audio.clearCache();
      await refreshLinkedScanAudio();
      if (scanResult?.audioDbs[scanResult.selectedAudio]?.linked) scanResult.selectedAudio = null;
      renderAside();
      if (activeTab === 'audio') renderAudioTab();
    }

    function renderAudioTab() {
      const cfg = LF.audio ? LF.audio.config() : { sources: [], autoPlayOnLookup: false, allowTtsFallback: false };
      listHeadEl.innerHTML =
        '<div><b>' + LF.t('真人发音来源') + '</b><span>' + LF.t('共 {0} 个来源 · 已启用 {1} 个 · 按顺序优先播放真人录音', cfg.sources.length, audioEnabledCount()) + '</span></div>' +
        '<div class="lf-row" style="gap:6px;align-items:center"><span class="lf-dm__hint">' + LF.t('试听词：') + '</span>' +
        '<select class="lf-select" data-audio-sample style="height:28px;font-size:12px;padding:0 8px">' +
        AUDIO_TEST_SAMPLES.map((x) => '<option value="' + esc(x[0]) + '"' + (audioTestWord === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') +
        '</select></div>';
      listHeadEl.querySelector('[data-audio-sample]')?.addEventListener('change', (e) => {
        audioTestWord = e.target.value;
      });
      const subMap = new Map(((LF.fushiCompat && LF.fushiCompat.SUB_SOURCES) || []).map((x) => [x.id, x]));
      const rowsHtml = cfg.sources
        .map((src, idx) => {
          const isSqlite = src.kind === 'local-sqlite';
          const hasUrl = src.kind === 'local' || src.kind === 'custom';
          let sqliteExtra = '';
          if (isSqlite) {
            const st = localAudioStatus || {};
            const sizeTxt = fmtBytes(st.fileSize);
            const statusText = st.error ? esc(st.error) : st.linked ? LF.t('已关联') : LF.t('尚未关联');
            const linkedFile = [st.fileName, sizeTxt, st.language && audioLanguage(st.language)].filter(Boolean).join(' · ');
            const order = Array.isArray(src.subSources) && src.subSources.length
              ? src.subSources
              : (LF.audio && LF.audio.DEFAULT_SQLITE_SUB_SOURCES) || [];
            const disSet = new Set(Array.isArray(src.disabledSubSources) ? src.disabledSubSources : []);
            const chipsHtml = order.map((sid, si) => {
              const sm = subMap.get(sid);
              const off = disSet.has(sid);
              return (
                '<span class="lf-dm__subchip' + (off ? ' is-off' : '') + '">' +
                '<button type="button" data-sub-toggle="' + esc(sid) + '" title="' + (off ? LF.t('点击启用') : LF.t('点击停用')) + '">' + esc((sm && sm.name) || sid) + '</button>' +
                (si > 0 ? '<button type="button" data-sub-left="' + si + '" title="' + LF.t('提高优先级') + '">‹</button>' : '') +
                (si < order.length - 1 ? '<button type="button" data-sub-right="' + si + '" title="' + LF.t('降低优先级') + '">›</button>' : '') +
                '</span>'
              );
            }).join('');
            sqliteExtra =
              '<div class="lf-dm__sqlite-box">' +
              '<div class="lf-dm__sqlite-bar"><span>' + statusText + (linkedFile ? ' · ' + esc(linkedFile) : '') + '</span><div class="lf-row" style="gap:5px">' +
              '<button type="button" class="lf-btn lf-btn--sm" data-sqlite-pick>' + (st.linked ? LF.t('更换音频库') : LF.t('选择音频库')) + '</button>' +
              (st.linked && st.needsPermission ? '<button type="button" class="lf-btn lf-btn--sm lf-btn--primary" data-sqlite-auth>' + LF.t('重新授权') + '</button>' : '') +
              (st.linked ? '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-sqlite-unlink>' + LF.t('解除关联') + '</button>' : '') +
              '</div></div>' +
              audioDetails(lastAudioDiagnostic || st.diagnostic) +
              (st.linked ? '<div class="lf-dm__subsources" title="' + LF.t('点名称可以开关，点 ‹ › 调整先后') + '">' + chipsHtml + '</div>' : '') +
              '</div>';
          }
          return (
            '<div class="lf-dm__row" data-audio-id="' + esc(src.id) + '">' +
            '<span class="lf-dm__idx">' + (idx + 1) + '</span>' +
            '<div class="lf-dm__row-main">' +
            '<div class="lf-dm__row-title">' + esc(src.name) +
            '<span class="lf-dict-kind lf-dict-kind--' + (isSqlite || src.kind === 'local' ? 'pitch' : src.kind === 'custom' ? 'frequency' : 'terms') + '">' +
            (src.kind === 'pack' ? LF.t('离线') : isSqlite ? LF.t('本机') : src.kind === 'local' ? LF.t('本机') : src.kind === 'custom' ? LF.t('自定义') : LF.t('在线真人')) + '</span>' +
            (src.enabled === false ? '<span class="lf-dict-source">' + LF.t('已停用') + '</span>' : '') +
            '</div>' +
            '<div class="lf-dm__row-meta">' + esc(src.license || '') + '</div>' +
            sqliteExtra +
            (src.kind === 'pack'
              ? '<div class="lf-row" style="margin-top:6px;gap:8px"><span class="lf-dm__hint">' + (hasVoicePack ? LF.t('已下载，约 160 MB') : LF.t('还没有下载')) + '</span>' +
                (hasVoicePack
                  ? '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-pack-remove>' + LF.t('删除') + '</button>'
                  : '<button type="button" class="lf-btn lf-btn--sm" data-pack-get>' + LF.t('下载（约 160 MB）') + '</button>') + '</div>'
              : '') +
            (hasUrl
              ? '<div class="lf-row" style="margin-top:6px"><input class="lf-input" data-audio-url="' + esc(src.id) + '" style="flex:1;height:30px;font-size:11.5px" placeholder="' + LF.t('支持 {term} 与 {reading} 占位符，如 http://127.0.0.1:5050/?term={term}&reading={reading}') + '" value="' + esc(src.url || '') + '"></div>'
              : '') +
            '</div>' +
            '<div class="lf-dm__row-ops">' +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-audio-test="' + esc(src.id) + '" title="' + LF.t('试听「京都」') + '">' + LF.t('试听') + '</button>' +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-audio-up="' + idx + '"' + (idx === 0 ? ' disabled' : '') + ' title="' + LF.t('上移') + '">↑</button>' +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-audio-down="' + idx + '"' + (idx === cfg.sources.length - 1 ? ' disabled' : '') + ' title="' + LF.t('下移') + '">↓</button>' +
            '<label class="lf-switch"><input type="checkbox" data-audio-en="' + esc(src.id) + '"' + (src.enabled !== false ? ' checked' : '') + '><span class="lf-switch__track"></span></label>' +
            '</div></div>'
          );
        })
        .join('');

      const optsHtml =
        '<div class="lf-dm__audio-opts">' +
        '<div class="lf-field"><div class="lf-field__body"><div class="lf-field__label">' + LF.t('查词时自动播放真人发音') + '</div><div class="lf-field__hint">' + LF.t('点开查词弹窗后自动播放首选真人录音（无真人录音时保持安静）。') + '</div></div>' +
        '<div class="lf-field__control"><label class="lf-switch"><input type="checkbox" id="dm-audio-auto"' + (cfg.autoPlayOnLookup ? ' checked' : '') + '><span class="lf-switch__track"></span></label></div></div>' +
        '<div class="lf-field"><div class="lf-field__body"><div class="lf-field__label">' + LF.t('允许浏览器合成语音作为备用（非真人）') + '</div><div class="lf-field__hint">' + LF.t('默认关闭。仅当你主动开启时，才会在所有真人来源均无录音时回退至系统合成语音，并明确标注为「合成语音」。') + '</div></div>' +
        '<div class="lf-field__control"><label class="lf-switch"><input type="checkbox" id="dm-audio-tts"' + (cfg.allowTtsFallback ? ' checked' : '') + '><span class="lf-switch__track"></span></label></div></div>' +
        '</div>';

      listEl.innerHTML = rowsHtml + optsHtml;
      dropEl.hidden = true;

      const saveSources = async (nextSources) => {
        const snap = captureScroll();
        await LF.setSetting('audio.sources', nextSources);
        if (LF.audio) LF.audio.clearCache();
        renderAside();
        renderAudioTab();
        restoreScroll(snap);
      };
      listEl.querySelectorAll('[data-audio-en]').forEach((cb) => {
        cb.addEventListener('change', async () => {
          if (cb.checked && cb.dataset.audioEn === 'jisho' &&
              !(await chrome.permissions.request({ origins: ['https://jisho.org/*', 'https://d1vjc5dkcd3yh2.cloudfront.net/*'] }).catch(() => false))) {
            cb.checked = false;
            LF.toast(LF.t('没有获得允许，未开启'), 'warn');
            return;
          }
          const next = cfg.sources.map((s) => (s.id === cb.dataset.audioEn ? Object.assign({}, s, { enabled: cb.checked }) : s));
          saveSources(next);
        });
      });
      listEl.querySelectorAll('[data-audio-url]').forEach((inp) => {
        inp.addEventListener('change', async () => {
          const origin = LF.sites ? LF.sites.patternFor(inp.value.trim().replace(/\{[^}]*\}/g, 'x')) : '';
          if (origin && !(await LF.sites.allowed([origin])) && !(await chrome.permissions.request({ origins: [origin] }).catch(() => false))) {
            LF.toast(LF.t('没有获得允许，这个来源可能无法播放'), 'warn');
          }
          const next = cfg.sources.map((s) => (s.id === inp.dataset.audioUrl ? Object.assign({}, s, { url: inp.value.trim() }) : s));
          saveSources(next);
          LF.toast(LF.t('已保存音频来源地址'));
        });
      });
      listEl.querySelectorAll('[data-audio-up]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.audioUp);
          if (i <= 0) return;
          const next = cfg.sources.slice();
          const tmp = next[i - 1]; next[i - 1] = next[i]; next[i] = tmp;
          saveSources(next);
        });
      });
      listEl.querySelectorAll('[data-audio-down]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.audioDown);
          if (i >= cfg.sources.length - 1) return;
          const next = cfg.sources.slice();
          const tmp = next[i + 1]; next[i + 1] = next[i]; next[i] = tmp;
          saveSources(next);
        });
      });
      listEl.querySelectorAll('[data-audio-test]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const src = cfg.sources.find((s) => s.id === btn.dataset.audioTest);
          if (!src) return;
          const pair = String(audioTestWord || '京都|きょうと').split('|');
          const testTerm = pair[0] || '京都';
          const testReading = pair[1] || 'きょうと';
          btn.disabled = true;
          btn.textContent = LF.t('加载…');
          try {
            const cands = await LF.bg('lf-audio-resolve', {
              term: testTerm,
              reading: testReading,
              sources: [Object.assign({}, src, { enabled: true })]
            });
            const list = (cands && cands.candidates) || [];
            if (!list.length) {
              const diagMsg = LF.audio && LF.audio.describeFailure
                ? LF.audio.describeFailure(cands && cands.diagnostics)
                : '';
              LF.toast(diagMsg || (LF.t('{0} 未返回「{1}」的真人录音', src.name, testTerm)), 'warn');
            } else {
              const r = await LF.audio.play({ candidates: list, index: 0, allowTts: false });
              if (r.ok) LF.toast(LF.t('正在播放：{0}（{1} · {2}）', r.sourceName, testTerm, testReading));
              else LF.toast(r.reason || LF.t('播放失败'), 'warn');
            }
          } catch (e) {
            LF.toast(LF.t('试听失败：{0}', e && e.message ? e.message : e), 'warn');
          } finally {
            btn.disabled = false;
            btn.textContent = LF.t('试听');
          }
        });
      });
      listEl.querySelector('[data-pack-get]')?.addEventListener('click', () => downloadAndImport(DM.RECOMMENDED.find((x) => x.kind === 'audio')));
      listEl.querySelector('[data-pack-remove]')?.addEventListener('click', async () => {
        if (!(await LF.ui.confirm(LF.t('删除已下载的发音？'), LF.t('约 160 MB，以后可以重新下载。已经做好的卡片不受影响。'), LF.t('删除')))) return;
        await LF.voicePack.remove();
        LF.audio.clearCache();
        await loadData(true);
      });
      listEl.querySelector('#dm-audio-auto')?.addEventListener('change', (e) => LF.setSetting('audio.autoPlayOnLookup', e.target.checked));
      listEl.querySelector('#dm-audio-tts')?.addEventListener('change', (e) => LF.setSetting('audio.allowTtsFallback', e.target.checked));

      // Local SQLite audio DB controls
      const sqliteSrc = cfg.sources.find((s) => s.id === 'local-sqlite');
      const updateSqliteSrc = (patch) => {
        const next = cfg.sources.map((s) => (s.id === 'local-sqlite' ? Object.assign({}, s, patch) : s));
        return saveSources(next);
      };
      listEl.querySelector('[data-sqlite-pick]')?.addEventListener('click', async () => {
        if (!LF.fushiCompat?.localAudio || isBusy || isChoosingAudio) return;
        isChoosingAudio = true;
        const previousLinked = localAudioStatus.linked;
        try {
          const r = await LF.fushiCompat.localAudio.linkFile((d) =>
            LF.ui.confirm(
              previousLinked ? LF.t('更换本地真人发音库？') : LF.t('关联本地真人发音库？'),
              [d.fileName, fmtBytes(d.fileSize), audioLanguage(d.language)].join(' · '),
              previousLinked ? LF.t('更换') : LF.t('关联')
            ));
          if (!r) return;
          await applyAudioLink(r, previousLinked);
          renderScanBox();
          LF.toast(LF.t('已关联本地真人发音库：{0}', r.fileName));
        } catch (e) {
          if (e && e.name === 'AbortError') return;
          lastAudioDiagnostic = e.diagnostic || null;
          renderAudioTab();
          if (lastAudioDiagnostic) listEl.querySelector('.lf-dm__sqlite-box details')?.setAttribute('open', '');
          LF.toast(LF.t('关联失败：{0}', e && e.message ? e.message : e), 'warn');
        } finally {
          isChoosingAudio = false;
        }
      });
      listEl.querySelector('[data-sqlite-auth]')?.addEventListener('click', async () => {
        if (!LF.fushiCompat?.localAudio || isBusy || isChoosingAudio) return;
        isChoosingAudio = true;
        try {
          const r = await LF.fushiCompat.localAudio.requestPermission();
          localAudioStatus = await LF.fushiCompat.localAudio.checkStatus();
          lastAudioDiagnostic = null;
          if (LF.audio) LF.audio.clearCache();
          renderAudioTab();
          LF.toast(localAudioStatus.error || (r.ok ? LF.t('已恢复读取授权') : LF.t('未获得读取授权')),
            r.ok && !localAudioStatus.error ? 'info' : 'warn');
        } catch (e) {
          LF.toast(LF.t('授权失败：{0}', e && e.message ? e.message : e), 'warn');
        } finally {
          isChoosingAudio = false;
        }
      });
      listEl.querySelector('[data-sqlite-unlink]')?.addEventListener('click', async () => {
        if (!LF.fushiCompat?.localAudio || isBusy || isChoosingAudio) return;
        try {
          await LF.fushiCompat.localAudio.unlink();
          localAudioStatus = { linked: false, permission: 'none', fileName: '', fileSize: 0, missing: false };
          lastAudioDiagnostic = null;
          await updateSqliteSrc({ enabled: false });
          await refreshLinkedScanAudio();
          renderScanBox();
          LF.toast(LF.t('已解除关联'));
        } catch (e) {
          LF.toast(e.message, 'warn');
        }
      });
      listEl.querySelectorAll('[data-sub-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!sqliteSrc) return;
          const sid = btn.dataset.subToggle;
          const dis = new Set(Array.isArray(sqliteSrc.disabledSubSources) ? sqliteSrc.disabledSubSources : []);
          if (dis.has(sid)) dis.delete(sid);
          else dis.add(sid);
          updateSqliteSrc({ disabledSubSources: Array.from(dis) });
        });
      });
      listEl.querySelectorAll('[data-sub-left]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!sqliteSrc) return;
          const i = Number(btn.dataset.subLeft);
          const arr = (sqliteSrc.subSources || LF.audio.DEFAULT_SQLITE_SUB_SOURCES || []).slice();
          if (i <= 0 || i >= arr.length) return;
          const tmp = arr[i - 1]; arr[i - 1] = arr[i]; arr[i] = tmp;
          updateSqliteSrc({ subSources: arr });
        });
      });
      listEl.querySelectorAll('[data-sub-right]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!sqliteSrc) return;
          const i = Number(btn.dataset.subRight);
          const arr = (sqliteSrc.subSources || LF.audio.DEFAULT_SQLITE_SUB_SOURCES || []).slice();
          if (i < 0 || i >= arr.length - 1) return;
          const tmp = arr[i + 1]; arr[i + 1] = arr[i]; arr[i] = tmp;
          updateSqliteSrc({ subSources: arr });
        });
      });
    }

    function renderList() {
      if (activeTab === 'audio') {
        renderAudioTab();
        return;
      }
      dropEl.hidden = false;
      const items = dictMetas.filter((m) => m.kind === activeTab);
      const enabledCount = items.filter((m) => m.enabled !== false).length;
      const tabNames = { terms: LF.t('释义词典'), kanji: LF.t('汉字词典'), frequency: LF.t('词频词典'), pitch: LF.t('音调词典') };
      listHeadEl.innerHTML =
        '<div><b>' + (tabNames[activeTab] || LF.t('词典')) + '</b><span>' + LF.t('共 {0} 本 · 已启用 {1} 本', items.length, enabledCount) + '</span></div>' +
        (items.length > 1 ? '<span class="lf-dm__hint">' + LF.t('拖动行或点击 ↑/↓ 调整查词优先级') + '</span>' : '');

      if (!items.length) {
        const emptyHints = {
          terms: LF.t('点击上方「导入词典 ZIP」导入明镜、小学馆、大辞林等 Yomitan 词典，或点「下载推荐资源」获取开源词典。'),
          kanji: LF.t('导入 KANJIDIC 等汉字词典 ZIP 后，查词时可查看单个汉字的音读、训读与含义。'),
          frequency: LF.t('导入 JPDB、BCCWJ 等词频库 ZIP 后，将在查词时显示对应词频排名。'),
          pitch: LF.t('导入 Kanjium、NHK 等音调词典 ZIP 后，将展示多读音标准日语音调线。')
        };
        listEl.innerHTML = '<div class="lf-empty" style="padding:26px 18px"><b>' + LF.t('暂无{0}', tabNames[activeTab] || LF.t('词典')) + '</b><p style="margin:6px 0 0;color:var(--lf-muted);font-size:12px">' + emptyHints[activeTab] + '</p></div>';
        return;
      }

      listEl.innerHTML = items
        .map((m, idx) => {
          const kindLabel = m.kind === 'terms'
            ? (m.styles ? LF.t('词条 · 含原始 CSS') : LF.t('词条')) + (m.onDemandMedia ? ' ' + LF.t('· 按需图片') : '')
            : m.kind === 'kanji'
              ? LF.t('汉字')
              : m.kind === 'frequency'
                ? (m.frequencyMode === 'occurrence-based' ? LF.t('词频 · 次数型') : LF.t('词频 · 排名型'))
                : LF.t('音调');
          const metaParts = [
            LF.t('{0} 条', (m.count || 0).toLocaleString(LF.locale())),
            m.revision ? LF.t('版本 {0}', esc(m.revision)) : '',
            m.fileSize ? fmtBytes(m.fileSize) : '',
            m.author ? esc(m.author) : '',
            m.enabled === false ? LF.t('已停用') : ''
          ].filter(Boolean);
          const needStylePatch = m.kind === 'terms' && !m.styles;
          return (
            '<div class="lf-dm__row" draggable="true" data-dict-id="' + esc(m.id) + '">' +
            '<span class="lf-dm__drag" title="' + LF.t('拖动调整优先级') + '">⋮⋮</span>' +
            '<span class="lf-dm__idx">' + (idx + 1) + '</span>' +
            '<div class="lf-dm__row-main">' +
            '<div class="lf-dm__row-title">' + esc(m.title || LF.t('未命名词典')) +
            '<span class="lf-dict-kind lf-dict-kind--' + esc(m.kind === 'kanji' ? 'terms' : m.kind) + '">' + kindLabel + '</span>' +
            '</div>' +
            '<div class="lf-dm__row-meta">' + metaParts.join(' · ') + '</div>' +
            '</div>' +
            '<div class="lf-dm__row-ops">' +
            (needStylePatch
              ? '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-dm-patch="' + esc(m.id) + '" title="' + LF.t('从对应词典 ZIP 补充 styles.css，无需重新导入词条') + '">' + LF.t('补全 CSS') + '</button>'
              : '') +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-dm-up="' + esc(m.id) + '"' + (idx === 0 ? ' disabled' : '') + ' title="' + LF.t('上移') + '">↑</button>' +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-dm-down="' + esc(m.id) + '"' + (idx === items.length - 1 ? ' disabled' : '') + ' title="' + LF.t('下移') + '">↓</button>' +
            '<label class="lf-switch"><input type="checkbox" data-dm-en="' + esc(m.id) + '"' + (m.enabled !== false ? ' checked' : '') + '><span class="lf-switch__track"></span></label>' +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--danger" data-dm-del="' + esc(m.id) + '" title="' + LF.t('删除') + '">' + LF.ui.rawIcon('trash') + '</button>' +
            '</div></div>'
          );
        })
        .join('');

      const reorderKind = async (kindOrderedIds) => {
        const otherIds = dictMetas.filter((m) => m.kind !== activeTab).map((m) => m.id);
        await LF.dict.reorder(kindOrderedIds.concat(otherIds));
        await loadData(true);
        if (o.onChange) o.onChange();
      };

      listEl.querySelectorAll('.lf-dm__row[data-dict-id]').forEach((row) => {
        row.addEventListener('dragstart', (e) => {
          dragSourceId = row.dataset.dictId;
          row.classList.add('is-dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', dragSourceId);
          }
        });
        row.addEventListener('dragend', () => {
          dragSourceId = null;
          listEl.querySelectorAll('.lf-dm__row').forEach((r) => r.classList.remove('is-dragging', 'is-drop-target'));
        });
        row.addEventListener('dragover', (e) => {
          if (!dragSourceId || dragSourceId === row.dataset.dictId) return;
          e.preventDefault();
          row.classList.add('is-drop-target');
        });
        row.addEventListener('dragleave', () => row.classList.remove('is-drop-target'));
        row.addEventListener('drop', async (e) => {
          if (!dragSourceId || dragSourceId === row.dataset.dictId) return;
          e.preventDefault();
          e.stopPropagation();
          const ids = items.map((m) => m.id);
          const from = ids.indexOf(dragSourceId);
          const to = ids.indexOf(row.dataset.dictId);
          if (from < 0 || to < 0) return;
          ids.splice(to, 0, ids.splice(from, 1)[0]);
          await reorderKind(ids);
          LF.toast(LF.t('已更新词典优先级'));
        });
      });

      listEl.querySelectorAll('[data-dm-en]').forEach((cb) => {
        cb.addEventListener('change', async () => {
          const snap = captureScroll();
          await LF.dict.setEnabled(cb.dataset.dmEn, cb.checked);
          const hit = dictMetas.find((m) => m.id === cb.dataset.dmEn);
          if (hit) hit.enabled = cb.checked;
          if (LF.dict.stats) {
            try { dictStats = await LF.dict.stats(); } catch (e) {}
          }
          /* Update head count & aside in-place — never wipe list DOM or reset scroll */
          const row = cb.closest('.lf-dm__row');
          if (row && hit) {
            const metaEl = row.querySelector('.lf-dm__row-meta');
            if (metaEl) {
              const parts = [
                LF.t('{0} 条', (hit.count || 0).toLocaleString(LF.locale())),
                hit.revision ? LF.t('版本 {0}', hit.revision) : '',
                hit.fileSize ? fmtBytes(hit.fileSize) : '',
                hit.author || '',
                hit.enabled === false ? LF.t('已停用') : ''
              ].filter(Boolean);
              metaEl.textContent = parts.join(' · ');
            }
          }
          const itemsNow = dictMetas.filter((m) => m.kind === activeTab);
          const enabledNow = itemsNow.filter((m) => m.enabled !== false).length;
          const headSpan = listHeadEl.querySelector('span');
          if (headSpan) headSpan.textContent = LF.t('共 {0} 本 · 已启用 {1} 本', itemsNow.length, enabledNow);
          renderAside();
          restoreScroll(snap);
          LF.toast(cb.checked ? LF.t('词典已启用') : LF.t('词典已停用'));
          if (o.onChange) o.onChange();
        });
      });
      listEl.querySelectorAll('[data-dm-up]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ids = items.map((m) => m.id);
          const i = ids.indexOf(btn.dataset.dmUp);
          if (i <= 0) return;
          const tmp = ids[i - 1]; ids[i - 1] = ids[i]; ids[i] = tmp;
          await reorderKind(ids);
        });
      });
      listEl.querySelectorAll('[data-dm-down]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ids = items.map((m) => m.id);
          const i = ids.indexOf(btn.dataset.dmDown);
          if (i < 0 || i >= ids.length - 1) return;
          const tmp = ids[i + 1]; ids[i + 1] = ids[i]; ids[i] = tmp;
          await reorderKind(ids);
        });
      });
      listEl.querySelectorAll('[data-dm-patch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pendingStyleDictId = btn.dataset.dmPatch;
          styleFileInput.click();
        });
      });
      listEl.querySelectorAll('[data-dm-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const m = dictMetas.find((x) => x.id === btn.dataset.dmDel);
          if (!m) return;
          if (!(await LF.ui.confirm(LF.t('删除「{0}」？', m.title), LF.t('只删除浏览器 IndexedDB 中的词典副本，不影响你本地的原始 ZIP 文件。'), LF.t('删除')))) return;
          await LF.dict.remove(m.id);
          LF.toast(LF.t('已删除词典：{0}', m.title));
          await loadData(true);
          if (o.onChange) o.onChange();
        });
      });
    }

    function renderCatalog() {
      catalogBox.hidden = !showCatalog;
      if (!showCatalog) return;
      const filters = [
        ['all', LF.t('全部推荐')],
        ['terms', LF.t('释义词典')],
        ['kanji', LF.t('汉字词典')],
        ['frequency', LF.t('词频库')],
        ['pitch', LF.t('音调库')],
        ['audio', LF.t('真人发音')]
      ];
      const list = catalogFilter === 'all'
        ? DM.RECOMMENDED
        : DM.RECOMMENDED.filter((r) => r.kind === catalogFilter);
      catalogBox.innerHTML =
        '<div class="lf-dm__cat-head">' +
        '<div><b>' + LF.t('推荐下载') + '</b><span>' + LF.t('点下载后，直接从各自的发布网站取得，保存在这台电脑上，不随扩展附带。每项都写了授权情况。其他词典可以自己导入 Yomitan ZIP。') + '</span></div>' +
        '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-cat-close>' + LF.t('收起') + '</button></div>' +
        '<div class="lf-row" style="gap:6px;flex-wrap:wrap;margin:10px 0">' +
        filters.map((f) => '<button type="button" class="lf-chip' + (catalogFilter === f[0] ? ' is-on' : '') + '" data-cat-f="' + f[0] + '">' + f[1] + '</button>').join('') +
        '</div>' +
        '<div class="lf-dm__cat-grid">' +
        list.map((item) => {
          const installed = item.kind === 'audio' ? hasVoicePack : dictMetas.some((m) => m.kind === item.kind && item.matchTitle && item.matchTitle.test(m.title || ''));
          const canDirect = item.downloadUrls && item.downloadUrls.length > 0;
          return (
            '<div class="lf-dm__cat-card">' +
            '<div class="lf-dm__cat-top"><b>' + esc(item.name) + '</b><span class="lf-dict-kind lf-dict-kind--' + esc(item.kind === 'kanji' ? 'terms' : item.kind) + '">' + esc(item.lang) + '</span></div>' +
            '<p class="lf-dm__cat-desc">' + esc(item.desc) + '</p>' +
            '<div class="lf-dm__cat-meta"><span>' + LF.t('版本 {0}', esc(item.version)) + '</span> · <span>' + esc(item.sizeLabel) + '</span> · <span>' + LF.t('来源 {0}', esc(item.source)) + '</span></div>' +
            '<div class="lf-dm__cat-lic">' + LF.t('授权：{0}', esc(item.license)) + '</div>' +
            '<div class="lf-dm__cat-ops">' +
            (installed
              ? '<span class="lf-pill" style="color:var(--lf-teal)">' + LF.t('✓ 已安装') + '</span>'
              : '') +
            (canDirect
              ? '<button type="button" class="lf-btn lf-btn--sm ' + (installed ? '' : 'lf-btn--primary') + '" data-dl-id="' + esc(item.id) + '"' + (isBusy ? ' disabled' : '') + '>' + (installed ? LF.t('重新下载导入') : LF.t('下载并导入')) + '</button>'
              : '') +
            '<a class="lf-btn lf-btn--sm lf-btn--ghost" href="' + esc(item.homepage) + '" target="_blank" rel="noopener noreferrer">' + LF.t('来源主页 ↗') + '</a>' +
            '</div></div>'
          );
        }).join('') +
        '</div>';

      catalogBox.querySelector('[data-cat-close]').addEventListener('click', () => {
        showCatalog = false;
        renderCatalog();
      });
      catalogBox.querySelectorAll('[data-cat-f]').forEach((b) => {
        b.addEventListener('click', () => {
          catalogFilter = b.dataset.catF;
          renderCatalog();
        });
      });
      catalogBox.querySelectorAll('[data-dl-id]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = DM.RECOMMENDED.find((x) => x.id === b.dataset.dlId);
          if (item) downloadAndImport(item);
        });
      });
    }

    function renderScanBox() {
      if (!scanBox) return;
      scanBox.hidden = !scanResult;
      if (!scanResult) return;
      const prevListScroll = scanBox.querySelector('.lf-dm__scan-list')?.scrollTop || 0;
      const items = scanResult.items || [];
      const audioDbs = scanResult.audioDbs || [];
      const kindLabels = { terms: LF.t('释义'), kanji: LF.t('汉字'), frequency: LF.t('词频'), pitch: LF.t('音调') };

      const audioBannerHtml = audioDbs.length
        ? '<fieldset class="lf-dm__sqlite-box"><legend>' + LF.t('本地真人发音') + '</legend>' +
          '<label><input type="radio" name="scan-audio" value=""' +
          (scanResult.selectedAudio == null ? ' checked' : '') + (isBusy ? ' disabled' : '') +
          '> ' + LF.t('本次不关联音频库') + '</label>' + audioDbs.map((db, di) => {
            const desc = [db.name, fmtBytes(db.size || db.diagnostic?.fileSize), db.error || audioLanguage(db.language)];
            if (db.linked) desc.push(LF.t('已关联'));
            else if (db.language === 'ja') desc.push(LF.t('推荐'));
            return (
              '<div class="lf-dm__sqlite-bar">' +
              '<label><input type="radio" name="scan-audio" value="' + di + '"' +
              (di === scanResult.selectedAudio ? ' checked' : '') +
              (isBusy || db.error || (db.linked && !localAudioStatus.error) ? ' disabled' : '') +
              '> ' + esc(desc.filter(Boolean).join(' · ')) + '</label>' +
              audioDetails(db.diagnostic) + '</div>'
            );
          }).join('') + '</fieldset>'
        : '';

      scanBox.innerHTML =
        '<div class="lf-dm__cat-head">' +
        '<div><b>' + LF.t('本地资源 · {0}', esc(scanResult.dirName || LF.t('目录'))) + '</b>' +
        '<span>' + LF.t('发现 {0} 本词典{1}', items.length, audioDbs.length ? LF.t('、{0} 个本地发音库', audioDbs.length) : '') + '</span></div>' +
        '<div class="lf-row" style="gap:6px">' +
        '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-scan-ja' + (isBusy ? ' disabled' : '') + '>' + LF.t('选新日语词典') + '</button>' +
        '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-scan-none' + (isBusy ? ' disabled' : '') + '>' + LF.t('清空选择') + '</button>' +
        '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-scan-close' + (isBusy ? ' disabled' : '') + '>' + LF.t('关闭') + '</button>' +
        '</div></div>' +
        audioBannerHtml +
        (items.length
          ? '<div class="lf-dm__scan-list">' + items.map((it, idx) => {
              const badges = [
                '<span class="lf-dict-kind lf-dict-kind--' + esc(it.kind === 'kanji' ? 'terms' : it.kind) + '">' + esc(kindLabels[it.kind] || it.kind) + '</span>',
                '<span class="lf-dict-kind">' + (it.format === 'fushi-dir' ? LF.t('本地目录') : 'ZIP') + '</span>',
                it.alreadyInstalled
                  ? '<span class="lf-pill">' + (it.installedSameRev ? LF.t('已导入') : LF.t('已有版本 {0}', esc(it.installedRevision || LF.t('未标注')))) + '</span>'
                  : '',
                !it.isJapanese ? '<span class="lf-pill">' + LF.t('非日语（默认跳过）') + '</span>' : ''
              ].filter(Boolean).join('');
              const meta = [
                LF.t('版本 {0}', esc(it.revision || LF.t('未标注'))),
                LF.t('文本 {0}', fmtBytes(it.textBytes)),
                it.hasMedia ? LF.t('含插图 {0}', fmtBytes(it.mediaBytes)) : '',
                it.hasStyles ? LF.t('含样式') : ''
              ].filter(Boolean).join(' · ');
              return (
                '<div class="lf-dm__scan-row' + (!it.isJapanese || it.alreadyInstalled ? ' is-dim' : '') + '">' +
                '<input type="checkbox" aria-label="' + esc(it.title) + '" data-scan-idx="' + idx + '"' + (it.selected ? ' checked' : '') + (isBusy || it.alreadyInstalled ? ' disabled' : '') + '>' +
                '<div class="lf-dm__scan-main">' +
                '<div class="lf-dm__scan-title">' + esc(it.title) + badges + '</div>' +
                '<div class="lf-dm__scan-meta">' + meta + '</div>' +
                '</div>' +
                (it.canPatchCss
                  ? '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-scan-css="' + idx + '"' + (isBusy ? ' disabled' : '') + '>' + LF.t('仅补全 CSS') + '</button>'
                  : '') +
                '</div>'
              );
            }).join('') + '</div>'
          : (audioDbs.length ? '' : '<div class="lf-empty" style="padding:18px;margin-top:8px">' + LF.t('所选目录中未发现可识别的 Yomitan ZIP 或本地词典子目录。') + '</div>')) +
        '<div class="lf-dm__scan-warn" data-scan-warn hidden></div>' +
        (items.length || audioDbs.length
          ? '<div class="lf-row" style="justify-content:space-between;margin-top:10px;flex-wrap:wrap;gap:8px">' +
            '<span class="lf-import-note" style="margin:0" data-scan-count></span>' +
            '<button type="button" class="lf-btn lf-btn--primary lf-btn--sm" data-scan-go></button>' +
            '</div>'
          : '');

      const syncScanSummary = () => {
        const selected = items.filter((it) => it.selected);
        const audioSelected = audioDbs[scanResult.selectedAudio];
        const selectedTextBytes = selected.reduce((acc, it) => acc + (it.textBytes || 0), 0);
        const warnEl = scanBox.querySelector('[data-scan-warn]');
        const warnings = [];
        if (audioSelected && localAudioStatus.linked && !audioSelected.linked) {
          warnings.push(LF.t('将更换当前的本地发音库。'));
        }
        if (selectedTextBytes > 100 * 1024 * 1024) {
          warnings.push(LF.t('所选词典文本约 {0}，可分批导入。', fmtBytes(selectedTextBytes)));
        }
        warnEl.hidden = !warnings.length;
        warnEl.textContent = warnings.join(' ');
        const countEl = scanBox.querySelector('[data-scan-count]');
        if (countEl) countEl.textContent = LF.t('已选 {0} 本词典{1}', selected.length, audioSelected ? LF.t('、1 个发音库') : '');
        const goBtn = scanBox.querySelector('[data-scan-go]');
        if (goBtn) {
          goBtn.disabled = isBusy || (!selected.length && !audioSelected);
          goBtn.textContent = audioSelected && selected.length ? LF.t('导入并关联') : audioSelected ? LF.t('关联音频库') : LF.t('导入所选');
        }
      };
      syncScanSummary();

      const scanListEl = scanBox.querySelector('.lf-dm__scan-list');
      if (scanListEl && prevListScroll > 0) scanListEl.scrollTop = prevListScroll;

      scanBox.querySelector('[data-scan-close]')?.addEventListener('click', () => { scanResult = null; renderScanBox(); });
      scanBox.querySelector('[data-scan-ja]')?.addEventListener('click', () => {
        items.forEach((it, idx) => {
          it.selected = it.isJapanese && !it.alreadyInstalled;
          const cb = scanBox.querySelector('[data-scan-idx="' + idx + '"]');
          if (cb) cb.checked = it.selected;
        });
        syncScanSummary();
      });
      scanBox.querySelector('[data-scan-none]')?.addEventListener('click', () => {
        items.forEach((it, idx) => {
          it.selected = false;
          const cb = scanBox.querySelector('[data-scan-idx="' + idx + '"]');
          if (cb) cb.checked = false;
        });
        scanResult.selectedAudio = null;
        const none = scanBox.querySelector('input[name="scan-audio"][value=""]');
        if (none) none.checked = true;
        syncScanSummary();
      });
      scanBox.querySelectorAll('[data-scan-idx]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const i = Number(cb.dataset.scanIdx);
          if (items[i]) items[i].selected = cb.checked;
          /* Update only counters in-place — never wipe innerHTML or reset scroll */
          syncScanSummary();
        });
      });
      scanBox.querySelectorAll('input[name="scan-audio"]').forEach((input) => {
        input.addEventListener('change', () => {
          scanResult.selectedAudio = input.value === '' ? null : Number(input.value);
          syncScanSummary();
        });
      });
      scanBox.querySelectorAll('[data-scan-css]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const it = items[Number(btn.dataset.scanCss)];
          if (!it || !it.installedId) return;
          try {
            const r = it.format === 'fushi-dir'
              ? await LF.fushiCompat.patchStylesFromFushiDir(it.installedId, it.handle)
              : await LF.dict.patchStylesFromFile(it.installedId, await it.handle.getFile());
            if (r.updated) {
              it.canPatchCss = false;
              btn.remove();
              LF.toast(LF.t('已补全样式：{0}（{1}）', it.title, fmtBytes(r.bytes)));
              await loadData();
              if (o.onChange) o.onChange();
            } else {
              LF.toast(r.message || LF.t('无可补全样式'));
            }
          } catch (e) {
            LF.toast(LF.t('补全 CSS 失败：{0}', e && e.message ? e.message : e), 'warn');
          }
        });
      });
      scanBox.querySelector('[data-scan-go]')?.addEventListener('click', () => importScannedItems());
    }

    async function importScannedItems() {
      if (!scanResult || isBusy || isChoosingAudio) return;
      const picked = scanResult.items.filter((it) => it.selected && !it.alreadyInstalled);
      const audio = scanResult.audioDbs[scanResult.selectedAudio];
      if (!picked.length && !audio) return;
      isBusy = true;
      activeAbort = new AbortController();
      const signal = activeAbort.signal;
      lastFailedAction = null;
      renderScanBox();
      const importedTitles = [];
      const errors = [];
      try {
        if (audio) {
          try {
            const previousLinked = localAudioStatus.linked;
            const result = await LF.fushiCompat.localAudio.linkHandle(audio.handle);
            await applyAudioLink(result, previousLinked);
            scanResult.selectedAudio = null;
            importedTitles.push(LF.t('已关联 {0}', result.fileName));
          } catch (e) {
            audio.diagnostic = e.diagnostic || audio.diagnostic;
            errors.push(audio.name + ' · ' + e.message);
          }
        }
        for (let i = 0; i < picked.length; i++) {
          if (signal.aborted) throw new Error(LF.t('已取消导入'));
          const it = picked[i];
          const title = LF.t('正在导入：{0}/{1} · {2}', i + 1, picked.length, it.title);
          setBannerRunning(title, LF.t('正在检查词典…'), null, true);
          try {
            await navigator.locks.request('tsumugu-local-resource-import', { signal }, async () => {
              const installed = (await LF.dict.list()).find((m) => m.kind === it.kind &&
                String(m.title || '').trim() === String(it.title || '').trim());
              if (installed) {
                it.alreadyInstalled = true;
                it.installedRevision = String(installed.revision || '');
                it.installedSameRev = it.revision === it.installedRevision;
                it.selected = false;
                return;
              }
              const unpacked = it.format === 'fushi-dir';
              const progress = (p) => {
                const pct = p && !p.indeterminate && p.total > 0 && p.done != null ? p.done / p.total * 100 : null;
                setBannerRunning(title, (p && p.label) || LF.t('写入中…'), pct, unpacked);
              };
              const metas = unpacked
                ? await LF.fushiCompat.importFushiDir(it.handle, progress, signal)
                : await LF.dict.importFile(await it.handle.getFile(), progress);
              it.alreadyInstalled = true;
              it.installedSameRev = true;
              it.selected = false;
              metas.forEach((m) => importedTitles.push(LF.t('{0}（{1} 条）', m.title, (m.count || 0).toLocaleString(LF.locale()))));
              if (metas[0]?.kind) activeTab = metas[0].kind;
            });
          } catch (e) {
            if (signal.aborted) throw e;
            errors.push(it.title + ' · ' + (e.message || String(e)));
          }
        }
        if (errors.length) {
          setBannerError(LF.t('已完成 {0} 项，{1} 项失败', importedTitles.length, errors.length), errors.join('　｜　'));
        } else {
          setBannerDone(LF.t('本地资源接入完成'), importedTitles.join(' · '));
          LF.toast(LF.t('已完成 {0} 项', importedTitles.length));
        }
      } catch (e) {
        setBannerError(LF.t('导入已取消，已完成 {0} 项', importedTitles.length), errors.join('　｜　'));
      } finally {
        activeAbort = null;
        isBusy = false;
        if (LF.dict?.clearCache) LF.dict.clearCache();
        await loadData();
        if (o.onChange) o.onChange();
      }
    }

    function renderAll() {
      renderTabs();
      renderAside();
      renderList();
      renderScanBox();
      renderCatalog();
    }

    async function importFiles(fileList) {
      const files = Array.from(fileList || []).filter(Boolean);
      if (!files.length) return;
      if (isBusy) {
        LF.toast(LF.t('已有词典正在处理，请等待当前任务完成'), 'warn');
        return;
      }
      const valid = files.filter((f) => /\.zip$/i.test(f.name || '') || (f.type && /zip/i.test(f.type)));
      if (!valid.length) {
        LF.toast(LF.t('请选择 Yomitan / Yomichan 的 .zip 词典文件'), 'warn');
        return;
      }
      isBusy = true;
      lastFailedAction = null;
      const importedTitles = [];
      let failedFile = null;
      let failedErr = '';
      try {
        for (let fi = 0; fi < valid.length; fi++) {
          const f = valid[fi];
          const prefix = valid.length > 1 ? '(' + (fi + 1) + '/' + valid.length + ') ' : '';
          setBannerRunning(LF.t('正在导入：') + prefix + f.name, LF.t('正在解析 ZIP 目录…'), null, false);
          try {
            const metas = await LF.dict.importFile(f, (p) => {
              const pct = p && !p.indeterminate && p.total > 0 && p.done != null ? (p.done / p.total) * 100 : null;
              setBannerRunning(LF.t('正在导入：') + prefix + f.name, (p && p.label) || LF.t('正在写入词典数据…'), pct, false);
            });
            metas.forEach((m) => importedTitles.push(LF.t('{0}（{1} 条）', m.title, (m.count || 0).toLocaleString(LF.locale()))));
            if (metas[0] && metas[0].kind) activeTab = metas[0].kind;
          } catch (e) {
            failedFile = f;
            failedErr = e && e.message ? e.message : String(e);
            break;
          }
        }
        if (failedFile) {
          lastFailedAction = () => importFiles([failedFile]);
          setBannerError(LF.t('导入失败：{0}', failedFile.name), failedErr);
          LF.toast(LF.t('词典导入失败：{0}', failedErr), 'warn');
        } else {
          setBannerDone(LF.t('导入完成（{0} 项）', importedTitles.length), importedTitles.join(' · '));
          LF.toast(LF.t('词典已导入：{0}', importedTitles[0]));
        }
        if (LF.dict && LF.dict.clearCache) LF.dict.clearCache();
        await loadData();
        if (o.onChange) o.onChange();
      } finally {
        isBusy = false;
      }
    }

    async function downloadAndImport(item) {
      if (isBusy) return LF.toast(LF.t('已有下载或导入任务正在进行'), 'warn');
      if (!(await askForHosts(item.downloadUrls))) return LF.toast(LF.t('需要允许访问下载网站，才能下载词典'), 'warn');
      isBusy = true;
      lastFailedAction = () => downloadAndImport(item);
      activeAbort = new AbortController();
      renderCatalog();
      try {
        setBannerRunning(LF.t('正在下载：{0}', item.name), LF.t('正在连接下载网站…'), null, true);
        const metas = await DM.install(item, (p) => {
          const pct = p && !p.indeterminate && p.total > 0 ? (p.done / p.total) * 100 : null;
          setBannerRunning((p.importing ? LF.t('正在导入：') : LF.t('正在下载：')) + item.name, p.label || LF.t('正在写入…'), pct, !p.importing);
        }, activeAbort.signal);
        activeAbort = null;
        lastFailedAction = null;
        if (metas[0] && metas[0].kind) activeTab = metas[0].kind;
        setBannerDone(LF.t('已下载并导入：{0}', item.name), metas.map((m) => LF.t('{0}（{1} 条）', m.title, (m.count || 0).toLocaleString(LF.locale()))).join(' · '));
        LF.toast(LF.t('已安装：{0}', item.name));
        if (LF.dict && LF.dict.clearCache) LF.dict.clearCache();
        await loadData();
        if (o.onChange) o.onChange();
      } catch (e) {
        const msg = e && e.message ? e.message : String(e);
        setBannerError(LF.t('下载/导入失败：{0}', item.name), LF.t('{0}（也可点击「来源主页」手动下载 ZIP 后拖入导入）', msg));
        LF.toast(msg, 'warn');
      } finally {
        activeAbort = null;
        isBusy = false;
        renderCatalog();
      }
    }

    container.querySelector('[data-dm-import]').addEventListener('click', () => {
      if (isBusy) return LF.toast(LF.t('已有导入任务正在进行'), 'warn');
      fileInput.click();
    });
    container.querySelector('[data-dm-scan]')?.addEventListener('click', async () => {
      if (isBusy || isChoosingAudio) return LF.toast(LF.t('请等待当前操作完成'), 'warn');
      if (!LF.fushiCompat || !LF.fushiCompat.scanDirectory) return;
      try {
        scanResult = await LF.fushiCompat.scanDirectory();
        await refreshLinkedScanAudio();
        const recommended = scanResult.audioDbs.findIndex((db) => !db.error && db.language === 'ja');
        scanResult.selectedAudio = localAudioStatus.linked || recommended < 0 ? null : recommended;
        showCatalog = false;
        renderCatalog();
        renderScanBox();
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        LF.toast(LF.t('扫描目录失败：{0}', e && e.message ? e.message : e), 'warn');
      }
    });
    container.querySelector('[data-dm-catalog]').addEventListener('click', () => {
      showCatalog = !showCatalog;
      renderCatalog();
    });
    container.querySelector('[data-dm-refresh]').addEventListener('click', () => loadData());
    cancelBtn.addEventListener('click', () => {
      if (activeAbort) activeAbort.abort();
    });
    retryBtn.addEventListener('click', () => {
      if (lastFailedAction) lastFailedAction();
    });
    dismissBtn.addEventListener('click', () => {
      if (!isBusy) banner.hidden = true;
    });
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length) importFiles(fileInput.files);
      fileInput.value = '';
    });
    styleFileInput.addEventListener('change', async () => {
      const f = styleFileInput.files && styleFileInput.files[0];
      styleFileInput.value = '';
      if (!f || !pendingStyleDictId) return;
      try {
        const r = await LF.dict.patchStylesFromFile(pendingStyleDictId, f);
        if (r.updated) {
          LF.toast(LF.t('已补全词典样式（{0}）', fmtBytes(r.bytes)));
          await loadData();
          if (o.onChange) o.onChange();
        } else {
          LF.toast(r.message || LF.t('该词典无需额外 styles.css'));
        }
      } catch (e) {
        LF.toast(LF.t('补全样式失败：{0}', e && e.message ? e.message : e), 'warn');
      } finally {
        pendingStyleDictId = '';
      }
    });

    /* Local dropzone inside the manager (only accepts real external Files, never row reorder drags) */
    const hasFiles = (e) => !!(e.dataTransfer && e.dataTransfer.types && Array.from(e.dataTransfer.types).includes('Files'));
    dropEl.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dropEl.classList.add('is-over');
    });
    dropEl.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      dropEl.classList.add('is-over');
    });
    dropEl.addEventListener('dragleave', () => dropEl.classList.remove('is-over'));
    dropEl.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dropEl.classList.remove('is-over');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        importFiles(e.dataTransfer.files);
      }
    });

    loadData();
    return {
      refresh: loadData,
      importFiles: importFiles,
      openCatalog: () => { showCatalog = true; renderCatalog(); }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
