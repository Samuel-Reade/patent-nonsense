import type { Vec } from "../../sim/math.ts";
import { GAP, RADIUS, WEIGHT } from "../../sim/parts/balloon.ts";
import { arc, circle, corners, curve, FINE, LINE, points, polygon } from "../ink.ts";
import type { Ink } from "../ink.ts";
import { ball, coil, metal, plainly, screw } from "./kit.ts";
import { art, type Anatomy, type Live } from "./types.ts";

/** The balloon, its pegs and its pin, which one of the parts and one of the goals have in common. */
export const balloonBodies = {
  frame(ink: Ink, { shapes }: Anatomy) {
    for (const shape of shapes) {
      if (shape.kind === "ball") screw(ink, shape, shape.r);
      else plainly(ink, shape);
    }
    // A guide for the pin.
    const post = shapes.find((s) => s.kind === "poly");
    if (post?.kind !== "poly") return;
    const radius = Math.min(...post.points.map((p) => p.x)) - 0.005;
    const x = -radius - GAP - 0.09;
    for (const side of [1, -1]) metal(ink, corners(x - 0.03, side * 0.03, x + 0.03, side * 0.12), "brass");
  },
  balloon(ink: Ink, { shapes }: Anatomy) {
    const [skin] = shapes;
    if (skin?.kind !== "ball") return;
    const { r } = skin, origin = { x: 0, y: 0 };
    ink.shape(polygon(points(-0.02, -r, 0.02, -r, 0.045, -r - 0.05, -0.045, -r - 0.05)), "red", FINE);
    ink.with({ upright: true }, () => {
      ink.shape(circle(origin, r), "red");
      for (const [k, spread] of [[0.93, 52], [0.87, 45], [0.8, 38], [0.72, 30], [0.63, 21]] as const) {
        ink.trace(arc(origin, r * k, -40 - spread, -40 + spread), FINE);
      }
      ink.wash(curve(points(-0.62, 0.3, -0.5, 0.55, -0.25, 0.7, -0.38, 0.5, -0.5, 0.28).map((p) => ({ x: p.x * r, y: p.y * r })), true), "bare");
    });
  },
  pin(ink: Ink, { shapes }: Anatomy) {
    const [plate, needle] = shapes;
    if (plate?.kind !== "poly" || needle?.kind !== "poly") return;
    const tip = Math.max(...needle.points.map((p) => p.x));
    ink.shape(polygon(points(0, -0.015, tip - 0.08, -0.013, tip, 0, tip - 0.08, 0.013, 0, 0.015)), "blue", FINE);
    metal(ink, plate.points, "sage");
    ink.hatch(corners(-0.03, -0.21, 0.03, -0.02), 0, 0.03);
  },
};

export function pinSpring(ink: Ink, live: Live, radius: number): void {
  const x = live.pose("pin").x;
  coil(ink, { x: x + 0.03, y: 0 }, { x: -radius - GAP - 0.12, y: 0 }, 0.1, 5);
}

export const balloon = art<"string">({
  bodies: { ...balloonBodies, weight: (ink) => {
    ink.trace(circle({ x: 0, y: WEIGHT + 0.018 }, 0.022), LINE);
    ball(ink, WEIGHT, "dark");
  } },
  behind(ink, live) {
    pinSpring(ink, live as unknown as Live, RADIUS);
    if (live.popped("balloon")) return;
    const skin = live.pose("balloon"), weight = live.pose("weight");
    ink.trace(curve(sag({ x: skin.x, y: skin.y - RADIUS - 0.05 }, { x: weight.x, y: weight.y + WEIGHT }, live.settings.string - 0.05)), FINE);
  },
  label: () => ({ x: RADIUS + 0.03, y: 0.1 }),
});

/** A string of a given length hanging between two points. */
function sag(a: Vec, b: Vec, length: number): Vec[] {
  const across = b.x - a.x, down = a.y - b.y;
  const slack = Math.sqrt(Math.max(0, length * length - across * across - down * down)) / 2;
  return [a, { x: (a.x + b.x) / 2 + slack * 0.5, y: (a.y + b.y) / 2 }, b];
}

