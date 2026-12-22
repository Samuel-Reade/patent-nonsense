import type { BodyId, PartBuilder, Shaper } from "../builder.ts";
import { DEG, rotate, type Vec } from "../math.ts";

/**
 * Metres a loaded hook gives per newton, measured at the project's
 * CONTACT_FREQUENCY. Hooks are fitted this much closer, so that a latch starts
 * out bearing its load instead of lurching into place.
 */
const GIVE = 7.1e-5;

export interface LatchOptions {
  /** Middle of the face the hook holds on to. The held body needs a `tooth` behind it: the wider, the harder to let go. */
  readonly face: Vec;
  /** Direction in which the load pulls that face, away from the hinge. Radians. */
  readonly pull: number;
  /** From the hinge to the face. */
  readonly reach: number;
  /** Newtons of load. */
  readonly load: number;
  /** How far the hinge sits inside the line of the load. The further, the harder the load holds the latch shut. */
  readonly inside?: number;
  /** Lets go when turned anticlockwise (1) or clockwise (-1). */
  readonly turn?: 1 | -1;
  /** A flat arm, level with the hinge. Pressing it down unhooks the latch. */
  readonly paddle?: { readonly reach: number; readonly width: number };
  /** Kilograms of heavily damped mass, to make it slow to let go. */
  readonly sluggish?: number;
}

/**
 * A sprung hook. The load pulls straight along the arm, so it holds itself
 * shut however heavy it is, and a light touch on the side lets it go.
 */
export function addLatch(b: PartBuilder, options: LatchOptions): { id: BodyId; hinge: Vec; shape: Shaper } {
  const { pull, reach, load, turn = 1, paddle, sluggish } = options;
  const hinge = latchHinge(options);
  const at = (forward: number, across: number): Vec => rotate({ x: forward, y: across * turn }, pull);
  const shape = b.body("latch", hinge, { material: "steel", layer: "clear", ...(sluggish && { gravity: 0, damping: 3000, angularDamping: 3000 }) })
    .box(reach, 0.05, at(reach / 2, 0.045), pull, sluggish);
  if (paddle) {
    const arm = paddle.reach - paddle.width / 2;
    shape.box(arm, 0.04, { x: (-arm / 2) * turn, y: -0.03 })
      .as("wood", "mechanism").box(paddle.width, 0.06, { x: -paddle.reach * turn, y: -0.03 });
  }
  shape.as("greased", "hook").box(0.06, 0.12, at(reach + 0.03 - GIVE * load, 0.045), pull);
  const range = [0, 35 * DEG] as const;
  b.hinge(shape.id, hinge, turn === 1 ? range : [-range[1], 0], { target: -15 * DEG * turn, stiffness: 1.2, damping: 0.05 });
  return { id: shape.id, hinge, shape };
}

export function latchHinge({ face, pull, reach, turn = 1, inside = 0.015 }: Omit<LatchOptions, "load">): Vec {
  const back = rotate({ x: -reach, y: inside * turn }, pull);
  return { x: face.x + back.x, y: face.y + back.y };
}
