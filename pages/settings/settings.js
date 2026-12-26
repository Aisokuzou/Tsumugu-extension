/* Tsumugu Settings Center — categorized 2-pane information architecture (v1.5). */
(async function () {
  await LF.load();
  LF.applyTheme();

  const esc = LF.escapeHtml;
  const page = LF.ui.page({
    active: 'settings',
    title: '设置中心',
    subtitle: '按分类管理主题、字幕外观、学习状态、词典弹窗、制卡与 Anki、间隔复习与本地数据。',
    actions: [
      { label: '独立查词页', icon: 'search', onClick: () => openTab('../dictionary/index.html') },
      { label: '打开播放器', icon: 'play', variant: 'primary', onClick: () => openTab('../player/index.html') }
    ]
  });

  function openTab(rel) {
    const url = chrome.runtime.getURL(rel.replace(/^\.\.\//, 'pages/'));
    if (chrome.tabs) chrome.tabs.create({ url });
    else location.href = rel;
  }

  const CATEGORIES = [
    { group: '界面与观影', id: 'appearance', label: '外观与语言', icon: 'sun', title: '外观与语言', desc: '深浅色主题、学习语言和副字幕。' },
    { group: '界面与观影', id: 'subtitles', label: '字幕外观', icon: 'cc', title: '字幕外观与排版', desc: '调整主副字幕字号、宽度、位置、底板与配色；修改后立即生效。' },
    { group: '界面与观影', id: 'statuses', label: '学习状态', icon: 'target', title: '学习状态与标记样式', desc: '自定义未知、学习中、已掌握、忽略的颜色与显示模式，并保持追踪与已制卡标记独立。' },
    { group: '界面与观影', id: 'playback', label: '播放与快捷键', icon: 'play', title: '播放控制与沉浸交互', desc: '自动暂停、字幕什么时候显示、查词时暂停和快捷键。' },
    { group: '学习与同步', id: 'dictionary', label: '词典与查词', icon: 'book', title: '词典库与查词弹窗', desc: '管理独立 Yomitan 词典、查词弹窗尺寸/字号/单双列布局、音调线与综合词频。' },
    { group: '学习与同步', id: 'anki', label: '制卡与 Anki', icon: 'cards', title: '多词典制卡与 Anki 联动', desc: '配置默认制卡词典来源、AnkiConnect 字段映射、卡片级精确词汇导入与安全状态对账。' },
    { group: '学习与同步', id: 'review', label: '间隔复习', icon: 'clock', title: '间隔复习', desc: '每天学多少新卡、复习多少，以及希望记住多少。' },
    { group: '学习与同步', id: 'web', label: '网站与网页', icon: 'spark', title: '网站与网页标注', desc: '选择在哪些网站使用，以及标注日语网页。' },
    { group: '维护与信息', id: 'data', label: '数据与恢复', icon: 'download', title: '数据备份、来源核查与安全恢复', desc: '完整导出/导入学习数据，核查词汇状态来源，以及安全撤销批量状态变更。' },
    { group: '维护与信息', id: 'about', label: '关于 Tsumugu', icon: 'home', title: '关于 Tsumugu 紡ぐ', desc: '版本、隐私和授权说明。' }
  ];

  const validCatIds = new Set(CATEGORIES.map((c) => c.id));
  let styleTarget = 'web'; /* which subtitles the appearance page is editing: web | player */
  function initialCategory() {
    const h = (location.hash || '').replace(/^#/, '').trim();
    if (h === 'subtitles-player') {
      styleTarget = 'player';
      return 'subtitles';
    }
    return validCatIds.has(h) ? h : 'appearance';
  }
  let activeCat = initialCategory();
  let dictMetas = [];
  let dictStats = { terms: 0, frequency: 0, pitch: 0, total: 0 };
  let ankiDecks = [];
  let ankiModels = [];
  let ankiConnected = false;
  let lastImportPreview = null;
  let lastReconcilePreview = null;

  /* --------------------------------------------------------------- helpers */
  const toggle = (path, checked) =>
    '<label class="lf-switch"><input type="checkbox" data-path="' + path + '"' + (checked ? ' checked' : '') + '><span class="lf-switch__track"></span></label>';
  const select = (path, value, options, extra) =>
    '<select class="lf-select" data-path="' + path + '"' + (extra || '') + '>' +
    options.map((o) => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') +
    '</select>';
  const range = (path, value, min, max, step, unit, fmt) => {
    const v = value == null ? min : value;
    const text = fmt ? fmt(v) : (v + (unit || ''));
    return '<div class="lf-row"><input class="lf-range" type="range" data-path="' + path + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '"><span class="lf-settings-val" data-val="' + path + '">' + esc(text) + '</span></div>';
  };
  const field = (label, hint, control) =>
    '<div class="lf-field"><div><div class="lf-field__label">' + label + '</div>' + (hint ? '<div class="lf-field__hint">' + hint + '</div>' : '') + '</div><div class="lf-field__control">' + control + '</div></div>';
  /* A saved deck or note type that was renamed or deleted in Anki stays selected until the user picks
     another: choosing one for them would send new cards to the wrong place or in the wrong format. */
  const ANKI_CHOICES = {
    deck: { unset: 'Default', label: '牌组', list: () => ankiDecks, ask: '请选择新卡片要放进哪个牌组。' },
    model: { unset: 'Basic', label: '笔记类型', list: () => ankiModels, ask: '请选择新卡片使用的笔记类型。' }
  };
  const ankiChoice = (kind) => {
    const c = ANKI_CHOICES[kind];
    const saved = LF.data.settings.anki[kind] || c.unset;
    const list = c.list();
    const missing = list.length > 0 && !list.includes(saved);
    const isUnset = saved === c.unset;
    return {
      missing,
      options: (missing ? '<option value="' + esc(saved) + '" selected disabled>' + (isUnset ? '请选择' + c.label : esc(saved) + '（已不在 Anki 中）') + '</option>' : '') +
        (list.length ? list : [saved]).map((v) => '<option value="' + esc(v) + '"' + (v === saved ? ' selected' : '') + '>' + esc(v) + '</option>').join(''),
      warning: !missing ? '' : isUnset ? c.ask : 'Anki 里找不到「' + saved + '」，可能已改名或删除。请重新选择，否则新卡片无法发送到 Anki。'
    };
  };
  const ankiWarn = (kind) =>
    '<div class="lf-field__hint" id="anki-' + kind + '-warn" role="alert" style="margin:-4px 0 10px;text-align:right;color:var(--lf-pink)" hidden></div>';
  const themeBtn = (id, label, swatch, cur) =>
    '<button type="button" class="lf-theme-choice' + ((cur || 'dark') === id ? ' is-on' : '') + '" data-theme-choice="' + id + '"><span class="lf-theme-swatch" style="background:' + swatch + '"></span>' + label + '</button>';

  function fmtRangeVal(path, val) {
    const n = Number(val);
    const look = /^look\.(?:web|player)\.(\w+)$/.exec(path);
    if (look) return /color/i.test(look[1]) ? String(val) : LF.lookText(look[1], n);
    if (path === 'display.statusStyles.underlineOpacity') return Math.round(n * 100) + '%';
    if (path === 'video.maxCueChars') return n + '字';
    if (path === 'practice.resumeSeconds') return n ? n + ' 秒后' : '不自动继续';
    if (path === 'audio.clipMargin') return n + 'ms';
    if (path.includes('Limit')) return n + '张';
    if (path === 'review.requestRetention') return Math.round(n * 100) + '%';
    if (path.includes('popupWidth') || path.includes('popupMaxHeight') || path.includes('popupFontSize') || path.includes('underlineThickness')) return n + 'px';
    return String(val);
  }

  async function refreshDictCache() {
    if (!LF.dict) return;
    try {
      [dictMetas, dictStats] = await Promise.all([LF.dict.list(), LF.dict.stats()]);
    } catch (e) {}
  }

  function exportJsonData(btn) {
    return (async () => {
      if (btn) btn.disabled = true;
      try {
        const data = await LF.exportBackupData();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'tsumugu-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        const mediaCount = Array.isArray(data.cardMedia) ? data.cardMedia.length : 0;
        const subCount = data.siteSubs ? Object.keys(data.siteSubs).length : 0;
        const parts = [];
        if (mediaCount) parts.push(mediaCount + ' 条卡片媒体');
        if (subCount) parts.push(subCount + ' 条缓存字幕');
        if (data.statusBackup) parts.push('状态快照');
        LF.toast(parts.length ? '已导出学习数据（含 ' + parts.join('、') + '）' : '已导出学习数据');
      } catch (e) {
        LF.toast('导出失败：' + (e && e.message ? e.message : e), 'warn');
      } finally {
        if (btn) btn.disabled = false;
      }
    })();
  }

  /* --------------------------------------------------------------- shell */
  page.view.innerHTML =
    '<div class="lf-set-shell">' +
    '<nav class="lf-set-nav" id="set-nav" aria-label="设置分类"></nav>' +
    '<div class="lf-set-pane" id="set-pane"></div>' +
    '</div>';

  const navEl = document.getElementById('set-nav');
  const paneEl = document.getElementById('set-pane');

  function renderNav() {
    let html = '';
    let lastGroup = '';
    CATEGORIES.forEach((c) => {
      if (c.group !== lastGroup) {
        lastGroup = c.group;
        html += '<div class="lf-set-nav__group">' + esc(c.group) + '</div>';
      }
      html +=
        '<button type="button" class="lf-set-nav__btn' + (c.id === activeCat ? ' is-on' : '') + '" data-cat="' + c.id + '">' +
        LF.ui.rawIcon(c.icon) + '<span>' + esc(c.label) + '</span></button>';
    });
    navEl.innerHTML = html;
    navEl.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCat = btn.dataset.cat;
        if (history.replaceState) history.replaceState(null, '', '#' + activeCat);
        renderNav();
        renderPane();
      });
    });
  }

  function bindGenericControls(root, onAfterChange) {
    let saveTimer = null;
    root.querySelectorAll('[data-path]').forEach((input) => {
      const path = input.dataset.path;
      const applyVal = async (deferSave) => {
        let value;
        if (input.type === 'checkbox') {
          value = input.checked;
        } else if (input.type === 'number' || input.type === 'range') {
          value = Number(input.value);
        } else {
          value = input.value;
        }
        const parts = path.split('.');
        let cur = LF.data.settings;
        for (let i = 0; i < parts.length - 1; i++) {
          if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
          cur = cur[parts[i]];
        }
        cur[parts[parts.length - 1]] = value;
        const valEl = root.querySelector('[data-val="' + path + '"]');
        if (valEl) valEl.textContent = fmtRangeVal(path, value);
        if (onAfterChange) onAfterChange(path, value);
        if (deferSave) {
          clearTimeout(saveTimer);
          saveTimer = setTimeout(() => LF.save('settings'), 100);
        } else {
          await LF.save('settings');
        }
      };
      input.addEventListener('change', () => applyVal(false));
      if (input.type === 'range' || input.type === 'color') {
        input.addEventListener('input', () => applyVal(true));
      }
    });
  }

  function captureScrollPos() {
    const main = document.querySelector('.lf-main');
    return {
      winX: window.scrollX || 0,
      winY: window.scrollY || 0,
      mainTop: main ? main.scrollTop : 0
    };
  }
  function restoreScrollPos(pos) {
    if (!pos) return;
    const apply = () => {
      const main = document.querySelector('.lf-main');
      if (main) main.scrollTop = pos.mainTop;
      if (window.scrollY !== pos.winY || window.scrollX !== pos.winX) {
        window.scrollTo(pos.winX, pos.winY);
      }
    };
    apply();
    requestAnimationFrame(apply);
  }

  /* --------------------------------------------------------------- panes */
  async function renderPane(keepScroll) {
    const savedScroll = keepScroll ? captureScrollPos() : null;
    const cat = CATEGORIES.find((c) => c.id === activeCat) || CATEGORIES[0];
    const s = LF.data.settings;
    const headHtml = '<div class="lf-set-pane__head"><h2>' + esc(cat.title) + '</h2><p>' + esc(cat.desc) + '</p></div>';

    if (activeCat === 'appearance') {
      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">界面主题</h3><span class="lf-card__hint">同步应用于所有扩展页、词典、播放器与弹窗</span></div>' +
        field('主题模式', '深色适合沉浸观影与夜间学习；浅色采用低眩光和纸底色，适合白天阅读与整理词库。',
          '<div class="lf-theme-preview">' +
          themeBtn('dark', '深色', '#141829', s.theme) +
          themeBtn('light', '浅色', '#f6f4f0', s.theme) +
          themeBtn('system', '跟随系统', 'linear-gradient(135deg,#141829 50%,#f6f4f0 50%)', s.theme) +
          '</div>') +
        '</section>' +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">语言配置</h3><span class="lf-card__hint">目前只支持学习日语</span></div>' +
        field('目标学习语言', '自带基础词典，也可以在「词典与查词」里导入更完整的词典。',
          '<span class="lf-pill"><b>日本語</b> </span>') +
        field('显示副字幕', '默认只有日语字幕。在视频快捷设置里选了副字幕，或打开双语字幕文件时，显示第二行翻译（可用 Alt+B / B 随时切换）。',
          toggle('showSecondary', s.showSecondary !== false)) +
        '</section>';

      bindGenericControls(paneEl);
      paneEl.querySelectorAll('[data-theme-choice]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const t = btn.dataset.themeChoice;
          await LF.setSetting('theme', t);
          LF.applyTheme();
          paneEl.querySelectorAll('[data-theme-choice]').forEach((b) => b.classList.toggle('is-on', b === btn));
          LF.toast('已切换到' + (t === 'light' ? '浅色' : t === 'system' ? '跟随系统' : '深色') + '主题');
        });
      });
      return;
    }

    if (activeCat === 'subtitles') {
      const isPlayer = styleTarget === 'player';
      const lookNow = () => LF.data.settings.look[isPlayer ? 'player' : 'web'];
      const look = lookNow();
      const at = isPlayer ? 'look.player.' : 'look.web.';
      const hints = {
        width: '最多占画面宽度的多少，免得挡住画面。',
        bottom: '也可以直接拖动视频上的字幕。',
        lineHeight: '给振假名留出空间。',
        backdrop: '字幕后面的深色底。拖到最左边就没有底板。'
      };
      const colorField = (key, name) => field(name, '', '<div class="lf-row"><input type="color" class="lf-color-pick" data-path="' + at + key + '" value="' + esc(look[key]) + '"><span class="lf-color-hex" data-val="' + at + key + '">' + esc(look[key]) + '</span></div>');
      const targetBtn = (id, label) =>
        '<button type="button" class="lf-theme-choice' + (styleTarget === id ? ' is-on' : '') + '" data-style-target="' + id + '" aria-pressed="' + (styleTarget === id) + '">' + label + '</button>';
      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">字幕外观</h3>' +
        '<button type="button" class="lf-btn lf-btn--sm" id="reset-sub-style">恢复默认字幕外观</button></div>' +
        field('应用到', '网页视频和播放器各用各的外观，互不影响。', '<div class="lf-row">' + targetBtn('web', '网页视频') + targetBtn('player', '播放器') + '</div>') +
        '<div id="sub-preview-mount"></div>' +
        LF.LOOK_SLIDERS.map(([key, name, min, max, step]) => field(name, hints[key] || '', range(at + key, look[key], min, max, step, '', (x) => LF.lookText(key, x)))).join('') +
        colorField('color', '日文颜色') +
        colorField('translationColor', '译文颜色') +
        '</section>' +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">日语断句与清理</h3><span class="lf-card__hint">影响 YouTube 字幕载入时的自然切分</span></div>' +
        field('单条日语字幕参考字数', '超过该长度时优先按句末标点、逗号与助词边界自然断句（推荐 22–28 字）。', range('video.maxCueChars', s.video.maxCueChars || 26, 16, 40, 2, '字')) +
        field('过滤括号音效字幕', '自动清理 [音楽]、（拍手）等非台词环境标注。', toggle('video.hideSoundLabels', !!s.video.hideSoundLabels)) +
        '</section>';

      const preview = LF.ui.createSubtitlePreview(document.getElementById('sub-preview-mount'), { look });
      bindGenericControls(paneEl, () => preview.update(lookNow()));
      paneEl.querySelectorAll('[data-style-target]').forEach((btn) => btn.addEventListener('click', () => {
        styleTarget = btn.dataset.styleTarget;
        renderPane(true);
      }));
      document.getElementById('reset-sub-style').addEventListener('click', async () => {
        LF.resetLook(lookNow());
        await LF.save('settings');
        LF.toast(isPlayer ? '已恢复播放器的默认字幕外观' : '已恢复网页视频的默认字幕外观');
        await renderPane(true);
      });
      if (savedScroll) restoreScrollPos(savedScroll);
      return;
    }

    if (activeCat === 'statuses') {
      const d = s.display || {};
      const st = Object.assign({}, LF.DEFAULT_SETTINGS.display.statusStyles, d.statusStyles || {});
      const rowHtml = (code, label) => {
        const item = st[code] || LF.DEFAULT_SETTINGS.display.statusStyles[code];
        return (
          '<div class="lf-status-row">' +
          '<div class="lf-status-row__name"><span class="lf-status-dot" style="background:' + esc(item.color) + '" data-dot="' + code + '"></span>' + esc(label) + '</div>' +
          '<div class="lf-row"><input type="color" class="lf-color-pick" data-path="display.statusStyles.' + code + '.color" value="' + esc(item.color) + '">' +
          '<span class="lf-color-hex" data-val="display.statusStyles.' + code + '.color">' + esc(item.color) + '</span></div>' +
          select('display.statusStyles.' + code + '.mode', item.mode || 'always', [['always', '始终显示'], ['hover', '仅悬停显示'], ['hidden', '不显示']]) +
          '</div>'
        );
      };
      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">状态标记实时预览</h3>' +
        '<button type="button" class="lf-btn lf-btn--sm" id="reset-status-styles">恢复默认标记样式</button></div>' +
        '<div id="status-preview-mount"></div>' +
        field('显示学习状态标记（总开关）', '关闭后将隐藏 YouTube、本地播放器及网页阅读器中的词汇状态下划线。', toggle('display.marks', d.marks !== false)) +
        '<div class="lf-status-matrix">' +
        rowHtml('UNKNOWN', '未知词') +
        rowHtml('LEARNING', '学习中') +
        rowHtml('KNOWN', '已掌握') +
        rowHtml('IGNORED', '已忽略') +
        '</div>' +
        field('下划线粗细', '调整词汇学习状态下划线高度。', range('display.statusStyles.underlineThickness', st.underlineThickness || 2, 1, 5, 1, 'px')) +
        field('下划线不透明度', '悬停单个单词时会自动提升至 100% 便于辨认。', range('display.statusStyles.underlineOpacity', st.underlineOpacity != null ? st.underlineOpacity : 0.72, 0.2, 1, 0.05, '%', (x) => Math.round(Number(x) * 100) + '%')) +
        '</section>' +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">独立标记与显示优先级</h3><span class="lf-card__hint">追踪标记、已制卡角标和荧光笔标记互不影响</span></div>' +
        field('标出适合学习的生词', '句子里只有 1 个生词、而且这个词够常用时，像荧光笔一样把它标出来。', toggle('display.statusStyles.highlightLearnable', st.highlightLearnable !== false)) +
        field('显示追踪标记（独立）', '保留「追踪」的独立语义；为已追踪的未知词显示专属下划线颜色。',
          '<div class="lf-row">' +
          '<input type="color" class="lf-color-pick" data-path="display.statusStyles.trackedColor" value="' + esc(st.trackedColor) + '">' +
          toggle('display.statusStyles.showTracked', st.showTracked !== false) + '</div>') +
        field('显示已制卡标记（独立 ✓ 角标）', '为已在复习库中建卡的词汇右上角显示独立 ✓ 标记，不再占用「学习中」下划线。', toggle('display.statusStyles.showCardBadge', st.showCardBadge !== false)) +
        field('生词整词染色', '除下划线外，同时给未知/学习中的单词文字本身染色。', toggle('display.tintWords', !!d.tintWords)) +
        field('振假名读音显示', '控制汉字上方的平假名读音何时出现（YouTube、播放器与网页阅读器共用）。',
          select('display.furigana', d.furigana, [['unknown', '只显示生词'], ['all', '全部显示'], ['hover', '悬停时显示'], ['none', '不显示']])) +
        field('字幕词义提示', '在字幕单词下方附加简短释义提示。',
          select('display.glosses', d.glosses, [['none', '不显示'], ['unknown', '只显示生词'], ['hover', '悬停时']])) +
        '</section>';

      const preview = LF.ui.createSubtitlePreview(document.getElementById('status-preview-mount'));
      bindGenericControls(paneEl, (path, val) => {
        const m = /^display\.statusStyles\.(UNKNOWN|LEARNING|KNOWN|IGNORED)\.color$/.exec(path);
        if (m) {
          const dot = paneEl.querySelector('[data-dot="' + m[1] + '"]');
          if (dot) dot.style.background = val;
        }
        preview.update();
      });
      document.getElementById('reset-status-styles').addEventListener('click', async () => {
        LF.data.settings.display.statusStyles = JSON.parse(JSON.stringify(LF.DEFAULT_SETTINGS.display.statusStyles));
        LF.data.settings.display.marks = true;
        LF.data.settings.display.tintWords = false;
        await LF.save('settings');
        LF.toast('已恢复默认学习状态样式');
        await renderPane(true);
      });
      if (savedScroll) restoreScrollPos(savedScroll);
      return;
    }

    if (activeCat === 'playback') {
      const v = s.video;
      const p = s.practice;
      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">播放与自动暂停</h3><span class="lf-card__hint">几项可以自由搭配</span></div>' +
        field('自动暂停', '视频在哪里自己停下来。', select('practice.stop', p.stop, LF.PRACTICE_STOPS)) +
        field('字幕什么时候显示', '想先练听力，可以让字幕晚一点出现。鼠标移到字幕上随时能看。', select('practice.text', p.text, LF.PRACTICE_TEXT)) +
        field('继续播放时重听这句', '说完后停下时，再按播放会从这句开头重放一遍。', toggle('practice.replay', !!p.replay)) +
        field('停下后自动继续', '自动暂停后，过几秒自己接着播放。', range('practice.resumeSeconds', p.resumeSeconds, 0, 15, 1, '', (x) => fmtRangeVal('practice.resumeSeconds', x))) +
        field('视频上的工具栏', '自动隐藏：播放时鼠标停下就收起，移动鼠标会再出现。',
          select('video.toolbar', v.toolbar || 'auto', [['auto', '播放时自动隐藏'], ['always', '一直显示'], ['hidden', '不显示']])) +
        field('鼠标停在日文上时暂停', '停在日文字幕上时暂停视频，移开后继续播放。拖动字幕不会暂停。', toggle('video.pause.onText', !!v.pause.onText)) +
        field('查词时暂停视频', '悬停或点击弹出查词卡时自动暂停播放。', toggle('video.pause.onCard', !!v.pause.onCard)) +
        field('关闭查词卡后继续播放', '查完关闭卡片时自动恢复先前的播放状态。', toggle('video.pause.thenResume', !!v.pause.thenResume)) +
        field('原声录制前后补偿', '录制台词原声时前后各多留的毫秒数，避免截断首尾音节。', range('audio.clipMargin', s.audio.clipMargin, 0, 1500, 100, 'ms')) +
        '</section>' +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">快捷键一览</h3><span class="lf-card__hint">全局快捷键可在 chrome://extensions/shortcuts 自定义</span></div>' +
        '<table class="lf-shortcut-table">' +
        '<tr><td><span class="lf-key">Alt</span> + <span class="lf-key">M</span></td><td>打开 Tsumugu 工具栏菜单</td></tr>' +
        '<tr><td><span class="lf-key">Alt</span> + <span class="lf-key">S</span></td><td>显示 / 隐藏视频字幕</td></tr>' +
        '<tr><td><span class="lf-key">Alt</span> + <span class="lf-key">R</span></td><td>重播当前台词</td></tr>' +
        '<tr><td><span class="lf-key">Alt</span> + <span class="lf-key">Q</span></td><td>为上次查询的单词快捷制卡</td></tr>' +
        '<tr><td><span class="lf-key">Alt</span> + <span class="lf-key">← / →</span></td><td>视频内上一句 / 下一句</td></tr>' +
        '<tr><td><span class="lf-key">Alt</span> + <span class="lf-key">L</span> / <span class="lf-key">E</span> / <span class="lf-key">B</span></td><td>逐句循环 / 编辑当前字幕 / 切换双语副字幕</td></tr>' +
        '<tr><td><span class="lf-key">Alt</span> + <span class="lf-key">W</span></td><td>开启或无损退出当前网页的日语标注</td></tr>' +
        '<tr><td><span class="lf-key">Esc</span></td><td>关闭查词浮卡</td></tr>' +
        '</table></section>';

      bindGenericControls(paneEl);
      return;
    }

    if (activeCat === 'dictionary') {
      const dc = s.dictionary || {};
      const d = s.display || {};
      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">我的词典库与发音资源</h3>' +
        '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" id="open-dicts">独立查词页 ↗</button></div>' +
        '<div id="settings-dict-manager"></div>' +
        '</section>' +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">查词弹窗外观与阅读排版</h3><span class="lf-card__hint">弹窗内也可随时按 A− / A+ 调节字号，自动避让视频字幕</span></div>' +
        field('多词典布局模式', '双列并排适合同时启用明镜、小学馆、大辞林等多部词典时减少纵向滚动。',
          select('dictionary.popupLayout', dc.popupLayout || 'single', [['single', '单列紧凑'], ['two-col', '双列并排']])) +
        field('默认释义字号', '推荐 15–16px，保证词典富文本层级与阅读舒适度。', range('dictionary.popupFontSize', dc.popupFontSize || 15, 12, 24, 1, 'px')) +
        field('释义行距', '控制词典释义的行间距，避免内容过于密集。', range('dictionary.popupLineHeight', dc.popupLineHeight || 1.65, 1.3, 2.0, 0.05, '', (x) => Number(x).toFixed(2))) +
        field('弹窗宽度', '双列模式下会自动扩展至至少 620px，且不会超出屏幕边界。', range('dictionary.popupWidth', dc.popupWidth || 440, 340, 760, 10, 'px')) +
        field('弹窗最大高度', '超出高度后仅在释义区内部滚动，不遮挡底部字幕。', range('dictionary.popupMaxHeight', dc.popupMaxHeight || 480, 280, 680, 10, 'px')) +
        '</section>' +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">词频、音调与查词行为</h3><span class="lf-card__hint">严格区分真实词频来源、标准音调与精确词形匹配</span></div>' +
        field('字幕查词方式', '适用于 YouTube 和本地视频。',
          select('dictionary.videoLookupTrigger', LF.videoLookupTrigger(), [['click', '点击查词（默认）'], ['hover', '悬停查词']])) +
        field('词频展示方式', '按所选方式展示已导入词频库的排名或频次。',
          select('dictionary.freqDisplayMode', dc.freqDisplayMode || 'priority', [
            ['priority', '首选词频库（按优先级）'],
            ['all', '展示全部已启用词频来源'],
            ['best-rank', '最佳排名（仅限同为排名型词频库）']
          ])) +
        field('显示标准音调线', '音调取自已导入的音调词典（如 Kanjium/NHK）；未导入时仅对内置示例词展示示例标注。', toggle('dictionary.showPitch', dc.showPitch !== false)) +
        field('显示词频信息', '在查词弹窗与词典页展示来自词频词典的真实频次标签。', toggle('dictionary.showFrequency', dc.showFrequency !== false)) +
        field('查词时显示整句', '在查词卡底部显示当前单词所在的台词与翻译。', toggle('dictionary.showSentence', dc.showSentence !== false)) +
        field('复合词联动查询', '自动结合已导入词典合并识别复合动词与复合名词（如「食べすぎる」「人工知能」）。', toggle('dictionary.joinCompounds', dc.joinCompounds !== false)) +
        '</section>';

      bindGenericControls(paneEl);
      if (LF.dictManager) {
        LF.dictManager.mount(document.getElementById('settings-dict-manager'), {
          compact: true,
          onChange: () => refreshDictCache()
        });
      }
      document.getElementById('open-dicts').addEventListener('click', () => openTab('../dictionary/index.html'));
      return;
    }

    if (activeCat === 'anki') {
      await refreshDictCache();
      const ak = s.anki || {};
      const dc = s.dictionary || {};
      const rules = LF.anki.resolveImportRules();
      const termDicts = dictMetas.filter((m) => m.kind === 'terms');
      const allSources = termDicts.map((m) => ({ id: m.id, title: m.title })).concat([{ id: 'builtin', title: '内置入门词库（663 词）' }]);
      let selectedIds = Array.isArray(dc.cardDictIds) && dc.cardDictIds.length ? dc.cardDictIds.slice() : [dc.cardDictId || 'builtin'];
      /* Order selected first in saved order, then remaining unselected */
      const orderedSources = [];
      selectedIds.forEach((id) => {
        const hit = allSources.find((x) => x.id === id);
        if (hit && !orderedSources.includes(hit)) orderedSources.push(hit);
      });
      allSources.forEach((x) => { if (!orderedSources.includes(x)) orderedSources.push(x); });

      const mapOpts = [
        ['skip', '跳过（不导入）'],
        ['LEARNING', '标为「学习中」'],
        ['KNOWN', '标为「已掌握」'],
        ['IGNORED', '标为「忽略」']
      ];
      const buriedOpts = [['skip', '跳过（不导入）'], ['original', '按原学习状态处理'], ['LEARNING', '标为「学习中」'], ['KNOWN', '标为「已掌握」']];
      const ruleCard = (key, title, sub, optsList) =>
        '<div class="lf-anki-rule"><div><div class="lf-anki-rule__lbl">' + esc(title) + '</div><div class="lf-anki-rule__sub">' + esc(sub) + '</div></div>' +
        select('anki.importRules.' + key, rules[key] || 'skip', optsList || mapOpts) + '</div>';

      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">默认制卡释义来源（支持多词典）</h3><span class="lf-card__hint">快捷制卡按此顺序合并释义；随时可在查词卡点「自定义制卡」逐条微调</span></div>' +
        field('默认制卡流程', '选择在查词卡点「快捷制卡」时的行为。',
          select('dictionary.cardCustomMode', dc.cardCustomMode ? 'custom' : 'quick', [['quick', '一键快捷制卡（推荐，仍可点旁边的「自定义制卡」）'], ['custom', '每次都先打开自定义制卡编辑面板']])) +
        '<div class="lf-card-dicts" id="card-dicts-list">' +
        orderedSources.map((src, idx) => {
          const checked = selectedIds.includes(src.id);
          return (
            '<div class="lf-card-dict-row" data-src-id="' + esc(src.id) + '">' +
            '<input type="checkbox" class="lf-check" data-src-chk="' + esc(src.id) + '"' + (checked ? ' checked' : '') + '>' +
            '<span class="lf-card-dict-row__title">' + esc(src.title) + '</span>' +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-src-up="' + idx + '"' + (idx === 0 ? ' disabled' : '') + '>↑</button>' +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-src-down="' + idx + '"' + (idx === orderedSources.length - 1 ? ' disabled' : '') + '>↓</button>' +
            '</div>'
          );
        }).join('') +
        '</div></section>' +

        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">AnkiConnect 连接与字段映射</h3><span class="lf-card__hint" id="anki-status">' + (ankiConnected ? '已连接 · ' + ankiDecks.length + ' 个牌组' : '仅连接本机 Anki（127.0.0.1）') + '</span></div>' +
        field('启用 AnkiConnect', '开启后可一键发送卡片到 Anki 并导入学习进度；不开启也可以在插件里复习。', toggle('anki.enabled', !!ak.enabled)) +
        field('AnkiConnect 地址', '默认 http://127.0.0.1:8765，仅允许本机环回地址。', '<input class="lf-input" id="anki-url" style="width:240px" value="' + esc(ak.url || 'http://127.0.0.1:8765') + '">') +
        field('制卡目标牌组', '新建卡片会写入该牌组（不绑定固定牌组名）。',
          '<div class="lf-row"><select class="lf-select" id="anki-deck" style="min-width:170px">' +
          ankiChoice('deck').options +
          '</select><button type="button" class="lf-btn lf-btn--sm" id="anki-refresh">刷新列表</button></div>') +
        ankiWarn('deck') +
        field('笔记类型', '支持任意自定义日语笔记模板，也可一键创建 Tsumugu 专属日语卡片模板。',
          '<div class="lf-row" style="flex-wrap:wrap;gap:6px"><select class="lf-select" id="anki-model" style="min-width:170px">' +
          ankiChoice('model').options +
          '</select><button type="button" class="lf-btn lf-btn--sm" id="anki-install-tsumugu-model">创建 Tsumugu Japanese 模板</button></div>') +
        ankiWarn('model') +
        '<div style="margin-top:6px"><div class="lf-row lf-row--between" style="margin-bottom:6px"><div class="lf-field__label">字段映射</div><button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" id="anki-automap">重新智能识别字段</button></div><div id="anki-fields"></div>' +
        '<div class="lf-row" style="margin-top:10px;flex-wrap:wrap"><button type="button" class="lf-btn lf-btn--sm lf-btn--primary" id="anki-save-fields">保存字段映射</button>' +
        '<span class="lf-field__hint">变量：<code>{word}</code> 词形 · <code>{base}</code> 原形 · <code>{reading}</code> 读音 · <code>{meaning}</code> 释义 · <code>{pos}</code> 词性 · <code>{pitch}</code> 音调 · <code>{pitchNum}</code> 音调数字 · <code>{pitchPattern}</code> HL 形态 · <code>{freq}</code> 词频 · <code>{wordAudio}</code> 单词真人发音 · <code>{audio}</code> 视频原句音频 · <code>{image}</code> 视频截图 · <code>{sentence}</code> 原句 · <code>{translation}</code> 翻译 · <code>{note}</code> 笔记 · <code>{source}</code> 来源</span></div>' +
        '<div id="anki-field-preview" class="lf-anki-preview" style="margin-top:10px"></div></div>' +
        field('标签', '多个标签用空格分隔。', '<input class="lf-input" data-path="anki.tags" style="width:200px" value="' + esc(ak.tags || 'tsumugu') + '">') +
        field('制卡时自动发送到 Anki', '本地卡片创建后立即同步到 Anki。', toggle('anki.autoSync', ak.autoSync !== false)) +
        field('附带视频截图', '制卡时截取当前视频画面区域。', toggle('anki.screenshot', ak.screenshot !== false)) +
        field('附带台词原声音频', '录制当前台词原声（需视频未静音且非 DRM 受限）。', toggle('anki.audio', !!ak.audio)) +
        field('允许重复笔记', '关闭时由 Anki 拒绝同一牌组重复词条。', toggle('anki.allowDuplicate', !!ak.allowDuplicate)) +
        '<div class="lf-row" style="flex-wrap:wrap;margin-top:12px">' +
        '<button type="button" class="lf-btn" id="anki-test">测试连接</button>' +
        '<button type="button" class="lf-btn" id="anki-sync-all">同步未发送卡片</button></div>' +
        '<p class="lf-field__hint" id="anki-msg" style="margin-top:8px">需要桌面版 Anki 运行并安装 AnkiConnect 插件。</p>' +
        '</section>' +

        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">从 Anki 精确导入学习状态（Anki → Tsumugu）</h3><span class="lf-card__hint">与制卡目标牌组完全独立；在「单词本」页也可一键同步</span></div>' +
        field('学习进度来源牌组（支持多选）', '例如：从 JLPT 万词牌组读取学习进度，同时把视频生词制卡到另一个沉浸牌组（只读操作，绝不修改 Anki 卡片）。',
          '<div class="lf-deck-picker lf-deck-picker--compact" id="anki-import-decks">' +
          '<span class="lf-field__hint">连接 Anki 后显示牌组列表…</span></div>') +
        field('自动刷新学习进度', '首次导入后，打开或回到单词本时自动更新。Anki 没打开时会跳过。',
          '<div class="lf-row">' + toggle('anki.autoImportProgress', !!ak.autoImportProgress) +
          select('anki.autoImportIntervalMin', ak.autoImportIntervalMin || 30, [[15, '每 15 分钟'], [30, '每 30 分钟'], [60, '每小时'], [360, '每 6 小时']]) + '</div>') +
        field('词条字段名（可选）', '留空自动识别 Expression / Word / Vocab / Front 等常见字段；也可手动指定。',
          '<input class="lf-input" data-path="anki.importRules.field" style="width:200px" placeholder="自动识别" value="' + esc(rules.field || '') + '">') +
        field('成熟卡片间隔阈值', 'Anki 复习间隔达到该天数以上归类为「成熟卡片」（默认 21 天，仅作推断参考，可按习惯调整）。',
          '<div class="lf-row"><input class="lf-input lf-input--num" type="number" min="1" max="3650" data-path="anki.importRules.matureDays" value="' + esc(String(rules.matureDays || 21)) + '"><span class="lf-unit">天</span></div>') +
        field('已有状态保护策略', '再次导入时保护你手动修正过的学习状态与已有本地复习卡片。',
          select('anki.importRules.overwritePolicy', rules.overwritePolicy || 'preserve-manual', [
            ['preserve-manual', '保护手动标记与本地卡片（推荐）'],
            ['only-unknown', '仅填充当前为「未知」的词'],
            ['all', '按 Anki 状态覆盖（慎用）']
          ])) +
        '<div class="lf-field__label" style="margin-top:12px">卡片状态映射规则</div>' +
        '<div class="lf-anki-rules">' +
        ruleCard('new', '从未学习的新卡片 (New)', '尚未开始学习的卡片，默认跳过') +
        ruleCard('learning', '正在学习的卡片 (Learning)', '首次学习步骤中的卡片') +
        ruleCard('relearning', '重新学习的卡片 (Relearning)', '遗忘后重学中的卡片') +
        ruleCard('young', '年轻复习卡片 (Young)', '已进入复习但间隔 < ' + (rules.matureDays || 21) + ' 天') +
        ruleCard('mature', '成熟卡片 (Mature)', '复习间隔 ≥ ' + (rules.matureDays || 21) + ' 天') +
        ruleCard('suspended', '暂停卡片 (Suspended)', '已手动暂停的卡片') +
        ruleCard('buried', '埋藏卡片 (Buried)', '当日埋藏的卡片', buriedOpts) +
        '</div>' +
        '<div class="lf-row" style="flex-wrap:wrap;margin-top:14px">' +
        '<button type="button" class="lf-btn lf-btn--primary" id="anki-preview-import">扫描并预览导入</button>' +
        '<button type="button" class="lf-btn" id="anki-apply-import" disabled>确认按规则导入</button>' +
        '<button type="button" class="lf-btn lf-btn--soft" id="anki-preview-reconcile">核对并纠正异常已掌握状态</button>' +
        '</div>' +
        '<div id="anki-preview-box"></div>' +
        '</section>';

      /* Bind multi-dict card sources */
      const persistCardSources = async () => {
        const rows = Array.from(paneEl.querySelectorAll('#card-dicts-list .lf-card-dict-row'));
        const checkedIds = rows
          .filter((r) => r.querySelector('[data-src-chk]').checked)
          .map((r) => r.dataset.srcId);
        const finalIds = checkedIds.length ? checkedIds : ['builtin'];
        LF.data.settings.dictionary.cardDictIds = finalIds;
        LF.data.settings.dictionary.cardDictId = finalIds[0];
        await LF.save('settings');
        LF.toast('已更新默认制卡词典来源（共 ' + finalIds.length + ' 个）');
      };
      paneEl.querySelectorAll('[data-src-chk]').forEach((chk) => chk.addEventListener('change', persistCardSources));
      paneEl.querySelectorAll('[data-src-up]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const i = Number(btn.dataset.srcUp);
          if (i <= 0) return;
          const ids = orderedSources.map((x) => x.id);
          const tmp = ids[i - 1]; ids[i - 1] = ids[i]; ids[i] = tmp;
          const checkedSet = new Set(Array.from(paneEl.querySelectorAll('[data-src-chk]:checked')).map((c) => c.dataset.srcChk));
          LF.data.settings.dictionary.cardDictIds = ids.filter((id) => checkedSet.has(id));
          if (!LF.data.settings.dictionary.cardDictIds.length) LF.data.settings.dictionary.cardDictIds = ['builtin'];
          LF.data.settings.dictionary.cardDictId = LF.data.settings.dictionary.cardDictIds[0];
          await LF.save('settings');
          await renderPane(true);
        });
      });
      paneEl.querySelectorAll('[data-src-down]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const i = Number(btn.dataset.srcDown);
          if (i >= orderedSources.length - 1) return;
          const ids = orderedSources.map((x) => x.id);
          const tmp = ids[i + 1]; ids[i + 1] = ids[i]; ids[i] = tmp;
          const checkedSet = new Set(Array.from(paneEl.querySelectorAll('[data-src-chk]:checked')).map((c) => c.dataset.srcChk));
          LF.data.settings.dictionary.cardDictIds = ids.filter((id) => checkedSet.has(id));
          if (!LF.data.settings.dictionary.cardDictIds.length) LF.data.settings.dictionary.cardDictIds = ['builtin'];
          LF.data.settings.dictionary.cardDictId = LF.data.settings.dictionary.cardDictIds[0];
          await LF.save('settings');
          await renderPane(true);
        });
      });

      /* Special bool mapping for cardCustomMode select */
      const customModeSel = paneEl.querySelector('[data-path="dictionary.cardCustomMode"]');
      if (customModeSel) {
        customModeSel.removeAttribute('data-path');
        customModeSel.addEventListener('change', async () => {
          await LF.setSetting('dictionary.cardCustomMode', customModeSel.value === 'custom');
          LF.toast(customModeSel.value === 'custom' ? '制卡时默认打开自定义编辑面板' : '已恢复一键快捷制卡');
        });
      }

      bindGenericControls(paneEl, () => {
        lastImportPreview = null;
        const applyBtn = document.getElementById('anki-apply-import');
        if (applyBtn) applyBtn.disabled = true;
      });

      /* Bind AnkiConnect controls */
      const ankiStatusEl = document.getElementById('anki-status');
      const ankiMsgEl = document.getElementById('anki-msg');
      const deckEl = document.getElementById('anki-deck');
      const modelEl = document.getElementById('anki-model');
      const fieldsEl = document.getElementById('anki-fields');
      const renderAnkiChoices = () => {
        [['deck', deckEl], ['model', modelEl]].forEach(([kind, select]) => {
          const choice = ankiChoice(kind);
          const warnEl = document.getElementById('anki-' + kind + '-warn');
          select.innerHTML = choice.options;
          warnEl.hidden = !choice.missing;
          warnEl.textContent = choice.warning;
        });
      };
      renderAnkiChoices();
      const fieldPreviewEl = document.getElementById('anki-field-preview');
      const importDecksHost = document.getElementById('anki-import-decks');
      const previewBox = document.getElementById('anki-preview-box');
      let currentFieldNames = [];

      const getSelectedImportDecks = () => {
        const checked = Array.from(importDecksHost.querySelectorAll('[data-imp-deck]:checked')).map((el) => el.dataset.impDeck);
        if (checked.length) return checked;
        const saved = LF.anki.getImportDecks();
        return saved.length ? saved : [deckEl.value || LF.data.settings.anki.deck || 'Default'];
      };

      const renderImportDecksPicker = () => {
        const saved = new Set(LF.anki.getImportDecks());
        const list = ankiDecks.length ? ankiDecks : [LF.data.settings.anki.deck || 'Default'];
        importDecksHost.innerHTML = list.map((d) =>
          '<label class="lf-deck-opt"><input type="checkbox" class="lf-check" data-imp-deck="' + esc(d) + '"' + (saved.has(d) ? ' checked' : '') + '><span>' + esc(d) + '</span></label>'
        ).join('');
        importDecksHost.querySelectorAll('[data-imp-deck]').forEach((cb) => {
          cb.addEventListener('change', async () => {
            const next = Array.from(importDecksHost.querySelectorAll('[data-imp-deck]:checked')).map((el) => el.dataset.impDeck);
            await LF.setSetting('anki.importDecks', next);
            lastImportPreview = null;
            const applyBtn = document.getElementById('anki-apply-import');
            if (applyBtn) applyBtn.disabled = true;
          });
        });
      };

      const updateFieldPreview = () => {
        if (!fieldPreviewEl) return;
        const map = {};
        fieldsEl.querySelectorAll('[data-anki-field]').forEach((i) => { if (i.value.trim()) map[i.dataset.ankiField] = i.value.trim(); });
        const sampleCard = {
          word: '京都', base: '京都', reading: 'きょうと', pos: '固有名词',
          meaning: '日本古都，位于关西地区', sentence: '今回は京都にやってまいりました。',
          translation: '这次我们来到了京都。', pitchPosition: 1, pitchPattern: 'HLL',
          freq: 420, note: '头高型 ①', source: 'YouTube'
        };
        const rendered = LF.anki.buildFields(sampleCard, {
          audioTag: '[视频原句音频 clip.webm]',
          wordAudioTag: '[单词真人发音 word.mp3]',
          imageTag: '[视频截图 image.png]'
        }, map);
        const keys = Object.keys(rendered);
        fieldPreviewEl.innerHTML = keys.length
          ? '<b>映射内容预览（示例词：京都）</b><div style="margin-top:6px;display:grid;gap:4px">' +
            keys.map((k) => '<div><code>' + esc(k) + '</code> → ' + esc(rendered[k]).slice(0, 120) + '</div>').join('') + '</div>'
          : '<b>映射预览</b>：请为需要的字段填写占位符（留空字段不会写入）。';
      };

      const setAnkiMsg = (text, kind) => {
        if (!ankiMsgEl) return;
        ankiMsgEl.textContent = text;
        ankiMsgEl.style.color = kind === 'warn' ? 'var(--lf-pink)' : kind === 'ok' ? 'var(--lf-teal)' : '';
      };
      const renderFields = (names, map) => {
        currentFieldNames = names.slice();
        fieldsEl.innerHTML = names.length
          ? names.map((n) => '<div class="lf-field" style="padding:6px 0"><div class="lf-field__label" style="font-family:ui-monospace,Menlo,monospace">' + esc(n) + '</div><div class="lf-field__control"><input class="lf-input" data-anki-field="' + esc(n) + '" style="width:min(380px,54vw)" value="' + esc((map && map[n]) || '') + '"></div></div>').join('')
          : '<p class="lf-field__hint">连接 Anki 后自动读取笔记字段。</p>';
        fieldsEl.querySelectorAll('[data-anki-field]').forEach((i) => i.addEventListener('input', updateFieldPreview));
        updateFieldPreview();
      };
      const loadAnkiFields = async (model) => {
        if (!model) return;
        try {
          const names = await LF.anki.fields(model);
          const current = LF.data.settings.anki.fields || {};
          const overlaps = names.some((n) => Object.prototype.hasOwnProperty.call(current, n));
          const repaired = overlaps ? LF.anki.repairMapping(names, current) : null;
          const map = repaired || (overlaps ? Object.assign({}, current) : LF.anki.autoMap(names, null));
          if (!overlaps || repaired) await LF.setSetting('anki.fields', map);
          if (repaired) LF.toast('已修正字段映射，新卡片会写入释义和例句');
          renderFields(names, map);
        } catch (e) {
          renderFields(['Expression', 'Reading', 'Meaning', 'Sentence', 'Audio', 'Image'], LF.data.settings.anki.fields || {});
        }
      };
      const refreshAnkiLists = async () => {
        if (!LF.anki.enabled()) {
          setAnkiMsg('开启 AnkiConnect 后可自动读取牌组与笔记类型。');
          renderImportDecksPicker();
          return;
        }
        setAnkiMsg('正在连接本机 Anki…');
        try {
          const [decks, models] = await Promise.all([LF.anki.decks(), LF.anki.models()]);
          ankiDecks = decks || [];
          ankiModels = models || [];
          ankiConnected = true;
          renderAnkiChoices();
          renderImportDecksPicker();
          if (ankiChoice('model').missing) {
            const saved = LF.data.settings.anki.fields || {};
            renderFields(Object.keys(saved), saved);
          } else {
            await loadAnkiFields(modelEl.value);
          }
          if (ankiStatusEl) ankiStatusEl.textContent = '已连接 · ' + ankiDecks.length + ' 个牌组';
          setAnkiMsg('已连接本机 Anki（' + ankiDecks.length + ' 个牌组）。可在下方选择学习进度来源牌组并扫描导入。', 'ok');
        } catch (e) {
          ankiConnected = false;
          setAnkiMsg('连接失败：' + (e && e.message ? e.message : e), 'warn');
          if (ankiStatusEl) ankiStatusEl.textContent = '未连接';
          renderImportDecksPicker();
        }
      };
      document.getElementById('anki-install-tsumugu-model')?.addEventListener('click', async () => {
        if (!LF.anki || !LF.anki.enabled()) {
          return LF.toast('请先开启 AnkiConnect 并保持桌面版 Anki 运行', 'warn');
        }
        const ok = await LF.ui.confirm(
          '创建并切换到「Tsumugu Japanese」笔记类型？',
          '将在你的本机 Anki 中创建包含单词、读音、音调、词频、富文本释义、单词发音、例句原声、截图与个人笔记的专属日语模板（支持暗黑模式与移动端；若已存在则保留你的自定义模板，不会覆盖）。',
          '确认创建并切换'
        );
        if (!ok) return;
        const btn = document.getElementById('anki-install-tsumugu-model');
        if (btn) { btn.disabled = true; btn.textContent = '创建中…'; }
        try {
          const res = await LF.anki.installTsumuguModel();
          await LF.setSetting('anki.model', res.modelName);
          await LF.setSetting('anki.fields', res.fields);
          await refreshAnkiLists();
          setAnkiMsg(
            res.existed
              ? '检测到「' + res.modelName + '」已存在，已自动切换并保留原有模板样式。'
              : '已创建「' + res.modelName + '」笔记类型并完成全部 15 个字段映射。',
            'ok'
          );
          LF.toast(res.existed ? '已切换到已有「' + res.modelName + '」模板' : '已创建并切换到「' + res.modelName + '」模板');
        } catch (e) {
          setAnkiMsg('创建模板失败：' + (e && e.message ? e.message : e), 'warn');
          LF.toast('创建模板失败：' + (e && e.message ? e.message : e), 'warn');
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = '创建 Tsumugu Japanese 模板'; }
        }
      });

      document.getElementById('anki-automap')?.addEventListener('click', async () => {
        if (!currentFieldNames.length) return LF.toast('请先连接 Anki 读取笔记字段', 'warn');
        const fresh = LF.anki.autoMap(currentFieldNames, null);
        renderFields(currentFieldNames, fresh);
        await LF.setSetting('anki.fields', fresh);
        LF.toast('已重新智能识别并保存字段映射');
      });

      document.getElementById('anki-url').addEventListener('change', (e) => LF.setSetting('anki.url', e.target.value.trim()));
      deckEl.addEventListener('change', async (e) => {
        await LF.setSetting('anki.deck', e.target.value);
        renderAnkiChoices();
      });
      modelEl.addEventListener('change', async (e) => {
        await LF.setSetting('anki.model', e.target.value);
        renderAnkiChoices();
        await loadAnkiFields(e.target.value);
      });
      document.getElementById('anki-refresh').addEventListener('click', refreshAnkiLists);
      document.getElementById('anki-test').addEventListener('click', async () => {
        setAnkiMsg('测试中…');
        try {
          const r = await LF.anki.test();
          setAnkiMsg('AnkiConnect 可用，版本 ' + r.version + '。', 'ok');
          await refreshAnkiLists();
        } catch (e) {
          setAnkiMsg('连接失败：' + (e && e.message ? e.message : e), 'warn');
        }
      });
      document.getElementById('anki-save-fields').addEventListener('click', async () => {
        const out = {};
        fieldsEl.querySelectorAll('[data-anki-field]').forEach((i) => (out[i.dataset.ankiField] = i.value));
        await LF.setSetting('anki.fields', out);
        LF.toast('字段映射已保存');
      });
      document.getElementById('anki-sync-all').addEventListener('click', async () => {
        if (!LF.anki.enabled()) return LF.toast('请先开启 AnkiConnect', 'warn');
        const btn = document.getElementById('anki-sync-all');
        btn.disabled = true;
        btn.textContent = '同步中…';
        try {
          const r = await LF.anki.syncAll((done, total) => (btn.textContent = '同步 ' + done + '/' + total + '…'));
          setAnkiMsg('同步完成：成功 ' + r.done + ' 张，失败 ' + r.failed + ' 张。', r.failed ? 'warn' : 'ok');
          LF.toast('Anki 同步完成');
        } catch (e) {
          setAnkiMsg('同步失败：' + (e && e.message ? e.message : e), 'warn');
        } finally {
          btn.disabled = false;
          btn.textContent = '同步未发送卡片';
        }
      });

      document.getElementById('anki-preview-import').addEventListener('click', async () => {
        if (!LF.anki.enabled()) return LF.toast('请先开启 AnkiConnect', 'warn');
        const btn = document.getElementById('anki-preview-import');
        const applyBtn = document.getElementById('anki-apply-import');
        btn.disabled = true;
        btn.textContent = '扫描中…';
        previewBox.innerHTML = '<div class="lf-anki-preview">正在只读扫描 Anki 卡片状态并分析日语词形…</div>';
        try {
          const targetDecks = getSelectedImportDecks();
          const prev = await LF.anki.scanProgress(targetDecks, (p) => {
            btn.textContent = '扫描 ' + p.percent + '%';
          });
          lastImportPreview = prev;
          const sc = prev.stateCounts;
          const imp = prev.impact;
          applyBtn.disabled = imp.willUpdate === 0;
          previewBox.innerHTML =
            '<div class="lf-anki-preview">' +
            '<b>导入预览（只读扫描，尚未修改任何 Tsumugu 数据）</b>' +
            '<div class="lf-anki-preview__grid">' +
            '<div class="lf-anki-preview__cell"><b>' + prev.totalCards.toLocaleString('zh-CN') + '</b><span>扫描卡片总数（' + prev.uniqueWords.toLocaleString('zh-CN') + ' 唯一词 · 合并重复 ' + prev.duplicateWords.toLocaleString('zh-CN') + '）</span></div>' +
            '<div class="lf-anki-preview__cell"><b style="color:var(--lf-teal)">' + imp.toKnown.toLocaleString('zh-CN') + '</b><span>预计标为「已掌握」</span></div>' +
            '<div class="lf-anki-preview__cell"><b style="color:var(--lf-orange)">' + imp.toLearning.toLocaleString('zh-CN') + '</b><span>预计标为「学习中」</span></div>' +
            '<div class="lf-anki-preview__cell"><b>' + imp.skippedByRule.toLocaleString('zh-CN') + '</b><span>按规则跳过（含未学新卡 ' + sc.new.toLocaleString('zh-CN') + '）</span></div>' +
            '</div>' +
            '<div>Anki 卡片状态分布：新卡片 <b>' + sc.new + '</b> · 学习中 <b>' + sc.learning + '</b> · 重学 <b>' + sc.relearning + '</b> · 年轻复习 <b>' + sc.young + '</b> · 成熟(≥' + prev.rules.matureDays + '天) <b>' + sc.mature + '</b> · 暂停 <b>' + sc.suspended + '</b> · 埋藏 <b>' + sc.buried + '</b></div>' +
            '<div style="margin-top:4px">受保护跳过：手动标记 <b>' + imp.protectedManual + '</b> · 本地复习卡片 <b>' + imp.protectedCard + '</b> · 历史未标来源 <b>' + imp.protectedLegacy + '</b> · 无变化 <b>' + imp.unchanged + '</b></div>' +
            (imp.samplesKnown.length ? '<div style="margin-top:4px;color:var(--lf-muted)">已掌握示例：' + esc(imp.samplesKnown.join('、')) + '</div>' : '') +
            (imp.samplesLearning.length ? '<div style="margin-top:2px;color:var(--lf-muted)">学习中示例：' + esc(imp.samplesLearning.join('、')) + '</div>' : '') +
            '</div>';
        } catch (e) {
          previewBox.innerHTML = '<div class="lf-anki-preview" style="border-color:rgba(217,83,74,.45)">扫描失败：' + esc(e && e.message ? e.message : String(e)) + '</div>';
        } finally {
          btn.disabled = false;
          btn.textContent = '扫描并预览导入';
        }
      });

      document.getElementById('anki-apply-import').addEventListener('click', async () => {
        if (!lastImportPreview) return;
        const ok = await LF.ui.confirm(
          '确认按预览规则导入？',
          '将更新 ' + lastImportPreview.impact.willUpdate + ' 个词（已掌握 ' + lastImportPreview.impact.toKnown + ' · 学习中 ' + lastImportPreview.impact.toLearning + '）。导入前会自动保存一份本地状态快照以支持撤销。',
          '确认导入'
        );
        if (!ok) return;
        const btn = document.getElementById('anki-apply-import');
        btn.disabled = true;
        btn.textContent = '写入中…';
        try {
          const r = await LF.anki.executeImport(lastImportPreview);
          lastImportPreview = null;
          LF.toast('已导入 ' + r.words + ' 个词（已掌握 ' + r.toKnown + ' · 学习中 ' + r.toLearning + '）');
          previewBox.innerHTML = '<div class="lf-anki-preview" style="border-color:rgba(98,187,140,.45)">导入完成：共更新 <b>' + r.words + '</b> 个词（已掌握 ' + r.toKnown + ' · 学习中 ' + r.toLearning + ' · 忽略 ' + r.toIgnored + '）。已自动保存变更前状态快照，可随时在「数据与恢复」撤销。</div>';
        } catch (e) {
          LF.toast('导入失败：' + (e && e.message ? e.message : e), 'warn');
        } finally {
          btn.textContent = '确认按规则导入';
        }
      });

      document.getElementById('anki-preview-reconcile').addEventListener('click', async () => {
        if (!LF.anki.enabled()) return LF.toast('请先开启 AnkiConnect', 'warn');
        const btn = document.getElementById('anki-preview-reconcile');
        btn.disabled = true;
        btn.textContent = '对账中…';
        previewBox.innerHTML = '<div class="lf-anki-preview">正在对比当前 Tsumugu 词汇状态与 Anki 卡片真实进度…</div>';
        try {
          const rec = await LF.anki.previewReconcile(getSelectedImportDecks());
          lastReconcilePreview = rec;
          const sm = rec.summary;
          previewBox.innerHTML =
            '<div class="lf-anki-preview">' +
            '<b>异常导入状态安全对账预览（尚未修改任何数据）</b>' +
            '<div class="lf-anki-preview__grid">' +
            '<div class="lf-anki-preview__cell"><b style="color:var(--lf-pink)">' + sm.revertToUnknown.toLocaleString('zh-CN') + '</b><span>Anki 实际为未学新卡 → 恢复为「未知」</span></div>' +
            '<div class="lf-anki-preview__cell"><b style="color:var(--lf-orange)">' + sm.downgradeToLearning.toLocaleString('zh-CN') + '</b><span>Anki 实际为学习中/年轻卡 → 调整为「学习中」</span></div>' +
            '<div class="lf-anki-preview__cell"><b style="color:var(--lf-teal)">' + sm.keepKnown.toLocaleString('zh-CN') + '</b><span>Anki 确为成熟卡 → 保持「已掌握」</span></div>' +
            '<div class="lf-anki-preview__cell"><b>' + (sm.protectedManual + sm.protectedCard + sm.untouchedOutsideDeck).toLocaleString('zh-CN') + '</b><span>受保护不变（手动/本地卡/牌组外）</span></div>' +
            '</div>' +
            (sm.legacyAffected > 0
              ? '<div style="color:var(--lf-orange);margin-bottom:6px">说明：其中 ' + sm.legacyAffected.toLocaleString('zh-CN') + ' 个词由旧版本写入且未记录来源字段，无法自动区分其中是否有你此前手动标记的词。强烈建议先点击下方「先导出备份 JSON」，执行时也会自动保留本地一键撤销快照。</div>'
              : '') +
            (sm.samplesRevert.length ? '<div style="color:var(--lf-muted)">将恢复为未知示例：' + esc(sm.samplesRevert.join('、')) + '</div>' : '') +
            '<div class="lf-row" style="margin-top:10px;flex-wrap:wrap">' +
            '<button type="button" class="lf-btn lf-btn--sm" id="reconcile-backup">先导出完整备份 JSON</button>' +
            '<button type="button" class="lf-btn lf-btn--sm lf-btn--primary" id="reconcile-apply"' + (rec.actions.length ? '' : ' disabled') + '>确认应用纠正（' + rec.actions.length + ' 项）</button>' +
            '</div></div>';
          document.getElementById('reconcile-backup').addEventListener('click', (ev) => exportJsonData(ev.currentTarget));
          document.getElementById('reconcile-apply').addEventListener('click', async () => {
            if (!lastReconcilePreview || !lastReconcilePreview.actions.length) return;
            const ok = await LF.ui.confirm(
              '确认纠正 ' + lastReconcilePreview.actions.length + ' 个异常词汇状态？',
              '恢复为未知：' + sm.revertToUnknown + ' 个；调整为学习中：' + sm.downgradeToLearning + ' 个。不会删除任何复习卡片或手动标记；操作前会自动保存一键撤销快照。',
              '确认纠正'
            );
            if (!ok) return;
            const res = await LF.anki.applyReconcile(lastReconcilePreview);
            lastReconcilePreview = null;
            LF.toast('已安全纠正 ' + res.changed + ' 个词汇状态');
            previewBox.innerHTML = '<div class="lf-anki-preview" style="border-color:rgba(98,187,140,.45)">纠正完成：已更新 <b>' + res.changed + '</b> 个词。如需撤回，请前往「数据与恢复」点击「恢复最近一次状态快照」。</div>';
          });
        } catch (e) {
          previewBox.innerHTML = '<div class="lf-anki-preview" style="border-color:rgba(217,83,74,.45)">对账失败：' + esc(e && e.message ? e.message : String(e)) + '</div>';
        } finally {
          btn.disabled = false;
          btn.textContent = '核对并纠正异常已掌握状态';
        }
      });

      if (LF.anki.enabled()) refreshAnkiLists();
      else renderFields(['Expression', 'Reading', 'Meaning', 'Sentence', 'Audio', 'Image'], ak.fields || {});
      if (savedScroll) restoreScrollPos(savedScroll);
      return;
    }

    if (activeCat === 'review') {
      const rv = s.review || {};
      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">复习间隔（FSRS-5 算法）</h3>' +
        '<button type="button" class="lf-btn lf-btn--sm lf-btn--primary" id="open-review">前往复习（待复习 ' + LF.dueCount() + '）</button></div>' +
        field('每日新卡上限', '每天最多从新卡池加入队列的新卡片数量。', range('review.dailyNewLimit', rv.dailyNewLimit != null ? rv.dailyNewLimit : 20, 5, 100, 5, '张')) +
        field('每日复习上限', '每天最多排入的到期复习卡片数。', range('review.dailyReviewLimit', rv.dailyReviewLimit != null ? rv.dailyReviewLimit : 100, 20, 500, 10, '张')) +
        field('希望记住的比例', '推荐 90%。设得越高，复习越频繁。', range('review.requestRetention', rv.requestRetention || 0.9, 0.8, 0.97, 0.01, '%', (x) => Math.round(Number(x) * 100) + '%')) +
        '</section>';
      bindGenericControls(paneEl);
      document.getElementById('open-review').addEventListener('click', () => openTab('../review/index.html'));
      return;
    }

    if (activeCat === 'web') {
      const w = s.web || {};
      const list = await LF.sites.list();
      const everywhere = list.includes(LF.sites.ALL);
      const siteRows = list.filter((p) => p !== LF.sites.ALL).map((p) =>
        field(esc(p.replace(/^https?:\/\//, '').replace(/\/\*$/, '')), '', '<button type="button" class="lf-btn lf-btn--sm" data-site-remove="' + esc(p) + '">停用</button>')).join('');
      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">在哪些网站使用</h3></div>' +
        '<p class="lf-field__hint" style="margin:0 0 10px">YouTube 默认开启。想在其他视频网站使用，打开那个网站，再从 Tsumugu 菜单里点「在这个网站使用」。</p>' +
        siteRows +
        field('所有网站', '在每个网站都自动准备好字幕功能。Chrome 会请你允许访问所有网站。',
          '<label class="lf-switch"><input type="checkbox" id="sites-all"' + (everywhere ? ' checked' : '') + '><span class="lf-switch__track"></span></label>') +
        '</section>' +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">标注日语网页</h3></div>' +
        field('开启网页标注', '在日语网页上按 Alt+W，或从 Tsumugu 菜单、右键菜单开启；再按一次恢复原样。', toggle('web.readerEnabled', w.readerEnabled !== false)) +
        field('显示学习状态下划线', '颜色和样式跟字幕一样，可在「学习状态」里调整。', toggle('web.underline', w.underline !== false)) +
        field('悬停查词', '鼠标停在网页单词上时显示释义。', toggle('web.hoverLookup', w.hoverLookup !== false)) +
        '<p class="lf-field__hint" style="margin:12px 0 0">也可以在任意网页选中日语，再右键用 Tsumugu 查询或制卡。</p>' +
        '</section>';
      bindGenericControls(paneEl);
      paneEl.querySelectorAll('[data-site-remove]').forEach((b) => b.addEventListener('click', async () => {
        await LF.sites.remove(b.dataset.siteRemove);
        renderPane(true);
      }));
      document.getElementById('sites-all').addEventListener('change', async (e) => {
        if (!e.target.checked) await LF.sites.remove(LF.sites.ALL);
        else if (!(await LF.sites.add(LF.sites.ALL))) LF.toast('没有获得允许，未开启', 'warn');
        renderPane(true);
      });
      return;
    }

    if (activeCat === 'data') {
      const audit = LF.auditStatuses ? LF.auditStatuses() : { totalMarked: 0, byStatus: { KNOWN: 0, LEARNING: 0, IGNORED: 0 }, bySource: { manual: 0, card: 0, anki: 0, legacy: 0 }, suspiciousLegacyBatches: [] };
      const snap = LF.getStatusBackup ? await LF.getStatusBackup() : null;
      paneEl.innerHTML =
        headHtml +
        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">本机学习数据概览</h3><span class="lf-card__hint">全部保存在本地浏览器中</span></div>' +
        '<div class="lf-grid lf-grid--4" style="margin-bottom:14px">' +
        '<div class="lf-stat"><div class="lf-stat__label">已掌握</div><div class="lf-stat__value" style="color:var(--lf-teal)">' + audit.byStatus.KNOWN.toLocaleString('zh-CN') + '</div></div>' +
        '<div class="lf-stat"><div class="lf-stat__label">学习中</div><div class="lf-stat__value" style="color:var(--lf-orange)">' + audit.byStatus.LEARNING.toLocaleString('zh-CN') + '</div></div>' +
        '<div class="lf-stat"><div class="lf-stat__label">复习卡片</div><div class="lf-stat__value">' + LF.data.cards.length.toLocaleString('zh-CN') + '</div></div>' +
        '<div class="lf-stat"><div class="lf-stat__label">待复习</div><div class="lf-stat__value lf-grad-text">' + LF.dueCount().toLocaleString('zh-CN') + '</div></div>' +
        '</div>' +
        '<div class="lf-row" style="flex-wrap:wrap">' +
        '<button type="button" class="lf-btn lf-btn--primary" id="export">' + LF.ui.rawIcon('download') + '<span>导出学习数据 JSON</span></button>' +
        '<button type="button" class="lf-btn" id="import">' + LF.ui.rawIcon('upload') + '<span>从备份 JSON 恢复</span></button>' +
        '</div>' +
        '<p class="lf-field__hint" style="margin-top:12px"><b>备份范围说明</b>：JSON 备份包含设置、单词状态、复习卡片、个人笔记、关联视频截图与原声音频（<code>tsumugu-card-media</code>）、自定义释义、复习日志、已缓存站点字幕（<code>lf.siteSubs</code>）与最近状态快照（<code>lf.statusBackup</code>）；<b>不包含</b> IndexedDB 中已导入的 Yomitan 词典 ZIP（体积较大，请单独保留原始 ZIP 文件）。</p>' +
        '</section>' +

        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">词汇状态来源核查与安全恢复</h3><span class="lf-card__hint">不擅自覆盖历史数据</span></div>' +
        '<p class="lf-field__hint" style="margin:0 0 10px">当前来源统计：手动标记 <b>' + audit.bySource.manual + '</b> · 制卡/复习 <b>' + audit.bySource.card + '</b> · Anki 导入 <b>' + audit.bySource.anki + '</b> · 历史未记录来源 <b>' + audit.bySource.legacy + '</b>。</p>' +
        (audit.suspiciousLegacyBatches.length
          ? '<div class="lf-anki-preview" style="margin-top:0;margin-bottom:12px">' +
            '<b>检测到疑似旧版批量导入记录</b><div style="margin-top:4px">旧版本（v1.4.x 及以前）未记录状态来源，因此无法 100% 保证区分旧版手动标记与批量导入。但系统检测到以下在同一毫秒内批量写入、无自定义释义且无对应卡片的「已掌握」词批次；建议优先在「制卡与 Anki → 核对并纠正异常已掌握状态」中连接 Anki 精确对账，或先导出备份后再选择性回滚：</div>' +
            audit.suspiciousLegacyBatches.slice(0, 3).map((b) =>
              '<div class="lf-row" style="justify-content:space-between;flex-wrap:wrap;margin-top:8px;padding-top:8px;border-top:1px solid var(--lf-line)">' +
              '<span>' + new Date(b.updated).toLocaleString('zh-CN') + ' · <b>' + b.count.toLocaleString('zh-CN') + '</b> 个词（如 ' + esc(b.samples.slice(0, 5).join('、')) + '）</span>' +
              '<button type="button" class="lf-btn lf-btn--sm" data-revert-batch="' + b.updated + '">仅撤销此批次</button></div>'
            ).join('') +
            '</div>'
          : '') +
        '<div class="lf-row" style="flex-wrap:wrap">' +
        (snap
          ? '<button type="button" class="lf-btn lf-btn--soft" id="restore-snap">恢复最近一次状态快照（' + new Date(snap.savedAt).toLocaleString('zh-CN') + ' · ' + snap.count + ' 词）</button>'
          : '<span class="lf-field__hint">暂无本地批量变更快照（执行 Anki 导入或状态纠正前会自动生成）。</span>') +
        '</div></section>' +

        '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">危险操作</h3><span class="lf-card__hint">不可逆操作均需二次确认</span></div>' +
        '<div class="lf-row" style="flex-wrap:wrap">' +
        '<button type="button" class="lf-btn lf-btn--danger" id="reset-statuses">清空全部单词状态</button>' +
        '<button type="button" class="lf-btn lf-btn--danger" id="reset-cards">清空全部卡片与媒体</button>' +
        '<button type="button" class="lf-btn lf-btn--ghost" id="reset-settings">恢复默认设置</button>' +
        '</div></section>';

      document.getElementById('export').addEventListener('click', (e) => exportJsonData(e.currentTarget));
      document.getElementById('import').addEventListener('click', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = () => {
          const f = input.files[0];
          if (!f) return;
          const r = new FileReader();
          r.onload = async () => {
            try {
              const d = JSON.parse(String(r.result));
              // Detect suspected legacy bulk-marked KNOWN statuses (e.g. 10,321 words in 1ms without source)
              const stObj = d && d.statuses && typeof d.statuses === 'object' ? d.statuses : {};
              const tsBuckets = new Map();
              Object.keys(stObj).forEach((k) => {
                const rec = stObj[k];
                if (rec && rec.status === 'KNOWN' && !rec.source && rec.updated) {
                  const arr = tsBuckets.get(rec.updated) || [];
                  arr.push(k);
                  tsBuckets.set(rec.updated, arr);
                }
              });
              const suspiciousKeys = [];
              tsBuckets.forEach((arr) => { if (arr.length >= 50) suspiciousKeys.push.apply(suspiciousKeys, arr); });

              if (suspiciousKeys.length >= 50) {
                const choice = await new Promise((resolve) => {
                  const back = document.createElement('div');
                  back.className = 'lf-modal-back';
                  const samples = suspiciousKeys.slice(0, 6).map((k) => k.replace(/^[a-z]+:/, '')).join('、');
                  back.innerHTML =
                    '<div class="lf-modal" style="width:min(520px,92vw)">' +
                    '<h3>检测到疑似旧版批量误标词汇状态</h3>' +
                    '<p>该备份包含 <b>' + suspiciousKeys.length.toLocaleString('zh-CN') + '</b> 个在同一毫秒内批量写入、无来源记录的「已掌握」词（如：' + esc(samples) + '）。这通常是旧版 Anki 导入将未学新卡全部标为已掌握导致的。</p>' +
                    '<p>建议跳过这些疑似误标的词态（保留你的设置、复习卡片、截图音频与正常标记），恢复后再直接从 Anki 精确导入真实学习进度。</p>' +
                    '<div class="lf-row" style="justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:14px">' +
                    '<button type="button" class="lf-btn lf-btn--ghost" data-act="cancel">取消</button>' +
                    '<button type="button" class="lf-btn" data-act="keep">保留原状态恢复</button>' +
                    '<button type="button" class="lf-btn lf-btn--primary" data-act="clean">跳过疑似误标并恢复（推荐）</button>' +
                    '</div></div>';
                  const finish = (v) => { back.remove(); resolve(v); };
                  back.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => finish(b.dataset.act)));
                  back.addEventListener('mousedown', (ev) => { if (ev.target === back) finish('cancel'); });
                  document.body.appendChild(back);
                });
                if (choice === 'cancel') return;
                if (choice === 'clean') {
                  const cleaned = Object.assign({}, d, { statuses: Object.assign({}, stObj) });
                  const cardKeys = new Set((Array.isArray(d.cards) ? d.cards : []).map((c) => c && c.key).filter(Boolean));
                  suspiciousKeys.forEach((k) => { if (!cardKeys.has(k)) delete cleaned.statuses[k]; });
                  await LF.importBackupData(cleaned);
                  LF.toast('已安全恢复备份并跳过 ' + suspiciousKeys.length + ' 条疑似误标状态，正在刷新…');
                  setTimeout(() => location.reload(), 800);
                  return;
                }
              }
              await LF.importBackupData(d);
              LF.toast('导入成功，正在刷新…');
              setTimeout(() => location.reload(), 700);
            } catch (e) {
              LF.toast('导入失败：' + (e && e.message ? e.message : e), 'warn');
            }
          };
          r.readAsText(f);
        };
        input.click();
      });

      paneEl.querySelectorAll('[data-revert-batch]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ts = Number(btn.dataset.revertBatch);
          const ok = await LF.ui.confirm('撤销该疑似批量导入批次？', '仅恢复该同一毫秒批次中无卡片、无手动来源的词为未知；操作前会自动保存本地一键撤销快照，且不会影响你的复习卡片。', '确认撤销');
          if (!ok) return;
          const res = await LF.revertLegacyBulkBatch(ts);
          if (res.ok) {
            LF.toast('已恢复 ' + res.reverted + ' 个词为未知');
            await renderPane(true);
          } else {
            LF.toast(res.error || '操作未执行', 'warn');
          }
        });
      });

      const restoreBtn = document.getElementById('restore-snap');
      if (restoreBtn) {
        restoreBtn.addEventListener('click', async () => {
          const ok = await LF.ui.confirm('恢复最近一次状态快照？', '将把当前单词学习状态回退至最近一次批量操作之前的状态。', '确认恢复');
          if (!ok) return;
          const r = await LF.restoreStatusBackup();
          if (r.ok) {
            LF.toast('已恢复状态快照（' + r.count + ' 个记录）');
            await renderPane(true);
          } else LF.toast(r.error || '恢复失败', 'warn');
        });
      }

      document.getElementById('reset-statuses').addEventListener('click', async () => {
        if (!(await LF.ui.confirm('清空全部单词状态？', '所有「学习中 / 已掌握 / 忽略」将回到未知。卡片不会被删除，操作前会保留本地快照。', '清空'))) return;
        if (LF.saveStatusBackup) await LF.saveStatusBackup('clear-statuses');
        LF.data.statuses = {};
        await LF.save('statuses');
        LF.toast('单词状态已清空');
        await renderPane(true);
      });
      document.getElementById('reset-cards').addEventListener('click', async () => {
        if (!(await LF.ui.confirm('清空所有卡片？', '这会删除全部复习卡片、复习进度及关联的截图与原声音频，无法撤销。', '清空卡片'))) return;
        await LF.clearCards();
        LF.toast('卡片及关联媒体已清空');
        await renderPane(true);
      });
      document.getElementById('reset-settings').addEventListener('click', async () => {
        if (!(await LF.ui.confirm('恢复默认设置？', '外观、字幕、状态样式、练习方式、词典与 Anki 配置将恢复默认值（学习记录不会删除）。', '恢复默认'))) return;
        LF.data.settings = JSON.parse(JSON.stringify(LF.DEFAULT_SETTINGS));
        await LF.save('settings');
        LF.applyTheme();
        LF.toast('设置已恢复默认');
        await renderPane(true);
      });
      if (savedScroll) restoreScrollPos(savedScroll);
      return;
    }

    /* about */
    paneEl.innerHTML =
      headHtml +
      '<section class="lf-card">' +
      '<div class="lf-about-hero">' +
      '<div class="lf-about-logo">' + LF.ui.brandMark(64) + '</div>' +
      '<div><h3 class="lf-card__title" style="font-size:18px">Tsumugu 紡ぐ <span class="lf-pill" style="margin-left:6px">v' + esc(LF.VERSION) + '</span></h3>' +
      '<div class="lf-about-tagline">日常の中で、言葉を紡ぐ。</div></div></div>' +
      '<p class="lf-settings-about">看日语视频时，点一下字幕就能查词，还能制卡和复习。</p>' +
      '<div class="lf-row" style="margin-top:12px"><a class="lf-btn lf-btn--sm" href="../../index.html">重新打开使用引导</a></div>' +
      '</section>' +
      '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">隐私</h3></div>' +
      '<p class="lf-settings-about">学习记录、词典、卡片和设置都保存在这台电脑的浏览器里。Tsumugu 没有账号，也不收集你的数据。</p>' +
      '<p class="lf-settings-about" style="margin-top:6px">只有这些时候会联网：本机没有某个词的录音时，把这个词发给 Wiktionary 查找发音（如果你开启了 Jisho.org 或自己填写了音频地址，也会发给它们）；看 YouTube 时读取当前视频的字幕；你主动下载词典或发音时。开启 Anki 后，卡片会发给这台电脑上的 Anki。<a href="https://github.com/Aisokuzou/Tsumugu-extension/blob/main/PRIVACY.md" target="_blank" rel="noopener">查看隐私政策</a></p>' +
      '</section>' +
      '<section class="lf-card"><div class="lf-card__head"><h3 class="lf-card__title">授权与致谢</h3></div>' +
      '<p class="lf-settings-about">示例视频《門倉百合子 — 司書の仕事とウィキペディア》来自 Wikimedia Foundation（<a href="https://commons.wikimedia.org/wiki/File:WP25Yuriko.webm" target="_blank" rel="noopener">WP25Yuriko.webm</a>），按 <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> 使用，画面已压缩，中文字幕由 Tsumugu 添加。</p>' +
      '<p class="lf-settings-about" style="margin-top:6px">可下载的真人发音来自 <a href="https://www.tofugu.com" target="_blank" rel="noopener">Tofugu</a> 和 <a href="https://www.wanikani.com" target="_blank" rel="noopener">WaniKani</a>，按 <b>CC BY-SA 4.0</b> 使用。</p>' +
      '<p class="lf-settings-about" style="margin-top:6px">日语分词使用 Kuromoji 和 IPADIC，复习安排使用 FSRS。<a href="../../LICENSES.txt" target="_blank">查看全部授权说明</a></p>' +
      '</section>';
    if (savedScroll) restoreScrollPos(savedScroll);
  }

  window.addEventListener('hashchange', () => {
    const next = initialCategory();
    if (next !== activeCat) {
      activeCat = next;
      renderNav();
      renderPane();
    }
  });

  renderNav();
  await renderPane();
})();
