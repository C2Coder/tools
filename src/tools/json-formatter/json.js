// JSON parser that keeps numbers, key order and duplicate keys exactly as written (JSON.parse does not),
// and reports where an error is. Nodes: {t: 'obj', v: [[key, node]]}, {t: 'arr', v: [node]}, {t: 'raw', v: text}.
'use strict';

function parseJson(src, lenient) {
  let i = 0;
  const fail = (key, at = i) => {
    const before = src.slice(0, at).split('\n');
    throw Object.assign(new Error(key), { key, pos: at, line: before.length, col: before.at(-1).length + 1, ch: src[at] });
  };
  const ws = () => {
    for (;;) {
      while (' \t\n\r\ufeff'.includes(src[i] || 'x')) i++;
      if (!lenient || src[i] !== '/') return;
      if (src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; }
      else if (src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); if (e < 0) fail('comment'); i = e + 2; }
      else return;
    }
  };
  const str = () => {
    const re = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) fail('string');
    i = re.lastIndex;
    return m[0];
  };
  const list = (end, item) => {
    const v = [];
    i++; ws();
    if (src[i] === end) { i++; return v; }
    for (;;) {
      v.push(item()); ws();
      if (src[i] === end) { i++; return v; }
      if (src[i] !== ',') fail(i >= src.length ? 'end' : 'comma');
      const comma = i++;
      ws();
      if (src[i] === end) { if (!lenient) fail('trailing', comma); i++; return v; }
    }
  };
  const val = depth => {
    if (depth > 2000) fail('deep');
    ws();
    const c = src[i];
    if (c === undefined) fail('end');
    if (c === '"') return { t: 'raw', v: str() };
    if (c === '[') return { t: 'arr', v: list(']', () => val(depth + 1)) };
    if (c === '{') {
      return { t: 'obj', v: list('}', () => {
        if (src[i] !== '"') fail(i >= src.length ? 'end' : 'key');
        const k = str(); ws();
        if (src[i] !== ':') fail(i >= src.length ? 'end' : 'colon');
        i++;
        return [k, val(depth + 1)];
      }) };
    }
    const re = /(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)(?![\w.+-])/y;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) fail('value');
    i = re.lastIndex;
    return { t: 'raw', v: m[0] };
  };
  const root = val(0);
  ws();
  if (i < src.length) fail('extra');
  return root;
}

// indent: '' = minified
function printJson(node, indent, sort, pad = '') {
  if (node.t === 'raw') return node.v;
  const [o, c] = node.t === 'arr' ? '[]' : '{}';
  if (!node.v.length) return o + c;
  const inner = pad + indent;
  let items = node.v;
  if (node.t === 'obj' && sort) items = [...items].sort((a, b) => { const x = JSON.parse(a[0]), y = JSON.parse(b[0]); return x < y ? -1 : x > y ? 1 : 0; });
  const parts = items.map(it => (node.t === 'arr' ? printJson(it, indent, sort, inner) : it[0] + (indent ? ': ' : ':') + printJson(it[1], indent, sort, inner)));
  return indent ? `${o}\n${inner}${parts.join(`,\n${inner}`)}\n${pad}${c}` : o + parts.join(',') + c;
}
