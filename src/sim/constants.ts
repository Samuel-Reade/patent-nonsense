/** Bump when anything here, in a part, or in the engine version changes how machines behave. */
export const PHYSICS_VERSION = 1;

/** Fixed step. Rendering interpolates between steps and never feeds back into the simulation. */
export const TICKS_PER_SECOND = 120;
export const DT = 1 / TICKS_PER_SECOND;
export const GRAVITY = 9.81;
/**
 * Contact stiffness, in hertz. The engine's default of 30 lets light parts sink
 * centimetres into each other under load, enough for a sprung latch to creep.
 */
export const CONTACT_FREQUENCY = 90;

export interface Material {
  readonly density: number;
  readonly friction: number;
  readonly bounce: number;
}

/** World units are metres; densities are kg per square metre of drawing. */
export const MATERIALS = {
  wood: { density: 1.5, friction: 0.5, bounce: 0.1 },
  bone: { density: 4, friction: 0.4, bounce: 0.1 },
  shelf: { density: 1, friction: 0.6, bounce: 0.1 },
  steel: { density: 8, friction: 0.3, bounce: 0.2 },
  rubber: { density: 4, friction: 0.7, bounce: 0.3 },
  clay: { density: 5.65, friction: 0.6, bounce: 0.2 },
  tin: { density: 7.5, friction: 0.4, bounce: 0.05 },
  leather: { density: 4, friction: 0.5, bounce: 0.1 },
  bronze: { density: 6, friction: 0.2, bounce: 0.3 },
  /** Lining that kills a bounce, whatever lands on it. */
  felt: { density: 1, friction: 0.9, bounce: 0 },
  iron: { density: 18, friction: 0.4, bounce: 0.05 },
  tyre: { density: 4, friction: 0.8, bounce: 0.35 },
  latex: { density: 0.4, friction: 0.3, bounce: 0.2 },
  toast: { density: 1.2, friction: 0.6, bounce: 0.1 },
  china: { density: 2, friction: 0.2, bounce: 0.05 },
  tea: { density: 2, friction: 0.05, bounce: 0.05 },
  fish: { density: 3, friction: 0.25, bounce: 0.05 },
  paper: { density: 1, friction: 0.1, bounce: 0.05 },
  /** Sliding faces inside a mechanism, assumed greased. */
  greased: { density: 1.5, friction: 0, bounce: 0 },
} as const satisfies Record<string, Material>;
export type MaterialName = keyof typeof MATERIALS;

export const seconds = (ticks: number): number => ticks / TICKS_PER_SECOND;
export const ticks = (secs: number): number => Math.round(secs * TICKS_PER_SECOND);
