import type { LevelName } from "../inventor/levels.ts";
import type { GoalType } from "../sim/goals/index.ts";
import type { Machine } from "../sim/machine.ts";
import machines from "./bundled.json";

/** Machines invented in advance, one for each goal and level, picked by scripts/bundle-machines.ts. */
export const BUNDLED = machines as unknown as Readonly<Record<GoalType, Readonly<Record<LevelName, Machine>>>>;
