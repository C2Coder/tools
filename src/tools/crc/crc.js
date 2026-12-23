// CRC of any width up to 32 bits, parameters as in the reveng catalogue, and a C code generator.
'use strict';

// name, width, poly, init, reflected in/out, xorout, CRC of "123456789"
const CRCS = [
  ['CRC-5/USB', 5, 0x05, 0x1f, 1, 0x1f, 0x19],
  ['CRC-7/MMC', 7, 0x09, 0, 0, 0, 0x75],
  ['CRC-8/SMBUS', 8, 0x07, 0, 0, 0, 0xf4],
  ['CRC-8/MAXIM (1-Wire)', 8, 0x31, 0, 1, 0, 0xa1],
  ['CRC-8/NRSC-5 (Sensirion)', 8, 0x31, 0xff, 0, 0, 0xf7],
  ['CRC-8/SAE-J1850', 8, 0x1d, 0xff, 0, 0xff, 0x4b],
  ['CRC-8/AUTOSAR', 8, 0x2f, 0xff, 0, 0xff, 0xdf],
  ['CRC-15/CAN', 15, 0x4599, 0, 0, 0, 0x059e],
  ['CRC-16/MODBUS', 16, 0x8005, 0xffff, 1, 0, 0x4b37],
  ['CRC-16/ARC', 16, 0x8005, 0, 1, 0, 0xbb3d],
  ['CRC-16/USB', 16, 0x8005, 0xffff, 1, 0xffff, 0xb4c8],
  ['CRC-16/CCITT-FALSE', 16, 0x1021, 0xffff, 0, 0, 0x29b1],
  ['CRC-16/XMODEM', 16, 0x1021, 0, 0, 0, 0x31c3],
  ['CRC-16/KERMIT', 16, 0x1021, 0, 1, 0, 0x2189],
  ['CRC-16/X-25', 16, 0x1021, 0xffff, 1, 0xffff, 0x906e],
  ['CRC-16/DNP', 16, 0x3d65, 0, 1, 0xffff, 0xea82],
  ['CRC-24/OPENPGP', 24, 0x864cfb, 0xb704ce, 0, 0, 0x21cf02],
  ['CRC-32 (zip, Ethernet)', 32, 0x04c11db7, 0xffffffff, 1, 0xffffffff, 0xcbf43926],
  ['CRC-32/BZIP2', 32, 0x04c11db7, 0xffffffff, 0, 0xffffffff, 0xfc891918],
  ['CRC-32/MPEG-2 (STM32)', 32, 0x04c11db7, 0xffffffff, 0, 0, 0x0376e6e7],
  ['CRC-32C (iSCSI)', 32, 0x1edc6f41, 0xffffffff, 1, 0xffffffff, 0xe3069283],
].map(([name, width, poly, init, ref, xorout, check]) => ({ name, width, poly, init, refin: !!ref, refout: !!ref, xorout, check }));

const crcMask = w => 2 ** w - 1;
const reflect = (v, w) => { let r = 0; for (let i = 0; i < w; i++) r = r * 2 + (v >>> i & 1); return r; };
const crcHex = (v, w) => v.toString(16).toUpperCase().padStart(Math.ceil(w / 4), '0');

function crc(bytes, { width, poly, init, refin, refout, xorout }) {
  const mask = crcMask(width) | 0;
  let r = init | 0;
  for (const b of bytes) {
    for (let i = 0; i < 8; i++) {
      const bit = (refin ? b >> i : b >> 7 - i) & 1;
      const msb = r >>> width - 1 & 1;
      r = r << 1 & mask;
      if (msb ^ bit) r ^= poly;
    }
  }
  if (refout) r = reflect(r, width) | 0;
  return ((r ^ xorout) & mask) >>> 0;
}

// C function, bit by bit or with a 256-entry table. Needs refin == refout.
// Not reflected: the register is kept aligned to the top of its type, so widths like 7 or 15 work too.
function crcC(p, table) {
  const T = p.width <= 8 ? 8 : p.width <= 16 ? 16 : 32, type = `uint${T}_t`;
  const ref = p.refin, sh = ref ? 0 : T - p.width;
  const lit = v => '0x' + (v >>> 0).toString(16).toUpperCase().padStart(T / 4, '0') + (T === 32 ? 'u' : '');
  const poly = ref ? reflect(p.poly, p.width) : p.poly * 2 ** sh;
  const init = ref ? reflect(p.init, p.width) : p.init * 2 ** sh;
  const top = lit(2 ** (T - 1));
  const fin = (sh ? `(crc >> ${sh})` : 'crc') + (p.xorout ? ` ^ ${lit(p.xorout)}` : '');
  const open = `${type} crc(const uint8_t *data, size_t len)\n{\n    ${type} crc = ${lit(init)};\n    while (len--) {\n`;
  const close = `    }\n    return ${fin};\n}\n`;
  const inc = `#include <stddef.h>\n#include <stdint.h>\n\n// ${p.name}\n`;
  if (!table) {
    const load = ref || T === 8 ? 'crc ^= *data++;' : `crc ^= (${type})*data++ << ${T - 8};`;
    const step = ref ? `crc = crc & 1 ? (crc >> 1) ^ ${lit(poly)} : crc >> 1;` : `crc = crc & ${top} ? (crc << 1) ^ ${lit(poly)} : crc << 1;`;
    return inc + open + `        ${load}\n        for (int i = 0; i < 8; i++)\n            ${step}\n` + close;
  }
  const rows = [], per = T === 32 ? 6 : T === 16 ? 8 : 12, m = crcMask(T) | 0;
  const tab = Array.from({ length: 256 }, (_, n) => {
    let r = ref ? n : n << T - 8;
    for (let k = 0; k < 8; k++) r = ref ? (r & 1 ? r >>> 1 ^ poly : r >>> 1) : (r >>> T - 1 & 1 ? r << 1 ^ poly : r << 1) & m;
    return lit(r);
  });
  for (let i = 0; i < 256; i += per) rows.push('    ' + tab.slice(i, i + per).join(', ') + ',');
  const step = T === 8 ? 'crc = table[crc ^ *data++];' : ref ? 'crc = (crc >> 8) ^ table[(crc ^ *data++) & 0xFF];' : `crc = (crc << 8) ^ table[(crc >> ${T - 8}) ^ *data++];`;
  return inc + `static const ${type} table[256] = {\n${rows.join('\n')}\n};\n\n` + open + `        ${step}\n` + close;
}
