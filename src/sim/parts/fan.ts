import { DEG, rotate } from "../math.ts";
import { box, definePart, type PartView } from "./types.ts";

/** The switch: a top-heavy lever that leans back, and falls onto its contact once pushed upright. */
export const SWITCH = { x: -0.75, y: -0.05, length: 0.6, lean: 8 * DEG, throw: 45 * DEG };
export const WHEEL = 0.08;
/** The track climbs a little, so the cart waits against the fan. */
export const CLIMB = 0.026;
const CART = { x: 0.312, y: WHEEL };

/**
 * A fan and a cart with a sail. Knocking the switch over turns the fan on, and
 * its wind pushes the cart off the end of the track. The wind is a force on the
 * sail that fades with distance. Origin: the start of the track.
 */
export const fan = definePart<"run" | "power">({
  name: "Fan and sail cart",
  settings: {
    run: { min: 1.6, max: 3.6, step: 0.2, initial: 2.4 },
    /** Newtons on the sail right in front of the fan. */
    power: { min: 2.5, max: 6, step: 0.5, initial: 4 },
  },
  trigger: () => ({
    kind: "push",
    zone: box(SWITCH.x - 0.45, SWITCH.y + SWITCH.length * 0.5, SWITCH.x - 0.05, SWITCH.y + SWITCH.length),
    direction: { x: 1, y: 0 },
    minEnergy: 0.1,
  }),
  output: ({ run }) => ({
    mover: "cart",
    zone: box(run - 0.1, run * CLIMB - 0.1, run + 0.3, run * CLIMB + 0.5),
    striker: { x: 0.26, y: 0.08 },
    mass: 0.5,
    flies: true,
    directions: [{ x: 1, y: 0 }, { x: 0, y: -1 }],
    energy: [2, 12],
  }),
  footprint: ({ run }) => [
    box(SWITCH.x - 0.35, -0.2, 0, SWITCH.length + 0.2),
    box(-0.1, -0.15, run + 0.3, run * CLIMB + 0.95),
  ],
  build(b, { run, power }) {
    b.fixed().plank({ x: 0, y: 0 }, { x: run, y: run * CLIMB });
    b.fixed("tin").box(0.06, 0.8, { x: 0.02, y: 0.4 });

    const lean = (x: number, y: number) => rotate({ x, y }, SWITCH.lean);
    b.fixed("wood").ball(0.05, { x: SWITCH.x + lean(-0.08, 0.25).x, y: SWITCH.y + lean(-0.08, 0.25).y });
    const lever = b.body("switch", SWITCH, { material: "wood", angularDamping: 0.5 })
      .box(0.06, SWITCH.length, lean(0, SWITCH.length / 2), SWITCH.lean)
      .as("steel").ball(0.07, lean(0, SWITCH.length));
    b.hinge(lever.id, SWITCH, [-SWITCH.throw, 0.02]);

    const cart = b.body("cart", CART, { material: "greased", fast: true })
      .ball(WHEEL, { x: -0.17, y: 0 }).ball(WHEEL, { x: 0.17, y: 0 })
      .as("tin").box(0.52, 0.08, { x: 0, y: 0.08 })
      .as("wood").box(0.03, 0.55, { x: 0, y: 0.38 })
      .as("paper").poly({ x: 0.015, y: 0.2 }, { x: 0.08, y: 0.3 }, { x: 0.08, y: 0.55 }, { x: 0.015, y: 0.65 });
    const running = (view: PartView) => view.pose(lever.id).angle < -0.8 * SWITCH.throw;
    return {
      running,
      fired: (view) => view.pose(cart.id).x > run,
      forces(view) {
        const away = Math.max(0, view.pose(cart.id).x) / 2;
        return [[cart.id, { x: running(view) ? power / (1 + away * away) : 0, y: 0 }]];
      },
    };
  },
});
