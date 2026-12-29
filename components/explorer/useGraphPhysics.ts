import { useEffect, useRef } from 'react';
import type { Dispatch, PointerEvent as ReactPointerEvent, RefObject, SetStateAction } from 'react';
import { stepPhysics, type Velocity } from '../../lib/graph-physics';

type Body = { x: number; y: number };

/**
 * Drag, throw and collision physics for the wallet graph. Runs an animation frame loop only while
 * something moves; pinned wallets are fixed. Returns the pointer handlers for the SVG and its nodes.
 */
export function useGraphPhysics<N extends Body>({
  nodes,
  setNodes,
  pinned,
  rootId,
  alive,
  svg,
  zoom,
  pan,
  setPan,
  onSelect,
  onRest,
}: {
  nodes: Record<string, N>;
  setNodes: Dispatch<SetStateAction<Record<string, N>>>;
  pinned: string[];
  rootId: string;
  alive: RefObject<boolean>;
  svg: RefObject<SVGSVGElement | null>;
  zoom: number;
  pan: { x: number; y: number };
  setPan: (pan: { x: number; y: number }) => void;
  /** A wallet was pressed: select it (pinned wallets are selected but not dragged). */
  onSelect: (id: string) => void;
  /** Everything stopped moving; receives the final positions. */
  onRest?: (nodes: Record<string, N>) => void;
}) {
  const drag = useRef<any>(null),
    velocities = useRef<Record<string, Velocity>>({}),
    frame = useRef(0),
    lastFrame = useRef(0),
    nodesRef = useRef<Record<string, N>>({}),
    pinnedRef = useRef<string[]>([]);
  const canonical = rootId;
  const onRestRef = useRef(onRest);
  onRestRef.current = onRest;
  nodesRef.current = nodes;
  pinnedRef.current = pinned;
  function tick(time: number) {
    const dt = lastFrame.current ? Math.min(3, (time - lastFrame.current) / 16.7) : 1;
    lastFrame.current = time;
    const fixed = new Set(pinnedRef.current);
    const d = drag.current;
    if (d?.id) {
      fixed.add(d.id);
      if (performance.now() - d.time > 60) d.vx = d.vy = 0; // pointer is held still
      // Velocity of the dragged ball, so it shoves whatever it hits.
      const v = (velocities.current[d.id] ||= { vx: 0, vy: 0 });
      v.vx = d.vx;
      v.vy = d.vy;
    }
    const { positions, moving } = stepPhysics(
      nodesRef.current,
      velocities.current,
      fixed,
      // Each body covers the ball and its address label below it, so labels do not collide either.
      // Vertically: ball, label and an amount label between two wallets; across: two address labels.
      (id) => (id === canonical ? 62 : 58),
      dt,
      1.1,
    );
    if (Object.keys(positions).length) {
      const next = { ...nodesRef.current };
      for (const id in positions) if (next[id]) next[id] = { ...next[id], ...positions[id] };
      nodesRef.current = next;
      setNodes(next);
    }
    if (moving || d?.id) frame.current = requestAnimationFrame(tick);
    else {
      frame.current = lastFrame.current = 0;
      onRestRef.current?.(nodesRef.current);
    }
  }
  function kick() {
    if (!frame.current && alive.current) frame.current = requestAnimationFrame(tick);
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(kick, [Object.keys(nodes).length]);
  function coordinate(e: ReactPointerEvent) {
    const b = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * 1000, y: ((e.clientY - b.top) / b.height) * 560 };
  }
  function begin(e: ReactPointerEvent, id?: string) {
    if (e.button !== 0) return;
    if (id && pinned.includes(id)) {
      onSelect(id);
      e.stopPropagation();
      return;
    }
    const p = coordinate(e);
    drag.current = { id, p, node: id ? nodes[id] : null, pan, last: p, time: performance.now(), vx: 0, vy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (id) {
      onSelect(id);
      velocities.current[id] = { vx: 0, vy: 0 };
      kick();
    }
    e.stopPropagation();
  }
  function release() {
    const d = drag.current;
    drag.current = null;
    if (!d?.id) return;
    if (performance.now() - d.time > 60) d.vx = d.vy = 0;
    // Throw: the ball keeps the speed it was dragged with.
    velocities.current[d.id] = { vx: d.vx, vy: d.vy };
    kick();
  }
  function move(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = coordinate(e);
    if (d.id) {
      const now = performance.now(),
        frames = Math.max(0.25, (now - d.time) / 16.7),
        k = 0.5;
      d.vx = d.vx * (1 - k) + ((p.x - d.last.x) / zoom / frames) * k;
      d.vy = d.vy * (1 - k) + ((p.y - d.last.y) / zoom / frames) * k;
      d.last = p;
      d.time = now;
      const next = {
        ...nodesRef.current,
        [d.id]: { ...nodesRef.current[d.id], x: d.node.x + (p.x - d.p.x) / zoom, y: d.node.y + (p.y - d.p.y) / zoom },
      };
      nodesRef.current = next;
      setNodes(next);
      kick();
    } else setPan({ x: d.pan.x + p.x - d.p.x, y: d.pan.y + p.y - d.p.y });
  }
  return { begin, move, release, kick };
}
