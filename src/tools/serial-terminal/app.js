// Web Serial terminal: text, hex dump and a plot of numbers from incoming lines.
const MAX_CHARS = 400000, KEEP_POINTS = 1000;
const EOL = { '': '', n: '\n', r: '\r', rn: '\r\n' };
const log = $('#log'), canvas = $('#plot');
let port = null, reader = null, closing = false;
let entries = []; // {dir: 'rx' | 'tx', at, bytes}
let decoder = new TextDecoder(), lineBuf = '', series = [], names = [], sent = [], sentPos = 0;
let macros = [];
try { macros = JSON.parse(localStorage.getItem('serial-macros')) || []; } catch {}

const error = m => { $('#err').hidden = !m; $('#err').textContent = m || ''; };
const stamp = d => new Date(d - new Date(d).getTimezoneOffset() * 60000).toISOString().slice(11, 23);

// ---- log

let lastDir = '', atLineStart = true, hexCol = 0, pending = [], frame = 0;

function addText(cls, text) {
  const last = pending.at(-1);
  if (last && last[0] === cls) last[1] += text; else pending.push([cls, text]);
  if (!frame) frame = requestAnimationFrame(flush);
}

function flush() {
  frame = 0;
  const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
  for (const [cls, text] of pending) {
    if (log.lastChild && log.lastChild.className === cls && log.lastChild.textContent.length < 4000) log.lastChild.append(text);
    else { const s = document.createElement('span'); s.className = cls; s.textContent = text; log.append(s); }
  }
  pending = [];
  let n = log.textContent.length;
  while (n > MAX_CHARS && log.firstChild) { n -= log.firstChild.textContent.length; log.firstChild.remove(); }
  if (stick) log.scrollTop = log.scrollHeight;
  if (viewSeg.get() === 'plot') drawPlot();
}

function print({ dir, at, bytes }) {
  const time = $('#time').checked, hex = viewSeg.get() === 'hex';
  if (dir !== lastDir && !atLineStart) { addText(lastDir, '\n'); atLineStart = true; hexCol = 0; }
  lastDir = dir;
  const head = () => { if (time) addText('ts', stamp(at) + ' '); };
  if (hex) {
    for (const b of bytes) {
      if (hexCol === 0) head();
      addText(dir, b.toString(16).toUpperCase().padStart(2, '0') + (++hexCol === 16 ? '\n' : ' '));
      if (hexCol === 16) hexCol = 0;
    }
    atLineStart = hexCol === 0;
    return;
  }
  const text = (dir === 'rx' ? decoder.decode(bytes, { stream: true }) : new TextDecoder().decode(bytes)).replace(/\r\n/g, '\n').replace(/\r/g, '');
  for (const part of text.split(/(?<=\n)/)) {
    if (!part) continue;
    if (atLineStart) head();
    addText(dir, part);
    atLineStart = part.endsWith('\n');
  }
}

function redraw() {
  log.textContent = '';
  pending = []; lastDir = ''; atLineStart = true; hexCol = 0; decoder = new TextDecoder();
  entries.forEach(print);
}

let stored = 0;
function receive(dir, bytes) {
  const e = { dir, at: Date.now(), bytes };
  entries.push(e);
  stored += bytes.length;
  while (stored > MAX_CHARS) stored -= entries.shift().bytes.length;
  print(e);
  if (dir === 'rx') plotData(bytes);
}

// ---- plot: every number in a line is one series, "name:value" or "name=value" gives it a name

const plotDecoder = new TextDecoder();
function plotData(bytes) {
  lineBuf += plotDecoder.decode(bytes, { stream: true });
  const lines = lineBuf.split(/\r?\n/);
  lineBuf = lines.pop().slice(-1000);
  for (const l of lines) {
    const found = [...l.matchAll(/(?:([A-Za-z_]\w*)\s*[:=]\s*)?(?<![\w.])(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)(?!\w*[:=])/gi)].slice(0, 6);
    if (!found.length) continue;
    found.forEach((m, i) => { if (m[1]) names[i] = m[1]; });
    series.push(found.map(m => +m[2]));
  }
  if (series.length > KEEP_POINTS) series = series.slice(-KEEP_POINTS);
}

const DASH = [[], [6, 3], [2, 3], [10, 3, 2, 3]];
function drawPlot() {
  const css = getComputedStyle(document.documentElement), col = v => css.getPropertyValue(v).trim();
  const colors = [col('--accent'), col('--ink'), '#2c7fd9', col('--good'), '#a05ad0', '#c9a227'];
  const w = canvas.clientWidth, h = canvas.clientHeight, r = devicePixelRatio || 1, g = canvas.getContext('2d');
  if (canvas.width !== Math.round(w * r)) canvas.width = Math.round(w * r);
  if (canvas.height !== Math.round(h * r)) canvas.height = Math.round(h * r);
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  let lo = Infinity, hi = -Infinity, n = 0;
  for (const p of series) { n = Math.max(n, p.length); for (const v of p) { if (v < lo) lo = v; if (v > hi) hi = v; } }
  $('#legend').innerHTML = Array.from({ length: n }, (_, i) => `<span><i style="background:${colors[i]}"></i>${names[i] || i + 1}: ${series.at(-1)[i] ?? ''}</span>`).join('');
  if (series.length < 2) return;
  if (lo === hi) { lo -= 1; hi += 1; }
  const L = 64, X = i => L + (w - L - 6) * i / (series.length - 1), Y = v => 8 + (h - 16) * (hi - v) / (hi - lo);
  g.font = '11px ' + col('--mono');
  g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const v = lo + (hi - lo) * k / 4, y = Math.round(Y(v)) + 0.5;
    g.strokeStyle = col('--line');
    g.beginPath(); g.moveTo(L, y); g.lineTo(w, y); g.stroke();
    g.fillStyle = col('--mute');
    g.textAlign = 'right';
    g.fillText(fmt(v, 4), L - 6, y + 4);
  }
  g.lineWidth = 1.8;
  for (let s = 0; s < n; s++) {
    g.strokeStyle = colors[s];
    g.setLineDash(DASH[s % 4]);
    g.beginPath();
    let pen = false;
    series.forEach((p, i) => { if (p[s] === undefined) { pen = false; return; } g[pen ? 'lineTo' : 'moveTo'](X(i), Y(p[s])); pen = true; });
    g.stroke();
  }
  g.setLineDash([]);
}

// ---- port

function state(on) {
  $('#con').textContent = t(on ? 'js.disconnect' : 'js.connect');
  $('#con').classList.toggle('primary', !on);
  $('#send').disabled = !on;
  for (const id of ['baud', 'bits', 'par', 'stop', 'flow']) $('#' + id).disabled = on;
  $$('#macros [data-run]').forEach(b => { b.disabled = !on; });
}

const signals = () => port && port.setSignals({ dataTerminalReady: $('#dtr').checked, requestToSend: $('#rts').checked }).catch(() => {});

async function connect() {
  error();
  const baudRate = readNum($('#baud'), { min: 1 });
  if (!Number.isInteger(baudRate)) return;
  let p;
  try { p = await navigator.serial.requestPort(); } catch (e) { if (e.name !== 'NotFoundError') error(e.message); return; }
  try {
    await p.open({ baudRate, dataBits: +$('#bits').value, parity: $('#par').value, stopBits: +$('#stop').value, flowControl: $('#flow').value, bufferSize: 65536 });
  } catch (e) { error(t('js.busy') + ' ' + e.message); return; }
  port = p;
  closing = false;
  // both are on by default in the driver, setting them again could reset an ESP32
  if (!$('#dtr').checked || !$('#rts').checked) await signals();
  state(true);
  $('#msg').focus();
  let lost = '';
  while (port.readable && !closing) {
    reader = port.readable.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        receive('rx', value);
      }
    } catch (e) { // framing and parity errors are recoverable: readable is replaced by a new stream
      lost = e.message;
      if (!port.readable) error(t('js.lost') + ' ' + lost);
    } finally { reader.releaseLock(); }
  }
  try { await port.close(); } catch {}
  port = reader = null;
  state(false);
}

async function disconnect() { closing = true; if (reader) await reader.cancel().catch(() => {}); }

async function send(text, mode, eol) {
  if (!port || !port.writable) return false;
  const data = mode === 'hex' ? parseHex(text) : new TextEncoder().encode(text + EOL[eol]);
  if (!data) { error(t('js.hex')); return false; }
  error();
  if (!data.length) return false;
  const w = port.writable.getWriter();
  try { await w.write(data); } catch (e) { error(e.message); return false; } finally { w.releaseLock(); }
  if ($('#echo').checked) receive('tx', data);
  return true;
}

// ---- controls

function drawMacros() {
  $('#macros').innerHTML = macros.map((m, i) => `<span class="macro"><button type="button" class="btn sm" data-run="${i}" ${port ? '' : 'disabled'}>${escHtml(m.text)}</button><button type="button" class="btn sm" data-del="${i}" aria-label="${t('js.del')}">×</button></span>`).join('');
  try { localStorage.setItem('serial-macros', JSON.stringify(macros)); } catch {}
}

const viewSeg = seg('view', v => {
  log.hidden = v === 'plot';
  $('#plotbox').hidden = v !== 'plot';
  redraw();
  if (v === 'plot') drawPlot();
});
$('#time').addEventListener('input', redraw);
$('#dtr').addEventListener('input', signals);
$('#rts').addEventListener('input', signals);
$('#con').addEventListener('click', () => (port ? disconnect() : connect()));
$('#clear').addEventListener('click', () => { entries = []; stored = 0; series = []; names = []; lineBuf = ''; redraw(); drawPlot(); });
$('#save').addEventListener('click', () => { if (frame) { cancelAnimationFrame(frame); flush(); } download('serial.txt', log.textContent); });
$('#form').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('#msg').value;
  if (await send(text, $('#mode').value, $('#eol').value)) { if (text && sent.at(-1) !== text) sent.push(text); sentPos = sent.length; $('#msg').value = ''; }
});
$('#msg').addEventListener('keydown', e => {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  e.preventDefault();
  sentPos = Math.max(0, Math.min(sent.length, sentPos + (e.key === 'ArrowUp' ? -1 : 1)));
  $('#msg').value = sent[sentPos] || '';
});
$('#keep').addEventListener('click', () => { const text = $('#msg').value || sent.at(-1); if (text) { macros.push({ text, mode: $('#mode').value, eol: $('#eol').value }); drawMacros(); } });
$('#macros').addEventListener('click', e => {
  const { run, del } = e.target.dataset;
  if (run) { const m = macros[run]; send(m.text, m.mode, m.eol); }
  if (del) { macros.splice(del, 1); drawMacros(); }
});
addEventListener('resize', () => { if (viewSeg.get() === 'plot') drawPlot(); });

if (!('serial' in navigator)) { $('#nosup').hidden = false; $('#con').disabled = true; }
drawMacros();
