import type { GoalType } from "../sim/goals/index.ts";
import type { Machine } from "../sim/machine.ts";
import type { PartType } from "../sim/parts/index.ts";
import { brokenAt, type Cause, type RunReport } from "../sim/run.ts";
import { GOAL } from "../sim/builder.ts";
import { letterOf } from "../render/labels.ts";
import type { Change } from "../inventor/repair.ts";
import type { Edit } from "./workbench.ts";

/** Something that really happened in a run, as the witness saw it. The goal counts as part GOAL. */
export type Event =
  | { readonly kind: "stirred"; readonly part: number; readonly cause: Cause }
  | { readonly kind: "switched on"; readonly part: number }
  | { readonly kind: "reached" | "failed"; readonly report: Pick<RunReport, "steps" | "goalCause" | "reached"> };

interface Words {
  readonly name: string;
  /** What it does to whatever comes next. Each must be true of that part however the blow lands. */
  readonly verbs: readonly string[];
  /** Said when its power comes on. */
  readonly on?: readonly string[];
}

const PART_WORDS: Readonly<Record<PartType, Words>> = {
  dominoes: { name: "domino run", verbs: ["collapses onto", "topples into", "ends by leaning on", "passes the matter to"] },
  marble: { name: "marble", verbs: ["offends", "calls unannounced on", "rolls off and bothers", "introduces itself to"] },
  seesaw: { name: "seesaw", verbs: ["throws a ball at", "tosses a ball to", "refers a ball to"] },
  boot: { name: "boot", verbs: ["kicks", "expresses itself to", "gives its opinion to", "boots"] },
  bucket: { name: "bucket", verbs: ["sinks onto", "presses its point on", "lays a finger on"] },
  launcher: { name: "spring launcher", verbs: ["opens fire on", "fires a ball at", "takes a shot at"] },
  balloon: { name: "balloon", verbs: ["bursts, and drops a weight on", "lets everything fall on", "expires over"] },
  fan: { name: "fan", verbs: ["blows a cart into", "dispatches a cart to", "sends a small cart against"], on: ["There is now a breeze.", "A wind gets up.", "The weather changes."] },
  toaster: { name: "toaster", verbs: ["throws toast at", "serves", "delivers breakfast to"], on: ["It will be ready when it is ready.", "Everyone waits for the toast.", "This cannot be hurried."] },
  anvil: { name: "anvil", verbs: ["falls on", "makes an impression on", "descends without comment on"] },
  tire: { name: "tire", verbs: ["bounds into", "runs into", "arrives at speed upon"] },
  mousetrap: { name: "mousetrap", verbs: ["snaps at", "slaps", "loses its temper with"] },
};

const GOAL_WORDS: Readonly<Record<GoalType, {
  readonly title: string;
  /** What gets hit. */
  readonly target: string;
  readonly done: readonly string[];
}>> = {
  bell: { title: "Apparatus for Ringing a Bell", target: "the bell", done: ["The bell rings. That was all.", "The bell rings, as specified.", "The bell has been rung. You may resume your day."] },
  balloon: { title: "Engine for Popping a Balloon", target: "the pin", done: ["The balloon is no more.", "The balloon has been dealt with.", "The balloon pops. It suspected nothing."] },
  tea: { title: "Improved Means of Pouring Tea", target: "the teapot", done: ["Tea is served. It took only this.", "The tea is poured. Milk is not covered by this design.", "Tea is served, some of it in the cup."] },
  lamp: { title: "Method of Turning On a Lamp", target: "the button", done: ["The lamp comes on. A switch was considered.", "There is light.", "The lamp is lit. Turning it off is a separate machine."] },
  cat: { title: "Automatic Feeder for One Cat", target: "the fish hook", done: ["The cat has been fed. It is not grateful.", "Dinner is served. The cat expected this.", "The fish has landed. The cat approves."] },
  plane: { title: "Launching Gear for a Paper Plane", target: "the launching lever", done: ["The plane is away. No one is aboard.", "The plane has left, on time.", "The plane takes off. Nobody waves."] },
};

/** What the machine is for, as the heading of the drawing. */
export const titleOf = (goal: GoalType): string => GOAL_WORDS[goal].title;

/** A part with its letter, or whatever has to be hit in the end. */
export const nameOf = ({ parts, goal }: Machine, part: number): string =>
  part === GOAL || part === parts.length ? GOAL_WORDS[goal.type].target : `${PART_WORDS[parts[part]!.type].name} (${letterOf(part)})`;

const the = (machine: Machine, part: number): string => nameOf(machine, part).replace(/^(the )?/, "the ");
const metres = (distance: number): string => `${Math.abs(distance).toFixed(2)} m`;

/** What the visitor has just done to a machine, which is given as it is now. */
export function tellOfEdit(edit: Edit, machine: Machine, selected: number | undefined): string {
  if (edit.did === "moved") {
    const { x, y } = edit.by;
    const ways = [...(Math.abs(x) > 0.004 ? [`${metres(x)} ${x < 0 ? "left" : "right"}`] : []), ...(Math.abs(y) > 0.004 ? [`${metres(y)} ${y < 0 ? "down" : "up"}`] : [])];
    return `Moved ${the(machine, edit.piece)} ${ways.join(" and ")}.`;
  }
  if (edit.did === "turned") return edit.to === 0 ? `Stood ${the(machine, edit.piece)} upright.` : `Turned ${the(machine, edit.piece)} to ${Math.abs(edit.to)}° ${edit.to > 0 ? "left" : "right"}.`;
  if (edit.did === "removed") return `Took out the ${PART_WORDS[edit.part.type].name}. ${edit.piece < machine.parts.length ? "Everything after it has a new letter." : ""}`.trim();
  if (edit.did === "no room") return "There is no room for it there.";
  if (edit.did === "last part") return "That is the last part. Without it there is no machine.";
  if (edit.did === "not the goal") return `Not ${GOAL_WORDS[machine.goal.type].target}. It is the point of the whole thing.`;
  if (edit.did === "undone") return "Undone.";
  if (edit.did === "nothing left to undo") return "There is nothing left to undo.";
  return selected === undefined ? "Pick something to move, turn or take out." : `${sentence(the(machine, selected))}. Drag it, or turn it by its handle.`;
}

/** What was done to mend a machine. */
export function tellOfMending(changes: readonly Change[], machine: Machine): string {
  if (changes.length === 0) return "There is nothing to fix. It works.";
  const deeds = changes.map(({ did, step }) => did === "moved" ? `moving ${the(machine, step)}`
    : did === "added" ? `adding a ${nameOf(machine, step)}`
    : did === "swapped" ? `putting in a ${nameOf(machine, step)} instead`
    : `sliding everything from ${the(machine, step)} onwards`);
  return `Mended by ${deeds.length > 1 ? `${deeds.slice(0, -1).join(", ")} and ${deeds.at(-1)}` : deeds[0]}. Nothing else was touched.`;
}

const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];

/** Seconds within which one thing leading to another still belongs in the same sentence. */
const SAME_BREATH = 2.4;

/**
 * Tells the story of one run, a sentence at a time. It only ever reports what
 * has happened, so it cannot know the end of a sentence in advance: when the
 * thing just hit goes on to hit something else, the sentence grows.
 */
export class Narrator {
  /** The sentences being shown. Letters of parts are in brackets. */
  text: string;
  private readonly chosen = new Map<string, number>();
  private readonly start: number;
  private last: { readonly part: number; readonly at: number; readonly clauses: number } | undefined;

  /** `opening` is for machines about which less can be said for certain. */
  constructor(private readonly machine: Machine, opening?: string) {
    // The same machine always tells the same story, but different ones start with different words.
    this.start = Math.abs(machine.parts.reduce((sum, p) => sum + Math.round(p.x * 100) * 3 + Math.round(p.y * 100), machine.parts.length));
    const steps = machine.parts.length;
    this.text = opening ?? `${sentence(COUNT[steps] ?? String(steps))} steps, every one of them necessary.`;
  }

  /** `now` is in seconds of the visitor's own time, since it is they who have to read it. */
  tell(event: Event, now: number): string {
    const { machine } = this;
    if (event.kind === "stirred") {
      const { part, cause } = event, target = this.name(part);
      const act = typeof cause === "number" ? this.pick(machine.parts[cause]!.type, PART_WORDS[machine.parts[cause]!.type].verbs)
        : cause === "start" ? "sets off" : "";
      const flowing = this.last && this.last.part === cause && now - this.last.at < SAME_BREATH && this.last.clauses < 2;
      if (cause === "nothing") this.text = `${sentence(target)} goes off by itself, which it should not.`;
      else if (flowing) this.text = this.text.replace(/\.$/, `, which ${act} ${target}.`);
      else this.text = `${sentence(cause === "start" ? "a helpful finger" : this.name(cause))} ${act} ${target}.`;
      this.last = { part, at: now, clauses: flowing ? this.last!.clauses + 1 : 1 };
    } else if (event.kind === "switched on") {
      const { type } = machine.parts[event.part]!, lines = PART_WORDS[type].on;
      if (!lines) return this.text;
      this.text += ` ${this.pick(`${type} on`, lines)}`;
      // An aside ends the sentence. Whatever comes next starts a new one.
      this.last = undefined;
    } else if (event.kind === "reached") {
      const but = this.butHow(event.report);
      this.text += ` ${but ? `The job gets done, but ${but}.` : this.pick("done", GOAL_WORDS[machine.goal.type].done)}`;
    } else {
      this.text = this.explain(event.report);
    }
    return this.text;
  }

  /** Where the chain stopped, and why. */
  private explain(report: Pick<RunReport, "steps" | "goalCause" | "reached">): string {
    const broken = brokenAt(report), steps = this.machine.parts.length;
    if (broken === undefined) return this.text;
    const atGoal = broken === steps, target = this.name(atGoal ? GOAL : broken);
    const before = broken === 0 ? "the finger" : this.name(broken - 1);
    const cause = atGoal ? report.goalCause : report.steps[broken]!.cause;
    const expected = broken === 0 ? "start" : broken - 1;
    if (cause === undefined) return `${sentence(before)} missed ${target}. The chain stops there.`;
    if (cause !== expected) return `${sentence(target)} was set off out of turn${typeof cause === "number" ? ` by ${this.name(cause)}` : ""}. That does not count.`;
    // A part may have been hit too gently, or have had something in its way. From here there is no telling which.
    return atGoal ? `${sentence(before)} reached ${target}, but not firmly enough. The chain stops there.` : `${sentence(target)} was set off, but never finished its job. The chain stops there.`;
  }

  /** What was not as drawn, although the goal was reached. Undefined if everything was. */
  private butHow(report: Pick<RunReport, "steps" | "goalCause" | "reached">): string | undefined {
    const broken = brokenAt(report), atGoal = broken === this.machine.parts.length;
    if (broken === undefined) return undefined;
    const target = this.name(atGoal ? GOAL : broken), cause = atGoal ? report.goalCause : report.steps[broken]!.cause;
    if (cause === undefined) return `${target} had no part in it`;
    // Set off as it should be, but something else got there before it.
    if (cause === broken - 1) return `${target} never did its part`;
    return `out of order: ${typeof cause === "number" ? `${this.name(cause)} set off ${target}` : `${target} went off by itself`}`;
  }

  private name(part: number): string { return nameOf(this.machine, part); }

  /** Works through the choices in turn, so that nothing is said twice before everything has been said once. */
  private pick(subject: string, choices: readonly string[]): string {
    const used = this.chosen.get(subject) ?? 0;
    this.chosen.set(subject, used + 1);
    return choices[(this.start + used) % choices.length]!;
  }
}

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
