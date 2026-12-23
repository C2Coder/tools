'use strict';

(() => {
const { key, unkey, holeName, rowName, COLORS } = Model;
const { esc } = Render;
const style = document.createElement('style');
style.textContent = Render.CSS;
document.head.append(style);

const el = Object.fromEntries(['pb', 'svg', 'g_board', 'g_over', 'stage', 'props', 'tab', 'todo', 'lib', 'q', 'status', 'left', 'right', 'info', 'toast', 'f_name', 'colors'].map(id => [id, document.getElementById(id)]));
const PRESETS = [['2 × 8 cm', 28, 8], ['3 × 7 cm', 24, 10], ['4 × 6 cm', 20, 14], ['5 × 7 cm', 24, 18], ['7 × 9 cm', 30, 24]];
const NAMED = Object.fromEntries(Object.entries(Parts.T).map(([id, s]) => [id, s.name || t('js.p.' + id)]));
const typeName = p => NAMED[p.type].replace(' 2×N', '') + (Parts.spec(p).n && !['dip', 'custom'].includes(p.type) ? ` ${Parts.spec(p).pkg === 'strip2' ? '2×' : Parts.spec(p).pkg === 'strip' ? '1×' : ''}${p.n}` : '');
const phone = matchMedia('(max-width: 900px)');

// ---- state -------------------------------------------------------------------

let S, A, id = null;                       // design, analysis, storage id
let sel = new Set(), tool = 'select', kind = 'bare', color = COLORS[0];
let placing = null, drawing = null, drag = null, hover = null, mark = null, flash = null, space = false, clip = null, pointer = 'mouse';
let mirror = false, mode = 'design', tab = 'check', hideDone = false;
const undo = [], redo = [];
const show = { labels: true, parts: true, bottom: true, top: true, xray: false, ...Store.get('perfboard:view', {}) };

const snap = () => JSON.stringify(S);
const item = i => S.parts.find(p => p.id === i) || S.wires.find(w => w.id === i);
const isWire = o => !!o.pts;
const newId = () => 'i' + S.seq++;
const selected = () => [...sel].map(item).filter(Boolean);
const only = () => (sel.size === 1 ? item([...sel][0]) : null);

function save() { if (id) Store.save(id, S); }
function commit(before) {
  if (before !== undefined && before !== snap()) { undo.push(before); if (undo.length > 200) undo.shift(); redo.length = 0; save(); }
  refresh();
}
// run an edit as one undo step
function edit(f) { const before = snap(); f(); commit(before); }
function travel(from, to) {
  if (drawing) { drawing = null; paintOver(); return; }
  if (!from.length) return;
  to.push(snap()); S = Model.normalize(JSON.parse(from.pop())); sel = new Set([...sel].filter(item)); save(); refresh();
}
function open(s, newOne) {
  S = s; id = newOne; undo.length = redo.length = 0; sel.clear(); mark = null; drawing = placing = null;
  Store.use(id); if (mode !== 'design') setMode('design');
  setTool('select'); refresh(); fit();
}
function create(s) { const i = Store.newId(); Store.save(i, s); open(s, i); }

// ---- drawing -------------------------------------------------------------------

function paint() {
  A = Model.analyze(S);
  const solder = mode === 'solder';
  el.g_board.innerHTML = Render.board(S, { mirror, ...show, holes: tool === 'holes', done: solder ? (hideDone ? 'hide' : 'dim') : 'full' });
}
const V = (x, y) => [mirror ? S.board.cols - 1 - x : x, y];
const pathOf = pts => Render.path(pts, S.board.cols, mirror);
const ring = (k, c, r) => { const [x, y] = V(...unkey(k)); return `<circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`; };
function netHere() {
  if (drag || placing || !hover || mode === 'solder') return null;
  const i = A.netOf.get(key(...hover)), n = i === undefined ? null : A.nets[i];
  return n && n.pins.length + n.wires.length > 1 ? n : null;
}
function paintOver() {
  let g = '';
  const marked = mark !== null ? A.nets[A.netOf.get(mark)] : null, net = netHere() || marked;
  el.g_board.classList.toggle('dim', !!marked);
  if (net) {
    for (const i of net.wires) { const w = item(i); if (w) g += `<path class="o-net" d="${pathOf(w.pts)}"/>`; }
    for (const k of new Set(net.pins.map(a => a.k))) g += ring(k, 'o-pin', .42);
  }
  if (mode === 'design') {
    for (const r of A.rats) { const [x1, y1] = V(...r.a), [x2, y2] = V(...r.b); g += `<line class="o-rat" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; }
    const seen = new Set();
    for (const i of A.issues) {
      if (i.at) { const [x, y] = V(...i.at); g += `<circle class="o-err" cx="${x}" cy="${y}" r=".35"/>`; continue; }
      for (const k of i.keys) if (!seen.has(k)) { seen.add(k); g += ring(k, i.sev === 'err' ? 'o-err' : 'o-warn', .47); }
    }
  }
  for (const o of selected()) {
    if (isWire(o)) g += `<path class="o-sel" d="${pathOf(o.pts)}"/>`;
    else { const [a, b, c, d] = Parts.worldBox(o), x = mirror ? S.board.cols - 1 - c : a; g += `<rect class="o-sel" x="${x - .1}" y="${b - .1}" width="${c - a + .2}" height="${d - b + .2}"/>`; }
  }
  const one = only();
  if (one && isWire(one) && tool === 'select' && mode === 'design') {
    const r = Math.max(.24, 7 / view.s);
    one.pts.forEach((p, i) => { const [x, y] = V(...p); g += `<circle class="o-h" data-h="${i}" cx="${x}" cy="${y}" r="${r}"/>`; });
    for (let i = 1; i < one.pts.length; i++) { const [a, b] = V(...one.pts[i - 1]), [c, d] = V(...one.pts[i]); if (Math.hypot(a - c, b - d) > 1.5) g += `<circle class="o-m" data-m="${i}" cx="${(a + c) / 2}" cy="${(b + d) / 2}" r="${r * .7}"/>`; }
  }
  if (flash) for (const k of flash) g += ring(k, 'o-flash', .7);
  if (drag && drag.kind === 'box' && drag.to) { const [a, b] = drag.from, [c, d] = drag.to; g += `<rect class="o-box" x="${Math.min(a, c)}" y="${Math.min(b, d)}" width="${Math.abs(a - c)}" height="${Math.abs(b - d)}"/>`; }
  if (hover && mode === 'design' && tool !== 'select' && !placing) g += ring(key(...hover), 'o-hole', .44);
  if (drawing) {
    const pts = hover ? extend(hover) : drawing.pts;
    g += `<path class="o-draw" style="stroke:${drawing.kind === 'bare' ? '#f7f9f9' : color}" d="${pathOf(pts)}"/>` + drawing.pts.map(p => ring(key(...p), 'o-dot', .17)).join('');
  }
  if (placing && hover) {
    const p = placedAt(hover);
    g += `<g class="ghost">${p.wires.map(w => Render.wire(w, S.board.cols, mirror)).join('')}${p.parts.map(q => Render.part(q, S.board.cols, { mirror })).join('')}</g>`;
  }
  el.g_over.innerHTML = g;
}

// ---- view -----------------------------------------------------------------------

let view = { x: -3, y: -3, s: 26 }, fitted = false;
function applyView() {
  const r = el.stage.getBoundingClientRect();
  if (r.width && r.height) el.svg.setAttribute('viewBox', `${view.x} ${view.y} ${r.width / view.s} ${r.height / view.s}`);
}
function frame(x0, y0, x1, y1, max = 64) {
  const r = el.stage.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  view.s = Math.max(4, Math.min(max, r.width / (x1 - x0), r.height / (y1 - y0)));
  view.x = (x0 + x1) / 2 - r.width / view.s / 2; view.y = (y0 + y1) / 2 - r.height / view.s / 2;
  applyView(); paintOver();
  return true;
}
function fit() { const e = Render.extent(S), c = S.board.cols - 1; fitted = frame(mirror ? c - e[2] : e[0], e[1], mirror ? c - e[0] : e[2], e[3]); }
function zoom(f, ux, uy) {
  const r = el.stage.getBoundingClientRect();
  ux ??= view.x + r.width / view.s / 2; uy ??= view.y + r.height / view.s / 2;
  const s = Math.min(150, Math.max(4, view.s * f));
  view.x = ux - (ux - view.x) * view.s / s; view.y = uy - (uy - view.y) * view.s / s; view.s = s;
  applyView();
}
// bring holes into view and blink them
function reveal(keys) {
  const P = keys.map(k => V(...unkey(k)));
  if (!P.length) return;
  const X = P.map(p => p[0]), Y = P.map(p => p[1]), m = 4;
  frame(Math.min(...X) - m, Math.min(...Y) - m, Math.max(...X) + m, Math.max(...Y) + m, Math.max(view.s, 34));
  const f = flash = keys; paintOver();
  setTimeout(() => { if (flash === f) { flash = null; paintOver(); } }, 1600);
}
const user = e => { const r = el.svg.getBoundingClientRect(); return [view.x + (e.clientX - r.left) / view.s, view.y + (e.clientY - r.top) / view.s]; };
const gridOf = e => { const [x, y] = user(e); return V(Math.round(x), Math.round(y)); };
new ResizeObserver(() => { if (fitted) applyView(); else fit(); }).observe(el.stage);

// ---- edits -----------------------------------------------------------------------

function turn() {
  const dir = mirror ? 3 : 1;
  if (placing) { spin(placing, dir); paintOver(); return; }
  const list = selected();
  if (!list.length) return;
  edit(() => {
    const from = { parts: S.parts, wires: S.wires }, ids = new Set(sel), g = JSON.parse(JSON.stringify({ parts: list.filter(o => !isWire(o)), wires: list.filter(isWire) }));
    if (!g.parts.length && g.wires.length === 0) return;
    spin(g, dir);
    const np = new Map(g.parts.map(p => [p.id, p])), nw = new Map(g.wires.map(w => [w.id, w]));
    S.parts = from.parts.map(p => np.get(p.id) || p);
    S.wires = Model.follow(from, S.parts, ids, 0, 0, false).map(w => nw.get(w.id) || w);
  });
}
// rotate a group of parts and wires around its middle
function spin(g, dir) {
  if (g.parts.length === 1 && !g.wires.length) { Parts.rotate(g.parts[0], dir); return; }
  const [cx, cy] = middle(g), f = ([x, y]) => { const [a, b] = Parts.rot([x - cx, y - cy], dir); return [cx + a, cy + b]; };
  for (const p of g.parts) { [p.x, p.y] = f([p.x, p.y]); p.rot = (p.rot + dir) % 4; }
  for (const w of g.wires) w.pts = w.pts.map(f);
}
function middle(g) {
  const P = [...g.parts.flatMap(p => Parts.world(p).map(q => [q.wx, q.wy])), ...g.wires.flatMap(w => w.pts)], m = i => Math.floor((Math.min(...P.map(p => p[i])) + Math.max(...P.map(p => p[i]))) / 2);
  return [m(0), m(1)];
}
function remove() { if (sel.size) edit(() => { S.parts = S.parts.filter(p => !sel.has(p.id)); S.wires = S.wires.filter(w => !sel.has(w.id)); sel.clear(); }); }
function copy() { const l = selected(); if (l.length) clip = JSON.stringify({ parts: l.filter(o => !isWire(o)), wires: l.filter(isWire) }); }
function paste() { if (clip) startPlace(JSON.parse(clip)); }
function nudge(dx, dy) { if (sel.size) edit(() => Object.assign(S, Model.move(S, sel, mirror ? -dx : dx, dy, false))); }

function startPlace(g) {
  if (drawing) finish();
  setTool('select');
  g.parts.forEach(p => { delete p.done; }); g.wires.forEach(w => { delete w.done; });
  placing = g; sel.clear();
  panels(); closeSheets(); uiTool(); paintOver();
}
function placedAt([x, y]) {
  const [cx, cy] = middle(placing), dx = x - cx, dy = y - cy, parts = [];
  for (const p of placing.parts) {
    const free = placing.keep && !S.parts.some(q => q.ref === p.ref);
    parts.push({ ...p, x: p.x + dx, y: p.y + dy, ref: free ? p.ref : Model.nextRef([...S.parts, ...parts], (p.ref.match(/^[A-Za-z]+/) || [Parts.spec(p).pre])[0]) });
  }
  return { parts, wires: placing.wires.map(w => ({ ...w, pts: w.pts.map(q => [q[0] + dx, q[1] + dy]) })) };
}
function place(g, again) {
  edit(() => {
    const p = placedAt(g);
    sel.clear();
    for (const o of [...p.parts, ...p.wires]) { o.id = newId(); sel.add(o.id); }
    S.parts.push(...p.parts); S.wires.push(...p.wires);
    if (!again || placing.keep) placing = null;
  });
  uiTool();
}

const busyHoles = () => new Set([...A.pinAt.keys(), ...S.wires.flatMap(w => (w.kind === 'bare' ? Model.lattice(w.pts) : [w.pts[0], w.pts[w.pts.length - 1]]).map(p => key(...p)))]);
function extend(g) {
  const p = drawing.pts, last = p[p.length - 1];
  if (last[0] === g[0] && last[1] === g[1]) return p;
  return drawing.kind === 'bare' ? [...p, ...Model.route(last, g, drawing.busy).slice(1)] : [...p, g];
}
function addPoint(g, more) {
  if (!A.ok(key(...g))) return;
  if (!drawing) { drawing = { kind, pts: [g], busy: busyHoles() }; uiTool(); paintOver(); return; }
  const last = drawing.pts[drawing.pts.length - 1];
  if (last[0] === g[0] && last[1] === g[1]) { finish(); return; }
  drawing.pts = extend(g);
  // done when it reaches something to connect to; Shift keeps going
  if (!more && (drawing.kind !== 'bare' || drawing.busy.has(key(...g)))) { finish(); return; }
  uiTool(); paintOver();
}
function finish() {
  const d = drawing; drawing = null;
  if (d && d.pts.length > 1) edit(() => { S.wires.push({ id: newId(), kind: d.kind, pts: Model.simplify(d.pts), color }); });
  uiTool(); paintOver();
}
function eraseAt(i, g) {
  const o = item(i);
  if (!o) return;
  edit(() => {
    S.parts = S.parts.filter(p => p !== o); S.wires = S.wires.filter(w => w !== o); sel.delete(i);
    if (!isWire(o) || o.kind !== 'bare') return;
    // cut only the clicked segment out of a bare wire
    let n = 0, best = 9;
    for (let k = 1; k < o.pts.length; k++) { const [a, b] = o.pts[k - 1], [c, d] = o.pts[k], f = Math.max(0, Math.min(1, ((g[0] - a) * (c - a) + (g[1] - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))), h = Math.hypot(g[0] - a - f * (c - a), g[1] - b - f * (d - b)); if (h < best) { best = h; n = k; } }
    for (const pts of [o.pts.slice(0, n), o.pts.slice(n)]) if (pts.length > 1) S.wires.push({ ...o, id: newId(), pts });
  });
}
function hole(g, gone) {
  const k = key(...g), l = S.board.removed;
  if (!A.inside(...g) || l.includes(k) === gone) return;
  S.board.removed = gone ? [...l, k] : l.filter(x => x !== k);
  paint(); paintOver();
}
function toggleDone(i) { edit(() => { const o = item(i); if (o.done) delete o.done; else o.done = true; }); }

// ---- pointer -----------------------------------------------------------------------

const touches = new Map();
let pinch = null;
// nearest item under the pointer: exact hit first, then a few pixels around (wires are thin)
function hit(e) {
  const at = (x, y) => { const n = document.elementFromPoint(x, y)?.closest?.('[data-id]'); return n && el.g_board.contains(n) ? n.dataset.id : null; };
  const r = e.pointerType === 'touch' ? 12 : 5;
  for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const i = at(e.clientX + dx, e.clientY + dy); if (i) return i; }
  return null;
}
function startPan(e) { drag = { kind: 'pan', x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; el.stage.classList.add('pan'); }
function abortDrag() { if (drag && drag.before) { S = Model.normalize(JSON.parse(drag.before)); paint(); } drag = null; el.stage.classList.remove('pan'); }

el.svg.addEventListener('pointerdown', e => {
  pointer = e.pointerType;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  closeMenus();
  el.svg.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, e);
  if (touches.size === 2) {
    abortDrag();
    const [a, b] = [...touches.values()];
    const [ux, uy] = user({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 });
    pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), ux, uy, s: view.s };
    hover = null; paintOver(); return;
  }
  if (touches.size > 2) return;
  const g = gridOf(e);
  hover = g;
  if (e.button === 1 || (e.button === 0 && space)) { e.preventDefault(); startPan(e); return; }
  if (e.button === 2) { if (drawing) finish(); else if (placing) stop(); else if (tool !== 'select') setTool('select'); return; }
  if (e.button) return;
  if (mode === 'solder') { drag = { kind: 'tap', id: hit(e), e }; return; }
  if (placing) { place(g, e.shiftKey); return; }
  if (tool === 'wire') { const was = drawing; addPoint(g, e.shiftKey); if (!was && drawing) drag = { kind: 'draw', g }; return; }
  if (tool === 'holes') { if (!A.inside(...g)) return; drag = { kind: 'holes', gone: !A.removed.has(key(...g)), before: snap() }; hole(g, drag.gone); return; }
  if (tool === 'erase') { const i = hit(e); if (i) { const [x, y] = user(e); eraseAt(i, V(x, y)); } return; }
  // select
  const h = e.target.dataset, w = only();
  if (w && (h.h || h.m)) { drag = { kind: 'point', id: w.id, from: w, i: +(h.h || h.m), mid: !h.h, before: snap(), busy: busyHoles() }; return; }
  const i = hit(e);
  if (i) {
    if (e.shiftKey || e.ctrlKey || e.metaKey) { if (sel.has(i)) sel.delete(i); else sel.add(i); panels(); paintOver(); return; }
    const fresh = !sel.has(i);
    if (fresh) sel = new Set([i]);
    drag = { kind: 'move', g, from: S, before: snap(), one: i, fresh };
    if (mark) mark = null;
    panels(); paintOver(); return;
  }
  if (e.pointerType === 'touch') { startPan(e); drag.tap = true; return; }
  drag = { kind: 'box', from: user(e), add: e.shiftKey ? new Set(sel) : new Set() };
});
el.svg.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
  if (pinch) {
    if (touches.size < 2) return;
    const [a, b] = [...touches.values()], r = el.svg.getBoundingClientRect(), s = Math.min(150, Math.max(4, pinch.s * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d));
    const cx = (a.clientX + b.clientX) / 2 - r.left, cy = (a.clientY + b.clientY) / 2 - r.top;
    view.s = s; view.x = pinch.ux - cx / s; view.y = pinch.uy - cy / s;
    applyView(); return;
  }
  if (drag && drag.kind === 'pan') { view.x = drag.vx - (e.clientX - drag.x) / view.s; view.y = drag.vy - (e.clientY - drag.y) / view.s; if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.tap = false; applyView(); return; }
  if (drag && drag.kind === 'box') { drag.to = user(e); paintOver(); return; }
  if (drag && drag.kind === 'tap') { if (Math.hypot(e.clientX - drag.e.clientX, e.clientY - drag.e.clientY) > 6) startPan(e); return; }
  const g = gridOf(e);
  if (hover && hover[0] === g[0] && hover[1] === g[1]) return;
  hover = g;
  if (drag && drag.kind === 'move') {
    const dx = g[0] - drag.g[0], dy = g[1] - drag.g[1];
    S = { ...drag.from, ...Model.move(drag.from, sel, dx, dy, e.altKey) }; drag.moved = true;
    paint();
  } else if (drag && drag.kind === 'point') {
    const w = drag.from, i = drag.i; let pts;
    if (drag.mid) { const a = w.pts.slice(0, i), b = w.pts.slice(i), r = w.kind === 'bare' ? (p, q) => Model.route(p, q, drag.busy) : (p, q) => [p, q]; pts = [...a.slice(0, -1), ...r(a[a.length - 1], g), ...r(g, b[0]).slice(1), ...b.slice(1)]; }
    else pts = Model.reroute(w, w.pts.map((p, k) => (k === i ? g : p)), drag.busy);
    pts = Model.simplify(pts);
    if (pts.length > 1) { S.wires = S.wires.map(x => (x.id === w.id ? { ...w, pts } : x)); paint(); }
  } else if (drag && drag.kind === 'holes') hole(g, drag.gone);
  paintOver(); status();
});
function up(e) {
  touches.delete(e.pointerId);
  if (pinch) { if (!touches.size) pinch = null; return; }
  const d = drag; drag = null; el.stage.classList.remove('pan');
  if (!d) return;
  if (d.kind === 'move') {
    if (d.moved) commit(d.before);
    else { if (!d.fresh && sel.size > 1) { sel = new Set([d.one]); } panels(); paintOver(); }
  } else if (d.kind === 'point' || d.kind === 'holes') commit(d.before);
  else if (d.kind === 'tap') { if (d.id && e.type === 'pointerup') toggleDone(d.id); }
  else if (d.kind === 'draw') { if (drawing && hover && (hover[0] !== d.g[0] || hover[1] !== d.g[1])) addPoint(hover, e.shiftKey); }   // press, drag, release
  else if (d.kind === 'pan') { if (d.tap) clear(); }
  else if (d.kind === 'box') {
    if (!d.to) { clear(); return; }
    const [x0, x1] = [d.from[0], d.to[0]].map(x => V(x, 0)[0]).sort((a, b) => a - b), [y0, y1] = [d.from[1], d.to[1]].sort((a, b) => a - b), inn = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    sel = d.add;
    for (const p of S.parts) { const b = Parts.worldBox(p); if (inn((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) && Parts.world(p).some(q => inn(q.wx, q.wy))) sel.add(p.id); }
    for (const w of S.wires) if (w.pts.every(p => inn(...p))) sel.add(w.id);
    panels(); paintOver();
  }
}
function clear() { sel.clear(); mark = null; panels(); paintOver(); }
el.svg.addEventListener('pointerup', up);
el.svg.addEventListener('pointercancel', up);
el.svg.addEventListener('pointerleave', () => { if (!drag) { hover = null; paintOver(); status(); } });
el.svg.addEventListener('contextmenu', e => e.preventDefault());
el.svg.addEventListener('dblclick', e => {
  if (drawing) { finish(); return; }
  const o = only();
  if (o && !isWire(o) && tool === 'select' && mode === 'design') { openSheet('props'); const f = el.props.querySelector('[data-f=value]') || el.props.querySelector('[data-f=ref]'); if (f) { f.focus(); f.select(); } }
});
el.svg.addEventListener('wheel', e => {
  e.preventDefault();
  const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  // two-finger scrolling on a touchpad pans, a mouse wheel and pinch zoom
  if (!e.ctrlKey && e.deltaMode === 0 && (e.deltaX || Math.abs(e.deltaY) < 50)) { view.x += e.deltaX / view.s; view.y += e.deltaY / view.s; applyView(); }
  else zoom(Math.exp(-dy * (e.ctrlKey ? .01 : .002)), ...user(e));
}, { passive: false });

// ---- keyboard ------------------------------------------------------------------------

function stop() { if (drawing) drawing = null; else if (placing) placing = null; else if (tool !== 'select') { setTool('select'); return; } else clear(); uiTool(); paintOver(); }
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (closeMenus()) return; if (e.target.matches('input, select')) { e.target.blur(); return; } stop(); return; }
  const k = e.key.toLowerCase(), design = mode === 'design';
  if (e.target.matches('input:not([type=checkbox]), textarea') || e.altKey || (e.target.matches('select') && !/^[a-z]$|^delete$/.test(k))) return;
  if (e.target.matches('select')) e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    if (!design || (k === 'c' && String(getSelection()))) return;
    const f = { z: () => (e.shiftKey ? travel(redo, undo) : travel(undo, redo)), y: () => travel(redo, undo), c: copy, x: () => { copy(); remove(); }, v: paste, d: () => { copy(); if (sel.size) paste(); }, a: () => { sel = new Set([...S.parts, ...S.wires].map(o => o.id)); panels(); paintOver(); } }[k];
    if (f) { e.preventDefault(); f(); }
    return;
  }
  if (e.key === ' ') { if (e.target.matches('button, a')) return; space = true; e.preventDefault(); return; }
  if (k === 'f') { setSide(!mirror); return; }
  if (k === '0') { fit(); return; }
  if (k === '+' || k === '=') { zoom(1.25); return; }
  if (k === '-') { zoom(.8); return; }
  if (!design) return;
  if (k === '/') { e.preventDefault(); openSheet('left'); el.q.focus(); el.q.select(); return; }
  if (k === 'r') { turn(); return; }
  if (k === 'enter' && drawing) { finish(); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); return; }
  const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (arrow) { if (sel.size) { e.preventDefault(); nudge(...arrow); } return; }
  const to = { v: 'select', w: 'wire', h: 'holes', e: 'erase' }[k], kd = { b: 'bare', i: 'under', j: 'top' }[k];
  if (to) setTool(to); else if (kd) { setKind(kd); setTool('wire'); }
});
document.addEventListener('keyup', e => { if (e.key === ' ') space = false; });

// ---- toolbar ----------------------------------------------------------------------------

const toolSeg = seg('tools', v => setTool(v)), kindSeg = seg('kinds', v => { setKind(v); }), sideSeg = seg('side', v => setSide(v === 'bottom')), modeSeg = seg('mode', v => setMode(v));
const tabSeg = seg('tabs', v => { tab = v; paintTab(); });
function setTool(v) { if (drawing) finish(); tool = v; placing = null; if (v !== 'select') { sel.clear(); panels(); } paint(); uiTool(); paintOver(); status(); }
function setKind(v) { if (drawing) finish(); kind = v; uiTool(); }
function setSide(b) {
  if (b === mirror) return;
  // keep the same spot of the board in the middle
  const w = el.stage.getBoundingClientRect().width / view.s;
  view.x = S.board.cols - 1 - view.x - w; mirror = b; hover = null;
  sideSeg.set(b ? 'bottom' : 'top'); applyView(); paint(); paintOver();
}
let sideBefore = false;
function setMode(v) {
  if (v === mode) return;
  if (drawing) finish();
  placing = null; tool = 'select'; sel.clear(); mark = null; mode = v; modeSeg.set(v); el.pb.dataset.mode = v; closeSheets();
  if (v === 'solder') { sideBefore = mirror; setSide(true); } else setSide(sideBefore);
  refresh(); uiTool(); fit();
}
const swatches = (cur, list, act) => list.map(([v, c]) => `<button type="button" class="swatch${v === cur ? ' on' : ''}" style="background:${c}" data-${act}="${v}" aria-label="${v}"></button>`).join('');
function uiTool() {
  const wire = tool === 'wire' && !placing, id = i => document.getElementById(i);
  toolSeg.set(placing ? '' : tool); kindSeg.set(kind);
  id('kinds').hidden = !wire;
  el.colors.hidden = !wire || kind === 'bare';
  el.colors.innerHTML = swatches(color, COLORS.map(c => [c, c]), 'color');
  id('finish').hidden = !(drawing && drawing.pts.length > 1);
  id('turn').hidden = id('cancel').hidden = !placing;
  el.stage.classList.toggle('cross', tool !== 'select' || !!placing);
}
el.colors.onclick = e => { const c = e.target.dataset.color; if (c) { color = c; uiTool(); } };
const on = (i, f) => { document.getElementById(i).onclick = f; };
on('finish', finish); on('turn', turn); on('cancel', stop); on('undo', () => travel(undo, redo)); on('redo', () => travel(redo, undo));
on('z_in', () => zoom(1.25)); on('z_out', () => zoom(.8)); on('z_fit', fit);

for (const c of $$('[data-show]')) {
  c.checked = show[c.dataset.show];
  c.onchange = () => { show[c.dataset.show] = c.checked; Store.set('perfboard:view', show); paint(); paintOver(); };
}

function closeMenus() { const o = $$('.menu.open'); o.forEach(m => m.classList.remove('open')); return o.length; }
for (const m of $$('.menu')) m.firstElementChild.onclick = () => { const was = m.classList.contains('open'); closeMenus(); if (!was) { m.classList.add('open'); if (m.contains(el.f_name)) fileMenu(); } };
document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) closeMenus(); });

// phone: side panels are sheets over the board
function closeSheets() { el.pb.removeAttribute('data-sheet'); $$('#nav button').forEach(b => b.classList.remove('on')); }
function openSheet(v) { if (!phone.matches) return; el.pb.dataset.sheet = v; $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); }
$$('#nav button').forEach(b => { b.onclick = () => (el.pb.dataset.sheet === b.dataset.v ? closeSheets() : openSheet(b.dataset.v)); });

let toastTimer;
function toast(s) { el.toast.textContent = s; el.toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.toast.hidden = true; }, 3500); }

// ---- library ---------------------------------------------------------------------------

const LIB = Object.entries(Parts.T).map(([id, s]) => {
  const p = Parts.make({ type: id });
  if (s.labels && s.pkg === 'to92') p.labels = [];
  return { id, s, cat: s.cat, name: NAMED[id], sub: s.sub || '', svg: null, p, q: plain([NAMED[id], s.sub, id, I18N['js.a.' + id]].join(' ')) };
});
function plain(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
const row = (l, value) => `<button type="button" class="lib" data-add="${l.id}"${value ? ` data-value="${esc(value)}"` : ''}><span class="th">${l.svg || (l.svg = Render.thumb(l.p))}</span><span>${esc(value ? value + ' ' : '')}${esc(l.name)}${l.sub ? `<small>${esc(l.sub)}</small>` : ''}</span></button>`;
let openCats = new Set(['passive']);
function paintLib() {
  const q = plain(el.q.value.trim());
  let h = '';
  const left = S.sch ? S.sch.parts.filter(p => !S.parts.some(a => a.ref === p.ref)) : [];
  if (left.length && !q) h += `<h2>${t('js.sch')} <b>${left.length}</b></h2>` + left.map(p => `<button type="button" class="lib" data-sch="${esc(p.ref)}"><span class="th">${Render.thumb(p)}</span><span>${esc(p.ref)}<small>${esc([Parts.valueText(p), typeName(p)].filter((v, i, a) => v && a.indexOf(v) === i).join(' · '))}</small></span></button>`).join('');
  if (q) {
    const raw = el.q.value.trim(), v = Parts.parseValue(raw), byVal = [];
    if (Number.isFinite(v)) {
      if (/[pnuµμ]\d*F?$|F$/i.test(raw) && !/h$/i.test(raw)) byVal.push(...(v >= 1e-6 ? ['elec', 'cer', 'film'] : ['cer', 'film', 'elec']));
      else if (/h$/i.test(raw)) byVal.push('ind');
      else byVal.push('res', 'trim', 'trimt');
      if (/[um]$/i.test(raw)) byVal.push('ind');
    }
    const found = LIB.filter(l => q.split(/\s+/).every(w => l.q.includes(w)));
    h += byVal.map(i => row(LIB.find(l => l.id === i), raw)).join('') + found.map(l => row(l)).join('') || `<p class="none">${t('js.nothing')}</p>`;
  } else for (const c of Parts.CATS) h += `<details data-cat="${c}"${openCats.has(c) ? ' open' : ''}><summary>${t('js.c.' + c)}</summary>${LIB.filter(l => l.cat === c).map(l => row(l)).join('')}</details>`;
  el.lib.innerHTML = h;
}
el.q.addEventListener('input', paintLib);
el.q.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = el.lib.querySelector('.lib'); if (b) { pick(b); el.q.blur(); } } });
el.lib.addEventListener('toggle', e => { const c = e.target.dataset.cat; if (c) { if (e.target.open) openCats.add(c); else openCats.delete(c); } }, true);
function pick(b) {
  if (b.dataset.sch) { const p = S.sch.parts.find(a => a.ref === b.dataset.sch); startPlace({ parts: [{ ...p, x: 0, y: 0 }], wires: [], keep: true }); return; }
  const p = Parts.make({ type: b.dataset.add, value: b.dataset.value });
  p.ref = Parts.spec(p).pre + '1';
  startPlace({ parts: [p], wires: [] });
}
// click, or drag straight onto the board
let pull = null;
el.lib.addEventListener('pointerdown', e => { const b = e.target.closest('.lib'); if (b && e.pointerType === 'mouse' && !e.button) { e.preventDefault(); pull = { b, x: e.clientX, y: e.clientY }; } });
el.lib.addEventListener('click', e => { const b = e.target.closest('.lib'); if (b) pick(b); });
const over = e => { const r = el.stage.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
window.addEventListener('pointermove', e => {
  if (!pull) return;
  if (!pull.on && Math.hypot(e.clientX - pull.x, e.clientY - pull.y) > 8) { pick(pull.b); pull.on = true; }
  if (pull.on && over(e)) { hover = gridOf(e); paintOver(); }
});
window.addEventListener('pointerup', e => { const p = pull; pull = null; if (p && p.on) { if (over(e)) place(gridOf(e), e.shiftKey); else stop(); } });

// ---- properties ---------------------------------------------------------------------------

const btns = more => `<div class="btns">${more || ''}<button type="button" class="btn" data-a="turn">${t('js.rotate')}</button><button type="button" class="btn" data-a="dup">${t('js.duplicate')}</button><button type="button" class="btn" data-a="del">${t('js.delete')}</button></div>`;
const text = (f, label, v, x = '') => `<label class="f"><span>${label}</span><input id="p_${f}" data-f="${f}" value="${esc(v)}" autocomplete="off" spellcheck="false" ${x}></label>`;
const pickOne = (f, label, list, v) => `<label class="f"><span>${label}</span><select id="p_${f}" data-f="${f}">${list.map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${b}</option>`).join('')}</select></label>`;
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const mm = n => fixed(n * 2.54, 2) + ' mm';

function partProps(p) {
  const s = Parts.spec(p), f = [text('ref', t('js.ref'), p.ref, 'maxlength="12"')];
  if (s.val) f.push(text('value', t(s.val === 'name' ? 'js.name' : 'js.value'), p.value, `maxlength="24"${Parts.valueOk(p) ? '' : ' class="bad"'}`));
  if (s.span && s.span[0] !== s.span[1]) f.push(pickOne('span', t('js.span'), range(s.span[0], s.span[1]).map(n => [n, s.pkg === 'can' ? `${mm(n)}, ⌀ ${[6.3, 10, 16][n - 1]}` : n === 1 ? t('js.standing') : mm(n)]), p.span));
  if (s.rowsSel) f.push(pickOne('rows', t('js.rows'), [[1, '1'], [2, '2']], p.rows));
  if (s.n) f.push(pickOne('n', t(s.pkg === 'custom' && p.rows === 2 ? 'js.perrow' : 'js.pins'), range(s.n[0], s.n[1]).map(n => [n, s.pkg === 'strip2' ? `2 × ${n}` : s.perRow === 2 ? n * 2 : n]), p.n));
  if (p.w && p.rows !== 1) f.push(pickOne('w', t('js.width'), (s.ws || (s.rowsSel ? range(s.w[0], s.w[1]) : s.w)).map(n => [n, mm(n)]), p.w));
  let h = `<h2>${esc(typeName(p))}</h2><fieldset>${f.join('')}</fieldset>`;
  if (s.color) h += `<div class="colors">${swatches(p.color, Object.entries(Parts.LED), 'led')}</div>`;
  if (s.pn && s.pkg !== 'oled') h += `<ol class="pinout">${s.pn.map(n => `<li>${esc(n)}</li>`).join('')}</ol>`;
  if (s.labels) {
    h += `<div class="f"><span>${t('js.labels')}</span><div class="labels">${range(1, Parts.pinCount(p)).map(i => `<label><i>${i}</i><input id="p_l${i}" data-f="label" data-i="${i - 1}" value="${esc(p.labels[i - 1] || '')}" maxlength="10" autocomplete="off"></label>`).join('')}</div></div>`;
  }
  if (s.trap) h += `<div class="warn">${t('js.trap.' + s.trap)}</div>`;
  if (s.src || s.sub) h += `<p class="meta">${s.src ? `<a href="${s.src}" target="_blank" rel="noopener">Datasheet</a>` : ''}<span>${esc(s.sub || '')}</span></p>`;
  return h + btns();
}
function wireProps(l) {
  const w = l[0], same = k => l.every(x => x[k] === w[k]);
  let h = '';
  if (l.length === 1) {
    const len = w.pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - w.pts[i][0], p[1] - w.pts[i][1]), 0), n = A.nets[A.netOf.get(key(...w.pts[0]))];
    h = `<h2>${t('js.wire')}</h2><dl class="rows"><dt>${t('js.fromto')}</dt><dd>${holeName(...w.pts[0])} - ${holeName(...w.pts[w.pts.length - 1])}</dd><dt>${t('js.length')}</dt><dd>${fixed(len * 2.54, 0)} mm</dd>${n && n.name ? `<dt>${t('js.net')}</dt><dd>${esc(n.name)}</dd>` : ''}</dl>`;
  } else h = `<h2>${t('js.wires')} · ${l.length}</h2>`;
  h += `<div class="seg full">${Model.KINDS.map(k => `<button type="button" data-kind="${k}"${same('kind') && w.kind === k ? ' class="on"' : ''}>${t('js.k.' + k)}</button>`).join('')}</div>`;
  if (l.some(x => x.kind !== 'bare')) h += `<div class="colors">${swatches(same('color') ? w.color : '', COLORS.map(c => [c, c]), 'wire')}</div>`;
  return h + btns();
}
function boardProps() {
  const b = S.board, i = PRESETS.findIndex(p => p[1] === b.cols && p[2] === b.rows);
  let h = `<h2>${t('js.board')}</h2><fieldset>
    <label class="f full"><span>${t('js.size')}</span><select id="b_size" data-b="size">${PRESETS.map((p, k) => `<option value="${k}"${k === i ? ' selected' : ''}>${p[0]}</option>`).join('')}<option value=""${i < 0 ? ' selected' : ''}>${t('js.own')}</option></select></label>
    <label class="f"><span>${t('js.cols')}</span><input id="b_cols" type="number" min="2" max="120" data-b="cols" value="${b.cols}"></label>
    <label class="f"><span>${t('js.rowsb')}</span><input id="b_rows" type="number" min="2" max="120" data-b="rows" value="${b.rows}"></label></fieldset>
    <label class="chk"><input type="checkbox" id="b_plated" data-b="plated"${b.plated ? ' checked' : ''}>${t('js.plated')}</label>`;
  const x = b.removed.length ? `<button type="button" class="btn" data-a="holes">${t('js.holesback', { n: b.removed.length })}</button>` : '';
  if (S.sch) h += `<dl class="rows"><dt>${t('js.sch')}</dt><dd>${t('js.missing', { n: A.rats.length })}</dd></dl>`;
  if (x || S.sch) h += `<div class="btns">${x}${S.sch ? `<button type="button" class="btn" data-a="unsch">${t('js.unsch')}</button>` : ''}</div>`;
  return h;
}
function panels() {
  if (mode !== 'design') return;
  const l = selected(), keep = el.props.contains(document.activeElement) ? document.activeElement.id : '';
  el.props.innerHTML = !l.length ? boardProps() : l.every(isWire) ? wireProps(l) : l.length === 1 ? partProps(l[0]) : `<h2>${t('js.selected', { n: l.length })}</h2>${btns()}`;
  if (keep) document.getElementById(keep)?.focus();
}
let before = null;
el.props.addEventListener('focusin', e => { if (e.target.dataset.f) before = snap(); });
el.props.addEventListener('input', e => {
  const f = e.target.dataset.f, p = only();
  if (!p || !['ref', 'value', 'label'].includes(f)) return;
  if (f === 'label') p.labels[+e.target.dataset.i] = e.target.value.trim();
  else if (f === 'value') { p.value = e.target.value.trim(); e.target.classList.toggle('bad', !Parts.valueOk(p)); }
  else if (e.target.value.trim()) p.ref = e.target.value.trim();
  for (let i = 0; i < (p.labels || []).length; i++) p.labels[i] ??= '';
  paint(); paintOver();
});
el.props.addEventListener('change', e => {
  const { f, b } = e.target.dataset, v = e.target.value, p = only();
  if (b) {
    edit(() => {
      const B = S.board;
      if (b === 'size' && v !== '') [, B.cols, B.rows] = PRESETS[+v];
      if (b === 'plated') B.plated = e.target.checked;
      if (b === 'cols' || b === 'rows') B[b] = Math.min(120, Math.max(2, parseInt(v, 10) || B[b]));
      B.removed = B.removed.filter(k => { const [x, y] = unkey(k); return x < B.cols && y < B.rows; });
    });
    if (b !== 'plated') fit();
    return;
  }
  if (!f || !p) return;
  if (['ref', 'value', 'label'].includes(f)) {   // no rebuild of the panel, Tab must reach the next field
    if (before && before !== snap()) { undo.push(before); redo.length = 0; save(); }
    before = snap(); paintTab(); paintLib(); uiHistory(); return;
  }
  edit(() => {
    const from = { parts: S.parts, wires: S.wires }, q = Parts.make({ ...p, [f]: +v });
    S.parts = S.parts.map(a => (a === p ? q : a));
    S.wires = Model.follow(from, S.parts, new Set([p.id]), 0, 0, false);
  });
});
el.props.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset, wires = () => selected().filter(isWire);
  if (d.a === 'turn') turn();
  if (d.a === 'del') remove();
  if (d.a === 'dup') { copy(); paste(); }
  if (d.a === 'holes') edit(() => { S.board.removed = []; });
  if (d.a === 'unsch') edit(() => { delete S.sch; });
  if (d.led) edit(() => { only().color = d.led; });
  if (d.kind) edit(() => wires().forEach(w => { w.kind = d.kind; }));
  if (d.wire) edit(() => wires().forEach(w => { w.color = d.wire; }));
});

// ---- check, nets, parts ----------------------------------------------------------------------

const sortedParts = () => [...S.parts].sort((a, b) => a.ref.localeCompare(b.ref, LANG, { numeric: true }));
const partKeys = p => Parts.world(p).map(q => q.k);
function paintTab() {
  const n = A.issues.length, c = document.getElementById('n_check');
  c.textContent = n || ''; c.className = A.issues.some(i => i.sev === 'err') ? 'bad' : '';
  let h;
  if (tab === 'check') {
    h = A.issues.slice(0, 60).map((i, k) => `<button type="button" class="line ${i.sev}" data-issue="${k}">${esc(t('js.i.' + i.code, i.v))}</button>`).join('');
    if (S.sch) h += A.rats.map((r, k) => `<button type="button" class="line rat" data-rat="${k}">${esc(t('js.i.rat', { net: r.net, a: holeName(...r.a), b: holeName(...r.b) }))}</button>`).join('');
    h = h || `<p class="fine">${t('js.fine')}</p>`;
  } else if (tab === 'nets') h = A.listed.map(x => `<button type="button" class="line net${mark && A.nets[A.netOf.get(mark)] === x ? ' on' : ''}" data-net="${x.keys[0]}"><b>${esc(x.name)}</b><span>${x.names.map(esc).join(' ')}</span></button>`).join('') || `<p class="none">${t('js.nonets')}</p>`;
  else h = sortedParts().map(p => `<button type="button" class="line net" data-part="${p.id}"><b>${esc(p.ref)}</b><span>${esc([p.value, typeName(p)].filter((v, i, a) => v && a.indexOf(v) === i).join(' · '))}</span></button>`).join('') || `<p class="none">${t('js.noparts')}</p>`;
  el.tab.innerHTML = h;
}
el.tab.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset; closeSheets();
  if (d.issue) reveal(A.issues[+d.issue].keys);
  if (d.rat) { const r = A.rats[+d.rat]; reveal([key(...r.a), key(...r.b)]); }
  if (d.net) { const same = mark && A.netOf.get(mark) === A.netOf.get(d.net); mark = same ? null : d.net; sel.clear(); panels(); if (!same) reveal(A.nets[A.netOf.get(mark)].pins.map(a => a.k)); paintOver(); paintTab(); }
  if (d.part) { sel = new Set([d.part]); mark = null; panels(); reveal(partKeys(item(d.part))); }
});

// ---- soldering --------------------------------------------------------------------------------

function paintTodo() {
  if (mode !== 'solder') return;
  const groups = [
    [t('js.k.top'), S.wires.filter(w => w.kind === 'top')],
    [t('js.parts'), sortedParts().sort((a, b) => Parts.spec(a).h - Parts.spec(b).h)],
    [t('js.k.bare'), S.wires.filter(w => w.kind === 'bare')],
    [t('js.k.under'), S.wires.filter(w => w.kind === 'under')],
  ].filter(g => g[1].length);
  const all = [...S.parts, ...S.wires], n = all.filter(o => o.done).length;
  const name = o => (isWire(o) ? `<b>${holeName(...o.pts[0])} - ${holeName(...o.pts[o.pts.length - 1])}</b>${o.kind === 'bare' ? '' : `<i class="dot" style="background:${o.color}"></i>`}<span>${esc((A.nets[A.netOf.get(key(...o.pts[0]))] || {}).name || '')}</span>` : `<b>${esc(o.ref)}</b><span>${esc(o.value || typeName(o))}</span>`);
  const top = el.todo.querySelector('.list')?.scrollTop || 0;
  el.todo.innerHTML = `<div class="prog"><b>${n} / ${all.length}</b><progress max="${all.length || 1}" value="${n}"></progress></div>
    <label class="chk"><input type="checkbox" id="hide"${hideDone ? ' checked' : ''}>${t('js.hidedone')}</label>
    <div class="list">${groups.map(([h, l]) => `<h2>${h}</h2>` + l.map(o => `<label class="todo${o.done ? ' ok' : ''}" data-id="${o.id}"><input type="checkbox"${o.done ? ' checked' : ''}>${name(o)}</label>`).join('')).join('') || `<p class="none">${t('js.noparts')}</p>`}</div>
    ${n ? `<div class="btns"><button type="button" class="btn" id="undone">${t('js.undone')}</button></div>` : ''}`;
  el.todo.querySelector('.list').scrollTop = top;
}
el.todo.addEventListener('change', e => {
  if (e.target.id === 'hide') { hideDone = e.target.checked; paint(); paintOver(); return; }
  const r = e.target.closest('[data-id]'); if (r) toggleDone(r.dataset.id);
});
el.todo.addEventListener('click', e => { if (e.target.id === 'undone') edit(() => [...S.parts, ...S.wires].forEach(o => { delete o.done; })); });
el.todo.addEventListener('pointerover', e => { const r = e.target.closest('[data-id]'), i = r ? r.dataset.id : null; if (sel.has(i)) return; sel = new Set(i ? [i] : []); paintOver(); });
el.todo.addEventListener('pointerleave', () => { sel.clear(); paintOver(); });

// ---- status -------------------------------------------------------------------------------------

function status() {
  let s = '';
  if (hover && A.inside(...hover)) {
    const k = key(...hover), pins = A.pinAt.get(k), n = A.nets[A.netOf.get(k)];
    s = [holeName(...hover), pins && pins.map(Model.pinName).join(', '), n && n.name].filter(Boolean).join('   ');
  }
  el.status.textContent = s;
}
function uiHistory() { document.getElementById('undo').disabled = !undo.length; document.getElementById('redo').disabled = !redo.length; }
function refresh() {
  paint(); paintOver(); panels(); paintTab(); paintLib(); paintTodo(); status(); uiHistory();
  document.getElementById('dname').textContent = S.name || t('js.untitled');
  document.getElementById('example').hidden = !!(S.parts.length || S.wires.length);
}

// ---- designs, files, export ------------------------------------------------------------------------

const fileName = () => (plain(S.name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'perfboard');
function fileMenu() {
  el.f_name.value = S.name;
  document.getElementById('b_del').textContent = t('js.delete');
  document.getElementById('designs').innerHTML = Store.list().filter(d => d.id !== id).map(d => `<button type="button" data-open="${esc(d.id)}">${esc(d.name || t('js.untitled'))}<small>${new Date(d.t).toLocaleDateString(LANG)}</small></button>`).join('');
}
el.f_name.addEventListener('input', () => { S.name = el.f_name.value.trim(); save(); document.getElementById('dname').textContent = S.name || t('js.untitled'); });
el.f_name.addEventListener('keydown', e => { if (e.key === 'Enter') closeMenus(); });
document.getElementById('designs').onclick = e => { const b = e.target.closest('[data-open]'); if (!b) return; const s = Store.load(b.dataset.open); if (s) { closeMenus(); open(s, b.dataset.open); } };

const DO = {
  new() { create(Model.empty(S.board.cols, S.board.rows)); },
  copy() { create(Model.normalize({ ...JSON.parse(snap()), name: `${S.name || t('js.untitled')} 2` })); },
  delete(b) {
    if (b.textContent !== t('js.sure')) { b.textContent = t('js.sure'); return true; }
    Store.remove(id);
    const n = Store.list()[0], s = n && Store.load(n.id);
    if (s) open(s, n.id); else create(Model.empty());
  },
  open() { document.getElementById('file').click(); },
  kicad() { document.getElementById('netfile').click(); },
  example() { edit(() => { const n = S.name; S = example(); S.name = n; }); fit(); },
  save() { Files.text(JSON.stringify(S), fileName() + '.json', 'application/json'); },
  async share() {
    const url = location.origin + location.pathname + '#d=' + await Files.pack(S);
    try { await navigator.clipboard.writeText(url); toast(t('js.copied')); } catch { history.replaceState(null, '', url); toast(t('js.inbar')); }
  },
  png() { Files.png(Render.file(S, mirror, show), `${fileName()}-${mirror ? 'bottom' : 'top'}.png`); },
  svg() { Files.text(Render.file(S, mirror, show), `${fileName()}-${mirror ? 'bottom' : 'top'}.svg`, 'image/svg+xml'); },
  print() { Files.print(Render.file(S, false), Render.file(S, true)); },
  csv() {
    const by = new Map();
    for (const p of sortedParts()) { const k = JSON.stringify([p.value && p.value !== typeName(p) ? p.value : '', typeName(p)]); by.set(k, [...(by.get(k) || []), p.ref]); }
    Files.text(Files.csv([[t('js.qty'), t('js.ref'), t('js.value'), t('js.part')], ...[...by].map(([k, r]) => [r.length, r.join(' '), ...JSON.parse(k)])]), fileName() + '.csv', 'text/csv');
  },
};
el.pb.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && DO[b.dataset.do](b) !== true) closeMenus(); });
function readFile(inp, f) { inp.addEventListener('change', async () => { const x = inp.files[0]; inp.value = ''; if (x) f(await x.text(), x.name.replace(/\.\w+$/, '')); }); }
readFile(document.getElementById('file'), (s, name) => {
  let d = null; try { d = Model.normalize(JSON.parse(s)); } catch {}
  if (!d) { toast(t('js.badfile')); return; }
  d.name ||= name; create(d);
});
readFile(document.getElementById('netfile'), s => {
  const sch = Kicad.load(s);
  if (!sch) { toast(t('js.badnet')); return; }
  edit(() => { S.sch = sch; }); openSheet('left'); toast(t('js.netok', { n: sch.parts.length }));
});

// low-side MOSFET and a PNP high-side switch on a Nano
function example() {
  const p = (type, x, y, ref, q) => ({ type, x, y, ref, ...q }), w = (kind, pts, color) => ({ kind, pts, color });
  return Model.normalize({ ...Model.empty(24, 18),
    parts: [p('nano', 1, 1, 'U1'), p('res', 9, 4, 'R1', { value: '220' }), p('bs270', 12, 6, 'Q1'), p('res', 10, 8, 'R2', { value: '100k' }), p('bc557', 18, 8, 'Q2'), p('res', 15, 10, 'R3', { value: '1k' }),
      p('idc', 17, 1, 'J1', { n: 5, labels: ['', '', '', 'LOAD+'] }), p('hdr2', 10, 14, 'J2', { n: 8, labels: ['GND', '', 'D2', '', 'D3', '', '', '', '', '', '', '', '', '', 'LOAD-'] })],
    wires: [w('bare', [[7, 4], [9, 4]]), w('bare', [[13, 4], [13, 6]]), w('bare', [[13, 6], [13, 7], [10, 7], [10, 8]]), w('bare', [[14, 6], [14, 12], [7, 12]]), w('bare', [[10, 12], [10, 14]]), w('bare', [[19, 10], [19, 8]]),
      w('bare', [[1, 12], [0, 12], [0, 17], [21, 17], [21, 8], [20, 8]]), w('bare', [[18, 8], [18, 2]]), w('top', [[7, 7], [15, 10]], '#2a63d4'), w('top', [[7, 11], [11, 14]], '#e6be1e'), w('top', [[7, 10], [12, 14]], '#2c9a4b'), w('top', [[12, 6], [17, 14]], '#e8742a')] });
}

// ---- start -------------------------------------------------------------------------------------------

async function start() {
  const m = location.hash.match(/^#d=(.+)/);
  if (m) {
    history.replaceState(null, '', location.pathname);
    try { const s = await Files.unpack(m[1]); if (s) { create(s); return; } } catch {}
    toast(t('js.badlink'));
  }
  const cur = Store.current(), s = cur && Store.load(cur);
  if (s) open(s, cur); else create(Model.empty());
}
S = Model.empty(); A = Model.analyze(S);
start();
window.addEventListener('hashchange', () => { if (/^#d=/.test(location.hash)) start(); });
})();
