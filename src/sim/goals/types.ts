import type { BodyId, PartBuilder } from "../builder.ts";
import type { Box, Forces, PartView, Pop, Trigger } from "../parts/types.ts";

/** A blow landing on one of the goal's bodies during a step. */
export interface Blow { readonly body: BodyId; readonly newtons: number }

export interface BuiltGoal {
  /** Bodies whose contact forces the goal needs to hear about, and from how many newtons. */
  readonly sensitive?: readonly { readonly body: BodyId; readonly newtons: number }[];
  readonly forces?: Forces;
  readonly pops?: Pop;
  /** Decides from physical state alone whether the job is done. */
  reached(view: PartView, blows: readonly Blow[]): boolean;
}

export interface GoalDef {
  /** The job, as an instruction. */
  readonly name: string;
  /** What happened, once it has. */
  readonly done: string;
  readonly trigger: Trigger;
  readonly footprint: readonly Box[];
  build(b: PartBuilder): BuiltGoal;
}
