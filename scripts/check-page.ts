/**
 * `npm run check:page`: uses the page as a visitor would, in three browser engines.
 * Prints one line for each thing checked and exits non-zero if any fails.
 * Names of browsers after the command pick just those. Other words pick the checks
 * whose names contain them.
 */
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { engines, withBrowser, type EngineName } from "./browsers.ts";
import { ACCESS } from "./page-checks/access.ts";
import { expect, type Checks } from "./page-checks/help.ts";
import { LANDING } from "./page-checks/landing.ts";
import { RUNNING } from "./page-checks/running.ts";
import { TINKERING } from "./page-checks/tinkering.ts";

// Browsers may be tried by separate commands at the same time, so each command finds a port of its own.
const PORT = 5800 + (process.pid % 500);
const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();

const CHECKS: Checks = { ...LANDING, ...RUNNING, ...TINKERING, ...ACCESS };
const names = Object.keys(engines) as EngineName[], args = process.argv.slice(2);
const chosen = names.some((name) => args.includes(name)) ? names.filter((name) => args.includes(name)) : names;
const words = args.filter((arg) => !(names as string[]).includes(arg));
let failures = 0;
await Promise.all(chosen.map((name) => withBrowser(name, async (browser) => {
  // Three at a time: more would slow each other's animation down.
  const queue = Object.entries(CHECKS).filter(([what, { only = name }]) => only === name && (words.length === 0 || words.some((word) => what.includes(word))));
  await Promise.all([1, 2, 3].map(async () => {
    for (let next; (next = queue.shift());) {
      const [what, { options, outside, run }] = next, began = performance.now();
      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options }), page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
        // The TypeScript runner wraps named functions in a helper that the page does not have.
        await page.addInitScript({ content: "globalThis.__name = (f) => f" });
        await page.goto(`http://localhost:${PORT}/`);
        if (!outside) {
          await page.click("#enter");
          await page.waitForSelector("#start:not([disabled])", { timeout: 30_000 });
        }
        try { await run(page, name); } finally { await context.close(); }
        expect(errors.length === 0, `errors on the page: ${errors.join("; ")}`);
        console.log(`ok    ${name}: ${what} (${((performance.now() - began) / 1000).toFixed(0)} s)`);
      } catch (error) {
        failures++;
        console.log(`FAIL  ${name}: ${what}\n      ${(error as Error).message.split("\n")[0]}`);
      }
    }
  }));
})));
await server.close();
process.exit(failures > 0 ? 1 : 0);
