import type { GoalType } from "../sim/goals/index.ts";
import type { Machine } from "../sim/machine.ts";
import type { PartType } from "../sim/parts/index.ts";
import { brokenAt, type Cause, type RunReport } from "../sim/run.ts";
import { GOAL } from "../sim/builder.ts";
import { letterOf } from "../render/labels.ts";

/** Something that really happened in a run, as the witness saw it. The goal counts as part GOAL. */
export type Event =
  | { readonly kind: "stirred"; readonly part: number; readonly cause: Cause }
  | { readonly kind: "switched on"; readonly part: number }
  | { readonly kind: "reached" }
  | { readonly kind: "failed"; readonly report: Pick<RunReport, "steps" | "goalCause" | "reached"> };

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

const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];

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

  constructor(private readonly machine: Machine) {
    // The same machine always tells the same story, but different ones start with different words.
    this.start = Math.abs(machine.parts.reduce((sum, p) => sum + Math.round(p.x * 100) * 3 + Math.round(p.y * 100), machine.parts.length));
    const steps = machine.parts.length;
    this.text = `${sentence(COUNT[steps] ?? String(steps))} steps, every one of them necessary.`;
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
      this.text += ` ${this.pick("done", GOAL_WORDS[machine.goal.type].done)}`;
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
    return `${sentence(before)} reached ${target}, but not firmly enough. The chain stops there.`;
  }

  private name(part: number): string {
    if (part === GOAL) return GOAL_WORDS[this.machine.goal.type].target;
    return `${PART_WORDS[this.machine.parts[part]!.type].name} (${letterOf(part)})`;
  }

  /** Works through the choices in turn, so that nothing is said twice before everything has been said once. */
  private pick(subject: string, choices: readonly string[]): string {
    const used = this.chosen.get(subject) ?? 0;
    this.chosen.set(subject, used + 1);
    return choices[(this.start + used) % choices.length]!;
  }
}

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
