/**
 * A contact sheet of every drawing with the physics outlines over it in red, to
 * see that nothing solid is left out and nothing drawn solid is not there.
 * With the dev server running, open /experiments/drawings/. Add ?seconds=2 to
 * see them that long after a finger has set them off, ?bare for no outlines,
 * and ?settings=max or min for the extremes.
 */
import "@fontsource/old-standard-tt/latin-400-italic.css";
import { frameOf } from "../../src/render/camera.ts";
import { placeLabels } from "../../src/render/labels.ts";
import { Painter, type Scene } from "../../src/render/painter.ts";
import { DT, ticks } from "../../src/sim/constants.ts";
import { GOAL_TYPES, GOALS } from "../../src/sim/goals/index.ts";
import type { Machine } from "../../src/sim/machine.ts";
import { PART_TYPES, PARTS } from "../../src/sim/parts/index.ts";
import type { PartDef, Trigger } from "../../src/sim/parts/types.ts";
import { loadPhysics } from "../../src/sim/physics.ts";
import { Simulation, type Throw } from "../../src/sim/simulation.ts";

const query = new URLSearchParams(location.search);
const only = query.get("only"), extreme = query.get("settings") as "min" | "max" | null;
await Promise.all([loadPhysics(), document.fonts.load("italic 20px 'Old Standard TT'")]);

const strike = ({ zone: { min, max }, direction, minEnergy, minMass = 0.5 }: Trigger): Throw => {
  const speed = Math.sqrt((2 * minEnergy * 1.3) / minMass);
  return {
    from: { x: (min.x + max.x) / 2 - direction.x * 0.5, y: (min.y + max.y) / 2 - direction.y * 0.5 },
    velocity: { x: direction.x * speed, y: direction.y * speed }, radius: 0.12, mass: minMass,
  };
};
const subjects = [
  ...PART_TYPES.map((type): [string, Pick<Machine, "parts"> & Partial<Machine>, "finger" | Throw] => {
    const def: PartDef = PARTS[type];
    const settings = Object.fromEntries(Object.entries(def.settings).map(([k, s]) => [k, extreme ? s[extreme] : s.initial]));
    return [type, { parts: [{ type, x: 0, y: 0, settings, flip: query.has("flip") }] }, "finger"];
  }),
  ...GOAL_TYPES.map((type): [string, Pick<Machine, "parts"> & Partial<Machine>, "finger" | Throw] => [`goal ${type}`, { parts: [], goal: { type, x: 0, y: 0 } }, strike(GOALS[type].trigger)]),
];
for (const [name, machine, start] of subjects) {
  if (only && !name.includes(only)) continue;
  const figure = document.createElement("figure"), canvas = document.createElement("canvas");
  figure.append(canvas);
  document.querySelector("main")!.append(figure);
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = width * devicePixelRatio;
  canvas.height = height * devicePixelRatio;
  const sim = Simulation.build(machine, { start }), frame = frameOf(sim.bodies, 0.35);
  const secs = Number(query.get("seconds") ?? 0);
  const done = new Set<number>();
  while (sim.tick < ticks(secs)) {
    sim.step();
    machine.parts.forEach((_, i) => sim.hasFired(i) && done.add(i));
    if (sim.goalReached) done.add(-2);
  }
  const scene: Scene = {
    machine, bodies: sim.bodies, poses: sim.bodies.map((_, id) => sim.pose(id)), time: sim.tick * DT,
    running: new Set(machine.parts.flatMap((_, i) => (sim.isRunning(i) ? [i] : []))), done,
    popped: new Set(sim.bodies.flatMap((_, id) => (sim.popped(id) ? [id] : []))), labels: placeLabels(machine, sim.bodies),
  };
  const zoom = Math.min(width / frame.width, height / frame.height, 260);
  const g = canvas.getContext("2d")!;
  const view = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2, zoom };
  new Painter(g, devicePixelRatio).draw(scene, view);
  if (!query.has("bare")) {
    const scale = zoom * devicePixelRatio;
    sim.bodies.forEach(({ shapes }, id) => {
      const pose = scene.poses[id]!;
      g.setTransform(scale, 0, 0, -scale, canvas.width / 2 - view.x * scale, canvas.height / 2 + view.y * scale);
      g.translate(pose.x, pose.y);
      g.rotate(pose.angle);
      g.strokeStyle = "rgb(220 0 40 / 0.8)";
      g.lineWidth = 1 / zoom;
      for (const s of shapes) {
        g.beginPath();
        if (s.kind === "ball") g.arc(s.x, s.y, s.r, 0, 7);
        else { s.points.forEach((p) => g.lineTo(p.x, p.y)); g.closePath(); }
        g.stroke();
      }
    });
  }
  sim.free();
}
document.title = "ready";
