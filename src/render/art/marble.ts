import { MARBLE_RADIUS } from "../../sim/parts/marble.ts";
import { curve, points, FINE } from "../ink.ts";
import { ball, shelves } from "./kit.ts";
import { art } from "./types.ts";

export const marble = art<"run" | "drop" | "flights">({
  bodies: {
    frame: (ink, { shapes }) => shelves(ink, shapes),
    marble(ink) {
      const r = MARBLE_RADIUS;
      ball(ink, r, "blue", () => {
        // The cat's eye in the glass, which shows that it is rolling.
        const eye = (width: number) => curve(points(0, 0.8, width, 0.2, width * 0.7, -0.3, 0, -0.8, -width, -0.2, -width * 0.7, 0.3).map((p) => ({ x: p.x * r, y: p.y * r })), true);
        ink.wash(eye(0.42), "red").trace(eye(0.42), FINE).wash(eye(0.13), "glow");
      });
    },
  },
  label: ({ run, drop }) => ({ x: run * 0.4, y: -drop * 0.4 }),
});
