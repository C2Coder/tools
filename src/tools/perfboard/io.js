// Designs in the browser, files, share links and exports.
'use strict';

const Store = (() => {
  const LIST = 'perfboard:list', CUR = 'perfboard:current', D = 'perfboard:d:';
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const api = {
    get, set,
    list: () => get(LIST, []).sort((a, b) => b.t - a.t),
    current: () => get(CUR, null),
    use: id => set(CUR, id),
    load: id => Model.normalize(get(D + id, null)),
    save(id, s) {
      if (!set(D + id, s)) return false;
      set(LIST, [...get(LIST, []).filter(d => d.id !== id), { id, name: s.name, t: Date.now() }]);
      return true;
    },
    remove(id) { set(LIST, get(LIST, []).filter(d => d.id !== id)); try { localStorage.removeItem(D + id); } catch {} },
    newId: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  };
  return api;
})();

const Files = (() => {
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function pack(s) {
    const b = await pipe(new TextEncoder().encode(JSON.stringify(s)), new CompressionStream('deflate-raw'));
    let t = '';
    for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function unpack(t) {
    const b = Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    return Model.normalize(JSON.parse(new TextDecoder().decode(await pipe(b, new DecompressionStream('deflate-raw')))));
  }
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const text = (s, name, type) => download(new Blob([s], { type }), name);
  function png(svg, name) {
    const [, w, h] = svg.match(/viewBox="\S+ \S+ (\S+) (\S+)"/).map(Number), k = Math.min(48, 8000 / Math.max(w, h));
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => download(b, name)); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  // both sides on paper in real size
  function print(...svgs) {
    let el = document.getElementById('print');
    if (!el) { el = document.createElement('div'); el.id = 'print'; document.body.append(el); }
    el.innerHTML = svgs.map(s => `<div>${s}</div>`).join('');
    window.addEventListener('afterprint', () => el.remove(), { once: true });
    window.print();
  }
  const csv = rows => '\ufeff' + rows.map(r => r.map(c => (/[",;\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(',')).join('\r\n') + '\r\n';
  return { pack, unpack, text, png, print, csv };
})();
