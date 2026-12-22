import type { RunReport } from "../sim/run.ts";
import type { Machine } from "../sim/machine.ts";
import { completeSettings, PARTS } from "../sim/parts/index.ts";
import { seconds } from "../sim/constants.ts";
import { placeBox, union } from "../sim/geometry.ts";
import type { Level } from "./levels.ts";

export interface Score {
  readonly variety: number;
  readonly space: number;
  readonly pacing: number;
  readonly surprise: number;
  readonly total: number;
}

/** Rates an accepted machine from 0 to 1 on each count. Taste, not proof: the checks decide what works. */
export function scoreMachine({ parts }: Machine, report: RunReport, level: Level): Score {
  const variety = new Set(parts.map((p) => p.type)).size / parts.length;

  // A board about twice as wide as tall, well filled.
  const boxes = parts.flatMap((p) => PARTS[p.type].footprint(completeSettings(p.type, p.settings)).map((b) => placeBox(b, p)));
  const { min, max } = boxes.reduce(union);
  const width = max.x - min.x, height = max.y - min.y;
  const filled = boxes.reduce((sum, b) => sum + (b.max.x - b.min.x) * (b.max.y - b.min.y), 0) / (width * height);
  const shape = Math.min(width / height / 1.8, (1.8 * height) / width);
  const space = Math.min(1, filled) * 0.5 + shape * 0.5;

  // Steps evenly spread, over about the time the level aims for.
  const times = [...report.steps.map((s) => s.stirred!), report.goalTick!];
  const gaps = times.slice(1).map((t, i) => seconds(t - times[i]!));
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const spread = Math.sqrt(gaps.reduce((sum, g) => sum + (g - mean) * (g - mean), 0) / gaps.length) / mean;
  const time = seconds(report.goalTick!);
  const pacing = Math.max(0, 1 - spread / 1.5) * 0.5 + Math.min(time / level.pace, level.pace / time) * 0.5;

  // Doubling back, and going up as well as down.
  const turns = parts.slice(1).filter((p, i) => (p.flip ?? false) !== (parts[i]!.flip ?? false)).length;
  const climbs = parts.slice(1).filter((p, i) => p.y > parts[i]!.y).length;
  const surprise = Math.min(1, (turns + climbs) / (parts.length - 1));

  return { variety, space, pacing, surprise, total: (variety + space + pacing + surprise) / 4 };
}
