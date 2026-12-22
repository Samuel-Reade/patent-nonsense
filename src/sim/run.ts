import { GOAL, STARTER, type BodyId, type BodyInfo } from "./builder.ts";
import { ticks } from "./constants.ts";
import type { Machine, PartPlacement } from "./machine.ts";
import { length } from "./math.ts";
import { Simulation, type Contact, type SavedSimulation, type SimulationOptions } from "./simulation.ts";

/** What set a part off: another part's index, the starting finger, or nothing at all. */
export type Cause = number | "start" | "nothing";

export interface StepReport {
  /** When the part first moved. */
  readonly stirred: number | undefined;
  readonly cause: Cause | undefined;
  /** When it finished its job. */
  readonly fired: number | undefined;
}

export interface RunReport {
  readonly reached: boolean;
  readonly goalTick: number | undefined;
  /** What set the goal off. Some goals take a while to finish once they have been. */
  readonly goalCause: Cause | undefined;
  readonly steps: readonly StepReport[];
  readonly contacts: readonly Contact[];
  /** Longest stretch, in ticks, when the part whose turn it was hardly moved. */
  readonly longestPause: number;
  readonly ticks: number;
}

/**
 * A part has stirred once anything in it moves this far (metres) or turns this
 * much (radians). Turning on the spot does not count for balls.
 */
const STIR = { distance: 0.04, angle: 0.06 };
/** A contact this recent can still be the reason a part moved. */
const RECENT = ticks(0.25);
/** Metres per second below which nothing much is happening. */
const DAWDLE = 0.1;

interface Touch { readonly tick: number; readonly count: number }
interface Notes {
  steps: { stirred?: number; cause?: Cause; fired?: number }[];
  /** The goal is watched like a part. It has fired once the job is done. */
  goal: { stirred?: number; cause?: Cause; fired?: number };
  /** For each part, when each other part last touched or let go of it, and how many contacts remain. */
  touched: Map<number, Map<number, Touch>>;
  /** Contacts read so far. */
  read: number;
  pause: number;
  longestPause: number;
}

/**
 * Watches a simulation and works out which part set off which, using only
 * movement and the contact log. Shared by the inventor, the checks and the
 * page, so what the visitor is told is what the checks saw.
 */
export class Witness {
  private readonly notes: Notes;
  /** Movable bodies of each part, filled in as parts are added. */
  private readonly movers: BodyId[][] = [];
  private goalMovers: BodyId[] | undefined;

  constructor(private readonly sim: Simulation, notes?: Notes) {
    this.notes = notes ?? {
      steps: [], goal: {}, touched: new Map(), read: 0, pause: 0, longestPause: 0,
    };
    this.meetNewParts();
  }

  get steps(): readonly Partial<StepReport>[] { return this.notes.steps; }
  get goal(): Partial<StepReport> { return this.notes.goal; }
  get goalTick(): number | undefined { return this.notes.goal.fired; }
  /** Ticks since the part whose turn it is last moved to speak of. */
  get pause(): number { return this.notes.pause; }
  get longestPause(): number { return this.notes.longestPause; }

  /** An independent copy of what has been seen so far. */
  copyNotes(): Notes { return copyOf(this.notes); }

  /** Call once after every simulation step. */
  observe(): void {
    const { sim, notes } = this;
    this.meetNewParts();
    for (; notes.read < sim.contacts.length; notes.read++) this.note(sim.contacts[notes.read]!);
    notes.steps.forEach((step, part) => {
      if (step.stirred === undefined && this.hasStirred(this.movers[part]!)) {
        step.stirred = sim.tick;
        step.cause = this.causeOf(part);
      }
      if (step.fired === undefined && step.stirred !== undefined && sim.hasFired(part)) step.fired = sim.tick;
    });
    const { goal } = notes;
    if (goal.stirred === undefined && this.goalMovers && (sim.goalReached || this.hasStirred(this.goalMovers))) {
      goal.stirred = sim.tick;
      goal.cause = this.causeOf(GOAL);
    }
    if (sim.goalReached) goal.fired ??= sim.tick;
    if (goal.fired === undefined) this.timePause();
  }

  /** Starts watching a part that has filled a gap in the order. */
  meet(part: number): void {
    this.movers[part] = this.moversOf(part);
  }

  /** Starts watching parts added since the last look. */
  meetNewParts(): void {
    for (let part = this.movers.length; part < this.sim.partCount; part++) {
      this.movers.push(this.moversOf(part));
      this.notes.steps[part] ??= {};
    }
    if (this.sim.hasGoal) this.goalMovers ??= this.moversOf(GOAL);
  }

  private moversOf(part: number): BodyId[] {
    return this.sim.bodies.flatMap((b, id) => (b.part === part && b.moves ? [id] : []));
  }

  /** Watches the most recent part to have stirred: it is the one the eye is on. */
  private timePause(): void {
    const { notes, sim } = this;
    let current: BodyId[] | undefined, latest = -1;
    notes.steps.forEach(({ stirred }, part) => {
      if (stirred !== undefined && stirred > latest) [current, latest] = [this.movers[part], stirred];
    });
    if (notes.goal.stirred !== undefined) current = this.goalMovers;
    const busy = current ? current.some((id) => length(sim.velocity(id)) > DAWDLE) : sim.fingerMoving;
    notes.pause = busy ? 0 : notes.pause + 1;
    notes.longestPause = Math.max(notes.longestPause, notes.pause);
  }

  private note({ tick, a, b, started }: Contact): void {
    const partA = this.sim.bodies[a]!.part, partB = this.sim.bodies[b]!.part;
    for (const [part, by] of [[partA, partB], [partB, partA]] as const) {
      const touches = this.notes.touched.get(part) ?? new Map<number, Touch>();
      this.notes.touched.set(part, touches);
      touches.set(by, { tick, count: (touches.get(by)?.count ?? 0) + (started ? 1 : -1) });
    }
  }

  private causeOf(part: number): Cause {
    let best: { by: number; tick: number } | undefined;
    for (const [by, { tick, count }] of this.notes.touched.get(part) ?? []) {
      if (count <= 0 && this.sim.tick - tick > RECENT) continue;
      if (!best || tick > best.tick) best = { by, tick };
    }
    return best ? asCause(best.by) : "nothing";
  }

  private hasStirred(movers: readonly BodyId[]): boolean {
    return movers.some((id) => {
      const { rest, shapes } = this.sim.bodies[id]!;
      const now = this.sim.pose(id);
      const round = shapes.every((s) => s.kind === "ball");
      return Math.abs(now.x - rest.x) > STIR.distance || Math.abs(now.y - rest.y) > STIR.distance
        || (!round && Math.abs(now.angle - rest.angle) > STIR.angle);
    });
  }
}

const copyOf = (notes: Notes): Notes => ({
  ...notes,
  steps: notes.steps.map((s) => ({ ...s })),
  goal: { ...notes.goal },
  touched: new Map([...notes.touched].map(([part, by]) => [part, new Map(by)])),
});

const asCause = (part: number): Cause => (part === STARTER ? "start" : part);

export interface SavedRun { readonly sim: SavedSimulation; readonly notes: Notes }

/** A simulation with its witness, which can be frozen and resumed as one. */
export class Run {
  readonly witness: Witness;

  constructor(readonly sim: Simulation, notes?: Notes) {
    this.witness = new Witness(sim, notes);
  }

  static restore({ sim, notes }: SavedRun): Run {
    return new Run(Simulation.restore(sim), copyOf(notes));
  }

  save(): SavedRun {
    return { sim: this.sim.save(), notes: this.witness.copyNotes() };
  }

  /** Adds a part as if it had been standing there since the start. */
  addPart(part: PartPlacement): void {
    this.sim.addPart(part);
    this.sim.settle({ parts: [part] });
    this.witness.meetNewParts();
  }

  /** Puts a part where one was left out, as if it had been standing there since the start. */
  fillGap(index: number, part: PartPlacement): void {
    this.sim.fillGap(index, part);
    this.sim.settle({ parts: [part] });
    this.witness.meet(index);
  }

  /** Adds the goal as if it had been standing there since the start. */
  setGoal(goal: Machine["goal"]): void {
    this.sim.setGoal(goal);
    this.sim.settle({ parts: [], goal });
    this.witness.meetNewParts();
  }

  step(): void {
    this.sim.step();
    this.witness.observe();
  }

  report(): RunReport {
    const { sim, witness } = this;
    return {
      reached: sim.goalReached,
      goalTick: witness.goalTick,
      goalCause: witness.goal.cause,
      steps: witness.steps.map(({ stirred, cause, fired }) => ({ stirred, cause, fired })),
      contacts: sim.contacts,
      longestPause: witness.longestPause,
      ticks: sim.tick,
    };
  }
}

/** Nothing has moved for this long: nothing more will happen. */
const QUIET = ticks(2);

/** Nothing is moving except what has already fallen off the bottom of the board. */
export function isStill(sim: Simulation, floor: number): boolean {
  return sim.bodies.every(({ moves }, id) => !moves || sim.pose(id).y < floor || length(sim.velocity(id)) < 0.02);
}

const bottomOf = (bodies: readonly BodyInfo[]): number => bodies.reduce((low, b) => Math.min(low, b.rest.y), Infinity);

/** Notices when a machine has come to rest, so that nobody has to wait for something that will not happen. */
export class Stillness {
  private still = 0;
  private readonly floor: number;

  constructor(private readonly sim: Simulation) {
    this.floor = bottomOf(sim.bodies) - 1;
  }

  /** Call once after every step. True once everything has been still for a while. */
  observe(): boolean {
    if (this.sim.fingerMoving) return false;
    this.still = isStill(this.sim, this.floor) ? this.still + 1 : 0;
    return this.still >= QUIET;
  }
}

/** Runs a machine from a standing start until the goal is reached or time runs out. */
export function runMachine(machine: Machine, options: SimulationOptions & { readonly maxSeconds?: number } = {}): RunReport {
  const run = new Run(Simulation.build(machine, options));
  try {
    const limit = ticks(options.maxSeconds ?? 45);
    while (run.sim.tick < limit && !run.sim.goalReached) run.step();
    return run.report();
  } finally {
    run.sim.free();
  }
}

/** Index of the last part in an unbroken run of fired parts from the start, or -1. */
export function lastWorkingStep(report: Pick<RunReport, "steps">): number {
  const broken = report.steps.findIndex((s) => s.fired === undefined);
  return (broken === -1 ? report.steps.length : broken) - 1;
}

/**
 * Index of the first part that was not set off by the one before it, or did not
 * do its job. The goal counts as one past the last part. Undefined if all went
 * well, which includes the goal being finished and not just nudged.
 */
export function brokenAt({ steps, goalCause, reached }: Pick<RunReport, "steps" | "goalCause" | "reached">): number | undefined {
  const part = steps.findIndex((s, i) => s.fired === undefined || s.cause !== (i === 0 ? "start" : i - 1));
  if (part !== -1) return part;
  return reached && goalCause === steps.length - 1 ? undefined : steps.length;
}

/** True when every part was set off by the one before it, and the goal was reached because of the last. */
export const firedInOrder = (report: Pick<RunReport, "steps" | "goalCause" | "reached">): boolean => brokenAt(report) === undefined;

/** How a machine got on. Once somebody has moved its parts, it may do its job with a part left out, or in the wrong order. */
export const resultOf = (report: Pick<RunReport, "steps" | "goalCause" | "reached">): "as drawn" | "some other way" | "not at all" =>
  !report.reached ? "not at all" : firedInOrder(report) ? "as drawn" : "some other way";
