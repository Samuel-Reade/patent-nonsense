import type { Shape } from "../../sim/builder.ts";
import { add, length, scale, type Vec } from "../../sim/math.ts";
import { arc, BOLD, circle, corners, curve, FINE, LINE, points, polygon, polyline, round, type Ink } from "../ink.ts";
import { WASH_OF, type Wash } from "../palette.ts";

/** Pieces that turn up in more than one drawing. */

const ORIGIN = { x: 0, y: 0 };

/** A four-sided shape seen along its longer side: its middle, and unit vectors along and across. */
export function lengthwise(outline: readonly Vec[]) {
  const [a, b, c] = [outline[0]!, outline[1]!, outline[2]!];
  const ab = { x: b.x - a.x, y: b.y - a.y }, bc = { x: c.x - b.x, y: c.y - b.y };
  const [far, near] = length(ab) >= length(bc) ? [ab, bc] : [bc, ab];
  const long = length(far), wide = length(near);
  const middle = scale(outline.reduce(add), 1 / outline.length);
  const u = scale(far, 1 / long), v = scale(near, 1 / wide);
  const at = (along: number, across: number): Vec =>
    ({ x: middle.x + u.x * along + v.x * across, y: middle.y + u.y * along + v.y * across });
  return { long, wide, at };
}

/** Wood, with its grain. */
export function board(ink: Ink, outline: readonly Vec[], wash: Wash = "wood"): void {
  ink.shape(polygon(outline), wash);
  if (outline.length !== 4) return;
  const { long, wide, at } = lengthwise(outline);
  const grain: [Vec, Vec][] = [];
  for (let from = -long / 2 + 0.03; from < long / 2 - 0.12; from += 0.24 + ink.wobble(0.08)) {
    const across = ink.wobble(wide * 0.3), reach = Math.min(long / 2 - 0.03, from + 0.2 + ink.wobble(0.1));
    grain.push([at(from, across), at(reach, across + ink.wobble(0.006))]);
  }
  ink.strokes(grain);
}

/** Metal cut through, which draughtsmen show with slanting lines. */
export function section(ink: Ink, outline: readonly Vec[], wash: Wash = "blue"): void {
  ink.shape(polygon(outline), wash).hatch(outline, 45, 0.04);
}

/** Metal seen from outside, with a line of light along it. */
export function metal(ink: Ink, outline: readonly Vec[], wash: Wash = "blue"): void {
  ink.shape(polygon(outline), wash);
  if (outline.length !== 4) return;
  const { long, wide, at } = lengthwise(outline);
  if (long > 0.1 && wide > 0.03) ink.stroke(at(-long / 2 + 0.03, -wide * 0.2), at(long / 2 - 0.03, -wide * 0.2), FINE);
}

export function screw(ink: Ink, p: Vec, r = 0.03): void {
  ink.shape(circle(p, r), "bare", FINE).stroke({ x: p.x - r * 0.7, y: p.y - r * 0.5 }, { x: p.x + r * 0.7, y: p.y + r * 0.5 }, FINE);
}

/** Light and shadow on something round. They stay put while it rolls. */
function gloss(ink: Ink, r: number): void {
  ink.with({ upright: true }, () => {
    for (const [k, spread] of [[0.84, 46], [0.68, 36], [0.52, 24]] as const) {
      ink.trace(arc(ORIGIN, r * k, -45 - spread, -45 + spread), FINE);
    }
    ink.wash(circle({ x: -r * 0.4, y: r * 0.45 }, r * 0.16), "bare");
  });
}

export function ball(ink: Ink, r: number, wash: Wash, marking?: () => void): void {
  ink.with({ upright: true }, () => ink.shape(circle(ORIGIN, r), wash));
  marking?.();
  gloss(ink, r);
}

/** Drawn straight from what the physics says is there. */
export function plainly(ink: Ink, shape: Shape): void {
  const { material } = shape, wash = WASH_OF[material];
  if (shape.kind === "ball") {
    if (shape.r < 0.06) screw(ink, shape, shape.r);
    else ink.shape(circle(shape, shape.r), wash);
    return;
  }
  if (material === "wood" || material === "shelf") board(ink, shape.points);
  else if (material === "greased") section(ink, shape.points);
  else metal(ink, shape.points, wash);
}

/** Boards screwed to the wall: each long one gets a pair of brackets underneath. */
export function shelves(ink: Ink, shapes: readonly Shape[]): void {
  for (const shape of shapes) {
    if (shape.kind === "ball" || shape.material !== "shelf") continue;
    const [a, b] = shape.points as [Vec, Vec];
    if (Math.abs(b.x - a.x) < 0.7) continue;
    for (const k of [0.16, 0.84]) {
      const p = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k - 0.07 };
      const way = k < 0.5 ? 1 : -1;
      ink.trace(polyline([p, { x: p.x, y: p.y - 0.17 }]), LINE)
        .trace(curve([{ x: p.x, y: p.y - 0.15 }, { x: p.x + way * 0.05, y: p.y - 0.06 }, { x: p.x + way * 0.15, y: p.y + way * 0.15 * ((b.y - a.y) / (b.x - a.x)) }]), FINE)
        .solid(circle({ x: p.x, y: p.y - 0.17 }, 0.013));
    }
  }
  for (const shape of shapes) plainly(ink, shape);
}

/** A coil spring between two points, as seen from the side. */
export function coil(ink: Ink, from: Vec, to: Vec, width: number, turns: number): void {
  const d = { x: to.x - from.x, y: to.y - from.y }, size = length(d) || 1;
  const across = { x: -d.y / size, y: d.x / size };
  const p = (k: number, side: number) =>
    ({ x: from.x + d.x * k + across.x * side * width / 2, y: from.y + d.y * k + across.y * side * width / 2 });
  const near: Vec[][] = [], far: Vec[][] = [];
  for (let i = 0; i < turns; i++) {
    near.push([p(i / turns, -1), p((i + 0.5) / turns, 1)]);
    far.push([p((i + 0.5) / turns, 1), p((i + 1) / turns, -1)]);
  }
  ink.trace(far.map(polyline).join(""), FINE).trace(near.map(polyline).join(""), BOLD);
}


/**
 * A hand from an old printer's catalogue, pointing right with its fingertip a
 * little past the origin.
 */
export function hand(ink: Ink, place: (p: Vec) => Vec = (p) => p, sleeve = true): void {
  const put = (...numbers: number[]) => points(...numbers).map(place);
  if (sleeve) {
    const arm = put(-0.72, 0.17, -0.72, -0.2, -1.2, -0.24, -1.17, -0.1, -1.23, 0, -1.18, 0.1, -1.22, 0.19);
    ink.shape(polygon(arm), "slate").hatch(arm, 80, 0.05).hatch(put(-0.72, -0.05, -0.72, -0.2, -1.2, -0.24, -1.17, -0.1), 20, 0.04);
  }
  ink.shape(curve(put(
    0.09, 0, 0.07, 0.05, -0.1, 0.072, -0.17, 0.085, -0.19, 0.14, -0.27, 0.165, -0.38, 0.12, -0.5, 0.1, -0.62, 0.1,
    -0.62, -0.13, -0.45, -0.21, -0.32, -0.26, -0.22, -0.25, -0.17, -0.2, -0.12, -0.14, -0.1, -0.1, -0.12, -0.065, 0.06, -0.05,
  ), true), "bare");
  // Nail, knuckles, thumb, and the three fingers folded away.
  ink.trace(curve(put(0.075, 0.03, 0.035, 0.035, 0.03, 0.052)), FINE)
    .trace(curve(put(-0.12, -0.065, -0.2, -0.05, -0.26, -0.07)), LINE)
    .trace(curve(put(-0.11, -0.13, -0.2, -0.115, -0.28, -0.13)), LINE)
    .trace(curve(put(-0.16, -0.195, -0.24, -0.175, -0.3, -0.185)), LINE)
    .trace(curve(put(-0.17, 0.085, -0.28, 0.07, -0.36, 0.03)), LINE)
    .strokes([[put(-0.1, 0.045)[0]!, put(-0.1, 0.01)[0]!], [put(-0.4, -0.18)[0]!, put(-0.58, -0.1)[0]!], [put(-0.42, -0.14)[0]!, put(-0.58, -0.07)[0]!], [put(-0.44, -0.1)[0]!, put(-0.58, -0.04)[0]!]]);
  if (!sleeve) return;
  const cuff = put(-0.58, 0.15, -0.58, -0.18, -0.73, -0.21, -0.73, 0.18);
  ink.shape(polygon(cuff), "bare").trace(circle(place({ x: -0.655, y: -0.1 }), 0.022), FINE).stroke(place({ x: -0.6, y: 0.11 }), place({ x: -0.6, y: -0.14 }), FINE);
}

/** A bolt that something turns on. */
export function pivot(ink: Ink, p: Vec = ORIGIN, r = 0.045): void {
  ink.shape(circle(p, r), "brass", FINE).solid(circle(p, r * 0.3));
}

/** A sprung catch with its paddle, if it has one. */
export function latch(ink: Ink, { shapes }: { readonly shapes: readonly Shape[] }): void {
  for (const shape of shapes) plainly(ink, shape);
  pivot(ink, ORIGIN, 0.035);
}

export { corners, round };
