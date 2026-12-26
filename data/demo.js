/* Real Japanese sample learning video & external watch entry points for Tsumugu (v1.7).
   - Built-in real sample video: "WP25Yuriko.webm" (480p VP9+Opus, 50.8s, 3.5 MB)
     Speaker: 門倉百合子 (Yuriko Kadokura), genuine native Japanese speech.
     Source: https://commons.wikimedia.org/wiki/File:WP25Yuriko.webm
     Subtitles: https://commons.wikimedia.org/wiki/TimedText:WP25Yuriko.webm.ja.srt
     License: Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)
     Author/Attribution: Wikimedia Foundation (Wikipedia 25th Anniversary).
   - ZERO mechanical TTS, ZERO fictional animation, ZERO unlicensed commercial footage. */
(function (root) {
  root.LF_DEMOS = [
    {
      id: 'wp25-yuriko',
      lang: 'ja',
      title: '門倉百合子 — 司書の仕事とウィキペディア',
      get subtitle() { return LF.t('51 秒 · 日语原声 · 双语字幕'); },
      get desc() { return LF.t('图书馆员门仓百合子讲述工作与写作体验，附双语字幕，可直接体验查词、音调、逐句循环与制卡。'); },
      video: '../../data/samples/wp25-yuriko.webm',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:WP25Yuriko.webm',
      license: 'CC BY-SA 4.0 · Wikimedia Foundation',
      duration: 50.78,
      lines: [
        { start: 0.0, end: 3.2, text: '司書の仕事というのは、時間と空間を超えて', get translation() { return LF.t('图书馆员这份工作，是跨越时间与空间，'); } },
        { start: 3.2, end: 7.766, text: '人と人をつなげる仕事だと思うんですね。', get translation() { return LF.t('将人与人连接起来的工作，我是这么认为的。'); } },
        { start: 7.766, end: 10.766, text: 'こんにちは、私は門倉百合子です。', get translation() { return LF.t('大家好，我是门仓百合子。'); } },
        { start: 11.1, end: 15.0, text: '父がね、私の父はもうとっくに亡くなりましたけども、', get translation() { return LF.t('我的父亲呢，虽然早已去世很久了，'); } },
        { start: 15.0, end: 18.5, text: '戦争に行ったんですね、兵隊になって。', get translation() { return LF.t('他曾经当兵上过战场。'); } },
        { start: 18.5, end: 21.0, text: 'この『迷路』という小説の中には、', get translation() { return LF.t('在这部名为《迷路》的小说里，'); } },
        { start: 21.0, end: 24.666, text: '中国の戦場の場面が出てくるんです。', get translation() { return LF.t('出现了中国战场的场景。'); } },
        { start: 24.666, end: 27.0, text: 'それで野上弥生子はとても有名な作家なので、', get translation() { return LF.t('因为野上弥生子是非常著名的作家，'); } },
        { start: 27.0, end: 28.366, text: '作家の記事はあったんですけど、', get translation() { return LF.t('所以关于作家本人的词条早就有了，'); } },
        { start: 28.366, end: 34.0, text: '作品の記事はなかったので、書いてみようと思って、', get translation() { return LF.t('但关于这部作品的词条还没有，于是我想试着写一写，'); } },
        { start: 34.0, end: 35.366, text: '書いてみました。', get translation() { return LF.t('就动手写了下来。'); } },
        { start: 35.366, end: 40.0, text: 'ウィキペディアを始めて、考え方が変わったということは', get translation() { return LF.t('开始参与维基百科之后，要说想法有什么改变的话，'); } },
        { start: 40.0, end: 42.0, text: '変わったというよりも、なんか', get translation() { return LF.t('与其说是改变了，不如说更像是'); } },
        { start: 42.0, end: 43.233, text: '知らない世界が広がったというかね。', get translation() { return LF.t('一个未曾了解的世界在眼前展开了吧。'); } },
        { start: 43.233, end: 46.0, text: '私はウィキペディアを書くことで', get translation() { return LF.t('通过撰写维基百科词条，'); } },
        { start: 46.0, end: 48.166, text: 'とにかく自分の頭を使うようになった。', get translation() { return LF.t('我变得真正开始独立用自己的头脑思考了。'); } }
      ]
    }
  ];

  root.LF_REAL_VIDEOS = [
    {
      id: 'yt-kyoto-vlog',
      get title() { return LF.t('京都旅行 Vlog'); },
      get desc() { return LF.t('日语日常口语与完整字幕，适合在 YouTube 体验字幕分词、查词、逐句循环与制卡。'); },
      url: 'https://www.youtube.com/watch?v=YyBOEGdzFAU',
      source: 'YouTube'
    },
    {
      id: 'yt-ja-cc-search',
      get title() { return LF.t('浏览带字幕的日语日常会话视频'); },
      get desc() { return LF.t('前往 YouTube 官方检索带日语字幕（CC）的日常对话与 Vlog 视频，打开任意视频即可启动 Tsumugu 浮层。'); },
      url: 'https://www.youtube.com/results?search_query=%E6%97%A5%E6%9C%AC%E8%AA%9E+%E6%97%A5%E5%B8%B8%E4%BC%9A%E8%A9%B1&sp=EgIoAQ%253D%253D',
      get source() { return LF.t('YouTube 官方字幕筛选页'); }
    }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
