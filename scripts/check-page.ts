/**
 * `npm run check:page`: uses the page as a visitor would, in three browser engines.
 * Prints one line for each thing checked and exits non-zero if any fails.
 * Words after the command pick the checks whose names contain them.
 */
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import type { Machine } from "../src/sim/machine.ts";
import type { Player } from "../src/ui/player.ts";
import type { Stage } from "../src/ui/stage.ts";
import { firstBell } from "../src/machines/first-bell.ts";
import { engines, withBrowser, type EngineName } from "./browsers.ts";

declare const stageDoor: { stage: Stage; player: Player; show(machine: Machine): void };

const PORT = 5198;
const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();

const view = (page: Page) => page.evaluate(() => ({ ...stageDoor.stage.camera.view }));
const pressed = (page: Page, id: string) => page.getAttribute(id, "aria-pressed");
const caption = (page: Page) => page.innerText("#caption");
const phase = (page: Page, wanted: string) => page.waitForFunction((p) => stageDoor.player.phase === p, wanted, { timeout: 40_000 });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function expect(ok: boolean, what: string): void { if (!ok) throw new Error(what); }

const calm: BrowserContextOptions = { reducedMotion: "reduce" };
const CHECKS: Record<string, { options?: BrowserContextOptions; run(page: Page, name: EngineName): Promise<void> }> = {
  "keyboard alone runs a machine to its end, and it is told aloud": {
    async run(page, name) {
      const said: string[] = [];
      await page.exposeFunction("heard", (text: string) => said.push(text));
      await page.evaluate(() => new MutationObserver(() => (window as never as { heard(t: string): void }).heard(document.querySelector("#spoken")!.textContent)).observe(document.querySelector("#spoken")!, { childList: true }));
      const reached = new Set<string>();
      for (let i = 0; i < 24; i++) {
        // Safari leaves buttons out of the Tab order unless Option is held, or its settings say otherwise.
        await page.keyboard.press(name === "webkit" ? "Alt+Tab" : "Tab");
        reached.add(await page.evaluate(() => { const e = document.activeElement as HTMLInputElement; return e.id || e.name || e.tagName; }));
      }
      // A group of choices is one stop. Its arrow keys do the rest.
      for (const id of ["CANVAS", "follow", "whole", "nearer", "further", "sound", "start", "speed", "stepwise", "goal", "level", "invent"]) expect(reached.has(id), `Tab never gets to ${id}`);
      await page.focus("#start");
      await page.keyboard.press("Enter");
      await phase(page, "finished");
      const last = await caption(page);
      expect(/rings/.test(last), `the last caption was "${last}"`);
      await page.waitForFunction((text) => document.querySelector("#spoken")!.textContent === text, last, { timeout: 15_000 });
      expect(said.length >= 3, `only ${said.length} captions were read out`);
      expect(await page.innerText("#start") === "Run it again", "the button does not offer another run");
    },
  },
  "step by step stops at every part and lights its letter": {
    async run(page) {
      await page.check("#stepwise");
      for (const [i, { type }] of firstBell.parts.entries()) {
        await page.click("#start");
        await phase(page, "waiting");
        const lit = await page.innerText("#chain .lit i");
        expect(lit === "ABCDEFG"[i], `after ${i + 1} presses ${lit} is lit, not the ${type}`);
        const clock = () => page.evaluate(() => stageDoor.player.clock), then = await clock();
        await page.waitForTimeout(150);
        expect(then === await clock(), "time goes on while waiting");
      }
      // The bell is struck and rung at the same moment, so there is nothing left to wait for.
      await page.click("#start");
      await phase(page, "finished");
    },
  },
  "the visitor can take the view at any time, and give it back": {
    async run(page) {
      await page.click("#start");
      const box = (await page.locator("canvas").boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
      const moved = async (how: string, act: () => Promise<void>) => {
        const before = await view(page);
        await act();
        await page.waitForTimeout(100);
        expect(!same(before, await view(page)), `${how} does nothing`);
        expect(await pressed(page, "#follow") === "false", `${how} does not take over from the camera`);
        const mine = await view(page);
        await page.waitForTimeout(400);
        expect(same(mine, await view(page)), `the camera takes the view back after ${how}`);
      };
      await moved("dragging", async () => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 90, y + 40, { steps: 5 }); await page.mouse.up(); });
      await page.click("#follow");
      expect(await pressed(page, "#follow") === "true", "Follow does not go back to following");
      await moved("scrolling", async () => { await page.mouse.move(x, y); await page.mouse.wheel(0, -200); });
      await page.click("#follow");
      await moved("+", () => page.click("#nearer"));
      await moved("−", () => page.click("#further"));
      await page.focus("canvas");
      await moved("an arrow key", () => page.keyboard.press("ArrowLeft"));
      await moved("the plus key", () => page.keyboard.press("+"));
      await page.click("#whole");
      await page.waitForFunction(() => { const { view, overview } = stageDoor.stage.camera; return Math.abs(view.zoom - overview.zoom) < 0.01; });
    },
  },
  "reduced motion: the view stays still": {
    options: calm,
    async run(page) {
      const before = await view(page);
      expect(await pressed(page, "#whole") === "true", "it does not start on the whole machine");
      await page.click("#start");
      for (let i = 0; i < 30; i++) {
        await page.waitForTimeout(150);
        expect(same(before, await view(page)), "the view moved by itself");
      }
      expect(await page.evaluate(() => stageDoor.player.scene().effects!.length) === 0, "there is dust in the air");
    },
  },
  "reduced motion: step by step, the view jumps once for each step": {
    options: calm,
    async run(page) {
      await page.check("#stepwise");
      for (let i = 0; i < 4; i++) {
        const views = new Set<string>();
        await page.click("#start");
        while (await page.evaluate(() => stageDoor.player.phase) === "running") views.add(JSON.stringify(await view(page)));
        views.add(JSON.stringify(await view(page)));
        expect(views.size <= 2, `the view was in ${views.size} places during step ${i + 1}`);
      }
      await page.click("#nearer");
      const mine = await view(page);
      await page.click("#start");
      await phase(page, "waiting");
      expect(same(mine, await view(page)), "the next step takes the view away from the visitor");
    },
  },
  "sound is off until asked for, and fades with the machine": {
    async run(page) {
      await page.evaluate(() => {
        const made: AudioContext[] = [], Real = window.AudioContext;
        Object.assign(window, { made, AudioContext: class extends Real { constructor() { super(); made.push(this); } } });
      });
      const state = () => page.evaluate(() => (window as never as { made: AudioContext[] }).made.map((c) => c.state).join());
      await page.click("#start");
      await page.waitForTimeout(500);
      expect(await state() === "", "there is an audio context before Sound is pressed");
      await page.click("#sound");
      await page.waitForFunction(() => (window as never as { made: AudioContext[] }).made[0]?.state === "running", null, { timeout: 5000 });
      const hide = (hidden: boolean) => page.evaluate((value) => {
        Object.defineProperty(document, "hidden", { configurable: true, value });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
      await hide(true);
      await page.waitForFunction(() => (window as never as { made: AudioContext[] }).made[0]!.state === "suspended", null, { timeout: 5000 });
      await hide(false);
      await page.waitForFunction(() => (window as never as { made: AudioContext[] }).made[0]!.state === "running", null, { timeout: 5000 });
      await phase(page, "finished");
      await page.click("#sound");
      await page.waitForFunction(() => (window as never as { made: AudioContext[] }).made[0]!.state === "suspended", null, { timeout: 5000 });
    },
  },
  "every material can be heard, dies away, and never goes past full loudness": {
    async run(page) {
      const heard = await page.evaluate(async () => {
        const load = (path: string) => import(/* @vite-ignore */ path);
        const [{ Sound }, { VOICES }] = await Promise.all([load("/src/sound/sound.ts"), load("/src/sound/voices.ts")]) as [typeof import("../src/sound/sound.ts"), typeof import("../src/sound/voices.ts")];
        const materials = Object.keys(VOICES) as (keyof typeof VOICES)[];
        const bodies = materials.map((material, id) => ({ id, part: 0, role: "", moves: true, rest: { x: 0, y: 0, angle: 0 }, material, shapes: [{ kind: "ball", x: 0, y: 0, r: 0.15, material } as const] }));
        const listen = async (act: (sound: InstanceType<typeof Sound>) => void) => {
          const context = new OfflineAudioContext(2, 5 * 44_100, 44_100);
          act(new Sound(context));
          const samples = (await context.startRendering()).getChannelData(0), loud = samples.map(Math.abs);
          return { peak: loud.reduce((a, b) => Math.max(a, b), 0), end: loud.findLastIndex((v) => v > 0.003) / 44_100 };
        };
        const knock = (body: number, jolt: number) => ({ tick: 0, body, against: body, jolt, way: { x: 0, y: 1 }, at: { x: 0, y: 0 } });
        const each = await Promise.all(materials.map(async (name, i) => ({
          name, soft: await listen((s) => s.knock(knock(i, 1), bodies as never, 0, 0)), hard: await listen((s) => s.knock(knock(i, 6), bodies as never, 0, 0)),
        })));
        const crowd = await listen((s) => { s.ring(0); s.pop(0, 0); s.run(0, "fan", 0); materials.forEach((_, i) => s.knock(knock(i, 9), bodies as never, 0, 0)); });
        return { each, crowd };
      });
      for (const { name, soft, hard } of heard.each) {
        expect(soft.peak > 0.02, `${name} at 1 m/s peaks at ${soft.peak.toFixed(3)}`);
        expect(hard.peak > soft.peak * 2 && hard.peak <= 1, `${name} peaks at ${hard.peak.toFixed(3)} at 6 m/s and ${soft.peak.toFixed(3)} at 1`);
        expect(hard.end < 4.5, `${name} is still going after ${hard.end.toFixed(1)} s`);
      }
      expect(heard.crowd.peak <= 1, `everything at once peaks at ${heard.crowd.peak.toFixed(2)}`);
    },
  },
  "a broken machine says where it stopped, and why": {
    async run(page) {
      const machine = { ...firstBell, parts: firstBell.parts.map((p, i) => (i === 3 ? { ...p, x: p.x - 30 } : p)) };
      await page.evaluate((m) => stageDoor.show(m), machine);
      await page.click("#start");
      // Soon after everything has stopped, not at the end of the time limit.
      await phase(page, "finished");
      const clock = await page.evaluate(() => stageDoor.player.clock);
      expect(clock < 20, `it took ${clock.toFixed(0)} seconds to say so`);
      const text = await caption(page);
      expect(/missed .*\(D\)\. The chain stops there\./.test(text), `it says "${text}"`);
    },
  },
  "inventing can be cancelled, and ends with a machine that works": {
    async run(page) {
      const title = await page.innerText("#title");
      await page.click("#invent");
      await page.waitForFunction(() => /^Attempt/.test(document.querySelector("#caption")!.textContent), null, { timeout: 20_000 });
      expect(await page.isDisabled("#start"), "Start can be pressed in the middle of inventing");
      await page.click("#invent");
      expect(await page.innerText("#title") === title && await page.innerText("#number") === "No. 1", "cancelling does not bring back the last machine");
      await page.check("input[value=sensible]", { force: true });
      await page.click("#invent");
      await page.waitForFunction(() => /^(It took|Nothing)/.test(document.querySelector("#caption")!.textContent), null, { timeout: 65_000 });
      await page.click("#start");
      await phase(page, "finished");
      expect(await page.evaluate(() => stageDoor.player.report.reached), "the machine did not work");
    },
  },
  "when nothing works it admits so, and shows one made earlier": {
    async run(page) {
      await page.evaluate(() => {
        window.Worker = class extends EventTarget {
          postMessage() { setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data: undefined })), 50); }
          terminate() {}
        } as never;
      });
      await page.click("#invent");
      await page.waitForFunction(() => document.querySelector("#number")!.textContent === "Made earlier");
      expect(/^Nothing worked in/.test(await caption(page)), "the caption does not admit it");
    },
  },
};

const FINGERS = "two fingers magnify the drawing on a phone";
async function pinch(browser: Browser): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector("#start:not([disabled])");
  const client = await page.context().newCDPSession(page), { x, y, width, height } = (await page.locator("canvas").boundingBox())!;
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", apart?: number) => client.send("Input.dispatchTouchEvent", {
    type, touchPoints: apart === undefined ? [] : [-1, 1].map((side, id) => ({ x: x + width / 2 + side * apart, y: y + height / 2, id })),
  });
  const before = await view(page);
  await touch("touchStart", 40);
  for (let apart = 45; apart <= 80; apart += 5) await touch("touchMove", apart);
  await touch("touchEnd");
  const after = await view(page);
  await page.close();
  const grew = after.zoom / before.zoom;
  expect(grew > 1.7 && grew < 2.1, `fingers moved twice as far apart, and the drawing grew ${grew.toFixed(2)} times`);
}

const words = process.argv.slice(2);
const wanted = (what: string) => words.length === 0 || words.some((word) => what.includes(word));
let failures = 0;
await Promise.all((Object.keys(engines) as EngineName[]).map((name) => withBrowser(name, async (browser) => {
  const verdict = async (what: string, check: () => Promise<void>) => {
    try {
      await check();
      console.log(`ok    ${name}: ${what}`);
    } catch (error) {
      failures++;
      console.log(`FAIL  ${name}: ${what}\n      ${(error as Error).message.split("\n")[0]}`);
    }
  };
  // Two at a time: more would slow each other's animation down.
  const queue = Object.entries(CHECKS).filter(([what]) => wanted(what));
  await Promise.all([1, 2].map(async () => {
    for (let next; (next = queue.shift());) {
      const [what, { options, run }] = next;
      await verdict(what, async () => {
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
      });
    }
  }));
  // Only Chromium lets a script put two fingers on the glass.
  if (name === "chromium" && wanted(FINGERS)) await verdict(FINGERS, () => pinch(browser));
})));
await server.close();
process.exit(failures > 0 ? 1 : 0);
