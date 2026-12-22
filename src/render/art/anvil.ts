import { circle, curve, FINE, points, polygon } from "../ink.ts";
import { latch, plainly } from "./kit.ts";
import { art } from "./types.ts";

export const anvil = art<"lever">({
  bodies: {
    frame(ink, { shapes }) {
      for (const shape of shapes) plainly(ink, shape);
    },
    anvil(ink) {
      // Horn on the left, heel on the right, and an eye on top for the hook.
      const outline = points(
        -0.24, 0.125, -0.12, 0.15, 0.21, 0.15, 0.21, 0.07, 0.12, 0.045, 0.075, 0, 0.09, -0.05, 0.21, -0.085, 0.21, -0.15,
        -0.21, -0.15, -0.21, -0.085, -0.09, -0.05, -0.075, 0, -0.1, 0.05, -0.18, 0.085,
      );
      ink.trace(circle({ x: 0, y: 0.2 }, 0.045), 0.026);
      ink.shape(polygon(outline), "dark")
        .hatch(points(0.02, 0.15, 0.21, 0.15, 0.21, 0.07, 0.12, 0.045, 0.075, 0, 0.09, -0.05, 0.21, -0.085, 0.21, -0.15, 0.04, -0.15), 45, 0.026)
        .stroke({ x: -0.12, y: 0.125 }, { x: 0.19, y: 0.125 }, FINE)
        .wash(curve(points(-0.17, 0.125, -0.1, 0.135, 0.02, 0.135, -0.1, 0.12), true), "bare");
    },
    latch,
  },
  label: () => ({ x: 0.24, y: 0.05 }),
});
