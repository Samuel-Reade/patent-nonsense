import { MATERIALS } from "../../sim/constants.ts";
import { rotate, DEG, type Vec } from "../../sim/math.ts";
import { ACROSS, ARM, DEPTH, WIDTH } from "../../sim/parts/bucket.ts";
import { arc, BOLD, circle, corners, curve, FINE, LINE, points, polygon, polyline } from "../ink.ts";
import { hand, metal, plainly, screw } from "./kit.ts";
import { art } from "./types.ts";

/** One wheel, wide enough that its rope hangs straight down over both the bucket's rim and the weight. */
const LEFT = WIDTH / 2 - 0.04;
const WHEEL = { r: (ACROSS - LEFT) / 2, x: (ACROSS + LEFT) / 2, y: 0.6 };

export const bucket = art<"travel" | "counterweight">({
  bodies: {
    frame(ink, _, { travel }) {
      // Guides for the bucket and the weight, and a hanger for the wheel.
      for (const x of [-WIDTH / 2 - 0.02, ACROSS + 0.24]) {
        ink.trace(polyline(points(x, 0.05, x, -travel - DEPTH)), FINE);
        screw(ink, { x, y: 0.05 }, 0.016);
        screw(ink, { x, y: -travel - DEPTH }, 0.016);
      }
      metal(ink, corners(WHEEL.x - 0.035, WHEEL.y - 0.08, WHEEL.x + 0.035, WHEEL.y + WHEEL.r + 0.06), "slate");
      screw(ink, { x: WHEEL.x, y: WHEEL.y + WHEEL.r + 0.01 }, 0.018);
    },
    bucket(ink, { shapes }) {
      const w = WIDTH / 2, d = DEPTH;
      const arm = shapes.filter((s) => s.material === "wood");
      for (const shape of arm) plainly(ink, shape);
      hand(ink, (p) => {
        const q = rotate({ x: p.x * 0.42, y: p.y * 0.42 }, -90 * DEG);
        return { x: q.x - ARM.reach, y: q.y + ARM.foot + 0.035 };
      }, false);
      // Dark inside, then whatever has landed in it, then the front.
      ink.shape(circle({ x: 0, y: 0 }, w, 0.055), "black", LINE);
      ink.with({ front: true }, () => {
        const side = [...points(-w, 0), ...points(-w * 0.7, -0.038, 0, -0.055, w * 0.7, -0.038), ...points(w, 0, w - 0.1, -d, -w + 0.1, -d)];
        ink.shape(polygon(side), "blue")
          .hatch(points(w * 0.45, -0.05, w, -0.02, w - 0.1, -d, w * 0.35, -d), 84, 0.032)
          .hatch(points(w * 0.7, -0.05, w, -0.02, w - 0.1, -d, w * 0.6, -d), 40, 0.04);
        for (const y of [-0.13, -0.38]) {
          const x = w + y * (0.1 / d);
          ink.shape(polygon(points(-x, y, x, y, x - 0.008, y - 0.04, -x + 0.008, y - 0.04)), "slate", FINE);
          screw(ink, { x: -x + 0.06, y: y - 0.02 }, 0.011);
          screw(ink, { x: x - 0.06, y: y - 0.02 }, 0.011);
        }
        ink.trace(curve(points(-w, 0, -w * 0.7, -0.038, 0, -0.055, w * 0.7, -0.038, w, 0)), BOLD);
        screw(ink, { x: LEFT, y: -0.02 }, 0.022);
      });
    },
    counterweight(ink, { shapes }, { counterweight }) {
      const half = Math.sqrt(counterweight / MATERIALS.tin.density) / 2;
      ink.shape(polygon(points(-half, -half, half, -half, half, half * 0.45, half * 0.5, half, -half * 0.5, half, -half, half * 0.45)), "dark")
        .hatch(points(0, -half, half, -half, half, half * 0.45, half * 0.4, half), 45, 0.03)
        .trace(circle({ x: 0, y: half + 0.02 }, 0.03), LINE);
      if (shapes.length === 0) return;
      ink.wash(circle({ x: -half * 0.1, y: -half * 0.15 }, half * 0.42), "bare").trace(circle({ x: -half * 0.1, y: -half * 0.15 }, half * 0.42), FINE);
    },
  },
  behind(ink, { pose }) {
    // The wheel turns by as much rope as has gone over it.
    const pail = pose("bucket"), weight = pose("counterweight"), turn = -pail.y / WHEEL.r;
    const spoke = (i: number): [Vec, Vec] => {
      const u = rotate({ x: WHEEL.r - 0.05, y: 0 }, turn + (i * Math.PI) / 3);
      return [WHEEL, { x: WHEEL.x + u.x, y: WHEEL.y + u.y }];
    };
    ink.trace(`${polyline([{ x: LEFT, y: pail.y }, { x: LEFT, y: WHEEL.y }])}${arc(WHEEL, WHEEL.r, 0, 180)}${polyline([{ x: ACROSS, y: WHEEL.y }, { x: ACROSS, y: weight.y + 0.2 }])}`, BOLD)
      .trace(circle(WHEEL, WHEEL.r - 0.018), LINE).trace(circle(WHEEL, WHEEL.r - 0.05), FINE)
      .strokes([0, 1, 2, 3, 4, 5].map(spoke), 0.03)
      .shape(circle(WHEEL, 0.045), "brass", FINE);
  },
  label: () => ({ x: WHEEL.x + WHEEL.r * 0.7, y: WHEEL.y + WHEEL.r * 0.7 }),
});
