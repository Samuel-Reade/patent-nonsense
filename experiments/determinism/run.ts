/** `npm run experiment:determinism`: prints measured results, exits non-zero on any mismatch. */
import RAPIER from "@dimforge/rapier2d-deterministic-compat";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { inventNow } from "../../src/inventor/race.ts";
import { firstBell } from "../../src/machines/first-bell.ts";
import { fingerprint } from "../../src/sim/fingerprint.ts";
import { engines, withBrowser, type EngineName } from "../../scripts/browsers.ts";
import { runScene, SAMPLE, TICKS, type Outcome } from "./scene.ts";

await RAPIER.init();
if (process.argv[2] === "--child") {
  const [repeats = 0, resumeFrom = 0, resumes = 0] = process.argv.slice(3).map(Number);
  const full = Array.from({ length: repeats }, () => runScene(RAPIER).hash);
  const resumed = Array.from({ length: resumes }, (_, i) => runScene(RAPIER, 1 + (resumeFrom + i) * 89).hash);
  console.log(JSON.stringify({ full, resumed }));
  process.exit(0);
}

const reference = runScene(RAPIER);
console.log(`reference ${reference.hash}  ${reference.contacts} contacts, ${TICKS} ticks in ${reference.ms.toFixed(0)} ms`);
const machine = fingerprint(firstBell), invented = JSON.stringify(inventNow(SAMPLE, 2));
let failures = 0;
const report = (name: string, hashes: string[], expected = reference.hash) => {
  const same = hashes.filter((h) => h === expected).length;
  if (same !== hashes.length) failures++;
  console.log(`${same === hashes.length ? "same" : "DIFF"}  ${name}: ${same}/${hashes.length}`);
};

const self = fileURLToPath(import.meta.url);
const root = fileURLToPath(new URL("../..", import.meta.url));
const run = promisify(execFile);
const server = await createServer({ root, logLevel: "error", server: { port: 5199 } });
await server.listen();

// Everything below is independent, so child processes and browsers run side by side.
const PROCESSES = 5, REPEATS = 20, RESUMES = 4;
const children = Promise.all(Array.from({ length: PROCESSES }, async (_, i) => {
  const args = [REPEATS, i * RESUMES, RESUMES].map(String);
  const { stdout } = await run(process.execPath, ["--import", "tsx", self, "--child", ...args], { cwd: root });
  return JSON.parse(stdout) as { full: string[]; resumed: string[] };
}));
const browsers = Promise.all((Object.keys(engines) as EngineName[]).map((name) =>
  withBrowser(name, async (browser) => {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.log(`${name} page error: ${e.message}`));
    await page.goto("http://localhost:5199/experiments/determinism/browser.html");
    const handle = await page.waitForFunction(
      () => (window as never as { outcome?: unknown }).outcome, null, { timeout: 90_000 });
    const got = (await handle.jsonValue()) as { full: Outcome; resumed: Outcome; machine: string; invented: string };
    report(`${name} ${browser.version()}, test scene (full, resumed)`, [got.full.hash, got.resumed.hash]);
    report(`${name} ${browser.version()}, first bell machine`, [got.machine], machine);
    report(`${name} ${browser.version()}, whole search from one seed`, [got.invented], invented);
  })));
const results = await children;
report(`repeats (${PROCESSES} processes x ${REPEATS} runs each)`, results.flatMap((r) => r.full));
report("snapshot + resume, each at a different tick", results.flatMap((r) => r.resumed));
await browsers;
await server.close();
process.exit(failures ? 1 : 0);
