import { GOAL, type BodyInfo, type Shape } from "../sim/builder.ts";
import { seconds, ticks } from "../sim/constants.ts";
import { GOALS } from "../sim/goals/index.ts";
import type { Machine, PartPlacement } from "../sim/machine.ts";
import { add, length, rotate, scale, type Vec } from "../sim/math.ts";
import { completeSettings, PARTS } from "../sim/parts/index.ts";
import type { Box, PartDef } from "../sim/parts/types.ts";
import { firedInOrder, isStill, Run, type SavedRun } from "../sim/run.ts";
import { Simulation } from "../sim/simulation.ts";
import { EXACT, randomVariation, type Variation } from "../sim/variation.ts";
import { boxContains, boxesOverlap, outlinesTouch, placeBox, restingOutlines, union } from "../sim/geometry.ts";
import type { Level } from "./levels.ts";
import type { Path, PathPoint, Proposal } from "./propose.ts";

/**
 * Every design is carried forward as several copies at once: one exact, the rest
 * disturbed twice as much as the final sturdiness check will. A handoff has to
 * work in all of them, which weeds out lucky shots as they are proposed instead
 * of at the end. The seeds differ from the final check's, which stays a real test.
 */
const COPIES: readonly Variation[] = [EXACT, ...[9001, 9002, 9003, 9004].map((seed) => randomVariation(seed, 2))];

/** How long past the expected moment to wait for a part to be set off. */
const LATENESS = ticks(0.6);
/** How long a part may take over its job, and how long it may dither. */
const PATIENCE = ticks(7);
const DITHER = ticks(0.8);
/** How long to follow whatever a part launches. */
const FOLLOW = ticks(2.2);
const OVERSHOOT = ticks(4);
/** Metres kept clear between shapes at rest, and around space earlier parts have used. */
const CLEARANCE = 0.05;
const TRACE_EVERY = 6;

interface Trace { readonly at: Vec; readonly radius: number }

/** A chain that works so far, with everything needed to add to it. */
export interface Design {
  readonly parts: readonly PartPlacement[];
  /** The exact copy, frozen when the last part stirred. */
  readonly stirred: SavedRun;
  /** Every copy, the exact one first, frozen when the last part fired. */
  readonly fired: readonly SavedRun[];
  readonly firedAt: number;
  /** Where the last part's striker goes if nothing gets in its way. */
  readonly path: Path;
  readonly footprints: readonly (readonly Box[])[];
  readonly bounds: Box;
  /**
   * Places new parts must keep out of. Things other than the last part move
   * through here, or would if one of the parts after the first were missing:
   * anything standing there could be set off without the last part.
   */
  readonly traces: readonly Trace[];
  /**
   * Where the last part itself goes if nothing follows it, and where whatever set
   * it off ends up. The next part has to be in the thick of this. Those after it do not.
   */
  readonly overshoot: readonly Trace[];
}

/** An idea that works in the exact copy, still to be confirmed in the disturbed ones. */
export interface Sketch {
  readonly parts: readonly PartPlacement[];
  readonly firedAt: number;
  readonly parent: Design | undefined;
  readonly due: number;
}

export type Refusal = "crowded" | "missed" | "unsteady" | "cornered";
export type Attempt<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly why: Refusal };
const refuse = (why: Refusal) => ({ ok: false, why }) as const;

/** The first part, set off by the finger. */
export function start(part: PartPlacement): Sketch {
  return { parts: [part], firedAt: 0, parent: undefined, due: ticks(1.5) };
}

/** Tries one more part on the end of a design, in the exact copy only. Most ideas end here. */
export function extend(design: Design, { item: part, due }: Proposal<PartPlacement>, level: Level): Attempt<Sketch> {
  if (!hasRoom(design, { part }, level)) return refuse("crowded");
  const index = design.parts.length;
  const run = Run.restore(design.fired[0]!);
  try {
    run.addPart(part);
    if (!isClear(run.sim.bodies, index)) return refuse("crowded");
    const failure = advance(run, part, index, due + LATENESS);
    if (failure) return refuse(failure);
    return { ok: true, value: { parts: [...design.parts, part], firedAt: run.sim.tick, parent: design, due } };
  } finally {
    run.sim.free();
  }
}

/**
 * Runs every copy of a sketch until its newest part has fired. All must succeed.
 * The exact copy goes back to before the previous part did its job, in case the
 * new part was in its way. The others save time by carrying on from after it.
 * In between, `hasFuture` says whether the design leads anywhere worth the effort.
 */
export function confirm({ parts, parent, due }: Sketch, { board }: Level, hasFuture: (soFar: Design) => boolean): Attempt<Design> {
  const part = parts.at(-1)!, index = parts.length - 1;
  const footprints = [...(parent?.footprints ?? []), footprintOf(part)];
  const bounds = footprints.flat().reduce(union);
  const seen = new Tracks(parent?.traces), overshoot = new Tracks();
  if (parent) seen.addAll(parent.overshoot);
  const fired: SavedRun[] = [];
  const paths: Path[] = [];
  let stirred: SavedRun | undefined, firedAt = 0;
  const design = (): Design => ({
    parts, stirred: stirred!, fired, firedAt, path: withSpread(paths), footprints, bounds,
    traces: seen.list, overshoot: overshoot.list,
  });

  for (const [i, variation] of COPIES.entries()) {
    const run = parent ? Run.restore(i === 0 ? parent.stirred : parent.fired[i]!) : new Run(Simulation.build({ parts: [part] }, { variation }));
    run.sim.floor = bounds.max.y - board.height - 1;
    try {
      if (parent) run.addPart(part);
      const failure = advance(run, part, index, due + LATENESS, () => {
        if (run.sim.tick % TRACE_EVERY === 0) {
          seen.follow(run.sim, (owner) => owner < index - 1 || (owner < index && !stirred));
          overshoot.follow(run.sim, (owner) => owner === index - 1);
        }
        if (!stirred && run.witness.steps[index]!.stirred !== undefined) stirred = run.save();
      });
      if (failure) return refuse(i === 0 ? failure : "unsteady");
      fired.push(run.save());
      if (i === 0) firedAt = run.sim.tick;
      // Things still attached to their part go the same way every time. Things thrown do not.
      if (i === 0 || paths[0]!.flies) paths.push(follow(run, part, index, i === 0 ? OVERSHOOT : FOLLOW, seen, overshoot));
    } finally {
      run.sim.free();
    }
    if (i === 0 && !hasFuture(design())) return refuse("cornered");
  }
  return { ok: true, value: design() };
}

/** Whether something would fit on the end of a design, going by the plans alone. */
export function hasRoom(design: Design, idea: { part: PartPlacement } | { goal: Machine["goal"] }, level: Level): boolean {
  return "part" in idea
    ? fits(design, { parts: [idea.part] }, footprintOf(idea.part), level)
    : fits(design, { parts: [], goal: idea.goal }, footprintOfGoal(idea.goal), level);
}

/** Tries the goal on the end of a design. Success means a complete machine, not yet checked. */
export function complete(
  design: Design, { item: goal, due }: Proposal<Machine["goal"]>, level: Level,
): Attempt<{ machine: Machine; ticks: number }> {
  if (!hasRoom(design, { goal }, level)) return refuse("crowded");
  let goalTick = 0;
  for (const [i, saved] of [design.stirred, ...design.fired.slice(1)].entries()) {
    const run = Run.restore(saved);
    try {
      run.setGoal(goal);
      if (!isClear(run.sim.bodies, GOAL)) return refuse("crowded");
      const target = run.witness.goal;
      while (target.fired === undefined && run.sim.tick < (target.stirred === undefined ? due + LATENESS : target.stirred + PATIENCE)) run.step();
      if (!firedInOrder(run.report())) return refuse(i === 0 ? "missed" : "unsteady");
      if (i === 0) goalTick = run.sim.tick;
    } finally {
      run.sim.free();
    }
  }
  return { ok: true, value: { machine: { parts: design.parts, goal }, ticks: goalTick } };
}

/** Steps until the part and the one before it have both done their jobs, in order. Returns why not, if they do not. */
function advance(run: Run, part: PartPlacement, index: number, stirBy: number, each?: () => void): Refusal | undefined {
  const { steps } = run.witness;
  const step = steps[index]!, previous = steps[index - 1];
  const expected = index === 0 ? "start" : index - 1;
  const dither = DITHER + ticks((PARTS[part.type] as PartDef).dwell ?? 0);
  while (step.fired === undefined || (previous && previous.fired === undefined)) {
    run.step();
    each?.();
    const { tick } = run.sim;
    if (step.stirred === undefined) {
      if (tick > stirBy) return "missed";
    } else if (step.cause !== expected || tick > step.stirred + PATIENCE || run.witness.pause > dither) return "missed";
  }
  return undefined;
}

/** Carries on past the end of the chain to see where the striker, and everything else, would go. */
function follow(run: Run, part: PartPlacement, index: number, limit: number, seen: Tracks, overshoot: Tracks): Path {
  const { flies, mass, look } = strikerOf(run, part, index);
  const points: PathPoint[] = [];
  for (let i = 0; i < limit; i++) {
    if (i % 30 === 0 && isStill(run.sim, run.sim.floor + 1)) break;
    if (i % TRACE_EVERY === 0) {
      seen.follow(run.sim, (owner) => owner < index - 1);
      overshoot.follow(run.sim, (owner) => owner >= index - 1);
    }
    if (i % 2 === 0 && i < FOLLOW) points.push(look());
    run.step();
  }
  return { points, flies, mass };
}

/** The piece of a part that does its job, and a way to see where that is and how it is moving. */
export function strikerOf({ sim }: Run, part: PartPlacement, index: number): Pick<Path, "flies" | "mass"> & { look(): PathPoint } {
  const { mover, striker, flies, mass } = PARTS[part.type].output(completeSettings(part.type, part.settings));
  const id = sim.bodies.findIndex((b) => b.part === index && b.role === mover);
  const local = part.flip ? { x: -striker.x, y: striker.y } : striker;
  return {
    flies, mass,
    look() {
      const pose = sim.pose(id), r = rotate(local, pose.angle);
      const at = { x: pose.x + r.x, y: pose.y + r.y };
      return { tick: sim.tick, at, velocity: sim.velocityAt(id, at), energy: sim.kineticEnergy(id), spread: 0 };
    },
  };
}

/** The exact path, with how far the disturbed ones stray from each point on it. */
function withSpread([exact, ...others]: readonly Path[]): Path {
  const nearest = ({ points }: Path, { x, y }: Vec) =>
    points.reduce((least, { at }) => Math.min(least, (at.x - x) * (at.x - x) + (at.y - y) * (at.y - y)), Infinity);
  const points = exact!.points.map((point) =>
    ({ ...point, spread: Math.sqrt(others.reduce((most, other) => Math.max(most, nearest(other, point.at)), 0)) }));
  return { ...exact!, points };
}

const footprintOf = (part: PartPlacement): readonly Box[] =>
  PARTS[part.type].footprint(completeSettings(part.type, part.settings)).map((box) => placeBox(box, part));

const footprintOfGoal = (goal: Machine["goal"]): readonly Box[] => GOALS[goal.type].footprint.map((box) => placeBox(box, goal));

/** Room on the board, clear of every part but the last, with nothing passing by that could set it off. */
function fits(design: Design, alone: Pick<Machine, "parts"> & Partial<Machine>, footprint: readonly Box[], { board }: Level): boolean {
  const { min, max } = footprint.reduce(union, design.bounds);
  if (max.x - min.x > board.width || max.y - min.y > board.height) return false;
  const others = design.footprints.slice(0, -1).flat();
  if (footprint.some((box) => others.some((other) => boxesOverlap(box, other, CLEARANCE)))) return false;
  const passing = design.traces.filter(({ at, radius }) => footprint.some((box) => boxContains(box, at, radius)));
  if (passing.length === 0) return true;
  // Something comes by. That matters only if it touches something: even a bounce off a shelf sends it somewhere new.
  const sim = Simulation.build(alone, { start: "none" });
  const pieces = sim.bodies.flatMap(restingOutlines);
  sim.free();
  return !passing.some(({ at, radius }) => pieces.some((piece) => outlinesTouch(piece, { points: [at], radius }, CLEARANCE)));
}

/** Whether the shapes of one part, at rest, stand clear of everyone else's. */
export function isClear(bodies: readonly BodyInfo[], part: number): boolean {
  const mine = bodies.filter((b) => b.part === part).flatMap(restingOutlines);
  const others = bodies.filter((b) => b.part !== part).flatMap(restingOutlines);
  return !mine.some((a) => others.some((b) => outlinesTouch(a, b, CLEARANCE)));
}

/** The circle around a shape, for keeping track of where it goes. */
function roundOff(shape: Shape): { middle: Vec; radius: number } {
  if (shape.kind === "ball") return { middle: shape, radius: shape.r };
  const { points } = shape, share = 1 / points.length;
  const middle = points.reduce((sum, p) => add(sum, scale(p, share)), { x: 0, y: 0 });
  return { middle, radius: Math.max(...points.map((p) => length({ x: p.x - middle.x, y: p.y - middle.y }))) };
}

/** Everywhere things have been, to the nearest few centimetres. */
class Tracks {
  private readonly cells = new Set<string>();
  readonly list: Trace[] = [];

  constructor(known: readonly Trace[] = []) {
    this.addAll(known);
  }

  addAll(traces: readonly Trace[]): void {
    for (const trace of traces) this.add(trace);
  }

  /** Notes where everything belonging to the chosen parts is now, unless it has not moved. */
  follow(sim: Simulation, chosen: (owner: number) => boolean): void {
    sim.bodies.forEach((body, id) => {
      if (!body.moves || !chosen(body.part)) return;
      const pose = sim.pose(id);
      if (Math.abs(pose.x - body.rest.x) < 0.02 && Math.abs(pose.y - body.rest.y) < 0.02) return;
      const { x: vx, y: vy } = sim.velocity(id), half = seconds(TRACE_EVERY) / 2;
      for (const shape of body.shapes) {
        const { middle, radius } = roundOff(shape), at = add(pose, rotate(middle, pose.angle));
        this.add({ at, radius });
        // Fast things leave gaps between one look and the next.
        if (Math.abs(vx) + Math.abs(vy) > radius / half) this.add({ at: { x: at.x - vx * half, y: at.y - vy * half }, radius });
      }
    });
  }

  private add(trace: Trace): void {
    const cell = `${Math.round(trace.at.x * 12)} ${Math.round(trace.at.y * 12)} ${trace.radius}`;
    if (this.cells.has(cell)) return;
    this.cells.add(cell);
    this.list.push(trace);
  }
}
