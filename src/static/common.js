// Shared helpers for every tool page. Loaded before the tool's own app.js.
'use strict';

const LANG = document.documentElement.lang === 'cs' ? 'cs' : 'en';

// Runtime strings: every "js.*" key from the tool's strings.json, rendered by build.py
// into <script type="application/json" id="i18n">. t('js.foo', {n: 3}) replaces {n}.
const I18N = (() => { try { return JSON.parse(document.getElementById('i18n').textContent); } catch { return {}; } })();
function t(key, vars) {
  let s = I18N[key];
  if (s === undefined) { console.warn('missing string', key); return key; }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Theme toggle
(() => {
  const b = document.getElementById('theme');
  if (!b) return;
  b.onclick = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('tools-theme', root.dataset.theme); } catch {}
  };
})();

// Remember the chosen language so "/" sends you back to it.
document.querySelectorAll('.lang a').forEach(a => a.addEventListener('click', () => {
  document.cookie = 'lang=' + a.hreflang + '; path=/; max-age=31536000; samesite=lax';
}));

// ---- numbers ---------------------------------------------------------------

const SI = { p: -12, n: -9, u: -6, 'µ': -6, 'μ': -6, m: -3, '': 0, k: 3, K: 3, M: 6, G: 9 };

// Parse "4k7", "4,7k", "100n", "2.2u", "1M", "0.5 m", "1e-6", "10 kΩ". Returns NaN on garbage.
// "R" works as a decimal point too (4R7 = 4.7). Units after the prefix are ignored.
function parseSI(str) {
  if (typeof str === 'number') return str;
  let s = String(str).trim().replace(/\s+/g, '').replace(',', '.');
  if (!s) return NaN;
  let m = s.match(/^([+-]?\d*)([pnuµμmkKMGR])(\d+)[a-zA-ZΩ°%]*$/);
  if (m && m[1] !== '' && m[1] !== '-' && m[1] !== '+') {
    const exp = m[2] === 'R' ? 0 : SI[m[2]];
    return parseFloat(m[1] + '.' + m[3]) * 10 ** exp;
  }
  m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([pnuµμmkKMG]?)([a-zA-ZΩ°%]*)$/i);
  if (!m) return NaN;
  // Note: "1mm" reads as 1 milli-m. Put units outside the input (.num <i>) so users type bare numbers.
  return parseFloat(m[1]) * 10 ** SI[m[2]];
}

// Format with an SI prefix: formatSI(4700, 'Ω') -> "4.7 kΩ". digits = significant digits.
function formatSI(v, unit = '', digits = 3) {
  if (!isFinite(v)) return '–';
  if (v === 0) return '0 ' + unit;
  const prefixes = ['p', 'n', 'µ', 'm', '', 'k', 'M', 'G'];
  let e = Math.floor(Math.log10(Math.abs(v)) / 3);
  e = Math.max(-4, Math.min(3, e));
  let n = v / 10 ** (e * 3);
  let s = fmt(n, digits);
  // rounding can push 999.7 to 1000
  if (Math.abs(parseFloat(s.replace(',', '.'))) >= 1000 && e < 3) { e++; s = fmt(v / 10 ** (e * 3), digits); }
  return s + ' ' + prefixes[e + 4] + unit;
}

// Number with `digits` significant digits, trailing zeros trimmed, decimal comma in Czech.
function fmt(v, digits = 3) {
  if (!isFinite(v)) return '–';
  let s = Number(v.toPrecision(digits)).toString();
  if (/e/.test(s)) s = Number(v.toPrecision(digits)).toLocaleString('en', { maximumFractionDigits: 20, useGrouping: false });
  return LANG === 'cs' ? s.replace('.', ',') : s;
}

// Fixed decimals, decimal comma in Czech.
function fixed(v, decimals = 2) {
  if (!isFinite(v)) return '–';
  const s = v.toFixed(decimals);
  return LANG === 'cs' ? s.replace('.', ',') : s;
}

// ---- E-series ---------------------------------------------------------------

const E_SERIES = {
  E3: [1.0, 2.2, 4.7],
  E6: [1.0, 1.5, 2.2, 3.3, 4.7, 6.8],
  E12: [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2],
  E24: [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1],
  E48: [1.00, 1.05, 1.10, 1.15, 1.21, 1.27, 1.33, 1.40, 1.47, 1.54, 1.62, 1.69, 1.78, 1.87, 1.96, 2.05, 2.15, 2.26, 2.37, 2.49, 2.61, 2.74, 2.87, 3.01, 3.16, 3.32, 3.48, 3.65, 3.83, 4.02, 4.22, 4.42, 4.64, 4.87, 5.11, 5.36, 5.62, 5.90, 6.19, 6.49, 6.81, 7.15, 7.50, 7.87, 8.25, 8.66, 9.09, 9.53],
  E96: [1.00, 1.02, 1.05, 1.07, 1.10, 1.13, 1.15, 1.18, 1.21, 1.24, 1.27, 1.30, 1.33, 1.37, 1.40, 1.43, 1.47, 1.50, 1.54, 1.58, 1.62, 1.65, 1.69, 1.74, 1.78, 1.82, 1.87, 1.91, 1.96, 2.00, 2.05, 2.10, 2.15, 2.21, 2.26, 2.32, 2.37, 2.43, 2.49, 2.55, 2.61, 2.67, 2.74, 2.80, 2.87, 2.94, 3.01, 3.09, 3.16, 3.24, 3.32, 3.40, 3.48, 3.57, 3.65, 3.74, 3.83, 3.92, 4.02, 4.12, 4.22, 4.32, 4.42, 4.53, 4.64, 4.75, 4.87, 4.99, 5.11, 5.23, 5.36, 5.49, 5.62, 5.76, 5.90, 6.04, 6.19, 6.34, 6.49, 6.65, 6.81, 6.98, 7.15, 7.32, 7.50, 7.68, 7.87, 8.06, 8.25, 8.45, 8.66, 8.87, 9.09, 9.31, 9.53, 9.76],
};

// Standard value from an E-series. mode: 'nearest' (by ratio), 'up' (>= v) or 'down' (<= v).
function nearestE(v, series = 'E24', mode = 'nearest') {
  if (!(v > 0) || !isFinite(v)) return NaN;
  const list = E_SERIES[series];
  const dec = Math.floor(Math.log10(v));
  const cands = [];
  for (const d of [dec - 1, dec, dec + 1]) for (const b of list) cands.push(+(b * 10 ** d).toPrecision(3));
  const eps = 1e-9;
  if (mode === 'up') return cands.filter(c => c >= v * (1 - eps)).reduce((a, b) => Math.min(a, b), Infinity);
  if (mode === 'down') return cands.filter(c => c <= v * (1 + eps)).reduce((a, b) => Math.max(a, b), 0);
  return cands.reduce((best, c) => (Math.abs(Math.log(c / v)) < Math.abs(Math.log(best / v)) ? c : best));
}

// Read a value input: returns the parsed number or NaN, and marks the input red when invalid.
// opts.min / opts.max (inclusive), opts.allowEmpty.
function readNum(el, opts = {}) {
  const raw = el.value.trim();
  if (!raw) { el.classList.toggle('bad', !opts.allowEmpty); return NaN; }
  const v = parseSI(raw);
  const bad = !isFinite(v) || (opts.min !== undefined && v < opts.min) || (opts.max !== undefined && v > opts.max);
  el.classList.toggle('bad', bad);
  return bad ? NaN : v;
}

// Segmented control / tabs: <div class="seg" id="x"><button data-v="a" class="on">
// Calls onChange(value). Returns { get(), set(v) }.
function seg(el, onChange) {
  if (typeof el === 'string') el = document.getElementById(el);
  const btns = [...el.querySelectorAll('button[data-v]')];
  const api = {
    get: () => (btns.find(b => b.classList.contains('on')) || btns[0]).dataset.v,
    set(v) { btns.forEach(b => b.classList.toggle('on', b.dataset.v === v)); },
  };
  btns.forEach(b => b.addEventListener('click', () => { api.set(b.dataset.v); onChange && onChange(b.dataset.v); }));
  return api;
}

// Save/restore form state in the URL hash so a calculation can be shared as a link.
// fields: array of element ids. Call restoreHash(fields) on load and saveHash(fields) on change.
function saveHash(fields, extra = {}) {
  const p = new URLSearchParams();
  for (const id of fields) {
    const el = document.getElementById(id);
    if (!el) continue;
    const v = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value;
    if (v !== '') p.set(id, v);
  }
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== '') p.set(k, v);
  history.replaceState(null, '', '#' + p.toString());
}
function restoreHash(fields) {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const id of fields) {
    const el = document.getElementById(id);
    if (!el || !p.has(id)) continue;
    if (el.type === 'checkbox') el.checked = p.get(id) === '1';
    else el.value = p.get(id);
  }
  return p;
}

// ---- text and files ---------------------------------------------------------

const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hexBytes = (bytes, sep = '') => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(sep);

// "48 65 6c", "0x48, 0x65" or "48656c" -> Uint8Array, null when it is not hex.
function parseHex(str) {
  const parts = str.replace(/0x/gi, ' ').split(/[\s,;:{}]+/).filter(Boolean).map(p => (p.length === 1 ? '0' + p : p));
  if (parts.some(p => /[^0-9a-f]/i.test(p) || p.length % 2)) return null;
  return Uint8Array.from(parts.join('').match(/../g) || [], h => parseInt(h, 16));
}

// <button data-copy="id"> copies the text or value of #id.
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  const el = document.getElementById(b.dataset.copy);
  try { await navigator.clipboard.writeText(el.value ?? el.textContent); } catch { return; }
  b.classList.add('done');
  setTimeout(() => b.classList.remove('done'), 900);
});

// Save text or bytes as a file.
function download(name, data, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// <label class="drop"> with a file input inside: click, drop or paste a file -> onFile(file).
function dropZone(el, onFile) {
  const input = el.querySelector('input[type=file]');
  input.addEventListener('change', () => { if (input.files[0]) onFile(input.files[0]); input.value = ''; });
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); });
  document.addEventListener('paste', e => { const f = e.clipboardData.files[0]; if (f && el.offsetParent) { e.preventDefault(); onFile(f); } });
}
