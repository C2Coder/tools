// Everything goes through bytes: input format -> bytes -> all output formats at once.
const SHOWN = 65536; // bytes shown per output, a larger file only previews
const enc = new TextEncoder();
let data = new Uint8Array(), fromFile = false;

const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const toB64 = b => btoa(chunks(b, 8192).map(c => String.fromCharCode(...c)).join(''));
const numList = (s, base, re) => {
  const parts = s.split(/[\s,;{}\[\]]+/).filter(Boolean).map(p => p.replace(/^0b/i, ''));
  return parts.every(p => re.test(p) && parseInt(p, base) < 256) ? Uint8Array.from(parts, p => parseInt(p, base)) : null;
};

const IN = {
  text: s => enc.encode(s),
  hex: s => parseHex(s.replace(/\\x/g, ' ')),
  b64: s => {
    s = s.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    try { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); } catch { return null; }
  },
  url: s => {
    if (/%(?![0-9a-f]{2})/i.test(s)) return null;
    return Uint8Array.from(s.replace(/\+/g, ' ').split(/(%[0-9a-f]{2})/i).flatMap(p => (/^%/.test(p) ? [parseInt(p.slice(1), 16)] : [...enc.encode(p)])));
  },
  dec: s => numList(s, 10, /^\d{1,3}$/),
  bin: s => numList(s, 2, /^[01]{1,8}$/),
  html: s => enc.encode(new DOMParser().parseFromString(s.replace(/</g, '&lt;'), 'text/html').documentElement.textContent),
};

const cString = b => '"' + Array.from(b, c => ({ 34: '\\"', 92: '\\\\', 10: '\\n', 13: '\\r', 9: '\\t' }[c] || (c > 31 && c < 127 ? String.fromCharCode(c) : '\\' + c.toString(8).padStart(3, '0')))).join('') + '"';
const OUT = {
  text: b => new TextDecoder().decode(b),
  hex: b => hexBytes(b, ' ').toUpperCase(),
  b64: toB64,
  b64url: b => toB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  url: b => Array.from(b, c => (/[A-Za-z0-9\-_.~]/.test(String.fromCharCode(c)) ? String.fromCharCode(c) : '%' + c.toString(16).toUpperCase().padStart(2, '0'))).join(''),
  carr: b => `const uint8_t data[${b.length}] = {\n${chunks(Array.from(b, c => '0x' + c.toString(16).toUpperCase().padStart(2, '0')), 12).map(r => '    ' + r.join(', ')).join(',\n')}\n};`,
  cstr: cString,
  html: b => escHtml(new TextDecoder().decode(b)),
  dec: b => b.join(' '),
  bin: b => Array.from(b, c => c.toString(2).padStart(8, '0')).join(' '),
};

$('#outs').innerHTML = Object.keys(OUT).map(k => `<div class="out"><div class="head"><h2>${t('js.o.' + k)}</h2><button type="button" class="btn sm" data-copy="o_${k}">${t('js.copy')}</button></div><pre class="code" id="o_${k}"></pre></div>`).join('');

function run() {
  if (!fromFile) {
    const d = IN[$('#fmt').value]($('#in').value);
    $('#err').hidden = !!d;
    $('#err').textContent = t('js.bad');
    if (!d) return;
    data = d;
  }
  const cut = data.length > SHOWN, b = cut ? data.slice(0, SHOWN) : data;
  for (const k in OUT) $('#o_' + k).textContent = b.length ? OUT[k](b) : '';
  $('#info').textContent = t('js.size', { n: data.length.toLocaleString(LANG) }) + (cut ? ' ' + t('js.cut', { n: SHOWN.toLocaleString(LANG) }) : '');
}

$('#in').addEventListener('input', () => { fromFile = false; run(); });
$('#fmt').addEventListener('change', () => { if (!fromFile) run(); });
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  data = new Uint8Array(await f.arrayBuffer());
  fromFile = true;
  $('#in').value = '';
  $('#err').hidden = true;
  e.target.value = '';
  run();
});
$('#save').addEventListener('click', () => download('data.bin', data, 'application/octet-stream'));
$('#in').value = LANG === 'cs' ? 'Příliš žluťoučký kůň' : 'Hello, wörld!';
run();
