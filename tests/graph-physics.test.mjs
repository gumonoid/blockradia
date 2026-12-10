import test from 'node:test';
import assert from 'node:assert/strict';
import { stepPhysics, NODE_RADIUS } from '../lib/graph-physics.ts';

function run(bodies, velocities, fixed = new Set(), frames = 400) {
  for (let i = 0; i < frames; i++) {
    const { positions, moving } = stepPhysics(bodies, velocities, fixed);
    Object.assign(bodies, positions);
    if (!moving) return i;
  }
  return frames;
}

test('overlapping nodes are pushed apart', () => {
  const b = { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } };
  run(b, {});
  assert.ok(Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y) >= NODE_RADIUS * 2 - 0.01);
});

test('identical positions still separate', () => {
  const b = { a: { x: 5, y: 5 }, b: { x: 5, y: 5 } };
  run(b, {});
  assert.ok(Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y) >= NODE_RADIUS * 2 - 0.01);
});

test('a thrown ball hits another and transfers momentum', () => {
  const b = { a: { x: 0, y: 0 }, b: { x: 200, y: 0 } };
  const v = { a: { vx: 20, vy: 0 } };
  run(b, v);
  assert.ok(b.b.x > 220, 'struck ball moved');
  assert.ok(b.a.x < b.b.x - NODE_RADIUS * 2 + 0.01);
});

test('fixed nodes do not move and simulation comes to rest', () => {
  const b = { a: { x: 0, y: 0 }, b: { x: 20, y: 0 } };
  const frames = run(b, {}, new Set(['a']));
  assert.deepEqual(b.a, { x: 0, y: 0 });
  assert.ok(b.b.x >= NODE_RADIUS * 2 - 0.01);
  assert.ok(frames < 400);
});
