import type { Tally } from "../inventor/race.ts";
import type { Tried } from "../inventor/invent.ts";
import { REQUIRED } from "../inventor/checks.ts";
import { letterOf } from "../render/labels.ts";
import { seconds } from "../sim/constants.ts";
import { GOALS } from "../sim/goals/index.ts";
import type { Machine } from "../sim/machine.ts";
import { PARTS } from "../sim/parts/index.ts";
import { resultOf, type Cause } from "../sim/run.ts";
import { VARIATION } from "../sim/variation.ts";
import { inspectInBackground } from "../worker/client.ts";
import type { Findings } from "../worker/inventor.worker.ts";

/** Why ideas were turned down, or not, in the order they are listed. */
const REASONS: readonly (readonly [Tried["outcome"], string])[] = [
  ["missed", "missed the next part"],
  ["crowded", "did not fit"],
  ["unsteady", "worked, until nudged"],
  ["cornered", "left no room to go on"],
  ["works", "failed from a standing start"],
  ["order", "went off in the wrong order"],
  ["watchable", "too short, or too slow"],
  ["sturdy", "not reliable enough"],
  ["shortcut", "had a step it did not need"],
  ["premature", "went off by itself"],
  ["kept", "worked, and were built on"],
  ["accepted", "passed every check"],
];
const VERDICT: Record<ReturnType<typeof resultOf>, string> = {
  "as drawn": "Each thing is set off by the one before it, and by nothing else.",
  "some other way": "The job gets done, but not the way it was drawn.",
  "not at all": "The chain does not reach the end.",
};
/** Pixels from one row of the graph to the next. */
const ROW = 28;
const RUNS = REQUIRED.sturdySets * REQUIRED.sturdyRuns;

/** The laboratory view: what sets off what, how reliably, and how many designs it took. Everything in it is measured on the spot. */
export class Inside {
  private cancel: (() => void) | undefined;
  private machine: Machine | undefined;
  private rows: HTMLElement[] = [];

  constructor(private readonly panel: HTMLElement) {}

  get open(): boolean { return !this.panel.hidden; }

  /** Opens up a machine, and sets about testing it. `history` says how it came to be, and `tally` counts the ideas that took. */
  show(machine: Machine, history: string, tally?: Tally): void {
    this.cancel?.();
    this.machine = machine;
    this.panel.hidden = false;
    const graph = element("div", "causes"), marks = element("div", "marks"), score = element("p");
    this.rows = [];
    graph.append(element("p", "", "Trying it out."));
    score.textContent = "Trying it out.";
    marks.setAttribute("aria-hidden", "true");
    this.panel.replaceChildren(
      element("h2", "", "What sets off what"), graph,
      element("h2", "", "Reliability"), score, marks,
      element("h2", "", "Designs"), element("p", "", history), ...(tally ? [table(tally)] : []),
    );
    let ran = 0, passed = 0;
    this.cancel = inspectInBackground(machine, {
      found: (findings) => this.draw(graph, machine, findings),
      ran: (worked) => {
        ran++;
        if (worked) passed++;
        const mark = element("i", worked ? "" : "failed");
        marks.append(mark);
        score.textContent = `Worked as drawn ${passed} times out of ${ran}, with every part nudged by up to ${VARIATION.position * 100} cm and the friction and bounce changed by up to ${VARIATION.friction * 100}%.`;
        if (ran === RUNS) this.cancel = undefined;
      },
    });
  }

  close(): void {
    this.cancel?.();
    this.cancel = undefined;
    this.panel.hidden = true;
    this.panel.replaceChildren();
    this.rows = [];
  }

  /** Marks how far a run in progress has got. */
  follow({ steps, goalCause }: Pick<Findings, "steps" | "goalCause">): void {
    const stirred = [...steps.map((s) => s.stirred), goalCause === undefined ? undefined : Infinity];
    const latest = stirred.reduce<number>((best, tick, i) => (tick !== undefined && tick >= (stirred[best] ?? -1) ? i : best), -1);
    this.rows.forEach((row, i) => (row.className = i === 0 || stirred[i - 1] === undefined ? "" : i - 1 === latest ? "lit" : "fired"));
  }

  /** One row for each thing, with a line to it from whatever set it off. */
  private draw(graph: HTMLElement, machine: Machine, { steps, goalCause, goalTick, reached }: Findings): void {
    if (machine !== this.machine) return;
    const { parts, goal } = machine, list = document.createElement("ol");
    const names = ["A finger", ...parts.map((p) => PARTS[p.type].name), GOALS[goal.type].name];
    const causes: (Cause | undefined)[] = ["start", ...steps.map((s) => s.cause), goalCause];
    const times = [0, ...steps.map((s) => s.stirred), goalTick];
    const rowOf = (cause: Cause): number => (cause === "start" ? 0 : (cause as number) + 1);
    this.rows = names.map((name, row) => {
      const item = document.createElement("li"), letter = element("i", "", row === 0 ? "☞" : row > parts.length ? "✻" : letterOf(row - 1));
      const cause = causes[row], time = times[row];
      const how = row === 0 ? "" : cause === undefined ? "never" : time === undefined ? "not finished" : `${seconds(time).toFixed(1)} s`;
      item.append(letter, element("span", "", name), element("small", "", cause === "nothing" ? "by itself" : how));
      if (row > 0 && cause !== undefined && cause !== "nothing") item.append(element("span", "unseen", `, set off by ${names[rowOf(cause)]!.toLowerCase()}`));
      if (row > 0 && cause === undefined) item.classList.add("never");
      return item;
    });
    list.append(...this.rows);
    const lines = causes.flatMap((cause, row) => (row === 0 || cause === undefined || cause === "nothing" ? [] : [line(rowOf(cause), row)]));
    const svg = `<svg width="60" height="${ROW * names.length}" aria-hidden="true">${lines.join("")}</svg>`;
    const verdict = element("p", "", VERDICT[resultOf({ steps, goalCause, reached })]);
    graph.innerHTML = svg;
    graph.append(list, verdict);
  }
}

/** Straight down to the next row, or round the side to any other. Those are not how it was meant to go, so they are red. */
function line(from: number, to: number): string {
  const x = 45, y0 = (from + 0.5) * ROW, y1 = (to + 0.5) * ROW, way = Math.sign(y1 - y0);
  if (to === from + 1) return `<path d="M${x} ${y0 + 11}V${y1 - 11}m-3 -4l3 4l3 -4"/>`;
  const out = Math.min(40, 10 + Math.abs(to - from) * 5);
  return `<path class="astray" d="M${x - 11} ${y0}C${x - 11 - out} ${y0 + 6 * way} ${x - 11 - out} ${y1 - 6 * way} ${x - 11} ${y1}m-5 -3l5 3l-5 3"/>`;
}

function table({ attempts, outcomes }: Tally): HTMLElement {
  const list = element("dl", "tally");
  for (const [outcome, reason] of REASONS) {
    const count = outcomes[outcome];
    if (!count) continue;
    const number = element("dd", "", count.toLocaleString("en"));
    number.style.setProperty("--share", String(count / attempts));
    const row = element("div", outcome === "kept" || outcome === "accepted" ? "kept" : "");
    row.append(element("dt", "", reason), number);
    list.append(row);
  }
  return list;
}

function element(tag: string, className = "", text = ""): HTMLElement {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.textContent = text;
  return made;
}
