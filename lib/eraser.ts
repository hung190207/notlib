import type { Mark } from "./types";

export type Position = { x: number; y: number };
export type Edges = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

function pointDistance(p: Position, a: Position, b: Position) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function touches(
  a: Position,
  b: Position,
  c: Position,
  d: Position,
  r: number,
) {
  if (
    Math.min(a.x, b.x) > Math.max(c.x, d.x) + r ||
    Math.max(a.x, b.x) < Math.min(c.x, d.x) - r ||
    Math.min(a.y, b.y) > Math.max(c.y, d.y) + r ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) - r
  )
    return false;
  const side = (u: Position, v: Position, p: Position) =>
    (v.x - u.x) * (p.y - u.y) - (v.y - u.y) * (p.x - u.x);
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0)
    return true;
  return (
    Math.min(
      pointDistance(a, c, d),
      pointDistance(b, c, d),
      pointDistance(c, a, b),
      pointDistance(d, a, b),
    ) <= r
  );
}
function hitsLabel(a: Position, b: Position, rect: Edges, r: number) {
  const inside = (p: Position) =>
    p.x >= rect.left &&
    p.x <= rect.right &&
    p.y >= rect.top &&
    p.y <= rect.bottom;
  if (inside(a) || inside(b)) return true;
  const corners = [
    { x: rect.left, y: rect.top },
    { x: rect.right, y: rect.top },
    { x: rect.right, y: rect.bottom },
    { x: rect.left, y: rect.bottom },
  ];
  return corners.some((p, i) => touches(a, b, p, corners[(i + 1) % 4], r));
}
export function eraserHits(
  marks: Mark[],
  from: Position,
  to: Position,
  width: number,
  legacyHeight: number,
  labels: Map<string, Edges>,
  hidden: Set<string>,
  removed: Set<string>,
) {
  for (const mark of marks) {
    if (removed.has(mark.id) || hidden.has(mark.id)) continue;
    if (mark.type === "label") {
      const rect = labels.get(mark.id);
      if (rect && hitsLabel(from, to, rect, 9)) {
        removed.add(mark.id);
        mark.sources?.forEach((id) => removed.add(id));
      }
      continue;
    }
    const height = mark.sheetRatio ? mark.sheetRatio * width : legacyHeight;
    let previous: Position | undefined;
    for (const [x, y] of mark.points) {
      const point = {
        x: (x * width) / 1000,
        y: (y * height) / 1000 + (mark.offsetY ?? 0) * width,
      };
      if (
        touches(from, to, previous ?? point, point, 9 + (mark.width ?? 3) / 2)
      ) {
        removed.add(mark.id);
        break;
      }
      previous = point;
    }
  }
}
