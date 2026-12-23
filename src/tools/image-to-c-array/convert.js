// Image pixels -> dithered pixels -> display bytes.
'use strict';

const PALETTES = {
  bw: [[0, 0, 0], [255, 255, 255]],
  bwr: [[0, 0, 0], [255, 255, 255], [220, 30, 20]],
  gray4: [0, 85, 170, 255].map(v => [v, v, v]),
  gray16: Array.from({ length: 16 }, (_, i) => [i * 17, i * 17, i * 17]),
};
const DIFFUSE = { // [dx, dy, weight]
  floyd: [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
  atkinson: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]],
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// rgba: canvas data without transparency. Returns palette indexes, one per pixel.
function quantize(rgba, w, h, palette, dither, threshold) {
  const pal = PALETTES[palette], gray = palette !== 'bwr', px = new Float32Array(w * h * 3), out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    px.set(gray ? [y, y, y] : [r, g, b], i * 3);
  }
  const bias = palette === 'bw' ? 127.5 - threshold : 0, step = 255 / (gray ? pal.length - 1 : 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const add = bias + (dither === 'bayer' ? ((BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5) * step : 0);
      let best = 0, bd = Infinity;
      pal.forEach((c, k) => {
        const d = (px[i * 3] + add - c[0]) ** 2 + (px[i * 3 + 1] + add - c[1]) ** 2 + (px[i * 3 + 2] + add - c[2]) ** 2;
        if (d < bd) { bd = d; best = k; }
      });
      out[i] = best;
      for (const [dx, dy, k] of DIFFUSE[dither] || []) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= w || ny >= h) continue;
        for (let c = 0; c < 3; c++) px[(ny * w + nx) * 3 + c] += (px[i * 3 + c] - pal[best][c]) * k;
      }
    }
  }
  return out;
}

// bits: one 0/1 per pixel. Rows are padded to whole bytes.
function pack1(bits, w, h, order) {
  if (order === 'v') { // SSD1306 pages: a byte is 8 pixels down, LSB on top
    const out = new Uint8Array(w * Math.ceil(h / 8));
    bits.forEach((b, i) => { const x = i % w, y = i / w | 0; if (b) out[(y >> 3) * w + x] |= 1 << (y & 7); });
    return out;
  }
  const stride = Math.ceil(w / 8), out = new Uint8Array(stride * h);
  bits.forEach((b, i) => { const x = i % w, y = i / w | 0; if (b) out[y * stride + (x >> 3)] |= order === 'l' ? 1 << (x & 7) : 0x80 >> (x & 7); });
  return out;
}

// 2 or 4 bits per pixel, first pixel in the high bits
function packN(vals, w, h, bpp) {
  const per = 8 / bpp, stride = Math.ceil(w / per), out = new Uint8Array(stride * h);
  vals.forEach((v, i) => { const x = i % w, y = i / w | 0; out[y * stride + (x / per | 0)] |= v << (per - 1 - x % per) * bpp; });
  return out;
}

function pack565(rgba, w, h, little) {
  const out = new Uint8Array(w * h * 2);
  for (let i = 0; i < w * h; i++) {
    const v = (rgba[i * 4] >> 3) << 11 | (rgba[i * 4 + 1] >> 2) << 5 | rgba[i * 4 + 2] >> 3;
    out[i * 2] = little ? v & 255 : v >> 8;
    out[i * 2 + 1] = little ? v >> 8 : v & 255;
  }
  return out;
}
