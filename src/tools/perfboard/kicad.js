// KiCad netlist (.net, File > Export > Netlist) -> {nets, parts} for the design. No DOM.
'use strict';

const Kicad = (() => {
  const P = typeof Parts !== 'undefined' ? Parts : require('./parts.js');

  function parse(text) {
    const re = /"((?:[^"\\]|\\.)*)"|([()])|([^\s()"]+)/g, stack = [[]];
    for (let m; (m = re.exec(text));) {
      if (m[2] === '(') stack.push([]);
      else if (m[2] === ')') { const x = stack.pop(); if (!stack.length) return null; stack[stack.length - 1].push(x); }
      else stack[stack.length - 1].push(m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[3]);
    }
    return stack.length === 1 ? stack[0][0] : null;
  }
  const kids = (n, name) => (n || []).filter(x => Array.isArray(x) && x[0] === name);
  const kid = (n, name) => kids(n, name)[0];
  const val = (n, name) => { const k = kid(n, name); return k && typeof k[1] === 'string' ? k[1] : ''; };

  const FIXED = Object.entries(P.T).filter(([, s]) => s.name && s.val !== 'name').map(([id, s]) => [id, norm(s.name)]).sort((a, b) => b[1].length - a[1].length);
  function norm(s) { return s.toLowerCase().replace(/[^a-z0-9]/g, ''); }
  const ALIAS = { esp32devkitc: 'esp32c', rpipico: 'pico', raspberrypipico: 'pico', arduinonano: 'nano', wemosd1mini: 'd1mini', pololubreakouta4988: 'a4988', pololubreakoutdrv8825: 'drv8825', arduinopromini: 'promini', lm7805: 'l7805', lm7812: 'l7812' };

  // Best matching part for a symbol. nums = its pin numbers in the netlist.
  function match(value, footprint, symbol, nums) {
    const fp = footprint.split(':').pop(), count = nums.length;
    const pitch = m => Math.round(parseFloat(m) * P.MM);
    let m;
    const span = (type, x = {}) => { const s = P.T[type].span; m = fp.match(/_P(\d+(?:\.\d+)?)mm/); return { type, span: m ? Math.min(s[1], Math.max(s[0], pitch(m[1]))) : s[2], value, ...x }; };
    const n = c => ({ n: c, labels: [] });
    // connectors and generic packages by footprint
    if ((m = fp.match(/^Pin(Header|Socket)_(\d)x(\d+)_/))) return { type: (m[1] === 'Socket' ? 'sock' : 'hdr') + m[2], ...n(+m[3]) };
    if ((m = fp.match(/^IDC-Header_2x(\d+)/))) return { type: 'idc', ...n(+m[1]) };
    if ((m = fp.match(/^JST_XH_.*_1x(\d+)_/))) return { type: 'jst', ...n(+m[1]) };
    if ((m = fp.match(/^TerminalBlock.*_1x(\d+)_/))) return { type: 'screw', ...n(+m[1]) };
    if ((m = fp.match(/^SW_DIP_SPSTx(\d+)/))) return { type: 'dipsw', n: +m[1] };
    if (/^SW_PUSH_6mm/i.test(fp)) return { type: 'tact' };
    if (/3296/.test(fp)) return { type: 'trim', value };
    if (/3386/.test(fp)) return { type: 'trimt', value };
    if (/^Crystal_HC49/.test(fp)) return { type: 'xtal', value };
    // named parts by value or symbol
    for (const name of [norm(value), norm(symbol)]) {
      if (ALIAS[name]) return { type: ALIAS[name] };
      const hit = name && FIXED.find(([id, f]) => name.startsWith(f) && nums.every(x => +x <= P.pins(P.make({ type: id })).length));
      if (hit) return { type: hit[0] };
    }
    if (/^LED_D3/.test(fp)) return { type: 'led3' };
    if (/^LED/.test(fp) || symbol === 'LED') return { type: 'led5' };
    if (/^CP_/.test(fp)) return span('elec');
    if (/^C_Rect/.test(fp)) return span('film');
    if (/^C_/.test(fp)) return span('cer');
    if (/^R_/.test(fp)) return span('res');
    if (/^L_/.test(fp)) return span('ind');
    if (/^Fuse/.test(fp)) return { type: 'fuse', value };
    if (/^D_/.test(fp)) return span(/zener/i.test(symbol) ? 'zener' : /schottky/i.test(symbol) ? 'd5819' : /DO-41/.test(fp) ? 'd4007' : 'd4148');
    if ((m = fp.match(/^DIP-(\d+)_W(\d+(?:\.\d+)?)mm/))) return { type: 'dip', n: m[1] / 2, w: pitch(m[2]), value };
    if (/^TO-92/.test(fp)) return { type: 'to92', value };
    if (/^TO-220-3/.test(fp)) return { type: 'to220', value };
    // no usable footprint: go by symbol
    const bySym = { R: 'res', R_US: 'res', C: 'cer', C_Polarized: 'elec', L: 'ind', D: 'd4007', D_Zener: 'zener', D_Schottky: 'd5819', Crystal: 'xtal', Fuse: 'fuse', SW_Push: 'tact' }[symbol];
    if (bySym) return P.T[bySym].val ? { type: bySym, value } : { type: bySym };
    const top = Math.max(count, ...nums.map(x => +x || 0));
    return { type: 'custom', rows: 1, n: Math.min(40, top || 1), value };
  }

  function load(text) {
    const root = parse(text);
    if (!root || root[0] !== 'export') return null;
    const pins = {}, nets = [];
    for (const n of kids(kid(root, 'nets'), 'net')) {
      const nodes = kids(n, 'node').map(x => [val(x, 'ref'), val(x, 'pin'), val(x, 'pinfunction')]);
      for (const [r, p, f] of nodes) (pins[r] = pins[r] || new Map()).set(p, f);
      if (nodes.length > 1) nets.push({ name: val(n, 'name'), pins: nodes.map(a => [a[0], a[1]]) });
    }
    const parts = [];
    for (const c of kids(kid(root, 'components'), 'comp')) {
      const ref = val(c, 'ref'), mine = pins[ref];
      if (!mine || /^#/.test(ref)) continue;
      const q = match(val(c, 'value'), val(c, 'footprint'), val(kid(c, 'libsource'), 'part'), [...mine.keys()]);
      const p = P.make({ ...q, ref });
      if (P.T[p.type].labels) {
        const names = P.pins(p).map(a => mine.get(a.num) || '').map(f => (/^(Pin_)?\d+$/.test(f) ? '' : f.replace(/[~{}]/g, '')));
        if (P.T[p.type].pkg === 'dip' || P.T[p.type].pkg === 'to92' || P.T[p.type].pkg === 'to220' || p.type === 'custom') p.labels = P.pins(p).map((a, i) => [+a.num, names[i]]).sort((a, b) => a[0] - b[0]).map(a => a[1].slice(0, 10));
        // connector pins read better with the name of their net
        else p.labels = P.pins(p).map(a => { const n = nets.find(x => x.pins.some(y => y[0] === ref && y[1] === a.num)); return n && !/^(Net-|unconnected-)/.test(n.name) ? n.name.split('/').pop().slice(0, 10) : ''; });
      }
      parts.push(p);
    }
    return parts.length ? { nets, parts } : null;
  }

  return { load, match };
})();
if (typeof module !== 'undefined') module.exports = Kicad;
