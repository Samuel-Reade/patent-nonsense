/**
 * Measures the page on whatever device opens it. Run `npm run dev -- --host`,
 * then open the network address it prints, plus /experiments/phone/, on a phone
 * on the same network. Nothing leaves the device: the results are only shown.
 */
import type { LevelName } from "../../src/inventor/levels.ts";
import { BUNDLED } from "../../src/machines/bundled.ts";
import type { GoalType } from "../../src/sim/goals/index.ts";
import type { Machine } from "../../src/sim/machine.ts";
import type { Player } from "../../src/ui/player.ts";
import type { Stage } from "../../src/ui/stage.ts";
import { familiesHere, inventInBackground, mendInBackground } from "../../src/worker/client.ts";

type Page = Window & { stageDoor?: { stage: Stage; player: Player; showMade(goal: GoalType, level: LevelName): void } };

const SECONDS = 9;
const results = document.querySelector("pre")!, doing = document.querySelector("#doing")!, button = document.querySelector("button")!;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const at = (list: readonly number[], share: number) => list.toSorted((a, b) => a - b)[Math.floor(list.length * share)] ?? NaN;
const note = (line: string) => (results.textContent += `${line}\n`);

/** Plays a machine on the real page, filling the screen, and counts the frames. */
async function play(goal: GoalType, level: LevelName): Promise<void> {
  const frame = document.createElement("iframe");
  frame.src = "/";
  document.body.append(frame);
  const page = frame.contentWindow as Page;
  while (!page.stageDoor) await wait(100);
  const { stage, player, showMade } = page.stageDoor;
  showMade(goal, level);
  await wait(800);
  page.document.querySelector<HTMLButtonElement>("#start")!.click();
  await wait(700);
  stage.pace.length = 0;
  const clock = player.clock, began = performance.now();
  await wait(SECONDS * 1000);
  const pace = [...stage.pace], speed = (player.clock - clock) / ((performance.now() - began) / 1000);
  frame.remove();
  note(`${goal}, ${level}: median ${(1000 / at(pace, 0.5)).toFixed(0)} fps, slowest twentieth ${(1000 / at(pace, 0.95)).toFixed(0)} fps, machine at ${(speed * 100).toFixed(0)}% of full speed`);
}

/** Times something done in the background. */
async function timed(what: string, run: (done: (worked: boolean) => void) => void): Promise<void> {
  const began = performance.now();
  const worked = await new Promise<boolean>(run);
  note(`${what}: ${((performance.now() - began) / 1000).toFixed(1)} s${worked ? "" : ", in vain"}`);
}

const without = (machine: Machine, step: number): Machine => ({ ...machine, parts: machine.parts.filter((_, i) => i !== step) });

button.addEventListener("click", async () => {
  button.hidden = true;
  results.textContent = "";
  note(`${innerWidth} x ${innerHeight} at ${devicePixelRatio}x, ${navigator.hardwareConcurrency} cores, ${familiesHere()} searches at once`);
  note(navigator.userAgent);
  await play("tea", "unreasonable");
  await play("cat", "unreasonable");
  for (const level of ["sensible", "silly", "unreasonable"] as const) {
    for (const [seed, goal] of (["bell", "tea"] as const).entries()) {
      doing.textContent = `Inventing: ${goal}, ${level}.`;
      await timed(`invent ${goal}, ${level}`, (done) => inventInBackground({ goal, level, seed }, { tried() {}, done: (machine) => done(machine !== undefined) }));
    }
  }
  for (const goal of ["bell", "lamp", "cat"] as const) {
    doing.textContent = `Mending: ${goal}.`;
    await timed(`mend ${goal}, silly, third part gone`, (done) => mendInBackground(without(BUNDLED[goal].silly, 2), { tried() {}, proving() {}, done: (mended) => done(mended !== undefined) }));
  }
  doing.textContent = "Finished. A screenshot of this is all that is needed.";
  button.hidden = false;
});
