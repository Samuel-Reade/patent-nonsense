/**
 * `npm run measure:smoothness`: how smoothly does the drawing move during a run?
 *
 * One run at a time, since two would slow each other down. The phone is a
 * pretend one: a phone-sized page with the processor held back. The browser
 * holds it back less than it is asked to when the work comes in short bites, as
 * animation does, so the slowdown printed is the one measured. The graphics chip
 * is not held back at all, so a real phone may do worse.
 */
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import type { GoalType } from "../src/sim/goals/index.ts";
import type { LevelName } from "../src/inventor/levels.ts";
import type { Player } from "../src/ui/player.ts";
import type { Stage } from "../src/ui/stage.ts";

declare const stageDoor: { stage: Stage; player: Player; showMade(goal: GoalType, level: LevelName): void };

const PORT = 5197, SECONDS = 9;
/** The machine with the most moving pieces, and one with fur, steam and a long way to travel. */
const MACHINES: readonly [GoalType, LevelName][] = [["tea", "unreasonable"], ["cat", "unreasonable"]];
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const SCREENS = [
  { name: "laptop, 1440 x 900 at 2x", rate: 1, page: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 } },
  { name: "phone, 390 x 844 at 3x", rate: 8, page: PHONE },
  { name: "phone, 390 x 844 at 3x", rate: 24, page: PHONE },
];

const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chromium" });
// Chromium draws every page at half speed when a laptop's battery is low. Better to know.
const empty = await browser.newPage();
await empty.addInitScript({ content: "globalThis.__name = (f) => f" });
await empty.goto(`http://localhost:${PORT}/experiments/determinism/blank.html`);
const best = await empty.evaluate(() => new Promise<number>((done) => {
  const times: number[] = [], next = (now: number) => {
    times.push(now);
    if (times.length < 60) requestAnimationFrame(next);
    else done((1000 * 59) / (times[59]! - times[0]!));
  };
  requestAnimationFrame(next);
}));
await empty.close();
console.log(`an empty page runs at ${best.toFixed(0)} fps here${best < 55 ? ": something is holding the browser back, so these results mean little" : ""}`);
let usual = NaN;
for (const { name, rate, page: options } of SCREENS) {
  for (const [goal, level] of MACHINES) {
    const page = await browser.newPage(options);
    // The TypeScript runner wraps named functions in a helper that the page does not have.
    await page.addInitScript({ content: "globalThis.__name = (f) => f" });
    // Times the page's own work in each frame.
    await page.addInitScript(() => {
      const work: number[] = [], ask = window.requestAnimationFrame.bind(window);
      Object.assign(window, { work });
      window.requestAnimationFrame = (then) => ask((now) => { const from = performance.now(); then(now); work.push(performance.now() - from); });
    });
    await page.goto(`http://localhost:${PORT}/`);
    await page.click("#enter");
    await page.waitForSelector("#start:not([disabled])");
    await page.evaluate(([g, l]) => stageDoor.showMade(g, l), [goal, level] as const);
    const client = await page.context().newCDPSession(page);
    await client.send("Emulation.setCPUThrottlingRate", { rate });
    // The same small piece of work sixty times a second, to see how slow the processor really is now.
    const bite = await page.evaluate(() => new Promise<number>((done) => {
      const all: number[] = [], next = () => {
        const from = performance.now();
        let sum = 0;
        for (let i = 0; i < 1e6; i++) sum += Math.sqrt(i);
        all.push(performance.now() - from + sum * 0);
        if (all.length < 40) requestAnimationFrame(next);
        else done(all.sort((a, b) => a - b)[20]!);
      };
      requestAnimationFrame(next);
    }));
    if (rate === 1) usual = bite;
    await page.click("#start");
    await page.waitForTimeout(700);
    await page.evaluate(() => { stageDoor.stage.pace.length = 0; (window as never as { work: number[] }).work.length = 0; });
    await page.waitForTimeout(SECONDS * 1000);
    const { pace, work, clock } = await page.evaluate(() => ({ pace: [...stageDoor.stage.pace], work: [...(window as never as { work: number[] }).work], clock: stageDoor.player.clock }));
    const at = (list: number[], share: number) => list.toSorted((a, b) => a - b)[Math.floor(list.length * share)] ?? NaN;
    console.log(`${name}${rate > 1 ? `, processor ${(bite / usual).toFixed(1)} times slower` : ""}, ${goal} ${level}: median ${(1000 / at(pace, 0.5)).toFixed(0)} fps, slowest twentieth ${(1000 / at(pace, 0.95)).toFixed(0)} fps, ${pace.length} frames in ${SECONDS} s; `
      + `work per frame ${at(work, 0.5).toFixed(1)} ms median, ${at(work, 0.95).toFixed(1)} ms slowest twentieth; machine clock ${clock.toFixed(1)} s`);
    await page.close();
  }
}
await browser.close();
await server.close();
process.exit(0);
