import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, firefox, webkit, type Browser, type Page } from "@playwright/test";

export const engines = { chromium, firefox, webkit };
export type EngineName = keyof typeof engines;

/**
 * Launches a test browser. macOS refuses to let Firefox create its folder in
 * the real home directory when started from a terminal, so it gets a throwaway
 * home, which also keeps tests away from anyone's actual profile.
 */
export async function withBrowser<T>(name: EngineName, use: (browser: Browser) => Promise<T>): Promise<T> {
  const home = await mkdtemp(join(tmpdir(), "patent-browser-"));
  const env = name === "firefox"
    ? { ...(process.env as Record<string, string>), HOME: home, CFFIXED_USER_HOME: home }
    : undefined;
  const browser = await engines[name].launch(env ? { env } : {});
  try {
    return await use(browser);
  } finally {
    await browser.close();
    // macOS adds a "deny delete" ACL to the Downloads folder it creates in any home.
    if (process.platform === "darwin") execFileSync("chmod", ["-RN", home]);
    await rm(home, { recursive: true, force: true });
  }
}

/** An empty page on a local server, from which the project's own modules can be loaded. */
export async function blankPage(browser: Browser, port: number): Promise<Page> {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(`page error: ${e.message}`));
  // The TypeScript runner wraps named functions in a helper that the page does not have.
  await page.addInitScript({ content: "globalThis.__name = (f) => f" });
  await page.goto(`http://localhost:${port}/experiments/determinism/blank.html`);
  return page;
}
