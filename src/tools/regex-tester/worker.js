// Runs the regex outside the page, so a slow pattern can be stopped.
'use strict';
self.onmessage = ({ data: { src, flags, text, rep } }) => {
  try {
    const re = new RegExp(src, flags), out = [];
    for (const m of text.matchAll(re)) {
      const names = Object.entries(m.groups || {});
      out.push({ at: m.index, s: m[0], g: m.slice(1), names });
      if (out.length >= 5000) break;
    }
    self.postMessage({ out, res: rep === '' ? null : text.replace(re, rep) });
  } catch (e) { self.postMessage({ error: e.message }); }
};
