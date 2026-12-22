import type { BodyId, PartBuilder } from "../builder.ts";
import type { Pose, Vec } from "../math.ts";

export interface Setting {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly initial: number;
}
export type Settings<K extends string = string> = Readonly<Record<K, number>>;

/** Axis-aligned area in a part's own frame. */
export interface Box { readonly min: Vec; readonly max: Vec }

/** What can set a part off. */
export interface Trigger {
  /** `push`: a knock from the side. `drop`: something landing on it. `load`: weight that stays. */
  readonly kind: "push" | "drop" | "load";
  /** Where the contact should land. */
  readonly zone: Box;
  /** Unit direction the incoming object should be travelling. */
  readonly direction: Vec;
  /** Kinetic energy, in joules, that is always enough when delivered to the middle of the zone. */
  readonly minEnergy: number;
  /** Kilograms, for parts that need weight rather than a knock. */
  readonly minMass?: number;
}

/** What a part does to whatever comes next. */
export interface Output {
  /** Role of the body that does it. */
  readonly mover: string;
  /** Point on the mover, from its origin in its resting pose, that does the hitting. */
  readonly striker: Vec;
  /** Kilograms behind the blow. */
  readonly mass: number;
  /** True if the mover leaves the part for good, and so can land on or in things. */
  readonly flies: boolean;
  /** Where the mover's centre of mass is when the part has done its job. */
  readonly zone: Box;
  /** Unit directions the striker travels in while it can still do some good. */
  readonly directions: readonly Vec[];
  /** Kinetic energy range of the mover at that moment, in joules. */
  readonly energy: readonly [min: number, max: number];
}

/** Reads the live state of one part, in that part's own frame. */
export interface PartView {
  pose(id: BodyId): Pose;
  velocity(id: BodyId): Vec;
  /** Whether something that can pop has done so. */
  popped(id: BodyId): boolean;
}

/** Forces to apply this step, in the part's own frame, computed afresh from the current state: wind, lift, magnets. */
export type Forces = (view: PartView) => readonly (readonly [BodyId, Vec])[];

/** A skin that bursts, and is gone, when a point presses into it hard enough. */
export interface Pop { readonly skin: BodyId; readonly point: BodyId; readonly newtons: number }

export interface BuiltPart {
  /** True once the part has done its job. Reads physical state only. */
  fired(view: PartView): boolean;
  readonly forces?: Forces;
  /** Whether power is flowing, for parts with something in them that is switched on. */
  running?(view: PartView): boolean;
  readonly pops?: Pop;
}

export interface PartDef<K extends string = string> {
  readonly name: string;
  readonly settings: Readonly<Record<K, Setting>>;
  trigger(s: Settings<K>): Trigger;
  output(s: Settings<K>): Output;
  /** Space the part needs, including everywhere it swings. Excludes whatever it throws or drops, once let go. */
  footprint(s: Settings<K>): readonly Box[];
  /** Seconds it may seem to do nothing once set off, for parts that keep people waiting. */
  readonly dwell?: number;
  build(b: PartBuilder, s: Settings<K>): BuiltPart;
}

/** Keeps each part's setting names checked while letting the registry treat all parts alike. */
export function definePart<K extends string>(def: PartDef<K>): PartDef {
  return def as unknown as PartDef;
}

export const box = (x0: number, y0: number, x1: number, y1: number): Box => ({ min: { x: x0, y: y0 }, max: { x: x1, y: y1 } });
