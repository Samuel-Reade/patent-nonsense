/** Milliseconds between one announcement and the next, so that a screen reader can keep up. */
const PACE = 3500;

/**
 * Reads captions out to screen readers. A machine can do three things in a
 * second, which is no way to be spoken to, so they wait their turn. When too
 * many are waiting the oldest are dropped, except the last word on the matter.
 */
export class Announcer {
  private waiting: string[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly say: (text: string) => void, private readonly pace = PACE) {}

  /** `replacing` takes the place of the last thing still waiting, for sentences that have grown. */
  add(text: string, replacing = false): void {
    if (replacing) this.waiting.pop();
    this.waiting.push(text);
    if (this.waiting.length > 3) this.waiting.shift();
    this.timer ??= setTimeout(this.next, 0);
  }

  /** Says something at once and forgets the rest. */
  interrupt(text: string): void {
    this.clear();
    this.add(text);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.waiting = [];
  }

  private readonly next = (): void => {
    const text = this.waiting.shift();
    this.timer = text === undefined ? undefined : setTimeout(this.next, this.pace);
    if (text !== undefined) this.say(text);
  };
}
