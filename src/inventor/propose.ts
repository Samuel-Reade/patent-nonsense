import { GOALS, type GoalType } from "../sim/goals/index.ts";
import type { Machine, PartPlacement } from "../sim/machine.ts";
import type { Vec } from "../sim/math.ts";
import { completeSettings, PARTS, PART_TYPES, type PartType } from "../sim/parts/index.ts";
import type { Output, PartDef, Settings, Trigger } from "../sim/parts/types.ts";
import rates from "./handoffs.json";

export type Random = () => number;

/** Where the last part's striker was, and how it was moving, at one moment after it fired. */
export interface PathPoint {
  readonly tick: number;
  readonly at: Vec;
  readonly velocity: Vec;
  readonly energy: number;
  /** How far from here the striker passes, at worst, when the machine is disturbed a little. */
  readonly spread: number;
}

/** A striker's whole path. One that does not fly is still attached to its part, and keeps pushing. */
export interface Path { readonly points: readonly PathPoint[]; readonly flies: boolean; readonly mass: number }

/** Something to try next, and the tick at which the striker should reach it. */
export interface Proposal<T> { readonly item: T; readonly due: number }

/** Cosine of the widest angle at which a blow still counts as coming from the right direction. */
const AIM = { push: 0.6, drop: 0.6, load: 0.75 } as const;
/**
 * Declared minimum energies are for a light ball, always, anywhere in the zone.
 * Heavier or luckier blows get by on less, so only hopeless ones are ruled out
 * here and the simulation settles the rest.
 */
const FEEBLE = 0.25;
/** Metres between a part and an attached striker at the moment it is meant to land. */
const TOUCH = 0.03;

/** Whether, going by their declarations alone, one part's output could set off a trigger. */
export function suits(output: Output, trigger: Trigger): boolean {
  if (output.mass < (trigger.minMass ?? 0)) return false;
  if (output.energy[1] < trigger.minEnergy * FEEBLE) return false;
  if (trigger.kind === "load" && !output.flies) return false;
  return output.directions.some((d) => alignment(d, trigger) > AIM[trigger.kind]);
}

/** Parts that could follow each part, and whether it could reach the goal itself. */
export function followers(type: PartType): readonly PartType[] {
  const output = outputOf(type);
  return PART_TYPES.filter((next) => next !== type && suits(output, triggerOf(next)));
}
/** How many parts can lead to each part. The fewer there are, the harder a chance is worth taking. */
export function leadersOf(type: PartType): number {
  return PART_TYPES.filter((t) => followers(t).includes(type)).length;
}
/** How often one part has managed to set off another, as measured by scripts/measure-handoffs.ts. */
export const handoffRate = (from: PartType, to: PartType): number =>
  (rates as Partial<Record<PartType, Partial<Record<PartType, number>>>>)[from]?.[to] ?? 0.5;
export const canFinish = (type: PartType, goal: GoalType): boolean => suits(outputOf(type), GOALS[goal].trigger);

const outputOf = (type: PartType) => PARTS[type].output(completeSettings(type));
const triggerOf = (type: PartType) => PARTS[type].trigger(completeSettings(type));

/** Sideways blows can come from either side, because the part can be mirrored to face them. */
function alignment(direction: Vec, trigger: Trigger): number {
  const { x, y } = trigger.direction;
  return Math.abs(direction.x * x) + direction.y * y;
}

export function randomSettings(type: PartType, random: Random): Settings {
  const def: PartDef = PARTS[type];
  return Object.fromEntries(Object.entries(def.settings).map(([key, { min, max, step }]) => {
    const choices = Math.round((max - min) / step);
    return [key, round(min + step * Math.floor(random() * (choices + 1)), 1e4)];
  }));
}

/** Places a part so that the striker will hit it, moving the way it needs to be. */
export function proposePart(type: PartType, path: Path, random: Random): Proposal<PartPlacement> | undefined {
  const settings = randomSettings(type, random);
  const spot = aim(PARTS[type].trigger(settings), path, random);
  return spot && { item: { type, ...spot.place, settings }, due: spot.due };
}

export function proposeGoal(type: GoalType, path: Path, random: Random): Proposal<Machine["goal"]> | undefined {
  const spot = aim(GOALS[type].trigger, path, random);
  return spot && { item: { type, ...spot.place }, due: spot.due };
}

function aim(trigger: Trigger, path: Path, random: Random) {
  const { min, max } = trigger.zone;
  // Half of how wide the zone is to something coming the right way.
  const tolerance = (Math.abs(trigger.direction.x) * (max.y - min.y) + Math.abs(trigger.direction.y) * (max.x - min.x)) / 2;
  // Blows can come from either side, because the part can be mirrored to face them.
  const facing = trigger.direction.x < 0 ? -1 : 1;
  const good = path.points.filter(({ velocity: v, energy, spread }) =>
    spread <= tolerance && strikes(trigger, path, energy, { x: Math.abs(v.x) * facing, y: v.y }));
  if (good.length === 0) return undefined;
  const { at, velocity, tick } = good[Math.floor(random() * good.length)]!;
  const flip = trigger.direction.x === 0 ? random() < 0.5 : velocity.x * trigger.direction.x < 0;
  const spot = sweetSpot(trigger, path.flies);
  // Whole centimetres, so that a machine survives being written down.
  const place = { x: round(at.x - (flip ? -spot.x : spot.x), 100), y: round(at.y - spot.y, 100), flip };
  return { place, due: tick };
}

/** Whether something moving like this, in the part's own frame, might set the part off if it hit the right place. */
export function strikes(trigger: Trigger, { flies, mass }: Pick<Path, "flies" | "mass">, energy: number, velocity: Vec): boolean {
  const speed = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y);
  if (mass < (trigger.minMass ?? 0) || speed < 0.2) return false;
  if (flies && trigger.kind !== "load" && energy < trigger.minEnergy * FEEBLE) return false;
  const { x, y } = trigger.direction;
  return (velocity.x / speed) * x + (velocity.y / speed) * y > AIM[trigger.kind];
}

/**
 * Where in its zone a trigger is best struck. Something flying is sent through
 * the middle. Something still attached may stop short, so it is met at the
 * zone's far side, at the part itself.
 */
export function sweetSpot({ zone: { min, max }, kind, direction }: Trigger, flies: boolean): Vec {
  const middle = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 };
  if (flies) return middle;
  return kind === "push" ? { x: direction.x > 0 ? max.x - TOUCH : min.x + TOUCH, y: middle.y } : { x: middle.x, y: min.y + TOUCH };
}

const round = (value: number, per: number): number => Math.round(value * per) / per;
