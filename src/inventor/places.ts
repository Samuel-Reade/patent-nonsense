import type { Placement } from "../sim/machine.ts";
import { DEG, rotate, type Vec } from "../sim/math.ts";
import type { Trigger } from "../sim/parts/types.ts";
import { strikes, sweetSpot, type Path } from "./propose.ts";

/** Something that stands somewhere, waiting to be set off. */
export interface Target { readonly trigger: Trigger; readonly place: Placement }
/** Where something struck when it stood at a certain place. */
export interface Strike { readonly path: Path; readonly at: Placement }

/** How far off centre, as a share of a zone's half-width, a strike may be meant to land. */
const OFF_CENTRE = [0, 0.45, -0.45];

const outward = (v: Vec, { flip = false, tilt = 0 }: Pick<Placement, "flip" | "tilt">): Vec => {
  const mirrored = flip ? { x: -v.x, y: v.y } : v;
  return tilt === 0 ? mirrored : rotate(mirrored, tilt * DEG);
};
const inward = (v: Vec, { flip = false, tilt = 0 }: Pick<Placement, "flip" | "tilt">): Vec => {
  const upright = tilt === 0 ? v : rotate(v, -tilt * DEG);
  return flip ? { x: -upright.x, y: upright.y } : upright;
};

/**
 * Every place where something could stand and be struck by this path in the
 * right spot, going the right way. Stands either way round unless told which.
 */
export function placesFor(trigger: Trigger, path: Path, { flip, tilt = 0, spread = false }: { flip?: boolean; tilt?: number; spread?: boolean } = {}): Placement[] {
  const spots = spotsIn(trigger, path.flies, spread);
  return path.points.flatMap(({ at, velocity, energy }) => (flip === undefined ? [false, true] : [flip]).flatMap((flip) => {
    const way = { flip, tilt };
    if (!strikes(trigger, path, energy, inward(velocity, way))) return [];
    return spots.map((spot) => {
      const from = outward(spot, way);
      return { x: centimetres(at.x - from.x), y: centimetres(at.y - from.y), flip, ...(tilt !== 0 && { tilt }) };
    });
  }));
}

/** Every place to stand something, seen to strike like this, so that it strikes the target. */
export function placesToStrike({ path, at: stood }: Strike, { trigger, place }: Target): Placement[] {
  return path.points.flatMap(({ at, velocity, energy }) => (strikes(trigger, path, energy, inward(velocity, place))
    ? spotsIn(trigger, path.flies, true).map((spot) => {
        const to = outward(spot, place);
        return { ...stood, x: centimetres(place.x + to.x - at.x + stood.x), y: centimetres(place.y + to.y - at.y + stood.y) };
      })
    : []));
}

/** Roughly how far from the best spot on the target something would pass if it stood here instead, in metres. */
export function missBy({ path, at: stood }: Strike, { x, y, flip = false }: Placement, { trigger, place }: Target): number {
  const mirror = flip === (stood.flip ?? false) ? 1 : -1;
  const { min, max } = trigger.zone, best = sweetSpot(trigger, path.flies);
  let least = Infinity;
  for (const { at, velocity, energy } of path.points) {
    const p = inward({ x: x + mirror * (at.x - stood.x) - place.x, y: y + at.y - stood.y - place.y }, place);
    const outside = Math.max(min.x - p.x, p.x - max.x, min.y - p.y, p.y - max.y, 0);
    const miss = outside + 0.2 * Math.max(Math.abs(p.x - best.x), Math.abs(p.y - best.y));
    if (miss < least && strikes(trigger, path, energy, inward({ x: mirror * velocity.x, y: velocity.y }, place))) least = miss;
  }
  return least;
}

/** The best spot in a trigger's zone and, if wanted, some to either side of it. */
function spotsIn(trigger: Trigger, flies: boolean, spread: boolean): Vec[] {
  const best = sweetSpot(trigger, flies);
  if (!spread) return [best];
  const { zone: { min, max }, direction } = trigger;
  const across = direction.x === 0 ? { x: (max.x - min.x) / 2, y: 0 } : { x: 0, y: (max.y - min.y) / 2 };
  return OFF_CENTRE.map((share) => ({ x: best.x + across.x * share, y: best.y + across.y * share }));
}

const centimetres = (value: number): number => Math.round(value * 100) / 100;
