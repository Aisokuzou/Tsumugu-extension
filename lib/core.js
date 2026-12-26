/* Tsumugu core — shared by the page UI and the in-page subtitle overlay.
   No third-party code. */
(function (root) {
  'use strict';
  const LF = (root.LF = root.LF || {});
  LF.VERSION = '1.9.0';

  /* ------------------------------------------------------- interface language
     Texts are written in Simplified Chinese in the code and are their own key; {0} marks a value.
     locales/<language>.json holds the other languages; tools/build.mjs fails when a text has no
     translation. A translation can pick a word by number: '{0} {0|card|cards}'. Text after '##'
     only tells apart two uses of the same words and is never shown. */
  LF.UI_LANGS = [['zh-Hans', '简体中文'], ['zh-Hant', '繁體中文'], ['en', 'English']];
  LF.uiLang = 'zh-Hans';
  let texts = null;
  LF.t = function (key, ...args) {
    let s = (texts && texts.ui[key]) || key;
    const note = s.indexOf('##');
    if (note >= 0) s = s.slice(0, note);
    if (!args.length) return s;
    return s
      .replace(/\{(\d)\|([^{}|]*)\|([^{}|]*)\}/g, (all, i, one, many) => (String(args[i]).replace(/<[^>]*>/g, '').trim() === '1' ? one : many))
      .replace(/\{(\d)\}/g, (all, i) => (args[i] == null ? '' : String(args[i])));
  };
  /* The meaning of a built-in word, or of a built-in example, in the interface language. */
  LF.gloss = function (word, meaning) {
    return (texts && texts.words[word]) || meaning;
  };
  LF.locale = function () {
    return { 'zh-Hant': 'zh-TW', en: 'en-US' }[LF.uiLang] || 'zh-CN';
  };
  LF.resolvedLang = function (settings) {
    const want = (settings || LF.data.settings || {}).uiLang;
    if (LF.UI_LANGS.some((l) => l[0] === want)) return want;
    const browser = (typeof chrome !== 'undefined' && chrome.i18n && chrome.i18n.getUILanguage && chrome.i18n.getUILanguage()) || (root.navigator && root.navigator.language) || '';
    if (!/^zh\b/i.test(browser)) return 'en';
    return /hant|tw|hk|mo/i.test(browser) ? 'zh-Hant' : 'zh-Hans';
  };
  const isOwnPage = () => typeof location !== 'undefined' && location.protocol === 'chrome-extension:';
  LF.fetchTexts = (lang) => fetch(chrome.runtime.getURL('locales/' + lang + '.json')).then((r) => r.json());
  LF.loadLanguage = async function (settings) {
    const lang = LF.resolvedLang(settings);
    if (lang !== LF.uiLang) {
      try {
        /* Websites cannot read the file, so a content script asks the background page for it. */
        const got = lang === 'zh-Hans' ? null : isOwnPage() ? await LF.fetchTexts(lang) : await chrome.runtime.sendMessage({ type: 'lf-texts', lang });
        if (lang === 'zh-Hans' || (got && got.ui)) {
          texts = got;
          LF.uiLang = lang;
        }
      } catch (e) { /* the interface stays in the language it has */ }
    }
    if (isOwnPage() && typeof document !== 'undefined') {
      document.documentElement.lang = LF.uiLang === 'zh-Hans' ? 'zh-CN' : LF.uiLang;
      document.title = LF.t(document.title);
      document.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = LF.t(el.innerHTML.trim()); });
    }
    return LF.uiLang;
  };

  /* ---------------------------------------------------------------- languages */
  LF.LANGS = [
    { code: 'ja', get name() { return LF.t('日语'); }, native: '日本語', script: 'japanese', speech: 'ja-JP' },
    { code: 'zh', get name() { return LF.t('中文'); }, native: '中文', script: 'han', speech: 'zh-CN' },
    { code: 'ko', get name() { return LF.t('韩语'); }, native: '한국어', script: 'hangul', speech: 'ko-KR' },
    { code: 'en', get name() { return LF.t('英语'); }, native: 'English', script: 'latin', speech: 'en-US' },
    { code: 'es', get name() { return LF.t('西班牙语'); }, native: 'Español', script: 'latin', speech: 'es-ES' },
    { code: 'fr', get name() { return LF.t('法语'); }, native: 'Français', script: 'latin', speech: 'fr-FR' },
    { code: 'de', get name() { return LF.t('德语'); }, native: 'Deutsch', script: 'latin', speech: 'de-DE' }
  ];
  LF.langName = function (code) {
    const l = LF.LANGS.find((x) => x.code === code);
    return l ? l.name : code;
  };
  LF.langMeta = function (code) {
    return LF.LANGS.find((x) => x.code === code) || LF.LANGS[0];
  };

  /* ------------------------------------------------------------------ status */
  LF.STATUS = { UNKNOWN: 'UNKNOWN', LEARNING: 'LEARNING', KNOWN: 'KNOWN', IGNORED: 'IGNORED' };
  LF.STATUS_LABEL = { get UNKNOWN() { return LF.t('未知'); }, get LEARNING() { return LF.t('学习中'); }, get KNOWN() { return LF.t('已掌握'); }, get IGNORED() { return LF.t('忽略'); } };

  /* ---------------------------------------------------------------- settings */
  LF.DEFAULT_SETTINGS = {
    schema: 5,
    targetLang: 'ja',
    uiLang: 'auto', // auto (the browser's language) | zh-Hans | zh-Hant | en
    showSecondary: true,
    subtitleOffset: 0,
    theme: 'dark',
    dictionary: {
      videoLookupTrigger: 'click',
      showPitch: true,
      showFrequency: true,
      freqDisplayMode: 'priority',
      showDefinitions: true,
      showSentence: true,
      joinCompounds: true,
      cardDictId: 'builtin',
      cardDictIds: ['builtin'],
      cardCustomMode: false,
      popupWidth: 440,
      popupMaxHeight: 480,
      popupFontSize: 15,
      popupLineHeight: 1.65,
      popupLayout: 'single'
    },
    audio: {
      autoPlayOnLookup: false,
      allowTtsFallback: false,
      volume: 1,
      clipMargin: 500, // ms kept before and after a recorded sentence
      sources: [
        { id: 'tofugu', name: 'Tofugu 真人发音', enabled: true, kind: 'pack', license: '下载后离线使用 · Tofugu / WaniKani · CC BY-SA 4.0' },
        { id: 'jisho', name: 'Jisho.org 真人发音', enabled: false, kind: 'online', license: '在线真人录音，仅供自己学习使用' },
        { id: 'wiktionary', name: 'Wiktionary / Lingua Libre', enabled: true, kind: 'online', license: 'CC BY-SA 开源真人录音' },
        { id: 'local-server', name: '本地音频服务（Yomitan 兼容）', enabled: false, kind: 'local', url: 'http://127.0.0.1:5050/?term={term}&reading={reading}', license: '用户本机音频库' },
        { id: 'custom', name: '自定义音频来源', enabled: false, kind: 'custom', url: '', format: 'json', license: '用户自定义来源' }
      ]
    },
    web: {
      readerEnabled: true,
      underline: true,
      hoverLookup: true
    },
    anki: {
      enabled: false,
      url: 'http://127.0.0.1:8765',
      deck: 'Default',
      model: 'Basic',
      fields: {
        Expression: '{word}',
        Reading: '{reading}',
        Meaning: '{meaning}',
        Sentence: '{sentence}',
        Translation: '{translation}',
        Pitch: '{pitch}',
        Audio: '{audio}',
        Image: '{image}'
      },
      tags: 'tsumugu',
      autoSync: true,
      screenshot: true,
      audio: false,
      allowDuplicate: false,
      importMaturity: 'studied',
      importDecks: [],
      autoImportProgress: true,
      autoImportIntervalMin: 30,
      lastImportAt: 0,
      lastImportSummary: null,
      importRules: {
        new: 'skip',
        learning: 'LEARNING',
        relearning: 'LEARNING',
        young: 'LEARNING',
        mature: 'KNOWN',
        suspended: 'skip',
        buried: 'skip',
        matureDays: 21,
        overwritePolicy: 'preserve-manual',
        field: ''
      }
    },
    review: {
      dailyNewLimit: 20,
      dailyReviewLimit: 100,
      requestRetention: 0.9,
      maximumInterval: 36500
    },
    display: {
      marks: true,
      tintWords: false,
      furigana: 'unknown', // unknown | all | hover | none
      glosses: 'none', // none | unknown | hover
      statusStyles: {
        UNKNOWN: { color: '#d9534a', mode: 'always' },
        LEARNING: { color: '#c08019', mode: 'always' },
        KNOWN: { color: '#3f9a6b', mode: 'hover' },
        IGNORED: { color: '#858a99', mode: 'hover' },
        trackedColor: '#5583d9',
        showTracked: true,
        showCardBadge: true,
        highlightLearnable: true,
        underlineThickness: 2,
        underlineOpacity: 0.72
      }
    },
    practice: {
      stop: 'none',
      text: 'always',
      replay: false,
      resumeSeconds: 0 // 0 waits for the learner
    },
    video: {
      showSubtitles: true,
      toolbar: 'auto', // auto | always | hidden
      maxCueChars: 26,
      hideSoundLabels: false,
      syncSubtitles: false,
      syncHintSeen: false,
      autoTranscript: true,
      pause: { onText: true, onCard: true, thenResume: true }
    },
    look: { web: defaultLook(), player: defaultLook() }
  };

  /* ---------------------------------------------------------------- practice
     Separate choices that work together: where the video stops by itself, when the
     Japanese text can be read, and what happens when playback goes on. */
  Object.defineProperty(LF, 'PRACTICE_STOPS', { get: () => [
    ['none', LF.t('不自动暂停')],
    ['start', LF.t('每句开始前停')],
    ['end', LF.t('每句说完后停')],
    ['learnable', LF.t('适合学习的句子说完后停')]
  ] });
  Object.defineProperty(LF, 'PRACTICE_TEXT', { get: () => [
    ['always', LF.t('一直显示')],
    ['stopped', LF.t('自动停下后才显示')],
    ['paused', LF.t('只在暂停时显示')],
    ['learnable', LF.t('播放时只显示适合学习的句子')]
  ] });
  LF.practiceName = (list, id) => (list.find((o) => o[0] === id) || list[0])[1];
  /* Does the video stop by itself at this end ('start' or 'end') of the sentence? */
  LF.stopsAt = function (cue, edge) {
    const stop = LF.data.settings.practice.stop;
    if (stop === 'learnable') return edge === 'end' && LF.isRecommended(cue.tokens, cue.text);
    return stop === edge;
  };
  /* Is the text of this sentence covered right now? `stopped`: playback has stopped on it by itself. */
  LF.coversText = function (cue, playing, stopped) {
    const text = LF.data.settings.practice.text;
    if (!playing || !cue) return false;
    if (text === 'stopped') return !stopped;
    if (text === 'learnable') return !LF.isRecommended(cue.tokens, cue.text);
    return text === 'paused';
  };

  /* ---------------------------------------------------------- subtitle look
     settings.look.web is for videos on websites, settings.look.player for the player. */
  function defaultLook() {
    return {
      size: 1, translationSize: 1, width: 82, bottom: 15, shift: 0,
      backdrop: 0.55, // 0 is no backdrop
      lineHeight: 1.62, color: '#ffffff', translationColor: '#e2ddf0'
    };
  }
  /* [key, name, min, max, step] */
  Object.defineProperty(LF, 'LOOK_SLIDERS', { get: () => [
    ['size', LF.t('日文字号'), 0.7, 1.6, 0.05],
    ['translationSize', LF.t('译文字号'), 0.6, 1.5, 0.05],
    ['width', LF.t('最大宽度'), 55, 95, 1],
    ['bottom', LF.t('离底部的距离'), 2, 85, 1],
    ['shift', LF.t('左右位置'), -40, 40, 1],
    ['backdrop', LF.t('底板深浅'), 0, 0.95, 0.05],
    ['lineHeight', LF.t('行距'), 1.35, 2.05, 0.05]
  ] });
  LF.lookText = function (key, value) {
    const n = Number(value);
    if (key === 'size' || key === 'translationSize') return n.toFixed(2) + '×';
    if (key === 'lineHeight') return n.toFixed(2);
    if (key === 'backdrop') return n ? Math.round(n * 100) + '%' : LF.t('无');
    if (key === 'shift') return n === 0 ? LF.t('居中') : (n > 0 ? '+' : '') + n + '%';
    return n + '%';
  };
  LF.resetLook = function (look, keys) {
    const fresh = defaultLook();
    (keys || Object.keys(fresh)).forEach((k) => { look[k] = fresh[k]; });
  };

  /* ------------------------------------------------- settings from older versions
     Up to schema 4 the options had other names and another layout. Stored settings and
     old backups are converted here, so nobody loses a choice they made. */
  const OLD_PRACTICE = {
    primedListening: { stop: 'start', text: 'paused' },
    intensiveReading: { stop: 'start', text: 'stopped' },
    intensiveListening: { stop: 'end', text: 'stopped' },
    intensiveHybrid: { stop: 'end', text: 'always' },
    oneT: { stop: 'learnable', text: 'learnable', replay: true },
    showOnPause: { stop: 'none', text: 'paused' }
  };
  const OLD_COLORS = {
    UNKNOWN: '#fe4670', LEARNING: '#ff9345', KNOWN: '#00c7a4', IGNORED: '#989eae', trackedColor: '#c6a5fa'
  };
  function upgradeSettings(raw) {
    if (!isObject(raw)) return {};
    if (Number(raw.schema) >= 5) return raw;
    const s = JSON.parse(JSON.stringify(raw));
    const part = (name) => (isObject(s[name]) ? s[name] : (s[name] = {}));
    const [video, display, dictionary, audio, web] = ['video', 'display', 'dictionary', 'audio', 'web'].map(part);
    const move = (from, key, to, name, convert) => {
      if (!(key in from)) return;
      if (!(name in to)) to[name] = convert ? convert(from[key]) : from[key];
      delete from[key];
    };

    const lookOf = (place, v) => {
      const look = {};
      move(place, 'subtitlePosition', look, 'bottom');
      move(place, 'subtitleOffsetX', look, 'shift');
      if (v.subtitleOverlayShade === false) look.backdrop = 0;
      move(v, 'subtitleOverlayShadeOpacity', look, 'backdrop');
      move(v, 'subtitleScaling', look, 'size');
      move(v, 'secondarySubtitleScaling', look, 'translationSize');
      move(v, 'subtitleMaxWidth', look, 'width');
      move(v, 'subtitleLineHeight', look, 'lineHeight');
      move(v, 'subtitleColor', look, 'color');
      move(v, 'secondarySubtitleColor', look, 'translationColor');
      delete v.subtitleOverlayShade;
      return look;
    };
    const look = part('look');
    look.web = Object.assign(lookOf(s, video), look.web);
    /* Before the player had its own look it used the one for websites. */
    const player = isObject(s.playerStyle) ? lookOf(s.playerStyle, isObject(s.playerStyle.video) ? s.playerStyle.video : {}) : { ...look.web };
    look.player = Object.assign(player, look.player);
    delete s.playerStyle;

    const mode = isObject(video.playMode) ? video.playMode : {};
    s.practice = Object.assign({}, OLD_PRACTICE[mode.type],
      mode.autoResume ? { resumeSeconds: Number(mode.autoResumeDelay) || 6 } : null, s.practice);

    const pause = isObject(video.pause) ? video.pause : (video.pause = {});
    move(video, 'pauseOnHover', pause, 'onText', Boolean);
    move(video, 'pauseOnInteraction', pause, 'onCard', (v) => v === 'lookup');
    move(video, 'resumeAfterInteraction', pause, 'thenResume', (v) => v !== false);
    move(video, 'hideSubtitleOverlay', video, 'showSubtitles', (v) => !v);
    move(video, 'removeBracketedSubs', video, 'hideSoundLabels');
    move(video, 'hoverLookups', web, 'hoverLookup');
    move(video, 'audioPadding', audio, 'clipMargin', (v) => (v && v.start != null ? Number(v.start) : 500));

    move(display, 'showKnownStatus', display, 'marks');
    move(display, 'showWordColoring', display, 'tintWords', (v) => v === 'all');
    move(display, 'showReadingSetting', display, 'furigana');
    move(display, 'showWordTranslation', display, 'glosses');
    move(display, 'showSentenceOnHover', dictionary, 'showSentence');
    move(display, 'enableCompoundLookups', dictionary, 'joinCompounds');
    const styles = display.statusStyles;
    if (isObject(styles)) {
      move(styles, 'recommendedOverride', styles, 'highlightLearnable');
      /* A colour that is still the old default follows the new one; a chosen colour stays. */
      const wasDefault = (color, name) => String(color).toLowerCase() === OLD_COLORS[name];
      ['UNKNOWN', 'LEARNING', 'KNOWN', 'IGNORED'].forEach((name) => {
        if (isObject(styles[name]) && wasDefault(styles[name].color, name)) delete styles[name].color;
      });
      if (wasDefault(styles.trackedColor, 'trackedColor')) delete styles.trackedColor;
    }

    /* Options that nothing reads any more. */
    ['playMode', 'autoResume', 'autoResumeDelay', 'autoLookupFirstUnknown', 'dynamicUnpause', 'pauseOffset', 'skipModeRate',
      'autoPlayNext', 'autoPlayAfterSubtitlesLoad', 'delayedPauseOnInteraction', 'hoverLookupsOnlyUnknowns'].forEach((k) => delete video[k]);
    ['showFrequencyStars', 'verticalText'].forEach((k) => delete display[k]);
    ['subtitleFontScale', 'secondaryFontScale'].forEach((k) => delete s[k]);
    return s;
  }
  function withDefaults(raw) {
    const s = mergeDeep(LF.DEFAULT_SETTINGS, upgradeSettings(raw));
    s.schema = LF.DEFAULT_SETTINGS.schema;
    /* Everyone who used a version without this choice had it in Simplified Chinese. */
    if (isObject(raw) && Object.keys(raw).length && !raw.uiLang) s.uiLang = 'zh-Hans';
    return s;
  }

  LF.withDefaults = withDefaults;

  LF.data = {
    settings: JSON.parse(JSON.stringify(LF.DEFAULT_SETTINGS)),
    statuses: {},
    cards: [],
    defs: {},
    stats: { schema: 1, days: {}, streak: 0, lastDay: null },
    lessons: [],
    reviewLog: [],
    lastLookup: null,
    loaded: false
  };

  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  const memory = Object.create(null);
  const KEY = (k) => 'lf.' + k;

  function storageGet(keys) {
    return new Promise((resolve) => {
      if (hasChrome) {
        try {
          chrome.storage.local.get(keys, (v) => {
            if (chrome.runtime && chrome.runtime.lastError) return resolve({});
            resolve(v || {});
          });
        } catch (e) {
          resolve({});
        }
      } else {
        const out = {};
        keys.forEach((k) => {
          if (k in memory) out[k] = memory[k];
        });
        resolve(out);
      }
    });
  }
  function storageSet(obj) {
    return new Promise((resolve) => {
      if (hasChrome) {
        try {
          chrome.storage.local.set(obj, () => {
            if (chrome.runtime && chrome.runtime.lastError) return resolve(false);
            resolve(true);
          });
        } catch (e) {
          resolve(false);
        }
      } else {
        Object.keys(obj).forEach((k) => (memory[k] = obj[k]));
        resolve(true);
      }
    });
  }
  LF.storageGet = storageGet;
  LF.storageSet = storageSet;

  function isObject(v) {
    return v && typeof v === 'object' && !Array.isArray(v);
  }
  function mergeDeep(base, over) {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!isObject(over)) return out;
    Object.keys(over).forEach((k) => {
      if (isObject(base[k]) && isObject(over[k])) out[k] = mergeDeep(base[k], over[k]);
      else out[k] = over[k];
    });
    return out;
  }
  LF.mergeDeep = mergeDeep;
  LF.getSetting = function (path, fallback) {
    let cur = LF.data.settings;
    for (const part of path.split('.')) {
      if (cur == null) return fallback;
      cur = cur[part];
    }
    return cur === undefined ? fallback : cur;
  };
  LF.videoLookupTrigger = function () {
    return LF.getSetting('dictionary.videoLookupTrigger') === 'hover' ? 'hover' : 'click';
  };
  LF.setSetting = async function (path, value) {
    const parts = path.split('.');
    let cur = LF.data.settings;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!isObject(cur[parts[i]])) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
    await LF.save('settings');
    return LF.data.settings;
  };

  /* Schema v3 -> v4: progress refresh is on by default. Until now it was off unless found in
     Settings, so a stored false was just the old default. Turning it off afterwards sticks. */
  function enableProgressRefresh(raw) {
    if (Number(raw.schema) >= 4) return;
    LF.data.settings.anki.autoImportProgress = true;
  }

  LF.load = function () {
    if (LF._loadPromise) return LF._loadPromise;
    LF._loadPromise = (async () => {
      const got = await storageGet(['lf.settings', 'lf.statuses', 'lf.cards', 'lf.defs', 'lf.stats', 'lf.lessons', 'lf.reviewLog']);
      const rawSettings = got['lf.settings'] || {};
      LF.data.settings = withDefaults(rawSettings);
      noteSystemScheme();
      /* Schema v2 -> v3 safe migrations without touching user learning data:
         1. Upgrade legacy unsafe default anki.importMaturity ('all') to 'studied' so new cards are never auto-marked KNOWN.
         2. Migrate single dictionary.cardDictId into multi-source dictionary.cardDictIds. */
      if (!rawSettings.schema || rawSettings.schema < 3) {
        if (rawSettings.anki && rawSettings.anki.importMaturity === 'all' && !rawSettings.anki.importRules) {
          LF.data.settings.anki.importMaturity = 'studied';
        }
        if (rawSettings.dictionary && rawSettings.dictionary.cardDictId && !Array.isArray(rawSettings.dictionary.cardDictIds)) {
          LF.data.settings.dictionary.cardDictIds = [rawSettings.dictionary.cardDictId];
        }
      }
      enableProgressRefresh(rawSettings);
      if (!Array.isArray(LF.data.settings.dictionary.cardDictIds) || !LF.data.settings.dictionary.cardDictIds.length) {
        LF.data.settings.dictionary.cardDictIds = [LF.data.settings.dictionary.cardDictId || 'builtin'];
      }
      /* Current product focus: Japanese as the single active target learning language
         (underlying multi-language schema and any legacy user data are preserved intact). */
      LF.data.settings.targetLang = 'ja';
      LF.data.statuses = got['lf.statuses'] || {};
      LF.data.cards = Array.isArray(got['lf.cards']) ? got['lf.cards'] : [];
      if (LF.fsrs && LF.fsrs.migrateCard) {
        LF.data.cards.forEach((c) => LF.fsrs.migrateCard(c));
      }
      LF.data.defs = got['lf.defs'] || {};
      LF.data.stats = got['lf.stats'] || { schema: 1, days: {}, streak: 0, lastDay: null };
      LF.data.lessons = Array.isArray(got['lf.lessons']) ? got['lf.lessons'] : [];
      LF.data.reviewLog = Array.isArray(got['lf.reviewLog']) ? got['lf.reviewLog'] : [];
      await LF.loadLanguage();
      LF.data.loaded = true;
      /* On extension pages, defer lightweight orphan media cleanup so crashed/legacy
         writes never accumulate indefinitely without slowing page boot. */
      if (!isWebPageOrigin() && typeof setTimeout === 'function' && LF.cardMedia && LF.cardMedia.prune) {
        setTimeout(() => {
          if (LF.data.loaded && Array.isArray(LF.data.cards)) {
            LF.cardMedia.prune(LF.data.cards.map((c) => c && c.id)).catch(() => {});
          }
        }, 1500);
      }
      return LF.data;
    })();
    return LF._loadPromise;
  };

  LF.save = async function (key) {
    await storageSet({ [KEY(key)]: LF.data[key] });
    LF.emitChange(key);
  };
  LF.emitChange = function (what) {
    try {
      const ev = new CustomEvent('lf-change', { detail: { what: what }, bubbles: true });
      if (root.document) root.document.dispatchEvent(ev);
      else if (root.dispatchEvent) root.dispatchEvent(ev);
    } catch (e) {
      /* no DOM (tests) */
    }
  };

  /* ------------------------------------------------------------------ theme */
  LF.resolvedTheme = function (settings) {
    const s = settings || LF.data.settings || {};
    let t = s.theme || 'dark';
    if (t === 'system' && root.matchMedia) {
      t = root.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return t === 'light' ? 'light' : 'dark';
  };
  LF.applyTheme = function (settings) {
    const t = LF.resolvedTheme(settings);
    if (typeof document === 'undefined') return t;
    document.documentElement.dataset.theme = t;
    document.documentElement.style.colorScheme = t;
    noteSystemScheme();
    return t;
  };

  /* The service worker cannot ask whether the system is light or dark, so pages leave a note for it. */
  function noteSystemScheme() {
    if (!hasChrome || !root.matchMedia || LF.data.settings.theme !== 'system') return;
    const light = root.matchMedia('(prefers-color-scheme: light)').matches;
    try {
      chrome.storage.local.get(['lf.systemLight'], (got) => {
        if (!chrome.runtime.lastError && got && got['lf.systemLight'] !== light) chrome.storage.local.set({ 'lf.systemLight': light });
      });
    } catch (e) {}
  }
  if (root.matchMedia) {
    root.matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => {
      if (LF.data.settings.theme !== 'system') return;
      if (typeof location !== 'undefined' && location.protocol === 'chrome-extension:') LF.applyTheme();
      else noteSystemScheme();
      LF.emitChange('settings');
    });
  }

  /* ------------------------------------------------- imported dictionary API
     Extension pages talk to IndexedDB directly through LF.dict (dict-store.js).
     Content scripts only have the page origin's storage, so they ask the service
     worker over messaging; the same calls are used everywhere. */
  LF.bg = function (type, payload) {
    return new Promise((resolve) => {
      if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return resolve(null);
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          resolve(null);
        }
      }, 5000);
      try {
        chrome.runtime.sendMessage(Object.assign({ type: type }, payload || {}), (res) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (chrome.runtime.lastError) resolve(null);
          else resolve(res == null ? null : res);
        });
      } catch (e) {
        done = true;
        clearTimeout(timer);
        resolve(null);
      }
    });
  };
  LF.dictLookup = function (term, reading, opts) {
    if (LF.dict) return LF.dict.lookup(term, reading, opts);
    return LF.bg('lf-dict-lookup', { term: term, reading: reading, opts: opts || {} }).then(
      (r) => r || { groups: [], readingCandidates: [], frequencies: [], bestFrequency: null, pitches: [], matchType: 'none' }
    );
  };
  LF.dictPitch = function (term, reading) {
    if (LF.dict) return LF.dict.pitchFor(term, reading);
    return LF.bg('lf-dict-pitch', { term: term, reading: reading }).then((r) => r || []);
  };
  LF.dictFrequency = function (term, reading) {
    if (LF.dict) return LF.dict.frequencyFor(term, reading);
    return LF.bg('lf-dict-frequency', { term: term, reading: reading }).then((r) => r || null);
  };
  LF.dictBatchFrequencies = async function (items) {
    if (!Array.isArray(items) || !items.length) return new Map();
    if (LF.dict && typeof LF.dict.batchFrequencies === 'function') {
      return LF.dict.batchFrequencies(items);
    }
    const raw = await LF.bg('lf-dict-batch-freq', { items: items });
    const out = new Map();
    if (raw && typeof raw === 'object') {
      Object.keys(raw).forEach((k) => { if (raw[k]) out.set(k, raw[k]); });
    }
    return out;
  };
  LF.dictSearch = function (query, limit) {
    if (LF.dict) return LF.dict.search(query, limit);
    return LF.bg('lf-dict-search', { query: query, limit: limit }).then((r) => r || []);
  };

  /* ---------------------------------------------------------- pitch helpers */
  const SMALL_KANA = 'ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ';
  LF.morae = function (reading) {
    const chars = Array.from(String(reading || '').replace(/[\s・]/g, ''));
    const out = [];
    chars.forEach((ch, i) => {
      if (i > 0 && SMALL_KANA.indexOf(ch) >= 0) out[out.length - 1] += ch;
      else out.push(ch);
    });
    return out;
  };
  LF.patternFromPosition = function (pos, n) {
    if (n <= 0) return '';
    if (pos === 0) return 'L' + 'H'.repeat(Math.max(0, n - 1));
    if (pos === 1) return 'H' + 'L'.repeat(Math.max(0, n - 1));
    if (pos >= n) return 'L' + 'H'.repeat(Math.max(0, n - 1));
    return 'L' + 'H'.repeat(Math.max(0, pos - 1)) + 'L'.repeat(Math.max(0, n - pos));
  };
  LF.positionFromPattern = function (pattern, n) {
    if (!pattern) return null;
    const p = String(pattern).toUpperCase().replace(/[^HL]/g, '');
    if (!p) return null;
    const len = n && n > 0 ? Math.min(n, p.length) : p.length;
    for (let i = 0; i < len - 1; i++) {
      if (p[i] === 'H' && p[i + 1] === 'L') return i + 1;
    }
    if (n && p.length > n) {
      if (p[n - 1] === 'H' && p[n] === 'L') return n;
      if (p[n - 1] === 'H' && p[n] === 'H') return 0;
    }
    return 0;
  };
  LF.accentNumber = function (n) {
    const circled = '⓪①②③④⑤⑥⑦⑧⑨';
    return n >= 0 && n <= 9 ? circled[n] : '[' + n + ']';
  };
  LF.pitchViews = function (entry, fallbackReading) {
    if (!entry || !entry.pitches || !entry.pitches.length) return [];
    const reading = entry.reading || fallbackReading || '';
    const morae = LF.morae(reading);
    const n = morae.length;
    const out = [];
    const seen = new Set();
    for (const item of entry.pitches) {
      if (!item) continue;
      let pattern = item.pattern || '';
      let position = typeof item.position === 'number' && isFinite(item.position) ? item.position : null;
      if (!pattern && position != null && n) pattern = LF.patternFromPosition(position, n);
      if (pattern && position == null && n) position = LF.positionFromPattern(pattern, n);
      if (pattern && n && pattern.length !== n) pattern = pattern.slice(0, n).padEnd(n, pattern[pattern.length - 1] || 'L');
      if (pattern || position != null) {
        const key = reading + '|' + position + '|' + pattern;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          reading: reading,
          morae: morae,
          pattern: pattern,
          position: position,
          nasal: Array.isArray(item.nasal) ? item.nasal : [],
          devoice: Array.isArray(item.devoice) ? item.devoice : [],
          tags: Array.isArray(item.tags) ? item.tags : [],
          source: entry.title || ''
        });
      }
    }
    return out;
  };
  LF.pitchView = function (entry, fallbackReading) {
    const views = LF.pitchViews(entry, fallbackReading);
    return views.length ? views[0] : null;
  };

  /* A small starter pitch set, limited to words whose Tokyo accent is stable.
     Imported pitch dictionaries take precedence. */
  LF.BUILTIN_PITCH = {
    '私': { reading: 'わたし', position: 0 },
    '駅': { reading: 'えき', position: 1 },
    '店': { reading: 'みせ', position: 2 },
    '近く': { reading: 'ちかく', position: 2 },
    '新しい': { reading: 'あたらしい', position: 4 },
    '美味しい': { reading: 'おいしい', position: 3 },
    'ラーメン': { reading: 'らーめん', position: 1 },
    '日本': { reading: 'にほん', position: 2 },
    '日本語': { reading: 'にほんご', position: 0 },
    '学生': { reading: 'がくせい', position: 0 },
    '先生': { reading: 'せんせい', position: 3 },
    '学校': { reading: 'がっこう', position: 0 },
    '友達': { reading: 'ともだち', position: 0 },
    '時間': { reading: 'じかん', position: 0 },
    '今日': { reading: 'きょう', position: 1 },
    '明日': { reading: 'あした', position: 3 },
    '食べる': { reading: 'たべる', position: 2 },
    '見る': { reading: 'みる', position: 1 },
    '行く': { reading: 'いく', position: 0 },
    '来る': { reading: 'くる', position: 1 },
    'する': { reading: 'する', position: 0 },
    'ある': { reading: 'ある', position: 1 },
    'いい': { reading: 'いい', position: 1 },
    'ちょっと': { reading: 'ちょっと', position: 1 },
    'まだ': { reading: 'まだ', position: 1 },
    'この': { reading: 'この', position: 0 },
    'あの': { reading: 'あの', position: 0 },
    'ありがとう': { reading: 'ありがとう', position: 2 },
    'すみません': { reading: 'すみません', position: 4 },
    'いただきます': { reading: 'いただきます', position: 5 },
    'ごちそうさま': { reading: 'ごちそうさま', position: 0 },
    '大丈夫': { reading: 'だいじょうぶ', position: 3 },
    'お願い': { reading: 'おねがい', position: 0 },
    '人': { reading: 'ひと', position: 2 },
    '何': { reading: 'なに', position: 1 },
    '今': { reading: 'いま', position: 1 }
  };
  LF.builtinPitch = function (term) {
    return LF.BUILTIN_PITCH[String(term || '')] || null;
  };

  /* Fill token frequency from imported frequency dictionaries in ONE single
     batched IndexedDB transaction across all tokens (no 120-word cutoff). */
  LF.enrichFrequencies = async function (tokens) {
    if (!tokens || !tokens.length) return 0;
    const seen = new Map();
    tokens.forEach((t) => {
      if (!t.isWord || t.grammar) return;
      const term = t.base || t.surface;
      const r = t.reading || '';
      const k = term + '|' + r;
      if (!seen.has(k)) seen.set(k, { term: term, reading: r, tokens: [] });
      seen.get(k).tokens.push(t);
    });
    const items = Array.from(seen.values());
    if (!items.length) return 0;
    let updated = 0;
    try {
      const freqMap = await LF.dictBatchFrequencies(items.map((it) => ({ term: it.term, reading: it.reading })));
      items.forEach((it) => {
        const f = freqMap.get(it.term + '|' + it.reading);
        if (f && typeof f.rank === 'number' && isFinite(f.rank)) {
          it.tokens.forEach((t) => (t.freq = f.rank));
          updated++;
        }
      });
    } catch (e) {
      /* no dictionary is not an error */
    }
    return updated;
  };

  /* Plain-text rendering of a Yomitan glossary, used for card fields. */
  LF.glossaryText = function (g) {
    if (g == null) return '';
    if (typeof g === 'string') return g;
    if (typeof g === 'number') return String(g);
    if (Array.isArray(g)) return g.map(LF.glossaryText).filter(Boolean).join(' ');
    if (typeof g === 'object') {
      if (g.tag === 'img') return '［' + ((g.data && (g.data.alt || g.data.title)) || LF.t('图片')) + '］';
      if (g.content != null) return LF.glossaryText(g.content);
      if (g.text != null) return LF.glossaryText(g.text);
      if (g.data != null && typeof g.data === 'string') return g.data;
    }
    return '';
  };

  /* Safe whitelist HTML & CSS renderer for Yomitan structured-content glossaries.
     Preserves full Yomitan structuredContentStyle, data-sc-* attributes, table spans,
     line breaks, embedded raster images, and dictionary-scoped styles.css across
     both extension pages and content-script Shadow DOM. */
  const GLOSS_ALLOWED_TAGS = {
    span: 1, div: 1, p: 1, br: 1, ul: 1, ol: 1, li: 1, dl: 1, dt: 1, dd: 1,
    ruby: 1, rt: 1, rp: 1, b: 1, strong: 1, i: 1, em: 1, u: 1, s: 1,
    small: 1, sup: 1, sub: 1, mark: 1, abbr: 1, q: 1, cite: 1,
    table: 1, thead: 1, tbody: 1, tfoot: 1, tr: 1, td: 1, th: 1,
    a: 1, img: 1, details: 1, summary: 1, code: 1, pre: 1, blockquote: 1, hr: 1,
    section: 1, article: 1, header: 1, footer: 1, figure: 1, figcaption: 1
  };
  const SAFE_RASTER_DATA_URI = /^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+$/i;
  const SAFE_DICT_IMG_DATA_URI = /^data:image\/(?:png|jpeg|jpg|gif|webp|avif|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i;

  /* Strictly sanitize dictionary gaiji/glyph SVG into a base64 data URI suitable
     ONLY for <img src="..."> (double defense-in-depth: strips scripts, foreignObject,
     event handlers, external URLs, and CSS imports; browser <img> forbids scripts too). */
  LF.sanitizeSvgToDataUri = function (rawBytesOrText) {
    let text = '';
    if (typeof rawBytesOrText === 'string') {
      text = rawBytesOrText;
    } else if (rawBytesOrText instanceof Uint8Array || ArrayBuffer.isView(rawBytesOrText)) {
      text = new TextDecoder('utf-8').decode(rawBytesOrText);
    } else {
      return '';
    }
    text = text.replace(/\u0000/g, '').trim();
    if (!text || text.length > 256 * 1024) return '';
    if (!/<svg\b/i.test(text)) return '';
    let clean = text
      .replace(/<\?xml[\s\S]*?\?>/gi, '')
      .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
      .replace(/<!ENTITY[\s\S]*?>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\s*(?:script|foreignObject|iframe|object|embed|applet|audio|video|link|meta|base)\b[\s\S]*?<\s*\/\s*(?:script|foreignObject|iframe|object|embed|applet|audio|video|link|meta|base)\s*>/gi, '')
      .replace(/<\s*(?:script|foreignObject|iframe|object|embed|applet|audio|video|link|meta|base)\b[^>]*\/?>/gi, '')
      .replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(?:xlink:)?href\s*=\s*(?:"\s*(?!#)[^"]*"|'\s*(?!#)[^']*')/gi, '')
      .replace(/url\s*\(\s*['"]?\s*(?!#)[^)]+\)/gi, 'none')
      .replace(/@import\b[^;]*;/gi, '')
      .replace(/(?:javascript|vbscript)\s*:/gi, '')
      .replace(/data\s*:\s*text\/html/gi, '');
    if (!/<svg\b/i.test(clean)) return '';
    if (!/\bxmlns\s*=/i.test(clean)) {
      clean = clean.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const u8 = new TextEncoder().encode(clean);
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < u8.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CHUNK)));
    }
    return 'data:image/svg+xml;base64,' + btoa(bin);
  };
  const SAFE_CSS_COLOR = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgb|hsl)a?\(\s*[0-9.%\s,\/deg+-]+\)|[a-z]{2,24}|currentcolor|transparent|inherit)$/i;
  const SAFE_CSS_LENGTH_LIST = /^(?:(?:-?\d+(?:\.\d+)?(?:px|em|rem|%|ex|ch|vw|vh|pt)|0|auto|inherit|initial|unset)(?:\s+|$)){1,4}$/i;
  const SAFE_CSS_FONT_SIZE = /^(?:\d+(?:\.\d+)?(?:px|em|rem|%|pt)|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger|inherit)$/i;
  const SAFE_CSS_LINE_HEIGHT = /^(?:normal|\d+(?:\.\d+)?(?:px|em|rem|%)?|inherit)$/i;
  const SAFE_CSS_BORDER_STYLE = /^(?:(?:none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset)(?:\s+|$)){1,4}$/i;
  const SAFE_CSS_DISPLAY = /^(?:inline|block|inline-block|flex|inline-flex|grid|table|table-row|table-cell|list-item|none|contents)$/i;
  const SAFE_CSS_LIST_STYLE = /^(?:none|disc|circle|square|decimal|decimal-leading-zero|lower-roman|upper-roman|lower-alpha|upper-alpha|cjk-ideographic|hiragana|katakana|"[^"\\;{}]{1,12}"|'[^'\\;{}]{1,12}')$/i;
  const SAFE_CSS_TEXT_SHADOW = /^(?:none|(?:-?\d+(?:\.\d+)?(?:px|em)\s+){2,3}(?:#[0-9a-f]{3,8}|rgba?\([0-9.,%\s]+\)|[a-z]{2,20}))$/i;
  const NAMED_RGB = {
    aliceblue:[240,248,255],antiquewhite:[250,235,215],aqua:[0,255,255],aquamarine:[127,255,212],
    azure:[240,255,255],beige:[245,245,220],bisque:[255,228,196],black:[0,0,0],
    blanchedalmond:[255,235,205],blue:[0,0,255],blueviolet:[138,43,226],brown:[165,42,42],
    burlywood:[222,184,135],cadetblue:[95,158,160],chartreuse:[127,255,0],chocolate:[210,105,30],
    coral:[255,127,80],cornflowerblue:[100,149,237],cornsilk:[255,248,220],crimson:[220,20,60],
    cyan:[0,255,255],darkblue:[0,0,139],darkcyan:[0,139,139],darkgoldenrod:[184,134,11],
    darkgray:[169,169,169],darkgreen:[0,100,0],darkgrey:[169,169,169],darkkhaki:[189,183,107],
    darkmagenta:[139,0,139],darkolivegreen:[85,107,47],darkorange:[255,140,0],darkorchid:[153,50,204],
    darkred:[139,0,0],darksalmon:[233,150,122],darkseagreen:[143,188,143],darkslateblue:[72,61,139],
    darkslategray:[47,79,79],darkslategrey:[47,79,79],darkturquoise:[0,206,209],darkviolet:[148,0,211],
    deeppink:[255,20,147],deepskyblue:[0,191,255],dimgray:[105,105,105],dimgrey:[105,105,105],
    dodgerblue:[30,144,255],firebrick:[178,34,34],floralwhite:[255,250,240],forestgreen:[34,139,34],
    fuchsia:[255,0,255],gainsboro:[220,220,220],ghostwhite:[248,248,255],gold:[255,215,0],
    goldenrod:[218,165,32],gray:[128,128,128],green:[0,128,0],greenyellow:[173,255,47],
    grey:[128,128,128],honeydew:[240,255,240],hotpink:[255,105,180],indianred:[205,92,92],
    indigo:[75,0,130],ivory:[255,255,240],khaki:[240,230,140],lavender:[230,230,250],
    lavenderblush:[255,240,245],lawngreen:[124,252,0],lemonchiffon:[255,250,205],lightblue:[173,216,230],
    lightcoral:[240,128,128],lightcyan:[224,255,255],lightgoldenrodyellow:[250,250,210],lightgray:[211,211,211],
    lightgreen:[144,238,144],lightgrey:[211,211,211],lightpink:[255,182,193],lightsalmon:[255,160,122],
    lightseagreen:[32,178,170],lightskyblue:[135,206,250],lightslategray:[119,136,153],lightslategrey:[119,136,153],
    lightsteelblue:[176,196,222],lightyellow:[255,255,224],lime:[0,255,0],limegreen:[50,205,50],
    linen:[250,240,230],magenta:[255,0,255],maroon:[128,0,0],mediumaquamarine:[102,205,170],
    mediumblue:[0,0,205],mediumorchid:[186,85,211],mediumpurple:[147,112,219],mediumseagreen:[60,179,113],
    mediumslateblue:[123,104,238],mediumspringgreen:[0,250,154],mediumturquoise:[72,209,204],mediumvioletred:[199,21,133],
    midnightblue:[25,25,112],mintcream:[245,255,250],mistyrose:[255,228,225],moccasin:[255,228,181],
    navajowhite:[255,222,173],navy:[0,0,128],oldlace:[253,245,230],olive:[128,128,0],
    olivedrab:[107,142,35],orange:[255,165,0],orangered:[255,69,0],orchid:[218,112,214],
    palegoldenrod:[238,232,170],palegreen:[152,251,152],paleturquoise:[175,238,238],palevioletred:[219,112,147],
    papayawhip:[255,239,213],peachpuff:[255,218,185],peru:[205,133,63],pink:[255,192,203],
    plum:[221,160,221],powderblue:[176,224,230],purple:[128,0,128],rebeccapurple:[102,51,153],
    red:[255,0,0],rosybrown:[188,143,143],royalblue:[65,105,225],saddlebrown:[139,69,19],
    salmon:[250,128,114],sandybrown:[244,164,96],seagreen:[46,139,87],seashell:[255,245,238],
    sienna:[160,82,45],silver:[192,192,192],skyblue:[135,206,235],slateblue:[106,90,205],
    slategray:[112,128,144],slategrey:[112,128,144],snow:[255,250,250],springgreen:[0,255,127],
    steelblue:[70,130,180],tan:[210,180,140],teal:[0,128,128],thistle:[216,191,216],
    tomato:[255,99,71],turquoise:[64,224,208],violet:[238,130,238],wheat:[245,222,179],
    white:[255,255,255],whitesmoke:[245,245,245],yellow:[255,255,0],yellowgreen:[154,205,50]
  };

  function srgbLuminance(r, g, b) {
    const lin = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    s /= 100; l /= 100;
    if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255)];
  }

  function parseCssRgb(c) {
    const s = String(c || '').trim().toLowerCase();
    if (NAMED_RGB[s]) return NAMED_RGB[s];
    let m = s.match(/^#([0-9a-f]{3,4})$/);
    if (m) {
      const h = m[1];
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    m = s.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/);
    if (m) {
      const h = m[1];
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    m = s.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)/);
    if (m) return [Math.min(255, +m[1]), Math.min(255, +m[2]), Math.min(255, +m[3])];
    m = s.match(/^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*[,\s]\s*(\d+(?:\.\d+)?)%\s*[,\s]\s*(\d+(?:\.\d+)?)%/);
    if (m) return hslToRgb(+m[1], +m[2], +m[3]);
    return null;
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h * 360, s * 100, l * 100];
  }

  /* Lift low-contrast foreground colors on dark reading surfaces (#171d2c, lum ~0.013)
     to WCAG >= 4.5:1 while preserving original semantic hues (blue/green/orange-red/purple),
     and dim high-luminance light-mode highlight/badge backgrounds (e.g. Yellow, #FFDDDD)
     into rich dark-mode tints. */
  LF.adaptDictColorForDark = function (colorStr, isBg) {
    const rgb = parseCssRgb(colorStr);
    if (!rgb) return colorStr;
    const [r, g, b] = rgb;
    const lum = srgbLuminance(r, g, b);
    const [h, s, l] = rgbToHsl(r, g, b);
    if (isBg) {
      if (lum > 0.35) {
        const nextS = s < 14 ? Math.min(18, s) : Math.min(64, Math.max(34, s * 0.6));
        let nextL = Math.min(l, 22);
        for (let step = 0; step < 12; step++) {
          const [tr, tg, tb] = hslToRgb(h, nextS, nextL);
          if (srgbLuminance(tr, tg, tb) <= 0.032 || nextL <= 11) break;
          nextL -= 2;
        }
        return 'hsl(' + Math.round(h) + ', ' + Math.round(nextS) + '%, ' + Math.round(nextL) + '%)';
      }
      return colorStr;
    }
    /* Ensure >= 4.8:1 against dark popup surface (#171d2c, lum 0.0132) AND >= 4.5:1 even on tinted dark badges (lum ~0.032) */
    const darkBgLum = 0.0132;
    const badgeBgLum = 0.032;
    if ((lum + 0.05) / (darkBgLum + 0.05) >= 4.8 && (lum + 0.05) / (badgeBgLum + 0.05) >= 4.5) return colorStr;
    if (s < 12) return '#edeae3';
    let targetS = Math.min(88, Math.max(56, s));
    let targetL = Math.max(l, 62);
    for (let step = 0; step < 24; step++) {
      const [tr, tg, tb] = hslToRgb(h, targetS, targetL);
      const tLum = srgbLuminance(tr, tg, tb);
      if ((tLum + 0.05) / (badgeBgLum + 0.05) >= 4.7 || targetL >= 90) break;
      targetL += 2.5;
    }
    return 'hsl(' + Math.round(h) + ', ' + Math.round(targetS) + '%, ' + Math.round(targetL) + '%)';
  };

  function glossEsc(s) {
    return LF.escapeHtml ? LF.escapeHtml(s) : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function glossLinkifyLine(line) {
    if (!line) return '';
    if (!/[\u3040-\u30ff\u3400-\u9fff]/.test(line) || line.length > 400) return glossEsc(line);
    const tokens = LF.tokenize ? LF.tokenize(line, 'ja') : [];
    if (!tokens.length) return glossEsc(line);
    return tokens
      .map((t) => {
        const sp = t.space ? ' ' : '';
        if (!t.isWord || t.grammar || !t.surface) return sp + glossEsc(t.surface);
        return sp + '<span class="lf-gloss-link" data-term="' + glossEsc(t.surface) + '">' + glossEsc(t.surface) + '</span>';
      })
      .join('');
  }
  function glossLinkify(text) {
    const s = String(text == null ? '' : text);
    if (s.indexOf('\n') >= 0) {
      return s.split('\n').map(glossLinkifyLine).join('<br>');
    }
    return glossLinkifyLine(s);
  }
  function glossSafeHref(h) {
    h = String(h || '').trim();
    return /^(https?:|mailto:|#)/i.test(h) ? h : '';
  }
  function normBoxDim(v) {
    if (typeof v === 'number' && isFinite(v)) return v === 0 ? '0' : v + 'em';
    const s = String(v == null ? '' : v).trim();
    return SAFE_CSS_LENGTH_LIST.test(s) ? s : '';
  }
  function safeColorVal(v, darkSurface, isBg) {
    const s = String(v == null ? '' : v).trim();
    if (!s || /url\s*\(|expression\s*\(|;|[{}]/i.test(s) || !SAFE_CSS_COLOR.test(s)) return '';
    return darkSurface ? LF.adaptDictColorForDark(s, isBg) : s;
  }
  function glossSafeStyle(st, opts) {
    if (!st || typeof st !== 'object') return '';
    const dark = !!(opts && opts.dark);
    const parts = [];
    const add = (prop, val) => { if (val) parts.push(prop + ':' + val); };
    if (st.fontWeight != null) {
      const fw = String(st.fontWeight).trim();
      if (/^(normal|bold|bolder|lighter|[1-9]00)$/i.test(fw)) add('font-weight', fw);
    }
    if (st.fontStyle && /^(normal|italic|oblique)$/i.test(String(st.fontStyle))) add('font-style', st.fontStyle);
    if (st.fontVariant && /^(normal|small-caps)$/i.test(String(st.fontVariant))) add('font-variant', st.fontVariant);
    if (st.fontSize != null) {
      const fs = typeof st.fontSize === 'number' ? st.fontSize + 'em' : String(st.fontSize).trim();
      if (SAFE_CSS_FONT_SIZE.test(fs)) add('font-size', fs);
    }
    if (st.lineHeight != null) {
      const lh = String(st.lineHeight).trim();
      if (SAFE_CSS_LINE_HEIGHT.test(lh)) add('line-height', lh);
    }
    if (st.color != null) add('color', safeColorVal(st.color, dark, false));
    if (st.backgroundColor != null) add('background-color', safeColorVal(st.backgroundColor, dark, true));
    else if (st.background != null) add('background-color', safeColorVal(st.background, dark, true));
    if (st.textDecorationLine != null) {
      const dec = Array.isArray(st.textDecorationLine) ? st.textDecorationLine.join(' ') : String(st.textDecorationLine).trim();
      if (/^(?:(?:none|underline|overline|line-through)(?:\s+|$)){1,3}$/i.test(dec)) add('text-decoration-line', dec);
    }
    if (st.textDecorationStyle && /^(solid|double|dotted|dashed|wavy)$/i.test(String(st.textDecorationStyle))) {
      add('text-decoration-style', st.textDecorationStyle);
    }
    if (st.textDecorationColor != null) add('text-decoration-color', safeColorVal(st.textDecorationColor, dark, false));
    if (st.textShadow != null && SAFE_CSS_TEXT_SHADOW.test(String(st.textShadow).trim())) {
      add('text-shadow', String(st.textShadow).trim());
    }
    if (st.verticalAlign && /^(baseline|sub|super|text-top|text-bottom|middle|top|bottom)$/i.test(String(st.verticalAlign))) {
      add('vertical-align', st.verticalAlign);
    }
    if (st.textAlign && /^(start|end|left|right|center|justify|justify-all|match-parent)$/i.test(String(st.textAlign))) {
      add('text-align', st.textAlign);
    }
    if (st.whiteSpace && /^(normal|nowrap|pre|pre-wrap|pre-line|break-spaces)$/i.test(String(st.whiteSpace))) {
      add('white-space', st.whiteSpace);
    }
    if (st.wordBreak && /^(normal|break-all|keep-all|break-word)$/i.test(String(st.wordBreak))) {
      add('word-break', st.wordBreak);
    }
    if (st.cursor && /^(auto|default|pointer|help|text|not-allowed)$/i.test(String(st.cursor))) {
      add('cursor', st.cursor);
    }
    if (st.display && SAFE_CSS_DISPLAY.test(String(st.display).trim())) {
      add('display', String(st.display).trim());
    }
    if (st.listStyleType != null && SAFE_CSS_LIST_STYLE.test(String(st.listStyleType).trim())) {
      add('list-style-type', String(st.listStyleType).trim());
    }
    const boxProps = [
      ['margin', 'margin'], ['marginTop', 'margin-top'], ['marginRight', 'margin-right'],
      ['marginBottom', 'margin-bottom'], ['marginLeft', 'margin-left'],
      ['padding', 'padding'], ['paddingTop', 'padding-top'], ['paddingRight', 'padding-right'],
      ['paddingBottom', 'padding-bottom'], ['paddingLeft', 'padding-left'],
      ['borderWidth', 'border-width'], ['borderRadius', 'border-radius']
    ];
    for (let i = 0; i < boxProps.length; i++) {
      const k = boxProps[i][0];
      if (st[k] != null) add(boxProps[i][1], normBoxDim(st[k]));
    }
    if (st.borderStyle != null && SAFE_CSS_BORDER_STYLE.test(String(st.borderStyle).trim())) {
      add('border-style', String(st.borderStyle).trim());
    }
    if (st.borderColor != null) add('border-color', safeColorVal(st.borderColor, dark, false));
    return parts.length ? ' style="' + glossEsc(parts.join(';')) + '"' : '';
  }
  function resolveMediaSrc(rawPath, mediaMap) {
    const src = String(rawPath || '').trim();
    if (!src) return '';
    if (SAFE_DICT_IMG_DATA_URI.test(src)) return src;
    if (mediaMap && typeof mediaMap === 'object') {
      const norm = src.replace(/^\.\/+/, '').replace(/^\/+/, '');
      const hit = mediaMap[src] || mediaMap[norm];
      if (hit && SAFE_DICT_IMG_DATA_URI.test(hit)) return hit;
    }
    return '';
  }
  function glossDataAttrs(dataObj) {
    if (!dataObj || typeof dataObj !== 'object' || Array.isArray(dataObj)) return '';
    let out = '';
    const keys = Object.keys(dataObj);
    for (let i = 0; i < keys.length && i < 24; i++) {
      const k = keys[i];
      if (!/^[a-zA-Z0-9_-]{1,48}$/.test(k)) continue;
      const v = dataObj[k];
      if (v == null || typeof v === 'object') continue;
      const attrName = 'data-sc-' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
      out += ' ' + attrName + '="' + glossEsc(String(v).slice(0, 140)) + '"';
    }
    return out;
  }
  function glossRenderNode(node, depth, mediaMap, opts) {
    if (depth > 48 || node == null) return '';
    if (typeof node === 'string') {
      return glossLinkify(String(node));
    }
    if (typeof node === 'number' || typeof node === 'boolean') return glossEsc(String(node));
    if (Array.isArray(node)) return node.map((n) => glossRenderNode(n, depth + 1, mediaMap, opts)).join('');
    if (typeof node !== 'object') return '';
    if (node.type === 'text' && node.text != null) return glossRenderNode(node.text, depth + 1, mediaMap, opts);
    if (node.type === 'structured-content' && node.content != null) return glossRenderNode(node.content, depth + 1, mediaMap, opts);
    if (node.type === 'image' || (node.tag && String(node.tag).toLowerCase() === 'img')) {
      const data = node.data || {};
      const alt = node.alt || node.title || data.alt || data.title || LF.t('图片');
      const resolved = resolveMediaSrc(node.path || data.path || data.url || '', mediaMap);
      if (resolved) {
        let sizeAttrs = '';
        if (typeof node.width === 'number' && node.width > 0 && node.width <= 800) sizeAttrs += ' width="' + Math.round(node.width) + '"';
        if (typeof node.height === 'number' && node.height > 0 && node.height <= 800) sizeAttrs += ' height="' + Math.round(node.height) + '"';
        if (node.style) sizeAttrs += glossSafeStyle(node.style, opts);
        return '<img class="lf-gloss-img" src="' + glossEsc(resolved) + '" alt="' + glossEsc(alt) + '"' + sizeAttrs + '>';
      }
      return '<span class="lf-gloss-imgph" title="' + glossEsc(alt) + '">［' + glossEsc(alt) + '］</span>';
    }
    if (node.tag) {
      const tag = String(node.tag).toLowerCase();
      if (!GLOSS_ALLOWED_TAGS[tag]) return glossRenderNode(node.content, depth + 1, mediaMap, opts);
      if (tag === 'br') return '<br>';
      if (tag === 'hr') return '<hr>';
      let attrs = '';
      if (tag === 'a') {
        const href = glossSafeHref(node.href || (node.data && (node.data.href || node.data.url)));
        if (href) {
          attrs += ' href="' + glossEsc(href) + '" target="_blank" rel="noopener noreferrer"';
        } else if (typeof node.href === 'string' && node.href.indexOf('?query=') === 0) {
          const q = decodeURIComponent(node.href.slice(7).split('&')[0] || '');
          if (q) return '<span class="lf-gloss-link" data-term="' + glossEsc(q) + '"' + glossDataAttrs(node.data) + glossSafeStyle(node.style, opts) + '>' + glossRenderNode(node.content, depth + 1, mediaMap, opts) + '</span>';
        }
      }
      if ((tag === 'td' || tag === 'th')) {
        if (typeof node.colSpan === 'number' && node.colSpan > 1 && node.colSpan <= 32) attrs += ' colspan="' + Math.round(node.colSpan) + '"';
        if (typeof node.rowSpan === 'number' && node.rowSpan > 1 && node.rowSpan <= 32) attrs += ' rowspan="' + Math.round(node.rowSpan) + '"';
      }
      if (tag === 'details' && node.open === true) attrs += ' open';
      if (node.lang) attrs += ' lang="' + glossEsc(String(node.lang).slice(0, 16)) + '"';
      if (node.title) attrs += ' title="' + glossEsc(String(node.title).slice(0, 180)) + '"';
      if (node.data) attrs += glossDataAttrs(node.data);
      if (node.style) attrs += glossSafeStyle(node.style, opts);
      const inner = glossRenderNode(node.content, depth + 1, mediaMap, opts);
      return '<' + tag + attrs + '>' + inner + '</' + tag + '>';
    }
    if (node.content != null) return glossRenderNode(node.content, depth + 1, mediaMap, opts);
    if (node.text != null) return glossRenderNode(node.text, depth + 1, mediaMap, opts);
    if (node.data != null && node.path) {
      const d = node.data || node;
      const alt = d.alt || node.alt || LF.t('图片');
      const resolved = resolveMediaSrc(node.path, mediaMap);
      if (resolved) return '<img class="lf-gloss-img" src="' + glossEsc(resolved) + '" alt="' + glossEsc(alt) + '">';
      return '<span class="lf-gloss-imgph">［' + glossEsc(alt) + '］</span>';
    }
    return '';
  }
  LF.glossaryHtml = function (glossary, mediaMap, opts) {
    if (glossary == null || glossary === '') return '';
    return glossRenderNode(glossary, 0, mediaMap || null, opts || null);
  };

  /* Sanitize and scope a Yomitan dictionary's styles.css so its rules apply ONLY
     inside `.lf-dict-scope[data-dict-id="..."]`, never leaking into other
     dictionaries, extension UI, or host web pages. */
  LF.scopeDictCss = function (rawCss, dictId, opts) {
    const css = String(rawCss || '').trim();
    if (!css) return '';
    const safeId = String(dictId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId) return '';
    const scope = '.lf-dict-scope[data-dict-id="' + safeId + '"]';
    const dark = !!(opts && opts.dark);
    let clean = css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@(?:import|charset|namespace)\b[^;]*;/gi, '')
      .replace(/@font-face\s*\{[\s\S]*?\}/gi, '')
      .replace(/url\s*\([^)]*\)/gi, 'none')
      .replace(/expression\s*\([^)]*\)/gi, 'none')
      .replace(/(?:behavior|-moz-binding)\s*:[^;{}]+;?/gi, '')
      .replace(/javascript\s*:/gi, '');

    function adaptColorExprForDark(val, isBg) {
      const v = val.trim();
      if (SAFE_CSS_COLOR.test(v)) return LF.adaptDictColorForDark(v, isBg);
      return v.replace(/(#[0-9a-f]{3,8}\b|rgba?\([^)]+\)|hsla?\([^)]+\)|\b[a-z]{3,24}\b)/gi, (tok) => {
        if (/^(?:var|none|solid|dashed|dotted|double|groove|ridge|inset|outset|inherit|initial|unset|transparent|currentcolor|auto|important|px|em|rem|pt|vh|vw)$/i.test(tok)) {
          return tok;
        }
        return parseCssRgb(tok) ? LF.adaptDictColorForDark(tok, isBg) : tok;
      });
    }

    function sanitizeDeclBlock(decls) {
      if (!dark) return decls;
      return decls.replace(/(^|[;{\s])(color|background-color|background|border-color|border(?:-(?:top|right|bottom|left|inline-start|inline-end|block-start|block-end))?)\s*:\s*([^;{}!]+)(!important)?/gi, (full, pre, prop, val, imp) => {
        const p = prop.toLowerCase();
        const isBg = p === 'background' || p === 'background-color';
        const adapted = adaptColorExprForDark(val, isBg);
        return pre + prop + ':' + adapted + (imp ? ' ' + imp : '');
      });
    }

    function prefixSelectors(selStr) {
      return selStr
        .split(',')
        .map((part) => {
          const s = part.trim();
          if (!s) return '';
          if (/^(?::root|html|body)\[data-theme=/i.test(s)) {
            return s.replace(/^(?::root|html|body)/i, scope);
          }
          if (/^(?::root|html|body)\b/i.test(s)) {
            return s.replace(/^(?::root|html|body)\b/i, scope);
          }
          if (s.indexOf(scope) >= 0) return s;
          return scope + ' ' + s;
        })
        .filter(Boolean)
        .join(', ');
    }

    function walkCss(src) {
      let out = '';
      let i = 0;
      const len = src.length;
      while (i < len) {
        while (i < len && /\s/.test(src[i])) i++;
        if (i >= len) break;
        const brace = src.indexOf('{', i);
        if (brace < 0) break;
        const header = src.slice(i, brace).trim();
        let depth = 1;
        let j = brace + 1;
        while (j < len && depth > 0) {
          if (src[j] === '{') depth++;
          else if (src[j] === '}') depth--;
          j++;
        }
        const body = src.slice(brace + 1, j - 1);
        i = j;
        if (!header) continue;
        if (header.startsWith('@')) {
          if (/^@(?:media|supports|container|layer)\b/i.test(header)) {
            const inner = walkCss(body);
            if (inner.trim()) out += header + '{' + inner + '}\n';
          }
          continue;
        }
        const scopedSel = prefixSelectors(header);
        if (scopedSel) out += scopedSel + '{' + sanitizeDeclBlock(body) + '}\n';
      }
      return out;
    }
    return walkCss(clean);
  };

  /* Inject or update scoped dictionary CSS into a document or ShadowRoot */
  LF.ensureDictStyles = function (rootNode, groups, opts) {
    if (!rootNode || !Array.isArray(groups) || !groups.length) return;
    const host = rootNode === document ? document.head : rootNode;
    if (!host) return;
    const dark = !!(opts && opts.dark);
    groups.forEach((g) => {
      const css = g && (g.styles || (g.meta && g.meta.styles));
      if (!css || !g.id) return;
      const safeId = String(g.id).replace(/[^a-zA-Z0-9_-]/g, '');
      const attrVal = safeId + (dark ? '-dark' : '-light');
      const existing = host.querySelector('style[data-tsg-dict-css="' + attrVal + '"]');
      if (existing) return;
      const old = host.querySelector('style[data-tsg-dict-css^="' + safeId + '-"]');
      if (old) old.remove();
      const scoped = LF.scopeDictCss(css, g.id, { dark: dark });
      if (!scoped) return;
      const styleEl = document.createElement('style');
      styleEl.setAttribute('data-tsg-dict-css', attrVal);
      styleEl.textContent = scoped;
      host.appendChild(styleEl);
    });
  };
  function normKana(s) {
    return String(s || '').replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }
  LF.cardMeaning = async function (term, reading, fallback, opts) {
    const o = opts || {};
    const cfgIds = LF.getSetting('dictionary.cardDictIds', null);
    const legacyId = LF.getSetting('dictionary.cardDictId', 'builtin');
    const sourceIds = Array.isArray(o.dictIds) && o.dictIds.length
      ? o.dictIds
      : (Array.isArray(cfgIds) && cfgIds.length ? cfgIds : [legacyId || 'builtin']);
    const wantBuiltin = sourceIds.includes('builtin');
    const importedIds = sourceIds.filter((id) => id && id !== 'builtin');
    if (!importedIds.length) return { meaning: fallback || '', reading: reading || '', sources: wantBuiltin && fallback ? [LF.t('内置词库')] : [] };
    try {
      const res = o.lookupResult || await LF.dictLookup(term, reading, o.lookupOpts);
      const groups = (res && res.groups) || [];
      const wantR = normKana(reading);
      const parts = [];
      const sources = [];
      let pickedReading = reading || '';
      for (let i = 0; i < importedIds.length; i++) {
        const wantId = importedIds[i];
        const group = groups.find((g) => g.id === wantId || (g.meta && g.meta.id === wantId));
        if (!group || !group.entries || !group.entries.length) continue;
        const entry =
          (wantR && group.entries.find((e) => !e.reading || normKana(e.reading) === wantR)) ||
          group.entries[0];
        const text = LF.glossaryText(entry.glossary).trim();
        if (!text) continue;
        if (!pickedReading && entry.reading) pickedReading = entry.reading;
        parts.push(importedIds.length > 1 || wantBuiltin ? '【' + (group.title || LF.t('词典')) + '】' + text : text);
        sources.push(group.title || LF.t('词典'));
      }
      if (wantBuiltin && fallback) {
        parts.push(parts.length ? LF.t('【内置词库】{0}', fallback) : fallback);
        sources.push(LF.t('内置词库'));
      }
      if (!parts.length && fallback) {
        return { meaning: fallback, reading: pickedReading, sources: [LF.t('内置词库')] };
      }
      return { meaning: parts.join('\n\n') || fallback || '', reading: pickedReading, sources: sources };
    } catch (e) {
      return { meaning: fallback || '', reading: reading || '', sources: [] };
    }
  };

  if (hasChrome && chrome.storage.onChanged) {
    const STORAGE_KEYS = new Set(['settings', 'statuses', 'cards', 'defs', 'stats', 'lessons']);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      const touched = [];
      Object.keys(changes).forEach((k) => {
        if (k.indexOf('lf.') !== 0) return;
        const name = k.slice(3);
        if (!STORAGE_KEYS.has(name)) return;
        const nv = changes[k].newValue;
        if (name === 'settings') {
          LF.data.settings = withDefaults(nv || {});
          if (typeof location !== 'undefined' && location.protocol === 'chrome-extension:') {
            LF.applyTheme(LF.data.settings);
          }
        }
        else if (name === 'cards' || name === 'lessons') LF.data[name] = Array.isArray(nv) ? nv : [];
        else if (name === 'stats') LF.data.stats = isObject(nv) ? nv : { schema: 1, days: {}, streak: 0, lastDay: null };
        else LF.data[name] = isObject(nv) ? nv : {};
        touched.push(name);
      });
      const tell = () => touched.forEach((name) => LF.emitChange(name));
      if (!LF.data.loaded || !touched.includes('settings') || LF.resolvedLang() === LF.uiLang) return tell();
      LF.loadLanguage().then(() => {
        /* A page is drawn in one language; a page that would lose something open asks to be left alone. */
        if (isOwnPage() && root.document && !LF.keepPage) return location.reload();
        tell();
        LF.emitChange('language');
      });
    });
  }

  /* ---------------------------------------------------------------- word keys */
  LF.wordKey = function (lang, token) {
    if (!token) return '';
    const base = token.base || token.dictForm || token.surface || '';
    return (lang || 'xx') + ':' + String(base).toLowerCase();
  };
  LF.statusOf = function (key) {
    const rec = key ? LF.data.statuses[key] : null;
    return rec && rec.status ? rec.status : LF.STATUS.UNKNOWN;
  };
  LF.statusRecord = function (key) {
    return (key && LF.data.statuses[key]) || null;
  };
  LF.setStatus = async function (key, status, opts) {
    if (!key) return;
    const prev = LF.data.statuses[key] || {};
    const o = opts || {};
    const src = o.source || 'manual';
    if (status === LF.STATUS.UNKNOWN) {
      if (!prev.word && !o.word) delete LF.data.statuses[key];
      else {
        LF.data.statuses[key] = Object.assign({}, prev, {
          status: status,
          tracked: 'tracked' in o ? !!o.tracked : false,
          source: src,
          updated: Date.now()
        });
      }
    } else {
      LF.data.statuses[key] = Object.assign({}, prev, {
        status: status,
        tracked: 'tracked' in o ? !!o.tracked : (prev.tracked != null ? !!prev.tracked : false),
        source: src,
        updated: Date.now(),
        word: o.word || prev.word || '',
        reading: o.reading || prev.reading || '',
        meaning: o.meaning || prev.meaning || '',
        lang: o.lang || prev.lang || (key.split(':')[0] || '')
      });
    }
    await LF.save('statuses');
  };
  LF.setTracked = async function (key, tracked, opts) {
    if (!key) return;
    const prev = LF.data.statuses[key] || {};
    const o = opts || {};
    LF.data.statuses[key] = Object.assign({}, prev, {
      status: prev.status || LF.STATUS.UNKNOWN,
      tracked: !!tracked,
      source: o.source || prev.source || 'manual',
      updated: Date.now(),
      word: o.word || prev.word || '',
      reading: o.reading || prev.reading || '',
      meaning: o.meaning || prev.meaning || '',
      lang: o.lang || prev.lang || (key.split(':')[0] || '')
    });
    await LF.save('statuses');
  };
  LF.hasCardFor = function (key) {
    if (!key || !Array.isArray(LF.data.cards)) return false;
    for (let i = 0; i < LF.data.cards.length; i++) {
      if (LF.data.cards[i] && LF.data.cards[i].key === key) return true;
    }
    return false;
  };
  LF.auditStatuses = function () {
    const byStatus = { KNOWN: 0, LEARNING: 0, IGNORED: 0, UNKNOWN: 0 };
    const bySource = { manual: 0, card: 0, anki: 0, legacy: 0 };
    const cardKeys = new Set((LF.data.cards || []).map((c) => c && c.key).filter(Boolean));
    const tsBuckets = new Map();
    Object.keys(LF.data.statuses || {}).forEach((k) => {
      const r = LF.data.statuses[k];
      if (!r || !r.status || r.status === LF.STATUS.UNKNOWN) return;
      if (byStatus[r.status] != null) byStatus[r.status]++;
      const src = r.source === 'manual' || r.source === 'card' || r.source === 'anki' ? r.source : 'legacy';
      bySource[src]++;
      /* Fingerprint of legacy v1.4.x bulk Anki import: identical updated ms, KNOWN, empty meaning, no source, no card */
      if (src === 'legacy' && r.status === LF.STATUS.KNOWN && !r.meaning && !r.tracked && !cardKeys.has(k) && r.updated) {
        const b = tsBuckets.get(r.updated) || [];
        b.push(k);
        tsBuckets.set(r.updated, b);
      }
    });
    const suspiciousLegacyBatches = [];
    tsBuckets.forEach((keys, ts) => {
      if (keys.length >= 20) {
        suspiciousLegacyBatches.push({
          updated: ts,
          count: keys.length,
          keys: keys,
          samples: keys.slice(0, 8).map((k) => (LF.data.statuses[k] && LF.data.statuses[k].word) || k)
        });
      }
    });
    suspiciousLegacyBatches.sort((a, b) => b.count - a.count);
    return {
      totalMarked: byStatus.KNOWN + byStatus.LEARNING + byStatus.IGNORED,
      byStatus: byStatus,
      bySource: bySource,
      cardCount: cardKeys.size,
      suspiciousLegacyBatches: suspiciousLegacyBatches
    };
  };
  LF.saveStatusBackup = async function (reason) {
    const snap = {
      savedAt: Date.now(),
      reason: String(reason || 'manual'),
      count: Object.keys(LF.data.statuses || {}).length,
      statuses: JSON.parse(JSON.stringify(LF.data.statuses || {}))
    };
    await storageSet({ 'lf.statusBackup': snap });
    return snap;
  };
  LF.getStatusBackup = async function () {
    const got = await storageGet(['lf.statusBackup']);
    return got['lf.statusBackup'] || null;
  };
  LF.restoreStatusBackup = async function () {
    const snap = await LF.getStatusBackup();
    if (!snap || !isObject(snap.statuses)) return { ok: false, error: LF.t('没有可恢复的状态快照') };
    LF.data.statuses = JSON.parse(JSON.stringify(snap.statuses));
    await LF.save('statuses');
    return { ok: true, count: Object.keys(LF.data.statuses).length, savedAt: snap.savedAt, reason: snap.reason };
  };
  LF.revertLegacyBulkBatch = async function (updatedTs) {
    const audit = LF.auditStatuses();
    const batch = audit.suspiciousLegacyBatches.find((b) => b.updated === updatedTs);
    if (!batch) return { ok: false, reverted: 0, error: LF.t('未找到对应批量记录') };
    await LF.saveStatusBackup('revert-legacy-batch-' + updatedTs);
    const cardKeys = new Set((LF.data.cards || []).map((c) => c && c.key).filter(Boolean));
    let reverted = 0;
    batch.keys.forEach((k) => {
      if (cardKeys.has(k)) return;
      const r = LF.data.statuses[k];
      if (!r || r.source === 'manual' || r.source === 'card') return;
      delete LF.data.statuses[k];
      reverted++;
    });
    if (reverted > 0) await LF.save('statuses');
    return { ok: true, reverted: reverted };
  };

  function sanitizeSiteSubsMap(raw) {
    if (!isObject(raw)) return {};
    const entries = [];
    Object.keys(raw).forEach((k) => {
      const rec = raw[k];
      if (!isObject(rec) || !Array.isArray(rec.lines)) return;
      entries.push([String(k), rec]);
    });
    entries.sort((a, b) => (Number(b[1].savedAt) || 0) - (Number(a[1].savedAt) || 0));
    const clean = {};
    entries.slice(0, 12).forEach(([k, rec]) => { clean[k] = rec; });
    return clean;
  }

  function sanitizeStatusBackupSnapshot(raw) {
    if (!isObject(raw) || !isObject(raw.statuses)) return null;
    const statuses = JSON.parse(JSON.stringify(raw.statuses));
    return {
      savedAt: Number(raw.savedAt) || Date.now(),
      reason: String(raw.reason || 'backup'),
      count: Object.keys(statuses).length,
      statuses: statuses
    };
  }

  LF.exportBackupData = async function () {
    const validIds = new Set((LF.data.cards || []).filter((c) => c && c.id).map((c) => String(c.id)));
    const allMedia = LF.cardMedia && LF.cardMedia.getAll ? await LF.cardMedia.getAll() : [];
    const cardMedia = allMedia
      .filter((m) => m && validIds.has(String(m.id)) && (LF.isSafeCardImageData(m.imageData) || LF.isSafeCardAudioData(m.audioData) || LF.isSafeCardAudioData(m.wordAudioData)))
      .map((m) => ({
        id: String(m.id),
        imageData: LF.isSafeCardImageData(m.imageData) ? m.imageData : '',
        audioData: LF.isSafeCardAudioData(m.audioData) ? m.audioData : '',
        audioExt: m.audioExt || '',
        wordAudioData: LF.isSafeCardAudioData(m.wordAudioData) ? m.wordAudioData : '',
        wordAudioExt: m.wordAudioExt || '',
        updatedAt: m.updatedAt || Date.now()
      }));
    const extra = await storageGet(['lf.siteSubs', 'lf.statusBackup']);
    const siteSubs = sanitizeSiteSubsMap(extra['lf.siteSubs']);
    const statusBackup = sanitizeStatusBackupSnapshot(extra['lf.statusBackup']);
    return {
      app: 'Tsumugu',
      backupSchema: 2,
      version: LF.VERSION,
      exportedAt: new Date().toISOString(),
      settings: LF.data.settings,
      statuses: LF.data.statuses,
      cards: LF.data.cards,
      cardMedia: cardMedia,
      defs: LF.data.defs,
      stats: LF.data.stats,
      lessons: LF.data.lessons,
      reviewLog: LF.data.reviewLog || [],
      siteSubs: siteSubs,
      statusBackup: statusBackup
    };
  };

  LF.importBackupData = async function (d) {
    if (!isObject(d) || (d.app !== 'Tsumugu' && d.app !== 'LinguaFlow')) {
      throw new Error(LF.t('不是 Tsumugu 的备份文件'));
    }
    if (isObject(d.settings)) {
      const rawSettings = d.settings;
      const uiLang = rawSettings.uiLang || LF.data.settings.uiLang;
      LF.data.settings = withDefaults(rawSettings);
      LF.data.settings.uiLang = uiLang;
      if (!rawSettings.schema || rawSettings.schema < 3) {
        if (rawSettings.anki && rawSettings.anki.importMaturity === 'all' && !rawSettings.anki.importRules) {
          LF.data.settings.anki.importMaturity = 'studied';
        }
        if (rawSettings.dictionary && rawSettings.dictionary.cardDictId && !Array.isArray(rawSettings.dictionary.cardDictIds)) {
          LF.data.settings.dictionary.cardDictIds = [rawSettings.dictionary.cardDictId];
        }
      }
      enableProgressRefresh(rawSettings);
      if (!Array.isArray(LF.data.settings.dictionary.cardDictIds) || !LF.data.settings.dictionary.cardDictIds.length) {
        LF.data.settings.dictionary.cardDictIds = [LF.data.settings.dictionary.cardDictId || 'builtin'];
      }
      LF.data.settings.targetLang = 'ja';
    }
    if (isObject(d.statuses)) LF.data.statuses = d.statuses;
    let mediaCount = 0;
    if (Array.isArray(d.cards)) {
      LF.data.cards = d.cards;
      if (LF.fsrs && LF.fsrs.migrateCard) LF.data.cards.forEach((c) => LF.fsrs.migrateCard(c));
      const validIds = new Set(LF.data.cards.filter((c) => c && c.id).map((c) => String(c.id)));
      if (LF.cardMedia) {
        if (Array.isArray(d.cardMedia)) {
          await LF.cardMedia.clear();
          const validMedia = d.cardMedia.filter((m) => m && validIds.has(String(m.id)));
          await LF.cardMedia.putMany(validMedia);
        } else if (LF.cardMedia.prune) {
          await LF.cardMedia.prune(Array.from(validIds));
        }
        const storedMedia = LF.cardMedia.getAll ? await LF.cardMedia.getAll() : [];
        const mediaById = new Map(storedMedia.map((m) => [String(m.id), m]));
        mediaCount = storedMedia.length;
        LF.data.cards.forEach((c) => {
          if (!c || !c.id) return;
          const m = mediaById.get(String(c.id));
          c.hasImage = !!(m && LF.isSafeCardImageData(m.imageData));
          c.hasAudio = !!(m && LF.isSafeCardAudioData(m.audioData));
          c.hasWordAudio = !!(m && LF.isSafeCardAudioData(m.wordAudioData));
          if (m && m.audioExt) c.audioExt = m.audioExt;
          if (m && m.wordAudioExt) c.wordAudioExt = m.wordAudioExt;
        });
      }
    }
    if (isObject(d.defs)) LF.data.defs = d.defs;
    if (isObject(d.stats)) LF.data.stats = d.stats;
    if (Array.isArray(d.lessons)) LF.data.lessons = d.lessons;
    if (Array.isArray(d.reviewLog)) LF.data.reviewLog = d.reviewLog.slice(-5000);

    await Promise.all(['settings', 'statuses', 'cards', 'defs', 'stats', 'lessons', 'reviewLog'].map((k) => LF.save(k)));

    /* Restore optional v2 backup fields with full backwards compatibility for legacy JSONs */
    const extraWrites = {};
    let siteSubCount = 0;
    let hasStatusBackup = false;
    if (isObject(d.siteSubs)) {
      const cleanSubs = sanitizeSiteSubsMap(d.siteSubs);
      extraWrites['lf.siteSubs'] = cleanSubs;
      siteSubCount = Object.keys(cleanSubs).length;
    }
    if (isObject(d.statusBackup)) {
      const cleanSnap = sanitizeStatusBackupSnapshot(d.statusBackup);
      if (cleanSnap) {
        extraWrites['lf.statusBackup'] = cleanSnap;
        hasStatusBackup = true;
      }
    }
    if (Object.keys(extraWrites).length) {
      await storageSet(extraWrites);
    }
    return {
      statusCount: Object.keys(LF.data.statuses || {}).length,
      cardCount: (LF.data.cards || []).length,
      mediaCount: mediaCount,
      siteSubCount: siteSubCount,
      hasStatusBackup: hasStatusBackup
    };
  };
  LF.wordInfo = function (key) {
    const rec = LF.data.statuses[key] || {};
    const lang = key.split(':')[0] || LF.data.settings.targetLang;
    const base = key.slice(lang.length + 1);
    const entry = LF.lookup(base, lang);
    const def = LF.data.defs[key];
    return {
      key: key,
      lang: lang,
      word: rec.word || (entry && entry.surface) || base,
      reading: rec.reading || (entry && entry.reading) || '',
      meaning: (def && def.text) || rec.meaning || (entry && entry.meaning) || '',
      freq: entry ? entry.freq : null,
      pos: entry ? entry.pos : '',
      status: rec.status || LF.STATUS.UNKNOWN,
      tracked: !!rec.tracked,
      source: rec.source || '',
      ankiDeck: rec.ankiDeck || '',
      ankiState: rec.ankiState || '',
      ankiInterval: rec.ankiInterval || 0,
      updated: rec.updated || 0
    };
  };
  LF.allKnownWords = function () {
    return Object.keys(LF.data.statuses)
      .filter((k) => LF.data.statuses[k] && LF.data.statuses[k].status !== LF.STATUS.UNKNOWN)
      .map((k) => LF.wordInfo(k))
      .sort((a, b) => (a.freq ?? 999999) - (b.freq ?? 999999));
  };
  LF.toggleStatus = async function (key, status) {
    const cur = LF.statusOf(key);
    await LF.setStatus(key, cur === status ? LF.STATUS.UNKNOWN : status);
    return LF.statusOf(key);
  };
  LF.isTracked = function (key) {
    const rec = LF.statusRecord(key);
    return !!(rec && rec.tracked);
  };
  LF.knownWordCount = function (lang) {
    const want = lang || (LF.data.settings && LF.data.settings.targetLang) || 'ja';
    let count = 0;
    Object.keys(LF.data.statuses).forEach((k) => {
      const r = LF.data.statuses[k];
      if (!r || r.status !== LF.STATUS.KNOWN) return;
      const rLang = r.lang || (k.indexOf(':') > 0 ? k.slice(0, k.indexOf(':')) : '');
      if (!rLang || rLang === want) count++;
    });
    return count;
  };

  /* -------------------------------------------------------------- dictionary */
  const dictCache = Object.create(null);
  function stripAccents(s) {
    return s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s;
  }
  LF.dictFor = function (lang) {
    if (dictCache[lang]) return dictCache[lang];
    const raw = (root.LF_DICT && root.LF_DICT[lang]) || {};
    const map = new Map();
    let maxLen = 1;
    // Sort by frequency ascending so the most common word claims ambiguous kana readings first
    const keys = Object.keys(raw).sort((a, b) => {
      const fa = typeof raw[a][3] === 'number' ? raw[a][3] : 999999;
      const fb = typeof raw[b][3] === 'number' ? raw[b][3] : 999999;
      return fa - fb;
    });
    keys.forEach((surface) => {
      const e = raw[surface];
      const entry = {
        surface: surface,
        reading: e[0] || '',
        get meaning() { return LF.gloss(surface, e[1] || ''); },
        pos: e[2] || '',
        freq: typeof e[3] === 'number' ? e[3] : null,
        base: e[4] || null,
        grammar: !!e[5]
      };
      map.set(surface, entry);
      map.set(surface.toLowerCase(), entry);
      /* Index kana readings (>= 2 chars) so all-kana captions and inflected kana
         forms (いく/くる/みる/たべる) reach the canonical dictionary entry. */
      const reading = entry.reading;
      if (reading && Array.from(reading).length >= 2 && /^[\u3040-\u30ff\u30fc]+$/.test(reading) && !map.has(reading)) {
        map.set(reading, entry);
        const rn = Array.from(reading).length;
        if (rn > maxLen) maxLen = rn;
      }
      const n = Array.from(surface).length;
      if (n > maxLen) maxLen = n;
    });
    dictCache[lang] = { map: map, maxLen: maxLen, raw: raw };
    return dictCache[lang];
  };
  LF.dictSize = function (lang) {
    const raw = (root.LF_DICT && root.LF_DICT[lang]) || {};
    return Object.keys(raw).length;
  };
  LF.lookup = function (surface, lang) {
    if (!surface) return null;
    const d = LF.dictFor(lang);
    if (d.map.has(surface)) return d.map.get(surface);
    const low = surface.toLowerCase();
    if (d.map.has(low)) return d.map.get(low);
    const stripped = stripAccents(low);
    if (stripped !== low && d.map.has(stripped)) return d.map.get(stripped);
    return null;
  };
  LF.customDef = function (key) {
    return LF.data.defs[key] || null;
  };
  LF.defineWord = async function (key, text) {
    if (!key) return;
    const t = String(text || '').trim();
    if (t) LF.data.defs[key] = { text: t, updated: Date.now() };
    else delete LF.data.defs[key];
    await LF.save('defs');
  };

  /* ------------------------------------------------------------- tokenisation */
  const RE_WS = /\s/;
  const RE_LATIN = /[A-Za-zÀ-ÖØ-öø-ÿĀ-ž'’\-]/;
  const RE_KANA = /[\u3040-\u30ff\u31f0-\u31ff]/;
  const RE_HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
  const RE_HANGUL = /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/;
  const RE_PUNCT = /[\s、。！？!?.,，…;；:：·「」『』（）()\[\]【】〈〉《》〔〕〜~～—–\-_\/\\|@#$%^&*+=<>"'“”‘’]/;

  const JA_PARTICLES = new Set(
    'は が を に で と の も へ や か ね よ な だ です ます から まで より だけ しか ほど ので のに って ば たら ながら つつ こそ さえ でも しかも および なら では には とは にも へは をは のが のを'.split(' ')
  );
  const ZH_PARTICLES = new Set('的 了 着 过 吗 呢 吧 啊 呀 嘛 哦 嗯 啦 喔 哎 诶 之 所 地 得'.split(' '));
  const ZH_STOP = new Set('是 在 和 与 就 都 也 还 很 我 你 他 她 它 我们 你们 他们 这 那 有 不 没 会 要 能 个 一 二 三'.split(' '));
  const KO_PARTICLES = new Set('은 는 이 가 을 를 에 의 도 와 과 로 으로 에서 까지 부터 만'.split(' '));
  const LATIN_STOP = {
    en: new Set("the a an to of in on at is are was were be been i you he she it we they me my your his her its our their this that these those and but or not no yes do does did have has had will would can could should may might must as with for from by about into over after before so if then than too very just".split(' ')),
    es: new Set("el la los las un una unos unas de del a al en y o pero que es son fue ser estar por para con sin mi tu su mis tus sus yo tú él ella nosotros ellos ellas este esta estos estas lo le se no sí muy más".split(' ')),
    fr: new Set("le la les un une des du de d' à au aux et ou mais que qui est sont été être avoir je tu il elle nous vous ils elles mon ma mes ton ta tes son sa ses ce cette ces se ne pas plus très dans sur avec pour par en".split(' ')),
    de: new Set("der die das den dem des ein eine einen einem einer eines und oder aber dass ist sind war waren sein haben hat hatte ich du er sie es wir ihr mir mich dich sich nicht kein keine mit von zu im in am auf für über aus bei nach sehr auch".split(' '))
  };

  function newToken(surface, start) {
    return {
      surface: surface,
      base: null,
      reading: '',
      meaning: '',
      pos: '',
      freq: null,
      key: '',
      grammar: false,
      isWord: true,
      space: false,
      start: start,
      end: start + surface.length
    };
  }
  function applyEntry(tok, entry) {
    if (!entry) return;
    tok.base = entry.base || entry.surface;
    tok.reading = entry.reading || '';
    tok.meaning = entry.meaning || '';
    tok.pos = entry.pos || '';
    tok.freq = entry.freq;
    tok.grammar = !!(entry.grammar || (tok.surface.length === 1 && /[、。！？!?,.]/.test(tok.surface)));
  }

  /* ------------------------------------------------ Japanese word forms ---
     Resolves dictionary forms and inflections on top of the browser's word segmenter. */
  const JA_ROW_TO_U = {
    'あ': 'う', 'い': 'う', 'う': 'う', 'え': 'う', 'お': 'う',
    'か': 'く', 'き': 'く', 'け': 'く', 'こ': 'く',
    'が': 'ぐ', 'ぎ': 'ぐ', 'げ': 'ぐ', 'ご': 'ぐ',
    'さ': 'す', 'し': 'す', 'せ': 'す', 'そ': 'す',
    'た': 'つ', 'ち': 'つ', 'て': 'つ', 'と': 'つ',
    'な': 'ぬ', 'に': 'ぬ', 'ね': 'ぬ', 'の': 'ぬ',
    'ば': 'ぶ', 'び': 'ぶ', 'べ': 'ぶ', 'ぼ': 'ぶ',
    'ま': 'む', 'み': 'む', 'め': 'む', 'も': 'む',
    'ら': 'る', 'り': 'る', 'れ': 'る', 'ろ': 'る',
    'わ': 'う'
  };
  function jaToU(stem) {
    if (!stem) return [];
    const last = stem[stem.length - 1];
    const u = JA_ROW_TO_U[last];
    return u ? [stem.slice(0, -1) + u] : [];
  }
  function jaGeminate(stem) {
    const out = [stem + 'う', stem + 'つ', stem + 'る'];
    if (stem === '行' || stem === 'い') out.push('行く', 'いく');
    return out;
  }
  function jaNda(stem) {
    return [stem + 'ぬ', stem + 'ぶ', stem + 'む'];
  }
  function jaVerbBase(stem) {
    const out = [stem + 'る'];
    jaToU(stem).forEach((x) => out.push(x));
    if (stem === 'し') out.push('する');
    else if (stem.endsWith('し')) out.push(stem.slice(0, -1) + 'する');
    if (stem === 'き' || stem === 'こ' || stem === '来') out.push('来る', 'くる');
    if (stem === 'あり') out.push('ある');
    if (stem === 'い') out.push('いる', '行く', 'いく');
    if (stem === 'わかん') out.push('分かる', 'わかる');
    return out;
  }
  function jaAdjBase(stem) {
    const out = [stem + 'い'];
    if (stem === 'よ') out.push('いい', 'よい', '良い');
    return out;
  }
  /* Godan e-row (potential / imperative / conditional) -> u-row dictionary form. */
  const JA_E_TO_U = {
    'え': 'う', 'け': 'く', 'げ': 'ぐ', 'せ': 'す', 'て': 'つ',
    'ね': 'ぬ', 'べ': 'ぶ', 'め': 'む', 'れ': 'る'
  };
  function jaEToU(stem) {
    if (!stem) return [];
    const last = stem[stem.length - 1];
    const u = JA_E_TO_U[last];
    return u ? [stem.slice(0, -1) + u] : [];
  }
  /* Comprehensive Japanese verb & adjective deconjugation rules (synchronous fallback
     when Kuromoji has not loaded yet, and OOV backup). */
  const JA_RULES = [
    // Polite / progressive / auxiliary chains
    { suf: 'てください', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でください', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ています', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でいます', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ていました', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でいました', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ていない', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でいない', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ている', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でいる', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ていた', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でいた', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ていて', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でいて', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'てしまう', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でしまう', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'てしまった', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でしまった', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ておく', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でおく', kind: 'v', make: (s) => [s + 'で'] },
    // Colloquial contractions (てる/てた/ちゃう/じゃう/とく/なきゃ/なくちゃ)
    { suf: 'てる', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でる', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'てた', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でた', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'てない', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でない', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ちゃう', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'じゃう', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ちゃった', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'じゃった', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'ちゃって', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'じゃって', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'とく', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'どく', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'とこう', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'といて', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'といた', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'なきゃ', kind: 'v', make: jaVerbBase },
    { suf: 'なくちゃ', kind: 'v', make: jaVerbBase },
    { suf: 'なければ', kind: 'v', make: jaVerbBase },
    // Conditional たら / だら
    { suf: 'ったら', kind: 'v', make: jaGeminate },
    { suf: 'んだら', kind: 'v', make: jaNda },
    { suf: 'いだら', kind: 'v', make: (s) => [s + 'ぐ'] },
    { suf: 'いたら', kind: 'v', make: (s) => [s + 'く'] },
    { suf: 'したら', kind: 'v', make: (s) => (s === '' ? ['する'] : [s + 'す', s + 'する']) },
    { suf: 'たら', kind: 'v', make: (s) => (s === 'き' || s === '来' ? ['来る'] : [s + 'る']) },
    // Te / Ta forms
    { suf: 'っている', kind: 'v', make: jaGeminate },
    { suf: 'ってる', kind: 'v', make: jaGeminate },
    { suf: 'ってた', kind: 'v', make: jaGeminate },
    { suf: 'って', kind: 'v', make: jaGeminate },
    { suf: 'った', kind: 'v', make: jaGeminate },
    { suf: 'んで', kind: 'v', make: jaNda },
    { suf: 'んだ', kind: 'v', make: jaNda },
    { suf: 'いで', kind: 'v', make: (s) => [s + 'ぐ'] },
    { suf: 'いだ', kind: 'v', make: (s) => [s + 'ぐ'] },
    { suf: 'いて', kind: 'v', make: (s) => [s + 'く'] },
    { suf: 'いた', kind: 'v', make: (s) => [s + 'く'] },
    { suf: 'して', kind: 'v', make: (s) => [s + 'す'] },
    { suf: 'した', kind: 'v', make: (s) => [s + 'す'] },
    { suf: 'ても', kind: 'v', make: (s) => [s + 'て'] },
    { suf: 'でも', kind: 'v', make: (s) => [s + 'で'] },
    { suf: 'て', kind: 'v', make: (s) => (s === 'し' ? ['する'] : s.endsWith('し') ? [s.slice(0, -1) + 'する'] : s === 'き' || s === '来' ? ['来る'] : [s + 'る']) },
    { suf: 'た', kind: 'v', make: (s) => (s === 'し' ? ['する'] : s.endsWith('し') ? [s.slice(0, -1) + 'する'] : s === 'き' || s === '来' ? ['来る'] : [s + 'る']) },
    // Polite masu forms
    { suf: 'ませんでしたか', kind: 'v', make: jaVerbBase },
    { suf: 'ませんでした', kind: 'v', make: jaVerbBase },
    { suf: 'ませんか', kind: 'v', make: jaVerbBase },
    { suf: 'ましたか', kind: 'v', make: jaVerbBase },
    { suf: 'ますか', kind: 'v', make: jaVerbBase },
    { suf: 'ましょうか', kind: 'v', make: jaVerbBase },
    { suf: 'ません', kind: 'v', make: jaVerbBase },
    { suf: 'ました', kind: 'v', make: jaVerbBase },
    { suf: 'ましょう', kind: 'v', make: jaVerbBase },
    { suf: 'ます', kind: 'v', make: jaVerbBase },
    // Desiderative / Negative / Causative-Passive / Passive / Causative / Potential / Imperative
    { suf: 'たくなかった', kind: 'v', make: jaVerbBase },
    { suf: 'たくない', kind: 'v', make: jaVerbBase },
    { suf: 'たかった', kind: 'v', make: jaVerbBase },
    { suf: 'たい', kind: 'v', make: jaVerbBase },
    { suf: 'たく', kind: 'v', make: jaVerbBase },
    { suf: 'なかった', kind: 'v', make: jaVerbBase },
    { suf: 'なくて', kind: 'v', make: jaVerbBase },
    { suf: 'ないで', kind: 'v', make: jaVerbBase },
    { suf: 'ない', kind: 'v', make: jaVerbBase },
    { suf: 'させられる', kind: 'v', make: jaVerbBase },
    { suf: 'せられる', kind: 'v', make: jaVerbBase },
    { suf: 'される', kind: 'v', make: jaVerbBase },
    { suf: 'られる', kind: 'v', make: jaVerbBase },
    { suf: 'れる', kind: 'v', make: jaVerbBase },
    { suf: 'させる', kind: 'v', make: jaVerbBase },
    { suf: 'せる', kind: 'v', make: jaVerbBase },
    { suf: 'る', kind: 'v', make: jaEToU }, // Godan potential (書ける->書く, 読める->読む)
    { suf: 'ろ', kind: 'v', make: (s) => [s + 'る'] }, // Ichidan imperative (食べろ->食べる)
    { suf: 'よう', kind: 'v', make: (s) => [s + 'る'] },
    { suf: 'う', kind: 'v', make: jaToU },
    { suf: 'ば', kind: 'v', make: (s) => jaEToU(s).concat(jaVerbBase(s)) },
    { suf: 'そう', kind: 'v', make: jaVerbBase },
    { suf: 'そう', kind: 'adj', make: jaAdjBase },
    { suf: 'すぎる', kind: 'v', make: jaVerbBase },
    { suf: 'すぎる', kind: 'adj', make: jaAdjBase },
    // Adjective inflections
    { suf: 'かったら', kind: 'adj', make: jaAdjBase },
    { suf: 'かった', kind: 'adj', make: jaAdjBase },
    { suf: 'くなかった', kind: 'adj', make: jaAdjBase },
    { suf: 'くない', kind: 'adj', make: jaAdjBase },
    { suf: 'くて', kind: 'adj', make: jaAdjBase },
    { suf: 'ければ', kind: 'adj', make: jaAdjBase },
    { suf: 'く', kind: 'adj', make: jaAdjBase },
    { suf: 'さ', kind: 'adj', make: jaAdjBase },
    { suf: 'だった', kind: 'adj', make: (s) => [s], chain: false },
    { suf: 'じゃなかった', kind: 'adj', make: (s) => [s], chain: false },
    { suf: 'じゃない', kind: 'adj', make: (s) => [s], chain: false },
    { suf: 'でした', kind: 'adj', make: (s) => [s], chain: false },
    { suf: 'です', kind: 'adj', make: (s) => [s], chain: false },
    { suf: 'な', kind: 'adj', make: (s) => [s], chain: false }
  ];
  function jaCandidates(surface) {
    const out = [];
    const seen = new Set();
    const queue = [{ s: surface, kind: '' }];
    // Also check direct Godan imperative (読め -> 読む, 行け -> 行く)
    if (surface && surface.length >= 2) {
      jaEToU(surface).forEach((b) => out.push({ base: b, kind: 'v' }));
    }
    while (queue.length && seen.size < 96) {
      const cur = queue.shift();
      if (!cur.s) continue;
      const key = cur.s + '|' + cur.kind;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const rule of JA_RULES) {
        if (cur.s.length <= rule.suf.length) continue;
        if (!cur.s.endsWith(rule.suf)) continue;
        const stem = cur.s.slice(0, -rule.suf.length);
        if (!stem) continue;
        const made = rule.make(stem) || [];
        for (const base of made) {
          if (!base || base === cur.s) continue;
          out.push({ base: base, kind: rule.kind });
          if (rule.chain !== false) queue.push({ s: base, kind: rule.kind });
        }
      }
    }
    return out;
  }
  LF.jaCandidates = jaCandidates;

  const JA_SEGMENTER =
    typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
  const JA_AUX = new Set(
    'ます ました ません ませんでした です でした だ だった で て た っ して した ない なかった なくて れる られる せる させる たい たく ながら ば たら う よう ください ございます'.split(' ')
  );
  /* Segments that end a word instead of continuing one.  Single kana such as
     か / た / で / って can belong to an inflection, so they are not here. */
  const JA_BLOCK = new Set(
    'は が を に の と も へ や ね よ より だけ から まで ので のに では には とは にも をは のが のを'.split(' ')
  );
  const JA_UNIT_CACHE = new Map();
  function jaSegmentList(text) {
    if (!JA_SEGMENTER) {
      const out = [];
      Array.from(text).forEach((ch, idx) => {
        out.push({ segment: ch, isWordLike: RE_KANA.test(ch) || RE_HAN.test(ch) || RE_LATIN.test(ch), index: idx });
      });
      return out;
    }
    const out = [];
    for (const s of JA_SEGMENTER.segment(text)) {
      out.push({ segment: s.segment, isWordLike: s.isWordLike !== false, index: s.index });
    }
    return out;
  }
  function jaUnit(surface) {
    if (JA_UNIT_CACHE.has(surface)) return JA_UNIT_CACHE.get(surface);
    let unit = null;
    const exact = LF.lookup(surface, 'ja');
    if (exact) {
      /* Some entries are stored in an inflected form (見て, 疲れた); use the
         dictionary form's reading and meaning, and one shared status key. */
      const root = exact.base ? LF.lookup(exact.base, 'ja') : null;
      unit = { entry: root || exact, base: exact.base || exact.surface, inflected: !!exact.base };
    }
    if (!unit) {
      const cands = jaCandidates(surface);
      for (const c of cands) {
        const e = LF.lookup(c.base, 'ja');
        if (!e) continue;
        if (c.kind === 'v' && e.pos !== 'v') continue;
        if (c.kind === 'adj' && e.pos !== 'adj') continue;
        /* Prefer the dictionary form's own entry over an inflected entry
           such as 見て, so the reading and meaning are 見る's. */
        const rootEntry = e.base ? LF.lookup(e.base, 'ja') : null;
        unit = { entry: rootEntry || e, base: e.base || e.surface, inflected: true };
        break;
      }
    }
    if (JA_UNIT_CACHE.size > 6000) JA_UNIT_CACHE.clear();
    JA_UNIT_CACHE.set(surface, unit);
    return unit;
  }
  LF.jaUnit = jaUnit;
  LF.lookupInflected = function (surface, lang) {
    if (lang !== 'ja' || !surface) return null;
    return jaUnit(surface);
  };

  function jaToken(surface, start, unit) {
    const t = newToken(surface, start);
    if (unit) {
      const e = unit.entry;
      if (e) {
        t.base = unit.base || e.surface;
        t.reading = e.reading || '';
        t.meaning = e.meaning || '';
        t.pos = e.pos || '';
        t.freq = e.freq;
        t.grammar = !!e.grammar;
        t.inflected = !!unit.inflected;
      } else {
        t.base = unit.base;
        t.inflected = true;
        t.unknownBase = true;
      }
    }
    if (!t.base) t.base = surface;
    if (JA_PARTICLES.has(surface) || JA_AUX.has(surface)) t.grammar = true;
    if (t.grammar) t.reading = '';
    return t;
  }

  function tokenizeJapanese(text) {
    /* Use Kuromoji morphological analyzer directly when already loaded in this context. */
    if (LF.jaAnalyzer && LF.kuromoji && LF.kuromoji.isReady()) {
      const analyzed = LF.jaAnalyzer.analyzeLineSync(text);
      if (analyzed) return analyzed;
    }
    const segs = jaSegmentList(text);
    const tokens = [];
    let i = 0;
    let space = false;
    while (i < segs.length) {
      const seg = segs[i];
      if (!seg.segment || /^\s+$/.test(seg.segment)) {
        space = true;
        i++;
        continue;
      }
      if (!seg.isWordLike) {
        for (const ch of Array.from(seg.segment)) {
          const t = newToken(ch, seg.index);
          t.isWord = false;
          t.space = space;
          space = false;
          tokens.push(t);
        }
        i++;
        continue;
      }
      /* Longest run of ICU words that resolves to a dictionary form.
         Do NOT block startsGrammar on single kana like よ (よかった) / た (たべました). */
      let chosen = null;
      let acc = '';
      const startsHardParticle = JA_BLOCK.has(seg.segment);
      for (let n = 1; n <= 10 && i + n <= segs.length; n++) {
        const s2 = segs[i + n - 1];
        if (!s2.isWordLike) break;
        if (n > 1) {
          if (startsHardParticle) break;
          if (!/^[\u3040-\u30ff\u30fc]+$/.test(s2.segment)) break;
          if (JA_BLOCK.has(s2.segment)) break;
        }
        acc += s2.segment;
        if (Array.from(acc).length > 24) break;
        const unit = jaUnit(acc);
        if (unit) chosen = { unit: unit, len: n, surface: acc };
      }
      if (chosen) {
        const t = jaToken(chosen.surface, segs[i].index, chosen.unit);
        t.space = space;
        space = false;
        tokens.push(t);
        i += chosen.len;
        continue;
      }
      /* Unknown run: keep names and kana words whole instead of shredding
         them into single characters. */
      let surface = segs[i].segment;
      let len = 1;
      const kanaOnly = /^[\u3040-\u30ff\u30fc]+$/.test(surface);
      if (kanaOnly && !JA_AUX.has(surface) && !JA_PARTICLES.has(surface)) {
        while (len < 4 && i + len < segs.length) {
          const nx = segs[i + len];
          if (!nx.isWordLike || !/^[\u3040-\u30ff\u30fc]+$/.test(nx.segment)) break;
          if (JA_AUX.has(nx.segment) || JA_PARTICLES.has(nx.segment)) break;
          if (Array.from(surface + nx.segment).length > 8) break;
          surface += nx.segment;
          len++;
        }
      } else if (/^[\u3400-\u9fff]+$/.test(surface)) {
        while (len < 4 && i + len < segs.length) {
          const nx = segs[i + len];
          if (!/^[\u3400-\u9fff]$/.test(nx.segment)) break;
          surface += nx.segment;
          len++;
        }
      }
      const t = jaToken(surface, segs[i].index, null);
      if (kanaOnly) t.reading = surface;
      t.space = space;
      space = false;
      tokens.push(t);
      i += len;
    }
    return tokens;
  }

  function tokenizeHan(text) {
    const d = LF.dictFor('zh');
    const chars = Array.from(text);
    const tokens = [];
    let i = 0;
    let space = false;
    while (i < chars.length) {
      const ch = chars[i];
      if (RE_WS.test(ch)) {
        space = true;
        i++;
        continue;
      }
      if (RE_PUNCT.test(ch) && !RE_HAN.test(ch)) {
        const t = newToken(ch, i);
        t.isWord = false;
        t.space = space;
        space = false;
        tokens.push(t);
        i++;
        continue;
      }
      let matched = null;
      let matchedLen = 0;
      for (let len = Math.min(6, chars.length - i); len >= 1; len--) {
        const cand = chars.slice(i, i + len).join('');
        const e = d.map.get(cand);
        if (e) {
          matched = e;
          matchedLen = len;
          break;
        }
      }
      if (matched) {
        const t = newToken(chars.slice(i, i + matchedLen).join(''), i);
        applyEntry(t, matched);
        t.space = space;
        space = false;
        if (ZH_PARTICLES.has(t.surface)) t.grammar = true;
        tokens.push(t);
        i += matchedLen;
      } else {
        const t = newToken(ch, i);
        t.space = space;
        space = false;
        if (ZH_PARTICLES.has(ch)) t.grammar = true;
        tokens.push(t);
        i++;
      }
    }
    return tokens;
  }

  function tokenizeKorean(text) {
    const d = LF.dictFor('ko');
    const tokens = [];
    const parts = text.split(/(\s+|[^\uac00-\ud7af\u1100-\u11ff\u3130-\u318fA-Za-z]+)/);
    let space = false;
    let idx = 0;
    parts.forEach((part) => {
      if (!part) return;
      if (/^\s+$/.test(part)) {
        space = true;
        idx += part.length;
        return;
      }
      if (/^[^\uac00-\ud7af\u1100-\u11ff\u3130-\u318fA-Za-z]+$/.test(part) && !RE_KANA.test(part)) {
        for (const ch of Array.from(part)) {
          const t = newToken(ch, idx);
          t.isWord = false;
          t.space = space;
          space = false;
          tokens.push(t);
          idx += ch.length;
        }
        return;
      }
      const e = d.map.get(part) || d.map.get(part.toLowerCase());
      const t = newToken(part, idx);
      if (e) applyEntry(t, e);
      t.space = space;
      space = false;
      if (KO_PARTICLES.has(part)) t.grammar = true;
      tokens.push(t);
      idx += part.length;
    });
    return tokens;
  }

  function tokenizeLatin(text, lang) {
    const d = LF.dictFor(lang);
    const tokens = [];
    let i = 0;
    let space = false;
    const stop = LATIN_STOP[lang] || null;
    while (i < text.length) {
      const ch = text[i];
      if (/\s/.test(ch)) {
        space = true;
        i++;
        continue;
      }
      if (!RE_LATIN.test(ch)) {
        const t = newToken(ch, i);
        t.isWord = false;
        t.space = space;
        space = false;
        tokens.push(t);
        i++;
        continue;
      }
      let len = 1;
      while (i + len < text.length && RE_LATIN.test(text[i + len])) len++;
      const surface = text.slice(i, i + len);
      const t = newToken(surface, i);
      const e = LF.lookup(surface, lang);
      if (e) applyEntry(t, e);
      t.space = space;
      space = false;
      if (stop && stop.has(surface.toLowerCase())) t.grammar = true;
      tokens.push(t);
      i += len;
    }
    return tokens;
  }

  LF.tokenize = function (text, lang) {
    const s = String(text == null ? '' : text);
    if (lang === 'ja') return tokenizeJapanese(s);
    if (lang === 'zh') return tokenizeHan(s);
    if (lang === 'ko') return tokenizeKorean(s);
    return tokenizeLatin(s, lang || 'en');
  };
  LF.isCJK = function (lang) {
    return lang === 'ja' || lang === 'zh' || lang === 'ko';
  };

  LF.decorate = function (tokens, lang) {
    tokens.forEach((t) => {
      if (!t.isWord || t.grammar) return;
      t.key = LF.wordKey(lang, t);
      const rec = LF.statusRecord(t.key);
      t.status = rec && rec.status ? rec.status : LF.STATUS.UNKNOWN;
      t.tracked = !!(rec && rec.tracked);
      if (!t.meaning) {
        const cd = LF.customDef(t.key);
        if (cd) t.meaning = cd.text;
      }
    });
    return tokens;
  };
  LF.compound = function (tokens, lang) {
    if (!LF.data.settings.dictionary.joinCompounds) return tokens;
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (a && b && a.isWord && !a.grammar && b.isWord && !b.grammar && !b.space) {
        const merged = a.surface + b.surface;
        const entry = LF.lookup(merged, lang);
        if (entry && (a.status === LF.STATUS.UNKNOWN || b.status === LF.STATUS.UNKNOWN)) {
          const t = {
            surface: merged, base: entry.base || merged, reading: entry.reading || '',
            meaning: entry.meaning || '', pos: entry.pos || '', freq: entry.freq,
            key: '', grammar: false, isWord: true, space: a.space, start: a.start, end: b.end,
            status: LF.STATUS.UNKNOWN, tracked: false
          };
          out.push(t);
          i++;
          continue;
        }
      }
      out.push(a);
    }
    return out;
  };

  LF.line = function (text, lang) {
    const decorated = LF.decorate(LF.tokenize(text, lang), lang);
    return LF.decorate(LF.compound(decorated, lang), lang);
  };

  /* Async batched morphological analysis (uses Kuromoji + Yomitan linkage in SW or local context). */
  LF.analyzeLines = async function (texts, lang) {
    const list = Array.isArray(texts) ? texts : [texts];
    if (!list.length) return [];
    const targetLang = lang || (LF.data.settings && LF.data.settings.targetLang) || 'ja';
    if (targetLang !== 'ja') {
      return list.map((t) => LF.line(t, targetLang));
    }
    try {
      if (LF.jaAnalyzer && typeof LF.jaAnalyzer.analyzeLines === 'function') {
        const raw = await LF.jaAnalyzer.analyzeLines(list);
        return raw.map((toks) => LF.decorate(LF.compound(LF.decorate(toks, 'ja'), 'ja'), 'ja'));
      }
      if (hasChrome && chrome.runtime && chrome.runtime.id) {
        const res = await LF.bg('lf-ja-analyze', { texts: list });
        if (res && res.ok && Array.isArray(res.lines) && res.lines.length === list.length) {
          return res.lines.map((toks) => LF.decorate(LF.compound(LF.decorate(toks, 'ja'), 'ja'), 'ja'));
        }
      }
    } catch (e) {
      /* fall back cleanly to synchronous tokenizer */
    }
    return list.map((t) => LF.line(t, 'ja'));
  };

  LF.prepareCuesAsync = async function (cues, lang) {
    const targetLang = lang || (LF.data.settings && LF.data.settings.targetLang) || 'ja';
    const split = cues.map((c) => {
      const bi = LF.splitBilingual(c.text, targetLang);
      return {
        start: c.start,
        end: c.end,
        text: bi.text,
        translation: c.translation || bi.translation || ''
      };
    });
    const tokenLines = await LF.analyzeLines(split.map((s) => s.text), targetLang);
    return split.map((s, idx) => Object.assign(s, { tokens: tokenLines[idx] || LF.line(s.text, targetLang) }));
  };

  /* ---------------------------------------------------------- comprehension */
  LF.counted = function (tokens) {
    return tokens.filter((t) => t.isWord && !t.grammar);
  };
  LF.lineStats = function (tokens) {
    const words = LF.counted(tokens);
    let known = 0,
      learning = 0,
      ignored = 0,
      unknown = 0;
    const unknowns = new Set();
    words.forEach((t) => {
      if (t.status === LF.STATUS.KNOWN) known++;
      else if (t.status === LF.STATUS.LEARNING) learning++;
      else if (t.status === LF.STATUS.IGNORED) ignored++;
      else {
        unknown++;
        unknowns.add(t.key);
      }
    });
    return {
      total: words.length,
      known: known,
      learning: learning,
      ignored: ignored,
      unknown: unknown,
      uniqueUnknown: unknowns.size,
      unknownKeys: Array.from(unknowns)
    };
  };
  /* How common a word is, by its rank. The steps follow the recommendation below: a beginner
     is offered core words, and nothing past 'wide' is offered before the vocabulary is large. */
  const freqLevels = () => [[2000, 'core', LF.t('核心')], [6000, 'common', LF.t('常用')], [15000, 'wide', LF.t('进阶')], [40000, 'rare', LF.t('少见')], [Infinity, 'odd', LF.t('罕见')]];
  LF.freqLevel = function (freq) {
    if (typeof freq !== 'number' || !isFinite(freq)) return null;
    const [, id, name] = freqLevels().find((l) => freq <= l[0]);
    return { id, name };
  };
  /* Which new words are worth learning next: the ceiling starts at the 2,000 most common
     words and rises with the learner's vocabulary. Very large vocabularies have no ceiling. */
  LF.recommendationThreshold = function (known) {
    const k = typeof known === 'number' ? known : LF.knownWordCount();
    return k >= 15000 ? Infinity : Math.round(2000 + 1.6 * k);
  };
  /* Song lines in captions are marked with notes at either end. */
  LF.isMusicOnly = function (text) {
    const t = stripTags(String(text || '')).replace(/\p{Cf}/gu, '').trim();
    return /^[〜～~\s]*[♩♪♫♬]|[♩♪♫♬][〜～~\s]*$/u.test(t);
  };
  /* A sentence to learn from: short enough to repeat, with exactly one new word, which has no
     card yet and is common enough for this learner. */
  LF.isRecommended = function (tokens, text) {
    const words = LF.counted(tokens);
    if (words.length < 4 || words.length > 18 || LF.isMusicOnly(text)) return false;
    const fresh = new Map(words.filter((t) => t.status === LF.STATUS.UNKNOWN).map((t) => [t.key, t]));
    if (fresh.size !== 1) return false;
    const word = fresh.values().next().value;
    if (LF.data.cards.some((c) => c.key === word.key)) return false;
    const ceiling = LF.recommendationThreshold();
    return ceiling === Infinity || (typeof word.freq === 'number' && word.freq <= ceiling);
  };
  LF.lessonStats = function (cues) {
    const unique = new Map();
    const lines = [];
    cues.forEach((cue) => {
      const tokens = cue.tokens || LF.line(cue.text, cue.lang || LF.data.settings.targetLang);
      const st = LF.lineStats(tokens);
      st.tokens = tokens;
      st.text = cue.text;
      st.recommended = LF.isRecommended(tokens, cue.text);
      lines.push(st);
      tokens.forEach((t) => {
        if (!t.isWord || t.grammar) return;
        if (!unique.has(t.key)) unique.set(t.key, t);
        else {
          const prev = unique.get(t.key);
          if (prev.status === LF.STATUS.UNKNOWN && t.status !== LF.STATUS.UNKNOWN) unique.set(t.key, t);
        }
      });
    });
    const all = Array.from(unique.values());
    const known = all.filter((t) => t.status === LF.STATUS.KNOWN).length;
    const learning = all.filter((t) => t.status === LF.STATUS.LEARNING).length;
    const ignored = all.filter((t) => t.status === LF.STATUS.IGNORED).length;
    const unknown = all.length - known - learning - ignored;
    const totalTokens = lines.reduce((a, l) => a + l.total, 0);
    const knownTokens = lines.reduce((a, l) => a + l.known + l.ignored, 0);
    const oneT = lines.filter((l) => l.uniqueUnknown === 1).length;
    const rec = lines.filter((l) => l.recommended).length;

    /* 70% is how much of the running text the learner knows, 30% is how many sentences they
       can follow, meaning at most one new word. */
    const scored = lines.filter((l) => l.total > 0);
    const share = (test) => (scored.length ? (100 * scored.filter(test).length) / scored.length : 0);
    const buckets = LF.wholePercents([
      share((l) => l.uniqueUnknown === 0),
      share((l) => l.uniqueUnknown === 1),
      share((l) => l.uniqueUnknown >= 2)
    ]);
    const coverage = LF.textCoverage(lines);
    const score = Math.round(0.7 * coverage + 0.3 * share((l) => l.uniqueUnknown <= 1));
    return {
      lines: lines,
      unique: all,
      uniqueTotal: all.length,
      known: known,
      learning: learning,
      ignored: ignored,
      unknown: unknown,
      totalTokens: totalTokens,
      knownTokens: knownTokens,
      knownPct: totalTokens ? Math.round((knownTokens / totalTokens) * 100) : 0,
      oneT: oneT,
      recommended: rec,
      unknownLines: lines.filter((l) => l.uniqueUnknown > 0).length,
      multiUnknownLines: lines.filter((l) => l.uniqueUnknown >= 2).length,
      knownLines: lines.filter((l) => l.uniqueUnknown === 0 && l.total > 0).length,
      coverage: Math.round(coverage),
      score: score,
      pcts: { onlyKnown: buckets[0], oneT: buckets[1], multiple: buckets[2] },
      rating: LF.rating(score)
    };
  };

  /* Percentage of running words the learner knows. A word being learned counts as half, and
     ignored words are left out. */
  LF.textCoverage = function (lines) {
    let words = 0;
    let known = 0;
    lines.forEach((l) => {
      words += l.total - l.ignored;
      known += l.known + l.learning / 2;
    });
    return words > 0 ? (100 * known) / words : 0;
  };

  /* Whole percentages that still add up to 100 (largest remainder method). */
  LF.wholePercents = function (shares) {
    const out = shares.map(Math.floor);
    if (!shares.some((v) => v > 0)) return out;
    const order = shares.map((v, i) => i).sort((a, b) => (shares[b] - out[b]) - (shares[a] - out[a]));
    const left = 100 - out.reduce((a, b) => a + b, 0);
    for (let i = 0; i < left; i++) out[order[i % order.length]]++;
    return out;
  };

  LF.rating = function (pct) {
    if (pct >= 95) return { label: LF.t('轻松'), color: 'var(--lf-teal)' };
    if (pct >= 85) return { label: LF.t('顺畅'), color: 'var(--lf-teal)' };
    if (pct >= 70) return { label: LF.t('适合学习'), color: 'var(--lf-orange)' };
    if (pct >= 55) return { label: LF.t('有挑战'), color: 'var(--lf-orange)' };
    return { label: LF.t('偏难'), color: 'var(--lf-pink)' };
  };

  /* --------------------------------------------------------------- subtitles */
  function decodeEntities(s) {
    return s
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
  }
  function stripTags(s) {
    return decodeEntities(s.replace(/<[^>]*>/g, '')).replace(/\{\\[^}]*\}/g, '');
  }
  function timeToSec(t) {
    const m = String(t).trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/);
    if (!m) return null;
    const h = m[1] ? parseInt(m[1], 10) : 0;
    return h * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10) + parseInt(m[4].padEnd(3, '0'), 10) / 1000;
  }
  LF.timeToSec = timeToSec;
  LF.parseSubs = function (text) {
    let src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!src.trim()) return [];
    const cues = [];
    const isVTT = /^\s*WEBVTT/.test(src);
    src = src.replace(/^WEBVTT[^\n]*\n/, '');
    const blocks = src.split(/\n{2,}/);
    blocks.forEach((block) => {
      const lines = block.split('\n').filter((l) => l.trim() !== '');
      if (!lines.length) return;
      if (/^(NOTE|STYLE|REGION|CHAPTERS)\b/.test(lines[0])) return;
      let idx = 0;
      if (!/-->/.test(lines[0]) && /-->/.test(lines[1] || '')) idx = 1;
      const timing = lines[idx];
      if (!timing || !timing.includes('-->')) return;
      const parts = timing.split('-->');
      const start = timeToSec(parts[0]);
      const endRaw = (parts[1] || '').trim().split(/\s+/)[0];
      let end = timeToSec(endRaw);
      if (start == null) return;
      if (end == null) end = start + 3;
      const body = lines.slice(idx + 1).map(stripTags).join('\n').trim();
      if (!body) return;
      cues.push({ start: start, end: Math.max(end, start + 0.4), text: body });
    });
    return LF.normalizeCues(cues);
  };

  function scriptOf(ch) {
    if (!ch) return 'other';
    if (RE_KANA.test(ch)) return 'kana';
    if (RE_HAN.test(ch)) return 'han';
    if (RE_HANGUL.test(ch)) return 'hangul';
    if (RE_LATIN.test(ch)) return 'latin';
    return 'other';
  }
  function dominantScript(s) {
    const counts = { kana: 0, han: 0, hangul: 0, latin: 0, other: 0 };
    Array.from(s).forEach((ch) => counts[scriptOf(ch)]++);
    let best = 'other',
      n = 0;
    Object.keys(counts).forEach((k) => {
      if (counts[k] > n) {
        n = counts[k];
        best = k;
      }
    });
    return n === 0 ? 'other' : best;
  }
  LF.dominantScript = dominantScript;
  function hasKana(s) {
    return /[\u3040-\u30ff]/.test(String(s || ''));
  }
  function hasHan(s) {
    return /[\u3400-\u9fff]/.test(String(s || ''));
  }
  LF.stripBracketedSubs = function (text) {
    return String(text || '')
      .replace(/[\[［(（【〈《][^\]］)）】〉》]{1,24}[\]］)）】〉》]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  };
  LF.splitBilingual = function (text, lang) {
    const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return { text: lines[0] || '', translation: '' };
    const targetScript = LF.langMeta(lang).script;
    const last = lines[lines.length - 1];
    const body = lines.slice(0, -1).join(' ');
    /* Japanese vs Chinese / English / Korean: kana cleanly distinguishes Japanese from Chinese. */
    if (targetScript === 'japanese') {
      const bodyKana = hasKana(body);
      const lastKana = hasKana(last);
      if (bodyKana && !lastKana) return { text: body, translation: last };
      if (lastKana && !bodyKana) return { text: last, translation: body };
    }
    const tgt = targetScript === 'japanese' ? ['kana', 'han'] : targetScript === 'han' ? ['han'] : [targetScript];
    const lastScript = dominantScript(last);
    const bodyScript = dominantScript(body);
    if (tgt.includes(lastScript) && !tgt.includes(bodyScript)) {
      return { text: last, translation: body };
    }
    if (!tgt.includes(lastScript) && tgt.includes(bodyScript)) {
      return { text: body, translation: last };
    }
    if (tgt.includes(bodyScript) && lastScript === 'latin') {
      return { text: body, translation: last };
    }
    return { text: lines.join(' '), translation: '' };
  };

  let _jaWordSegmenter = null;
  function jaWordBoundaries(text) {
    const bounds = new Set();
    if (!text) return bounds;
    try {
      if (!_jaWordSegmenter && typeof Intl !== 'undefined' && Intl.Segmenter) {
        _jaWordSegmenter = new Intl.Segmenter('ja', { granularity: 'word' });
      }
      if (_jaWordSegmenter) {
        let cpIdx = 0;
        for (const seg of _jaWordSegmenter.segment(text)) {
          cpIdx += Array.from(seg.segment).length;
          bounds.add(cpIdx);
        }
        return bounds;
      }
    } catch (e) {}
    return bounds;
  }

  /* Find a natural cut position in an array of Unicode code points (for Japanese / CJK).
     Respects punctuation, Japanese clause/sentence endings, particles, and Intl.Segmenter
     word boundaries so words/compounds are never chopped in half. */
  function findNaturalCut(chars, maxLen, isJa, wordBounds, minRatio) {
    const n = chars.length;
    if (n <= maxLen) return n;
    const minCut = Math.max(4, Math.floor(maxLen * (minRatio || 0.45)));
    const upper = Math.min(n - 2, maxLen);
    const hasBounds = wordBounds && wordBounds.size > 0;
    const isBoundary = (i) => !hasBounds || wordBounds.has(i);
    /* 1. Strong sentence punctuation inside window */
    for (let i = upper; i >= minCut; i--) {
      if (/[。！？!?…]/.test(chars[i - 1])) return i;
    }
    /* 2. Clause punctuation or whitespace */
    for (let i = upper; i >= minCut; i--) {
      if (/[、，,；;：:・\s\u3000]/.test(chars[i - 1])) return i;
    }
    /* 3. Japanese clause / sentence-ending & particle boundaries (never split before small kana / closing punct / prolonged sound) */
    if (isJa) {
      const NO_START = /^[っゃゅょぁぃぅぇぉッャュョァィゥェォー、。！？!?…」』）)\]]/;
      const NO_SPLIT_BEFORE_PARTICLE = /^[はがをにでともてよねぞさか]+$/;
      /* 3a. Strong spoken sentence endings / clause conjunctions (2-3 chars) at word boundary */
      for (let i = upper; i >= minCut; i--) {
        if (!isBoundary(i)) continue;
        const next = chars[i] || '';
        if (NO_START.test(next) || NO_SPLIT_BEFORE_PARTICLE.test(next)) continue;
        const prev3 = (chars[i - 3] || '') + (chars[i - 2] || '') + (chars[i - 1] || '');
        if (/^(ました|ません|でした|だろう|でしょう|じゃん|なんだ|だけど|けれど|ながら|みたい|そうか|あるよ|いいよ|いくの|行くの|するの|いるの|あるの|ないの)$/.test(prev3)) {
          return i;
        }
        const prev2 = (chars[i - 2] || '') + (chars[i - 1] || '');
        if (/^(ます|です|だよ|だね|よね|かな|かも|けど|から|ので|のに|って|ても|でも|たら|れば|なら|とか|まで|より|など|そう|ない|たい)$/.test(prev2)) {
          return i;
        }
      }
      /* 3b. Question/explanatory sentence-final の or single particle at a word boundary */
      for (let i = upper; i >= minCut; i--) {
        if (!isBoundary(i)) continue;
        const next = chars[i] || '';
        if (NO_START.test(next) || NO_SPLIT_BEFORE_PARTICLE.test(next)) continue;
        const prev = chars[i - 1] || '';
        const prevPrev = chars[i - 2] || '';
        if (/[はがをにでともてよねの]/.test(prev) && /[\u4e00-\u9fff\u30a0-\u30ff\u3040-\u309f]/.test(prevPrev)) {
          /* Avoid splitting possessive XのY when next is a short noun unless necessary;
             allow verb/adj + の (e.g. 行くの / 食べるの) or topic/clause particles freely. */
          if (prev === 'の' && !/[くぐすつぬぶむるうい]/.test(prevPrev)) continue;
          return i;
        }
      }
      /* 3c. Any valid Intl.Segmenter word boundary inside window (prevents mid-word cuts) */
      if (hasBounds) {
        for (let i = upper; i >= minCut; i--) {
          if (wordBounds.has(i) && !NO_START.test(chars[i] || '')) return i;
        }
      }
    }
    return upper;
  }

  /* Split long subtitle cues into natural study-sized lines while strictly keeping
     all sub-cue intervals non-overlapping and bounded within [begin, finish].
     When opts.coarseAsr is true and a single raw ASR block without word timestamps
     spans a long duration (>= 4.8s), splits into natural clauses and tags sub-cues
     with approxTiming: true rather than displaying 7+ seconds of future speech at t=0. */
  LF.splitCueText = function (text, start, end, lang, opts) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s) return [];
    const begin = Math.max(0, Number(start) || 0);
    const finish = Math.max(begin + 0.25, Number(end) || begin + 3);
    const dur = finish - begin;
    const o = opts || {};
    const targetLang = lang || (LF.data.settings && LF.data.settings.targetLang) || 'ja';
    const isJa = targetLang === 'ja';
    const cfgMax = LF.data.settings && LF.data.settings.video && Number(LF.data.settings.video.maxCueChars);
    const baseMax = Math.max(12, Math.min(80, Number(o.maxLen) || (LF.isCJK(targetLang) ? (cfgMax || 26) : 84)));
    const allChars = Array.from(s);

    /* Explicit sentence splitting when a cue spans multiple sentences over >= 3.0s */
    const rawSentences = s.match(/[^。！？!?…]+[。！？!?…]*/g) || [s];
    const cleanSentences = rawSentences.map((x) => x.trim()).filter(Boolean);
    const hasMultiSentences = cleanSentences.length >= 2 && dur >= 3.0 && cleanSentences.every((p) => Array.from(p).length >= 3);

    /* Do NOT fabricate estimated sub-timestamps inside short/normal coarse ASR blocks
       that are already <= baseMax and lack word timestamps; only split genuinely over-long
       blocks (> baseMax) or multi-sentence blocks with explicit sentence-ending punctuation. */
    const maxLen = baseMax;

    if (allChars.length <= maxLen && !hasMultiSentences) {
      return [{ start: begin, end: finish, text: s }];
    }

    /* Group short sentences together only when cue is brief (< 3.0s) and within maxLen */
    const mergedSentences = [];
    cleanSentences.forEach((piece) => {
      if (mergedSentences.length && !hasMultiSentences) {
        const prev = mergedSentences[mergedSentences.length - 1];
        if (Array.from(prev).length + Array.from(piece).length <= maxLen) {
          mergedSentences[mergedSentences.length - 1] = prev + (isJa ? '' : ' ') + piece;
          return;
        }
      }
      mergedSentences.push(piece);
    });

    const parts = [];
    mergedSentences.forEach((sentence) => {
      let restStr = sentence.trim();
      let restChars = Array.from(restStr);
      while (restChars.length > maxLen) {
        const bounds = isJa ? jaWordBoundaries(restStr) : null;
        const cut = findNaturalCut(restChars, maxLen, isJa, bounds, 0.45);
        const head = restChars.slice(0, cut).join('').trim();
        if (head) parts.push(head);
        restChars = restChars.slice(cut);
        while (restChars.length && /\s/.test(restChars[0])) restChars.shift();
        restStr = restChars.join('');
      }
      const tail = restChars.join('').trim();
      if (tail) parts.push(tail);
    });

    /* Merge tiny trailing orphan fragments (<= 3 chars) back into previous line if within maxLen + 4 */
    for (let i = parts.length - 1; i > 0; i--) {
      if (Array.from(parts[i]).length <= 3 && Array.from(parts[i - 1]).length + Array.from(parts[i]).length <= maxLen + 4) {
        parts[i - 1] = parts[i - 1] + (isJa ? '' : ' ') + parts[i];
        parts.splice(i, 1);
      }
    }

    const list = parts.filter(Boolean);
    if (list.length < 2) return [{ start: begin, end: finish, text: s }];
    const weights = list.map((p) => Math.max(1, Array.from(p).length));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let cursor = begin;
    return list.map((p, i) => {
      const nextEnd = i === list.length - 1
        ? finish
        : Math.min(finish, cursor + (dur * weights[i]) / total);
      const cue = { start: cursor, end: Math.max(cursor + 0.05, nextEnd), text: p };
      if (o.coarseAsr) cue.approxTiming = true;
      cursor = cue.end;
      return cue;
    });
  };

  function normalizeWordTimes(timings, sourceText, displayText) {
    if (!Array.isArray(timings) || !timings.length) return null;
    const result = [];
    let lastTime = -1;
    let lastOffset = 0;
    let displayOffset = 0;
    for (const point of timings) {
      if (!Array.isArray(point)) return null;
      const [time, offset] = point;
      if (!Number.isFinite(time) || time < 0 || time < lastTime || !Number.isInteger(offset) || offset <= lastOffset || offset > sourceText.length) return null;
      const prefix = sourceText.slice(0, offset);
      const visible = sourceText === displayText ? prefix : LF.stripBracketedSubs(prefix);
      if (displayText.startsWith(visible) && visible.length > displayOffset) {
        result.push([time, visible.length]);
        displayOffset = visible.length;
      }
      lastTime = time;
      lastOffset = offset;
    }
    if (lastOffset !== sourceText.length) return null;
    if (displayOffset < displayText.length) result.push([lastTime, displayText.length]);
    return result;
  }

  LF.captionTokenTimes = function (cue) {
    if (!cue.wordTimes?.length) return null;
    const lastTime = cue.wordTimes[cue.wordTimes.length - 1][0];
    let offset = 0;
    let point = 0;
    return cue.tokens.map((token) => {
      const pos = cue.text.indexOf(token.surface, offset);
      if (pos < 0) return lastTime;
      offset = pos + token.surface.length;
      while (point < cue.wordTimes.length && cue.wordTimes[point][1] < offset) point++;
      return cue.wordTimes[point]?.[0] ?? lastTime;
    });
  };

  /* Preserve real cue intervals, including natural gaps, for binary search. */
  LF.normalizeCues = function (cues, opts) {
    const o = opts || {};
    const removeBracketed = o.removeBracketed != null
      ? !!o.removeBracketed
      : !!(LF.data.settings && LF.data.settings.video && LF.data.settings.video.hideSoundLabels);
    const cleaned = [];
    (cues || []).forEach((c) => {
      if (!c) return;
      const sourceText = String(c.text || '').replace(/\r\n?/g, '\n').trim();
      const text = removeBracketed ? LF.stripBracketedSubs(sourceText) : sourceText;
      if (!text) return;
      const start = Math.max(0, Number(c.start) || 0);
      const rawEnd = Number(c.end);
      const end = isFinite(rawEnd) && rawEnd > start ? rawEnd : start + 2.5;
      const cue = {
        start: start,
        end: end,
        text: text,
        translation: c.translation ? String(c.translation).trim() : ''
      };
      const wordTimes = normalizeWordTimes(c.wordTimes, sourceText, text);
      if (wordTimes) cue.wordTimes = wordTimes;
      cleaned.push(cue);
    });
    cleaned.sort((a, b) => a.start - b.start || a.end - b.end);

    const out = [];
    for (let i = 0; i < cleaned.length; i++) {
      const cur = cleaned[i];
      const prev = out[out.length - 1];
      if (prev) {
        /* Exact duplicate overlapping / immediately repeated cue */
        const sameOccurrence = prev.wordTimes || cur.wordTimes
          ? Math.abs(cur.start - prev.start) < 0.08
          : cur.start <= prev.end + 0.25;
        if (prev.text === cur.text && sameOccurrence) {
          prev.end = Math.max(prev.end, cur.end);
          if (!prev.translation && cur.translation) prev.translation = cur.translation;
          continue;
        }
        /* Same start timestamp with different text: merge lines cleanly */
        if (Math.abs(cur.start - prev.start) < 0.04) {
          if (!prev.text.includes(cur.text)) {
            if (prev.wordTimes || cur.wordTimes) {
              const lastPrev = prev.wordTimes?.[prev.wordTimes.length - 1][0] ?? prev.start;
              const lastCur = cur.wordTimes?.[cur.wordTimes.length - 1][0] ?? cur.start;
              prev.wordTimes = [[Math.max(lastPrev, lastCur), prev.text.length + 1 + cur.text.length]];
            }
            prev.text += '\n' + cur.text;
          }
          prev.end = Math.max(prev.end, cur.end);
          if (!prev.translation && cur.translation) prev.translation = cur.translation;
          continue;
        }
        /* Strictly resolve overlaps without shifting the next cue's authentic start */
        if (prev.end > cur.start) {
          prev.end = cur.start;
        } else if (cur.start - prev.end < 0.08) {
          /* Snap tiny <80ms rounding micro-gaps to prevent 1-frame flicker; keep genuine silence gaps >=80ms intact */
          prev.end = cur.start;
        }
        if (prev.end - prev.start < 0.04) {
          out.pop();
        }
      }
      out.push(cur);
    }
    return out;
  };

  /* Strip rolling overlap ONLY when a later ASR cue repeats >= 6 chars from the tail
     of an overlapping previous cue (protects genuine short conversational echoes like きょ/今日は). */
  function stripRollingPrefix(prevText, curText) {
    if (!prevText || !curText) return curText;
    if (curText === prevText) return '';
    if (curText.startsWith(prevText) && prevText.length >= 4 && curText.length > prevText.length) {
      return curText.slice(prevText.length).trim();
    }
    const maxOv = Math.min(prevText.length, curText.length);
    for (let len = maxOv; len >= 6; len--) {
      if (prevText.endsWith(curText.slice(0, len))) {
        return curText.slice(len).trim();
      }
    }
    return curText;
  }

  /* Parse YouTube json3 timedtext payloads:
     1) Word-timed ASR streams (events actually carry multiple segs with tOffsetMs > 0):
        builds word-timed cues using real word timestamps, deduplicates rolling overlaps,
        and enforces gap + max cue duration caps so future words never appear early.
     2) Block-level captions (manual captions AND modern Japanese ASR tracks that emit
        1-seg blocks with tStartMs + dDurationMs and NO tOffsetMs):
        preserves authentic dDurationMs bounded by the next content event's tStartMs
        (removing 2-row scroll linger overlap) and deduplicates rolling repeats. */
  LF.parseYouTubeJson3 = function (jsonOrStr, opts) {
    let data = jsonOrStr;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { return []; }
    }
    if (!data || !Array.isArray(data.events)) return [];
    const o = opts || {};
    const lang = o.lang || (LF.data.settings && LF.data.settings.targetLang) || 'ja';
    const isJa = lang === 'ja';
    const cfgMax = LF.data.settings && LF.data.settings.video && Number(LF.data.settings.video.maxCueChars);
    const maxLen = Math.max(12, Math.min(80, Number(o.maxLen) || (LF.isCJK(lang) ? (cfgMax || 26) : 84)));
    const events = data.events;
    const isAsrKind = o.kind === 'asr' || events.some((ev) => ev && Array.isArray(ev.segs) && ev.segs.some((s) => s && typeof s.acAsrConf === 'number'));
    const hasWordOffsets = events.some((ev) =>
      ev && Array.isArray(ev.segs) && ev.segs.length > 1 &&
      ev.segs.some((s) => s && typeof s.tOffsetMs === 'number' && s.tOffsetMs > 0)
    );

    const nextContentStartMs = (idx, baseMs, fallbackMs) => {
      for (let k = idx + 1; k < events.length; k++) {
        const ne = events[k];
        if (!ne || typeof ne.tStartMs !== 'number' || ne.tStartMs <= baseMs) continue;
        if (!Array.isArray(ne.segs) || !ne.segs.length) continue;
        const hasText = ne.segs.some((s) => s && String(s.utf8 || '').replace(/\s+/g, '').length > 0);
        if (hasText) return ne.tStartMs;
      }
      return fallbackMs;
    };

    if (hasWordOffsets) {
      /* Build a clean word-timed stream from ASR segs (deduplicating single & multi-word rolling appends) */
      const words = [];
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev || !Array.isArray(ev.segs) || !ev.segs.length) continue;
        const baseMs = Number(ev.tStartMs) || 0;
        const evDurMs = Number(ev.dDurationMs) || 0;
        const nextEvMs = nextContentStartMs(i, baseMs, baseMs + Math.max(evDurMs, 2000));
        const evEndMs = evDurMs > 0 ? Math.min(baseMs + evDurMs, nextEvMs) : nextEvMs;
        const evWords = [];
        let previousStartMs = baseMs;
        for (let j = 0; j < ev.segs.length; j++) {
          const seg = ev.segs[j];
          const rawTxt = String((seg && seg.utf8) || '').replace(/\r/g, '');
          if (!rawTxt || rawTxt === '\n') continue;
          const txt = rawTxt.replace(/\n+/g, isJa ? '' : ' ');
          const clean = isJa ? txt.trim() : txt;
          if (!clean.trim()) continue;
          const startMs = Number.isFinite(seg.tOffsetMs) ? Math.max(previousStartMs, baseMs + seg.tOffsetMs) : previousStartMs;
          previousStartMs = startMs;
          let endMs = evEndMs;
          if (j + 1 < ev.segs.length && typeof ev.segs[j + 1].tOffsetMs === 'number') {
            endMs = Math.max(startMs + 80, baseMs + ev.segs[j + 1].tOffsetMs);
          } else {
            endMs = Math.max(startMs + 220, Math.min(evEndMs, startMs + 1600));
          }
          evWords.push({
            text: clean,
            start: startMs / 1000,
            end: endMs / 1000,
            speakerChange: !!(seg && seg.isSpeakerChange)
          });
        }
        if (!evWords.length) continue;
        /* Deduplicate rolling suffix-prefix overlap across adjacent ASR events (1..6 words) */
        let skip = 0;
        if (words.length) {
          const maxK = Math.min(6, words.length, evWords.length);
          for (let k = maxK; k >= 1; k--) {
            let match = true;
            for (let m = 0; m < k; m++) {
              const previous = words[words.length - k + m];
              if (previous.text.trim() !== evWords[m].text.trim() || Math.abs(previous.start - evWords[m].start) >= 0.08) {
                match = false;
                break;
              }
            }
            if (match) {
              skip = k;
              break;
            }
          }
        }
        for (let m = skip; m < evWords.length; m++) {
          const w = evWords[m];
          const prevW = words[words.length - 1];
          /* Only drop exact same-timestamp ASR duplicate (<80ms), NEVER genuine spoken repetition! */
          if (prevW && prevW.text.trim() === w.text.trim() && Math.abs(prevW.start - w.start) < 0.08) continue;
          words.push(w);
        }
      }
      if (!words.length) return [];

      /* Keep phrase-sized cues for playback and record when each text prefix can appear. */
      const cues = [];
      let buf = [];
      let bufLen = 0;
      const flush = () => {
        if (!buf.length) return;
        let joined = '';
        const wordTimes = [];
        for (const word of buf) {
          joined = (joined + (isJa || !joined ? '' : ' ') + word.text).replace(/\s+/g, ' ').trim();
          wordTimes.push([Math.max(wordTimes[wordTimes.length - 1]?.[0] ?? 0, word.start), joined.length]);
        }
        if (joined) {
          const cue = {
            start: buf[0].start,
            end: Math.max(buf[0].start + 0.3, buf[buf.length - 1].end),
            text: joined
          };
          if (isAsrKind) cue.wordTimes = wordTimes;
          cues.push(cue);
        }
        buf = [];
        bufLen = 0;
      };

      const RE_JA_NO_START = /^([はがをにでともへてよねなさぞか]|けど|から|ので|のに|って|ます|ました|ません|です|でした|だった|てる|てた|ない|たい|っ|ゃ|ゅ|ょ|ぁ|ぃ|ぅ|ぇ|ぉ|ー|[、。！？!?…」』）)\]])$/;
      const RE_JA_CLAUSE_END = /(ました|ません|でした|ます|です|だよ|だね|よね|じゃん|かな|かも|けど|から|ので|のに|たら|れば|なら|行くの|いくの|するの|あるの|いるの|ないの|あるよ|いいよ)$/;

      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const prev = buf[buf.length - 1];
        const gap = prev ? w.start - prev.end : 0;
        const span = buf.length ? w.start - buf[0].start : 0;
        const wLen = Array.from(w.text).length;
        const mustFlushHard = buf.length && (w.speakerChange || gap >= 0.45);
        const wantFlushSoft = buf.length && (span >= 3.8 || bufLen + wLen > maxLen);
        if (mustFlushHard) {
          flush();
        } else if (wantFlushSoft) {
          if (isJa && RE_JA_NO_START.test(w.text.trim()) && bufLen + wLen <= maxLen + 4) {
            /* Attach trailing particle/auxiliary to current cue before flushing so the next cue never starts with で/は/が */
            buf.push(w);
            bufLen += wLen;
            flush();
            continue;
          }
          flush();
        }
        buf.push(w);
        bufLen += wLen;
        const curSpan = w.end - buf[0].start;
        const joinedTail = buf.length >= 2 ? buf[buf.length - 2].text + w.text : w.text;
        if (/[。！？!?…]$/.test(w.text) && bufLen >= 4) {
          flush();
        } else if (/[、，,]$/.test(w.text) && (bufLen >= Math.floor(maxLen * 0.55) || curSpan >= 2.2)) {
          flush();
        } else if (isJa && bufLen >= 7 && curSpan >= 1.8 && RE_JA_CLAUSE_END.test(joinedTail)) {
          flush();
        } else if (isJa && bufLen >= 8 && curSpan >= 2.6 && /^[でねよかさせ]$/.test(w.text.trim())) {
          flush();
        }
      }
      flush();
      return LF.normalizeCues(cues, o);
    }

    /* Block-level captions (manual captions & modern block-level ASR without tOffsetMs):
       preserve authentic millisecond timestamps and trim 2-row scroll linger overlap against
       the next content event. */
    const raw = [];
    let prevJoinedText = '';
    let prevEndSec = -1;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev || !Array.isArray(ev.segs) || !ev.segs.length) continue;
      const joined = ev.segs.map((s) => (s && s.utf8) || '').join('');
      const cleanLines = joined.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
      if (!cleanLines.length) continue;
      let text = '';
      if (isJa) {
        /* Join wrapped Japanese caption lines without inserting spaces between Japanese characters
           (avoids breaking mid-word wraps like 追わ\nれてたり or 見\nて), while keeping a space
           around standalone bracketed tags like [音楽]. */
        text = cleanLines.reduce((acc, ln) => {
          if (!acc) return ln;
          if (/^[\[［(（【].*[\]］)）】]$/.test(acc) || /^[\[［(（【].*[\]］)）】]$/.test(ln)) {
            return acc + ' ' + ln;
          }
          const prevEnd = acc[acc.length - 1];
          const nextStart = ln[0];
          const jaPair = /[\u3040-\u30ff\u4e00-\u9fff、。！？「」『』]/.test(prevEnd) && /[\u3040-\u30ff\u4e00-\u9fff、。！？「」『』]/.test(nextStart);
          return acc + (jaPair ? '' : ' ') + ln;
        }, '').trim();
      } else {
        text = cleanLines.join('\n').trim();
      }
      if (!text) continue;
      const startMs = Math.max(0, Number(ev.tStartMs) || 0);
      const start = startMs / 1000;
      const durMs = Number(ev.dDurationMs);
      const rawEndMs = isFinite(durMs) && durMs > 0 ? startMs + Math.min(durMs, 20000) : startMs + 3000;
      const nextMs = nextContentStartMs(i, startMs, rawEndMs);
      let end = Math.min(rawEndMs, nextMs) / 1000;
      if (end <= start + 0.1) end = Math.min(rawEndMs / 1000, start + 1.5);

      /* Deduplicate rolling prefix repetition ONLY on temporally overlapping ASR blocks
         (preserves genuine sequential spoken repetition like 歩くぞ歩く歩くぞ or A->B echo). */
      if (isAsrKind && prevJoinedText && start < prevEndSec - 0.1) {
        const deduped = stripRollingPrefix(prevJoinedText, text);
        if (!deduped) continue;
        text = deduped;
      }
      prevJoinedText = text;
      prevEndSec = rawEndMs / 1000;

      const dur = end - start;
      const charLen = Array.from(text).length;
      const shouldSplit =
        !isAsrKind && o.splitLong !== false &&
        (charLen > maxLen ||
          (isJa && dur >= 3.0 && (text.match(/[。！？!?…]/g) || []).length >= 2));
      if (shouldSplit) {
        LF.splitCueText(text, start, end, lang, { maxLen: maxLen, coarseAsr: isAsrKind }).forEach((c) => raw.push(c));
      } else {
        raw.push({ start: start, end: end, text: text });
      }
    }
    return LF.normalizeCues(raw, o);
  };

  /* Parse YouTube XML timedtext fallback (<text start dur> or srv3 <p t d>). */
  LF.parseYouTubeXml = function (xmlStr, opts) {
    const s = String(xmlStr || '');
    if (!s || !s.includes('<')) return [];
    const o = opts || {};
    const lang = o.lang || (LF.data.settings && LF.data.settings.targetLang) || 'ja';
    const raw = [];
    let m;
    const reText = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
    while ((m = reText.exec(s)) !== null) {
      const attrs = m[1];
      const startM = attrs.match(/\bstart="([^"]+)"/);
      const durM = attrs.match(/\bdur="([^"]+)"/);
      const start = startM ? parseFloat(startM[1]) : NaN;
      const dur = durM ? parseFloat(durM[1]) : 2.5;
      const text = stripTags(m[2]).replace(/\s+/g, ' ').trim();
      if (isFinite(start) && text) raw.push({ start: start, end: start + (isFinite(dur) && dur > 0 ? dur : 2.5), text: text });
    }
    if (!raw.length) {
      const timedEvents = [];
      const reP = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
      while ((m = reP.exec(s)) !== null) {
        const attrs = m[1];
        const tM = attrs.match(/\bt="(\d+)"/);
        const dM = attrs.match(/\bd="(\d+)"/);
        const start = tM ? Number(tM[1]) / 1000 : NaN;
        const dur = dM ? Number(dM[1]) / 1000 : 2.5;
        const text = stripTags(m[2]).replace(/\s+/g, ' ').trim();
        if (isFinite(start) && text) {
          raw.push({ start, end: start + (dur > 0 ? dur : 2.5), text });
          const segs = Array.from(m[2].matchAll(/<s\b([^>]*)>([\s\S]*?)<\/s>/gi), (seg) => {
            const offset = seg[1].match(/\bt="(\d+)"/);
            return { utf8: stripTags(seg[2]), tOffsetMs: offset ? Number(offset[1]) : undefined };
          });
          timedEvents.push({ tStartMs: Number(tM[1]), dDurationMs: dur * 1000, segs: segs.length ? segs : [{ utf8: text }] });
        }
      }
      if (o.kind === 'asr' && timedEvents.some((event) => event.segs.length > 1 && event.segs.some((seg) => seg.tOffsetMs > 0))) {
        return LF.parseYouTubeJson3({ events: timedEvents }, o);
      }
    }
    const cfgMax = LF.data.settings && LF.data.settings.video && Number(LF.data.settings.video.maxCueChars);
    const maxLen = Math.max(12, Math.min(80, Number(o.maxLen) || (LF.isCJK(lang) ? (cfgMax || 26) : 84)));
    const isAsrKind = o.kind === 'asr';
    const isJa = lang === 'ja';
    raw.sort((a, b) => a.start - b.start);
    for (let i = 0; i < raw.length - 1; i++) {
      if (raw[i + 1].start > raw[i].start && raw[i].end > raw[i + 1].start) {
        raw[i].end = raw[i + 1].start;
      }
    }
    const split = [];
    raw.forEach((c) => {
      const dur = c.end - c.start;
      const len = Array.from(c.text).length;
      const shouldSplit =
        !isAsrKind && o.splitLong !== false &&
        (len > maxLen ||
          (isJa && dur >= 3.0 && (c.text.match(/[。！？!?…]/g) || []).length >= 2));
      if (shouldSplit) {
        LF.splitCueText(c.text, c.start, c.end, lang, { maxLen: maxLen, coarseAsr: isAsrKind }).forEach((x) => split.push(x));
      } else {
        split.push(c);
      }
    });
    return LF.normalizeCues(split, o);
  };

  /* Align secondary language cues (e.g. Chinese / English) onto primary Japanese cues by timestamp overlap. */
  LF.mergeBilingualTracks = function (primaryCues, secondaryCues) {
    if (!Array.isArray(primaryCues) || !primaryCues.length) return [];
    if (!Array.isArray(secondaryCues) || !secondaryCues.length) return primaryCues;
    const sec = secondaryCues.slice().sort((a, b) => a.start - b.start);
    let j = 0;
    return primaryCues.map((p) => {
      while (j < sec.length && sec[j].end <= p.start - 0.15) j++;
      const matched = [];
      let bestSingle = null;
      let bestOverlap = 0;
      for (let k = j; k < sec.length && sec[k].start < p.end + 0.15; k++) {
        const s = sec[k];
        const ov = Math.min(p.end, s.end) - Math.max(p.start, s.start);
        const sDur = Math.max(0.1, s.end - s.start);
        const pDur = Math.max(0.1, p.end - p.start);
        if (ov > bestOverlap) {
          bestOverlap = ov;
          bestSingle = s;
        }
        if (ov > 0.18 && (ov / sDur >= 0.35 || ov / pDur >= 0.35)) {
          if (!matched.includes(s.text)) matched.push(s.text);
        }
      }
      const trans = matched.length ? matched.join(' ') : (bestSingle && bestOverlap > 0.08 ? bestSingle.text : '');
      return Object.assign({}, p, { translation: trans || p.translation || '' });
    });
  };

  LF.prepareCues = function (cues, lang) {
    return cues.map((c) => {
      const bi = LF.splitBilingual(c.text, lang);
      const cue = {
        start: c.start,
        end: c.end,
        text: bi.text,
        translation: c.translation || bi.translation || '',
        tokens: LF.line(bi.text, lang)
      };
      if (c.wordTimes && bi.text === c.text) cue.wordTimes = c.wordTimes;
      return cue;
    });
  };
  LF.findCue = function (cues, t) {
    if (!Array.isArray(cues) || !cues.length || !isFinite(t)) return -1;
    let lo = 0,
      hi = cues.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const c = cues[mid];
      if (t < c.start) hi = mid - 1;
      else if (t >= c.end) lo = mid + 1;
      else return mid;
    }
    /* Defensive scan around insertion index in case caller passed unnormalized overlapping cues */
    const startIdx = Math.max(0, Math.min(cues.length - 1, hi));
    for (let i = startIdx; i >= Math.max(0, startIdx - 4); i--) {
      if (t >= cues[i].start && t < cues[i].end) return i;
    }
    return -1;
  };
  LF.formatTime = function (sec) {
    if (!isFinite(sec)) sec = 0;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  };

  /* --------------------------------------------------- card media (IndexedDB) */
  const MEDIA_DB_NAME = 'tsumugu-card-media';
  const MEDIA_STORE = 'media';
  const SAFE_IMG_DATA_RE = /^data:image\/(png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=\s]+$/i;
  const SAFE_AUDIO_DATA_RE = /^data:(audio\/[a-z0-9.+-]+|video\/webm)(;\s*codecs=[^;,]+)?;base64,[A-Za-z0-9+/=\s]+$/i;
  LF.isSafeCardImageData = function (s) {
    return typeof s === 'string' && s.length > 22 && s.length <= 25 * 1024 * 1024 && SAFE_IMG_DATA_RE.test(s);
  };
  LF.isSafeCardAudioData = function (s) {
    return typeof s === 'string' && s.length > 22 && s.length <= 25 * 1024 * 1024 && SAFE_AUDIO_DATA_RE.test(s);
  };
  function sanitizeCardMedia(id, media) {
    if (!id || !media || typeof media !== 'object') return null;
    const imageData = LF.isSafeCardImageData(media.imageData) ? media.imageData : '';
    const audioData = LF.isSafeCardAudioData(media.audioData) ? media.audioData : '';
    const wordAudioData = LF.isSafeCardAudioData(media.wordAudioData) ? media.wordAudioData : '';
    if (!imageData && !audioData && !wordAudioData) return null;
    const rawExt = String(media.audioExt || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    const rawWordExt = String(media.wordAudioExt || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    return {
      id: String(id),
      imageData: imageData,
      audioData: audioData,
      audioExt: audioData ? rawExt : '',
      wordAudioData: wordAudioData,
      wordAudioExt: wordAudioData ? rawWordExt : '',
      updatedAt: Number.isFinite(media.updatedAt) ? media.updatedAt : Date.now()
    };
  }
  let mediaDbPromise = null;
  function isWebPageOrigin() {
    return typeof location !== 'undefined' && /^https?:$/i.test(location.protocol || '');
  }
  function openMediaDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (mediaDbPromise) return mediaDbPromise;
    mediaDbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(MEDIA_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(MEDIA_STORE)) db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
    return mediaDbPromise;
  }
  LF.cardMedia = {
    put: async function (id, media) {
      const rec = sanitizeCardMedia(id, media);
      if (!rec) return false;
      if (isWebPageOrigin() && hasChrome && chrome.runtime && chrome.runtime.id) {
        const res = await LF.bg('lf-card-media-put', { id: rec.id, media: rec });
        return !!(res && res.ok);
      }
      const db = await openMediaDb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readwrite');
          tx.objectStore(MEDIA_STORE).put(rec);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (e) { resolve(false); }
      });
    },
    get: async function (id) {
      if (!id) return null;
      if (isWebPageOrigin() && hasChrome && chrome.runtime && chrome.runtime.id) {
        const res = await LF.bg('lf-card-media-get', { id: String(id) });
        return res && res.media ? res.media : null;
      }
      const db = await openMediaDb();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readonly');
          const req = tx.objectStore(MEDIA_STORE).get(String(id));
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
    },
    del: async function (id) {
      if (!id) return false;
      if (isWebPageOrigin() && hasChrome && chrome.runtime && chrome.runtime.id) {
        const res = await LF.bg('lf-card-media-del', { id: String(id) });
        return !!(res && res.ok);
      }
      const db = await openMediaDb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readwrite');
          tx.objectStore(MEDIA_STORE).delete(String(id));
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (e) { resolve(false); }
      });
    },
    getAll: async function () {
      if (isWebPageOrigin() && hasChrome && chrome.runtime && chrome.runtime.id) {
        const res = await LF.bg('lf-card-media-all', {});
        return res && Array.isArray(res.items) ? res.items : [];
      }
      const db = await openMediaDb();
      if (!db) return [];
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readonly');
          const req = tx.objectStore(MEDIA_STORE).getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        } catch (e) { resolve([]); }
      });
    },
    putMany: async function (records) {
      if (!Array.isArray(records) || !records.length) return 0;
      const clean = [];
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
        const rec = r ? sanitizeCardMedia(r.id, r) : null;
        if (rec) clean.push(rec);
      }
      if (!clean.length) return 0;
      const db = await openMediaDb();
      if (!db) return 0;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readwrite');
          const store = tx.objectStore(MEDIA_STORE);
          for (let i = 0; i < clean.length; i++) store.put(clean[i]);
          tx.oncomplete = () => resolve(clean.length);
          tx.onerror = () => resolve(0);
        } catch (e) { resolve(0); }
      });
    },
    clear: async function () {
      if (isWebPageOrigin() && hasChrome && chrome.runtime && chrome.runtime.id) {
        const res = await LF.bg('lf-card-media-clear', {});
        return !!(res && res.ok);
      }
      const db = await openMediaDb();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readwrite');
          tx.objectStore(MEDIA_STORE).clear();
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (e) { resolve(false); }
      });
    },
    prune: async function (validIds) {
      const keep = new Set((validIds || []).filter(Boolean).map(String));
      if (isWebPageOrigin() && hasChrome && chrome.runtime && chrome.runtime.id) {
        const res = await LF.bg('lf-card-media-prune', { validIds: Array.from(keep) });
        return res && typeof res.removed === 'number' ? res.removed : 0;
      }
      const db = await openMediaDb();
      if (!db) return 0;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_STORE, 'readwrite');
          const store = tx.objectStore(MEDIA_STORE);
          const req = store.getAllKeys();
          let removed = 0;
          req.onsuccess = () => {
            const keys = Array.isArray(req.result) ? req.result : [];
            for (let i = 0; i < keys.length; i++) {
              if (!keep.has(String(keys[i]))) {
                store.delete(keys[i]);
                removed++;
              }
            }
          };
          tx.oncomplete = () => resolve(removed);
          tx.onerror = () => resolve(0);
        } catch (e) { resolve(0); }
      });
    }
  };

  /* ------------------------------------------------------------- SRS (FSRS-5) */
  const MIN = 60000;
  const DAY = 86400000;
  LF.gradeCard = function (card, grade, now) {
    const t = now || Date.now();
    const reviewOpts = (LF.data.settings && LF.data.settings.review) || {};
    if (LF.fsrs && LF.fsrs.grade) {
      const res = LF.fsrs.grade(card, grade, t, reviewOpts);
      card._requeue = res.requeue;
      return card;
    }
    /* Minimal fallback only if fsrs.js wasn't loaded */
    card.reps = (card.reps || 0) + 1;
    card.lastGrade = grade;
    card.due = t + (grade === 'again' ? 10 * MIN : DAY);
    card.intervalDays = grade === 'again' ? 0 : 1;
    return card;
  };
  LF.previewGrades = function (card, now) {
    const t = now || Date.now();
    const reviewOpts = (LF.data.settings && LF.data.settings.review) || {};
    if (LF.fsrs && LF.fsrs.previewAll) {
      return LF.fsrs.previewAll(card, t, reviewOpts);
    }
    return {
      again: { label: LF.t('10 分钟'), requeue: true },
      hard: { label: LF.t('10 分钟'), requeue: true },
      good: { label: LF.t('1 天'), requeue: false },
      easy: { label: LF.t('4 天'), requeue: false }
    };
  };
  LF.isNewCard = function (card) {
    if (!card) return false;
    if (card.fsrs && typeof card.fsrs.state === 'number') return card.fsrs.state === 0;
    return !(card.reps > 0 || card.intervalDays > 0);
  };
  LF.dueCards = function (now) {
    const t = now || Date.now();
    return LF.data.cards
      .filter((c) => !c.suspended && (!c.due || c.due <= t))
      .sort((a, b) => (a.due || 0) - (b.due || 0));
  };
  /* Daily-limit-aware review queue (respects review.dailyNewLimit & dailyReviewLimit). */
  LF.dueQueue = function (opts) {
    const o = opts || {};
    const t = o.now || Date.now();
    const cfg = (LF.data.settings && LF.data.settings.review) || {};
    const newLimit = Math.max(0, Number(o.dailyNewLimit != null ? o.dailyNewLimit : cfg.dailyNewLimit != null ? cfg.dailyNewLimit : 20));
    const revLimit = Math.max(0, Number(o.dailyReviewLimit != null ? o.dailyReviewLimit : cfg.dailyReviewLimit != null ? cfg.dailyReviewLimit : 100));
    const today = (LF.data.stats && LF.data.stats.days && LF.data.stats.days[LF.todayKey()]) || {};
    const doneNew = today.newCards || 0;
    const doneRev = today.reviewCards || 0;
    const remNew = Math.max(0, newLimit - doneNew);
    const remRev = Math.max(0, revLimit - doneRev);

    const allDue = LF.dueCards(t);
    const learning = [];
    const reviews = [];
    const fresh = [];
    allDue.forEach((c) => {
      if (LF.fsrs && LF.fsrs.migrateCard) LF.fsrs.migrateCard(c);
      const st = c.fsrs ? c.fsrs.state : (LF.isNewCard(c) ? 0 : 2);
      if (st === 1 || st === 3) learning.push(c);
      else if (st === 0) fresh.push(c);
      else reviews.push(c);
    });
    const pickedRev = reviews.slice(0, remRev);
    const pickedNew = fresh.slice(0, remNew);
    return {
      queue: learning.concat(pickedRev, pickedNew),
      counts: {
        learning: learning.length,
        review: pickedRev.length,
        new: pickedNew.length,
        totalDue: allDue.length,
        cappedNew: Math.max(0, fresh.length - pickedNew.length),
        cappedReview: Math.max(0, reviews.length - pickedRev.length)
      }
    };
  };
  LF.dueCount = function () {
    return LF.dueQueue().queue.length;
  };
  LF.recordReview = async function (card, grade, prevState, durationMs) {
    const log = LF.data.reviewLog || (LF.data.reviewLog = []);
    log.push({
      id: card.id,
      key: card.key,
      word: card.word,
      grade: grade,
      prevState: prevState ? prevState.state : 0,
      newState: card.fsrs ? card.fsrs.state : 0,
      stability: card.fsrs ? card.fsrs.stability : 0,
      difficulty: card.fsrs ? card.fsrs.difficulty : 0,
      interval: card.intervalDays || 0,
      ms: Math.min(120000, Math.max(0, Math.round(durationMs || 0))),
      ts: Date.now()
    });
    if (log.length > 5000) log.splice(0, log.length - 5000);
    await LF.save('reviewLog');
  };
  LF.retentionStats = function (daysBack) {
    const cutoff = Date.now() - (daysBack || 30) * DAY;
    const logs = (LF.data.reviewLog || []).filter((r) => r && r.ts >= cutoff);
    const reviewLogs = logs.filter((r) => r.prevState === 2);
    const passed = reviewLogs.filter((r) => r.grade !== 'again').length;
    const allPassed = logs.filter((r) => r.grade !== 'again').length;
    return {
      totalReviews: logs.length,
      reviewPhaseCount: reviewLogs.length,
      retentionPct: reviewLogs.length ? Math.round((passed / reviewLogs.length) * 100) : (logs.length ? Math.round((allPassed / logs.length) * 100) : null),
      againCount: logs.filter((r) => r.grade === 'again').length
    };
  };
  LF.newCard = function (opts) {
    const now = Date.now();
    const media = (opts && opts.anki) || {};
    const hasImage = !!(opts.hasImage || opts.imageData || media.imageData);
    const hasAudio = !!(opts.hasAudio || opts.audioData || media.audioData);
    return {
      id: 'c' + now.toString(36) + Math.random().toString(36).slice(2, 7),
      key: opts.key,
      word: opts.word,
      base: opts.base || opts.word || '',
      reading: opts.reading || '',
      meaning: opts.meaning || '',
      pos: opts.pos || '',
      freq: typeof opts.freq === 'number' ? opts.freq : null,
      pitchPosition: opts.pitchPosition != null ? opts.pitchPosition : null,
      pitchPattern: opts.pitchPattern || '',
      pitchReading: opts.pitchReading || '',
      sentence: opts.sentence || '',
      translation: opts.translation || '',
      note: opts.note || '',
      lang: opts.lang || 'ja',
      source: opts.source || '',
      hasImage: hasImage,
      hasAudio: hasAudio,
      audioExt: opts.audioExt || media.audioExt || '',
      created: now,
      due: now,
      intervalDays: 0,
      ease: 2.5,
      reps: 0,
      lapses: 0,
      fsrs: LF.fsrs ? LF.fsrs.createEmptyState(now) : null
    };
  };
  /* Saving cards makes storage hand back a fresh list, so a card held across an await may no longer
     be the one in LF.data.cards. Write to both; an undefined value removes the field. */
  LF.patchCard = async function (card, patch) {
    const live = LF.data.cards.find((c) => c.id === card.id);
    for (const target of new Set([card, live])) {
      if (!target) continue;
      Object.keys(patch).forEach((k) => {
        if (patch[k] === undefined) delete target[k];
        else target[k] = patch[k];
      });
    }
    await LF.save('cards');
  };

  LF.createCard = async function (opts) {
    const mediaSrc = {
      imageData: opts.imageData || (opts.anki && opts.anki.imageData) || '',
      audioData: opts.audioData || (opts.anki && opts.anki.audioData) || '',
      audioExt: opts.audioExt || (opts.anki && opts.anki.audioExt) || '',
      wordAudioData: opts.wordAudioData || (opts.anki && opts.anki.wordAudioData) || '',
      wordAudioExt: opts.wordAudioExt || (opts.anki && opts.anki.wordAudioExt) || ''
    };
    const existing = LF.data.cards.find((c) => c.key === opts.key);
    if (existing) {
      let changed = false;
      const force = !!opts.forceUpdate;
      if (opts.word && force) { existing.word = opts.word; changed = true; }
      if (opts.reading !== undefined && (force || !existing.reading)) { existing.reading = opts.reading; changed = true; }
      if (opts.meaning !== undefined && (force || !existing.meaning)) { existing.meaning = opts.meaning; changed = true; }
      if (opts.meaningSections !== undefined && (force || !existing.meaningSections)) { existing.meaningSections = opts.meaningSections; changed = true; }
      if (opts.sentence !== undefined && (force || (opts.sentence && !existing.sentence))) { existing.sentence = opts.sentence; changed = true; }
      if (opts.translation !== undefined && (force || (opts.translation && !existing.translation))) { existing.translation = opts.translation; changed = true; }
      if (opts.base !== undefined && (force || (opts.base && !existing.base))) { existing.base = opts.base; changed = true; }
      if (opts.pos !== undefined && (force || (opts.pos && !existing.pos))) { existing.pos = opts.pos; changed = true; }
      if (opts.source !== undefined && (force || (opts.source && !existing.source))) { existing.source = opts.source; changed = true; }
      if (opts.sourceTime !== undefined && (force || (opts.sourceTime && !existing.sourceTime))) { existing.sourceTime = opts.sourceTime; changed = true; }
      if (typeof opts.freq === 'number' && (force || existing.freq == null)) { existing.freq = opts.freq; changed = true; }
      if (opts.pitchPosition != null && (force || existing.pitchPosition == null)) {
        existing.pitchPosition = opts.pitchPosition;
        existing.pitchPattern = opts.pitchPattern || existing.pitchPattern || '';
        existing.pitchReading = opts.pitchReading || existing.pitchReading || '';
        changed = true;
      }
      if (opts.note !== undefined && (force || (opts.note && !existing.note))) { existing.note = opts.note; changed = true; }
      if (force && (opts.removeImage || opts.removeAudio || opts.removeWordAudio)) {
        const curMedia = (await LF.cardMedia.get(existing.id)) || {};
        const nextMedia = {
          imageData: opts.removeImage ? '' : (mediaSrc.imageData || curMedia.imageData || ''),
          audioData: opts.removeAudio ? '' : (mediaSrc.audioData || curMedia.audioData || ''),
          audioExt: opts.removeAudio ? '' : (mediaSrc.audioExt || curMedia.audioExt || ''),
          wordAudioData: opts.removeWordAudio ? '' : (mediaSrc.wordAudioData || curMedia.wordAudioData || ''),
          wordAudioExt: opts.removeWordAudio ? '' : (mediaSrc.wordAudioExt || curMedia.wordAudioExt || '')
        };
        if (nextMedia.imageData || nextMedia.audioData || nextMedia.wordAudioData) {
          await LF.cardMedia.put(existing.id, nextMedia);
        } else if (LF.cardMedia.del) {
          await LF.cardMedia.del(existing.id);
        }
        existing.hasImage = LF.isSafeCardImageData(nextMedia.imageData);
        existing.hasAudio = LF.isSafeCardAudioData(nextMedia.audioData);
        existing.hasWordAudio = LF.isSafeCardAudioData(nextMedia.wordAudioData);
        existing.audioExt = nextMedia.audioExt || '';
        existing.wordAudioExt = nextMedia.wordAudioExt || '';
        changed = true;
      } else if (
        (mediaSrc.imageData && (force || !existing.hasImage)) ||
        (mediaSrc.audioData && (force || !existing.hasAudio)) ||
        (mediaSrc.wordAudioData && (force || !existing.hasWordAudio))
      ) {
        const curMedia = (await LF.cardMedia.get(existing.id)) || {};
        const mergedMedia = {
          imageData: mediaSrc.imageData || curMedia.imageData || '',
          audioData: mediaSrc.audioData || curMedia.audioData || '',
          audioExt: mediaSrc.audioExt || curMedia.audioExt || '',
          wordAudioData: mediaSrc.wordAudioData || curMedia.wordAudioData || '',
          wordAudioExt: mediaSrc.wordAudioExt || curMedia.wordAudioExt || ''
        };
        if (await LF.cardMedia.put(existing.id, mergedMedia)) {
          existing.hasImage = !!mergedMedia.imageData;
          existing.hasAudio = !!mergedMedia.audioData;
          existing.hasWordAudio = !!mergedMedia.wordAudioData;
          existing.audioExt = mergedMedia.audioExt || existing.audioExt || '';
          existing.wordAudioExt = mergedMedia.wordAudioExt || existing.wordAudioExt || '';
          changed = true;
        }
      }
      if (changed) await LF.save('cards');
      return { card: existing, existing: true, updated: changed, ankiSynced: !!existing.ankiNoteId, ankiError: existing.ankiError || '' };
    }
    const card = LF.newCard(opts);
    if (opts.meaningSections) card.meaningSections = opts.meaningSections;
    if (opts.sourceTime) card.sourceTime = opts.sourceTime;
    let mediaStored = false;
    if (mediaSrc.imageData || mediaSrc.audioData || mediaSrc.wordAudioData) {
      mediaStored = await LF.cardMedia.put(card.id, mediaSrc);
      if (mediaStored) {
        card.hasImage = LF.isSafeCardImageData(mediaSrc.imageData);
        card.hasAudio = LF.isSafeCardAudioData(mediaSrc.audioData);
        card.hasWordAudio = LF.isSafeCardAudioData(mediaSrc.wordAudioData);
        card.audioExt = mediaSrc.audioExt || '';
        card.wordAudioExt = mediaSrc.wordAudioExt || '';
      } else {
        card.hasImage = false;
        card.hasAudio = false;
        card.hasWordAudio = false;
      }
    }
    LF.data.cards.unshift(card);
    try {
      await LF.save('cards');
    } catch (err) {
      LF.data.cards = LF.data.cards.filter((c) => c.id !== card.id);
      if (mediaStored && LF.cardMedia && LF.cardMedia.del) {
        await LF.cardMedia.del(card.id).catch(() => {});
      }
      throw err;
    }
    await LF.setStatus(opts.key, LF.STATUS.LEARNING, {
      tracked: true,
      source: 'card',
      word: opts.word,
      reading: opts.reading,
      meaning: opts.meaning,
      lang: opts.lang
    });
    LF.touch('cards');
    let ankiSynced = false;
    let ankiError = '';
    if (LF.anki && LF.anki.enabled() && LF.anki.config().autoSync && opts.skipAutoAnki !== true) {
      try {
        const media = Object.assign({}, opts.anki || {}, mediaSrc);
        await LF.anki.addCard(card, media);
        ankiSynced = true;
      } catch (e) {
        ankiError = e && e.message ? e.message : String(e);
        await LF.patchCard(card, { ankiError: ankiError });
      }
    }
    return { card: card, existing: false, ankiSynced: ankiSynced, ankiError: ankiError };
  };
  LF.deleteCard = async function (id) {
    LF.data.cards = LF.data.cards.filter((c) => c.id !== id);
    await LF.save('cards');
    if (LF.cardMedia && LF.cardMedia.del) {
      try { await LF.cardMedia.del(id); } catch (e) {}
    }
  };
  LF.clearCards = async function () {
    LF.data.cards = [];
    await LF.save('cards');
    if (LF.cardMedia && LF.cardMedia.clear) {
      try { await LF.cardMedia.clear(); } catch (e) {}
    }
  };

  /* ------------------------------------------------------------ stats/streak */
  LF.todayKey = function () {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  LF.touch = function (field, n) {
    const day = LF.todayKey();
    const st = LF.data.stats;
    st.days = st.days || {};
    const d = st.days[day] || (st.days[day] = {});
    d[field] = (d[field] || 0) + (n || 1);
    if (st.lastDay !== day) {
      const prev = new Date(Date.now() - 86400000);
      const prevKey = prev.getFullYear() + '-' + String(prev.getMonth() + 1).padStart(2, '0') + '-' + String(prev.getDate()).padStart(2, '0');
      st.streak = st.lastDay === prevKey ? (st.streak || 0) + 1 : 1;
      st.lastDay = day;
    }
    LF.save('stats');
  };
  LF.streak = function () {
    return (LF.data.stats && LF.data.stats.streak) || 0;
  };
  LF.last7 = function () {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const rec = (LF.data.stats.days && LF.data.stats.days[key]) || {};
      out.push({
        key: key,
        label: d.toLocaleDateString(LF.locale(), { weekday: 'short' }),
        reviews: rec.reviews || 0,
        cards: rec.cards || 0,
        lookups: rec.lookups || 0
      });
    }
    return out;
  };

  /* --------------------------------------------------------------- lessons */
  LF.saveLesson = async function (lesson) {
    if (!lesson || !lesson.lines || !lesson.lines.length) return;
    const entry = {
      id: lesson.id || 'l' + Date.now().toString(36),
      title: lesson.title || LF.t('未命名课程'),
      url: lesson.url || '',
      lang: lesson.lang || LF.data.settings.targetLang,
      count: lesson.lines.length,
      duration: lesson.lines[lesson.lines.length - 1].end || 0,
      savedAt: Date.now()
    };
    LF.data.lessons = [entry].concat(LF.data.lessons.filter((l) => l.url !== entry.url || !entry.url)).slice(0, 12);
    await LF.save('lessons');
  };

  /* ------------------------------------------------------------------ toast */
  LF.toast = function (message, kind) {
    if (!root.document) return;
    let el = root.document.getElementById('lf-page-toast');
    if (!el) {
      el = root.document.createElement('div');
      el.id = 'lf-page-toast';
      root.document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = 'lf-toast lf-toast--' + (kind || 'info') + ' is-on';
    clearTimeout(el._t);
    el._t = setTimeout(() => (el.className = 'lf-toast'), 2600);
  };

  /* Explicit browser speech synthesis (only used when user explicitly enables TTS fallback) */
  LF.speakTts = function (text, lang) {
    if (!root.speechSynthesis || !text) return false;
    try {
      root.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = LF.langMeta(lang).speech;
      u.rate = 0.92;
      const voices = root.speechSynthesis.getVoices();
      const match = voices.find((v) => v.lang === u.lang) || voices.find((v) => v.lang && v.lang.slice(0, 2) === lang);
      if (match) u.voice = match;
      root.speechSynthesis.speak(u);
      return true;
    } catch (e) {
      return false;
    }
  };
  LF.speak = function (text, lang) {
    if (LF.audio && LF.audio.play) {
      LF.audio.play({ term: text, reading: '', lang: lang || 'ja' });
      return true;
    }
    const allowTts = !!(LF.getSetting && LF.getSetting('audio.allowTtsFallback', false));
    return allowTts ? LF.speakTts(text, lang) : false;
  };

  LF.escapeHtml = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };
  LF.uid = function (prefix) {
    return (prefix || 'u') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  };
})(typeof window !== 'undefined' ? window : globalThis);
