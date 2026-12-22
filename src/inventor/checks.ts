import type { BodyInfo } from "../sim/builder.ts";
import { seconds, ticks } from "../sim/constants.ts";
import type { Machine } from "../sim/machine.ts";
import { length } from "../sim/math.ts";
import { brokenAt, Run, type RunReport } from "../sim/run.ts";
import { Simulation, type SimulationOptions } from "../sim/simulation.ts";
import { randomVariation } from "../sim/variation.ts";

/** What a machine must do to be accepted. */
export const REQUIRED = {
  idleSeconds: 10,
  /** Runs with small disturbances, in sets. Every set must have enough passes: one lucky set is not proof. */
  sturdySets: 2,
  sturdyRuns: 20,
  sturdyPasses: 19,
  duration: [8, 45],
  longestPause: 3,
} as const;

export type Verdict =
  | { readonly ok: true; readonly report: RunReport; /** Share of disturbed runs that worked. */ readonly sturdy: number }
  | {
      readonly ok: false; readonly failed: FailedCheck; readonly detail: string;
      /** The step at which the chain broke, counting the goal as one past the last part, if one step is to blame. */
      readonly broke?: number;
    };
export type FailedCheck = "works" | "order" | "watchable" | "sturdy" | "shortcut" | "premature";

/** Time limit for a run that is expected to fail. A chain that has died is spotted much sooner. */
const GRACE = ticks(4);
/** A machine is over once nothing on the board has moved for this long. Longer than any part's dwell. */
const QUIET = ticks(2);

const fail = (failed: FailedCheck, detail: string, broke?: number): Verdict =>
  ({ ok: false, failed, detail, ...(broke !== undefined && { broke }) });

/**
 * Puts a machine through every check, cheapest first and always from a standing
 * start, stopping at the first failure. Pauses after each run, so that whoever
 * is waiting can do something else, or give up.
 */
export function* checking(machine: Machine): Generator<Record<never, never>, Verdict> {
  const report = play(machine);
  yield {};
  const broke = brokenAt(report);
  if (!report.reached) return fail("works", `stopped at step ${broke! + 1}`, broke);
  if (broke !== undefined) return fail("order", report.steps.map((s) => String(s.cause)).join(" ") + ` goal ${report.goalCause}`, broke);
  const [shortest, longest] = REQUIRED.duration;
  const time = seconds(report.goalTick!), pause = seconds(report.longestPause);
  if (time < shortest || time > longest) return fail("watchable", `${time.toFixed(1)} s long`);
  if (pause > REQUIRED.longestPause) return fail("watchable", `${pause.toFixed(1)} s pause`);

  const idle = play(machine, { start: "none" }, ticks(REQUIRED.idleSeconds), false);
  yield {};
  if (idle.reached || idle.goalCause !== undefined || idle.steps.some((s) => s.stirred !== undefined)) {
    return fail("premature", "moved before it was started");
  }

  const limit = report.goalTick! + GRACE;
  for (let without = 0; without < machine.parts.length; without++) {
    const { reached, steps } = play(machine, { without }, limit);
    yield {};
    if (!reached) continue;
    // To blame is whatever went off although a step before it was missing.
    const wrong = steps.findIndex((s, i) => i > without && s.stirred !== undefined);
    return fail("shortcut", `works without step ${without + 1}`, wrong === -1 ? steps.length : wrong);
  }

  const { sturdySets, sturdyRuns, sturdyPasses } = REQUIRED;
  let passes = 0;
  for (let set = 0; set < sturdySets; set++) {
    /** Where the failed runs in this set broke. */
    const misses: number[] = [];
    for (let i = 0; i < sturdyRuns; i++) {
      const broke = brokenAt(play(machine, { variation: randomVariation(set * sturdyRuns + i) }, limit));
      yield {};
      if (broke === undefined) passes++;
      else if (misses.push(broke) > sturdyRuns - sturdyPasses) {
        return fail("sturdy", `${misses.length} misses in ${i + 1} disturbed runs`, Math.max(...misses));
      }
    }
  }
  return { ok: true, report, sturdy: passes / (sturdySets * sturdyRuns) };
}

/** Runs every check without stopping. */
export function checkMachine(machine: Machine): Verdict {
  const check = checking(machine);
  for (;;) {
    const next = check.next();
    if (next.done) return next.value;
  }
}

/** Runs from the start until the goal, the time limit, or (unless told otherwise) nothing left moving. */
export function play(
  machine: Machine, options: SimulationOptions = {}, limit: number = ticks(REQUIRED.duration[1]), stopWhenQuiet = true,
): RunReport {
  const run = new Run(Simulation.build(machine, options));
  try {
    const floor = bottomOf(run.sim.bodies) - 1;
    let still = 0;
    while (run.sim.tick < limit && !run.sim.goalReached) {
      run.step();
      if (!stopWhenQuiet || run.sim.fingerMoving) continue;
      still = isStill(run.sim, floor) ? still + 1 : 0;
      if (still >= QUIET) break;
    }
    return run.report();
  } finally {
    run.sim.free();
  }
}

/** Nothing is moving except what has already fallen off the bottom of the board. */
export function isStill(sim: Simulation, floor: number): boolean {
  return sim.bodies.every(({ moves }, id) => !moves || sim.pose(id).y < floor || length(sim.velocity(id)) < 0.02);
}

export const bottomOf = (bodies: readonly BodyInfo[]): number => bodies.reduce((low, b) => Math.min(low, b.rest.y), Infinity);
