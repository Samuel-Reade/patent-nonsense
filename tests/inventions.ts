import { beforeAll, describe, expect, test } from "vitest";
import { checkMachine } from "../src/inventor/checks.ts";
import type { Order } from "../src/inventor/invent.ts";
import { LEVELS } from "../src/inventor/levels.ts";
import { inventNow, type Invention } from "../src/inventor/race.ts";
import { loadPhysics } from "../src/sim/physics.ts";

/** Tests one invention. These are the slowest tests there are, so each has a file of its own, to run beside the others. */
export function testInvention(order: Order): void {
  describe(`a ${order.level} machine for the ${order.goal}`, () => {
    let result: Invention;
    beforeAll(async () => {
      await loadPhysics();
      result = inventNow(order, 2);
    });

    test("is the same every time for the same seed", () => {
      expect(inventNow(order, 2)).toEqual(result);
    });

    test("has the right number of steps", () => {
      const steps = result.winner?.machine.parts.length;
      expect(steps).toBeGreaterThanOrEqual(LEVELS[order.level].steps[0]);
      expect(steps).toBeLessThanOrEqual(LEVELS[order.level].steps[1]);
    });

    test("passes every check after being written down and read back", () => {
      expect(checkMachine(JSON.parse(JSON.stringify(result.winner!.machine))).ok).toBe(true);
    });
  });
}
