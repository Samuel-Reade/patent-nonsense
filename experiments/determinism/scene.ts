/**
 * A deliberately chaotic scene: a tumbling pile, a driven paddle, hinges with
 * limits, a sprung slider and fast CCD balls. Any difference in floating-point
 * behaviour or iteration order shows up in the state hash within a second or two.
 */
import type * as R from "@dimforge/rapier2d-deterministic-compat";

type Rapier = typeof R.default;
export const TICKS = 1800;
const DT = 1 / 120;

export function buildScene(RAPIER: Rapier): R.World {
  const world = new RAPIER.World({ x: 0, y: -9.81 });
  world.timestep = DT;
  const events = RAPIER.ActiveEvents.COLLISION_EVENTS;

  const floor = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.5).setTranslation(0, -0.5), floor);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 10).setTranslation(-6, 5), floor);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 10).setTranslation(6, 5), floor);

  const paddle = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicVelocityBased().setTranslation(0, 1.2).setAngvel(1.7),
  );
  world.createCollider(RAPIER.ColliderDesc.cuboid(2.5, 0.1), paddle);

  for (let i = 0; i < 60; i++) {
    const x = -4 + ((i * 37) % 80) / 10;
    const y = 2 + i * 0.35;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y).setRotation(i * 0.13).setCcdEnabled(i % 5 === 0),
    );
    const shape =
      i % 3 === 0
        ? RAPIER.ColliderDesc.ball(0.15 + (i % 4) * 0.03)
        : i % 3 === 1
          ? RAPIER.ColliderDesc.cuboid(0.1, 0.3)
          : RAPIER.ColliderDesc.capsule(0.15, 0.1);
    world.createCollider(shape.setRestitution(0.5).setFriction(0.4).setActiveEvents(events), body);

    if (i % 10 === 0) {
      const joint = world.createImpulseJoint(
        RAPIER.JointData.revolute({ x, y }, { x: 0.4, y: 0 }), floor, body, true,
      ) as R.RevoluteImpulseJoint;
      joint.setLimits(-1.2, 1.2);
    }
    if (i % 10 === 5) {
      const joint = world.createImpulseJoint(
        RAPIER.JointData.prismatic({ x, y }, { x: 0, y: 0 }, { x: 0, y: 1 }), floor, body, true,
      ) as R.PrismaticImpulseJoint;
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      joint.configureMotorPosition(0.5, 40, 0.5);
    }
  }
  return world;
}

export function fnv1a(bytes: Uint8Array, seed = 0x811c9dc5): string {
  let h = seed;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Hash of every body's exact pose and velocity bits, plus the ordered contact log. */
export function stateHash(world: R.World, contactLog: number[]): string {
  const values: number[] = [];
  world.forEachRigidBody((b) => {
    const t = b.translation(), v = b.linvel();
    values.push(t.x, t.y, b.rotation(), v.x, v.y, b.angvel());
  });
  const state = fnv1a(new Uint8Array(new Float64Array(values).buffer));
  const log = fnv1a(new Uint8Array(new Float64Array(contactLog).buffer));
  return `${state}:${log}`;
}

export interface Outcome { hash: string; contacts: number; ms: number }

/** Runs the scene, optionally freezing to a snapshot and thawing at `resumeAt`. */
export function runScene(RAPIER: Rapier, resumeAt?: number): Outcome {
  let world = buildScene(RAPIER);
  const queue = new RAPIER.EventQueue(true);
  const log: number[] = [];
  const t0 = performance.now();
  for (let tick = 0; tick < TICKS; tick++) {
    if (tick === resumeAt) {
      const bytes = world.takeSnapshot();
      world.free();
      world = RAPIER.World.restoreSnapshot(bytes);
    }
    world.step(queue);
    queue.drainCollisionEvents((a, b, started) => log.push(tick, a, b, started ? 1 : 0));
  }
  const ms = performance.now() - t0;
  const out = { hash: stateHash(world, log), contacts: log.length / 4, ms };
  world.free();
  queue.free();
  return out;
}

/** A search to run everywhere. The same seed must try the same ideas and end with the same machine. */
export const SAMPLE = { goal: "bell", level: "sensible", seed: 323 } as const;
