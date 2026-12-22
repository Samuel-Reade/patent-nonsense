import { beforeAll, describe, expect, test } from "vitest";
import { BUNDLED } from "../src/machines/bundled.ts";
import { firstBell } from "../src/machines/first-bell.ts";
import { GOAL_ART, PART_ART } from "../src/render/art/index.ts";
import type { Art, Live } from "../src/render/art/types.ts";
import { Ink, type Mark } from "../src/render/ink.ts";
import { placeLabels } from "../src/render/labels.ts";
import { GOAL_TYPES } from "../src/sim/goals/index.ts";
import { outlinesTouch, restingOutlines } from "../src/sim/geometry.ts";
import type { Machine } from "../src/sim/machine.ts";
import { completeSettings, PART_TYPES } from "../src/sim/parts/index.ts";
import type { Settings } from "../src/sim/parts/types.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { Simulation } from "../src/sim/simulation.ts";
import { alone, goalAlone, settingsCorners } from "./helpers.ts";

beforeAll(loadPhysics);

/** Left out on purpose: the works of the toaster are inside its case. */
const HIDDEN = new Set(["toaster shelf", "toaster latch"]);
/** Metres by which a drawing may fall short of the solid thing it stands for. */
const SHY = 0.07;

/** Every point a path passes through or bends towards, and the reach of its arcs. */
function pointsOf({ path }: Mark): { x: number; y: number }[] {
  return [...path.matchAll(/([MLQCAZ])([^MLQCAZ]*)/g)].flatMap(([, command, rest]) => {
    const n = (rest!.match(/-?[\d.]+/g) ?? []).map(Number);
    expect(n.every(Number.isFinite), path).toBe(true);
    if (command === "A") return [{ x: n[5]!, y: n[6]! + n[1]! }, { x: n[5]!, y: n[6]! - n[1]! }];
    return Array.from({ length: n.length / 2 }, (_, i) => ({ x: n[2 * i]!, y: n[2 * i + 1]! }));
  });
}

function check(name: string, machine: Machine, art: Art, settings: Settings): void {
  const sim = Simulation.build(machine, { start: "none" });
  const own = sim.bodies.filter((b) => b.part === (machine.parts.length > 0 ? 0 : -2));
  // Springs, sails and the like, drawn from how things stand.
  const live: Live = {
    settings, on: true, done: false, time: 1, popped: () => false,
    pose: (role) => own.find((b) => b.role === role)!.rest,
  };
  const ink = new Ink(1);
  art.behind?.(ink, live);
  art.front?.(ink, live);
  const loose = ink.marks.flatMap(pointsOf);
  for (const { role, shapes, rest } of own) {
    if (HIDDEN.has(`${name} ${role}`)) continue;
    const pen = new Ink(1), draw = art.bodies?.[role.replace(/ \d+$/, "")];
    draw?.(pen, { shapes, number: Number(/\d+$/.exec(role)?.[0] ?? 0) }, settings);
    // Without a drawing of its own a body is drawn from its outlines, which cannot be wrong.
    if (!draw) continue;
    const drawn = [...pen.marks.flatMap(pointsOf), ...loose.map((p) => ({ x: p.x - rest.x, y: p.y - rest.y }))];
    for (const shape of shapes) {
      for (const p of shape.kind === "ball" ? [shape] : shape.points) {
        const r = shape.kind === "ball" ? shape.r : 0;
        for (const [axis, way] of [["x", 1], ["x", -1], ["y", 1], ["y", -1]] as const) {
          const reach = Math.max(...drawn.map((q) => q[axis] * way));
          expect(reach, `${name} ${role} ${axis}${way} ${JSON.stringify(settings)}`).toBeGreaterThan(p[axis] * way + r - SHY);
        }
      }
    }
  }
  sim.free();
}

describe("every solid piece is drawn, at every extreme of its settings", () => {
  test.each(PART_TYPES)("%s", (type) => {
    for (const settings of settingsCorners(type)) check(type, alone(type, settings), PART_ART[type], completeSettings(type, settings));
  });
  test.each(GOAL_TYPES)("goal %s", (type) => check(`goal ${type}`, goalAlone(type), GOAL_ART[type], {}));
});

describe("letters", () => {
  const machines: [string, Machine][] = [["the opening machine", firstBell], ...GOAL_TYPES.flatMap((goal) =>
    Object.entries(BUNDLED[goal]).map(([level, machine]): [string, Machine] => [`${goal} ${level}`, machine]))];
  test.each(machines)("can all be read in %s", (_, machine) => {
    const sim = Simulation.build(machine, { start: "none" });
    const labels = placeLabels(machine, sim.bodies), solid = sim.bodies.flatMap(restingOutlines);
    expect(labels.map((l) => l.letter).join("")).toBe("ABCDEFGHIJKLMNO".slice(0, machine.parts.length));
    for (const { at, letter } of labels) {
      for (const other of labels) if (other.letter !== letter) expect(Math.hypot(other.at.x - at.x, other.at.y - at.y), `${letter} and ${other.letter}`).toBeGreaterThan(0.5);
      expect(solid.some((outline) => outlinesTouch({ points: [at], radius: 0.18 }, outline, 0)), `${letter} is on something`).toBe(false);
    }
    sim.free();
  });
});

test("the same drawing always comes out the same", () => {
  const draw = () => {
    const ink = new Ink(42);
    PART_ART.boot.bodies!["boot"]!(ink, { shapes: [], number: 0 }, { leg: 1.1 });
    return ink.marks;
  };
  expect(draw()).toEqual(draw());
});
