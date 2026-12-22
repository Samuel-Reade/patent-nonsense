import type { Order, Tried } from "../inventor/invent.ts";
import { MOST_FAMILIES, Race } from "../inventor/race.ts";
import type { Machine } from "../sim/machine.ts";
import type { Assignment, Report } from "./inventor.worker.ts";

/** Milliseconds before a search has to settle for what it has. */
const TIME_LIMIT = 60_000;

/** One search for each core, less one for the page and one for everything else on the computer. */
export const familiesHere = (): number => Math.min(MOST_FAMILIES, Math.max(1, navigator.hardwareConcurrency - 2));

/**
 * Invents a machine without holding up the page, by racing several searches in
 * the background. Returns a function that cancels. Cancelling ends the workers
 * outright, so it takes effect at once even in the middle of a long check.
 */
export function inventInBackground(
  order: Order, on: { tried(tried: Tried): void; done(machine: Machine | undefined): void }, families = familiesHere(),
): () => void {
  const race = new Race(families);
  let stopped = false;
  const workers = Array.from({ length: families }, (_, family) => {
    const worker = new Worker(new URL("./inventor.worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data: news }: MessageEvent<Report>) => {
      if (news) race.hear(family, news);
      else race.end(family);
      if (news?.tried) on.tried(news.tried);
      if (race.over) finish();
    });
    worker.addEventListener("error", (event) => {
      console.error(event.message);
      race.end(family);
      if (race.over) finish();
    });
    worker.postMessage({ order, family } satisfies Assignment);
    return worker;
  });
  const timer = setTimeout(finish, TIME_LIMIT);
  function stop(): void {
    stopped = true;
    clearTimeout(timer);
    for (const worker of workers) worker.terminate();
  }
  function finish(): void {
    if (stopped) return;
    stop();
    on.done(race.winner?.machine);
  }
  return stop;
}
