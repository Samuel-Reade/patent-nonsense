import type { Tried } from "../inventor/invent.ts";
import type { LevelName } from "../inventor/levels.ts";
import type { Tally } from "../inventor/race.ts";
import { BUNDLED } from "../machines/bundled.ts";
import { firstBell } from "../machines/first-bell.ts";
import { letterOf } from "../render/labels.ts";
import { GOAL } from "../sim/builder.ts";
import { GOAL_TYPES, GOALS, type GoalType } from "../sim/goals/index.ts";
import type { Machine } from "../sim/machine.ts";
import type { Vec } from "../sim/math.ts";
import { PARTS } from "../sim/parts/index.ts";
import { loadPhysics } from "../sim/physics.ts";
import { resultOf } from "../sim/run.ts";
import { Sound } from "../sound/sound.ts";
import { inspectInBackground, inventInBackground, mendInBackground } from "../worker/client.ts";
import { Announcer } from "./announcer.ts";
import { nameOf, Narrator, tellOfEdit, tellOfMending, titleOf, type Event } from "./captions.ts";
import { Inside } from "./inside.ts";
import { landing, showOff } from "./landing.ts";
import { Player } from "./player.ts";
import { arrival, copy, EXCUSES, linkTo, setAddress } from "./sharing.ts";
import { Sketcher } from "./sketcher.ts";
import { calm, Stage } from "./stage.ts";
import { Workbench, type Edit } from "./workbench.ts";
import "./style.css";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = find<HTMLCanvasElement>("canvas");
const start = find<HTMLButtonElement>("#start");
const inventButton = find<HTMLButtonElement>("#invent");
const tinkerButton = find<HTMLButtonElement>("#tinker");
const fixButton = find<HTMLButtonElement>("#fix");
const lookButton = find<HTMLButtonElement>("#look");
const shareButton = find<HTMLButtonElement>("#share");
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

/** A machine on the sheet, and what is known about it. */
interface Exhibit {
  readonly machine: Machine;
  /** What is written in the corner. */
  readonly number: string;
  /** How it came to be, for those who look inside. */
  readonly history: string;
  /** What to say about it before it is started, if not the usual. */
  readonly opening?: string;
  /** Ideas it took to come up with. */
  readonly tally?: Tally;
}
const OPENING: Exhibit = { machine: firstBell, number: "No. 1", history: "Made by hand, long before the page was opened." };
const madeEarlier = (goal: GoalType, level: LevelName): Exhibit =>
  ({ machine: BUNDLED[goal][level], number: "Made earlier", history: "Invented before the page was opened. Nobody kept count of the ones that failed." });

goalChoice.replaceChildren(...GOAL_TYPES.map((type) => new Option(GOALS[type].name, type)));

// Nothing here is ever sent anywhere, whatever Enter is pressed in.
find("form.controls").addEventListener("submit", (e) => e.preventDefault());

// The letters on the drawing need their typeface before anything is drawn.
await Promise.all([loadPhysics().catch((error: unknown) => {
  start.textContent = "Out of order";
  caption.textContent = find("#spoken").textContent = "The physics would not start in this browser, and nothing here works without it. A newer browser might do.";
  throw error;
}), document.fonts.load("italic 20px 'Old Standard TT'").catch(() => undefined)]);

let exhibit = OPENING;
let narrator = new Narrator(exhibit.machine);
let sound: Sound | undefined;
/** Set while a machine is being invented or mended. */
let cancel: (() => void) | undefined;
/** Set while a machine is being tinkered with. */
let bench: Workbench | undefined;
/** What this machine was before it was altered, the latest last, and what was known about it then. */
const past: Machine[] = [];
const known = new WeakMap<Machine, Exhibit>();

const announcer = new Announcer((text) => (find("#spoken").textContent = text));
const inside = new Inside(find("#inside"));

/** Shows a caption, with the letters of parts marked so that they can light up. */
function write(text: string, ...lit: readonly number[]): void {
  const line = document.createElement("span");
  line.append(...text.split(/(\([A-Z]\))/).map((piece, i) => {
    if (i % 2 === 0) return piece;
    const letter = document.createElement("b");
    letter.textContent = piece;
    if (lit.some((part) => piece === `(${letterOf(part)})`)) letter.className = "lit";
    return letter;
  }));
  caption.replaceChildren(line);
  caption.classList.toggle("blank", text === "");
}

/** Shows a caption and reads it out at once. */
function say(text: string, ...lit: readonly number[]): void {
  write(text, ...lit);
  announcer.interrupt(text);
}

/** Lists the parts in order. While tinkering they are buttons, with the goal at the end. */
function list({ parts, goal }: Pick<Machine, "parts"> & Partial<Machine>): void {
  const row = (letter: string, name: string, piece: number) => {
    const item = document.createElement("li"), mark = document.createElement("i"), label = document.createElement("span");
    mark.textContent = letter;
    label.textContent = name;
    if (!bench) {
      item.append(mark, label);
      return item;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.dataset["piece"] = String(piece);
    button.append(mark, label);
    item.append(button);
    return item;
  };
  chain.replaceChildren(...parts.map(({ type }, i) => row(letterOf(i), PARTS[type].name, i)), ...(bench && goal ? [row("✻", GOALS[goal.type].name, GOAL)] : []));
  markSelected();
}

function markSelected(): void {
  for (const button of chain.querySelectorAll("button")) button.setAttribute("aria-pressed", String(Number(button.dataset["piece"]) === bench?.selected));
}

function tell(event: Event): void {
  const before = narrator.text, text = narrator.tell(event, performance.now() / 1000);
  // The drawing speaks for itself while it moves. In print there is only what went wrong, once it is over.
  if (event.kind === "failed") write(text);
  if (event.kind === "reached" && resultOf(player.report) !== "as drawn") write(text.slice(before.length).trim());
  announcer.add(text, text.startsWith(before.replace(/\.$/, "")));
  if (event.kind === "stirred") {
    [...chain.children].forEach((item, i) => (item.className = i === event.part ? "lit" : player.report.steps[i]?.stirred === undefined ? "" : "fired"));
    if (inside.open) inside.follow(player.report);
    if (calm.matches) stage.catchUp();
  }
  if (event.kind === "switched on") hum();
  if (event.kind === "reached") finale(exhibit.machine.goal.type);
  if (event.kind === "failed") fixButton.classList.add("wanted");
}

/** Fans and toasters are heard for as long as they are seen to run. */
function hum(): void {
  exhibit.machine.parts.forEach(({ type }, i) => {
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

const player = new Player(exhibit.machine, {
  changed() {
    const { phase } = player;
    start.textContent = { ready: "Start it", running: "Reset", waiting: "Next step", finished: "Run it again" }[phase];
    hum();
    if (phase === "running") write("");
    if (phase === "ready") {
      announcer.clear();
      fixButton.classList.remove("wanted");
      narrator = new Narrator(exhibit.machine, exhibit.opening);
      list(exhibit.machine);
      write(narrator.text);
      if (inside.open) inside.follow(player.report);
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
}, () => (getComputedStyle(caption).position === "absolute" ? caption.getBoundingClientRect().height : 0));

/** Puts a finished machine on the sheet. The address of the page only stays if it leads to this machine. */
function show(next: Exhibit, { cut = true, address }: { cut?: boolean; address?: string } = {}): void {
  if (address || next.machine !== exhibit.machine) setAddress(address);
  exhibit = next;
  known.set(next.machine, next);
  leaveBench();
  label();
  player.load(next.machine);
  if (inside.open) inside.show(next.machine, next.history, next.tally);
  stage.show(player, cut);
}

/** Heads the sheet, and describes it to those who cannot see it. */
function label(): void {
  const { machine: { parts, goal }, number } = exhibit;
  find("#title").textContent = titleOf(goal.type);
  find("#number").textContent = number;
  canvas.setAttribute("aria-label", `A drawing of a machine with ${parts.length} steps: ${parts.map((p) => PARTS[p.type].name.toLowerCase()).join(", ")}. Its job: ${GOALS[goal.type].name.toLowerCase()}.`);
}

/** Leaves only the button that cancels to be pressed. */
function setBusy(doing?: "inventing" | "mending"): void {
  inventButton.textContent = doing === "inventing" ? "Cancel" : "Invent";
  fixButton.textContent = doing === "mending" ? "Cancel" : "Fix it";
  inventButton.disabled = doing === "mending";
  fixButton.disabled = doing === "inventing";
  start.disabled = goalChoice.disabled = levelChoice.disabled = tinkerButton.disabled = lookButton.disabled = shareButton.disabled = doing !== undefined;
}

/** Stops inventing or mending, and puts back what was there before. */
function giveUp(): void {
  cancel?.();
  cancel = undefined;
  setBusy();
  show(exhibit, { cut: false });
  announcer.interrupt("Cancelled.");
}

/** Stops whatever the machine is doing, and puts away whatever is being done to it. */
function clearAway(): void {
  lookInside(false);
  if (bench) show(exhibit, { cut: false });
  else if (player.phase !== "ready") player.reset();
}

/** Counts ideas, and what became of them. */
function count(tally: Tally, { outcome }: Tried): number {
  tally.outcomes[outcome] = (tally.outcomes[outcome] ?? 0) + 1;
  return ++tally.attempts;
}
const many = (n: number, what: string) => `${n.toLocaleString("en")} ${what}${n === 1 ? "" : "s"}`;

function inventOne(): void {
  const level = find<HTMLInputElement>("input[name=level]:checked").value as LevelName;
  const goal = goalChoice.value as GoalType;
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000;
  const tally: Tally = { attempts: 0, outcomes: {} };
  clearAway();
  setBusy("inventing");
  find("#title").textContent = titleOf(goal);
  find("#number").textContent = "Pending";
  announcer.interrupt("Inventing.");
  const sketcher = new Sketcher({ machine: { parts: [] }, bodies: [], poses: [], time: 0 }, player.whole, ({ parts, goal: end, outcome }) => {
    list({ parts });
    const idea = end ? GOALS[end.type].name : PARTS[parts.at(-1)!.type].name;
    write(`Attempt ${tally.attempts.toLocaleString("en")}. ${idea}: ${VERDICT[outcome]}`);
  });
  stage.show(sketcher, false);
  cancel = inventInBackground({ goal, level, seed }, {
    tried(tried) {
      count(tally, tried);
      sketcher.add(tried);
    },
    done(machine) {
      cancel = undefined;
      setBusy();
      past.length = 0;
      const attempts = many(tally.attempts, "attempt");
      show(machine ? { machine, number: `No. ${seed.toLocaleString("en")}`, history: `Invented just now, in ${attempts}.`, tally } : madeEarlier(goal, level), { cut: false });
      const found = machine ? `It took ${attempts}. ${narrator.text}` : `Nothing worked in ${attempts}, so here is one made earlier.`;
      write(found);
      announcer.interrupt(`${found} Ready to start.`);
    },
  });
}

/** Mends whatever is on the sheet, or admits that it cannot. */
function mendIt(): void {
  const broken = exhibit, tally: Tally = { attempts: 0, outcomes: {} };
  clearAway();
  setBusy("mending");
  say("Looking for what is wrong.");
  const sketcher = new Sketcher(player.scene(), player.whole, ({ parts, goal, step = 0, outcome }) => {
    list({ parts });
    write(`Idea ${tally.attempts.toLocaleString("en")}, for ${nameOf({ parts, goal: goal! }, step)}. ${VERDICT[outcome]}`, step);
  });
  stage.show(sketcher, false);
  cancel = mendInBackground(broken.machine, {
    tried(tried) {
      count(tally, tried);
      sketcher.add(tried);
    },
    proving: () => write("This might do. Trying it again and again, to be sure."),
    done(mended) {
      cancel = undefined;
      setBusy();
      if (!mended || mended.changes.length === 0) {
        show(broken, { cut: false });
        return say(mended ? tellOfMending([], broken.machine) : `${tally.attempts > 0 ? `None of ${many(tally.attempts, "idea")} mended it.` : "There is nothing to be done for it."} Tinker with it some more, or invent another.`);
      }
      past.push(broken.machine);
      const { machine, changes } = mended;
      show({ machine, number: `${broken.number.replace(/, .*/, "")}, mended`, history: `Mended just now, in ${many(tally.attempts, "attempt")}.`, tally }, { cut: false });
      say(tellOfMending(changes, machine), ...changes.map(({ step }) => step));
    },
  });
}

/** Stops the works, so that the visitor can take the machine apart. */
function tinker(): void {
  clearAway();
  announcer.clear();
  bench = new Workbench(exhibit.machine, past, edited);
  document.body.classList.add("tinkering");
  tinkerButton.setAttribute("aria-pressed", "true");
  canvas.setAttribute("aria-describedby", "how-to-tinker");
  list(exhibit.machine);
  stage.show(bench, false);
  // On a small page the parts are too small to handle unless the view goes to them.
  if (!stage.roomy) stage.look("follow");
  say(tellOfEdit({ did: "selected" }, exhibit.machine, undefined));
}

function leaveBench(): void {
  if (!bench) return;
  bench = undefined;
  document.body.classList.remove("tinkering");
  tinkerButton.setAttribute("aria-pressed", "false");
  canvas.setAttribute("aria-describedby", "how");
}

/** Takes note of what the visitor has just done to the machine. */
function edited(edit: Edit): void {
  const { machine, selected } = bench!;
  if (machine !== exhibit.machine) {
    const before = exhibit;
    exhibit = known.get(machine) ?? {
      machine, number: `${before.number.replace(/, .*/, "")}, altered`, history: "Altered by hand. Nobody has tried any other designs.",
      opening: "Altered. Nobody knows yet whether it still works.",
    };
    known.set(machine, exhibit);
    setAddress(undefined);
    label();
    if (before.machine.parts.length !== machine.parts.length) {
      const listed = chain.contains(document.activeElement);
      list(machine);
      if (listed) canvas.focus();
    }
  }
  markSelected();
  say(tellOfEdit(edit, machine, selected), ...(selected === undefined ? [] : [selected]));
  stage.wake();
}

function lookInside(open: boolean): void {
  if (open === inside.open) return;
  if (open) inside.show(exhibit.machine, exhibit.history, exhibit.tally);
  else inside.close();
  player.outlined = open;
  document.body.classList.toggle("looking", open);
  lookButton.setAttribute("aria-pressed", String(open));
  stage.wake();
}

async function share(): Promise<void> {
  const { machine } = exhibit, link = linkTo(machine);
  if (!link) return say("This machine is too spread out to fit in a link.");
  setAddress(link);
  const copied = await copy(link);
  if (copied) {
    shareButton.textContent = "Copied";
    setTimeout(() => (shareButton.textContent = "Share"), 2000);
    announcer.add("Link copied.");
  } else {
    const field = find<HTMLInputElement>("#address");
    field.value = link;
    find<HTMLDialogElement>("#link").showModal();
    field.select();
  }
  // Whoever opens it gets this exact machine, so what it does here is what it will do there.
  inspectInBackground(machine, {
    found(findings) {
      if (exhibit.machine !== machine || player.phase === "running" || cancel) return;
      const how = { "as drawn": ", which works", "some other way": ", which does the job, if not the way it is drawn", "not at all": ". Be warned that it does not work" }[resultOf(findings)];
      say(`${copied ? "Link copied. It" : "The link"} leads to this exact machine${how}.`);
    },
  });
}

/** Shows the machine in the address, if there is one. Returns whether there was anything there at all. */
function receive(): boolean {
  const found = arrival();
  if (!found) return false;
  if (cancel) giveUp();
  past.length = 0;
  if ("why" in found) {
    setAddress(undefined);
    show({ ...OPENING, opening: EXCUSES[found.why] });
    announcer.interrupt(EXCUSES[found.why]);
    return true;
  }
  const { machine, samePhysics } = found, address = location.href;
  const sent: Exhibit = { machine, number: "By link", history: "It came by link, without a word about how it was made." };
  show({ ...sent, opening: "Somebody sent you this machine." }, { address });
  goalChoice.value = machine.goal.type;
  inspectInBackground(machine, {
    found(findings) {
      if (exhibit.machine !== machine || cancel) return;
      const age = samePhysics ? "" : " The laws of physics on this page have changed since it was made.";
      const how = { "as drawn": "It works.", "some other way": "It does the job, if not the way it is drawn.", "not at all": "It does not work, but it can be started, or perhaps fixed." }[resultOf(findings)];
      const opening = `Somebody sent you this machine. ${how}${age}`;
      exhibit = { ...sent, opening };
      known.set(machine, exhibit);
      if (player.phase !== "ready" || bench) return;
      narrator = new Narrator(machine, opening);
      say(opening);
    },
  });
  return true;
}

inventButton.addEventListener("click", () => (cancel ? giveUp() : inventOne()));
fixButton.addEventListener("click", () => (cancel ? giveUp() : mendIt()));
tinkerButton.addEventListener("click", () => {
  if (!bench) return tinker();
  show(exhibit, { cut: false });
  announcer.add(narrator.text);
});
lookButton.addEventListener("click", () => lookInside(!inside.open));
shareButton.addEventListener("click", () => void share());

start.addEventListener("click", () => {
  if (player.phase === "running") {
    player.reset();
    stage.show(player, calm.matches);
    return;
  }
  if (bench) show(exhibit, { cut: false });
  player.start();
  stage.wake();
});

const onBench = (selector: string, act: (bench: Workbench) => void) => find(selector).addEventListener("click", () => {
  if (!bench) return;
  if (bench.selected === undefined && selector !== "#undo") bench.select(undefined);
  else act(bench);
  stage.wake();
});
onBench("#left", (b) => b.turn(5));
onBench("#right", (b) => b.turn(-5));
onBench("#remove", (b) => b.remove());
onBench("#undo", (b) => b.undo());
/** The button for a part in the list, if that is where this happened. */
const listed = ({ target }: globalThis.Event) => (target as HTMLElement).closest<HTMLButtonElement>("button[data-piece]");
function pick(button: HTMLButtonElement): void {
  bench!.select(Number(button.dataset["piece"]));
  if (calm.matches) stage.catchUp();
}
chain.addEventListener("click", (e) => {
  const button = listed(e);
  if (button && bench) pick(button);
});
chain.addEventListener("keydown", (e) => {
  const button = listed(e);
  if (!button || !bench || !/^(Arrow|[[\]{}]$|Delete|Backspace)/.test(e.key)) return;
  if (bench.selected !== Number(button.dataset["piece"])) pick(button);
  bench.key(e);
  e.preventDefault();
});
document.addEventListener("keydown", (e) => {
  if (!bench || e.key !== "z" || !(e.ctrlKey || e.metaKey) || e.shiftKey) return;
  e.preventDefault();
  bench.undo();
});

find("#follow").addEventListener("click", () => stage.look("follow"));
find("#whole").addEventListener("click", () => stage.look("whole"));
find("#nearer").addEventListener("click", () => stage.magnify(1.35));
find("#further").addEventListener("click", () => stage.magnify(1 / 1.35));
find<HTMLInputElement>("#stepwise").addEventListener("change", ({ target }) => {
  player.stepwise = (target as HTMLInputElement).checked;
  // On a phone, one step at a time is easier to see from close by. The view jumps there, and only when asked for the next step.
  if (player.stepwise && calm.matches && !stage.roomy) stage.look("follow");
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

if (!receive()) show(OPENING);
addEventListener("hashchange", receive);
for (const button of [start, inventButton, tinkerButton, fixButton, lookButton, shareButton]) button.disabled = false;

// From the landing page the visitor lands on the start button, even if they went in before it was ready.
const land = () => {
  // Nothing under the landing page can be focused while it is there.
  document.documentElement.classList.remove("landing");
  start.focus({ preventScroll: true });
};
find("#enter").addEventListener("click", land);
if (landing()) showOff(find<HTMLCanvasElement>("#landing canvas"), find("#landing .words"), find<HTMLButtonElement>("#pause"), firstBell);
else if (location.hash.length < 2 && document.activeElement === document.body) land();

// The stage door, for the scripts that measure and film the page. Left out of the built site.
if (import.meta.env.DEV) {
  Object.assign(window, { stageDoor: {
    stage, player, hear: (s: Sound) => (sound = s),
    show: (machine: Machine) => show({ machine, number: "", history: "" }), showMade: (goal: GoalType, level: LevelName) => show(madeEarlier(goal, level)),
    get exhibit() { return exhibit; }, get bench() { return bench; },
  } });
}
