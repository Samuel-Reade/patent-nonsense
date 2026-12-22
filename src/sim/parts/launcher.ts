import { DEG, rotate, type Vec } from "../math.ts";
import { addLatch, latchHinge } from "./latch.ts";
import { box, definePart } from "./types.ts";

const BALL = 0.13;
export const BORE = BALL + 0.012;
const WALL = 0.05;
const BARREL = 0.95;
const STROKE = 0.4;
const PISTON = 0.12;
/** Distance from the latch hinge to its hook, and from the hinge to the middle of the paddle. */
const HOOK_REACH = 0.42;
const PADDLE_REACH = 0.52;
const PADDLE_WIDTH = 0.7;

/**
 * A ball sitting on a squashed spring, held by a sprung latch. Pressing the
 * paddle unhooks the latch. Origin: the bottom of the barrel's bore.
 */
export const launcher = definePart<"elevation" | "stiffness">({
  name: "Spring launcher",
  settings: {
    elevation: { min: 50, max: 85, step: 1, initial: 65 },
    /** Spring stiffness in newtons per metre. Stored energy is half of this times stroke squared. */
    stiffness: { min: 80, max: 300, step: 10, initial: 110 },
  },
  trigger: ({ elevation, stiffness }) => {
    const p = layout(elevation).paddle;
    return {
      kind: "drop",
      zone: box(p.x - PADDLE_WIDTH / 2, p.y, p.x + PADDLE_WIDTH / 2, p.y + 0.5),
      direction: { x: 0, y: -1 },
      // The harder the spring presses on the hook, the more work it takes to pull free.
      // The weakest hits that always worked, measured over the settings range, plus a fifth.
      minEnergy: 0.22 + stiffness * 0.0033,
    };
  },
  output: ({ elevation }) => {
    const { axis } = layout(elevation);
    const muzzle = { x: axis.x * BARREL, y: axis.y * BARREL };
    return {
      mover: "ball",
      zone: box(muzzle.x - 0.4, muzzle.y - 0.5, muzzle.x + 0.4, muzzle.y + 0.4),
      striker: { x: 0, y: 0 },
      mass: 0.3,
      flies: true,
      directions: [axis, { x: 1, y: 0 }, { x: 0, y: -1 }],
      energy: [2.2, 17],
    };
  },
  footprint: ({ elevation }) => {
    const { axis, hinge, paddle } = layout(elevation);
    return [
      box(paddle.x - PADDLE_WIDTH / 2 - 0.05, paddle.y - 0.5, hinge.x, paddle.y + 0.1),
      box(hinge.x - 0.3, hinge.y - 0.1, axis.x * BARREL + 0.3, axis.y * BARREL + 0.3),
    ];
  },
  build(b, { elevation, stiffness }) {
    const { angle, axis, left } = layout(elevation);
    const at = (forward: number, across: number): Vec => ({
      x: axis.x * forward + left.x * across, y: axis.y * forward + left.y * across,
    });

    b.fixed("greased")
      .box(BARREL, WALL, at(BARREL / 2, BORE + WALL / 2), angle)
      .box(BARREL, WALL, at(BARREL / 2, -BORE - WALL / 2), angle)
      .box(WALL, 2 * (BORE + WALL), at(-WALL / 2, 0), angle);

    const home = at(PISTON / 2 + 0.02, 0);
    // The tooth is on the centre line, in front of the barrel, so the latch's grip cannot twist the piston.
    const piston = b.body("piston", home, { material: "greased", squeezed: true })
      .box(PISTON, 2 * BORE - 0.01, undefined, angle)
      .as("greased", "tooth")
      .box(PISTON, 0.1, undefined, angle);
    b.slider(piston.id, home, axis, [0, STROKE], { target: STROKE, stiffness, damping: 0.4 });

    addLatch(b, { ...catchOf(elevation), load: stiffness * STROKE, paddle: { reach: PADDLE_REACH, width: PADDLE_WIDTH } });

    const ball = b.body("ball", at(PISTON + 0.02 + BALL, BALL - BORE), { material: "clay", fast: true }).ball(BALL);
    return {
      // Done once the ball has left the barrel.
      fired(view) {
        const p = view.pose(ball.id);
        return p.x * axis.x + p.y * axis.y > BARREL;
      },
    };
  },
});

/** The latch sits behind the breech and holds the front of the piston. */
const catchOf = (elevation: number) =>
  ({ face: rotate({ x: PISTON + 0.02, y: 0 }, elevation * DEG), pull: elevation * DEG, reach: HOOK_REACH });

function layout(elevation: number) {
  const angle = elevation * DEG;
  const axis = rotate({ x: 1, y: 0 }, angle);
  const left = { x: -axis.y, y: axis.x };
  const hinge = latchHinge(catchOf(elevation));
  const paddle = { x: hinge.x - PADDLE_REACH, y: hinge.y };
  return { angle, axis, left, hinge, paddle };
}
