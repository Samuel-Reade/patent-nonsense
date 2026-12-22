export interface Vec { readonly x: number; readonly y: number }
export interface Pose extends Vec { readonly angle: number }

export const DEG = 3.141592653589793 / 180;
const HALF_PI = 1.5707963267948966;

/**
 * Sine and cosine that give identical bits in every browser. `Math.sin` is
 * allowed to differ between engines, which would make the same share link build
 * a slightly different machine; + - * / and sqrt are not.
 */
export function sincos(angle: number): { sin: number; cos: number } {
  const quarter = Math.round(angle / HALF_PI);
  const a = angle - quarter * HALF_PI;
  const a2 = a * a;
  let sin = 1, cos = 1;
  for (let n = 16; n >= 2; n -= 2) {
    sin = 1 - (a2 * sin) / (n * (n + 1));
    cos = 1 - (a2 * cos) / (n * (n - 1));
  }
  sin *= a;
  switch (((quarter % 4) + 4) % 4) {
    case 0: return { sin, cos };
    case 1: return { sin: cos, cos: -sin };
    case 2: return { sin: -sin, cos: -cos };
    default: return { sin: -cos, cos: sin };
  }
}

export function rotate(v: Vec, angle: number): Vec {
  const { sin, cos } = sincos(angle);
  return { x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos };
}

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const scale = (v: Vec, k: number): Vec => ({ x: v.x * k, y: v.y * k });
export const length = (v: Vec): number => Math.sqrt(v.x * v.x + v.y * v.y);

/** Seeded random source (mulberry32). The only randomness allowed in the project. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
