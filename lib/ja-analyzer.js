/* Tsumugu Japanese Morphological Analyzer.
   Builds learner-oriented tokens on top of the MV3-native Kuromoji IPADIC engine:
   - Multi-step verb & adjective inflection merging (passive, causative, causative-passive,
     potential, polite, negative, past, conditional, desiderative, imperative)
   - Colloquial contraction handling (てる/てた/ちゃう/じゃう/とく/といて/なきゃ/なくちゃ/わかんない)
   - Compound verb & compound noun recognition (structural IPADIC + imported Yomitan linkage)
   - Contextual homograph disambiguation (辛い/市場/一日/十分/生物/風/人気/開く)
   - Base-form & surface reading derivation + strict 100% character preservation */
(function (root) {
  'use strict';
  const LF = (root.LF = root.LF || {});

  const RE_KANA_ONLY = /^[\u3040-\u30ff\u30fc]+$/;
  const RE_HIRA_ONLY = /^[\u3040-\u309f\u30fc]+$/;
  const RE_HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
  const RE_WORD_CHAR = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaffA-Za-z0-9０-９]/;

  function kataToHira(s) {
    return String(s == null ? '' : s).replace(/[\u30a1-\u30f6]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60)
    );
  }

  /* Derive the dictionary-form (base) hiragana reading from an IPADIC morpheme. */
  function deriveBaseReading(surface, base, surfReading) {
    const rawRead = surfReading && surfReading !== '*' ? kataToHira(surfReading) : '';
    if (!base || base === '*') return rawRead || kataToHira(surface);
    if (RE_HIRA_ONLY.test(base)) return base;
    if (!rawRead) return kataToHira(base);
    if (base === surface) return rawRead;

    // Irregular bases
    if (base === '来る') return 'くる';
    if (base === 'する' || base === '為る') return 'する';
    if (base === '行く') return 'いく';
    if (base === '良い' || base === 'よい' || base === 'いい') return 'よい';

    // Longest common prefix between surface and base
    let p = 0;
    const minLen = Math.min(surface.length, base.length);
    while (p < minLen && surface[p] === base[p]) p++;

    const surfTail = kataToHira(surface.slice(p));
    const baseTail = kataToHira(base.slice(p));

    if (surfTail && rawRead.endsWith(surfTail) && RE_HIRA_ONLY.test(baseTail)) {
      return rawRead.slice(0, rawRead.length - surfTail.length) + baseTail;
    }
    if (p === surface.length && RE_HIRA_ONLY.test(baseTail)) {
      return rawRead + baseTail;
    }
    // Single-kanji or okurigana shift (e.g. 歩い -> 歩く, 降っ -> 降る, 読め -> 読む)
    if (surfTail && rawRead.length > surfTail.length && RE_HIRA_ONLY.test(baseTail)) {
      // Strip trailing okurigana kana from rawRead matching surfTail length
      if (RE_HIRA_ONLY.test(surfTail)) {
        return rawRead.slice(0, rawRead.length - surfTail.length) + baseTail;
      }
    }
    return rawRead;
  }

  /* Map IPADIC POS to compact Tsumugu POS labels (compatible with existing UI). */
  function shortPos(pos, pos1) {
    if (pos === '動詞') return 'v';
    if (pos === '形容詞') return 'adj';
    if (pos === '副詞') return 'adv';
    if (pos === '連体詞') return 'adj';
    if (pos === '接続詞') return 'conj';
    if (pos === '感動詞') return 'int';
    if (pos === '助詞') return 'prt';
    if (pos === '助動詞') return 'aux';
    if (pos === '名詞') {
      if (pos1 === '形容動詞語幹') return 'adj';
      if (pos1 === '代名詞') return 'pron';
      if (pos1 === '固有名詞') return 'prop';
      if (pos1 === '数') return 'num';
      return 'n';
    }
    return '';
  }

  /* Lexicalized suffixes that naturally form a single learner word with a preceding noun. */
  const LEXICAL_NOUN_SUFFIXES = new Set(
    '書 器 庁 館 屋 者 員 家 室 場 店 所 駅 度 感 的 性 化 費 率 力 量 式 製 産 用 型 版 別 機 剤 薬 液 料 品 具 物 類 隊 団 部 課 局 省 院 校 園 園 地 域 圏 帯 層 界 線 路 網 街 村 町 市 県 府 都 州 国 語 学 史 論 説 集 誌 紙 報 録 帳 簿 票 券 証 状 札'.split(' ')
  );

  /* Common lexicalized お/ご + adj/noun words that should NEVER be split at the prefix. */
  const KEEP_POLITE_PREFIX = new Set(
    'お願い お金 お茶 お酒 ご飯 お父さん お母さん お姉さん お兄さん おはよう おかげ お土産 お菓子 お弁当 お守り お祭り お祝い お礼 お辞儀 お邪魔 おかしい おもしろい おいしい おしゃべり お気に入り お帰り お待たせ おめでとう おやすみ ごちそう ごめん ご覧 ご存知'.split(' ')
  );

  /* Colloquial non-independent auxiliary verbs that merge into the preceding verb chain. */
  const MERGE_NON_INDEP_VERBS = new Set(['いる', 'てる', 'でる', 'ちゃう', 'じゃう', 'ちまう', 'じまう', 'とく', 'どく']);

  /* Colloquial contracted stems normalized to standard dictionary base. */
  const COLLOQUIAL_BASE_MAP = {
    'わかん': { base: '分かる', reading: 'わかる' },
    'わかんない': { base: '分かる', reading: 'わかる' },
    'やん': { base: 'やる', reading: 'やる' },
    'んな': { base: 'なる', reading: 'なる' },
    'すん': { base: 'する', reading: 'する' },
    'あん': { base: 'ある', reading: 'ある' },
    'くん': { base: '来る', reading: 'くる' },
    'いっ': { base: '行く', reading: 'いく' }
  };

  /* Common kana-written verbs that map cleanly to canonical kanji headwords
     so progress is shared between e.g. いきました / 行きました and たべました / 食べました. */
  const KANA_VERB_CANON = {
    'いく': { base: '行く', reading: 'いく' },
    'たべる': { base: '食べる', reading: 'たべる' },
    'くる': { base: '来る', reading: 'くる' },
    'みる': { base: '見る', reading: 'みる' },
    'のむ': { base: '飲む', reading: 'のむ' },
    'かく': { base: '書く', reading: 'かく' },
    'よむ': { base: '読む', reading: 'よむ' },
    'きく': { base: '聞く', reading: 'きく' },
    'はなす': { base: '話す', reading: 'はなす' },
    'わかる': { base: '分かる', reading: 'わかる' },
    'まつ': { base: '待つ', reading: 'まつ' },
    'もつ': { base: '持つ', reading: 'もつ' },
    'かう': { base: '買う', reading: 'かう' },
    'あう': { base: '会う', reading: 'あう' },
    'いう': { base: '言う', reading: 'いう' },
    'おもう': { base: '思う', reading: 'おもう' },
    'しる': { base: '知る', reading: 'しる' },
    'つくる': { base: '作る', reading: 'つくる' },
    'つかう': { base: '使う', reading: 'つかう' },
    'かえる': { base: '帰る', reading: 'かえる' },
    'はいる': { base: '入る', reading: 'はいる' },
    'でる': { base: '出る', reading: 'でる' },
    'あける': { base: '開ける', reading: 'あける' },
    'しめる': { base: '閉める', reading: 'しめる' }
  };

  /* Contextual homograph disambiguation rules.
     Each rule checks sentence context (full text + neighboring tokens) and updates
     reading / base when strong semantic or syntactic evidence is present. */
  const HOMOGRAPH_RULES = [
    {
      base: '辛い',
      check: (tok, idx, toks, fullText) => {
        if (/(カレー|ラーメン|料理|味|食べ|唐辛子|キムチ|激辛|甘|塩|ソース|鍋|スパイス|胡椒|わさび|麻婆|焼肉|スープ|坦々|辛口|中華)/.test(fullText)) {
          return { reading: 'からい' };
        }
        if (/(仕事|気持ち|別れ|過去|経験|心|悲し|苦し|寂し|泣|現実|人生|毎日が|思い)/.test(fullText)) {
          return { reading: 'つらい' };
        }
        return null;
      }
    },
    {
      base: '市場',
      check: (tok, idx, toks, fullText) => {
        if (/(魚|野菜|肉|朝|築地|豊洲|新鮮|買|青果|商店街|マグロ|海鮮|水産)/.test(fullText)) {
          return { reading: 'いちば' };
        }
        if (/(株|経済|金融|世界|国内|国際|投資|シェア|拡大|成長|競争|資本|取引|株式|労働)/.test(fullText)) {
          return { reading: 'しじょう' };
        }
        return null;
      }
    },
    {
      base: '一日',
      check: (tok, idx, toks, fullText) => {
        const prev = idx > 0 ? toks[idx - 1].surface : '';
        if (/月$/.test(prev) || /(一月|二月|三月|四月|五月|六月|七月|八月|九月|十月|十一月|十二月|\d+月|月初|元日)一日/.test(fullText)) {
          return { reading: 'ついたち' };
        }
        if (/一日中|丸一日|一日おき|一日一回/.test(fullText)) {
          return { reading: 'いちにち' };
        }
        return null;
      }
    },
    {
      base: '十分',
      check: (tok, idx, toks, fullText) => {
        const next = idx + 1 < toks.length ? toks[idx + 1].surface : '';
        if (/^(後|前|間|ほど|くらい|ぐらい|だけ|遅れ)/.test(next) || /(時間|タイマー|電車|バス|徒歩|かかり|待っ)/.test(fullText)) {
          return { reading: 'じゅっぷん' };
        }
        return { reading: 'じゅうぶん' };
      }
    },
    {
      base: '生物',
      check: (tok, idx, toks, fullText) => {
        if (/(食べ|冷蔵|腐|寿司|刺身|料理|鮮度|夏場|食中毒)/.test(fullText)) {
          return { reading: 'なまもの' };
        }
        if (/(研究|進化|細胞|地球|生態|海洋|生き物|学|種)/.test(fullText)) {
          return { reading: 'せいぶつ' };
        }
        return null;
      }
    },
    {
      base: '風',
      check: (tok, idx, toks, fullText) => {
        if (/(吹|強い|冷たい|涼しい|暖かい|台風|向かい|追い)/.test(fullText)) {
          return { reading: 'かぜ' };
        }
        return null;
      }
    },
    {
      base: '人気',
      check: (tok, idx, toks, fullText) => {
        if (/(人気のない|人気がない|人気がなくな|寂しい|静か|路地|裏通り)/.test(fullText)) {
          return { reading: 'ひとけ' };
        }
        return { reading: 'にんき' };
      }
    },
    {
      base: '開く',
      check: (tok, idx, toks, fullText) => {
        const prev = idx > 0 ? toks[idx - 1].surface : '';
        if (prev === 'を' && /(本|店|心|会議|会|扉|ページ|口|手|道|目|傘|ファイル|アプリ|窓)/.test(fullText)) {
          return { reading: 'ひらく' };
        }
        if (prev === 'が' && /(ドア|窓|戸|店|穴|席|時間|隙間)/.test(fullText)) {
          return { reading: 'あく' };
        }
        return null;
      }
    }
  ];

  function isSpaceMorpheme(m) {
    return /^\s+$/.test(m.surface_form);
  }

  function isPunctMorpheme(m) {
    return m.pos === '記号' || (!RE_WORD_CHAR.test(m.surface_form) && !isSpaceMorpheme(m));
  }

  function isGrammarMorpheme(m) {
    return m.pos === '助詞' || m.pos === '助動詞' || m.pos === 'フィラー';
  }

  function morphemeBase(m) {
    return m.basic_form && m.basic_form !== '*' ? m.basic_form : m.surface_form;
  }

  function morphemeRead(m) {
    return m.reading && m.reading !== '*' ? kataToHira(m.reading) : kataToHira(m.surface_form);
  }

  /* Collect 2-token and 3-token compound candidates from raw morphemes so we can
     check them against imported Yomitan dictionaries in a SINGLE batch query. */
  function collectCompoundCandidates(morphemes) {
    const cands = new Set();
    for (let i = 0; i < morphemes.length; i++) {
      const a = morphemes[i];
      if (isSpaceMorpheme(a) || isPunctMorpheme(a)) continue;
      // 2-token noun/noun or noun/suffix or prefix/noun or verb(renyou)+verb
      if (i + 1 < morphemes.length) {
        const b = morphemes[i + 1];
        if (!isSpaceMorpheme(b) && !isPunctMorpheme(b)) {
          const isNounPair =
            (a.pos === '名詞' && b.pos === '名詞' && a.pos_detail_1 !== '非自立' && b.pos_detail_1 !== '非自立') ||
            (a.pos === '接頭詞' && b.pos === '名詞');
          if (isNounPair) {
            const s2 = a.surface_form + b.surface_form;
            if (s2.length >= 2 && s2.length <= 10) cands.add(s2);
          }
          if (a.pos === '動詞' && a.conjugated_form && a.conjugated_form.indexOf('連用') === 0 && b.pos === '動詞') {
            const vb = a.surface_form + morphemeBase(b);
            if (vb.length >= 2 && vb.length <= 10) cands.add(vb);
          }
        }
      }
      // 3-token noun chain (e.g. 人工+知能+技術, 日本+語+学校) OR V(て/で)+V compound (e.g. やって+まいる, 持って+くる)
      if (i + 2 < morphemes.length) {
        const b = morphemes[i + 1];
        const c = morphemes[i + 2];
        if (a.pos === '名詞' && b.pos === '名詞' && c.pos === '名詞' && a.pos_detail_1 !== '非自立' && c.pos_detail_1 !== '非自立') {
          const s3 = a.surface_form + b.surface_form + c.surface_form;
          if (s3.length <= 12) cands.add(s3);
        }
        if (
          a.pos === '動詞' &&
          b.pos === '助詞' && b.pos_detail_1 === '接続助詞' && (b.surface_form === 'て' || b.surface_form === 'で') &&
          c.pos === '動詞'
        ) {
          const teComp = a.surface_form + b.surface_form + morphemeBase(c);
          if (teComp.length >= 3 && teComp.length <= 12) cands.add(teComp);
        }
      }
    }
    return Array.from(cands);
  }

  /* Merge raw Kuromoji IPADIC morphemes into accurate learner tokens.
     dictSet: optional Set<string> of headwords confirmed in imported Yomitan dicts. */
  function buildLearnerTokens(text, morphemes, dictSet) {
    const knownDict = dictSet || null;
    const kuromojiHas = (s) => LF.kuromoji && LF.kuromoji.isReady && LF.kuromoji.isReady() && false;
    const hasWord = (s) => {
      if (!s) return false;
      if (knownDict && knownDict.has(s)) return true;
      if (LF.lookup && LF.lookup(s, 'ja')) return true;
      return kuromojiHas(s);
    };

    const tokens = [];
    let i = 0;
    let pendingSpace = false;

    while (i < morphemes.length) {
      const m = morphemes[i];

      // Preserve whitespace as `space` flag on next token (exact compatibility with LF.ui.renderLine)
      if (isSpaceMorpheme(m)) {
        pendingSpace = true;
        i++;
        continue;
      }

      // Punctuation / symbols
      if (isPunctMorpheme(m)) {
        for (const ch of Array.from(m.surface_form)) {
          tokens.push({
            surface: ch,
            base: ch,
            reading: '',
            surfaceReading: '',
            meaning: '',
            pos: '',
            posFull: m.pos,
            freq: null,
            key: '',
            grammar: false,
            isWord: false,
            space: pendingSpace,
            start: m.start,
            end: m.end
          });
          pendingSpace = false;
        }
        i++;
        continue;
      }

      // Split polite prefix お/ご on adjectives like お忙しい -> お(grammar) + 忙しい
      if (
        (m.pos === '形容詞' || (m.pos === '名詞' && m.surface_form.endsWith('い'))) &&
        m.surface_form.length >= 3 &&
        (m.surface_form[0] === 'お' || m.surface_form[0] === 'ご') &&
        RE_HAN.test(m.surface_form[1]) &&
        !KEEP_POLITE_PREFIX.has(m.surface_form)
      ) {
        const pref = m.surface_form[0];
        const restSurf = m.surface_form.slice(1);
        const rawBase = morphemeBase(m);
        const restBase = rawBase.startsWith(pref) ? rawBase.slice(1) : rawBase;
        const rawRead = morphemeRead(m);
        const restRead = rawRead.startsWith(pref) ? rawRead.slice(1) : rawRead;
        tokens.push({
          surface: pref,
          base: pref,
          reading: '',
          surfaceReading: pref,
          meaning: '',
          pos: 'pref',
          posFull: '接頭詞',
          freq: null,
          key: '',
          grammar: true,
          isWord: true,
          space: pendingSpace,
          start: m.start,
          end: m.start + 1
        });
        pendingSpace = false;
        const baseRead = deriveBaseReading(restSurf, restBase, restRead);
        const builtin = LF.lookup ? LF.lookup(restBase, 'ja') : null;
        tokens.push({
          surface: restSurf,
          base: restBase,
          reading: baseRead,
          surfaceReading: restRead,
          meaning: builtin ? builtin.meaning : '',
          pos: 'adj',
          posFull: '形容詞',
          freq: builtin ? builtin.freq : null,
          key: '',
          grammar: false,
          isWord: true,
          inflected: restSurf !== restBase,
          space: false,
          start: m.start + 1,
          end: m.end
        });
        i++;
        continue;
      }

      // 1. Compound noun merge (3-token then 2-token) backed by Yomitan dict or lexicalized suffixes
      if (m.pos === '名詞' && m.pos_detail_1 !== '非自立' && m.pos_detail_1 !== '代名詞') {
        let mergedCount = 1;
        // Try 3-token noun compound if confirmed in dictionary
        if (i + 2 < morphemes.length) {
          const m1 = morphemes[i + 1];
          const m2 = morphemes[i + 2];
          if (m1.pos === '名詞' && m2.pos === '名詞' && m2.pos_detail_1 !== '非自立') {
            const s3 = m.surface_form + m1.surface_form + m2.surface_form;
            if (s3.length <= 12 && hasWord(s3)) mergedCount = 3;
          }
        }
        // Try 2-token noun compound
        if (mergedCount === 1 && i + 1 < morphemes.length) {
          const m1 = morphemes[i + 1];
          if (m1.pos === '名詞' && m1.pos_detail_1 !== '非自立') {
            const s2 = m.surface_form + m1.surface_form;
            const isLexSuffix =
              m1.pos_detail_1 === '接尾' &&
              LEXICAL_NOUN_SUFFIXES.has(m1.surface_form) &&
              m.pos_detail_1 !== '数' &&
              s2.length <= 6;
            const isKnownCompound = hasWord(s2);
            // Also merge 何 + 度 / 何 + 回 / 一 + 人 etc. when 2nd is lexical suffix or counter with 何
            const isInterrogativeCompound = m.surface_form === '何' && /^(度|回|人|時|日|年|月|個|枚|本|冊|分|円|歳)$/.test(m1.surface_form);
            if (isKnownCompound || isLexSuffix || isInterrogativeCompound) {
              mergedCount = 2;
            }
          }
        }
        if (mergedCount > 1) {
          let surf = '';
          let read = '';
          for (let k = 0; k < mergedCount; k++) {
            surf += morphemes[i + k].surface_form;
            read += morphemeRead(morphemes[i + k]);
          }
          const builtin = LF.lookup ? LF.lookup(surf, 'ja') : null;
          tokens.push({
            surface: surf,
            base: surf,
            reading: (builtin && builtin.reading) || read,
            surfaceReading: read,
            meaning: builtin ? builtin.meaning : '',
            pos: (builtin && builtin.pos) || 'n',
            posFull: '名詞',
            freq: builtin ? builtin.freq : null,
            key: '',
            grammar: false,
            isWord: true,
            inflected: false,
            space: pendingSpace,
            start: m.start,
            end: morphemes[i + mergedCount - 1].end
          });
          pendingSpace = false;
          i += mergedCount;
          continue;
        }
      }

      // 2. Verb / Adjective inflection chain (+ compound verb + colloquial contractions)
      const isPredicate =
        (m.pos === '動詞' && (m.pos_detail_1 === '自立' || m.pos_detail_1 === '非自立')) ||
        (m.pos === '形容詞' && (m.pos_detail_1 === '自立' || m.pos_detail_1 === '非自立'));

      if (isPredicate) {
        let j = i + 1;
        let headSurface = m.surface_form;
        let headBase = morphemeBase(m);
        let headRead = deriveBaseReading(m.surface_form, headBase, morphemeRead(m));
        let surfRead = morphemeRead(m);
        let headPos = shortPos(m.pos, m.pos_detail_1);
        let headPosFull = m.pos;

        // Check compound verb: 動詞(連用) + 動詞 OR dictionary-backed 動詞 + て/で + 動詞 (e.g. やってまいりました -> やってまいる)
        if (
          m.pos === '動詞' &&
          j + 1 < morphemes.length &&
          morphemes[j].pos === '助詞' && morphemes[j].pos_detail_1 === '接続助詞' &&
          (morphemes[j].surface_form === 'て' || morphemes[j].surface_form === 'で') &&
          morphemes[j + 1].pos === '動詞' &&
          !MERGE_NON_INDEP_VERBS.has(morphemeBase(morphemes[j + 1]))
        ) {
          const te = morphemes[j];
          const v2 = morphemes[j + 1];
          const v2Base = morphemeBase(v2);
          const teCompBase = m.surface_form + te.surface_form + v2Base;
          if (hasWord(teCompBase)) {
            headSurface = m.surface_form + te.surface_form + v2.surface_form;
            headBase = teCompBase;
            headRead = morphemeRead(m) + te.surface_form + deriveBaseReading(v2.surface_form, v2Base, morphemeRead(v2));
            surfRead = morphemeRead(m) + te.surface_form + morphemeRead(v2);
            j += 2;
          }
        }
        if (
          headSurface === m.surface_form &&
          m.pos === '動詞' &&
          m.conjugated_form &&
          m.conjugated_form.indexOf('連用') === 0 &&
          j < morphemes.length &&
          morphemes[j].pos === '動詞' &&
          !MERGE_NON_INDEP_VERBS.has(morphemeBase(morphemes[j])) &&
          morphemes[j].pos_detail_1 !== '接尾'
        ) {
          const v2 = morphemes[j];
          const v2Base = morphemeBase(v2);
          const compBase = m.surface_form + v2Base;
          const compRead = morphemeRead(m) + deriveBaseReading(v2.surface_form, v2Base, morphemeRead(v2));
          // Merge compound verbs if confirmed in Yomitan/builtin OR common productive V2s (出す/合う/切る/終わる/始める/続ける/込む/直す/換える/替える/散る/上がる/下がる/抜く/忘れる)
          const PRODUCTIVE_V2 = /^(出す|合う|切る|終わる|終える|始める|続ける|込む|直す|換える|替える|散る|上がる|下がる|上げる|下げる|抜く|忘れる|残す|過ぎる|すぎる|かける|掛ける|つける|付ける|とる|取る|回す|歩く|走る|飛ぶ)$/;
          if (hasWord(compBase) || PRODUCTIVE_V2.test(v2Base)) {
            headSurface += v2.surface_form;
            headBase = compBase;
            headRead = compRead;
            surfRead += morphemeRead(v2);
            j++;
          }
        }

        // Normalize colloquial contracted stem (e.g. わかん + ない -> 分かる)
        if (COLLOQUIAL_BASE_MAP[headBase] || COLLOQUIAL_BASE_MAP[headSurface]) {
          const nextM = j < morphemes.length ? morphemes[j] : null;
          if (headBase === 'わかん' && nextM && morphemeBase(nextM) === 'ない') {
            headBase = '分かる';
            headRead = 'わかる';
          }
        }

        // Absorb multi-step inflectional / auxiliary / colloquial chain
        let fullSurf = headSurface;
        let lastMergedWasTe = false;
        while (j < morphemes.length) {
          const nx = morphemes[j];
          if (isSpaceMorpheme(nx) || isPunctMorpheme(nx)) break;
          const nxBase = morphemeBase(nx);
          const nxSurf = nx.surface_form;

          // Auxiliary verb suffixes: させる/せる/られる/れる
          if (nx.pos === '動詞' && nx.pos_detail_1 === '接尾' && /^(れる|られる|せる|させる)$/.test(nxBase)) {
            fullSurf += nxSurf;
            surfRead += morphemeRead(nx);
            lastMergedWasTe = false;
            j++;
            continue;
          }

          // Standard 助動詞 (ます, た, ない, ぬ, ん, たい, う, よう, まい, etc.)
          if (nx.pos === '助動詞') {
            // Stop before standalone copula です/だ/でした/だった after plain finite forms EXCEPT たい+です? Keep です separate from plain verbs/adjs (e.g. 寒い + です -> 寒い | です), EXCEPT たら/だら (which IPADIC tags as 助動詞 だ/た) and なきゃ/なくちゃ!
            if ((nxBase === 'です' || nxBase === 'だ') && !/^(たら|だら|ちゃ|じゃ)$/.test(nxSurf)) {
              break;
            }
            fullSurf += nxSurf;
            surfRead += morphemeRead(nx);
            lastMergedWasTe = /^(て|で)$/.test(nxSurf);
            j++;
            continue;
          }

          // Connective particles integral to verb/adj inflection: て, で, ば, たら, だら, ちゃ, じゃ, ても, でも
          if (nx.pos === '助詞' && nx.pos_detail_1 === '接続助詞') {
            if (/^(て|で|ば|たら|だら|ちゃ|じゃ)$/.test(nxSurf)) {
              // Special case: 聴いて + も -> merge ても when followed by nothing or particle? Actually 聴いても: 聴い + て + も (も is 係助詞). Absorb て/で/ば/たら/だら/ちゃ/じゃ.
              fullSurf += nxSurf;
              surfRead += morphemeRead(nx);
              lastMergedWasTe = /^(て|で)$/.test(nxSurf);
              j++;
              continue;
            }
            break;
          }

          // Colloquial non-independent auxiliary verbs: てる/でる/いる/ちゃう/じゃう/とく/どく
          // e.g. 待っ + てる, 忘れ + ちゃっ + た, 飲ん + じゃっ + た, 食べ + とこ + う, 降っ + て + い + た
          if (nx.pos === '動詞' && nx.pos_detail_1 === '非自立' && MERGE_NON_INDEP_VERBS.has(nxBase)) {
            // Only merge いる after て/で; merge てる/ちゃう/じゃう/とく directly after verb stem or て/で
            if (nxBase === 'いる' && !lastMergedWasTe) break;
            fullSurf += nxSurf;
            surfRead += morphemeRead(nx);
            lastMergedWasTe = false;
            j++;
            continue;
          }

          // Also handle `て + た` (colloquial ていた contraction, e.g. 信じてた: 信じ + て + た -> た is 助動詞 already handled above!)
          // Also handle `聴い + て + も` (も is 係助詞 immediately after て/で)
          if (lastMergedWasTe && nx.pos === '助詞' && nxSurf === 'も') {
            fullSurf += nxSurf;
            surfRead += morphemeRead(nx);
            lastMergedWasTe = false;
            j++;
            continue;
          }

          // Suffix そう (appearance: 切れそう, 美味しそう) & すぎる (食べすぎる)
          if (nx.pos === '名詞' && nx.pos_detail_1 === '接尾' && nxSurf === 'そう') {
            fullSurf += nxSurf;
            surfRead += morphemeRead(nx);
            lastMergedWasTe = false;
            j++;
            continue;
          }

          // Auxiliary adjective ない (e.g. たくない -> た + く + ない)
          if (nx.pos === '形容詞' && nx.pos_detail_1 === '非自立' && nxBase === 'ない') {
            fullSurf += nxSurf;
            surfRead += morphemeRead(nx);
            lastMergedWasTe = false;
            j++;
            continue;
          }

          // Colloquial なきゃ / なくちゃ (IPADIC sometimes tags なきゃ as 助詞/連語 or 助動詞)
          if (/^(なきゃ|なくちゃ|ちゃ|じゃ)$/.test(nxSurf)) {
            fullSurf += nxSurf;
            surfRead += morphemeRead(nx);
            lastMergedWasTe = false;
            j++;
            continue;
          }

          break;
        }

        // Canonicalize pure-kana verbs (e.g. いきました -> 行く, たべました -> 食べる, きた -> 来る)
        if (headPos === 'v' && RE_HIRA_ONLY.test(headBase) && KANA_VERB_CANON[headBase]) {
          // Only canonicalize `いく` -> `行く` when inflected or verb (never `生きる`), and `くる` -> `来る`
          const canon = KANA_VERB_CANON[headBase];
          headBase = canon.base;
          headRead = canon.reading;
        }

        const builtin = LF.lookup ? (LF.lookup(headBase, 'ja') || LF.lookup(headRead, 'ja')) : null;
        const builtinMatch = builtin && (!builtin.reading || kataToHira(builtin.reading) === headRead);
        tokens.push({
          surface: fullSurf,
          base: headBase,
          reading: headRead,
          surfaceReading: surfRead,
          meaning: builtinMatch ? builtin.meaning : '',
          pos: headPos,
          posFull: headPosFull,
          freq: builtinMatch ? builtin.freq : null,
          key: '',
          grammar: false,
          isWord: true,
          inflected: fullSurf !== headBase,
          space: pendingSpace,
          start: m.start,
          end: morphemes[j - 1].end
        });
        pendingSpace = false;
        i = j;
        continue;
      }

      // 3. Default single morpheme (nouns, adverbs, pronouns, particles, auxiliaries, etc.)
      const surf = m.surface_form;
      const base = morphemeBase(m);
      const read = deriveBaseReading(surf, base, morphemeRead(m));
      const surfRead = morphemeRead(m);
      const gram = isGrammarMorpheme(m) || m.pos === '接頭詞' || (m.pos === '名詞' && m.pos_detail_1 === '非自立' && /^(ん|の|こと|もの|よう|ため|ところ)$/.test(surf) && surf === 'ん');
      const builtin = !gram && LF.lookup ? LF.lookup(base, 'ja') : null;
      const builtinMatchesRead = builtin && (!builtin.reading || !read || kataToHira(builtin.reading) === read);

      tokens.push({
        surface: surf,
        base: base,
        reading: gram ? '' : read,
        surfaceReading: surfRead,
        meaning: builtinMatchesRead ? builtin.meaning : '',
        pos: shortPos(m.pos, m.pos_detail_1),
        posFull: m.pos,
        freq: builtinMatchesRead ? builtin.freq : null,
        key: '',
        grammar: gram,
        isWord: true,
        inflected: surf !== base,
        space: pendingSpace,
        start: m.start,
        end: m.end
      });
      pendingSpace = false;
      i++;
    }

    // Step 4: Contextual homograph disambiguation
    for (let idx = 0; idx < tokens.length; idx++) {
      const tok = tokens[idx];
      if (!tok.isWord || tok.grammar) continue;
      for (let r = 0; r < HOMOGRAPH_RULES.length; r++) {
        if (tok.base === HOMOGRAPH_RULES[r].base) {
          const patch = HOMOGRAPH_RULES[r].check(tok, idx, tokens, text);
          if (patch) {
            if (patch.reading) {
              if (!tok.inflected) tok.surfaceReading = patch.reading;
              tok.reading = patch.reading;
            }
            if (patch.base) tok.base = patch.base;
          }
          break;
        }
      }
    }

    // Step 5: Strict character-preservation sanity check (ignoring whitespace normalized into `space`)
    const expectedNoWs = text.replace(/\s+/g, '');
    const actualNoWs = tokens.map((t) => t.surface).join('');
    if (actualNoWs !== expectedNoWs) {
      // Defensive fallback: never drop or duplicate characters
      return [{
        surface: text,
        base: text,
        reading: '',
        surfaceReading: '',
        meaning: '',
        pos: '',
        posFull: 'UNKNOWN',
        freq: null,
        key: '',
        grammar: false,
        isWord: true,
        space: false,
        start: 0,
        end: text.length
      }];
    }

    return tokens;
  }

  /* ------------------------------------------------ Public Analyzer API --- */
  const LINE_CACHE = new Map();
  const MAX_CACHE = 2000;

  const A = (LF.jaAnalyzer = LF.jaAnalyzer || {});
  A.kataToHira = kataToHira;
  A.deriveBaseReading = deriveBaseReading;

  A.clearCache = function () {
    LINE_CACHE.clear();
  };

  A.analyzeLineSync = function (text, dictSet) {
    const s = String(text == null ? '' : text);
    if (!s) return [];
    if (!LF.kuromoji || !LF.kuromoji.isReady()) return null;
    if (!dictSet && LINE_CACHE.has(s)) {
      return LINE_CACHE.get(s).map((t) => Object.assign({}, t));
    }
    const morphemes = LF.kuromoji.tokenizeSync(s);
    if (!morphemes) return null;
    const tokens = buildLearnerTokens(s, morphemes, dictSet);
    if (!dictSet) {
      if (LINE_CACHE.size >= MAX_CACHE) LINE_CACHE.clear();
      LINE_CACHE.set(s, tokens);
    }
    return tokens.map((t) => Object.assign({}, t));
  };

  /* Async batch analyzer: loads Kuromoji on demand, links with imported Yomitan
     dictionaries (single batched IDB check for compounds + frequencies), and caches. */
  A.analyzeLines = async function (texts, opts) {
    const list = Array.isArray(texts) ? texts : [texts];
    if (!list.length) return [];
    const o = opts || {};
    const useYomitan = o.useYomitan !== false && LF.dict && typeof LF.dict.batchHasTerms === 'function';

    const eng = await LF.kuromoji.load(o);
    const results = new Array(list.length);
    const uncachedIndices = [];
    const rawByIdx = new Map();
    const allCompCands = new Set();

    for (let idx = 0; idx < list.length; idx++) {
      const s = String(list[idx] == null ? '' : list[idx]);
      if (!s) {
        results[idx] = [];
        continue;
      }
      if (!o.noCache && LINE_CACHE.has(s)) {
        results[idx] = LINE_CACHE.get(s).map((t) => Object.assign({}, t));
        continue;
      }
      const morphs = eng.tokenize(s);
      rawByIdx.set(idx, { text: s, morphs: morphs });
      uncachedIndices.push(idx);
      if (useYomitan) {
        const cands = collectCompoundCandidates(morphs);
        for (let k = 0; k < cands.length; k++) allCompCands.add(cands[k]);
      }
    }

    let dictSet = null;
    if (useYomitan && allCompCands.size) {
      try {
        dictSet = await LF.dict.batchHasTerms(Array.from(allCompCands));
      } catch (e) {
        dictSet = null;
      }
    }

    const allWordTokens = [];
    for (let u = 0; u < uncachedIndices.length; u++) {
      const idx = uncachedIndices[u];
      const item = rawByIdx.get(idx);
      const toks = buildLearnerTokens(item.text, item.morphs, dictSet);
      results[idx] = toks;
      for (let k = 0; k < toks.length; k++) {
        if (toks[k].isWord && !toks[k].grammar) allWordTokens.push(toks[k]);
      }
    }

    // Batch-enrich frequencies from imported Yomitan frequency dictionaries in 1 IDB transaction
    if (o.enrichFreq !== false && allWordTokens.length) {
      try {
        if (LF.dict && typeof LF.dict.batchFrequencies === 'function') {
          const uniq = new Map();
          for (let k = 0; k < allWordTokens.length; k++) {
            const t = allWordTokens[k];
            const term = t.base || t.surface;
            const r = t.reading || '';
            const key = term + '|' + r;
            if (!uniq.has(key)) uniq.set(key, { term: term, reading: r, tokens: [] });
            uniq.get(key).tokens.push(t);
          }
          const items = Array.from(uniq.values());
          const freqMap = await LF.dict.batchFrequencies(items.map((x) => ({ term: x.term, reading: x.reading })));
          for (let k = 0; k < items.length; k++) {
            const f = freqMap.get(items[k].term + '|' + items[k].reading);
            if (f && typeof f.rank === 'number' && isFinite(f.rank)) {
              for (let m = 0; m < items[k].tokens.length; m++) {
                items[k].tokens[m].freq = f.rank;
              }
            }
          }
        } else if (LF.enrichFrequencies) {
          await LF.enrichFrequencies(allWordTokens);
        }
      } catch (e) {
        /* ignore frequency enrichment errors */
      }
    }

    // Store in LRU cache
    if (!o.noCache) {
      for (let u = 0; u < uncachedIndices.length; u++) {
        const idx = uncachedIndices[u];
        const s = String(list[idx]);
        if (LINE_CACHE.size >= MAX_CACHE) LINE_CACHE.clear();
        LINE_CACHE.set(s, results[idx].map((t) => Object.assign({}, t)));
      }
    }

    return results;
  };

  A.analyzeLine = async function (text, opts) {
    const res = await A.analyzeLines([text], opts);
    return res[0] || [];
  };
})(typeof window !== 'undefined' ? window : globalThis);
