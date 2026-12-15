// RC / RL / LC filters. fc = 1/(2piRC), R/(2piL), f0 = 1/(2pi sqrt(LC)).
const F = ['r', 'c', 'l', 'f', 'rq', 'es', 'ph'];
const TAU = 2 * Math.PI;
const ctl = {};
const VALID = { rc: ['f', 'r', 'c'], rl: ['f', 'r', 'l'], lc: ['f', 'l', 'c'] };
const UNIT = { r: 'Ω', c: 'F', l: 'H', f: 'Hz' };

function fcOf(tab, R, L, C) {
  if (tab === 'rc') return 1 / (TAU * R * C);
  if (tab === 'rl') return R / (TAU * L);
  return 1 / (TAU * Math.sqrt(L * C));
}

// Complex transfer function at x = f/fc (Q only for LC). Returns [mag dB, phase deg].
function H(tab, type, x, Q) {
  const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  let num, den;
  if (tab === 'lc') {
    den = [1 - x * x, x / Q];
    num = type === 'lp' ? [1, 0] : [-x * x, 0];
  } else {
    den = [1, x];
    num = type === 'lp' ? [1, 0] : [0, x];
  }
  const h = cdiv(num, den);
  return [20 * Math.log10(Math.hypot(h[0], h[1])), Math.atan2(h[1], h[0]) * 180 / Math.PI];
}

function calc() {
  const tab = ctl.tab.get(), type = ctl.type.get();
  let solve = ctl.solve.get();
  if (!VALID[tab].includes(solve)) { solve = 'f'; ctl.solve.set('f'); }
  for (const k of ['r', 'c', 'l']) $('#l_' + k).hidden = !VALID[tab].includes(k);
  for (const b of $$('#solve button')) b.hidden = !VALID[tab].includes(b.dataset.v);
  $('#l_rq').hidden = tab !== 'lc';
  $('#t_f').innerHTML = tab === 'lc' ? t('js.f0') : t('js.fc');
  $('#t_fc').innerHTML = tab === 'lc' ? t('js.f0') : t('js.fc');
  for (const k of VALID[tab]) $('#' + k).disabled = k === solve;

  const v = {};
  let ok = true;
  for (const k of VALID[tab]) {
    if (k === solve) { $('#' + k).classList.remove('bad'); continue; }
    v[k] = readNum($('#' + k), { min: 1e-18 });
    if (isNaN(v[k])) ok = false;
  }
  let rq = 0;
  if (tab === 'lc') {
    rq = readNum($('#rq'), { min: 0, allowEmpty: true });
    if (isNaN(rq)) { if ($('#rq').value.trim()) ok = false; rq = 0; }
  }
  const es = $('#es').value;
  const err = $('#err');
  err.hidden = ok;
  err.textContent = t('js.invalid');
  const rows = { r_main: '–', r_hint: '', o_fc: '–', o_tau: '–', o_z0: '–', o_q: '–', o_bw: '–', o_pk: '–', o_near: '–', o_nfc: '–' };
  let fc = NaN, R = v.r, L = v.l, C = v.c, Q = Infinity, peak = 0;

  if (ok) {
    const f = v.f;
    if (tab === 'rc') {
      if (solve === 'f') fc = fcOf(tab, R, 0, C);
      else if (solve === 'r') { fc = f; R = 1 / (TAU * f * C); }
      else { fc = f; C = 1 / (TAU * f * R); }
    } else if (tab === 'rl') {
      if (solve === 'f') fc = fcOf(tab, R, L, 0);
      else if (solve === 'r') { fc = f; R = TAU * f * L; }
      else { fc = f; L = R / (TAU * f); }
    } else {
      if (solve === 'f') fc = fcOf(tab, 0, L, C);
      else if (solve === 'l') { fc = f; L = 1 / ((TAU * f) ** 2 * C); }
      else { fc = f; C = 1 / ((TAU * f) ** 2 * L); }
    }
    const vals = { r: R, c: C, l: L, f: fc };
    $('#' + solve).value = plain(vals[solve]);
    rows.r_main = formatSI(vals[solve], UNIT[solve], 4);
    rows.o_fc = formatSI(fc, 'Hz', 4);
    if (tab === 'rc') rows.o_tau = formatSI(R * C, 's');
    if (tab === 'rl') rows.o_tau = formatSI(L / R, 's');
    if (tab === 'lc') {
      const z0 = Math.sqrt(L / C);
      rows.o_z0 = formatSI(z0, 'Ω');
      if (rq > 0) {
        Q = z0 / rq;
        rows.o_q = fmt(Q, 3);
        rows.o_bw = formatSI(fc / Q, 'Hz');
      } else rows.r_hint = t('js.ideal');
    }
    if (solve !== 'f') {
      const near = nearestE(vals[solve], es);
      const nv = { ...vals, [solve]: near };
      const nfc = tab === 'rc' ? fcOf(tab, nv.r, 0, nv.c) : tab === 'rl' ? fcOf(tab, nv.r, nv.l, 0) : fcOf(tab, 0, nv.l, nv.c);
      rows.o_near = formatSI(near, UNIT[solve]);
      rows.o_nfc = formatSI(nfc, 'Hz', 4);
      $('#t_near').textContent = t('js.near', { q: solve.toUpperCase(), s: es });
    }
    if (tab === 'lc' && rq > 0) {
      // max over the plotted range
      peak = -Infinity;
      for (let i = 0; i <= 400; i++) peak = Math.max(peak, H(tab, type, 10 ** (-1.5 + 3 * i / 400), Q)[0]);
      rows.o_pk = (peak > 0.05 ? '+' : '') + fixed(peak, 1) + ' dB';
    }
  }
  for (const [k, val] of Object.entries(rows)) $('#' + k).textContent = val;
  const show = { tau: tab !== 'lc', z0: tab === 'lc', q: tab === 'lc' && rq > 0, e: ok && solve !== 'f' };
  for (const el of $$('[data-g]')) el.hidden = !show[el.dataset.g];
  plot(ok ? { tab, type, fc, Q: rq > 0 ? Q : 1e5, peak: rq > 0 ? peak : 20 } : null);
  schematic(tab, type, rq > 0);
  saveHash(F, { tab, type, solve });
}

function plain(v) { return formatSI(v, '', 4).replace(' ', ''); }

// ---- Bode plot ----
function plot(g) {
  const svg = $('#bode');
  if (!g) { svg.innerHTML = ''; return; }
  const X0 = 46, X1 = 504, Y0 = 12, Y1 = 262;
  const ymax = g.tab === 'lc' && g.peak > 3 ? Math.min(20, Math.ceil(g.peak / 10) * 10) : 0, ymin = -60;
  const lo = Math.log10(g.fc) - 1.5, hi = lo + 3;
  const px = lf => X0 + (lf - lo) / (hi - lo) * (X1 - X0);
  const py = d => Y0 + (ymax - Math.max(ymin, Math.min(ymax, d))) / (ymax - ymin) * (Y1 - Y0);
  const pp = a => Y0 + (180 - a) / 360 * (Y1 - Y0);
  const mono = 'font-family="var(--mono)" font-size="13"';
  let s = '';
  for (let d = ymax; d >= ymin; d -= 10) {
    s += `<path d="M${X0} ${py(d)}H${X1}" stroke="var(--line)" stroke-width="1"/>`;
    s += `<text x="${X0 - 6}" y="${py(d) + 4}" text-anchor="end" ${mono} fill="var(--mute)">${d}</text>`;
  }
  for (let k = Math.ceil(lo); k <= Math.floor(hi); k++) {
    s += `<path d="M${px(k)} ${Y0}V${Y1}" stroke="var(--line)" stroke-width="1"/>`;
    s += `<text x="${px(k)}" y="${Y1 + 17}" text-anchor="middle" ${mono} fill="var(--mute)">${formatSI(10 ** k, 'Hz', 2)}</text>`;
  }
  s += `<rect x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" fill="none" stroke="var(--mute)" stroke-width="1"/>`;
  const N = 300, mag = [], ph = [];
  for (let i = 0; i <= N; i++) {
    const lf = lo + (hi - lo) * i / N, h = H(g.tab, g.type, 10 ** (lf - Math.log10(g.fc)), g.Q);
    mag.push(`${i ? 'L' : 'M'}${px(lf).toFixed(1)} ${py(h[0]).toFixed(1)}`);
    ph.push(`${i ? 'L' : 'M'}${px(lf).toFixed(1)} ${pp(h[1]).toFixed(1)}`);
  }
  if ($('#ph').checked) {
    s += `<path d="${ph.join('')}" fill="none" stroke="var(--mute)" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    for (const a of [180, 90, 0, -90, -180]) s += `<text x="${X1 + 6}" y="${pp(a) + 4}" ${mono} fill="var(--mute)">${a}°</text>`;
  }
  const lfc = Math.log10(g.fc), y3 = py(-3);
  s += `<path d="M${X0} ${y3}H${X1}" stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 3"/>`;
  s += `<path d="M${px(lfc)} ${Y0}V${Y1}" stroke="var(--accent)" stroke-width="1.2" stroke-dasharray="5 3"/>`;
  s += `<text x="${X1 - 4}" y="${y3 - 5}" text-anchor="end" ${mono} fill="var(--accent)">-3 dB</text>`;
  s += `<path d="${mag.join('')}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>`;
  const m = H(g.tab, g.type, 1, g.Q)[0];
  s += `<circle cx="${px(lfc)}" cy="${py(g.tab === 'lc' ? m : -3.01)}" r="4" fill="var(--accent)"/>`;
  const right = px(lfc) > (X0 + X1) / 2;
  s += `<text x="${px(lfc) + (right ? -6 : 6)}" y="${Y1 - 6}" text-anchor="${right ? 'end' : 'start'}" ${mono} fill="var(--accent)">${formatSI(g.fc, 'Hz', 3)}</text>`;
  s += `<text x="12" y="${(Y0 + Y1) / 2}" text-anchor="middle" ${mono} fill="var(--mute)" transform="rotate(-90 12 ${(Y0 + Y1) / 2})">${t('js.mag')}</text>`;
  svg.innerHTML = s;
}

// ---- schematic ----
function comp(kind) {
  if (kind === 'R') return '<path d="M0 0h10M40 0h10"/><rect x="10" y="-6" width="30" height="12"/>';
  if (kind === 'C') return '<path d="M0 0h22M28 0h22M22 -10v20M28 -10v20"/>';
  return '<path d="M0 0h8a4.25 4.25 0 0 1 8.5 0a4.25 4.25 0 0 1 8.5 0a4.25 4.25 0 0 1 8.5 0a4.25 4.25 0 0 1 8.5 0h8"/>';
}
function schematic(tab, type, withR) {
  // low-pass: first element in series; high-pass: first element shunt (RC: C series, RL: R series)
  let ser, sh;
  if (tab === 'rc') [ser, sh] = type === 'lp' ? ['R', 'C'] : ['C', 'R'];
  else if (tab === 'rl') [ser, sh] = type === 'lp' ? ['L', 'R'] : ['R', 'L'];
  else [ser, sh] = type === 'lp' ? ['L', 'C'] : ['C', 'L'];
  const series = withR && tab === 'lc' ? ['R', ser] : [ser];
  const w = 30 + series.length * 65 - 15 + 30, out = w + 60, off = (320 - out - 10) / 2 + 5;
  let s = `<g transform="translate(${off} 0)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" style="color:var(--ink)">`;
  s += `<circle cx="10" cy="35" r="3"/><path d="M13 35H30"/>`;
  let x = 30;
  for (const k of series) {
    s += `<g transform="translate(${x} 35)">${comp(k)}</g><path d="M${x + 50} 35h15"/>`;
    s += `<text x="${x + 25}" y="${k === 'C' ? 18 : 17}" text-anchor="middle" font-family="var(--mono)" font-size="12" fill="var(--mute)" stroke="none">${k}</text>`;
    x += 65;
  }
  x -= 15; // end of last series component wire
  const node = w;
  s += `<path d="M${x} 35H${out - 3}"/><circle cx="${out}" cy="35" r="3"/>`;
  s += `<g transform="translate(${node} 35) rotate(90)">${comp(sh)}</g>`;
  s += `<circle cx="${node}" cy="35" r="2" fill="currentColor"/>`;
  s += `<path d="M${node - 10} 85h20M${node - 6} 89h12M${node - 2} 93h4"/>`;
  s += `<text x="${node + 14}" y="64" font-family="var(--mono)" font-size="12" fill="var(--mute)" stroke="none">${sh}</text></g>`;
  $('#diag').innerHTML = s;
}

ctl.tab = seg('tab', () => { fixSolve(); calc(); });
ctl.type = seg('type', calc);
ctl.solve = seg('solve', calc);
function fixSolve() { if (!VALID[ctl.tab.get()].includes(ctl.solve.get())) ctl.solve.set('f'); }
const p = restoreHash(F);
for (const k of ['tab', 'type', 'solve']) if (p.get(k)) ctl[k].set(p.get(k));
fixSolve();
F.forEach(id => $('#' + id).addEventListener('input', calc));
$('#es').addEventListener('change', calc);
$('#ph').addEventListener('change', calc);
calc();
