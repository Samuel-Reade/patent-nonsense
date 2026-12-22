import type { MaterialName } from "../sim/constants.ts";

/** What a thing sounds like when struck: a few pure tones that die away, and a puff of noise. */
export interface Voice {
  /** Hertz, share of the loudness, and seconds to die away to a thousandth, for something about 15 cm across. */
  readonly tones: readonly (readonly [hertz: number, share: number, seconds: number])[];
  readonly noise?: { readonly hertz: number; readonly sharpness: number; readonly share: number; readonly seconds: number };
}

const wood: Voice = { tones: [[310, 0.6, 0.17], [780, 0.3, 0.09]], noise: { hertz: 900, sharpness: 0.8, share: 0.25, seconds: 0.05 } };
const soft: Voice = { tones: [[120, 0.8, 0.17]], noise: { hertz: 320, sharpness: 0.6, share: 0.3, seconds: 0.09 } };

export const VOICES: Readonly<Record<MaterialName, Voice>> = {
  wood,
  shelf: wood,
  bone: { tones: [[1750, 0.5, 0.08], [2900, 0.3, 0.05]], noise: { hertz: 2600, sharpness: 1, share: 0.3, seconds: 0.03 } },
  steel: { tones: [[1850, 0.4, 0.36], [3170, 0.25, 0.24], [4920, 0.12, 0.14]], noise: { hertz: 4200, sharpness: 1, share: 0.15, seconds: 0.02 } },
  tin: { tones: [[620, 0.4, 0.45], [1490, 0.3, 0.36], [2310, 0.2, 0.24]], noise: { hertz: 1800, sharpness: 0.7, share: 0.2, seconds: 0.05 } },
  iron: { tones: [[440, 0.35, 1.1], [1130, 0.35, 0.9], [2050, 0.25, 0.65], [3380, 0.15, 0.4]], noise: { hertz: 2400, sharpness: 0.8, share: 0.2, seconds: 0.04 } },
  bronze: { tones: [[440, 0.3, 3], [880, 0.45, 4], [1056, 0.3, 3.3], [1320, 0.22, 2.6], [1760, 0.25, 1.9], [2640, 0.12, 1]], noise: { hertz: 3000, sharpness: 1, share: 0.12, seconds: 0.025 } },
  greased: { tones: [[540, 0.4, 0.12], [1240, 0.25, 0.07]], noise: { hertz: 1500, sharpness: 0.8, share: 0.2, seconds: 0.04 } },
  clay: { tones: [[230, 0.6, 0.16], [520, 0.3, 0.09]], noise: { hertz: 700, sharpness: 0.7, share: 0.3, seconds: 0.05 } },
  china: { tones: [[2350, 0.4, 0.34], [3890, 0.3, 0.22]], noise: { hertz: 5000, sharpness: 1, share: 0.15, seconds: 0.02 } },
  rubber: { tones: [[165, 0.8, 0.22], [330, 0.2, 0.11]], noise: { hertz: 420, sharpness: 0.7, share: 0.15, seconds: 0.05 } },
  tyre: { tones: [[88, 0.85, 0.3], [190, 0.35, 0.17]], noise: { hertz: 260, sharpness: 0.6, share: 0.25, seconds: 0.1 } },
  leather: { tones: [[130, 0.7, 0.18], [270, 0.25, 0.09]], noise: { hertz: 520, sharpness: 0.6, share: 0.3, seconds: 0.08 } },
  toast: { tones: [[420, 0.2, 0.05]], noise: { hertz: 2300, sharpness: 0.5, share: 0.4, seconds: 0.1 } },
  tea: { tones: [[620, 0.5, 0.11], [940, 0.3, 0.08]] },
  fish: { tones: [[140, 0.5, 0.13]], noise: { hertz: 900, sharpness: 0.5, share: 0.35, seconds: 0.13 } },
  paper: { tones: [], noise: { hertz: 3200, sharpness: 0.4, share: 0.3, seconds: 0.1 } },
  latex: { tones: [[210, 0.4, 0.11]], noise: { hertz: 1200, sharpness: 1.5, share: 0.2, seconds: 0.06 } },
  felt: soft,
};
