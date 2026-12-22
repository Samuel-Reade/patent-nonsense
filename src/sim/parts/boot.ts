import { DEG, rotate } from "../math.ts";
import { box, definePart } from "./types.ts";

export const LEAN = 10 * DEG;
const SHIN = 0.12;
const PEG = 0.05;

/**
 * A boot on a long leg, balanced sole-up and leaning back on a peg. A knock
 * tips it past upright and it swings right round to kick backwards.
 * Origin: the hinge.
 */
export const boot = definePart<"leg">({
  name: "Swinging boot",
  settings: { leg: { min: 0.8, max: 1.5, step: 0.05, initial: 1.1 } },
  trigger: ({ leg }) => ({
    kind: "push",
    zone: box(-0.45, leg * 0.45, 0, leg * 0.85),
    direction: { x: 1, y: 0 },
    minEnergy: 0.8,
  }),
  output: ({ leg }) => ({
    mover: "boot",
    zone: box(0, -leg, leg * 0.75, -leg * 0.4),
    striker: rotate({ x: 0.36, y: leg }, LEAN),
    mass: 0.55,
    flies: false,
    directions: [{ x: -1, y: 0 }],
    energy: [5, 17],
  }),
  footprint({ leg }) {
    // The circle it swings through, as a wide box and a tall one.
    const reach = leg + 0.35, side = reach * 0.71;
    return [box(-reach, -side, reach, side), box(-side, -reach, side, reach)];
  },
  build(b, { leg }) {
    // Drawn upright, then leaned back by LEAN about the hinge.
    const lean = (x: number, y: number) => rotate({ x, y }, LEAN);
    // Felt, so that a knock from behind is soaked up instead of bouncing the boot over the top.
    b.fixed("felt").ball(PEG, lean(-(SHIN / 2 + PEG), leg * 0.4));
    const { id } = b
      .body("boot", { x: 0, y: 0 }, { material: "wood", angularDamping: 0.15 })
      .box(SHIN, leg, lean(0, leg / 2), LEAN)
      .as("leather")
      .poly(lean(-0.13, leg - 0.12), lean(0.3, leg - 0.1), lean(0.36, leg), lean(0.34, leg + 0.08), lean(-0.13, leg + 0.08));
    b.hinge(id, { x: 0, y: 0 });
    // Done once the leg hangs below the hinge, having swung over the top.
    return { fired: (view) => rotate({ x: 0, y: 1 }, view.pose(id).angle + LEAN).y < -0.7 };
  },
});
