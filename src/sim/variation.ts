import { createRandom, type Vec } from "./math.ts";

/**
 * How much a machine is disturbed in the sturdiness check. These sizes define
 * what "sturdy" means, so they live here and nowhere else.
 */
export const VARIATION = {
  /** Each part moves by up to this much on each axis. A tenth of a marble's radius. */
  position: 0.015,
  /** Friction and bounce are each scaled, machine-wide, by up to this fraction. */
  friction: 0.1,
  bounce: 0.1,
} as const;

export interface Variation {
  readonly friction: number;
  readonly bounce: number;
  /** Offset for the part at this index, or for the GOAL. */
  readonly offset: (index: number) => Vec;
}

export const EXACT: Variation = { friction: 1, bounce: 1, offset: () => ({ x: 0, y: 0 }) };

/**
 * One random disturbance. A part's offset depends only on the seed and its
 * index, so a machine can be disturbed the same way while still being built.
 * `strength` multiplies the standard sizes.
 */
export function randomVariation(seed: number, strength = 1): Variation {
  const random = createRandom(seed);
  const spread = (draw: () => number, size: number) => (draw() * 2 - 1) * size * strength;
  const friction = 1 + spread(random, VARIATION.friction);
  const bounce = 1 + spread(random, VARIATION.bounce);
  return {
    friction,
    bounce,
    offset(index) {
      const own = createRandom(Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(index + 3, 0x85ebca6b));
      return { x: spread(own, VARIATION.position), y: spread(own, VARIATION.position) };
    },
  };
}
