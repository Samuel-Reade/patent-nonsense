import { box } from "../parts/types.ts";
import type { GoalDef } from "./types.ts";

/**
 * How hard the bell must be struck, in newtons over one physics step. A marble
 * arriving at about 0.7 m/s manages it; one merely leaning on the bell gives 6.
 */
export const RING_FORCE = 45;

/** A bell on a hanger. Origin: the hanger. */
export const bell: GoalDef = {
  name: "Ring the bell",
  done: "The bell rang",
  trigger: {
    kind: "push",
    zone: box(-0.7, -0.8, -0.3, -0.2),
    direction: { x: 1, y: 0 },
    minEnergy: 0.3,
  },
  footprint: [box(-0.75, -1, 0.75, 0.1)],
  build(b) {
    const { id } = b.body("bell", { x: 0, y: 0 }, { material: "bronze", angularDamping: 0.8 })
      .poly({ x: -0.2, y: -0.1 }, { x: 0.2, y: -0.1 }, { x: 0.32, y: -0.65 }, { x: -0.32, y: -0.65 })
      .poly({ x: -0.32, y: -0.65 }, { x: 0.32, y: -0.65 }, { x: 0.46, y: -0.86 }, { x: -0.46, y: -0.86 });
    b.hinge(id, { x: 0, y: 0 });
    return {
      sensitive: [{ body: id, newtons: RING_FORCE }],
      reached: (_, blows) => blows.some((blow) => blow.body === id && blow.newtons >= RING_FORCE),
    };
  },
};
