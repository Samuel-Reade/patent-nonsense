import type { BodyInfo } from "../sim/builder.ts";
import type { Vec } from "../sim/math.ts";
import type { View } from "./painter.ts";

/** Part of the world, in metres. */
export interface Area { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** Pixels to the metre when as close as the visitor can get. */
const CLOSEST = 420;
/** Pixels to the metre below which a part is too small to follow. */
const LEGIBLE = 62;
/** Seconds the camera takes, more or less, to catch up. */
const LAG = 0.42;
/** Share of the view, in the middle, that whatever is happening must stay within. */
const SAFE = 0.84;

/**
 * Where the drawing is seen from. Follows the action until the visitor takes
 * over. Speeds are eased with a critically damped spring, which can change its
 * mind at any time without a jolt.
 */
export class Camera {
  view: View = { x: 0, y: 0, zoom: 50 };
  /** Size of the window onto the world, in page pixels. */
  size = { width: 1, height: 1 };
  /** Pixels along the top that are covered by buttons, so that nothing worth seeing goes there. */
  covered = 0;
  /** Pixels along the bottom that are only there for now, and that the view makes no use of. */
  spare = 0;
  private speed = { x: 0, y: 0, zoom: 0 };
  private whole: Area = { x: 0, y: 0, width: 1, height: 1 };

  /** Everything there is. The camera never needs to be further away than this. */
  setWhole(area: Area): void { this.whole = area; }

  /** The view that just takes in an area. */
  fit(area: Area, closest = CLOSEST): View {
    const { width, height } = this.size, zoom = Math.min(closest, width / area.width, (height - this.spare - this.covered) / area.height);
    return { x: area.x + area.width / 2, y: area.y + (area.height + (this.covered - this.spare) / zoom) / 2, zoom };
  }

  /** The place in the world that is under a point in the window. */
  worldAt({ x, y }: Vec): Vec {
    const { view, size } = this;
    return { x: view.x + (x - size.width / 2) / view.zoom, y: view.y - (y - size.height / 2) / view.zoom };
  }

  get overview(): View { return this.fit(this.whole); }

  /**
   * The view for following something: near enough to see it, but no further
   * away than the overview. If the area is too big for that, it stays by
   * `near`, looking towards the rest.
   */
  closeUp(area: Area, near?: Vec): View {
    const { width } = this.size, height = this.size.height - this.spare, overview = this.overview;
    let close = this.fit(area, Math.min(width, height) / 3.3);
    if (near && close.zoom < LEGIBLE) {
      const lead = (from: number, to: number, seen: number) => from + Math.min(seen, Math.max(-seen, to - from));
      const reach = 0.3 / LEGIBLE;
      const lower = (zoom: number) => this.spare / 2 / zoom;
      close = { x: lead(near.x, close.x, width * reach), y: lead(near.y, close.y + lower(close.zoom), height * reach) - lower(LEGIBLE), zoom: LEGIBLE };
    }
    if (close.zoom <= overview.zoom) return overview;
    // Do not show more of the empty paper round the edge than necessary.
    const hold = (at: number, from: number, extent: number, seen: number) =>
      seen >= extent ? from + extent / 2 : Math.min(from + extent - seen / 2, Math.max(from + seen / 2, at));
    const lower = this.spare / 2 / close.zoom;
    return {
      x: hold(close.x, this.whole.x, this.whole.width, width / close.zoom),
      y: hold(close.y + lower, this.whole.y, this.whole.height + this.covered / close.zoom, height / close.zoom) - lower,
      zoom: close.zoom,
    };
  }

  /** Changes the spare room at the bottom. What is in the view stays where it is on the page. */
  setSpare(pixels: number): void {
    this.view = { ...this.view, y: this.view.y - (pixels - this.spare) / 2 / this.view.zoom };
    this.spare = pixels;
  }

  cut(to: View): void {
    this.view = to;
    this.speed = { x: 0, y: 0, zoom: 0 };
  }

  /** Eases towards a view. `keep` stays in sight whatever happens. Returns whether there is still some way to go. */
  glide(to: View, seconds: number, keep?: Vec): boolean {
    if (seconds <= 0) return true;
    const { view, speed } = this;
    const x = damp(view.x, to.x, speed.x, seconds), y = damp(view.y, to.y, speed.y, seconds);
    const zoom = damp(Math.log(view.zoom), Math.log(to.zoom), speed.zoom, seconds, LAG * 1.5);
    this.speed = { x: x.speed, y: y.speed, zoom: zoom.speed };
    this.view = { x: x.at, y: y.at, zoom: Math.exp(zoom.at) };
    if (keep) this.holdInSight(keep);
    const px = Math.max(Math.abs(view.x - to.x), Math.abs(view.y - to.y)) * view.zoom;
    if (px > 0.3 || Math.abs(view.zoom / to.zoom - 1) > 0.002) return true;
    this.cut(to);
    return false;
  }

  /** Moves the paper by some pixels. */
  pan(dx: number, dy: number): void {
    const { x, y, zoom } = this.view, { whole } = this;
    this.cut({
      x: Math.min(whole.x + whole.width, Math.max(whole.x, x - dx / zoom)),
      y: Math.min(whole.y + whole.height, Math.max(whole.y, y + dy / zoom)), zoom,
    });
  }

  /** Magnifies about a point in the window, which stays where it is. */
  magnify(factor: number, px = this.size.width / 2, py = this.size.height / 2): void {
    const { x, y, zoom } = this.view;
    const next = Math.min(CLOSEST, Math.max(this.overview.zoom * 0.8, zoom * factor));
    const dx = px - this.size.width / 2, dy = this.size.height / 2 - py;
    this.cut({ x: x + dx / zoom - dx / next, y: y + dy / zoom - dy / next, zoom: next });
  }

  private holdInSight({ x, y }: Vec): void {
    const w = (this.size.width / this.view.zoom) * SAFE / 2, h = (this.size.height / this.view.zoom) * SAFE / 2;
    this.view = {
      x: Math.min(x + w, Math.max(x - w, this.view.x)), y: Math.min(y + h, Math.max(y - h, this.view.y)), zoom: this.view.zoom,
    };
  }
}

/** One step of a critically damped spring, exact for any step size. */
function damp(from: number, to: number, speed: number, seconds: number, lag = LAG): { at: number; speed: number } {
  const omega = 2 / lag, away = from - to, decay = Math.exp(-omega * seconds), carry = speed + omega * away;
  return { at: to + (away + carry * seconds) * decay, speed: (speed - omega * carry * seconds) * decay };
}

/** The space a set of bodies takes up at rest. */
export function frameOf(bodies: readonly BodyInfo[], margin = 0.6): Area {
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

/** An area big enough for some points, with room round the edge. */
export function around(points: readonly Vec[], margin: number): Area {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x = Math.min(...xs) - margin, y = Math.min(...ys) - margin;
  return { x, y, width: Math.max(...xs) + margin - x, height: Math.max(...ys) + margin - y };
}
