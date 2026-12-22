import { beforeAll, expect, test } from "vitest";
import { firstBell } from "../src/machines/first-bell.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { fingerprint } from "../src/sim/fingerprint.ts";

beforeAll(loadPhysics);

test("100 of 100 runs end in exactly the same state", () => {
  const seen = new Set(Array.from({ length: 100 }, () => fingerprint(firstBell)));
  expect(seen.size).toBe(1);
});
