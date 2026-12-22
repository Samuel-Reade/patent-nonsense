import { addBalloonAndPin, pinTrigger } from "../parts/balloon.ts";
import { box } from "../parts/types.ts";
import type { GoalDef } from "./types.ts";

export const RADIUS = 0.45;

/** A big balloon with a sprung pin aimed at it. Origin: middle of the balloon. */
export const popBalloon: GoalDef = {
  name: "Pop the balloon",
  done: "The balloon popped",
  trigger: pinTrigger(RADIUS),
  footprint: [box(-RADIUS - 0.6, -0.3, 0, 0.3), box(-RADIUS - 0.05, -RADIUS - 0.05, RADIUS + 0.15, RADIUS + 0.15)],
  build(b) {
    const { skin, pops } = addBalloonAndPin(b, RADIUS, 0.2);
    return { pops, reached: (view) => view.popped(skin) };
  },
};
