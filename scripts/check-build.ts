/**
 * `npm run check:build`: tries the site as it will be served, in three browser
 * engines. The other page checks use the development server, which has neither the
 * bundled files nor the security headers. Run `npm run build` first. Names of browsers
 * after the command pick just those.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { preview } from "vite";
import { engines, withBrowser, type EngineName } from "./browsers.ts";
import { expect } from "./page-checks/help.ts";

// Browsers may be tried by separate commands at the same time, so each command finds a port of its own.
const PORT = 5300 + (process.pid % 500), HOME = `http://localhost:${PORT}/`, MOST_BYTES = 3e6;
const root = fileURLToPath(new URL("..", import.meta.url)), dist = join(root, "dist");
if (!existsSync(join(dist, "index.html"))) throw new Error("There is no built site. Run npm run build first.");

/** The rules in `_headers`. Only the kinds of address used there are understood: exact, or ending in a star. */
const rules: { readonly path: string; readonly headers: [string, string][] }[] = [];
for (const line of readFileSync(join(dist, "_headers"), "utf8").split("\n")) {
  if (!line.trim() || line.startsWith("#")) continue;
  if (/^\s/.test(line)) rules.at(-1)!.headers.push([line.slice(0, line.indexOf(":")).trim(), line.slice(line.indexOf(":") + 1).trim()]);
  else rules.push({ path: line.trim(), headers: [] });
}
const covers = (path: string, url: string) => (path.endsWith("*") ? url.startsWith(path.slice(0, -1)) : url === path);

const server = await preview({
  root, logLevel: "error", preview: { port: PORT, strictPort: true },
  plugins: [{
    name: "headers",
    configurePreviewServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        for (const { path, headers } of rules) if (covers(path, request.url!)) for (const [name, value] of headers) response.setHeader(name, value);
        next();
      });
    },
  }],
});

const names = Object.keys(engines) as EngineName[], asked = process.argv.slice(2);
const chosen = asked.length ? names.filter((name) => asked.includes(name)) : names;
if (chosen.length === 0) throw new Error(`There is no such browser: ${asked.join(" ")}`);
let failures = 0;
async function check(what: string, run: () => Promise<string | void>): Promise<void> {
  try {
    const found = await run();
    console.log(`ok    ${what}${found ? `: ${found}` : ""}`);
  } catch (error) {
    failures++;
    console.log(`FAIL  ${what}\n      ${(error as Error).message.split("\n")[0]}`);
  }
}
/** Goes in by the landing page, if it is there, and waits for the machine. */
const ready = async (page: Page) => {
  if (await page.isVisible("#enter")) await page.click("#enter");
  await page.waitForSelector("#start:not([disabled])", { timeout: 30_000 });
};

await Promise.all(chosen.map((name) => withBrowser(name, async (browser) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), page = await context.newPage();
  const faults: string[] = [], asked = new Set<string>();
  const listen = (page: Page) => {
    page.on("pageerror", (e) => faults.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") faults.push(m.text()); });
    page.on("request", (r) => asked.add(r.url()));
  };
  listen(page);

  await check(`${name}: opens, and the first load is small enough`, async () => {
    const answer = await page.goto(HOME);
    expect(answer!.headers()["content-security-policy"] !== undefined, "the security headers are missing");
    await ready(page);
    const files = [...asked].filter((url) => url.startsWith(HOME)).map((url) => join(dist, new URL(url).pathname === "/" ? "index.html" : new URL(url).pathname));
    const bytes = files.reduce((sum, file) => sum + (/\.(woff2|png)$/.test(file) ? statSync(file).size : gzipSync(readFileSync(file)).length), 0);
    expect(bytes < MOST_BYTES, `the first load is ${bytes} bytes`);
    return `${(bytes / 1e6).toFixed(2)} MB compressed, ${files.length} files`;
  });
  // These do not depend on each other, so they go side by side, each on its own page.
  const second = await context.newPage();
  listen(second);
  await Promise.all([
    check(`${name}: the opening machine runs to its end`, async () => {
      await page.click("#start");
      await page.waitForFunction(() => document.querySelector("#start")!.textContent === "Run it again", undefined, { timeout: 60_000 });
      expect(!(await page.getAttribute("#fix", "class"))?.includes("wanted"), "the opening machine did not do its job");
    }),
    (async () => {
      await check(`${name}: invents a machine, and looks inside it`, async () => {
        await second.goto(HOME);
        await ready(second);
        await second.check("input[value=sensible]", { force: true });
        await second.click("#invent");
        await second.waitForFunction(() => document.querySelector("#invent")!.textContent === "Invent", undefined, { timeout: 90_000 });
        const number = await second.innerText("#number");
        expect(number.startsWith("No. "), `no machine was invented: "${number}"`);
        await second.click("#look");
        await second.waitForFunction(() => document.querySelectorAll(".marks i").length === 40, undefined, { timeout: 60_000 });
        await second.click("#look");
      });
      await check(`${name}: a link leads to the same machine`, async () => {
        const drawn = await second.getAttribute("canvas", "aria-label");
        await second.click("#share");
        await second.waitForFunction(() => location.hash.length > 1);
        const other = await context.newPage();
        await other.goto(second.url(), { waitUntil: "commit" });
        await other.waitForSelector("#landing", { state: "attached" });
        expect(!await other.isVisible("#landing"), "the landing page gets in the way of a link");
        await ready(other);
        await other.waitForFunction(() => /It works/.test(document.querySelector<HTMLElement>("#caption")!.innerText), undefined, { timeout: 20_000 });
        expect(await other.getAttribute("canvas", "aria-label") === drawn, "the link leads to another machine");
      });
    })(),
    check(`${name}: says so if the physics cannot start`, async () => {
      const old = await context.newPage();
      await old.addInitScript({ content: "delete globalThis.WebAssembly" });
      await old.goto(HOME);
      await old.waitForFunction(() => /physics would not start/.test(document.querySelector("#caption")!.textContent!), undefined, { timeout: 15_000 });
    }),
  ]);
  await check(`${name}: nothing is blocked, broken, or fetched from anywhere else`, async () => {
    const elsewhere = [...asked].filter((url) => !url.startsWith(HOME) && !/^(data|blob):/.test(url));
    expect(elsewhere.length === 0, `asks for ${elsewhere.join(", ")}`);
    expect(faults.length === 0, faults.join("; "));
    expect(await page.evaluate(() => !("stageDoor" in window)), "the stage door was left open");
  });
})));
await check("every file is small enough for Cloudflare, which allows 25 MiB", async () => {
  for (const file of readdirSync(dist, { recursive: true, encoding: "utf8" })) expect(statSync(join(dist, file)).size < 25 * 2 ** 20, `${file} is too big`);
});
await server.close();
process.exit(failures > 0 ? 1 : 0);
