import type { BodyId, PartBuilder } from "../builder.ts";
import type { Vec } from "../math.ts";
import { box, definePart, type Pop } from "./types.ts";

export const WEIGHT = 0.1;
/** How far the weight has dropped once it is certainly on its way. */
const FALL = 0.3;
/** The pin: how far its tip stands off, how far it can travel, and how long it is. */
export const GAP = 0.08;
const TRAVEL = 0.22;
const PIN = 0.42;
const PLATE = 0.44;
/** How hard the pin has to press, in newtons, to burst a balloon. */
const BURST = 5;

/**
 * A balloon holding up a weight, pressed against two pegs. A knock on the plate
 * drives a pin into it, and the weight drops. Origin: middle of the balloon.
 */
export const balloon = definePart<"string">({
  name: "Balloon and pin",
  settings: { string: { min: 0.3, max: 1.2, step: 0.1, initial: 0.6 } },
  trigger: () => pinTrigger(RADIUS),
  output: ({ string }) => ({
    mover: "weight",
    zone: box(-0.3, -RADIUS - string - 0.9, 0.3, -RADIUS - string - 0.2),
    striker: { x: 0, y: 0 },
    mass: 0.56,
    flies: true,
    directions: [{ x: 0, y: -1 }],
    energy: [1.4, 2.2],
  }),
  footprint: ({ string }) => [
    box(-RADIUS - GAP - PIN - 0.1, -0.3, 0, 0.3),
    box(-RADIUS - 0.05, -RADIUS - string - 2 * WEIGHT - FALL - 0.05, RADIUS + 0.15, RADIUS + 0.15),
  ],
  build(b, { string }) {
    const { skin, pops } = addBalloonAndPin(b, RADIUS, 0.15);
    const start = -RADIUS - string - WEIGHT;
    const weight = b.body("weight", { x: 0, y: start }, { material: "iron", fast: true }).ball(WEIGHT);
    b.tie(skin, { x: 0, y: -RADIUS }, weight.id, { x: 0, y: WEIGHT }, string);
    return { pops, fired: (view) => view.pose(weight.id).y < start - FALL };
  },
});

export const RADIUS = 0.35;

export const pinTrigger = (radius: number) => {
  const plate = -radius - GAP - PIN;
  return { kind: "push", zone: box(plate - 0.35, -PLATE / 2, plate, PLATE / 2), direction: { x: 1, y: 0 }, minEnergy: 0.7 } as const;
};

/** A helium balloon trapped under two pegs and against a post, with a sprung pin aimed at it. */
export function addBalloonAndPin(b: PartBuilder, radius: number, mass: number): { skin: BodyId; pops: Pop } {
  const peg: Vec = { x: radius * 0.6, y: radius * 0.8 };
  const out = 1 + 0.05 / radius;
  b.fixed().ball(0.05, { x: peg.x * out, y: peg.y * out }).ball(0.05, { x: -peg.x * out, y: peg.y * out })
    .box(0.05, 0.3, { x: radius + 0.03, y: 0 });
  // Helium: the balloon falls upwards, hard enough to lift about 0.9 kg.
  const { id: skin } = b.body("balloon", { x: 0, y: 0 }, { material: "latex", gravity: -9 / (mass * 9.81) })
    .ball(radius, undefined, mass);
  const plate = { x: -radius - GAP - PIN + 0.03, y: 0 };
  const { id: point } = b.body("pin", plate, { material: "steel" })
    .box(0.06, PLATE).box(PIN - 0.03, 0.03, { x: PIN / 2 - 0.015, y: 0 });
  b.slider(point, plate, { x: 1, y: 0 }, [0, TRAVEL], { target: -0.05, stiffness: 15, damping: 0.5 });
  return { skin, pops: { skin, point, newtons: BURST } };
}
