/**
 * `npm run film`: films the page for the README, and takes the picture that is
 * shown with links to the site. Needs ffmpeg. Words after the command pick
 * among "running", "inventing" and "preview".
 */
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";
import { createServer } from "vite";
import type {} from "./page-checks/help.ts";

const root = fileURLToPath(new URL("..", import.meta.url)), PORT = 6300 + (process.pid % 500);
const words = process.argv.slice(2), wanted = (word: string) => words.length === 0 || words.includes(word);
const server = await createServer({ root, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chromium" });

async function open(width: number, height: number, scale: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.addInitScript({ content: "globalThis.__name = (f) => f" });
  await page.goto(`http://localhost:${PORT}/`);
  await page.click("#enter");
  await page.waitForSelector("#start:not([disabled])");
  return page;
}

/** Films the page while something happens on it. Every frame is shown for as long as it really lasted. */
async function film(page: Page, file: string, action: () => Promise<void>): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "patent-film-"));
  const frames: { at: number; name: string }[] = [], saving: Promise<void>[] = [];
  const client = await page.context().newCDPSession(page);
  client.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const name = `${String(frames.length).padStart(5, "0")}.jpg`;
    frames.push({ at: metadata.timestamp!, name });
    saving.push(writeFile(join(folder, name), Buffer.from(data, "base64")));
    void client.send("Page.screencastFrameAck", { sessionId });
  });
  await client.send("Page.startScreencast", { format: "jpeg", quality: 95, everyNthFrame: 3 });
  await action();
  await client.send("Page.stopScreencast");
  await Promise.all(saving);
  const list = frames.map(({ at, name }, i) => `file '${name}'\nduration ${((frames[i + 1]?.at ?? at + 0.1) - at).toFixed(4)}`).join("\n");
  await writeFile(join(folder, "list.txt"), list);
  // No dithering: it is an ink drawing, and flat areas keep the file small.
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-i", join(folder, "list.txt"), "-vf",
    "fps=10,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=80:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", join(root, file)]);
  await rm(folder, { recursive: true });
  console.log(`${file}: ${frames.length} frames filmed, ${((await stat(join(root, file))).size / 1e6).toFixed(1)} MB`);
}

await Promise.all([
  wanted("running") && (async () => {
    const page = await open(1300, 820, 1);
    await film(page, "docs/running.gif", async () => {
      await page.waitForTimeout(900);
      await page.click("#start");
      await page.waitForFunction(() => stageDoor.player.phase === "finished", undefined, { timeout: 60_000 });
      await page.waitForTimeout(1500);
    });
  })(),
  wanted("inventing") && (async () => {
    const page = await open(1300, 820, 1);
    await film(page, "docs/inventing.gif", async () => {
      await page.waitForTimeout(400);
      await page.click("#invent");
      await page.waitForFunction(() => document.querySelector("#invent")!.textContent === "Invent", undefined, { timeout: 70_000 });
      await page.waitForTimeout(2000);
    });
  })(),
  wanted("preview") && (async () => {
    const page = await open(1200, 630, 1);
    await page.addStyleTag({ content: ".controls, .tools, .view, #chain { display: none !important } body { min-height: 0 }" });
    // The buttons are hidden, but still there to be pressed.
    await page.evaluate(() => { for (const id of ["#whole", "#start"]) document.querySelector<HTMLButtonElement>(id)!.click(); });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: join(root, "public/preview.png") });
  })(),
]);
await browser.close();
await server.close();
process.exit(0);
