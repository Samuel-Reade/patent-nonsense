import { DEG } from "../math.ts";
import { addLatch, latchHinge } from "../parts/latch.ts";
import { box } from "../parts/types.ts";
import type { GoalDef } from "./types.ts";

const FISH = { length: 0.42, mass: 0.35 };
const PADDLE = { reach: 0.52, width: 0.6 };
const GRIP = { face: { x: 0, y: 0 }, pull: -90 * DEG, reach: 0.3 } as const;
export const BOWL = { half: 0.36, floor: -1.25, rim: -1 };

/** A fish on a hook over a cat's bowl. Pressing the paddle lets it go. Origin: the hook. */
export const feedCat: GoalDef = {
  name: "Feed the cat",
  done: "Dinner landed in the bowl",
  trigger: {
    kind: "drop",
    zone: box(latchHinge(GRIP).x - PADDLE.reach - PADDLE.width / 2, latchHinge(GRIP).y, latchHinge(GRIP).x - PADDLE.reach + PADDLE.width / 2, latchHinge(GRIP).y + 0.5),
    direction: { x: 0, y: -1 },
    minEnergy: 0.3,
  },
  footprint: [box(-0.9, -0.3, 0.3, 0.4), box(-0.5, BOWL.floor - 0.1, 1.1, 0)],
  build(b) {
    b.fixed("china")
      .plank({ x: -BOWL.half, y: BOWL.floor }, { x: BOWL.half, y: BOWL.floor }, 0.05)
      .plank({ x: -BOWL.half - 0.1, y: BOWL.rim }, { x: -BOWL.half, y: BOWL.floor }, 0.05)
      .plank({ x: BOWL.half, y: BOWL.floor }, { x: BOWL.half + 0.1, y: BOWL.rim }, 0.05);
    // Hangs by its tail, between two guides that keep it from sliding off sideways.
    for (const side of [-1, 1]) b.fixed("greased").box(0.03, 0.26, { x: side * 0.093, y: -0.08 });
    const { length } = FISH;
    const fish = b.body("fish", { x: 0, y: 0 }, { material: "fish", angularDamping: 0.5 })
      .poly({ x: 0, y: -0.12 }, { x: 0.075, y: -0.25 }, { x: 0.05, y: -length }, { x: -0.05, y: -length }, { x: -0.075, y: -0.25 })
      .poly({ x: -0.07, y: -0.04 }, { x: 0.07, y: -0.04 }, { x: 0, y: -0.14 })
      .as("greased", "tooth").box(0.13, 0.06, { x: 0, y: 0.03 });
    addLatch(b, { ...GRIP, load: FISH.mass * 9.81, paddle: PADDLE });
    return {
      reached: (view) => {
        const { x, y } = view.pose(fish.id);
        return Math.abs(x) < BOWL.half + 0.1 && y < BOWL.floor + length + 0.05;
      },
    };
  },
};
