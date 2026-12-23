// Board drawing as SVG text, the same code draws the editor, thumbnails, exports and print.
'use strict';

const Render = (() => {
  const { key, unkey, rowName } = Model;
  const r3 = n => Math.round(n * 1000) / 1000;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Material colours stay the same in light and dark mode. Scoped by .pcb, travels with exported files.
  const CSS = `
.pcb .board{fill:#1f6a3d;stroke:#124628;stroke-width:.1}.pcb .board.raw{fill:#b8894c;stroke:#7f5a2c}
.pcb .pad{fill:#d5ceb6;stroke:#a49a7b;stroke-width:.04}.pcb .hole{fill:#0b150f}.pcb .rim{fill:none;stroke:rgba(0,0,0,.3);stroke-width:.04}
.pcb .gone{fill:none;stroke:#f1f5ef;stroke-width:.05;stroke-dasharray:.08 .08;opacity:.6}
.pcb .ruler{font-size:.4px;fill:#8a8478}
.pcb text{font-family:"Roboto Mono",Consolas,monospace;font-weight:500;text-anchor:middle;dominant-baseline:central;pointer-events:none}
.pcb .t{fill:#f4f7f2;paint-order:stroke;stroke:rgba(0,0,0,.65);stroke-width:.07px;stroke-linejoin:round}
.pcb .t-dk{fill:#141414}.pcb .t-ref{font-weight:700}
.pcb .trace{fill:none;stroke:#c3c9cc;stroke-width:.42;stroke-linecap:round;stroke-linejoin:round}.pcb .trace-hi{fill:none;stroke:#f7f9f9;stroke-width:.12;stroke-linecap:round;stroke-linejoin:round;opacity:.8}
.pcb .wo{fill:none;stroke:rgba(0,0,0,.6);stroke-width:.34;stroke-linecap:round;stroke-linejoin:round}.pcb .wi{fill:none;stroke-width:.24;stroke-linecap:round;stroke-linejoin:round}.pcb .we{fill:#cdd2d4;stroke:rgba(0,0,0,.5);stroke-width:.04}
.pcb .far{opacity:.45}.pcb .done{opacity:.25}.pcb .under .body{opacity:.25}
.pcb .pin{fill:#d6b04a;stroke:#7f6219;stroke-width:.04}.pcb .under .pin{fill:#cdd2d4;stroke:#858c91}.pcb .pin-h{fill:#0b150f}
.pcb .lead{stroke:#b4b9bc;stroke-width:.13;stroke-linecap:round}
.pcb .chip,.pcb .hdr{fill:#1c1e1d;stroke:#4a4f4b;stroke-width:.04}.pcb .dark{fill:#363a37}.pcb .dark-l{fill:none;stroke:#4a4f4b;stroke-width:.08}
.pcb .metal{fill:#c6cbce;stroke:#858c91;stroke-width:.04}.pcb .silk-f{fill:#f1f5ef}.pcb .plus{fill:none;stroke:#fff;stroke-width:.08}.pcb .ant{fill:none;stroke:#d6b04a;stroke-width:.12}
.pcb .b-res{fill:#d8c290;stroke:#97804f;stroke-width:.05}.pcb .b-ind{fill:#6fa287;stroke:#3f6a53;stroke-width:.05}.pcb .b-fuse{fill:#e8efef;stroke:#8a9a9a;stroke-width:.04}
.pcb .b-dio{fill:#1c1e1d;stroke:#000;stroke-width:.03}.pcb .b-glass{fill:#c9713a;stroke:#7d3f1a;stroke-width:.04}.pcb .ring{fill:#c6cbce}.pcb .ring-k{fill:#1b1b1b}
.pcb .b-cer{fill:#cf8b3b;stroke:#8a5718;stroke-width:.05}.pcb .b-film{fill:#b5382f;stroke:#76201a;stroke-width:.05}.pcb .b-xtal{fill:#c6cbce;stroke:#7d8489;stroke-width:.08}
.pcb .b-elec{fill:#23344f;stroke:#101a2b;stroke-width:.05}.pcb .b-elec-m{fill:#aeb8c6}.pcb .b-elec-t{fill:#3c4d69}
.pcb .b-trim{fill:#2160a8;stroke:#123c6d;stroke-width:.05}.pcb .b-white{fill:#eceae2;stroke:#8f8b7f;stroke-width:.04}.pcb .b-jst{fill:#c9c5b8}.pcb .b-screw{fill:#2f7d4a;stroke:#174a29;stroke-width:.05}.pcb .b-btn{fill:#4a4f4b;stroke:#000;stroke-width:.04}.pcb .b-lcd{fill:#0d1526;stroke:#26344f;stroke-width:.05}
.pcb .m-blue{fill:#17477f;stroke:#0d2d55;stroke-width:.06}.pcb .m-black{fill:#26282a;stroke:#0c0d0e;stroke-width:.06}.pcb .m-red{fill:#a32a24;stroke:#64140f;stroke-width:.06}.pcb .m-green{fill:#2b7a3d;stroke:#0e3f1c;stroke-width:.06}.pcb .m-purple{fill:#5a2f82;stroke:#341a4e;stroke-width:.06}
.pcb .only{fill:none;stroke:#d6b04a;stroke-width:.09}
`;

  const SIZE = { ref: .46, val: .4, pin: .34, in: .3, small: .25, tiny: .2, letter: .27, dk: .42 };

  // o: {mirror, labels, parts, xray, ghost, done}
  function part(p, W, o = {}) {
    const s = Parts.spec(p), k = Parts.pkg(p), V = (x, y) => (o.mirror ? [W - 1 - x, y] : [x, y]);
    const at = (x, y) => { const [dx, dy] = Parts.rot([x, y], p.rot); return V(p.x + dx, p.y + dy); };
    const [vx, vy] = V(p.x, p.y);
    let g = '';
    if (o.parts === false) g = Parts.world(p).map(q => { const [x, y] = V(q.wx, q.wy); return `<circle class="only" cx="${x}" cy="${y}" r=".32"/>`; }).join('');
    else {
      const pins = Parts.pins(p).map((q, i) => k.pin === 'post' ? `<rect class="pin" x="${q.x - .2}" y="${q.y - .2}" width=".4" height=".4"/>`
        : k.pin === 'small' ? `<circle class="pin" cx="${q.x}" cy="${q.y}" r=".21"/>`
          : (q.num === '1' && Parts.pins(p).length > 3 ? `<rect class="pin" x="${q.x - .28}" y="${q.y - .28}" width=".56" height=".56"/>` : `<circle class="pin" cx="${q.x}" cy="${q.y}" r=".28"/>`) + `<circle class="pin-h" cx="${q.x}" cy="${q.y}" r=".11"/>`).join('');
      g = `<g transform="translate(${vx} ${vy})${o.mirror ? ' scale(-1 1)' : ''} rotate(${p.rot * 90})"><g class="body">${k.draw(p, s)}</g>${pins}</g>`;
    }
    for (const a of k.text(p, s)) {
      const txt = a.k === 'ref' ? p.ref : a.k === 'val' ? Parts.valueText(p) : a.s;
      if (!txt || (o.labels === false && a.k !== 'ref') || (o.parts === false && a.k === 'pin')) continue;
      let size = SIZE[a.c] || SIZE[a.k];
      if (a.k === 'pin' && txt.length > 4) size *= Math.max(.6, 4.4 / txt.length);
      const [x, y] = at(a.x, a.y);
      let anchor = '', turn = 0;
      if (a.dir) {
        let [dx, dy] = Parts.rot(a.dir, p.rot);
        if (o.mirror) dx = -dx;
        if (Math.abs(dx) >= Math.abs(dy)) anchor = dx > 0 ? 'start' : 'end';
        else { turn = -90; anchor = dy < 0 ? 'start' : 'end'; }
      } else if (a.axis && (a.axis === 2) !== (p.rot % 2 === 1)) turn = -90;
      g += `<text class="t t-${a.k}${a.c === 'dk' || a.c === 'letter' ? ' t-dk' : ''}" x="${r3(x)}" y="${r3(y)}" style="font-size:${r3(size)}px${anchor ? ';text-anchor:' + anchor : ''}${a.c === 'dk' || a.c === 'letter' ? ';stroke:none' : ''}"${turn ? ` transform="rotate(-90 ${r3(x)} ${r3(y)})"` : ''}>${esc(txt)}</text>`;
    }
    return `<g class="part${o.mirror ? ' under' : ''}${o.done ? ' done' : ''}" data-id="${esc(p.id)}">${g}</g>`;
  }

  function path(pts, W, mirror) { return 'M' + pts.map(([x, y]) => (mirror ? W - 1 - x : x) + ' ' + y).join('L'); }
  function wire(w, W, mirror, far, done) {
    const d = path(w.pts, W, mirror);
    let g = w.kind === 'bare' ? `<path class="trace" d="${d}"/><path class="trace-hi" d="${d}"/>` : `<path class="wo" d="${d}"/><path class="wi" style="stroke:${w.color}" d="${d}"/>`
      + [w.pts[0], w.pts[w.pts.length - 1]].map(([x, y]) => `<circle class="we" cx="${mirror ? W - 1 - x : x}" cy="${y}" r=".15"/>`).join('');
    return `<g class="wire${done ? ' done' : far ? ' far' : ''}" data-id="${esc(w.id)}">${g}</g>`;
  }

  // o: {mirror, labels, parts, bottom, top, xray, holes (show removed ones), done: full|dim|hide}
  function board(s, o) {
    const { cols, rows, plated } = s.board, gone = new Set(s.board.removed), W = cols, m = o.mirror;
    const vx = x => (m ? cols - 1 - x : x), T = (x, y, t) => `<text class="ruler" x="${x}" y="${y}">${t}</text>`;
    let g = `<rect class="board${plated ? '' : ' raw'}" x="-.85" y="-.85" width="${cols + .7}" height="${rows + .7}" rx=".15"/>`;
    for (let x = 0; x < cols; x++) g += T(vx(x), -1.4, x + 1) + T(vx(x), rows + .4, x + 1);
    for (let y = 0; y < rows; y++) g += T(-1.45, y, rowName(y)) + T(cols + .45, y, rowName(y));
    // pads and holes as two paths, much faster than thousands of circles
    const dot = (x, y, r) => `M${r3(x - r)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    let pads = '', holes = '', rem = '';
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (gone.has(key(x, y))) { rem += dot(vx(x), y, .2); continue; }
      pads += dot(vx(x), y, plated || m ? .3 : .19); holes += dot(vx(x), y, .12);
    }
    g += `<path class="${plated || m ? 'pad' : 'rim'}" d="${pads || 'M0 0'}"/><path class="hole" d="${holes || 'M0 0'}"/>` + (o.holes && rem ? `<path class="gone" d="${rem}"/>` : '');
    const vis = a => o.done !== 'hide' || !a.done, dim = a => o.done === 'dim' && a.done;
    const W3 = { bare: [], under: [], top: [] };
    for (const w of s.wires) if (vis(w) && o[w.kind === 'top' ? 'top' : 'bottom'] !== false) W3[w.kind].push(w);
    const draw = (list, far) => list.map(w => wire(w, W, m, far, dim(w))).join('');
    // big things first so small parts stay clickable
    const area = p => { const b = Parts.box(p); return (b[2] - b[0]) * (b[3] - b[1]); };
    const parts = s.parts.filter(vis).sort((a, b) => area(b) - area(a)).map(p => part(p, W, { mirror: m, labels: o.labels, parts: o.parts, done: dim(p) })).join('');
    if (o.xray) g += parts + (m ? draw(W3.top) + draw(W3.bare) + draw(W3.under) : draw(W3.bare) + draw(W3.under) + draw(W3.top));
    else if (m) g += parts + draw(W3.top, true) + draw(W3.bare) + draw(W3.under);
    else g += draw(W3.bare, true) + draw(W3.under, true) + parts + draw(W3.top);
    return g;
  }

  // Area around the board that also contains parts hanging over its edge
  function extent(s) {
    const e = [-2, -2, s.board.cols + 1, s.board.rows + 1];
    for (const p of s.parts) { const b = Parts.worldBox(p); e[0] = Math.min(e[0], b[0] - .5); e[1] = Math.min(e[1], b[1] - .5); e[2] = Math.max(e[2], b[2] + .5); e[3] = Math.max(e[3], b[3] + .5); }
    return e;
  }
  // Standalone file, real size in mm
  function file(s, mirror, o = {}) {
    const e = extent(s), w = e[2] - e[0], h = e[3] - e[1], x = mirror ? s.board.cols - 1 - e[2] : e[0];
    return `<svg xmlns="http://www.w3.org/2000/svg" class="pcb" viewBox="${r3(x)} ${r3(e[1])} ${r3(w)} ${r3(h)}" width="${r3(w * 2.54)}mm" height="${r3(h * 2.54)}mm"><style>${CSS}</style>${board(s, { mirror, done: 'full', ...o })}</svg>`;
  }
  function thumb(p) {
    const b = Parts.box(p), q = Parts.pins(p), x0 = Math.min(b[0], ...q.map(a => a.x - .4)), y0 = Math.min(b[1] - .3, ...q.map(a => a.y - .4)), x1 = Math.max(b[2], ...q.map(a => a.x + .4)), y1 = Math.max(b[3] + .3, ...q.map(a => a.y + .4));
    // tall parts lie down
    const turn = y1 - y0 > (x1 - x0) * 1.3, w = x1 - x0, h = y1 - y0;
    return `<svg class="pcb" viewBox="${turn ? `${r3(y0)} ${r3(-x1)} ${r3(h)} ${r3(w)}` : `${r3(x0)} ${r3(y0)} ${r3(w)} ${r3(h)}`}" aria-hidden="true"><g${turn ? ' transform="rotate(-90)"' : ''}>${part({ ...p, x: 0, y: 0, rot: 0, ref: '' }, 0, { labels: false })}</g></svg>`;
  }

  return { CSS, part, wire, path, board, file, thumb, extent, esc, r3 };
})();
