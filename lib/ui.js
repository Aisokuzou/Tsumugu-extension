/* Tsumugu shared UI kit: page shell, icons, word tokens, lookup card. */
(function (root) {
  'use strict';
  const LF = root.LF;
  const ui = (LF.ui = LF.ui || {});
  const esc = LF.escapeHtml;

  const ICONS = {
    logo: '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2.5 11.4c2.8-.2 5.4-2.8 9.2-4.4 3.5-1.4 7.8-.7 8.4 3.1.5 3.4-2.5 6.8-8.2 7.2-1.8.1-3.3-.2-4.4-.6" stroke="#FCEBE0" stroke-width="2.3" stroke-linecap="round"/><path d="M5.4 7.2c1.1.9 2.3 1.4 3.4 1.6" stroke="#FCEBE0" stroke-width="1.5" stroke-linecap="round"/><circle cx="17.8" cy="17.4" r="2.2" fill="#F7B8B6"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5.5v13l10-6.5-10-6.5Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9 5v14M15 5v14"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6 8 12l6 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m10 6 6 6-6 6"/></svg>',
    replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9.2a8 8 0 1 1-.4 4.3"/><path d="M4 4.6v4.8h4.8"/><path d="M10.3 9.2v5.6l4.6-2.8Z" fill="currentColor" stroke-width="1.2"/></svg>',
    loop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m16.5 3 3.5 3.5-3.5 3.5"/><path d="M4 11V9.5a3 3 0 0 1 3-3h13"/><path d="M7.5 21 4 17.5 7.5 14"/><path d="M20 13v1.5a3 3 0 0 1-3 3H4"/></svg>',
    pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 19.5l1-4.2L16.3 4.5a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5Z"/><path d="m14.3 6.5 3.2 3.2"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m4 11 8-7 8 7"/><path d="M6.5 9.5V20h11V9.5"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 20V11M12 20V5M19 20v-6"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H19"/></svg>',
    cards: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="13" height="15" rx="2.5"/><path d="M8 3h10.5A2.5 2.5 0 0 1 21 5.5V16"/></svg>',
    words: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13.5"/><path d="M4 19.5h16"/><path d="M8 8h8M8 12h5"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    volume: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3L12 5v14l-5-4.5H4v-5Z"/><path d="M16 9a4.5 4.5 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/></svg>',
    cc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 10.5a2.5 2.5 0 1 0 0 3M17 10.5a2.5 2.5 0 1 0 0 3"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.2l-1.8-5.6L4.5 10.8 10.2 9 12 3.5Z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.5V12l3 2"/></svg>',
    flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3s5 4.2 5 9a5 5 0 0 1-10 0c0-2 1-3.4 1-3.4S9 11 10.5 11c1.6 0 1-2 1.5-3.5.4-1.2 0-4.5 0-4.5Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.8h6V7M6 7l1 13h10l1-13"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>',
    external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
    target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12m0 0 4.5-4.5M12 16l-4.5-4.5"/><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/></svg>',
    folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.5A2 2 0 0 1 5 4.5h4.2l2 2.2H19a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11Z"/></svg>',
    lightning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2.5 5 13.5h5.5L10 21.5l8-11h-5.5l.5-8Z"/></svg>'
  };
  ui.icon = function (name, cls) {
    return '<span class="lf-ico ' + (cls || '') + '">' + (ICONS[name] || ICONS.spark) + '</span>';
  };
  ui.rawIcon = function (name) {
    return '<span class="lf-ico">' + (ICONS[name] || ICONS.spark) + '</span>';
  };

  const NAV = [
    { id: 'player', get label() { return LF.t('播放器'); }, icon: 'play', href: '../player/index.html' },
    { id: 'dashboard', get label() { return LF.t('数据'); }, icon: 'chart', href: '../dashboard/index.html' },
    { id: 'dictionary', get label() { return LF.t('词典'); }, icon: 'book', href: '../dictionary/index.html' },
    { id: 'words', get label() { return LF.t('单词本'); }, icon: 'words', href: '../words/index.html' },
    { id: 'review', get label() { return LF.t('复习'); }, icon: 'cards', href: '../review/index.html' },
    { id: 'settings', get label() { return LF.t('设置'); }, icon: 'settings', href: '../settings/index.html' }
  ];
  ui.NAV = NAV;

  ui.brandIconUrl = function (size) {
    const light = LF.resolvedTheme && LF.resolvedTheme() === 'light';
    if ((!size || size <= 48) && ui._brandMarks) return light ? ui._brandMarks.light : ui._brandMarks.dark;
    const file = light ? 'icons/mark-light.png' : 'icons/mark.png';
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
      return chrome.runtime.getURL(file);
    }
    const p = (typeof location !== 'undefined' && location.pathname) || '';
    return p.indexOf('/pages/') >= 0 ? '../../' + file : file;
  };
  ui.brandMark = function (size, cls) {
    const s = size || 32;
    return '<img class="lf-brand-img' + (cls ? ' ' + cls : '') + '" src="' + esc(ui.brandIconUrl(s)) + '" width="' + s + '" height="' + s + '" alt="Tsumugu">';
  };

  ui.navMarkup = function (active) {
    return (
      '<aside class="lf-rail">' +
      '<a class="lf-brand" href="../player/index.html" title="Tsumugu · 日常の中で、言葉を紡ぐ。">' +
      ui.brandMark(42) +
      '</a>' +
      '<nav class="lf-nav">' +
      NAV.map(
        (n) =>
          '<a class="lf-nav__item' +
          (n.id === active ? ' is-on' : '') +
          '" href="' +
          n.href +
          '" title="' +
          n.label +
          '">' +
          ICONS[n.icon] +
          '<span>' +
          n.label +
          '</span></a>'
      ).join('') +
      '</nav>' +
      '<div class="lf-rail__spacer"></div>' +
      '<div class="lf-rail__due" id="lf-rail-due"></div>' +
      '</aside>'
    );
  };

  ui.applyStatusStyleVars = function (el, settings) {
    if (!el || !el.style) return;
    const s = settings || LF.data.settings || {};
    const d = s.display || {};
    const def = LF.DEFAULT_SETTINGS.display.statusStyles;
    const st = Object.assign({}, def, d.statusStyles || {});
    const pick = (k, fbColor, fbMode) => {
      const item = (st[k] && typeof st[k] === 'object') ? st[k] : {};
      return {
        color: item.color || fbColor,
        mode: item.mode === 'always' || item.mode === 'hover' || item.mode === 'hidden' ? item.mode : fbMode
      };
    };
    const u = pick('UNKNOWN', def.UNKNOWN.color, 'always');
    const l = pick('LEARNING', def.LEARNING.color, 'always');
    const k = pick('KNOWN', def.KNOWN.color, 'hover');
    const ig = pick('IGNORED', def.IGNORED.color, 'hover');
    const thick = Math.max(1, Math.min(5, Number(st.underlineThickness) || 2));
    const opac = Math.max(0.15, Math.min(1, st.underlineOpacity != null ? Number(st.underlineOpacity) : 0.72));
    el.style.setProperty('--tsg-st-unknown', u.color);
    el.style.setProperty('--tsg-st-learning', l.color);
    el.style.setProperty('--tsg-st-known', k.color);
    el.style.setProperty('--tsg-st-ignored', ig.color);
    el.style.setProperty('--tsg-st-tracked', st.trackedColor || def.trackedColor);
    el.style.setProperty('--tsg-st-thickness', thick + 'px');
    el.style.setProperty('--tsg-st-opacity', String(opac));
    el.dataset.stUnknown = u.mode;
    el.dataset.stLearning = l.mode;
    el.dataset.stKnown = k.mode;
    el.dataset.stIgnored = ig.mode;
    el.dataset.stTracked = st.showTracked === false ? 'off' : 'on';
    el.dataset.stCardBadge = st.showCardBadge === false ? 'off' : 'on';
    el.dataset.stHighlight = st.highlightLearnable === false ? 'off' : 'on';
  };

  ui.applyDisplayClasses = function (el, settings) {
    const s = settings || LF.data.settings;
    const d = s.display || {};
    el.classList.toggle('lf-show-status', !!d.marks);
    el.classList.remove('lf-readings-none', 'lf-readings-all', 'lf-readings-hover', 'lf-readings-unknown');
    const mode = d.furigana || 'unknown';
    el.classList.add('lf-readings-' + (mode === 'all' ? 'all' : mode === 'hover' ? 'hover' : mode === 'none' ? 'none' : 'unknown'));
    el.classList.toggle('lf-tint-words', !!d.tintWords);
    el.classList.toggle('lf-show-trans-unknown', d.glosses === 'unknown');
    el.classList.toggle('lf-show-trans-hover', d.glosses === 'hover');
    ui.applyStatusStyleVars(el, s);
  };

  ui.tokenEl = function (tok, lang) {
    const el = document.createElement('span');
    el.className = 'lf-token';
    if (!tok.isWord) el.classList.add('lf-token--punct');
    else if (tok.grammar) el.classList.add('lf-token--grammar');
    if (tok.isWord && !tok.grammar) {
      el.dataset.status = tok.status || LF.STATUS.UNKNOWN;
      el.dataset.key = tok.key || '';
      if (tok.tracked) el.dataset.tracked = '1';
      if (tok.hasCard || (tok.key && LF.hasCardFor && LF.hasCardFor(tok.key))) el.dataset.hasCard = '1';
      if (typeof tok.freq === 'number') el.dataset.freq = String(tok.freq);
      if (tok.recommended) el.classList.add('lf-token--recommended');
    }
    const s = document.createElement('span');
    s.className = 'lf-surface';
    s.textContent = tok.surface;
    el.appendChild(s);
    const dispRead = tok.surfaceReading || tok.reading;
    if (dispRead && dispRead !== tok.surface && !tok.grammar && LF.isCJK(lang)) {
      const rd = document.createElement('span');
      rd.className = 'lf-reading';
      rd.textContent = dispRead;
      el.appendChild(rd);
    }
    if (tok.meaning) {
      const tr = document.createElement('span');
      tr.className = 'lf-trans';
      tr.textContent = tok.meaning;
      el.appendChild(tr);
    }
    el._lfToken = tok;
    return el;
  };

  ui.renderLine = function (el, tokens, lang, opts) {
    const o = opts || {};
    const recommended = !!(o.markRecommended && LF.isRecommended(tokens, o.text));
    el.innerHTML = '';
    el.classList.add('lf-line');
    el.dataset.lang = lang || '';
    tokens.forEach((t) => {
      if (t.space) el.appendChild(document.createTextNode(' '));
      const te = ui.tokenEl(t, lang);
      if (recommended && t.isWord && t.status === LF.STATUS.UNKNOWN && !t.grammar) {
        te.classList.add('lf-token--recommended');
        t.recommended = true;
      }
      el.appendChild(te);
    });
    return el;
  };

  /* The subtitle look as CSS variables, for the website overlay, the player and the preview. */
  ui.applyLook = function (el, box, look) {
    const set = (name, value) => el.style.setProperty(name, String(value));
    set('--lf-scale', look.size);
    set('--lf-sec-scale', look.translationSize);
    set('--lf-max-w', look.width + '%');
    set('--lf-sub-color', look.color);
    set('--lf-sec-color', look.translationColor);
    set('--lf-sub-lh', look.lineHeight);
    set('--lf-shade', look.backdrop);
    if (box) box.classList.toggle('is-no-shade', !look.backdrop);
  };

  ui.freqTag = function (freq) {
    const level = LF.freqLevel(freq);
    if (!level) return '<span class="lf-freq lf-freq--none">—</span>';
    return '<span class="lf-freq" data-level="' + level.id + '" title="' + LF.t('词频排名 {0}', freq) + '">' + level.name + '</span>';
  };

  ui.paintDue = function () {
    const el = document.getElementById('lf-rail-due');
    if (!el) return;
    const n = LF.dueCount();
    const done = !n && LF.data.cards && LF.data.cards.length;
    el.hidden = !n && !done;
    el.classList.toggle('is-done', !!done);
    el.innerHTML = n ? LF.t('<b>{0}</b>待复习', n) : LF.t('<b>✓</b>今日已完成');
  };

  ui.page = function (opts) {
    const o = opts || {};
    if (LF.applyTheme) LF.applyTheme();
    const app = document.getElementById('app') || document.body;
    app.innerHTML =
      '<div class="lf-app">' +
      ui.navMarkup(o.active) +
      '<main class="lf-main">' +
      '<header class="lf-top"><div><h1 class="lf-title"></h1><p class="lf-sub"></p></div><div class="lf-actions"></div></header>' +
      '<div class="lf-view"></div>' +
      '</main></div>';
    app.querySelector('.lf-title').textContent = o.title || '';
    app.querySelector('.lf-sub').textContent = o.subtitle || '';
    const actions = app.querySelector('.lf-actions');
    (o.actions || []).forEach((a) => {
      const b = document.createElement('button');
      b.className = 'lf-btn ' + (a.variant ? 'lf-btn--' + a.variant : '');
      b.innerHTML = (a.icon ? ui.rawIcon(a.icon) : '') + '<span>' + esc(a.label) + '</span>';
      b.addEventListener('click', a.onClick);
      actions.appendChild(b);
    });
    ui.paintDue();
    return { app: app, view: app.querySelector('.lf-view'), actions: actions };
  };

  ui.empty = function (title, text) {
    return '<div class="lf-empty"><b>' + esc(title) + '</b>' + esc(text || '') + '</div>';
  };
  ui.confirm = function (title, text, okLabel) {
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'lf-modal-back';
      back.innerHTML =
        '<div class="lf-modal"><h3>' +
        esc(title) +
        '</h3><p>' +
        esc(text || '') +
        '</p><div class="lf-row" style="justify-content:flex-end"><button class="lf-btn" data-no>' + LF.t('取消') + '</button><button class="lf-btn lf-btn--primary" data-yes>' +
        esc(okLabel || LF.t('确定')) +
        '</button></div></div>';
      document.body.appendChild(back);
      const done = (v) => {
        back.remove();
        resolve(v);
      };
      back.addEventListener('click', (e) => {
        if (e.target === back || e.target.closest('[data-no]')) done(false);
        if (e.target.closest('[data-yes]')) done(true);
      });
    });
  };

  /* ------------------------------------------------------------- pitch accent */
  ui.pitchLine = function (view) {
    if (!view || !view.morae || !view.morae.length) return '';
    const morae = view.morae;
    const n = morae.length;
    const width = 26 * n + 26;
    const high = 12;
    const low = 30;
    let pattern = view.pattern || '';
    if (!pattern && view.position != null) pattern = LF.patternFromPosition ? LF.patternFromPosition(view.position, n) : '';
    if (!pattern) return '';
    const x = (i) => 13 + i * 26;
    const points = [];
    for (let i = 0; i < n; i++) {
      const y = pattern[i] === 'H' ? high : low;
      points.push(x(i) + ',' + y);
    }
    const lastY = pattern[n - 1] === 'H' ? high : low;
    const particleY = view.position === 0 ? high : view.position != null ? low : lastY;
    const num = view.position != null && LF.accentNumber ? LF.accentNumber(view.position) : '';
    const devoiceSet = new Set(Array.isArray(view.devoice) ? view.devoice : []);
    const nasalSet = new Set(Array.isArray(view.nasal) ? view.nasal : []);
    const tagsHtml = Array.isArray(view.tags) && view.tags.length
      ? '<span class="lf-pitch__tags">' + esc(view.tags.slice(0, 3).join(' · ')) + '</span>'
      : '';
    return (
      '<div class="lf-pitch">' +
      '<div class="lf-pitch__head"><b>' + LF.t('音调') + '</b>' +
      (num ? '<span class="lf-pitch__num">' + esc(num) + '</span>' : '') +
      '<span>' + esc(view.reading || morae.join('')) + '</span>' +
      tagsHtml +
      (view.source ? '<span class="lf-pitch__src">' + esc(view.source) + '</span>' : '') +
      '</div>' +
      '<svg class="lf-pitch__svg" width="' + width + '" height="63" viewBox="0 0 ' + width + ' 63" role="img" aria-label="' + LF.t('标准音调线') + '">' +
      '<polyline points="' + points.join(' ') + '" fill="none" stroke="#5f82f2" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="' + x(n - 1) + '" y1="' + lastY + '" x2="' + x(n) + '" y2="' + particleY + '" stroke="#5f82f2" stroke-width="2" stroke-dasharray="3 3" stroke-linecap="round"/>' +
      morae
        .map((m, i) => {
          const cy = pattern[i] === 'H' ? high : low;
          const isDevoiced = devoiceSet.has(i + 1);
          const isNasal = nasalSet.has(i + 1);
          const dot = isDevoiced
            ? '<circle cx="' + x(i) + '" cy="' + cy + '" r="3.4" fill="none" stroke="#5f82f2" stroke-width="1.6" stroke-dasharray="2 1.5"/>'
            : '<circle cx="' + x(i) + '" cy="' + cy + '" r="3" fill="#5f82f2"/>';
          const nasalMark = isNasal
            ? '<circle cx="' + (x(i) + 6) + '" cy="' + (cy - 5) + '" r="1.6" fill="none" stroke="#5f82f2" stroke-width="1.1"/>'
            : '';
          return dot + nasalMark + '<text x="' + x(i) + '" y="52" text-anchor="middle" class="lf-pitch__mora">' + esc(m) + '</text>';
        })
        .join('') +
      '<circle cx="' + x(n) + '" cy="' + particleY + '" r="3" fill="#fdfbf7" stroke="#5f82f2" stroke-width="2"/>' +
      '<text x="' + x(n) + '" y="52" text-anchor="middle" class="lf-pitch__particle">' + '助' + '</text>' +
      '</svg></div>'
    );
  };

  ui.pitchLines = function (entries, fallbackReading) {
    if (!Array.isArray(entries) || !entries.length) return '';
    const views = [];
    const seen = new Set();
    for (let i = 0; i < entries.length && views.length < 8; i++) {
      const list = LF.pitchViews ? LF.pitchViews(entries[i], fallbackReading) : [LF.pitchView(entries[i], fallbackReading)].filter(Boolean);
      for (let j = 0; j < list.length && views.length < 8; j++) {
        const v = list[j];
        // Deduplicate ONLY within the same pitch dictionary source so multiple pitch
        // dictionaries (e.g. NHK + 新明解 + 大辞林 + Kanjium) all remain visible in priority order.
        const k = (v.source || '') + '|' + v.reading + '|' + v.position + '|' + v.pattern;
        if (seen.has(k)) continue;
        seen.add(k);
        views.push(v);
      }
    }
    return views.map((v) => ui.pitchLine(v)).join('');
  };

  ui.renderTagPills = function (tags, tagMap) {
    if (!Array.isArray(tags) || !tags.length) return '';
    const map = tagMap || {};
    return tags
      .slice(0, 6)
      .map((t) => {
        const meta = map[t];
        const tip = meta && meta.notes ? ' title="' + esc(meta.notes) + '"' : '';
        const cat = meta && meta.category ? ' data-cat="' + esc(meta.category) + '"' : '';
        return '<span class="lf-tag-pill"' + cat + tip + '>' + esc(t) + '</span>';
      })
      .join('');
  };

  ui.dictSections = function (res, opts) {
    if (!res) return '';
    const groups = res.groups || [];
    const cands = res.readingCandidates || [];
    if (!groups.length && !cands.length) return '';
    const mediaMap = res.mediaMap || null;
    const renderOpts = { dark: !!(opts && opts.dark) };
    const renderGroups = (list, defaultOpenCount) => {
      const shown = new Set();
      return list
        .map((g, gi) => {
          const tagMap = g.tagMap || (g.meta && g.meta.tagMap) || {};
          const entries = (g.entries || [])
            .filter((e) => {
              const k = g.id + '|' + e.term + '|' + e.reading + '|' + JSON.stringify(e.glossary || '');
              if (shown.has(k)) return false;
              shown.add(k);
              return true;
            })
            .slice(0, 6);
          if (!entries.length) return '';
          const openAttr = defaultOpenCount == null || gi < defaultOpenCount ? ' open' : '';
          const safeId = esc(String(g.id || '').replace(/[^a-zA-Z0-9_-]/g, ''));
          return (
            '<details class="lf-dict-group"' + openAttr + '><summary class="lf-dict-group__head"><b>' +
            esc(g.title || LF.t('词典')) +
            '</b><span>' +
            esc(LF.t('{0} 条', entries.length)) +
            '</span></summary><div class="lf-dict-group__body lf-dict-scope" data-dict-id="' + safeId + '" data-theme="' + (renderOpts.dark ? 'dark' : 'light') + '">' +
            entries
              .map((e) => {
                const allTags = (e.tags || []).concat(e.termTags || []);
                return (
                  '<div class="lf-dict-entry">' +
                  '<div class="lf-dict-entry__head"><span class="lf-dict-entry__term">' +
                  esc(e.term) +
                  '</span>' +
                  (e.reading && e.reading !== e.term ? '<span class="lf-dict-entry__reading">' + esc(e.reading) + '</span>' : '') +
                  (allTags.length ? '<span class="lf-dict-entry__tags">' + ui.renderTagPills(allTags, tagMap) + '</span>' : '') +
                  '</div><div class="lf-dict-entry__gloss">' +
                  (LF.glossaryHtml
                    ? LF.glossaryHtml(e.glossary, mediaMap, renderOpts)
                    : LF.dict && LF.dict.glossaryHtml
                      ? LF.dict.glossaryHtml(e.glossary, mediaMap, renderOpts)
                      : esc(typeof e.glossary === 'string' ? e.glossary : LF.glossaryText ? LF.glossaryText(e.glossary) : '')) +
                  '</div></div>'
                );
              })
              .join('') +
            '</div></details>'
          );
        })
        .join('');
    };
    if (groups.length) {
      return renderGroups(groups, opts && opts.defaultOpenCount != null ? opts.defaultOpenCount : 3);
    }
    /* No exact term match: never present reading-only homophones as primary definition! */
    return (
      '<div class="lf-dict-nomatch">' + LF.t('未在已启用词典中找到「<b>{0}</b>」的精确词条。', esc(res.term || '')) + '</div>' +
      '<details class="lf-dict-candidates"><summary>' + LF.t('同音参考词条（读音「{0}」，非当前写法）', esc(res.reading || '')) + '</summary>' +
      '<div class="lf-dict-candidates__body">' + renderGroups(cands, 1) + '</div></details>'
    );
  };

  /* Extract individual selectable definition senses from lookup results & builtin */
  function extractSenseItems(lookupRes, fallbackMeaning) {
    const items = [];
    const seen = new Set();
    const pushItem = (dictId, dictTitle, term, reading, text, selected) => {
      const clean = String(text || '').replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!clean) return;
      const dk = dictId + '|' + clean.slice(0, 120);
      if (seen.has(dk)) return;
      seen.add(dk);
      items.push({ id: 's' + items.length, dictId, dictTitle, term, reading, text: clean, selected: !!selected });
    };
    const defaultIds = LF.getSetting('dictionary.cardDictIds', null) || [LF.getSetting('dictionary.cardDictId', 'builtin')];
    const groups = (lookupRes && lookupRes.groups) || [];
    groups.forEach((g, gi) => {
      const wantSel = defaultIds.includes(g.id) || (defaultIds.length === 1 && defaultIds[0] === 'builtin' && gi === 0 && !fallbackMeaning);
      (g.entries || []).slice(0, 5).forEach((e, ei) => {
        const gArr = Array.isArray(e.glossary) ? e.glossary : [e.glossary];
        if (gArr.length > 1 && gArr.length <= 8) {
          gArr.forEach((part, pi) => {
            const txt = LF.glossaryText ? LF.glossaryText(part) : String(part || '');
            pushItem(g.id, g.title || LF.t('词典'), e.term, e.reading || '', txt, wantSel && ei === 0 && pi < 3);
          });
        } else {
          const txt = LF.glossaryText ? LF.glossaryText(e.glossary) : String(e.glossary || '');
          pushItem(g.id, g.title || LF.t('词典'), e.term, e.reading || '', txt, wantSel && ei === 0);
        }
      });
    });
    if (fallbackMeaning) {
      pushItem('builtin', LF.t('内置词库'), (lookupRes && lookupRes.term) || '', (lookupRes && lookupRes.reading) || '', fallbackMeaning, defaultIds.includes('builtin') || !items.some((x) => x.selected));
    }
    if (items.length && !items.some((x) => x.selected)) items[0].selected = true;
    return items;
  }

  /* Custom Card Builder Modal — works inside Shadow DOM and extension pages */
  ui.openCardBuilder = function (opts) {
    const o = opts || {};
    const container = o.container || document.body;
    const toast = o.toast || LF.toast;
    const payload = Object.assign({}, o.payload || {});
    const existing = LF.data.cards.find((c) => c.key === payload.key) || null;
    const senses = extractSenseItems(o.lookupRes, o.builtinMeaning || (existing && existing.meaning) || payload.meaning || '');
    const composeMeaning = () => {
      const picked = senses.filter((s) => s.selected);
      if (!picked.length) return '';
      const distinctDicts = new Set(picked.map((s) => s.dictTitle));
      return picked.map((s) => (distinctDicts.size > 1 ? '【' + s.dictTitle + '】' + s.text : s.text)).join('\n');
    };
    const initialMeaning = payload.meaning || composeMeaning() || (existing && existing.meaning) || '';
    const mediaState = {
      imageData: payload.imageData || '',
      audioData: payload.audioData || '',
      audioExt: payload.audioExt || '',
      wordAudioData: payload.wordAudioData || '',
      wordAudioExt: payload.wordAudioExt || '',
      removeImage: false,
      removeAudio: false,
      removeWordAudio: false
    };
    const ankiEnabled = !!(LF.anki && LF.anki.enabled());

    const back = document.createElement('div');
    back.className = 'lf-modal-back lf-cb-back';
    back.innerHTML =
      '<div class="lf-modal lf-cb">' +
      '<div class="lf-cb__head"><div><h3>' + (existing ? LF.t('编辑 / 更新卡片') : LF.t('自定义制卡')) + '</h3>' +
      '<p>' + LF.t('自由选择多词典义项、调整顺序、编辑卡片内容与媒体；保存后同时更新学习状态。') + '</p></div>' +
      '<button class="lf-lookup__x" data-cb-close aria-label="' + LF.t('关闭') + '">×</button></div>' +
      '<div class="lf-cb__body">' +
      '<div class="lf-cb__grid">' +
      '<label class="lf-cb__field"><span>' + LF.t('单词') + '</span><input class="lf-input" data-cb-word value="' + esc(payload.word || '') + '"></label>' +
      '<label class="lf-cb__field"><span>' + LF.t('原形') + '</span><input class="lf-input" data-cb-base value="' + esc(payload.base || payload.word || '') + '"></label>' +
      '<label class="lf-cb__field"><span>' + LF.t('读音') + '</span><input class="lf-input" data-cb-reading value="' + esc(payload.reading || '') + '"></label>' +
      '<label class="lf-cb__field"><span>' + LF.t('词性') + '</span><input class="lf-input" data-cb-pos value="' + esc(payload.pos || '') + '"></label>' +
      '<label class="lf-cb__field"><span>' + LF.t('音调') + '</span><input class="lf-input" data-cb-pitch placeholder="' + LF.t('如 0 / 1 或 LHH') + '" value="' + esc(payload.pitchPosition != null ? String(payload.pitchPosition) : '') + '"></label>' +
      '<label class="lf-cb__field"><span>' + LF.t('词频') + '</span><input class="lf-input" data-cb-freq placeholder="' + LF.t('如 1200') + '" value="' + esc(payload.freq != null ? String(payload.freq) : '') + '"></label>' +
      '</div>' +
      (senses.length
        ? '<div class="lf-cb__section"><div class="lf-cb__sec-head"><b>' + LF.t('选择词典与义项（可多选并调整顺序）') + '</b>' +
          '<button type="button" class="lf-btn lf-btn--sm" data-cb-sync-senses>' + LF.t('同步所选到释义') + '</button></div>' +
          '<div class="lf-cb__senses" data-cb-senses></div></div>'
        : '') +
      '<label class="lf-cb__field"><span>' + LF.t('释义（支持手动自由编辑）') + '</span><textarea class="lf-textarea lf-cb__ta" data-cb-meaning rows="4">' + esc(initialMeaning) + '</textarea></label>' +
      '<div class="lf-cb__grid lf-cb__grid--2">' +
      '<label class="lf-cb__field"><span>' + LF.t('视频原句') + '</span><textarea class="lf-textarea lf-cb__ta-sm" data-cb-sentence rows="2">' + esc(payload.sentence || (existing && existing.sentence) || '') + '</textarea></label>' +
      '<label class="lf-cb__field"><span>' + LF.t('翻译') + '</span><textarea class="lf-textarea lf-cb__ta-sm" data-cb-translation rows="2">' + esc(payload.translation || (existing && existing.translation) || '') + '</textarea></label>' +
      '</div>' +
      '<div class="lf-cb__grid lf-cb__grid--2">' +
      '<label class="lf-cb__field"><span>' + LF.t('个人笔记') + '</span><input class="lf-input" data-cb-note placeholder="' + LF.t('助记、语法提示等…') + '" value="' + esc(payload.note || (existing && existing.note) || '') + '"></label>' +
      '<label class="lf-cb__field"><span>' + LF.t('来源信息') + '</span><input class="lf-input" data-cb-source value="' + esc(payload.source || (existing && existing.source) || '') + '"></label>' +
      '</div>' +
      '<div class="lf-cb__section"><div class="lf-cb__sec-head"><b>' + LF.t('单词发音与视频原声（独立字段）') + '</b>' +
      '<div class="lf-row" style="gap:6px;flex-wrap:wrap">' +
      (LF.audio && LF.audio.captureForCard ? '<button type="button" class="lf-btn lf-btn--sm" data-cb-fetch-word-aud>' + LF.t('获取单词真人发音') + '</button>' : '') +
      (o.captureMedia ? '<button type="button" class="lf-btn lf-btn--sm" data-cb-capture>' + LF.t('捕获画面/例句原声') + '</button>' : '') +
      '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-cb-clear-waud hidden>' + LF.t('移除单词发音') + '</button>' +
      '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-cb-clear-img hidden>' + LF.t('移除截图') + '</button>' +
      '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-cb-clear-aud hidden>' + LF.t('移除例句原声') + '</button>' +
      '</div></div><div class="lf-cb__media" data-cb-media></div></div>' +
      '</div>' +
      '<div class="lf-cb__foot">' +
      '<label class="lf-cb__dest"><span>' + LF.t('目标：') + '</span><select class="lf-select" data-cb-dest>' +
      '<option value="fsrs">' + LF.t('插件内复习') + '</option>' +
      (ankiEnabled ? '<option value="both"' + (LF.anki.config().autoSync ? ' selected' : '') + '>' + LF.t('插件内复习 + 发送到 Anki') + '</option><option value="anki-only">' + LF.t('仅发送到 Anki') + '</option>' : '') +
      '</select></label>' +
      '<div class="lf-row" style="gap:7px"><button type="button" class="lf-btn" data-cb-close>' + LF.t('取消') + '</button>' +
      '<button type="button" class="lf-btn lf-btn--primary" data-cb-save>' + (existing ? LF.t('保存更新') : LF.t('创建卡片')) + '</button></div>' +
      '</div></div>';

    const sensesBox = back.querySelector('[data-cb-senses]');
    const meaningTa = back.querySelector('[data-cb-meaning]');
    const mediaBox = back.querySelector('[data-cb-media]');
    const clearImgBtn = back.querySelector('[data-cb-clear-img]');
    const clearAudBtn = back.querySelector('[data-cb-clear-aud]');
    const clearWaudBtn = back.querySelector('[data-cb-clear-waud]');

    function renderSenses() {
      if (!sensesBox) return;
      sensesBox.innerHTML = senses
        .map((s, idx) =>
          '<div class="lf-cb__sense" data-idx="' + idx + '">' +
          '<input type="checkbox" data-sense-chk="' + idx + '"' + (s.selected ? ' checked' : '') + '>' +
          '<div class="lf-cb__sense-main"><span class="lf-cb__sense-dict">' + esc(s.dictTitle) + '</span>' +
          '<span class="lf-cb__sense-txt">' + esc(s.text.slice(0, 140)) + (s.text.length > 140 ? '…' : '') + '</span></div>' +
          '<div class="lf-cb__sense-ops">' +
          '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-sense-up="' + idx + '"' + (idx === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-sense-down="' + idx + '"' + (idx === senses.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button type="button" class="lf-btn lf-btn--sm lf-btn--ghost" data-sense-del="' + idx + '" title="' + LF.t('移除') + '">×</button>' +
          '</div></div>'
        )
        .join('');
      sensesBox.querySelectorAll('[data-sense-chk]').forEach((chk) => {
        chk.addEventListener('change', () => {
          senses[Number(chk.dataset.senseChk)].selected = chk.checked;
          meaningTa.value = composeMeaning();
        });
      });
      sensesBox.querySelectorAll('[data-sense-up]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.senseUp);
          if (i <= 0) return;
          const tmp = senses[i - 1]; senses[i - 1] = senses[i]; senses[i] = tmp;
          renderSenses();
          meaningTa.value = composeMeaning();
        });
      });
      sensesBox.querySelectorAll('[data-sense-down]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.senseDown);
          if (i >= senses.length - 1) return;
          const tmp = senses[i + 1]; senses[i + 1] = senses[i]; senses[i] = tmp;
          renderSenses();
          meaningTa.value = composeMeaning();
        });
      });
      sensesBox.querySelectorAll('[data-sense-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.senseDel);
          senses.splice(i, 1);
          renderSenses();
          meaningTa.value = composeMeaning();
        });
      });
    }

    function renderMedia() {
      mediaBox.innerHTML = '';
      clearImgBtn.hidden = !mediaState.imageData;
      clearAudBtn.hidden = !mediaState.audioData;
      if (clearWaudBtn) clearWaudBtn.hidden = !mediaState.wordAudioData;
      if (!mediaState.imageData && !mediaState.audioData && !mediaState.wordAudioData) {
        const empty = document.createElement('span');
        empty.className = 'lf-cb__media-empty';
        empty.textContent = o.captureMedia
          ? LF.t('尚未附带单词发音、截图或例句原声，可点击上方按钮分别获取。')
          : LF.t('尚未附带单词发音，可点击「获取单词真人发音」添加。');
        mediaBox.appendChild(empty);
        return;
      }
      if (mediaState.wordAudioData && LF.isSafeCardAudioData(mediaState.wordAudioData)) {
        const wrap = document.createElement('div');
        wrap.className = 'lf-cb__media-item';
        const lbl = document.createElement('span');
        lbl.className = 'lf-cb__media-lbl';
        lbl.textContent = LF.t('单词发音');
        const wa = document.createElement('audio');
        wa.controls = true;
        wa.src = mediaState.wordAudioData;
        wa.className = 'lf-cb__audio';
        wrap.appendChild(lbl);
        wrap.appendChild(wa);
        mediaBox.appendChild(wrap);
      }
      if (mediaState.imageData && LF.isSafeCardImageData(mediaState.imageData)) {
        const img = document.createElement('img');
        img.src = mediaState.imageData;
        img.alt = LF.t('视频截图预览');
        img.className = 'lf-cb__thumb';
        mediaBox.appendChild(img);
      }
      if (mediaState.audioData && LF.isSafeCardAudioData(mediaState.audioData)) {
        const wrap = document.createElement('div');
        wrap.className = 'lf-cb__media-item';
        const lbl = document.createElement('span');
        lbl.className = 'lf-cb__media-lbl';
        lbl.textContent = LF.t('例句原声');
        const aud = document.createElement('audio');
        aud.controls = true;
        aud.src = mediaState.audioData;
        aud.className = 'lf-cb__audio';
        wrap.appendChild(lbl);
        wrap.appendChild(aud);
        mediaBox.appendChild(wrap);
      }
    }

    renderSenses();
    renderMedia();

    const syncBtn = back.querySelector('[data-cb-sync-senses]');
    if (syncBtn) syncBtn.addEventListener('click', () => { meaningTa.value = composeMeaning(); });

    const fetchWordAudBtn = back.querySelector('[data-cb-fetch-word-aud]');
    if (fetchWordAudBtn && LF.audio && LF.audio.captureForCard) {
      fetchWordAudBtn.addEventListener('click', async () => {
        const w = back.querySelector('[data-cb-base]').value.trim() || back.querySelector('[data-cb-word]').value.trim();
        const r = back.querySelector('[data-cb-reading]').value.trim();
        if (!w) return toast(LF.t('请先填写单词'), 'warn');
        fetchWordAudBtn.disabled = true;
        fetchWordAudBtn.textContent = LF.t('获取中…');
        try {
          const wa = await LF.audio.captureForCard({ term: w, reading: r });
          if (wa && wa.dataUrl) {
            mediaState.wordAudioData = wa.dataUrl;
            mediaState.wordAudioExt = wa.ext || 'mp3';
            mediaState.removeWordAudio = false;
            renderMedia();
            toast(LF.t('已获取单词真人发音：{0}', wa.sourceName || LF.t('真人录音')));
          } else {
            toast((LF.audio.describeFailure && LF.audio.describeFailure()) || LF.t('未找到该词的真人发音'), 'warn');
          }
        } catch (e) {
          toast(LF.t('获取单词发音失败：{0}', e && e.message ? e.message : e), 'warn');
        } finally {
          fetchWordAudBtn.disabled = false;
          fetchWordAudBtn.textContent = LF.t('获取单词真人发音');
        }
      });
    }

    const capBtn = back.querySelector('[data-cb-capture]');
    if (capBtn && o.captureMedia) {
      capBtn.addEventListener('click', async () => {
        capBtn.disabled = true;
        capBtn.textContent = LF.t('捕获中…');
        try {
          const prevVis = back.style.visibility;
          back.style.visibility = 'hidden';
          const m = await o.captureMedia();
          back.style.visibility = prevVis;
          if (m && m.imageData) { mediaState.imageData = m.imageData; mediaState.removeImage = false; }
          if (m && m.audioData) { mediaState.audioData = m.audioData; mediaState.audioExt = m.audioExt || 'webm'; mediaState.removeAudio = false; }
          renderMedia();
        } catch (e) {
          back.style.visibility = '';
          toast(LF.t('媒体捕获失败：{0}', e && e.message ? e.message : e), 'warn');
        } finally {
          capBtn.disabled = false;
          capBtn.textContent = LF.t('捕获画面/例句原声');
        }
      });
    }
    clearImgBtn.addEventListener('click', () => { mediaState.imageData = ''; mediaState.removeImage = true; renderMedia(); });
    clearAudBtn.addEventListener('click', () => { mediaState.audioData = ''; mediaState.audioExt = ''; mediaState.removeAudio = true; renderMedia(); });
    if (clearWaudBtn) clearWaudBtn.addEventListener('click', () => { mediaState.wordAudioData = ''; mediaState.wordAudioExt = ''; mediaState.removeWordAudio = true; renderMedia(); });

    const closeModal = () => { back.remove(); };
    back.querySelectorAll('[data-cb-close]').forEach((b) => b.addEventListener('click', closeModal));
    back.addEventListener('mousedown', (e) => {
      if (e.target === back) closeModal();
    });

    const saveBtn = back.querySelector('[data-cb-save]');
    saveBtn.addEventListener('click', async () => {
      const word = back.querySelector('[data-cb-word]').value.trim();
      if (!word) return toast(LF.t('单词不能为空'), 'warn');
      const base = back.querySelector('[data-cb-base]').value.trim() || word;
      const reading = back.querySelector('[data-cb-reading]').value.trim();
      const pos = back.querySelector('[data-cb-pos]').value.trim();
      const pitchRaw = back.querySelector('[data-cb-pitch]').value.trim();
      const freqRaw = back.querySelector('[data-cb-freq]').value.trim();
      const meaning = meaningTa.value.trim();
      const sentence = back.querySelector('[data-cb-sentence]').value.trim();
      const translation = back.querySelector('[data-cb-translation]').value.trim();
      const note = back.querySelector('[data-cb-note]').value.trim();
      const source = back.querySelector('[data-cb-source]').value.trim();
      const dest = back.querySelector('[data-cb-dest]').value;

      const pitchNum = /^\d+$/.test(pitchRaw) ? Number(pitchRaw) : null;
      const freqNum = /^\d+$/.test(freqRaw) ? Number(freqRaw) : null;
      const finalPayload = {
        key: payload.key || LF.wordKey('ja', { surface: word, base: base }),
        word: word,
        base: base,
        reading: reading,
        pos: pos,
        meaning: meaning,
        meaningSections: payload.meaningSections,
        pitchPosition: pitchNum,
        pitchPattern: pitchNum != null && reading && LF.patternFromPosition ? LF.patternFromPosition(pitchNum, LF.morae(reading).length) : (pitchRaw && /^[HL]+$/i.test(pitchRaw) ? pitchRaw.toUpperCase() : (payload.pitchPattern || '')),
        pitchReading: reading || payload.pitchReading || '',
        freq: freqNum,
        sentence: sentence,
        translation: translation,
        note: note,
        source: source,
        sourceTime: payload.sourceTime || '',
        lang: payload.lang || 'ja',
        imageData: mediaState.imageData,
        audioData: mediaState.audioData,
        audioExt: mediaState.audioExt,
        wordAudioData: mediaState.wordAudioData,
        wordAudioExt: mediaState.wordAudioExt,
        removeImage: mediaState.removeImage,
        removeAudio: mediaState.removeAudio,
        removeWordAudio: mediaState.removeWordAudio,
        forceUpdate: !!existing,
        anki: {
          imageData: mediaState.imageData,
          audioData: mediaState.audioData,
          audioExt: mediaState.audioExt,
          wordAudioData: mediaState.wordAudioData,
          wordAudioExt: mediaState.wordAudioExt
        }
      };

      saveBtn.disabled = true;
      saveBtn.textContent = LF.t('保存中…');
      try {
        if (dest === 'anki-only') {
          if (!LF.anki || !LF.anki.enabled()) throw new Error(LF.t('未开启 AnkiConnect'));
          await LF.anki.addCard(finalPayload, finalPayload.anki);
          await LF.setStatus(finalPayload.key, LF.STATUS.LEARNING, { source: 'card', word: word, reading: reading, meaning: meaning, lang: finalPayload.lang });
          toast(LF.t('已发送到 Anki：{0}', word));
          if (o.onSaved) o.onSaved({ card: finalPayload, ankiOnly: true });
          closeModal();
          return;
        }
        /* Temporarily suppress automatic Anki sync if user explicitly chose FSRS-only */
        const origAuto = LF.data.settings.anki && LF.data.settings.anki.autoSync;
        if (dest === 'fsrs' && LF.data.settings.anki) LF.data.settings.anki.autoSync = false;
        let res;
        try {
          res = await LF.createCard(finalPayload);
        } finally {
          if (LF.data.settings.anki) LF.data.settings.anki.autoSync = origAuto;
        }
        if (dest === 'both' && LF.anki && LF.anki.enabled() && res.card && !res.card.ankiNoteId) {
          try {
            await LF.anki.addCard(res.card, finalPayload.anki);
            toast(res.existing ? LF.t('卡片已更新并发送到 Anki') : LF.t('已创建卡片并发送到 Anki'));
          } catch (ae) {
            toast(LF.t('已保存到内置复习；Anki 发送失败：{0}', ae && ae.message ? ae.message : ae), 'warn');
          }
        } else {
          toast(res.existing ? LF.t('卡片内容已更新') : LF.t('卡片已创建，已加入复习'));
        }
        if (o.onSaved) o.onSaved(res);
        closeModal();
      } catch (e) {
        toast(LF.t('制卡失败：{0}', e && e.message ? e.message : e), 'warn');
        saveBtn.disabled = false;
        saveBtn.textContent = existing ? LF.t('保存更新') : LF.t('创建卡片');
      }
    });

    container.appendChild(back);
    return back;
  };

  /* ----------------------------------------------------- video subtitle lookup */
  ui.bindVideoLookup = function (line, subBox, opts) {
    const trigger = opts.trigger || LF.videoLookupTrigger;
    let mode = trigger();
    let current = null;
    let point = null;
    let hovered = null;
    let hoverTimer;
    let closeTimer;
    let pauseReason = null;
    let pauseTimer;
    let onText = false; /* the pointer has settled on the Japanese text */
    let justDragged = false; /* the pointer rests on a word after a drag: that is not a lookup */

    const videoSettings = () => LF.data.settings.video;
    const tokenAt = (target) => {
      const el = target?.closest?.('.lf-token[data-key]');
      return el?._lfToken && line.contains(el) ? el : null;
    };
    const canHover = () => trigger() === 'hover' && !opts.isDragging() && !justDragged && !current?.sticky;
    const pauseFor = (reason) => {
      if (opts.isPlaying()) {
        pauseReason = reason;
        opts.pause();
      }
    };
    const releasePause = (resume) => {
      const reason = pauseReason;
      pauseReason = null;
      if (resume && reason && videoSettings().pause.thenResume && !opts.isPlaying()) opts.play();
    };

    function onOutside(e) {
      if (e.button !== 0 || !current) return;
      const path = e.composedPath();
      if (path.includes(current.card) || path.some((el) => tokenAt(el) || el.classList?.contains('lf-cb-back'))) return;
      close();
    }

    function dismiss() {
      clearTimeout(hoverTimer);
      clearTimeout(closeTimer);
      const previous = current;
      current = null;
      document.removeEventListener('mousedown', onOutside, true);
      previous?.card._close();
    }

    function close(resume = true) {
      dismiss();
      if (!resume) point = hovered = null;
      if (resume && pauseReason && videoSettings().pause.onText && onText) {
        pauseReason = 'subtitle';
      } else {
        releasePause(resume);
      }
    }

    function scheduleClose() {
      clearTimeout(closeTimer);
      const previous = current;
      if (previous && !previous.sticky) {
        closeTimer = setTimeout(() => {
          if (current === previous && !hovered) close();
        }, 400);
      }
    }

    function reposition() {
      if (current?.anchor?.isConnected) {
        current.anchorRect = current.anchor.getBoundingClientRect();
        ui.placeLookup(current.card, current.anchor, opts.container);
      }
    }

    function open(token, anchor, cue, sticky) {
      const anchorRect = anchor?.isConnected ? anchor.getBoundingClientRect() : current?.anchorRect;
      dismiss();
      const ctx = {
        ...opts.context(cue), token, anchor, container: opts.container, videoLookup: opts.manualAudio !== false,
        onClose: () => { if (current?.card === card) close(); },
        openSecondary: (secondaryToken) => {
          if (current?.card === card) open(secondaryToken, current.anchor, cue, true);
        }
      };
      const card = ui.lookup(ctx);
      const index = Array.prototype.indexOf.call(line.children, anchor);
      current = { token, anchor, anchorRect, index, cue, sticky, card, ctx };
      const placement = anchor?.isConnected ? anchor : (anchorRect && { getBoundingClientRect: () => anchorRect });
      ui.placeLookup(card, placement, opts.container);
      document.addEventListener('mousedown', onOutside, true);
      card.addEventListener('pointerenter', () => clearTimeout(closeTimer));
      card.addEventListener('pointerleave', (e) => {
        if (current?.card === card && !tokenAt(e.relatedTarget)) scheduleClose();
      });
      if (videoSettings().pause.onCard) pauseFor('lookup');
      return card;
    }

    const hitUnderPointer = () => point && tokenAt(line.getRootNode().elementFromPoint?.(point.x, point.y));
    function updateHover(anchor) {
      if (!canHover()) return;
      if (hovered === anchor) return;
      hovered = anchor;
      clearTimeout(hoverTimer);
      if (!anchor) {
        scheduleClose();
        return;
      }
      clearTimeout(closeTimer);
      if (current?.anchor === anchor) return;
      hoverTimer = setTimeout(() => {
        if (canHover() && hovered === anchor && hitUnderPointer() === anchor) {
          open(anchor._lfToken, anchor, opts.getCue(), false);
        }
      }, 240);
    }

    function refresh() {
      if (current && !current.anchor?.isConnected && current.index >= 0 && current.cue === opts.getCue()) {
        const previous = current.anchor._lfToken;
        const anchor = line.children[current.index];
        const next = anchor?._lfToken;
        if (next && previous && next.key === previous.key && next.surface === previous.surface && next.reading === previous.reading) {
          current.ctx.anchor = current.anchor = anchor;
          reposition();
        }
      }
      if (point && canHover()) updateHover(hitUnderPointer());
    }

    function cancelHover() {
      point = hovered = null;
      clearTimeout(hoverTimer);
      if (current && !current.sticky) close();
    }

    line.addEventListener('click', (e) => {
      const anchor = tokenAt(e.target);
      if (e.button === 0 && anchor && !opts.isDragging()) open(anchor._lfToken, anchor, opts.getCue(), true);
    });
    function onPointer(e) {
      if (e.pointerType !== 'mouse' || !canHover()) return;
      point = { x: e.clientX, y: e.clientY };
      updateHover(tokenAt(e.target));
    }
    line.addEventListener('pointerover', onPointer);
    line.addEventListener('pointermove', onPointer);
    line.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      point = hovered = null;
      clearTimeout(hoverTimer);
      if (current?.card !== e.relatedTarget?.closest?.('.lf-lookup')) scheduleClose();
    });
    /* Pause only once the pointer settles on the Japanese itself. The rest of the box is for
       dragging, and passing over a word on the way to somewhere else is not reading it. */
    let lastMove = null;
    line.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      /* A new line of subtitles under a resting pointer also sends a move: ignore it. */
      const moved = !lastMove || lastMove.x !== e.clientX || lastMove.y !== e.clientY;
      lastMove = { x: e.clientX, y: e.clientY };
      if (!e.target.closest?.('.lf-token')) {
        clearTimeout(pauseTimer);
        pauseTimer = null;
        return;
      }
      if (!moved || onText || pauseTimer || e.buttons || opts.isDragging() || justDragged || !videoSettings().pause.onText) return;
      pauseTimer = setTimeout(() => {
        pauseTimer = null;
        if (opts.isDragging() || !videoSettings().pause.onText) return;
        onText = true;
        pauseFor('subtitle');
      }, 180);
    });
    line.addEventListener('pointerdown', () => {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    });
    line.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(pauseTimer);
      pauseTimer = null;
      onText = false;
      if (opts.isDragging() || pauseReason !== 'subtitle') return;
      if (current && videoSettings().pause.onCard) pauseReason = 'lookup';
      else releasePause(true);
    });
    subBox.addEventListener('mouseleave', () => {
      if (!opts.isDragging()) justDragged = false;
    });

    return {
      get current() { return current; },
      open, close, cancelHover, refresh, reposition,
      dragStarted() {
        justDragged = true;
        onText = false;
        cancelHover();
        if (pauseReason === 'subtitle') releasePause(true);
      },
      playbackStarted() { pauseReason = null; },
      syncMode() {
        const next = trigger();
        if (next !== mode) cancelHover();
        mode = next;
      }
    };
  };

  /* ------------------------------------------------------ dragging the subtitle
     The whole subtitle box can be dragged, not just its small handle. A press that
     does not move is still a click on the word. Positions are percentages of the picture. */
  ui.bindSubtitleDrag = function (box, handle, opts) {
    const REST = '⋮⋮';
    const offsetText = (x) => (x === 0 ? LF.t('居中') : (x > 0 ? '+' : '') + x + '%');
    let drag = null;
    let swallowClick = false;

    box.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const area = opts.area();
      if (!area || area.width < 100 || area.height < 80) return;
      swallowClick = false;
      const s = opts.look();
      drag = {
        id: e.pointerId, x0: e.clientX, y0: e.clientY, w: area.width, h: area.height,
        x: s.shift,
        y: s.bottom,
        moved: false
      };
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        opts.setDragging(true);
        box.classList.add('is-dragging');
        /* Captured only now: capturing on press would take the click away from the word. */
        try { box.setPointerCapture(e.pointerId); } catch (err) {}
      }
      e.preventDefault();
      drag.at = opts.clamp(drag.y - (dy / drag.h) * 100, drag.x + (dx / drag.w) * 100, true);
      const shown = { y: Math.round(drag.at.y), x: Math.round(drag.at.x) };
      Object.assign(opts.look(), { bottom: shown.y, shift: shown.x });
      opts.place(drag.at);
      opts.onMove(shown, offsetText(shown.x));
      handle.textContent = LF.t('{0} {1} · 底 {2}%', REST, offsetText(shown.x), shown.y);
    });
    const finish = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { moved } = drag;
      drag = null;
      if (!moved) return;
      swallowClick = e.type === 'pointerup';
      setTimeout(() => { swallowClick = false; }, 0);
      opts.setDragging(false);
      box.classList.remove('is-dragging');
      handle.textContent = REST;
      try { box.releasePointerCapture(e.pointerId); } catch (err) {}
      LF.save('settings');
    };
    box.addEventListener('pointerup', finish);
    box.addEventListener('pointercancel', finish);
    box.addEventListener('click', (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    handle.addEventListener('dblclick', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      LF.resetLook(opts.look(), ['bottom', 'shift']);
      opts.onReset();
      await LF.save('settings');
      opts.toast(LF.t('已恢复默认字幕位置'));
    });
  };

  /* ------------------------------------------------------------- lookup card */
  ui.lookup = function (ctx) {
    const tok = ctx.token;
    const lang = ctx.lang || LF.data.settings.targetLang;
    const toast = ctx.toast || LF.toast;
    const dictCfg = (LF.data.settings && LF.data.settings.dictionary) || {};
    const vwNow = window.innerWidth || 1280;
    const wantTwoCol = dictCfg.popupLayout === 'two-col' && vwNow >= 680;
    const popupWidth = Math.max(340, Math.min(760, Number(dictCfg.popupWidth) || 440));
    const popupMaxH = Math.max(280, Math.min(680, Number(dictCfg.popupMaxHeight) || 480));
    let popupFont = Math.max(12, Math.min(24, Number(dictCfg.popupFontSize) || 15));
    const popupLineH = Math.max(1.3, Math.min(2.0, Number(dictCfg.popupLineHeight) || 1.65));
    const resolvedTheme = LF.resolvedTheme ? LF.resolvedTheme() : ((LF.data.settings && LF.data.settings.theme) || 'dark');
    const isDarkPopup = resolvedTheme === 'dark';

    const card = document.createElement('div');
    card.className = 'lf-lookup' + (wantTwoCol ? ' lf-lookup--twocol' : '') + (isDarkPopup ? ' lf-lookup--dark' : '');
    card.dataset.theme = isDarkPopup ? 'dark' : 'light';
    const calcW = (twoCol) => (twoCol ? Math.max(popupWidth, 620) : popupWidth);
    card.style.setProperty('--tsg-popup-w', calcW(wantTwoCol) + 'px');
    card.style.setProperty('--tsg-popup-max-h', popupMaxH + 'px');
    card.style.setProperty('--tsg-popup-font', popupFont + 'px');
    card.style.setProperty('--tsg-popup-lh', String(popupLineH));

    const hasCard = LF.data.cards.some((c) => c.key === tok.key);
    const key = tok.key;
    const status = LF.statusOf(key);
    const tracked = LF.isTracked ? LF.isTracked(key) : !!tok.tracked;
    const meaning = tok.meaning || '';
    const sentence = ctx.sentence || '';
    const translation = ctx.translation || '';
    const builtinFreq = typeof tok.freq === 'number' ? tok.freq : null;
    const showFreq = dictCfg.showFrequency !== false;
    const freqDisplayMode = dictCfg.freqDisplayMode || 'priority';
    const lookupTerm = tok.base && tok.base !== tok.surface ? tok.base : tok.surface;

    card.innerHTML =
      '<div class="lf-lookup__top">' +
      /* Slim Fushi-style utility toolbar: A- / A+, layout, audio, card ops, close */
      '<div class="lf-lookup__bar">' +
      '<div class="lf-lookup__bar-group">' +
      '<button type="button" class="lf-lookup__tool" data-font-dec title="' + LF.t('缩小释义字号') + '">A−</button>' +
      '<button type="button" class="lf-lookup__tool" data-font-inc title="' + LF.t('放大释义字号') + '">A+</button>' +
      '<button type="button" class="lf-lookup__tool" data-layout-toggle title="' + LF.t('切换单列/双列布局') + '">' + (wantTwoCol ? LF.t('双列') : LF.t('单列')) + '</button>' +
      '<button type="button" class="lf-lookup__tool lf-lookup__audio-btn" data-speak title="' + LF.t('播放真人发音') + '">' + ui.rawIcon('volume') + '<span data-audio-lbl>' + LF.t('发音') + '</span></button>' +
      '<select class="lf-lookup__audio-sel" data-audio-sel hidden title="' + LF.t('切换真人录音来源') + '"></select>' +
      '</div>' +
      '<div class="lf-lookup__bar-group" style="margin-left:auto">' +
      '<button type="button" class="lf-lookup__tool lf-lookup__tool--pri" data-card title="' + LF.t('按默认多词典规则一键制卡') + '">' + (hasCard ? LF.t('✓ 已制卡') : LF.t('＋ 制卡')) + '</button>' +
      '<button type="button" class="lf-lookup__tool" data-card-edit title="' + LF.t('自定义选择词典义项、编辑字段与媒体') + '">' + LF.t('自定义') + '</button>' +
      (ctx.showAnki !== false && LF.anki && LF.anki.enabled() ? '<button type="button" class="lf-lookup__tool" data-anki title="' + LF.t('发送到 Anki') + '">Anki</button>' : '') +
      '<button type="button" class="lf-lookup__tool" data-dict title="' + LF.t('在独立词典页打开') + '">' + ui.rawIcon('external') + '</button>' +
      '<button type="button" class="lf-lookup__x" data-close aria-label="' + LF.t('关闭') + '">×</button>' +
      '</div></div>' +
      /* Compact headword + reading + frequency + inline status row */
      '<div class="lf-lookup__head">' +
      '<div class="lf-lookup__id">' +
      '<div class="lf-lookup__word-row">' +
      '<span class="lf-lookup__word">' + esc(tok.surface) + '</span>' +
      (tok.reading && tok.reading !== tok.surface ? '<span class="lf-lookup__ruby">' + esc(tok.reading) + '</span>' : '') +
      (tok.base && tok.base !== tok.surface ? '<span class="lf-lookup__base">← ' + esc(tok.base) + '</span>' : '') +
      (tok.pos ? '<span class="lf-tag-pill" data-cat="partOfSpeech">' + esc(tok.pos) + '</span>' : '') +
      '</div></div>' +
      (showFreq
        ? '<div class="lf-lookup__freqs" data-freq-box>' +
          (builtinFreq ? '<span class="lf-freq-chip" data-freq-label>' + LF.t('内置 #{0}', builtinFreq) + '</span>' : '<span class="lf-freq-chip lf-freq-chip--muted" data-freq-label>' + LF.t('词频未知') + '</span>') +
          '</div>'
        : '') +
      '</div>' +
      '<div class="lf-lookup__status">' +
      Object.keys(LF.STATUS_LABEL)
        .map((s) => '<button type="button" class="lf-chip' + (status === s ? ' is-on' : '') + '" data-status="' + s + '">' + LF.STATUS_LABEL[s] + '</button>')
        .join('') +
      '<span class="lf-spacer"></span>' +
      '<button type="button" class="lf-chip lf-chip--track' + (tracked ? ' is-on' : '') + '" data-track title="' + LF.t('独立追踪标记（不改变学习状态）') + '">' + LF.t('追踪') + '</button>' +
      '</div></div>' +
      '<div class="lf-lookup__body">' +
      '<div data-pitch></div>' +
      '<div class="lf-lookup__meaning" data-meaning>' +
      (meaning ? esc(meaning) : '<em>' + LF.t('正在查询已导入词典…') + '</em>') +
      '</div>' +
      '<div class="lf-lookup__dict-bar" data-dict-bar hidden><span>' + LF.t('词典释义') + '</span><button type="button" class="lf-lookup__tool" data-fold-all>' + LF.t('全部折叠') + '</button></div>' +
      '<div class="lf-lookup__imported" data-imported></div>' +
      '<div data-kanji></div>' +
      (meaning ? '' : '<div class="lf-lookup__def"><input class="lf-input" data-def placeholder="' + LF.t('补充自定义释义…') + '" maxlength="120"><button type="button" class="lf-btn lf-btn--sm" data-savedef>' + LF.t('保存') + '</button></div>') +
      (sentence
        ? '<div class="lf-lookup__context">' +
          esc(sentence) +
          (translation ? '<small>' + esc(translation) + '</small>' : '') +
          '</div>'
        : '') +
      '</div>' +
      '<div class="lf-lookup__foot"><span data-audio-hint>' + LF.t('点击词条内日语可二次查词') + '</span><span class="lf-key">Esc</span></div>';

    let onThemeSync = null;
    let closed = false;
    let secondaryRequest = 0;
    const close = () => {
      if (closed) return;
      closed = true;
      if (onThemeSync) {
        window.removeEventListener('lf-change', onThemeSync);
        if (window.matchMedia) {
          try { window.matchMedia('(prefers-color-scheme: dark)').removeEventListener('change', onThemeSync); } catch (e) {}
        }
        onThemeSync = null;
      }
      if (ctx.onClose) ctx.onClose();
      card.remove();
    };
    const repositionAtAnchor = () => {
      if (card.isConnected && ctx.anchor?.isConnected && ctx.reposition !== false) ui.placeLookup(card, ctx.anchor, ctx.container);
    };
    card.querySelector('[data-close]').addEventListener('click', close);

    /* Direct A- / A+ font size adjustment (persisted immediately) */
    const applyFontSize = async (delta) => {
      popupFont = Math.max(12, Math.min(24, popupFont + delta));
      card.style.setProperty('--tsg-popup-font', popupFont + 'px');
      await LF.setSetting('dictionary.popupFontSize', popupFont);
      toast(LF.t('释义字号') + ' ' + popupFont + 'px');
      repositionAtAnchor();
    };
    card.querySelector('[data-font-dec]')?.addEventListener('click', () => applyFontSize(-1));
    card.querySelector('[data-font-inc]')?.addEventListener('click', () => applyFontSize(1));

    const layoutBtn = card.querySelector('[data-layout-toggle]');
    if (layoutBtn) {
      layoutBtn.addEventListener('click', async () => {
        const next = card.classList.contains('lf-lookup--twocol') ? 'single' : 'two-col';
        card.classList.toggle('lf-lookup--twocol', next === 'two-col');
        card.style.setProperty('--tsg-popup-w', calcW(next === 'two-col') + 'px');
        layoutBtn.textContent = next === 'two-col' ? LF.t('双列') : LF.t('单列');
        await LF.setSetting('dictionary.popupLayout', next);
        repositionAtAnchor();
      });
    }

    const trackBtn = card.querySelector('[data-track]');
    if (trackBtn) {
      trackBtn.addEventListener('click', async () => {
        const next = !trackBtn.classList.contains('is-on');
        if (LF.setTracked) {
          await LF.setTracked(key, next, { word: tok.surface, reading: tok.reading, meaning: tok.meaning, lang: lang });
        }
        trackBtn.classList.toggle('is-on', next);
        tok.tracked = next;
        toast(next ? LF.t('已加入追踪标记') : LF.t('已取消追踪标记'));
        if (ctx.onStatus) ctx.onStatus(tok.status);
      });
    }

    card.querySelectorAll('[data-status]').forEach((b) => {
      b.addEventListener('click', async () => {
        const s = b.dataset.status;
        await LF.setStatus(key, s, {
          source: 'manual',
          word: tok.surface, reading: tok.reading, meaning: tok.meaning, lang: lang
        });
        card.querySelectorAll('[data-status]').forEach((x) => x.classList.toggle('is-on', x.dataset.status === s));
        if (s === LF.STATUS.UNKNOWN) card.querySelector('[data-status="UNKNOWN"]').classList.add('is-on');
        toast(LF.t('已标记为「{0}」', LF.STATUS_LABEL[s]));
        tok.status = s;
        if (ctx.onStatus) ctx.onStatus(s);
      });
    });

    let resolvedPitch = null;
    let resolvedFreq = builtinFreq;
    let resolvedLookup = null;
    const builtinPitch = LF.builtinPitch ? LF.builtinPitch(lookupTerm) : null;

    const buildCardPayload = async (media) => {
      const picked = await Promise.race([
        LF.cardMeaning(lookupTerm, tok.reading, tok.meaning, { lookupResult: resolvedLookup, lookupOpts: { surface: tok.surface } }),
        new Promise((r) => setTimeout(() => r({ meaning: tok.meaning, reading: tok.reading }), 700))
      ]);
      const pView = resolvedPitch || (builtinPitch ? {
        reading: builtinPitch.reading,
        position: builtinPitch.position,
        pattern: LF.patternFromPosition(builtinPitch.position, LF.morae(builtinPitch.reading).length)
      } : null);
      let wordAudioData = (media && media.wordAudioData) || '';
      let wordAudioExt = (media && media.wordAudioExt) || '';
      if (!wordAudioData && LF.audio && LF.audio.captureForCard) {
        try {
          const selIdx = audioSel && !audioSel.hidden ? Number(audioSel.value) || 0 : 0;
          const wa = await LF.audio.captureForCard({
            term: lookupTerm,
            reading: picked.reading || tok.reading || '',
            candidates: Array.isArray(resolvedAudioCands) && resolvedAudioCands.length ? resolvedAudioCands : undefined,
            index: selIdx
          });
          if (wa && wa.dataUrl) {
            wordAudioData = wa.dataUrl;
            wordAudioExt = wa.ext || 'mp3';
          }
        } catch (e) {}
      }
      /* Preserve structured dictionary sections for rich Review & Anki rendering */
      const meaningSections = [];
      if (resolvedLookup && Array.isArray(resolvedLookup.groups) && resolvedLookup.groups.length) {
        const prefIds = Array.isArray(dictCfg.cardDictIds) && dictCfg.cardDictIds.length ? dictCfg.cardDictIds : null;
        const pickedGroups = prefIds
          ? prefIds.map((id) => resolvedLookup.groups.find((g) => g.id === id)).filter(Boolean)
          : resolvedLookup.groups.slice(0, 2);
        const finalGroups = pickedGroups.length ? pickedGroups : resolvedLookup.groups.slice(0, 2);
        finalGroups.slice(0, 2).forEach((g) => {
          const e0 = g.entries && g.entries[0];
          if (!e0) return;
          meaningSections.push({
            dictId: g.id,
            dictTitle: g.title || LF.t('词典'),
            styles: g.styles || '',
            glossary: e0.glossary,
            text: LF.glossaryText ? LF.glossaryText(e0.glossary) : String(e0.glossary || '')
          });
        });
      }
      return {
        key: key,
        word: tok.surface,
        base: tok.base || tok.surface,
        reading: picked.reading || tok.reading || '',
        meaning: picked.meaning || tok.meaning || '',
        meaningSections: meaningSections.length ? meaningSections : undefined,
        pos: tok.pos || '',
        freq: resolvedFreq,
        pitchPosition: pView && pView.position != null ? pView.position : null,
        pitchPattern: pView && pView.pattern ? pView.pattern : '',
        pitchReading: pView && pView.reading ? pView.reading : '',
        sentence: sentence,
        translation: translation,
        lang: lang,
        source: ctx.source || '',
        sourceTime: ctx.sourceTime || '',
        imageData: media && media.imageData ? media.imageData : '',
        audioData: media && media.audioData ? media.audioData : '',
        audioExt: media && media.audioExt ? media.audioExt : '',
        wordAudioData: wordAudioData,
        wordAudioExt: wordAudioExt,
        anki: Object.assign({}, media || {}, wordAudioData ? { wordAudioData: wordAudioData, wordAudioExt: wordAudioExt } : {})
      };
    };

    const existingCardInit = LF.data.cards.find((c) => c.key === key);
    const sendsToAnki = () => !!(LF.anki && LF.anki.enabled() && LF.anki.config().autoSync);
    const syncCardBtnLabels = (rec) => {
      const cb = card.querySelector('[data-card]');
      const ab = card.querySelector('[data-anki]');
      if (cb) {
        if (!rec) {
          cb.textContent = LF.t('＋ 制卡');
          cb.title = LF.t('按默认多词典规则一键制卡');
        } else if (rec.ankiNoteId) {
          cb.textContent = LF.t('✓ 已入 Anki');
          cb.title = LF.t('已保存至本地复习并同步到 Anki (#{0})', rec.ankiNoteId);
        } else if (rec.ankiRemoved) {
          cb.textContent = LF.t('＋ 重新加入 Anki');
          cb.title = LF.t('这张卡片已从 Anki 删除，点击重新加入');
        } else if (rec.ankiError) {
          cb.textContent = LF.t('⚠ 仅本地·重试');
          cb.title = LF.t('本地卡片已保存，但 Anki 未接受：{0}（点击重试发送）', rec.ankiError);
        } else if (sendsToAnki()) {
          cb.textContent = LF.t('＋ 加入 Anki');
          cb.title = LF.t('已在本地复习中，点击加入 Anki');
        } else {
          cb.textContent = LF.t('✓ 本地已存');
          cb.title = LF.t('已加入复习');
        }
      }
      if (ab) {
        if (rec && rec.ankiNoteId) {
          ab.textContent = '✓ Anki';
          ab.title = LF.t('已同步到 Anki (#{0})', rec.ankiNoteId);
        } else if (rec && rec.ankiRemoved) {
          ab.textContent = '＋ Anki';
          ab.title = LF.t('这张卡片已从 Anki 删除，点击重新加入');
        } else if (rec && rec.ankiError) {
          ab.textContent = LF.t('⚠ 重试 Anki');
          ab.title = LF.t('上次同步失败：{0}', rec.ankiError);
        } else {
          ab.textContent = 'Anki';
          ab.title = LF.t('发送到 Anki');
        }
      }
    };
    syncCardBtnLabels(existingCardInit);
    const findCard = () => LF.data.cards.find((c) => c.key === key);
    if (existingCardInit && existingCardInit.ankiNoteId && LF.anki && LF.anki.enabled()) {
      LF.anki.verifyCard(existingCardInit.id).then((there) => {
        if (there === false && card.isConnected) syncCardBtnLabels(findCard());
      });
    }

    const doAnki = async (btn) => {
      if (!LF.anki || !LF.anki.enabled()) {
        toast(LF.t('先在设置里开启 AnkiConnect'), 'warn');
        return;
      }
      let existing = findCard();
      if (existing && existing.ankiNoteId) {
        const there = await LF.anki.verifyCard(existing.id);
        existing = findCard();
        if (there !== false) {
          toast(there ? LF.t('这张卡片已经在 Anki 里') : LF.t('连接不上 Anki，请确认 Anki 已打开'), there ? undefined : 'warn');
          syncCardBtnLabels(existing);
          return;
        }
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = LF.t('发送中…');
      }
      try {
        const media = ctx.captureMedia ? await ctx.captureMedia() : {};
        /* For a saved card this only fills what is missing, so its own text and media stay together. */
        const payload = await buildCardPayload(media);
        payload.skipAutoAnki = true;
        const r = await LF.createCard(payload);
        const rec = r.card;
        if (!r.existing) {
          tok.status = LF.STATUS.LEARNING;
          card.querySelectorAll('[data-status]').forEach((x) => x.classList.toggle('is-on', x.dataset.status === LF.STATUS.LEARNING));
          if (ctx.onStatus) ctx.onStatus(LF.STATUS.LEARNING);
        }
        const ankiExtras = r.existing && (rec.hasImage || rec.hasAudio || rec.hasWordAudio) ? {} : payload.anki;
        await LF.anki.addCard(rec, ankiExtras);
        toast(LF.t('已发送到 Anki：{0}', rec.word));
        syncCardBtnLabels(rec);
        if (btn) btn.disabled = false;
      } catch (e) {
        const latest = LF.data.cards.find((c) => c.key === key);
        toast(LF.t('Anki 制卡失败：{0}', e.message || e), 'warn');
        syncCardBtnLabels(latest);
        if (btn) btn.disabled = false;
      }
    };

    const openCustomBuilder = async () => {
      const hostRoot = card.getRootNode ? card.getRootNode() : document;
      const container = hostRoot && hostRoot !== document ? card.parentNode : (ctx.container || document.body);
      const basePayload = await buildCardPayload({});
      ui.openCardBuilder({
        container: container,
        payload: basePayload,
        lookupRes: resolvedLookup,
        builtinMeaning: meaning,
        captureMedia: ctx.captureMedia,
        toast: toast,
        onSaved: (savedRec) => {
          tok.status = LF.STATUS.LEARNING;
          card.querySelectorAll('[data-status]').forEach((x) => x.classList.toggle('is-on', x.dataset.status === LF.STATUS.LEARNING));
          syncCardBtnLabels(savedRec || LF.data.cards.find((c) => c.key === key));
          if (ctx.onStatus) ctx.onStatus(LF.STATUS.LEARNING);
        }
      });
    };

    const cardBtn = card.querySelector('[data-card]');
    cardBtn.addEventListener('click', async () => {
      const curExisting = LF.data.cards.find((c) => c.key === key);
      if (curExisting && curExisting.ankiError && !curExisting.ankiNoteId && LF.anki && LF.anki.enabled()) {
        return doAnki(cardBtn);
      }
      if (dictCfg.cardCustomMode) {
        return openCustomBuilder();
      }
      if (curExisting && (curExisting.ankiNoteId || curExisting.ankiRemoved || sendsToAnki()) && LF.anki && LF.anki.enabled()) {
        return doAnki(cardBtn);
      }
      cardBtn.disabled = true;
      cardBtn.textContent = LF.t('创建中…');
      try {
        const media = ctx.captureMedia ? await ctx.captureMedia() : {};
        const payload = await buildCardPayload(media);
        const r = await LF.createCard(payload);
        cardBtn.disabled = false;
        syncCardBtnLabels(r.card);
        if (r.ankiError) {
          toast(LF.t('本地卡片已保存，但 Anki 失败：{0}', r.ankiError), 'warn');
        } else if (r.ankiSynced) {
          toast(LF.t('已创建卡片并同步至 Anki：{0}', r.card.word));
        } else {
          toast(r.existing ? LF.t('该单词已在本地复习队列中') : LF.t('已加入本地复习队列'));
        }
        tok.status = LF.STATUS.LEARNING;
        card.querySelectorAll('[data-status]').forEach((x) => x.classList.toggle('is-on', x.dataset.status === LF.STATUS.LEARNING));
        if (ctx.onStatus) ctx.onStatus(LF.STATUS.LEARNING);
      } catch (e) {
        cardBtn.disabled = false;
        syncCardBtnLabels(LF.data.cards.find((c) => c.key === key));
        toast(LF.t('制卡失败：{0}', e.message || e), 'warn');
      }
    });
    const editCardBtn = card.querySelector('[data-card-edit]');
    if (editCardBtn) editCardBtn.addEventListener('click', openCustomBuilder);
    const ankiBtn = card.querySelector('[data-anki]');
    if (ankiBtn) ankiBtn.addEventListener('click', () => doAnki(ankiBtn));

    /* Real human pronunciation audio resolution, playback & multi-source switcher */
    const speakBtn = card.querySelector('[data-speak]');
    const audioLbl = card.querySelector('[data-audio-lbl]');
    const audioSel = card.querySelector('[data-audio-sel]');
    const audioHint = card.querySelector('[data-audio-hint]');
    let resolvedAudioCands = [];
    let audioSourceSelected = false;

    const ensureAudioCandidates = async () => {
      const previous = audioSel && resolvedAudioCands[Number(audioSel.value)]?.url;
      if (!LF.audio || !LF.audio.resolve) {
        resolvedAudioCands = [];
        return resolvedAudioCands;
      }
      resolvedAudioCands = await LF.audio.resolve({ term: lookupTerm, reading: tok.reading || '', surface: tok.surface });
      if (!card.isConnected) return resolvedAudioCands;
      if (audioSel) {
        audioSel.hidden = resolvedAudioCands.length <= 1;
        audioSel.innerHTML = resolvedAudioCands
          .map((c, idx) => '<option value="' + idx + '">' + esc(c.sourceName || c.label || (LF.t('来源 {0}', idx + 1))) + '</option>')
          .join('');
        const idx = resolvedAudioCands.findIndex((c) => c.url === previous);
        audioSel.value = String(Math.max(0, idx));
      }
      return resolvedAudioCands;
    };

    const playWordAudio = async (forcedIndex, silentIfMissing) => {
      if (!LF.audio || !LF.audio.play) {
        if (!silentIfMissing) toast(LF.t('未加载发音模块'), 'warn');
        return;
      }
      if (speakBtn) speakBtn.disabled = true;
      if (audioLbl) audioLbl.textContent = '…';
      try {
        const cands = await ensureAudioCandidates();
        if (ctx.videoLookup && !card.isConnected) return;
        const idx = typeof forcedIndex === 'number'
          ? forcedIndex
          : (audioSel && !audioSel.hidden && (!ctx.videoLookup || audioSourceSelected) ? Number(audioSel.value) : undefined);
        const r = await LF.audio.play({
          term: lookupTerm,
          reading: tok.reading || '',
          surface: tok.surface,
          lang: lang,
          candidates: cands,
          index: idx,
          allowTts: ctx.videoLookup ? false : undefined,
          isCurrent: ctx.videoLookup ? () => card.isConnected : undefined
        });
        if (!card.isConnected) return;
        if (r.ok) {
          if (audioLbl) audioLbl.textContent = r.isHuman ? LF.t('真人') : LF.t('合成');
          if (audioHint) audioHint.textContent = (r.isHuman ? LF.t('真人发音：') : LF.t('备用语音：')) + r.sourceName;
        } else {
          if (audioLbl) audioLbl.textContent = LF.t('无录音');
          if (audioHint) audioHint.textContent = r.reason || LF.t('暂无真人发音');
          if (!silentIfMissing) toast(r.reason || LF.t('未找到该词的真人发音'), 'warn');
        }
      } finally {
        if (speakBtn) speakBtn.disabled = false;
      }
    };
    speakBtn.addEventListener('click', () => playWordAudio(undefined, false));
    if (audioSel) audioSel.addEventListener('change', () => {
      if (ctx.videoLookup) audioSourceSelected = true;
      else playWordAudio(undefined, false);
    });
    if (!ctx.videoLookup && LF.audio && LF.audio.config && LF.audio.config().autoPlayOnLookup) {
      playWordAudio(undefined, true);
    }
    card.querySelector('[data-dict]').addEventListener('click', () => {
      const q = encodeURIComponent(tok.surface);
      const url =
        typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL
          ? chrome.runtime.getURL('pages/dictionary/index.html') + '?q=' + q + '&lang=' + lang
          : '../dictionary/index.html?q=' + q + '&lang=' + lang;
      window.open(url, '_blank');
    });
    const saveBtn = card.querySelector('[data-savedef]');
    if (saveBtn) {
      const doSave = async () => {
        const input = card.querySelector('[data-def]');
        const text = (input.value || '').trim();
        if (!text) return;
        await LF.defineWord(key, text);
        tok.meaning = text;
        card.querySelector('[data-meaning]').textContent = text;
        card.querySelector('.lf-lookup__def').remove();
        toast(LF.t('释义已保存'));
      };
      saveBtn.addEventListener('click', doSave);
      card.querySelector('[data-def]').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doSave();
      });
    }

    if (builtinPitch && (!LF.data.settings.dictionary || LF.data.settings.dictionary.showPitch !== false)) {
      const view = {
        reading: builtinPitch.reading,
        morae: LF.morae(builtinPitch.reading),
        pattern: LF.patternFromPosition(builtinPitch.position, LF.morae(builtinPitch.reading).length),
        position: builtinPitch.position,
        source: LF.t('内置示例音调')
      };
      card.querySelector('[data-pitch]').innerHTML = ui.pitchLine(view);
    }
    const timed = (p, ms, fallback) => Promise.race([
      p,
      new Promise((resolve) => setTimeout(() => resolve(fallback), ms))
    ]);
    Promise.resolve()
      .then(() => timed(LF.dictLookup(lookupTerm, tok.reading, { surface: tok.surface, pos: tok.pos || '' }), 2500, { groups: [], readingCandidates: [], frequencies: [], bestFrequency: null, pitches: [], mediaMap: {}, matchType: 'none' }))
      .then((res) => {
        if (!card.isConnected) return;
        resolvedLookup = res;
        const pitch = res.pitches || [];
        const freq = res.bestFrequency || null;
        const allFreqs = res.frequencies || [];
        if (pitch.length) {
          const pv = LF.pitchView ? LF.pitchView(pitch[0], tok.reading) : null;
          if (pv) resolvedPitch = pv;
        }
        if (freq && typeof freq.rank === 'number') {
          resolvedFreq = Math.round(freq.rank);
        }
        if (pitch.length && (!LF.data.settings.dictionary || LF.data.settings.dictionary.showPitch !== false)) {
          const pitchHtml = ui.pitchLines(pitch, tok.reading);
          if (pitchHtml) card.querySelector('[data-pitch]').innerHTML = pitchHtml;
        }
        if (showFreq) {
          const freqBox = card.querySelector('[data-freq-box]');
          if (freqBox) {
            if (freqDisplayMode === 'all' && allFreqs.length) {
              freqBox.innerHTML = allFreqs.slice(0, 4).map((f) => {
                const v = f.display || (f.frequencyMode === 'occurrence-based' ? LF.t('{0} 次', Math.round(f.rank || 0).toLocaleString(LF.locale())) : '#' + Math.round(f.rank || 0));
                return '<span class="lf-freq-chip"><b>' + esc((f.title || LF.t('词频')).slice(0, 12)) + '</b> ' + esc(v) + '</span>';
              }).join('');
            } else if (freq && typeof freq.rank === 'number') {
              const srcTag = freq.title ? esc(freq.title.slice(0, 12)) + ' ' : '';
              const valTag = freq.mode === 'occurrence-based'
                ? (freq.display || LF.t('{0} 次', Math.round(freq.occurrence || 0)))
                : (freq.display && freq.display !== String(freq.rank) ? freq.display : '#' + Math.round(freq.rank));
              freqBox.innerHTML = '<span class="lf-freq-chip" title="' + LF.t('来源：{0}', esc(freq.title || LF.t('词频词典'))) + '"><b>' + srcTag + '</b>' + esc(valTag) + '</span>';
            }
          }
        }
        // Optional kanji breakdown when kanji dictionary is installed
        if (/[\u3400-\u4dbf\u4e00-\u9fff]/.test(lookupTerm)) {
          const kanjiReq = LF.dict && LF.dict.lookupKanji
            ? LF.dict.lookupKanji(lookupTerm).catch(() => [])
            : (LF.bg ? LF.bg('lf-dict-kanji', { text: lookupTerm }).catch(() => []) : Promise.resolve([]));
          Promise.resolve(kanjiReq).then((kList) => {
            const kb = card.querySelector('[data-kanji]');
            if (!card.isConnected || !kb || !Array.isArray(kList) || !kList.length) return;
            kb.innerHTML =
              '<details class="lf-dict-group"><summary class="lf-dict-group__head"><b>' + LF.t('汉字信息') + '</b><span>' + LF.t('{0} 字', kList.length) + '</span></summary>' +
              '<div class="lf-kanji-mini">' +
              kList.map((k) => {
                const e = k.entries[0];
                return '<div class="lf-kanji-mini__row"><b>' + esc(k.character) + '</b><span>' +
                  esc([
                    e.onyomi && e.onyomi.length ? LF.t('音:') + e.onyomi.slice(0, 3).join('・') : '',
                    e.kunyomi && e.kunyomi.length ? LF.t('训:') + e.kunyomi.slice(0, 3).join('・') : '',
                    e.meanings && e.meanings.length ? e.meanings.slice(0, 3).join('; ') : ''
                  ].filter(Boolean).join(' · ')) +
                  '</span></div>';
              }).join('') +
              '</div></details>';
          });
        }
        const bindSecondaryClicks = (containerBox) => {
          containerBox.querySelectorAll('.lf-dict-entry').forEach((el) => {
            el.addEventListener('click', async (e) => {
              const link = e.target.closest('.lf-gloss-link');
              if (!link) return;
              e.preventDefault();
              e.stopPropagation();
              const term = link.dataset.term;
              if (!term) return;
              const request = ++secondaryRequest;
              let base = term;
              let reading = '';
              let pos = '';
              if (LF.analyzeLines) {
                try {
                  const lines = await LF.analyzeLines([term], 'ja');
                  const main = (lines && lines[0] || []).find((t) => t.isWord && !t.grammar);
                  if (main) {
                    base = main.base || term;
                    reading = main.reading || '';
                    pos = main.pos || '';
                  }
                } catch (err) {}
              }
              if (!card.isConnected || request !== secondaryRequest) return;
              const entry = LF.lookup(term, 'ja');
              const inf = base === term && LF.lookupInflected ? LF.lookupInflected(term, 'ja') : null;
              if (inf && inf.base) base = inf.base;
              const root = LF.lookup(base, 'ja') || entry;
              const key2 = LF.wordKey('ja', { surface: term, base: root ? root.base || base : base });
              const token = {
                surface: term,
                base: root ? root.base || base : base,
                reading: reading || (root ? root.reading : ''),
                meaning: root ? root.meaning : '',
                pos: pos || (root ? root.pos : ''),
                freq: root ? root.freq : null,
                key: key2,
                status: LF.statusOf(key2),
                isWord: true
              };
              if (ctx.openSecondary) {
                ctx.openSecondary(token);
                return;
              }
              const hostRoot2 = card.getRootNode ? card.getRootNode() : document;
              const container = hostRoot2 && hostRoot2 !== document ? card.parentNode : ctx.container;
              ui.showLookup({
                token,
                lang: 'ja',
                anchor: card,
                container: container,
                sentence: sentence,
                translation: translation,
                source: ctx.source || '',
                toast: toast,
                onStatus: ctx.onStatus,
                captureMedia: ctx.captureMedia
              });
            });
          });
        };
        const renderImportedForTheme = () => {
          if (!card.isConnected || !resolvedLookup) return;
          const darkNow = (LF.resolvedTheme ? LF.resolvedTheme() : 'dark') === 'dark';
          card.classList.toggle('lf-lookup--dark', darkNow);
          card.dataset.theme = darkNow ? 'dark' : 'light';
          const rootNow = card.getRootNode ? card.getRootNode() : document;
          if (LF.ensureDictStyles) {
            LF.ensureDictStyles(rootNow, (resolvedLookup.groups || []).concat(resolvedLookup.readingCandidates || []), { dark: darkNow });
          }
          const htmlNow = ui.dictSections(resolvedLookup, { dark: darkNow });
          if (box) {
            box.innerHTML = htmlNow;
            bindSecondaryClicks(box);
          }
        };
        onThemeSync = (ev) => {
          if (!card.isConnected) return;
          if (!ev || !ev.detail || ev.detail.what === 'settings' || ev.type === 'change') {
            renderImportedForTheme();
          }
        };
        window.addEventListener('lf-change', onThemeSync);
        if (window.matchMedia) {
          try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onThemeSync); } catch (e) {}
        }
        const hostRoot = card.getRootNode ? card.getRootNode() : document;
        const isDarkPopupNow = card.classList.contains('lf-lookup--dark');
        if (LF.ensureDictStyles) {
          LF.ensureDictStyles(hostRoot, (res.groups || []).concat(res.readingCandidates || []), { dark: isDarkPopupNow });
        }
        const html = ui.dictSections(res, { dark: isDarkPopupNow });
        const meaningEl = card.querySelector('[data-meaning]');
        if (meaningEl && !meaning) {
          if (res.groups && res.groups.length) meaningEl.hidden = true;
          else meaningEl.innerHTML = '<em>' + LF.t('内置词库没有这个词。可导入 Yomitan 词典，或在下方手动补充释义。') + '</em>';
        }
        const dictBar = card.querySelector('[data-dict-bar]');
        const box = card.querySelector('[data-imported]');
        if (dictBar && res.groups && res.groups.length > 1) {
          dictBar.hidden = false;
          const foldBtn = dictBar.querySelector('[data-fold-all]');
          if (foldBtn) {
            foldBtn.addEventListener('click', () => {
              const ds = box.querySelectorAll('details.lf-dict-group');
              const anyOpen = Array.from(ds).some((d) => d.open);
              ds.forEach((d) => { d.open = !anyOpen; });
              foldBtn.textContent = anyOpen ? LF.t('全部展开') : LF.t('全部折叠');
            });
          }
        }
        if (box) {
          box.innerHTML = html;
          bindSecondaryClicks(box);
        }
        repositionAtAnchor();
      })
      .catch(() => {});

    card._close = close;
    return card;
  };

  ui.placeLookup = function (card, anchor, container) {
    card.style.position = 'fixed';
    card.style.zIndex = '2147483000';
    if (!card.isConnected) (container || document.body).appendChild(card);
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const margin = 12;
    const cfgMaxH = Math.max(240, Math.min(640, Number(LF.getSetting('dictionary.popupMaxHeight', 430)) || 430));
    if (anchor && anchor.getBoundingClientRect) {
      const r = anchor.getBoundingClientRect();
      const cw = Math.min(card.offsetWidth || 390, vw - margin * 2);
      let left = Math.min(Math.max(margin, r.left + r.width / 2 - cw / 2), vw - cw - margin);
      card.style.left = Math.max(margin, left) + 'px';
      const spaceAbove = r.top - margin * 2;
      const spaceBelow = vh - r.bottom - margin * 2;
      if (spaceAbove >= 220 || spaceAbove >= spaceBelow) {
        const capH = Math.min(cfgMaxH, Math.max(200, spaceAbove));
        card.style.maxHeight = capH + 'px';
        const ch = Math.min(card.offsetHeight || capH, capH);
        card.style.top = Math.max(margin, r.top - ch - 10) + 'px';
      } else {
        const capH = Math.min(cfgMaxH, Math.max(200, spaceBelow));
        card.style.maxHeight = capH + 'px';
        card.style.top = Math.min(vh - margin - 120, r.bottom + 10) + 'px';
      }
    } else {
      const cw = Math.min(card.offsetWidth || 390, vw - margin * 2);
      const capH = Math.min(cfgMaxH, vh - margin * 2);
      card.style.maxHeight = capH + 'px';
      card.style.left = Math.max(margin, Math.round((vw - cw) / 2)) + 'px';
      card.style.top = Math.max(margin, Math.round((vh - Math.min(card.offsetHeight || 360, capH)) / 2)) + 'px';
    }
    return card;
  };

  ui.showLookup = function (ctx) {
    const scope = (ctx && ctx.container && ctx.container.getRootNode) ? ctx.container.getRootNode() : document;
    (scope.querySelectorAll ? scope : document).querySelectorAll('.lf-lookup').forEach((el) => el._close && el._close());
    let cleaned = false;
    let docTimer = null;
    const onDoc = (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (card.contains(e.target) || path.includes(card) || path.some((n) => n && n.classList && n.classList.contains('lf-cb-back'))) return;
      card._close();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') card._close();
    };
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (docTimer) clearTimeout(docTimer);
      document.removeEventListener('mousedown', onDoc, true);
      document.removeEventListener('keydown', onKey);
    };
    const origOnClose = ctx.onClose;
    const card = ui.lookup(Object.assign({}, ctx, {
      onClose: () => {
        cleanup();
        if (origOnClose) origOnClose();
      }
    }));
    ui.placeLookup(card, ctx.anchor, ctx.container);
    docTimer = setTimeout(() => {
      if (!cleaned && card.isConnected) document.addEventListener('mousedown', onDoc, true);
    }, 0);
    document.addEventListener('keydown', onKey);
    return card;
  };

  ui.sortByStatus = function (words) {
    const order = { UNKNOWN: 0, LEARNING: 1, KNOWN: 2, IGNORED: 3 };
    return words
      .slice()
      .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || (a.freq ?? 99999) - (b.freq ?? 99999));
  };

  ui.ring = function (pct, color, label) {
    const r = 46;
    const c = 2 * Math.PI * r;
    const dash = (Math.max(0, Math.min(100, pct)) / 100) * c;
    return (
      '<div class="lf-ring"><svg width="116" height="116" viewBox="0 0 116 116">' +
      '<circle cx="58" cy="58" r="' + r + '" fill="none" stroke="var(--lf-line)" stroke-width="9"/>' +
      (dash < 1 ? '' : '<circle cx="58" cy="58" r="' + r + '" fill="none" stroke="' + (color || 'var(--lf-orange)') + '" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + dash + ' ' + c + '"/>') +
      '</svg><div class="lf-ring__val"><b>' + pct + '%</b><span>' + (label || LF.t('理解度')) + '</span></div></div>'
    );
  };

  /* The last 7 days: one column a day, split into reviews, new cards and lookups. */
  const dayParts = () => [['reviews', LF.t('复习')], ['cards', LF.t('制卡')], ['lookups', LF.t('查词')]];
  ui.dayBars = function (data) {
    const sum = (d) => d.reviews + d.cards + d.lookups;
    /* A quiet week should look quiet: two actions never fill the chart. */
    const top = Math.max(8, ...data.map(sum));
    const cols = data.map((d, i) => {
      const n = sum(d);
      const day = i === data.length - 1 ? LF.t('今天') : d.label;
      const date = new Date(d.key + 'T12:00').toLocaleDateString(LF.locale(), { month: 'long', day: 'numeric' });
      const text = LF.t('{0}，', date) + (n ? dayParts().filter(([k]) => d[k]).map(([k, name]) => LF.t('{0} {1} 次', name, d[k])).join(LF.t('，')) : LF.t('没有学习记录'));
      return (
        '<div class="lf-days__col' + (i === data.length - 1 ? ' is-today' : '') + '" tabindex="0" role="img" aria-label="' + text + '">' +
        '<div class="lf-days__track">' +
        (n
          ? '<b class="lf-days__n">' + n + '</b><div class="lf-days__bar" style="height:' + (n / top) * 100 + '%">' +
            dayParts().filter(([k]) => d[k]).map(([k]) => '<i data-k="' + k + '" style="flex-grow:' + d[k] + '"></i>').join('') + '</div>'
          : '') +
        '</div><span class="lf-days__label">' + day + '</span>' +
        '<div class="lf-days__tip"><small>' + date + '</small>' +
        (n
          ? dayParts().map(([k, name]) => '<span><i data-k="' + k + '"></i><b>' + d[k] + '</b>' + name + '</span>').join('')
          : '<span>' + LF.t('没有学习记录') + '</span>') +
        '</div></div>'
      );
    });
    return (
      '<div class="lf-days">' + cols.join('') + '</div>' +
      '<div class="lf-days__legend">' +
      dayParts().map(([k, name]) => '<span><i data-k="' + k + '"></i>' + name + '<b>' + data.reduce((a, d) => a + d[k], 0) + '</b></span>').join('') +
      '</div>'
    );
  };

  ui.langSelect = function (id, value) {
    return (
      '<select class="lf-select" id="' + id + '">' +
      LF.LANGS.map((l) => '<option value="' + l.code + '"' + (l.code === value ? ' selected' : '') + '>' + l.name + ' · ' + l.native + '</option>').join('') +
      '</select>'
    );
  };

  /* Shared real-DOM live subtitle & status preview (reuses ui.renderLine + ui.applyDisplayClasses). */
  ui.createSubtitlePreview = function (container, opts) {
    const o = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'lf-sub-preview';
    wrap.innerHTML =
      '<div class="lf-sub-preview__stage">' +
      '<div class="lf-sub-preview__backdrop">' +
      '<div class="lf-sub-preview__glow"></div>' +
      '<div class="lf-sub-preview__noren"><span>' + '紡' + '</span><span>ぐ</span></div>' +
      '<div class="lf-sub-preview__tag">' + LF.t('效果预览') + '</div>' +
      '</div>' +
      '<div class="lf-sub-preview__layer">' +
      '<div class="lf-sub-box lf-sub-preview__box">' +
      '<div class="lf-sub-line lf-sub-preview__line"></div>' +
      '<div class="lf-sub-sec lf-sub-preview__sec">' + LF.t('今天去了车站附近一家安静又好吃的拉面店。') + '</div>' +
      '</div></div></div>' +
      '<div class="lf-sub-preview__legend">' +
      '<span>' + LF.t('示例词态：<b>今日</b>（已掌握） · <b>駅</b>（学习中+已制卡） · <b>静か</b>（未知、适合学习） · <b>近く</b>（追踪） · <b>店</b>（忽略）') + '</span>' +
      '</div>';
    container.innerHTML = '';
    container.appendChild(wrap);

    const stage = wrap.querySelector('.lf-sub-preview__stage');
    const layer = wrap.querySelector('.lf-sub-preview__layer');
    const box = wrap.querySelector('.lf-sub-preview__box');
    const line = wrap.querySelector('.lf-sub-preview__line');
    const sec = wrap.querySelector('.lf-sub-preview__sec');

    const sampleTokens = [
      { surface: '今日', base: '今日', reading: 'きょう', surfaceReading: 'きょう', meaning: LF.t('今天'), isWord: true, grammar: false, status: LF.STATUS.KNOWN, key: 'preview:今日' },
      { surface: 'は', isWord: true, grammar: true },
      { surface: '駅', base: '駅', reading: 'えき', surfaceReading: 'えき', meaning: LF.t('车站'), isWord: true, grammar: false, status: LF.STATUS.LEARNING, hasCard: true, key: 'preview:駅' },
      { surface: 'の', isWord: true, grammar: true },
      { surface: '近く', base: '近く', reading: 'ちかく', surfaceReading: 'ちかく', meaning: LF.t('附近'), isWord: true, grammar: false, status: LF.STATUS.UNKNOWN, tracked: true, key: 'preview:近く' },
      { surface: 'で', isWord: true, grammar: true },
      { surface: '静か', base: '静か', reading: 'しずか', surfaceReading: 'しずか', meaning: LF.t('安静'), isWord: true, grammar: false, status: LF.STATUS.UNKNOWN, recommended: true, freq: 1200, key: 'preview:静か' },
      { surface: 'な', isWord: true, grammar: true },
      { surface: '店', base: '店', reading: 'みせ', surfaceReading: 'みせ', meaning: LF.t('店'), isWord: true, grammar: false, status: LF.STATUS.IGNORED, key: 'preview:店' },
      { surface: '。', isWord: false, grammar: false }
    ];

    function update(look) {
      const s = LF.data.settings;
      ui.applyDisplayClasses(stage, s);
      ui.renderLine(line, sampleTokens, 'ja', { markRecommended: false });
      ui.applyLook(stage, box, look || s.look.web);
      layer.style.bottom = Math.min(40, (look || s.look.web).bottom) + '%';
      sec.style.display = s.showSecondary === false ? 'none' : '';
    }

    update(o.look);
    return { el: wrap, update: update };
  };

  /* keep the rail badge fresh in every page */
  window.addEventListener('lf-change', () => ui.paintDue());
})(typeof window !== 'undefined' ? window : globalThis);
