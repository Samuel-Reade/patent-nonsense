/**
 * Measures how often each part manages to set off each other part when the
 * inventor tries it, and writes the rates down for the inventor to use when it
 * picks what to try next. Worth repeating whenever a part changes.
 *
 * Usage: tsx scripts/measure-handoffs.ts [first seed] [seeds] [processes]
 * Use seeds below 1,000,000: this is tuning.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { invent } from "../src/inventor/invent.ts";
import { LEVEL_NAMES } from "../src/inventor/levels.ts";
import { followers } from "../src/inventor/propose.ts";
import { GOAL_TYPES } from "../src/sim/goals/index.ts";
import { PART_TYPES } from "../src/sim/parts/index.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { pool } from "./pool.ts";

/** Attempts per search. Enough to see many handoffs, without following every search to its end. */
const ATTEMPTS = 150;
const TARGET = fileURLToPath(new URL("../src/inventor/handoffs.json", import.meta.url));
type Count = [worked: number, tried: number];

const args = process.argv.slice(2);
if (args[0] === "--child") {
  const [from = 0, count = 0, first = 0] = args.slice(1).map(Number);
  await loadPhysics();
  for (let job = from; job < from + count; job++) {
    const goal = GOAL_TYPES[job % GOAL_TYPES.length]!, level = LEVEL_NAMES[Math.floor(job / GOAL_TYPES.length) % LEVEL_NAMES.length]!;
    const search = invent({ goal, level, seed: first + job, maxAttempts: ATTEMPTS });
    const counts: Record<string, Count> = {};
    for (const { tried } of search) {
      if (!tried || tried.goal || tried.parts.length < 2) continue;
      const [a, b] = tried.parts.slice(-2);
      const count = (counts[`${a!.type} ${b!.type}`] ??= [0, 0]);
      count[1]++;
      if (tried.outcome === "kept") count[0]++;
    }
    console.log(JSON.stringify(counts));
  }
} else {
  const [first = "400", seeds = "36", processes = "4"] = args;
  const total: Record<string, Count> = {};
  for (const counts of await pool<Record<string, Count>>(fileURLToPath(import.meta.url), Number(seeds), [first], Number(processes), 1)) {
    for (const [pair, [worked, tried]] of Object.entries(counts)) {
      const sum = (total[pair] ??= [0, 0]);
      sum[0] += worked;
      sum[1] += tried;
    }
  }
  const rates: Record<string, Record<string, number>> = {};
  for (const a of PART_TYPES) for (const b of followers(a)) {
    const [worked, tried] = total[`${a} ${b}`] ?? [0, 0];
    // As if each had been tried twice more and worked once, so that a rare pair is neither certain nor hopeless.
    (rates[a] ??= {})[b] = Math.round((100 * (worked + 1)) / (tried + 2)) / 100;
  }
  writeFileSync(TARGET, `${JSON.stringify(rates, null, 1)}\n`);
  for (const [a, row] of Object.entries(rates)) console.log(a.padEnd(10), Object.entries(row).sort((x, y) => y[1] - x[1]).map(([b, r]) => `${b} ${r}`).join(", "));
}
