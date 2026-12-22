import { beforeAll, describe, expect, test } from "vitest";
import { BUNDLED } from "../src/machines/bundled.ts";
import { firstBell } from "../src/machines/first-bell.ts";
import { decode, encode, GOALS_V1, LIMITS, LinkError, PARTS_V1 } from "../src/share/link.ts";
import { fingerprint } from "../src/sim/fingerprint.ts";
import { GOAL_TYPES } from "../src/sim/goals/index.ts";
import type { Machine } from "../src/sim/machine.ts";
import { createRandom } from "../src/sim/math.ts";
import { PART_TYPES, PARTS } from "../src/sim/parts/index.ts";
import type { PartDef } from "../src/sim/parts/types.ts";
import { loadPhysics } from "../src/sim/physics.ts";
import { plain } from "./helpers.ts";

beforeAll(loadPhysics);

const machines: [string, Machine][] = [["the opening machine", firstBell], ...GOAL_TYPES.flatMap((goal) =>
  Object.entries(BUNDLED[goal]).map(([level, machine]): [string, Machine] => [`${goal} ${level}`, machine]))];
const why = (text: string) => {
  try {
    decode(text);
    return "fine";
  } catch (error) {
    if (!(error instanceof LinkError)) throw error;
    return error.why;
  }
};

describe("a machine sent as a link", () => {
  test.each(machines)("comes back exactly as it was: %s", (_, machine) => {
    const link = encode(machine), { machine: back, samePhysics } = decode(link);
    expect(plain(back)).toEqual(plain(machine));
    expect(samePhysics).toBe(true);
    expect(link).toMatch(/^[\w-]+$/);
    expect(link.length).toBeLessThan(200);
    expect(encode(back)).toBe(link);
  });

  test("does exactly the same thing", () => {
    for (const machine of [firstBell, BUNDLED.tea.unreasonable]) expect(fingerprint(decode(encode(machine)).machine)).toBe(fingerprint(machine));
  });

  test("keeps parts that have been turned", () => {
    for (const tilt of [-179, -30, -1, 1, 45, 180]) {
      const machine = { ...firstBell, parts: firstBell.parts.map((p, i) => (i === 2 ? { ...p, tilt } : p)), goal: { ...firstBell.goal, tilt } };
      expect(plain(decode(encode(machine)).machine)).toEqual(plain(machine));
    }
  });
});

test("version 1 of the format still covers every part, setting and goal there is", () => {
  // If this fails, a part has changed since links were first made. Old links need the old numbers: add a new version.
  expect(PARTS_V1.map(([type]) => type).sort()).toEqual([...PART_TYPES].sort());
  expect([...GOALS_V1].sort()).toEqual([...GOAL_TYPES].sort());
  for (const [type, steps] of PARTS_V1) {
    const { settings }: PartDef = PARTS[type];
    expect(steps.map(([key]) => key).sort(), type).toEqual(Object.keys(settings).sort());
    for (const [key, min, step, most] of steps) {
      expect({ min, step, most }, `${type} ${key}`).toEqual({ min: settings[key]!.min, step: settings[key]!.step, most: Math.round((settings[key]!.max - min) / step) });
    }
  }
});

test("a link made today can be read for good", () => {
  // Written down on 2026-12-22. Never change this text: links like it are out in the world.
  const { machine } = decode("AQEHAQAAAQQBR5cCqwMEAkq7B5EBCgMGAokH3wECBQgJBcoDoQUTEgCUBs4FAQUDpgNxDkCvAl91KQ");
  expect(machine.parts.map((p) => p.type)).toEqual(["marble", "fan", "tire", "seesaw", "launcher", "dominoes", "boot"]);
  expect(machine.goal.type).toBe("bell");
  expect(plain(machine)).toEqual(plain(firstBell));
});

describe("links from strangers", () => {
  const good = encode(BUNDLED.bell.silly);
  /** Puts a correct checksum on any bytes, as someone up to no good would. */
  const seal = (bytes: readonly number[]) => {
    let a = 1, b = 0;
    for (const byte of bytes) b = (b + (a = (a + byte) % 255)) % 255;
    return btoa(String.fromCharCode(...bytes, a, b)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  };
  const opened = [...atob(good.replaceAll("-", "+").replaceAll("_", "/"))].map((c) => c.charCodeAt(0)).slice(0, -2);

  test("that are cut short, mistyped or nonsense are turned down", () => {
    for (const text of ["", " ", "hello", "<script>", "%00", good.slice(0, -1), good.slice(0, 20), `${good}A`, good.replace(/.$/, "!"), "é".repeat(20)]) expect(why(text), text).toBe("damaged");
    expect(why("A".repeat(LIMITS.characters + 1))).toBe("too big");
  });

  test("from a later version of the site are told apart", () => {
    expect(why(seal([2, ...opened.slice(1)]))).toBe("newer");
    expect(decode(seal([opened[0]!, 99, ...opened.slice(2)])).samePhysics).toBe(false);
  });

  test("cannot ask for too many parts, or for parts too far away", () => {
    expect(why(seal([1, 1, 200, ...opened.slice(3)]))).toBe("too big");
    expect(why(seal([1, 1, 0]))).toBe("damaged");
    // A boot, and then a bell some kilometres off.
    expect(why(seal([1, 1, 1, 3, 0, 0, 0, 0, 0xff, 0xff, 0x0f, 0]))).toBe("too big");
  });

  test("never get anything through but a proper machine, however they are tampered with", () => {
    const random = createRandom(5), any = (n: number) => Math.floor(random() * n);
    let through = 0;
    for (let i = 0; i < 20_000; i++) {
      const bytes = i % 2 ? [...opened] : [1, 1, any(LIMITS.parts + 2), ...Array.from({ length: any(80) }, () => any(256))];
      if (i % 2) for (let j = any(3) + 1; j > 0; j--) bytes[any(bytes.length)] = any(256);
      const text = seal(bytes);
      if (why(text) !== "fine") continue;
      through++;
      const { machine } = decode(text);
      expect(machine.parts.length).toBeLessThanOrEqual(LIMITS.parts);
      const [first] = machine.parts;
      for (const p of [...machine.parts, machine.goal]) {
        expect(Math.max(Math.abs(p.x - first!.x), Math.abs(p.y - first!.y))).toBeLessThanOrEqual(LIMITS.reach);
        expect(Math.abs(p.tilt ?? 0)).toBeLessThanOrEqual(180);
      }
      for (const { type, settings } of machine.parts) {
        const def: PartDef = PARTS[type];
        for (const [key, s] of Object.entries(def.settings)) {
          expect(settings![key]).toBeGreaterThanOrEqual(s.min);
          expect(settings![key]).toBeLessThanOrEqual(s.max);
        }
      }
      expect(plain(decode(encode(machine)).machine)).toEqual(plain(machine));
    }
    expect(through).toBeGreaterThan(100);
  });
});
