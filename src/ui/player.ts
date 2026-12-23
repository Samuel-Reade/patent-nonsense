import { around, frameOf, type Area } from "../render/camera.ts";
import { Effects } from "../render/effects.ts";
import { placeLabels, type Label } from "../render/labels.ts";
import type { Scene } from "../render/painter.ts";
import { GOAL, STARTER, type BodyId } from "../sim/builder.ts";
import { DT, seconds, ticks } from "../sim/constants.ts";
import { GOALS } from "../sim/goals/index.ts";
import { placeBox } from "../sim/geometry.ts";
import { Knocks, type Knock } from "../sim/knocks.ts";
import type { Machine } from "../sim/machine.ts";
import type { Pose, Vec } from "../sim/math.ts";
import { completeSettings, PARTS } from "../sim/parts/index.ts";
import type { Box, PartDef } from "../sim/parts/types.ts";
import { Run, Stillness } from "../sim/run.ts";
import { Simulation } from "../sim/simulation.ts";
import type { Event } from "./captions.ts";
import { calm, type Act, type Focus } from "./stage.ts";

/** Keep the picture moving briefly after the end, to let things settle. */
const AFTERMATH = ticks(3);
const TIME_LIMIT = ticks(45);
/** Seconds a label takes to light up, and to go out again. */
const LIGHT_UP = 0.09, GO_OUT = 0.35;
/** Metres of drawing to show round whatever is happening. */
const ELBOW_ROOM = 0.75;
/** Metres moved in one step by something worth watching. */
const MOVING = 0.15 * DT;

/** Metres the view may grow on each side to take in what flies about. */
const STRETCH = 4;
/** Clear space round something that flies, in metres. */
const CLEARANCE = 0.45;

export type Phase = "ready" | "running" | "waiting" | "finished";

export interface Audience {
  /** The run has started, stopped or been put back. */
  changed(): void;
  /** Something the captions should mention. */
  told(event: Event): void;
  heard(knocks: readonly Knock[], player: Player): void;
  popped(at: Vec): void;
}

/** Runs one machine at a fixed physics rate, and says what is there to be seen between one step and the next. */
export class Player implements Act {
  phase: Phase = "ready";
  /** Share of full speed. */
  speed = 1;
  /** Stop each time something new is set off, until told to go on. */
  stepwise = false;
  /** Show the shapes that the physics works with. */
  outlined = false;
  whole!: Area;
  private run!: Run;
  private stillness!: Stillness;
  /** When the run was over, one way or the other. */
  private end = Infinity;
  private knocks!: Knocks;
  private effects!: Effects;
  private labels: readonly Label[] = [];
  private areas!: readonly Box[];
  private before: readonly Pose[] = [];
  private after: readonly Pose[] = [];
  private owed = 0;
  private told = { stirred: new Set<number>(), on: new Set<number>(), popped: new Set<BodyId>(), over: false };
  /** The part whose label is lit, and how brightly each one is burning. */
  private current: number | undefined;
  private readonly glow = new Map<number, number>();

  constructor(private machine: Machine, private readonly audience: Audience) {
    this.set(machine);
  }

  /** Stands a machine up, ready to start. */
  load(machine: Machine): void {
    this.run.sim.free();
    this.set(machine);
    this.audience.changed();
  }

  private set(machine: Machine): void {
    this.machine = machine;
    const sim = Simulation.build(machine);
    this.run = new Run(sim);
    this.stillness = new Stillness(sim);
    this.end = Infinity;
    this.before = this.after = this.poses();
    this.knocks = new Knocks(sim, this.after);
    this.effects = new Effects();
    this.labels = placeLabels(machine, sim.bodies);
    this.whole = roomFor(machine, frameOf(sim.bodies, 0.7));
    this.areas = [...machine.parts.map((placed) => {
      const def: PartDef = PARTS[placed.type];
      return placeBox(def.trigger(completeSettings(placed.type, placed.settings)).zone, placed);
    }), placeBox(GOALS[machine.goal.type].trigger.zone, machine.goal)];
    this.owed = 0;
    this.told = { stirred: new Set(), on: new Set(), popped: new Set(), over: false };
    this.current = undefined;
    this.glow.clear();
    this.phase = "ready";
  }

  get waiting(): boolean { return this.phase === "ready"; }
  get simulation(): Simulation { return this.run.sim; }
  get report() { return this.run.report(); }
  /** Seconds since the start, by the machine's own clock. */
  get clock(): number { return seconds(this.run.sim.tick); }

  reset(): void { this.load(this.machine); }

  start(): void {
    if (this.phase === "finished") this.reset();
    this.phase = "running";
    this.audience.changed();
  }

  advance(elapsed: number): boolean {
    if (this.phase === "running" || (this.phase === "finished" && this.clock < this.end + seconds(AFTERMATH))) {
      this.owed += elapsed * this.speed;
      while (this.owed >= DT && (this.phase === "running" || this.phase === "finished")) {
        this.owed -= DT;
        this.step();
      }
    }
    return this.fade(elapsed) || this.phase === "running" || (this.phase === "finished" && this.clock < this.end + seconds(AFTERMATH));
  }

  private step(): void {
    const { run, told, audience } = this, { sim, witness } = run;
    this.before = this.after;
    run.step();
    this.after = this.poses();
    const knocks = this.knocks.observe(this.after);
    if (knocks.length > 0) {
      if (!calm.matches) for (const knock of knocks) this.effects.knock(knock, sim.bodies);
      audience.heard(knocks, this);
    }
    sim.bodies.forEach(({ shapes }, id) => {
      if (told.popped.has(id) || !sim.popped(id)) return;
      told.popped.add(id);
      const [skin] = shapes;
      if (!calm.matches) this.effects.burst(sim.tick, this.after[id]!, skin?.kind === "ball" ? skin.r : 0.3);
      audience.popped(this.after[id]!);
    });
    [...witness.steps, witness.goal].forEach(({ stirred, cause }, i) => {
      const part = i === witness.steps.length ? GOAL : i;
      if (stirred === undefined || told.stirred.has(part)) return;
      told.stirred.add(part);
      this.current = part;
      audience.told({ kind: "stirred", part, cause: cause ?? "nothing" });
      if (this.stepwise && this.phase === "running") {
        this.phase = "waiting";
        this.owed = 0;
        audience.changed();
      }
    });
    this.machine.parts.forEach((_, part) => {
      if (told.on.has(part) || !sim.isRunning(part)) return;
      told.on.add(part);
      audience.told({ kind: "switched on", part });
    });
    if (told.over || (witness.goalTick === undefined && sim.tick < TIME_LIMIT && !this.stillness.observe())) return;
    told.over = true;
    this.end = this.clock;
    this.phase = "finished";
    if (sim.goalReached && this.machine.goal.type === "bell" && !calm.matches) this.effects.ring(sim.tick, { x: this.machine.goal.x, y: this.machine.goal.y - 0.55 });
    audience.told({ kind: sim.goalReached ? "reached" : "failed", report: run.report() });
    audience.changed();
  }

  /** Lights the label of whatever was set off last, and lets the others go out. */
  private fade(elapsed: number): boolean {
    let changing = false;
    for (const { part } of this.labels) {
      const was = this.glow.get(part) ?? 0, aim = part === this.current ? 1 : 0;
      if (was === aim) continue;
      const now = aim > was ? Math.min(1, was + elapsed / LIGHT_UP) : Math.max(0, was - elapsed / GO_OUT);
      this.glow.set(part, now);
      changing = true;
    }
    return changing;
  }

  scene(): Scene {
    const { sim, witness } = this.run, blend = Math.min(1, this.owed / DT);
    const poses = this.after.map((b, i) => {
      const a = this.before[i]!;
      // Turn the short way when an angle wraps past half a turn.
      const turn = b.angle - a.angle - Math.round((b.angle - a.angle) / (2 * Math.PI)) * 2 * Math.PI;
      return { x: a.x + (b.x - a.x) * blend, y: a.y + (b.y - a.y) * blend, angle: a.angle + turn * blend };
    });
    const done = new Set(witness.steps.flatMap(({ fired }, part) => (fired === undefined ? [] : [part])));
    if (sim.goalReached) done.add(GOAL);
    return {
      machine: this.machine, bodies: sim.bodies, poses, time: (sim.tick + blend) * DT, popped: this.told.popped, done,
      running: new Set(this.machine.parts.flatMap((_, part) => (sim.isRunning(part) ? [part] : []))),
      squash: this.effects.squash(sim.tick), effects: this.effects.marks(sim.tick), labels: this.labels, lit: this.glow,
      ...(this.outlined && { outlined: "everything" as const }),
    };
  }

  /** Whatever is moving because of the part set off last, together with what it is about to reach. */
  focus(): Focus {
    const { sim } = this.run, last = this.machine.parts.length;
    const part = this.current ?? STARTER, next = part === STARTER ? 0 : part === GOAL ? last : part + 1;
    const own = sim.bodies.flatMap((body, id) => (body.part === part && body.moves && !sim.popped(id) ? [id] : []));
    const floor = this.whole.y;
    const moving = own.filter((id) => {
      const a = this.before[id]!, b = this.after[id]!;
      return Math.abs(b.x - a.x) + Math.abs(b.y - a.y) > MOVING && b.y > floor;
    });
    const watched = (moving.length > 0 ? moving : own).map((id) => this.after[id]!).filter((p) => p.y > floor);
    const goal = this.machine.goal;
    const { min, max } = part === GOAL || next === last
      ? GOALS[goal.type].footprint.map((box) => placeBox(box, goal)).reduce((a, b) => ({
        min: { x: Math.min(a.min.x, b.min.x), y: Math.min(a.min.y, b.min.y) }, max: { x: Math.max(a.max.x, b.max.x), y: Math.max(a.max.y, b.max.y) },
      }))
      : this.areas[next]!;
    const [first = min] = watched, middle = around(watched.length > 0 ? watched : [min, max], 0);
    return {
      area: around([...watched, min, max], ELBOW_ROOM),
      near: { x: middle.x + middle.width / 2, y: middle.y + middle.height / 2 },
      ...(watched.length === 1 && { keep: first }),
    };
  }

  private poses(): Pose[] {
    const { sim } = this.run;
    return sim.bodies.map((_, id) => sim.pose(id));
  }
}

const rooms = new WeakMap<Machine, Area>();

/**
 * The drawing at rest, and whatever each part throws beyond it while the chain
 * depends on it. Found by running the machine once, out of sight, so that the
 * view can take it all in from the start and never needs to move.
 */
function roomFor(machine: Machine, rest: Area): Area {
  const known = rooms.get(machine);
  if (known) return known;
  const sim = Simulation.build(machine), run = new Run(sim), stillness = new Stillness(sim), { witness } = run;
  let left = rest.x, right = rest.x + rest.width, top = rest.y + rest.height;
  while (witness.goalTick === undefined && sim.tick < TIME_LIMIT && !stillness.observe()) {
    run.step();
    const latest = witness.goal.stirred === undefined ? witness.steps.findLastIndex(({ stirred }) => stirred !== undefined) : GOAL;
    sim.bodies.forEach(({ part, moves }, id) => {
      if (part !== latest || !moves || sim.popped(id)) return;
      const { x, y } = sim.pose(id);
      if (y < rest.y) return;
      left = Math.min(left, x - CLEARANCE);
      right = Math.max(right, x + CLEARANCE);
      top = Math.max(top, y + CLEARANCE);
    });
  }
  sim.free();
  left = Math.max(left, rest.x - STRETCH);
  const room = {
    x: left, y: rest.y, width: Math.min(right, rest.x + rest.width + STRETCH) - left, height: Math.min(top - rest.y, rest.height + STRETCH),
  };
  rooms.set(machine, room);
  return room;
}
