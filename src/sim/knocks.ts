import type { BodyId, Shape } from "./builder.ts";
import { TICKS_PER_SECOND } from "./constants.ts";
import { length, scale, type Pose, type Vec } from "./math.ts";
import type { Simulation } from "./simulation.ts";

/** One body hitting another. */
export interface Knock {
  readonly tick: number;
  /** The one that was thrown off course the most. */
  readonly body: BodyId;
  readonly against: BodyId;
  /** Metres per second by which its velocity changed. */
  readonly jolt: number;
  /** Unit direction it was pushed in, and roughly where. */
  readonly way: Vec;
  readonly at: Vec;
}

/** Steps to wait before judging a knock. The engine may take one or two to settle it. */
const VERDICT = 2;
/** Gentler than this, in metres per second, is not a knock. */
const FAINTEST = 0.15;

interface Touch { readonly tick: number; readonly bodies: readonly [BodyId, BodyId]; readonly before: readonly [Vec, Vec] }

/**
 * Works out how hard things hit each other, from how their movement changed.
 * For dust and noise only: it listens to a simulation and never touches it.
 */
export class Knocks {
  private touches: Touch[] = [];
  private older: readonly Pose[] = [];
  private newer: readonly Pose[] = [];

  constructor(private readonly sim: Simulation, poses: readonly Pose[]) {
    this.older = this.newer = poses;
    sim.onTouch = (a, b) => {
      this.touches.push({ tick: sim.tick, bodies: [a, b], before: [this.velocity(a), this.velocity(b)] });
    };
  }

  /** Call after every step, with where everything is now. Returns the knocks that have become clear. */
  observe(poses: readonly Pose[]): Knock[] {
    [this.older, this.newer] = [this.newer, poses];
    const due = this.touches.filter((t) => this.sim.tick - t.tick >= VERDICT);
    if (due.length === 0) return [];
    this.touches = this.touches.filter((t) => !due.includes(t));
    return due.flatMap(({ tick, bodies, before }) => {
      const jolts = bodies.map((id, i) => {
        const now = this.velocity(id), was = before[i]!;
        return { id, by: { x: now.x - was.x, y: now.y - was.y } };
      }).sort((a, b) => length(b.by) - length(a.by));
      const [most, least] = jolts as [typeof jolts[0], typeof jolts[0]], jolt = length(most.by);
      if (jolt < FAINTEST) return [];
      const way = scale(most.by, 1 / jolt), p = poses[most.id]!;
      const size = Math.min(...this.sim.bodies[most.id]!.shapes.map(halfWidth));
      return [{ tick, body: most.id, against: least.id, jolt, way, at: { x: p.x - way.x * size, y: p.y - way.y * size } }];
    });
  }

  private velocity(id: BodyId): Vec {
    const a = this.older[id]!, b = this.newer[id]!;
    return { x: (b.x - a.x) * TICKS_PER_SECOND, y: (b.y - a.y) * TICKS_PER_SECOND };
  }
}

const halfWidth = (shape: Shape): number => {
  if (shape.kind === "ball") return shape.r;
  const xs = shape.points.map((p) => p.x), ys = shape.points.map((p) => p.y);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
};
