import { anvil } from "./anvil.ts";
import { balloon } from "./balloon.ts";
import { boot } from "./boot.ts";
import { bucket } from "./bucket.ts";
import { dominoes } from "./dominoes.ts";
import { fan } from "./fan.ts";
import { launcher } from "./launcher.ts";
import { marble } from "./marble.ts";
import { mousetrap } from "./mousetrap.ts";
import { seesaw } from "./seesaw.ts";
import { tire } from "./tire.ts";
import { toaster } from "./toaster.ts";
import type { PartDef, Settings } from "./types.ts";

export const PARTS = {
  dominoes, marble, seesaw, boot, bucket, launcher, balloon, fan, toaster, anvil, tire, mousetrap,
} satisfies Record<string, PartDef>;
export type PartType = keyof typeof PARTS;
export const PART_TYPES = Object.keys(PARTS) as PartType[];

/** Fills in the initial value for any setting left out. */
export function completeSettings(type: PartType, given: Settings = {}): Settings {
  const initial = Object.entries(PARTS[type].settings).map(([key, s]) => [key, s.initial]);
  return { ...Object.fromEntries(initial), ...given };
}
