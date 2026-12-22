import type { ColliderDesc, ImpulseJoint, JointData, PrismaticImpulseJoint, RevoluteImpulseJoint, UnitImpulseJoint, World } from "@dimforge/rapier2d-deterministic-compat";
import { MATERIALS, type MaterialName } from "./constants.ts";
import { add, rotate, sincos, type Pose, type Vec } from "./math.ts";
import { RAPIER } from "./physics.ts";
import type { Variation } from "./variation.ts";

/** Index into a simulation's body table. Survives snapshots, unlike engine objects. */
export type BodyId = number;

export type Shape =
  | { readonly kind: "ball"; readonly x: number; readonly y: number; readonly r: number }
  | { readonly kind: "poly"; readonly points: readonly Vec[] };

export interface BodyInfo {
  readonly handle: number;
  /** Index of the owning part, or STARTER or GOAL. */
  readonly part: number;
  readonly role: string;
  readonly moves: boolean;
  readonly material: MaterialName;
  readonly shapes: Shape[];
  readonly rest: Pose;
}

/** Stand-ins for a part index: the starting finger, and the goal. */
export const STARTER = -1;
export const GOAL = -2;

/** What a simulation knows about its bodies beyond what the engine stores. Append-only. */
export interface Registry {
  readonly bodies: BodyInfo[];
  readonly bodyOfCollider: Map<number, BodyId>;
  readonly strings: StringInfo[];
}

/** A string or rope between points on two bodies, for drawing. */
export interface StringInfo { readonly a: BodyId; readonly from: Vec; readonly b: BodyId; readonly to: Vec }

/**
 * Machines are drawn flat but built in layers, like clockwork on a backboard.
 * `mechanism` bodies pass in front of each other but still meet everything on
 * the main layer. `hook` and `tooth` only ever touch one another. `clear` passes
 * in front of everything and touches nothing.
 */
const LAYERS = {
  main: [0x1, 0x3],
  mechanism: [0x2, 0x1],
  hook: [0x4, 0x8],
  tooth: [0x8, 0x4],
  clear: [0, 0],
} as const;
export type Layer = keyof typeof LAYERS;
const groups = (layer: Layer) => ((LAYERS[layer][0] << 16) | LAYERS[layer][1]) >>> 0;

export interface BodyOptions {
  readonly material: MaterialName;
  readonly layer?: Layer;
  /** Resistance to turning, and to moving at all. Both slow a body in proportion to its speed. */
  readonly angularDamping?: number;
  readonly damping?: number;
  /** Multiple of normal gravity. Negative for things that float, such as a balloon. */
  readonly gravity?: number;
  /** Continuous collision detection, for small fast things that could skip through a shelf. */
  readonly fast?: boolean;
  /** Extra effort in the engine, for a light piece squeezed so hard that it would otherwise tremble. */
  readonly squeezed?: boolean;
}

/** A real spring on a joint: pulls towards `target` with `stiffness`, resisted by `damping`. */
export interface Spring { readonly target: number; readonly stiffness: number; readonly damping: number }

/**
 * Builds one part. Parts describe themselves in their own upright, rightward
 * frame; placement, mirroring, tilt and sturdiness offsets are applied here so
 * no part ever has to think about them.
 */
export class PartBuilder {
  /** The backboard behind this part. */
  readonly frame: BodyId;
  private readonly sign: 1 | -1;

  constructor(
    private readonly world: World,
    private readonly registry: Registry,
    private readonly part: number,
    private readonly place: Pose & { readonly flip: boolean },
    private readonly variation: Variation,
  ) {
    this.sign = place.flip ? -1 : 1;
    const desc = RAPIER.RigidBodyDesc.fixed().setTranslation(place.x, place.y).setRotation(place.angle);
    this.frame = this.register(this.world.createRigidBody(desc).handle, "frame", false, "shelf", { ...place });
  }

  /** A body that can move, positioned in the part's frame. */
  body(role: string, at: Vec, options: BodyOptions): Shaper {
    const rest = this.toWorld(at);
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(rest.x, rest.y)
      .setRotation(rest.angle)
      .setAngularDamping(options.angularDamping ?? 0)
      .setLinearDamping(options.damping ?? 0)
      .setGravityScale(options.gravity ?? 1)
      .setCcdEnabled(options.fast ?? false)
      .setAdditionalSolverIterations(options.squeezed ? 8 : 0);
    const id = this.register(this.world.createRigidBody(desc).handle, role, true, options.material, rest);
    return new Shaper(this, id, options.material, options.layer ?? "main");
  }

  /** Shapes fixed to the backboard. */
  fixed(material: MaterialName = "shelf", layer: Layer = "main"): Shaper {
    return new Shaper(this, this.frame, material, layer);
  }

  /** Pins a body's origin to the board. Angles are measured from its resting pose. */
  hinge(id: BodyId, at: Vec, limits?: readonly [min: number, max: number], spring?: Spring): void {
    const joint = this.join(RAPIER.JointData.revolute(this.mirror(at), { x: 0, y: 0 }), id) as RevoluteImpulseJoint;
    if (limits) joint.setLimits(...(this.sign === 1 ? limits : ([-limits[1], -limits[0]] as const)));
    if (spring) addSpring(joint, { ...spring, target: this.mirrorAngle(spring.target) });
  }

  /** Lets a body slide along `axis` from its resting place without turning. */
  slider(id: BodyId, at: Vec, axis: Vec, limits: readonly [min: number, max: number], spring?: Spring): void {
    const data = RAPIER.JointData.prismatic(this.mirror(at), { x: 0, y: 0 }, this.mirror(axis));
    const joint = this.join(data, id) as PrismaticImpulseJoint;
    joint.setLimits(...limits);
    if (spring) addSpring(joint, spring);
  }

  /** Ties two bodies together with a string that goes slack but never stretches past `length`. */
  tie(a: BodyId, from: Vec, b: BodyId, to: Vec, length: number): void {
    this.world.createImpulseJoint(
      RAPIER.JointData.rope(length, this.mirror(from), this.mirror(to)), this.rigid(a), this.rigid(b), true);
    this.string(a, from, b, to);
  }

  /** Notes where a string runs, for drawing. Does nothing by itself. */
  string(a: BodyId, from: Vec, b: BodyId, to: Vec): void {
    this.registry.strings.push({ a, from: this.mirror(from), b, to: this.mirror(to) });
  }

  mirror(v: Vec): Vec {
    return { x: v.x * this.sign, y: v.y };
  }

  mirrorAngle(angle: number): number {
    return angle * this.sign;
  }

  attach(id: BodyId, desc: ColliderDesc, material: MaterialName, layer: Layer, shape: Shape, mass?: number): void {
    const { density, friction, bounce } = MATERIALS[material];
    const { Min, Average } = RAPIER.CoefficientCombineRule;
    const info = this.registry.bodies[id]!;
    desc
      .setDensity(density)
      .setFriction(friction * this.variation.friction)
      .setRestitution(bounce * this.variation.bounce)
      .setCollisionGroups(groups(layer))
      // The engine averages the two surfaces in a contact, except that grease and felt always win.
      .setFrictionCombineRule(friction === 0 ? Min : Average)
      .setRestitutionCombineRule(bounce === 0 ? Min : Average)
      .setActiveEvents(info.moves ? RAPIER.ActiveEvents.COLLISION_EVENTS : RAPIER.ActiveEvents.NONE);
    if (mass !== undefined) desc.setMass(mass);
    const collider = this.world.createCollider(desc, this.world.getRigidBody(info.handle));
    this.registry.bodyOfCollider.set(collider.handle, id);
    info.shapes.push(shape);
  }

  private join(data: JointData, id: BodyId): ImpulseJoint {
    return this.world.createImpulseJoint(data, this.rigid(this.frame), this.rigid(id), true);
  }

  private rigid(id: BodyId) {
    return this.world.getRigidBody(this.registry.bodies[id]!.handle);
  }

  private toWorld(at: Vec): Pose {
    return { ...add(this.place, rotate(this.mirror(at), this.place.angle)), angle: this.place.angle };
  }

  private register(handle: number, role: string, moves: boolean, material: MaterialName, rest: Pose): BodyId {
    this.registry.bodies.push({ handle, part: this.part, role, moves, material, shapes: [], rest });
    return this.registry.bodies.length - 1;
  }
}

function addSpring(joint: UnitImpulseJoint, spring: Spring): void {
  joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
  joint.configureMotorPosition(spring.target, spring.stiffness, spring.damping);
}

/** Adds shapes to one body, in the part's unmirrored frame. */
export class Shaper {
  constructor(
    private readonly builder: PartBuilder,
    readonly id: BodyId,
    private readonly material: MaterialName,
    private readonly layer: Layer,
  ) {}

  /** The same body, continuing with a different surface or layer. */
  as(material: MaterialName, layer: Layer = this.layer): Shaper {
    return new Shaper(this.builder, this.id, material, layer);
  }

  /** Shapes weigh what their material says, unless told otherwise. */
  ball(r: number, at: Vec = { x: 0, y: 0 }, mass?: number): this {
    const c = this.builder.mirror(at);
    const desc = RAPIER.ColliderDesc.ball(r).setTranslation(c.x, c.y);
    this.builder.attach(this.id, desc, this.material, this.layer, { kind: "ball", ...c, r }, mass);
    return this;
  }

  box(width: number, height: number, at: Vec = { x: 0, y: 0 }, angle = 0, mass?: number): this {
    const c = this.builder.mirror(at);
    const turn = this.builder.mirrorAngle(angle);
    const { sin, cos } = sincos(turn);
    const hx = width / 2, hy = height / 2;
    const corner = (x: number, y: number) => ({ x: c.x + x * cos - y * sin, y: c.y + x * sin + y * cos });
    const points = [corner(-hx, -hy), corner(hx, -hy), corner(hx, hy), corner(-hx, hy)];
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy).setTranslation(c.x, c.y).setRotation(turn);
    this.builder.attach(this.id, desc, this.material, this.layer, { kind: "poly", points }, mass);
    return this;
  }

  /** A convex outline. */
  poly(...outline: Vec[]): this {
    const points = outline.map((p) => this.builder.mirror(p));
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(points.flatMap((p) => [p.x, p.y])));
    if (!desc) throw new Error("degenerate outline");
    this.builder.attach(this.id, desc, this.material, this.layer, { kind: "poly", points });
    return this;
  }

  /** A plank whose top edge runs from `a` to `b`, left to right. */
  plank(a: Vec, b: Vec, thickness = 0.08): this {
    return this.poly(a, b, { x: b.x, y: b.y - thickness }, { x: a.x, y: a.y - thickness });
  }
}
