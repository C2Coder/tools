// Resistor divider: find a pair for a target voltage, check a known pair, or set a regulator's feedback.
// Feedback: R1 from Vout to FB, R2 from FB to GND. Vref is on R2, or on R1 for LM317 style parts,
// where the ADJ pin current flows through R2 as well.
const F = ['vin', 'vout', 'r1', 'r2', 'rl', 'rmin', 'rmax', 'es', 'tol', 'vref', 'ref', 'iadj'];
let picked = 0;

const par = (a, b) => (isFinite(b) ? a * b / (a + b) : a);

function output(m, p, r1, r2) {
  if (m === 'fb') return p.onR1 ? p.vref * (1 + r2 / r1) + p.iadj * r2 : p.vref * (1 + r1 / r2);
  const low = par(r2, p.rl);
  return p.vin * low / (r1 + low);
}

function search(m, p) {
  const list = [];
  for (let d = Math.floor(Math.log10(p.rmin)) - 3; d <= Math.log10(p.rmax); d++) {
    for (const b of E_SERIES[p.es]) {
      const r1 = +(b * 10 ** d).toPrecision(3);
      let ideal;
      if (m === 'fb') ideal = p.onR1 ? (p.vout - p.vref) / (p.vref / r1 + p.iadj) : p.vref * r1 / (p.vout - p.vref);
      else ideal = 1 / ((p.vin - p.vout) / (p.vout * r1) - 1 / p.rl);
      if (!(ideal > 0) || !isFinite(ideal)) continue;
      for (const r2 of new Set([nearestE(ideal, p.es, 'up'), nearestE(ideal, p.es, 'down')])) {
        const sum = r1 + r2;
        if (sum < p.rmin || sum > p.rmax) continue;
        const v = output(m, p, r1, r2);
        list.push({ r1, r2, v, e: Math.abs(v / p.vout - 1) });
      }
    }
  }
  // same ratio in another decade is the same answer, keep the one near the middle of the range
  const mid = Math.log(p.rmin * p.rmax) / 2, best = new Map();
  for (const x of list) {
    const k = (x.r1 / x.r2).toPrecision(6), o = best.get(k), dist = y => Math.abs(Math.log(y.r1 + y.r2) - mid);
    if (!o || (x.e < o.e - 1e-9) || (Math.abs(x.e - o.e) < 1e-9 && dist(x) < dist(o))) best.set(k, x);
  }
  return [...best.values()].sort((a, b) => a.e - b.e).slice(0, 6);
}

const pct = v => (v >= 0 ? '+' : '') + fixed(v * 100, 2) + ' %';

function calc() {
  const m = modeSeg.get();
  $$('[data-m]').forEach(el => { el.hidden = !el.dataset.m.split(' ').includes(m); });
  $('#p_list').hidden = m === 'calc';
  $('#t_err').hidden = $('#o_err').hidden = m === 'calc';
  $('#t_rth').hidden = $('#o_rth').hidden = m === 'fb';
  saveHash(F, { m });

  const used = { find: ['vin', 'vout', 'rmin', 'rmax'], calc: ['vin', 'r1', 'r2'], fb: ['vref', 'vout', 'rmin', 'rmax'] }[m];
  const p = { es: $('#es').value, tol: +$('#tol').value / 100, rl: Infinity, iadj: 0, onR1: $('#ref').value === 'out' };
  $('#iadj').closest('.f').hidden = m !== 'fb' || !p.onR1;
  for (const k of used) p[k] = readNum($('#' + k), { min: 1e-6 });
  let bad = used.some(k => isNaN(p[k])) ? t('js.invalid') : '';
  if (m !== 'fb' && $('#rl').value.trim()) { p.rl = readNum($('#rl'), { min: 1e-6 }); if (isNaN(p.rl)) bad = t('js.invalid'); } else $('#rl').classList.remove('bad');
  if (m === 'fb' && p.onR1) { p.iadj = readNum($('#iadj'), { min: 0 }); if (isNaN(p.iadj)) bad = t('js.invalid'); }
  if (!bad && m === 'find' && p.vout >= p.vin) bad = t('js.high');
  if (!bad && m === 'fb' && p.vout <= p.vref) bad = t('js.low');
  if (!bad && m !== 'calc' && p.rmin > p.rmax) bad = t('js.minmax');

  let r1 = p.r1, r2 = p.r2;
  if (!bad && m !== 'calc') {
    const list = search(m, p);
    picked = Math.min(picked, Math.max(0, list.length - 1));
    if (!list.length) bad = t('js.none');
    else ({ r1, r2 } = list[picked]);
    $('#list').innerHTML = '<tr><th>R1</th><th>R2</th><th>V</th><th></th></tr>' + list.map((x, i) => `<tr class="pick${i === picked ? ' on' : ''}" data-i="${i}" tabindex="0"><td>${formatSI(x.r1, 'Ω')}</td><td>${formatSI(x.r2, 'Ω')}</td><td>${fmt(x.v, 4)}</td><td>${pct(x.v / p.vout - 1)}</td></tr>`).join('');
  }
  $('#err').hidden = !bad;
  $('#err').textContent = bad;
  if (bad) {
    $('#list').innerHTML = '';
    for (const k of ['v', 'r', 'err', 'range', 'i', 'p', 'rth']) $('#o_' + k).textContent = k === 'r' ? '' : '–';
    draw(m);
    return;
  }
  // which way R1 moves the output
  const up = (m === 'fb' && !p.onR1 ? 1 : -1) * p.tol;
  const v = output(m, p, r1, r2), lo = output(m, p, r1 * (1 - up), r2 * (1 + up)), hi = output(m, p, r1 * (1 + up), r2 * (1 - up));
  const top1 = m !== 'fb' ? p.vin - v : p.onR1 ? p.vref : v - p.vref, low = (m === 'fb' ? v : p.vin) - top1, i = top1 / r1;
  $('#o_v').textContent = fmt(v, 4) + ' V';
  $('#o_r').textContent = `R1 = ${formatSI(r1, 'Ω')}, R2 = ${formatSI(r2, 'Ω')}`;
  if (m !== 'calc') $('#o_err').textContent = pct(v / p.vout - 1);
  $('#o_range').textContent = `${fmt(lo, 4)} - ${fmt(hi, 4)} V`;
  $('#o_i').textContent = formatSI(i, 'A');
  $('#o_p').textContent = `R1 ${formatSI(top1 * i, 'W')}, R2 ${formatSI(low * low / r2, 'W')}`;
  $('#o_rth').textContent = formatSI(par(r1, r2), 'Ω');
  draw(m, r1, r2, isFinite(p.rl) && p.rl);
}

function draw(m, r1, r2, rl) {
  const tx = (x, y, s, a = 'start') => `<text x="${x}" y="${y}" text-anchor="${a}" font-family="var(--mono)" font-size="12" fill="var(--mute)">${s}</text>`;
  const gnd = x => `<path d="M${x - 10} 160h20M${x - 6} 164h12M${x - 3} 168h6"/>`;
  let s = `<g fill="none" stroke="var(--ink)" stroke-width="1.6"><path d="M110 24v16M110 78v34M110 150v10"/><rect x="102" y="40" width="16" height="38" fill="var(--card)"/><rect x="102" y="112" width="16" height="38" fill="var(--card)"/>${gnd(110)}<path stroke="var(--accent)" d="M110 95h${rl ? 90 : 60}"/><circle cx="110" cy="20" r="4"/>`;
  if (rl) s += `<path d="M200 95v17M200 150v10"/><rect x="192" y="112" width="16" height="38" fill="var(--card)"/>${gnd(200)}`;
  s += `</g><circle cx="110" cy="95" r="3" fill="var(--accent)"/>`;
  s += tx(98, 24, m === 'fb' ? 'Vout' : 'Vin', 'end') + tx(94, 63, r1 ? formatSI(r1, 'Ω') : 'R1', 'end') + tx(94, 135, r2 ? formatSI(r2, 'Ω') : 'R2', 'end') + tx(rl ? 206 : 176, 99, m === 'fb' ? ($('#ref').value === 'out' ? 'ADJ' : 'FB') : 'Vout') + (rl ? tx(216, 135, formatSI(rl, 'Ω')) : '');
  $('#diag').innerHTML = s;
}

const modeSeg = seg('mode', () => { picked = 0; calc(); });
const saved = restoreHash(F);
if (saved.has('vin')) $('#rl').value = saved.get('rl') || '';
if (saved.get('m')) modeSeg.set(saved.get('m'));
if (LANG === 'en') $$('#tol option').forEach(o => { o.textContent = o.textContent.replace(',', '.'); });
F.forEach(id => $('#' + id).addEventListener('input', () => { picked = 0; calc(); }));
$('#chip').addEventListener('input', () => {
  const c = $('#chip').value.split(',');
  $('#ref').value = c[2] || 'gnd';
  if (c.length < 2) return;
  $('#vref').value = LANG === 'cs' ? c[0].replace('.', ',') : c[0];
  $('#iadj').value = c[1];
  // LM317 style needs a few mA through the divider, the feedback current would ruin it otherwise
  if (c[1] !== '0') { $('#rmin').value = '300'; $('#rmax').value = '2k'; } else { $('#rmin').value = '10k'; $('#rmax').value = '100k'; }
  picked = 0;
  calc();
});
for (const id of ['vref', 'ref', 'iadj']) $('#' + id).addEventListener('input', () => { $('#chip').value = ''; });
const pick = e => { const r = e.target.closest('tr.pick'); if (r) { picked = +r.dataset.i; calc(); } };
$('#list').addEventListener('click', pick);
$('#list').addEventListener('keydown', e => { if (e.key === 'Enter') pick(e); });
calc();
