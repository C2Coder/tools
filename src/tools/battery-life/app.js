// Battery life from sleep current and repeated active phases. Self-discharge counts as a constant extra current.
const F = ['cap', 'use', 'self', 'sleep'];
const YEAR = 8766; // hours
let phases = [{ i: '80m', d: '2', p: '10', u: '60' }];

function build() {
  $('#phases').innerHTML = phases.map((p, k) => `<div class="phase" data-k="${k}">
    <label class="f"><span>${t('js.current')}</span><span class="num"><input data-f="i" value="${escHtml(p.i)}" inputmode="decimal"><i>A</i></span></label>
    <label class="f"><span>${t('js.for')}</span><span class="num"><input data-f="d" value="${escHtml(p.d)}" inputmode="decimal"><i>s</i></span></label>
    <label class="f"><span>${t('js.every')}</span><span class="num"><input data-f="p" value="${escHtml(p.p)}" inputmode="decimal"></span></label>
    <label class="f"><span>&nbsp;</span><select data-f="u" aria-label="${t('js.unit')}">${[['1', 's'], ['60', 'min'], ['3600', 'h'], ['86400', t('js.d')]].map(([v, n]) => `<option value="${v}"${v === p.u ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <button type="button" class="btn" data-del aria-label="${t('js.del')}">×</button></div>`).join('');
}

function duration(h) {
  if (h < 48) return fmt(h, 3) + ' h';
  const d = h / 24;
  if (d < 60) return fmt(d, 3) + ' ' + t('js.days');
  if (d < 730) return fmt(d / 30.44, 3) + ' ' + t('js.months');
  return fmt(d / 365.25, 3) + ' ' + t('js.years');
}

function calc() {
  const cap = readNum($('#cap'), { min: 1e-6 }), use = readNum($('#use'), { min: 1, max: 100 }), self = readNum($('#self'), { min: 0, max: 100 }), sleep = readNum($('#sleep'), { min: 0 });
  let duty = 0, bad = [cap, use, self, sleep].some(isNaN);
  const parts = $$('.phase').map((row, k) => {
    const v = f => readNum($(`[data-f=${f}]`, row), { min: 0 });
    const i = v('i'), d = v('d'), p = v('p') * +$('[data-f=u]', row).value;
    if ([i, d, p].some(isNaN) || !(p > 0)) { bad = true; return null; }
    duty += d / p;
    return { n: t('js.phase', { n: k + 1 }), a: i * d / p };
  });
  const over = !bad && duty > 1 + 1e-9;
  $('#err').hidden = !(bad || over);
  $('#err').textContent = over ? t('js.over') : t('js.invalid');
  saveHash(F, { ph: phases.map(p => [p.i, p.d, p.p, p.u].join('_')).join('~') });
  if (bad || over) {
    for (const k of ['life', 'days', 'avg', 'day', 'duty']) $('#o_' + k).textContent = k === 'days' ? '' : '–';
    $('#share').innerHTML = '';
    return;
  }
  const leak = cap / 1000 * self / 100 / YEAR;
  parts.unshift({ n: t('js.sleep'), a: sleep * (1 - duty) });
  const load = parts.reduce((s, p) => s + p.a, 0), total = load + leak;
  parts.push({ n: t('js.self'), a: leak });
  const h = cap / 1000 * use / 100 / total;
  $('#o_life').textContent = total > 0 ? duration(h) : '∞';
  $('#o_days').textContent = total > 0 ? t('js.approx', { d: Math.round(h / 24).toLocaleString(LANG) }) : '';
  $('#o_avg').textContent = formatSI(load, 'A');
  $('#o_day').textContent = fmt(load * 24000, 3) + ' mAh';
  $('#o_duty').textContent = fmt(duty * 100, 3) + ' %';
  $('#share').innerHTML = total > 0 ? parts.map(p => `<div class="sh"><span>${p.n}</span><span>${fixed(p.a / total * 100, 1)} %</span><i style="width:${p.a / total * 100}%"></i></div>`).join('') : '';
}

const saved = restoreHash(F);
if (saved.has('ph')) phases = saved.get('ph').split('~').filter(Boolean).map(s => { const [i, d, p, u] = s.split('_'); return { i, d, p, u }; });
if (saved.has('cap')) $('#bat').value = '';
build();
F.forEach(id => $('#' + id).addEventListener('input', calc));
$('#phases').addEventListener('input', e => { phases[e.target.closest('.phase').dataset.k][e.target.dataset.f] = e.target.value; calc(); });
$('#phases').addEventListener('click', e => { if (e.target.dataset.del === undefined) return; phases.splice(e.target.closest('.phase').dataset.k, 1); build(); calc(); });
$('#add').addEventListener('click', () => { phases.push({ i: '10m', d: '1', p: '1', u: '3600' }); build(); calc(); });
$('#bat').addEventListener('input', () => { const v = $('#bat').value.split(','); if (v.length < 2) return; [$('#cap').value, $('#self').value] = v; calc(); });
for (const id of ['cap', 'self']) $('#' + id).addEventListener('input', () => { $('#bat').value = ''; });
calc();
