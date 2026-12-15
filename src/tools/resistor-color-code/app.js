// Resistor color code: bands <-> value, 4/5/6 bands.
const COLORS = { black: '#1c1c1c', brown: '#7a4a24', red: '#d8321f', orange: '#f08a1c', yellow: '#f1d12a', green: '#2f9a4b', blue: '#2c62c9', violet: '#8a4fba', grey: '#8e8e8e', white: '#f4f4f4', gold: '#c9a227', silver: '#bcc0c6' };
const DIG = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'];
const MULT = [...DIG, 'gold', 'silver'];
const TOL = { brown: 1, red: 2, green: 0.5, blue: 0.25, violet: 0.1, grey: 0.05, gold: 5, silver: 10 };
const TC = { black: 250, brown: 100, red: 50, orange: 15, yellow: 25, green: 20, blue: 10, violet: 5, grey: 1 };
const OPTS = { d1: DIG, d2: DIG, d3: DIG, m: MULT, tol: Object.keys(TOL), tc: Object.keys(TC) };
const POS = { 4: ['d1', 'd2', 'm', 'tol'], 5: ['d1', 'd2', 'd3', 'm', 'tol'], 6: ['d1', 'd2', 'd3', 'm', 'tol', 'tc'] };
const SHORT = ['1', '10', '100', '1k', '10k', '100k', '1M', '10M', '100M', '1G'];
const BODY = 'M80 34H240Q258 34 258 42Q268 44 268 55Q268 66 258 68Q258 76 240 76H80Q62 76 62 68Q52 66 52 55Q52 44 62 42Q62 34 80 34Z';

let nb = 4;
const sel = { d1: 'yellow', d2: 'violet', d3: 'black', m: 'red', tol: 'gold', tc: 'brown' };

const mexp = c => { const i = MULT.indexOf(c); return i < 10 ? i : 9 - i; };

function curValue() {
  const nd = nb === 4 ? 2 : 3;
  let s = 0;
  for (let i = 1; i <= nd; i++) s = s * 10 + DIG.indexOf(sel['d' + i]);
  const e = mexp(sel.m);
  return e >= 0 ? s * 10 ** e : s / 10 ** -e;
}

function label(k, c) {
  if (k[0] === 'd') return String(DIG.indexOf(c));
  if (k === 'm') { const e = mexp(c); return '×' + (e >= 0 ? SHORT[e] : fmt(10 ** e)); }
  if (k === 'tol') return fmt(TOL[c]) + '%';
  return String(TC[c]);
}

function valText(v) { return v === 0 ? '0' : formatSI(v, '').replace(/\s/g, ''); }

function msg(cls, text) {
  const m = $('#msg');
  m.hidden = !text;
  m.className = cls || '';
  m.textContent = text || '';
}

// Exact digits {s, x} (value = s * 10^x), null if v needs more digits, 'range' if no band can hold it.
function bandsFor(v, nd) {
  let e = Math.floor(Math.log10(v));
  let s = Math.round(v / 10 ** (e - nd + 1));
  if (s >= 10 ** nd) { s = Math.round(s / 10); e++; }
  let x = e - nd + 1;
  if (Math.abs(s * 10 ** x - v) > v * 1e-9) return null;
  while (x < -2 && s % 10 === 0) { s /= 10; x++; }
  return x < -2 || x > 9 ? 'range' : { s, x };
}

function applyValue(v) {
  msg();
  if (v === 0) { sel.d1 = sel.d2 = sel.d3 = sel.m = 'black'; return; }
  const nd = nb === 4 ? 2 : 3;
  let r = bandsFor(v, nd);
  if (r === null) {
    const ser = nd === 2 ? 'E24' : 'E96';
    const nv = nearestE(v, ser);
    r = bandsFor(nv, nd);
    if (r && r !== 'range') msg('warn', t('js.approx', { v: formatSI(v, 'Ω', 6), n: nb === 4 ? 4 : nb, s: ser, x: formatSI(nv, 'Ω') }));
  }
  if (!r || r === 'range') { msg('err', t('js.range')); return; }
  const d = String(r.s).padStart(nd, '0');
  for (let i = 0; i < nd; i++) sel['d' + (i + 1)] = DIG[+d[i]];
  sel.m = r.x >= 0 ? DIG[r.x] : r.x === -1 ? 'gold' : 'silver';
}

function buildRows() {
  $('#bands').innerHTML = POS[nb].map(k =>
    `<div class="f bandrow"><span>${t('js.b.' + k)}</span><div class="sw">` +
    OPTS[k].map(c => `<button type="button" data-k="${k}" data-c="${c}" title="${t('js.c.' + c)} (${label(k, c)})" aria-label="${t('js.c.' + c)}"><i style="background:${COLORS[c]}"></i><b>${label(k, c)}</b></button>`).join('') +
    '</div></div>').join('');
}

function mark() {
  $$('#bands button').forEach(b => {
    const on = sel[b.dataset.k] === b.dataset.c;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
}

function seriesOf(v) {
  if (!(v > 0)) return '';
  const m = v / 10 ** Math.floor(Math.log10(v));
  const hit = ['E6', 'E12', 'E24', 'E48', 'E96'].filter(s => E_SERIES[s].some(b => Math.abs(b - m) < 0.005 || Math.abs(b - m * 10) < 0.005));
  return hit.join(', ') || t('js.noseries');
}

function calc() {
  const v = curValue();
  const tol = TOL[sel.tol];
  const lo = v * (1 - tol / 100), hi = v * (1 + tol / 100);
  $('#o_val').textContent = formatSI(v, 'Ω');
  $('#o_tolbig').textContent = '± ' + fmt(tol) + ' %';
  $('#o_tol').textContent = '± ' + fmt(tol) + ' %';
  $('#o_range').textContent = v === 0 ? '–' : formatSI(lo, 'Ω', 4) + ' - ' + formatSI(hi, 'Ω', 4);
  $('#o_series').textContent = v === 0 ? '–' : seriesOf(v);
  const six = nb === 6;
  $('#dt_tc').hidden = $('#o_tc').hidden = !six;
  if (six) $('#o_tc').textContent = t('js.tcv', { v: TC[sel.tc] });
  const rn = $('#rnote');
  rn.hidden = v !== 0;
  rn.textContent = v === 0 ? t('js.zero') : '';
  draw();
  mark();
  saveHash([], { n: nb, b: POS[nb].map(k => sel[k]).join(',') });
}

function draw() {
  const ks = POS[nb];
  const dm = ks.filter(k => k !== 'tol' && k !== 'tc');
  const x = {};
  dm.forEach((k, i) => { x[k] = 80 + i * 20; });
  x.tol = nb === 6 ? 198 : 206;
  x.tc = 222;
  let s = `<defs><clipPath id="bc"><path d="${BODY}"/></clipPath><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient></defs>`;
  s += `<path d="M8 55H312" stroke="#8d9399" stroke-width="4" stroke-linecap="round"/><path d="M8 54H312" stroke="#fff" stroke-opacity=".5" stroke-width="1"/>`;
  s += `<path d="${BODY}" fill="#dcc79c" stroke="#a58f62" stroke-width="1.5"/><g clip-path="url(#bc)">`;
  for (const k of ks) s += `<rect x="${x[k]}" y="30" width="10" height="50" fill="${COLORS[sel[k]]}"/>`;
  s += `</g><path d="${BODY}" fill="url(#bg)"/>`;
  $('#res').innerHTML = s;
}

// state from URL
const hp = restoreHash([]);
if (['4', '5', '6'].includes(hp.get('n'))) nb = +hp.get('n');
if (hp.get('b')) hp.get('b').split(',').forEach((c, i) => { const k = POS[nb][i]; if (k && OPTS[k].includes(c)) sel[k] = c; });
const nbSeg = seg('nb', n => {
  const v = curValue();
  nb = +n;
  buildRows();
  applyValue(v);
  $('#val').value = valText(curValue());
  $('#val').classList.remove('bad');
  calc();
});
nbSeg.set(String(nb));
buildRows();
$('#val').value = valText(curValue());

$('#bands').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  sel[b.dataset.k] = b.dataset.c;
  msg();
  $('#val').value = valText(curValue());
  $('#val').classList.remove('bad');
  calc();
});

$('#val').addEventListener('input', () => {
  if (!$('#val').value.trim()) { msg(); $('#val').classList.remove('bad'); return; }
  const v = readNum($('#val'), { min: 0 });
  if (isNaN(v)) { msg('err', t('js.invalid')); return; }
  applyValue(v);
  calc();
});
calc();
