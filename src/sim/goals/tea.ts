import { DEG } from "../math.ts";
import { box } from "../parts/types.ts";
import type { GoalDef } from "./types.ts";

export const DROP = 0.038;
/** Inside of the pot, just wide enough for a row of six drops. */
const WIDE = 6 * 2 * DROP + 0.004;
const WALL = 0.04;
const TALL = 0.26;
/** The handle: a tall lever on the back of the pot. */
export const HANDLE = { x: -WIDE / 2 - WALL / 2, height: 0.85 };
/** The pivot is a little in front of the pot's middle, so it sits back on its rest until it is pushed over. */
const PIVOT = 0.03;
export const CUP = { left: 0.22, right: 0.92, floor: -1.05, rim: -0.6 };
/** Drops, out of eleven, that make a cup of tea. */
const POURED = 6;

/** A teapot that tips over its pivot and pours into a cup. Origin: the pivot. */
export const pourTea: GoalDef = {
  name: "Pour the tea",
  done: "The tea was poured",
  trigger: {
    kind: "push",
    zone: box(HANDLE.x - 0.4, HANDLE.height * 0.6, HANDLE.x - 0.03, HANDLE.height),
    direction: { x: 1, y: 0 },
    minEnergy: 0.3,
  },
  footprint: [box(-0.45, -0.15, 0.95, 1), box(-0.1, CUP.floor - 0.1, CUP.right + 0.1, 0)],
  build(b) {
    const middle = -PIVOT;
    b.fixed("wood").ball(0.04, { x: middle - WIDE / 2 + 0.03, y: -0.04 });
    b.fixed("china")
      .plank({ x: CUP.left, y: CUP.floor }, { x: CUP.right, y: CUP.floor }, 0.05)
      .box(0.04, CUP.rim - CUP.floor, { x: CUP.left, y: (CUP.rim + CUP.floor) / 2 })
      .box(0.04, CUP.rim - CUP.floor + 0.2, { x: CUP.right, y: (CUP.rim + CUP.floor) / 2 + 0.1 });

    const pot = b.body("teapot", { x: 0, y: 0 }, { material: "china", angularDamping: 0.6 })
      .box(WIDE + 2 * WALL, WALL, { x: middle, y: WALL / 2 })
      .box(WALL, TALL, { x: middle + WIDE / 2 + WALL / 2, y: WALL + TALL / 2 })
      .box(WALL, HANDLE.height, { x: middle + HANDLE.x, y: HANDLE.height / 2 });
    b.hinge(pot.id, { x: 0, y: 0 }, [-115 * DEG, 0]);

    // Six drops along the bottom and five nestled on top.
    const drops = [0, 1].flatMap((row) => Array.from({ length: 6 - row }, (_, i) => b
      .body("tea", {
        x: middle + (i - (5 - row) / 2) * 2 * DROP,
        y: WALL + DROP + row * Math.sqrt(3) * DROP,
      }, { material: "tea" })
      .ball(DROP).id));
    return {
      reached: (view) => drops.filter((id) => {
        const { x, y } = view.pose(id);
        return x > CUP.left && x < CUP.right && y > CUP.floor && y < CUP.rim;
      }).length >= POURED,
    };
  },
};
