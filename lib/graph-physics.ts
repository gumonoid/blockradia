// Simple ball physics for the wallet graph: nodes are discs that can be thrown
// around, bounce off each other and slowly come to rest.

export type Body = { x: number; y: number };
export type Velocity = { vx: number; vy: number };

export const NODE_RADIUS = 30;
const DAMPING = 0.9; // velocity kept per 16 ms frame
const RESTITUTION = 0.8; // bounciness of a collision
const MAX_SPEED = 60;
const REST_SPEED = 0.05;

/**
 * Advances the simulation by one frame. `fixed` bodies (pinned or dragged) are
 * immovable, act like infinite mass, but still push others with their velocity.
 * Returns new positions only for bodies that moved, plus whether anything is still moving.
 */
export function stepPhysics(
  bodies: Record<string, Body>,
  velocities: Record<string, Velocity>,
  fixed: Set<string>,
  radius: (id: string) => number = () => NODE_RADIUS,
  dt = 1,
  /** Width-to-height ratio of each body; above 1 the bodies are wide ovals (a node plus its label). */
  aspect = 1,
): { positions: Record<string, Body>; moving: boolean } {
  const ids = Object.keys(bodies);
  const pos: Record<string, Body> = {};
  for (const id of ids) {
    const v = (velocities[id] ||= { vx: 0, vy: 0 });
    const speed = Math.hypot(v.vx, v.vy);
    if (speed > MAX_SPEED) {
      v.vx = (v.vx / speed) * MAX_SPEED;
      v.vy = (v.vy / speed) * MAX_SPEED;
    }
    pos[id] = fixed.has(id) ? { ...bodies[id] } : { x: bodies[id].x + v.vx * dt, y: bodies[id].y + v.vy * dt };
  }
  // Uniform grid keeps collision checks cheap for a few hundred nodes.
  // A cell spans the widest possible contact, so neighbours are always in adjacent cells.
  const reach = 2 * Math.max(NODE_RADIUS, ...ids.map(radius)) * Math.max(1, aspect),
    cell = reach * 1.05,
    grid = new Map<string, string[]>();
  for (const id of ids) {
    const k = Math.floor(pos[id].x / cell) + ':' + Math.floor(pos[id].y / cell);
    (grid.get(k) || grid.set(k, []).get(k)!).push(id);
  }
  for (let pass = 0; pass < 3; pass++)
    for (const a of ids) {
      const cx = Math.floor(pos[a].x / cell),
        cy = Math.floor(pos[a].y / cell);
      for (let gx = cx - 1; gx <= cx + 1; gx++)
        for (let gy = cy - 1; gy <= cy + 1; gy++)
          for (const b of grid.get(gx + ':' + gy) || []) {
            if (b <= a) continue;
            const fa = fixed.has(a),
              fb = fixed.has(b);
            if (fa && fb) continue;
            let dx = (pos[b].x - pos[a].x) / aspect,
              dy = pos[b].y - pos[a].y,
              dist = Math.hypot(dx, dy);
            const min = radius(a) + radius(b);
            if (dist >= min) continue;
            if (dist < 1e-6) {
              const angle = ((a.length * 7 + b.length * 13) % 360) * (Math.PI / 180);
              dx = Math.cos(angle);
              dy = Math.sin(angle);
              dist = 1;
            }
            const nx = dx / dist,
              ny = dy / dist,
              overlap = min - dist;
            const wa = fa ? 0 : fb ? 1 : 0.5,
              wb = fb ? 0 : fa ? 1 : 0.5;
            pos[a].x -= nx * overlap * wa * aspect;
            pos[a].y -= ny * overlap * wa;
            pos[b].x += nx * overlap * wb * aspect;
            pos[b].y += ny * overlap * wb;
            if (pass) continue;
            const va = velocities[a],
              vb = velocities[b];
            const rel = ((vb.vx - va.vx) / aspect) * nx + (vb.vy - va.vy) * ny;
            if (rel >= 0) continue;
            const impulse = -(1 + RESTITUTION) * rel;
            const share = fa || fb ? 1 : 0.5;
            if (!fa) {
              va.vx -= nx * impulse * share * aspect;
              va.vy -= ny * impulse * share;
            }
            if (!fb) {
              vb.vx += nx * impulse * share * aspect;
              vb.vy += ny * impulse * share;
            }
          }
    }
  const damping = Math.pow(DAMPING, dt);
  let moving = false;
  const changed: Record<string, Body> = {};
  for (const id of ids) {
    const v = velocities[id];
    if (fixed.has(id)) {
      v.vx = v.vy = 0;
    } else {
      v.vx *= damping;
      v.vy *= damping;
      if (Math.hypot(v.vx, v.vy) < REST_SPEED) v.vx = v.vy = 0;
      else moving = true;
    }
    if (pos[id].x !== bodies[id].x || pos[id].y !== bodies[id].y) {
      changed[id] = pos[id];
      moving = true;
    }
  }
  return { positions: changed, moving };
}
