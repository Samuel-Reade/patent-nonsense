import type { Vec } from "../../sim/math.ts";
import { circle, corners, FINE, polygon } from "../ink.ts";
import { shelves } from "./kit.ts";
import { art } from "./types.ts";

/** Where the spots go for each number, in thirds of half a tile. */
const SPOTS: readonly (readonly Vec[])[] = [
  [], [[0, 0]], [[-1, 1], [1, -1]], [[-1, 1], [0, 0], [1, -1]], [[-1, 1], [1, 1], [-1, -1], [1, -1]],
  [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]], [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]],
].map((spots) => spots.map(([x, y]) => ({ x: x!, y: y! })));

export const dominoes = art<"count" | "spacing">({
  bodies: {
    frame: (ink, { shapes }) => shelves(ink, shapes),
    domino(ink, { shapes, number }) {
      const [tile] = shapes;
      if (tile?.kind !== "poly") return;
      ink.shape(polygon(tile.points), "bare").stroke({ x: -0.045, y: 0 }, { x: 0.045, y: 0 });
      ink.hatch(corners(0.03, -0.33, 0.056, 0.33), 65, 0.03);
      const halves = [[number % 7, 0.17], [(number * 3 + 2) % 7, -0.17]] as const;
      ink.solid(halves.flatMap(([value, y]) => SPOTS[value]!.map((p) => circle({ x: p.x * 0.026 - 0.006, y: y + p.y * 0.07 }, 0.012))).join(""));
      ink.trace(polygon(corners(-0.05, -0.34, 0.05, 0.34)), FINE);
    },
  },
  label: ({ count, spacing }) => ({ x: ((count - 1) * spacing) / 2, y: -0.05 }),
});
