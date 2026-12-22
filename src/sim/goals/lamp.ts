import { box } from "../parts/types.ts";
import type { GoalDef } from "./types.ts";

const WIDTH = 0.6;
/** How far the button can go down, and how far it must to switch the lamp on. */
const TRAVEL = 0.12;
const CLICK = 0.08;

/** A lamp with a big sprung button. Origin: middle of the button's top. */
export const lightLamp: GoalDef = {
  name: "Turn on the lamp",
  done: "The lamp came on",
  trigger: {
    kind: "drop",
    zone: box(-WIDTH / 2, 0, WIDTH / 2, 0.5),
    direction: { x: 0, y: -1 },
    minEnergy: 0.8,
  },
  footprint: [box(-WIDTH / 2 - 0.1, -0.4, 1, 0.1), box(0.45, -0.4, 1, 1)],
  build(b) {
    b.fixed("tin").box(0.05, 0.3, { x: -WIDTH / 2 - 0.05, y: -0.2 }).box(0.05, 0.3, { x: WIDTH / 2 + 0.05, y: -0.2 })
      .plank({ x: -WIDTH / 2 - 0.075, y: -0.3 }, { x: 0.9, y: -0.3 }, 0.06)
      .box(0.05, 1, { x: 0.75, y: 0.2 }).ball(0.14, { x: 0.75, y: 0.8 });
    const middle = { x: 0, y: -0.04 };
    const button = b.body("button", middle, { material: "rubber", layer: "mechanism" }).box(WIDTH, 0.08);
    b.slider(button.id, middle, { x: 0, y: 1 }, [-TRAVEL, 0], { target: 0.08, stiffness: 45, damping: 1 });
    return { reached: (view) => view.pose(button.id).y < middle.y - CLICK };
  },
};
