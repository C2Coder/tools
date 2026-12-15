// IPC-2221: I = k * dT^0.44 * A^0.725 (A in mil^2). width = A / thickness.
const F = ['cur', 'wid', 'dt', 'amb', 'len', 'um'];
const MIL = 25.4e-6; // m
const ctl = {};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function calc() {
  const mode = ctl.mode.get(), cu = ctl.cu.get(), ext = ctl.ly.get() === 'ext';
  $('#l_cur').hidden = mode !== 'iw';
  $('#l_wid').hidden = mode !== 'wi';
  $('#l_um').hidden = cu !== 'custom';
  const k = ext ? 0.048 : 0.024;
  const dt = readNum($('#dt'), { min: 0.1 });
  const amb = readNum($('#amb'), { min: -100, max: 300 });
  const len = readNum($('#len'), { min: 0, allowEmpty: true });
  const um = cu === 'custom' ? readNum($('#um'), { min: 1, max: 1000 }) : (+cu) * 35;
  const inp = mode === 'iw' ? readNum($('#cur'), { min: 1e-6 }) : readNum($('#wid'), { min: 1e-4 });
  const err = $('#err'), warn = $('#warn');
  const out = { r_main: '–', r_sub: '', r_hint: '', o_area: '–', o_thk: '–', o_temp: '–', o_r: '–', o_v: '–', o_p: '–' };
  err.hidden = true; warn.hidden = true;
  let geo = null;

  if ([dt, amb, um, inp].some(isNaN) || isNaN(len) && $('#len').value.trim()) {
    err.textContent = t('js.invalid'); err.hidden = false;
  } else {
    const thk = cu === 'custom' ? um / 25.4 : (+cu) * 1.378; // mil
    let I, wmil;
    if (mode === 'iw') {
      I = inp;
      const A = (I / (k * dt ** 0.44)) ** (1 / 0.725);
      wmil = A / thk;
    } else {
      wmil = inp / 0.0254;
      I = k * dt ** 0.44 * (wmil * thk) ** 0.725;
    }
    const A = wmil * thk, wmm = wmil * 0.0254;
    if (mode === 'iw') {
      out.r_main = fmt(wmm, 3) + ' mm';
      out.r_sub = fmt(wmil, 3) + ' mil';
      out.r_hint = t('js.min_width') + ' - ' + t('js.w_i', { i: fmt(I), dt: fmt(dt) });
    } else {
      out.r_main = fmt(I, 3) + ' A';
      out.r_sub = '';
      out.r_hint = t('js.max_current') + ' - ' + t('js.w_w', { w: fmt(wmm), dt: fmt(dt) });
    }
    out.o_area = fmt(A, 3) + ' mil² / ' + fmt(A * 6.4516e-4, 3) + ' mm²';
    out.o_thk = fmt(thk * 25.4, 3) + ' µm / ' + fmt(thk, 3) + ' mil';
    out.o_temp = fmt(amb + dt) + ' °C';
    const L = isNaN(len) ? 0 : len;
    if (L > 0) {
      const rho = 1.72e-8 * (1 + 0.00393 * (amb + dt - 20));
      const R = rho * (L / 1000) / (A * MIL * MIL);
      out.o_r = formatSI(R, 'Ω');
      out.o_v = formatSI(I * R, 'V');
      out.o_p = formatSI(I * I * R, 'W');
    }
    const w = [];
    if (I > 35) w.push(t('js.warn_i'));
    if (wmil > 400) w.push(t('js.warn_w'));
    if (dt < 10 || dt > 100) w.push(t('js.warn_dt'));
    if (w.length) { warn.textContent = w.join(' '); warn.hidden = false; }
    geo = { wmil, wmm, thk, ext };
  }
  for (const [k2, v] of Object.entries(out)) $('#' + k2).textContent = v;
  draw(geo);
  saveHash(F, { mode, cu, ly: ctl.ly.get() });
}

// Cross-section: copper on FR4 (external) or between two FR4 layers (internal).
function draw(g) {
  const svg = $('#diag');
  if (!g) { svg.innerHTML = ''; return; }
  const cx = 170, ink = 'var(--ink)', mute = 'var(--mute)';
  const wpx = clamp(50 + 40 * Math.log10(Math.max(g.wmil, 1)), 50, 200);
  const th = Math.min(clamp(wpx * g.thk / g.wmil, 8, 36), wpx * 0.6);
  const top = g.ext ? 70 : 62;
  const x1 = cx - wpx / 2, x2 = cx + wpx / 2;
  let s = '';
  if (g.ext) {
    s += `<rect x="10" y="${top + th}" width="320" height="${150 - top - th}" fill="${mute}" opacity=".22"/>`;
    s += `<text x="20" y="144" font-family="var(--mono)" font-size="11" fill="${mute}">${t('js.fr4')}</text>`;
  } else {
    s += `<rect x="10" y="20" width="320" height="130" fill="${mute}" opacity=".22"/>`;
    s += `<path d="M10 20h320M10 150h320" stroke="${mute}" stroke-width="1.2" opacity=".6"/>`;
    s += `<text x="20" y="40" font-family="var(--mono)" font-size="11" fill="${mute}">${t('js.fr4')}</text>`;
  }
  s += `<rect x="${x1}" y="${top}" width="${wpx}" height="${th}" fill="var(--accent)"/>`;
  s += `<g fill="none" stroke="${ink}" stroke-width="1.2">`;
  const dy = top - 16;
  s += `<path d="M${x1} ${dy}H${x2}M${x1} ${dy - 5}v10M${x2} ${dy - 5}v10"/>`;
  const dx = x2 + 14;
  s += `<path d="M${dx} ${top}v${th}M${dx - 5} ${top}h10M${dx - 5} ${top + th}h10"/></g>`;
  const um = g.thk * 25.4;
  s += `<text x="${cx}" y="${dy - 8}" text-anchor="middle" font-family="var(--mono)" font-size="12" fill="${ink}">${fmt(g.wmm, 3)} mm</text>`;
  s += `<text x="${dx + 8}" y="${top + th / 2 + 4}" font-family="var(--mono)" font-size="12" fill="${ink}">${fmt(um, 3)} µm</text>`;
  svg.innerHTML = s;
}

ctl.mode = seg('mode', calc);
ctl.cu = seg('cu', calc);
ctl.ly = seg('ly', calc);
const p = restoreHash(F);
if (p.get('mode')) ctl.mode.set(p.get('mode'));
if (p.get('cu')) ctl.cu.set(p.get('cu'));
if (p.get('ly')) ctl.ly.set(p.get('ly'));
F.forEach(id => $('#' + id).addEventListener('input', calc));
calc();
