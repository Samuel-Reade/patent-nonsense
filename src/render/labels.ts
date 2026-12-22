import type { BodyInfo } from "../sim/builder.ts";
import { boxContains, outlinesTouch, placeBox, restingOutlines } from "../sim/geometry.ts";
import type { Machine } from "../sim/machine.ts";
import { DEG, length, rotate, type Vec } from "../sim/math.ts";
import { GOALS } from "../sim/goals/index.ts";
import { completeSettings, PARTS } from "../sim/parts/index.ts";
import type { PartDef } from "../sim/parts/types.ts";
import { PART_ART } from "./art/index.ts";

/** A letter beside a part, with a line leading to it. */
export interface Label { readonly part: number; readonly letter: string; readonly at: Vec; readonly to: Vec }

export const letterOf = (part: number): string => String.fromCharCode(65 + part);

/** Clear space a letter needs around its middle, in metres. */
const ROOM = 0.3;
const DISTANCES = [0.55, 0.7, 0.9, 1.15, 1.45];
const WAYS = 24;

/** Finds each letter a spot near its part, off everything solid and away from the other letters. */
export function placeLabels(machine: Pick<Machine, "parts"> & Partial<Machine>, bodies: readonly BodyInfo[]): Label[] {
  const solid = bodies.flatMap((body) => restingOutlines(body));
  const { goal } = machine;
  // Everything a part takes up when it moves. A letter may stand here if it must.
  const areas = machine.parts.flatMap((placed) => {
    const def: PartDef = PARTS[placed.type];
    return def.footprint(completeSettings(placed.type, placed.settings)).map((box) => placeBox(box, placed));
  });
  if (goal) areas.push(...GOALS[goal.type].footprint.map((box) => placeBox(box, goal)));
  const labels: Label[] = [];
  machine.parts.forEach((placed, part) => {
    const to = pointedAt(placed);
    let best: Vec | undefined, least = Infinity;
    for (const [ring, distance] of DISTANCES.entries()) {
      for (let i = 0; i < WAYS; i++) {
        const u = rotate({ x: 0, y: 1 }, (i / WAYS) * 2 * Math.PI);
        const at = { x: to.x + u.x * distance, y: to.y + u.y * distance };
        const spot = { points: [at], radius: ROOM };
        const cost = solid.filter((outline) => outlinesTouch(spot, outline, 0)).length * 8
          + labels.filter((l) => length({ x: l.at.x - at.x, y: l.at.y - at.y }) < 2 * ROOM + 0.1).length * 30
          + areas.filter((area) => boxContains(area, at, ROOM * 0.8)).length * 3
          + ring + (1 - u.y) * 0.6;
        if (cost < least) [best, least] = [at, cost];
      }
    }
    labels.push({ part, letter: letterOf(part), at: best!, to });
  });
  return labels;
}

function pointedAt(placed: Machine["parts"][number]): Vec {
  const own = PART_ART[placed.type].label?.(completeSettings(placed.type, placed.settings)) ?? { x: 0, y: 0 };
  const p = rotate({ x: placed.flip ? -own.x : own.x, y: own.y }, (placed.tilt ?? 0) * DEG);
  return { x: placed.x + p.x, y: placed.y + p.y };
}

