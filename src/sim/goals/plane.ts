import { DEG, length, rotate, type Vec } from "../math.ts";
import { addLatch, latchHinge } from "../parts/latch.ts";
import { box } from "../parts/types.ts";
import type { GoalDef } from "./types.ts";

export const CLIMB = 14 * DEG;
export const RAIL = 0.75;
const STROKE = 0.45;
const STIFFNESS = 14;
export const SLED = 0.1;
const PADDLE = { reach: 0.52, width: 0.6 };
export const PLANE = { length: 0.5, mass: 0.04 };
/** Metres from the start of the rail that count as a flight. */
const FLIGHT = 3.4;
/** Newtons per (m/s)² of lift, at right angles to the flight, and of drag, against it. */
const LIFT = 0.011;
const DRAG = 0.0012;

export const along = (forward: number, above = 0): Vec => rotate({ x: forward, y: above }, CLIMB);
const GRIP = { face: along(SLED), pull: CLIMB, reach: 0.35 };
const hinge = latchHinge(GRIP);

/**
 * A paper plane on a sprung sled. Pressing the paddle lets the sled go. In the
 * air the plane is carried by lift and drag worked out from its speed. Origin:
 * the back of the rail.
 */
export const launchPlane: GoalDef = {
  name: "Launch the paper plane",
  done: "The plane took off",
  trigger: {
    kind: "drop",
    zone: box(hinge.x - PADDLE.reach - PADDLE.width / 2, hinge.y, hinge.x - PADDLE.reach + PADDLE.width / 2, hinge.y + 0.5),
    direction: { x: 0, y: -1 },
    minEnergy: 0.3,
  },
  footprint: [box(-1.3, -0.45, 0, 0.1), box(-0.1, -0.2, FLIGHT + 0.4, 1.7)],
  build(b) {
    b.fixed("greased").plank(along(0, -0.07), along(RAIL, -0.07), 0.05);
    const home = along(SLED / 2);
    const sled = b.body("sled", home, { material: "greased" }).box(SLED, 0.12, undefined, CLIMB)
      .as("greased", "tooth").box(SLED, 0.1, undefined, CLIMB);
    b.slider(sled.id, home, along(1), [0, STROKE], { target: STROKE, stiffness: STIFFNESS, damping: 0.1 });
    addLatch(b, { ...GRIP, load: STIFFNESS * STROKE, paddle: PADDLE });

    const nose = PLANE.length / 2;
    const plane = b.body("plane", along(SLED + 0.002 + nose, 0), { material: "paper", angularDamping: 6, fast: true })
      .poly(along(-nose, 0.06), along(-nose, -0.069), along(nose, -0.069), along(nose, -0.05));
    return {
      forces(view) {
        const v = view.velocity(plane.id), speed = length(v);
        return [[plane.id, { x: (-v.y * LIFT - v.x * DRAG) * speed, y: (v.x * LIFT - v.y * DRAG) * speed }]];
      },
      reached: (view) => view.pose(plane.id).x > FLIGHT,
    };
  },
};
