// Design data: loading, connectivity, checks, comparison with a schematic. No DOM, no text.
'use strict';

const Model = (() => {
  const P = typeof Parts !== 'undefined' ? Parts : require('./parts.js');
  const key = (x, y) => x + ',' + y;
  const unkey = k => k.split(',').map(Number);
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const int = (v, lo, hi, d) => { v = parseInt(v, 10); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  const rowName = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const holeName = (x, y) => rowName(y) + (x + 1);
  const COLORS = ['#d6372b', '#202124', '#2a63d4', '#e6be1e', '#2c9a4b', '#f0f0ea', '#e8742a'];
  // wire kinds: bare = solder or bare wire under the board, joins every hole it crosses
  //             under / top = insulated wire, joins only its two ends
  const KINDS = ['bare', 'under', 'top'];

  const empty = (cols = 24, rows = 18) => ({ v: 2, name: '', board: { cols, rows, removed: [], plated: true }, parts: [], wires: [], seq: 1 });

  // ---- load ---------------------------------------------------------------------

  // files of the original single-page tool (v1)
  function fromV1(s) {
    const type = p => (/^h2x[58]$/.test(p.type) ? (p.box ? 'idc' : 'hdr2') : p.type === 'h1xn' ? 'hdr1' : p.type);
    return {
      ...s, v: 2,
      parts: s.parts.filter(Boolean).map(p => ({ ...p, type: type(p), n: p.type === 'h2x5' ? 5 : p.type === 'h2x8' ? 8 : p.n })),
      wires: s.wires.filter(Boolean).map(w => ({ ...w, kind: { top: 'top', wire: 'under' }[w.layer] || 'bare' })),
    };
  }
  // Accept anything, return a valid design or null.
  function normalize(s) {
    if (!s || typeof s !== 'object' || !s.board || !Array.isArray(s.parts) || !Array.isArray(s.wires)) return null;
    if (s.v !== 2) s = fromV1(s);
    const out = empty(int(s.board.cols, 2, 120, 24), int(s.board.rows, 2, 120, 18));
    out.name = String(s.name || '').slice(0, 60);
    out.board.plated = s.board.plated !== false;
    out.board.removed = (Array.isArray(s.board.removed) ? s.board.removed : []).filter(k => /^\d+,\d+$/.test(k));
    const ids = new Set();
    let seq = 1;
    const id = o => { let i = /^i\d+$/.test(o.id) && !ids.has(o.id) ? o.id : null; while (!i || ids.has(i)) i = 'i' + seq++; ids.add(i); return i; };
    for (const q of s.parts) { const p = q && P.make(q); if (p) { p.id = id(p); out.parts.push(p); } }
    for (const w of s.wires) {
      if (!w || !Array.isArray(w.pts)) continue;
      const pts = tidy(w.pts.filter(Array.isArray).map(p => [p[0] | 0, p[1] | 0]));
      if (pts.length < 2) continue;
      out.wires.push({ id: id(w), kind: KINDS.includes(w.kind) ? w.kind : 'bare', pts, color: /^#[0-9a-f]{6}$/i.test(w.color || '') ? w.color : COLORS[0], ...(w.done ? { done: true } : {}) });
    }
    if (s.sch && Array.isArray(s.sch.nets) && Array.isArray(s.sch.parts)) {
      out.sch = {
        nets: s.sch.nets.filter(n => n && Array.isArray(n.pins)).map(n => ({ name: String(n.name), pins: n.pins.filter(Array.isArray).map(a => [String(a[0]), String(a[1])]) })),
        parts: s.sch.parts.map(q => q && P.make(q)).filter(Boolean),
      };
    }
    out.seq = Math.max(1, ...[...ids].map(i => +i.slice(1) + 1));
    return out;
  }
  // drop repeated points
  function tidy(pts) { return pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]); }

  // ---- geometry -------------------------------------------------------------------

  // every hole a polyline passes exactly through
  function lattice(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], dx = pts[i][0] - x0, dy = pts[i][1] - y0, g = gcd(Math.abs(dx), Math.abs(dy));
      for (let k = 1; k <= g; k++) out.push([x0 + dx / g * k, y0 + dy / g * k]);
    }
    return out;
  }
  const straight = (a, b) => a[0] === b[0] || a[1] === b[1] || Math.abs(a[0] - b[0]) === Math.abs(a[1] - b[1]);
  // Path from a to b for bare wire: straight if possible, otherwise the corner that crosses the fewest busy holes.
  function route(a, b, busy) {
    if (straight(a, b)) return [a, b];
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.abs(dx), Math.abs(dy)), sx = Math.sign(dx), sy = Math.sign(dy);
    const cands = [[a, [b[0], a[1]], b], [a, [a[0], b[1]], b], [a, [a[0] + sx * d, a[1] + sy * d], b], [a, [b[0] - sx * d, b[1] - sy * d], b]];
    const cost = c => lattice(c).slice(1, -1).filter(p => busy.has(key(...p))).length;
    return cands.reduce((best, c) => (cost(c) < cost(best) ? c : best));
  }
  // point where two segments cross, null when they do not or only touch in a hole
  function crossing(a, b, c, d) {
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
    if (!den) return null;
    const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    const x = a[0] + rx * t, y = a[1] + ry * t;
    return Math.abs(x - Math.round(x)) < 1e-6 && Math.abs(y - Math.round(y)) < 1e-6 ? null : [x, y];
  }
  function distance(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
  }

  // ---- connectivity ----------------------------------------------------------------

  const GND = new Set(['GND', 'VSS', 'AGND']);
  const SUPPLY = new Set(['5V', '3V3', 'VCC', 'VDD', 'AVCC', 'VIN', 'RAW', 'VBUS', 'VSYS', 'VMOT', 'VBAT', 'VCC1', 'VCC2']);
  const isGnd = a => GND.has(a.q.n);
  const isSup = a => SUPPLY.has(a.q.n) || (P.spec(a.p).sup || []).includes(a.q.n);
  const pinName = a => a.p.ref + '.' + (a.q.n && a.q.n !== a.q.num ? a.q.n : a.q.num);

  // -> {nets, netOf: hole->net index, pinAt: hole->[{p,q,k}], listed, issues, rats}
  // issue = {sev: 'err'|'warn', code, v: {...}, keys: [holes], at?: [x,y]}
  function analyze(s) {
    const { cols, rows, plated } = s.board, removed = new Set(s.board.removed);
    const inside = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;
    const ok = k => { const [x, y] = unkey(k); return inside(x, y) && !removed.has(k); };
    const parent = new Map();
    const find = k => { if (!parent.has(k)) parent.set(k, k); while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
    const join = (a, b) => parent.set(find(a), find(b));

    const touch = new Map(), wireKeys = new Map();
    for (const w of s.wires) {
      const ks = [...new Set((w.kind === 'bare' ? lattice(w.pts) : [w.pts[0], w.pts[w.pts.length - 1]]).map(p => key(...p)))];
      wireKeys.set(w.id, ks);
      for (const k of ks) { join(k, ks[0]); touch.set(k, (touch.get(k) || 0) + 1); }
    }
    const pinAt = new Map(), all = [];
    for (const p of s.parts) {
      const sp = P.spec(p), same = {};
      for (const q of P.world(p)) {
        const a = { p, q, k: q.k };
        find(q.k); all.push(a);
        if (!pinAt.has(q.k)) pinAt.set(q.k, []);
        pinAt.get(q.k).push(a);
        const id = sp.tieNum ? q.num : sp.tie && q.n !== 'NC' ? q.n : null;
        if (id) { if (same[id]) join(q.k, same[id]); else same[id] = q.k; }
      }
    }
    const nets = [], index = new Map(), netOf = new Map();
    for (const k of parent.keys()) {
      const r = find(k);
      if (!index.has(r)) { index.set(r, nets.length); nets.push({ keys: [], pins: [], wires: [] }); }
      netOf.set(k, index.get(r)); nets[index.get(r)].keys.push(k);
    }
    for (const a of all) nets[netOf.get(a.k)].pins.push(a);
    for (const w of s.wires) nets[netOf.get(wireKeys.get(w.id)[0])].wires.push(w.id);

    // names: schematic, ground, supply, module pin, own label
    const want = new Map();   // "R1:2" -> index of the schematic net
    if (s.sch) s.sch.nets.forEach((n, i) => n.pins.forEach(([r, num]) => want.set(r + ':' + num, i)));
    const wanted = a => want.get(a.p.ref + ':' + a.q.num);
    let auto = 0;
    for (const n of nets) {
      n.names = [...new Set(n.pins.map(pinName))];
      n.gnd = n.pins.some(isGnd);
      n.sup = [...new Set(n.pins.filter(isSup).map(a => a.q.n))];
      n.want = [...new Set(n.pins.map(wanted).filter(i => i !== undefined))];
      const mod = n.pins.find(a => P.spec(a.p).mcu && a.q.n), lab = n.pins.find(a => P.spec(a.p).labels && a.q.n);
      n.name = n.want.length ? s.sch.nets[n.want[0]].name.replace(/^\//, '') : n.gnd ? 'GND' : n.sup[0] || (mod && mod.q.n) || (lab && lab.q.n) || '';
      n.rank = n.gnd ? 0 : n.sup.length ? 1 : n.name ? 2 : 3;
    }
    const listed = nets.filter(n => n.names.length > 1);
    listed.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const n of listed) if (!n.name) n.name = 'N' + ++auto;

    // ---- checks
    const issues = [];
    const add = (sev, code, v, keys, at) => issues.push({ sev, code, v, keys: [...new Set(keys)], at });
    const keysOf = n => n.pins.map(a => a.k);
    for (const a of all) if (!ok(a.k)) add('err', 'off', { pin: pinName(a) }, [a.k]);
    for (const [k, list] of pinAt) if (list.length > 1) add('err', 'two', { pins: list.map(pinName).join(' + '), hole: holeName(...unkey(k)) }, [k]);
    for (const w of s.wires) {
      const bad = (w.kind === 'bare' ? wireKeys.get(w.id) : w.pts.map(p => key(...p))).filter(k => !ok(k));
      if (bad.length) add('err', 'wireoff', {}, bad);
    }
    for (const n of nets) {
      if (n.gnd && n.sup.length) add('err', 'short', { sup: n.sup.join(', ') }, keysOf(n));
      if (n.sup.includes('5V') && n.sup.includes('3V3')) add('warn', 'supplies', { sup: '5V + 3V3' }, keysOf(n));
      if (n.want.length > 1) add('err', 'wrong', { nets: n.want.map(i => s.sch.nets[i].name).join(' + ') }, n.pins.filter(a => wanted(a) !== undefined).map(a => a.k));
    }
    for (const p of s.parts) {
      const sp = P.spec(p), mine = all.filter(a => a.p === p), nums = new Set(mine.map(a => a.q.num));
      const by = new Map();
      for (const a of mine) { const n = netOf.get(a.k); if (!by.has(n)) by.set(n, []); by.get(n).push(a); }
      for (const g of by.values()) {
        const names = [...new Set(g.map(a => (sp.tieNum || !a.q.n ? a.q.num : a.q.n)))];
        if (names.length < 2 || (s.sch && new Set(g.map(wanted)).size === 1 && wanted(g[0]) !== undefined)) continue;
        if (sp.mcu) { if (g.filter(a => !isGnd(a) && !isSup(a)).length > 1) add('warn', 'joined', { ref: p.ref, pins: names.join(', ') }, g.map(a => a.k)); }
        else if (nums.size === 2) add('err', 'shorted', { ref: p.ref }, g.map(a => a.k));
        else if (sp.pkg === 'to92' || sp.pkg === 'to220') add('warn', 'joined', { ref: p.ref, pins: names.join(', ') }, g.map(a => a.k));
      }
      if (sp.cat === 'ic' || sp.cat === 'reg') {
        const open = mine.filter(a => (isGnd(a) || isSup(a)) && nets[netOf.get(a.k)].names.length < 2);
        if (open.length) add('warn', 'nopower', { pins: open.map(pinName).join(', ') }, open.map(a => a.k));
      }
      if (!P.valueOk(p)) add('warn', 'value', { ref: p.ref, value: p.value }, [mine[0].k]);
    }
    const refs = new Map();
    for (const p of s.parts) refs.set(p.ref, [...(refs.get(p.ref) || []), p]);
    for (const [ref, list] of refs) if (list.length > 1) add('warn', 'dup', { ref }, list.map(p => P.world(p)[0].k));
    for (const w of s.wires) for (const pt of [w.pts[0], w.pts[w.pts.length - 1]]) {
      const k = key(...pt);
      if (!pinAt.has(k) && touch.get(k) < 2) add('warn', 'loose', { hole: holeName(...pt) }, [k]);
      if (!plated && w.kind === 'top' && pinAt.has(k)) add('warn', 'unplated', { pin: pinName(pinAt.get(k)[0]) }, [k]);
    }
    // bodies in the way; modules sit on headers, small parts fit under them
    const boxes = s.parts.map(p => ({ p, b: P.worldBox(p), high: P.spec(p).cat === 'module' }));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i], B = boxes[j], e = .12;
      if (A.high !== B.high) continue;
      if (A.b[0] + e < B.b[2] && B.b[0] + e < A.b[2] && A.b[1] + e < B.b[3] && B.b[1] + e < A.b[3]) add('warn', 'overlap', { a: A.p.ref, b: B.p.ref }, [P.world(A.p)[0].k, P.world(B.p)[0].k]);
    }
    // bare wires: crossing between holes, or squeezing past a pad of another net
    const segs = [];
    for (const w of s.wires) if (w.kind === 'bare') for (let i = 1; i < w.pts.length; i++) segs.push({ a: w.pts[i - 1], b: w.pts[i], n: netOf.get(wireKeys.get(w.id)[0]) });
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const A = segs[i], B = segs[j];
      if (A.n === B.n) continue;
      const c = crossing(A.a, A.b, B.a, B.b);
      if (c) add('err', 'cross', { hole: holeName(Math.round(c[0]), Math.round(c[1])) }, [key(...A.a), key(...A.b), key(...B.a), key(...B.b)], c);
    }
    for (const g of segs) {
      if (straight(g.a, g.b)) continue;
      for (const [k, n] of netOf) {
        if (n === g.n) continue;
        const p = unkey(k);
        if (distance(p, g.a, g.b) < .42) add('err', 'near', { hole: holeName(...p) }, [k]);
      }
    }
    issues.sort((a, b) => (a.sev === 'err' ? 0 : 1) - (b.sev === 'err' ? 0 : 1));

    // ---- schematic: what is still missing
    const rats = [];
    if (s.sch) for (const [i, n] of s.sch.nets.entries()) {
      const groups = new Map();
      for (const a of all) if (wanted(a) === i) { const g = netOf.get(a.k); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(unkey(a.k)); }
      const left = [...groups.values()];
      while (left.length > 1) {   // join the closest groups first
        let best = null;
        for (let b = 1; b < left.length; b++) for (const p of left[0]) for (const q of left[b]) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!best || d < best.d) best = { d, p, q, b }; }
        rats.push({ net: n.name, a: best.p, b: best.q });
        left[0].push(...left.splice(best.b, 1)[0]);
      }
    }
    return { nets, netOf, pinAt, listed, issues, rats, removed, inside, ok };
  }

  // ---- edits ---------------------------------------------------------------------

  // Move parts and wires by (dx, dy) starting from the design `from`. Wire points sitting on a pin of a
  // moved part go with it unless `detach`. Returns the new parts and wires.
  function move(from, ids, dx, dy, detach) {
    const parts = from.parts.map(p => (ids.has(p.id) ? { ...p, x: p.x + dx, y: p.y + dy } : p));
    return { parts, wires: follow(from, parts, ids, dx, dy, detach) };
  }
  // Wires after parts changed place: `parts` are the new parts, ids the changed ones.
  function follow(from, parts, ids, dx, dy, detach) {
    const to = new Map(), fixed = new Set();
    from.parts.forEach((p, i) => { const a = P.world(p); if (!ids.has(p.id)) { a.forEach(q => fixed.add(q.k)); return; } const b = P.world(parts[i]); a.forEach((q, j) => b[j] && to.set(q.k, [b[j].wx, b[j].wy])); });
    const busy = new Set(parts.flatMap(p => P.world(p).map(q => q.k)));
    return from.wires.map(w => {
      if (ids.has(w.id)) return { ...w, pts: w.pts.map(([x, y]) => [x + dx, y + dy]) };
      if (detach) return w;
      const moved = w.pts.map(p => { const k = key(...p); return to.has(k) && !fixed.has(k) ? to.get(k) : p; });
      if (moved.every((p, i) => p === w.pts[i])) return w;
      return { ...w, pts: reroute(w, moved, busy) };
    });
  }
  // keep bare wires on the grid directions after their points moved
  function reroute(w, pts, busy) {
    if (w.kind !== 'bare') return tidy(pts);
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) out.push(...(straight(w.pts[i - 1], w.pts[i]) ? route(pts[i - 1], pts[i], busy).slice(1) : [pts[i]]));
    return simplify(out);
  }
  // remove points in the middle of a straight line
  function simplify(pts) {
    pts = tidy(pts);
    return pts.filter((p, i) => {
      if (!i || i === pts.length - 1) return true;
      const a = pts[i - 1], b = pts[i + 1], ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
      return ux * vy - uy * vx !== 0 || ux * vx + uy * vy < 0;
    });
  }
  function nextRef(parts, pre) {
    let n = 0;
    for (const p of parts) { const m = p.ref.match(/^([A-Za-z]+)(\d+)$/); if (m && m[1] === pre) n = Math.max(n, +m[2]); }
    return pre + (n + 1);
  }

  return { COLORS, KINDS, key, unkey, holeName, rowName, empty, normalize, analyze, lattice, route, straight, simplify, move, follow, reroute, nextRef, pinName };
})();
if (typeof module !== 'undefined') module.exports = Model;
