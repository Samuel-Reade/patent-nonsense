import { arc, circle, FINE, points, polygon } from "../ink.ts";
import { ball, pivot, plainly, screw } from "./kit.ts";
import { art } from "./types.ts";

export const seesaw = art<"input" | "throw" | "sweep" | "bend">({
  bodies: {
    frame(ink) {
      const stand = points(-0.045, 0.05, 0.045, 0.05, 0.2, -0.42, -0.2, -0.42);
      ink.shape(polygon(stand), "sage").hatch(points(0, 0.05, 0.045, 0.05, 0.2, -0.42, 0.04, -0.42), 72, 0.03);
      ink.shape(polygon(points(-0.27, -0.42, 0.27, -0.42, 0.27, -0.48, -0.27, -0.48)), "sage");
      screw(ink, { x: -0.21, y: -0.45 }, 0.016);
      screw(ink, { x: 0.21, y: -0.45 }, 0.016);
    },
    plank(ink, { shapes }) {
      for (const shape of shapes) plainly(ink, shape);
      pivot(ink);
    },
    ball(ink, { shapes }) {
      const [shape] = shapes;
      if (shape?.kind !== "ball") return;
      const { r } = shape;
      ball(ink, r, "red", () => {
        // Panels of a beach ball.
        for (const turn of [0, 120, 240]) {
          const a = arc({ x: 0, y: 0 }, r * 0.94, turn, turn + 55);
          ink.wash(`${a}L0 0Z`, "bare").trace(`${a}L0 0Z`, FINE);
        }
        ink.shape(circle({ x: 0, y: 0 }, r * 0.17), "bare", FINE);
      });
    },
  },
  label: () => ({ x: 0, y: -0.25 }),
});
