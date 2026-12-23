// Parts library: packages (geometry + drawing) and the table of parts. No DOM.
// Unit = one hole pitch (2.54 mm), y down, pin 1 at (0,0), seen from the component side.
//
// Pin numbers follow KiCad symbols, so a KiCad netlist maps 1:1. Pinouts were taken from the KiCad 9
// libraries (which cite the datasheets) and, for modules missing there, from SparkFun-KiCad-Libraries
// and wokwi-boards. Check `src` links before changing one.
'use strict';

const Parts = (() => {
  const MM = 1 / 2.54;
  const r3 = n => Math.round(n * 1000) / 1000;
  const clamp = (v, lo, hi, d) => { v = parseInt(v, 10); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  const words = s => s.trim().split(/\s+/);

  // ---- values ----------------------------------------------------------------

  const MULT = { p: -12, n: -9, u: -6, µ: -6, μ: -6, m: -3, '': 0, R: 0, r: 0, k: 3, K: 3, M: 6, G: 9 };
  // "4k7", "4,7k", "220", "0R22", "100n", "2u2F", "10uH" -> number, NaN when unreadable
  function parseValue(str) {
    const s = String(str ?? '').trim().replace(/\s+/g, '').replace(',', '.').replace(/(Ω|ohms?|F|H)$/i, '');
    let m = s.match(/^(\d+)([pnuµμmRrkKMG])(\d+)$/);
    if (m) return parseFloat(m[1] + '.' + m[3]) * 10 ** MULT[m[2]];
    m = s.match(/^(\d+\.?\d*|\.\d+)([pnuµμmRrkKMG]?)$/);
    return m ? parseFloat(m[1]) * 10 ** MULT[m[2]] : NaN;
  }

  const BAND = ['#1b1b1b', '#7a4a22', '#d0312d', '#f07a12', '#f2c014', '#2e8f47', '#2160c4', '#7b3fa6', '#8e8e8e', '#f4f4ef'];
  const GOLD = '#c9a23a', SILVER = '#b8bec4';
  // colours of a 4-band (5 %) resistor, or 5-band (1 %) when two digits are not enough
  function bands(ohm) {
    if (ohm === 0) return [BAND[0]];
    if (!(ohm >= 0.1 && ohm < 1e10)) return null;
    for (const sig of [2, 3]) {
      let e = Math.floor(Math.log10(ohm) + 1e-9) - (sig - 1), m = Math.round(ohm / 10 ** e);
      if (m >= 10 ** sig) { m = Math.round(m / 10); e++; }
      if (Math.abs(m * 10 ** e - ohm) > ohm * 1e-6 && sig === 2) continue;
      if (e < -2 || e > 9) return null;
      return [...String(m)].map(d => BAND[d]).concat(e === -2 ? SILVER : e === -1 ? GOLD : BAND[e], sig === 2 ? GOLD : BAND[1]);
    }
  }

  // ---- drawing helpers ---------------------------------------------------------

  const rect = (c, x, y, w, h, rx = 0) => `<rect class="${c}" x="${r3(x)}" y="${r3(y)}" width="${r3(w)}" height="${r3(h)}"${rx ? ` rx="${rx}"` : ''}/>`;
  const circ = (c, x, y, r) => `<circle class="${c}" cx="${r3(x)}" cy="${r3(y)}" r="${r3(r)}"/>`;
  const line = (c, x1, y1, x2, y2) => `<line class="${c}" x1="${r3(x1)}" y1="${r3(y1)}" x2="${r3(x2)}" y2="${r3(y2)}"/>`;
  const plus = (x, y) => `<path class="plus" d="M${r3(x - .16)} ${y}h.32M${r3(x)} ${y - .16}v.32"/>`;
  const lead = (a, b) => line('lead', a, 0, b, 0);
  const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));

  // ---- packages ------------------------------------------------------------------
  // pins(p, s)  -> [{num, n, x, y}]           n = short name shown on the board
  // box(p, s)   -> [x0, y0, x1, y1]           body, used for selection and overlap checks
  // draw(p, s)  -> svg of the body
  // text(p, s)  -> [{k: 'ref'|'val'|'pin', x, y, s?, dir?, axis?, c?}]
  // pin         -> pad shape: round, square, post, small

  const two = (p, s) => (s.pn || ['1', '2']).map((n, i) => ({ num: String(i + 1), n, x: i * p.span, y: 0, quiet: !s.pn }));
  const strip = (n, names, dy = 0) => row(n, i => ({ num: String(i + 1), n: (names || [])[i] || '', x: i, y: dy }));
  // numbering like a DIP: down the left side, up the right side
  const dual = (L, R, w, nums) => [
    ...L.map((n, i) => ({ num: nums ? nums.l(i) : String(i + 1), n, x: 0, y: i })),
    ...R.map((n, i) => ({ num: nums ? nums.r(i) : String(L.length + R.length - i), n, x: w, y: i })),
  ];
  const mid = p => p.span / 2;
  const bodyText = p => [{ k: 'ref', x: mid(p), y: 0, axis: 1 }, { k: 'val', x: mid(p), y: -.8, axis: 1 }];
  // row positions of a two-row part with p.n pins per row
  const rowNames = (p, s) => s.names || p.labels || [];

  const PKG = {
    axial: {
      pins: two,
      box: (p, s) => p.span < 2 ? [-.46, -.46, 1.2, .46] : [-.3, -s.bw / 2, p.span + .3, s.bw / 2],
      draw(p, s) {
        if (p.span < 2) {   // standing up: seen from the end
          const b = s.style === 'res' ? bands(parseValue(p.value)) : null;
          return lead(0, 1) + circ('b-' + s.style, 0, 0, .46) + (b ? `<circle r=".28" fill="none" stroke="${b[0]}" stroke-width=".12"/>` : '');
        }
        const L = Math.min(s.bl, p.span - .6), x = (p.span - L) / 2, y = -s.bw / 2;
        let b = lead(0, p.span) + rect('b-' + s.style, x, y, L, s.bw, s.style === 'res' ? .3 : s.style === 'ind' ? .4 : .08);
        if (s.style === 'res') {
          const c = bands(parseValue(p.value)), at = c && (c.length === 5 ? [.2, .33, .46, .59, .82] : c.length === 4 ? [.24, .38, .52, .8] : [.5]);
          if (c) c.forEach((col, i) => { b += `<rect x="${r3(x + L * at[i] - .07)}" y="${r3(y)}" width=".14" height="${s.bw}" fill="${col}"/>`; });
        }
        if (s.style === 'dio' || s.style === 'glass') b += rect(s.style === 'dio' ? 'ring' : 'ring-k', x + L * .12, y, .2, s.bw);
        if (s.style === 'fuse') b += rect('metal', x, y, .3, s.bw) + rect('metal', x + L - .3, y, .3, s.bw);
        return b;
      },
      text: (p, s) => p.span < 2 ? [{ k: 'ref', x: 0, y: -.12, c: 'in' }, { k: 'val', x: 0, y: .18, c: 'tiny' }] : [{ k: 'ref', x: mid(p), y: 0, axis: 1 }, { k: 'val', x: mid(p), y: -s.bw / 2 - .4, axis: 1 }],
    },
    disc: {
      pins: two,
      box: (p, s) => { const w = Math.max(p.span + .7, s.bl), h = s.bw; return [mid(p) - w / 2, -h / 2, mid(p) + w / 2, h / 2]; },
      draw(p, s) { const [x, y, x1, y1] = PKG.disc.box(p, s); return rect('b-' + s.style, x, y, x1 - x, y1 - y, s.style === 'film' ? .08 : s.style === 'xtal' ? (y1 - y) / 2 : .45); },
      text: (p, s) => [{ k: 'ref', x: mid(p), y: 0, axis: 1 }, { k: 'val', x: mid(p), y: -s.bw / 2 - .32, axis: 1 }],
    },
    can: {   // round body: electrolytic, LED, buzzer
      pins: two,
      dia: (p, s) => s.dia || [2.45, 3.95, 6.3][p.span - 1] || 6.3,
      box: (p, s) => { const r = PKG.can.dia(p, s) / 2; return [mid(p) - r, -r, mid(p) + r, r]; },
      draw(p, s) {
        const r = PKG.can.dia(p, s) / 2, c = mid(p);
        if (s.style === 'led') {
          const f = r * .86, col = LED[p.color] || LED.red, dx = Math.sqrt(r * r - f * f);
          return `<path d="M${r3(c - f)} ${r3(-dx)}A${r3(r)} ${r3(r)} 0 1 1 ${r3(c - f)} ${r3(dx)}Z" fill="${col}" stroke="rgba(0,0,0,.5)" stroke-width=".05"/>` + `<circle cx="${c}" r="${r3(r * .72)}" fill="#fff" opacity=".22"/>`;
        }
        if (s.style === 'buz') return circ('hdr', c, 0, r) + circ('dark', c, 0, .35) + plus(0, -.6);
        const a = r * .8, h = r * .6;
        return circ('b-elec', c, 0, r) + `<path class="b-elec-m" d="M${r3(c + a)} ${r3(-h)}A${r3(r)} ${r3(r)} 0 0 1 ${r3(c + a)} ${r3(h)}Z"/>` + circ('b-elec-t', c, 0, r * .62) + plus(-.0, -.56);
      },
      text: (p, s) => { const r = PKG.can.dia(p, s) / 2; return s.style === 'led' ? [{ k: 'ref', x: mid(p), y: -r - .3, axis: 1 }] : [{ k: 'ref', x: mid(p), y: .55, axis: 1 }, { k: 'val', x: mid(p), y: -r - .32, axis: 1 }]; },
    },
    to92: {
      pins: (p, s) => row(3, i => ({ num: String(i + 1), n: (s.pn || p.labels || [])[i] || '', x: i, y: 0 })),
      pin: 'small',
      box: () => [0, -.5, 2, .5],
      draw: () => `<path class="chip" d="M.04 .48H1.96A.99 .99 0 1 0 .04 .48Z"/>` + line('dark-l', .16, .48, 1.84, .48),
      text: (p, s) => [{ k: 'ref', x: 1, y: -.4, axis: 1, c: 'in' }, { k: 'val', x: 1, y: -.95, axis: 1 }, ...row(3, i => ({ k: 'pin', x: i, y: 0, c: 'letter', s: ((s.pn || p.labels || [])[i] || '').slice(0, 3) }))],
    },
    to220: {
      pins: (p, s) => row(3, i => ({ num: String(i + 1), n: (s.pn || p.labels || [])[i] || '', x: i, y: 0 })),
      pin: 'small',
      box: () => [-.97, -1.24, 2.97, .49],
      draw: () => rect('metal', -.97, -1.24, 3.94, .52, .04) + rect('chip', -.97, -.76, 3.94, 1.25, .05),
      text: (p, s) => [{ k: 'ref', x: 1, y: -.99, axis: 1, c: 'dk' }, { k: 'val', x: 1, y: -1.55, axis: 1 }, ...row(3, i => ({ k: 'pin', x: i, y: -.5, c: 'small', s: (s.pn || p.labels || [])[i] || '' }))],
    },
    dip: {
      count: (p, s) => s.names ? s.names.length : p.n * 2,
      pins(p, s) { const a = rowNames(p, s), n = PKG.dip.count(p, s), h = n / 2; return dual(row(h, i => a[i] || ''), row(h, i => a[n - 1 - i] || ''), p.w || 3); },
      box: (p, s) => [-.15, -.62, (p.w || 3) + .15, PKG.dip.count(p, s) / 2 - .38],
      draw(p, s) {
        const w = p.w || 3, h = PKG.dip.count(p, s) / 2;
        return rect('chip', .3, -.62, w - .6, h + .24, .06) + `<path class="dark" d="M${w / 2 - .3} -.62a.3 .3 0 0 0 .6 0z"/>` + circ('dark', .62, -.3, .11)
          + (s.style === 'sw' ? row(h, i => rect('b-white', w / 2 - .7, i - .22, 1.4, .44) + rect('metal', w / 2 - .6, i - .16, .5, .32)).join('') : '');
      },
      text(p, s) {
        const w = p.w || 3, h = PKG.dip.count(p, s) / 2, c = (h - 1) / 2, wide = w > 4;
        return [{ k: 'ref', x: w / 2 - (wide ? .35 : h < 4 ? 0 : .17), y: h < 4 ? c - .25 : c, axis: h < 4 ? 1 : 2, c: wide ? '' : 'in' }, { k: 'val', x: w / 2 + (wide ? .35 : h < 4 ? 0 : .17), y: h < 4 ? c + .25 : c, axis: h < 4 ? 1 : 2, c: wide ? '' : 'in' },
          ...PKG.dip.pins(p, s).map(q => ({ k: 'pin', x: q.x ? w - .4 : .4, y: q.y, dir: [q.x ? -1 : 1, 0], s: q.n, c: wide ? '' : 'small' }))];
      },
    },
    strip: {   // 1xN
      pins: (p, s) => { const k = s.step || 1; return row(p.n, i => ({ num: String(i + 1), n: (p.labels || [])[i] || '', x: i * k, y: 0 })); },
      pin: 'post',
      box: (p, s) => { const k = s.step || 1, [a, b] = s.dep || [.5, .5]; return [-k / 2, -a, (p.n - .5) * k, b]; },
      draw(p, s) {
        const k = s.step || 1, [x, y, x1, y1] = PKG.strip.box(p, s), W = x1 - x;
        if (s.style === 'screw') return rect('b-screw', x, y, W, y1 - y, .06) + row(p.n, i => circ('metal', i * k, -.1, .62) + `<path class="dark-l" d="M${i * k - .42} -.1h.84"/>` + rect('dark', i * k - .5, y1 - .3, 1, .3)).join('');
        if (s.style === 'jst') return rect('b-white', x - .1, y, W + .2, y1 - y, .05) + rect('b-jst', x + .1, y + .2, W - .2, y1 - y - .5) + rect('b-jst', x + .3, y1 - .3, .35, .3) + rect('b-jst', x1 - .65, y1 - .3, .35, .3);
        return rect('hdr', x, y, W, y1 - y, .06) + row(p.n - 1, i => line('dark-l', i + .5, y, i + .5, y1)).join('') + (s.style === 'sock' ? row(p.n, i => rect('dark', i - .3, -.3, .6, .6)).join('') : '') + `<path class="silk-f" d="M-1 -.26L-.62 0L-1 .26Z"/>`;
      },
      text(p, s) { const k = s.step || 1, [, y] = PKG.strip.box(p, s); return [{ k: 'ref', x: (p.n - 1) * k / 2, y: s.style === 'screw' ? .75 : 0, axis: 1 }, ...row(p.n, i => ({ k: 'pin', x: i * k, y: y - .12, dir: [0, -1], s: (p.labels || [])[i] || '' }))]; },
    },
    strip2: {   // 2xN, odd pins in the row with the triangle
      pins: p => row(p.n * 2, i => ({ num: String(i + 1), n: (p.labels || [])[i] || '', x: i >> 1, y: i % 2 })),
      pin: 'post',
      box: (p, s) => s.style === 'idc' ? [-2, -1.3, p.n + 1, 2.3] : [-.5, -.5, p.n - .5, 1.5],
      draw(p, s) {
        const n = p.n, c = (n - 1) / 2; let b = '';
        if (s.style === 'idc') b = `<path class="dark" d="M-2 -1.26H${c - .9}V-.86H${c + .9}V-1.26H${n + 1}V2.26H-2Z"/>`;
        b += rect('hdr', -.5, -.5, n, 2, .06) + row(n - 1, i => line('dark-l', i + .5, -.5, i + .5, 1.5)).join('');
        if (s.style === 'sock') b += row(n * 2, i => rect('dark', (i >> 1) - .3, i % 2 - .3, .6, .6)).join('');
        const m = s.style === 'idc' ? -1.5 : -1;
        return b + `<path class="silk-f" d="M${m} -.26L${m + .38} 0L${m} .26Z"/>`;
      },
      text: p => [{ k: 'ref', x: (p.n - 1) / 2, y: .5, axis: 1 }, ...row(p.n * 2, i => ({ k: 'pin', x: i >> 1, y: i % 2 ? 1.62 : -.62, dir: [0, i % 2 ? 1 : -1], s: (p.labels || [])[i] || '' }))],
    },
    module: {
      pins: (p, s) => dual(s.L, s.R, p.w || s.w, s.nums),
      box: (p, s) => { const d = (p.w || s.w) - s.w; return [s.b[0], s.b[1], s.b[2] + d, s.b[3]]; },
      draw(p, s) {
        const [x, y, x1, y1] = PKG.module.box(p, s), w = p.w || s.w, c = w / 2, up = s.usb !== 'down';
        let b = rect('m-' + s.col, x, y, x1 - x, y1 - y, .22);
        if (s.usb) { const uw = s.uw || 3, uh = s.uh || 2.2; b += rect('metal', c - uw / 2, up ? y - .4 : y1 + .4 - uh, uw, uh, .12); }
        if (s.can) { const cy = s.can === 'up' ? y + .3 : y1 - .3 - (s.ch || 7); b += rect('metal', c - 3.3, cy + (s.can === 'up' ? 2 : 0), 6.6, (s.ch || 7) - 2, .1) + `<path class="ant" d="M${c - 2.8} ${cy + (s.can === 'up' ? 1.6 : (s.ch || 7) - .4)}v-1h1.1v1h1.1v-1h1.1v1h1.1v-1h1.1v1"/>`; }
        if (s.chip) b += `<g transform="translate(${c} ${s.chip[1]}) rotate(${s.chip[2] || 0})">${rect('chip', -s.chip[0] / 2, -s.chip[0] / 2, s.chip[0], s.chip[0], .06)}</g>`;
        return b;
      },
      text(p, s) {
        const w = p.w || s.w, c = w / 2, y = s.ty;
        return [{ k: 'ref', x: c, y, axis: 1 }, { k: 'val', x: c, y: y + .62, axis: 1, c: 'small' },
          ...PKG.module.pins(p, s).map(q => ({ k: 'pin', x: q.x ? w - .48 : .48, y: q.y, dir: [q.x ? -1 : 1, 0], s: q.n }))];
      },
    },
    oled: {
      pins: (p, s) => strip(4, s.pn),
      box: () => [-3.87, -.6, 6.87, 10.3],
      draw: () => rect('m-blue', -3.87, -.6, 10.74, 10.9, .3) + rect('chip', -3.8, 1.3, 10.6, 6.9, .05) + rect('b-lcd', -3.3, 1.9, 9.6, 4.9),
      text: (p, s) => [{ k: 'ref', x: 1.5, y: 4, axis: 1 }, { k: 'val', x: 1.5, y: 4.7, axis: 1, c: 'small' }, ...row(4, i => ({ k: 'pin', x: i, y: .72, s: s.pn[i], c: 'small' }))],
    },
    trim: {
      pins: (p, s) => row(3, i => ({ num: String(i + 1), n: '', x: i, y: s.style === 'tri' && i === 1 ? 1 : 0 })),
      box: (p, s) => s.style === 'tri' ? [-.88, -1.88, 2.88, 1.87] : [-.88, -.95, 2.88, .95],
      draw(p, s) {
        const [x, y, x1, y1] = PKG.trim.box(p, s);
        return rect('b-trim', x, y, x1 - x, y1 - y, .08) + (s.style === 'tri' ? circ('b-white', 1, 0, 1.1) + `<path class="dark-l" d="M.4 -.6L1.6 .6"/>` : circ('metal', -.35, -.45, .34) + `<path class="dark-l" d="M-.55 -.65l.4 .4"/>`);
      },
      text: (p, s) => [{ k: 'ref', x: 1, y: s.style === 'tri' ? -1.45 : -.55, axis: 1 }, { k: 'val', x: 1, y: s.style === 'tri' ? -2.2 : -1.27, axis: 1 }],
    },
    tact: {
      pins: () => [['1', 0, 0], ['1', 3, 0], ['2', 0, 2], ['2', 3, 2]].map(([num, x, y]) => ({ num, n: num, x, y, quiet: true })),
      box: () => [.3, -.2, 2.7, 2.2],
      draw: () => rect('metal', .3, -.2, 2.4, 2.4, .1) + rect('chip', .42, -.08, 2.16, 2.16, .08) + circ('b-btn', 1.5, 1, .7),
      text: () => [{ k: 'ref', x: 1.5, y: 1, axis: 1 }],
    },
    slide: {
      pins: (p, s) => row(3, i => ({ num: String(i + 1), n: '', x: i, y: 0 })),
      box: () => [-.75, -.75, 2.75, .75],
      draw: () => rect('metal', -.75, -.75, 3.5, 1.5, .06) + rect('dark', .1, -.35, 1.8, .7) + rect('hdr', .1, -.35, .8, .7),
      text: () => [{ k: 'ref', x: 1, y: -1.1, axis: 1 }],
    },
  };
  // own part: 1 or 2 rows, any names
  PKG.custom = {
    pins: p => p.rows === 1 ? strip(p.n, p.labels) : PKG.dip.pins(p, {}),
    box: p => p.rows === 1 ? [-.5, -.6, p.n - .5, .6] : [-.5, -.6, p.w + .5, p.n - .4],
    draw(p) { const [x, y, x1, y1] = PKG.custom.box(p); return rect('m-blue', x, y, x1 - x, y1 - y, .15) + `<path class="silk-f" d="M${x} ${y}h.5l-.5 .5z"/>`; },
    text(p) {
      if (p.rows === 1) return [{ k: 'ref', x: (p.n - 1) / 2, y: .95, axis: 1 }, { k: 'val', x: (p.n - 1) / 2, y: 1.5, axis: 1 }, ...row(p.n, i => ({ k: 'pin', x: i, y: -.75, dir: [0, -1], s: (p.labels || [])[i] || '' }))];
      const small = p.w < 5, c = (p.n - 1) / 2;
      return [{ k: 'ref', x: p.w / 2 - .2, y: c, axis: 2, c: small ? 'in' : '' }, { k: 'val', x: p.w / 2 + .2, y: c, axis: 2, c: small ? 'in' : '' },
        ...PKG.dip.pins(p, {}).map(q => ({ k: 'pin', x: q.x ? p.w - .45 : .45, y: q.y, dir: [q.x ? -1 : 1, 0], s: q.n, c: small ? 'small' : '' }))];
    },
  };

  const LED = { red: '#e23b2e', green: '#35a853', blue: '#3b7bea', yellow: '#efc12c', white: '#f3f3ee', orange: '#f08222' };

  // ---- the table --------------------------------------------------------------
  // cat: group in the palette · pre: ref prefix · name: fixed name (else the string js.p.<id>) · sub: short note
  // edit: fields shown in the panel · h: height in mm, for the soldering order · src: datasheet
  // sup: pins that are a supply · tie: same-named pins are connected inside · mcu: warn about joined GPIOs

  const res = { pkg: 'axial', style: 'res', bl: 2.5, bw: .8 };
  const kicad = { bipolar: 'https://www.onsemi.com/pdf/datasheet/' };
  const to92 = (name, pn, sub, src, x) => ({ cat: 'semi', pkg: 'to92', pre: 'Q', name, pn: words(pn), sub, src, h: 5, ...x });
  const to220 = (name, pn, sub, src, x) => ({ cat: 'semi', pkg: 'to220', pre: 'Q', name, pn: words(pn), sub, src, h: 16, ...x });
  const dip = (name, names, sub, src, x) => ({ cat: 'ic', pkg: 'dip', pre: 'U', name, names: words(names), sub, src, h: 4, ...x });
  const mod = (name, L, R, w, x) => ({ cat: 'module', pkg: 'module', pre: 'U', name, L: words(L), R: words(R), w, tie: true, h: 12, ...x });
  const nchan = 'N-MOSFET', pchan = 'P-MOSFET';

  const T = {
    // passive
    res: { cat: 'passive', pre: 'R', ...res, val: 'R', value: '10k', span: [1, 15, 4], h: 2 },
    cer: { cat: 'passive', pre: 'C', pkg: 'disc', style: 'cer', bl: 1.7, bw: .9, val: 'C', value: '100n', span: [1, 6, 2], h: 5 },
    film: { cat: 'passive', pre: 'C', pkg: 'disc', style: 'film', bl: 2.8, bw: 1.2, val: 'C', value: '100n', span: [2, 12, 4], h: 8 },
    elec: { cat: 'passive', pre: 'C', pkg: 'can', style: 'elec', val: 'C', value: '100u', span: [1, 3, 1], pn: ['+', '-'], h: 11 },
    ind: { cat: 'passive', pre: 'L', pkg: 'axial', style: 'ind', bl: 3, bw: 1, val: 'L', value: '100u', span: [1, 12, 5], h: 3 },
    trim: { cat: 'passive', pre: 'RV', pkg: 'trim', style: 'line', sub: '3296W', val: 'R', value: '10k', h: 10, src: 'https://www.bourns.com/docs/Product-Datasheets/3296.pdf' },
    trimt: { cat: 'passive', pre: 'RV', pkg: 'trim', style: 'tri', sub: '3386P', val: 'R', value: '10k', h: 9, src: 'https://www.bourns.com/docs/Product-Datasheets/3386.pdf' },
    xtal: { cat: 'passive', pre: 'Y', pkg: 'disc', style: 'xtal', sub: 'HC-49', bl: 4.35, bw: 1.83, val: 'text', value: '16M', span: [2, 2, 2], h: 13 },
    fuse: { cat: 'passive', pre: 'F', pkg: 'axial', style: 'fuse', bl: 3, bw: 1, val: 'text', value: '1A', span: [4, 12, 5], h: 3 },
    // diodes: 1 = K, 2 = A
    d4148: { cat: 'semi', pre: 'D', name: '1N4148', pkg: 'axial', style: 'glass', bl: 1.55, bw: .72, span: [1, 12, 3], pn: ['K', 'A'], h: 2, src: 'https://assets.nexperia.com/documents/data-sheet/1N4148_1N4448.pdf' },
    d4007: { cat: 'semi', pre: 'D', name: '1N4007', pkg: 'axial', style: 'dio', bl: 2.05, bw: 1.06, span: [1, 12, 4], pn: ['K', 'A'], h: 3, src: kicad.bipolar + '1n4001-d.pdf' },
    d5819: { cat: 'semi', pre: 'D', name: '1N5819', sub: 'Schottky', pkg: 'axial', style: 'dio', bl: 2.05, bw: 1.06, span: [1, 12, 4], pn: ['K', 'A'], h: 3, src: kicad.bipolar + '1n5817-d.pdf' },
    zener: { cat: 'semi', pre: 'D', pkg: 'axial', style: 'glass', bl: 1.55, bw: .72, val: 'text', value: '5V1', span: [1, 12, 3], pn: ['K', 'A'], h: 2 },
    led5: { cat: 'semi', pre: 'D', pkg: 'can', style: 'led', sub: '5 mm', dia: 2.28, span: [1, 1, 1], pn: ['K', 'A'], color: 'red', h: 9 },
    led3: { cat: 'semi', pre: 'D', pkg: 'can', style: 'led', sub: '3 mm', dia: 1.5, span: [1, 1, 1], pn: ['K', 'A'], color: 'red', h: 5 },
    // transistors
    bc547: to92('BC547', 'C B E', 'NPN 45 V 100 mA', kicad.bipolar + 'bc550-d.pdf'),
    bc557: to92('BC557', 'C B E', 'PNP 45 V 100 mA', kicad.bipolar + 'bc556b-d.pdf'),
    bc337: to92('BC337', 'C B E', 'NPN 45 V 800 mA', kicad.bipolar + 'bc337-d.pdf'),
    bc327: to92('BC327', 'C B E', 'PNP 45 V 800 mA', kicad.bipolar + 'bc327-d.pdf'),
    q3904: to92('2N3904', 'E B C', 'NPN 40 V 200 mA', kicad.bipolar + '2n3903-d.pdf', { trap: 'ebc' }),
    q3906: to92('2N3906', 'E B C', 'PNP 40 V 200 mA', kicad.bipolar + '2n3906-d.pdf', { trap: 'ebc' }),
    q7000: to92('2N7000', 'S G D', nchan + ' 60 V 200 mA', 'https://www.vishay.com/docs/70226/70226.pdf', { trap: 'sgd' }),
    bs170: to92('BS170', 'D G S', nchan + ' 60 V 500 mA', kicad.bipolar + 'bs170-d.pdf', { trap: 'dgs' }),
    bs270: to92('BS270', 'D G S', nchan + ' 60 V 400 mA', kicad.bipolar + 'bs270-d.pdf', { trap: 'dgs' }),
    bs250: to92('BS250', 'D G S', pchan + ' 45 V 180 mA', 'https://www.vishay.com/docs/70209/70209.pdf'),
    irlz44n: to220('IRLZ44N', 'G D S', nchan + ' 55 V 47 A', 'https://www.infineon.com/part/IRLZ44N'),
    irf540n: to220('IRF540N', 'G D S', nchan + ' 100 V 33 A', 'https://www.infineon.com/part/IRF540N'),
    tip120: to220('TIP120', 'B C E', 'NPN Darlington 60 V 5 A', kicad.bipolar + 'tip120-d.pdf'),
    tip127: to220('TIP127', 'B C E', 'PNP Darlington 100 V 5 A', kicad.bipolar + 'tip120-d.pdf'),
    to92: { cat: 'semi', pre: 'Q', pkg: 'to92', name: 'TO-92', val: 'name', value: '', labels: 3, h: 5 },
    to220: { cat: 'semi', pre: 'Q', pkg: 'to220', name: 'TO-220', val: 'name', value: '', labels: 3, h: 16 },
    // regulators and sensors
    l7805: to220('7805', 'IN GND OUT', '5 V 1.5 A', 'https://www.st.com/resource/en/datasheet/l78.pdf', { cat: 'reg', pre: 'U', sup: ['IN', 'OUT'] }),
    l7812: to220('7812', 'IN GND OUT', '12 V 1.5 A', 'https://www.st.com/resource/en/datasheet/l78.pdf', { cat: 'reg', pre: 'U', sup: ['IN', 'OUT'] }),
    lm317: to220('LM317', 'ADJ OUT IN', '1.25-37 V 1.5 A', 'https://www.ti.com/lit/ds/symlink/lm317.pdf', { cat: 'reg', pre: 'U', sup: ['IN', 'OUT'] }),
    lm1117: to220('LM1117-3.3', 'GND OUT IN', '3.3 V 0.8 A', 'https://www.ti.com/lit/ds/symlink/lm1117.pdf', { cat: 'reg', pre: 'U', sup: ['IN', 'OUT'] }),
    l78l05: to92('78L05', 'OUT GND IN', '5 V 100 mA', 'https://www.st.com/resource/en/datasheet/l78l.pdf', { cat: 'reg', pre: 'U', sup: ['IN', 'OUT'], trap: 'r78l' }),
    ds18b20: to92('DS18B20', 'GND DQ VDD', '1-Wire', 'https://www.analog.com/media/en/technical-documentation/data-sheets/DS18B20.pdf', { cat: 'reg', pre: 'U' }),
    lm35: to92('LM35', 'VS OUT GND', '10 mV/°C', 'https://www.ti.com/lit/ds/symlink/lm35.pdf', { cat: 'reg', pre: 'U', sup: ['VS'] }),
    // ICs, pin 1 to the last
    ne555: dip('NE555', 'GND TRIG OUT RST CTRL THR DIS VCC', '', 'https://www.ti.com/lit/ds/symlink/ne555.pdf'),
    lm358: dip('LM358', '1OUT 1IN- 1IN+ V- 2IN+ 2IN- 2OUT V+', '', 'https://www.ti.com/lit/ds/symlink/lm358.pdf', { sup: ['V+'] }),
    lm393: dip('LM393', '1OUT 1IN- 1IN+ GND 2IN+ 2IN- 2OUT VCC', '', 'https://www.ti.com/lit/ds/symlink/lm393.pdf'),
    lm324: dip('LM324', '1OUT 1IN- 1IN+ V+ 2IN+ 2IN- 2OUT 3OUT 3IN- 3IN+ V- 4IN+ 4IN- 4OUT', '', 'https://www.ti.com/lit/ds/symlink/lm324.pdf', { sup: ['V+'] }),
    pc817: dip('PC817', 'A K E C', '', 'https://global.sharp/products/device/lineup/data/pdf/datasheet/PC817XxNSZ1B_e.pdf'),
    attiny85: dip('ATtiny85', 'PB5 PB3 PB4 GND PB0 PB1 PB2 VCC', '', 'https://ww1.microchip.com/downloads/en/DeviceDoc/atmel-2586-avr-8-bit-microcontroller-attiny25-attiny45-attiny85_datasheet.pdf'),
    attiny84: dip('ATtiny84', 'VCC PB0 PB1 PB3 PB2 PA7 PA6 PA5 PA4 PA3 PA2 PA1 PA0 GND', '', 'https://ww1.microchip.com/downloads/en/DeviceDoc/doc8183.pdf'),
    atmega328: dip('ATmega328P', 'PC6 PD0 PD1 PD2 PD3 PD4 VCC GND PB6 PB7 PD5 PD6 PD7 PB0 PB1 PB2 PB3 PB4 PB5 AVCC AREF GND PC0 PC1 PC2 PC3 PC4 PC5', '', 'https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf'),
    hc595: dip('74HC595', 'QB QC QD QE QF QG QH GND QH\' CLR SCK RCK OE SER QA VCC', '', 'https://www.ti.com/lit/ds/symlink/sn74hc595.pdf'),
    hc165: dip('74HC165', 'PL CP D4 D5 D6 D7 /Q7 GND Q7 DS D0 D1 D2 D3 CE VCC', '', 'https://assets.nexperia.com/documents/data-sheet/74HC_HCT165.pdf'),
    uln2003: dip('ULN2003A', 'I1 I2 I3 I4 I5 I6 I7 GND COM O7 O6 O5 O4 O3 O2 O1', '', 'https://www.ti.com/lit/ds/symlink/uln2003a.pdf'),
    l293d: dip('L293D', 'EN12 1A 1Y GND GND 2Y 2A VCC2 EN34 3A 3Y GND GND 4Y 4A VCC1', '', 'https://www.ti.com/lit/ds/symlink/l293.pdf', { tie: true }),
    mcp23017: dip('MCP23017', 'GPB0 GPB1 GPB2 GPB3 GPB4 GPB5 GPB6 GPB7 VDD VSS NC SCL SDA NC A0 A1 A2 RST INTB INTA GPA0 GPA1 GPA2 GPA3 GPA4 GPA5 GPA6 GPA7', '', 'https://ww1.microchip.com/downloads/aemDocuments/documents/APID/ProductDocuments/DataSheets/MCP23017-Data-Sheet-DS20001952.pdf'),
    dip: { cat: 'ic', pre: 'U', pkg: 'dip', name: 'DIP', val: 'name', value: '', n: [2, 20, 4], w: [3, 4, 6], perRow: 2, labels: true, h: 4 },
    // connectors
    hdr1: { cat: 'conn', pre: 'J', pkg: 'strip', n: [1, 40, 3], labels: true, h: 9 },
    sock1: { cat: 'conn', pre: 'J', pkg: 'strip', style: 'sock', n: [1, 40, 4], labels: true, h: 9 },
    hdr2: { cat: 'conn', pre: 'J', pkg: 'strip2', n: [1, 20, 5], perRow: 2, labels: true, h: 9 },
    sock2: { cat: 'conn', pre: 'J', pkg: 'strip2', style: 'sock', n: [1, 20, 5], perRow: 2, labels: true, h: 9 },
    idc: { cat: 'conn', pre: 'J', pkg: 'strip2', style: 'idc', n: [3, 20, 5], perRow: 2, labels: true, h: 9 },
    screw: { cat: 'conn', pre: 'J', pkg: 'strip', style: 'screw', sub: '5.08 mm', step: 2, dep: [1.7, 1.6], n: [2, 12, 2], labels: true, h: 10 },
    jst: { cat: 'conn', pre: 'J', pkg: 'strip', style: 'jst', name: 'JST-XH', sub: '2.5 mm', dep: [.93, 1.34], n: [2, 8, 2], labels: true, h: 7 },
    // switches
    tact: { cat: 'sw', pre: 'SW', pkg: 'tact', sub: '6 × 6 mm', tieNum: true, h: 5 },
    slide: { cat: 'sw', pre: 'SW', pkg: 'slide', h: 7 },
    dipsw: { cat: 'sw', pre: 'SW', pkg: 'dip', style: 'sw', n: [1, 12, 4], perRow: 1, h: 6 },
    buzzer: { cat: 'sw', pre: 'BZ', pkg: 'can', style: 'buz', sub: '12 mm', dia: 4.72, span: [3, 3, 3], pn: ['+', '-'], h: 10 },
    // modules, left column and right column from the top
    nano: mod('Arduino Nano', 'D13 3V3 REF A0 A1 A2 A3 A4 A5 A6 A7 5V RST GND VIN', 'D12 D11 D10 D9 D8 D7 D6 D5 D4 D3 D2 GND RST RX0 TX1', 6,
      { mcu: true, col: 'blue', b: [-.72, -1.48, 6.72, 15.52], usb: 'up', uw: 3, uh: 3.2, chip: [2.5, 8.2, 45], ty: 12.4, nums: { l: i => String(16 + i), r: i => String(15 - i) }, src: 'https://docs.arduino.cc/hardware/nano' }),
    promini: mod('Pro Mini', 'TX RX RST GND D2 D3 D4 D5 D6 D7 D8 D9', 'RAW GND RST VCC A3 A2 A1 A0 D13 D12 D11 D10', 6,
      { mcu: true, col: 'blue', b: [-.5, -1.5, 6.5, 11.5], chip: [2.5, 5, 45], ty: 9, src: 'https://www.sparkfun.com/products/11113' }),
    promicro: mod('Pro Micro', 'TX RX GND GND D2 D3 D4 D5 D6 D7 D8 D9', 'RAW GND RST VCC A3 A2 A1 A0 D15 D14 D16 D10', 6,
      { mcu: true, col: 'red', b: [-.5, -1, 6.5, 12], usb: 'up', uh: 1.9, chip: [2.6, 5.5, 45], ty: 9.4, src: 'https://www.sparkfun.com/products/12640' }),
    esp32c: mod('ESP32 DevKitC', '3V3 EN VP VN 34 35 32 33 25 26 27 14 12 GND 13 D2 D3 CMD 5V', 'GND 23 22 TX RX 21 GND 19 18 5 17 16 4 0 2 15 D1 D0 CLK', 10,
      { mcu: true, sub: '38 pin', col: 'black', ws: [9, 10, 11], b: [-.5, -3, 10.5, 19], usb: 'down', can: 'up', ch: 9.5, ty: 10, src: 'https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html' }),
    esp32v1: mod('ESP32 DevKit V1', 'EN VP VN D34 D35 D32 D33 D25 D26 D27 D14 D12 D13 GND VIN', 'D23 D22 TX0 RX0 D21 D19 D18 D5 TX2 RX2 D4 D2 D15 GND 3V3', 10,
      { mcu: true, sub: '30 pin', col: 'black', ws: [9, 10, 11], b: [-.5, -2.3, 10.5, 18.5], usb: 'down', can: 'up', ch: 9.5, ty: 10, trap: 'esp30' }),
    c3mini: mod('ESP32-C3 SuperMini', '5 6 7 8 9 10 20 21', '5V GND 3V3 4 3 2 1 0', 6,
      { mcu: true, col: 'black', b: [-.55, -1.1, 6.55, 8.3], usb: 'up', uw: 3.5, uh: 2.8, chip: [1.9, 4.6, 45], ty: 6.4 }),
    xiaoc3: mod('XIAO ESP32-C3', 'D0 D1 D2 D3 D4 D5 D6', '5V GND 3V3 D10 D9 D8 D7', 6,
      { mcu: true, col: 'black', b: [-.56, -1.5, 6.5, 7.3], usb: 'up', uw: 3.5, uh: 2.4, ty: 3.4, src: 'https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/' }),
    d1mini: mod('D1 mini', 'RST A0 D0 D5 D6 D7 D8 3V3', 'TX RX D1 D2 D3 D4 GND 5V', 9,
      { mcu: true, sub: 'ESP8266', col: 'blue', b: [-.55, -2.6, 9.55, 10.6], usb: 'down', can: 'up', ch: 8, ty: 6.4, src: 'https://www.wemos.cc/en/latest/d1/d1_mini.html' }),
    pico: mod('Raspberry Pi Pico', 'GP0 GP1 GND GP2 GP3 GP4 GP5 GND GP6 GP7 GP8 GP9 GND GP10 GP11 GP12 GP13 GND GP14 GP15', 'VBUS VSYS GND EN 3V3 VREF GP28 AGND GP27 GP26 RUN GP22 GND GP21 GP20 GP19 GP18 GND GP17 GP16', 7,
      { mcu: true, col: 'green', b: [-.64, -.54, 7.63, 19.54], usb: 'up', uh: 2.2, chip: [2.75, 8.5], ty: 12.4, src: 'https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf' }),
    bluepill: mod('Blue Pill', 'B12 B13 B14 B15 A8 A9 A10 A11 A12 A15 B3 B4 B5 B6 B7 B8 B9 5V GND 3V3', 'GND GND 3V3 RST B11 B10 B1 B0 A7 A6 A5 A4 A3 A2 A1 A0 C15 C14 C13 VBAT', 6,
      { mcu: true, sub: 'STM32F103', col: 'blue', b: [-1.4, -1.14, 7.6, 20.2], usb: 'up', uh: 2.4, chip: [2.75, 9.5, 45], ty: 13 }),
    a4988: mod('A4988', 'GND VDD 1B 1A 2A 2B GND VMOT', 'DIR STEP SLP RST MS3 MS2 MS1 EN', 5,
      { col: 'red', b: [-.5, -.5, 5.5, 7.5], chip: [2, 2.6], ty: 5.2, src: 'https://www.pololu.com/product/2980' }),
    drv8825: mod('DRV8825', 'GND FLT A2 A1 B1 B2 GND VMOT', 'DIR STEP SLP RST M2 M1 M0 EN', 5,
      { col: 'purple', b: [-.5, -.5, 5.5, 7.5], chip: [2, 2.6], ty: 5.2, src: 'https://www.pololu.com/product/2982' }),
    oled: { cat: 'module', pre: 'U', pkg: 'oled', name: 'OLED 0.96"', sub: 'SSD1306 I2C', pn: ['GND', 'VCC', 'SCL', 'SDA'], h: 12, trap: 'oled' },
    // own
    custom: { cat: 'own', pre: 'U', pkg: 'custom', val: 'name', value: '', rowsSel: true, n: [1, 40, 4], w: [1, 20, 3], labels: true, h: 8 },
  };
  const CATS = ['passive', 'semi', 'reg', 'ic', 'conn', 'sw', 'module', 'own'];

  // ---- instances ------------------------------------------------------------------

  // Fill in and clamp every field a part of this type has. Returns null for an unknown type.
  function make(q) {
    const s = T[q.type];
    if (!s) return null;
    const p = { id: String(q.id ?? ''), type: q.type, x: q.x | 0, y: q.y | 0, rot: (((q.rot | 0) % 4) + 4) % 4, ref: String(q.ref || s.pre + '?').slice(0, 12) };
    if (s.val) p.value = String(q.value ?? s.value).slice(0, 24);
    if (s.span) p.span = clamp(q.span, s.span[0], s.span[1], s.span[2]);
    if (s.n) p.n = clamp(q.n, s.n[0], s.n[1], s.n[2]);
    if (s.rowsSel) p.rows = q.rows === 1 ? 1 : 2;
    if (s.w && Array.isArray(s.w)) p.w = s.rowsSel ? clamp(q.w, s.w[0], s.w[1], s.w[2]) : s.w.includes(q.w) ? q.w : s.w[0];
    if (s.ws) p.w = s.ws.includes(q.w) ? q.w : s.w;
    if (s.labels) p.labels = (Array.isArray(q.labels) ? q.labels : []).slice(0, pinCount(p)).map(x => String(x ?? '').slice(0, 10));
    if (s.color) p.color = LED[q.color] ? q.color : s.color;
    if (q.done) p.done = true;
    return p;
  }
  function pinCount(p) { const s = T[p.type]; return s.pkg === 'custom' ? p.n * p.rows : s.pkg === 'dip' || s.pkg === 'strip2' ? p.n * 2 : s.labels === 3 ? 3 : p.n; }

  function rot([x, y], r) { for (let i = 0; i < (r & 3); i++) [x, y] = [-y, x]; return [x + 0, y + 0]; }
  const spec = p => T[p.type];
  const pkg = p => PKG[T[p.type].pkg];
  const pins = p => pkg(p).pins(p, spec(p));
  // pins with board coordinates and hole key
  const world = p => pins(p).map((q, i) => { const [dx, dy] = rot([q.x, q.y], p.rot), x = p.x + dx, y = p.y + dy; return { ...q, i, wx: x, wy: y, k: x + ',' + y }; });
  const box = p => pkg(p).box(p, spec(p));
  function worldBox(p) {
    const [a, b, c, d] = box(p), P = [rot([a, b], p.rot), rot([c, d], p.rot)];
    return [p.x + Math.min(P[0][0], P[1][0]), p.y + Math.min(P[0][1], P[1][1]), p.x + Math.max(P[0][0], P[1][0]), p.y + Math.max(P[0][1], P[1][1])];
  }
  // whole-hole centre, the point a part rotates around
  function center(p) { const q = pins(p), m = k => Math.floor((Math.min(...q.map(a => a[k])) + Math.max(...q.map(a => a[k]))) / 2); return [m('x'), m('y')]; }
  function rotate(p, dir) {
    const c = center(p), a = rot(c, p.rot);
    p.rot = (p.rot + dir + 4) % 4;
    const b = rot(c, p.rot);
    p.x += a[0] - b[0]; p.y += a[1] - b[1];
  }

  // What the value of a part reads as on the board
  const valueText = p => { const s = spec(p); return s.val ? p.value : s.name || ''; };
  const valueOk = p => { const v = spec(p).val; return !(v === 'R' || v === 'C' || v === 'L') || Number.isFinite(parseValue(p.value)); };

  return { T, PKG, CATS, LED, MM, make, pins, world, box, worldBox, center, rotate, rot, spec, pkg, parseValue, bands, valueText, valueOk, pinCount };
})();
if (typeof module !== 'undefined') module.exports = Parts;
