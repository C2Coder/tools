// CRC of hex or text with preset or custom parameters. The list shows every preset for the same data,
// which finds out what CRC some device uses.
const PF = ['width', 'poly', 'init', 'xorout', 'refin', 'refout'];
$('#preset').innerHTML = CRCS.map((p, i) => `<option value="${i}">${p.name}</option>`).join('') + `<option value="">${t('js.custom')}</option>`;

function setParams(p) {
  $('#width').value = p.width;
  for (const k of ['poly', 'init', 'xorout']) $('#' + k).value = crcHex(p[k], p.width);
  $('#refin').checked = p.refin;
  $('#refout').checked = p.refout;
}

function readParams() {
  const width = readNum($('#width'), { min: 1, max: 32 });
  const p = { width, refin: $('#refin').checked, refout: $('#refout').checked };
  let ok = Number.isInteger(width);
  $('#width').classList.toggle('bad', !ok);
  for (const k of ['poly', 'init', 'xorout']) {
    const s = $('#' + k).value.trim().replace(/^0x/i, '');
    p[k] = /^[0-9a-f]{1,8}$/i.test(s) ? parseInt(s, 16) : NaN;
    const good = p[k] <= crcMask(width);
    $('#' + k).classList.toggle('bad', !good);
    ok = ok && good;
  }
  const preset = CRCS.findIndex(c => PF.every(k => c[k] === p[k]));
  $('#preset').value = preset < 0 ? '' : preset;
  p.name = preset < 0 ? t('js.custom') : CRCS[preset].name;
  return ok ? p : null;
}

function calc() {
  const p = readParams(), data = modeSeg.get() === 'hex' ? parseHex($('#in').value) : new TextEncoder().encode($('#in').value);
  const err = $('#err');
  err.hidden = !!(p && data);
  err.textContent = data ? t('js.params') : t('js.hex');
  $('#o_name').textContent = p ? p.name : 'CRC';
  if (p && data) {
    const v = crc(data, p), h = crcHex(v, p.width), bytes = h.padStart(Math.ceil(p.width / 8) * 2, '0').match(/../g);
    $('#o_crc').textContent = '0x' + h;
    $('#o_hint').textContent = t('js.bytes', { n: data.length, v });
    $('#o_be').textContent = bytes.join(' ');
    $('#o_le').textContent = [...bytes].reverse().join(' ');
    $('#o_bin').textContent = v.toString(2).padStart(p.width, '0').replace(/\B(?=(.{4})+$)/g, ' ');
  } else for (const k of ['crc', 'be', 'le', 'bin', 'hint']) $('#o_' + k).textContent = k === 'hint' ? '' : '–';
  $('#code').textContent = !p ? '' : p.refin === p.refout ? crcC(p, kindSeg.get() === '1') : t('js.nocode');

  const want = $('#find').value.replace(/0x|[\s,:]/gi, '').toUpperCase();
  const swapped = (want.match(/../g) || []).reverse().join('');
  let hits = 0;
  $('#all').innerHTML = !data ? '' : CRCS.map((c, i) => {
    const h = crcHex(crc(data, c), c.width), hit = want && (h === want.padStart(h.length, '0') || (want.length === h.length && h === swapped));
    hits += hit ? 1 : 0;
    return want && !hit ? '' : `<tr class="pick" data-i="${i}" tabindex="0"><td>${c.name}</td><td style="text-align:right">${h}</td></tr>`;
  }).join('');
  $('#none').hidden = !want || hits > 0;
  saveHash(['in', ...PF], { m: modeSeg.get() });
}

const modeSeg = seg('mode', calc), kindSeg = seg('kind', calc);
setParams(CRCS.find(c => c.name === 'CRC-16/MODBUS'));
const saved = restoreHash(['in', ...PF]);
if (saved.has('width')) for (const k of ['refin', 'refout']) $('#' + k).checked = saved.get(k) === '1';
if (saved.get('m')) modeSeg.set(saved.get('m'));
$('#preset').addEventListener('change', e => { if (e.target.value) setParams(CRCS[e.target.value]); calc(); });
['in', 'find', ...PF].forEach(k => $('#' + k).addEventListener('input', calc));
const pick = e => { const r = e.target.closest('tr'); if (r) { setParams(CRCS[r.dataset.i]); calc(); } };
$('#all').addEventListener('click', pick);
$('#all').addEventListener('keydown', e => { if (e.key === 'Enter') pick(e); });
calc();
