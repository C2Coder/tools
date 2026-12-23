// Number bases: one BigInt value, always stored as unsigned within the chosen width.
const RADIX = { dec: 10, hex: 16, bin: 2, oct: 8 };
const PREFIX = { dec: '', hex: '0x', bin: '0b', oct: '0o' };
let val = 0n, bitCount = 32;

const wrapBits = v => BigInt.asUintN(bitCount, v);
const isSigned = () => signSeg.get() === 's';
const group = (s, n) => s.replace(new RegExp(`\\B(?=(.{${n}})+$)`, 'g'), ' ');

// Text -> BigInt in the given base, null if invalid. Accepts prefixes, spaces and underscores.
function parseInBase(text, base) {
  let s = text.trim().toLowerCase().replace(/[\s_']/g, ''), neg = false;
  if (s[0] === '-') { neg = true; s = s.slice(1); }
  if (PREFIX[base] && s.startsWith(PREFIX[base])) s = s.slice(2);
  const digits = { dec: /^\d+$/, hex: /^[\da-f]+$/, bin: /^[01]+$/, oct: /^[0-7]+$/ }[base];
  if (!digits.test(s)) return null;
  const v = BigInt(PREFIX[base] + s);
  return neg ? -v : v;
}
const parseAny = s => parseInBase(s, /^\s*-?0x/i.test(s) ? 'hex' : /^\s*-?0b/i.test(s) ? 'bin' : /^\s*-?0o/i.test(s) ? 'oct' : 'dec');

function setWidth(n) { bitCount = n; widthSeg.set(String(n)); }

function render(skip) {
  const u = val, s = BigInt.asIntN(bitCount, val), hex = u.toString(16).toUpperCase().padStart(bitCount / 4, '0');
  const text = { dec: String(isSigned() ? s : u), hex, bin: group(u.toString(2).padStart(bitCount, '0'), 4), oct: u.toString(8) };
  for (const k in text) if (k !== skip) { $('#' + k).value = text[k]; $('#' + k).classList.remove('bad'); }
  const bytes = hex.match(/../g);
  $('#r_hex').textContent = '0x' + hex;
  $('#r_dec').textContent = text.dec;
  $('#o_u').textContent = group(String(u), 3);
  $('#o_s').textContent = (s < 0n ? '-' : '') + group(String(s < 0n ? -s : s), 3);
  $('#o_be').textContent = bytes.join(' ');
  $('#o_le').textContent = [...bytes].reverse().join(' ');
  $('#o_a').textContent = bytes.map(b => { const c = parseInt(b, 16); return c > 31 && c < 127 ? String.fromCharCode(c) : '.'; }).join('');
  $('#o_ones').textContent = u.toString(2).replace(/0/g, '').length;
  $('#o_msb').textContent = u ? u.toString(2).length - 1 : '–';
  let h = '';
  for (let i = bitCount - 1; i >= 0; i--) {
    if (i % 8 === 7) h += '<div class="byte">';
    const on = u >> BigInt(i) & 1n;
    h += `<button type="button" data-i="${i}" class="${on ? 'on' : ''}" aria-pressed="${!!on}" aria-label="bit ${i}"><b>${on}</b><small>${i}</small></button>`;
    if (i % 8 === 0) h += '</div>';
  }
  $('#bits').innerHTML = h;
  saveHash([], { v: '0x' + u.toString(16), w: bitCount, s: isSigned() ? '1' : '' });
}

const widthSeg = seg('w', w => { bitCount = +w; val = wrapBits(val); $('#err').hidden = true; render(); });
const signSeg = seg('sg', () => render());

for (const k in RADIX) $('#' + k).addEventListener('input', e => {
  const el = e.target, v = parseInBase(el.value, k);
  const fits = v !== null && v < 1n << 64n && v >= -(1n << 63n);
  el.classList.toggle('bad', !fits && el.value.trim() !== '');
  $('#err').hidden = v === null || fits;
  $('#err').textContent = t('js.big');
  if (!fits) return;
  // a longer number widens the type
  const need = [8, 16, 32, 64].find(n => v < 1n << BigInt(n) && v >= -(1n << BigInt(n - 1)));
  if (need > bitCount) setWidth(need);
  if (v < 0n) signSeg.set('s');
  val = wrapBits(v);
  render(k);
});

$('#bits').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  val ^= 1n << BigInt(b.dataset.i);
  render();
  $(`#bits [data-i="${b.dataset.i}"]`).focus();
});

$('#ops').addEventListener('click', e => {
  const op = e.target.dataset.op;
  if (!op) return;
  const needsB = ['and', 'or', 'xor', 'clr', 'add', 'sub'].includes(op), b = parseAny($('#b').value);
  $('#b').classList.toggle('bad', b === null);
  if (needsB && b === null) return;
  const hex = val.toString(16).padStart(bitCount / 4, '0'), bin = val.toString(2).padStart(bitCount, '0');
  val = wrapBits({
    and: () => val & b, or: () => val | b, xor: () => val ^ b, clr: () => val & ~b, add: () => val + b, sub: () => val - b,
    not: () => ~val, shl: () => val << 1n, shr: () => (isSigned() ? BigInt.asIntN(bitCount, val) : val) >> 1n,
    swap: () => BigInt('0x' + hex.match(/../g).reverse().join('')), rev: () => BigInt('0b' + [...bin].reverse().join('')),
  }[op]());
  render();
});

const saved = restoreHash([]);
if (['8', '16', '32', '64'].includes(saved.get('w'))) setWidth(+saved.get('w'));
if (saved.get('s')) signSeg.set('s');
val = wrapBits(parseAny(saved.get('v') || '0xCAFE') ?? 0n);
render();
