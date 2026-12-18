// Places the amount labels of graph edges where they do not cover balls, address labels or each other.
export type Box = { x1: number; y1: number; x2: number; y2: number };
export type EdgeCurve = {
  id: string;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
  text: string;
};
export type NodeLabel = { x: number; y: number; label: string; sublabel?: boolean };

const EDGE_CHAR = 6.7, // 11px mono
  NODE_CHAR = 6.9, // 12px sans, a little generous
  EDGE_HEIGHT = 14;

/** Boxes a ball and the address label (and optional second line) drawn under it, in graph units. */
export function nodeBoxes(n: NodeLabel, radius = 30): Box[] {
  const half = (n.label.length * NODE_CHAR) / 2 + 4;
  return [
    { x1: n.x - radius, y1: n.y - radius, x2: n.x + radius, y2: n.y + radius },
    { x1: n.x - half, y1: n.y + 36, x2: n.x + half, y2: n.y + (n.sublabel ? 70 : 55) },
  ];
}

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));

const point = (e: EdgeCurve, t: number) => ({
  x: (1 - t) ** 2 * e.x1 + 2 * (1 - t) * t * e.cx + t * t * e.x2,
  y: (1 - t) ** 2 * e.y1 + 2 * (1 - t) * t * e.cy + t * t * e.y2,
});

// The middle first; then further along the curve; above the line before below it.
const STOPS = [0.5, 0.42, 0.58, 0.34, 0.66, 0.27, 0.73];
// Above and below the line first, then beside it (for steep edges), then further off as a fallback.
const SIDES = (half: number): [number, number][] => [
  [0, -9],
  [0, 17],
  [-(half + 6), 4],
  [half + 6, 4],
  [0, -24],
  [0, 32],
];

/**
 * Returns the text anchor (middle, baseline) for each edge label. Labels keep to their own curve;
 * among the candidate spots the first one that covers nothing wins, otherwise the one that covers least.
 */
export function placeEdgeLabels(edges: EdgeCurve[], nodes: NodeLabel[]): Record<string, { x: number; y: number }> {
  const obstacles = nodes.flatMap((n) => nodeBoxes(n));
  const placed: Record<string, { x: number; y: number }> = {};
  for (const e of edges) {
    const half = (e.text.length * EDGE_CHAR) / 2 + 3;
    let best: { x: number; y: number; cost: number } | null = null;
    for (const t of STOPS) {
      const p = point(e, t);
      for (const [sx, sy] of SIDES(half)) {
        const x = p.x + sx,
          y = p.y + sy,
          box = { x1: x - half, y1: y - EDGE_HEIGHT + 3, x2: x + half, y2: y + 3 };
        const cost = obstacles.reduce((sum, o) => sum + overlap(box, o), 0);
        if (!best || cost < best.cost) best = { x, y, cost };
        if (cost === 0) break;
      }
      if (best?.cost === 0) break;
    }
    placed[e.id] = { x: best!.x, y: best!.y };
    obstacles.push({
      x1: best!.x - half,
      y1: best!.y - EDGE_HEIGHT + 3,
      x2: best!.x + half,
      y2: best!.y + 3,
    });
  }
  return placed;
}
