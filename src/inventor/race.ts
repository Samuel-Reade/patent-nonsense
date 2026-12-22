import { invent, type Finalist, type News, type Order, type Tried } from "./invent.ts";

/**
 * Luck varies a lot from one search to the next, so several unrelated ones run
 * side by side. More than this gains little, and busies the whole computer.
 */
export const MOST_FAMILIES = 4;
/** Once there is a machine, how long to go on looking for a better one, as a multiple of the time taken so far. */
const LONGER = 1.2;

/**
 * Decides which of several searches wins. Time is counted in physics steps
 * taken by each, not seconds, so the winner does not depend on how fast each
 * one happened to run, or on whose news arrives first.
 */
export class Race {
  private readonly spent: number[];
  private readonly finalists: (Finalist & { readonly family: number; readonly spent: number })[] = [];

  constructor(families: number) {
    this.spent = Array<number>(families).fill(0);
  }

  hear(family: number, { spent, finalist }: News): void {
    this.spent[family] = spent;
    if (finalist) this.finalists.push({ ...finalist, family, spent });
  }

  /** A search has run out of attempts. */
  end(family: number): void {
    this.spent[family] = Infinity;
  }

  /** The search that has had the least time. */
  get furthestBehind(): number {
    return this.spent.indexOf(Math.min(...this.spent));
  }

  /** Physics steps after which nothing more counts. */
  get deadline(): number {
    return Math.min(...this.finalists.map((f) => f.spent)) * LONGER;
  }

  /** True once nothing that could still happen would change the winner. */
  get over(): boolean {
    return this.spent.every((spent) => spent >= this.deadline);
  }

  /** The best so far. Only worth trusting to be the same every time once the race is over. */
  get winner(): Finalist | undefined {
    return this.finalists
      .filter(({ spent }) => spent <= this.deadline)
      .sort((a, b) => b.score.total - a.score.total || a.spent - b.spent || a.family - b.family)[0];
  }
}

export interface Tally { attempts: number; readonly outcomes: Partial<Record<Tried["outcome"], number>> }
export interface Invention {
  /** Undefined if every search came to nothing. */
  readonly winner: Finalist | undefined;
  readonly tally: Tally;
  /** Physics steps that each search was given: what someone with a core for each would have to wait for. */
  readonly steps: number;
}

/** Runs a whole race to the end on one thread. */
export function inventNow(order: Order, families = MOST_FAMILIES): Invention {
  const race = new Race(families), tally: Tally = { attempts: 0, outcomes: {} };
  const searches = Array.from({ length: families }, (_, family) => invent(order, family));
  let steps = 0;
  while (!race.over) {
    const family = race.furthestBehind, next = searches[family]!.next();
    if (next.done) {
      race.end(family);
      continue;
    }
    race.hear(family, next.value);
    steps = Math.max(steps, next.value.spent);
    const { tried } = next.value;
    if (!tried) continue;
    tally.attempts++;
    tally.outcomes[tried.outcome] = (tally.outcomes[tried.outcome] ?? 0) + 1;
  }
  return { winner: race.winner, tally, steps };
}
