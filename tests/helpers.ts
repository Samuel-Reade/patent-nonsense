import { completeSettings, PARTS, type PartType } from "../src/sim/parts/index.ts";
import type { Settings } from "../src/sim/parts/types.ts";
import { GOALS, type GoalType } from "../src/sim/goals/index.ts";
import type { Machine } from "../src/sim/machine.ts";
import { Simulation, type SimulationOptions, type Throw } from "../src/sim/simulation.ts";
import { Witness } from "../src/sim/run.ts";
import { ticks } from "../src/sim/constants.ts";
import type { Shape } from "../src/sim/builder.ts";
import { length, rotate, type Vec } from "../src/sim/math.ts";

/** One part by itself, with the goal far out of reach. */
export function alone(type: PartType, settings?: Settings, flip = false): Machine {
  return { parts: [{ type, x: 0, y: 0, flip, ...(settings && { settings }) }], goal: { type: "bell", x: 60, y: 0 } };
}

/** A goal by itself, with no machine to reach it. */
export function goalAlone(type: GoalType, flip = false): Machine {
  return { parts: [], goal: { type, x: 0, y: 0, flip } };
}

/** The same machine without the things that go without saying, as links have it. */
export function plain({ goal, parts }: Machine): Machine {
  const bare = <T extends { flip?: boolean }>({ flip, ...rest }: T) => ({ ...rest, ...(flip && { flip }) });
  return { goal: bare(goal), parts: parts.map(bare) } as Machine;
}

/** Every combination of lowest, initial and highest value of a part's settings. */
export function settingsCorners(type: PartType): Settings[] {
  let corners: Record<string, number>[] = [{}];
  for (const [key, s] of Object.entries(PARTS[type].settings)) {
    corners = corners.flatMap((c) => [s.min, s.initial, s.max].map((value) => ({ ...c, [key]: value })));
  }
  return corners;
}

/**
 * A ball just clear of a lone part or goal, about to strike the middle of its trigger with
 * the given energy. Backwards, it comes from beyond whatever it would strike.
 */
export function blow(machine: Machine, energy: number, ball: { mass: number; radius: number }, backwards = false): Throw {
  const [part] = machine.parts, { flip = false } = part ?? machine.goal;
  const { zone: { min, max }, direction } = part
    ? PARTS[part.type].trigger(completeSettings(part.type, part.settings)) : GOALS[machine.goal.type].trigger;
  const speed = Math.sqrt((2 * energy) / ball.mass) * (backwards ? -1 : 1);
  const gap = ball.radius + 0.02;
  // Sideways blows aim for the zone's inner edge, falling ones for its floor.
  const aim = {
    x: direction.x !== 0 ? max.x - gap : (min.x + max.x) / 2,
    y: direction.y !== 0 ? min.y + gap : (min.y + max.y) / 2,
  };
  const orient = (v: Vec) => ({ x: flip ? -v.x : v.x, y: v.y });
  const sim = Simulation.build(machine, { start: "none" });
  const outlines = sim.bodies.flatMap((body) => body.shapes.map((shape) => ({ shape, pose: body.rest })));
  sim.free();
  const spot = (i: number) => orient({ x: aim.x + direction.x * i * 0.01, y: aim.y + direction.y * i * 0.01 });
  const touches = (i: number) => {
    const p = spot(i);
    return outlines.some(({ shape, pose }) =>
      distance(shape, rotate({ x: p.x - pose.x, y: p.y - pose.y }, -pose.angle)) < ball.radius);
  };
  let i = 0;
  if (backwards) while (!touches(i)) i++;
  while (touches(i)) i += backwards ? 1 : -1;
  const way = orient(direction);
  return { from: spot(i), velocity: { x: way.x * speed, y: way.y * speed }, ...ball };
}

/** From a point to a shape. Zero inside it. */
function distance(shape: Shape, p: Vec): number {
  if (shape.kind === "ball") return Math.max(0, length({ x: p.x - shape.x, y: p.y - shape.y }) - shape.r);
  let within = true, nearest = Infinity;
  const { points } = shape;
  const turn = Math.sign(points.reduce((sum, a, i) => { const b = points[(i + 1) % points.length]!; return sum + a.x * b.y - b.x * a.y; }, 0));
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!, edge = { x: b.x - a.x, y: b.y - a.y }, to = { x: p.x - a.x, y: p.y - a.y };
    if ((edge.x * to.y - edge.y * to.x) * turn < 0) within = false;
    const t = Math.min(1, Math.max(0, (to.x * edge.x + to.y * edge.y) / (edge.x ** 2 + edge.y ** 2)));
    nearest = Math.min(nearest, length({ x: to.x - t * edge.x, y: to.y - t * edge.y }));
  });
  return within ? 0 : nearest;
}

export function watch(machine: Machine, options: SimulationOptions, secs: number, each?: (sim: Simulation, witness: Witness) => void) {
  const sim = Simulation.build(machine, options);
  const witness = new Witness(sim);
  for (let i = 0; i < ticks(secs); i++) {
    sim.step();
    witness.observe();
    each?.(sim, witness);
  }
  sim.free();
  return witness;
}

export const defaults = (type: PartType) => completeSettings(type);
