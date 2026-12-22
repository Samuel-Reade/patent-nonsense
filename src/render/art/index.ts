import type { PartType } from "../../sim/parts/index.ts";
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
import type { Art } from "./types.ts";

export { GOAL_ART } from "./goals.ts";
export const PART_ART: Readonly<Record<PartType, Art>> = {
  dominoes, marble, seesaw, boot, bucket, launcher, balloon, fan, toaster, anvil, tire, mousetrap,
};
