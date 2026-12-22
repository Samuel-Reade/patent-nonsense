import { seconds, ticks } from "../sim/constants.ts";
import { GOAL_TYPES, type GoalType } from "../sim/goals/index.ts";
import type { Machine, PartPlacement } from "../sim/machine.ts";
import { createRandom } from "../sim/math.ts";
import type { PartType } from "../sim/parts/index.ts";
import type { RunReport } from "../sim/run.ts";
import { work } from "../sim/simulation.ts";
import { checking, REQUIRED, type FailedCheck } from "./checks.ts";
import { complete, confirm, extend, hasRoom, start, type Design, type Refusal, type Sketch } from "./design.ts";
import { LEVEL_NAMES, LEVELS, type Level, type LevelName } from "./levels.ts";
import { canFinish, followers, handoffRate, leadersOf, proposeGoal, proposePart, randomSettings, type Random } from "./propose.ts";
import { scoreMachine, type Score } from "./score.ts";

export interface Order {
  readonly goal: GoalType;
  readonly level: LevelName;
  readonly seed: number;
  /** Limit on ideas simulated by each search, so that a seed always gives the same machine however slow the computer. */
  readonly maxAttempts?: number;
}

/** One idea tried by a search. The page can draw these as they happen. */
export interface Tried {
  readonly parts: readonly PartPlacement[];
  readonly goal?: Machine["goal"];
  /** Place in the order of whatever is new, the goal coming last. The newest thing, unless told otherwise. */
  readonly step?: number;
  readonly outcome: "kept" | Refusal | FailedCheck | "accepted";
}

/** A machine that passed every check. */
export interface Finalist { readonly machine: Machine; readonly report: RunReport; readonly sturdy: number; readonly score: Score }

/** What a search has to say for itself each time it pauses. */
export interface News {
  /** Physics steps it has taken so far. */
  readonly spent: number;
  /** An idea has just been tried. Without one, a finished machine is still being checked. */
  readonly tried?: Tried;
  readonly finalist?: Finalist;
}
type Search<T> = Generator<Omit<News, "spent">, T>;

/** For each design: next parts to find, simulations to spend finding them, and ideas to consider on paper. */
const CHILDREN = 5;
const TRIES = 18;
const IDEAS = 240;
/** Ideas to consider on paper before deciding that a design leads nowhere. */
const GLANCES = 40;
/** Full checks allowed per finished design, trying the goal in different places. */
const CHANCES = 2;
/** Give up on a whole family of designs, and start another, after this many attempts. */
const PER_START = 260;
const DEFAULT_ATTEMPTS = 1000;
/** Aim for one step fewer each time this many attempts go by without a machine. */
const LOWER_AIM = 50;
/** Leeway so that a machine just long enough on paper is not just too short in the check. */
const SHORTEST = ticks(REQUIRED.duration[0] + 0.15);

/** A place in the family tree of designs. Dead ends count against every ancestor, the nearest most. */
interface Branch {
  trouble: number;
  /** Set when the newest part here is known to let machines down. Nothing built on it is worth trying. */
  condemned?: true;
  readonly parent: Branch | undefined;
}
/** An idea waiting its turn. */
interface Waiting { readonly sketch: Sketch; readonly branch: Branch; readonly promise: number }

/**
 * Searches for machines, on and on until it runs out of attempts. A generator,
 * so that the caller decides when to pause, report progress or stop. Different
 * `family` numbers give unrelated searches for the same order.
 */
export function* invent(order: Order, family = 0): Generator<News> {
  // Every goal and level gets its own luck from the same seed, as does every family.
  const luck = GOAL_TYPES.indexOf(order.goal) + GOAL_TYPES.length * (LEVEL_NAMES.indexOf(order.level) + LEVEL_NAMES.length * family);
  const search = searching(order, createRandom(order.seed ^ Math.imul(luck + 1, 0x9e3779b1)));
  for (let spent = 0; ;) {
    const before = work.steps, next = search.next();
    spent += work.steps - before;
    if (next.done) return;
    yield { ...next.value, spent };
  }
}

/**
 * Many half-built designs are alive at any time. Each turn takes the most
 * promising, confirms it holds up when disturbed, and looks for parts that could
 * come next. Longer chains are preferred, but a branch that keeps hitting dead
 * ends loses favour, which is what makes the search back up.
 */
function* searching({ goal, level: levelName, maxAttempts = DEFAULT_ATTEMPTS }: Order, random: Random): Search<void> {
  const level = LEVELS[levelName];
  const [fewest, most] = level.steps;
  let attempts = 0, accepted = 0;
  const note = (tried: Tried, finalist?: Finalist) => {
    attempts++;
    return { tried, ...(finalist && { finalist }) };
  };
  /** Length being aimed for. Any length the level allows will do. */
  let target: number = fewest;

  while (attempts < maxAttempts) {
    const ambition = fewest + Math.floor(random() * (most - fewest + 1)), began = attempts;
    const frontier: Waiting[] = STARTERS.map((type) => {
      const first = { type, x: 0, y: 0, flip: random() < 0.5, settings: randomSettings(type, random) };
      return { sketch: start(first), branch: { trouble: 0, parent: undefined }, promise: random() };
    });
    const giveUp = Math.min(began + PER_START, maxAttempts);
    /** Designs long enough to end, but shorter than hoped for. */
    const ready: { readonly design: Design; readonly branch: Branch }[] = [];

    while (frontier.length > 0 && attempts < giveUp) {
      target = Math.max(fewest, ambition - Math.floor((attempts - began) / LOWER_AIM));
      const settleFor = ready.findIndex(({ design }) => design.parts.length >= target);
      if (settleFor !== -1) {
        const { design, branch } = ready.splice(settleFor, 1)[0]!;
        if (!isCondemned(branch)) yield* finish(design, branch);
        continue;
      }
      const { sketch, branch } = takeBest(frontier);
      if (isCondemned(branch)) continue;
      const confirmed = confirm(sketch, level, hasFuture);
      yield note({ parts: sketch.parts, outcome: confirmed.ok ? "kept" : confirmed.why });
      if (!confirmed.ok) {
        blame(branch);
        continue;
      }
      const design = confirmed.value, length = design.parts.length;
      const own: Branch = { trouble: 0, parent: branch };
      const before: number = accepted;
      if (length >= target) yield* finish(design, own);
      if (length < most && accepted === before && !isCondemned(own)) {
        const found = yield* grow(design, own, frontier);
        if (found === 0) {
          if (length >= fewest && length < target) yield* finish(design, own);
          if (accepted === before) blame(branch);
        } else if (length >= fewest && length < target) ready.push({ design, branch: own });
      }
    }
  }

  /** Whether there seems to be anywhere to put what comes next. */
  function hasFuture(design: Design): boolean {
    const ending = design.parts.length >= target;
    for (let i = 0; i < GLANCES; i++) {
      const type = !ending && nextType(design, design.parts.length + 1 >= target, goal, level.repeats, {}, random);
      const part = type && proposePart(type, design.path, random)?.item;
      const end = ending && proposeGoal(goal, design.path, random)?.item;
      if ((part && hasRoom(design, { part }, level)) || (end && hasRoom(design, { goal: end }, level))) return true;
    }
    return false;
  }

  /** Looks for parts that could come next, and queues the ones that work. */
  function* grow(design: Design, branch: Branch, frontier: Waiting[]): Search<number> {
    let found = 0, tries = 0;
    /** Failures from this design, by type of part. What keeps failing is tried less. */
    const flops: Partial<Record<PartType, number>> = {};
    for (let i = 0; i < IDEAS && tries < TRIES && found < CHILDREN; i++) {
      const type = nextType(design, design.parts.length + 1 >= target, goal, level.repeats, flops, random);
      const proposal = type && proposePart(type, design.path, random);
      const result = proposal && extend(design, proposal, level);
      // Ideas ruled out on paper cost almost nothing, so they are not counted as attempts.
      if (!result || (!result.ok && result.why === "crowded")) continue;
      tries++;
      if (!result.ok) {
        flops[type] = (flops[type] ?? 0) + 1;
        yield note({ parts: [...design.parts, proposal.item], outcome: result.why });
        continue;
      }
      const sketch = result.value;
      const twins = frontier.filter((w) => sequence(w.sketch) === sequence(sketch)).length;
      frontier.push({ sketch, branch, promise: promiseOf(sketch, target, level) - 0.4 * twins });
      found++;
    }
    return found;
  }

  /** Puts the goal on a design, then proves the whole machine from scratch. */
  function* finish(design: Design, branch: Branch): Search<void> {
    let tries = 0, chances = CHANCES;
    for (let i = 0; i < IDEAS && tries < TRIES && chances > 0; i++) {
      const proposal = proposeGoal(goal, design.path, random);
      const finished = proposal && complete(design, proposal, level);
      if (!finished || (!finished.ok && finished.why === "crowded")) continue;
      tries++;
      const idea = { parts: design.parts, goal: proposal.item };
      if (!finished.ok) {
        yield note({ ...idea, outcome: finished.why });
        continue;
      }
      if (finished.value.ticks < SHORTEST) {
        yield note({ ...idea, outcome: "watchable" });
        return;
      }
      const { machine } = finished.value, verdict = yield* checking(machine);
      if (verdict.ok) {
        accepted++;
        const { report, sturdy } = verdict;
        yield note({ ...idea, outcome: "accepted" }, { machine, report, sturdy, score: scoreMachine(machine, report, level) });
        return;
      }
      yield note({ ...idea, outcome: verdict.failed });
      // If a part is to blame, moving the goal will not help.
      if (verdict.broke !== undefined && verdict.broke < design.parts.length) {
        let culprit = branch;
        for (let i = design.parts.length - 1; i > verdict.broke; i--) culprit = culprit.parent!;
        culprit.condemned = true;
        // One bad follower may be bad luck. Several, and the part they followed is at fault.
        if (culprit.parent) blame(culprit.parent);
        return;
      }
      chances--;
    }
  }
}

function takeBest(frontier: Waiting[]): Waiting {
  const worth = ({ sketch, branch, promise }: Waiting) => {
    let trouble = 0;
    for (let b: Branch | undefined = branch; b; b = b.parent) trouble += b.trouble;
    return sketch.parts.length + promise - trouble;
  };
  let best = 0;
  for (let i = 1; i < frontier.length; i++) if (worth(frontier[i]!) > worth(frontier[best]!)) best = i;
  return frontier.splice(best, 1)[0]!;
}

function blame(branch: Branch): void {
  let share = 0.6;
  for (let b: Branch | undefined = branch; b; b = b.parent, share /= 2) b.trouble += share;
}

function isCondemned(branch: Branch): boolean {
  for (let b: Branch | undefined = branch; b; b = b.parent) if (b.condemned) return true;
  return false;
}

/** Between 0 and 3: more kinds of part, closer to the right pace, and more room left below is better. */
function promiseOf({ parts, firedAt, parent }: Sketch, target: number, { pace, board }: Level): number {
  const variety = new Set(parts.map((p) => p.type)).size / parts.length;
  const due = (pace * (parts.length + 0.5)) / (target + 1), time = seconds(firedAt);
  const used = parent ? (parent.bounds.max.y - parts.at(-1)!.y) / board.height : 0;
  return variety + Math.min(time / due, due / time) + 1 - Math.min(1, Math.max(0, used));
}

/** Parts that a prod from a finger is enough to set off. */
export const STARTERS: readonly PartType[] = ["dominoes", "marble", "boot", "launcher"];

/** Picks what should come next: something the last part is good at setting off, preferring parts not yet used. */
function nextType(
  design: Design, last: boolean, goal: GoalType, repeats: number, flops: Partial<Record<PartType, number>>, random: Random,
): PartType | undefined {
  const used = (type: PartType) => design.parts.filter((p) => p.type === type).length;
  const from = design.parts.at(-1)!.type;
  const options = followers(from).filter((t) => used(t) < repeats && (!last || canFinish(t, goal)));
  return options.length === 0 ? undefined : pick(options.map((t) => [t, handoffRate(from, t) / (leadersOf(t) * (1 + 3 * used(t)) * (1 + (flops[t] ?? 0)))]), random);
}

const sequence = (d: { readonly parts: readonly PartPlacement[] }): string => d.parts.map((p) => p.type).join(" ");

function pick<T>(options: readonly (readonly [T, number])[], random: Random): T {
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let left = random() * total;
  for (const [option, weight] of options) {
    left -= weight;
    if (left < 0) return option;
  }
  return options.at(-1)![0];
}
