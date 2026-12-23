import type { BrowserContextOptions } from "@playwright/test";
import { firstBell } from "../../src/machines/first-bell.ts";
import { caption, expect, fingers, phase, phone, pressed, same, settled, told, view, type Checks } from "./help.ts";

const calm: BrowserContextOptions = { reducedMotion: "reduce" };
export const RUNNING: Checks = {
  "keyboard alone runs a machine to its end, and it is told aloud": {
    async run(page, name) {
      const said: string[] = [];
      await page.exposeFunction("heard", (text: string) => said.push(text));
      await page.evaluate(() => new MutationObserver(() => (window as never as { heard(t: string): void }).heard(document.querySelector("#spoken")!.textContent)).observe(document.querySelector("#spoken")!, { childList: true }));
      const reached = new Set<string>();
      for (let i = 0; i < 30; i++) {
        // Safari leaves buttons out of the Tab order unless Option is held, or its settings say otherwise.
        await page.keyboard.press(name === "webkit" ? "Alt+Tab" : "Tab");
        reached.add(await page.evaluate(() => { const e = document.activeElement as HTMLInputElement; return e.id || e.name || e.tagName; }));
      }
      // A group of choices is one stop. Its arrow keys do the rest.
      for (const id of ["CANVAS", "follow", "whole", "nearer", "further", "sound", "tinker", "fix", "look", "share", "start", "speed", "stepwise", "goal", "level", "invent"]) expect(reached.has(id), `Tab never gets to ${id}`);
      await page.focus("#start");
      await page.keyboard.press("Enter");
      await phase(page, "finished");
      await page.waitForFunction(() => /bell/.test(document.querySelector("#spoken")!.textContent!), null, { timeout: 15_000 });
      expect(said.length >= 3, `only ${said.length} captions were read out`);
      expect(await page.innerText("#start") === "Run it again", "the button does not offer another run");
    },
  },
  "a run stays on one screen: the machine keeps still, nothing is written under it, and the drawing reaches down to the list": {
    async run(page) {
      const gap = () => page.evaluate(() => document.querySelector("#chain li")!.getBoundingClientRect().top - document.querySelector(".drawing")!.getBoundingClientRect().bottom);
      await settled(page);
      const before = await view(page), apart = await gap();
      await page.click("#start");
      expect(await gap() < 16 && apart > 40, `the list is ${await gap()} pixels under the drawing, and was ${apart}`);
      for (let going = true; going;) {
        going = await page.evaluate(() => stageDoor.player.phase) === "running";
        expect(same(before, await view(page)), "the machine moved or changed size");
        expect(await caption(page) === "", `it says "${await caption(page)}"`);
        await page.waitForTimeout(60);
      }
      expect(await page.evaluate(() => stageDoor.player.report.reached), "the machine did not work");
    },
  },
  "on a phone the view follows the action": {
    options: phone, only: "chromium",
    async run(page) {
      expect(await pressed(page, "#follow") === "true", "it does not start out following");
      const before = await view(page);
      await page.tap("#start");
      await phase(page, "finished");
      expect(!same(before, await view(page)), "the view never moved");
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
      const box = (await page.locator("main canvas").boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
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
  "reduced motion on a phone: step by step, the view jumps once for each step": {
    options: { ...calm, viewport: phone.viewport! },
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
        const [{ Sound }, { VOICES }] = await Promise.all([load("/src/sound/sound.ts"), load("/src/sound/voices.ts")]) as [typeof import("../../src/sound/sound.ts"), typeof import("../../src/sound/voices.ts")];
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
  "inventing can be cancelled, ends with a machine that works, and every idea is counted": {
    async run(page) {
      const title = await page.innerText("#title");
      await page.click("#invent");
      await page.waitForFunction(() => /^Attempt/.test(document.querySelector("#caption")!.textContent), null, { timeout: 20_000 });
      expect(await page.isDisabled("#start"), "Start can be pressed in the middle of inventing");
      await page.click("#invent");
      expect(await page.innerText("#title") === title && await page.innerText("#number") === "No. 1", "cancelling does not bring back the last machine");
      await page.check("input[value=sensible]", { force: true });
      await page.click("#invent");
      const said = await told(page, /^(It took|Nothing)/, 65_000);
      await page.click("#start");
      await phase(page, "finished");
      expect(await page.evaluate(() => stageDoor.player.report.reached), "the machine did not work");

      // Every idea is accounted for, those that failed most of all.
      const attempts = /^It took ([\d,]+)/.exec(said)?.[1];
      if (!attempts) return;
      await page.click("#look");
      expect((await page.innerText("#inside")).includes(`Invented just now, in ${attempts} attempt`), "looking inside does not say how many attempts it took");
      const counts = (await page.locator("#inside dd").allInnerTexts()).map((text) => Number(text.replaceAll(",", "")));
      expect(counts.reduce((a, b) => a + b, 0) === Number(attempts.replaceAll(",", "")), `the reasons add up to ${counts.join(" + ")}, not ${attempts}`);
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
  "two fingers magnify the drawing on a phone": {
    options: phone, only: "chromium",
    async run(page) {
      const touch = await fingers(page), { x, y, width, height } = (await page.locator("main canvas").boundingBox())!;
      const pair = (apart: number) => [-1, 1].map((side) => ({ x: x + width / 2 + side * apart, y: y + height / 2 }));
      const before = await view(page);
      await touch("touchStart", ...pair(40));
      for (let apart = 45; apart <= 80; apart += 5) await touch("touchMove", ...pair(apart));
      await touch("touchEnd");
      const grew = (await view(page)).zoom / before.zoom;
      expect(grew > 1.7 && grew < 2.1, `fingers moved twice as far apart, and the drawing grew ${grew.toFixed(2)} times`);
    },
  },
};
