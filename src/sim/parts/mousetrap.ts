import { DEG } from "../math.ts";
import { addLatch, latchHinge } from "./latch.ts";
import { box, definePart } from "./types.ts";

const THICK = 0.06;
const PAD = { reach: 0.45, width: 0.5 };
const REACH = 0.25;
/** Degrees the bar is wound back from where its spring would like it. */
const WOUND = 150;
const grip = (bar: number) => ({ face: { x: -bar, y: THICK / 2 }, pull: 90 * DEG, reach: REACH });

/**
 * A sprung bar held down by a catch. Anything landing on the pad lets it go,
 * and it snaps over to the other side. Origin: the bar's hinge.
 */
export const mousetrap = definePart<"bar" | "snap">({
  name: "Mousetrap",
  settings: {
    bar: { min: 0.45, max: 0.75, step: 0.05, initial: 0.6 },
    /** Newton-metres the spring pushes with for each radian it is wound. */
    snap: { min: 0.8, max: 2, step: 0.1, initial: 1.2 },
  },
  trigger({ bar }) {
    const hinge = latchHinge(grip(bar)), x = hinge.x - PAD.reach;
    return { kind: "drop", zone: box(x - PAD.width / 2, hinge.y, x + PAD.width / 2, hinge.y + 0.5), direction: { x: 0, y: -1 }, minEnergy: 0.15 };
  },
  output: ({ bar }) => ({
    mover: "bar",
    zone: box(-bar * 0.35, bar * 0.2, bar * 0.5, bar * 0.6),
    striker: { x: -bar, y: 0 },
    mass: 0.3,
    flies: false,
    directions: [{ x: 1, y: 0 }, { x: 0.8, y: -0.6 }, { x: 0, y: -1 }],
    energy: [0.4, 4.5],
  }),
  footprint: ({ bar }) => [
    box(-bar - 0.1, -0.35, bar + 0.1, bar + 0.1),
    box(-bar - PAD.reach - PAD.width / 2 - 0.05, -0.6, -bar, -0.1),
  ],
  build(b, { bar, snap }) {
    const { id } = b.body("bar", { x: 0, y: 0 }, { material: "steel" })
      .box(bar, THICK, { x: -bar / 2, y: 0 })
      .as("greased", "tooth").box(0.07, THICK, { x: -bar, y: 0 });
    b.hinge(id, { x: 0, y: 0 }, [-170 * DEG, 0], { target: -WOUND * DEG, stiffness: snap, damping: 0.01 });
    // What the spring lifts the tip with, less the weight of the bar.
    addLatch(b, { ...grip(bar), load: (snap * WOUND * DEG) / bar - bar * THICK * 8 * 9.81 * 0.5, paddle: PAD });
    return { fired: (view) => view.pose(id).angle < -60 * DEG };
  },
});
