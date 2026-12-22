import { MATERIALS } from "../constants.ts";
import { box, definePart } from "./types.ts";

const WIDTH = 0.8;
const DEPTH = 0.5;
const WALL = 0.05;
/** Where the counterweight hangs, relative to the bucket. */
const ACROSS = 0.95;
/** An arm on the other side, which does the pushing well clear of anything falling past the bucket. */
const ARM = { reach: 0.95, y: -0.3, foot: -DEPTH - 0.12 };

/** Rope: a stiff spring that can pull but never push. */
const STIFFNESS = 5000;
const DAMPING = 90;

/**
 * A bucket held up by a slightly heavier counterweight, over a pulley. Anything
 * heavy enough landing inside tips the balance and the bucket sinks. Both run
 * in vertical guides, and an arm on the bucket presses on whatever is next. Origin: middle of the bucket's rim.
 */
export const bucket = definePart<"travel" | "counterweight">({
  name: "Bucket and pulley",
  settings: {
    travel: { min: 0.8, max: 2, step: 0.1, initial: 1.2 },
    /** Kilograms. The bucket itself weighs 0.6. */
    counterweight: { min: 0.7, max: 0.95, step: 0.05, initial: 0.8 },
  },
  trigger: ({ counterweight }) => ({
    kind: "load",
    zone: box(-WIDTH / 2 + 0.1, 0, WIDTH / 2 - 0.1, 0.4),
    direction: { x: 0, y: -1 },
    minEnergy: 0.1,
    minMass: counterweight - 0.6 + 0.08,
  }),
  output: ({ travel }) => ({
    mover: "bucket",
    zone: box(-WIDTH / 2, -travel - DEPTH, WIDTH / 2, -travel * 0.5),
    striker: { x: -ARM.reach, y: ARM.foot },
    mass: 1.1,
    flies: false,
    directions: [{ x: 0, y: -1 }],
    energy: [0.05, 5],
  }),
  footprint: ({ travel }) => [
    box(-WIDTH / 2 - 0.05, -travel - DEPTH - 0.1, ACROSS + 0.25, 0.9),
    box(-ARM.reach - 0.1, -travel + ARM.foot - 0.05, -WIDTH / 2, 0),
  ],
  build(b, { travel, counterweight }) {
    const floor = -DEPTH + WALL / 2;
    const pail = b.body("bucket", { x: 0, y: 0 }, { material: "tin" })
      .box(WIDTH - 0.2, WALL, { x: 0, y: floor })
      .poly({ x: -WIDTH / 2, y: 0 }, { x: -WIDTH / 2 + WALL, y: 0 }, { x: -WIDTH / 2 + 0.1 + WALL, y: -DEPTH }, { x: -WIDTH / 2 + 0.1, y: -DEPTH })
      .poly({ x: WIDTH / 2, y: 0 }, { x: WIDTH / 2 - WALL, y: 0 }, { x: WIDTH / 2 - 0.1 - WALL, y: -DEPTH }, { x: WIDTH / 2 - 0.1, y: -DEPTH });
    // Lined, so that whatever lands stays put and the bucket sinks steadily.
    pail.as("felt").box(WIDTH - 0.2 - 2 * WALL, 0.04, { x: 0, y: floor + WALL / 2 + 0.02 });
    const arm = ARM.reach - WIDTH / 2 + 0.07;
    pail.as("wood").box(arm, 0.05, { x: -ARM.reach + arm / 2, y: ARM.y }, 0, 0.01)
      .box(0.05, ARM.y - ARM.foot, { x: -ARM.reach, y: (ARM.y + ARM.foot) / 2 }, 0, 0.01);
    const weightAt = { x: ACROSS, y: -travel };
    const size = Math.sqrt(counterweight / MATERIALS.tin.density);
    const weight = b.body("counterweight", weightAt, { material: "tin", layer: "mechanism" }).box(size, size);
    b.slider(pail.id, { x: 0, y: 0 }, { x: 0, y: 1 }, [-travel, 0.05]);
    b.slider(weight.id, weightAt, { x: 0, y: 1 }, [0, travel + 0.05]);
    const pulley = { x: ACROSS / 2, y: 0.8 };
    b.string(pail.id, { x: 0, y: 0 }, b.frame, pulley);
    b.string(weight.id, { x: 0, y: size / 2 }, b.frame, pulley);
    return {
      fired: (view) => view.pose(pail.id).y < -travel * 0.5,
      forces(view) {
        const stretch = -view.pose(pail.id).y - (view.pose(weight.id).y + travel);
        const rate = -view.velocity(pail.id).y - view.velocity(weight.id).y;
        const tension = stretch > 0 ? Math.max(0, STIFFNESS * stretch + DAMPING * rate) : 0;
        const pull = { x: 0, y: tension };
        return [[pail.id, pull], [weight.id, pull]];
      },
    };
  },
});
