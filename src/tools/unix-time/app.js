// Unix timestamp <-> date in any time zone.
const LIMIT = 8.64e15; // Date range in ms
const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const zones = [...new Set([localTz, 'UTC', ...(Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [])])];
$('#tz').innerHTML = zones.map(z => `<option>${z}</option>`).join('');
let ms = Date.now();

const pad = (n, w = 2) => String(n).padStart(w, '0');
const utcText = d => `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;

// Wall clock time in a zone, returned as if it was UTC (ms).
function wall(time, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', era: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(time).map(x => [x.type, x.value]));
  const d = new Date(0);
  d.setUTCFullYear(p.era.startsWith('B') ? 1 - p.year : +p.year, p.month - 1, +p.day);
  d.setUTCHours(+p.hour, +p.minute, +p.second);
  return d.getTime();
}
const offset = (time, tz) => { const s = Math.floor(time / 1000) * 1000; return wall(s, tz) - s; };

function parseDate(s, tz) {
  const m = s.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,3})\d*)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i)
    || (x => x && [x[0], x[3], x[2], x[1], ...x.slice(4)])(s.trim().match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/));
  if (!m) return NaN;
  const [y, mo, d, h, mi, sec] = m.slice(1, 7).map(x => +(x || 0));
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, d);
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || h > 23 || mi > 59 || sec > 59) return NaN;
  const w = date.setUTCHours(h, mi, sec, +(m[7] || '').padEnd(3, '0'));
  if (m[8]) {
    if (/z/i.test(m[8])) return w;
    const z = m[8].replace(':', '');
    return w - (z[0] === '-' ? -1 : 1) * (z.slice(1, 3) * 60 + +z.slice(3)) * 60000;
  }
  // the offset depends on the result, two rounds settle it around DST changes
  let r = w - offset(w, tz);
  return w - offset(r, tz);
}

function relative() {
  const diff = (ms - Date.now()) / 1000, a = Math.abs(diff), f = new Intl.RelativeTimeFormat(LANG, { numeric: 'auto' });
  for (const [u, s] of [['year', 31557600], ['month', 2629800], ['day', 86400], ['hour', 3600], ['minute', 60]]) if (a >= s) return f.format(Math.trunc(diff / s), u);
  return f.format(Math.trunc(diff), 'second');
}

function isoWeek(w) {
  const d = new Date(w);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // Thursday decides the year
  return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

function render(skip) {
  const tz = $('#tz').value, w = new Date(wall(ms, tz)), sec = Math.floor(ms / 1000), off = Math.round(offset(ms, tz) / 60000);
  const zone = (off < 0 ? '-' : '+') + pad(Math.floor(Math.abs(off) / 60)) + ':' + pad(Math.abs(off) % 60);
  const mult = +unitSeg.get() || 1;
  if (skip !== 'ts') { $('#ts').value = mult === 1 ? sec : mult === 1000 ? ms : ms * 1000; $('#unit').textContent = { 1: 's', 1000: 'ms', 1000000: 'µs' }[mult]; $('#ts').classList.remove('bad'); }
  if (skip !== 'date') { $('#date').value = utcText(w); $('#date').classList.remove('bad'); }
  $('#r_tz').textContent = `${tz} (UTC${zone})`;
  $('#r_date').textContent = utcText(w);
  $('#r_rel').textContent = relative();
  $('#o_s').textContent = sec;
  $('#o_ms').textContent = ms;
  $('#o_hex').textContent = sec < 0 ? '–' : '0x' + sec.toString(16).toUpperCase();
  $('#o_utc').textContent = utcText(new Date(ms));
  $('#o_iso').textContent = utcText(w).replace(' ', 'T') + zone;
  $('#o_day').textContent = new Intl.DateTimeFormat(LANG, { weekday: 'long', timeZone: 'UTC' }).format(w);
  $('#o_week').textContent = isoWeek(w.getTime());
  $('#o_yday').textContent = Math.floor((w - Date.UTC(w.getUTCFullYear(), 0, 1)) / 86400000) + 1;
  $('#y38').hidden = sec <= 0x7fffffff;
  saveHash([], { t: ms, tz });
}

function readTs() {
  const s = $('#ts').value.trim().replace(/\s/g, ''), hex = /^0x[0-9a-f]+$/i.test(s), n = /^-?\d+([.,]\d+)?$/.test(s) ? +s.replace(',', '.') : hex ? parseInt(s, 16) : NaN;
  // auto: seconds up to year 5138, then ms, then µs
  const mult = +unitSeg.get() || (Math.abs(n) < 1e11 ? 1 : Math.abs(n) < 1e14 ? 1000 : 1e6);
  const v = Math.floor(n * 1000 / mult);
  const ok = Math.abs(v) < LIMIT;
  $('#ts').classList.toggle('bad', !ok);
  if (!ok) return;
  $('#unit').textContent = { 1: 's', 1000: 'ms', 1000000: 'µs' }[mult];
  ms = v;
  render('ts');
}

const unitSeg = seg('u', readTs);
$('#ts').addEventListener('input', readTs);
$('#date').addEventListener('input', () => {
  const v = parseDate($('#date').value, $('#tz').value);
  $('#date').classList.toggle('bad', isNaN(v));
  if (!isNaN(v)) { ms = v; render('date'); }
});
$('#tz').addEventListener('change', () => render());
$('#now').addEventListener('click', () => { ms = Date.now(); render(); });
const tick = () => { $('#clock').textContent = Math.floor(Date.now() / 1000); };
setInterval(tick, 1000);
tick();

const saved = restoreHash([]);
if (zones.includes(saved.get('tz'))) $('#tz').value = saved.get('tz');
if (saved.get('t') && Math.abs(+saved.get('t')) < LIMIT) ms = +saved.get('t');
render();
