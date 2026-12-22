import type { BodyInfo, Shape } from "./builder.ts";
import type { Placement } from "./machine.ts";
import { DEG, rotate, type Vec } from "./math.ts";
import type { Box } from "./parts/types.ts";

/** Mirrors, turns and moves a box. One that is turned grows to stay square with the page. */
export function placeBox({ min, max }: Box, { x, y, flip, tilt }: Placement): Box {
  if (tilt) {
    const upright = placeBox({ min, max }, { x: 0, y: 0, ...(flip && { flip }) });
    const corners = [upright.min, upright.max, { x: upright.min.x, y: upright.max.y }, { x: upright.max.x, y: upright.min.y }]
      .map((corner) => rotate(corner, tilt * DEG)).map((corner) => ({ min: corner, max: corner }));
    return placeBox(corners.reduce(union), { x, y });
  }
  return flip
    ? { min: { x: x - max.x, y: y + min.y }, max: { x: x - min.x, y: y + max.y } }
    : { min: { x: x + min.x, y: y + min.y }, max: { x: x + max.x, y: y + max.y } };
}

export const boxesOverlap = (a: Box, b: Box, margin = 0): boolean =>
  a.min.x < b.max.x + margin && b.min.x < a.max.x + margin && a.min.y < b.max.y + margin && b.min.y < a.max.y + margin;

export const boxContains = (b: Box, p: Vec, margin = 0): boolean =>
  p.x > b.min.x - margin && p.x < b.max.x + margin && p.y > b.min.y - margin && p.y < b.max.y + margin;

/** The smallest box round two others. */
export const union = (a: Box, b: Box): Box => ({
  min: { x: Math.min(a.min.x, b.min.x), y: Math.min(a.min.y, b.min.y) },
  max: { x: Math.max(a.max.x, b.max.x), y: Math.max(a.max.y, b.max.y) },
});

/** A shape in world position: a polygon, or a point with a radius. */
export interface Outline { readonly points: readonly Vec[]; readonly radius: number }

export function restingOutlines({ rest, shapes }: BodyInfo): Outline[] {
  const place = (p: Vec): Vec => {
    const r = rotate(p, rest.angle);
    return { x: r.x + rest.x, y: r.y + rest.y };
  };
  return shapes.map((s: Shape) => (s.kind === "ball" ? { points: [place(s)], radius: s.r } : { points: s.points.map(place), radius: 0 }));
}

/** Whether two convex outlines come within `margin` of each other (separating axis test). */
export function outlinesTouch(a: Outline, b: Outline, margin: number): boolean {
  const reach = a.radius + b.radius + margin;
  const axes = [...normals(a.points), ...normals(b.points), ...cornerAxes(a, b)];
  return axes.every((n) => {
    const [a0, a1] = extent(a.points, n), [b0, b1] = extent(b.points, n);
    return a0 < b1 + reach && b0 < a1 + reach;
  });
}

function extent(points: readonly Vec[], n: Vec): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const p of points) {
    const d = p.x * n.x + p.y * n.y;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return [lo, hi];
}

function normals(points: readonly Vec[]): Vec[] {
  if (points.length < 2) return [];
  return points.map((p, i) => {
    const q = points[(i + 1) % points.length]!;
    return unit({ x: q.y - p.y, y: p.x - q.x });
  });
}

/** Rounded outlines can also be separated along the line to their nearest corner. */
function cornerAxes(a: Outline, b: Outline): Vec[] {
  if (a.radius === 0 && b.radius === 0) return [];
  let best = { x: 1, y: 0 }, nearest = Infinity;
  for (const p of a.points) for (const q of b.points) {
    const d = { x: q.x - p.x, y: q.y - p.y }, size = d.x * d.x + d.y * d.y;
    if (size < nearest) [best, nearest] = [d, size];
  }
  return [unit(best)];
}

function unit(v: Vec): Vec {
  const size = Math.sqrt(v.x * v.x + v.y * v.y);
  return size === 0 ? { x: 1, y: 0 } : { x: v.x / size, y: v.y / size };
}
