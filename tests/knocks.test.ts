import { beforeAll, expect, test } from "vitest";
import { firstBell } from "../src/machines/first-bell.ts";
import { Effects } from "../src/render/effects.ts";
import { ticks } from "../src/sim/constants.ts";
import { Knocks, type Knock } from "../src/sim/knocks.ts";
import type { Machine } from "../src/sim/machine.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { Simulation, type SimulationOptions } from "../src/sim/simulation.ts";
import { alone } from "./helpers.ts";

beforeAll(loadPhysics);

function listen(machine: Machine, options: SimulationOptions, seconds: number): { sim: Simulation; knocks: Knock[] } {
  const sim = Simulation.build(machine, options), poses = () => sim.bodies.map((_, id) => sim.pose(id));
  const ear = new Knocks(sim, poses()), knocks: Knock[] = [];
  while (sim.tick < ticks(seconds)) {
    sim.step();
    knocks.push(...ear.observe(poses()));
  }
  return { sim, knocks };
}

test("a ball dropped on a shelf is heard as hard as it lands", () => {
  // From 1.5 m, so it arrives at about 5.4 m/s. It grazes the last domino on the way.
  const start = { from: { x: 1.26, y: 1.5 + 0.1 }, velocity: { x: 0, y: 0 }, radius: 0.1, mass: 0.5 };
  const { sim, knocks } = listen(alone("dominoes", { count: 4, spacing: 0.36 }), { start }, 0.7);
  const landings = knocks.filter((k) => sim.bodies[k.body]!.role === "thrown ball" && sim.bodies[k.against]!.role === "frame");
  expect(landings).toHaveLength(1);
  // All of its speed is lost, and a little more if it bounces.
  expect(landings[0]!.jolt).toBeGreaterThan(5);
  expect(landings[0]!.jolt).toBeLessThan(8);
  expect(landings[0]!.way.y).toBeCloseTo(1, 1);
  sim.free();
});

test("listening changes nothing", () => {
  const { sim, knocks } = listen(firstBell, {}, 12), deaf = Simulation.build(firstBell);
  while (deaf.tick < ticks(12)) deaf.step();
  expect(knocks.length).toBeGreaterThan(20);
  expect(sim.contacts).toEqual(deaf.contacts);
  sim.bodies.forEach((_, id) => expect(sim.pose(id)).toEqual(deaf.pose(id)));
  sim.free();
  deaf.free();
});

test("dust settles and squashed balls recover", () => {
  const { sim, knocks } = listen(firstBell, {}, 12), effects = new Effects();
  for (const knock of knocks) effects.knock({ ...knock, tick: 0 }, sim.bodies);
  effects.burst(0, { x: 0, y: 0 }, 0.4);
  effects.ring(0, { x: 0, y: 0 });
  expect(effects.marks(6).length).toBeGreaterThan(0);
  for (const { path, alpha = 1 } of effects.marks(20)) {
    expect(path).not.toContain("NaN");
    expect(alpha).toBeLessThanOrEqual(1);
  }
  expect([...effects.squash(4).values()].every((v) => Math.hypot(v.x, v.y) <= 0.2)).toBe(true);
  expect(effects.marks(ticks(4))).toEqual([]);
  expect(effects.squash(ticks(4)).size).toBe(0);
  sim.free();
});
