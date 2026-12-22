import { around, frameOf, type Area } from "../render/camera.ts";
import { placeLabels, type Label } from "../render/labels.ts";
import type { Scene } from "../render/painter.ts";
import { GOAL, STARTER, type BodyInfo } from "../sim/builder.ts";
import { outlinesTouch, restingOutlines, type Outline } from "../sim/geometry.ts";
import type { Machine, PartPlacement, Placement } from "../sim/machine.ts";
import { DEG, rotate, type Vec } from "../sim/math.ts";
import { Simulation } from "../sim/simulation.ts";
import type { Act, Focus, Grip } from "./stage.ts";

/** Metres to keep between one thing and another. Closer than this and the physics would push them apart. */
const GAP = 0.01;
/** Metres a thing may be put beyond everything else. */
const OUTSKIRTS = 6;
/** Page pixels from the middle of the handle to the nearest thing it turns, and round it that count as on it. */
const HANDLE = 30, HANDLE_REACH = 24;
/** Turning by hand catches on every so many degrees, from this near. */
const CATCH = { every: 15, within: 3 };
const PLENTY = 100;

/** What has just been done, for telling the visitor. Nothing happened if there was no room. */
export type Edit =
  | { readonly did: "moved"; readonly piece: number; readonly by: Vec }
  | { readonly did: "turned"; readonly piece: number; readonly to: number }
  | { readonly did: "removed"; readonly piece: number; readonly part: PartPlacement }
  | { readonly did: "undone" | "nothing left to undo" | "no room" | "last part" | "not the goal" | "selected" };

/**
 * A machine with its works stopped, to be taken apart. Pieces are called by
 * their place in the order, or GOAL. Everything stays on whole centimetres and
 * whole degrees, so that whatever is made here fits in a link.
 */
export class Workbench implements Act {
  selected: number | undefined;
  whole!: Area;
  private bodies!: readonly BodyInfo[];
  private labels!: readonly Label[];
  /** Set while a piece is being moved about by hand. */
  private held: { readonly place: Placement; readonly clear: boolean } | undefined;

  /** `past` holds earlier states, the latest last, and is added to here. */
  constructor(private made: Machine, private readonly past: Machine[], private readonly onEdit: (edit: Edit) => void) {
    this.set(made);
  }

  get machine(): Machine { return this.made; }

  private set(machine: Machine): void {
    this.made = machine;
    const sim = Simulation.build(machine);
    this.bodies = sim.bodies;
    sim.free();
    this.labels = placeLabels(machine, this.bodies);
    this.whole = frameOf(this.bodies, 0.9);
    this.held = undefined;
  }

  select(piece: number | undefined): void {
    this.selected = piece;
    this.onEdit({ did: "selected" });
  }

  /** Selects the next piece along, or the one before, the goal coming last. */
  selectNext(by: 1 | -1): void {
    const count = this.made.parts.length + 1;
    const from = this.selected === undefined ? (by > 0 ? -1 : count) : this.selected === GOAL ? count - 1 : this.selected;
    const to = (from + by + count) % count;
    this.select(to === count - 1 ? GOAL : to);
  }

  /** Moves the selected piece by so much, or by as many times that as it takes to clear whatever is in the way. */
  nudge(by: Vec): void {
    this.shift((place, i) => ({ ...place, x: centimetres(place.x + by.x * i), y: centimetres(place.y + by.y * i) }));
  }

  /** Turns the selected piece by so many degrees, anticlockwise, or by as many times that as it takes. */
  turn(degrees: number): void {
    this.shift((place, i) => tilted(place, (place.tilt ?? 0) + degrees * i));
  }

  private shift(next: (place: Placement, times: number) => Placement): void {
    const piece = this.selected;
    if (piece === undefined) return;
    const from = this.placeOf(piece), others = this.outlinesOf((part) => part !== piece);
    for (let i = 1; i <= PLENTY; i++) {
      const place = next(from, i);
      if (!this.inReach(piece, place)) break;
      if (this.isClear(piece, place, others)) return this.put(piece, place);
    }
    this.onEdit({ did: "no room" });
  }

  remove(): void {
    const piece = this.selected, { parts } = this.made;
    if (piece === undefined) return;
    if (piece === GOAL) return this.onEdit({ did: "not the goal" });
    if (parts.length === 1) return this.onEdit({ did: "last part" });
    this.past.push(this.made);
    this.set({ ...this.made, parts: parts.filter((_, i) => i !== piece) });
    this.selected = undefined;
    this.onEdit({ did: "removed", piece, part: parts[piece]! });
  }

  undo(): void {
    const before = this.past.pop();
    if (!before) return this.onEdit({ did: "nothing left to undo" });
    this.set(before);
    if (this.selected !== undefined && this.selected >= before.parts.length) this.selected = undefined;
    this.onEdit({ did: "undone" });
  }

  /** Keys that work on the drawing and on the list of parts. Returns whether this was one. */
  key({ key, shiftKey, ctrlKey, metaKey, altKey }: KeyboardEvent): boolean {
    if (ctrlKey || metaKey || altKey) return false;
    const far = shiftKey ? 0.01 : 0.1, way = { ArrowLeft: [-far, 0], ArrowRight: [far, 0], ArrowUp: [0, far], ArrowDown: [0, -far] }[key];
    const turn = { "[": 5, "]": -5, "{": 1, "}": -1 }[key];
    if (key === "n" || key === "p") this.selectNext(key === "n" ? 1 : -1);
    else if (this.selected === undefined) return false;
    else if (way) this.nudge({ x: way[0]!, y: way[1]! });
    else if (turn) this.turn(turn);
    else if (key === "Delete" || key === "Backspace") this.remove();
    else if (key === "Escape") this.select(undefined);
    else return false;
    return true;
  }

  /** Takes hold of whatever is there: the handle, a piece or its letter. `pixel` is the size of one, in metres. */
  grab(at: Vec, pixel: number): Grip | undefined {
    const handle = this.handle(pixel);
    if (handle && Math.hypot(at.x - handle.at.x, at.y - handle.at.y) < HANDLE_REACH * pixel) return this.hold(this.selected!, (to, place) => {
      const angle = Math.atan2(to.y - place.y, to.x - place.x) / DEG - 90, caught = Math.round(angle / CATCH.every) * CATCH.every;
      return tilted(place, Math.abs(angle - caught) < CATCH.within ? caught : angle);
    });
    const piece = this.pieceAt(at, pixel);
    if (piece === undefined) {
      if (this.selected !== undefined) this.select(undefined);
      return undefined;
    }
    if (piece !== this.selected) this.select(piece);
    return this.hold(piece, (to, place) => ({ ...place, x: centimetres(place.x + to.x - at.x), y: centimetres(place.y + to.y - at.y) }));
  }

  private hold(piece: number, follow: (to: Vec, from: Placement) => Placement): Grip {
    const from = this.placeOf(piece), others = this.outlinesOf((part) => part !== piece);
    let good = from;
    return {
      move: (to) => {
        const place = follow(to, from);
        if (!this.inReach(piece, place)) return;
        const clear = this.isClear(piece, place, others);
        if (clear) good = place;
        this.held = { place, clear };
      },
      drop: () => {
        const crowded = this.held?.clear === false;
        this.held = undefined;
        // Anything left on top of something else goes back to where there was last room for it.
        if (good !== from) this.put(piece, good);
        else if (crowded) this.onEdit({ did: "no room" });
      },
    };
  }

  private pieceAt(at: Vec, pixel: number): number | undefined {
    const outlines = this.bodies.flatMap((body) => (body.part === STARTER ? [] : restingOutlines(body).map((outline) => ({ part: body.part, outline }))));
    const letter = this.labels.find((label) => Math.hypot(at.x - label.at.x, at.y - label.at.y) < Math.max(0.28, 14 * pixel));
    // Exactly on something, on its letter, or failing that near enough for a fingertip.
    for (const reach of [0, 5, 10, 16, 22]) {
      const near = outlines.filter(({ outline }) => outlinesTouch({ points: [at], radius: 0 }, outline, reach * pixel)).map(({ part }) => part);
      if (near.includes(this.selected!)) return this.selected;
      if (near.length > 0) return near[0];
      if (letter) return letter.part;
    }
    return undefined;
  }

  private put(piece: number, place: Placement): void {
    const from = this.placeOf(piece);
    this.past.push(this.made);
    this.set(withPiece(this.made, piece, place));
    this.onEdit((from.tilt ?? 0) !== (place.tilt ?? 0)
      ? { did: "turned", piece, to: place.tilt ?? 0 } : { did: "moved", piece, by: { x: place.x - from.x, y: place.y - from.y } });
  }

  private placeOf(piece: number): Placement {
    const { x, y, flip = false, tilt = 0 } = piece === GOAL ? this.made.goal : this.made.parts[piece]!;
    return { x, y, flip, ...(tilt !== 0 && { tilt }) };
  }

  private inReach(piece: number, { x, y }: Placement): boolean {
    const { goal, parts } = this.made, others = [...parts, goal].filter((_, i) => i !== (piece === GOAL ? parts.length : piece));
    const area = around(others, OUTSKIRTS);
    return x > area.x && x < area.x + area.width && y > area.y && y < area.y + area.height;
  }

  private outlinesOf(wanted: (part: number) => boolean): Outline[] {
    return this.bodies.filter(({ part }) => part !== STARTER && wanted(part)).flatMap(restingOutlines);
  }

  private isClear(piece: number, place: Placement, others: readonly Outline[]): boolean {
    const mine = this.moved(piece, place).filter(({ part }) => part === piece).flatMap(restingOutlines);
    return !mine.some((a) => others.some((b) => outlinesTouch(a, b, GAP)));
  }

  /** Every body, with those of one piece where they would be if it stood somewhere else. The finger goes with the first part. */
  private moved(piece: number, place: Placement): readonly BodyInfo[] {
    const from = this.placeOf(piece), turn = ((place.tilt ?? 0) - (from.tilt ?? 0)) * DEG;
    return this.bodies.map((body) => {
      if (body.part !== piece && !(piece === 0 && body.part === STARTER)) return body;
      const { x, y } = rotate({ x: body.rest.x - from.x, y: body.rest.y - from.y }, turn);
      return { ...body, rest: { x: place.x + x, y: place.y + y, angle: body.rest.angle + turn } };
    });
  }

  /** Where the handle for turning the selected piece is, and the point that it turns about. */
  private handle(pixel: number): { readonly at: Vec; readonly from: Vec } | undefined {
    const piece = this.selected;
    if (piece === undefined) return undefined;
    const from = this.placeOf(piece), place = this.held?.place ?? from, upright = this.moved(piece, tilted(from, 0));
    const top = Math.max(...upright.filter(({ part }) => part === piece).flatMap(restingOutlines).flatMap(({ points, radius }) => points.map((p) => p.y + radius)));
    const up = rotate({ x: 0, y: Math.max(0, top - from.y) + HANDLE * pixel }, (place.tilt ?? 0) * DEG);
    return { at: { x: place.x + up.x, y: place.y + up.y }, from: place };
  }

  advance(): boolean { return false; }

  scene(zoom: number): Scene {
    const { selected, held, made } = this, handle = this.handle(1 / zoom);
    const bodies = held ? this.moved(selected!, held.place) : this.bodies;
    return {
      machine: held ? withPiece(made, selected!, held.place) : made, bodies, poses: bodies.map(({ rest }) => rest), time: 0,
      // A letter is no use pointing to where its part used to be.
      labels: held ? this.labels.filter(({ part }) => part !== selected) : this.labels,
      ...(selected !== undefined && { lit: new Map([[selected, 1]]), outlined: new Set([selected]) }),
      ...(handle && { handle }), clashing: held?.clear === false,
    };
  }

  focus(): Focus | undefined {
    if (this.selected === undefined) return undefined;
    const points = this.outlinesOf((part) => part === this.selected).flatMap((outline) => outline.points);
    const area = around(points, 1.4);
    return { area, near: { x: area.x + area.width / 2, y: area.y + area.height / 2 } };
  }
}

/** The machine with one piece somewhere else. */
function withPiece(machine: Machine, piece: number, { x, y, tilt = 0 }: Placement): Machine {
  const put = <T extends Placement>({ tilt: _, ...rest }: T) => ({ ...rest, x, y, ...(tilt !== 0 && { tilt }) });
  return piece === GOAL ? { ...machine, goal: put(machine.goal) } : { ...machine, parts: machine.parts.map((p, i) => (i === piece ? put(p) : p)) };
}

/** Turned to so many degrees, from -179 to 180. */
function tilted({ tilt: _, ...place }: Placement, degrees: number): Placement {
  const whole = Math.round(degrees), tilt = whole - 360 * Math.ceil((whole - 180) / 360);
  return tilt === 0 ? place : { ...place, tilt };
}

const centimetres = (value: number): number => Math.round(value * 100) / 100;
