import type { BodyInfo, StringInfo } from "../sim/builder.ts";
import type { MaterialName } from "../sim/constants.ts";
import { add, rotate, type Pose } from "../sim/math.ts";

/**
 * Stand-in drawing: the physics outlines and nothing else, so what you see is
 * exactly what collides. The patent drawing replaces this in milestone 4.
 */
const FILL: Record<MaterialName, string> = {
  wood: "#c9a06a", bone: "#efe6cf", shelf: "#6f675c", steel: "#7f93a8", rubber: "#c65a46", clay: "#b5683c",
  tin: "#a9b2b8", leather: "#7a4a2c", bronze: "#d3a536", greased: "#8a9a86", felt: "#5d7a4f",
  iron: "#4a4d52", tyre: "#35322f", latex: "#d8584a", toast: "#c98a3f", china: "#dfe7ea", tea: "#8a4b1f", fish: "#7fa6b5", paper: "#fbfaf5",
};

const RED = "#b3261e";

export interface Frame { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export function frameOf(bodies: readonly BodyInfo[], margin = 0.6): Frame {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { rest, shapes } of bodies) {
    const cos = Math.cos(rest.angle), sin = Math.sin(rest.angle);
    for (const shape of shapes) {
      const reach = shape.kind === "ball" ? shape.r : 0;
      for (const p of shape.kind === "ball" ? [shape] : shape.points) {
        const x = rest.x + p.x * cos - p.y * sin, y = rest.y + p.x * sin + p.y * cos;
        x0 = Math.min(x0, x - reach); x1 = Math.max(x1, x + reach);
        y0 = Math.min(y0, y - reach); y1 = Math.max(y1, y + reach);
      }
    }
  }
  return { x: x0 - margin, y: y0 - margin, width: x1 - x0 + 2 * margin, height: y1 - y0 + 2 * margin };
}

export interface Scene {
  readonly frame: Frame;
  readonly bodies: readonly BodyInfo[];
  readonly poses: readonly Pose[];
  readonly strings: readonly StringInfo[];
  /** Bodies that have burst. */
  readonly popped?: ReadonlySet<number>;
  /** Parts at work right now. */
  readonly lit?: ReadonlySet<number>;
  /** A part (or the goal) that was tried and rejected. */
  readonly crossedOut?: number;
}

export function drawPlain(g: CanvasRenderingContext2D, { frame, bodies, poses, strings, popped, lit, crossedOut }: Scene): void {
  const { width, height } = g.canvas;
  const zoom = Math.min(width / frame.width, height / frame.height);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = "#f6f0e1";
  g.fillRect(0, 0, width, height);
  g.setTransform(zoom, 0, 0, -zoom,
    (width - frame.width * zoom) / 2 - frame.x * zoom, (height + frame.height * zoom) / 2 + frame.y * zoom);
  g.lineJoin = "round";
  g.strokeStyle = "#2b2620";
  g.lineWidth = 0.02;
  for (const { a, from, b, to } of strings) {
    if (popped?.has(a) || popped?.has(b)) continue;
    const start = add(poses[a]!, rotate(from, poses[a]!.angle)), end = add(poses[b]!, rotate(to, poses[b]!.angle));
    g.beginPath();
    g.moveTo(start.x, start.y);
    g.lineTo(end.x, end.y);
    g.stroke();
  }
  bodies.forEach((body, id) => {
    if (popped?.has(id)) return;
    const pose = poses[id]!;
    const busy = lit?.has(body.part) ?? false;
    g.save();
    g.globalAlpha = body.part === crossedOut ? 0.35 : 1;
    g.translate(pose.x, pose.y);
    g.rotate(pose.angle);
    g.fillStyle = FILL[body.material];
    g.strokeStyle = busy ? RED : "#2b2620";
    g.lineWidth = busy ? 0.035 : 0.018;
    for (const shape of body.shapes) {
      g.beginPath();
      if (shape.kind === "ball") g.arc(shape.x, shape.y, shape.r, 0, Math.PI * 2);
      else {
        shape.points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.closePath();
      }
      g.fill();
      g.stroke();
      if (shape.kind === "ball") {
        // A spoke, so that rolling shows.
        g.beginPath();
        g.moveTo(shape.x, shape.y);
        g.lineTo(shape.x + shape.r, shape.y);
        g.stroke();
      }
    }
    g.restore();
  });
  const rejected = bodies.filter((b) => b.part === crossedOut);
  if (rejected.length === 0) return;
  const { x, y, width: w, height: h } = frameOf(rejected, 0.1);
  g.strokeStyle = RED;
  g.lineWidth = 0.07;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y + h);
  g.moveTo(x, y + h);
  g.lineTo(x + w, y);
  g.stroke();
}
