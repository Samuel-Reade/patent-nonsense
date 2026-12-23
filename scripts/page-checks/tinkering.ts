import type { Page } from "@playwright/test";
import { firstBell } from "../../src/machines/first-bell.ts";
import { encode } from "../../src/share/link.ts";
import type { Machine } from "../../src/sim/machine.ts";
import { caption, drag, expect, fingers, machineOn, onPage, phase, phone, pressed, same, settled, told, view, type Checks } from "./help.ts";

const seesaw = firstBell.parts[3]!;
/** The opening machine with its seesaw so far to the left. */
const beside = (far: number): Machine => ({ ...firstBell, parts: firstBell.parts.map((p, i) => (i === 3 ? { ...p, x: Math.round((p.x - far) * 100) / 100 } : p)) });
/** Too far to be struck, and at 1.2 m the tire goes past it and does its job for it. */
const broken = beside(2.6), skipping = beside(1.2);
const present = (page: Page, machine: Machine) => page.evaluate((m) => stageDoor.show(m), machine);
const works = (page: Page) => page.evaluate(() => stageDoor.player.report.reached);

/** Gives the page a clipboard that a script can look into, or one that refuses. */
const clipboard = (page: Page, refuse = false) => page.evaluate((refuse) => {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
    writeText: (text: string) => (refuse ? Promise.reject(new Error("no")) : void Object.assign(window, { copied: text })),
  } });
}, refuse);

export const TINKERING: Checks = {
  "with a mouse, parts can be dragged, turned and taken out, and all of it undone": {
    async run(page) {
      await page.click("#tinker");
      await drag(page, seesaw, { x: -40, y: 30 });
      const moved = (await machineOn(page)).parts[3]!;
      expect(moved.x < seesaw.x - 0.2 && moved.y < seesaw.y - 0.2, `the seesaw went from ${seesaw.x}, ${seesaw.y} to ${moved.x}, ${moved.y}`);
      await told(page, /^Moved the seesaw \(D\) .* left and .* down\.$/);
      expect(await page.innerText("#number") === "No. 1, altered", "the number does not say that it has been altered");

      const handle = await page.evaluate(() => stageDoor.bench!.scene(stageDoor.stage.camera.view.zoom).handle!.at);
      await drag(page, handle, { x: 40, y: 40 });
      expect((await machineOn(page)).parts[3]!.tilt! < 0, "the handle does not turn it");
      await told(page, /^Turned the seesaw \(D\) to \d+° right\.$/);

      await page.click("#remove");
      await told(page, /^Took out the seesaw\./);
      expect((await machineOn(page)).parts.length === 6, "it is still there");
      for (let i = 0; i < 3; i++) await page.click("#undo");
      expect(same(await machineOn(page), firstBell) && await page.innerText("#number") === "No. 1", "undoing does not bring the machine back");
      await page.click("#undo");
      await told(page, /nothing left to undo/);

      // Dropped on top of something else, it goes back.
      const tire = await onPage(page, firstBell.parts[2]!), from = await onPage(page, seesaw);
      await drag(page, seesaw, { x: tire.x - from.x, y: tire.y - from.y });
      await told(page, /no room/);
      expect(same(await machineOn(page), firstBell), "it was left on top of the tire");

      // Bare paper still moves the view.
      const before = await view(page), box = (await page.locator("main canvas").boundingBox())!;
      await page.mouse.move(box.x + 60, box.y + box.height - 60);
      await page.mouse.down();
      await page.mouse.move(box.x + 160, box.y + box.height - 80, { steps: 4 });
      await page.mouse.up();
      expect(!same(before, await view(page)), "dragging bare paper does nothing");
    },
  },
  "with a keyboard alone, a machine can be broken, run and fixed": {
    async run(page, name) {
      const press = async (id: string) => { await page.focus(id); await page.keyboard.press("Enter"); };
      await press("#tinker");
      await page.focus("canvas");
      for (let i = 0; i < 4; i++) await page.keyboard.press("n");
      await told(page, /^The seesaw \(D\)\./);
      await page.keyboard.press("Shift+ArrowUp");
      await told(page, /^Moved the seesaw \(D\) 0\.01 m up\.$/);
      await page.keyboard.press(name === "webkit" ? "Meta+z" : "Control+z");
      await told(page, /^Undone\.$/);
      expect(same(await machineOn(page), firstBell), "undoing does not bring it back");
      // The list of parts works just as well as the drawing.
      await page.focus("#chain button[data-piece='3']");
      for (let i = 0; i < 26; i++) await page.keyboard.press("ArrowLeft");
      const moved = (await machineOn(page)).parts[3]!;
      expect(Math.abs(moved.x - (seesaw.x - 2.6)) < 0.001, `26 presses moved it from ${seesaw.x} to ${moved.x}`);
      const text = await caption(page);
      await page.waitForFunction((t) => document.querySelector("#spoken")!.textContent === t, text, { timeout: 5000 });

      await press("#start");
      await phase(page, "finished");
      await told(page, /missed .*\(D\)\. The chain stops there\.$/);
      await press("#fix");
      await told(page, /^Mended by .*\. Nothing else was touched\.$/, 65_000);
      expect(await page.innerText("#number") === "No. 1, mended", "the number does not say that it has been mended");
      await press("#start");
      await phase(page, "finished");
      expect(await works(page), "it was called mended, but does not work");
    },
  },
  "fixing can be cancelled at once, and leaves the machine as it was": {
    async run(page) {
      await present(page, broken);
      await page.click("#fix");
      await told(page, /^Idea \d/, 20_000);
      expect(await page.isDisabled("#start") && await page.isDisabled("#invent"), "other things can be started in the middle of it");
      const began = performance.now();
      await page.evaluate(async () => {
        document.querySelector<HTMLElement>("#fix")!.click();
        for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      });
      const took = performance.now() - began;
      expect(took < 250, `cancelling took ${took.toFixed(0)} ms`);
      expect(await page.isEnabled("#start") && await page.innerText("#fix") === "Fix it", "the buttons are not back");
      expect(same(await machineOn(page), broken), "the machine has changed");
    },
  },
  "a machine that works needs no fixing": {
    async run(page) {
      await page.click("#fix");
      await told(page, /^There is nothing to fix\. It works\.$/);
      expect(same(await machineOn(page), firstBell), "it was changed all the same");
    },
  },
  "when nothing mends it, it says so and pretends nothing": {
    async run(page) {
      await present(page, broken);
      await page.evaluate((machine) => {
        window.Worker = class extends EventTarget {
          postMessage() {
            const say = (data: unknown) => this.dispatchEvent(new MessageEvent("message", { data }));
            setTimeout(() => { say({ tried: { ...machine, step: 3, outcome: "missed" } }); say({ done: true, mended: undefined }); }, 50);
          }
          terminate() {}
        } as never;
      }, broken);
      await page.click("#fix");
      await told(page, /^None of 1 idea mended it\./);
      expect(same(await machineOn(page), broken), "the machine has changed");
      await page.click("#start");
      await phase(page, "finished");
      expect(!(await works(page)), "a machine nobody mended works");
    },
  },
  "a shared link leads to exactly the same machine": {
    async run(page) {
      await page.click("#tinker");
      await page.click("#chain button[data-piece='6']");
      await page.click("#left");
      await page.click("#tinker");
      await clipboard(page);
      await page.click("#share");
      await told(page, /^Link copied\. It leads to this exact machine/);
      const copied = await page.evaluate(() => (window as never as { copied: string }).copied), sent = await machineOn(page);
      expect(copied === page.url(), `it copied ${copied}, and the page is at ${page.url()}`);
      const claims = !/does not work/.test(await caption(page));

      const other = await page.context().newPage();
      await other.goto(copied);
      const says = await told(other, claims ? /^Somebody sent you this machine\. It works\.$/ : /It does not work/, 30_000);
      const arrived = await machineOn(other);
      expect(encode(arrived) === encode(sent) && copied.endsWith(encode(arrived)), "a different machine arrived");
      await other.click("#start");
      await phase(other, "finished");
      expect(await works(other) === claims, `it says "${says}", and that is wrong`);
      // Once altered, it is no longer the machine in the link.
      await other.click("#tinker");
      await other.click("#chain button[data-piece='6']");
      await other.click("#right");
      expect(!other.url().includes("#"), "the address still leads to the machine as it was");
    },
  },
  "a link that is damaged gets an apology and a machine that works": {
    async run(page) {
      const code = encode(firstBell), home = page.url();
      for (const bad of [code.slice(0, -4), `${code.slice(0, 9)}A${code.slice(10)}`, "<img src=x onerror=alert(1)>", "%", "x".repeat(5000)]) {
        // Pasted over the address of the page as it stands.
        await page.evaluate((text) => (location.hash = text), bad);
        await told(page, /^That link (has lost something|describes something far too big)/);
        expect(page.url() === home, `the address is still ${page.url().slice(0, 60)}`);
        expect(same(await machineOn(page), firstBell), "there is something odd on the sheet");
        await page.evaluate(() => (document.querySelector("#caption")!.textContent = ""));
      }
      await page.click("#start");
      await phase(page, "finished");
      expect(await works(page), "the machine offered instead does not work");
    },
  },
  "a browser that will not copy shows the link instead": {
    async run(page) {
      await clipboard(page, true);
      await page.click("#share");
      await page.waitForSelector("#link[open]");
      const shown = await page.inputValue("#address");
      expect(shown === page.url() && shown.endsWith(encode(firstBell)), `it shows ${shown}`);
      const chosen = await page.evaluate(() => { const field = document.querySelector<HTMLInputElement>("#address")!; return document.activeElement === field && field.selectionEnd! - field.selectionStart! === field.value.length; });
      expect(chosen, "the link is not ready to be copied by hand");
      await page.keyboard.press("Escape");
      await page.waitForSelector("#link", { state: "hidden" });
      await told(page, /^The link leads to this exact machine, which works\.$/);
    },
  },
  "a machine that does its job with a part left out is not said to work": {
    async run(page) {
      await present(page, skipping);
      await page.click("#start");
      await phase(page, "finished");
      expect(await works(page), "the bell did not ring");
      await told(page, /The job gets done, but seesaw \(D\) had no part in it\.$/);
      await page.click("#look");
      await page.waitForFunction(() => /not the way it was drawn/.test(document.querySelector("#inside")!.textContent!), null, { timeout: 20_000 });
      expect(await page.locator("#inside .causes .astray").count() === 1, "the short cut is not marked");
      await clipboard(page);
      await page.click("#look");
      await page.click("#share");
      await told(page, /which does the job, if not the way it is drawn\.$/);
      await page.click("#fix");
      await told(page, /^Mended by /, 65_000);
    },
  },
  "looking inside shows what sets off what, and how reliably": {
    async run(page) {
      const inside = () => page.innerText("#inside");
      const tested = () => page.waitForFunction(() => document.querySelectorAll("#inside .marks i").length === 40, null, { timeout: 60_000 });
      await page.click("#look");
      expect(await pressed(page, "#look") === "true", "the button does not say that it is on");
      await tested();
      const passed = Number(/Worked as drawn (\d+) times out of 40/.exec(await inside())?.[1]);
      expect(passed >= 38, `it worked ${passed} times out of 40`);
      expect(await page.locator("#inside .causes li").count() === firstBell.parts.length + 2, "there is not one row for each thing");
      expect(await page.locator("#inside .causes path:not(.astray)").count() === firstBell.parts.length + 1, "there is not one line between each and the next");
      expect(await page.evaluate(() => stageDoor.player.scene().outlined !== undefined), "there are no outlines on the drawing");
      await page.click("#start");
      await page.waitForFunction(() => document.querySelectorAll("#inside .causes .fired").length >= 2 && document.querySelector("#inside .causes .lit"), null, { timeout: 20_000 });
      await page.click("#look");
      expect(await page.isHidden("#inside"), "it does not close");

      await present(page, broken);
      await page.click("#look");
      await tested();
      expect(/The chain does not reach the end\./.test(await inside()) && /Worked as drawn 0 times out of 40/.test(await inside()), "it does not own up to a broken machine");
      expect(await page.locator("#inside .causes .never").count() === 5, "it does not mark what never happened");
    },
  },
  "with fingers, one moves a part, two magnify, and a tap does neither": {
    options: phone, only: "chromium",
    async run(page) {
      const touch = await fingers(page), shift = ({ x, y }: { x: number; y: number }, dx: number, dy = 0) => ({ x: x + dx, y: y + dy });
      await page.tap("#tinker");
      await page.tap("#chain button[data-piece='3']");
      await settled(page);
      const at = await onPage(page, seesaw);

      await touch("touchStart", at);
      await touch("touchMove", shift(at, 2, 2));
      await touch("touchEnd");
      expect(same(await machineOn(page), firstBell), "a tap that trembled moved the part");

      const before = await view(page);
      await touch("touchStart", at);
      await touch("touchStart", at, shift(at, 60));
      for (let i = 1; i <= 6; i++) await touch("touchMove", shift(at, -5 * i), shift(at, 60 + 5 * i));
      await touch("touchEnd");
      expect(same(await machineOn(page), firstBell), "pinching moved the part under one of the fingers");
      const grew = (await view(page)).zoom / before.zoom;
      expect(grew > 1.7 && grew < 2.3, `fingers moved twice as far apart, and the drawing grew ${grew.toFixed(2)} times`);

      await page.tap("#follow");
      await settled(page);
      const from = await onPage(page, seesaw);
      await touch("touchStart", from);
      for (let i = 1; i <= 5; i++) await touch("touchMove", shift(from, -8 * i, 6 * i));
      await touch("touchEnd");
      const moved = (await machineOn(page)).parts[3]!;
      expect(moved.x < seesaw.x && moved.y < seesaw.y, "one finger does not move the part");
    },
  },
  "everything fits, from small phones to big screens": {
    async run(page) {
      const faults: string[] = [];
      const measure = async (mode: string) => {
        const found = await page.evaluate(() => {
          const seen = [...document.querySelectorAll<HTMLElement>("button, select, label, header p, h1, #caption, #chain, #inside")].filter((e) => e.getBoundingClientRect().width > 2);
          const name = (e: HTMLElement) => e.id || e.textContent!.trim().slice(0, 14), box = (e: HTMLElement) => e.getBoundingClientRect();
          const buttons = seen.filter((e) => e.matches(".tools button, .view button, #start, #invent, #inside"));
          return [
            ...seen.filter((e) => box(e).right > innerWidth + 0.5 || box(e).left < -0.5).map((e) => `${name(e)} sticks out`),
            ...buttons.filter((e) => e.tagName === "BUTTON" && e.scrollWidth > e.clientWidth + 1).map((e) => `${name(e)} is cut short`),
            ...seen.filter((e) => e.tagName === "BUTTON" && (box(e).width < 24 || box(e).height < 24)).map((e) => `${name(e)} is too small to hit`),
            ...buttons.flatMap((a, i) => buttons.slice(i + 1).flatMap((b) => {
              const p = box(a), q = box(b);
              return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2 ? [`${name(a)} covers ${name(b)}`] : [];
            })),
          ];
        });
        const { width, height } = page.viewportSize()!;
        faults.push(...found.map((fault) => `${width} by ${height}, ${mode}: ${fault}`));
      };
      for (const [width, height] of [[360, 640], [390, 844], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1920, 1080], [667, 375], [844, 390]] as const) {
        await page.setViewportSize({ width, height });
        await measure("ready");
        await page.click("#tinker");
        await measure("tinkering");
        await page.click("#tinker");
        await page.click("#look");
        await measure("looking inside");
        await page.click("#look");
      }
      expect(faults.length === 0, faults.join("; "));
    },
  },
};
