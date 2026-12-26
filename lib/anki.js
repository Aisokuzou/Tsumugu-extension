/* Tsumugu AnkiConnect bridge. Local-only: the extension talks to the Anki
   desktop add-on at 127.0.0.1 (default port 8765). Nothing is uploaded. */
(function (root) {
  'use strict';
  const LF = root.LF;
  if (!LF) return;
  const A = (LF.anki = LF.anki || {});

  A.config = function () {
    return LF.data.settings.anki || {};
  };
  A.enabled = function () {
    return !!(A.config().enabled && A.config().url);
  };

  A.request = function (action, params, timeout) {
    const cfg = A.config();
    const url = String(cfg.url || 'http://127.0.0.1:8765').replace(/\/+$/, '');
    const isWebContent = typeof location !== 'undefined' && /^https?:$/i.test(location.protocol || '');
    if (isWebContent && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      return new Promise((resolve, reject) => {
        try {
          chrome.runtime.sendMessage(
            { type: 'lf-anki-request', url: url, action: action, params: params || {}, timeout: timeout || 7000 },
            (res) => {
              if (chrome.runtime && chrome.runtime.lastError) {
                return reject(new Error(chrome.runtime.lastError.message || LF.t('无法通过扩展后台连接 AnkiConnect')));
              }
              if (!res || !res.ok) return reject(new Error((res && res.error) || LF.t('无法连接 AnkiConnect')));
              resolve(res.result);
            }
          );
        } catch (e) {
          reject(new Error(e && e.message ? e.message : LF.t('无法连接 AnkiConnect')));
        }
      });
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout || 7000) : null;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action, version: 6, params: params || {} }),
      signal: ctrl ? ctrl.signal : undefined
    })
      .then((r) => r.json())
      .then((j) => {
        if (timer) clearTimeout(timer);
        if (j && j.error) throw new Error(j.error);
        return j ? j.result : null;
      })
      .catch((e) => {
        if (timer) clearTimeout(timer);
        if (e && e.name === 'AbortError') throw new Error(LF.t('连接 Anki 超时，请确认 Anki 已打开'));
        throw new Error(e && e.message ? e.message : LF.t('无法连接 AnkiConnect'));
      });
  };

  A.test = function () {
    return A.request('version').then((v) => ({ ok: true, version: v }));
  };
  A.decks = function () {
    return A.request('deckNames');
  };
  A.models = function () {
    return A.request('modelNames');
  };
  A.fields = function (model) {
    return A.request('modelFieldNames', { modelName: model });
  };

  /* ---- Native Tsumugu Japanese Anki Note Type ----
     Original Japanese immersion template & self-contained CSS (zero external fonts/JS/CSS,
     supports Anki desktop, AnkiMobile/AnkiDroid, and .nightMode/.night_mode dark theme). */
  A.TSUMUGU_MODEL_NAME = 'Tsumugu Japanese';
  A.TSUMUGU_FIELDS = [
    'Expression',
    'Reading',
    'PitchAccent',
    'PartOfSpeech',
    'Frequency',
    'Definition',
    'WordAudio',
    'Sentence',
    'SentenceTranslation',
    'SentenceAudio',
    'Image',
    'VideoClip',
    'PersonalNote',
    'Source',
    'SourceTimestamp'
  ];
  A.TSUMUGU_FIELD_MAP = {
    Expression: '{word}',
    Reading: '{reading}',
    PitchAccent: '{pitch}',
    PartOfSpeech: '{pos}',
    Frequency: '{freq}',
    Definition: '{meaning}',
    WordAudio: '{wordAudio}',
    Sentence: '{sentence}',
    SentenceTranslation: '{translation}',
    SentenceAudio: '{audio}',
    Image: '{image}',
    VideoClip: '',
    PersonalNote: '{note}',
    Source: '{source}',
    SourceTimestamp: '{sourceTime}'
  };

  A.getTsumuguModelSpec = function (modelNameOverride) {
    const modelName = String(modelNameOverride || A.TSUMUGU_MODEL_NAME);
    const front = [
      '<div class="tsg-card tsg-front">',
      '  {{#Source}}<div class="tsg-eyebrow">{{Source}}{{#SourceTimestamp}} · {{SourceTimestamp}}{{/SourceTimestamp}}</div>{{/Source}}',
      '  <div class="tsg-word">{{Expression}}</div>',
      '  {{#Sentence}}<div class="tsg-sentence tsg-sentence--front">{{Sentence}}</div>{{/Sentence}}',
      '</div>'
    ].join('\n');

    const back = [
      '<div class="tsg-card tsg-back">',
      '  <section class="tsg-head">',
      '    <div class="tsg-head-row">',
      '      <span class="tsg-word">{{Expression}}</span>',
      '      {{#WordAudio}}<span class="tsg-audio tsg-audio--word">{{WordAudio}}</span>{{/WordAudio}}',
      '    </div>',
      '    {{#Reading}}<div class="tsg-reading">{{Reading}}</div>{{/Reading}}',
      '    <div class="tsg-badges">',
      '      {{#PitchAccent}}<span class="tsg-badge tsg-badge--pitch">{{PitchAccent}}</span>{{/PitchAccent}}',
      '      {{#PartOfSpeech}}<span class="tsg-badge">{{PartOfSpeech}}</span>{{/PartOfSpeech}}',
      '      {{#Frequency}}<span class="tsg-badge tsg-badge--freq">#{{Frequency}}</span>{{/Frequency}}',
      '    </div>',
      '  </section>',
      '',
      '  {{#Definition}}',
      '  <section class="tsg-section tsg-defs">',
      '    <div class="tsg-section-label">' + LF.t('词典释义') + '</div>',
      '    <div class="tsg-def-body">{{Definition}}</div>',
      '  </section>',
      '  {{/Definition}}',
      '',
      '  <section class="tsg-section tsg-context">',
      '    {{#Image}}<div class="tsg-image">{{Image}}</div>{{/Image}}',
      '    {{#VideoClip}}<div class="tsg-video">{{VideoClip}}</div>{{/VideoClip}}',
      '    {{#Sentence}}<div class="tsg-sentence">{{Sentence}}</div>{{/Sentence}}',
      '    {{#SentenceTranslation}}<div class="tsg-trans">{{SentenceTranslation}}</div>{{/SentenceTranslation}}',
      '    {{#SentenceAudio}}<div class="tsg-audio tsg-audio--sent"><span class="tsg-audio-lbl">' + LF.t('例句原声') + '</span>{{SentenceAudio}}</div>{{/SentenceAudio}}',
      '  </section>',
      '',
      '  {{#PersonalNote}}',
      '  <section class="tsg-note">',
      '    <div class="tsg-section-label">' + LF.t('个人笔记') + '</div>',
      '    <div class="tsg-note-body">{{PersonalNote}}</div>',
      '  </section>',
      '  {{/PersonalNote}}',
      '',
      '  {{#Source}}',
      '  <footer class="tsg-foot">{{Source}}{{#SourceTimestamp}} · {{SourceTimestamp}}{{/SourceTimestamp}}</footer>',
      '  {{/Source}}',
      '</div>'
    ].join('\n');

    const css = [
      '.card {',
      '  font-family: "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  font-size: 16px;',
      '  line-height: 1.65;',
      '  color: #1f2233;',
      '  background-color: #f6f4ef;',
      '  margin: 0;',
      '  padding: 20px 14px;',
      '  text-align: left;',
      '}',
      '.tsg-card {',
      '  max-width: 660px;',
      '  margin: 0 auto;',
      '  background: #ffffff;',
      '  border: 1px solid rgba(31, 34, 51, 0.11);',
      '  border-radius: 16px;',
      '  padding: 24px 26px;',
      '  box-shadow: 0 8px 28px rgba(24, 28, 48, 0.06);',
      '}',
      '.tsg-front { text-align: center; padding: 36px 26px; }',
      '.tsg-eyebrow { font-size: 12px; color: #6e738a; margin-bottom: 14px; letter-spacing: 0.04em; }',
      '.tsg-head { text-align: center; padding-bottom: 16px; border-bottom: 1px solid rgba(31, 34, 51, 0.09); }',
      '.tsg-head-row { display: inline-flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; }',
      '.tsg-word { font-size: 36px; font-weight: 700; letter-spacing: 0.01em; color: #161a2e; line-height: 1.25; }',
      '.tsg-reading { margin-top: 6px; font-size: 17px; color: #3f4f85; font-weight: 500; }',
      '.tsg-badges { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }',
      '.tsg-badges:empty { display: none; }',
      '.tsg-badge { font-size: 12px; padding: 2px 9px; border-radius: 999px; background: rgba(63, 79, 133, 0.09); color: #364575; border: 1px solid rgba(63, 79, 133, 0.16); }',
      '.tsg-badge--pitch { background: rgba(196, 86, 51, 0.1); color: #a84222; border-color: rgba(196, 86, 51, 0.22); }',
      '.tsg-badge--freq { background: rgba(34, 128, 118, 0.1); color: #1a6b62; border-color: rgba(34, 128, 118, 0.22); }',
      '.tsg-section { margin-top: 18px; }',
      '.tsg-context:empty { display: none; }',
      '.tsg-section-label { font-size: 11px; font-weight: 600; color: #7a8099; letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 8px; }',
      '.tsg-def-body { font-size: 15.5px; line-height: 1.72; color: #222638; }',
      '.tsg-dict-sec { padding: 10px 12px; border-radius: 10px; background: #faf8f4; border: 1px solid rgba(31, 34, 51, 0.08); margin-bottom: 10px; }',
      '.tsg-dict-sec:last-child { margin-bottom: 0; }',
      '.tsg-dict-head { font-size: 12px; font-weight: 700; color: #3f4f85; margin-bottom: 5px; }',
      '.tsg-dict-body ol, .tsg-dict-body ul { margin: 4px 0 4px 18px; padding: 0; }',
      '.tsg-dict-body li { margin: 3px 0; }',
      '.tsg-context { padding: 14px 16px; border-radius: 12px; background: #f3f1ec; border: 1px solid rgba(31, 34, 51, 0.08); }',
      '.tsg-image { text-align: center; margin-bottom: 12px; }',
      '.tsg-image img { max-width: 100%; max-height: 240px; border-radius: 10px; object-fit: contain; display: inline-block; }',
      '.tsg-sentence { font-size: 18px; line-height: 1.8; color: #191d2f; font-weight: 500; }',
      '.tsg-sentence--front { margin-top: 18px; font-size: 20px; }',
      '.tsg-trans { margin-top: 6px; font-size: 14px; color: #5c6278; }',
      '.tsg-audio--sent { margin-top: 10px; display: flex; align-items: center; gap: 8px; }',
      '.tsg-audio-lbl { font-size: 12px; color: #6e738a; }',
      '.tsg-note { margin-top: 14px; padding: 11px 14px; border-radius: 10px; background: rgba(212, 118, 63, 0.09); border: 1px solid rgba(212, 118, 63, 0.24); }',
      '.tsg-note-body { font-size: 14px; white-space: pre-wrap; color: #2b2938; }',
      '.tsg-foot { margin-top: 16px; padding-top: 10px; border-top: 1px solid rgba(31, 34, 51, 0.08); font-size: 12px; color: #7a8099; text-align: right; }',
      '.nightMode .card, .night_mode .card, .card.nightMode, .card.night_mode { background-color: #111420; color: #ece8df; }',
      '.nightMode .tsg-card, .night_mode .tsg-card { background: #191e2f; border-color: rgba(236, 232, 223, 0.12); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35); }',
      '.nightMode .tsg-head, .night_mode .tsg-head { border-bottom-color: rgba(236, 232, 223, 0.1); }',
      '.nightMode .tsg-word, .night_mode .tsg-word, .nightMode .tsg-sentence, .night_mode .tsg-sentence { color: #f6f2e9; }',
      '.nightMode .tsg-reading, .night_mode .tsg-reading, .nightMode .tsg-dict-head, .night_mode .tsg-dict-head { color: #9db4f2; }',
      '.nightMode .tsg-def-body, .night_mode .tsg-def-body, .nightMode .tsg-note-body, .night_mode .tsg-note-body { color: #e4dfd4; }',
      '.nightMode .tsg-eyebrow, .night_mode .tsg-eyebrow, .nightMode .tsg-section-label, .night_mode .tsg-section-label, .nightMode .tsg-trans, .night_mode .tsg-trans, .nightMode .tsg-foot, .night_mode .tsg-foot, .nightMode .tsg-audio-lbl, .night_mode .tsg-audio-lbl { color: #9fa5bc; }',
      '.nightMode .tsg-dict-sec, .night_mode .tsg-dict-sec { background: rgba(255, 255, 255, 0.04); border-color: rgba(255, 255, 255, 0.09); }',
      '.nightMode .tsg-context, .night_mode .tsg-context { background: rgba(124, 146, 214, 0.1); border-color: rgba(124, 146, 214, 0.18); }',
      '.nightMode .tsg-badge, .night_mode .tsg-badge { background: rgba(157, 180, 242, 0.14); color: #c7d6ff; border-color: rgba(157, 180, 242, 0.25); }',
      '.nightMode .tsg-badge--pitch, .night_mode .tsg-badge--pitch { background: rgba(235, 134, 92, 0.16); color: #f4b393; border-color: rgba(235, 134, 92, 0.28); }',
      '.nightMode .tsg-badge--freq, .night_mode .tsg-badge--freq { background: rgba(79, 198, 182, 0.14); color: #8ee0d4; border-color: rgba(79, 198, 182, 0.26); }',
      '.nightMode .tsg-note, .night_mode .tsg-note { background: rgba(235, 134, 92, 0.12); border-color: rgba(235, 134, 92, 0.26); }',
      '.nightMode .tsg-foot, .night_mode .tsg-foot { border-top-color: rgba(255, 255, 255, 0.09); }',
      '@media (max-width: 560px) {',
      '  .card { padding: 10px 8px; }',
      '  .tsg-card { padding: 16px 15px; border-radius: 12px; }',
      '  .tsg-word { font-size: 30px; }',
      '  .tsg-sentence { font-size: 16.5px; }',
      '}'
    ].join('\n');

    return {
      modelName: modelName,
      inOrderFields: A.TSUMUGU_FIELDS.slice(),
      css: css,
      isCloze: false,
      cardTemplates: [{ Name: 'Tsumugu Card', Front: front, Back: back }]
    };
  };

  /* Install Tsumugu Japanese note type via AnkiConnect without overwriting user-edited models */
  A.installTsumuguModel = async function (opts) {
    if (!A.enabled()) throw new Error(LF.t('请先开启 AnkiConnect 并确认桌面版 Anki 已打开'));
    const o = opts || {};
    const targetName = String(o.modelName || A.TSUMUGU_MODEL_NAME);
    const existing = await A.models();
    if (Array.isArray(existing) && existing.includes(targetName)) {
      const currentFields = await A.fields(targetName).catch(() => A.TSUMUGU_FIELDS.slice());
      const mapped = {};
      currentFields.forEach((f) => {
        mapped[f] = Object.prototype.hasOwnProperty.call(A.TSUMUGU_FIELD_MAP, f)
          ? A.TSUMUGU_FIELD_MAP[f]
          : (A.autoMap([f])[f] || '');
      });
      return { created: false, existed: true, modelName: targetName, fields: mapped };
    }
    const spec = A.getTsumuguModelSpec(targetName);
    await A.request('createModel', spec, 10000);
    if (A._fieldCache) delete A._fieldCache[targetName];
    return { created: true, existed: false, modelName: targetName, fields: Object.assign({}, A.TSUMUGU_FIELD_MAP) };
  };

  A.escapeNote = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  };

  A.pitchText = function (pitch) {
    if (!pitch || !pitch.length) return '';
    const v = LF.pitchView ? LF.pitchView(pitch[0], pitch[0].reading) : null;
    if (!v) return '';
    return (v.position != null ? LF.t('音调 {0}', v.position) : LF.t('音调')) + (v.pattern ? ' · ' + v.pattern : '');
  };

  A.templateData = function (card, extras) {
    const e = extras || {};
    const meaningRich = e.meaningHtml || (card.meaningSections && A.renderSectionsHtml ? A.renderSectionsHtml(card.meaningSections) : '') || A.escapeNote(card.meaning || '').replace(/\n/g, '<br>');
    return {
      noteId: A.escapeNote('tsumugu_' + (card.id || Date.now().toString(36))),
      word: A.escapeNote(card.word || ''),
      base: A.escapeNote(card.base || card.word || ''),
      reading: A.escapeNote(card.reading || ''),
      meaning: meaningRich,
      meaningPlain: A.escapeNote(card.meaning || ''),
      pos: A.escapeNote(card.pos || ''),
      sentence: A.escapeNote(card.sentence || ''),
      translation: A.escapeNote(card.translation || ''),
      note: A.escapeNote(card.note || '').replace(/\n/g, '<br>'),
      source: A.escapeNote(card.source || ''),
      sourceTime: A.escapeNote(card.sourceTime || ''),
      pitch: A.escapeNote(e.pitch || (card.pitchPosition != null ? LF.t('音调 {0}{1}', card.pitchPosition, card.pitchPattern ? ' · ' + card.pitchPattern : '') : '')),
      pitchPattern: A.escapeNote(e.pitchPattern || card.pitchPattern || ''),
      pitchNum: card.pitchPosition != null ? String(card.pitchPosition) : '',
      freq: e.freq != null ? A.escapeNote(String(e.freq)) : (card.freq != null ? A.escapeNote(String(card.freq)) : '')
    };
  };

  /* Render saved structured card meaning sections into safe, self-contained HTML for Anki */
  A.renderSectionsHtml = function (sections) {
    if (!Array.isArray(sections) || !sections.length) return '';
    return sections
      .map((sec) => {
        if (!sec) return '';
        const title = sec.dictTitle ? '<div class="tsg-dict-head">' + A.escapeNote(sec.dictTitle) + '</div>' : '';
        const body = sec.html
          ? String(sec.html)
          : sec.glossary && LF.glossaryHtml
            ? LF.glossaryHtml(sec.glossary, null, { dark: false })
            : A.escapeNote(sec.text || '').replace(/\n/g, '<br>');
        /* Other note types may set a hanging indent, which would push the text out of the card. */
        return '<div class="tsg-dict-sec" style="text-indent:0">' + title + '<div class="tsg-dict-body">' + body + '</div></div>';
      })
      .join('');
  };

  A.applyTemplate = function (tpl, data) {
    if (tpl == null) return '';
    return String(tpl).replace(/\{(\w+)\}/g, (m, key) => (data[key] != null ? String(data[key]) : ''));
  };

  A.buildFields = function (card, extras, mappingOverride) {
    const cfg = A.config();
    const ex = extras || {};
    const data = Object.assign({}, A.templateData(card, ex), {
      audio: ex.audioTag || '',
      wordAudio: ex.wordAudioTag || '',
      image: ex.imageTag || ''
    });
    const out = {};
    const mapping = mappingOverride || cfg.fields || {};
    Object.keys(mapping).forEach((field) => {
      const raw = mapping[field] == null ? '' : String(mapping[field]);
      if (!raw) return;
      if (raw === '{audio}') {
        if (ex.audioTag) out[field] = ex.audioTag;
        return;
      }
      if (raw === '{wordAudio}') {
        if (ex.wordAudioTag) out[field] = ex.wordAudioTag;
        return;
      }
      if (raw === '{image}') {
        if (ex.imageTag) out[field] = ex.imageTag;
        return;
      }
      const value = A.applyTemplate(raw, data);
      if (value.trim()) out[field] = value;
    });
    return out;
  };

  /* Accurate, non-greedy automatic field mapper.
     Specific suffixes/roles (Pitch, Audio, Reading, Meaning, PoS, Freq, Note, ID)
     ALWAYS take precedence over generic prefixes like "Vocab*" or "Word*", preventing
     fields like VocabPitch / VocabAudio / VocabDef from being mis-mapped to {word}. */
  A.autoMap = function (fields, card) {
    const map = {};
    const list = Array.isArray(fields) ? fields : [];
    list.forEach((name, idx) => {
      const raw = String(name || '').trim();
      const n = raw.toLowerCase();
      // 0. Numbered example slots (SentKanji1, SentDefSC1 … SentAudio4): a card has one sentence, so only slot 1 is filled.
      const slot = n.match(/^(?:sentence|sent|example)([a-z_]*?)_?(\d)$/);
      if (slot) {
        const part = slot[1];
        if (slot[2] !== '1') map[name] = '';
        else if (/audio|sound|voice/.test(part)) map[name] = '{audio}';
        else if (/def|mean|trans/.test(part)) map[name] = '{translation}';
        else map[name] = /^(?:|kanji|text|expression)$/.test(part) ? '{sentence}' : '';
      // Card-type switches (Lapis IsSentenceCard, IsAudioCard …) change the card layout when filled.
      } else if (/^is[a-z]+card$/.test(n)) {
        map[name] = '';
      // 1. Metadata / ID fields — if it is the FIRST field (idx === 0, e.g. eggrolls NoteID),
      //    auto-map to {noteId} because Anki strictly requires fields[0] to be non-empty!
      } else if (/^(?:id|noteid|note_id|sortid|index|order|key|uid|tags?)$/.test(n) || /noteid$|_id$/.test(n)) {
        map[name] = idx === 0 && !/tags?/.test(n) ? '{noteId}' : '';
      // 2. Pitch accent fields (MUST precede vocab/word!)
      } else if (/pitch|accent|音調|音调/.test(n)) {
        if (/graph|svg|diagram|img|image|图/.test(n)) map[name] = '{pitchPattern}';
        else if (/num|number|pos|数字/.test(n)) map[name] = '{pitchNum}';
        else map[name] = '{pitch}';
      // 3. Audio fields (distinguish word human audio vs video sentence clip!)
      } else if (/audio|sound|voice|pronun|发音|音声|朗读/.test(n)) {
        if (/sentence|example|context|clip|line|文|例句/.test(n)) map[name] = '{audio}';
        else if (/vocab|word|term|expression|kanji|单词|単語/.test(n)) map[name] = '{wordAudio}';
        else map[name] = '{audio}';
      // 4. Image / Screenshot fields
      } else if (/image|img|pic|picture|screen|snapshot|画像|截图/.test(n)) {
        map[name] = '{image}';
      // 5. Personal note / memo
      } else if (/^(?:note|notes|personalnote|personal_note|memo|hint|comment|笔记|备注)$/.test(n) || /personalnote/.test(n)) {
        map[name] = '{note}';
      // 6. Frequency
      } else if (/freq|frequency|rank|词频|頻度/.test(n)) {
        map[name] = '{freq}';
      // 7. Part of speech
      } else if (/^(?:pos|vocabpos|vocab_pos|partofspeech|part_of_speech|词性|品詞)$/.test(n) || /partofspeech|vocabpos/.test(n)) {
        map[name] = '{pos}';
      // 8. Source & Timestamp
      } else if (/sourcetimestamp|timestamp|timecode/.test(n)) {
        map[name] = '{sourceTime}';
      } else if (/^(?:source|origin|来源|出典)$/.test(n)) {
        map[name] = '{source}';
      // 9. Sentence / Context / Example (distinguish translation vs sentence text)
      } else if (/sentence|context|example|例文|原句/.test(n)) {
        if (/meaning|trans|english|chinese|eng|zh|cn|中文|翻译|訳/.test(n)) map[name] = '{translation}';
        else if (/furigana|reading|kana|kanaonly|ruby/.test(n)) map[name] = '';
        else map[name] = '{sentence}';
      // 10. Translation
      } else if (/translation|trans|中文|翻译/.test(n)) {
        map[name] = '{translation}';
      // 11. Reading / Furigana / Kana
      } else if (/reading|furigana|kana|yomi|よみ|读音/.test(n)) {
        map[name] = '{reading}';
      // 12. Meaning / Definition / Glossary / Back
      } else if (/meaning|definition|glossary|gloss|意味|释义/.test(n) || /(?:^|vocab|word|term)_?def(?:inition)?_?(?:sc|tc|cn|zh|chs|cht|en|jp|ja)?$/.test(n)) {
        map[name] = '{meaning}';
      } else if (/^back$/.test(n)) {
        map[name] = '{reading}<br>{meaning}<br><br>{sentence}<br>{translation}';
      // 13. Front
      } else if (/^front$/.test(n)) {
        map[name] = '{word}<br><br>{sentence}';
      // 14. Headword (Expression / Word / VocabKanji / Kanji / Vocab)
      } else if (/^(?:expression|word|vocab|vocabulary|vocabkanji|vocab_kanji|kanji|target|headword|term|単語|語彙|見出し)$/.test(n) ||
                 /(?:expression|headword|vocabkanji|kanji|単語)/.test(n)) {
        map[name] = '{word}';
      } else {
        map[name] = '';
      }
    });
    /* Basic's Back field gets the full answer, even if the name did not match. */
    if (list.length && !Object.keys(map).some((k) => map[k])) {
      map[list[0]] = '{word}';
      if (list[1]) map[list[1]] = '{reading}<br>{meaning}<br><br>{sentence}<br>{translation}';
    }
    return map;
  };

  /* Older versions auto-mapped definition and example fields to {word}, which nobody would choose
     by hand. When that mark is present, refresh the values automatic mapping could have written and
     keep everything the user typed. Returns null when there is nothing to repair. */
  A.repairMapping = function (fields, mapping) {
    const current = mapping || {};
    const fresh = A.autoMap(fields, null);
    const wrong = (n) => current[n] === '{word}' && fresh[n] !== '{word}' &&
      (/pitch|accent|audio|sound|pos|def|meaning|reading|furigana|kana|freq/i.test(n) || /^sent.*\d$/i.test(n));
    if (!fields.some(wrong)) return null;
    const fixed = Object.assign({}, current);
    fields.forEach((n) => {
      if (['', '{word}', '{reading}', '{audio}'].includes(current[n] || '')) fixed[n] = fresh[n];
    });
    return fixed;
  };

  A.storeMedia = function (filename, dataUrl) {
    const s = String(dataUrl || '');
    const comma = s.indexOf(',');
    const base64 = comma >= 0 ? s.slice(comma + 1) : s;
    return A.request('storeMediaFile', { filename: filename, data: base64 });
  };

  A.mediaFile = function (kind) {
    const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return 'tsumugu_' + kind + '_' + stamp;
  };

  A.addCard = async function (card, extras) {
    if (!A.enabled()) throw new Error(LF.t('还没有开启 AnkiConnect'));
    const cfg = A.config();
    const opts = Object.assign({}, extras || {});
    /* Hydrate saved local media (image, sentence audio, AND word audio independently!) from IndexedDB */
    if ((!opts.imageData || !opts.audioData || !opts.wordAudioData) && LF.cardMedia && LF.cardMedia.get && (card.hasImage || card.hasAudio || card.hasWordAudio)) {
      try {
        const stored = await LF.cardMedia.get(card.id);
        if (stored) {
          if (!opts.imageData && stored.imageData) opts.imageData = stored.imageData;
          if (!opts.audioData && stored.audioData) {
            opts.audioData = stored.audioData;
            opts.audioExt = opts.audioExt || stored.audioExt || 'webm';
          }
          if (!opts.wordAudioData && stored.wordAudioData) {
            opts.wordAudioData = stored.wordAudioData;
            opts.wordAudioExt = opts.wordAudioExt || stored.wordAudioExt || 'mp3';
          }
        }
      } catch (e) {}
    }
    if (!opts.pitch || !opts.pitchPattern) {
      try {
        const ps = await LF.dictPitch(card.word, card.reading);
        if (ps && ps.length) {
          const v = LF.pitchView ? LF.pitchView(ps[0], ps[0].reading || card.reading) : null;
          if (!opts.pitch) opts.pitch = A.pitchText(ps);
          if (!opts.pitchPattern && v && v.pattern) opts.pitchPattern = v.pattern;
        } else if (LF.builtinPitch) {
          const bp = LF.builtinPitch(card.word);
          if (bp) {
            const pat = LF.patternFromPosition(bp.position, LF.morae(bp.reading).length);
            if (!opts.pitch) opts.pitch = LF.t('音调 {0}{1}', bp.position, pat ? ' · ' + pat : '');
            if (!opts.pitchPattern && pat) opts.pitchPattern = pat;
          }
        }
      } catch (e) {
        /* pitch is optional */
      }
    }
    if (opts.freq == null) {
      try {
        const f = await LF.dictFrequency(card.word, card.reading);
        if (f && typeof f.rank === 'number') opts.freq = Math.round(f.rank);
      } catch (e) {
        /* frequency is optional */
      }
      if (opts.freq == null && LF.lookup) {
        const entry = LF.lookup(card.word, card.lang || 'ja');
        if (entry && typeof entry.freq === 'number') opts.freq = entry.freq;
      }
    }
    const data = A.templateData(card, opts);
    let mapping = cfg.fields || {};
    let modelFields = null;
    try {
      modelFields = A._fieldCache && A._fieldCache[cfg.model]
        ? A._fieldCache[cfg.model]
        : await A.request('modelFieldNames', { modelName: cfg.model || 'Basic' });
      A._fieldCache = A._fieldCache || {};
      A._fieldCache[cfg.model || 'Basic'] = modelFields;
      if (modelFields && modelFields.length && !modelFields.some((n) => Object.prototype.hasOwnProperty.call(mapping, n))) {
        mapping = A.autoMap(modelFields, card);
      } else if (modelFields && modelFields.length) {
        const repaired = A.repairMapping(modelFields, mapping);
        if (repaired) {
          mapping = repaired;
          await LF.setSetting('anki.fields', repaired);
        }
      }
    } catch (e) {
      /* an unreachable model check should not stop the addNote attempt */
    }
    const wantsWordAudio = Object.values(mapping || {}).some((v) => String(v || '').indexOf('{wordAudio}') >= 0);
    if (wantsWordAudio && !opts.wordAudioData && LF.audio && LF.audio.captureForCard) {
      try {
        const wa = await LF.audio.captureForCard({ term: card.base || card.word, reading: card.reading || '' });
        if (wa && wa.dataUrl) {
          opts.wordAudioData = wa.dataUrl;
          opts.wordAudioExt = wa.ext || 'mp3';
        }
      } catch (e) {}
    }
    let audioTag = '';
    let wordAudioTag = '';
    let imageTag = '';
    if (opts.audioData) {
      const ext = opts.audioExt || 'webm';
      const name = A.mediaFile('clip') + '.' + ext;
      try {
        await A.storeMedia(name, opts.audioData);
        audioTag = '[sound:' + name + ']';
      } catch (e) {
        throw new Error(LF.t('写入 Anki 例句原声失败：{0}', e && e.message ? e.message : e));
      }
    }
    if (opts.wordAudioData) {
      const ext = opts.wordAudioExt || 'mp3';
      const name = A.mediaFile('word') + '.' + ext;
      try {
        await A.storeMedia(name, opts.wordAudioData);
        wordAudioTag = '[sound:' + name + ']';
      } catch (e) {
        throw new Error(LF.t('写入 Anki 单词发音失败：{0}', e && e.message ? e.message : e));
      }
    }
    if (opts.imageData) {
      const name = A.mediaFile('image') + '.png';
      try {
        await A.storeMedia(name, opts.imageData);
        imageTag = '<img src="' + name + '">';
      } catch (e) {
        throw new Error(LF.t('写入 Anki 截图媒体失败：{0}', e && e.message ? e.message : e));
      }
    }
    const builtFields = A.buildFields(card, Object.assign({}, opts, { audioTag: audioTag, wordAudioTag: wordAudioTag, imageTag: imageTag }), mapping);
    /* Anki strictly rejects any note whose first field (modelFields[0]) is empty.
       Auto-fill unique NoteID if fields[0] is an ID column (e.g. eggrolls-JLPT10k-v3.5 NoteID);
       otherwise fail early with an explicit, actionable error instead of opaque null! */
    if (Array.isArray(modelFields) && modelFields.length) {
      const firstField = modelFields[0];
      if (!builtFields[firstField] || !String(builtFields[firstField]).trim()) {
        if (/^(?:id|noteid|note_id|sortid|uid|key)$/i.test(firstField) || /noteid$|_id$/i.test(firstField)) {
          builtFields[firstField] = 'tsumugu_' + (card.id || Date.now().toString(36));
        } else {
          throw new Error(LF.t('Anki 首字段「{0}」为空（Anki 要求首字段必填），请在设置 → Anki 字段映射中配置该字段', firstField));
        }
      }
    }
    const note = {
      deckName: cfg.deck || 'Default',
      modelName: cfg.model || 'Basic',
      fields: builtFields,
      options: { allowDuplicate: !!cfg.allowDuplicate, duplicateScope: 'deck' },
      tags: String(cfg.tags || 'tsumugu').split(/[\s,]+/).filter(Boolean)
    };
    const translateAnkiErr = (rawMsg) => {
      const s = String(rawMsg || '');
      if (/duplicate/i.test(s)) return LF.t('该牌组中已存在重复笔记（{0}）', s);
      if (/empty/i.test(s)) return LF.t('笔记首字段为空，Anki 拒绝创建（{0}）', s);
      if (/deck was not found/i.test(s)) return LF.t('目标牌组「{0}」不存在，请在设置中重新选择牌组', note.deckName);
      if (/model was not found/i.test(s)) return LF.t('笔记类型「{0}」不存在，请在设置中重新选择', note.modelName);
      return s || LF.t('Anki 拒绝创建该笔记，请检查牌组与字段映射');
    };
    let noteId = null;
    try {
      /* Prefer singular addNote: supported by all AnkiConnect v6 versions and returns exact error text! */
      noteId = await A.request('addNote', { note: note });
    } catch (e) {
      const errMsg = translateAnkiErr(e && e.message ? e.message : e);
      /* Our own id in the first field means this very card is already there. */
      const first = Array.isArray(modelFields) && modelFields[0];
      const ownId = 'tsumugu_' + card.id;
      if (/duplicate/i.test(String(e && e.message)) && card.id && first && builtFields[first] === ownId) {
        const found = await A.request('findNotes', { query: '"' + first + ':' + ownId + '"' }).catch(() => []);
        if (Array.isArray(found) && found.length) noteId = found[0];
      }
      if (noteId == null) {
        await LF.patchCard(card, { ankiError: errMsg });
        throw new Error(errMsg);
      }
    }
    if (noteId == null || (typeof noteId === 'number' && !isFinite(noteId))) {
      /* Fallback detail probe if server returned null */
      let detail = '';
      try {
        const det = await A.request('canAddNotesWithErrorDetail', { notes: [note] });
        if (Array.isArray(det) && det[0] && det[0].error) detail = det[0].error;
      } catch (e) {}
      const errMsg = translateAnkiErr(detail);
      await LF.patchCard(card, { ankiError: errMsg });
      throw new Error(errMsg);
    }
    await LF.patchCard(card, { ankiNoteId: noteId, ankiError: '', ankiRemoved: undefined, ankiSyncedAt: Date.now() });
    return noteId;
  };

  /* The note may have been deleted in Anki since it was sent. Returns true when it is still there,
     false when it is gone (the card can then be sent again), null when Anki cannot be reached. */
  A.verifyCard = async function (cardId) {
    const find = () => LF.data.cards.find((c) => c.id === cardId);
    const noteId = find()?.ankiNoteId;
    if (!noteId) return false;
    if (!A.enabled()) return null;
    let info;
    try {
      info = await A.request('notesInfo', { notes: [Number(noteId)] });
    } catch (e) {
      return null;
    }
    if (!Array.isArray(info) || !info.length) return null;
    if (info[0] && info[0].noteId) return true;
    const card = find();
    if (card && card.ankiNoteId === noteId) {
      await LF.patchCard(card, { ankiNoteId: undefined, ankiRemoved: true });
    }
    return false;
  };

  A.syncAll = async function (onProgress) {
    if (!A.enabled()) throw new Error(LF.t('还没有开启 AnkiConnect'));
    const pending = LF.data.cards.filter((c) => !c.ankiNoteId && !c.ankiRemoved);
    let done = 0;
    let failed = 0;
    for (const card of pending) {
      try {
        await A.addCard(card, {});
        done++;
      } catch (e) {
        failed++;
      }
      if (onProgress) onProgress(done + failed, pending.length, card);
    }
    return { done: done, failed: failed, total: pending.length };
  };

  /* Strip furigana syntax from other tools & HTML tags before Japanese analysis */
  A.cleanAnkiFieldText = function (raw) {
    let s = String(raw || '');
    /* Remove <rt> / <rp> furigana inside <ruby> before stripping tags */
    s = s.replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, '');
    s = s.replace(/<rp\b[^>]*>[\s\S]*?<\/rp>/gi, '');
    s = s.replace(/<(?:br|div|p|li|tr|h[1-6])\b[^>]*>/gi, ' ');
    s = s.replace(/<\/(?:div|p|li|tr|h[1-6])>/gi, ' ');
    s = s.replace(/<[^>]*>/g, '');
    /* Remove [sound:...] tags */
    s = s.replace(/\[sound:[^\]]+\]/gi, ' ');
    /* Remove Anki bracket furigana like 漢字[かんじ] or 漢字[かんじ;h] */
    s = s.replace(/([\u3400-\u9fff々〆ヵヶ]+)\[[^\]]{1,40}\]/g, '$1');
    /* Remove parenthetical kana reading like 漢字(かんじ) or 食べる(たべる) */
    s = s.replace(/([\u3400-\u9fff々〆ヵヶ][\u3040-\u30ff\u3400-\u9fff々〆ヵヶ]*)[(（][\u3040-\u30ffー・\s]{1,24}[)）]/g, '$1');
    /* Remove leftover pitch tags like [0] or [a] */
    s = s.replace(/\[[a-z0-9,;\s]{1,12}\]/gi, '');
    return s.replace(/\s+/g, ' ').trim();
  };

  /* Anki card-state classification (AnkiConnect cardsInfo):
     queue === -1 => suspended
     queue === -2 || queue === -3 => buried (user/sched buried)
     type === 0 => new (never studied)
     type === 1 => learning
     type === 3 => relearning
     type === 2 => review (mature if interval >= matureDays, else young) */
  A.DEFAULT_IMPORT_RULES = {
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
  };

  A.resolveImportRules = function (opts) {
    const cfg = A.config();
    const o = opts || {};
    const base = Object.assign({}, A.DEFAULT_IMPORT_RULES, (cfg && cfg.importRules) || {});
    /* Support legacy maturity shorthand if explicitly passed */
    const mat = o.maturity;
    if (mat === 'all') {
      base.new = 'KNOWN';
      base.learning = 'KNOWN';
      base.relearning = 'KNOWN';
      base.young = 'KNOWN';
      base.mature = 'KNOWN';
      base.buried = 'KNOWN';
    } else if (mat === 'review') {
      base.new = 'skip';
      base.learning = 'skip';
      base.relearning = 'skip';
      base.young = 'KNOWN';
      base.mature = 'KNOWN';
    } else if (mat === 'mature') {
      base.new = 'skip';
      base.learning = 'skip';
      base.relearning = 'skip';
      base.young = 'skip';
      base.mature = 'KNOWN';
    } else if (mat === 'studied') {
      base.new = 'skip';
      base.learning = 'LEARNING';
      base.relearning = 'LEARNING';
      base.young = 'LEARNING';
      base.mature = 'KNOWN';
    }
    if (o.rules && typeof o.rules === 'object') Object.assign(base, o.rules);
    base.matureDays = Math.max(1, Math.min(3650, Number(base.matureDays) || 21));
    return base;
  };

  A.classifyCard = function (card, matureDays) {
    const md = Math.max(1, Number(matureDays) || 21);
    const q = Number(card && card.queue);
    const t = Number(card && card.type);
    const ivl = Number(card && card.interval) || 0;
    const rawState = t === 0 ? 'new'
      : t === 1 ? 'learning'
      : t === 3 ? 'relearning'
      : (ivl >= md ? 'mature' : 'young');
    if (q === -1) return { state: 'suspended', rawState: rawState, interval: ivl };
    if (q === -2 || q === -3) return { state: 'buried', rawState: rawState, interval: ivl };
    return { state: rawState, rawState: rawState, interval: ivl };
  };

  function statusRank(st) {
    if (st === LF.STATUS.KNOWN) return 3;
    if (st === LF.STATUS.LEARNING) return 2;
    if (st === LF.STATUS.IGNORED) return 1;
    return 0;
  }

  function pickFieldText(fields, preferredField) {
    if (!fields || typeof fields !== 'object') return '';
    const names = Object.keys(fields);
    if (!names.length) return '';
    const cleanedOf = (name) => (name && fields[name] && fields[name].value ? A.cleanAnkiFieldText(fields[name].value) : '');
    if (preferredField) {
      const hit = cleanedOf(preferredField);
      if (hit) return hit;
    }
    const nonEmpty = names.filter((x) => !!cleanedOf(x));
    if (!nonEmpty.length) return '';
    const isNonHeadword = (x) => /pitch|accent|pos|partofspeech|def|meaning|gloss|trans|audio|sound|image|img|pic|screen|sentence|example|context|reading|furigana|kana|note|id$|tag/i.test(x);
    const preferred =
      nonEmpty.find((x) => /^(expression|word|vocab|vocabulary|vocabkanji|kanji|headword|target|front|単語|語彙|見出し)$/i.test(x.trim())) ||
      nonEmpty.find((x) => /expression|word|vocab|kanji|target|front|単語|見出し/i.test(x) && !isNonHeadword(x)) ||
      nonEmpty.find((x) => /expression|word|vocab|target|front|単語/i.test(x)) ||
      nonEmpty[0];
    return cleanedOf(preferred);
  }

  function buildDeckQuery(decks) {
    const list = Array.isArray(decks)
      ? decks.filter(Boolean)
      : (decks && decks !== '__ALL__' ? [decks] : []);
    if (!list.length || list.includes('__ALL__')) return 'deck:*';
    if (list.length === 1) return 'deck:"' + String(list[0]).replace(/"/g, '\\"') + '"';
    return '(' + list.map((d) => 'deck:"' + String(d).replace(/"/g, '\\"') + '"').join(' OR ') + ')';
  }

  A.getImportDecks = function () {
    const cfg = A.config();
    if (Array.isArray(cfg.importDecks) && cfg.importDecks.length) return cfg.importDecks.slice();
    return [];
  };

  /* Periodic read-only progress sync (Anki -> Tsumugu) */
  A.syncProgressIfDue = async function (onProgress) {
    const cfg = A.config();
    if (!cfg.enabled || !cfg.autoImportProgress) return { skipped: true, reason: 'disabled' };
    const decks = A.getImportDecks();
    if (!decks.length) return { skipped: true, reason: 'no-decks' };
    /* The first import is always previewed and confirmed by the user. */
    if (!cfg.lastImportAt) return { skipped: true, reason: 'never-imported' };
    const intervalMs = Math.max(5, Number(cfg.autoImportIntervalMin) || 30) * 60 * 1000;
    if (Date.now() - cfg.lastImportAt < intervalMs) {
      return { skipped: true, reason: 'recent' };
    }
    try {
      const prev = await A.scanProgress(decks, onProgress);
      /* Frequent refreshes must not push out the undo point the user may still need. */
      const snap = LF.getStatusBackup ? await LF.getStatusBackup() : null;
      return await A.executeImport(prev, { backup: !snap || Date.now() - snap.savedAt > DAY_MS });
    } catch (e) {
      return { skipped: true, reason: 'error', error: e && e.message ? e.message : String(e) };
    }
  };

  /* Small local cache of headwords already read from Anki. Study progress is always read
     live; only note text and its analysis are remembered, so repeat scans skip them. */
  const SCAN_DB = 'tsumugu-anki-scan';
  const DAY_MS = 86400000;
  function scanStore(mode, run) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(SCAN_DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('kv', mode);
        const req = run(tx.objectStore('kv'));
        tx.oncomplete = () => { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }
  async function loadScanCache(field) {
    const sig = [LF.VERSION, A.config().url || '', field || ''].join('|');
    let c = null;
    try { c = await scanStore('readonly', (st) => st.get('notes')); } catch (e) {}
    /* Rebuild monthly so an edit that reached Anki late can never stay stale for good. */
    if (!c || c.sig !== sig || Date.now() - c.builtAt > 30 * DAY_MS) {
      c = { sig: sig, builtAt: Date.now(), scannedAt: 0, notes: new Map(), cardNote: new Map(), tokens: new Map() };
    }
    return c;
  }
  async function saveScanCache(cache) {
    try { await scanStore('readwrite', (st) => st.put(cache, 'notes')); } catch (e) { /* the next scan just reads more */ }
  }

  /* cardsInfo makes Anki render both sides of every card (tens of MB per 500 cards). Card
     searches plus notesInfo give the same facts without rendering. Throws 'incomplete' when
     this Anki cannot answer precisely, and the caller falls back to cardsInfo. */
  async function readCardsLight(query, rules, cache, onProgress) {
    const incomplete = () => new Error('incomplete');
    const find = async (extra) => {
      const r = await A.request('findCards', { query: query + extra }, 25000);
      if (!Array.isArray(r)) throw incomplete();
      return r;
    };
    const ids = await find('');
    const typeOf = new Map();
    const types = [[' is:new', 0], [' is:learn -is:review', 1], [' is:review -is:learn', 2], [' is:learn is:review', 3]];
    for (const [extra, type] of types) {
      for (const id of await find(extra)) {
        if (typeOf.has(id)) throw incomplete();
        typeOf.set(id, type);
      }
    }
    if (typeOf.size !== ids.length || ids.some((id) => !typeOf.has(id))) throw incomplete();
    const suspended = new Set(await find(' is:suspended'));
    const buried = new Set(await find(' is:buried'));

    const studied = ids.filter((id) => typeOf.get(id) !== 0);
    const intervals = new Map();
    if (studied.length) {
      const iv = await A.request('getIntervals', { cards: studied }, 60000);
      if (!Array.isArray(iv) || iv.length !== studied.length) throw incomplete();
      studied.forEach((id, i) => intervals.set(id, Number(iv[i]) || 0));
    }
    const located = rules.new === 'skip' ? studied : ids;
    const deckOf = new Map();
    if (located.length) {
      const byDeck = (await A.request('getDecks', { cards: located }, 60000)) || {};
      Object.keys(byDeck).forEach((d) => byDeck[d].forEach((id) => deckOf.set(id, d)));
    }

    /* Forget cached notes edited recently; the margin covers edits synced late from a phone. */
    if (cache.notes.size) {
      const days = Math.ceil((Date.now() - cache.scannedAt) / DAY_MS) + 14;
      const edited = await A.request('findNotes', { query: 'edited:' + days }, 25000);
      if (!Array.isArray(edited)) throw incomplete();
      edited.forEach((n) => cache.notes.delete(n));
    }
    const unmapped = ids.filter((id) => !cache.cardNote.has(id));
    const wanted = new Set();
    ids.forEach((id) => {
      const n = cache.cardNote.get(id);
      if (n != null && !cache.notes.has(n)) wanted.add(n);
    });
    if (unmapped.length) {
      const nids = await A.request('cardsToNotes', { cards: unmapped }, 25000);
      if (!Array.isArray(nids)) throw incomplete();
      nids.forEach((n) => wanted.add(n));
    }
    const toRead = Array.from(wanted);
    const BATCH = 500;
    for (let i = 0; i < toRead.length; i += BATCH) {
      const slice = toRead.slice(i, i + BATCH);
      const info = await A.request('notesInfo', { notes: slice }, 35000);
      (info || []).forEach((n) => {
        if (!n || n.noteId == null || !n.fields || !Array.isArray(n.cards)) return;
        cache.notes.set(n.noteId, { text: pickFieldText(n.fields, rules.field), names: Object.keys(n.fields).join('\n') });
        n.cards.forEach((c) => cache.cardNote.set(c, n.noteId));
      });
      if (onProgress) onProgress({ phase: 'fetch', label: LF.t('正在读取 Anki 卡片…'), done: i + slice.length, total: toRead.length });
    }
    cache.scannedAt = Date.now();

    return ids.map((id) => {
      const nid = cache.cardNote.get(id);
      const note = cache.notes.get(nid);
      if (!note) throw incomplete();
      return {
        cardId: id,
        note: nid,
        type: typeOf.get(id),
        queue: suspended.has(id) ? -1 : buried.has(id) ? -2 : typeOf.get(id),
        interval: intervals.get(id) || 0,
        deckName: deckOf.get(id) || '',
        text: note.text,
        fieldNames: note.names.split('\n')
      };
    });
  }

  /* Read-only scan & classification of Anki deck(s) at CARD granularity.
     Does NOT modify Tsumugu statuses. Returns exact breakdown + word impact preview. */
  A.previewImport = async function (decks, opts) {
    const cfg = A.config();
    const o = opts || {};
    const rules = A.resolveImportRules(o);
    const deckList = Array.isArray(decks)
      ? decks.filter(Boolean)
      : [decks || cfg.deck || 'Default'];
    const query = buildDeckQuery(deckList);
    /* One rising percentage for the whole scan: reading is the first 60%, analysis the rest. */
    const report = (p) => {
      if (!o.onProgress) return;
      const part = p.total ? p.done / p.total : 0;
      o.onProgress(Object.assign({ percent: Math.round(p.phase === 'analyze' ? 60 + part * 40 : p.phase === 'fetch' ? part * 60 : 0) }, p));
    };
    report({ phase: 'query', label: LF.t('正在查询 Anki 卡片列表…'), done: 0, total: 0 });

    let cards = [];
    let usedNoteFallback = false;
    let cache = await loadScanCache(rules.field);
    let light = false;
    try {
      cards = await readCardsLight(query, rules, cache, report);
      light = true;
    } catch (err) {
      if (!/^incomplete$|un(known|supported) action/i.test(String(err && err.message || ''))) throw err;
    }
    if (!light) try {
      const cardIds = await A.request('findCards', { query: query }, 25000);
      const ids = Array.isArray(cardIds) ? cardIds : [];
      const BATCH = 500;
      for (let i = 0; i < ids.length; i += BATCH) {
        const slice = ids.slice(i, i + BATCH);
        const info = await A.request('cardsInfo', { cards: slice }, 35000);
        if (Array.isArray(info)) cards.push.apply(cards, info);
        report({ phase: 'fetch', label: LF.t('正在读取 Anki 卡片状态…'), done: Math.min(ids.length, i + slice.length), total: ids.length });
      }
      /* If any card info lacks fields (non-standard server), hydrate via notesInfo */
      const needNotes = [];
      const needSet = new Set();
      cards.forEach((c) => {
        if (!c.fields && c.note != null && !needSet.has(c.note)) {
          needSet.add(c.note);
          needNotes.push(c.note);
        }
      });
      if (needNotes.length) {
        const noteMap = new Map();
        for (let i = 0; i < needNotes.length; i += BATCH) {
          const ni = await A.request('notesInfo', { notes: needNotes.slice(i, i + BATCH) }, 30000);
          (ni || []).forEach((n) => noteMap.set(n.noteId, n.fields || {}));
        }
        cards.forEach((c) => {
          if (!c.fields && c.note != null && noteMap.has(c.note)) c.fields = noteMap.get(c.note);
        });
      }
    } catch (err) {
      /* Graceful fallback only if a minimal mock doesn't support findCards/cardsInfo */
      if (/unknown action/i.test(String(err && err.message || ''))) {
        usedNoteFallback = true;
        const noteIds = await A.request('findNotes', { query: query }, 20000);
        const ids = Array.isArray(noteIds) ? noteIds : [];
        const notes = ids.length ? await A.request('notesInfo', { notes: ids }, 30000) : [];
        cards = (notes || []).map((n) => ({
          cardId: n.noteId,
          note: n.noteId,
          deckName: deckList[0] || '',
          type: 2,
          queue: 2,
          interval: 30,
          fields: n.fields || {}
        }));
      } else {
        throw err;
      }
    }

    const stateCounts = { new: 0, learning: 0, relearning: 0, young: 0, mature: 0, suspended: 0, buried: 0 };
    const noteSet = new Set();
    const fieldCounts = new Map();
    const cardRecords = [];

    cards.forEach((c) => {
      if (c.note != null) noteSet.add(c.note);
      const cls = A.classifyCard(c, rules.matureDays);
      stateCounts[cls.state] = (stateCounts[cls.state] || 0) + 1;
      let action = rules[cls.state] || 'skip';
      if (action === 'original') action = rules[cls.rawState] || 'skip';
      const names = c.fieldNames || (c.fields && typeof c.fields === 'object' ? Object.keys(c.fields) : null);
      if (names) {
        names.forEach((fn) => fieldCounts.set(fn, (fieldCounts.get(fn) || 0) + 1));
      }
      const text = c.text != null ? c.text : pickFieldText(c.fields, rules.field);
      if (!text) return;
      cardRecords.push({
        text: text,
        state: cls.state,
        rawState: cls.rawState,
        interval: cls.interval,
        deckName: c.deckName || deckList[0] || '',
        mappedStatus: action
      });
    });

    /* Deduplicate unique texts before Japanese morphological analysis */
    const uniqueTexts = Array.from(new Set(cardRecords.map((r) => r.text)));
    const textToTokens = cache.tokens;
    const pendingTexts = uniqueTexts.filter((t) => !textToTokens.has(t));
    const ANALYZE_BATCH = 250;
    for (let i = 0; i < pendingTexts.length; i += ANALYZE_BATCH) {
      const chunk = pendingTexts.slice(i, i + ANALYZE_BATCH);
      let tokenLines = null;
      if (LF.analyzeLines) {
        try { tokenLines = await LF.analyzeLines(chunk, 'ja'); } catch (e) {}
      }
      if (!tokenLines) light = false; /* rough fallback words must not be remembered */
      if (!tokenLines) tokenLines = chunk.map((t) => LF.tokenize(t, 'ja'));
      for (let j = 0; j < chunk.length; j++) {
        const toks = (tokenLines[j] || []).filter((t) => t && t.isWord && !t.grammar && (t.base || t.surface))
          .map((t) => ({ base: t.base || t.surface, reading: t.reading || '', key: LF.wordKey('ja', t) }));
        textToTokens.set(chunk[j], toks);
      }
      report({ phase: 'analyze', label: LF.t('正在分析日语词形与原形…'), done: i + chunk.length, total: pendingTexts.length });
    }
    if (light) await saveScanCache(cache);

    /* Merge multiple cards/notes per normalized word key with deterministic highest-mastery priority */
    const wordMap = new Map(); // key -> { key, word, reading, targetStatus, ankiState, interval, deckName, cardCount }
    let duplicateWords = 0;
    cardRecords.forEach((rec) => {
      const toks = textToTokens.get(rec.text) || [];
      const seenInCard = new Set();
      toks.forEach((t) => {
        const base = t.base;
        const key = t.key;
        if (!key || seenInCard.has(key)) return;
        seenInCard.add(key);
        const existing = wordMap.get(key);
        if (!existing) {
          wordMap.set(key, {
            key: key,
            word: base,
            reading: t.reading || '',
            targetStatus: rec.mappedStatus,
            ankiState: rec.state,
            interval: rec.interval,
            deckName: rec.deckName,
            cardCount: 1
          });
        } else {
          duplicateWords++;
          existing.cardCount++;
          if (statusRank(rec.mappedStatus) > statusRank(existing.targetStatus)) {
            existing.targetStatus = rec.mappedStatus;
            existing.ankiState = rec.state;
            existing.interval = Math.max(existing.interval || 0, rec.interval || 0);
            existing.deckName = rec.deckName || existing.deckName;
          } else if (statusRank(rec.mappedStatus) === statusRank(existing.targetStatus)) {
            existing.interval = Math.max(existing.interval || 0, rec.interval || 0);
          }
          if (!existing.reading && t.reading) existing.reading = t.reading;
        }
      });
    });

    const availableFields = Array.from(fieldCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map((x) => x[0]);

    return A.refreshImpact({
      decks: deckList,
      rules: rules,
      usedNoteFallback: usedNoteFallback,
      totalCards: cards.length,
      totalNotes: noteSet.size || cards.length,
      uniqueWords: wordMap.size,
      duplicateWords: duplicateWords,
      stateCounts: stateCounts,
      availableFields: availableFields,
      wordMap: wordMap
    });
  };

  /* Predict the exact impact against the current Tsumugu statuses. A finished scan can be
     shown or applied later, after words were marked by hand, so this is recomputed then. */
  A.refreshImpact = function (preview) {
    const rules = preview.rules;
    const wordMap = preview.wordMap;
    const cardKeys = new Set((LF.data.cards || []).map((c) => c && c.key).filter(Boolean));
    const impact = {
      toKnown: 0,
      toLearning: 0,
      toIgnored: 0,
      skippedByRule: 0,
      protectedManual: 0,
      protectedCard: 0,
      protectedLegacy: 0,
      unchanged: 0,
      willUpdate: 0,
      samplesKnown: [],
      samplesLearning: [],
      samplesSkipped: []
    };
    const updates = [];
    const policy = rules.overwritePolicy || 'preserve-manual';

    wordMap.forEach((info) => {
      if (!info.targetStatus || info.targetStatus === 'skip') {
        impact.skippedByRule++;
        if (impact.samplesSkipped.length < 8) impact.samplesSkipped.push(info.word);
        return;
      }
      const curRec = LF.data.statuses[info.key] || null;
      const curStatus = curRec && curRec.status ? curRec.status : LF.STATUS.UNKNOWN;
      const curSource = curRec ? curRec.source : undefined;
      const hasLocalCard = cardKeys.has(info.key);

      if (policy === 'only-unknown' && curStatus !== LF.STATUS.UNKNOWN) {
        impact.unchanged++;
        return;
      }
      if (policy === 'preserve-manual') {
        if (hasLocalCard && statusRank(info.targetStatus) < statusRank(curStatus)) {
          impact.protectedCard++;
          return;
        }
        if (curStatus !== LF.STATUS.UNKNOWN && curSource === 'manual') {
          impact.protectedManual++;
          return;
        }
        if (curStatus !== LF.STATUS.UNKNOWN && curSource === 'card') {
          impact.protectedCard++;
          return;
        }
        if (curStatus !== LF.STATUS.UNKNOWN && !curSource) {
          impact.protectedLegacy++;
          return;
        }
      }
      if (curStatus === info.targetStatus && curSource === 'anki') {
        impact.unchanged++;
        return;
      }
      updates.push(info);
      impact.willUpdate++;
      if (info.targetStatus === LF.STATUS.KNOWN) {
        impact.toKnown++;
        if (impact.samplesKnown.length < 8) impact.samplesKnown.push(info.word);
      } else if (info.targetStatus === LF.STATUS.LEARNING) {
        impact.toLearning++;
        if (impact.samplesLearning.length < 8) impact.samplesLearning.push(info.word);
      } else if (info.targetStatus === LF.STATUS.IGNORED) {
        impact.toIgnored++;
      }
    });
    preview.impact = impact;
    preview.updates = updates;
    return preview;
  };

  /* One shared scan per deck selection: closing the dialog keeps it running, and reopening
     shows its progress or its result. */
  let scan = null;
  const scanKey = (decks) => JSON.stringify([decks.slice().sort(), A.resolveImportRules()]);
  A.getScan = (decks) => (scan && scan.key === scanKey(decks) ? scan : null);
  A.scanProgress = function (decks, onProgress) {
    const key = scanKey(decks);
    if (!scan || scan.key !== key || !scan.running) {
      const cur = { key: key, running: true, preview: null, at: 0, listeners: new Set(), last: null };
      cur.promise = A.previewImport(decks, {
        onProgress: (p) => { cur.last = p; cur.listeners.forEach((fn) => fn(p)); }
      }).then((prev) => {
        cur.preview = prev;
        cur.at = Date.now();
        return prev;
      }).catch((e) => {
        if (scan === cur) scan = null;
        throw e;
      }).finally(() => { cur.running = false; cur.listeners.clear(); });
      scan = cur;
    }
    if (onProgress) {
      scan.listeners.add(onProgress);
      if (scan.last) onProgress(scan.last);
    }
    return scan.promise;
  };

  A.executeImport = async function (preview, opts) {
    if (!preview || !Array.isArray(preview.updates)) {
      throw new Error(LF.t('缺少导入预览结果'));
    }
    const o = opts || {};
    if (preview.wordMap) A.refreshImpact(preview);
    if (o.backup !== false && preview.updates.length > 0 && LF.saveStatusBackup) {
      await LF.saveStatusBackup('anki-import:' + (preview.decks || []).join(','));
    }
    const now = Date.now();
    let applied = 0;
    let toKnown = 0;
    let toLearning = 0;
    let toIgnored = 0;
    preview.updates.forEach((info) => {
      const prev = LF.data.statuses[info.key] || {};
      LF.data.statuses[info.key] = Object.assign({}, prev, {
        status: info.targetStatus,
        tracked: prev.tracked != null ? !!prev.tracked : false,
        source: 'anki',
        ankiDeck: info.deckName || (preview.decks && preview.decks[0]) || '',
        ankiState: info.ankiState || '',
        ankiInterval: info.interval || 0,
        ankiImportedAt: now,
        word: info.word || prev.word || '',
        reading: info.reading || prev.reading || '',
        meaning: prev.meaning || '',
        lang: 'ja',
        updated: now
      });
      applied++;
      if (info.targetStatus === LF.STATUS.KNOWN) toKnown++;
      else if (info.targetStatus === LF.STATUS.LEARNING) toLearning++;
      else if (info.targetStatus === LF.STATUS.IGNORED) toIgnored++;
    });
    if (applied > 0) await LF.save('statuses');
    if (LF.data && LF.data.settings && LF.data.settings.anki) {
      LF.data.settings.anki.lastImportAt = now;
      LF.data.settings.anki.lastImportSummary = {
        decks: (preview.decks || []).slice(),
        words: applied,
        toKnown: toKnown,
        toLearning: toLearning,
        toIgnored: toIgnored,
        totalCards: preview.totalCards,
        uniqueWords: preview.uniqueWords
      };
      await LF.save('settings');
    }
    return {
      words: applied,
      toKnown: toKnown,
      toLearning: toLearning,
      toIgnored: toIgnored,
      notes: preview.totalNotes,
      cards: preview.totalCards,
      uniqueWords: preview.uniqueWords,
      duplicateWords: preview.duplicateWords,
      skipped: preview.impact.skippedByRule + preview.impact.protectedManual + preview.impact.protectedCard + preview.impact.protectedLegacy + preview.impact.unchanged,
      stateCounts: preview.stateCounts,
      impact: preview.impact
    };
  };

  /* Preview & safely reconcile previously mis-imported statuses (e.g. legacy v1.4.x
     bulk import that marked all Anki new cards as KNOWN) against real Anki card states.
     Protects local cards, explicit manual edits, and words outside the inspected deck. */
  A.previewReconcile = async function (decks, opts) {
    const preview = await A.previewImport(decks, opts);
    const cardKeys = new Set((LF.data.cards || []).map((c) => c && c.key).filter(Boolean));
    const actions = [];
    const summary = {
      revertToUnknown: 0,
      downgradeToLearning: 0,
      keepKnown: 0,
      upgradeToKnown: 0,
      protectedManual: 0,
      protectedCard: 0,
      legacyAffected: 0,
      untouchedOutsideDeck: 0,
      samplesRevert: [],
      samplesLearning: []
    };

    const inspectedKeys = new Set();
    preview.wordMap.forEach((info) => {
      inspectedKeys.add(info.key);
      const curRec = LF.data.statuses[info.key];
      if (!curRec || !curRec.status || curRec.status === LF.STATUS.UNKNOWN) return;
      if (cardKeys.has(info.key) || curRec.source === 'card') {
        summary.protectedCard++;
        return;
      }
      if (curRec.source === 'manual') {
        summary.protectedManual++;
        return;
      }
      const want = !info.targetStatus || info.targetStatus === 'skip' ? LF.STATUS.UNKNOWN : info.targetStatus;
      if (curRec.status === want) {
        if (want === LF.STATUS.KNOWN) summary.keepKnown++;
        return;
      }
      if (!curRec.source) summary.legacyAffected++;
      if (want === LF.STATUS.UNKNOWN) {
        summary.revertToUnknown++;
        if (summary.samplesRevert.length < 10) summary.samplesRevert.push(info.word);
      } else if (want === LF.STATUS.LEARNING) {
        summary.downgradeToLearning++;
        if (summary.samplesLearning.length < 10) summary.samplesLearning.push(info.word);
      } else if (want === LF.STATUS.KNOWN) {
        summary.upgradeToKnown++;
      }
      actions.push({ key: info.key, info: info, from: curRec.status, to: want, wasLegacy: !curRec.source });
    });

    Object.keys(LF.data.statuses || {}).forEach((k) => {
      const r = LF.data.statuses[k];
      if (r && r.status && r.status !== LF.STATUS.UNKNOWN && !inspectedKeys.has(k)) {
        summary.untouchedOutsideDeck++;
      }
    });

    return {
      decks: preview.decks,
      rules: preview.rules,
      totalCards: preview.totalCards,
      stateCounts: preview.stateCounts,
      summary: summary,
      actions: actions
    };
  };

  A.applyReconcile = async function (reconcilePreview) {
    if (!reconcilePreview || !Array.isArray(reconcilePreview.actions)) {
      throw new Error(LF.t('缺少状态对账预览结果'));
    }
    if (reconcilePreview.actions.length > 0 && LF.saveStatusBackup) {
      await LF.saveStatusBackup('anki-reconcile:' + (reconcilePreview.decks || []).join(','));
    }
    const now = Date.now();
    let changed = 0;
    reconcilePreview.actions.forEach((act) => {
      if (act.to === LF.STATUS.UNKNOWN) {
        delete LF.data.statuses[act.key];
      } else {
        const prev = LF.data.statuses[act.key] || {};
        LF.data.statuses[act.key] = Object.assign({}, prev, {
          status: act.to,
          source: 'anki',
          ankiDeck: act.info.deckName || (reconcilePreview.decks && reconcilePreview.decks[0]) || '',
          ankiState: act.info.ankiState || '',
          ankiInterval: act.info.interval || 0,
          ankiImportedAt: now,
          word: act.info.word || prev.word || '',
          reading: act.info.reading || prev.reading || '',
          lang: 'ja',
          updated: now
        });
      }
      changed++;
    });
    if (changed > 0) await LF.save('statuses');
    return { ok: true, changed: changed, summary: reconcilePreview.summary };
  };

  /* Backwards-compatible entry point: uses card-level classification & safe defaults. */
  A.importKnown = async function (deck, model, opts) {
    const preview = await A.previewImport(deck, opts);
    return A.executeImport(preview, opts);
  };

  A.status = function (card) {
    return card && card.ankiNoteId ? LF.t('已同步') : LF.t('未同步');
  };

/* Record the current subtitle line from a <video> element.  Browsers may refuse
   decoded audio for protected/cross-origin sources; the caller shows the reason
   instead of pretending a clip exists. */
A.recordClip = function (video, start, end, opts) {
  return new Promise((resolve, reject) => {
    try {
      if (!video || typeof video.captureStream !== 'function') return reject(new Error(LF.t('这个视频不能录制原声')));
      if (video.muted || video.volume === 0) {
        return reject(new Error(LF.t('视频当前处于静音状态，请取消静音后再录制原声')));
      }
      let audio;
      try {
        audio = LF.captureVideoAudio(video);
      } catch (e) {
        return reject(new Error(LF.t('浏览器不允许读取这个视频的声音')));
      }
      if (!audio) return reject(new Error(LF.t('这个视频没有可录制的音轨')));
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(
        (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)
      ) || '';
      const margin = Number(LF.data.settings.audio.clipMargin) || 0;
      const padStartSec = Math.max(0, Math.min(2, ((opts && opts.padStartMs != null ? opts.padStartMs : margin) || 0) / 1000));
      const padEndSec = Math.max(0, Math.min(2, ((opts && opts.padEndMs != null ? opts.padEndMs : margin) || 0) / 1000));
      const rawStart = Number(start);
      const rawEnd = Number(end);
      const maxDur = isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
      const clipStart = Math.max(0, (isFinite(rawStart) ? rawStart : video.currentTime) - padStartSec);
      const clipEnd = Math.min(maxDur, (isFinite(rawEnd) && rawEnd > clipStart ? rawEnd : clipStart + 3) + padEndSec);
      const dur = Math.max(0.6, Math.min(18, clipEnd - clipStart));
      const rec = new MediaRecorder(new MediaStream([audio.track]), mime ? { mimeType: mime } : undefined);
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = () => { audio.release(); reject(new Error(LF.t('录制原声失败'))); };
      const wasPaused = video.paused;
      const prevTime = video.currentTime;
      const prevRate = video.playbackRate || 1;
      rec.onstop = () => {
        audio.release();
        try { video.playbackRate = prevRate; } catch (e) {}
        if (wasPaused) {
          try { video.pause(); video.currentTime = prevTime; } catch (e) {}
        }
        const blob = new Blob(chunks, { type: mime || 'audio/webm' });
        if (!blob.size || blob.size < 128) return reject(new Error(LF.t('没有录到有效声音（可能是跨源或静音限制）')));
        const reader = new FileReader();
        reader.onload = () => resolve({
          dataUrl: String(reader.result),
          ext: mime.indexOf('mp4') >= 0 ? 'm4a' : 'webm'
        });
        reader.onerror = () => reject(new Error(LF.t('无法读取录音')));
        reader.readAsDataURL(blob);
      };
      try {
        video.playbackRate = 1;
        video.currentTime = clipStart;
      } catch (e) {}
      if (wasPaused) {
        video.play().catch(() => {});
      }
      rec.start();
      setTimeout(() => { try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {} }, dur * 1000 + 180);
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
};

/* A still of the video itself, straight from the player: no page controls or subtitles in it, and
   no need to photograph the tab. null when the site does not let its picture be read. */
A.grabFrame = function (source) {
  try {
    const w = source.videoWidth || source.width;
    const h = source.videoHeight || source.height;
    if (!w || !h) return null;
    const k = Math.min(1, 1280 / w);
    const c = document.createElement('canvas');
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } catch (e) {
    return null;
  }
};

A.captureMedia = async function (opts) {
  const o = opts || {};
  const cfg = A.config();
  const out = {};
  if (cfg.screenshot !== false && o.frame) {
    try {
      const data = await o.frame();
      if (data) out.imageData = data;
    } catch (e) {
      if (o.toast) o.toast(LF.t('截图失败：{0}', e.message || e), 'warn');
    }
  }
  if (cfg.audio && o.video && o.cue) {
    try {
      if (o.toast) o.toast(LF.t('正在录制这句原声…'));
      const from = o.cue.start + (o.offset || 0);
      const to = o.cue.end + (o.offset || 0);
      const pad = (Number(LF.data.settings.audio.clipMargin) || 0) / 1000;
      const clip = o.clip
        ? await o.clip(from - pad, Math.min(to, from + 17) + pad)
        : await A.recordClip(o.video, from, to);
      out.audioData = clip.dataUrl;
      out.audioExt = clip.ext;
    } catch (e) {
      if (o.toast) o.toast(LF.t('原声未录制：{0}', e.message || e), 'warn');
    }
  }
  return out;
};

})(typeof window !== 'undefined' ? window : globalThis);
