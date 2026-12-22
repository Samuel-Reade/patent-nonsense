/**
 * How often does the inventor succeed, how long does it take, and do its
 * machines really work?
 *
 * Usage: tsx scripts/measure-invention.ts <goals> <levels> <first seed> <seeds of each> [processes] [file for the full results] [searches in each race]
 * Goals and levels are comma-separated, or "all". The searches of a race take
 * turns on one thread here, so this takes several times as long as the page does.
 *
 * Seeds below 1,000,000 are for tuning. Seeds from 1,000,000 up are only ever
 * used to report results: tuning against them would make the score meaningless.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { play } from "../src/inventor/checks.ts";
import { LEVEL_NAMES, type LevelName } from "../src/inventor/levels.ts";
import { inventNow, MOST_FAMILIES, type Tally } from "../src/inventor/race.ts";
import { GOAL_TYPES, type GoalType } from "../src/sim/goals/index.ts";
import { seconds } from "../src/sim/constants.ts";
import type { Machine } from "../src/sim/machine.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { firedInOrder } from "../src/sim/run.ts";
import { randomVariation } from "../src/sim/variation.ts";
import { pool } from "./pool.ts";

export interface Outcome {
  readonly goal: GoalType;
  readonly level: LevelName;
  readonly seed: number;
  /** Physics steps a visitor with a core for each search would wait for. Unlike time, the same on every computer, however busy. */
  readonly steps: number;
  readonly tally: Tally;
  readonly parts?: string;
  readonly machine?: Machine;
  readonly duration?: number;
  /** Passes out of FRESH disturbances the inventor never saw. */
  readonly recheck?: number;
}
const FRESH = 40;
const FRESH_SEED = 5_000_000;

const args = process.argv.slice(2);

/** Every goal and level for the first seed, then the next seed, so that an early look at the results is a fair sample. */
function jobsOf([goals, levels, first, count, families]: readonly string[]): { goal: GoalType; level: LevelName; seed: number; families: number }[] {
  const pick = <T extends string>(given: string | undefined, all: readonly T[]) => (given === "all" ? all : (given!.split(",") as T[]));
  return Array.from({ length: Number(count) }, (_, i) => Number(first) + i).flatMap((seed) =>
    pick(levels, LEVEL_NAMES).flatMap((level) => pick(goals, GOAL_TYPES).map((goal) => ({ goal, level, seed, families: Number(families) }))));
}

if (args[0] === "--child") {
  const [from = 0, count = 0] = args.slice(1, 3).map(Number);
  const jobs = jobsOf(args.slice(3)).slice(from, from + count);
  await loadPhysics();
  for (const { goal, level, seed, families } of jobs) {
    const { winner, tally, steps } = inventNow({ goal, level, seed }, families);
    if (!winner) {
      console.log(JSON.stringify({ goal, level, seed, steps, tally } satisfies Outcome));
      continue;
    }
    const { machine, report } = winner;
    let recheck = 0;
    for (let i = 0; i < FRESH; i++) {
      const again = play(machine, { variation: randomVariation(FRESH_SEED + i) }, report.goalTick! + 480);
      if (firedInOrder(again)) recheck++;
    }
    const parts = machine.parts.map((p) => p.type).join(" ");
    console.log(JSON.stringify({ goal, level, seed, steps, tally, parts, machine, duration: seconds(report.goalTick!), recheck } satisfies Outcome));
  }
} else {
  const [goals = "all", levels = "all", first = "0", count = "2", processes = "4", file, families = String(MOST_FAMILIES)] = args;
  const wanted = [goals, levels, first, count, families];
  const sofar: Outcome[] = [];
  const outcomes = await pool<Outcome>(fileURLToPath(import.meta.url), jobsOf(wanted).length, wanted, Number(processes), 1, (outcome) => {
    const { goal, level, seed, steps, tally, parts, recheck } = outcome;
    sofar.push(outcome);
    // Saved as they come in, so that stopping early loses nothing.
    if (file) writeFileSync(file, JSON.stringify(sofar));
    console.log(`${level} ${goal} ${seed}: ${parts ? `${parts.split(" ").length} steps, recheck ${recheck}/${FRESH}` : "FAILED"}, ${Math.round(steps / 1000)}k steps, ${tally.attempts} attempts`);
  });
  for (const level of LEVEL_NAMES) {
    const here = outcomes.filter((o) => o.level === level);
    if (here.length === 0) continue;
    console.log(`\n${level}`);
    for (const goal of GOAL_TYPES) {
      const some = here.filter((o) => o.goal === goal);
      if (some.length > 0) console.log(`  ${goal.padEnd(8)} ${summary(some)}`);
    }
    console.log(`  ${"all".padEnd(8)} ${summary(here)}`);
    const refusals: Record<string, number> = {};
    for (const o of here) for (const [why, n] of Object.entries(o.tally.outcomes)) refusals[why] = (refusals[why] ?? 0) + n;
    console.log("  ideas:", refusals);
  }
}

function summary(outcomes: readonly Outcome[]): string {
  const won = outcomes.filter((o) => o.machine !== undefined);
  const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;
  const lengths: Record<number, number> = {};
  for (const o of won) lengths[o.machine!.parts.length] = (lengths[o.machine!.parts.length] ?? 0) + 1;
  const repeats = new Map<string, number>();
  for (const o of won) repeats.set(`${o.goal} ${o.parts}`, (repeats.get(`${o.goal} ${o.parts}`) ?? 0) + 1);
  const steps = outcomes.map((o) => o.steps);
  return [
    `${won.length}/${outcomes.length}`,
    `${Math.round(median(steps) / 1000)}k steps (most ${Math.round(Math.max(...steps) / 1000)}k)`,
    `fresh ${((100 * won.reduce((n, o) => n + o.recheck!, 0)) / (won.length * FRESH)).toFixed(1)}% (worst ${Math.min(...won.map((o) => o.recheck!))}/${FRESH})`,
    `runs ${median(won.map((o) => o.duration!)).toFixed(0)} s`,
    `lengths ${JSON.stringify(lengths)}`,
    `same sequence at most ${Math.max(0, ...repeats.values())}x`,
  ].join(" | ");
}
