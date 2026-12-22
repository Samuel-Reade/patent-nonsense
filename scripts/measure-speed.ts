/**
 * How long does a visitor wait for an invention? Runs the page's own background
 * inventor in a real browser, one search at a time, and checks that it comes up
 * with exactly the machine that Node does.
 *
 * Usage: tsx scripts/measure-speed.ts <results.json from measure-invention.ts> <level> [searches] [browser]
 */
import { readFileSync } from "node:fs";
import { loadavg } from "node:os";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { blankPage, withBrowser, type EngineName } from "./browsers.ts";
import type { Outcome } from "./measure-invention.ts";

const [file, level, searches = "9", engine = "chromium"] = process.argv.slice(2);
const all = (JSON.parse(readFileSync(file!, "utf8")) as Outcome[]).filter((o) => o.level === level);
const n = Math.min(Number(searches), all.length);
const sample = Array.from({ length: n }, (_, i) => all[Math.floor((i * all.length) / n)]!);
const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: 5197 } });
await server.listen();
const before = loadavg()[0]!;
const seen = await withBrowser(engine as EngineName, async (browser) => {
  const page = await blankPage(browser, 5197);
  return page.evaluate(async (orders) => {
    const path = "/src/worker/client.ts";
    const { inventInBackground } = await import(/* @vite-ignore */ path) as typeof import("../src/worker/client.ts");
    const results: { ms: number; machine: string; slowest: number }[] = [];
    for (const order of orders) {
      // The longest the page went without being able to do anything else.
      let slowest = 0, last = performance.now(), going = true;
      const beat = () => {
        const now = performance.now();
        slowest = Math.max(slowest, now - last);
        last = now;
        if (going) setTimeout(beat, 4);
      };
      beat();
      const began = performance.now();
      const machine = await new Promise((done) => inventInBackground(order, { tried() {}, done }, 4));
      going = false;
      results.push({ ms: performance.now() - began, machine: JSON.stringify(machine), slowest });
    }
    return results;
  }, sample.map(({ goal, level, seed }) => ({ goal, level, seed })));
});
await server.close();
seen.forEach(({ ms, machine }, i) => {
  const { goal, seed, machine: expected, steps } = sample[i]!;
  console.log(`${goal} ${seed}: ${(ms / 1000).toFixed(1)} s, ${Math.round(steps / 1000)}k steps, ${machine === (JSON.stringify(expected) ?? "null") ? "same machine as Node" : "DIFFERENT from Node"}`);
});
const times = seen.map((s) => s.ms / 1000).sort((a, b) => a - b);
console.log(`${level} in ${engine}: middle ${times[Math.floor(n / 2)]!.toFixed(1)} s, slowest ${times.at(-1)!.toFixed(1)} s; page never busy for more than ${Math.max(...seen.map((s) => s.slowest)).toFixed(0)} ms; other work on the computer: load ${before.toFixed(0)}`);
