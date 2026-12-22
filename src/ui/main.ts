import type { Tried } from "../inventor/invent.ts";
import type { LevelName } from "../inventor/levels.ts";
import { BUNDLED } from "../machines/bundled.ts";
import { firstBell } from "../machines/first-bell.ts";
import { letterOf } from "../render/labels.ts";
import { GOAL_TYPES, GOALS, type GoalType } from "../sim/goals/index.ts";
import type { Machine } from "../sim/machine.ts";
import type { Vec } from "../sim/math.ts";
import { PARTS } from "../sim/parts/index.ts";
import { loadPhysics } from "../sim/physics.ts";
import { Sound } from "../sound/sound.ts";
import { inventInBackground } from "../worker/client.ts";
import { Announcer } from "./announcer.ts";
import { Narrator, titleOf, type Event } from "./captions.ts";
import { Player } from "./player.ts";
import { Sketcher } from "./sketcher.ts";
import { calm, Stage } from "./stage.ts";
import "./style.css";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = find<HTMLCanvasElement>("canvas");
const start = find<HTMLButtonElement>("#start");
const inventButton = find<HTMLButtonElement>("#invent");
const goalChoice = find<HTMLSelectElement>("#goal");
const levelChoice = find<HTMLFieldSetElement>("#level");
const caption = find("#caption");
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

// The letters on the drawing need their typeface before anything is drawn.
await Promise.all([loadPhysics(), document.fonts.load("italic 20px 'Old Standard TT'").catch(() => undefined)]);

let machine: Machine = firstBell;
let narrator = new Narrator(machine);
let sound: Sound | undefined;
/** What is written in the corner: the machine's number. */
let number = "No. 1";
/** Set while a machine is being invented. */
let cancel: (() => void) | undefined;

const announcer = new Announcer((text) => (find("#spoken").textContent = text));

/** Shows a caption, with the letters of parts marked so that they can light up. */
function write(text: string, lit?: number): void {
  const line = document.createElement("span");
  line.append(...text.split(/(\([A-Z]\))/).map((piece, i) => {
    if (i % 2 === 0) return piece;
    const letter = document.createElement("b");
    letter.textContent = piece;
    if (lit !== undefined && piece === `(${letterOf(lit)})`) letter.className = "lit";
    return letter;
  }));
  caption.replaceChildren(line);
}

function list(parts: Machine["parts"]): void {
  chain.replaceChildren(...parts.map(({ type }, i) => {
    const item = document.createElement("li"), letter = document.createElement("i"), name = document.createElement("span");
    letter.textContent = letterOf(i);
    name.textContent = PARTS[type].name;
    item.append(letter, name);
    return item;
  }));
}

function tell(event: Event): void {
  const before = narrator.text, text = narrator.tell(event, performance.now() / 1000);
  const lit = event.kind === "stirred" ? event.part : undefined;
  write(text, lit);
  announcer.add(text, text.startsWith(before.replace(/\.$/, "")));
  if (event.kind === "stirred") {
    [...chain.children].forEach((item, i) => (item.className = i === event.part ? "lit" : player.report.steps[i]?.stirred === undefined ? "" : "fired"));
  }
  if (event.kind === "stirred" && calm.matches) stage.catchUp();
  if (event.kind === "switched on") hum();
  if (event.kind === "reached") finale(machine.goal.type);
}

/** Fans and toasters are heard for as long as they are seen to run. */
function hum(): void {
  machine.parts.forEach(({ type }, i) => {
    if (type !== "fan" && type !== "toaster") return;
    if (player.phase === "running" && player.simulation.isRunning(i)) sound?.run(i, type);
    else sound?.stop(i);
  });
}

function finale(goal: GoalType): void {
  if (goal === "bell") sound?.ring();
  if (goal === "lamp") sound?.click();
  if (goal === "cat") sound?.purr();
  if (goal === "plane") sound?.swoosh();
}

/** Where something is heard, from -1 on the left of the view to 1 on the right. */
const heardFrom = ({ x }: Vec) => ((x - stage.camera.view.x) * stage.camera.view.zoom * 2) / stage.camera.size.width;

const player = new Player(machine, {
  changed() {
    const { phase } = player;
    start.textContent = { ready: "Start it", running: "Reset", waiting: "Next step", finished: "Run it again" }[phase];
    hum();
    if (phase === "ready") {
      announcer.clear();
      narrator = new Narrator(machine);
      list(machine.parts);
      write(narrator.text);
    }
  },
  told: tell,
  heard(knocks, { simulation }) {
    for (const knock of knocks) sound?.knock(knock, simulation.bodies, heardFrom(knock.at));
    // The toaster stops ticking once the toast is up.
    hum();
  },
  popped: (at) => sound?.pop(heardFrom(at)),
});

const stage = new Stage(canvas, (looking) => {
  find("#follow").setAttribute("aria-pressed", String(looking === "follow"));
  find("#whole").setAttribute("aria-pressed", String(looking === "whole"));
});

/** Puts a finished machine on the sheet. */
function show(next: Machine, cut = true): void {
  machine = next;
  find("#title").textContent = titleOf(next.goal.type);
  find("#number").textContent = number;
  canvas.setAttribute("aria-label", `A drawing of a machine with ${next.parts.length} steps: ${next.parts.map((p) => PARTS[p.type].name.toLowerCase()).join(", ")}. Its job: ${GOALS[next.goal.type].name.toLowerCase()}.`);
  player.load(next);
  stage.show(player, cut);
}

function setInventing(busy: boolean): void {
  inventButton.textContent = busy ? "Cancel" : "Invent";
  start.disabled = goalChoice.disabled = levelChoice.disabled = busy;
}

function inventOne(): void {
  const level = find<HTMLInputElement>("input[name=level]:checked").value as LevelName;
  const goal = goalChoice.value as GoalType;
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000;
  let attempts = 0;
  player.reset();
  setInventing(true);
  find("#title").textContent = titleOf(goal);
  find("#number").textContent = "Pending";
  announcer.interrupt("Inventing.");
  const sketcher = new Sketcher({ machine: { parts: [] }, bodies: [], poses: [], time: 0 }, player.whole, ({ parts, goal: end, outcome }) => {
    list(parts);
    const idea = end ? GOALS[end.type].name : PARTS[parts.at(-1)!.type].name;
    write(`Attempt ${attempts.toLocaleString("en")}. ${idea}: ${VERDICT[outcome]}`);
  });
  stage.show(sketcher, false);
  cancel = inventInBackground({ goal, level, seed }, {
    tried(tried) {
      attempts++;
      sketcher.add(tried);
    },
    done(invented) {
      cancel = undefined;
      setInventing(false);
      number = invented ? `No. ${seed.toLocaleString("en")}` : "Made earlier";
      show(invented ?? BUNDLED[goal][level], false);
      const found = invented
        ? `It took ${attempts.toLocaleString("en")} attempts. ${narrator.text}`
        : `Nothing worked in ${attempts.toLocaleString("en")} attempts, so here is one made earlier.`;
      write(found);
      announcer.interrupt(`${found} Ready to start.`);
    },
  });
}

inventButton.addEventListener("click", () => {
  if (!cancel) return inventOne();
  cancel();
  cancel = undefined;
  setInventing(false);
  show(machine, false);
  announcer.interrupt("Cancelled.");
});

start.addEventListener("click", () => {
  if (player.phase === "running") {
    player.reset();
    stage.show(player, calm.matches);
    return;
  }
  player.start();
  stage.wake();
});

find("#follow").addEventListener("click", () => stage.look("follow"));
find("#whole").addEventListener("click", () => stage.look("whole"));
find("#nearer").addEventListener("click", () => stage.magnify(1.35));
find("#further").addEventListener("click", () => stage.magnify(1 / 1.35));
find<HTMLInputElement>("#stepwise").addEventListener("change", ({ target }) => {
  player.stepwise = (target as HTMLInputElement).checked;
  // One step at a time is easier to see from close by. The view jumps there, and only when asked for the next step.
  if (player.stepwise && calm.matches) stage.look("follow");
});
for (const input of document.querySelectorAll<HTMLInputElement>("input[name=speed]")) {
  input.addEventListener("change", () => (player.speed = Number(input.value)));
}

let audio: AudioContext | undefined;
find("#sound").addEventListener("click", ({ currentTarget }) => {
  const on = !sound;
  (currentTarget as HTMLElement).setAttribute("aria-pressed", String(on));
  if (on) {
    // Browsers only let a page make noise once the visitor has pressed something.
    audio ??= new AudioContext();
    void audio.resume();
    sound = new Sound(audio);
    hum();
  } else {
    sound?.stopAll();
    sound = undefined;
    void audio?.suspend();
  }
});

// The machine stops by itself when the page is hidden. So must its noise.
document.addEventListener("visibilitychange", () => {
  if (sound) void (document.hidden ? audio?.suspend() : audio?.resume());
});

if (calm.matches) stage.look("whole");
show(firstBell);
start.disabled = inventButton.disabled = false;

// The stage door, for the scripts that measure and film the page. Left out of the built site.
if (import.meta.env.DEV) {
  Object.assign(window, { stageDoor: { stage, player, show, showMade: (goal: GoalType, level: LevelName) => { number = "Made earlier"; show(BUNDLED[goal][level]); }, hear: (s: Sound) => (sound = s) } });
}
