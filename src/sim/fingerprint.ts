import type { Machine } from "./machine.ts";
import { Simulation } from "./simulation.ts";
import { ticks } from "./constants.ts";

/**
 * Runs a machine to the goal and hashes the exact bits of every body's position
 * on the way, plus the contact log. Two runs match only if they were identical.
 */
export function fingerprint(machine: Machine, maxSeconds = 45): string {
  const sim = Simulation.build(machine);
  const numbers: number[] = [];
  while (!sim.goalReached && sim.tick < ticks(maxSeconds)) {
    sim.step();
    if (sim.tick % 60 === 0 || sim.goalReached) {
      sim.bodies.forEach((_, id) => { const { x, y, angle } = sim.pose(id); numbers.push(x, y, angle); });
    }
  }
  for (const { tick, a, b, started } of sim.contacts) numbers.push(tick, a, b, started ? 1 : 0);
  numbers.push(sim.goalReached ? 1 : 0, sim.tick);
  sim.free();
  return fnv1a(new Uint8Array(new Float64Array(numbers).buffer));
}

function fnv1a(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}
