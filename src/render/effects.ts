import type { BodyId, BodyInfo } from "../sim/builder.ts";
import { DT } from "../sim/constants.ts";
import type { Knock } from "../sim/knocks.ts";
import { createRandom, rotate, type Vec } from "../sim/math.ts";
import { arc, BOLD, circle, curve, Ink, LINE, points, polygon, type Mark } from "./ink.ts";

/**
 * Dust, ink and flying scraps. Pure decoration, driven by knocks that really
 * happened, and timed by the simulation, so they slow down when it does.
 */
type Effect = { readonly tick: number; readonly seconds: number; draw(ink: Ink, age: number, random: () => number): void };

/** Knocks harder than this, in metres per second, raise dust, and harder than that splash ink. */
const DUSTY = 1.3, SPLASHY = 3.2;
/** Materials that give a little when they land. */
const SOFT = new Set(["rubber", "latex", "tyre", "toast"]);
const SQUASH = { seconds: 0.16, most: 0.2 };

export class Effects {
  private effects: Effect[] = [];
  private readonly squashed = new Map<BodyId, Knock>();

  knock(knock: Knock, bodies: readonly BodyInfo[]): void {
    const { tick, at, way, jolt, body } = knock, { material, shapes } = bodies[body]!;
    const round = shapes.length === 1 && shapes[0]!.kind === "ball";
    if (round && SOFT.has(material) && jolt > 0.8) this.squashed.set(body, knock);
    if (jolt < DUSTY || (!round && material !== "iron")) return;
    const size = Math.min(1, (jolt - DUSTY) / 4), side = { x: -way.y, y: way.x };
    this.effects.push({
      tick, seconds: 0.45,
      draw(ink, age, random) {
        // Puffs rolling away to either side.
        for (const lean of [-1, 1]) for (let i = 0; i < 2 + Math.round(size * 2); i++) {
          const far = (0.1 + 0.24 * random() + size * 0.16) * Math.sqrt(age), up = 0.03 + 0.11 * random() * age, r = (0.022 + 0.04 * random()) * (0.6 + age);
          const p = { x: at.x + side.x * lean * far + way.x * up, y: at.y + side.y * lean * far + way.y * up };
          ink.with({ alpha: 1 - age }, () => ink.trace(arc(p, r, 200 * random(), 200 * random() + 240), LINE));
        }
      },
    });
    if (jolt < SPLASHY) return;
    this.effects.push({
      tick, seconds: 0.3,
      draw(ink, age, random) {
        const rays = Array.from({ length: 7 }, (_, i): [Vec, Vec] => {
          const u = rotate(way, (i / 6 - 0.5) * 2.7 + (random() - 0.5) * 0.25), from = 0.08 + 0.22 * age, to = from + (0.09 + 0.12 * random()) * (1 - age);
          return [{ x: at.x + u.x * from, y: at.y + u.y * from }, { x: at.x + u.x * to, y: at.y + u.y * to }];
        });
        ink.strokes(rays, BOLD);
        for (let i = 0; i < 5; i++) {
          const u = rotate(way, (random() - 0.5) * 2.6), far = (0.15 + 0.35 * random()) * Math.sqrt(age);
          ink.with({ alpha: 1 - age * age }, () => ink.solid(circle({ x: at.x + u.x * far, y: at.y + u.y * far }, 0.008 + 0.012 * random())));
        }
      },
    });
  }

  /** A balloon is no more. */
  burst(tick: number, at: Vec, r: number): void {
    this.effects.push({
      tick, seconds: 0.22,
      draw(ink, age, random) {
        const spikes = Array.from({ length: 22 }, (_, i) => {
          const u = rotate({ x: 1, y: 0 }, (i / 22) * 2 * Math.PI), far = r * (i % 2 ? 0.75 : 1.15 + 0.35 * random()) * (0.85 + 0.35 * age);
          return { x: at.x + u.x * far, y: at.y + u.y * far };
        });
        ink.with({ alpha: 1 - age ** 3 }, () => ink.shape(polygon(spikes), "bare", BOLD));
      },
    }, {
      tick, seconds: 1.1,
      draw(ink, age, random) {
        for (let i = 0; i < 9; i++) {
          const u = rotate({ x: 1, y: 0 }, random() * 2 * Math.PI), far = r * (0.7 + 1.1 * random()) * (1 - (1 - age) ** 3), size = r * (0.16 + 0.16 * random());
          const middle = { x: at.x + u.x * far, y: at.y + u.y * far - 1.5 * age * age }, turn = random() * 6 + age * 7 * (random() - 0.5);
          const scrap = points(-1, -0.4, -0.2, 0.3, 0.9, 0.5, 0.5, -0.1, 0.7, -0.6).map((p) => {
            const q = rotate({ x: p.x * size, y: p.y * size }, turn);
            return { x: middle.x + q.x, y: middle.y + q.y };
          });
          ink.with({ alpha: Math.min(1, 3 * (1 - age)) }, () => ink.shape(curve(scrap, true), "red"));
        }
      },
    });
  }

  /** Rings of sound from a bell. */
  ring(tick: number, at: Vec): void {
    for (let i = 0; i < 4; i++) this.effects.push({
      tick: tick + Math.round((i * 0.2) / DT), seconds: 0.95,
      draw(ink, age) {
        const r = 0.75 + 0.7 * age;
        for (const middle of [0, 180]) ink.with({ alpha: 1 - age }, () => ink.trace(arc(at, r, middle - 34, middle + 34), BOLD));
      },
    });
  }

  marks(tick: number): Mark[] {
    this.effects = this.effects.filter((e) => (tick - e.tick) * DT < e.seconds);
    const ink = new Ink(1);
    for (const effect of this.effects) {
      if (effect.tick > tick) continue;
      effect.draw(ink, ((tick - effect.tick) * DT) / effect.seconds, createRandom(effect.tick * 7919));
    }
    return ink.marks;
  }

  /** How squashed each soft ball is, and which way. */
  squash(tick: number): Map<BodyId, Vec> {
    const now = new Map<BodyId, Vec>();
    for (const [body, { tick: from, jolt, way }] of this.squashed) {
      const age = ((tick - from) * DT) / SQUASH.seconds;
      if (age >= 1) this.squashed.delete(body);
      else if (age >= 0) {
        const amount = Math.min(SQUASH.most, jolt * 0.04) * Math.sin(Math.PI * Math.sqrt(age));
        now.set(body, { x: way.x * amount, y: way.y * amount });
      }
    }
    return now;
  }
}
