// JavaScript regex tester. Every run has 1.5 s, then the worker is stopped.
const WORKER_URL = document.currentScript.src.replace('app.js', 'worker.js');
const FIELDS = ['re', 'in', 'rep', 'f_i', 'f_m', 'f_s', 'f_u'];
let worker = null, busy = false, limit;

function fail(msg) {
  $('#err').hidden = !msg;
  $('#err').textContent = msg || '';
  $('#re').classList.toggle('bad', !!msg);
}

function show(text, { out, res }) {
  let html = '', p = 0;
  out.forEach((m, i) => {
    html += escHtml(text.slice(p, m.at)) + `<mark class="${i % 2 ? 'odd' : ''}">${escHtml(m.s)}</mark>`;
    p = m.at + m.s.length;
  });
  $('#hl').innerHTML = html + escHtml(text.slice(p));
  $('#n').textContent = out.length + (out.length >= 5000 ? '+' : '');
  $('#list').innerHTML = out.slice(0, 200).map((m, i) => {
    const groups = m.g.map((g, k) => {
      const v = g === undefined ? `<i>${t('js.none')}</i>` : escHtml(g);
      const named = m.names[k] && m.names.length === m.g.length ? m.names[k][0] : k + 1;
      return `<dt>${named}</dt><dd>${v}</dd>`;
    }).join('');
    return `<dl class="rows"><dt>#${i + 1} <small>@${m.at}</small></dt><dd><b>${escHtml(m.s) || `<i>${t('js.empty')}</i>`}</b></dd>${groups}</dl>`;
  }).join('');
  $('#res').textContent = res ?? '';
}

function run() {
  const flags = 'g' + ['i', 'm', 's', 'u'].filter(f => $('#f_' + f).checked).join(''), text = $('#in').value;
  $('#fl').textContent = '/' + flags;
  saveHash(FIELDS);
  clearTimeout(limit);
  if (busy) { worker.terminate(); worker = null; }
  busy = false;
  if (!$('#re').value) { fail(); show(text, { out: [], res: '' }); return; }
  worker = worker || new Worker(WORKER_URL);
  busy = true;
  worker.onmessage = ({ data }) => {
    busy = false;
    clearTimeout(limit);
    fail(data.error);
    show(text, data.error ? { out: [], res: '' } : data);
  };
  limit = setTimeout(() => { worker.terminate(); worker = null; busy = false; fail(t('js.slow')); show(text, { out: [], res: '' }); }, 1500);
  worker.postMessage({ src: $('#re').value, flags, text, rep: $('#rep').value });
}

$('#re').value = '(\\w+)@(\\w+\\.\\w+)';
$('#in').value = 'info@example.com, test@example.org';
$('#rep').value = '$2: $1';
if (location.hash.length > 1) { FIELDS.slice(0, 3).forEach(id => { $('#' + id).value = ''; }); restoreHash(FIELDS); }
FIELDS.forEach(id => $('#' + id).addEventListener('input', run));
run();
