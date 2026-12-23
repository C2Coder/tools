// Hashes of text (right here) or a file (in a worker, in chunks).
const LABEL = { crc32: 'CRC-32', md5: 'MD5', sha1: 'SHA-1', sha256: 'SHA-256', sha384: 'SHA-384', sha512: 'SHA-512' };
const WORKER_URL = document.currentScript.src.replace('app.js', 'hash.js');
let file = null, worker = null, results = {};

$('#out').innerHTML = HASHES.map(n => `<tr id="row_${n}"><th>${LABEL[n]}</th><td id="h_${n}"></td><td><button type="button" class="btn sm" data-copy="h_${n}">${t('js.copy')}</button></td></tr>`).join('');

function show(res) {
  results = res;
  const key = $('#key').value, exp = $('#exp').value.trim().toLowerCase().replace(/^0x|[\s:]/g, '');
  let hit = null;
  for (const n of HASHES) {
    $('#h_' + n).textContent = n === 'crc32' && key ? '–' : res[n] || '';
    const ok = exp && res[n] === exp && !(n === 'crc32' && key);
    if (ok) hit = n;
    $('#row_' + n).classList.toggle('on', !!ok);
  }
  const m = $('#msg');
  m.hidden = !exp || !res.md5;
  m.className = hit ? 'ok-box' : 'err';
  m.textContent = hit ? t('js.match', { n: LABEL[hit] }) : t('js.nomatch');
}

function run() {
  if (worker) { worker.terminate(); worker = null; }
  const mode = modeSeg.get(), key = new TextEncoder().encode($('#key').value);
  $('#in').hidden = mode === 'file';
  $('#drop').hidden = mode !== 'file';
  $('#in').classList.remove('bad');
  if (mode !== 'file') {
    const data = mode === 'hex' ? parseHex($('#in').value) : new TextEncoder().encode($('#in').value);
    if (!data) { $('#in').classList.add('bad'); show({}); return; }
    show(Object.fromEntries(HASHES.map(n => [n, hexBytes(hasher(n, key).update(data).digest())])));
    return;
  }
  show({});
  if (!file) return;
  const label = `${file.name} (${file.size.toLocaleString(LANG)} B)`;
  worker = new Worker(WORKER_URL);
  worker.onmessage = ({ data }) => {
    if (data.done !== undefined) $('#fname').textContent = `${label} - ${Math.round(data.done * 100)} %`;
    if (data.error) $('#fname').textContent = `${label} - ${data.error}`;
    if (data.result) { $('#fname').textContent = label; show(data.result); }
  };
  worker.postMessage({ file, key });
}

const modeSeg = seg('mode', run);
dropZone($('#drop'), f => { file = f; run(); });
$('#in').addEventListener('input', run);
let keyTimer;
$('#key').addEventListener('input', () => { clearTimeout(keyTimer); keyTimer = setTimeout(run, 200); });
$('#exp').addEventListener('input', () => show(results));
run();
