import { createRandom, type Vec } from "../sim/math.ts";
import type { Wash } from "./palette.ts";

/**
 * One mark on the paper. Drawings are plain data, with outlines as SVG path
 * text in metres, y upwards, so they can be made and tested without a canvas.
 */
export interface Mark {
  readonly path: string;
  /** Colour laid inside the outline. */
  readonly wash?: Wash;
  /** Width of the pen line along the path, in metres. */
  readonly line?: number;
  /** Filled in with ink. */
  readonly solid?: boolean;
  /**
   * Gets a heavy edge at the lower right. Patent draughtsmen drew as if the
   * light came from the upper left, however the thing was turned.
   */
  readonly shaded?: boolean;
  /** Stays upright while the body turns: light and shadow on things that roll. */
  readonly upright?: boolean;
  /** Drawn over everything that moves, such as the front of a pot with something in it. */
  readonly front?: boolean;
  /** Drawn before the rest of the part, so that pieces like drops of tea run together. */
  readonly under?: boolean;
  /** Drawn in paper instead of ink, on something dark. */
  readonly light?: boolean;
  /** Too fine to bother with from far away. */
  readonly fine?: boolean;
  /** Opacity, for light and air. */
  readonly alpha?: number;
}
type Style = Omit<Mark, "path">;

/** Pen widths, in metres. */
export const FINE = 0.007;
export const LINE = 0.013;
export const BOLD = 0.022;

/** A pen that remembers its marks. The same seed always gives the same hand. */
export class Ink {
  readonly marks: Mark[] = [];
  private readonly random: () => number;
  private style: Style = {};

  constructor(seed: number) {
    this.random = createRandom(seed);
  }

  /** Gives every mark made by `draw` some extra style. */
  with(style: Style, draw: () => void): this {
    const before = this.style;
    this.style = { ...before, ...style };
    draw();
    this.style = before;
    return this;
  }

  /** An outline with colour inside and a heavy edge on its shadow side. */
  shape(path: string, wash: Wash, line = LINE): this {
    return this.mark(path, { wash, line, shaded: true });
  }

  /** Colour alone. */
  wash(path: string, wash: Wash): this { return this.mark(path, { wash }); }
  /** A line of even width. */
  trace(path: string, line = LINE): this { return this.mark(path, { line, fine: line <= FINE }); }
  /** Solid ink. */
  solid(path: string): this { return this.mark(path, { solid: true }); }

  /** A single confident stroke: a slight bow, swelling in the middle and tapering at the ends. */
  stroke(a: Vec, b: Vec, width = LINE): this { return this.strokes([[a, b]], width); }

  strokes(lines: readonly (readonly [Vec, Vec])[], width = FINE): this {
    return this.mark(lines.map(([a, b]) => this.sliver(a, b, width)).join(""), { solid: true, fine: width <= FINE });
  }

  /** Parallel strokes across the inside of an outline. Several angles make cross-hatching. */
  hatch(outline: readonly Vec[], degrees: number, gap = 0.035, width = FINE): this {
    return this.strokes(hatchLines(outline, (degrees * Math.PI) / 180, gap, () => this.random()), width);
  }

  /** Little dots here and there within an outline. */
  stipple(outline: readonly Vec[], count: number, r = 0.008): this {
    const xs = outline.map((p) => p.x), ys = outline.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    let dots = "";
    for (let i = 0, tries = 0; i < count && tries < count * 8; tries++) {
      const p = { x: x0 + (x1 - x0) * this.random(), y: y0 + (y1 - y0) * this.random() };
      if (!inside(p, outline)) continue;
      dots += circle(p, r * (0.6 + 0.8 * this.random()));
      i++;
    }
    return this.mark(dots, { solid: true, fine: true });
  }

  /** A few hairs either way. */
  wobble(size: number): number { return (this.random() - 0.5) * 2 * size; }

  private mark(path: string, style: Style): this {
    this.marks.push({ path, ...style, ...this.style });
    return this;
  }

  private sliver(a: Vec, b: Vec, width: number): string {
    const dx = b.x - a.x, dy = b.y - a.y, size = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = -dy / size, ny = dx / size;
    const bow = this.wobble(Math.min(0.012, size * 0.012));
    const mid = (k: number) => ({ x: (a.x + b.x) / 2 + nx * (bow + k), y: (a.y + b.y) / 2 + ny * (bow + k) });
    // A curve only reaches halfway to its control point.
    return `M${at(a)}Q${at(mid(width))} ${at(b)}Q${at(mid(-width))} ${at(a)}Z`;
  }
}

const n = (v: number) => String(Math.round(v * 1e4) / 1e4);
const at = (p: Vec) => `${n(p.x)} ${n(p.y)}`;

export const circle = ({ x, y }: Vec, r: number, ry = r): string =>
  `M${n(x + r)} ${n(y)}A${n(r)} ${n(ry)} 0 1 0 ${n(x - r)} ${n(y)}A${n(r)} ${n(ry)} 0 1 0 ${n(x + r)} ${n(y)}Z`;

/** Part of a circle, from one angle to another, anticlockwise. Degrees. */
export function arc({ x, y }: Vec, r: number, from: number, to: number): string {
  const point = (degrees: number) => {
    const a = (degrees * Math.PI) / 180;
    return at({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
  };
  return `M${point(from)}A${n(r)} ${n(r)} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to)}`;
}

export const polygon = (points: readonly Vec[]): string => `${polyline(points)}Z`;
export const polyline = (points: readonly Vec[]): string => points.map((p, i) => `${i ? "L" : "M"}${at(p)}`).join("");

/** A smooth curve through all the points. */
export function curve(points: readonly Vec[], closed = false): string {
  const count = points.length;
  const point = (i: number) => points[closed ? (i + count) % count : Math.min(count - 1, Math.max(0, i))]!;
  let path = `M${at(point(0))}`;
  for (let i = 0; i < (closed ? count : count - 1); i++) {
    const [p0, p1, p2, p3] = [point(i - 1), point(i), point(i + 1), point(i + 2)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    path += `C${at(c1)} ${at(c2)} ${at(p2)}`;
  }
  return closed ? `${path}Z` : path;
}

export const corners = (x0: number, y0: number, x1: number, y1: number): Vec[] =>
  [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

/** Pairs of numbers as points. */
export function points(...numbers: number[]): Vec[] {
  return Array.from({ length: numbers.length / 2 }, (_, i) => ({ x: numbers[2 * i]!, y: numbers[2 * i + 1]! }));
}

/** Many-sided stand-in for a circle, for hatching inside. */
export const round = ({ x, y }: Vec, r: number, ry = r): Vec[] => Array.from({ length: 28 }, (_, i) => {
  const a = (i / 28) * 2 * Math.PI;
  return { x: x + r * Math.cos(a), y: y + ry * Math.sin(a) };
});

/** Where parallel lines cross the inside of an outline, which need not be convex. */
function hatchLines(outline: readonly Vec[], angle: number, gap: number, random: () => number): [Vec, Vec][] {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const turned = outline.map((p) => ({ x: p.x * cos + p.y * sin, y: p.y * cos - p.x * sin }));
  const ys = turned.map((p) => p.y), low = Math.min(...ys), high = Math.max(...ys);
  const back = (x: number, y: number): Vec => ({ x: x * cos - y * sin, y: x * sin + y * cos });
  const lines: [Vec, Vec][] = [];
  for (let y = low + gap / 2; y < high; y += gap * (0.92 + 0.16 * random())) {
    const cuts = turned.flatMap((a, i) => {
      const b = turned[(i + 1) % turned.length]!;
      return a.y > y === b.y > y ? [] : [a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)];
    }).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const from = cuts[i]!, to = cuts[i + 1]!, loose = Math.min(0.012, (to - from) * 0.1);
      if (to - from > 0.012) lines.push([back(from + loose * random(), y), back(to - loose * random(), y)]);
    }
  }
  return lines;
}

export function inside(p: Vec, outline: readonly Vec[]): boolean {
  let within = false;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) within = !within;
  });
  return within;
}
