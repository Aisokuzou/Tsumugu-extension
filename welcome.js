(async function () {
  await LF.load();
  LF.applyTheme();
  document.querySelector('main').hidden = false;
  const lang = document.getElementById('lang');
  lang.innerHTML = LF.UI_LANGS.map(([id, name]) => '<option value="' + id + '"' + (id === LF.uiLang ? ' selected' : '') + '>' + name + '</option>').join('');
  lang.addEventListener('change', () => LF.setSetting('uiLang', lang.value));
  document.getElementById('brand-mark').innerHTML = LF.ui.brandMark(52);

  /* The dictionary in the language of the interface comes first. Japanese–English is chosen for everyone. */
  const english = LF.uiLang === 'en';
  const PICKS = [
    { id: 'wty-ja-zh', name: LF.t('日汉词典'), about: LF.t('用中文解释日语单词。来自维基词典。'), on: !english },
    { id: 'kanjium-pitch', name: LF.t('音调'), about: LF.t('显示单词的声调。比如「橋」和「箸」都读はし，声调不同。'), on: true },
    { id: 'tofugu-voice', name: LF.t('真人发音'), about: LF.t('日语母语者录制的 6300 多个常用词，制卡时会放进卡片。来自 Tofugu / WaniKani。'), on: true },
    { id: 'jmdict-en', name: LF.t('日英词典'), about: LF.t('收词更多，用英文解释。'), on: true }
  ].map((p) => ({ ...p, item: LF.dictManager.RECOMMENDED.find((x) => x.id === p.id) }));
  if (english) PICKS.unshift(PICKS.pop(), ...PICKS.splice(1, 2));

  const box = document.getElementById('picks');
  const go = document.getElementById('download');
  const cancel = document.getElementById('cancel');
  const total = document.getElementById('total');
  box.innerHTML = PICKS.map((p) =>
    '<label class="wf-pick" data-pick="' + p.id + '"><input type="checkbox"' + (p.on ? ' checked' : '') + '><b>' + p.name + '</b><span>' + p.item.sizeLabel + '</span><small>' + p.about + '</small></label>'
  ).join('');
  const row = (p) => box.querySelector('[data-pick="' + p.id + '"]');
  const say = (p, text, state) => {
    row(p).querySelector('span').textContent = text;
    row(p).classList.toggle('is-done', state === 'done');
    row(p).classList.toggle('is-bad', state === 'bad');
  };
  const finish = (p) => {
    p.done = true;
    Object.assign(row(p).querySelector('input'), { checked: true, disabled: true });
    say(p, LF.t('已下载'), 'done');
  };
  for (const p of PICKS) if (await LF.dictManager.has(p.item).catch(() => false)) finish(p);

  const chosen = () => PICKS.filter((p) => !p.done && row(p).querySelector('input').checked);
  let stop = null;
  function paint() {
    const list = chosen();
    const mb = list.reduce((n, p) => n + Number(/\d+(\.\d+)?/.exec(p.item.sizeLabel)[0]), 0);
    go.disabled = !!stop || !list.length;
    cancel.hidden = !stop;
    lang.disabled = !!stop;
    total.textContent = stop ? LF.t('下载时请不要关闭这个页面') : list.length ? LF.t('共约 {0} MB', Math.round(mb)) : '';
  }
  box.addEventListener('change', paint);
  cancel.addEventListener('click', () => stop && stop.abort());

  go.addEventListener('click', async () => {
    const list = chosen();
    if (!(await LF.dictManager.askForHosts(list.flatMap((p) => p.item.downloadUrls)))) {
      LF.toast(LF.t('需要允许访问下载网站，才能下载'), 'warn');
      return;
    }
    stop = new AbortController();
    paint();
    for (const p of list) {
      if (stop.signal.aborted) break;
      try {
        await LF.dictManager.install(p.item, (s) => {
          const pct = s.total > 0 && !s.indeterminate ? ' ' + Math.floor((s.done / s.total) * 100) + '%' : '…';
          say(p, (s.importing ? LF.t('导入中') : LF.t('下载中')) + pct);
        }, stop.signal);
        finish(p);
      } catch (e) {
        if (stop.signal.aborted) say(p, LF.t('已取消'));
        else say(p, LF.t('没有成功，可以重试'), 'bad');
      }
    }
    stop = null;
    paint();
  });
  paint();
})();
