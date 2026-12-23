// Myers O(ND) diff. Returns [op, aIndex, bIndex] with op '=', '-' or '+'.
'use strict';

const DIFF_MAX = 3000; // give up on a minimal diff after this many edits, the rest is one big replacement

function diff(a, b) {
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) s++;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const out = [];
  for (let i = 0; i < s; i++) out.push(['=', i, i]);
  out.push(...middle(a, b, s, ea, eb));
  for (let i = ea, j = eb; i < a.length; i++, j++) out.push(['=', i, j]);
  return out;
}

function middle(a, b, s, ea, eb) {
  const n = ea - s, m = eb - s, max = Math.min(n + m, DIFF_MAX), off = max + 1;
  const v = new Int32Array(2 * max + 3), trace = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      while (x < n && x - k < m && a[s + x] === b[s + x - k]) x++;
      v[off + k] = x;
      if (x >= n && x - k >= m) { found = d; break; }
    }
    trace.push(v.slice(off - d, off + d + 1)); // v for k = -d..d
  }
  const ops = [];
  if (found < 0) {
    for (let i = s; i < ea; i++) ops.push(['-', i, s]);
    for (let j = s; j < eb; j++) ops.push(['+', ea, j]);
    return ops;
  }
  let x = n, y = m;
  for (let d = found; d > 0; d--) {
    const p = trace[d - 1], at = k => (Math.abs(k) <= d - 1 ? p[k + d - 1] : -1), k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const px = down ? at(k + 1) : at(k - 1), py = px - (down ? k + 1 : k - 1);
    while (x > px && y > py && x > 0 && y > 0 && !(down ? x === px : y === py)) { x--; y--; ops.push(['=', s + x, s + y]); }
    if (down) { y--; ops.push(['+', s + x, s + y]); } else { x--; ops.push(['-', s + x, s + y]); }
  }
  while (x > 0) { x--; y--; ops.push(['=', s + x, s + y]); }
  return ops.reverse();
}
