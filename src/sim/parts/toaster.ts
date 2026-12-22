import { DEG, rotate, type Vec } from "../math.ts";
import { addLatch } from "./latch.ts";
import { box, definePart, type PartView } from "./types.ts";

export const SLOT = 0.5;
export const WALL = 0.08;
export const HEIGHT = 0.62;
const SLICE = 0.47;
const SHELF = 0.05;
const STROKE = 0.36;
/** The knob: where it starts, how far it goes down, and how wide it is. */
export const KNOB = { across: SLOT / 2 + WALL + 0.24, up: 0.32, down: 0.24, width: 0.36 };
/** Newtons of the electromagnet that holds the knob down while the toaster is on. */
const MAGNET = 9;
/** Newtons with which the strip bends away from its catch as it heats up, against a very stiff damper. */
const HEAT = 28;

/**
 * Bread on a sprung shelf, held down by a catch. Pressing the knob turns the
 * toaster on. The catch is a strip that bends as it warms, so the toast comes up
 * when it is ready and not before. Origin: bottom of the slot.
 */
export const toaster = definePart<"lean" | "spring">({
  name: "Toaster",
  dwell: 1.5,
  settings: {
    /** Degrees the toaster leans. */
    lean: { min: 0, max: 30, step: 2, initial: 16 },
    spring: { min: 60, max: 160, step: 10, initial: 100 },
  },
  trigger({ lean }) {
    const knob = rotate({ x: -KNOB.across, y: KNOB.up }, -lean * DEG);
    return {
      kind: "drop", zone: box(knob.x - KNOB.width / 2, knob.y + 0.065, knob.x + KNOB.width / 2, knob.y + 0.5),
      direction: { x: 0, y: -1 }, minEnergy: 0.3,
    };
  },
  output({ lean }) {
    const up = rotate({ x: 0, y: 1 }, -lean * DEG);
    return {
      mover: "toast",
      zone: box(up.x * HEIGHT - 0.3, up.y * HEIGHT - 0.1, up.x * HEIGHT + 0.4, HEIGHT + 0.6),
      striker: { x: 0, y: 0 },
      mass: 0.21,
      flies: true,
      // Up, sideways at the top of its arc if the toaster leans, and down again.
      directions: [up, ...(lean > 0 ? [{ x: 1, y: 0 }] : []), { x: 0, y: -1 }],
      energy: [1.5, 7],
    };
  },
  footprint: ({ lean }) => [
    box(-KNOB.across - KNOB.width / 2 - 0.05, -0.1, -SLOT / 2, KNOB.up + 0.25 + lean * 0.015),
    box(-SLOT / 2 - WALL - 0.05, -0.15 - lean * 0.005, SLOT / 2 + WALL + 0.05 + lean * 0.01, HEIGHT + 0.1),
  ],
  build(b, { lean, spring }) {
    const turn = -lean * DEG;
    const at = (x: number, y: number): Vec => rotate({ x, y }, turn);
    const up = at(0, 1);
    b.fixed("greased")
      .box(WALL, HEIGHT, at(-SLOT / 2 - WALL / 2, HEIGHT / 2), turn)
      .box(WALL, HEIGHT, at(SLOT / 2 + WALL / 2, HEIGHT / 2), turn);

    const shelfAt = at(0, SHELF);
    const shelf = b.body("shelf", shelfAt, { material: "greased" })
      .box(SLOT - 0.02, 0.06, undefined, turn)
      // A narrow tooth, because the strip has to lift its load a little to slip off it.
      .as("greased", "tooth").box(0.03, 0.06, undefined, turn);
    b.slider(shelf.id, shelfAt, up, [0, STROKE], { target: STROKE, stiffness: spring, damping: 0.4 });
    const strip = addLatch(b, { face: at(0, SHELF + 0.03), pull: 90 * DEG + turn, reach: 0.42, inside: 0.005, load: spring * STROKE, sluggish: 4 });

    const knobAt = at(-KNOB.across, KNOB.up);
    const knob = b.body("knob", knobAt, { material: "wood", layer: "mechanism" }).box(KNOB.width, 0.07, undefined, turn)
      // Padded, so that whatever lands stays put instead of bouncing into the slot.
      .as("felt").box(KNOB.width, 0.03, at(0, 0.05), turn);
    b.slider(knob.id, knobAt, up, [-KNOB.down, 0], { target: 0.1, stiffness: 12, damping: 0.5 });

    // In a leaning toaster the slice rests against the lower side of the slot.
    const toast = b.body("toast", at(lean > 0 ? (SLOT - SLICE) / 2 - 0.001 : 0, SHELF + 0.03 + SLICE / 2), { material: "toast" }).box(SLICE, SLICE, undefined, turn);
    const height = (p: Vec) => p.x * up.x + p.y * up.y;
    // Current flows while the knob is down and the shelf has not come up.
    const running = (view: PartView) =>
      height(view.pose(knob.id)) < KNOB.up - 0.7 * KNOB.down && height(view.pose(shelf.id)) < SHELF + 0.1;
    return {
      running,
      fired: (view) => height(view.pose(toast.id)) > HEIGHT + 0.05,
      forces(view) {
        const on = running(view);
        return [
          [knob.id, { x: up.x * (on ? -MAGNET : 0), y: up.y * (on ? -MAGNET : 0) }],
          [strip.id, { x: on ? -up.y * HEAT : 0, y: on ? up.x * HEAT : 0 }],
        ];
      },
    };
  },
});
