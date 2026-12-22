import { DEG, length, rotate, type Vec } from "../math.ts";
import { box, definePart } from "./types.ts";

const CARGO = 0.13;
const THICK = 0.08;
const LINING = 0.02;
/** Resting tilt of the arm that gets hit. */
const INPUT_UP = 22 * DEG;

/**
 * A bent seesaw with a ball in a cradle at its low end. Something landing on the
 * raised end throws the ball up and away. Origin: the pivot.
 */
export const seesaw = definePart<"input" | "throw" | "sweep" | "bend">({
  name: "Seesaw",
  settings: {
    input: { min: 0.55, max: 0.8, step: 0.05, initial: 0.6 },
    throw: { min: 0.9, max: 1.25, step: 0.05, initial: 1.2 },
    sweep: { min: 30, max: 42, step: 1, initial: 34 },
    /** Degrees the cradle hangs below level. The steeper it hangs, the flatter the throw. */
    bend: { min: 52, max: 72, step: 2, initial: 62 },
  },
  trigger: ({ input }) => ({
    kind: "drop",
    zone: box(-input - 0.1, input * 0.37 + 0.05, -input + 0.25, input * 0.4 + 0.5),
    direction: { x: 0, y: -1 },
    minEnergy: 6,
    minMass: 0.5,
  }),
  output({ throw: arm, sweep, bend }) {
    const lob = rotate({ x: 0, y: 1 }, (sweep - bend) * DEG);
    return {
      mover: "ball",
      zone: box(arm * 0.3, -arm, arm + 0.6, arm),
      striker: { x: 0, y: 0 },
      mass: 0.21,
      flies: true,
      // Up, level at the top of its arc, and down again.
      directions: [lob, { x: 1, y: 0 }, { x: lob.x, y: -lob.y }],
      energy: [0.2, 6],
    };
  },
  footprint: ({ input, throw: arm }) => [
    box(-input - 0.15, -input * 0.4 - 0.15, 0.1, input * 0.5 + 0.25),
    box(-0.1, -arm - 0.25, arm + 0.3, 0.3),
  ],
  build(b, { input, throw: arm, sweep, bend }) {
    const along = (angle: number, distance: number, above = 0): Vec => {
      const u = rotate({ x: 1, y: 0 }, angle);
      return { x: u.x * distance - u.y * above, y: u.y * distance + u.x * above };
    };
    const low = -bend * DEG;
    // The input arm points left, so its frame is measured from the rightward direction.
    const high = -INPUT_UP;
    const plank = b.body("plank", { x: 0, y: 0 }, { material: "wood" })
      .box(input, THICK, along(high, -input / 2), high)
      .box(0.28, THICK, along(high, -input + 0.05, 0.04), high)
      .box(arm, THICK, along(low, arm / 2), low)
      .box(THICK, 0.26, along(low, arm - THICK / 2, 0.13 + THICK / 2), low);
    // The cradle is lined so the ball is carried to the end of the swing, not batted off the start of it.
    plank.as("felt")
      .box(0.34, LINING, along(low, arm - THICK - 0.17, (THICK + LINING) / 2), low)
      .box(LINING, 0.2, along(low, arm - THICK - LINING / 2, 0.1 + THICK / 2), low);
    b.hinge(plank.id, { x: 0, y: 0 }, [0, sweep * DEG]);
    const seat = along(low, arm - THICK - LINING - CARGO, THICK / 2 + LINING + CARGO);
    const ball = b.body("ball", seat, { material: "rubber", fast: true }).ball(CARGO);
    return {
      // Done once the ball has left the cradle.
      fired(view) {
        const p = view.pose(ball.id);
        const cradle = rotate(seat, view.pose(plank.id).angle);
        return length({ x: p.x - cradle.x, y: p.y - cradle.y }) > 0.2;
      },
    };
  },
});
