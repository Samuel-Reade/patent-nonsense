import { beforeAll, describe, expect, test } from "vitest";
import { checkMachine, REQUIRED } from "../src/inventor/checks.ts";
import { firstBell } from "../src/machines/first-bell.ts";
import type { Machine, PartPlacement } from "../src/sim/machine.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { brokenAt } from "../src/sim/run.ts";

beforeAll(loadPhysics);

const failure = (machine: Machine) => {
  const verdict = checkMachine(machine);
  return verdict.ok ? "passed" : verdict.failed;
};
const replacePart = (index: number, change: Partial<PartPlacement>): Machine => ({
  ...firstBell, parts: firstBell.parts.map((p, i) => (i === index ? { ...p, ...change } : p)),
});

test("a good machine passes", () => {
  const verdict = checkMachine(firstBell);
  expect(verdict.ok && verdict.sturdy).toBeGreaterThanOrEqual(REQUIRED.sturdyPasses / REQUIRED.sturdyRuns);
});

test("a goal that was set off but never finished counts as broken", () => {
  const steps = [{ stirred: 1, cause: "start", fired: 2 }, { stirred: 2, cause: 0, fired: 3 }] as const;
  expect(brokenAt({ steps, goalCause: 1, reached: true })).toBeUndefined();
  expect(brokenAt({ steps, goalCause: 1, reached: false })).toBe(2);
});

describe("a bad machine is turned down", () => {
  test.each(firstBell.parts.map((p, i) => [p.type, i] as const))("with the %s moved out of reach, blaming the right step", (_, i) => {
    // The finger goes wherever the first part is, so without it the second step is the one that breaks.
    expect(checkMachine(replacePart(i, { x: 40 + i, y: 40 }))).toMatchObject({ ok: false, failed: "works", broke: Math.max(i, 1) });
  });

  test("with the goal moved out of reach", () => {
    expect(checkMachine({ ...firstBell, goal: { type: "bell", x: 40, y: 40 } })).toMatchObject({ ok: false, failed: "works", broke: firstBell.parts.length });
  });

  test("when a step is not needed", () => {
    // A second boot, struck by nothing, listed as a step.
    expect(failure({ ...firstBell, parts: [...firstBell.parts, { type: "boot", x: 40, y: 40 }] })).toBe("order");
  });

  test("when it goes off by itself", () => {
    // Dominoes on a slope steep enough to topple them.
    const verdict = failure({ parts: [{ type: "dominoes", x: 0, y: 0, tilt: -0.5, settings: { count: 12, spacing: 0.3 } }], goal: firstBell.goal });
    expect(verdict).not.toBe("passed");
  });

  test("when it is over too soon", () => {
    // Just the last step, which a finger can set off by itself.
    expect(failure({ parts: firstBell.parts.slice(-1), goal: firstBell.goal })).toBe("watchable");
  });
});
