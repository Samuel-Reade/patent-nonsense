import { invent, type News, type Order } from "../inventor/invent.ts";
import { loadPhysics } from "../sim/physics.ts";

/** One search out of several for the same order. */
export interface Assignment { readonly order: Order; readonly family: number }
/** `undefined` means that the search has run out of attempts. */
export type Report = News | undefined;

/** Searches until the page, having heard enough, ends this worker. */
addEventListener("message", async ({ data: { order, family } }: MessageEvent<Assignment>) => {
  await loadPhysics();
  for (const news of invent(order, family)) postMessage(news satisfies Report);
  postMessage(undefined satisfies Report);
});
