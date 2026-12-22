import type { GoalType } from "./goals/index.ts";
import type { PartType } from "./parts/index.ts";
import type { Settings } from "./parts/types.ts";

/** However ridiculous, a machine has no more parts than this. */
export const MOST_PARTS = 20;

export interface Placement {
  readonly x: number;
  readonly y: number;
  /** Mirrored left to right. */
  readonly flip?: boolean;
  /** Tilt in degrees. Parts are designed upright, so this is mostly for tinkering. */
  readonly tilt?: number;
}

export interface PartPlacement extends Placement {
  readonly type: PartType;
  /** Anything left out takes the part's initial value. */
  readonly settings?: Settings;
}

/** Everything needed to rebuild a machine. Parts are listed in firing order. */
export interface Machine {
  readonly goal: Placement & { readonly type: GoalType };
  readonly parts: readonly PartPlacement[];
}
