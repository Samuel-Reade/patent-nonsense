import { DEG } from "../math.ts";
import { box, definePart } from "./types.ts";

const HEIGHT = 0.7;
const WIDTH = 0.12;
const MARGIN = 0.12;

/** A row of dominoes on a shelf. Origin: shelf top, under the middle of the first domino. */
export const dominoes = definePart<"count" | "spacing">({
  name: "Domino run",
  settings: {
    count: { min: 4, max: 18, step: 1, initial: 8 },
    spacing: { min: 0.26, max: 0.46, step: 0.02, initial: 0.36 },
  },
  trigger: () => ({
    kind: "push",
    zone: box(-0.2, HEIGHT * 0.55, -WIDTH / 2, HEIGHT),
    direction: { x: 1, y: 0 },
    minEnergy: 0.08,
  }),
  output: ({ count, spacing }) => {
    const last = (count - 1) * spacing;
    return {
      mover: `domino ${count}`,
      zone: box(last, 0, last + HEIGHT, HEIGHT),
      striker: { x: WIDTH / 2, y: HEIGHT / 2 },
      mass: 0.34,
      flies: false,
      // Knocks things over on the way down, or lands on them.
      directions: [{ x: 1, y: 0 }, { x: 0, y: -1 }],
      energy: [0.1, 1],
    };
  },
  footprint: ({ count, spacing }) => {
    const last = (count - 1) * spacing;
    return [box(-MARGIN - WIDTH, -0.1, last + HEIGHT + WIDTH, HEIGHT + WIDTH)];
  },
  build(b, { count, spacing }) {
    const last = (count - 1) * spacing;
    b.fixed().plank({ x: -MARGIN - WIDTH / 2, y: 0 }, { x: last + WIDTH / 2 + MARGIN, y: 0 }, 0.1);
    let id = 0;
    for (let i = 0; i < count; i++) {
      id = b.body(`domino ${i + 1}`, { x: i * spacing, y: HEIGHT / 2 }, { material: "bone" }).box(WIDTH, HEIGHT).id;
    }
    return { fired: (view) => view.pose(id).angle < -20 * DEG };
  },
});
