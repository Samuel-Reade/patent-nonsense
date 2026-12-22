import { decode, encode, LinkError, type Shared, type Unreadable } from "../share/link.ts";
import type { Machine } from "../sim/machine.ts";

/** A link to exactly this machine, laid out just as it is. Undefined if it is too big to fit in one. */
export function linkTo(machine: Machine): string | undefined {
  try {
    const code = encode(machine);
    decode(code);
    return `${location.origin}${location.pathname}#${code}`;
  } catch {
    return undefined;
  }
}

/** The machine in the address of the page, if there is one, or why there is not. */
export function arrival(): Shared | { readonly why: Unreadable } | undefined {
  const code = location.hash.slice(1);
  if (!code) return undefined;
  try {
    return decode(code);
  } catch (error) {
    return { why: error instanceof LinkError ? error.why : "damaged" };
  }
}

export const EXCUSES: Readonly<Record<Unreadable, string>> = {
  damaged: "That link has lost something on the way here, so this is a different machine.",
  newer: "That link is from a newer version of this page. Reloading might help. Meanwhile, here is a different machine.",
  "too big": "That link describes something far too big, so here is a different machine.",
};

/** Sets the address of the page without adding to the visitor's history. */
export const setAddress = (link: string | undefined): void => {
  if (location.href !== (link ?? location.href.replace(/#.*/, ""))) history.replaceState(null, "", link ?? location.pathname + location.search);
};

/** Puts text on the clipboard. Browsers may refuse. */
export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
