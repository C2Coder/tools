// Line diff with the changed words marked inside changed lines.
const CTX = 3;
const norm = s => { if ($('#ws').checked) s = s.replace(/\s+/g, ' ').trim(); return $('#ci').checked ? s.toLowerCase() : s; };
const words = s => s.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) || [];

// Two versions of a line -> html with <mark> around the changed words
function inline(x, y) {
  const a = words(x), b = words(y), ops = diff(a, b);
  if (ops.filter(o => o[0] === '=' && a[o[1]].trim()).length < Math.max(a.length, b.length) / 5) return [escHtml(x), escHtml(y)];
  const side = (list, op, i) => ops.filter(o => o[0] === '=' || o[0] === op).map(o => (o[0] === '=' ? escHtml(list[o[i]]) : `<mark>${escHtml(list[o[i]])}</mark>`)).join('').replace(/<\/mark><mark>/g, '');
  return [side(a, '-', 1), side(b, '+', 2)];
}

function run() {
  const split = id => { const s = $('#' + id).value; return s ? s.replace(/\r\n/g, '\n').split('\n') : []; };
  const a = split('a'), b = split('b'), ops = diff(a.map(norm), b.map(norm));
  const rows = ops.map(([op, i, j]) => ({ op, i, j, html: escHtml(op === '+' ? b[j] : a[i]) }));
  // pair removed and added lines of one block for word marks
  for (let k = 0; k < rows.length;) {
    if (rows[k].op === '=') { k++; continue; }
    let e = k;
    while (e < rows.length && rows[e].op !== '=') e++;
    const del = rows.slice(k, e).filter(r => r.op === '-'), add = rows.slice(k, e).filter(r => r.op === '+');
    for (let n = 0; n < Math.min(del.length, add.length); n++) [del[n].html, add[n].html] = inline(a[del[n].i], b[add[n].j]);
    rows.splice(k, e - k, ...del, ...add);
    k = e;
  }
  const near = new Uint8Array(rows.length);
  rows.forEach((r, k) => { if (r.op !== '=') near.fill(1, Math.max(0, k - CTX), k + CTX + 1); });
  const plus = rows.filter(r => r.op === '+').length, minus = rows.filter(r => r.op === '-').length;
  $('#sum').textContent = plus + minus ? `+${plus} -${minus}` : a.length || b.length ? t('js.same') : t('js.diff');

  let html = '', skipped = false;
  rows.forEach((r, k) => {
    if ($('#only').checked && !near[k]) { if (!skipped) html += '<tr class="gap"><td colspan="4">…</td></tr>'; skipped = true; return; }
    skipped = false;
    html += `<tr class="${{ '=': '', '-': 'del', '+': 'add' }[r.op]}"><td>${r.op === '+' ? '' : r.i + 1}</td><td>${r.op === '-' ? '' : r.j + 1}</td><td>${r.op === '=' ? '' : r.op}</td><td>${r.html || ' '}</td></tr>`;
  });
  $('#out').innerHTML = plus + minus ? html : '';

  // unified patch
  let patch = plus + minus ? '--- a\n+++ b\n' : '';
  for (let k = 0; k < rows.length; k++) {
    if (!near[k]) continue;
    let e = k;
    while (e < rows.length && near[e]) e++;
    const h = rows.slice(k, e), na = h.filter(r => r.op !== '+').length, nb = h.filter(r => r.op !== '-').length;
    const before = rows.slice(0, k), sa = before.filter(r => r.op !== '+').length, sb = before.filter(r => r.op !== '-').length;
    patch += `@@ -${na ? sa + 1 : sa},${na} +${nb ? sb + 1 : sb},${nb} @@\n` + h.map(r => (r.op === '=' ? ' ' : r.op) + (r.op === '+' ? b[r.j] : a[r.i]) + '\n').join('');
    k = e;
  }
  $('#patch').textContent = patch;
}

let timer;
for (const id of ['a', 'b', 'ws', 'ci', 'only']) $('#' + id).addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 150); });
$('#swap').addEventListener('click', () => { [$('#a').value, $('#b').value] = [$('#b').value, $('#a').value]; run(); });
run();
