import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Splits numbered jobs over child processes running the same script with
 * `--child <from> <count> ...args`. Each child prints one JSON line per job.
 * Jobs are handed out a few at a time, so slow ones do not hold up the rest.
 * `each` hears about results as they come in.
 */
export async function pool<T>(script: string, jobs: number, args: readonly string[], processes = 6, batch = 2, each?: (result: T) => void): Promise<T[]> {
  const results: T[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: processes }, async () => {
    while (next < jobs) {
      const from = next, count = Math.min(batch, jobs - from);
      next += count;
      const { stdout } = await run(process.execPath, ["--import", "tsx", script, "--child", String(from), String(count), ...args]);
      for (const line of stdout.trim().split("\n")) {
        const result = JSON.parse(line) as T;
        results.push(result);
        each?.(result);
      }
    }
  }));
  return results;
}
