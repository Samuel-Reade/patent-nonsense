import { frameOf, type Frame } from "../render/plain.ts";
import type { Tried } from "../inventor/invent.ts";
import { GOAL } from "../sim/builder.ts";
import { Simulation } from "../sim/simulation.ts";
import type { Stage } from "./stage.ts";

/** Milliseconds each idea stays up. Ideas can come faster than this, so some are never shown. */
const LINGER = 160;

/** Draws the search's ideas as they come in: real attempts, crossed out when they failed. */
export class Sketcher {
  private latest: Tried | undefined;
  private frame: Frame | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly stage: Stage, private readonly onShow: (tried: Tried) => void) {}

  add(tried: Tried): void {
    this.latest = tried;
    this.timer ??= setTimeout(this.show, 0);
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = this.latest = this.frame = undefined;
  }

  private readonly show = (): void => {
    const tried = this.latest;
    this.latest = undefined;
    this.timer = tried && setTimeout(this.show, LINGER);
    if (!tried) return;
    const { parts, goal, outcome } = tried;
    const sim = Simulation.build({ parts, ...(goal && { goal }) }, { start: "none" });
    const { bodies, strings } = sim;
    const poses = bodies.map((_, id) => sim.pose(id));
    sim.free();
    this.frame = towards(this.frame, frameOf(bodies));
    const fine = outcome === "kept" || outcome === "accepted";
    this.stage.draw({ frame: this.frame, bodies, strings, poses, ...(!fine && { crossedOut: goal ? GOAL : parts.length - 1 }) });
    this.onShow(tried);
  };
}

/** Grows at once to fit everything in, but shrinks gently, so the view does not lurch between ideas. */
function towards(from: Frame | undefined, to: Frame): Frame {
  if (!from) return to;
  const ease = (a: number, b: number) => a + (b - a) * 0.25;
  const x = Math.min(to.x, ease(from.x, to.x)), y = Math.min(to.y, ease(from.y, to.y));
  const right = Math.max(to.x + to.width, ease(from.x + from.width, to.x + to.width));
  const top = Math.max(to.y + to.height, ease(from.y + from.height, to.y + to.height));
  return { x, y, width: right - x, height: top - y };
}
