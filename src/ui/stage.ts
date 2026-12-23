import { Camera, type Area } from "../render/camera.ts";
import { Painter, type Scene } from "../render/painter.ts";
import type { Vec } from "../sim/math.ts";

/** Longest slice of real time caught up in one frame, so a slow device slows down instead of freezing. */
const LONGEST_FRAME = 0.1;
/** Height of the row of buttons over the top of the drawing. */
const COVERED = 50;
/** Sharper than this only costs time. */
const DENSEST = 2;
/** Page pixels within which a press that trembles is not a drag. */
const TREMBLE = 5;

/** Part of the drawing to look at, the middle of the action in it, and anything that must not be lost from sight. */
export interface Focus { readonly area: Area; readonly near: Vec; readonly keep?: Vec }

/** A hold on something in the drawing, until it is let go. Places are in metres. */
export interface Grip { move(to: Vec): void; drop(): void }

/** Whatever is on the stage: a machine being run, invented or taken apart. */
export interface Act {
  /** Moves on by some seconds of real time. Returns false once nothing more will happen. */
  advance(seconds: number): boolean;
  /** What there is to see, at so many pixels to the metre. */
  scene(zoom: number): Scene;
  /** Takes hold of something, if there is anything to take hold of. `pixel` is the size of one, in metres. */
  grab?(at: Vec, pixel: number): Grip | undefined;
  /** Acts on a key pressed on the drawing, if it means anything here. */
  key?(event: KeyboardEvent): boolean;
  /** Nothing has happened yet. */
  readonly waiting?: boolean;
  /** Changes too fast for the camera to glide after. */
  readonly jumpy?: boolean;
  /** Everything there is, and what to look at. */
  readonly whole: Area;
  focus(): Focus | undefined;
}

/** The drawing on the page: keeps it sharp, points the camera, and draws only when something has changed. */
export class Stage {
  readonly camera = new Camera();
  /** Follow the action, show everything, or stay where the visitor put it. */
  private looking: "follow" | "whole" | "by hand" = "whole";
  private act: Act | undefined;
  private readonly painter: Painter;
  /** Set while the visitor has hold of something. */
  private grip: (Grip & { readonly finger: number; /** Where on the drawing it was pressed. */ readonly from: Vec; dragging: boolean }) | undefined;
  private request = 0;
  private last = 0;
  /** Milliseconds between frames of late, for measuring. */
  readonly pace: number[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onLook: (looking: Stage["looking"]) => void, /** Pixels the drawing has gained at the bottom for the time being. */ private readonly spare = () => 0) {
    this.painter = new Painter(canvas.getContext("2d", { alpha: false })!, 1);
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    // Nothing runs while the page is hidden, and no time has passed when it comes back.
    document.addEventListener("visibilitychange", () => (this.last = performance.now()));
    this.takeControl();
    this.look(this.usual);
  }

  /** Puts something new on the stage. */
  show(act: Act, cut = true): void {
    this.act = act;
    this.grip = undefined;
    this.camera.setWhole(act.whole);
    if (this.looking === "by hand") this.look(this.usual);
    if (cut) this.cut();
    this.wake();
  }

  look(how: Stage["looking"], cut = calm.matches): void {
    this.looking = how;
    this.onLook(how);
    if (how !== "by hand" && this.act && cut) this.cut();
    this.wake();
  }

  magnify(factor: number): void {
    this.look("by hand");
    this.camera.magnify(factor);
  }

  /** Jumps to the action if the view is following it, for those who would rather it did not slide about. */
  catchUp(): void { if (this.looking === "follow") this.cut(); }

  private cut(): void { this.camera.cut(this.target()); }

  /** Keeps drawing for as long as anything moves. */
  wake(): void {
    if (this.request) return;
    this.last = performance.now();
    this.request = requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    const { act, camera } = this;
    this.request = 0;
    if (!act) return;
    const passed = Math.max(0, now - this.last), seconds = Math.min(LONGEST_FRAME, passed / 1000);
    this.last = now;
    this.pace.push(passed);
    if (this.pace.length > 3600) this.pace.shift();
    const busy = act.advance(seconds);
    camera.setWhole(act.whole);
    if (act.jumpy && this.looking !== "by hand") this.cut();
    const gliding = !this.grip && this.looking !== "by hand" && !calm.matches && camera.glide(this.target(), seconds, this.looking === "follow" ? act.focus()?.keep : undefined);
    this.painter.draw(act.scene(camera.view.zoom), camera.view);
    if (busy || gliding) this.request = requestAnimationFrame(this.frame);
  };

  /** Whether there is space to show a whole machine at a useful size. */
  get roomy(): boolean { return !handheld.matches; }

  /** How to look at things until told otherwise: all of it, keeping still, unless it would be too small to make out. */
  get usual(): "follow" | "whole" { return this.roomy || calm.matches ? "whole" : "follow"; }

  private target() {
    // Before the start a big page shows the whole machine. A small one could only show it too small to make out.
    const waiting = this.act!.waiting === true && this.roomy;
    const focus = this.looking === "follow" && !waiting ? this.act!.focus() : undefined;
    return focus ? this.camera.closeUp(focus.area, focus.near) : this.camera.overview;
  }

  private resize(): void {
    const { width, height } = this.canvas.getBoundingClientRect(), density = Math.min(DENSEST, devicePixelRatio);
    this.canvas.width = Math.max(1, Math.round(width * density));
    this.canvas.height = Math.max(1, Math.round(height * density));
    const { camera } = this, before = { width: camera.size.width, height: camera.size.height - camera.spare };
    camera.size = { width: Math.max(1, width), height: Math.max(1, height) };
    camera.setSpare(this.spare());
    this.camera.covered = COVERED;
    this.painter.setDensity(density);
    if (!this.act) return;
    // Gaining or losing spare room is no reason to look elsewhere.
    const same = Math.abs(before.width - camera.size.width) < 1 && Math.abs(before.height - (camera.size.height - camera.spare)) < 1;
    if (this.looking !== "by hand" && !same) this.cut();
    this.painter.draw(this.act.scene(this.camera.view.zoom), this.camera.view);
  }

  /** Dragging, pinching, scrolling and arrow keys. Any of them takes over from the camera. */
  private takeControl(): void {
    const { canvas, camera } = this, fingers = new Map<number, Vec>();
    const spot = (e: PointerEvent | WheelEvent): Vec => {
      const { left, top } = canvas.getBoundingClientRect();
      return { x: e.clientX - left, y: e.clientY - top };
    };
    canvas.addEventListener("pointerdown", (e) => {
      const { grip: held } = this, at = spot(e);
      // Whoever is dragging something needs no other fingers, but two that land together are for magnifying.
      if (held?.dragging) return;
      if (held) fingers.set(held.finger, held.from);
      this.grip = undefined;
      canvas.setPointerCapture(e.pointerId);
      const grip = fingers.size === 0 && e.button === 0 ? this.act?.grab?.(camera.worldAt(at), 1 / camera.view.zoom) : undefined;
      if (grip) this.grip = { ...grip, finger: e.pointerId, from: at, dragging: false };
      else fingers.set(e.pointerId, at);
      this.wake();
    });
    canvas.addEventListener("pointermove", (e) => {
      const { grip } = this, to = spot(e);
      if (grip?.finger === e.pointerId) {
        grip.dragging ||= Math.hypot(to.x - grip.from.x, to.y - grip.from.y) >= TREMBLE;
        if (grip.dragging) grip.move(camera.worldAt(to));
        return this.wake();
      }
      const from = fingers.get(e.pointerId);
      if (!from) return;
      if (this.looking !== "by hand" && Math.hypot(to.x - from.x, to.y - from.y) < TREMBLE) return;
      const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
      fingers.set(e.pointerId, to);
      if (this.looking !== "by hand") this.look("by hand");
      if (other) {
        const apart = (p: Vec) => Math.hypot(p.x - other.x, p.y - other.y) || 1;
        camera.magnify(apart(to) / apart(from), (to.x + other.x) / 2, (to.y + other.y) / 2);
      }
      const share = other ? 0.5 : 1;
      camera.pan((to.x - from.x) * share, (to.y - from.y) * share);
      this.wake();
    });
    for (const end of ["pointerup", "pointercancel"] as const) canvas.addEventListener(end, (e) => {
      fingers.delete(e.pointerId);
      if (this.grip?.finger !== e.pointerId) return;
      const { grip } = this;
      this.grip = undefined;
      grip.drop();
      this.wake();
    });
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (this.looking !== "by hand") this.look("by hand");
      const { x, y } = spot(e);
      camera.magnify(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), x, y);
      this.wake();
    }, { passive: false });
    canvas.addEventListener("keydown", (e) => {
      if (this.act?.key?.(e)) {
        e.preventDefault();
        return this.wake();
      }
      const step = 60, pan = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      const zoom = { "+": 1.25, "=": 1.25, "-": 0.8 }[e.key];
      if (!pan && !zoom) return;
      e.preventDefault();
      if (this.looking !== "by hand") this.look("by hand");
      if (pan) camera.pan(pan[0]!, pan[1]!);
      if (zoom) camera.magnify(zoom);
      this.wake();
    });
  }
}

/** Whether the visitor has asked for less movement. */
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Whether the page is the size of a phone, either way up. The same sizes as in the style sheet. */
const handheld = matchMedia("(max-width: 48rem), (max-height: 30rem) and (orientation: landscape)");
