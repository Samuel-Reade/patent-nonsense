import { DEG, rotate } from "../../sim/math.ts";
import { BORE } from "../../sim/parts/launcher.ts";
import { circle, FINE, polygon } from "../ink.ts";
import { ball, coil, latch, metal, section } from "./kit.ts";
import { art } from "./types.ts";

/** Cut open lengthwise, so that the spring shows. */
export const launcher = art<"elevation" | "stiffness">({
  bodies: {
    frame(ink, { shapes }, { elevation }) {
      const [upper, lower, breech] = shapes.map((s) => (s.kind === "poly" ? s.points : []));
      const inside = [upper![0]!, upper![1]!, lower![2]!, lower![3]!];
      ink.wash(polygon(inside), "bare");
      for (const wall of [upper!, lower!, breech!]) section(ink, wall, "brass");
      // Rings round the outside, as on an old cannon.
      const at = (x: number, y: number) => rotate({ x, y }, elevation * DEG);
      for (const x of [0.02, 0.5, 0.9]) for (const side of [1, -1]) {
        const [near, far] = [side * (BORE + 0.05), side * (BORE + 0.085)];
        ink.shape(polygon([at(x, near), at(x + 0.05, near), at(x + 0.05, far), at(x, far)]), "brass", FINE);
      }
      ink.shape(circle(at(-0.09, 0), 0.045), "brass");
    },
    piston(ink, { shapes }) {
      const [head] = shapes;
      if (head?.kind === "poly") metal(ink, head.points, "slate");
    },
    latch,
    ball(ink, { shapes }) {
      const [shape] = shapes;
      if (shape?.kind === "ball") ball(ink, shape.r, "dark", () => ink.trace(circle({ x: shape.r * 0.3, y: 0 }, shape.r * 0.3), FINE));
    },
  },
  behind(ink, { settings, pose }) {
    const axis = rotate({ x: 1, y: 0 }, settings.elevation * DEG), piston = pose("piston");
    coil(ink, { x: 0, y: 0 }, { x: piston.x - axis.x * 0.05, y: piston.y - axis.y * 0.05 }, 0.2, 7);
  },
  label: ({ elevation }) => rotate({ x: 0.6, y: 0 }, elevation * DEG),
});
