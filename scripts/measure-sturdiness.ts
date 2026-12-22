/**
 * How often does the hand-placed machine still work when every part is nudged?
 * Usage: tsx scripts/measure-sturdiness.ts [runs] [first seed]
 */
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { firstBell } from "../src/machines/first-bell.ts";
import { seconds } from "../src/sim/constants.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { firedInOrder, lastWorkingStep, runMachine } from "../src/sim/run.ts";
import { randomVariation, VARIATION } from "../src/sim/variation.ts";

interface Tally { ok: number; outOfOrder: number; stoppedAfter: Record<string, number>; seconds: number[] }

const PROCESSES = 4;
const [mode, ...rest] = process.argv.slice(2);
if (mode === "--child") {
  const [from = 0, count = 0] = rest.map(Number);
  await loadPhysics();
  const tally: Tally = { ok: 0, outOfOrder: 0, stoppedAfter: {}, seconds: [] };
  for (let seed = from; seed < from + count; seed++) {
    const report = runMachine(firstBell, { variation: randomVariation(seed), maxSeconds: 20 });
    if (firedInOrder(report)) {
      tally.ok++;
      tally.seconds.push(seconds(report.goalTick!));
    } else if (report.reached) tally.outOfOrder++;
    else {
      const name = firstBell.parts[lastWorkingStep(report)]?.type ?? "nothing";
      tally.stoppedAfter[name] = (tally.stoppedAfter[name] ?? 0) + 1;
    }
  }
  console.log(JSON.stringify(tally));
} else {
  const runs = Number(mode ?? 200), first = Number(rest[0] ?? 500_000);
  const share = Math.ceil(runs / PROCESSES);
  const run = promisify(execFile);
  const tallies = await Promise.all(Array.from({ length: PROCESSES }, async (_, i) => {
    const args = ["--import", "tsx", fileURLToPath(import.meta.url), "--child", String(first + i * share), String(share)];
    return JSON.parse((await run(process.execPath, args)).stdout) as Tally;
  }));
  const total = share * PROCESSES;
  const ok = tallies.reduce((n, t) => n + t.ok, 0);
  const times = tallies.flatMap((t) => t.seconds).sort((a, b) => a - b);
  const stops: Record<string, number> = {};
  for (const t of tallies) for (const [k, n] of Object.entries(t.stoppedAfter)) stops[k] = (stops[k] ?? 0) + n;
  console.log(`disturbance: position ±${VARIATION.position}, friction ±${VARIATION.friction * 100}%, bounce ±${VARIATION.bounce * 100}%`);
  console.log(`goal reached, every step in order: ${ok}/${total} (${((100 * ok) / total).toFixed(1)}%)`);
  console.log(`goal reached out of order: ${tallies.reduce((n, t) => n + t.outOfOrder, 0)}; stopped after:`, stops);
  console.log(`duration: ${times[0]?.toFixed(2)} to ${times.at(-1)?.toFixed(2)} s`);
}
