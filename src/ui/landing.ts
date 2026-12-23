import { frameOf, type Area } from "../render/camera.ts";
import { Painter, type View } from "../render/painter.ts";
import type { Machine } from "../sim/machine.ts";
import { Player } from "./player.ts";
import { calm } from "./stage.ts";

/** Longest slice of real time caught up in one frame. */
const LONGEST_FRAME = 0.1;
/** Sharper than this only costs time. */
const DENSEST = 2;
/** Seconds the machine stands still before each run, and after it. */
const BEFORE = 1.2, AFTER = 1.5;
/** Page pixels kept clear round the machine. */
const EDGE = 40, NARROW_EDGE = 16;

/** Whether the landing page is showing. The class is set and taken away by `arrival.js`. */
export const landing = () => document.documentElement.classList.contains("landing");

/** Runs a machine over and over beside the words on the landing page, until the visitor goes in. */
export function showOff(canvas: HTMLCanvasElement, words: HTMLElement, pause: HTMLButtonElement, machine: Machine): void {
  const nobody = { changed() {}, told() {}, heard() {}, popped() {} };
  const player = new Player(machine, nobody), painter = new Painter(canvas.getContext("2d", { alpha: false })!, 1);
  const whole = frameOf(player.simulation.bodies, 0.1);
  let view: View = { x: 0, y: 0, zoom: 1 }, last = performance.now(), still = 0, paused = false;

  const draw = () => painter.draw(player.scene(), view);
  const watcher = new ResizeObserver(() => {
    if (!landing()) return;
    const { width, height, left, top } = canvas.getBoundingClientRect(), density = Math.min(DENSEST, devicePixelRatio);
    canvas.width = Math.max(1, Math.round(width * density));
    canvas.height = Math.max(1, Math.round(height * density));
    painter.setDensity(density);
    const text = words.getBoundingClientRect();
    view = beside({ width, height }, { right: text.right - left, top: text.top - top }, whole);
    draw();
  });
  watcher.observe(canvas);
  watcher.observe(words);

  pause.hidden = false;
  pause.addEventListener("click", () => {
    paused = !paused;
    pause.textContent = paused ? "Play" : "Pause";
  });

  const frame = (now: number) => {
    if (!landing()) {
      watcher.disconnect();
      player.simulation.free();
      return;
    }
    const seconds = Math.min(LONGEST_FRAME, Math.max(0, now - last) / 1000);
    last = now;
    if (!calm.matches && !paused) {
      if (player.advance(seconds)) still = 0;
      else if ((still += seconds) > (player.phase === "ready" ? BEFORE : AFTER)) {
        still = 0;
        if (player.phase === "ready") player.start();
        else player.reset();
      }
      draw();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** The view that puts a machine to the right of the words, or above them on a narrow page. */
function beside(page: { width: number; height: number }, words: { right: number; top: number }, whole: Area): View {
  const above = words.right > page.width * 0.7, edge = above ? NARROW_EDGE : EDGE;
  // All of it would be too small to make out on a phone, so there it is the half with the start and the end in it.
  const area = above ? { x: whole.x + whole.width / 2, y: whole.y + whole.height * 0.2, width: whole.width / 2, height: whole.height * 0.8 } : whole;
  const left = above ? edge : words.right + edge, right = page.width - edge, top = edge, bottom = above ? words.top - edge : page.height - edge;
  const zoom = Math.max(1, Math.min((right - left) / area.width, (bottom - top) / area.height));
  return {
    x: area.x + area.width / 2 - ((left + right) / 2 - page.width / 2) / zoom,
    y: area.y + area.height / 2 + ((top + bottom) / 2 - page.height / 2) / zoom, zoom,
  };
}
