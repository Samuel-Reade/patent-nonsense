import type { MaterialName } from "../sim/constants.ts";

/** Iron-gall ink, cream paper, and the one red that means "look here". */
export const INK = "#211c18";
export const PAPER = "#f3ead3";
export const RED = "#b3261e";

/** The paint box: a few flat washes, already mixed with the paper underneath. */
export const WASHES = {
  bare: "#fbf5e4",
  wood: "#dfc593",
  brown: "#a8764c",
  brass: "#e0b84f",
  red: "#c9604a",
  blue: "#a3b9bf",
  slate: "#6f8791",
  sage: "#a9b79a",
  toast: "#d8a258",
  tea: "#a85f2c",
  glow: "#f6d774",
  dark: "#5a534a",
  black: "#2c2723",
} as const;
export type Wash = keyof typeof WASHES;

/** What plain, unnamed pieces are painted with. */
export const WASH_OF: Record<MaterialName, Wash> = {
  wood: "wood", bone: "bare", shelf: "wood", steel: "blue", rubber: "red", clay: "dark", tin: "blue", leather: "brown",
  bronze: "brass", felt: "sage", iron: "dark", tyre: "black", latex: "red", toast: "toast", china: "bare", tea: "tea",
  fish: "blue", paper: "bare", greased: "slate",
};
