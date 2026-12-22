import { beforeAll, describe, expect, test } from "vitest";
import { checkMachine } from "../src/inventor/checks.ts";
import { boxesOverlap, outlinesTouch, placeBox } from "../src/inventor/geometry.ts";
import { invent, type Finalist, type Order } from "../src/inventor/invent.ts";
import { LEVELS, type LevelName } from "../src/inventor/levels.ts";
import { followers, proposePart, type Path } from "../src/inventor/propose.ts";
import { inventNow, Race, type Invention } from "../src/inventor/race.ts";
import type { GoalType } from "../src/sim/goals/index.ts";
import { createRandom } from "../src/sim/math.ts";
import { PARTS, PART_TYPES } from "../src/sim/parts/index.ts";
import { loadPhysics } from "../src/sim/physics.ts";

beforeAll(loadPhysics);

describe.each<[LevelName, GoalType, number]>([["sensible", "bell", 323], ["silly", "tea", 324], ["unreasonable", "plane", 328]])("a %s machine for the %s", (level, goal, seed) => {
  const order: Order = { goal, level, seed };
  let result: Invention;
  beforeAll(() => {
    result = inventNow(order, 2);
  });

  test("is the same every time for the same seed", () => {
    expect(inventNow(order, 2)).toEqual(result);
  });

  test("has the right number of steps", () => {
    const steps = result.winner?.machine.parts.length;
    expect(steps).toBeGreaterThanOrEqual(LEVELS[level].steps[0]);
    expect(steps).toBeLessThanOrEqual(LEVELS[level].steps[1]);
  });

  test("passes every check after being written down and read back", () => {
    expect(checkMachine(JSON.parse(JSON.stringify(result.winner!.machine))).ok).toBe(true);
  });
});

test("the search stops at its attempt limit", () => {
  const attempts = [...invent({ goal: "bell", level: "silly", seed: 1, maxAttempts: 5 })].filter((news) => news.tried).length;
  // A turn already under way is finished, and each turn is limited too.
  expect(attempts).toBeLessThan(30);
});

describe("a race between searches", () => {
  const machine = (total: number) => ({ score: { total } }) as Finalist;
  /** Each search's news, as [physics steps, score of the machine it found if it found one]. */
  const searches: (readonly [number, number?])[][] = [
    [[50], [100, 1], [130]],
    [[90], [115, 2], [125]],
    [[80], [119], [121, 3]],
  ];
  /** Runs a race hearing from the searches in the order given, for as long as anything matters. */
  function run(turns: readonly number[]) {
    const race = new Race(searches.length), left = searches.map((news) => [...news]);
    for (const family of turns) {
      if (race.over) break;
      const [spent, score] = left[family]!.shift()!;
      race.hear(family, { spent, ...(score && { finalist: machine(score) }) });
    }
    return race;
  }

  test("goes to the best machine found by the deadline, whoever is heard from first", () => {
    for (const turns of [[0, 1, 2, 0, 1, 2, 0, 1, 2], [2, 2, 2, 1, 1, 1, 0, 0, 0], [0, 0, 0, 1, 1, 1, 2, 2, 2]]) {
      const race = run(turns);
      expect(race.over).toBe(true);
      expect(race.winner?.score.total).toBe(2);
    }
  });

  test("goes on while a slower search could still win", () => {
    expect(run([0, 0, 0, 1]).over).toBe(false);
  });

  test("ends without a winner if every search comes to nothing", () => {
    const race = new Race(2);
    race.end(0);
    expect(race.over).toBe(false);
    race.end(1);
    expect(race.over).toBe(true);
    expect(race.winner).toBeUndefined();
  });
});

test("every part can be set off by another, and can set another off", () => {
  for (const type of PART_TYPES) {
    expect(followers(type).length, type).toBeGreaterThan(0);
    expect(PART_TYPES.some((t) => followers(t).includes(type)), type).toBe(true);
  }
});

test("only something heavy enough can follow into the bucket", () => {
  expect(followers("marble")).toContain("bucket");
  expect(followers("seesaw")).not.toContain("bucket");
  expect(PARTS.seesaw.output({ throw: 1, sweep: 34, bend: 62 }).mass).toBeLessThan(PARTS.bucket.trigger({ travel: 1, counterweight: 0.8 }).minMass!);
});

test("a thrown thing is only met where it goes even when the machine is disturbed", () => {
  const falling = (tick: number, spread: number) => ({ tick, at: { x: 0, y: -tick / 100 }, velocity: { x: 0, y: -5 }, energy: 5, spread });
  const path = (...spreads: number[]): Path => ({ points: spreads.map((s, i) => falling(i, s)), flies: true, mass: 1 });
  const random = createRandom(1);
  for (let i = 0; i < 20; i++) expect(proposePart("mousetrap", path(2, 0.01, 2), random)?.due).toBe(1);
  expect(proposePart("mousetrap", path(2, 2), random)).toBeUndefined();
});

describe("shapes", () => {
  const unit = { min: { x: 0, y: 0 }, max: { x: 2, y: 1 } };
  test("a box is mirrored about its origin", () => {
    expect(placeBox(unit, { x: 5, y: 1 })).toEqual({ min: { x: 5, y: 1 }, max: { x: 7, y: 2 } });
    expect(placeBox(unit, { x: 5, y: 1, flip: true })).toEqual({ min: { x: 3, y: 1 }, max: { x: 5, y: 2 } });
  });
  test("boxes and outlines closer than the margin count as touching", () => {
    const next = placeBox(unit, { x: 2.04, y: 0 });
    expect(boxesOverlap(unit, next)).toBe(false);
    expect(boxesOverlap(unit, next, 0.05)).toBe(true);
    const ball = (x: number) => ({ points: [{ x, y: 0 }], radius: 0.5 });
    const wall = { points: [{ x: 0, y: -1 }, { x: 0, y: 1 }], radius: 0 };
    expect(outlinesTouch(ball(0.52), wall, 0)).toBe(false);
    expect(outlinesTouch(ball(0.52), wall, 0.05)).toBe(true);
    expect(outlinesTouch(ball(0.4), ball(1.5), 0)).toBe(false);
  });
});
