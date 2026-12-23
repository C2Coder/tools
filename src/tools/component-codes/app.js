// Markings on SMD and THT parts: digit codes, EIA-96, EIA-198, voltage codes and color bands.
// Values are kept in base units (ohm, farad, henry).
const EIA96 = { Z: 0.001, Y: 0.01, R: 0.01, X: 0.1, S: 0.1, A: 1, B: 10, H: 10, C: 100, D: 1e3, E: 1e4, F: 1e5 };
const EIA198 = { A: 1, B: 1.1, C: 1.2, D: 1.3, E: 1.5, F: 1.6, G: 1.8, H: 2, J: 2.2, K: 2.4, L: 2.7, M: 3, N: 3.3, P: 3.6, Q: 3.9, R: 4.3, S: 4.7, T: 5.1, U: 5.6, V: 6.2, W: 6.8, X: 7.5, Y: 8.2, Z: 9.1, a: 2.5, b: 3.5, d: 4, e: 4.5, f: 5, m: 6, n: 7, t: 8, y: 9 };
const CAP_TOL = { B: '± 0.1 pF', C: '± 0.25 pF', D: '± 0.5 pF', F: '± 1 %', G: '± 2 %', J: '± 5 %', K: '± 10 %', M: '± 20 %', Z: '+80 / -20 %' };
const CAP_V = { '0G': 4, '0J': 6.3, '1A': 10, '1C': 16, '1D': 20, '1E': 25, '1V': 35, '1H': 50, '1J': 63, '1K': 80, '2A': 100, '2C': 160, '2D': 200, '2E': 250, '2G': 400, '2W': 450, '2J': 630, '3A': 1000 };
const TAN_V = { e: 2.5, G: 4, J: 6.3, A: 10, C: 16, D: 20, E: 25, V: 35, T: 50 };
const COLORS = { black: '#1c1c1c', brown: '#7a4a24', red: '#d8321f', orange: '#f08a1c', yellow: '#f1d12a', green: '#2f9a4b', blue: '#2c62c9', violet: '#8a4fba', grey: '#8e8e8e', white: '#f4f4f4', gold: '#c9a227', silver: '#bcc0c6' };
const DIG = Object.keys(COLORS).slice(0, 10), MULT = [...DIG, 'gold', 'silver'];
const TOL = { r: { brown: 1, red: 2, green: 0.5, blue: 0.25, violet: 0.1, grey: 0.05, gold: 5, silver: 10 }, l: { black: 20, brown: 1, red: 2, gold: 5, silver: 10 } };
const UNIT = { res: 'Ω', cap: 'F', tan: 'F', ind: 'H' };
const EXAMPLE = { res: '472', cap: '104K', tan: '107C', ind: '4R7' };
const bands = { d1: 'yellow', d2: 'violet', d3: 'black', m: 'red', tol: 'gold' };
const codes = { ...EXAMPLE };

const clean = v => +v.toPrecision(6);
const dec = s => (LANG === 'cs' ? String(s).replace('.', ',') : String(s));

// ---- decoding: code -> {v, sys, info: [[label, text]]} or null

function digits(s, base) { // 472, 4701, 4R7, R47
  if (/^\d*R\d*$/.test(s) && /\d/.test(s)) return parseFloat(s.replace('R', '.')) * base;
  const m = s.match(/^(\d{2,3})(\d)$/);
  return m ? m[1] * 10 ** +m[2] * base : null;
}

function decodeRes(s) {
  s = s.toUpperCase();
  if (/^0+$/.test(s)) return { v: 0, sys: 'js.s.jumper' };
  let m = s.match(/^(\d\d)([A-Z])$/);
  if (m && m[2] !== 'R' && +m[1] >= 1 && +m[1] <= 96 && EIA96[m[2]]) return { v: E_SERIES.E96[m[1] - 1] * 100 * EIA96[m[2]], sys: 'EIA-96', info: [['js.tol', '± 1 %']] };
  m = s.match(/^(\d*)([ML])(\d*)$/); // 5M0, 10M, 5L0 = milliohms on shunts
  if (m && (m[1] || m[3])) return { v: parseFloat(`${m[1] || 0}.${m[3] || 0}`) / 1000, sys: 'js.s.milli' };
  const v = digits(s, 1);
  return v === null ? null : { v, sys: s.includes('R') ? 'js.s.r' : s.length === 4 ? 'js.s.d4' : 'js.s.d3', info: s.includes('R') ? [] : [['js.tol', s.length === 4 ? '± 1 %' : '± 5 %']] };
}

function decodeCap(s) {
  const info = [];
  let m = s.match(/^([A-Za-z]?)([A-Za-z])(\d)$/); // optional maker letter, KA2 = Kemet A2
  if (m && EIA198[m[2]] && !/^[RrNnPpUu]\d$/.test(s)) return { v: EIA198[m[2]] * (m[3] === '9' ? 0.1 : 10 ** m[3]) * 1e-12, sys: 'EIA-198' };
  s = s.toUpperCase();
  m = s.match(/^([0-3][A-Z])(?=\d)(.+)$/);
  if (m && CAP_V[m[1]]) { info.push(['js.volt', dec(CAP_V[m[1]]) + ' V']); s = m[2]; }
  m = s.match(/^(.*\d)([BCDFGJKMZ])(\d{2,4}V?)?$/);
  if (m) { info.unshift(['js.tol', dec(CAP_TOL[m[2]])]); if (m[3]) info.push(['js.volt', parseInt(m[3]) + ' V']); s = m[1]; }
  m = s.match(/^(\d*)([PNU])(\d*)$/);
  if (m && (m[1] || m[3])) return { v: parseFloat(`${m[1] || 0}.${m[3] || 0}`) * { P: 1e-12, N: 1e-9, U: 1e-6 }[m[2]], sys: 'js.s.letter', info };
  m = s.match(/^(\d\d)([89])$/);
  if (m) return { v: m[1] * (m[2] === '9' ? 0.1 : 0.01) * 1e-12, sys: 'js.s.d3', info };
  if (/^\d{1,2}$/.test(s)) return { v: s * 1e-12, sys: 'js.s.pf', info };
  if (/^0?\.\d+$/.test(s)) return { v: s * 1e-6, sys: 'js.s.uf', info };
  const v = /^\d{4}$/.test(s) ? null : digits(s, 1e-12);
  return v === null ? null : { v, sys: s.includes('R') ? 'js.s.r' : 'js.s.d3', info };
}

function decodeTan(s) {
  let m = s.match(/^([eGJACDEVT])?(\d\d[4-9])([eGJACDEVT])?$/);
  if (m && !(m[1] && m[3])) {
    const l = m[1] || m[3];
    return { v: digits(m[2], 1e-12), sys: 'js.s.tan', info: l ? [['js.volt', dec(TAN_V[l]) + ' V']] : [] };
  }
  m = s.match(/^(\d+(?:[.,]\d+)?)(?:\s+(\d+(?:[.,]\d+)?)\s*([VeGJACDET])?)?$/i); // electrolytic: 100 16V, plain µF
  if (!m) return null;
  return { v: m[1].replace(',', '.') * 1e-6, sys: 'js.s.uf', info: m[2] ? [['js.volt', dec(m[2].replace(',', '.')) + ' V']] : [] };
}

function decodeInd(s) {
  s = s.toUpperCase();
  let tol = [], m = s.match(/^(.*\d)([JKMN])$/);
  if (m && !/^\d+N$/.test(s)) { tol = [['js.tol', { J: '± 5 %', K: '± 10 %', M: '± 20 %', N: '± 30 %' }[m[2]]]]; s = m[1]; }
  m = s.match(/^(\d*)N(\d*)$/);
  if (m && (m[1] || m[2])) return { v: parseFloat(`${m[1] || 0}.${m[2] || 0}`) * 1e-9, sys: 'js.s.nh', info: tol };
  const v = digits(s, 1e-6);
  return v === null ? null : { v, sys: s.includes('R') ? 'js.s.r' : 'js.s.d3', info: tol };
}
const DECODE = { res: decodeRes, cap: decodeCap, tan: decodeTan, ind: decodeInd };

// ---- encoding: value -> [[system, code]]

// n digits + exponent, or R as the decimal point. x = value in the base unit of the code.
function digitCode(x, n) {
  if (!(x > 0)) return null;
  const e = Math.floor(Math.log10(x) + 1e-9) - n + 1, d = Math.round(x / 10 ** e);
  if (Math.abs(d * 10 ** e / x - 1) > 1e-6 || e > 9) return null;
  if (e >= 0) return `${d}${e}`;
  const s = clean(x).toFixed(n - 1 + (x < 1 ? 1 : 0)).replace('.', 'R').replace(/^0/, '');
  return Math.abs(parseFloat(s.replace('R', '.')) / x - 1) < 1e-6 ? s.slice(0, n + 1) : null;
}

function encode(kind, v) {
  const out = [], add = (l, c) => { if (c && DECODE[kind](c) && Math.abs(DECODE[kind](c).v / v - 1) < 1e-6) out.push([l, c]); };
  if (kind === 'res') {
    if (v === 0) return [['js.s.jumper', '0 / 000']];
    add('js.s.d3', digitCode(v, 2));
    add('js.s.d4', digitCode(v, 3));
    for (const [l, k] of Object.entries(EIA96)) {
      if ('RSH'.includes(l)) continue;
      const i = E_SERIES.E96.findIndex(b => Math.abs(b * 100 * k / v - 1) < 1e-6);
      if (i >= 0) add('EIA-96', String(i + 1).padStart(2, '0') + l);
    }
    if (v < 0.1) add('js.s.milli', clean(v * 1000).toString().replace(/^(\d+)(?:\.(\d+))?$/, (_, a, b) => a + 'M' + (b || '0')));
  } else if (kind === 'cap') {
    const p = clean(v * 1e12);
    add('js.s.d3', p >= 10 ? digitCode(p, 2) : p >= 1 && Number.isInteger(clean(p * 10)) ? clean(p * 10) + '9' : null);
    for (const [k, s] of [['p', 1e-12], ['n', 1e-9], ['u', 1e-6]]) { const x = clean(v / s); if (x >= 1 && x < 1000) add('js.s.letter', Number.isInteger(x) ? x + k : String(x).replace('.', k)); }
    for (const [l, b] of Object.entries(EIA198)) for (let e = -1; e < 9; e++) if (Math.abs(b * 10 ** e / p - 1) < 1e-6) add('EIA-198', l + (e < 0 ? 9 : e));
  } else if (kind === 'tan') {
    add('js.s.tan', digitCode(clean(v * 1e12), 2));
    add('js.s.uf', String(clean(v * 1e6)));
  } else {
    add('js.s.d3', digitCode(clean(v * 1e6), 2));
    const n = clean(v * 1e9);
    if (n < 1000) add('js.s.nh', Number.isInteger(n) ? n + 'N' : String(n).replace('.', 'N'));
  }
  return out;
}

// ---- THT color bands

const isL = () => partSeg.get() === 'l4';
const bandKeys = () => (partSeg.get() === 'r5' ? ['d1', 'd2', 'd3', 'm', 'tol'] : ['d1', 'd2', 'm', 'tol']);
const tolMap = () => TOL[isL() ? 'l' : 'r'];
const mexp = c => { const i = MULT.indexOf(c); return i < 10 ? i : 9 - i; };
const base = () => (isL() ? 1e-6 : 1);
const bandValue = () => bandKeys().filter(k => k[0] === 'd').reduce((s, k) => s * 10 + DIG.indexOf(bands[k]), 0) * 10 ** mexp(bands.m) * base();

function setBands(v) {
  const n = bandKeys().length - 2, x = v / base();
  if (x === 0) { bands.d1 = bands.d2 = bands.d3 = bands.m = 'black'; return true; }
  let e = Math.floor(Math.log10(x) + 1e-9) - n + 1, d = Math.round(x / 10 ** e);
  if (Math.abs(d * 10 ** e / x - 1) > 1e-6) return false;
  while (e < -2 && d % 10 === 0) { d /= 10; e++; }
  if (e < -2 || e > 9) return false;
  String(d).padStart(n, '0').split('').forEach((c, i) => { bands['d' + (i + 1)] = DIG[c]; });
  bands.m = e >= 0 ? DIG[e] : e === -1 ? 'gold' : 'silver';
  return true;
}

function drawBands() {
  const tols = tolMap();
  if (!(bands.tol in tols)) bands.tol = 'gold';
  $('#bands').innerHTML = bandKeys().map(k => {
    const opts = k === 'm' ? MULT : k === 'tol' ? Object.keys(tols) : DIG;
    const label = c => (k === 'm' ? '×' + formatSI(10 ** mexp(c)).replace(/\s/g, '') : k === 'tol' ? fmt(tols[c]) + '%' : DIG.indexOf(c));
    return `<div class="f bandrow"><span>${t('js.b.' + k)}</span><div class="sw">${opts.map(c => `<button type="button" data-k="${k}" data-c="${c}" class="${bands[k] === c ? 'on' : ''}" aria-pressed="${bands[k] === c}" aria-label="${k} ${label(c)}"><i style="background:${COLORS[c]}"></i><b>${label(c)}</b></button>`).join('')}</div></div>`;
  }).join('');
}

// ---- page

function picture(kind, code) {
  const st = 'stroke="var(--ink)" stroke-width="1.8"';
  if (kind === 'tht') {
    const ks = bandKeys(), x = { d1: 100, d2: 122, d3: 144, m: ks.length === 5 ? 166 : 144, tol: 206 };
    $('#pic').innerHTML = `<path d="M20 55h280" stroke="var(--mute)" stroke-width="4"/><rect x="82" y="30" width="156" height="50" fill="${isL() ? '#8fbf9a' : '#dcc79c'}" ${st}/>` + ks.map(k => `<rect x="${x[k]}" y="31" width="13" height="48" fill="${COLORS[bands[k]]}"/>`).join('');
    return;
  }
  const txt = escHtml(code.length > 9 ? code.slice(0, 9) : code), tc = kind === 'res' ? '#f4f4f4' : '#141414';
  const body = { res: '#1c1c1c', cap: '#d9b98a', tan: '#e0a53a', ind: '#9a9a9a' }[kind];
  $('#pic').innerHTML = `<rect x="80" y="22" width="160" height="66" fill="#c9ccd0" ${st}/><rect x="104" y="22" width="112" height="66" fill="${body}" ${st}/>${kind === 'tan' ? '<rect x="105" y="23" width="12" height="64" fill="#1c1c1c"/>' : ''}<text x="${kind === 'tan' ? 166 : 160}" y="${55 + 9}" text-anchor="middle" font-family="var(--mono)" font-size="${txt.length > 5 ? 17 : 26}" font-weight="700" fill="${kind === 'ind' ? '#141414' : tc}">${txt}</text>`;
}

const plain = v => (v === 0 ? '0' : formatSI(v, '', 6).replace(/\s/g, ''));

// from: 'code', 'val' or 'bands' - the field the user is editing
function update(from) {
  const kind = kindSeg.get(), tht = kind === 'tht';
  $('#l_code').hidden = $('#p_codes').hidden = tht;
  $('#l_part').hidden = $('#p_bands').hidden = !tht;
  $('#unit').textContent = tht ? (isL() ? 'H' : 'Ω') : UNIT[kind];
  $('#err').hidden = true;
  const fail = k => { $('#err').hidden = false; $('#err').textContent = t(k); };
  let v = null, res = null;

  if (from === 'val') {
    v = readNum($('#val'), { min: 0 });
    if (isNaN(v)) { fail('js.invalid'); return; }
    if (tht) { if (!setBands(v)) { fail('js.nobands'); return; } }
    else {
      const list = encode(kind, v);
      if (!list.length) { fail('js.nocode'); $('#codes').innerHTML = ''; return; }
      $('#code').value = codes[kind] = v === 0 ? '0' : list[0][1];
      $('#code').classList.remove('bad');
    }
  }
  if (tht) {
    v = bandValue();
    drawBands(); // first, it drops a tolerance the part does not have
    const tol = tolMap()[bands.tol];
    res = { v, sys: isL() ? 'js.s.lb' : 'js.s.rb', info: [['js.tol', `± ${fmt(tol)} %`], ['js.range', `${formatSI(v * (1 - tol / 100), isL() ? 'H' : 'Ω', 4)} - ${formatSI(v * (1 + tol / 100), isL() ? 'H' : 'Ω', 4)}`]] };
  } else {
    const code = $('#code').value.trim();
    codes[kind] = code;
    res = code ? DECODE[kind](code) : null;
    $('#code').classList.toggle('bad', !res && !!code);
    if (!res && code) fail('js.unknown');
    picture(kind, code);
  }
  if (tht) picture(kind);
  const s = k => (k.startsWith('js.') ? t(k) : k);
  $('#o_kind').textContent = $(`#kind [data-v=${kind}]`).textContent;
  $('#o_val').textContent = res ? formatSI(res.v, tht ? (isL() ? 'H' : 'Ω') : UNIT[kind], 4) : '–';
  $('#o_sys').textContent = res ? s(res.sys) : '';
  $('#info').innerHTML = res ? (res.info || []).map(([k, x]) => `<dt>${t(k)}</dt><dd>${x}</dd>`).join('') : '';
  $('#codes').innerHTML = res && !tht ? encode(kind, clean(res.v)).map(([k, c]) => `<dt>${s(k)}</dt><dd>${c}</dd>`).join('') : '';
  if (from !== 'val' && res) { $('#val').value = dec(plain(res.v)); $('#val').classList.remove('bad'); }
  saveHash([], tht ? { k: kind, p: partSeg.get(), b: bandKeys().map(k => bands[k]).join(',') } : { k: kind, c: codes[kind] });
}

const kindSeg = seg('kind', k => { if (k !== 'tht') $('#code').value = codes[k]; update('code'); });
const partSeg = seg('part', () => { const v = parseSI($('#val').value); if (!isL() && v >= 0.1) setBands(v); update('bands'); });
$('#code').addEventListener('input', () => update('code'));
$('#val').addEventListener('input', () => update('val'));
$('#bands').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { bands[b.dataset.k] = b.dataset.c; update('bands'); } });

const saved = restoreHash([]), k0 = saved.get('k');
if (k0 === 'tht' || k0 in DECODE) kindSeg.set(k0);
if (['r4', 'r5', 'l4'].includes(saved.get('p'))) partSeg.set(saved.get('p'));
if (saved.get('b')) bandKeys().forEach((k, i) => { const c = saved.get('b').split(',')[i]; if (c in COLORS) bands[k] = c; });
if (saved.has('c') && k0 in codes) codes[k0] = saved.get('c');
if (kindSeg.get() !== 'tht') $('#code').value = codes[kindSeg.get()];
update('code');
