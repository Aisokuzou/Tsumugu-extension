(async function () {
  await LF.load();
  LF.applyTheme();
  const app = document.getElementById('app');
  const lang = LF.langMeta(LF.data.settings.targetLang);
  const due = LF.dueCount();
  const known = LF.knownWordCount();
  const streak = LF.streak();

  app.innerHTML =
    '<div class="pop">' +
    '<div class="pop__head">' +
    '<div class="pop__brand">' + LF.ui.brandMark(36) + '</div>' +
    '<div><div class="pop__name">Tsumugu <span class="pop__jp">紡ぐ</span></div><div class="pop__tag">日常の中で、言葉を紡ぐ。</div></div>' +
    '<div class="pop__gear"><button class="lf-btn lf-btn--icon lf-btn--ghost" id="open-settings" title="' + LF.t('设置') + '">' + LF.ui.rawIcon('settings') + '</button></div>' +
    '</div>' +

    '<section class="hero">' +
    '<div class="hero__label">' + LF.t('目标语言') + '</div>' +
    '<div class="hero__row"><div><div class="hero__lang">' + LF.t('日语') + '</div><div class="hero__native">' + LF.t('日本語 · 点一下字幕里的词就能查') + '</div></div>' +
    '</div>' +
    '<button class="lf-btn lf-btn--primary hero__cta" id="open-youtube">' + LF.ui.rawIcon('play') + '<span>' + LF.t('在 YouTube 学日语') + '</span></button>' +
    '<button class="lf-btn lf-btn--ghost hero__demo" id="open-player">' + LF.t('打开本地视频播放器') + '</button>' +
    '<div class="hero__hint">' + LF.ui.rawIcon('spark') + '<span id="site-hint">' + LF.t('打开有日语字幕的视频，会自动显示可以点词查询的字幕。') + '</span></div>' +
    '<button class="lf-btn lf-btn--sm hero__site" id="site-toggle" hidden></button>' +
    '</section>' +

    '<div class="pop__stats">' +
    '<div class="mini mini--hot"><b>' + due + '</b><span>' + LF.t('待复习卡片') + '</span></div>' +
    '<div class="mini"><b>' + known + '</b><span>' + LF.t('已掌握单词') + '</span></div>' +
    '<div class="mini"><b>' + streak + '<small style="font-size:10px;color:var(--lf-dim)"> ' + LF.t('天', streak) + '</small></b><span>' + LF.t('连续学习') + '</span></div>' +
    '</div>' +

    '<div class="pop__section">' +
    '<div class="pop__row"><div><div class="pop__rowlabel">' + LF.t('显示字幕') + '</div><div class="pop__rowhint">' + LF.t('在视频页面显示单词级字幕') + '</div></div>' +
    '<label class="lf-switch"><input type="checkbox" id="tg-subs"' + (LF.data.settings.video.showSubtitles ? ' checked' : '') + '><span class="lf-switch__track"></span></label></div>' +
    '<div class="pop__row"><div><div class="pop__rowlabel">' + LF.t('视频上的工具栏') + '</div><div class="pop__rowhint">' + LF.t('关掉后只留字幕，画面更干净') + '</div></div>' +
    '<label class="lf-switch"><input type="checkbox" id="tg-bar"' + (LF.data.settings.video.toolbar !== 'hidden' ? ' checked' : '') + '><span class="lf-switch__track"></span></label></div>' +
    '<div class="pop__row"><div><div class="pop__rowlabel">' + LF.t('整句自动暂停') + '</div><div class="pop__rowhint">' + LF.t('每句开始前停一下，看清楚再听') + '</div></div>' +
    '<label class="lf-switch"><input type="checkbox" id="tg-pause"' + (LF.data.settings.practice.stop !== 'none' ? ' checked' : '') + '><span class="lf-switch__track"></span></label></div>' +
    '</div>' +

    '<div class="quick">' +
    '<div class="quick__item" data-page="dictionary">' + LF.ui.rawIcon('book') + '<span>' + LF.t('查词典') + '</span></div>' +
    '<div class="quick__item" data-page="words">' + LF.ui.rawIcon('words') + '<span>' + LF.t('单词本') + '</span></div>' +
    '<div class="quick__item" data-page="review">' + LF.ui.rawIcon('cards') + '<span>' + LF.t('复习') + '</span></div>' +
    '<div class="quick__item" data-page="dashboard">' + LF.ui.rawIcon('chart') + '<span>' + LF.t('数据') + '</span></div>' +
    '<div class="quick__item" data-action="reader">' + LF.ui.rawIcon('spark') + '<span>' + LF.t('网页标注') + '</span></div>' +
    '</div>' +

    '<div class="pop__foot"><span>' + LF.t('v{0} · 专注日语沉浸学习', LF.VERSION) + '</span><a id="open-demo">' + LF.t('使用指引 →') + '</a></div>' +
    '</div>';

  function openPage(path, query) {
    const url = chrome.runtime.getURL('pages/' + path + '/index.html') + (query ? '?' + query : '');
    if (chrome.tabs) chrome.tabs.create({ url });
    else window.open(url, '_blank');
    window.close();
  }
  document.getElementById('open-youtube').addEventListener('click', () => {
    if (chrome.tabs) chrome.tabs.create({ url: 'https://www.youtube.com/' });
    else window.open('https://www.youtube.com/', '_blank');
    window.close();
  });
  document.getElementById('open-player').addEventListener('click', () => openPage('player'));
  document.getElementById('open-demo').addEventListener('click', () => { chrome.tabs.create({ url: chrome.runtime.getURL('index.html') }); window.close(); });
  document.getElementById('open-settings').addEventListener('click', () => openPage('settings'));
  document.querySelectorAll('.quick__item').forEach((el) => {
    el.addEventListener('click', async () => {
      if (el.dataset.action === 'reader') {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          const res = await LF.bg('lf-reader-toggle', { tabId: tab.id });
          if (!res || !res.ok) throw new Error('not allowed here');
        } catch (e) {
          LF.toast(LF.t('这个页面不能标注，换一篇日语网页试试'), 'warn');
          return;
        }
        window.close();
        return;
      }
      openPage(el.dataset.page);
    });
  });
  document.getElementById('tg-subs').addEventListener('change', async (e) => {
    await LF.setSetting('video.showSubtitles', e.target.checked);
    LF.toast(e.target.checked ? LF.t('字幕已开启') : LF.t('字幕已隐藏'));
  });
  document.getElementById('tg-bar').addEventListener('change', async (e) => {
    await LF.setSetting('video.toolbar', e.target.checked ? 'auto' : 'hidden');
    LF.toast(e.target.checked ? LF.t('工具栏已打开') : LF.t('工具栏已隐藏'));
  });
  document.getElementById('tg-pause').addEventListener('change', async (e) => {
    await LF.setSetting('practice.stop', e.target.checked ? 'start' : 'none');
    LF.toast(e.target.checked ? LF.t('每句开始前会停一下') : LF.t('已关闭自动暂停'));
  });

  /* Say whether Tsumugu runs on this tab, and let the person switch the website on or off. */
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const hint = document.getElementById('site-hint');
    const button = document.getElementById('site-toggle');
    const pattern = tab && LF.sites.patternFor(tab.url);
    if (LF.sites.isYouTube(tab && tab.url)) {
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'lf-ping' }).catch(() => null);
      hint.textContent = res && res.ok ? LF.t('YouTube 已就绪：点字幕里的词就能查。') : LF.t('打开一个日语视频，字幕会自动显示。');
    } else if (pattern) {
      const host = new URL(tab.url).hostname.replace(/^www\./, '');
      const show = async () => {
        const list = await LF.sites.list();
        const everywhere = list.includes(LF.sites.ALL);
        const on = everywhere || list.includes(pattern);
        hint.textContent = on
          ? LF.t('{0} 已开启。视频有日语字幕时，可以点词查询。', host)
          : LF.t('想在 {0} 看视频时使用？需要你先允许访问这个网站。', host);
        button.textContent = on ? LF.t('在这个网站停用') : LF.t('在这个网站使用');
        button.hidden = everywhere;
        button.onclick = async () => {
          if (on) {
            await LF.sites.remove(pattern);
            LF.toast(LF.t('已停用，刷新网页后生效'));
          } else if (!(await LF.sites.add(pattern))) {
            LF.toast(LF.t('没有获得允许，未开启'), 'warn');
          }
          show();
        };
      };
      await show();
    }
  } catch (e) {}
})();
