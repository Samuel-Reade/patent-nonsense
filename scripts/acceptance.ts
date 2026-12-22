/**
 * Works out the acceptance figures from inventions saved by measure-invention.ts:
 * success rate and speed, variety, repeatability, whether machines sent as links
 * work in every browser, and whether broken machines are reported as broken, at
 * the right step. Mending has a script of its own, measure-repair.ts.
 *
 * Usage: tsx scripts/acceptance.ts <results.json> [processes]
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { play } from "../src/inventor/checks.ts";
import { LEVEL_NAMES } from "../src/inventor/levels.ts";
import { fingerprint } from "../src/sim/fingerprint.ts";
import { GOAL_TYPES } from "../src/sim/goals/index.ts";
import type { Machine } from "../src/sim/machine.ts";
import { encode } from "../src/share/link.ts";
import { createRandom } from "../src/sim/math.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { firedInOrder, lastWorkingStep } from "../src/sim/run.ts";
import { blankPage, engines, withBrowser, type EngineName } from "./browsers.ts";
import type { Outcome } from "./measure-invention.ts";
import { pool } from "./pool.ts";

type Job =
  | { readonly kind: "shared"; readonly machine: Machine }
  | { readonly kind: "repeat"; readonly machine: Machine }
  /** `out` is the step moved out of reach. The one before it is the last that can work. */
  | { readonly kind: "broken"; readonly machine: Machine; readonly out: number };
interface Result { readonly job: number; readonly hash?: string; readonly right?: boolean; readonly note?: string }

const SHARED = 50, BROKEN = 50, REPEATS = 100, RUNS_PER_JOB = 10;

/** The same jobs in the same order every time, so that child processes can be told which to do by number. */
function jobsFrom(outcomes: readonly Outcome[]): Job[] {
  const random = createRandom(1);
  const machines = outcomes.flatMap((o) => (o.machine ? [o.machine] : []));
  const spread = (n: number, shift: number) => Array.from({ length: n }, (_, i) => machines[Math.floor(((i + shift) * machines.length) / n) % machines.length]!);
  const longest = [...machines].sort((a, b) => b.parts.length - a.parts.length)[0]!;
  return [
    ...spread(SHARED, 0).map((machine) => ({ kind: "shared", machine }) as const),
    // Not the first step: the finger goes wherever that is, so it cannot be out of reach. One past the end is the goal.
    ...spread(BROKEN, 0.5).map((machine) => ({ kind: "broken", machine, out: 1 + Math.floor(random() * machine.parts.length) }) as const),
    ...Array.from({ length: REPEATS / RUNS_PER_JOB }, () => ({ kind: "repeat", machine: longest }) as const),
  ];
}

function doJob(job: Job): Omit<Result, "job"> {
  if (job.kind === "shared") {
    const report = play(job.machine);
    return { hash: fingerprint(job.machine), right: firedInOrder(report) };
  }
  if (job.kind === "repeat") {
    const seen = new Set(Array.from({ length: RUNS_PER_JOB }, () => fingerprint(job.machine)));
    return { hash: [...seen].join(" ") };
  }
  const { machine, out } = job, away = { x: 60, y: 60 };
  const report = play(out === machine.parts.length
    ? { ...machine, goal: { ...machine.goal, ...away } }
    : { ...machine, parts: machine.parts.map((p, i) => (i === out ? { ...p, ...away } : p)) });
  const last = lastWorkingStep(report);
  return { right: !report.reached && last === out - 1, note: `step ${out + 1} of ${machine.parts.length} out: reached ${report.reached}, last working ${last + 1}` };
}

const args = process.argv.slice(2);
if (args[0] === "--child") {
  const [from = 0, count = 0] = args.slice(1, 3).map(Number);
  await loadPhysics();
  jobsFrom(JSON.parse(readFileSync(args[3]!, "utf8"))).slice(from, from + count)
    .forEach((job, i) => console.log(JSON.stringify({ job: from + i, ...doJob(job) } satisfies Result)));
} else {
  const [file, processes = "4"] = args;
  const outcomes = JSON.parse(readFileSync(file!, "utf8")) as Outcome[];
  const jobs = jobsFrom(outcomes);
  const row = (name: string, result: string) => console.log(`${name.padEnd(52)} ${result}`);
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
  const won = outcomes.filter((o) => o.machine);

  row("1  machines invented that pass every check", `${won.length} of ${outcomes.length} (${((100 * won.length) / outcomes.length).toFixed(1)}%)`);
  for (const level of LEVEL_NAMES) {
    const here = outcomes.filter((o) => o.level === level);
    row(`2  ${level}: middle search`, `${Math.round(median(here.map((o) => o.steps)) / 1000)}k physics steps (time: measure-speed.ts)`);
  }
  let commonest = 0;
  for (const level of LEVEL_NAMES) for (const goal of GOAL_TYPES) {
    const count = new Map<string, number>();
    for (const o of won) if (o.level === level && o.goal === goal) count.set(o.parts!, (count.get(o.parts!) ?? 0) + 1);
    commonest = Math.max(commonest, ...count.values());
  }
  row("5  most uses of one sequence for a goal and level", String(commonest));
  row("5  kinds of part used", String(new Set(won.flatMap((o) => o.machine!.parts.map((p) => p.type))).size));

  const results = (await pool<Result>(fileURLToPath(import.meta.url), jobs.length, [file!], Number(processes), 5)).sort((a, b) => a.job - b.job);
  const of = (kind: Job["kind"]) => results.filter((r) => jobs[r.job]!.kind === kind);
  const repeats = new Set(of("repeat").map((r) => r.hash));
  row(`3  ${REPEATS} runs of one machine ending in the same state`, repeats.size === 1 && ![...repeats][0]!.includes(" ") ? `${REPEATS} of ${REPEATS}` : `NO: ${repeats.size} different`);
  const broken = of("broken");
  row("6  broken machines reported, at the right step", `${broken.filter((r) => r.right).length} of ${broken.length}`);
  for (const r of broken) if (!r.right) console.log("     ", r.note);

  const shared = of("shared"), links = jobs.flatMap((j) => (j.kind === "shared" ? [encode(j.machine)] : []));
  const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5198 } });
  await server.listen();
  row("4  longest link", `${Math.max(...links.map((link) => link.length))} characters after the #`);
  for (const name of Object.keys(engines) as EngineName[]) {
    const seen = await withBrowser(name, async (browser) => {
      const page = await blankPage(browser, 5198);
      return page.evaluate(async (links) => {
        const load = (path: string) => import(/* @vite-ignore */ path);
        const [{ loadPhysics }, { fingerprint }, { play }, { firedInOrder }, { decode }] = await Promise.all(
          ["/src/sim/physics.ts", "/src/sim/fingerprint.ts", "/src/inventor/checks.ts", "/src/sim/run.ts", "/src/share/link.ts"].map(load));
        await loadPhysics();
        return links.map((link) => {
          const { machine } = decode(link), report = play(machine);
          return { hash: fingerprint(machine) as string, right: firedInOrder(report) as boolean };
        });
      }, links);
    });
    const good = seen.filter((s) => s.right).length, same = seen.filter((s, i) => s.hash === shared[i]!.hash).length;
    row(`4  ${name}: links that work, and end just as in Node`, `${good} of ${links.length}, ${same} of ${links.length}`);
  }
  await server.close();
}
