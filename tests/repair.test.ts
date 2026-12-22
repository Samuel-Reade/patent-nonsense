import { beforeAll, describe, expect, test } from "vitest";
import { checkMachine, play } from "../src/inventor/checks.ts";
import { openGap, tryFilling } from "../src/inventor/gap.ts";
import { mend, type Mended } from "../src/inventor/repair.ts";
import { BUNDLED } from "../src/machines/bundled.ts";
import { firstBell } from "../src/machines/first-bell.ts";
import { decode, encode } from "../src/share/link.ts";
import type { Machine } from "../src/sim/machine.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { brokenAt } from "../src/sim/run.ts";
import { plain } from "./helpers.ts";

beforeAll(loadPhysics);

function mendNow(machine: Machine): Mended | undefined {
  const mending = mend(machine);
  let next = mending.next();
  while (!next.done) next = mending.next();
  return next.value;
}
const works = (machine: Machine) => brokenAt(play(machine)) === undefined;
const moved = (machine: Machine, step: number, x: number, y: number): Machine =>
  ({ ...machine, parts: machine.parts.map((p, i) => (i === step ? { ...p, x: Math.round((p.x + x) * 100) / 100, y: Math.round((p.y + y) * 100) / 100 } : p)) });
const without = (machine: Machine, step: number): Machine => ({ ...machine, parts: machine.parts.filter((_, i) => i !== step) });
/** Things in both machines, each just where it was. */
const kept = (a: Machine, b: Machine) => {
  const there = new Set([...b.parts, b.goal].map((p) => JSON.stringify(p)));
  return [...a.parts, a.goal].filter((p) => there.has(JSON.stringify(p))).length;
};

describe("mending", () => {
  test("leaves a machine that works alone", () => {
    const mended = mendNow(firstBell);
    expect(mended?.changes).toEqual([]);
    expect(mended?.machine).toBe(firstBell);
  });

  test.each([
    ["the seesaw moved", moved(firstBell, 3, 0.6, 0.4)],
    ["the dominoes gone", without(firstBell, 5)],
    ["the last part gone", without(BUNDLED.tea.sensible, BUNDLED.tea.sensible.parts.length - 1)],
    ["the goal moved", { ...firstBell, goal: { ...firstBell.goal, x: firstBell.goal.x - 1.5, y: firstBell.goal.y + 0.3 } }],
  ] satisfies [string, Machine][])("%s: one change, every check passed, and nothing else touched", (_, broken) => {
    expect(works(broken)).toBe(false);
    const mended = mendNow(broken)!;
    expect(mended.changes).toHaveLength(1);
    expect(checkMachine(mended.machine, { anyLength: true }).ok).toBe(true);
    const [{ did } = { did: "slid" }] = mended.changes;
    // Something added leaves everything else as it was. Anything else costs the one thing.
    expect(kept(broken, mended.machine)).toBe(broken.parts.length + 1 - (did === "added" ? 0 : 1));
    // It has to fit in a link, exactly.
    expect(decode(encode(mended.machine)).machine).toEqual(plain(mended.machine));
  });

  test("is the same every time", () => {
    const broken = moved(firstBell, 3, 0.6, 0.4);
    expect(mendNow(broken)).toEqual(mendNow(broken));
  });
});

describe("a gap", () => {
  test("filled with what was there before works as before", () => {
    for (let i = 0; i <= firstBell.parts.length; i++) {
      const gap = openGap(firstBell.parts, firstBell.goal, i)!;
      expect(tryFilling(gap, firstBell.parts[i] ?? firstBell.goal).how, `step ${i + 1}`).toBe("works");
    }
  });

  test("cannot be opened where the chain never gets to", () => {
    const broken = moved(firstBell, 2, -30, 0);
    expect(openGap(broken.parts, broken.goal, 2)).toBeDefined();
    expect(openGap(broken.parts, broken.goal, 4)).toBeUndefined();
  });

  test("has no room for something on top of something else", () => {
    const gap = openGap(firstBell.parts, firstBell.goal, 3)!, tire = firstBell.parts[2]!;
    expect(tryFilling(gap, { ...firstBell.parts[3]!, x: tire.x, y: tire.y }).how).toBe("crowded");
  });
});
