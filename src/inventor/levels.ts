/** How ridiculous a machine should be. */
export interface Level {
  readonly name: string;
  readonly steps: readonly [min: number, max: number];
  /** Largest board, in metres, that a machine may sprawl over. */
  readonly board: { readonly width: number; readonly height: number };
  /** Times one part type may be used. */
  readonly repeats: number;
  /** Duration, in seconds, that the search steers towards. */
  readonly pace: number;
}

export const LEVELS = {
  sensible: { name: "Sensible", steps: [4, 6], board: { width: 16, height: 9 }, repeats: 2, pace: 10 },
  silly: { name: "Silly", steps: [7, 10], board: { width: 20, height: 12 }, repeats: 2, pace: 16 },
  unreasonable: { name: "Unreasonable", steps: [11, 15], board: { width: 36, height: 22 }, repeats: 2, pace: 26 },
} as const satisfies Record<string, Level>;
export type LevelName = keyof typeof LEVELS;
export const LEVEL_NAMES = Object.keys(LEVELS) as LevelName[];
