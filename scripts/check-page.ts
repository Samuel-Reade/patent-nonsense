/**
 * `npm run check:page`: uses the page as a visitor would, in three browser engines.
 * Prints one line for each thing checked and exits non-zero if any fails.
 * Words after the command pick the checks whose names contain them.
 */
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { engines, withBrowser, type EngineName } from "./browsers.ts";
import { expect, type Checks } from "./page-checks/help.ts";
import { RUNNING } from "./page-checks/running.ts";
import { TINKERING } from "./page-checks/tinkering.ts";

const PORT = 5198;
const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();

const CHECKS: Checks = { ...RUNNING, ...TINKERING };
const words = process.argv.slice(2);
let failures = 0;
await Promise.all((Object.keys(engines) as EngineName[]).map((name) => withBrowser(name, async (browser) => {
  // Three at a time: more would slow each other's animation down.
  const queue = Object.entries(CHECKS).filter(([what, { only = name }]) => only === name && (words.length === 0 || words.some((word) => what.includes(word))));
  await Promise.all([1, 2, 3].map(async () => {
    for (let next; (next = queue.shift());) {
      const [what, { options, run }] = next, began = performance.now();
      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options }), page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
        // The TypeScript runner wraps named functions in a helper that the page does not have.
        await page.addInitScript({ content: "globalThis.__name = (f) => f" });
        await page.goto(`http://localhost:${PORT}/`);
        await page.waitForSelector("#start:not([disabled])", { timeout: 30_000 });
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
