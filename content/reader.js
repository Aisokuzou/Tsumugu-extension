/* Tsumugu non-destructive on-demand Japanese web reader.
   - Zero host page innerHTML writes: wraps individual Text nodes in <span class="tsg-wrap">
     and restores the exact original Text nodes via parent.replaceChild(orig, wrap),
     preserving all host SPA state and DOM event listeners 100% intact.
   - Zero idle cost: does not call LF.load(), mount floating buttons, or poll on pages
     until explicitly activated (Alt+W, popup, context menu, or ?tsumugu=reader).
   - Uses Kuromoji + IPADIC + Yomitan dictionary engine for segmentation,
     surface furigana, word status underlines, and isolated Shadow DOM lookup cards. */
(function () {
  'use strict';
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) return;
  if (window.top !== window) return;
  if (!/^https?:$/.test(location.protocol)) return;
  if (window.__tsumuguReaderLoaded) return;
  window.__tsumuguReaderLoaded = true;

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION',
    'BUTTON', 'CODE', 'PRE', 'KBD', 'SAMP', 'SVG', 'CANVAS', 'IFRAME',
    'VIDEO', 'AUDIO', 'TIME', 'RUBY', 'RT', 'RP', 'HEAD', 'TITLE', 'META', 'LINK'
  ]);
  const BLOCK_SEL = 'p, li, blockquote, td, th, dd, dt, h1, h2, h3, h4, figcaption, article, section';
  const JA = /[\u3040-\u30ff\u3400-\u9fff]/;
  const KANJI = /[\u3400-\u9fff々〆ヵヶ]/;
  const MAX_NODES = 1200;
  const MAX_TOKENS = 15000;
  const BATCH_SIZE = 80;

  const S = {
    active: false,
    busy: false,
    gen: 0,
    wrapped: [], // Array<{ wrapper: HTMLSpanElement, original: Text }>
    tokens: 0,
    legend: null,
    lookupHost: null,
    lookupShadow: null,
    lookupLayer: null,
    lastLookup: null,
    hoverTimer: null,
    closeTimer: null,
    docListener: null,
    docTimer: null
  };

  function japaneseCount() {
    const text = (document.body && document.body.innerText || '').slice(0, 30000);
    const m = text.match(/[\u3040-\u30ff\u3400-\u9fff]/g);
    return m ? m.length : 0;
  }

  function blockOf(node) {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    return el && el.closest ? el.closest(BLOCK_SEL) : null;
  }

  function sentenceOf(node) {
    const block = blockOf(node);
    if (!block) return '';
    /* Strip <rt> furigana when extracting the host sentence */
    const clone = block.cloneNode(true);
    clone.querySelectorAll('rt, rp').forEach((n) => n.remove());
    return (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 260);
  }

  function allowed(node) {
    let el = node.parentElement;
    if (!el) return false;
    while (el && el !== document.body && el !== document.documentElement) {
      if (SKIP_TAGS.has(el.tagName)) return false;
      if (el.id === 'lf-root' || el.id === 'tsg-reader-root') return false;
      if (el.dataset && el.dataset.tsgWrap === '1') return false;
      if (el.classList && el.classList.contains('tsg-ui')) return false;
      if (el.isContentEditable) return false;
      if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false;
      if (el.tagName === 'NAV' || el.tagName === 'HEADER' || el.tagName === 'FOOTER' || el.tagName === 'FORM') return false;
      el = el.parentElement;
    }
    return true;
  }

  let cachedReaderCss = null;
  function isContextValid() {
    try { return typeof chrome !== 'undefined' && !!chrome.runtime && !!chrome.runtime.id; }
    catch (e) { return false; }
  }
  function applyReaderShadowCss(shadow, cssText) {
    if (!shadow || !cssText) return false;
    try {
      if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in shadow) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(cssText);
        shadow.adoptedStyleSheets = [sheet];
        return true;
      }
    } catch (e) {}
    try {
      const style = document.createElement('style');
      style.textContent = cssText;
      shadow.insertBefore(style, shadow.firstChild);
      return true;
    } catch (e) {
      return false;
    }
  }
  function loadReaderCssInto(shadow, host) {
    if (cachedReaderCss && applyReaderShadowCss(shadow, cachedReaderCss)) return;
    if (!isContextValid()) return;
    try {
      chrome.runtime.sendMessage({ type: 'lf-get-overlay-css' }, (res) => {
        if (!isContextValid() || chrome.runtime.lastError) return;
        if (res && res.ok && typeof res.css === 'string' && res.css.length > 0) {
          cachedReaderCss = res.css;
          applyReaderShadowCss(shadow, cachedReaderCss);
          return;
        }
        const cssUrl = chrome.runtime.getURL('content/overlay.css');
        if (cssUrl && cssUrl.startsWith('chrome-extension://' + chrome.runtime.id + '/')) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = cssUrl;
          link.addEventListener('error', () => {
            if (host && host.parentNode) host.parentNode.removeChild(host);
          });
          shadow.insertBefore(link, shadow.firstChild);
        }
      });
    } catch (e) {}
  }

  function ensureLookupRoot() {
    if (S.lookupHost && S.lookupHost.isConnected) return S.lookupLayer;
    if (!isContextValid()) return null;
    const stale = document.getElementById('tsg-reader-root');
    if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
    const host = document.createElement('div');
    host.id = 'tsg-reader-root';
    host.className = 'tsg-ui';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483001;pointer-events:none;';
    const shadow = host.attachShadow({ mode: 'open' });
    loadReaderCssInto(shadow, host);
    const wrap = document.createElement('div');
    wrap.className = 'lf-wrap';
    wrap.innerHTML = '<div class="lf-layer" id="tsg-layer"></div><div class="lf-toast" id="tsg-toast"></div>';
    shadow.appendChild(wrap);
    document.documentElement.appendChild(host);
    S.lookupHost = host;
    S.lookupShadow = shadow;
    S.lookupLayer = shadow.getElementById('tsg-layer');
    return S.lookupLayer;
  }

  function readerToast(msg) {
    ensureLookupRoot();
    const el = S.lookupShadow && S.lookupShadow.getElementById('tsg-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('is-on'), 2600);
  }

  function closeLookup() {
    if (S.docTimer) { clearTimeout(S.docTimer); S.docTimer = null; }
    if (S.docListener) { document.removeEventListener('mousedown', S.docListener, true); S.docListener = null; }
    if (S.lastLookup && S.lastLookup.card) S.lastLookup.card.remove();
    S.lastLookup = null;
  }

  function openLookup(tok, anchor, sticky) {
    if (!window.LF || !LF.ui) return;
    closeLookup();
    const layer = ensureLookupRoot();
    const sentence = sentenceOf(anchor);
    const card = LF.ui.lookup({
      token: tok,
      lang: 'ja',
      anchor: anchor,
      container: layer,
      sentence: sentence,
      translation: '',
      source: (document.title || location.hostname).slice(0, 80),
      toast: readerToast,
      onStatus: (st) => {
        syncTokenStatuses(tok.key, st);
      },
      onClose: () => {
        if (S.docTimer) { clearTimeout(S.docTimer); S.docTimer = null; }
        if (S.docListener) { document.removeEventListener('mousedown', S.docListener, true); S.docListener = null; }
        if (S.lastLookup && S.lastLookup.card === card) S.lastLookup = null;
      }
    });
    LF.ui.placeLookup(card, anchor, layer);
    S.lastLookup = { token: tok, card: card, sticky: !!sticky };
    card.addEventListener('mouseenter', () => clearTimeout(S.closeTimer));
    card.addEventListener('mouseleave', () => {
      if (S.lastLookup && !S.lastLookup.sticky) {
        S.closeTimer = setTimeout(() => { if (S.lastLookup && S.lastLookup.card === card) closeLookup(); }, 380);
      }
    });
    const onDoc = (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (card.contains(e.target) || path.includes(card)) return;
      closeLookup();
    };
    S.docListener = onDoc;
    S.docTimer = setTimeout(() => {
      S.docTimer = null;
      if (S.lastLookup && S.lastLookup.card === card) document.addEventListener('mousedown', onDoc, true);
    }, 0);
  }

  function syncDisplayClasses() {
    const s = (window.LF && LF.data && LF.data.settings) || {};
    const showUnder = !s.web || s.web.underline !== false;
    const showStatus = !s.display || s.display.marks !== false;
    const readMode = (s.display && s.display.furigana) || 'unknown';
    const root = document.documentElement;
    root.classList.toggle('tsg-no-underline', !showUnder || !showStatus);
    root.classList.remove('tsg-readings-none', 'tsg-readings-all', 'tsg-readings-hover', 'tsg-readings-unknown');
    root.classList.add('tsg-readings-' + (readMode === 'all' ? 'all' : readMode === 'hover' ? 'hover' : readMode === 'none' ? 'none' : 'unknown'));
    if (window.LF && LF.ui && LF.ui.applyStatusStyleVars) {
      LF.ui.applyStatusStyleVars(root, s);
    }
  }

  function buildTokenNode(tok) {
    if (!tok.isWord || tok.grammar) {
      return document.createTextNode(tok.surface);
    }
    const span = document.createElement('span');
    span.className = 'tsg-token';
    span.dataset.key = tok.key || '';
    span.dataset.status = tok.status || 'UNKNOWN';
    if (tok.tracked) span.dataset.tracked = '1';
    if (tok.key && window.LF && LF.hasCardFor && LF.hasCardFor(tok.key)) span.dataset.hasCard = '1';
    span._lfToken = tok;

    const surfRead = tok.surfaceReading || tok.reading || '';
    if (surfRead && surfRead !== tok.surface && KANJI.test(tok.surface)) {
      const ruby = document.createElement('ruby');
      ruby.className = 'tsg-ruby';
      ruby.appendChild(document.createTextNode(tok.surface));
      const rt = document.createElement('rt');
      rt.className = 'tsg-rt';
      rt.textContent = surfRead;
      ruby.appendChild(rt);
      span.appendChild(ruby);
    } else {
      span.textContent = tok.surface;
    }
    return span;
  }

  function collectEligibleTextNodes() {
    if (!document.body) return [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.nodeValue.length < 2) return NodeFilter.FILTER_REJECT;
        if (!JA.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        if (!allowed(node)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode() && nodes.length < MAX_NODES) {
      nodes.push(walker.currentNode);
    }
    return nodes;
  }

  async function annotateNodes(nodes, gen) {
    let addedTokens = 0;
    for (let i = 0; i < nodes.length; i += BATCH_SIZE) {
      if (!S.active || gen !== S.gen || S.tokens + addedTokens >= MAX_TOKENS) break;
      const chunk = nodes.slice(i, i + BATCH_SIZE).filter((n) => n && n.isConnected && n.parentNode);
      if (!chunk.length) continue;
      const texts = chunk.map((n) => n.nodeValue || '');
      let analyzed = null;
      if (LF.analyzeLines) {
        try { analyzed = await LF.analyzeLines(texts, 'ja'); } catch (e) {}
      }
      if (!S.active || gen !== S.gen) break;
      if (!analyzed || analyzed.length !== chunk.length) {
        analyzed = texts.map((t) => LF.line(t, 'ja'));
      }
      for (let j = 0; j < chunk.length; j++) {
        if (S.tokens + addedTokens >= MAX_TOKENS) break;
        const origNode = chunk[j];
        if (!origNode.isConnected || !origNode.parentNode) continue;
        /* Guard against host SPA mutating node text while Kuromoji ran */
        if (origNode.nodeValue !== texts[j]) continue;
        const toks = analyzed[j];
        if (!toks || !toks.some((t) => t.isWord && !t.grammar)) continue;

        const wrapper = document.createElement('span');
        wrapper.className = 'tsg-wrap';
        wrapper.dataset.tsgWrap = '1';
        let count = 0;
        for (let k = 0; k < toks.length; k++) {
          const t = toks[k];
          if (t.space) wrapper.appendChild(document.createTextNode(' '));
          wrapper.appendChild(buildTokenNode(t));
          if (t.isWord && !t.grammar) count++;
        }
        origNode.parentNode.replaceChild(wrapper, origNode);
        S.wrapped.push({ wrapper: wrapper, original: origNode });
        addedTokens += count;
      }
      S.tokens += addedTokens;
      addedTokens = 0;
      paintLegend();
    }
    return S.tokens;
  }

  function mountLegend() {
    if (S.legend && S.legend.isConnected) return;
    const bar = document.createElement('div');
    bar.className = 'tsg-ui tsg-legend';
    bar.innerHTML =
      '<span>' + LF.t('<b>紡</b> 网页日语阅读') + '</span>' +
      '<span class="tsg-legend__count" data-count>' + LF.t('分析中…') + '</span>' +
      '<span class="tsg-legend__hint">' + LF.t('点词查词 · 按 Alt+W 退出') + '</span>' +
      '<button type="button" class="tsg-legend__x" data-rescan title="' + LF.t('扫描新加载的内容') + '">' + LF.t('扫描新增') + '</button>' +
      '<button type="button" class="tsg-legend__x" data-off>' + LF.t('退出标注') + '</button>';
    document.documentElement.appendChild(bar);
    bar.querySelector('[data-off]').addEventListener('click', () => deactivate());
    bar.querySelector('[data-rescan]').addEventListener('click', () => rescan());
    S.legend = bar;
  }

  function paintLegend() {
    if (!S.legend) return;
    const n = S.legend.querySelector('[data-count]');
    if (n) n.textContent = S.busy ? LF.t('分析中… {0} 词', S.tokens) : LF.t('{0} 个词', S.tokens);
  }

  async function rescan() {
    if (!S.active || S.busy) return;
    S.busy = true;
    paintLegend();
    const nodes = collectEligibleTextNodes();
    await annotateNodes(nodes, S.gen);
    S.busy = false;
    paintLegend();
    readerToast(LF.t('已扫描新增内容，共 {0} 个可查词', S.tokens));
  }

  async function activate() {
    if (S.active || S.busy) return;
    if (!window.LF || !LF.load) return;
    await LF.load();
    if (LF.data.settings.web && LF.data.settings.web.readerEnabled === false) {
      readerToast(LF.t('已在设置中关闭网页标注功能'));
      return;
    }
    syncDisplayClasses();
    if (japaneseCount() < 30) {
      readerToast(LF.t('当前页面日语正文较少，换一篇日语文章试试'));
      return;
    }
    S.active = true;
    S.busy = true;
    S.gen++;
    const gen = S.gen;
    S.tokens = 0;
    mountLegend();
    paintLegend();

    const nodes = collectEligibleTextNodes();
    await annotateNodes(nodes, gen);
    if (gen !== S.gen) return;
    S.busy = false;
    paintLegend();
    readerToast(S.tokens ? LF.t('已无损标注 {0} 个日语词', S.tokens) : LF.t('未发现可标注的日语正文'));
  }

  function deactivate() {
    if (!S.active && !S.wrapped.length) return;
    S.active = false;
    S.busy = false;
    S.gen++;
    closeLookup();
    /* Lossless Text-node unwrap: NEVER touches parent.innerHTML, preserves all SPA state & listeners */
    for (let i = S.wrapped.length - 1; i >= 0; i--) {
      const rec = S.wrapped[i];
      try {
        if (rec.wrapper && rec.wrapper.parentNode) {
          rec.wrapper.parentNode.replaceChild(rec.original, rec.wrapper);
        }
      } catch (e) {}
    }
    S.wrapped = [];
    S.tokens = 0;
    if (S.legend) { S.legend.remove(); S.legend = null; }
    readerToast(LF.t('已无损恢复原网页'));
  }

  function toggle(force) {
    const want = force == null ? !S.active : !!force;
    if (want) return activate();
    deactivate();
    return Promise.resolve();
  }

  function syncTokenStatuses(onlyKey, newStatus) {
    if (!S.active || !window.LF) return;
    if (onlyKey) {
      const selector = '.tsg-token[data-key="' + CSS.escape(onlyKey) + '"]';
      document.querySelectorAll(selector).forEach((el) => {
        el.dataset.status = newStatus || LF.statusOf(onlyKey);
        if (el._lfToken) el._lfToken.status = el.dataset.status;
      });
      return;
    }
    document.querySelectorAll('.tsg-token').forEach((el) => {
      const k = el.dataset.key;
      const st = LF.statusOf(k);
      el.dataset.status = st;
      if (LF.isTracked && LF.isTracked(k)) el.dataset.tracked = '1';
      else delete el.dataset.tracked;
      if (LF.hasCardFor && LF.hasCardFor(k)) el.dataset.hasCard = '1';
      else delete el.dataset.hasCard;
      if (el._lfToken) el._lfToken.status = st;
    });
  }

  function tokenFromEvent(e) {
    const el = e.target && e.target.closest ? e.target.closest('.tsg-token') : null;
    if (!el || !el._lfToken) return null;
    const tok = Object.assign({}, el._lfToken, { status: LF.statusOf(el.dataset.key) });
    return { el: el, token: tok };
  }

  document.addEventListener('click', (e) => {
    if (!S.active) return;
    const hit = tokenFromEvent(e);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    openLookup(hit.token, hit.el, true);
  }, true);

  document.addEventListener('mouseover', (e) => {
    if (!S.active) return;
    if (!window.LF || !LF.data || !LF.data.settings || !LF.data.settings.web.hoverLookup) return;
    const hit = tokenFromEvent(e);
    if (!hit) return;
    clearTimeout(S.hoverTimer);
    clearTimeout(S.closeTimer);
    S.hoverTimer = setTimeout(() => {
      if (!S.lastLookup || !S.lastLookup.sticky) openLookup(hit.token, hit.el, false);
    }, 280);
  });

  document.addEventListener('mouseout', (e) => {
    if (!S.active) return;
    clearTimeout(S.hoverTimer);
    if (S.lastLookup && S.lastLookup.sticky) return;
    S.closeTimer = setTimeout(() => {
      if (S.lastLookup && !S.lastLookup.sticky) closeLookup();
    }, 380);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.lastLookup && S.lastLookup.card) {
      e.preventDefault();
      closeLookup();
      return;
    }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyW' || e.key === 'w' || e.key === 'W') {
      const tag = (e.target && e.target.tagName) || '';
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable)) return;
      e.preventDefault();
      toggle();
    }
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'lf-command' && (msg.command === 'reader-toggle' || msg.command === 'web-reader')) {
      toggle().then(() => sendResponse({ ok: true, active: S.active }));
      return true;
    }
  });

  window.addEventListener('lf-change', (e) => {
    if (!S.active || !e.detail) return;
    if (e.detail.what === 'language') {
      S.legend?.remove();
      mountLegend();
      paintLegend();
      return;
    }
    if (e.detail.what === 'settings') {
      syncDisplayClasses();
      return;
    }
    if (e.detail.what === 'statuses' || e.detail.what === 'cards') {
      syncTokenStatuses();
    }
  });

  /* Auto-activate only when explicitly requested by query parameter */
  if (/[?&]tsumugu=reader\b/.test(location.search)) {
    setTimeout(() => activate(), 450);
  }
})();
