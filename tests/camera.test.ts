import { expect, test } from "vitest";
import { Camera, type Area } from "../src/render/camera.ts";
import type { View } from "../src/render/painter.ts";

const WHOLE: Area = { x: -10, y: -6, width: 20, height: 12 };
function cameraOf(width: number, height: number): Camera {
  const camera = new Camera();
  camera.size = { width, height };
  camera.covered = 50;
  camera.setWhole(WHOLE);
  camera.cut(camera.overview);
  return camera;
}
/** Where a point in the world is on the page. */
const onPage = (camera: Camera, view: View, x: number, y: number) =>
  ({ x: (x - view.x) * view.zoom + camera.size.width / 2, y: camera.size.height / 2 - (y - view.y) * view.zoom });

test.each([[1400, 620], [360, 400], [390, 844]])("the overview shows everything, clear of the buttons, at %i by %i", (width, height) => {
  const camera = cameraOf(width, height), { overview } = camera;
  const low = onPage(camera, overview, WHOLE.x, WHOLE.y), high = onPage(camera, overview, WHOLE.x + WHOLE.width, WHOLE.y + WHOLE.height);
  expect(low.x).toBeGreaterThanOrEqual(-1e-6);
  expect(low.y).toBeLessThanOrEqual(height + 1e-6);
  expect(high.x).toBeLessThanOrEqual(width + 1e-6);
  expect(high.y).toBeGreaterThanOrEqual(camera.covered - 1e-6);
});

test("a close-up is never further away than the overview", () => {
  const camera = cameraOf(1400, 620);
  expect(camera.closeUp({ x: -10, y: -6, width: 30, height: 20 })).toEqual(camera.overview);
  expect(camera.closeUp({ x: 0, y: 0, width: 3, height: 2 }).zoom).toBeGreaterThan(camera.overview.zoom);
});

test("on a phone it stays by the action when what comes next is too far off", () => {
  const camera = cameraOf(360, 400), near = { x: 8, y: 3 };
  const view = camera.closeUp({ x: -9, y: -5, width: 18, height: 9 }, near);
  expect(view.zoom).toBeGreaterThan(camera.overview.zoom * 2);
  const { x, y } = onPage(camera, view, near.x, near.y);
  expect(x).toBeGreaterThan(20);
  expect(x).toBeLessThan(340);
  expect(y).toBeGreaterThan(20);
  expect(y).toBeLessThan(380);
});

test("gliding arrives, does not overshoot, and does not depend on the frame rate", () => {
  const ends = [240, 60, 20].map((rate) => {
    const camera = cameraOf(1400, 620), to = { x: 5, y: 2, zoom: 160 }, seen: number[] = [];
    for (let i = 0; i < rate / 2; i++) {
      camera.glide(to, 1 / rate);
      seen.push(camera.view.x);
    }
    expect(Math.max(...seen)).toBeLessThanOrEqual(5);
    const halfway = camera.view.x;
    let steps = 0;
    while (camera.glide(to, 1 / rate)) expect(++steps).toBeLessThan(rate * 5);
    expect(camera.view).toEqual(to);
    return halfway;
  });
  expect(ends[1]).toBeCloseTo(ends[0]!, 6);
  expect(ends[2]).toBeCloseTo(ends[0]!, 6);
});

test("something fast stays in sight while the camera is still catching up", () => {
  const camera = cameraOf(400, 400);
  camera.cut({ x: 0, y: 0, zoom: 100 });
  for (let i = 0; i < 60; i++) {
    const x = i * 0.15;
    camera.glide({ x, y: 0, zoom: 100 }, 1 / 60, { x, y: 0 });
    const spot = onPage(camera, camera.view, x, 0);
    expect(spot.x).toBeGreaterThan(0);
    expect(spot.x).toBeLessThan(400);
  }
});

test("magnifying keeps the point under the pointer where it is", () => {
  const camera = cameraOf(1000, 600), { view } = camera;
  const world = { x: view.x + (700 - 500) / view.zoom, y: view.y + (300 - 100) / view.zoom };
  camera.magnify(2, 700, 100);
  const after = onPage(camera, camera.view, world.x, world.y);
  expect(after.x).toBeCloseTo(700, 6);
  expect(after.y).toBeCloseTo(100, 6);
});

test("the drawing cannot be dragged out of reach", () => {
  const camera = cameraOf(1000, 600);
  camera.pan(1e6, -1e6);
  expect(camera.view.x).toBeGreaterThanOrEqual(WHOLE.x);
  expect(camera.view.y).toBeGreaterThanOrEqual(WHOLE.y);
});

test("spare room at the bottom moves nothing on the page, and changes nothing about where to look", () => {
  const camera = cameraOf(1400, 620), area = { x: 2, y: -5, width: 3, height: 2 }, far = { x: -9, y: -5, width: 18, height: 9 }, near = { x: 8, y: 3 };
  const seen = () => [camera.view, camera.overview, camera.closeUp(area), camera.closeUp(far, near)].flatMap((view) => [onPage(camera, view, 1, 2), onPage(camera, view, -3, -4)]);
  for (const [width, height] of [[1400, 620], [360, 400]] as const) {
    camera.size = { width, height };
    camera.setSpare(0);
    camera.cut(camera.overview);
    const before = seen();
    camera.size = { width, height: height + 70 };
    camera.setSpare(70);
    seen().forEach(({ x, y }, i) => {
      expect(x).toBeCloseTo(before[i]!.x, 6);
      expect(y).toBeCloseTo(before[i]!.y, 6);
    });
  }
});
