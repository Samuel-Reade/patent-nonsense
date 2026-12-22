import { beforeAll, describe, expect, test } from "vitest";
import { GOAL_TYPES, GOALS } from "../src/sim/goals/index.ts";
import { GOAL } from "../src/sim/builder.ts";
import { boxContains } from "../src/inventor/geometry.ts";
import { ticks } from "../src/sim/constants.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { Run } from "../src/sim/run.ts";
import { Simulation } from "../src/sim/simulation.ts";
import { blow, goalAlone, watch } from "./helpers.ts";

beforeAll(loadPhysics);

const BALL = { mass: 0.21, radius: 0.13 };
const TIRE = { mass: 1.45, radius: 0.34 };
const PEA = { mass: 0.02, radius: 0.05 };

describe.each(GOAL_TYPES)("%s", (type) => {
  const { trigger, footprint } = GOALS[type];

  test("stays still for 10 seconds if nobody touches it", () => {
    const { goal } = watch(goalAlone(type), { start: "none" }, 10);
    expect(goal).toEqual({});
    const run = new Run(Simulation.build({ parts: [] }, { start: "none" }));
    run.setGoal({ type, x: 3, y: 2 });
    for (let i = 0; i < ticks(3); i++) run.step();
    expect(run.witness.goal).toEqual({});
    run.sim.free();
  });

  test("ignores a pea", () => {
    const pea = blow(goalAlone(type), trigger.minEnergy * 0.05, PEA);
    expect(watch(goalAlone(type), { start: pea }, 5).goalTick).toBeUndefined();
  });

  test("is reached by its declared minimum and well beyond, by light and heavy things, mirrored or not", () => {
    for (const ball of [BALL, TIRE]) for (const strength of [1, 3, 10]) for (const flip of [false, true]) {
      const label = `${ball.mass} kg x${strength}${flip ? " mirrored" : ""}`;
      const start = blow(goalAlone(type, flip), trigger.minEnergy * strength, ball);
      const witness = watch(goalAlone(type, flip), { start }, 6, (sim, { goalTick }) => {
        if (goalTick !== undefined) return;
        sim.bodies.forEach((body, id) => {
          if (body.part !== GOAL || !body.moves) return;
          const { x, y } = sim.centreOfMass(id);
          expect(footprint.some((b) => boxContains(b, { x: flip ? -x : x, y })), `${label}: ${body.role} strays`).toBe(true);
        });
      });
      expect(witness.goalTick, label).toBeDefined();
      expect(witness.goal.cause, label).toBe("start");
    }
  });
});
