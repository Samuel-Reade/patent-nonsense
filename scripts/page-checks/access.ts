import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, phase, phone, type Checks } from "./help.ts";

/** What axe finds wrong with the page as it stands, by the rules of WCAG 2.2 A and AA. */
async function faults(page: Page, state: string): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${state}: ${id} at ${node.target.join(" ")} (${node.any[0]?.message ?? node.all[0]?.message ?? node.none[0]?.message ?? ""})`));
}

async function everyState(page: Page): Promise<void> {
  const found = await faults(page, "ready");
  await page.click("#look");
  await page.waitForFunction(() => document.querySelectorAll(".marks i").length === 40, undefined, { timeout: 30_000 });
  found.push(...await faults(page, "looking inside"));
  await page.click("#look");
  await page.click("#tinker");
  await page.click("#chain button");
  // Colours fade in, and would be measured half way.
  await page.waitForTimeout(500);
  found.push(...await faults(page, "tinkering"));
  await page.click("#remove");
  await page.click("#start");
  await phase(page, "finished");
  await page.waitForTimeout(500);
  found.push(...await faults(page, "broken"));
  await page.click("#invent");
  await page.waitForTimeout(500);
  found.push(...await faults(page, "inventing"));
  await page.click("#invent");
  await page.evaluate(() => document.querySelector<HTMLDialogElement>("#link")!.showModal());
  found.push(...await faults(page, "link that would not copy"));
  expect(found.length === 0, found.join("; "));
}

/** One browser is enough: these rules look at what the page says about itself, which is the same in all of them. */
export const ACCESS: Checks = {
  "accessibility rules are kept, whatever the page is doing": { only: "chromium", run: everyState },
  "accessibility rules are kept on a phone too": { only: "chromium", options: phone, run: everyState },
};
