import { GOAL, STARTER, type BodyId, type BodyInfo, type Shape } from "../sim/builder.ts";
import type { Machine } from "../sim/machine.ts";
import { DEG, rotate, type Pose, type Vec } from "../sim/math.ts";
import { completeSettings, PARTS } from "../sim/parts/index.ts";
import type { PartDef, Settings } from "../sim/parts/types.ts";
import { GOAL_ART, PART_ART } from "./art/index.ts";
import { hand, plainly } from "./art/kit.ts";
import type { Art, Live } from "./art/types.ts";
import { Ink, type Mark } from "./ink.ts";
import type { Label } from "./labels.ts";
import { INK, PAPER, RED, WASHES } from "./palette.ts";
import { makePaper } from "./paper.ts";

/** Everything there is to see at one moment. Made by whoever runs the simulation, and only ever read here. */
export interface Scene {
  readonly machine: Pick<Machine, "parts"> & Partial<Machine>;
  readonly bodies: readonly BodyInfo[];
  readonly poses: readonly Pose[];
  /** Seconds of simulated time. */
  readonly time: number;
  /** Bodies that have burst. */
  readonly popped?: ReadonlySet<BodyId>;
  /** Parts with their power on. */
  readonly running?: ReadonlySet<number>;
  /** Parts, or the goal, that have done their job. */
  readonly done?: ReadonlySet<number>;
  /** Balls squashed for a moment by a knock: how much, and in which direction. */
  readonly squash?: ReadonlyMap<BodyId, Vec>;
  /** Marks in world position, over everything: dust, ink, noise. */
  readonly effects?: readonly Mark[];
  readonly labels?: readonly Label[];
  /** How brightly each label is lit, from 0 to 1. */
  readonly lit?: ReadonlyMap<number, number>;
  /** A part, or the goal, that is only an idea so far. */
  readonly pencilled?: number;
  /** ... and has been rejected. */
  readonly crossedOut?: boolean;
  /** Things to show the solid shapes of, exactly as the physics has them. */
  readonly outlined?: ReadonlySet<number> | "everything";
  /** Whatever is outlined is on top of something else. */
  readonly clashing?: boolean;
  /** A handle, and the point that it turns something about. */
  readonly handle?: { readonly at: Vec; readonly from: Vec };
}

/** Middle of the view, in metres, and pixels to the metre. */
export interface View extends Vec { readonly zoom: number }

interface Stamp extends Mark { readonly shape: Path2D }
/** A frame of reference: where something is, how it is turned, and whether it is mirrored. */
interface Frame extends Pose { readonly flip: boolean; readonly squash?: Vec | undefined }
interface Owner { readonly part: number; readonly key: string; readonly art: Art; readonly settings: Settings; readonly flip: boolean; readonly bodies: readonly BodyId[] }

/** How far the heavy edge on the shadow side sticks out, in metres. */
const SHADE = 0.014;
/** Pixels to the metre below which fine lines have faded out, and above which they are all there. */
const FINE_FROM = 34, FINE_TO = 60;
const PENCIL = "#46586a";
const FONT = "'Old Standard TT', Georgia, serif";
/** In metres: like the drawing as a whole, but never too small to read nor big enough to shout. */
const letterSize = (zoom: number) => Math.min(38 / zoom, Math.max(0.36, 17 / zoom));

/** Draws scenes. Holds nothing but a drawer of finished drawings, so that they need not be made again. */
export class Painter {
  private readonly drawer = new Map<string, readonly Stamp[]>();
  private paper: CanvasPattern | undefined;
  /** From metres to device pixels. */
  private scale = 1;
  private middle: Vec = { x: 0, y: 0 };
  private corner: Vec = { x: 0, y: 0 };
  private fineness = 1;

  /** `density` is device pixels to each page pixel. */
  constructor(private readonly g: CanvasRenderingContext2D, private density: number) {}

  setDensity(density: number): void { this.density = density; }

  draw(scene: Scene, view: View): void {
    const { g } = this, { width, height } = g.canvas;
    this.scale = view.zoom * this.density;
    this.middle = view;
    this.corner = { x: width / 2, y: height / 2 };
    this.fineness = Math.min(1, Math.max(0, (view.zoom - FINE_FROM) / (FINE_TO - FINE_FROM)));
    g.lineJoin = g.lineCap = "round";
    this.layPaper(width, height);

    const owners = this.ownersOf(scene);
    for (const owner of owners) {
      this.stampBodies(scene, owner, (body, mark) => !body.moves && !mark.front);
      this.live(scene, owner, "behind");
    }
    for (const owner of owners) {
      this.stampBodies(scene, owner, (body, mark) => body.moves && !mark.front && mark.under === true);
      this.stampBodies(scene, owner, (body, mark) => body.moves && !mark.front && !mark.under);
    }
    this.drawStarter(scene);
    for (const owner of owners) {
      this.stampBodies(scene, owner, (_, mark) => mark.front === true);
      this.live(scene, owner, "front");
    }
    if (scene.effects) this.stamp(scene.effects.map(toStamp), { x: 0, y: 0, angle: 0, flip: false });
    if (scene.outlined) this.outline(scene, scene.outlined);
    this.drawLabels(scene, view.zoom);
    if (scene.handle) this.drawHandle(scene.handle);
    if (scene.crossedOut && scene.pencilled !== undefined) this.crossOut(scene, scene.pencilled);
    g.globalAlpha = 1;
  }

  private layPaper(width: number, height: number): void {
    const { g } = this;
    this.paper ??= g.createPattern(makePaper(), "repeat")!;
    // The paper moves with the drawing on it, but its grain stays the same size.
    this.paper.setTransform(new DOMMatrix([this.density, 0, 0, this.density,
      this.corner.x - this.middle.x * this.scale, this.corner.y + this.middle.y * this.scale]));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = this.paper;
    g.fillRect(0, 0, width, height);
  }

  private ownersOf({ machine, bodies }: Scene): Owner[] {
    const mine = new Map<number, BodyId[]>();
    bodies.forEach(({ part }, id) => mine.set(part, [...(mine.get(part) ?? []), id]));
    const owners = machine.parts.map(({ type, settings, flip = false }, part): Owner => {
      const complete = completeSettings(type, settings);
      return { part, key: `${type} ${Object.values(complete).join(" ")}`, art: PART_ART[type], settings: complete, flip, bodies: mine.get(part) ?? [] };
    });
    const { goal } = machine;
    if (goal) owners.push({ part: GOAL, key: `goal ${goal.type}`, art: GOAL_ART[goal.type], settings: {}, flip: goal.flip ?? false, bodies: mine.get(GOAL) ?? [] });
    return owners;
  }

  private stampBodies(scene: Scene, owner: Owner, wanted: (body: BodyInfo, mark: Mark) => boolean): void {
    for (const id of owner.bodies) {
      const body = scene.bodies[id]!;
      if (scene.popped?.has(id)) continue;
      const marks = this.drawingOf(owner, body).filter((mark) => wanted(body, mark));
      if (marks.length > 0) this.stamp(marks, { ...scene.poses[id]!, flip: owner.flip, squash: scene.squash?.get(id) }, owner.part === scene.pencilled);
    }
  }

  /** The finished drawing of a body, made the first time it is needed. */
  private drawingOf({ key, art, settings, flip }: Owner, { role, shapes }: BodyInfo): readonly Stamp[] {
    const name = `${key} ${role}`, known = this.drawer.get(name);
    if (known) return known;
    if (this.drawer.size > 2000) this.drawer.clear();
    const ink = new Ink(seedOf(name)), [, kind = role, number = "0"] = /^(\w+) (\d+)$/.exec(role) ?? [];
    const upright = flip ? shapes.map(mirrored) : shapes, draw = art.bodies?.[kind];
    if (draw) draw(ink, { shapes: upright, number: Number(number) }, settings);
    else for (const shape of upright) plainly(ink, shape);
    const stamps = ink.marks.map(toStamp);
    this.drawer.set(name, stamps);
    return stamps;
  }

  /** The parts of a drawing that change shape, worked out from how things stand now. */
  private live(scene: Scene, owner: Owner, layer: "behind" | "front"): void {
    const draw = owner.art[layer];
    const board = owner.bodies[0];
    if (!draw || board === undefined) return;
    const place = scene.bodies[board]!.rest, sign = owner.flip ? -1 : 1;
    const find = (role: string) => owner.bodies.find((id) => scene.bodies[id]!.role === role)!;
    const live: Live = {
      settings: owner.settings,
      time: scene.time,
      on: scene.running?.has(owner.part) ?? false,
      done: scene.done?.has(owner.part) ?? false,
      popped: (role) => scene.popped?.has(find(role)) ?? false,
      pose(role) {
        const { x, y, angle } = scene.poses[find(role)]!;
        const p = rotate({ x: x - place.x, y: y - place.y }, -place.angle);
        return { x: p.x * sign, y: p.y, angle: (angle - place.angle) * sign };
      },
    };
    const ink = new Ink(seedOf(owner.key));
    draw.call(owner.art, ink, live);
    this.stamp(ink.marks.map(toStamp), { ...place, flip: owner.flip }, owner.part === scene.pencilled);
  }

  /** The hand that sets it all off. */
  private drawStarter({ machine, bodies, poses }: Scene): void {
    const id = bodies.findIndex((b) => b.part === STARTER && b.role === "finger"), [first] = machine.parts;
    if (id < 0 || !first) return;
    const def: PartDef = PARTS[first.type];
    const { direction } = def.trigger(completeSettings(first.type, first.settings));
    const way = rotate({ x: first.flip ? -direction.x : direction.x, y: direction.y }, (first.tilt ?? 0) * DEG);
    let stamps = this.drawer.get("hand");
    if (!stamps) {
      const ink = new Ink(5);
      hand(ink);
      this.drawer.set("hand", (stamps = ink.marks.map(toStamp)));
    }
    // Mirrored, not turned round, when it points left: nobody's thumb is at the bottom.
    const flip = way.x < 0;
    this.stamp(stamps, { ...poses[id]!, angle: Math.atan2(flip ? -way.y : way.y, Math.abs(way.x)) * (flip ? -1 : 1) + (flip ? 2 * Math.atan2(way.y, -way.x) : 0), flip });
  }

  private stamp(marks: readonly Stamp[], frame: Frame, pencilled = false): void {
    const { g } = this, thinnest = (0.75 * this.density) / this.scale;
    for (const mark of marks) {
      const { shape, wash, line, solid, shaded, upright, fine, light } = mark;
      const alpha = (mark.alpha ?? 1) * (fine ? this.fineness : 1) * (pencilled ? 0.85 : 1);
      if (alpha <= 0) continue;
      const place = upright ? { ...frame, angle: 0, flip: false } : frame;
      g.globalAlpha = alpha;
      if (shaded && !pencilled) {
        this.place(place, SHADE);
        g.fillStyle = INK;
        g.fill(shape);
      }
      this.place(place);
      if (wash) {
        g.fillStyle = pencilled ? PAPER : WASHES[wash];
        g.fill(shape);
      }
      g.fillStyle = g.strokeStyle = light ? WASHES.bare : pencilled ? PENCIL : INK;
      if (solid) g.fill(shape);
      if (line !== undefined) {
        g.lineWidth = Math.max(line, thinnest);
        g.stroke(shape);
      }
    }
  }

  /** Sets the canvas to draw in a frame of reference, moved a little to the lower right if asked. */
  private place({ x, y, angle, flip, squash }: Frame, aside = 0): void {
    const { g, scale, middle, corner } = this;
    const cos = Math.cos(angle) * scale, sin = Math.sin(angle) * scale, sign = flip ? -1 : 1;
    g.setTransform(cos * sign, -sin * sign, -sin, -cos,
      corner.x + (x + aside - middle.x) * scale, corner.y - (y - aside - middle.y) * scale);
    if (!squash) return;
    // Narrower along the blow, wider across it.
    const amount = Math.hypot(squash.x, squash.y), way = Math.atan2(squash.y, squash.x) - angle;
    g.rotate(way);
    g.scale(1 - amount, 1 + amount * 0.6);
    g.rotate(-way);
  }

  /** The shapes that the physics works with, in red over the drawing. */
  private outline({ bodies, poses, popped, clashing }: Scene, wanted: ReadonlySet<number> | "everything"): void {
    const { g } = this;
    g.strokeStyle = g.fillStyle = RED;
    bodies.forEach(({ part, shapes }, id) => {
      if (popped?.has(id) || part === STARTER || (wanted !== "everything" && !wanted.has(part))) return;
      this.place({ ...poses[id]!, flip: false });
      g.lineWidth = (1.5 * this.density) / this.scale;
      g.beginPath();
      for (const shape of shapes) {
        if (shape.kind === "ball") {
          g.moveTo(shape.x + shape.r, shape.y);
          g.arc(shape.x, shape.y, shape.r, 0, 2 * Math.PI);
          // A spoke, to show how a ball is turning.
          g.moveTo(shape.x, shape.y);
          g.lineTo(shape.x + shape.r, shape.y);
        } else {
          shape.points.forEach(({ x, y }, i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
          g.closePath();
        }
      }
      g.globalAlpha = clashing ? 0.35 : 0.12;
      g.fill();
      g.globalAlpha = 1;
      g.stroke();
    });
  }

  private drawHandle({ at, from }: NonNullable<Scene["handle"]>): void {
    const { g } = this, pixel = this.density / this.scale;
    this.place({ x: 0, y: 0, angle: 0, flip: false });
    g.globalAlpha = 1;
    g.strokeStyle = RED;
    g.lineWidth = 1.5 * pixel;
    g.setLineDash([4 * pixel, 4 * pixel]);
    g.beginPath();
    g.moveTo(from.x, from.y);
    g.lineTo(at.x, at.y);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = PAPER;
    g.beginPath();
    g.arc(at.x, at.y, 9 * pixel, 0, 2 * Math.PI);
    g.fill();
    g.stroke();
    // An arrow going most of the way round, to say what the handle does.
    const r = 4.6 * pixel, from0 = 0.9, to0 = 5.9, tip = { x: at.x + r * Math.cos(to0), y: at.y + r * Math.sin(to0) };
    g.beginPath();
    g.arc(at.x, at.y, r, from0, to0 - 0.35);
    g.stroke();
    g.fillStyle = RED;
    g.beginPath();
    g.moveTo(tip.x + 2.6 * pixel, tip.y - 1.4 * pixel);
    g.lineTo(tip.x - 3.4 * pixel, tip.y - 0.6 * pixel);
    g.lineTo(tip.x + 0.6 * pixel, tip.y + 3.4 * pixel);
    g.fill();
  }

  private drawLabels({ labels = [], lit }: Scene, zoom: number): void {
    const { g } = this, size = letterSize(zoom);
    for (const { part, letter, at, to } of labels) {
      const glow = lit?.get(part) ?? 0, dx = to.x - at.x, dy = to.y - at.y, far = Math.hypot(dx, dy) || 1, r = size * 0.62;
      this.place({ x: 0, y: 0, angle: 0, flip: false });
      g.globalAlpha = 1;
      g.strokeStyle = g.fillStyle = glow > 0.5 ? RED : INK;
      g.lineWidth = Math.max(0.012 + 0.01 * glow, (0.9 * this.density) / this.scale);
      const from = { x: at.x + (dx / far) * r, y: at.y + (dy / far) * r }, bend = far * 0.13;
      g.beginPath();
      g.moveTo(from.x, from.y);
      g.bezierCurveTo(from.x + dx * 0.3 - (dy / far) * bend, from.y + dy * 0.3 + (dx / far) * bend, to.x - dx * 0.3 + (dy / far) * bend, to.y - dy * 0.3 - (dx / far) * bend, to.x, to.y);
      g.stroke();
      if (glow > 0) {
        g.globalAlpha = glow;
        g.fillStyle = RED;
        g.beginPath();
        g.arc(at.x, at.y, r * (0.9 + 0.1 * glow), 0, 2 * Math.PI);
        g.fill();
        g.globalAlpha = 1;
      }
      // Letters go on the right way up, a hundred times too big and then shrunk, because browsers dislike tiny type.
      g.scale(0.01, -0.01);
      g.font = `italic ${size * 100}px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      g.fillStyle = glow > 0.5 ? WASHES.bare : INK;
      g.fillText(letter, (at.x - size * 0.04) * 100, (-at.y + size * 0.32) * 100);
    }
  }

  private crossOut({ bodies }: Scene, part: number): void {
    const { g } = this;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const { rest, shapes } of bodies.filter((b) => b.part === part)) {
      for (const shape of shapes) for (const p of shape.kind === "ball" ? [shape] : shape.points) {
        const q = rotate(p, rest.angle), r = shape.kind === "ball" ? shape.r : 0;
        x0 = Math.min(x0, rest.x + q.x - r); x1 = Math.max(x1, rest.x + q.x + r);
        y0 = Math.min(y0, rest.y + q.y - r); y1 = Math.max(y1, rest.y + q.y + r);
      }
    }
    if (x0 > x1) return;
    this.place({ x: 0, y: 0, angle: 0, flip: false });
    g.globalAlpha = 0.9;
    g.strokeStyle = RED;
    g.lineWidth = Math.max(0.06, (2.5 * this.density) / this.scale);
    const w = x1 - x0, h = y1 - y0;
    g.beginPath();
    g.moveTo(x0 - 0.1, y1 + 0.05);
    g.bezierCurveTo(x0 + w * 0.35, y1 - h * 0.25, x0 + w * 0.6, y0 + h * 0.4, x1 + 0.12, y0 - 0.08);
    g.moveTo(x1 + 0.08, y1 + 0.1);
    g.bezierCurveTo(x0 + w * 0.7, y0 + h * 0.65, x0 + w * 0.3, y0 + h * 0.3, x0 - 0.08, y0 - 0.05);
    g.stroke();
  }
}

const toStamp = (mark: Mark): Stamp => ({ ...mark, shape: new Path2D(mark.path) });

const mirrored = (s: Shape): Shape => s.kind === "ball" ? { ...s, x: -s.x } : { ...s, points: s.points.map((p) => ({ x: -p.x, y: p.y })) };

/** The same name always gives the same hand. */
function seedOf(name: string): number {
  let seed = 7;
  for (let i = 0; i < name.length; i++) seed = (Math.imul(seed, 31) + name.charCodeAt(i)) >>> 0;
  return seed;
}
