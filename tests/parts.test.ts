import { beforeAll, describe, expect, test } from "vitest";
import { PARTS, PART_TYPES } from "../src/sim/parts/index.ts";
import type { Box } from "../src/sim/parts/types.ts";
import { ticks } from "../src/sim/constants.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { Run } from "../src/sim/run.ts";
import { Simulation } from "../src/sim/simulation.ts";
import { alone, blow, defaults, settingsCorners, watch } from "./helpers.ts";

beforeAll(loadPhysics);

const BALL = { mass: 0.21, radius: 0.13 };
const PEA = { mass: 0.02, radius: 0.05 };
const inside = (boxes: readonly Box[], p: { x: number; y: number }) =>
  boxes.some((b) => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y);

describe.each(PART_TYPES)("%s", (type) => {
  const def = PARTS[type];
  const corners = settingsCorners(type);

  test("stays still for 10 seconds if nobody touches it", () => {
    for (const settings of corners) {
      const [step] = watch(alone(type, settings), { start: "none" }, 10).steps;
      expect(step, JSON.stringify(settings)).toEqual({});
    }
  });

  test("stays still when added to a machine that is already going", () => {
    for (const settings of corners) for (const flip of [false, true]) {
      const run = new Run(Simulation.build({ parts: [] }, { start: "none" }));
      run.addPart({ type, x: 3, y: 2, flip, settings });
      for (let i = 0; i < ticks(3); i++) run.step();
      expect(run.witness.steps[0], JSON.stringify(settings)).toEqual({});
      run.sim.free();
    }
  });

  test("ignores a pea", () => {
    for (const settings of corners) {
      const trigger = def.trigger(settings);
      const [step] = watch(alone(type, settings), { start: blow(alone(type, settings), trigger.minEnergy * 0.05, PEA) }, 5).steps;
      expect(step!.fired, JSON.stringify(settings)).toBeUndefined();
    }
  });

  test("fires at its declared minimum, inside its footprint, with its declared output", () => {
    for (const settings of corners) {
      const label = JSON.stringify(settings);
      const trigger = def.trigger(settings), output = def.output(settings), footprint = def.footprint(settings);
      const mass = Math.max(BALL.mass, trigger.minMass ?? 0);
      for (const strength of [1, 3]) {
        const start = blow(alone(type, settings), trigger.minEnergy * strength, { ...BALL, mass });
        const witness = watch(alone(type, settings), { start }, 12, (sim, { steps: [step] }) => {
          sim.bodies.forEach((body, id) => {
            if (body.part !== 0 || !body.moves) return;
            const isMover = body.role === output.mover;
            if (step!.fired === undefined) expect(inside(footprint, sim.centreOfMass(id)), `${label} ${body.role} strays`).toBe(true);
            if (step!.fired === sim.tick && isMover) {
              expect(inside([output.zone], sim.centreOfMass(id)), `${label} output place`).toBe(true);
              expect(sim.kineticEnergy(id), `${label} output energy`).toBeGreaterThanOrEqual(output.energy[0]);
              expect(sim.kineticEnergy(id), `${label} output energy`).toBeLessThanOrEqual(output.energy[1]);
            }
          });
        });
        expect(witness.steps[0]!.fired, `${label} x${strength}`).toBeDefined();
        expect(witness.steps[0]!.cause).toBe("start");
      }
    }
  });

  test("does not fire when struck backwards", () => {
    const trigger = def.trigger(defaults(type));
    const start = blow(alone(type), trigger.minEnergy, BALL, true);
    expect(watch(alone(type), { start }, 5).steps[0]!.fired).toBeUndefined();
  });

  test("works the same mirrored", () => {
    const trigger = def.trigger(defaults(type));
    const ball = { ...BALL, mass: Math.max(BALL.mass, trigger.minMass ?? 0) };
    const [right, left] = [false, true].map((flip) =>
      watch(alone(type, undefined, flip), { start: blow(alone(type, undefined, flip), trigger.minEnergy * 2, ball) }, 6).steps[0]!);
    expect(left!.fired).toBeDefined();
    expect(Math.abs(left!.fired! - right!.fired!)).toBeLessThanOrEqual(3);
  });
});
