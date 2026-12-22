import type { Machine } from "../sim/machine.ts";

/**
 * The machine the page opens with. Invented by the inventor, picked by eye from
 * its Silly bell-ringers, and written out here so that it stays put while the
 * inventor changes.
 */
export const firstBell: Machine = {
  parts: [
    { type: "marble", x: 0, y: 0, settings: { run: 1.3, drop: 0.6, flights: 2 } },
    { type: "fan", x: -1.4, y: -2.14, flip: true, settings: { run: 2.4, power: 3.5 } },
    { type: "tire", x: -6.18, y: -2.87, flip: true, settings: { run: 3.6, drop: 0.9, kick: 30 } },
    { type: "seesaw", x: -10.71, y: -3.99, settings: { input: 0.65, throw: 1.15, sweep: 38, bend: 70 } },
    { type: "launcher", x: -8.42, y: -7.36, settings: { elevation: 69, stiffness: 260 } },
    { type: "dominoes", x: -4.48, y: -3.77, settings: { count: 5, spacing: 0.36 } },
    { type: "boot", x: -2.37, y: -4.34, settings: { leg: 1.5 } },
  ],
  goal: { type: "bell", x: -3.89, y: -4.82, flip: true },
};
