import type { Vec } from "../math.ts";
import { box, definePart } from "./types.ts";

export const MARBLE_RADIUS = 0.15;
/** Half-width and depth of the dimple the marble waits in. Short enough for a falling domino to push it clear. */
const DIMPLE = 0.12;
const DEPTH = 0.01;
/** At a turn: the gap the marble falls through, and how far below the next ramp starts. */
const GAP = 0.42;
const STEP = 0.46;

/**
 * A marble waiting in a dimple at the top of a ramp, which can double back on
 * itself. Origin: bottom of the dimple.
 */
export const marble = definePart<"run" | "drop" | "flights">({
  name: "Marble and ramp",
  settings: {
    run: { min: 1.2, max: 4, step: 0.1, initial: 2.4 },
    /** Metres each flight descends. */
    drop: { min: 0.4, max: 1.2, step: 0.05, initial: 0.6 },
    flights: { min: 1, max: 3, step: 1, initial: 1 },
  },
  trigger: () => ({
    kind: "push",
    zone: box(-0.35, 0.05, -0.1, 0.3),
    direction: { x: 1, y: 0 },
    minEnergy: 0.45,
  }),
  output: ({ run, drop, flights }) => {
    const { exit, way } = course(run, drop, flights);
    return {
      mover: "marble",
      zone: box(Math.min(exit.x, exit.x + way * 0.4), exit.y - 0.1, Math.max(exit.x, exit.x + way * 0.4), exit.y + 0.35),
      striker: { x: 0, y: 0 },
      mass: 0.56,
      flies: true,
      directions: [{ x: way, y: 0 }, { x: 0, y: -1 }],
      // Potential energy of the last flight, less rolling and bouncing losses.
      energy: [1.2, 8],
    };
  },
  footprint: ({ run, drop, flights }) => {
    const { exit } = course(run, drop, flights);
    const side = flights > 1 ? GAP + 0.1 : 0;
    return [box(-Math.max(MARBLE_RADIUS + 0.05, flights > 2 ? side : 0), exit.y - 0.1, run + Math.max(MARBLE_RADIUS, side), 2 * MARBLE_RADIUS + 0.2)];
  },
  build(b, { run, drop, flights }) {
    const { exit, way, ramps, walls } = course(run, drop, flights);
    const board = b.fixed()
      .plank({ x: -DIMPLE, y: DEPTH }, { x: 0, y: 0 })
      .plank({ x: 0, y: 0 }, { x: DIMPLE, y: DEPTH });
    for (const [high, low] of ramps) board.plank(high, low);
    for (const wall of walls) board.box(0.06, STEP + 0.4, wall);

    // Resting height of a ball touching both sides of the dimple.
    const y = (MARBLE_RADIUS * Math.sqrt(DIMPLE * DIMPLE + DEPTH * DEPTH)) / DIMPLE;
    const { id } = b.body("marble", { x: 0, y }, { material: "steel", fast: true }).ball(MARBLE_RADIUS);
    // Done once it has rolled off the end of the last flight.
    return {
      fired(view) {
        const p = view.pose(id);
        return (p.x - exit.x) * way > 0 && p.y < exit.y + 2 * MARBLE_RADIUS;
      },
    };
  },
});

/** The ramps from top to bottom, the walls at each turn, and where and which way the marble leaves. */
function course(run: number, drop: number, flights: number) {
  const ramps: [Vec, Vec][] = [];
  const walls: Vec[] = [];
  let top = DEPTH, way = 1;
  for (let i = 0; i < flights; i++) {
    const low = { x: way > 0 ? run : 0, y: (i === 0 ? 0 : top) - drop };
    const high = i === 0 ? { x: DIMPLE, y: DEPTH } : { x: way > 0 ? -GAP : run + GAP, y: top };
    ramps.push([high, low]);
    if (i === flights - 1) break;
    walls.push({ x: low.x + way * (GAP + 0.03), y: low.y - STEP / 2 + 0.1 });
    top = low.y - STEP;
    way = -way;
  }
  return { ramps, walls, way, exit: ramps.at(-1)![1] };
}
