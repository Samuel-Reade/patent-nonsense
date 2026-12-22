import { beforeAll, describe, expect, test } from "vitest";
import { play } from "../src/inventor/checks.ts";
import { LEVEL_NAMES, LEVELS } from "../src/inventor/levels.ts";
import { BUNDLED } from "../src/machines/bundled.ts";
import { GOAL_TYPES } from "../src/sim/goals/index.ts";
import { PARTS } from "../src/sim/parts/index.ts";
import type { PartDef } from "../src/sim/parts/types.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { firedInOrder } from "../src/sim/run.ts";

beforeAll(loadPhysics);

// scripts/bundle-machines.ts puts these through every check before writing them down.
// This notices if a later change to the physics breaks one.
describe.each(GOAL_TYPES)("%s", (goal) => {
  test.each(LEVEL_NAMES)("%s", (level) => {
    const machine = BUNDLED[goal][level];
    const [fewest, most] = LEVELS[level].steps;
    expect(machine.goal.type).toBe(goal);
    expect(machine.parts.length).toBeGreaterThanOrEqual(fewest);
    expect(machine.parts.length).toBeLessThanOrEqual(most);
    for (const { type, settings } of machine.parts) {
      const def: PartDef = PARTS[type];
      for (const [key, value] of Object.entries(settings ?? {})) {
        expect(value, `${type} ${key}`).toBeGreaterThanOrEqual(def.settings[key]!.min);
        expect(value, `${type} ${key}`).toBeLessThanOrEqual(def.settings[key]!.max);
      }
    }
    const report = play(machine);
    expect(firedInOrder(report)).toBe(true);
  });
});
