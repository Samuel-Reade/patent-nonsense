import type { Tried } from "../inventor/invent.ts";
import type { LevelName } from "../inventor/levels.ts";
import { BUNDLED } from "../machines/bundled.ts";
import { firstBell } from "../machines/first-bell.ts";
import { seconds } from "../sim/constants.ts";
import { GOAL_TYPES, GOALS, type GoalType } from "../sim/goals/index.ts";
import type { Machine } from "../sim/machine.ts";
import { PARTS } from "../sim/parts/index.ts";
import { loadPhysics } from "../sim/physics.ts";
import { inventInBackground } from "../worker/client.ts";
import { Player } from "./player.ts";
import { Sketcher } from "./sketcher.ts";
import { Stage } from "./stage.ts";
import "./style.css";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = find<HTMLCanvasElement>("canvas");
const start = find<HTMLButtonElement>("#start");
const inventButton = find<HTMLButtonElement>("#invent");
const goalChoice = find<HTMLSelectElement>("#goal");
const status = find("#status");
const chain = find("#chain");

const VERDICT: Record<Tried["outcome"], string> = {
  kept: "That works.",
  crowded: "No room.",
  missed: "Missed.",
  unsteady: "Too fussy.",
  cornered: "Nowhere to go from there.",
  works: "Fell apart.",
  order: "Went off in the wrong order.",
  watchable: "Over too soon.",
  sturdy: "Not reliable enough.",
  shortcut: "Works with a step missing, so that step is no use.",
  premature: "Went off by itself.",
  accepted: "Passed every check.",
};

goalChoice.replaceChildren(...GOAL_TYPES.map((type) => new Option(GOALS[type].name, type)));

await loadPhysics();

const stage = new Stage(canvas);
let machine: Machine = firstBell;
/** Set while a machine is being invented. */
let cancel: (() => void) | undefined;
let attempts = 0;

const say = (message: string) => {
  if (status.textContent !== message) status.textContent = message;
};

function list(parts: Machine["parts"]): void {
  chain.replaceChildren(...parts.map((part, i) => {
    const item = document.createElement("li");
    item.textContent = `${String.fromCharCode(65 + i)}  ${PARTS[part.type].name}`;
    return item;
  }));
}

function show(next: Machine): void {
  machine = next;
  list(next.parts);
  canvas.setAttribute("aria-label", `A machine of ${next.parts.length} steps. Its job: ${GOALS[next.goal.type].name.toLowerCase()}.`);
  player.load(next);
}

const player = new Player(stage, firstBell, ({ phase, report, tick }) => {
  start.textContent = phase === "ready" ? "Start it" : "Reset";
  report.steps.forEach((step, i) => {
    const item = chain.children[i];
    if (item) item.className = step.fired !== undefined ? "fired" : step.stirred !== undefined ? "stirred" : "";
  });
  if (phase === "running") say(`${seconds(tick).toFixed(1)} s`);
  if (phase === "finished") {
    say(report.goalTick === undefined ? "It did not work." : `${GOALS[machine.goal.type].done} after ${seconds(report.goalTick).toFixed(1)} seconds.`);
  }
});

const sketcher = new Sketcher(stage, ({ parts, goal, outcome }) => {
  list(parts);
  const idea = goal ? GOALS[goal.type].name : PARTS[parts.at(-1)!.type].name;
  find("#idea").textContent = `Attempt ${attempts}. ${idea}: ${VERDICT[outcome]}`;
});

function setInventing(busy: boolean): void {
  inventButton.textContent = busy ? "Cancel" : "Invent";
  start.disabled = goalChoice.disabled = busy;
  find("#idea").textContent = "";
  if (!busy) sketcher.stop();
}

function inventOne(): void {
  const level = find<HTMLInputElement>("input[name=level]:checked").value as LevelName;
  const goal = goalChoice.value as GoalType;
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000;
  player.reset();
  attempts = 0;
  setInventing(true);
  say("Inventing.");
  cancel = inventInBackground({ goal, level, seed }, {
    tried(tried) {
      attempts++;
      sketcher.add(tried);
    },
    done(invented) {
      cancel = undefined;
      setInventing(false);
      show(invented ?? BUNDLED[goal][level]);
      say(invented
        ? `Machine ${seed}: ${invented.parts.length} steps, found after ${attempts} attempts. Ready.`
        : `Nothing worked in ${attempts} attempts, so this is a machine made earlier. Ready.`);
    },
  });
}

inventButton.addEventListener("click", () => {
  if (!cancel) return inventOne();
  cancel();
  cancel = undefined;
  setInventing(false);
  show(machine);
  say("Cancelled.");
});
start.addEventListener("click", () => {
  if (player.phase === "ready") return player.start();
  player.reset();
  say("Ready.");
});
for (const input of document.querySelectorAll<HTMLInputElement>("input[name=speed]")) {
  input.addEventListener("change", () => (player.speed = Number(input.value)));
}

show(firstBell);
say("Ready.");
start.disabled = inventButton.disabled = false;
