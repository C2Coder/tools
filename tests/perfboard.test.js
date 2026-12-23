// node --test tests/
const { test } = require('node:test');
const assert = require('node:assert');
const dir = '../src/tools/perfboard/';
const P = require(dir + 'parts.js'), M = require(dir + 'model.js'), K = require(dir + 'kicad.js');

const design = (parts, wires, x = {}) => M.normalize({ ...M.empty(30, 24), parts: parts.map((p, i) => ({ id: 'i' + (i + 1), ...p })), wires: wires.map((w, i) => ({ id: 'i' + (100 + i), kind: w[0], pts: w[1] })), ...x });
const codes = s => M.analyze(s).issues.map(i => i.code).sort();
const net = (s, ...pins) => { const n = M.analyze(s).listed.find(a => a.names.includes(pins[0])); assert.ok(n, 'no net with ' + pins[0]); assert.deepEqual([...n.names].sort(), [...pins].sort()); return n; };

test('every part is well formed', () => {
  for (const [id, s] of Object.entries(P.T)) {
    assert.ok(P.CATS.includes(s.cat), id);
    const p = P.make({ type: id });
    for (let r = 0; r < 4; r++) {
      p.rot = r;
      const w = P.world(p);
      assert.equal(new Set(w.map(q => q.k)).size, w.length, id + ': two pins in one hole');
      assert.ok(w.every(q => Number.isInteger(q.wx) && Number.isInteger(q.wy)), id + ': off grid');
      assert.ok(P.worldBox(p).every(Number.isFinite), id);
    }
    assert.ok(P.PKG[s.pkg].draw(p, s) && !/NaN|undefined/.test(P.PKG[s.pkg].draw(p, s)), id);
    if (s.L) assert.equal(s.L.length, s.R.length, id);
    if (s.names) assert.equal(s.names.length % 2, 0, id);
  }
});
test('pin numbers match KiCad', () => {
  const at = (type, num) => { const q = P.pins(P.make({ type })).find(a => a.num === num); return [q.n, q.x, q.y]; };
  assert.deepEqual(at('nano', '1'), ['TX1', 6, 14]);
  assert.deepEqual(at('nano', '30'), ['VIN', 0, 14]);
  assert.deepEqual(at('ne555', '8'), ['VCC', 3, 0]);
  assert.deepEqual(at('ne555', '5'), ['CTRL', 3, 3]);
  assert.deepEqual(at('pico', '40'), ['VBUS', 7, 0]);
  assert.deepEqual(at('a4988', '16'), ['DIR', 5, 0]);
  assert.deepEqual(at('d1mini', '9'), ['5V', 9, 7]);
});
test('values and bands', () => {
  for (const [s, v] of [['4k7', 4700], ['4,7k', 4700], ['220', 220], ['0R22', .22], ['100n', 1e-7], ['2u2F', 2.2e-6], ['1M', 1e6], ['10kΩ', 1e4], ['10uF/50V', 1e-5], ['4u7 16V', 4.7e-6]]) assert.ok(Math.abs(P.parseValue(s) / v - 1) < 1e-9, s);
  assert.ok(Number.isNaN(P.parseValue('abc')));
  assert.equal(P.bands(4700).length, 4);
  assert.equal(P.bands(4990).length, 5);
});
test('bare wire joins every hole it crosses, insulated only its ends', () => {
  const parts = [{ type: 'res', ref: 'R1', x: 0, y: 0, span: 3 }, { type: 'res', ref: 'R2', x: 5, y: 0, span: 3 }, { type: 'res', ref: 'R3', x: 10, y: 0, span: 3 }];
  net(design(parts, [['bare', [[3, 0], [10, 0]]]]), 'R1.2', 'R2.1', 'R2.2', 'R3.1');
  net(design(parts, [['top', [[3, 0], [10, 0]]]]), 'R1.2', 'R3.1');
});
test('rotation keeps the part around its centre', () => {
  const p = P.make({ type: 'ne555', x: 5, y: 5 });
  const a = JSON.stringify(p);
  for (let i = 0; i < 4; i++) P.rotate(p, 1);
  assert.equal(JSON.stringify(p), a);
});
test('bare wires crossing between holes are a short', () => {
  const s = design([], [['bare', [[0, 0], [1, 1]]], ['bare', [[1, 0], [0, 1]]]]);
  assert.ok(codes(s).includes('cross'));
  assert.ok(!codes(design([], [['bare', [[0, 0], [1, 1]]], ['under', [[1, 0], [0, 1]]]])).includes('cross'));
});
test('checks', () => {
  const nano = { type: 'nano', ref: 'U1', x: 2, y: 3 };
  assert.ok(codes(design([nano], [['bare', [[2, 14], [2, 16]]]])).includes('short'));      // 5V to GND through RST
  assert.ok(codes(design([{ type: 'res', ref: 'R1', x: 1, y: 1 }], [['bare', [[1, 1], [5, 1]]]])).includes('shorted'));
  assert.ok(codes(design([{ type: 'res', ref: 'R1', x: 28, y: 1 }], [])).includes('off'));
  assert.ok(codes(design([{ type: 'res', ref: 'R1', x: 1, y: 1 }, { type: 'res', ref: 'R1', x: 1, y: 1 }], [])).includes('dup'));
  assert.ok(codes(design([{ type: 'ne555', ref: 'U1', x: 5, y: 5 }], [])).includes('nopower'));
  assert.ok(codes(design([{ type: 'res', ref: 'R1', x: 1, y: 1, value: '4x7' }], [])).includes('value'));
  assert.deepEqual(codes(design([{ type: 'res', ref: 'R1', x: 1, y: 1 }], [])), []);
  // small parts may sit under a module, two modules may not overlap
  assert.ok(!codes(design([nano, { type: 'res', ref: 'R1', x: 3, y: 8 }], [])).includes('overlap'));
  assert.ok(codes(design([nano, { type: 'pico', ref: 'U2', x: 4, y: 3 }], [])).includes('overlap'));
});
test('both sides of a tact switch are one contact', () => {
  const s = design([{ type: 'tact', ref: 'SW1', x: 5, y: 5 }, { type: 'res', ref: 'R1', x: 10, y: 5 }], [['bare', [[8, 5], [10, 5]]]]);
  net(s, 'SW1.1', 'R1.1');
  assert.deepEqual(codes(s), []);
});
test('wires follow a moved part and stay on the grid', () => {
  const s = design([{ type: 'res', ref: 'R1', x: 0, y: 0, span: 3 }, { type: 'res', ref: 'R2', x: 5, y: 0, span: 3 }], [['bare', [[3, 0], [5, 0]]]]);
  const m = M.move(s, new Set(['i2']), 2, 3, false);
  const t = { ...s, ...m };
  net(t, 'R1.2', 'R2.1');
  const w = t.wires[0].pts;
  for (let i = 1; i < w.length; i++) assert.ok(M.straight(w[i - 1], w[i]));
  assert.deepEqual(M.move(s, new Set(['i2']), 2, 3, true).wires[0].pts, [[3, 0], [5, 0]]);
});
test('files of the original tool open', () => {
  const s = M.normalize({ v: 1, board: { cols: 24, rows: 18, removed: ['1,1'], plated: false }, seq: 9, example: false,
    parts: [{ id: 'i1', type: 'h2x5', x: 3, y: 3, rot: 0, ref: 'J1', box: true, labels: ['A'] }, { id: 'i2', type: 'h1xn', n: 6, x: 3, y: 9, rot: 1, ref: 'J2' }, { id: 'i3', type: 'bs270', x: 9, y: 9, rot: 0, ref: 'Q1', done: true }],
    wires: [{ id: 'i4', layer: 'wire', pts: [[1, 2], [3, 3]], color: '#2a63d4' }, { id: 'i5', layer: 'bottom', pts: [[1, 2], [1, 5]] }] });
  assert.deepEqual(s.parts.map(p => [p.type, p.n]), [['idc', 5], ['hdr1', 6], ['bs270', undefined]]);
  assert.deepEqual(s.wires.map(w => w.kind), ['under', 'bare']);
  assert.equal(s.parts[2].done, true);
  assert.equal(s.board.plated, false);
  assert.equal(M.normalize({ a: 1 }), null);
});
const NET = `(export (version "E") (components
 (comp (ref "R1") (value "4k7") (footprint "Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal") (libsource (lib "Device") (part "R")))
 (comp (ref "U1") (value "NE555P") (footprint "Package_DIP:DIP-8_W7.62mm") (libsource (lib "Timer") (part "NE555P")))
 (comp (ref "U2") (value "CD4051") (footprint "Package_DIP:DIP-16_W7.62mm") (libsource (lib "x") (part "CD4051")))
 (comp (ref "J1") (value "Conn") (footprint "Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical") (libsource (lib "Connector") (part "Conn_01x02"))))
 (nets (net (code "1") (name "GND") (node (ref "U1") (pin "1") (pinfunction "GND")) (node (ref "J1") (pin "1") (pinfunction "Pin_1")) (node (ref "U2") (pin "8") (pinfunction "VSS")))
 (net (code "2") (name "/OUT") (node (ref "U1") (pin "3")) (node (ref "R1") (pin "1"))) (net (code "3") (name "Net-(J1-Pin_2)") (node (ref "J1") (pin "2")) (node (ref "R1") (pin "2")))))`;
test('KiCad netlist: parts, missing and wrong connections', () => {
  const sch = K.load(NET);
  assert.deepEqual(sch.parts.map(p => [p.ref, p.type, p.span || p.n]), [['R1', 'res', 4], ['U1', 'ne555', undefined], ['U2', 'dip', 8], ['J1', 'hdr1', 2]]);
  assert.equal(sch.parts[2].labels[7], 'VSS');
  assert.equal(sch.parts[3].labels[0], 'GND');
  const at = { R1: [10, 2], U1: [2, 2], U2: [20, 2], J1: [10, 10] };
  const s = M.normalize({ ...M.empty(30, 24), sch, parts: sch.parts.map(p => ({ ...p, x: at[p.ref][0], y: at[p.ref][1] })) });
  assert.equal(M.analyze(s).rats.length, 4);
  s.wires.push({ id: 'i90', kind: 'top', pts: [[2, 4], [10, 2]], color: '#202124' });
  assert.equal(M.analyze(s).rats.length, 3);
  s.wires.push({ id: 'i91', kind: 'top', pts: [[2, 2], [2, 4]], color: '#202124' });
  assert.ok(codes(s).includes('wrong'));
  assert.equal(K.load('hello'), null);
});
