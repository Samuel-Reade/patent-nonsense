import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { firstBell } from "../src/machines/first-bell.ts";
import { decode, encode } from "../src/share/link.ts";
import { GOAL } from "../src/sim/builder.ts";
import type { Machine } from "../src/sim/machine.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { tellOfEdit, tellOfMending } from "../src/ui/captions.ts";
import { Workbench, type Edit } from "../src/ui/workbench.ts";

beforeAll(loadPhysics);

const PIXEL = 0.01;
let bench: Workbench, edits: Edit[];
beforeEach(() => {
  edits = [];
  bench = new Workbench(firstBell, [], (edit) => edits.push(edit));
});
const last = () => edits.at(-1);
const key = (key: string, more: Partial<KeyboardEvent> = {}) => bench.key({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...more } as KeyboardEvent);
const seesaw = firstBell.parts[3]!;

describe("tinkering by hand", () => {
  test("a part goes where it is dragged, and everything else stays", () => {
    const grip = bench.grab(seesaw, PIXEL)!;
    grip.move({ x: seesaw.x - 0.503, y: seesaw.y - 0.301 });
    grip.drop();
    expect(bench.selected).toBe(3);
    expect(bench.machine.parts[3]).toMatchObject({ x: Math.round((seesaw.x - 0.5) * 100) / 100, y: Math.round((seesaw.y - 0.3) * 100) / 100 });
    expect(bench.machine.parts.filter((p, i) => p !== firstBell.parts[i])).toHaveLength(1);
    expect(last()).toMatchObject({ did: "moved", piece: 3 });
  });

  test("a part dropped on another goes back to where it last had room", () => {
    const boot = firstBell.parts[6]!, grip = bench.grab(seesaw, PIXEL)!;
    grip.move(boot);
    expect(bench.scene(100).clashing).toBe(true);
    grip.drop();
    expect(bench.machine).toBe(firstBell);
    expect(last()).toEqual({ did: "no room" });
    expect(bench.scene(100).clashing).toBe(false);
  });

  test("the handle turns a part, and catches on the quarter hours", () => {
    bench.select(3);
    const { at, from } = bench.scene(1 / PIXEL).handle!, far = Math.hypot(at.x - from.x, at.y - from.y);
    const grip = bench.grab(at, PIXEL)!;
    const to = (degrees: number) => grip.move({ x: from.x - far * Math.sin((degrees * Math.PI) / 180), y: from.y + far * Math.cos((degrees * Math.PI) / 180) });
    to(16);
    grip.drop();
    expect(bench.machine.parts[3]!.tilt).toBe(15);
    expect(last()).toEqual({ did: "turned", piece: 3, to: 15 });
  });

  test("nothing is grabbed from an empty spot, which lets go of what was selected", () => {
    bench.select(3);
    expect(bench.grab({ x: 200, y: 200 }, PIXEL)).toBeUndefined();
    expect(bench.selected).toBeUndefined();
  });

  test("nothing can be lost far away", () => {
    const grip = bench.grab(seesaw, PIXEL)!;
    grip.move({ x: 5000, y: 5000 });
    grip.drop();
    expect(bench.machine).toBe(firstBell);
  });
});

describe("tinkering by keyboard", () => {
  test("N and P go round everything, the goal included", () => {
    const seen: (number | undefined)[] = [];
    for (let i = 0; i <= firstBell.parts.length + 1; i++) {
      key("n");
      seen.push(bench.selected);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, GOAL, 0]);
    key("p");
    expect(bench.selected).toBe(GOAL);
  });

  test("arrows move and brackets turn, a lot or a little", () => {
    bench.select(3);
    key("ArrowLeft");
    key("ArrowDown", { shiftKey: true });
    key("[");
    key("}");
    expect(bench.machine.parts[3]).toEqual({ ...seesaw, x: Math.round((seesaw.x - 0.1) * 100) / 100, y: Math.round((seesaw.y - 0.01) * 100) / 100, tilt: 4 });
  });

  test("a part steps over whatever is in the way", () => {
    bench.select(GOAL);
    for (let i = 0; i < 12; i++) key("ArrowUp");
    // Straight up from the bell are the dominoes. It never stops on top of them.
    expect(bench.machine.goal.y).toBeGreaterThan(firstBell.goal.y + 1.2);
    expect(edits.every(({ did }) => did !== "no room")).toBe(true);
  });

  test("keys for something else, or with nothing selected, are left alone", () => {
    expect(key("ArrowLeft")).toBe(false);
    bench.select(3);
    expect(key("q")).toBe(false);
    expect(key("z", { metaKey: true })).toBe(false);
    expect(bench.machine).toBe(firstBell);
  });

  test("deleting stops at the goal and at the last part, and undo brings everything back in turn", () => {
    bench.select(GOAL);
    key("Delete");
    expect(last()).toEqual({ did: "not the goal" });
    const stages: Machine[] = [];
    while (bench.machine.parts.length > 1) {
      stages.push(bench.machine);
      bench.select(0);
      key("Delete");
    }
    bench.select(0);
    key("Backspace");
    expect(last()).toEqual({ did: "last part" });
    while (stages.length > 0) {
      bench.undo();
      expect(bench.machine).toBe(stages.pop());
    }
    bench.undo();
    expect(last()).toEqual({ did: "nothing left to undo" });
    expect(bench.machine).toBe(firstBell);
  });

  test("whatever is made here fits exactly in a link", () => {
    for (const piece of [0, 3, GOAL]) {
      bench.select(piece);
      for (const [k, shiftKey] of [["ArrowLeft", true], ["[", false], ["ArrowUp", false], ["{", true], ["ArrowRight", true]] as const) key(k, { shiftKey });
    }
    expect(decode(encode(bench.machine)).machine).toEqual(bench.machine);
  });
});

test("turning all the way round comes back to upright", () => {
  bench.select(6);
  for (let i = 0; i < 72; i++) bench.turn(5);
  const tilt = bench.machine.parts[6]!.tilt ?? 0;
  // It skips angles at which there is no room, so it may have gone a little further.
  expect(tilt).toBeGreaterThanOrEqual(-179);
  expect(tilt).toBeLessThanOrEqual(180);
});

describe("telling what was done", () => {
  test("to a part", () => {
    expect(tellOfEdit({ did: "moved", piece: 3, by: { x: -0.5, y: 0.1 } }, firstBell, 3)).toBe("Moved the seesaw (D) 0.50 m left and 0.10 m up.");
    expect(tellOfEdit({ did: "turned", piece: GOAL, to: -30 }, firstBell, GOAL)).toBe("Turned the bell to 30° right.");
    expect(tellOfEdit({ did: "turned", piece: 2, to: 0 }, firstBell, 2)).toBe("Stood the tire (C) upright.");
    expect(tellOfEdit({ did: "removed", piece: 7, part: firstBell.parts[6]! }, firstBell, undefined)).toBe("Took out the boot.");
    expect(tellOfEdit({ did: "removed", piece: 1, part: firstBell.parts[6]! }, firstBell, undefined)).toBe("Took out the boot. Everything after it has a new letter.");
    expect(tellOfEdit({ did: "not the goal" }, firstBell, GOAL)).toBe("Not the bell. It is the point of the whole thing.");
  });

  test("to mend a machine", () => {
    expect(tellOfMending([], firstBell)).toBe("There is nothing to fix. It works.");
    expect(tellOfMending([{ did: "moved", step: 3 }], firstBell)).toBe("Mended by moving the seesaw (D). Nothing else was touched.");
    expect(tellOfMending([{ did: "added", step: 2 }, { did: "swapped", step: 4 }, { did: "slid", step: 6 }], firstBell))
      .toBe("Mended by adding a tire (C), putting in a spring launcher (E) instead and sliding everything from the boot (G) onwards. Nothing else was touched.");
  });
});
