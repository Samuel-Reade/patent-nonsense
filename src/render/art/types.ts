import type { Shape } from "../../sim/builder.ts";
import type { Pose, Vec } from "../../sim/math.ts";
import type { Settings } from "../../sim/parts/types.ts";
import type { Ink } from "../ink.ts";

/** One body of a part as the physics has it, in the part's upright, unmirrored frame and measured from the body's origin. */
export interface Anatomy {
  readonly shapes: readonly Shape[];
  /** For things that come in rows, such as `domino 3`. Otherwise 0. */
  readonly number: number;
}
type Draw<K extends string> = (ink: Ink, body: Anatomy, settings: Settings<K>) => void;

/** What a part is doing at this moment, in its own frame. */
export interface Live<K extends string = string> {
  readonly settings: Settings<K>;
  pose(role: string): Pose;
  popped(role: string): boolean;
  /** Power is flowing. */
  readonly on: boolean;
  /** It has done its job. */
  readonly done: boolean;
  /** Seconds of simulated time. */
  readonly time: number;
}

/**
 * What a part looks like. Drawings may add to what is there, but must not hide
 * where the solid pieces are or what they are doing.
 */
export interface Art<K extends string = string> {
  /** By role. Bodies left out are drawn from their physics outlines and materials. */
  readonly bodies?: Readonly<Record<string, Draw<K>>>;
  /** Things that change shape, drawn afresh every time: springs, ropes, wind. Behind the moving pieces, or in front. */
  behind?(ink: Ink, live: Live<K>): void;
  front?(ink: Ink, live: Live<K>): void;
  /** What the letter's leader line points at: something that stays put. Parts only. */
  label?(settings: Settings<K>): Vec;
}

/** Keeps each drawing's setting names checked while letting the painter treat all alike. */
export const art = <K extends string = never>(a: Art<K>): Art => a as unknown as Art;
