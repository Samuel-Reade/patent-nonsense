import { GOALS, type GoalType } from "../sim/goals/index.ts";
import { MOST_PARTS, type Machine, type PartPlacement, type Placement } from "../sim/machine.ts";
import { createRandom, length } from "../sim/math.ts";
import { completeSettings, PARTS, type PartType } from "../sim/parts/index.ts";
import type { Trigger } from "../sim/parts/types.ts";
import { brokenAt, type RunReport } from "../sim/run.ts";
import { randomVariation } from "../sim/variation.ts";
import { checking, play } from "./checks.ts";
import { holds, openGap, tryFilling, tryTail, type Gap, type Goal, type Outcome } from "./gap.ts";
import { STARTERS, type Tried } from "./invent.ts";
import { missBy, placesFor, placesToStrike, type Strike, type Target } from "./places.ts";
import { canFinish, followers, handoffRate, randomSettings, type Random } from "./propose.ts";

/** Something done to a machine to mend it. Steps are counted as they are once it is mended, the goal coming last. */
export interface Change {
  /** `slid`: this step and all those after it were moved together. */
  readonly did: "moved" | "added" | "swapped" | "slid";
  readonly step: number;
}
export interface Mended {
  readonly machine: Machine;
  readonly report: RunReport;
  /** Share of disturbed runs that worked. Unknown if there was nothing to mend. */
  readonly sturdy?: number;
  /** Empty if there was nothing to mend. */
  readonly changes: readonly Change[];
}
/** What there is to say each time it pauses. */
export interface MendingNews {
  /** An idea has just been tried. */
  readonly tried?: Tried;
  /** An idea seems to work, and is being put to the proof. */
  readonly proving?: true;
}
type Mending<T> = Generator<MendingNews, T>;

/** Machines may be broken in several places. More changes than this would be a new machine, not a mended one. */
const MOST_CHANGES = 4;
/** Ideas to run before giving up. */
const MOST_IDEAS = 400;
/** Runs, disturbed like those in the final check, to get through before a machine is worth checking properly. */
const TASTERS = Array.from({ length: 6 }, (_, i) => randomVariation(9101 + i));
/** Ideas to run for each thing that might be moved, for each new thing, and for sliding, and how many new things to think of. */
const TRIES = { move: 16, fresh: 3, slide: 24, samples: 90 } as const;
/** Places to try a thing in first, just to see where it sends things from there. */
const SOUNDINGS = { move: 5, fresh: 2 } as const;
/** Metres by which something new may be expected to miss and still be worth trying. Expectations are only rough. */
const NEAR = 0.3;

/** What to put in a gap, once somebody has said where. */
interface Thing { readonly trigger: Trigger; make(at: Placement): PartPlacement | Goal }

const aPart = (part: Pick<PartPlacement, "type" | "settings">): Thing => ({
  trigger: PARTS[part.type].trigger(completeSettings(part.type, part.settings)),
  make: ({ x, y, flip = false }) => ({ type: part.type, x, y, flip, ...(part.settings && { settings: part.settings }) }),
});
const aGoal = (type: GoalType): Thing => ({ trigger: GOALS[type].trigger, make: ({ x, y, flip = false }) => ({ type, x, y, flip }) });

/**
 * Mends a machine, changing as little as it can: first by moving one thing,
 * then by adding or swapping one, then by sliding the rest of the chain along.
 * It is told nothing of how the machine used to be. Returns undefined if it
 * cannot do it, and the machine as it was if there is nothing wrong with it.
 */
export function* mend(machine: Machine, seed = 0): Mending<Mended | undefined> {
  const report = play(machine), broke = brokenAt(report);
  yield {};
  if (broke === undefined) return { machine, report, changes: [] };
  return yield* mendFrom(machine, broke, [], { random: createRandom(seed ^ 0x5f3759df), ideas: 0 });
}

/** Luck, and the number of ideas run so far. Shared by everything done to mend one machine. */
interface Effort { readonly random: Random; ideas: number }

function* mendFrom({ parts, goal }: Machine, broke: number, before: readonly Change[], effort: Effort): Mending<Mended | undefined> {
  const { random } = effort;
  /** The idea that got furthest without getting all the way, in case there is more than one thing wrong. */
  let partial: { readonly machine: Machine; readonly change: Change; readonly reach: number } | undefined;
  const gaps = new Map<number, Gap>();

  for (const stage of [moveOne, addOrSwapOne, slideTheRest]) {
    const mended = yield* stage();
    if (mended) return mended;
    if (!partial || before.length + 1 >= MOST_CHANGES) continue;
    // This much is better than it was, so see whether the rest can be mended too.
    const { machine, change, reach } = partial, changes = withChange(before, change);
    partial = undefined;
    const further = yield* mendFrom(machine, brokenAt(play(machine)) ?? reach, changes, effort);
    if (further) return further;
  }
  return undefined;

  /** Moves one thing, leaving it just as it is. */
  function* moveOne(): Mending<Mended | undefined> {
    // If the chain would have gone on but for the parts after the break, one of those is in the way.
    const blocked = broke < parts.length && holds(parts.slice(0, broke + 1));
    yield {};
    for (const step of suspects(parts.length, broke, blocked)) {
      const gap = openGap(parts, goal, step), part = parts[step];
      yield {};
      if (!gap) continue;
      gaps.set(step, gap);
      const mended = yield* fill(gap, part ? aPart(part) : aGoal(goal.type), TRIES.move, "moved", part ?? goal);
      if (mended) return mended;
    }
    return undefined;
  }

  /** Adds something where the chain stops, or swaps what is on either side. */
  function* addOrSwapOne(): Mending<Mended | undefined> {
    const wider = openGap([...parts.slice(0, broke), parts[broke] ?? parts.at(-1)!, ...parts.slice(broke)], goal, broke);
    yield {};
    const openings = ([[wider, "added"], [gaps.get(broke), "swapped"], [gaps.get(broke - 1), "swapped"]] as const)
      .flatMap(([gap, did]) => (gap && gap.index < gap.parts.length && gap.parts.length <= MOST_PARTS ? [{ gap, did }] : []));
    for (let i = 0; i < TRIES.samples && openings.length > 0; i++) {
      const { gap, did } = openings[i % openings.length]!;
      const type = between(gap.parts[gap.index - 1]?.type, gap.parts[gap.index + 1]?.type, goal.type, random);
      const mended = type && (yield* fill(gap, aPart({ type, settings: randomSettings(type, random) }), TRIES.fresh, did));
      if (mended) return mended;
    }
    return undefined;
  }

  /** Slides everything from the break onwards to where it will be struck. */
  function* slideTheRest(): Mending<Mended | undefined> {
    const gap = gaps.get(broke), first = parts[broke], leader = first ?? goal;
    if (!gap?.leadIn) return undefined;
    const { trigger } = first ? aPart(first) : aGoal(goal.type);
    const places = placesFor(trigger, gap.leadIn, { flip: leader.flip ?? false, tilt: leader.tilt ?? 0 });
    for (let i = 0; i < TRIES.slide && places.length > 0; i++) {
      const at = places.splice(Math.floor(random() * places.length), 1)[0]!;
      const slide = <T extends Placement>(p: T): T => ({ ...p, x: centimetres(p.x + at.x - leader.x), y: centimetres(p.y + at.y - leader.y) });
      const tail = parts.slice(broke).map(slide), machine = { parts: [...parts.slice(0, broke), ...tail], goal: slide(goal) };
      const mended = yield* consider(tryTail(gap, tail, machine.goal), machine, { did: "slid", step: broke });
      if (mended) return mended;
    }
    return undefined;
  }

  /** Looks for somewhere to put a thing, so that it is struck and goes on to strike whatever comes next. */
  function* fill(gap: Gap, thing: Thing, tries: number, did: Change["did"], from?: Placement): Mending<Mended | undefined> {
    const { index, leadIn } = gap, ending = index === gap.parts.length;
    const after = gap.parts[index + 1];
    const next: Target | undefined = ending ? undefined : { trigger: (after ? aPart(after) : aGoal(gap.goal.type)).trigger, place: after ?? gap.goal };
    /** Where it was seen to strike, and from where. */
    const seen: Strike[] = [];
    if (next) {
      const anywhere: Placement[] = leadIn ? placesFor(thing.trigger, leadIn) : [{ x: 0, y: 0, flip: from ? from.flip ?? false : random() < 0.5 }];
      const soundings = SOUNDINGS[did === "moved" ? "move" : "fresh"], stride = anywhere.length / soundings, offset = random() * stride;
      for (let i = 0; i < soundings && i < anywhere.length; i++) {
        const at = anywhere[Math.floor(offset + i * stride) % anywhere.length]!, outcome = tryFilling(gap, thing.make(at), true);
        yield {};
        if (outcome.how !== "crowded" && outcome.path) seen.push({ path: outcome.path, at });
      }
      if (seen.length === 0) return undefined;
    }
    /** How something struck when it stood nearest to here, facing the same way, is the best guide to how it would strike from here. */
    const guide = (at: Placement): Strike => {
      const unlike = (strike: Strike) => distance(strike.at, at) + ((strike.at.flip ?? false) === (at.flip ?? false) ? 0 : 10);
      return seen.reduce((best, strike) => (unlike(strike) < unlike(best) ? strike : best));
    };
    const places = leadIn ? placesFor(thing.trigger, leadIn, { spread: true }) : seen.flatMap((strike) => placesToStrike(strike, next!));
    const failed: Placement[] = from ? [from] : [];
    for (let i = 0; i < tries && effort.ideas < MOST_IDEAS; i++) {
      let best: Placement | undefined, least = Infinity;
      for (const at of places) {
        const miss = next ? missBy(guide(at), at, next) : 0;
        if (miss > (from ? Infinity : NEAR)) continue;
        const closest = failed.reduce((least, f) => Math.min(least, distance(at, f)), Infinity);
        if (closest < 0.005) continue;
        // Best where it is most likely to work, away from what has failed, and otherwise near where it was.
        const cost = miss + Math.max(0, 0.15 - closest) + (from ? 0.01 * distance(at, from) + ((at.flip ?? false) === (from.flip ?? false) ? 0 : 0.05) : 0);
        if (cost < least) [best, least] = [at, cost];
      }
      if (!best) return undefined;
      failed.push(best);
      const item = thing.make(best);
      const outcome = tryFilling(gap, item);
      // The next guess is better for knowing where this one went.
      if (outcome.how !== "crowded" && outcome.path && outcome.path.points.length > 10) seen.push({ path: outcome.path, at: best });
      const machine = ending ? { parts: gap.parts, goal: item as Goal } : { parts: gap.parts.map((p, i) => (i === index ? (item as PartPlacement) : p)), goal: gap.goal };
      const mended = yield* consider(outcome, machine, { did, step: index });
      if (mended) return mended;
    }
    return undefined;
  }

  /** Reports on an idea and, if it seems to work, puts it to the proof. Nothing is ever called mended without it. */
  function* consider(outcome: Outcome, machine: Machine, change: Change): Mending<Mended | undefined> {
    effort.ideas++;
    if (outcome.how !== "works") {
      yield { tried: { ...machine, step: change.step, outcome: outcome.how } };
      const progress = Math.max(broke + machine.parts.length - parts.length, change.step + 1);
      if (outcome.how === "missed" && outcome.reach > Math.max(progress, partial?.reach ?? 0)) partial = { machine, change, reach: outcome.reach };
      return undefined;
    }
    yield { proving: true };
    for (const variation of TASTERS) {
      const steady = brokenAt(play(machine, { variation })) === undefined;
      yield steady ? {} : { tried: { ...machine, step: change.step, outcome: "unsteady" } };
      if (!steady) return undefined;
    }
    const verdict = yield* checking(machine, { anyLength: true });
    yield { tried: { ...machine, step: change.step, outcome: verdict.ok ? "accepted" : verdict.failed } };
    return verdict.ok ? { machine, report: verdict.report, sturdy: verdict.sturdy, changes: withChange(before, change) } : undefined;
  }
}

/** Adding something moves everything after it one place along, including what was changed earlier. Moving a thing twice is moving it once. */
function withChange(before: readonly Change[], change: Change): Change[] {
  if (change.did === "moved" && before.some(({ did, step }) => did !== "slid" && step === change.step)) return [...before];
  return [...before.map((b) => (change.did === "added" && b.step >= change.step ? { ...b, step: b.step + 1 } : b)), change];
}

/**
 * Things worth moving, likeliest first: anything that may be in the way, what
 * failed to go off, and what failed to set it off, then those before.
 */
function suspects(count: number, broke: number, blocked: boolean): number[] {
  const after = blocked ? Array.from({ length: count - broke }, (_, i) => broke + 1 + i) : [];
  return [...after, ...Array.from({ length: broke + 1 }, (_, i) => broke - i)];
}

/** Picks something that can be set off by what comes before and can set off what comes after. */
function between(before: PartType | undefined, after: PartType | undefined, goal: GoalType, random: Random): PartType | undefined {
  const options = (before ? followers(before) : STARTERS).filter((t) => (after ? followers(t).includes(after) : canFinish(t, goal)));
  const weights = options.map((t) => (before ? handoffRate(before, t) : 1) * (after ? handoffRate(t, after) : 1));
  let left = random() * weights.reduce((sum, w) => sum + w, 0);
  return options.find((_, i) => (left -= weights[i]!) < 0);
}

const distance = (a: Placement, b: Placement): number => length({ x: a.x - b.x, y: a.y - b.y });
const centimetres = (value: number): number => Math.round(value * 100) / 100;
