(async function () {
  await LF.load();
  LF.applyTheme();
  document.getElementById('brand-mark').innerHTML = LF.ui.brandMark(52);

  const PICKS = [
    { id: 'wty-ja-zh', name: '日汉词典', about: '用中文解释日语单词。来自维基词典。', on: true },
    { id: 'kanjium-pitch', name: '音调', about: '显示单词的声调。比如「橋」和「箸」都读はし，声调不同。', on: true },
    { id: 'tofugu-voice', name: '真人发音', about: '日语母语者录制的 6300 多个常用词，制卡时会放进卡片。来自 Tofugu / WaniKani。', on: true },
    { id: 'jmdict-en', name: '日英词典', about: '收词更多，用英文解释。', on: false }
  ].map((p) => ({ ...p, item: LF.dictManager.RECOMMENDED.find((x) => x.id === p.id) }));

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
    say(p, '已下载', 'done');
  };
  for (const p of PICKS) if (await LF.dictManager.has(p.item).catch(() => false)) finish(p);

  const chosen = () => PICKS.filter((p) => !p.done && row(p).querySelector('input').checked);
  let stop = null;
  function paint() {
    const list = chosen();
    const mb = list.reduce((n, p) => n + Number(/\d+(\.\d+)?/.exec(p.item.sizeLabel)[0]), 0);
    go.disabled = !!stop || !list.length;
    cancel.hidden = !stop;
    total.textContent = stop ? '下载时请不要关闭这个页面' : list.length ? '共约 ' + Math.round(mb) + ' MB' : '';
  }
  box.addEventListener('change', paint);
  cancel.addEventListener('click', () => stop && stop.abort());

  go.addEventListener('click', async () => {
    const list = chosen();
    if (!(await LF.dictManager.askForHosts(list.flatMap((p) => p.item.downloadUrls)))) {
      LF.toast('需要允许访问下载网站，才能下载', 'warn');
      return;
    }
    stop = new AbortController();
    paint();
    for (const p of list) {
      if (stop.signal.aborted) break;
      try {
        await LF.dictManager.install(p.item, (s) => {
          const pct = s.total > 0 && !s.indeterminate ? ' ' + Math.floor((s.done / s.total) * 100) + '%' : '…';
          say(p, (s.importing ? '导入中' : '下载中') + pct);
        }, stop.signal);
        finish(p);
      } catch (e) {
        if (stop.signal.aborted) say(p, '已取消');
        else say(p, '没有成功，可以重试', 'bad');
      }
    }
    stop = null;
    paint();
  });
  paint();
})();
