import { inspecting } from "../inventor/checks.ts";
import { invent, type News, type Order } from "../inventor/invent.ts";
import { mend, type Mended, type MendingNews } from "../inventor/repair.ts";
import type { Machine } from "../sim/machine.ts";
import { loadPhysics } from "../sim/physics.ts";
import type { RunReport } from "../sim/run.ts";

/** Something to do away from the page: one search out of several for the same order, a repair, or an inspection. */
export type Job =
  | { readonly kind: "invent"; readonly order: Order; readonly family: number }
  | { readonly kind: "mend"; readonly machine: Machine }
  | { readonly kind: "inspect"; readonly machine: Machine };

/** What happened when the machine was run once, without the long list of every contact. */
export type Findings = Omit<RunReport, "contacts">;
/** `undefined` means that a search has run out of attempts. */
export type InventReport = News | undefined;
export type MendReport = MendingNews | { readonly done: true; readonly mended: Mended | undefined };
export type InspectReport = { readonly findings: Findings } | { readonly worked: boolean };

/** Works until it is done or the page, having heard enough, ends this worker. */
addEventListener("message", async ({ data: job }: MessageEvent<Job>) => {
  await loadPhysics();
  if (job.kind === "invent") {
    for (const news of invent(job.order, job.family)) postMessage(news satisfies InventReport);
    postMessage(undefined satisfies InventReport);
  } else if (job.kind === "mend") {
    const mending = mend(job.machine);
    let next = mending.next();
    for (; !next.done; next = mending.next()) if (next.value.tried || next.value.proving) postMessage(next.value satisfies MendReport);
    postMessage({ done: true, mended: next.value } satisfies MendReport);
  } else {
    for (const found of inspecting(job.machine)) {
      if ("worked" in found) postMessage(found satisfies InspectReport);
      else {
        const { contacts: _, ...findings } = found.report;
        postMessage({ findings } satisfies InspectReport);
      }
    }
  }
});
