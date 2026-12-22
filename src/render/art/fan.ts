import { rotate, type Vec } from "../../sim/math.ts";
import { CLIMB, SWITCH, WHEEL } from "../../sim/parts/fan.ts";
import { circle, corners, curve, FINE, LINE, points, polygon } from "../ink.ts";
import { metal, pivot, shelves } from "./kit.ts";
import { art } from "./types.ts";

const HUB = { x: -0.05, y: 0.42 };
const BLADE = 0.31;

export const fan = art<"run" | "power">({
  bodies: {
    frame(ink, { shapes }) {
      shelves(ink, shapes.filter((s) => s.kind === "poly" && s.material === "shelf"));
      // The motor on its stand, and the curly wire from the switch.
      ink.trace(curve(points(SWITCH.x + 0.42, SWITCH.y - 0.02, -0.4, -0.12, -0.33, -0.02, -0.3, -0.12, -0.24, -0.02, -0.21, -0.1, -0.17, 0)), FINE);
      ink.shape(polygon(points(-0.24, 0.32, -0.16, 0.32, -0.08, -0.03, -0.32, -0.03)), "sage");
      ink.shape(polygon(corners(-0.36, -0.08, -0.03, -0.03)), "sage");
      const motor = curve(points(-0.1, 0.31, -0.32, 0.33, -0.38, 0.42, -0.32, 0.51, -0.1, 0.53), true);
      ink.shape(motor, "sage").hatch(points(-0.1, 0.31, -0.3, 0.33, -0.34, 0.38, -0.1, 0.4), 0, 0.022);
      ink.strokes([0, 1, 2].map((i): [Vec, Vec] => [{ x: -0.29 + i * 0.045, y: 0.37 }, { x: -0.29 + i * 0.045, y: 0.48 }]), LINE);
      // What the switch falls against, and what it leans on.
      const reach = rotate({ x: 0, y: SWITCH.length * 0.72 }, -SWITCH.throw);
      metal(ink, corners(SWITCH.x + reach.x - 0.02, SWITCH.y - 0.04, SWITCH.x + reach.x + 0.04, SWITCH.y + reach.y - 0.05), "brass");
      metal(ink, corners(SWITCH.x - 0.12, SWITCH.y - 0.08, SWITCH.x + reach.x + 0.08, SWITCH.y - 0.035), "slate");
      const [peg] = shapes.filter((s) => s.kind === "ball");
      if (peg?.kind === "ball") ink.shape(circle(peg, peg.r), "wood").solid(circle(peg, 0.01));
    },
    switch(ink, { shapes }) {
      const [stick] = shapes;
      if (stick?.kind === "poly") metal(ink, stick.points, "wood");
      const top = rotate({ x: 0, y: SWITCH.length }, SWITCH.lean);
      ink.shape(circle(top, 0.07), "red").wash(circle({ x: top.x - 0.025, y: top.y + 0.025 }, 0.014), "bare");
      pivot(ink, { x: 0, y: 0 }, 0.03);
    },
    cart(ink) {
      ink.shape(polygon(corners(-0.26, 0.04, 0.26, 0.12)), "brown").strokes([[{ x: -0.22, y: 0.085 }, { x: 0.1, y: 0.08 }], [{ x: -0.05, y: 0.06 }, { x: 0.22, y: 0.065 }]]);
      ink.shape(polygon(corners(-0.015, 0.12, 0.015, 0.665)), "wood", FINE);
      ink.shape(polygon(points(0.015, 0.655, 0.015, 0.7, 0.12, 0.68)), "red", FINE);
    },
  },
  behind(ink, { on, time }) {
    // Three blades seen from the side: they lengthen and shorten as they go round.
    const phase = on ? time * 23 : 0.6;
    for (let i = 0; i < 3; i++) {
      const a = phase + (i * 2 * Math.PI) / 3, tip = BLADE * Math.sin(a), lean = 0.035 * Math.cos(a);
      ink.shape(curve([HUB, { x: HUB.x + 0.03 + lean, y: HUB.y + tip * 0.6 }, { x: HUB.x + lean, y: HUB.y + tip }, { x: HUB.x - 0.03 + lean, y: HUB.y + tip * 0.6 }], true), "brass", FINE);
    }
  },
  front(ink, { on, pose, settings, time }) {
    // The cage, the post it is fixed to, and the hub.
    for (const rx of [0.075, 0.035]) ink.trace(circle(HUB, rx, BLADE + 0.03), FINE);
    ink.shape(polygon(corners(-0.01, 0, 0.05, 0.8)), "slate", FINE).shape(circle(HUB, 0.04), "brass", FINE);

    const cart = pose("cart"), at = (x: number, y: number): Vec => {
      const p = rotate({ x, y }, cart.angle);
      return { x: cart.x + p.x, y: cart.y + p.y };
    };
    // The sail fills when there is wind to fill it.
    const away = Math.max(0, cart.x) / 2, full = on ? 0.05 + 0.09 / (1 + away * away) : 0.045;
    const sail = [at(0.015, 0.2), at(0.015 + full * 0.8, 0.3), at(0.015 + full, 0.43), at(0.015 + full * 0.75, 0.56), at(0.015, 0.65)];
    ink.shape(`${curve(sail)}Z`, "bare").trace(curve([at(0.015, 0.35), at(0.015 + full * 0.9, 0.34)]), FINE).trace(curve([at(0.015, 0.5), at(0.015 + full * 0.92, 0.51)]), FINE);
    for (const x of [-0.17, 0.17]) {
      const hub = at(x, 0), turn = -cart.x / WHEEL;
      ink.shape(circle(hub, WHEEL), "bare").trace(circle(hub, WHEEL * 0.78), FINE);
      ink.strokes([0, 1, 2, 3].map((i): [Vec, Vec] => {
        const u = rotate({ x: WHEEL * 0.78, y: 0 }, turn + (i * Math.PI) / 4);
        return [{ x: hub.x - u.x, y: hub.y - u.y }, { x: hub.x + u.x, y: hub.y + u.y }];
      })).solid(circle(hub, 0.014));
    }
    if (!on) return;
    // The wind itself, thinning out as it fades with distance.
    for (let i = 0; i < 9; i++) {
      const y = 0.17 + ((i * 0.37) % 1) * 0.5, along = (time * 1.9 + i * 0.41) % 1;
      const x = 0.1 + along * Math.min(settings.run, 2.2), strength = 1 / (1 + (x / 2) ** 2), size = 0.2 + 0.16 * strength;
      const wave = (k: number) => ({ x: x + size * k, y: y + x * CLIMB + 0.012 * Math.sin((x + k) * 9 + i) });
      ink.with({ alpha: Math.min(1, along * 6, (1 - along) * 4) * strength }, () => ink.trace(curve([wave(0), wave(0.35), wave(0.7), wave(1)]), LINE));
    }
  },
  label: () => HUB,
});
