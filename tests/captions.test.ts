import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { BUNDLED } from "../src/machines/bundled.ts";
import { firstBell } from "../src/machines/first-bell.ts";
import { GOAL } from "../src/sim/builder.ts";
import { seconds } from "../src/sim/constants.ts";
import { GOAL_TYPES } from "../src/sim/goals/index.ts";
import type { Machine } from "../src/sim/machine.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { brokenAt, resultOf, runMachine, type RunReport } from "../src/sim/run.ts";
import { Announcer } from "../src/ui/announcer.ts";
import { Narrator } from "../src/ui/captions.ts";

beforeAll(loadPhysics);

/** Tells a whole run and returns every caption along the way. */
function story(machine: Machine, report: RunReport): string[] {
  const narrator = new Narrator(machine);
  const events = [...report.steps.map((s, part) => ({ part, ...s })), { part: GOAL, stirred: report.contacts.length ? report.goalTick : undefined, cause: report.goalCause }]
    .filter((e) => e.stirred !== undefined && e.cause !== undefined).sort((a, b) => a.stirred! - b.stirred!);
  const told = events.map((e) => narrator.tell({ kind: "stirred", part: e.part, cause: e.cause! }, seconds(e.stirred!)));
  told.push(narrator.tell({ kind: report.reached ? "reached" : "failed", report }, 60));
  return told;
}

describe("captions", () => {
  test("grow while one thing leads straight to another, and start afresh otherwise", () => {
    const narrator = new Narrator(firstBell);
    expect(narrator.text).toBe("Seven steps, every one of them necessary.");
    expect(narrator.tell({ kind: "stirred", part: 0, cause: "start" }, 0)).toBe("A helpful finger sets off marble (A).");
    expect(narrator.tell({ kind: "stirred", part: 1, cause: 0 }, 1)).toMatch(/^A helpful finger sets off marble \(A\), which .+ fan \(B\)\.$/);
    // Two clauses are enough for anybody.
    expect(narrator.tell({ kind: "stirred", part: 2, cause: 1 }, 2)).toMatch(/^Fan \(B\) .+ tire \(C\)\.$/);
    // By now the last sentence has been read.
    expect(narrator.tell({ kind: "stirred", part: 3, cause: 2 }, 9)).toMatch(/^Tire \(C\) .+ seesaw \(D\)\.$/);
  });

  test("do not carry on a sentence after an aside", () => {
    const narrator = new Narrator(firstBell);
    narrator.tell({ kind: "stirred", part: 1, cause: 0 }, 0);
    narrator.tell({ kind: "switched on", part: 1 }, 0.1);
    expect(narrator.tell({ kind: "stirred", part: 2, cause: 1 }, 0.5)).toMatch(/^Fan \(B\) /);
  });

  test.each(GOAL_TYPES)("tell what really set off what: %s", (goal) => {
    for (const machine of Object.values(BUNDLED[goal])) {
      const report = runMachine(machine), told = story(machine, report);
      machine.parts.forEach((_, i) => {
        const letter = String.fromCharCode(65 + i), next = String.fromCharCode(66 + i);
        if (i + 1 < machine.parts.length) expect(told.some((t) => new RegExp(`\\(${letter}\\)[^()]*\\(${next}\\)`).test(t)), `${letter} then ${next}`).toBe(true);
      });
      expect(new Set(told).size).toBe(told.length);
    }
  });

  test("say where a broken machine stopped, and why", () => {
    for (let gone = 0; gone < firstBell.parts.length; gone++) {
      const machine = { ...firstBell, parts: firstBell.parts.map((p, i) => (i === gone ? { ...p, x: p.x - 300 } : p)) };
      const report = runMachine(machine), text = story(machine, report).at(-1)!;
      expect(report.reached).toBe(false);
      // The finger finds the first part wherever it is, so what goes wrong then is the second.
      const broken = Math.max(1, gone);
      expect(brokenAt(report)).toBe(broken);
      expect(text).toContain("missed");
      expect(text).toContain(`(${String.fromCharCode(65 + broken)}). The chain stops there.`);
    }
  });

  test("do not call it a success when a part was left out, or set off by the wrong one", () => {
    const beside = (by: number) => ({ ...firstBell, parts: firstBell.parts.map((p, i) => (i === 3 ? { ...p, x: Math.round((p.x - by) * 100) / 100 } : p)) });
    // Really run. The tire gets past the seesaw and lands on the launcher by itself.
    const skipped = runMachine(beside(1.2)), pushed = runMachine(beside(1));
    expect([skipped.reached, pushed.reached]).toEqual([true, true]);
    expect([resultOf(skipped), resultOf(pushed), resultOf(runMachine(firstBell)), resultOf(runMachine(beside(3)))]).toEqual(["some other way", "some other way", "as drawn", "not at all"]);
    expect(story(beside(1.2), skipped).at(-1)).toMatch(/ The job gets done, but seesaw \(D\) had no part in it\.$/);
    expect(story(beside(1), pushed).at(-1)).toMatch(/ The job gets done, but seesaw \(D\) never did its part\.$/);
    const steps = firstBell.parts.map((_, i) => ({ stirred: i, cause: i === 0 ? "start" as const : i === 4 ? 2 : i - 1, fired: i }));
    expect(new Narrator(firstBell).tell({ kind: "reached", report: { steps, goalCause: 6, reached: true } }, 0))
      .toMatch(/ The job gets done, but out of order: tire \(C\) set off spring launcher \(E\)\.$/);
  });

  test("own up when something goes off by itself or out of turn", () => {
    const steps = [{ stirred: 1, cause: "start", fired: 5 }, { stirred: 3, cause: 3, fired: 9 }, ...firstBell.parts.slice(2).map(() => ({ stirred: undefined, cause: undefined, fired: undefined }))] as const;
    expect(new Narrator(firstBell).tell({ kind: "failed", report: { steps, goalCause: undefined, reached: false } }, 0))
      .toBe("Fan (B) was set off out of turn by seesaw (D). That does not count.");
    expect(new Narrator(firstBell).tell({ kind: "stirred", part: 4, cause: "nothing" }, 0)).toBe("Spring launcher (E) goes off by itself, which it should not.");
  });
});

describe("reading aloud", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  test("keeps a steady pace, however fast things happen", () => {
    const said: [number, string][] = [], announcer = new Announcer((text) => said.push([Date.now(), text]), 1000);
    vi.setSystemTime(0);
    for (const text of ["one", "two", "three"]) announcer.add(text);
    vi.advanceTimersByTime(5000);
    expect(said.map(([, text]) => text)).toEqual(["one", "two", "three"]);
    expect(said[1]![0] - said[0]![0]).toBeGreaterThanOrEqual(1000);
    expect(said[2]![0] - said[1]![0]).toBeGreaterThanOrEqual(1000);
  });

  test("replaces a sentence that has grown, and always gets to the end", () => {
    const said: string[] = [], announcer = new Announcer((text) => said.push(text), 1000);
    announcer.add("A hits B.");
    vi.advanceTimersByTime(1);
    announcer.add("C hits D.");
    announcer.add("C hits D, which hits E.", true);
    for (const text of ["F.", "G.", "H.", "The bell rings."]) announcer.add(text);
    vi.advanceTimersByTime(20_000);
    expect(said[0]).toBe("A hits B.");
    expect(said).not.toContain("C hits D.");
    expect(said.at(-1)).toBe("The bell rings.");
  });
});
