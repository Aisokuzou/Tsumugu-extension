/* Which websites Tsumugu runs on besides YouTube. Each one is switched on by the person and
   needs Chrome's own permission; lf.sites remembers the choice, Chrome has the last word. */
(function (root) {
  'use strict';
  const KEY = 'lf.sites';
  const ALL = '<all_urls>';
  const sites = {
    ALL,
    /* 'https://example.com/*' for an ordinary web page, otherwise '' */
    patternFor(url) {
      try {
        const u = new URL(url);
        return /^https?:$/.test(u.protocol) ? u.protocol + '//' + u.hostname + '/*' : '';
      } catch (e) {
        return '';
      }
    },
    isYouTube: (url) => /^https?:\/\/([^/]+\.)?(youtube\.com|youtu\.be)\//.test(String(url || '')),
    allowed: (origins) => chrome.permissions.contains({ origins }).catch(() => false),
    async list() {
      const saved = (await chrome.storage.local.get(KEY))[KEY];
      const ok = [];
      for (const p of Array.isArray(saved) ? saved : []) if (await sites.allowed([p])) ok.push(p);
      return ok;
    },
    async remember(pattern) {
      const saved = (await chrome.storage.local.get(KEY))[KEY] || [];
      if (!saved.includes(pattern)) await chrome.storage.local.set({ [KEY]: saved.concat(pattern) });
    },
    /* Call straight from a click. The choice is saved without waiting, because Chrome may close
       the menu as soon as it asks. */
    add(pattern) {
      const asked = chrome.permissions.request({ origins: [pattern] });
      const saved = sites.remember(pattern);
      return Promise.all([asked.catch(() => false), saved]).then(([ok]) => ok);
    },
    async remove(pattern) {
      const saved = (await chrome.storage.local.get(KEY))[KEY] || [];
      await chrome.storage.local.set({ [KEY]: saved.filter((p) => p !== pattern) });
      await chrome.permissions.remove({ origins: [pattern] }).catch(() => false);
    }
  };
  root.LF = root.LF || {};
  root.LF.sites = sites;
})(typeof window !== 'undefined' ? window : globalThis);
