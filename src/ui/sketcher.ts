import { frameOf, type Area } from "../render/camera.ts";
import type { Scene } from "../render/painter.ts";
import type { Tried } from "../inventor/invent.ts";
import { GOAL } from "../sim/builder.ts";
import { Simulation } from "../sim/simulation.ts";
import type { Act } from "./stage.ts";

/** Seconds each idea stays up. Ideas can come faster than this, so some are never shown. */
const LINGER = 0.17;

/** Draws the search's ideas as they come in: real attempts, pencilled in, and crossed out when they fail. */
export class Sketcher implements Act {
  whole: Area;
  readonly jumpy = true;
  private begun = false;
  private latest: Tried | undefined;
  private shown = LINGER;

  constructor(private picture: Scene, whole: Area, private readonly onShow: (tried: Tried) => void) {
    this.whole = whole;
  }

  add(tried: Tried): void { this.latest = tried; }

  advance(elapsed: number): boolean {
    this.shown += elapsed;
    if (this.latest && this.shown >= LINGER) {
      const { parts, goal, outcome, step = goal ? parts.length : parts.length - 1 } = this.latest;
      const machine = { parts, ...(goal && { goal }) }, sim = Simulation.build(machine, { start: "none" });
      const fine = outcome === "kept" || outcome === "accepted";
      this.picture = {
        machine, bodies: sim.bodies, poses: sim.bodies.map((_, id) => sim.pose(id)), time: 0,
        ...(outcome !== "accepted" && { pencilled: step === parts.length ? GOAL : step }), crossedOut: !fine,
      };
      sim.free();
      const now = frameOf(this.picture.bodies, 0.7);
      this.whole = this.begun ? towards(this.whole, now) : now;
      this.begun = true;
      this.onShow(this.latest);
      this.latest = undefined;
      this.shown = 0;
    }
    return true;
  }

  scene(): Scene { return this.picture; }
  focus(): undefined { return undefined; }
}

/** Grows at once to fit everything in, but shrinks gently, so the view does not lurch between ideas. */
function towards(from: Area, to: Area): Area {
  const ease = (a: number, b: number) => a + (b - a) * 0.25;
  const x = Math.min(to.x, ease(from.x, to.x)), y = Math.min(to.y, ease(from.y, to.y));
  const right = Math.max(to.x + to.width, ease(from.x + from.width, to.x + to.width));
  const top = Math.max(to.y + to.height, ease(from.y + from.height, to.y + to.height));
  return { x, y, width: right - x, height: top - y };
}
