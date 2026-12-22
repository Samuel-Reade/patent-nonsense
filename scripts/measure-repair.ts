/**
 * How often can a broken machine be mended, how much is changed, and how long
 * does it take? Breaks one part of each machine at random, just as a visitor
 * might, and counts only machines that really stopped working.
 *
 * Usage: tsx scripts/measure-repair.ts <results.json from measure-invention.ts, or "bundled"> <cases> [processes] [ways] [first case] [file for the full results]
 * Ways is "moved,deleted" unless told otherwise. There is also "turned", and
 * "twice" for one part deleted and another moved.
 *
 * Cases take turns through the machines and the ways of breaking them. As with
 * inventing, machines from seeds below 1,000,000 are for tuning, and the rest
 * are only ever used to report results.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { play } from "../src/inventor/checks.ts";
import { isClear } from "../src/inventor/design.ts";
import type { Tried } from "../src/inventor/invent.ts";
import { mend, type Change } from "../src/inventor/repair.ts";
import { BUNDLED } from "../src/machines/bundled.ts";
import type { Machine, PartPlacement } from "../src/sim/machine.ts";
import { createRandom, sincos } from "../src/sim/math.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { brokenAt } from "../src/sim/run.ts";
import { randomVariation } from "../src/sim/variation.ts";
import { Simulation, work } from "../src/sim/simulation.ts";
import type { Outcome } from "./measure-invention.ts";
import { pool } from "./pool.ts";

export type Way = "moved" | "deleted" | "turned" | "twice";
export interface Case {
  readonly name: string;
  readonly way: Way;
  /** The part that was broken, and the step at which the chain then stopped. */
  readonly step: number;
  readonly type: string;
  readonly broke: number;
  readonly parts: number;
  readonly broken: Machine;
  readonly mended?: Machine;
  readonly changes?: readonly Change[];
  /** Parts of the broken machine still exactly where they were. */
  readonly untouched?: number;
  /** Passes out of FRESH disturbances the repair never saw. */
  readonly recheck?: number;
  readonly ms: number;
  readonly steps: number;
  readonly ideas: Partial<Record<Tried["outcome"], number>>;
}
const FRESH = 40, FRESH_SEED = 6_000_000;

function machinesFrom(file: string): { name: string; machine: Machine }[] {
  if (file === "bundled") return Object.entries(BUNDLED).flatMap(([goal, levels]) => Object.entries(levels).map(([level, machine]) => ({ name: `${level} ${goal}`, machine })));
  return (JSON.parse(readFileSync(file, "utf8")) as Outcome[])
    .flatMap(({ goal, level, seed, machine }) => (machine ? [{ name: `${level} ${goal} ${seed}`, machine }] : []))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Breaks one part, trying again until the machine no longer works. Overlaps are not allowed, as in the page. */
function breakOne(machine: Machine, way: Way, random: () => number): { broken: Machine; step: number; broke: number } | undefined {
  for (let i = 0; i < 40; i++) {
    const step = Math.floor(random() * machine.parts.length), part = machine.parts[step]!;
    let parts: PartPlacement[];
    if (way === "deleted") parts = machine.parts.filter((_, i) => i !== step);
    else {
      const angle = random() * 6.283, far = 0.2 + random() * 2.3, { sin, cos } = sincos(angle);
      const tilt = Math.round(10 + random() * 80) * (random() < 0.5 ? -1 : 1);
      const changed = way === "turned" ? { ...part, tilt } : { ...part, x: centimetres(part.x + far * cos), y: centimetres(part.y + far * sin) };
      parts = machine.parts.map((p, i) => (i === step ? changed : p));
    }
    const broken = { ...machine, parts };
    if (way !== "deleted") {
      const sim = Simulation.build(broken, { start: "none" }), clear = isClear(sim.bodies, step);
      sim.free();
      if (!clear) continue;
    }
    const broke = brokenAt(play(broken));
    if (broke !== undefined) return { broken, step, broke };
  }
  return undefined;
}
const centimetres = (value: number) => Math.round(value * 100) / 100;

/** Breaks two different parts, each of which would have been enough. */
function breakTwice(machine: Machine, random: () => number): ReturnType<typeof breakOne> {
  const first = breakOne(machine, "deleted", random), second = first && breakOne(machine, "moved", random);
  if (!second || second.step === first.step) return first && breakTwice(machine, random);
  const broken = { ...second.broken, parts: second.broken.parts.filter((_, i) => i !== first.step) };
  const broke = brokenAt(play(broken));
  return broke === undefined ? breakTwice(machine, random) : { broken, step: first.step, broke };
}

function tryCase(file: string, ways: readonly Way[], number: number): Case | undefined {
  const all = machinesFrom(file);
  // Neighbours in the list share a goal and a level, so step through it in strides.
  const { name, machine } = all[(number * 7) % all.length]!, way = ways[number % ways.length]!;
  const random = createRandom(number * 7919 + 13);
  const damage = way === "twice" ? breakTwice(machine, random) : breakOne(machine, way, random);
  if (!damage) return undefined;
  const { broken, step, broke } = damage;
  const began = performance.now(), before = work.steps, ideas: Case["ideas"] = {};
  const mending = mend(broken);
  let next = mending.next();
  for (; !next.done; next = mending.next()) {
    const { tried } = next.value;
    if (tried) ideas[tried.outcome] = (ideas[tried.outcome] ?? 0) + 1;
  }
  const about = { name, way, step, type: machine.parts[step]!.type, broke, parts: machine.parts.length, broken, ms: performance.now() - began, steps: work.steps - before, ideas };
  if (!next.value) return about;
  const { machine: mended, changes, report } = next.value;
  let recheck = 0;
  for (let i = 0; i < FRESH; i++) if (brokenAt(play(mended, { variation: randomVariation(FRESH_SEED + i) }, report.goalTick! + 480)) === undefined) recheck++;
  const had = new Set([...mended.parts, mended.goal].map((p) => JSON.stringify([p.type, p.x, p.y, p.flip, p.tilt])));
  const untouched = [...broken.parts, broken.goal].filter((p) => had.has(JSON.stringify([p.type, p.x, p.y, p.flip, p.tilt]))).length;
  return { ...about, mended, changes, untouched, recheck };
}

if (process.argv[2] === "--child") {
  const [from = 0, count = 0] = process.argv.slice(3, 5).map(Number), [file, ways, first] = process.argv.slice(5);
  await loadPhysics();
  for (let i = from; i < from + count; i++) console.log(JSON.stringify(tryCase(file!, ways!.split(",") as Way[], Number(first) + i) ?? null));
} else {
  const [file = "bundled", cases = "18", processes = "6", ways = "moved,deleted", first = "0", output] = process.argv.slice(2);
  const say = ({ name, way, type, step, broke, parts, changes, recheck, ms, steps, ideas }: Case) =>
    `${changes ? "mended" : "FAILED"} ${name}: ${way} ${type} (${step + 1} of ${parts}), stopped at ${broke + 1}. ${changes?.map((c) => `${c.did} ${c.step + 1}`).join(", ") ?? ""} ${changes ? `recheck ${recheck}/${FRESH}, ` : ""}${(ms / 1000).toFixed(1)} s, ${Math.round(steps / 1000)}k steps, ${JSON.stringify(ideas)}`;
  const seen: Case[] = [];
  await pool<Case | null>(fileURLToPath(import.meta.url), Number(cases), [file, ways, first], Number(processes), 1, (result) => {
    if (!result) return console.log("(could not be broken)");
    seen.push(result);
    if (output) writeFileSync(output, JSON.stringify(seen));
    console.log(say(result));
  });
  for (const way of [...ways.split(","), "all"]) {
    const here = seen.filter((c) => way === "all" || c.way === way), won = here.filter((c) => c.mended);
    const sorted = (xs: number[]) => xs.sort((a, b) => a - b), at = (xs: number[], share: number) => sorted(xs)[Math.min(xs.length - 1, Math.floor(xs.length * share))] ?? NaN;
    const kinds: Record<string, number> = {};
    for (const { changes } of won) kinds[changes!.map((c) => c.did).join(" + ")] = (kinds[changes!.map((c) => c.did).join(" + ")] ?? 0) + 1;
    console.log(`\n${way}: ${won.length} of ${here.length} mended (${Math.round((100 * won.length) / here.length)}%)`);
    console.log(`  by ${JSON.stringify(kinds)}; everything else left alone in ${won.filter((c) => c.untouched! >= c.broken.parts.length + 1 - (c.changes!.length)).length}`);
    console.log(`  fresh disturbances ${((100 * won.reduce((n, c) => n + c.recheck!, 0)) / (won.length * FRESH)).toFixed(1)}%, worst ${Math.min(...won.map((c) => c.recheck!))}/${FRESH}`);
    console.log(`  seconds: median ${(at(here.map((c) => c.ms), 0.5) / 1000).toFixed(1)}, 90% under ${(at(here.map((c) => c.ms), 0.9) / 1000).toFixed(1)}, longest ${(at(here.map((c) => c.ms), 1) / 1000).toFixed(1)}; steps: median ${Math.round(at(here.map((c) => c.steps), 0.5) / 1000)}k`);
  }
}
