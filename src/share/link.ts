import { PHYSICS_VERSION } from "../sim/constants.ts";
import type { GoalType } from "../sim/goals/index.ts";
import { MOST_PARTS, type Machine, type PartPlacement, type Placement } from "../sim/machine.ts";
import type { PartType } from "../sim/parts/index.ts";

/**
 * A machine as text short enough to put in a link.
 *
 * Bytes, in base64url: format version, physics version, number of parts, the
 * parts in firing order, the goal, and a checksum. Places are whole centimetres,
 * counted from the part before. Tilts are whole degrees, and settings are steps
 * up from their lowest value. The inventor and the tinkerer only ever use such
 * values, so a machine that comes back is the machine that went in, exactly.
 *
 * Links outlive the site that made them. Nothing below may change for version 1:
 * new parts go at the end, and anything else needs a new version.
 */
const FORMAT_VERSION = 1;

type Steps = readonly (readonly [key: string, min: number, step: number, most: number])[];
export const PARTS_V1: readonly (readonly [PartType, Steps])[] = [
  ["dominoes", [["count", 4, 1, 14], ["spacing", 0.26, 0.02, 10]]],
  ["marble", [["run", 1.2, 0.1, 28], ["drop", 0.4, 0.05, 16], ["flights", 1, 1, 2]]],
  ["seesaw", [["input", 0.55, 0.05, 5], ["throw", 0.9, 0.05, 7], ["sweep", 30, 1, 12], ["bend", 52, 2, 10]]],
  ["boot", [["leg", 0.8, 0.05, 14]]],
  ["bucket", [["travel", 0.8, 0.1, 12], ["counterweight", 0.7, 0.05, 5]]],
  ["launcher", [["elevation", 50, 1, 35], ["stiffness", 80, 10, 22]]],
  ["balloon", [["string", 0.3, 0.1, 9]]],
  ["fan", [["run", 1.6, 0.2, 10], ["power", 2.5, 0.5, 7]]],
  ["toaster", [["lean", 0, 2, 15], ["spring", 60, 10, 10]]],
  ["anvil", [["lever", 0.5, 0.05, 8]]],
  ["tire", [["run", 1.6, 0.2, 10], ["drop", 0.6, 0.1, 10], ["kick", 0, 5, 7]]],
  ["mousetrap", [["bar", 0.45, 0.05, 6], ["snap", 0.8, 0.1, 12]]],
];
export const GOALS_V1: readonly GoalType[] = ["bell", "balloon", "tea", "lamp", "cat", "plane"];

/** Links are written by strangers. More or bigger than this is not a machine anyone made here. */
export const LIMITS = { parts: MOST_PARTS, /** Metres from the first part. */ reach: 60, characters: 600 } as const;

const FLIPPED = 0x40, TILTED = 0x80, KIND = 0x3f;

export type Unreadable = "damaged" | "newer" | "too big";
/** Why a link could not be read. */
export class LinkError extends Error {
  constructor(readonly why: Unreadable) { super(why); }
}

export interface Shared {
  readonly machine: Machine;
  /** False if the physics has changed since the link was made, so the machine may no longer work. */
  readonly samePhysics: boolean;
}

export function encode({ goal, parts }: Machine): string {
  if (parts.length === 0 || parts.length > LIMITS.parts) throw new RangeError("a machine has 1 to 20 parts");
  const out: number[] = [FORMAT_VERSION, PHYSICS_VERSION];
  let from = { x: 0, y: 0 };
  const place = (kind: number, { x, y, flip = false, tilt = 0 }: Placement) => {
    const at = { x: hundredths(x), y: hundredths(y) };
    out.push(kind | (flip ? FLIPPED : 0) | (tilt ? TILTED : 0), ...number(at.x - from.x), ...number(at.y - from.y));
    if (tilt) out.push(...number(tilt));
    from = at;
  };
  out.push(parts.length);
  for (const part of parts) {
    const kind = PARTS_V1.findIndex(([type]) => type === part.type), [, steps] = PARTS_V1[kind]!;
    place(kind, part);
    for (const [key, min, step] of steps) out.push(Math.round(((part.settings?.[key] ?? NaN) - min) / step));
  }
  place(GOALS_V1.indexOf(goal.type), goal);
  if (out.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) throw new RangeError("a part has a setting that cannot be written down");
  return toText([...out, ...checksum(out)]);
}

/** Reads a link, trusting nothing about it. Throws a LinkError if it makes no sense. */
export function decode(text: string): Shared {
  if (text.length > LIMITS.characters) throw new LinkError("too big");
  const bytes = fromText(text), body = bytes.slice(0, -2);
  if (body.length < 4) throw new LinkError("damaged");
  if (checksum(body).some((byte, i) => byte !== bytes[body.length + i])) throw new LinkError("damaged");
  if (body[0]! > FORMAT_VERSION) throw new LinkError("newer");
  if (body[0] !== FORMAT_VERSION) throw new LinkError("damaged");

  let next = 2;
  const byte = (): number => {
    const value = body[next++];
    if (value === undefined) throw new LinkError("damaged");
    return value;
  };
  const signed = (): number => {
    let value = 0, shift = 0, more = true;
    while (more) {
      const b = byte();
      value += (b & 0x7f) * 2 ** shift;
      shift += 7;
      more = b > 0x7f;
      if (more && shift > 14) throw new LinkError("damaged");
    }
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
  };
  let from = { x: 0, y: 0 }, start: { x: number; y: number } | undefined;
  const place = (): { kind: number; placement: Placement } => {
    const head = byte();
    from = { x: from.x + signed(), y: from.y + signed() };
    start ??= from;
    if (Math.max(Math.abs(from.x - start.x), Math.abs(from.y - start.y)) > LIMITS.reach * 100) throw new LinkError("too big");
    const tilt = head & TILTED ? signed() : 0;
    if (head & TILTED && (tilt === 0 || tilt <= -180 || tilt > 180)) throw new LinkError("damaged");
    return {
      kind: head & KIND,
      placement: { x: from.x / 100, y: from.y / 100, ...(head & FLIPPED && { flip: true }), ...(tilt !== 0 && { tilt }) },
    };
  };

  const count = byte();
  if (count === 0) throw new LinkError("damaged");
  if (count > LIMITS.parts) throw new LinkError("too big");
  const parts = Array.from({ length: count }, (): PartPlacement => {
    const { kind, placement } = place(), known = PARTS_V1[kind];
    if (!known) throw new LinkError("damaged");
    const [type, steps] = known;
    const settings = Object.fromEntries(steps.map(([key, min, step, most]) => {
      const taken = byte();
      if (taken > most) throw new LinkError("damaged");
      return [key, tidy(min + step * taken)];
    }));
    return { type, ...placement, settings };
  });
  const { kind, placement } = place(), type = GOALS_V1[kind];
  if (!type || next !== body.length) throw new LinkError("damaged");
  // Machines made elsewhere may start anywhere, but nobody needs one kilometres from the origin.
  if (Math.max(Math.abs(start!.x), Math.abs(start!.y)) > LIMITS.reach * 100) throw new LinkError("too big");
  return { machine: { parts, goal: { type, ...placement } }, samePhysics: body[1] === PHYSICS_VERSION };
}

const hundredths = (metres: number): number => Math.round(metres * 100);
/** Clears away the crumbs of binary fractions, the same way the inventor does. */
const tidy = (value: number): number => Math.round(value * 1e4) / 1e4;

/** A whole number of either sign, in as few bytes as it needs. */
function number(value: number): number[] {
  let left = value < 0 ? -2 * value - 1 : 2 * value;
  const bytes: number[] = [];
  do {
    const more = left > 0x7f;
    bytes.push((left & 0x7f) | (more ? 0x80 : 0));
    left = Math.floor(left / 128);
  } while (left > 0);
  return bytes;
}

/** Fletcher's checksum: catches links that were cut short or mistyped. */
function checksum(bytes: readonly number[]): [number, number] {
  let a = 1, b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 255;
    b = (b + a) % 255;
  }
  return [a, b];
}

const toText = (bytes: readonly number[]): string =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

function fromText(text: string): number[] {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new LinkError("damaged");
  try {
    return [...atob(text.replaceAll("-", "+").replaceAll("_", "/"))].map((c) => c.charCodeAt(0));
  } catch {
    throw new LinkError("damaged");
  }
}
