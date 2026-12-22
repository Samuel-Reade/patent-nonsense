import type { World } from "@dimforge/rapier2d-deterministic-compat";
import { GOAL, PartBuilder, STARTER, type BodyId, type BodyInfo, type Registry, type Shape } from "./builder.ts";
import { CONTACT_FREQUENCY, DT, GRAVITY, ticks } from "./constants.ts";
import { GOALS } from "./goals/index.ts";
import type { Blow, BuiltGoal } from "./goals/types.ts";
import type { Machine, Placement } from "./machine.ts";
import { DEG, length, rotate, scale, type Pose, type Vec } from "./math.ts";
import { completeSettings, PARTS } from "./parts/index.ts";
import type { BuiltPart, PartDef, PartView, Pop, Trigger } from "./parts/types.ts";
import { RAPIER } from "./physics.ts";
import { EXACT, type Variation } from "./variation.ts";

/** Two movable bodies from different parts touching or letting go. */
export interface Contact {
  readonly tick: number;
  readonly a: BodyId;
  readonly b: BodyId;
  readonly started: boolean;
}

/** A ball thrown at the machine in place of the finger, for testing parts one at a time. */
export interface Throw {
  readonly from: Vec;
  readonly velocity: Vec;
  readonly radius: number;
  readonly mass: number;
}

export interface SimulationOptions {
  /** What starts the machine. `none` leaves it alone, to prove nothing goes off by itself. */
  readonly start?: "finger" | "none" | Throw;
  readonly variation?: Variation;
  /**
   * Leaves out the part at this index, with everything else (the finger
   * included) exactly where it was. Used to prove that each step matters.
   */
  readonly without?: number;
}

/** Newtons by which a force has to change from one step to the next to wake a body. */
const NOTICEABLE = 0.005;
/** Metres or radians a second. The engine takes anything slower than 0.4 for resting, which is far too fast for a warming toaster. */
const CREEP = 0.001;
/** Metres below the lowest part at which something has fallen off the machine. */
const BELOW = 3;
/** Long enough for any part to come to rest. */
const SETTLE = ticks(1);

type Place = Pose & { readonly flip: boolean };
interface Placed<T> { readonly built: T; readonly place: Place; /** Its movable bodies. */ readonly pieces: readonly BodyId[] }
interface Finger { readonly handle: number; readonly from: Vec; readonly direction: Vec; readonly travel: number }

/** The finger: how far it stands off, how far past contact it presses, and how fast it goes. */
const FINGER = { radius: 0.09, standoff: 0.5, press: 0.16, speed: 1.2 };

/** Physics steps taken by every simulation so far: a clock that runs at the same speed on every computer. */
export const work = { steps: 0 };

/** Everything about a simulation that the engine does not hold. */
interface State {
  readonly registry: Registry;
  readonly variation: Variation;
  readonly parts: readonly Placed<BuiltPart>[];
  readonly goal: Placed<BuiltGoal> | undefined;
  readonly finger: Finger | undefined;
  readonly contacts: readonly Contact[];
  readonly tick: number;
  readonly goalReached: boolean;
  readonly floor: number;
}

/** A frozen simulation. Restoring and carrying on gives the same result as never stopping. */
export interface SavedSimulation { readonly engine: Uint8Array; readonly state: State }

/**
 * One machine in one physics world. Steps at a fixed rate and exposes state;
 * it never decides an outcome. The only thing in it that is moved by hand is
 * the starting finger.
 */
export class Simulation {
  /** Contacts between different parts, in the order they happened. */
  readonly contacts: Contact[];
  tick: number;
  goalReached: boolean;
  /** Nothing is or will be built below here, so whatever falls past it is put to rest. */
  floor: number;
  /** Told whenever two bodies meet, whatever they are: for dust and noise. Hearing about it changes nothing. */
  onTouch: ((a: BodyId, b: BodyId) => void) | undefined;

  private readonly registry: Registry;
  private readonly variation: Variation;
  private readonly queue = new RAPIER.EventQueue(true);
  private readonly parts: Placed<BuiltPart>[];
  private goal: Placed<BuiltGoal> | undefined;
  private finger: Finger | undefined;

  private constructor(private readonly world: World, state: State) {
    this.registry = copyOf(state.registry);
    this.variation = state.variation;
    this.parts = [...state.parts];
    this.goal = state.goal;
    this.finger = state.finger;
    this.contacts = [...state.contacts];
    this.tick = state.tick;
    this.goalReached = state.goalReached;
    this.floor = state.floor;
  }

  /** Builds a machine at rest. The goal can be left off a machine that is still being designed. */
  static build(machine: Pick<Machine, "parts"> & Partial<Machine>, options: SimulationOptions = {}): Simulation {
    const world = new RAPIER.World({ x: 0, y: -GRAVITY });
    world.timestep = DT;
    world.integrationParameters.contact_natural_frequency = CONTACT_FREQUENCY;
    const sim = new Simulation(world, {
      registry: { bodies: [], bodyOfCollider: new Map() }, variation: options.variation ?? EXACT,
      parts: [], goal: undefined, finger: undefined, contacts: [], tick: 0, goalReached: false, floor: -Infinity,
    });
    const start = options.start ?? "finger";
    if (typeof start === "object") sim.addThrownBall(start);
    machine.parts.forEach((part, index) => {
      sim.addPart(part, index === options.without);
      // Same order as when a machine is designed part by part, so the two agree as closely as possible.
      if (index === 0 && start === "finger") sim.addFinger(part);
    });
    if (machine.goal) {
      sim.setGoal(machine.goal);
      sim.floor = Math.min(...sim.bodies.map(({ rest, shapes }) => rest.y - Math.max(0, ...shapes.map(reach)))) - BELOW;
    }
    return sim;
  }

  static restore({ engine, state }: SavedSimulation): Simulation {
    return new Simulation(RAPIER.World.restoreSnapshot(engine), state);
  }

  save(): SavedSimulation {
    const { registry, variation, goal, finger, tick, goalReached, floor } = this;
    return {
      engine: this.world.takeSnapshot(),
      state: {
        registry: copyOf(registry), variation, parts: [...this.parts], goal, finger, contacts: [...this.contacts], tick, goalReached, floor,
      },
    };
  }

  get bodies(): readonly BodyInfo[] { return this.registry.bodies; }
  get partCount(): number { return this.parts.length; }
  get hasGoal(): boolean { return this.goal !== undefined; }

  /** Adds a part at rest. With `missing`, only its place in the order is kept. */
  addPart(part: Machine["parts"][number], missing = false): void {
    const index = this.parts.length;
    this.parts.push({ built: { fired: () => false }, place: this.placeOf(index, part), pieces: [] });
    if (!missing) this.fillGap(index, part);
  }

  /** Puts a part, at rest, in a place in the order that was kept for one. */
  fillGap(index: number, part: Machine["parts"][number]): void {
    const place = this.placeOf(index, part);
    const def: PartDef = PARTS[part.type];
    const builder = new PartBuilder(this.world, this.registry, index, place, this.variation);
    const built = def.build(builder, completeSettings(part.type, part.settings));
    this.parts[index] = { built, place, pieces: this.piecesOf(index) };
    if (built.pops) this.listen(built.pops.skin, built.pops.newtons);
  }

  setGoal(goal: Machine["goal"]): void {
    const place = this.placeOf(GOAL, goal);
    const built = GOALS[goal.type].build(new PartBuilder(this.world, this.registry, GOAL, place, this.variation));
    this.goal = { built, place, pieces: this.piecesOf(GOAL) };
    if (built.pops) this.listen(built.pops.skin, built.pops.newtons);
    for (const { body, newtons } of built.sensitive ?? []) this.listen(body, newtons);
  }

  /**
   * Moves the part or goal added last to where it comes to rest when left alone.
   * Loaded springs and stacked things give a little, and by its turn a part has
   * been standing for seconds. `alone` is the same thing without a machine.
   */
  settle(alone: Pick<Machine, "parts"> & Partial<Machine>): void {
    const { friction, bounce } = this.variation;
    const still = Simulation.build(alone, { start: "none", variation: { ...EXACT, friction, bounce } });
    while (still.tick < SETTLE) still.step();
    const first = this.registry.bodies.length - still.bodies.length;
    still.bodies.forEach(({ moves, rest: from }, id) => {
      if (!moves) return;
      const { rest } = this.registry.bodies[first + id]!, to = still.pose(id), body = this.rigid(first + id);
      body.setTranslation({ x: rest.x + to.x - from.x, y: rest.y + to.y - from.y }, false);
      body.setRotation(rest.angle + to.angle - from.angle, false);
    });
    still.free();
  }

  step(): void {
    this.moveFinger();
    for (const { built, place, pieces } of this.goal ? [...this.parts, this.goal] : this.parts) {
      // Forces depend on nothing but a part's own pieces, so while those are asleep the last ones still hold.
      if (!built.forces || pieces.every((id) => this.rigid(id).isSleeping())) continue;
      for (const [id, force] of built.forces(this.viewFrom(place))) {
        const body = this.rigid(id);
        const applied = body.userForce(), before = place.angle === 0 ? applied : rotate(applied, -place.angle);
        body.resetForces(false);
        const mirrored = { x: place.flip ? -force.x : force.x, y: force.y };
        // Under a steady force a body may fall asleep, but not while it is still creeping along.
        const awake = length({ x: mirrored.x - before.x, y: mirrored.y - before.y }) > NOTICEABLE
          || length(body.linvel()) > CREEP || Math.abs(body.angvel()) > CREEP;
        body.addForce(place.angle === 0 ? mirrored : rotate(mirrored, place.angle), awake);
      }
    }
    this.world.step(this.queue);
    this.tick++;
    work.steps++;
    if (this.tick % 30 === 0) this.restFallen();
    this.readContacts();
  }

  hasFired(part: number): boolean {
    const { built, place } = this.parts[part]!;
    return built.fired(this.viewFrom(place));
  }

  /** Whether a powered part is switched on. */
  isRunning(part: number): boolean {
    const { built, place } = this.parts[part]!;
    return built.running?.(this.viewFrom(place)) ?? false;
  }

  /** Whether a body has burst. It is still listed, but nothing can touch it. */
  popped(id: BodyId): boolean {
    return !this.rigid(id).isEnabled();
  }

  /** World pose of a body. */
  pose(id: BodyId): Pose {
    const body = this.rigid(id);
    const { x, y } = body.translation();
    return { x, y, angle: body.rotation() };
  }

  velocity(id: BodyId): Vec {
    const { x, y } = this.rigid(id).linvel();
    return { x, y };
  }

  velocityAt(id: BodyId, point: Vec): Vec {
    const { x, y } = this.rigid(id).velocityAtPoint(point);
    return { x, y };
  }

  centreOfMass(id: BodyId): Vec {
    const { x, y } = this.rigid(id).worldCom();
    return { x, y };
  }

  kineticEnergy(id: BodyId): number {
    const body = this.rigid(id);
    const speed = length(body.linvel()), spin = body.angvel();
    return 0.5 * body.mass() * speed * speed + 0.5 * body.principalInertia() * spin * spin;
  }

  /** Whether the finger is still on its way out or back. */
  get fingerMoving(): boolean {
    return this.finger !== undefined && this.tick < 2 * fingerTicks(this.finger);
  }

  /** Releases the engine's memory, which the garbage collector cannot see. */
  free(): void {
    this.queue.free();
    this.world.free();
  }

  /** Asks the engine to report contacts on a body that press harder than this. */
  private listen(id: BodyId, newtons: number): void {
    const rigid = this.rigid(id);
    for (let i = 0; i < rigid.numColliders(); i++) {
      const collider = rigid.collider(i);
      collider.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS | RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
      collider.setContactForceEventThreshold(newtons);
    }
  }

  private rigid(id: BodyId) {
    return this.world.getRigidBody(this.registry.bodies[id]!.handle);
  }

  private piecesOf(part: number): BodyId[] {
    return this.registry.bodies.flatMap((body, id) => body.part === part && body.moves ? [id] : []);
  }

  private placeOf(index: number, p: Placement): Place {
    const offset = this.variation.offset(index);
    return { x: p.x + offset.x, y: p.y + offset.y, angle: (p.tilt ?? 0) * DEG, flip: p.flip ?? false };
  }

  private viewFrom(place: Place): PartView {
    const sign = place.flip ? -1 : 1;
    const toLocal = (v: Vec): Vec => {
      const r = place.angle === 0 ? v : rotate(v, -place.angle);
      return { x: r.x * sign, y: r.y };
    };
    return {
      pose: (id) => {
        const p = this.pose(id);
        return { ...toLocal({ x: p.x - place.x, y: p.y - place.y }), angle: (p.angle - place.angle) * sign };
      },
      velocity: (id) => toLocal(this.velocity(id)),
      popped: (id) => this.popped(id),
    };
  }

  private addFinger(first: Machine["parts"][number]): void {
    const trigger: Trigger = PARTS[first.type].trigger(completeSettings(first.type, first.settings));
    const orient = (v: Vec) => rotate({ x: first.flip ? -v.x : v.x, y: v.y }, (first.tilt ?? 0) * DEG);
    const { min, max } = trigger.zone;
    const middle = orient({ x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 });
    const direction = orient(trigger.direction);
    const from = {
      x: first.x + middle.x - direction.x * FINGER.standoff,
      y: first.y + middle.y - direction.y * FINGER.standoff,
    };
    // Depth of the zone along the push, so the finger always reaches what it is meant to touch.
    const depth = Math.abs(trigger.direction.x) * (max.x - min.x) + Math.abs(trigger.direction.y) * (max.y - min.y);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(from.x, from.y));
    this.addStarterBall(body.handle, "finger", "leather", from, RAPIER.ColliderDesc.ball(FINGER.radius), FINGER.radius);
    this.finger = { handle: body.handle, from, direction, travel: FINGER.standoff + depth / 2 + FINGER.press - FINGER.radius };
  }

  private addThrownBall({ from, velocity, radius, mass }: Throw): void {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(from.x, from.y).setLinvel(velocity.x, velocity.y).setCcdEnabled(true));
    this.addStarterBall(body.handle, "thrown ball", "steel", from, RAPIER.ColliderDesc.ball(radius).setMass(mass), radius);
  }

  private addStarterBall(
    handle: number, role: string, material: BodyInfo["material"], from: Vec,
    desc: InstanceType<typeof RAPIER.ColliderDesc>, r: number,
  ): void {
    const collider = this.world.createCollider(
      desc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), this.world.getRigidBody(handle));
    this.registry.bodies.push({
      handle, part: STARTER, role, moves: true, material,
      shapes: [{ kind: "ball", x: 0, y: 0, r, material }], rest: { ...from, angle: 0 },
    });
    this.registry.bodyOfCollider.set(collider.handle, this.registry.bodies.length - 1);
  }

  /** Out, then back the way it came. A pure function of the tick, so replays agree. */
  private moveFinger(): void {
    if (!this.finger || !this.fingerMoving) return;
    const { handle, from, direction, travel } = this.finger;
    const out = fingerTicks(this.finger);
    const progress = this.tick < out ? this.tick + 1 : out * 2 - this.tick - 1;
    const reach = scale(direction, (travel * progress) / out);
    this.world.getRigidBody(handle).setNextKinematicTranslation({ x: from.x + reach.x, y: from.y + reach.y });
  }

  private readContacts(): void {
    const { bodies, bodyOfCollider } = this.registry;
    this.queue.drainCollisionEvents((c1, c2, started) => {
      const a = bodyOfCollider.get(c1), b = bodyOfCollider.get(c2);
      if (a === undefined || b === undefined) return;
      if (started) this.onTouch?.(a, b);
      const A = bodies[a]!, B = bodies[b]!;
      if (A.moves && B.moves && A.part !== B.part) this.contacts.push({ tick: this.tick, a, b, started });
    });

    const blows: Blow[] = [];
    this.queue.drainContactForceEvents((event) => {
      const newtons = event.totalForceMagnitude();
      const a = bodyOfCollider.get(event.collider1()), b = bodyOfCollider.get(event.collider2());
      if (a === undefined || b === undefined) return;
      for (const [body, by] of [[a, b], [b, a]] as const) {
        const { part } = bodies[body]!;
        if (part === GOAL) blows.push({ body, newtons });
        const pops = (part === GOAL ? this.goal : this.parts[part])?.built.pops;
        if (pops?.skin === body && pops.point === by && newtons >= pops.newtons) this.pop(pops);
      }
    });
    if (this.goal && !this.goalReached) this.goalReached = this.goal.built.reached(this.viewFrom(this.goal.place), blows);
  }

  /** Falling for ever is hard work for the engine and makes no difference to anyone. */
  private restFallen(): void {
    this.registry.bodies.forEach(({ moves, handle }) => {
      if (!moves) return;
      const body = this.world.getRigidBody(handle);
      if (!body.isSleeping() && body.translation().y < this.floor) body.sleep();
    });
  }

  /** Takes a burst skin out of the world, and wakes whatever was hanging from it. */
  private pop({ skin }: Pop): void {
    const { part } = this.registry.bodies[skin]!;
    this.rigid(skin).setEnabled(false);
    this.registry.bodies.forEach((body, id) => {
      if (body.part === part && body.moves && id !== skin) this.rigid(id).wakeUp();
    });
  }
}

const copyOf = ({ bodies, bodyOfCollider }: Registry): Registry =>
  ({ bodies: [...bodies], bodyOfCollider: new Map(bodyOfCollider) });

/** How far a shape extends from the middle of its body, whichever way up it is. */
const reach = (shape: Shape) => shape.kind === "ball" ? length(shape) + shape.r : Math.max(...shape.points.map(length));

const fingerTicks = (finger: Finger) => ticks(finger.travel / FINGER.speed);
