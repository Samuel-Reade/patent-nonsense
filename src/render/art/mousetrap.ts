import type { Vec } from "../../sim/math.ts";
import { arc, corners, curve, FINE, LINE, points, polygon } from "../ink.ts";
import { board, latch, metal, screw } from "./kit.ts";
import { art } from "./types.ts";

export const mousetrap = art<"bar" | "snap">({
  bodies: {
    frame(ink, _, { bar }) {
      board(ink, corners(-bar * 0.6, -0.16, bar * 0.6, -0.1));
      for (const x of [-bar * 0.5, bar * 0.5]) screw(ink, { x, y: -0.13 }, 0.016);
      metal(ink, corners(-0.05, -0.1, 0.05, 0), "slate");
    },
    bar(ink, { shapes }) {
      const [bar] = shapes;
      if (bar?.kind === "poly") metal(ink, bar.points);
    },
    latch(ink, body) {
      latch(ink, body);
      const pad = body.shapes.find((s) => s.material === "wood");
      if (pad?.kind !== "poly") return;
      // The bait, on the end where nothing lands.
      const x = Math.min(...pad.points.map((p) => p.x)), y = Math.max(...pad.points.map((p) => p.y));
      const cheese = points(x + 0.01, y, x + 0.13, y, x + 0.13, y + 0.035, x + 0.01, y + 0.085);
      ink.shape(polygon(cheese), "glow", FINE).trace(arc({ x: x + 0.05, y: y + 0.03 }, 0.014, 0, 359), FINE).trace(arc({ x: x + 0.1, y: y + 0.018 }, 0.009, 0, 359), FINE);
    },
  },
  front(ink, { pose }) {
    // The spring winds round the hinge and unwinds with the bar.
    const turn = pose("bar").angle, coils: Vec[] = [];
    for (let i = 0; i <= 40; i++) {
      const k = i / 40, a = Math.PI + turn * k + k * 6 * Math.PI, r = 0.035 + 0.05 * k;
      coils.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    }
    ink.trace(curve(coils), LINE);
  },
  label: ({ bar }) => ({ x: bar * 0.35, y: -0.13 }),
});
