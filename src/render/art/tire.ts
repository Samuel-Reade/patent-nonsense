import { rotate, type Vec } from "../../sim/math.ts";
import { RADIUS as R } from "../../sim/parts/tire.ts";
import { arc, circle, FINE, LINE } from "../ink.ts";
import { shelves } from "./kit.ts";
import { art } from "./types.ts";

const RIM = R * 0.68;

export const tire = art<"run" | "drop" | "kick">({
  bodies: {
    frame: (ink, { shapes }) => shelves(ink, shapes),
    tire(ink) {
      const middle = { x: 0, y: 0 };
      const ray = (degrees: number, from: number, to: number): [Vec, Vec] => {
        const u = rotate({ x: 1, y: 0 }, (degrees * Math.PI) / 180);
        return [{ x: u.x * from, y: u.y * from }, { x: u.x * to, y: u.y * to }];
      };
      const every = (step: number) => Array.from({ length: 360 / step }, (_, i) => i * step);
      ink.with({ upright: true }, () => ink.shape(circle(middle, R), "black").trace(arc(middle, R * 0.86, 105, 165), LINE));
      ink.wash(circle(middle, RIM), "bare").trace(circle(middle, RIM), LINE).trace(circle(middle, RIM * 0.9), FINE);
      ink.strokes(every(30).map((a, i) => ray(a + (i % 2 ? 7 : -7), 0.04, RIM * 0.9)), LINE);
      ink.shape(circle(middle, 0.055), "red", FINE).solid(circle(middle, 0.016));
      // Tread, and the valve, which show it turning.
      ink.with({ alpha: 0.55 }, () => {
        for (const a of every(15)) {
          const [p, q] = ray(a, R * 0.9, R);
          ink.wash(circle({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, 0.011), "bare");
        }
      });
      ink.shape(circle(ray(0, RIM * 0.82, 1)[0], 0.02), "brass", FINE);
    },
  },
  label: ({ run, drop }) => ({ x: run * 0.42, y: -drop * 0.42 }),
});
