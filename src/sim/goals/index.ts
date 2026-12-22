import { popBalloon } from "./balloon.ts";
import { bell } from "./bell.ts";
import { feedCat } from "./cat.ts";
import { lightLamp } from "./lamp.ts";
import { launchPlane } from "./plane.ts";
import { pourTea } from "./tea.ts";
import type { GoalDef } from "./types.ts";

export const GOALS = {
  bell, balloon: popBalloon, tea: pourTea, lamp: lightLamp, cat: feedCat, plane: launchPlane,
} satisfies Record<string, GoalDef>;
export type GoalType = keyof typeof GOALS;
export const GOAL_TYPES = Object.keys(GOALS) as GoalType[];
