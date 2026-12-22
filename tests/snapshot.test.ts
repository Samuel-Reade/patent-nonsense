import { beforeAll, expect, test } from "vitest";
import { firstBell } from "../src/machines/first-bell.ts";
import { ticks } from "../src/sim/constants.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { Run, runMachine, type RunReport } from "../src/sim/run.ts";
import { Simulation } from "../src/sim/simulation.ts";

beforeAll(loadPhysics);

const essence = ({ contacts, steps, goalTick, goalCause }: RunReport) => ({ contacts, steps, goalTick, goalCause });

function finish(run: Run): RunReport {
  while (!run.sim.goalReached && run.sim.tick < 2400) run.step();
  const report = run.report();
  run.sim.free();
  return report;
}

test("saving and restoring part-way changes nothing", () => {
  const whole = runMachine(firstBell);
  let run = new Run(Simulation.build(firstBell));
  while (!run.sim.goalReached && run.sim.tick < 2400) {
    run.step();
    if (run.sim.tick % 150 === 0) {
      const saved = run.save();
      run.sim.free();
      run = Run.restore(saved);
    }
  }
  expect(essence(finish(run))).toEqual(essence(whole));
});

test("a saved run can be resumed twice with the same result", () => {
  const run = new Run(Simulation.build(firstBell));
  while (run.sim.tick < 600) run.step();
  const saved = run.save();
  run.sim.free();
  expect(essence(finish(Run.restore(saved)))).toEqual(essence(finish(Run.restore(saved))));
});

// Parts added later settle later, so times differ slightly. Partial runs are for searching, never proof.
test("growing a machine part by part gives the same chain as building it whole", () => {
  const { parts, goal } = firstBell;
  let run = new Run(Simulation.build({ parts: [parts[0]!] }));
  for (const [i, part] of parts.slice(1).entries()) {
    while (run.witness.steps[i]!.stirred === undefined && run.sim.tick < 2400) run.step();
    const saved = run.save();
    run.sim.free();
    run = Run.restore(saved);
    run.addPart(part);
  }
  run.sim.setGoal(goal);
  const grown = finish(run), whole = runMachine(firstBell);
  expect(grown.goalCause).toBe(parts.length - 1);
  expect(grown.steps.map((s) => s.cause)).toEqual(whole.steps.map((s) => s.cause));
  expect(Math.abs(grown.goalTick! - whole.goalTick!)).toBeLessThanOrEqual(ticks(0.25));
});
