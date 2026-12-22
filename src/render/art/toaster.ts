import { DEG, rotate, type Vec } from "../../sim/math.ts";
import { HEIGHT, KNOB, SLOT, WALL } from "../../sim/parts/toaster.ts";
import { BOLD, curve, FINE, LINE, points, polygon } from "../ink.ts";
import { screw } from "./kit.ts";
import { art } from "./types.ts";

const HALF = SLOT / 2 + WALL;

export const toaster = art<"lean" | "spring">({
  bodies: {
    frame(ink, _, { lean }) {
      const at = (...numbers: number[]): Vec[] => points(...numbers).map((p) => rotate(p, -lean * DEG));
      // Feet, the dark of the slot, and in front of the bread the shiny case.
      for (const x of [-0.22, 0.22]) ink.shape(polygon(at(x - 0.05, -0.05, x + 0.05, -0.05, x + 0.035, -0.12, x - 0.035, -0.12)), "black");
      for (const side of [-1, 1]) ink.shape(polygon(at(side * HALF, 0.2, side * (HALF - WALL), 0.2, side * (HALF - WALL), HEIGHT, side * HALF, HEIGHT)), "slate");
      ink.shape(polygon(at(-HALF + WALL, 0.3, HALF - WALL, 0.3, HALF - WALL, HEIGHT - 0.1, -HALF + WALL, HEIGHT - 0.1)), "black");
      ink.with({ front: true }, () => {
        const body = at(-HALF, -0.05, HALF, -0.05, HALF, 0.34, HALF - 0.02, 0.42, HALF - 0.08, 0.455, -HALF + 0.08, 0.455, -HALF + 0.02, 0.42, -HALF, 0.34);
        ink.shape(polygon(body), "sage").hatch(at(HALF * 0.55, -0.04, HALF, -0.04, HALF, 0.34, HALF * 0.7, 0.43), 84 - lean, 0.03);
        // Sunrise pattern, as was the fashion.
        for (const r of [0.1, 0.16, 0.22]) {
          ink.trace(curve(Array.from({ length: 9 }, (_, i) => rotate({ x: r * Math.cos((i / 8) * Math.PI), y: 0.12 + r * Math.sin((i / 8) * Math.PI) }, -lean * DEG))), r === 0.22 ? LINE : FINE);
        }
        ink.stroke(at(-0.27, 0.12)[0]!, at(0.27, 0.12)[0]!, LINE).stroke(at(-HALF + 0.03, 0.005)[0]!, at(HALF - 0.03, 0.005)[0]!, FINE);
        // The slot that the knob slides in.
        ink.trace(polygon(at(-HALF + 0.035, KNOB.up + 0.03, -HALF + 0.06, KNOB.up + 0.03, -HALF + 0.06, KNOB.up - KNOB.down - 0.03, -HALF + 0.035, KNOB.up - KNOB.down - 0.03)), FINE);
        for (const x of [-HALF + 0.05, HALF - 0.05]) screw(ink, at(x, -0.02)[0]!, 0.014);
      });
    },
    // Out of sight, inside.
    shelf() {},
    latch() {},
    knob(ink, { shapes }, { lean }) {
      const at = (...numbers: number[]): Vec[] => points(...numbers).map((p) => rotate(p, -lean * DEG));
      ink.with({ front: true }, () => ink.shape(polygon(at(0, -0.02, KNOB.across - HALF + 0.055, -0.02, KNOB.across - HALF + 0.055, 0.02, 0, 0.02)), "slate"));
      const [handle, pad] = shapes;
      if (handle?.kind === "poly") ink.shape(polygon(handle.points), "red");
      if (pad?.kind === "poly") ink.shape(polygon(pad.points), "sage", FINE);
    },
    toast(ink, { shapes }, { lean }) {
      const [slice] = shapes;
      if (slice?.kind !== "poly") return;
      const at = (...numbers: number[]): Vec[] => points(...numbers).map((p) => rotate(p, -lean * DEG));
      const crust = at(-0.2, -0.235, 0.2, -0.235, 0.215, -0.1, 0.205, 0.05, 0.235, 0.13, 0.19, 0.225, 0, 0.235, -0.19, 0.225, -0.235, 0.13, -0.205, 0.05, -0.215, -0.1);
      ink.shape(curve(crust, true), "brown", BOLD);
      const crumb = crust.map((p) => ({ x: p.x * 0.84, y: p.y * 0.84 }));
      ink.wash(curve(crumb, true), "toast").trace(curve(crumb, true), FINE).stipple(crumb, 22);
    },
  },
  front(ink, { on, done, settings, time }) {
    if (!on || done) return;
    // Hot, and warming up.
    const at = (x: number, y: number): Vec => rotate({ x, y }, -settings.lean * DEG);
    ink.with({ alpha: 0.75 + 0.2 * Math.sin(time * 9) }, () => ink.wash(polygon([at(-0.2, 0.02), at(0.2, 0.02), at(0.2, 0.05), at(-0.2, 0.05)]), "glow"));
    for (const [i, x] of [-0.15, 0, 0.15].entries()) {
      const rise = (time * 0.9 + i * 0.33) % 1, top = at(x, HEIGHT + 0.03);
      const wisp = [0, 1, 2, 3, 4].map((k) => ({ x: top.x + 0.028 * Math.sin(k * 1.9 + time * 7 + i), y: top.y + rise * 0.14 + k * 0.045 }));
      ink.with({ alpha: Math.sin(rise * Math.PI) }, () => ink.trace(curve(wisp), LINE));
    }
  },
  label: ({ lean }) => rotate({ x: 0.1, y: 0.3 }, -lean * DEG),
});
