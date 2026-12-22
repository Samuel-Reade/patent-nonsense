import { createRandom } from "../sim/math.ts";
import { INK, PAPER } from "./palette.ts";

const SIZE = 640;

/** A square of old paper that repeats without a seam: flecks, fibres, and a little foxing. */
export function makePaper(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d")!, random = createRandom(1890);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, SIZE, SIZE);
  /** Repeats whatever is drawn near an edge on the opposite one. */
  const everywhere = (draw: (x: number, y: number) => void) => {
    const x = random() * SIZE, y = random() * SIZE;
    for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) draw(x + dx, y + dy);
  };
  for (let i = 0; i < 26; i++) {
    const r = 40 + random() * 90, warm = random() < 0.6;
    everywhere((x, y) => {
      const blot = g.createRadialGradient(x, y, 0, x, y, r);
      blot.addColorStop(0, warm ? "rgb(214 184 126 / 0.055)" : "rgb(255 252 240 / 0.14)");
      blot.addColorStop(1, "rgb(255 250 235 / 0)");
      g.fillStyle = blot;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    });
  }
  g.strokeStyle = g.fillStyle = INK;
  for (let i = 0; i < 520; i++) {
    const angle = random() * Math.PI, long = 3 + random() * 9, bend = (random() - 0.5) * 5;
    g.globalAlpha = 0.03 + random() * 0.05;
    g.lineWidth = 0.6;
    everywhere((x, y) => {
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(angle) * long / 2 + bend, y + Math.sin(angle) * long / 2, x + Math.cos(angle) * long, y + Math.sin(angle) * long);
      g.stroke();
    });
  }
  for (let i = 0; i < 900; i++) {
    const size = 0.4 + random() * 0.8;
    g.globalAlpha = 0.05 + random() * 0.12;
    everywhere((x, y) => g.fillRect(x, y, size, size));
  }
  return canvas;
}
