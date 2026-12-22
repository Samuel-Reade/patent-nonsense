import { rotate, type Vec } from "../../sim/math.ts";
import { LEAN } from "../../sim/parts/boot.ts";
import { BOLD, circle, curve, FINE, points, polygon } from "../ink.ts";
import { board, pivot, screw } from "./kit.ts";
import { art } from "./types.ts";

export const boot = art<"leg">({
  bodies: {
    frame(ink, { shapes }) {
      ink.shape(polygon(points(-0.13, 0.1, 0.13, 0.1, 0.13, -0.1, -0.13, -0.1)), "slate", FINE);
      for (const x of [-0.09, 0.09]) for (const y of [-0.06, 0.06]) screw(ink, { x, y }, 0.016);
      const [peg] = shapes;
      if (peg?.kind === "ball") ink.shape(circle(peg, peg.r), "sage").solid(circle(peg, 0.012));
    },
    // Upside down, as it waits: sole in the air, with the leg running down to the hinge.
    boot(ink, _, { leg }) {
      const lean = (...numbers: number[]): Vec[] => points(...numbers).map((p) => rotate({ x: p.x, y: p.y }, LEAN));
      const top = leg - 0.42, knee = top - Math.min(0.42, leg * 0.35);
      board(ink, lean(-0.045, 0, 0.045, 0, 0.045, knee, -0.045, knee));
      const stocking = lean(-0.06, knee, 0.06, knee, 0.085, top + 0.03, -0.085, top + 0.03);
      ink.shape(polygon(stocking), "bare");
      const stripes = 5, step = (top + 0.03 - knee) / (2 * stripes);
      for (let i = 0; i < stripes; i++) {
        const y0 = knee + step * (2 * i + 0.5), y1 = y0 + step, w = (y: number) => 0.06 + 0.025 * ((y - knee) / (top + 0.03 - knee));
        ink.wash(polygon(lean(-w(y0), y0, w(y0), y0, w(y1), y1, -w(y1), y1)), "red");
      }
      ink.trace(polygon(stocking));
      const upper = lean(
        -0.105, top, 0.1, top - 0.01, 0.1, leg - 0.24, 0.12, leg - 0.15, 0.22, leg - 0.1, 0.32, leg - 0.05,
        0.365, leg + 0.01, 0.35, leg + 0.05, 0.1, leg + 0.045, -0.13, leg + 0.045, -0.14, leg - 0.05, -0.11, leg - 0.18,
      );
      ink.shape(curve(upper, true), "brown")
        .hatch(lean(-0.125, leg - 0.1, -0.03, leg - 0.1, -0.03, leg + 0.04, -0.13, leg + 0.04), 60, 0.028)
        .hatch(lean(0.02, top + 0.02, 0.09, top + 0.02, 0.09, leg - 0.2, 0.05, leg - 0.2), 20, 0.04);
      // Sole and heel, toecap, laces, and the loop for pulling it on.
      ink.shape(polygon(lean(-0.14, leg + 0.04, 0.35, leg + 0.045, 0.34, leg + 0.08, -0.14, leg + 0.08)), "black")
        .shape(polygon(lean(-0.14, leg + 0.075, -0.02, leg + 0.075, -0.03, leg + 0.115, -0.135, leg + 0.115)), "black")
        .trace(curve(lean(0.24, leg - 0.09, 0.22, leg - 0.03, 0.235, leg + 0.04)), FINE)
        .strokes([0, 1, 2, 3].map((i) => lean(0.02, leg - 0.36 + i * 0.065, 0.115, leg - 0.345 + i * 0.065) as [Vec, Vec]), BOLD)
        .trace(curve(lean(-0.1, top + 0.03, -0.15, top - 0.03, -0.105, top - 0.05, -0.09, top)), FINE);
      pivot(ink);
    },
  },
  label: () => ({ x: 0.09, y: -0.03 }),
});
