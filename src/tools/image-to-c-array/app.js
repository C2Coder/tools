// Image -> canvas in the display size -> quantized preview -> array source code.
const cv = $('#cv'), ctx = cv.getContext('2d', { willReadFrequently: true });
let img = null;

function pixels(w, h) {
  cv.width = w; cv.height = h;
  const r = +rotSeg.get(), side = r % 2;
  ctx.fillStyle = $('#bg').checked ? '#000' : '#fff';
  ctx.fillRect(0, 0, w, h);
  if (img) {
    const [bw, bh] = side ? [h, w] : [w, h], sx = bw / img.width, sy = bh / img.height, fit = $('#fit').value;
    const k = fit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy), [dw, dh] = fit === 'fill' ? [bw, bh] : [img.width * k, img.height * k];
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(w / 2, h / 2);
    ctx.rotate(r * Math.PI / 2);
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }
  const d = ctx.getImageData(0, 0, w, h), c = +$('#con').value * 2.55, k = 259 * (c + 255) / (255 * (259 - c)), inv = $('#inv').checked;
  for (let i = 0; i < d.data.length; i += 4) for (let j = i; j < i + 3; j++) { const v = k * (d.data[j] - 128) + 128; d.data[j] = inv ? 255 - v : v; }
  return d;
}

function source(arrays, w, h, note) {
  const lang = lngSeg.get(), name = $('#name').value.replace(/\W/g, '_').replace(/^(?=\d)/, '_') || 'image', wide = $('#pal').value === '565' && $('#end').value === 'l' && lang !== 'py';
  const out = [];
  if (lang === 'py') {
    out.push(`# ${w}x${h}, ${note}`);
    for (const [suf, b] of arrays) {
      out.push(`${name}${suf} = bytearray(`);
      for (let i = 0; i < b.length; i += 16) out.push(`    b'${Array.from(b.slice(i, i + 16), x => '\\x' + x.toString(16).padStart(2, '0')).join('')}'`);
      out.push(')');
    }
    return out.join('\n') + '\n';
  }
  out.push(`// ${w}x${h}, ${note}`, lang === 'ino' ? '#include <Arduino.h>' : '#include <stdint.h>', '', `#define ${name.toUpperCase()}_W ${w}`, `#define ${name.toUpperCase()}_H ${h}`);
  for (const [suf, b] of arrays) {
    const n = wide ? b.length / 2 : b.length, per = wide ? 12 : 16;
    const val = i => '0x' + (wide ? b[i * 2] | b[i * 2 + 1] << 8 : b[i]).toString(16).toUpperCase().padStart(wide ? 4 : 2, '0');
    out.push('', `const uint${wide ? 16 : 8}_t ${name}${suf}[${n}]${lang === 'ino' ? ' PROGMEM' : ''} = {`);
    for (let i = 0; i < n; i += per) out.push('    ' + Array.from({ length: Math.min(per, n - i) }, (_, k) => val(i + k)).join(', ') + ',');
    out.push('};');
  }
  return out.join('\n') + '\n';
}

function run() {
  const pal = $('#pal').value, tft = pal === '565', dit = $('#dit').value;
  $('#l_ord').hidden = !pal.startsWith('bw');
  $('#l_end').hidden = !tft;
  $('#l_dit').hidden = tft;
  $('#l_th').hidden = pal !== 'bw';
  $('#v_th').textContent = $('#th').value;
  $('#v_con').textContent = $('#con').value;
  const w = readNum($('#w'), { min: 1, max: 1024 }), h = readNum($('#h'), { min: 1, max: 1024 });
  if (!Number.isInteger(w) || !Number.isInteger(h)) return;
  const d = pixels(w, h), ord = $('#ord').value;
  let arrays, note;
  if (tft) {
    const b = pack565(d.data, w, h, $('#end').value === 'l');
    arrays = [['', b]];
    note = 'RGB565, ' + ($('#end').value === 'l' ? 'little endian' : 'big endian');
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] &= 0xf8; d.data[i + 1] &= 0xfc; d.data[i + 2] &= 0xf8; }
  } else {
    const px = quantize(d.data, w, h, pal, dit, +$('#th').value);
    if (pal === 'gray4' || pal === 'gray16') {
      const bpp = pal === 'gray4' ? 2 : 4;
      arrays = [['', packN(px, w, h, bpp)]];
      note = `${bpp} bpp, 0 = black`;
    } else {
      const how = { h: 'rows, MSB first', l: 'rows, LSB first', v: 'pages of 8 rows, LSB on top' }[ord];
      arrays = pal === 'bw' ? [['', pack1(px, w, h, ord)]] : [['_bw', pack1(px.map(v => +(v !== 0)), w, h, ord)], ['_red', pack1(px.map(v => +(v === 2)), w, h, ord)]];
      note = `1 bpp, ${how}, 1 = white` + (pal === 'bwr' ? ' (bw), 1 = red (red)' : '');
    }
    px.forEach((v, i) => d.data.set(PALETTES[pal][v], i * 4));
  }
  ctx.putImageData(d, 0, 0);
  cv.style.width = w < 200 ? w * Math.max(1, Math.floor(380 / w)) + 'px' : '';
  if (!img) { $('#code').textContent = ''; $('#info').textContent = ''; return; }
  $('#code').textContent = source(arrays, w, h, note);
  $('#info').textContent = arrays.reduce((s, a) => s + a[1].length, 0).toLocaleString(LANG) + ' B';
}

async function load(f) {
  try {
    img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(f); });
    // an SVG without a size has none here either
    if (!img.width) { img.width = 512; img.height = 512; }
    $('#fname').textContent = `${f.name} (${img.width}×${img.height})`;
  } catch { img = null; $('#fname').textContent = t('js.bad'); }
  run();
}

const rotSeg = seg('rot', run), lngSeg = seg('lng', run);
dropZone($('#drop'), load);
$('#disp').addEventListener('input', () => { const v = $('#disp').value.split(','); if (v.length < 4) return; [$('#w').value, $('#h').value, $('#pal').value, $('#ord').value] = v; run(); });
for (const id of ['w', 'h', 'pal', 'ord']) $('#' + id).addEventListener('input', () => { $('#disp').value = ''; });
let frame;
for (const id of ['w', 'h', 'pal', 'ord', 'end', 'fit', 'dit', 'th', 'con', 'inv', 'bg', 'name']) $('#' + id).addEventListener('input', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(run); });
$('#save').addEventListener('click', () => { if (img) download(($('#name').value || 'image') + (lngSeg.get() === 'py' ? '.py' : '.h'), $('#code').textContent); });
run();
