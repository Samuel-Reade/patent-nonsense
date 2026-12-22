import { DEG, rotate, type Vec } from "../math.ts";
import { box, definePart } from "./types.ts";

export const RADIUS = 0.34;
/** Half-width and depth of the dip the tire waits in. */
const DIP = 0.1;
const DEPTH = 0.005;
const LIP = 0.5;

/** A tire at the top of a slope with a jump at the bottom. Origin: bottom of the dip it rests in. */
export const tire = definePart<"run" | "drop" | "kick">({
  name: "Rolling tire",
  settings: {
    run: { min: 1.6, max: 3.6, step: 0.2, initial: 2.4 },
    drop: { min: 0.6, max: 1.6, step: 0.1, initial: 1 },
    /** Degrees the jump points up. */
    kick: { min: 0, max: 35, step: 5, initial: 20 },
  },
  trigger: () => ({
    kind: "push", zone: box(-RADIUS - 0.35, RADIUS * 0.6, -RADIUS, RADIUS * 1.6), direction: { x: 1, y: 0 }, minEnergy: 1.2,
  }),
  output({ run, drop, kick }) {
    const end = course(run, drop, kick).at(-1)!;
    const up = rotate({ x: 1, y: 0 }, kick * DEG);
    return {
      mover: "tire",
      zone: box(end.x - 0.1, end.y, end.x + 0.5, end.y + 1),
      striker: { x: 0, y: 0 },
      mass: 1.45,
      flies: true,
      directions: [up, { x: 1, y: 0 }, { x: up.x, y: -up.y }, { x: 0, y: -1 }],
      energy: [3, 20],
    };
  },
  footprint({ run, drop, kick }) {
    // The slope in three steps, so that things can fit above and below it.
    const end = course(run, drop, kick).at(-1)!;
    const steps = [0, 1, 2].map((i) => {
      const x = (i * run) / 3;
      return box(i === 0 ? -RADIUS - 0.05 : x - 0.1, -(drop * (i + 1)) / 3 - 0.15, x + run / 3 + 0.1, 2 * RADIUS + 0.1 - (drop * i) / 3);
    });
    return [...steps, box(run - 0.1, -drop - 0.15, end.x + 0.1, end.y + 2 * RADIUS + 0.1)];
  },
  build(b, { run, drop, kick }) {
    const ground = b.fixed();
    const points = [{ x: -0.32, y: 0.12 }, { x: -DIP, y: DEPTH }, { x: 0, y: 0 }, ...course(run, drop, kick)];
    points.slice(1).forEach((p, i) => ground.plank(points[i]!, p));
    const y = (RADIUS * Math.sqrt(DIP * DIP + DEPTH * DEPTH)) / DIP;
    const { id } = b.body("tire", { x: 0, y }, { material: "tyre", fast: true }).ball(RADIUS);
    const end = points.at(-1)!;
    return { fired: (view) => view.pose(id).x > end.x };
  },
});

/** The ground from the lip of the dip to the end of the jump. */
function course(run: number, drop: number, kick: number): Vec[] {
  const points: Vec[] = [{ x: DIP, y: DEPTH }, { x: run, y: -drop }];
  // Curve from the slope up to the jump in short straight pieces.
  for (const bend of [0, 0.5, 1]) {
    const last = points.at(-1)!, step = rotate({ x: LIP / 2, y: 0 }, bend * kick * DEG);
    points.push({ x: last.x + step.x, y: last.y + step.y });
  }
  return points;
}
