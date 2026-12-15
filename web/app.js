'use strict';
qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

// runtime strings: "js.*" keys rendered by build.py into <script id="i18n">
const I18N = (() => { try { return JSON.parse(document.getElementById('i18n').textContent); } catch { return {}; } })();
function t(key, vars) {
  let s = I18N['js.' + key];
  if (s === undefined) { console.warn('missing string', key); return key; }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}

const $ = id => document.getElementById(id);
const val = id => $(id).value.trim();
const S = { type: 'text', paystd: 'spd', ecc: 'M', dots: 'square', eyeo: 'square', eyei: 'square', cappos: 'bottom' };
let last = null; // last good render
let FONT = null; // caption glyph table

/* ---------------- payloads ---------------- */

const escWifi = s => s.replace(/([\;,:"])/g, '\\$1');
const escVcard = s => s.replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
const ascii = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

function mod97(digits) {
  let r = 0;
  for (let i = 0; i < digits.length; i += 7) r = +(r + digits.slice(i, i + 7)) % 97;
  return r;
}
const ibanDigits = s => s.replace(/[A-Z]/g, c => c.charCodeAt(0) - 55);
const ibanOk = iban => mod97(ibanDigits(iban.slice(4) + iban.slice(0, 4))) === 1;
const czMod11 = s => [...s.padStart(10, '0')].reduce((a, d, i) => a + d * [6, 3, 7, 9, 10, 5, 8, 4, 2, 1][i], 0) % 11 === 0;

// Czech account (prefix-number/bank) or any IBAN -> { iban, err }
function parseAccount(raw) {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  if (!s) return { err: t('err.acc_empty') };
  if (/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s))
    return ibanOk(s) ? { iban: s } : { iban: s, err: t('err.iban') };
  const m = s.match(/^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/);
  if (!m) return { err: t('err.acc_format') };
  const [, pre = '', num, bank] = m;
  const bban = bank + pre.padStart(6, '0') + num.padStart(10, '0');
  const check = String(98 - mod97(ibanDigits(bban + 'CZ00'))).padStart(2, '0');
  const iban = 'CZ' + check + bban;
  if ((pre && !czMod11(pre)) || !czMod11(num)) return { iban, err: t('err.mod11') };
  return { iban };
}
const groupIban = s => s.replace(/(.{4})/g, '$1 ').trim();

function parseAmount() {
  const s = val('pay_am').replace(/\s/g, '').replace(',', '.');
  if (!s) return { am: null };
  const n = Number(s);
  if (!isFinite(n) || n <= 0 || n > 9999999.99) return { err: t('err.amount') };
  return { am: n.toFixed(2) };
}

function payPayload() {
  const acc = parseAccount(val('pay_acc'));
  const hint = $('pay_acc_hint');
  hint.textContent = acc.iban ? groupIban(acc.iban) + (acc.err ? '  ✕ ' + acc.err : '  ✓') : (val('pay_acc') ? acc.err : '');
  hint.className = 'hint ' + (acc.err ? 'bad' : acc.iban ? 'ok' : '');
  if (!acc.iban || acc.err) throw new Error(acc.err);
  const { am, err } = parseAmount();
  if (err) throw new Error(err);
  const clean = (s, n) => ascii(s).replace(/\*/g, '').slice(0, n);

  if (S.paystd === 'epc') {
    const name = val('pay_rn');
    if (!name) throw new Error(t('err.sepa_name'));
    const lines = ['BCD', '002', '1', 'SCT', val('pay_bic').toUpperCase(), name.slice(0, 70), acc.iban,
      am ? 'EUR' + am : '', '', '', val('pay_msg').slice(0, 140)];
    while (lines[lines.length - 1] === '') lines.pop();
    return lines.join('\n');
  }

  const p = ['SPD', '1.0', 'ACC:' + acc.iban];
  if (am) p.push('AM:' + am);
  p.push('CC:' + $('pay_cc').value);
  const dt = val('pay_dt');
  if (dt) p.push('DT:' + dt.replace(/-/g, ''));
  for (const [id, key] of [['pay_vs', 'X-VS'], ['pay_ss', 'X-SS'], ['pay_ks', 'X-KS']]) {
    const d = val(id).replace(/\D/g, '').slice(0, 10);
    if (d) p.push(key + ':' + d);
  }
  if (val('pay_msg')) p.push('MSG:' + clean(val('pay_msg'), 60));
  if (val('pay_rn')) p.push('RN:' + clean(val('pay_rn'), 35));
  return p.join('*');
}

function payload() {
  switch (S.type) {
    case 'text': return $('text').value;
    case 'wifi': {
      if (!val('wifi_ssid')) throw new Error(t('err.ssid'));
      const sec = $('wifi_sec').value;
      return `WIFI:T:${sec};S:${escWifi(val('wifi_ssid'))};` +
        (sec !== 'nopass' ? `P:${escWifi($('wifi_pass').value)};` : '') +
        ($('wifi_hidden').checked ? 'H:true;' : '') + ';';
    }
    case 'contact': {
      const f = val('vc_first'), l = val('vc_last');
      const out = ['BEGIN:VCARD', 'VERSION:3.0', `N:${escVcard(l)};${escVcard(f)};;;`, `FN:${escVcard([f, l].filter(Boolean).join(' '))}`];
      for (const [id, key] of [['vc_org', 'ORG'], ['vc_title', 'TITLE'], ['vc_tel', 'TEL;TYPE=CELL'], ['vc_email', 'EMAIL'], ['vc_url', 'URL']])
        if (val(id)) out.push(`${key}:${escVcard(val(id))}`);
      if (val('vc_adr')) out.push(`ADR:;;${escVcard(val('vc_adr'))};;;;`);
      out.push('END:VCARD');
      if (!f && !l && out.length < 6) throw new Error(t('err.name'));
      return out.join('\n');
    }
    case 'email': {
      const q = [];
      if (val('em_sub')) q.push('subject=' + encodeURIComponent(val('em_sub')));
      if (val('em_body')) q.push('body=' + encodeURIComponent($('em_body').value));
      return 'mailto:' + val('em_to') + (q.length ? '?' + q.join('&') : '');
    }
    case 'sms': return `SMSTO:${val('sms_to').replace(/\s/g, '')}:${$('sms_body').value}`;
    case 'tel':
      if (!val('tel_no')) throw new Error(t('err.phone'));
      return 'tel:' + val('tel_no').replace(/[\s()-]/g, '');
    case 'geo': {
      const la = parseFloat(val('geo_lat').replace(',', '.')), lo = parseFloat(val('geo_lon').replace(',', '.'));
      if (!(Math.abs(la) <= 90 && Math.abs(lo) <= 180)) throw new Error(t('err.geo'));
      return `geo:${la},${lo}`;
    }
    case 'pay': return payPayload();
  }
}

/* ---------------- geometry ----------------
 * Everything is one path per color, built in module units and written
 * straight in output units (no transforms). All contours run clockwise and
 * never overlap or contain holes, so the same path fills correctly in a
 * canvas, a browser and KiCad's SVG importer.
 */

function Path(u, off) {
  const n = v => +((v + off) * u).toFixed(4), r = v => +(v * u).toFixed(4);
  let d = '';
  return {
    M: (x, y) => { d += `M${n(x)} ${n(y)}`; },
    L: (x, y) => { d += `L${n(x)} ${n(y)}`; },
    H: x => { d += `H${n(x)}`; },
    V: y => { d += `V${n(y)}`; },
    A: (rad, sweep, x, y) => { d += `A${r(rad)} ${r(rad)} 0 0 ${sweep} ${n(x)} ${n(y)}`; },
    Z: () => { d += 'Z'; },
    get d() { return d; },
  };
}

function rrect(p, x, y, w, h, [tl, tr, br, bl]) {
  p.M(x + tl, y); p.H(x + w - tr); if (tr) p.A(tr, 1, x + w, y + tr);
  p.V(y + h - br); if (br) p.A(br, 1, x + w - br, y + h);
  p.H(x + bl); if (bl) p.A(bl, 1, x, y + h - bl);
  p.V(y + tl); if (tl) p.A(tl, 1, x + tl, y);
  p.Z();
}
function circle(p, cx, cy, r) {
  p.M(cx - r, cy); p.A(r, 1, cx + r, cy); p.A(r, 1, cx - r, cy); p.Z();
}
function diamond(p, x, y, s) {
  p.M(x + s / 2, y); p.L(x + s, y + s / 2); p.L(x + s / 2, y + s); p.L(x, y + s / 2); p.Z();
}
// Square ring of outer size s, wall t, drawn as two hole-free halves.
function ring(p, x, y, s, [tl, tr, br, bl], t = 1) {
  const xi = x + t, yi = y + t, si = s - 2 * t, cy = y + s / 2;
  const [itl, itr, ibr, ibl] = [tl, tr, br, bl].map(r => Math.max(0, r - t));
  p.M(x, cy); p.V(y + tl); if (tl) p.A(tl, 1, x + tl, y);
  p.H(x + s - tr); if (tr) p.A(tr, 1, x + s, y + tr);
  p.V(cy); p.H(xi + si);
  p.V(yi + itr); if (itr) p.A(itr, 0, xi + si - itr, yi);
  p.H(xi + itl); if (itl) p.A(itl, 0, xi, yi + itl);
  p.V(cy); p.Z();
  p.M(x + s, cy); p.V(y + s - br); if (br) p.A(br, 1, x + s - br, y + s);
  p.H(x + bl); if (bl) p.A(bl, 1, x, y + s - bl);
  p.V(cy); p.H(xi);
  p.V(yi + si - ibl); if (ibl) p.A(ibl, 0, xi + ibl, yi + si);
  p.H(xi + si - ibr); if (ibr) p.A(ibr, 0, xi + si, yi + si - ibr);
  p.V(cy); p.Z();
}

const runs = (n, on, horiz, cb) => {
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) {
      if (!on(horiz ? b : a, horiz ? a : b)) continue;
      let e = b;
      while (e + 1 < n && on(horiz ? e + 1 : a, horiz ? a : e + 1)) e++;
      cb(horiz ? b : a, horiz ? a : b, e - b + 1);
      b = e;
    }
};

const DOTS = {
  square: (p, n, on) => runs(n, on, true, (x, y, len) => rrect(p, x, y, len, 1, [0, 0, 0, 0])),
  rounded: (p, n, on) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) {
      const l = !on(x - 1, y), r = !on(x + 1, y), t = !on(x, y - 1), b = !on(x, y + 1);
      rrect(p, x, y, 1, 1, [l && t, r && t, r && b, l && b].map(c => c ? 0.5 : 0));
    }
  },
  dots: (p, n, on) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) circle(p, x + .5, y + .5, .44); },
  gap: (p, n, on) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) rrect(p, x + .12, y + .12, .76, .76, [0, 0, 0, 0]); },
  soft: (p, n, on) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) rrect(p, x + .05, y + .05, .9, .9, [.28, .28, .28, .28]); },
  diamond: (p, n, on) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) diamond(p, x, y, 1); },
  hbars: (p, n, on) => runs(n, on, true, (x, y, len) => rrect(p, x + .04, y + .1, len - .08, .8, [.4, .4, .4, .4])),
  vbars: (p, n, on) => runs(n, on, false, (x, y, len) => rrect(p, x + .1, y + .04, .8, len - .08, [.4, .4, .4, .4])),
};

// corner radii for the 7x7 frame and 3x3 center; `k` = 0 top-left, 1 top-right, 2 bottom-left
const leaf = (R, k) => k === 0 ? [R, 0, R, 0] : [0, R, 0, R];
const pointy = (R, k) => [[R, R, 0, R], [R, R, R, 0], [R, 0, R, R]][k];
const EYE_O = {
  square: () => [0, 0, 0, 0],
  rounded: () => [2, 2, 2, 2],
  circle: () => [3.5, 3.5, 3.5, 3.5],
  leaf: k => leaf(3, k),
  pointy: k => pointy(3, k),
};
const EYE_I = {
  square: () => [0, 0, 0, 0],
  rounded: () => [.9, .9, .9, .9],
  circle: () => [1.5, 1.5, 1.5, 1.5],
  leaf: k => leaf(1.5, k),
  pointy: k => pointy(1.5, k),
  diamond: null,
};

function drawEye(p, x, y, k, o, i) {
  ring(p, x, y, 7, EYE_O[o](k));
  if (i === 'diamond') diamond(p, x + 1.6, y + 1.6, 3.8);
  else rrect(p, x + 2, y + 2, 3, 3, EYE_I[i](k));
}

function geometry(m, u, off) {
  const n = m.n;
  const finder = (x, y) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
  const on = (x, y) => x >= 0 && y >= 0 && x < n && y < n && m.dark(x, y) && !finder(x, y);
  const mod = Path(u, off), eye = Path(u, off);
  DOTS[S.dots](mod, n, on);
  [[0, 0], [n - 7, 0], [0, n - 7]].forEach(([x, y], k) => drawEye(eye, x, y, k, S.eyeo, S.eyei));
  return { mod: mod.d, eye: eye.d };
}

/* ---------------- caption ----------------
 * Text is drawn as a path from caption-font.json (generated by tools/build_caption_font.py,
 * also used by the API), so it looks the same in every export and needs no font in the SVG.
 */

const CAPTION_SIZE = 3; // text height in modules, shrinks to fit long text

// same layout as caption_layout in api/main.py, all in modules
function captionLayout(m, o) {
  const text = o.caption;
  if (!text || !FONT) return { band: 0, shift: 0, d: '' };
  const glyphs = [...text].map(c => FONT.glyphs[c]).filter(Boolean);
  const em = glyphs.reduce((a, g) => a + g[0], 0) / FONT.em;
  if (!em) return { band: 0, shift: 0, d: '' };
  const size = Math.min(CAPTION_SIZE, m.n / em), t = m.n + 2 * o.margin;
  const box = size * 1.4, gap = Math.max(o.margin, 1), band = box + gap, top = S.cappos === 'top';
  const k = size / FONT.em, y = (top ? gap : t) + box / 2 + size * FONT.cap / FONT.em / 2;
  let x = (t - em * size) / 2, d = '';
  for (const [adv, path] of glyphs) {
    d += path.replace(/(-?\d+) (-?\d+)/g, (_, a, b) => `${+(x + a * k).toFixed(3)} ${+(y + b * k).toFixed(3)}`);
    x += adv * k;
  }
  return { band, shift: top ? band : 0, d };
}

/* ---------------- QR ---------------- */

function matrix(text, ecc) {
  const mode = /^\d+$/.test(text) ? 'Numeric' : /^[0-9A-Z $%*+\-./:]+$/.test(text) ? 'Alphanumeric' : 'Byte';
  const qr = qrcode(0, ecc);
  qr.addData(text, mode);
  try { qr.make(); } catch { throw new Error(t('err.too_much')); }
  const n = qr.getModuleCount();
  return { n, dark: (x, y) => qr.isDark(y, x), version: (n - 17) / 4, mode };
}

/* ---------------- output ---------------- */

// typed value, clamped to the number input's own min/max
function num(id, def) {
  const e = $(id), v = parseFloat(e.value);
  return isFinite(v) ? Math.min(+e.max, Math.max(+e.min, v)) : def;
}

const opts = () => ({
  fg: $('fg').value, bg: $('bg').value,
  eye: $('eyelink').checked ? $('fg').value : $('eye').value,
  transp: $('transp').checked,
  size: num('size_n', 1024), margin: Math.round(num('margin_n', 4)), mm: num('mm_n', 20),
  caption: val('caption'),
});

function svgStd(m, o, sized) {
  const t = m.n + 2 * o.margin, g = geometry(m, 1, o.margin), c = captionLayout(m, o), h = +(t + c.band).toFixed(3);
  const paths = o.eye.toLowerCase() === o.fg.toLowerCase()
    ? `<path fill="${o.fg}" d="${g.mod}${g.eye}"/>`
    : `<path fill="${o.fg}" d="${g.mod}"/><path fill="${o.eye}" d="${g.eye}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${h}"${sized ? ` width="${o.size}" height="${Math.round(o.size * h / t)}"` : ''}>` +
    (o.transp ? '' : `<rect width="${t}" height="${h}" fill="${o.bg}"/>`) +
    (c.shift ? `<g transform="translate(0 ${+c.shift.toFixed(3)})">${paths}</g>` : paths) +
    (c.d ? `<path fill="${o.fg}" d="${c.d}"/>` : '') + '</svg>';
}

// KiCad: millimeters, one black path, no background/transforms/holes.
function svgKicad(m, o) {
  const t = m.n + 2 * o.margin, g = geometry(m, o.mm / t, o.margin);
  return `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${o.mm}mm" height="${o.mm}mm" viewBox="0 0 ${o.mm} ${o.mm}">\n` +
    `<path fill="#000000" fill-rule="nonzero" stroke="none" d="${g.mod}${g.eye}"/>\n</svg>\n`;
}

function raster(m, o, type) {
  const t = m.n + 2 * o.margin, ppm = Math.max(1, Math.round(o.size / t)), px = ppm * t;
  const g = geometry(m, 1, o.margin), cap = captionLayout(m, o);
  const c = document.createElement('canvas');
  c.width = px; c.height = Math.round(ppm * (t + cap.band));
  const ctx = c.getContext('2d');
  if (!o.transp || type === 'image/jpeg') { ctx.fillStyle = o.transp ? '#ffffff' : o.bg; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.scale(ppm, ppm);
  if (cap.d) { ctx.fillStyle = o.fg; ctx.fill(new Path2D(cap.d)); }
  ctx.translate(0, Math.round(cap.shift * ppm) / ppm);
  ctx.fillStyle = o.fg; ctx.fill(new Path2D(g.mod));
  ctx.fillStyle = o.eye; ctx.fill(new Path2D(g.eye));
  return new Promise(res => c.toBlob(res, type, 0.95));
}
const rasterPx = (m, o) => { const t = m.n + 2 * o.margin; return Math.max(1, Math.round(o.size / t)) * t; };

function lum(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
}

/* ---------------- render ---------------- */

function render() {
  const o = opts();
  $('fg_v').textContent = o.fg; $('bg_v').textContent = o.transp ? 'none' : o.bg; $('eye_v').textContent = o.eye;
  $('eye').closest('.sw').classList.toggle('off', $('eyelink').checked);
  $('bg').closest('.sw').classList.toggle('off', o.transp);
  if ($('eyelink').checked) $('eye').value = o.fg;

  let text;
  try {
    text = payload();
    if (!text) throw new Error(t('err.empty'));
    last = { m: matrix(text, S.ecc), text };
    $('err').hidden = true;
  } catch (e) {
    $('err').textContent = e.message; $('err').hidden = false;
  }
  $('payload').textContent = text ?? '';
  document.querySelectorAll('[data-dl], #copy').forEach(b => b.disabled = !last || !$('err').hidden);
  save();
  if (!last) { $('stage').innerHTML = ''; return; }

  const { m } = last, tm = m.n + 2 * o.margin, px = rasterPx(m, o), pitch = o.mm / tm;
  const capH = captionLayout(m, o).band;
  $('stage').style.aspectRatio = `${tm} / ${tm + capH}`;
  $('stage').innerHTML = svgStd(m, o, false);
  $('stage').classList.toggle('transp', o.transp);
  $('dimx').textContent = `${px} px · ${tm} mod`;
  $('dimy').textContent = capH ? `${Math.round(px * (tm + capH) / tm)} px` : `${o.mm} mm`;
  $('meta').innerHTML = [[t('meta.ver'), m.version], [t('meta.ecc'), S.ecc], [t('meta.mode'), t('mode.' + m.mode.toLowerCase())],
    [t('meta.size'), `${m.n}×${m.n}`], [t('meta.bytes'), new TextEncoder().encode(last.text).length], [t('meta.pitch'), pitch.toFixed(3) + ' mm']]
    .map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('');

  const bad = [...new Set(o.caption)].filter(c => FONT && !FONT.glyphs[c]).join('');
  $('cap_warn').hidden = !bad;
  $('cap_warn').textContent = t('warn.caption', { chars: bad });

  const mw = $('mmwarn');
  mw.hidden = pitch >= .4;
  mw.textContent = t('warn.pitch', { p: pitch.toFixed(2) });

  const bg = o.transp ? '#ffffff' : o.bg, lf = lum(o.fg), lb = lum(bg);
  const ratio = (Math.max(lf, lb) + .05) / (Math.min(lf, lb) + .05);
  const cw = $('contrast');
  cw.hidden = ratio >= 3 && lf < lb;
  cw.textContent = lf >= lb ? t('warn.inverted')
    : t('warn.contrast', { r: ratio.toFixed(1) });
}

/* ---------------- UI ---------------- */

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fname = ext => `qr-${S.type}${S.type === 'pay' ? '-' + S.paystd : ''}.${ext}`;

document.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => {
  if (!last) return;
  const o = opts(), k = b.dataset.dl;
  if (k === 'png') download(await raster(last.m, o, 'image/png'), fname('png'));
  if (k === 'jpg') download(await raster(last.m, o, 'image/jpeg'), fname('jpg'));
  if (k === 'svg') download(new Blob([svgStd(last.m, o, true)], { type: 'image/svg+xml' }), fname('svg'));
  if (k === 'kicad') download(new Blob([svgKicad(last.m, o)], { type: 'image/svg+xml' }), fname('kicad.svg').replace('.kicad.svg', '-kicad.svg'));
});

const copyLabel = $('copy').textContent;
$('copy').onclick = async () => {
  if (!last) return;
  const b = $('copy');
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': raster(last.m, opts(), 'image/png') })]);
    b.textContent = t('copied'); b.classList.add('done');
  } catch { b.textContent = t('failed'); }
  setTimeout(() => { b.textContent = copyLabel; b.classList.remove('done'); }, 1400);
};

function segmented(el, key, after) {
  el.querySelectorAll('button').forEach(b => b.onclick = () => {
    S[key] = b.dataset.v ?? b.dataset.type;
    sync(); after?.(); render();
  });
}
function sync() {
  document.querySelectorAll('#types button').forEach(b => b.classList.toggle('on', b.dataset.type === S.type));
  document.querySelectorAll('fieldset[data-for]').forEach(f => f.hidden = f.dataset.for !== S.type);
  for (const id of ['paystd', 'ecc', 'dots', 'eyeo', 'eyei', 'cappos'])
    $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === S[id]));
  const epc = S.paystd === 'epc';
  document.querySelectorAll('#f .spd').forEach(e => e.hidden = epc);
  document.querySelectorAll('#f .epc').forEach(e => e.hidden = !epc);
}

// style pickers with icons drawn by the real geometry code
const SAMPLE = ['1101', '1001', '1110', '0011'].map(r => [...r].map(Number));
function icon(build, vb) {
  const p = Path(1, 0); build(p);
  return `<svg viewBox="${vb}"><path fill="currentColor" d="${p.d}"/></svg>`;
}
function picks(id, items, draw, vb) {
  $(id).innerHTML = items.map(k => `<button type="button" data-v="${k}" title="${t('shape.' + k)}">${icon(p => draw(p, k), vb)}</button>`).join('');
}
picks('dots', Object.keys(DOTS), (p, k) => DOTS[k](p, 4, (x, y) => x >= 0 && y >= 0 && x < 4 && y < 4 && SAMPLE[y][x]), '-.2 -.2 4.4 4.4');
picks('eyeo', Object.keys(EYE_O), (p, k) => { ring(p, 0, 0, 7, EYE_O[k](0)); rrect(p, 2, 2, 3, 3, [0, 0, 0, 0]); }, '-.3 -.3 7.6 7.6');
picks('eyei', Object.keys(EYE_I), (p, k) => k === 'diamond' ? diamond(p, 0, 0, 3.8) : rrect(p, .4, .4, 3, 3, EYE_I[k](0)), '0 0 3.8 3.8');

const PRESETS = [['#141414', '#ffffff'], ['#0b2545', '#f2efe6'], ['#ff5a1f', '#ffffff'], ['#1d5c3a', '#eaf4ea'],
  ['#5b2a86', '#f5effb'], ['#b3123a', '#fff4f0'], ['#00576b', '#e6f6f8'], ['#3a3a3a', '#f4e04d']];
$('presets').innerHTML = PRESETS.map(([f, b]) =>
  `<button type="button" data-f="${f}" data-b="${b}" title="${f} / ${b}"></button>`).join('');
$('presets').querySelectorAll('button').forEach(b => {
  // set through CSSOM - inline style attributes are blocked by the CSP
  b.style.background = `linear-gradient(135deg, ${b.dataset.f} 50%, ${b.dataset.b} 50%)`;
  b.onclick = () => {
    $('fg').value = b.dataset.f; $('bg').value = b.dataset.b; $('transp').checked = false; render();
  };
});

// slider <-> typed number
for (const id of ['size', 'margin', 'mm']) {
  const r = $(id), n = $(id + '_n');
  r.addEventListener('input', () => { n.value = r.value; });
  n.addEventListener('input', () => { if (n.value !== '') r.value = n.value; });
}

$('theme').onclick = () => {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  const t = dark ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('qr-theme', t); } catch {}
};

// remember the chosen language so "/" sends you back to it
document.querySelectorAll('.lang a').forEach(a => a.addEventListener('click', () => {
  document.cookie = 'lang=' + a.hreflang + '; path=/; max-age=31536000; samesite=lax';
}));

segmented($('types'), 'type');
segmented($('paystd'), 'paystd');
segmented($('ecc'), 'ecc');
segmented($('dots'), 'dots');
segmented($('eyeo'), 'eyeo');
segmented($('eyei'), 'eyei');
segmented($('cappos'), 'cappos');

$('geo_paste').addEventListener('input', () => {
  const m = val('geo_paste').match(/(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (m) { $('geo_lat').value = m[1]; $('geo_lon').value = m[2]; }
});
$('eye').addEventListener('input', () => { $('eyelink').checked = false; });
$('f').addEventListener('submit', e => e.preventDefault());
$('f').addEventListener('input', render);
$('f').addEventListener('change', render);

/* ---------------- load from an existing QR (payment tab) ----------------
 * Everything stays on the device: BarcodeDetector when the browser has it, jsQR (lazy loaded) otherwise.
 */

const MAX_SIDE = 1600;
let jsQRp = null, detector;

function loadJsQR() {
  if (window.jsQR) return Promise.resolve();
  return jsQRp ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = '/jsqr.js?v=' + (document.querySelector('script[src*="app.js"]').src.split('?v=')[1] || '');
    s.onload = ok; s.onerror = () => { jsQRp = null; no(new Error('jsQR')); };
    document.head.appendChild(s);
  });
}

// canvas -> string or null
async function decodeCanvas(c) {
  if (detector === undefined) {
    try { detector = 'BarcodeDetector' in window ? new BarcodeDetector({ formats: ['qr_code'] }) : null; } catch { detector = null; }
  }
  if (detector) {
    try {
      const r = await detector.detect(c);
      if (r.length) return r[0].rawValue;
    } catch { /* fall back to jsQR */ }
  }
  await loadJsQR();
  const img = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
  return r ? r.data : null;
}

function drawTo(src, w, h, scale) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

async function decodeImage(blob) {
  const bmp = await createImageBitmap(blob);
  try {
    const big = Math.max(bmp.width, bmp.height);
    const scale = Math.min(1, MAX_SIDE / big);
    let text = await decodeCanvas(drawTo(bmp, bmp.width, bmp.height, scale));
    if (text === null && scale < 1 && big <= 8000) text = await decodeCanvas(drawTo(bmp, bmp.width, bmp.height, 1));
    return text;
  } finally { bmp.close?.(); }
}

// SPD / EPC text -> { std, fields } or null
function parsePayment(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0].trim() === 'BCD' && /^00[12]$/.test((lines[1] || '').trim())) {
    const am = (lines[7] || '').trim().match(/^EUR(\d+(?:\.\d+)?)$/);
    return { std: 'epc', fields: {
      pay_bic: (lines[4] || '').trim(), pay_rn: (lines[5] || '').trim(),
      pay_acc: groupIban((lines[6] || '').replace(/\s/g, '').toUpperCase()),
      pay_am: am ? am[1] : '', pay_msg: (lines[10] || '').trim() || (lines[9] || '').trim(),
    } };
  }
  if (!/^SPD\*\d+\.\d+\*/.test(text.trim())) return null;
  const kv = {};
  for (const part of text.trim().split('*').slice(2)) {
    const i = part.indexOf(':');
    if (i > 0) kv[part.slice(0, i).toUpperCase()] = part.slice(i + 1);
  }
  const dec = v => { try { return decodeURIComponent(v ?? ''); } catch { return v ?? ''; } };
  const [iban, bic = ''] = (kv.ACC || '').toUpperCase().split('+');
  const dt = (kv.DT || '').match(/^(\d{4})(\d{2})(\d{2})$/);
  return { std: 'spd', fields: {
    pay_acc: czAccount(iban), pay_bic: bic, pay_am: kv.AM || '', pay_cc: kv.CC || 'CZK',
    pay_vs: kv['X-VS'] || '', pay_ks: kv['X-KS'] || '', pay_ss: kv['X-SS'] || '',
    pay_dt: dt ? `${dt[1]}-${dt[2]}-${dt[3]}` : '', pay_msg: dec(kv.MSG), pay_rn: dec(kv.RN),
  } };
}

// CZ IBAN -> prefix-number/bank (inverse of parseAccount), any other IBAN stays an IBAN
function czAccount(iban) {
  const m = iban.match(/^CZ\d{2}(\d{4})(\d{6})(\d{10})$/);
  if (!m) return groupIban(iban);
  const pre = m[2].replace(/^0+/, ''), num = m[3].replace(/^0+/, '').padStart(2, '0');
  return (pre ? pre + '-' : '') + num + '/' + m[1];
}

function loadMsg(kind, text) {
  $('load_err').hidden = kind !== 'err';
  $('load_ok').hidden = kind !== 'ok';
  (kind === 'err' ? $('load_err') : $('load_ok')).textContent = text;
}

function applyDecoded(text) {
  if (text === null) return loadMsg('err', t('load.none'));
  const p = parsePayment(text);
  if (!p) return loadMsg('err', t('load.not_payment', { text: text.length > 160 ? text.slice(0, 160) + '…' : text }));
  for (const id of ['pay_acc', 'pay_am', 'pay_vs', 'pay_ks', 'pay_ss', 'pay_dt', 'pay_rn', 'pay_bic', 'pay_msg']) $(id).value = '';
  const cc = p.fields.pay_cc;
  if (cc && ![...$('pay_cc').options].some(o => o.value === cc)) $('pay_cc').add(new Option(cc, cc));
  for (const [id, v] of Object.entries(p.fields)) if (v !== undefined) $(id).value = v;
  S.type = 'pay'; S.paystd = p.std;
  sync(); render();
  loadMsg('ok', t(p.std === 'epc' ? 'load.ok_epc' : 'load.ok_spd'));
}

async function loadBlob(blob) {
  loadMsg('ok', t('load.reading'));
  try { applyDecoded(await decodeImage(blob)); }
  catch { loadMsg('err', t('load.bad_image')); }
}

$('load_img').onclick = () => $('load_file').click();
$('load_file').onchange = () => {
  const f = $('load_file').files[0];
  $('load_file').value = '';
  if (f) loadBlob(f);
};
document.addEventListener('paste', e => {
  if (S.type !== 'pay') return;
  const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
  if (f) { e.preventDefault(); loadBlob(f); }
});

// camera
let stream = null, timer = null;
function camClose() {
  clearInterval(timer); timer = null;
  stream?.getTracks().forEach(tr => tr.stop());
  stream = null;
  $('cam_video').srcObject = null;
  $('cam').hidden = true;
}
$('cam_cancel').onclick = camClose;
$('cam').addEventListener('click', e => { if (e.target === $('cam')) camClose(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('cam').hidden) camClose(); });

$('load_cam').onclick = async () => {
  loadMsg('', '');
  if (!navigator.mediaDevices?.getUserMedia) return loadMsg('err', t('cam.unsupported'));
  $('cam_msg').textContent = t('cam.starting');
  $('cam').hidden = false;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch (e) {
    camClose();
    return loadMsg('err', t(e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'cam.none' : 'cam.denied'));
  }
  if ($('cam').hidden) { stream.getTracks().forEach(tr => tr.stop()); stream = null; return; } // cancelled meanwhile
  const v = $('cam_video');
  v.srcObject = stream;
  try { await v.play(); } catch { /* autoplay quirks, frames still arrive */ }
  $('cam_msg').textContent = t('cam.point');
  let busy = false;
  timer = setInterval(async () => {
    if (busy || !v.videoWidth) return;
    busy = true;
    try {
      const text = await decodeCanvas(drawTo(v, v.videoWidth, v.videoHeight, Math.min(1, 960 / v.videoWidth)));
      if (text !== null && stream) { camClose(); applyDecoded(text); }
    } catch { /* keep scanning */ }
    busy = false;
  }, 125);
};

/* ---------------- persistence ---------------- */

const KEY = 'qr.c2coder.eu';
function save() {
  const fields = {};
  document.querySelectorAll('#f [id]').forEach(e => {
    if (e.matches('input, select, textarea') && e.id !== 'geo_paste') fields[e.id] = e.type === 'checkbox' ? e.checked : e.value;
  });
  try { localStorage.setItem(KEY, JSON.stringify({ S, fields })); } catch {}
}
function load() {
  let st;
  try { st = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!st) return;
  Object.assign(S, st.S);
  for (const [id, v] of Object.entries(st.fields || {})) {
    const e = $(id);
    if (e) e.type === 'checkbox' ? (e.checked = v) : (e.value = v);
  }
  for (const id of ['size', 'margin', 'mm']) if (!(id + '_n' in (st.fields || {}))) $(id + '_n').value = $(id).value;
}

load();
sync();
render();
fetch('/caption-font.json').then(r => r.json()).then(f => { FONT = f; render(); });
