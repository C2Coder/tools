// MD5, SHA-1, SHA-2 and CRC-32 with streaming: h = new Hash('sha256'); h.update(bytes); h.digest().
// WebCrypto has no MD5 and cannot hash in chunks, so big files would not fit in memory.
// Used by the page and, for files, inside a worker.
'use strict';

const HASHES = ['crc32', 'md5', 'sha1', 'sha256', 'sha384', 'sha512'];
const BLOCK = { md5: 64, sha1: 64, sha256: 64, sha384: 128, sha512: 128 };

const Hash = (() => {
  // SHA-2 constants: fractional parts of the square and cube roots of primes, computed exactly with BigInt.
  const primes = [];
  for (let n = 2; primes.length < 80; n++) if (primes.every(p => n % p)) primes.push(n);
  const root = (n, k) => { // floor(n^(1/k)) for BigInt
    let lo = 0n, hi = 1n << 80n;
    while (lo < hi) { const m = (lo + hi + 1n) >> 1n; if (m ** k <= n) lo = m; else hi = m - 1n; }
    return lo;
  };
  const frac = (p, k) => BigInt.asUintN(64, root(BigInt(p) << (64n * k), k));
  const split = list => Int32Array.from(list.flatMap(v => [Number(v >> 32n), Number(v & 0xffffffffn)]));
  const K512 = split(primes.map(p => frac(p, 3n)));
  const K256 = K512.filter((_, i) => i % 2 === 0).slice(0, 64);
  const H512 = split(primes.slice(0, 8).map(p => frac(p, 2n)));
  const H384 = split(primes.slice(8, 16).map(p => frac(p, 2n)));
  const H256 = H512.filter((_, i) => i % 2 === 0);

  const KMD5 = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
  const RMD5 = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
  const CRC = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const INIT = { md5: [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476], sha1: [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], sha256: H256, sha384: H384, sha512: H512 };
  const OUT = { md5: 16, sha1: 20, sha256: 32, sha384: 48, sha512: 64 };
  const W = new Int32Array(160);

  function md5(h, d, p) {
    let [a, b, c, e] = h;
    for (let i = 0; i < 16; i++, p += 4) W[i] = d[p] | d[p + 1] << 8 | d[p + 2] << 16 | d[p + 3] << 24;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = b & c | ~b & e; g = i; }
      else if (i < 32) { f = e & b | ~e & c; g = 5 * i + 1 & 15; }
      else if (i < 48) { f = b ^ c ^ e; g = 3 * i + 5 & 15; }
      else { f = c ^ (b | ~e); g = 7 * i & 15; }
      const x = a + f + KMD5[i] + W[g] | 0, r = RMD5[i >> 4][i & 3];
      a = e; e = c; c = b; b = b + (x << r | x >>> 32 - r) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += e;
  }

  function sha1(h, d, p) {
    let [a, b, c, e, f] = h;
    for (let i = 0; i < 80; i++) {
      if (i < 16) { W[i] = d[p] << 24 | d[p + 1] << 16 | d[p + 2] << 8 | d[p + 3]; p += 4; }
      else { const x = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16]; W[i] = x << 1 | x >>> 31; }
      const k = i < 20 ? (b & c | ~b & e) + 0x5a827999 : i < 40 ? (b ^ c ^ e) + 0x6ed9eba1 : i < 60 ? (b & c | b & e | c & e) + 0x8f1bbcdc : (b ^ c ^ e) + 0xca62c1d6;
      const x = (a << 5 | a >>> 27) + f + k + W[i] | 0;
      f = e; e = c; c = b << 30 | b >>> 2; b = a; a = x;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += e; h[4] += f;
  }

  function sha256(h, d, p) {
    let [a, b, c, e, f, g, i, j] = h;
    for (let n = 0; n < 64; n++) {
      if (n < 16) { W[n] = d[p] << 24 | d[p + 1] << 16 | d[p + 2] << 8 | d[p + 3]; p += 4; }
      else {
        const x = W[n - 15], y = W[n - 2];
        W[n] = W[n - 16] + W[n - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10);
      }
      const t1 = j + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + (f & g ^ ~f & i) + K256[n] + W[n] | 0;
      const t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
      j = i; i = g; g = f; f = e + t1 | 0; e = c; c = b; b = a; a = t1 + t2 | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += e; h[4] += f; h[5] += g; h[6] += i; h[7] += j;
  }

  // 64-bit words as hi, lo pairs of int32
  function sha512(h, d, p) {
    for (let i = 0; i < 32; i++, p += 4) W[i] = d[p] << 24 | d[p + 1] << 16 | d[p + 2] << 8 | d[p + 3];
    for (let i = 32; i < 160; i += 2) {
      const xh = W[i - 30], xl = W[i - 29], yh = W[i - 4], yl = W[i - 3];
      const s0h = (xh >>> 1 | xl << 31) ^ (xh >>> 8 | xl << 24) ^ xh >>> 7, s0l = (xl >>> 1 | xh << 31) ^ (xl >>> 8 | xh << 24) ^ (xl >>> 7 | xh << 25);
      const s1h = (yh >>> 19 | yl << 13) ^ (yl >>> 29 | yh << 3) ^ yh >>> 6, s1l = (yl >>> 19 | yh << 13) ^ (yh >>> 29 | yl << 3) ^ (yl >>> 6 | yh << 26);
      const lo = (W[i - 31] >>> 0) + (s0l >>> 0) + (W[i - 13] >>> 0) + (s1l >>> 0);
      W[i + 1] = lo; W[i] = W[i - 32] + s0h + W[i - 14] + s1h + (lo / 4294967296 | 0);
    }
    let [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, hh, hl] = h;
    for (let i = 0; i < 160; i += 2) {
      const S1h = (eh >>> 14 | el << 18) ^ (eh >>> 18 | el << 14) ^ (el >>> 9 | eh << 23), S1l = (el >>> 14 | eh << 18) ^ (el >>> 18 | eh << 14) ^ (eh >>> 9 | el << 23);
      const S0h = (ah >>> 28 | al << 4) ^ (al >>> 2 | ah << 30) ^ (al >>> 7 | ah << 25), S0l = (al >>> 28 | ah << 4) ^ (ah >>> 2 | al << 30) ^ (ah >>> 7 | al << 25);
      const t1l = (hl >>> 0) + (S1l >>> 0) + ((el & fl ^ ~el & gl) >>> 0) + (K512[i + 1] >>> 0) + (W[i + 1] >>> 0);
      const t1h = hh + S1h + (eh & fh ^ ~eh & gh) + K512[i] + W[i] + (t1l / 4294967296 | 0) | 0;
      const t2l = (S0l >>> 0) + ((al & bl ^ al & cl ^ bl & cl) >>> 0);
      const t2h = S0h + (ah & bh ^ ah & ch ^ bh & ch) + (t2l / 4294967296 | 0) | 0;
      hh = gh; hl = gl; gh = fh; gl = fl; fh = eh; fl = el;
      const e2 = (dl >>> 0) + (t1l >>> 0);
      eh = dh + t1h + (e2 / 4294967296 | 0) | 0; el = e2 | 0;
      dh = ch; dl = cl; ch = bh; cl = bl; bh = ah; bl = al;
      const a2 = (t1l >>> 0) + (t2l >>> 0);
      ah = t1h + t2h + (a2 / 4294967296 | 0) | 0; al = a2 | 0;
    }
    const v = [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, hh, hl];
    for (let i = 0; i < 16; i += 2) {
      const lo = (h[i + 1] >>> 0) + (v[i + 1] >>> 0);
      h[i] += v[i] + (lo / 4294967296 | 0); h[i + 1] = lo;
    }
  }

  const FN = { md5, sha1, sha256, sha384: sha512, sha512 };

  return class {
    constructor(name) {
      this.name = name;
      this.len = 0;
      if (name === 'crc32') { this.crc = -1; return; }
      this.h = Int32Array.from(INIT[name]);
      this.buf = new Uint8Array(BLOCK[name]);
      this.n = 0;
    }
    update(d) {
      this.len += d.length;
      if (this.name === 'crc32') {
        let c = this.crc;
        for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ c >>> 8;
        this.crc = c;
        return this;
      }
      const fn = FN[this.name], size = this.buf.length;
      let p = 0;
      if (this.n) {
        p = Math.min(size - this.n, d.length);
        this.buf.set(d.subarray(0, p), this.n);
        this.n += p;
        if (this.n < size) return this;
        fn(this.h, this.buf, 0);
      }
      for (; p + size <= d.length; p += size) fn(this.h, d, p);
      this.buf.set(d.subarray(p));
      this.n = d.length - p;
      return this;
    }
    digest() {
      const out = new DataView(new ArrayBuffer(this.name === 'crc32' ? 4 : this.h.length * 4));
      if (this.name === 'crc32') { out.setInt32(0, ~this.crc); return new Uint8Array(out.buffer); }
      const size = this.buf.length, le = this.name === 'md5';
      const bits = BigInt(this.len) * 8n, lenBytes = size / 8;
      const pad = new Uint8Array((this.n + 1 + lenBytes <= size ? size : 2 * size) - this.n);
      pad[0] = 0x80;
      new DataView(pad.buffer).setBigUint64(pad.length - 8, bits, le);
      this.update(pad);
      this.h.forEach((v, i) => out.setInt32(i * 4, v, le));
      return new Uint8Array(out.buffer, 0, OUT[this.name]);
    }
  };
})();

// HMAC with the same interface. An empty key gives a plain hash; CRC-32 has no HMAC.
function hasher(name, key) {
  const inner = new Hash(name);
  if (!key || !key.length || name === 'crc32') return inner;
  const size = BLOCK[name], k = new Uint8Array(size);
  k.set(key.length > size ? new Hash(name).update(key).digest() : key);
  inner.update(k.map(b => b ^ 0x36));
  return {
    update(d) { inner.update(d); return this; },
    digest: () => new Hash(name).update(k.map(b => b ^ 0x5c)).update(inner.digest()).digest(),
  };
}

// Worker side: {file, key} -> {done} progress messages, then {result: {name: hex}}
if (typeof WorkerGlobalScope !== 'undefined') {
  self.onmessage = async ({ data: { file, key } }) => {
    try {
      const hs = HASHES.map(n => hasher(n, key));
      const CHUNK = 4 << 20;
      for (let p = 0; p < file.size; p += CHUNK) {
        const d = new Uint8Array(await file.slice(p, p + CHUNK).arrayBuffer());
        hs.forEach(h => h.update(d));
        self.postMessage({ done: Math.min(p + CHUNK, file.size) / file.size });
      }
      self.postMessage({ result: Object.fromEntries(HASHES.map((n, i) => [n, Array.from(hs[i].digest(), b => b.toString(16).padStart(2, '0')).join('')])) });
    } catch (e) { self.postMessage({ error: String(e.message || e) }); }
  };
}
