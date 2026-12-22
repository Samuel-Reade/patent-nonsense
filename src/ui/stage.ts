import { drawPlain, type Scene } from "../render/plain.ts";

/** The canvas, kept sharp at any size. Whoever drew last is redrawn when it changes. */
export class Stage {
  private scene: Scene | undefined;

  constructor(private readonly canvas: HTMLCanvasElement) {
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  draw(scene: Scene): void {
    this.scene = scene;
    drawPlain(this.canvas.getContext("2d")!, scene);
  }

  private resize(): void {
    const { width, height } = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(width * devicePixelRatio));
    this.canvas.height = Math.max(1, Math.round(height * devicePixelRatio));
    if (this.scene) this.draw(this.scene);
  }
}
