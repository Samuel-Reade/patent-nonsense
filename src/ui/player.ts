import { frameOf, type Frame } from "../render/plain.ts";
import { DT, ticks } from "../sim/constants.ts";
import type { Machine } from "../sim/machine.ts";
import type { Pose } from "../sim/math.ts";
import { Run, type Witness } from "../sim/run.ts";
import { Simulation } from "../sim/simulation.ts";
import type { Stage } from "./stage.ts";

/** Longest slice of real time caught up in one frame, so a slow device slows down instead of freezing. */
const MAX_FRAME = 0.1;
/** Keep the picture moving briefly after the end, to let things settle. */
const AFTERMATH = ticks(2.5);
const TIME_LIMIT = ticks(45);

export type Phase = "ready" | "running" | "finished";

/** Runs one machine on the stage at a fixed physics rate, drawing between steps. */
export class Player {
  speed = 1;
  phase: Phase = "ready";
  private run: Run;
  private frame: Frame;
  private before: Pose[] = [];
  private after: Pose[] = [];
  private owed = 0;
  private last = 0;
  private request = 0;

  constructor(private readonly stage: Stage, private machine: Machine, private readonly onChange: (player: Player) => void) {
    this.run = new Run(Simulation.build(machine));
    this.frame = frameOf(this.run.sim.bodies);
    document.addEventListener("visibilitychange", () => (this.last = performance.now()));
  }

  get report(): Witness { return this.run.witness; }
  get tick(): number { return this.run.sim.tick; }

  /** Puts a machine on the stage, ready to start. */
  load(machine: Machine): void {
    cancelAnimationFrame(this.request);
    this.run.sim.free();
    this.machine = machine;
    this.run = new Run(Simulation.build(machine));
    this.frame = frameOf(this.run.sim.bodies);
    this.before = this.after = this.poses();
    this.phase = "ready";
    this.draw(1);
    this.onChange(this);
  }

  reset(): void { this.load(this.machine); }

  start(): void {
    if (this.phase !== "ready") this.reset();
    this.phase = "running";
    this.last = performance.now();
    this.owed = 0;
    this.onChange(this);
    this.request = requestAnimationFrame(this.animate);
  }

  private readonly animate = (now: number): void => {
    this.owed += Math.min(MAX_FRAME, Math.max(0, now - this.last) / 1000) * this.speed;
    this.last = now;
    while (this.owed >= DT) {
      this.owed -= DT;
      this.before = this.after;
      this.run.step();
      this.after = this.poses();
    }
    this.draw(this.owed / DT);
    const end = this.report.goalTick ?? TIME_LIMIT;
    if (this.phase === "running" && this.tick >= end) this.phase = "finished";
    this.onChange(this);
    if (this.tick < end + AFTERMATH) this.request = requestAnimationFrame(this.animate);
  };

  private poses(): Pose[] {
    return this.run.sim.bodies.map((_, id) => this.run.sim.pose(id));
  }

  private draw(blend: number): void {
    const poses = this.after.map((b, i) => {
      const a = this.before[i]!;
      // Turn the short way when an angle wraps past half a turn.
      const turn = b.angle - a.angle - Math.round((b.angle - a.angle) / (2 * Math.PI)) * 2 * Math.PI;
      return { x: a.x + (b.x - a.x) * blend, y: a.y + (b.y - a.y) * blend, angle: a.angle + turn * blend };
    });
    const lit = new Set(this.report.steps.flatMap((s, i) => (s.stirred !== undefined && s.fired === undefined ? [i] : [])));
    const { bodies, strings } = this.run.sim;
    const popped = new Set(bodies.flatMap((_, id) => (this.run.sim.popped(id) ? [id] : [])));
    this.stage.draw({ frame: this.frame, bodies, strings, popped, poses, lit });
  }
}
