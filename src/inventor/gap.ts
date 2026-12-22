import { GOAL } from "../sim/builder.ts";
import { ticks } from "../sim/constants.ts";
import type { Machine, PartPlacement } from "../sim/machine.ts";
import { PARTS } from "../sim/parts/index.ts";
import type { PartDef } from "../sim/parts/types.ts";
import { brokenAt, Run, type SavedRun } from "../sim/run.ts";
import { Simulation } from "../sim/simulation.ts";
import { isClear, strikerOf } from "./design.ts";
import type { Path, PathPoint } from "./propose.ts";

export type Goal = Machine["goal"];

/** How long a part may take over its job, how long the next may take to notice, and how long anything may dither. */
const PATIENCE = ticks(8);
const FOLLOW = ticks(2.3);
const DITHER = ticks(1.2);

/**
 * A machine with one place in the order left empty, everything else being where
 * it was. The goal counts as the last place.
 */
export interface Gap {
  readonly index: number;
  /** All the parts, with something or other standing in at the gap. */
  readonly parts: readonly PartPlacement[];
  readonly goal: Goal;
  /** Where whatever comes before the gap strikes. Only the finger comes before the first part. */
  readonly leadIn: Path | undefined;
  /** Just the parts before the gap, and then everything, both frozen as the last part before the gap stirs. */
  readonly head: SavedRun | undefined;
  readonly whole: SavedRun | undefined;
}

/** What came of running a machine that had something changed. */
export type Outcome =
  | { readonly how: "crowded" }
  | {
      readonly how: "works" | "missed";
      /** The step at which the chain now breaks. One past the goal if it does not. */
      readonly reach: number;
      /** Where the part that was put in strikes. */
      readonly path: Path | undefined;
    };

/** Takes out whatever is at this place in the order. Undefined if the chain does not get that far without it. */
export function openGap(parts: readonly PartPlacement[], goal: Goal, index: number): Gap | undefined {
  const gap = { index, parts, goal };
  if (index === 0) return { ...gap, leadIn: undefined, head: undefined, whole: undefined };
  const before = parts.slice(0, index);
  const head = leadUp(Simulation.build({ parts: before }), before);
  if (!head?.path) return undefined;
  const whole = index === parts.length ? head : leadUp(Simulation.build({ parts, goal }, { without: index }), before, true);
  return whole && { ...gap, leadIn: head.path, head: head.saved, whole: whole.saved };
}

/** Whether these parts, with nothing else in the way, set each other off right to the last. */
export const holds = (parts: readonly PartPlacement[]): boolean => leadUp(Simulation.build({ parts }), parts) !== undefined;

/** Runs until the part before the gap stirs and, unless in a hurry, on to see where it strikes. */
function leadUp(sim: Simulation, before: readonly PartPlacement[], hurry = false): { saved: SavedRun; path: Path | undefined } | undefined {
  const run = new Run(sim);
  try {
    let saved: SavedRun | undefined;
    const { reach, path } = chase(run, before, before.length - 1, () => {
      saved = run.save();
      return hurry;
    });
    return saved && (hurry || reach === before.length) ? { saved, path } : undefined;
  } finally {
    sim.free();
  }
}

/**
 * Fills a gap and carries on from just before it. `alone` leaves out everything
 * after the gap, which shows where the new part strikes if nothing is in its way.
 */
export function tryFilling({ index, parts, goal, head, whole }: Gap, item: PartPlacement | Goal, alone = false): Outcome {
  const part = item as PartPlacement;
  const after = alone ? [] : parts.slice(index + 1);
  // The finger goes wherever the first part is, so for that there is nothing to carry on from.
  if (index === 0) return watch(new Run(Simulation.build({ parts: [part, ...after], ...(!alone && { goal }) })), [part, ...after], 0, [0]);
  const run = Run.restore((alone ? head : whole)!);
  if (index === parts.length) {
    run.setGoal(item as Goal);
    return watch(run, parts, index, [GOAL]);
  }
  if (alone) run.addPart(part);
  else run.fillGap(index, part);
  return watch(run, [...parts.slice(0, index), part, ...after], index, [index]);
}

/** Puts new things in a gap, and in place of everything after it as well. */
export function tryTail({ index, parts, head }: Gap, tail: readonly PartPlacement[], goal: Goal): Outcome {
  const run = Run.restore(head!);
  for (const part of tail) run.addPart(part);
  run.setGoal(goal);
  return watch(run, [...parts.slice(0, index), ...tail], index, [...tail.map((_, i) => index + i), GOAL]);
}

/** Checks that whatever is new stands clear, sees how far the chain gets, and tidies up. */
function watch(run: Run, parts: readonly PartPlacement[], index: number, fresh: readonly number[]): Outcome {
  try {
    if (!fresh.every((part) => isClear(run.sim.bodies, part))) return { how: "crowded" };
    const { reach, path } = chase(run, parts, index);
    return { how: reach > parts.length ? "works" : "missed", reach, path };
  } finally {
    run.sim.free();
  }
}

/**
 * Follows a chain until it reaches the goal, or until it is plain that it will
 * not, which is usually long before everything has stopped moving. Along the
 * way, notes where one part strikes once it has done its job. `onStir` is told
 * when that part first moves, and may call a halt.
 */
function chase(run: Run, parts: readonly PartPlacement[], watched: number, onStir?: () => boolean): { reach: number; path: Path | undefined } {
  const { sim, witness } = run, { steps, goal } = witness, count = parts.length;
  const striker = watched < count ? strikerOf(run, parts[watched]!, watched) : undefined;
  const points: PathPoint[] = [];
  const stop = (reach: number) => ({ reach, path: striker && points.length > 0 ? { points, flies: striker.flies, mass: striker.mass } : undefined });
  /** Parts set off so far, each by the one before. */
  let done = 0;
  const catchUp = (): boolean => {
    for (let i = done; i < count; i++) {
      const { stirred, cause } = steps[i]!;
      if (stirred === undefined) continue;
      if (i !== done || cause !== (i === 0 ? "start" : i - 1)) return false;
      done++;
    }
    return goal.stirred === undefined || (done === count && goal.cause === count - 1);
  };
  let told = steps[watched]?.stirred !== undefined;
  for (;;) {
    run.step();
    if (!catchUp()) return stop(done);
    if (!told && done > watched) {
      told = true;
      if (onStir?.()) return stop(done);
    }
    const fired = steps[watched]?.fired;
    if (striker && fired !== undefined && sim.tick % 2 === 0 && sim.tick < fired + FOLLOW) points.push(striker.look());
    if (sim.goalReached) return stop(brokenAt(run.report()) ?? count + 1);

    const { tick } = sim, last = steps[done - 1];
    if (goal.stirred !== undefined) {
      if (tick > goal.stirred + PATIENCE) return stop(count);
    } else if (last?.fired === undefined) {
      const { dwell = 0 } = done > 0 ? (PARTS[parts[done - 1]!.type] as PartDef) : {};
      if (tick > (last?.stirred ?? 0) + PATIENCE || (last && witness.pause > DITHER + ticks(dwell))) return stop(Math.max(0, done - 1));
    } else if (tick > last.fired + FOLLOW) return stop(done);
  }
}
