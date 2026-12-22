import type { GoalType } from "../../sim/goals/index.ts";
import { RADIUS as BIG_BALLOON } from "../../sim/goals/balloon.ts";
import { BOWL } from "../../sim/goals/cat.ts";
import { along, CLIMB, PLANE, RAIL, SLED } from "../../sim/goals/plane.ts";
import { CUP, DROP, HANDLE } from "../../sim/goals/tea.ts";
import { rotate, type Vec } from "../../sim/math.ts";
import { arc, BOLD, circle, corners, curve, FINE, LINE, points, polygon, polyline, type Ink } from "../ink.ts";
import { balloonBodies, pinSpring } from "./balloon.ts";
import { board, coil, latch, metal, pivot, plainly, screw, section } from "./kit.ts";
import { art, type Art } from "./types.ts";

const bell = art({
  bodies: {
    frame(ink) {
      metal(ink, corners(-0.3, 0.06, 0.3, 0.12), "slate");
      ink.shape(polygon(points(-0.05, 0.06, 0.05, 0.06, 0.035, -0.02, -0.035, -0.02)), "slate");
      for (const x of [-0.24, 0.24]) screw(ink, { x, y: 0.09 }, 0.018);
    },
    bell(ink) {
      const side = points(0.07, -0.07, 0.2, -0.12, 0.26, -0.3, 0.3, -0.52, 0.36, -0.7, 0.47, -0.84);
      const mouth = points(0.46, -0.875, -0.46, -0.875);
      const outline = [...side, ...mouth, ...side.toReversed().map((p) => ({ x: -p.x, y: p.y }))];
      ink.trace(circle({ x: 0, y: -0.035 }, 0.04), BOLD);
      ink.shape(`${curve(outline.slice(0, side.length))}${polyline([side.at(-1)!, ...mouth, { x: -side.at(-1)!.x, y: side.at(-1)!.y }]).replace("M", "L")}${curve(outline.slice(side.length + mouth.length)).replace("M", "L")}Z`, "brass");
      ink.hatch([{ x: 0.12, y: -0.12 }, ...side.slice(1), { x: 0.3, y: -0.84 }, { x: 0.17, y: -0.5 }], 78, 0.028)
        .hatch([{ x: 0.2, y: -0.14 }, ...side.slice(2), { x: 0.38, y: -0.84 }, { x: 0.25, y: -0.5 }], 35, 0.034);
      ink.trace(curve(points(-0.25, -0.27, 0, -0.29, 0.25, -0.27)), FINE).trace(curve(points(-0.26, -0.31, 0, -0.33, 0.26, -0.31)), LINE)
        .trace(curve(points(-0.4, -0.76, 0, -0.785, 0.4, -0.76)), LINE);
      ink.wash(curve(points(-0.2, -0.36, -0.15, -0.36, -0.2, -0.62, -0.25, -0.62), true), "bare");
    },
  },
  behind(ink, { pose }) {
    // The clapper hangs behind the swing of the bell.
    const { angle } = pose("bell"), tip = rotate({ x: 0, y: -0.93 }, angle * 0.55);
    ink.stroke({ x: 0, y: -0.5 }, tip, BOLD).shape(circle(tip, 0.055), "dark");
  },
  label: () => ({ x: 0, y: -0.5 }),
});

const balloon = art({
  bodies: balloonBodies,
  behind(ink, live) {
    pinSpring(ink, live, BIG_BALLOON);
    if (live.popped("balloon")) return;
    const { x, y } = live.pose("balloon"), knot = y - BIG_BALLOON - 0.05;
    ink.trace(curve(points(x, knot, x + 0.03, knot - 0.12, x - 0.03, knot - 0.25, x + 0.02, knot - 0.38)), FINE);
  },
  label: () => ({ x: 0, y: 0 }),
});

const tea = art({
  bodies: {
    frame(ink, { shapes }) {
      const { left, right, floor, rim } = CUP;
      // A cup in section, on its saucer, with a stand for the pot.
      ink.shape(curve(points(left - 0.13, floor - 0.03, right + 0.13, floor - 0.03, right, floor - 0.11, left, floor - 0.11), true), "bare");
      ink.trace(curve(points(right + 0.02, rim + 0.1, right + 0.17, rim + 0.06, right + 0.16, rim - 0.16, right + 0.02, rim - 0.24)), BOLD);
      ink.wash(polygon(corners(left, floor, right, rim)), "bare");
      for (const shape of shapes) {
        if (shape.kind === "ball") screw(ink, shape, shape.r);
        else section(ink, shape.points, "bare");
      }
      ink.trace(curve(points(left + 0.1, floor + 0.02, left + 0.2, floor + 0.045, left + 0.3, floor + 0.02)), FINE);
      ink.shape(polygon(points(-0.05, 0, 0.05, 0, 0.09, -0.13, -0.09, -0.13)), "slate").shape(polygon(corners(-0.16, -0.16, 0.16, -0.12)), "slate");
    },
    teapot(ink) {
      // The handle is a tall lever, because that is what gets knocked.
      ink.shape(polygon(corners(HANDLE.x - 0.065, 0.02, HANDLE.x - 0.025, HANDLE.height - 0.02)), "wood")
        .shape(circle({ x: HANDLE.x - 0.045, y: HANDLE.height - 0.03 }, 0.045), "red");
      ink.with({ front: true }, () => {
        const pot = points(
          -0.2, -0.005, 0.14, -0.005, 0.205, 0.05, 0.225, 0.13, 0.255, 0.2, 0.33, 0.27, 0.315, 0.31, 0.24, 0.305,
          -0.27, 0.305, -0.3, 0.24, -0.31, 0.15, -0.28, 0.05,
        );
        ink.shape(curve(pot, true), "bare")
          .hatch(points(0.06, 0, 0.14, 0, 0.21, 0.06, 0.225, 0.14, 0.25, 0.21, 0.14, 0.2), 60, 0.026);
        ink.shape(curve(points(-0.25, 0.3, -0.17, 0.355, -0.03, 0.375, 0.11, 0.355, 0.2, 0.3), true), "bare").shape(circle({ x: -0.03, y: 0.4 }, 0.03), "red", FINE);
        // Painted flower.
        const middle = { x: -0.08, y: 0.15 };
        for (let i = 0; i < 6; i++) {
          const p = rotate({ x: 0.045, y: 0 }, (i * Math.PI) / 3);
          ink.wash(circle({ x: middle.x + p.x, y: middle.y + p.y }, 0.024), "blue").trace(circle({ x: middle.x + p.x, y: middle.y + p.y }, 0.024), FINE);
        }
        ink.shape(circle(middle, 0.02), "glow", FINE).trace(curve(points(-0.27, 0.27, -0.03, 0.262, 0.26, 0.27)), FINE);
      });
      pivot(ink, { x: 0, y: 0 }, 0.03);
    },
    // Outlines first and colour after, so that the drops run together.
    tea(ink) {
      const middle = { x: 0, y: 0 };
      ink.with({ under: true }, () => ink.solid(circle(middle, DROP + 0.018))).wash(circle(middle, DROP + 0.007), "tea");
    },
  },
  front(ink, { done, time }) {
    if (!done) return;
    for (let i = 0; i < 3; i++) {
      const x = CUP.left + 0.2 + i * 0.15, base = CUP.rim + 0.06;
      const wisp = [0, 1, 2, 3, 4].map((k) => ({ x: x + 0.025 * Math.sin(k * 1.6 + time * 3 + i * 2), y: base + k * 0.07 }));
      ink.with({ alpha: 0.7 }, () => ink.trace(curve(wisp), LINE));
    }
  },
  label: () => ({ x: -0.1, y: 0.15 }),
});

const BULB = { x: 0.75, y: 0.8 };
const lamp = art({
  bodies: {
    frame(ink, { shapes }) {
      const boxes = shapes.filter((s) => s.kind === "poly");
      for (const shape of boxes) plainly(ink, shape);
      // Coil the wire round the post, and put a cap on it for the bulb.
      ink.trace(curve(points(0.3, -0.27, 0.4, -0.22, 0.5, -0.28, 0.62, -0.24, 0.72, -0.15)), FINE);
      ink.shape(polygon(points(0.69, 0.6, 0.81, 0.6, 0.83, 0.7, 0.67, 0.7)), "brass").strokes([0.625, 0.65, 0.675].map((y): [Vec, Vec] => [{ x: 0.685, y }, { x: 0.815, y }]));
    },
    button(ink, { shapes }) {
      const [cap] = shapes;
      if (cap?.kind !== "poly") return;
      ink.shape(polygon(cap.points), "red").stroke({ x: -0.26, y: 0.015 }, { x: 0.2, y: 0.015 }, FINE);
      ink.shape(polygon(corners(-0.1, -0.13, 0.1, -0.04)), "slate", FINE);
    },
  },
  behind(ink, { done, time, pose }) {
    coil(ink, { x: 0, y: -0.3 }, { x: 0, y: pose("button").y - 0.04 }, 0.3, 4);
    if (done) {
      ink.with({ alpha: 0.35 }, () => ink.wash(circle(BULB, 0.62), "glow")).with({ alpha: 0.6 }, () => ink.wash(circle(BULB, 0.38), "glow"));
      const rays = Array.from({ length: 16 }, (_, i): [Vec, Vec] => {
        const u = rotate({ x: 1, y: 0 }, (i / 16) * 2 * Math.PI), long = 0.5 + (i % 2 ? 0.05 : 0.17) + 0.015 * Math.sin(time * 14 + i * 2);
        return [{ x: BULB.x + u.x * 0.26, y: BULB.y + u.y * 0.26 }, { x: BULB.x + u.x * long, y: BULB.y + u.y * long }];
      });
      ink.strokes(rays, LINE);
    }
    const glass = curve(points(0.69, 0.69, 0.66, 0.74, 0.61, 0.8, 0.64, 0.9, 0.75, 0.945, 0.86, 0.9, 0.89, 0.8, 0.84, 0.74, 0.81, 0.69), true);
    ink.shape(glass, done ? "glow" : "bare")
      .trace(polyline(points(0.72, 0.7, 0.7, 0.82, 0.725, 0.86, 0.75, 0.82, 0.775, 0.86, 0.8, 0.82, 0.78, 0.7)), FINE);
  },
  label: () => ({ x: 0.75, y: 0.85 }),
});

/** Where the cat sits: beside its bowl, watching the fish. */
const CAT = { x: 0.78, floor: BOWL.floor - 0.05 };
const cat = art({
  bodies: {
    frame(ink, { shapes }) {
      board(ink, corners(-0.62, CAT.floor - 0.06, 1.12, CAT.floor));
      const bowl = points(-BOWL.half - 0.13, BOWL.rim, BOWL.half + 0.13, BOWL.rim, BOWL.half + 0.02, BOWL.floor - 0.05, -BOWL.half - 0.02, BOWL.floor - 0.05);
      ink.with({ front: true }, () => {
        ink.shape(polygon(bowl), "red").hatch(points(0.2, BOWL.rim, BOWL.half + 0.13, BOWL.rim, BOWL.half + 0.02, BOWL.floor - 0.05, 0.16, BOWL.floor - 0.05), 70, 0.03);
        // A fish bone, so there is no doubt whose it is.
        const y = (BOWL.rim + BOWL.floor) / 2 - 0.03;
        ink.stroke({ x: -0.16, y }, { x: 0.08, y }, BOLD).strokes([-0.1, -0.04, 0.02].map((x): [Vec, Vec] => [{ x: x - 0.02, y: y - 0.045 }, { x: x + 0.02, y: y + 0.045 }]), LINE)
          .solid(polygon(points(-0.16, y, -0.21, y + 0.04, -0.21, y - 0.04))).solid(circle({ x: 0.11, y }, 0.035));
      });
      for (const shape of shapes) if (shape.material === "greased") plainly(ink, shape);
    },
    latch,
    fish(ink) {
      ink.shape(curve(points(0, -0.12, 0.055, -0.19, 0.08, -0.27, 0.055, -0.37, 0, -0.43, -0.055, -0.37, -0.08, -0.27, -0.055, -0.19), true), "blue")
        .shape(polygon(points(-0.075, 0, 0, -0.03, 0.075, 0, 0.012, -0.14, -0.012, -0.14)), "blue")
        .hatch(points(0, -0.13, 0.05, -0.19, 0.075, -0.27, 0.05, -0.34, 0.01, -0.34), 30, 0.022)
        .trace(curve(points(-0.06, -0.33, 0, -0.31, 0.06, -0.33)), FINE)
        .wash(circle({ x: -0.028, y: -0.365 }, 0.014), "bare").solid(circle({ x: -0.028, y: -0.365 }, 0.008))
        .trace(circle({ x: 0, y: 0.03 }, 0.03), LINE);
    },
  },
  behind(ink, { pose, done, time }) {
    const { x, floor } = CAT, at = (...numbers: number[]) => points(...numbers).map((p) => ({ x: x + p.x, y: floor + p.y }));
    const swish = 0.05 * Math.sin(time * (done ? 5 : 2));
    ink.trace(curve(at(0.16, 0.05, 0.29, 0.08, 0.31 + swish * 0.5, 0.22, 0.25 + swish, 0.33)), 0.055);
    // Body, chest and front paws, then head and ears.
    ink.solid(curve(at(-0.13, 0, 0.2, 0, 0.24, 0.12, 0.19, 0.3, 0.08, 0.44, -0.08, 0.46, -0.13, 0.33, -0.12, 0.15), true));
    ink.wash(curve(at(-0.11, 0.18, -0.06, 0.2, -0.05, 0.34, -0.11, 0.36), true), "bare");
    const eyes = at(-0.115, 0.575, 0.005, 0.575) as [Vec, Vec];
    ink.solid(curve(at(-0.19, 0.55, -0.17, 0.64, -0.05, 0.68, 0.07, 0.64, 0.09, 0.55, 0.05, 0.46, -0.05, 0.43, -0.15, 0.46), true))
      .solid(polygon(at(-0.185, 0.6, -0.175, 0.77, -0.08, 0.66))).solid(polygon(at(0.085, 0.6, 0.075, 0.77, -0.02, 0.66)));
    ink.wash(polygon(at(-0.12, 0, -0.03, 0, -0.03, 0.03, -0.12, 0.03)), "bare").strokes([[at(-0.09, 0.03)[0]!, at(-0.09, 0)[0]!], [at(-0.06, 0.03)[0]!, at(-0.06, 0)[0]!]]);
    const fish = pose("fish");
    for (const eye of eyes) {
      if (done) {
        // Content.
        lightLine(ink, arc({ x: eye.x, y: eye.y - 0.012 }, 0.03, 20, 160));
        continue;
      }
      const to = { x: fish.x - eye.x, y: fish.y - 0.25 - eye.y }, far = Math.hypot(to.x, to.y) || 1;
      ink.wash(circle(eye, 0.036), "glow").solid(circle({ x: eye.x + (to.x / far) * 0.018, y: eye.y + (to.y / far) * 0.018 }, 0.013, 0.022));
    }
    const nose = at(-0.055, 0.52)[0]!;
    ink.wash(circle(nose, 0.013, 0.009), "red");
    lightLine(ink, [-1, 1].map((side) => polyline([{ x: nose.x + side * 0.03, y: nose.y - 0.01 }, { x: nose.x + side * 0.1, y: nose.y - 0.02 }])).join(""));
    const whiskers = [-1, 1].flatMap((side) => [0.012, -0.018].map((lift): [Vec, Vec] => [{ x: nose.x + side * 0.12, y: nose.y + lift * 0.5 }, { x: nose.x + side * 0.21, y: nose.y + lift }]));
    ink.strokes(whiskers);
  },
  label: () => ({ x: CAT.x, y: CAT.floor + 0.3 }),
});

const plane = art({
  bodies: {
    frame(ink) {
      // The rail, on two legs of different lengths.
      const foot = -0.36;
      for (const forward of [0.12, RAIL - 0.12]) {
        const p = along(forward, -0.1);
        ink.shape(polygon(points(p.x - 0.02, p.y, p.x + 0.02, p.y, p.x + 0.035, foot, p.x - 0.035, foot)), "wood", FINE);
      }
      section(ink, [along(0, -0.07), along(RAIL, -0.07), along(RAIL, -0.12), along(0, -0.12)], "blue");
      metal(ink, corners(0, foot - 0.045, RAIL, foot), "slate");
    },
    sled(ink, { shapes }) {
      const [block] = shapes;
      if (block?.kind === "poly") ink.shape(polygon(block.points), "red");
    },
    latch,
    plane(ink) {
      const half = PLANE.length / 2, at = (...numbers: number[]) => points(...numbers).map((p) => rotate(p, CLIMB));
      ink.shape(polygon(at(-half, 0.075, half, -0.055, -half, -0.075)), "bare")
        .shape(polygon(at(-half, 0.075, half, -0.055, -half + 0.05, 0.005)), "bare", FINE)
        .hatch(at(-half + 0.05, 0.005, half, -0.055, -half, -0.075), 14, 0.02);
    },
  },
  behind(ink, { pose }) {
    const sled = pose("sled"), back = along(0, 0);
    coil(ink, back, { x: sled.x, y: sled.y }, 0.08, 5);
    metal(ink, [along(-0.03, -0.09), along(0, -0.09), along(0, 0.06), along(-0.03, 0.06)], "slate");
  },
  label: () => along(SLED + PLANE.length * 0.5),
});

export const GOAL_ART: Readonly<Record<GoalType, Art>> = { bell, balloon, tea, lamp, cat, plane };

/** A pale line on something dark. */
function lightLine(ink: Ink, path: string): void {
  ink.with({ light: true }, () => ink.trace(path, LINE));
}
