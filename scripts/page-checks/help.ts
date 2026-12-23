import type { BrowserContextOptions, Page } from "@playwright/test";
import type { Machine } from "../../src/sim/machine.ts";
import type { Vec } from "../../src/sim/math.ts";
import type { Player } from "../../src/ui/player.ts";
import type { Stage } from "../../src/ui/stage.ts";
import type { Workbench } from "../../src/ui/workbench.ts";
import type { EngineName } from "../browsers.ts";

declare global {
  /** Left on the page for scripts, except in the built site. */
  const stageDoor: { stage: Stage; player: Player; show(machine: Machine): void; readonly exhibit: { machine: Machine }; readonly bench: Workbench | undefined };
}

/** Things to check, each on a fresh page, by what they show to be true. `only` is for what a script cannot do in every browser, `outside` for what starts on the landing page. */
export type Checks = Record<string, { readonly options?: BrowserContextOptions; readonly only?: EngineName; readonly outside?: boolean; run(page: Page, name: EngineName): Promise<void> }>;

export const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 };

/** What is seen: the place at the middle of the top edge, and how near. The bottom edge moves when there is no caption, which moves nothing else. */
export const view = (page: Page) => page.evaluate(() => {
  const { view: { x, y, zoom }, size } = stageDoor.stage.camera, round = (n: number) => Math.round(n * 1e6) / 1e6;
  return { x: round(x), top: round(y + size.height / 2 / zoom), zoom: round(zoom) };
});
export const pressed = (page: Page, id: string) => page.getAttribute(id, "aria-pressed");
export const caption = (page: Page) => page.innerText("#caption");
export const phase = (page: Page, wanted: string) => page.waitForFunction((p) => stageDoor.player.phase === p, wanted, { timeout: 40_000 });
export const machineOn = (page: Page): Promise<Machine> => page.evaluate(() => stageDoor.exhibit.machine);
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function expect(ok: boolean, what: string): void { if (!ok) throw new Error(what); }

/** Waits for the caption to say something, and returns it. */
export async function told(page: Page, what: RegExp, timeout = 10_000): Promise<string> {
  try {
    await page.waitForFunction(([source, flags]) => new RegExp(source!, flags).test(document.querySelector<HTMLElement>("#caption")!.innerText), [what.source, what.flags], { timeout });
  } catch {
    throw new Error(`the caption is "${await caption(page)}", not ${what}`);
  }
  return caption(page);
}

/** Waits for the view to come to rest. */
export async function settled(page: Page): Promise<void> {
  for (let before: unknown, now: unknown = await view(page); !same(before, now);) {
    await page.waitForTimeout(120);
    [before, now] = [now, await view(page)];
  }
}

/** Where a place in the machine, in metres, is on the page. */
export const onPage = (page: Page, at: Vec): Promise<Vec> => page.evaluate(({ x, y }) => {
  const { view, size } = stageDoor.stage.camera, { left, top } = document.querySelector("canvas")!.getBoundingClientRect();
  return { x: left + size.width / 2 + (x - view.x) * view.zoom, y: top + size.height / 2 - (y - view.y) * view.zoom };
}, at);

/** Drags with the mouse, from a place in the machine and by so many pixels. */
export async function drag(page: Page, from: Vec, by: Vec): Promise<void> {
  await settled(page);
  const { x, y } = await onPage(page, from);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by.x, y + by.y, { steps: 6 });
  await page.mouse.up();
}

/** Fingers on the glass, wherever they are now. Only Chromium lets a script do this. */
export async function fingers(page: Page): Promise<(type: "touchStart" | "touchMove" | "touchEnd", ...at: Vec[]) => Promise<void>> {
  const client = await page.context().newCDPSession(page);
  return async (type, ...at) => void (await client.send("Input.dispatchTouchEvent", { type, touchPoints: at.map((spot, id) => ({ ...spot, id })) }));
}
