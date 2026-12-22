import type { Order, Tried } from "../inventor/invent.ts";
import { MOST_FAMILIES, Race } from "../inventor/race.ts";
import type { Mended } from "../inventor/repair.ts";
import type { Machine } from "../sim/machine.ts";
import type { Findings, InspectReport, InventReport, Job, MendReport } from "./inventor.worker.ts";

/** Milliseconds before a search has to settle for what it has. */
const TIME_LIMIT = 60_000;

/** One search for each core, less one for the page and one for everything else on the computer. */
export const familiesHere = (): number => Math.min(MOST_FAMILIES, Math.max(1, navigator.hardwareConcurrency - 2));

/** Sets a worker to a job. */
function hire<Report>(job: Job, on: { heard(report: Report): void; failed(): void }): Worker {
  const worker = new Worker(new URL("./inventor.worker.ts", import.meta.url), { type: "module" });
  worker.addEventListener("message", ({ data }: MessageEvent<Report>) => on.heard(data));
  worker.addEventListener("error", (event) => {
    console.error(event.message);
    on.failed();
  });
  worker.postMessage(job);
  return worker;
}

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
  const workers = Array.from({ length: families }, (_, family) => hire<InventReport>({ kind: "invent", order, family }, {
    heard(news) {
      if (news) race.hear(family, news);
      else race.end(family);
      if (news?.tried) on.tried(news.tried);
      if (race.over) finish();
    },
    failed() {
      race.end(family);
      if (race.over) finish();
    },
  }));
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

/** Mends a machine in the background, or fails to. Returns a function that cancels. */
export function mendInBackground(
  machine: Machine, on: { tried(tried: Tried): void; proving(): void; done(mended: Mended | undefined): void },
): () => void {
  const worker = hire<MendReport>({ kind: "mend", machine }, {
    heard(report) {
      if ("done" in report) finish(report.mended);
      else if (report.tried) on.tried(report.tried);
      else on.proving();
    },
    failed: () => finish(undefined),
  });
  const timer = setTimeout(() => finish(undefined), TIME_LIMIT);
  function stop(): void {
    clearTimeout(timer);
    worker.terminate();
  }
  function finish(mended: Mended | undefined): void {
    stop();
    on.done(mended);
  }
  return stop;
}

/** Runs a machine once in the background, and then many times with everything a little out of place. Returns a function that cancels. */
export function inspectInBackground(machine: Machine, on: { found(findings: Findings): void; ran?(worked: boolean): void }): () => void {
  const worker = hire<InspectReport>({ kind: "inspect", machine }, {
    heard(report) {
      if ("worked" in report) return on.ran?.(report.worked);
      on.found(report.findings);
      if (!on.ran) worker.terminate();
    },
    failed: () => worker.terminate(),
  });
  return () => worker.terminate();
}
