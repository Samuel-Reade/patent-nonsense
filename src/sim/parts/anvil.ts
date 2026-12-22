import { DEG } from "../math.ts";
import { addLatch, latchHinge } from "./latch.ts";
import { box, definePart } from "./types.ts";

const WIDTH = 0.42;
const LOW = -0.15;
/** Underside of the lug on top, which the hook holds. */
const LUG = 0.21;
const REACH = 0.3;
const MASS = 1.8;
/** How far it has dropped once it is certainly on its way. */
const FALL = 0.35;
const GRIP = { face: { x: 0, y: LUG }, pull: -90 * DEG, reach: REACH, turn: -1 } as const;

/**
 * An anvil hanging from a hook, between two rails. A knock on the lever above
 * swings the hook away. Origin: middle of the anvil.
 */
export const anvil = definePart<"lever">({
  name: "Anvil",
  settings: { lever: { min: 0.5, max: 0.9, step: 0.05, initial: 0.7 } },
  trigger({ lever }) {
    const { y } = latchHinge(GRIP);
    return { kind: "push", zone: box(-0.35, y + lever * 0.4, -0.05, y + lever), direction: { x: 1, y: 0 }, minEnergy: 0.5 };
  },
  output: () => ({
    mover: "anvil",
    zone: box(-0.1, -1, 0.1, -0.2),
    striker: { x: 0, y: LOW },
    mass: MASS,
    flies: true,
    directions: [{ x: 0, y: -1 }],
    energy: [5, 8],
  }),
  footprint: ({ lever }) => [box(-WIDTH / 2 - 0.1, LOW - FALL - 0.05, WIDTH / 2 + 0.1, 0.3), box(-0.2, 0.2, lever * 0.6 + 0.1, LUG + REACH + lever + 0.1)],
  build(b, { lever }) {
    for (const side of [-1, 1]) b.fixed("greased").box(0.05, 0.34, { x: side * (WIDTH / 2 + 0.029), y: 0 });
    const { id } = b.body("anvil", { x: 0, y: 0 }, { material: "iron", fast: true })
      .box(WIDTH, 0.1, { x: 0, y: 0.1 }).box(0.22, 0.1).box(WIDTH, 0.08, { x: 0, y: LOW + 0.04 })
      .as("greased", "clear").box(0.05, 0.12, { x: 0, y: 0.18 })
      .as("greased", "tooth").box(0.1, 0.06, { x: 0, y: LUG + 0.03 });
    const { shape } = addLatch(b, { ...GRIP, load: MASS * 9.81 });
    shape.as("wood", "mechanism").box(0.06, lever, { x: 0, y: lever / 2 }).box(0.1, lever * 0.3, { x: 0, y: lever * 0.8 });
    return { fired: (view) => view.pose(id).y < -FALL };
  },
});
