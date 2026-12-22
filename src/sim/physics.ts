import RAPIER from "@dimforge/rapier2d-deterministic-compat";

let ready: Promise<void> | undefined;

/** Loads the physics engine once. Must resolve before any simulation is created. */
export function loadPhysics(): Promise<void> {
  return (ready ??= RAPIER.init());
}

export { RAPIER };
