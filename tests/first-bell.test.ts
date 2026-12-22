import { beforeAll, expect, test } from "vitest";
import { firstBell } from "../src/machines/first-bell.ts";
import { seconds } from "../src/sim/constants.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { firedInOrder, lastWorkingStep, runMachine } from "../src/sim/run.ts";
import { randomVariation } from "../src/sim/variation.ts";
import { watch } from "./helpers.ts";

beforeAll(loadPhysics);

test("rings the bell, with each step set off by the one before", () => {
  const report = runMachine(firstBell);
  expect(report.reached).toBe(true);
  expect(report.steps.map((s) => s.cause)).toEqual(firstBell.parts.map((_, i) => (i === 0 ? "start" : i - 1)));
  expect(report.goalCause).toBe(firstBell.parts.length - 1);
  expect(firedInOrder(report)).toBe(true);
  expect(seconds(report.goalTick!)).toBeGreaterThanOrEqual(8);
});

test("nothing moves for 10 seconds without the starting push", () => {
  const witness = watch(firstBell, { start: "none" }, 10);
  expect(witness.steps).toEqual(firstBell.parts.map(() => ({})));
  expect(witness.goalTick).toBeUndefined();
});

test.each(firstBell.parts.map((part, i) => [part.type, i] as const))("needs its %s", (_, without) => {
  const report = runMachine(firstBell, { without });
  expect(report.reached).toBe(false);
  expect(lastWorkingStep(report)).toBe(without - 1);
});

test("survives at least 19 of 20 small disturbances", () => {
  const works = Array.from({ length: 20 }, (_, seed) =>
    firedInOrder(runMachine(firstBell, { variation: randomVariation(seed) })));
  expect(works.filter(Boolean).length).toBeGreaterThanOrEqual(19);
});
