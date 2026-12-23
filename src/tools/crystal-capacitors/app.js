// Crystal load capacitors: CL = C1*C2/(C1+C2) + Cstray. All values in pF.
const F = ['cl', 'cst', 'es', 'c1', 'c2'];
let mode = 'eq';
const pf = v => fmt(v, 3) + ' pF';
const signed = (v, d) => (v > 0.0005 ? '+' : v < -0.0005 ? '-' : '') + fixed(Math.abs(v), d);
const show = (k, on) => { $('#dt_' + k).hidden = $('#o_' + k).hidden = !on; };

function calc() {
  const eq = mode === 'eq';
  $('#f_c1').hidden = $('#f_c2').hidden = eq;
  // inputs are in pF; "12p" style input (already farads) is converted back
  const toPf = v => (v > 0 && v < 1e-6 ? v * 1e12 : v);
  const cl = toPf(readNum($('#cl'), { min: 0 }));
  const cst = toPf(readNum($('#cst'), { min: 0 }));
  const c1 = eq ? NaN : toPf(readNum($('#c1'), { min: 0 }));
  const c2 = eq ? NaN : toPf(readNum($('#c2'), { min: 0 }));
  const err = $('#err');
  const out = { r_main: '–', r_sub: '', o_exact: '–', o_ser: '–', o_cl: '–', o_dev: '–' };
  err.hidden = true;
  show('exact', eq); show('cl', eq);
  let la = 'C1', lb = 'C2';

  if ([cl, cst].some(isNaN) || (!eq && [c1, c2].some(isNaN))) {
    err.className = 'err'; err.textContent = t('js.invalid'); err.hidden = false;
  } else if (eq && cl <= cst) {
    err.className = 'warn'; err.textContent = t('js.low', { cl: fmt(cl), cs: fmt(cst) }); err.hidden = false;
  } else {
    let real, ser, a, b;
    if (eq) {
      const exact = 2 * (cl - cst);
      a = b = nearestE(exact, $('#es').value);
      ser = a / 2;
      real = ser + cst;
      out.r_main = pf(a);
      out.r_sub = t('js.each') + ', ' + t('js.exact_sub', { v: pf(exact) });
      out.o_exact = pf(exact);
      out.o_cl = pf(real);
    } else {
      a = c1; b = c2;
      ser = c1 * c2 / (c1 + c2);
      real = ser + cst;
      out.r_main = pf(real);
      out.r_sub = t('js.target', { v: pf(cl) });
      if (cl <= cst) { err.className = 'warn'; err.textContent = t('js.low', { cl: fmt(cl), cs: fmt(cst) }); err.hidden = false; }
    }
    out.o_ser = pf(ser);
    out.o_dev = signed(real - cl, 2) + ' pF (' + signed((real - cl) / cl * 100, 1) + ' %)';
    la = fmt(a); lb = fmt(b);
  }
  for (const [k, v] of Object.entries(out)) $('#' + k).textContent = v;
  draw(la, lb);
  saveHash(F, { m: mode });
}

// Schematic: MCU pins OSC_IN / OSC_OUT, crystal between, C1 and C2 to GND.
function draw(la, lb) {
  const lab = (x, y, txt, anchor) => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="var(--mono)" font-size="11" fill="var(--mute)">${txt}</text>`;
  const unit = v => v + (/^\d/.test(v) ? ' pF' : '');
  const wire = x => `<path d="M${x} 70V98M${x - 10} 98h20M${x - 10} 105h20M${x} 105V128"/>`;
  let s = `<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" style="color:var(--ink)">`;
  s += `<rect x="60" y="8" width="200" height="34" rx="2"/>`;
  s += `<path d="M90 42V70M230 42V70M90 70H146M174 70H230"/>`;
  s += `<path d="M146 62v16M174 62v16"/><rect x="153" y="64" width="14" height="12"/>`;
  s += wire(90) + wire(230);
  s += `<path d="M70 128H250M140 134H180M150 139H170"/></g>`;
  s += lab(160, 29, 'MCU', 'middle');
  s += lab(86, 56, 'OSC_IN', 'end') + lab(234, 56, 'OSC_OUT', 'start');
  s += lab(160, 93, 'X', 'middle');
  s += lab(78, 99, 'C1', 'end') + lab(78, 113, unit(la), 'end');
  s += lab(242, 99, 'C2', 'start') + lab(242, 113, unit(lb), 'start');
  s += lab(160, 156, 'GND', 'middle');
  $('#diag').innerHTML = s;
}

restoreHash(F);
const modeSeg = seg('mode', m => { mode = m; calc(); });
const hp = new URLSearchParams(location.hash.slice(1));
if (hp.get('m') === 'chk') { mode = 'chk'; modeSeg.set('chk'); }
F.forEach(id => $('#' + id).addEventListener('input', calc));
calc();
