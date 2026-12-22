/**
 * Picks the machines that come with the site, one for each goal and level, from
 * inventions saved by measure-invention.ts. The page shows one of these, and
 * says so, when a search comes to nothing.
 *
 * Usage: tsx scripts/bundle-machines.ts <results.json> [more results.json ...]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkMachine, play } from "../src/inventor/checks.ts";
import { LEVEL_NAMES, LEVELS, type LevelName } from "../src/inventor/levels.ts";
import { scoreMachine } from "../src/inventor/score.ts";
import { GOAL_TYPES, type GoalType } from "../src/sim/goals/index.ts";
import type { Machine } from "../src/sim/machine.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { firedInOrder } from "../src/sim/run.ts";
import { randomVariation } from "../src/sim/variation.ts";
import type { Outcome } from "./measure-invention.ts";
import { pool } from "./pool.ts";

/** Disturbed runs, unlike any the inventor used, that a machine is put through, and how many it must survive. */
const TRIALS = 200, TRIAL_SEED = 7_000_000, SURVIVE = 0.98;
/** Machines worth that much trouble for each goal and level, and how many can start from a fair score. */
const CANDIDATES = 5;
const TARGET = fileURLToPath(new URL("../src/machines/bundled.json", import.meta.url));

interface Pick { readonly goal: GoalType; readonly level: LevelName; readonly machine?: Machine; readonly survived?: number; readonly score?: number }

function choose(goal: GoalType, level: LevelName, outcomes: readonly Outcome[]): Pick {
  const candidates = outcomes
    .filter((o) => o.goal === goal && o.level === level && o.machine)
    .map(({ machine, recheck }) => ({ machine: machine!, recheck: recheck!, score: scoreMachine(machine!, play(machine!), LEVELS[level]).total }))
    // Sturdiness first, in steps coarse enough that the better-looking of two sturdy machines wins.
    .sort((a, b) => Math.min(b.recheck, 39) - Math.min(a.recheck, 39) || b.score - a.score)
    .slice(0, CANDIDATES);
  let best: Pick = { goal, level };
  for (const { machine, score } of candidates) {
    if (!checkMachine(machine).ok) throw new Error(`${goal} ${level}: a saved machine no longer passes. Invent a new set first.`);
    let passes = 0;
    for (let i = 0; i < TRIALS; i++) {
      const report = play(machine, { variation: randomVariation(TRIAL_SEED + i) });
      if (firedInOrder(report)) passes++;
    }
    const survived = passes / TRIALS;
    if (best.survived === undefined || survived > best.survived) best = { goal, level, machine, survived, score };
    if (survived >= SURVIVE) break;
  }
  return best;
}

const args = process.argv.slice(2);
const wanted = GOAL_TYPES.flatMap((goal) => LEVEL_NAMES.map((level) => ({ goal, level })));
const read = (files: readonly string[]) => files.flatMap((file) => JSON.parse(readFileSync(file, "utf8")) as Outcome[]);
if (args[0] === "--child") {
  const [from = 0, count = 0] = args.slice(1, 3).map(Number), outcomes = read(args.slice(3));
  await loadPhysics();
  for (const { goal, level } of wanted.slice(from, from + count)) console.log(JSON.stringify(choose(goal, level, outcomes)));
} else {
  const picks = await pool<Pick>(fileURLToPath(import.meta.url), wanted.length, args, 4, 1);
  const bundled: Partial<Record<GoalType, Partial<Record<LevelName, Machine>>>> = {};
  for (const { goal, level } of wanted) {
    const pick = picks.find((p) => p.goal === goal && p.level === level)!;
    console.log(`${goal} ${level}: ${pick.machine ? `${pick.machine.parts.length} steps, survived ${(100 * pick.survived!).toFixed(1)}%, score ${pick.score!.toFixed(2)}` : "NONE"}`);
    if (pick.machine) (bundled[goal] ??= {})[level] = pick.machine;
  }
  writeFileSync(TARGET, `${JSON.stringify(bundled)}\n`);
}
