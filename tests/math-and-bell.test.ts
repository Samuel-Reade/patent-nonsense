import { beforeAll, expect, test } from "vitest";
import { createRandom, sincos } from "../src/sim/math.ts";
import type { Machine } from "../src/sim/machine.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { watch } from "./helpers.ts";

beforeAll(loadPhysics);

test("sincos agrees with Math to within a few bits", () => {
  for (let a = -20; a <= 20; a += 0.037) {
    const { sin, cos } = sincos(a);
    expect(Math.abs(sin - Math.sin(a))).toBeLessThan(1e-14);
    expect(Math.abs(cos - Math.cos(a))).toBeLessThan(1e-14);
  }
});

test("the seeded random source repeats itself and spreads evenly", () => {
  const a = createRandom(7), b = createRandom(7);
  const draws = Array.from({ length: 10_000 }, a);
  expect(draws.slice(0, 50)).toEqual(Array.from({ length: 50 }, b));
  expect(draws.reduce((x, y) => x + y) / draws.length).toBeCloseTo(0.5, 1);
});

const justBell: Machine = { parts: [], goal: { type: "bell", x: 0, y: 0 } };
const marble = { mass: 0.57, radius: 0.15 };

test("the bell rings when struck", () => {
  const start = { from: { x: -0.6, y: -0.4 }, velocity: { x: 1.5, y: 0 }, ...marble };
  expect(watch(justBell, { start }, 2).goalTick).toBeDefined();
});

test("the bell does not ring from a nudge, or by itself", () => {
  const nudge = { from: { x: -0.48, y: -0.45 }, velocity: { x: 0.2, y: 0 }, ...marble };
  expect(watch(justBell, { start: nudge }, 2).goalTick).toBeUndefined();
  expect(watch(justBell, { start: "none" }, 10).goalTick).toBeUndefined();
});
