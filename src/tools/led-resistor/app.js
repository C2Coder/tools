// LED series resistor: R = (Vs - n*Vf) / I, rounded up to the next standard value.
const F = ['vs', 'vf', 'if', 'n', 'es', 'preset'];
const RATINGS = [0.0625, 0.1, 0.125, 0.25, 0.5, 1, 2, 3, 5, 10];

function calc() {
  const vs = readNum($('#vs'), { min: 0 });
  const vf = readNum($('#vf'), { min: 0 });
  const i = readNum($('#if'), { min: 1e-9 });
  const n = readNum($('#n'), { min: 1, max: 1000 });
  const err = $('#err');
  const out = { r_std: '–', r_exact: '', o_i: '–', o_pr: '–', o_rating: '–', o_pled: '–', o_eff: '–' };
  err.hidden = true;

  if ([vs, vf, i, n].some(isNaN)) {
    err.textContent = t('js.invalid'); err.hidden = false;
  } else {
    const vr = vs - Math.round(n) * vf;
    if (vr <= 0) {
      err.textContent = t('js.too_low', { vs: fmt(vs), n: Math.round(n), vf: fmt(vf) }); err.hidden = false;
    } else {
      const r = vr / i;
      const rs = nearestE(r, $('#es').value, 'up');
      const ireal = vr / rs;
      const pr = vr * ireal;
      const rating = RATINGS.find(p => p >= pr * 2) || RATINGS.at(-1);
      out.r_std = formatSI(rs, 'Ω');
      out.r_exact = t('js.exact', { v: formatSI(r, 'Ω', 4) });
      out.o_i = formatSI(ireal, 'A');
      out.o_pr = formatSI(pr, 'W');
      out.o_rating = t('js.rating', { p: fmt(rating) });
      out.o_pled = formatSI(Math.round(n) * vf * ireal, 'W');
      out.o_eff = fixed(100 * Math.round(n) * vf / vs, 0) + ' %';
      if (vr < 0.5) { err.className = 'warn'; err.textContent = t('js.close', { vr: fmt(vr, 2) }); err.hidden = false; }
      else err.className = 'err';
    }
  }
  for (const [k, v] of Object.entries(out)) $('#' + k).textContent = v;
  draw(Math.round(n) || 1);
  saveHash(F);
}

// Small schematic: supply -> resistor -> n LEDs -> GND
function draw(n) {
  const shown = Math.min(n, 4);
  const ink = 'currentColor';
  let s = `<g fill="none" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round" style="color:var(--ink)">`;
  s += `<path d="M10 45h20"/><rect x="30" y="38" width="40" height="14" rx="1"/><path d="M70 45h20"/>`;
  let x = 90;
  for (let k = 0; k < shown; k++) {
    if (k === 3 && n > 4) { s += `<path d="M${x} 45h10"/><path d="M${x + 12} 45h4M${x + 20} 45h4M${x + 28} 45h4" /><path d="M${x + 34} 45h10"/>`; x += 44; continue; }
    s += `<path d="M${x} 45h8"/><path d="M${x + 8} 35v20l18-10z" fill="var(--accent)" stroke="var(--accent)"/><path d="M${x + 26} 35v20"/><path d="M${x + 26} 45h10"/>`;
    s += `<path d="M${x + 14} 30l4-6M${x + 20} 31l4-6" stroke="var(--accent)"/>`;
    x += 36;
  }
  s += `<path d="M${x} 45h10v20M${x + 2} 65h16M${x + 5} 69h10M${x + 8} 73h4"/></g>`;
  s += `<text x="10" y="35" font-family="var(--mono)" font-size="11" fill="var(--mute)">+V</text>`;
  s += `<text x="50" y="70" text-anchor="middle" font-family="var(--mono)" font-size="11" fill="var(--mute)">R</text>`;
  if (n > 4) s += `<text x="${x - 30}" y="80" text-anchor="middle" font-family="var(--mono)" font-size="11" fill="var(--mute)">× ${n}</text>`;
  $('#diag').setAttribute('viewBox', `0 0 ${Math.max(320, x + 30)} 90`);
  $('#diag').innerHTML = s;
}

restoreHash(F);
$('#preset').addEventListener('change', () => { if ($('#preset').value) $('#vf').value = LANG === 'cs' ? $('#preset').value.replace('.', ',') : $('#preset').value; calc(); });
$('#vf').addEventListener('input', () => { $('#preset').value = ''; });
F.forEach(id => $('#' + id).addEventListener('input', calc));
calc();
