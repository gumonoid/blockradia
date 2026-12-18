import test from 'node:test';
import assert from 'node:assert/strict';
import { placeEdgeLabels, nodeBoxes } from '../lib/graph-labels.ts';

const curve = (id, x1, y1, x2, y2, text = '1 ETH') => ({
  id,
  x1,
  y1,
  x2,
  y2,
  cx: (x1 + x2) / 2,
  cy: (y1 + y2) / 2,
  text,
});
const box = (p, text) => ({
  x1: p.x - (text.length * 6.7) / 2 - 3,
  y1: p.y - 11,
  x2: p.x + (text.length * 6.7) / 2 + 3,
  y2: p.y + 3,
});
const hits = (a, b) => Math.min(a.x2, b.x2) > Math.max(a.x1, b.x1) && Math.min(a.y2, b.y2) > Math.max(a.y1, b.y1);

test('an edge label in open space stays at the middle of its edge', () => {
  const placed = placeEdgeLabels([curve('e', 0, 0, 400, 0)], []);
  assert.equal(placed.e.x, 200);
  assert.equal(placed.e.y, -9);
});

test('a label moves along its edge away from an address label in the middle', () => {
  const node = { x: 200, y: -60, label: '0x2222222…2222222' };
  const placed = placeEdgeLabels([curve('e', 0, 0, 400, 0)], [node]);
  const label = box(placed.e, '1 ETH');
  assert(!nodeBoxes(node).some((b) => hits(label, b)), 'does not cover the address label');
  assert.equal(Math.abs(placed.e.y) <= 17, true, 'stays next to its own line');
});

test('two labels on crossing edges do not cover each other', () => {
  const placed = placeEdgeLabels([curve('a', 0, 0, 400, 0, '12.5 ETH'), curve('b', 200, -200, 200, 200, '3 ETH')], []);
  assert(!hits(box(placed.a, '12.5 ETH'), box(placed.b, '3 ETH')));
});

test('on a short steep edge the label moves beside the line instead of covering an address label', () => {
  const nodes = [
    { x: 0, y: 0, label: '0x1111111…1111111', sublabel: true },
    { x: 0, y: 120, label: '0x5555555…5555555' },
  ];
  const placed = placeEdgeLabels([curve('e', 0, 90, 0, 30, '5 ETH')], nodes);
  const label = box(placed.e, '5 ETH');
  assert(!nodes.flatMap((n) => nodeBoxes(n)).some((b) => hits(label, b)));
});
