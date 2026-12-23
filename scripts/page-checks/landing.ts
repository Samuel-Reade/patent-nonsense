import { AxeBuilder } from "@axe-core/playwright";
import { firstBell } from "../../src/machines/first-bell.ts";
import { encode } from "../../src/share/link.ts";
import { expect, phase, phone, told, type Checks } from "./help.ts";

/** Everything here starts on the landing page. All other checks start inside. */
export const LANDING: Checks = {
  "the landing page leads in with the keyboard alone, to a machine ready to start": {
    outside: true,
    async run(page, name) {
      await page.waitForSelector("#start:not([disabled])", { state: "attached" });
      await page.keyboard.press(name === "webkit" ? "Alt+Tab" : "Tab");
      expect(await page.evaluate(() => document.activeElement!.id) === "enter", "the way in is not the first stop");
      expect(!await page.isVisible("#start"), "what is underneath can be got at");
      await page.keyboard.press("Enter");
      await page.waitForSelector("#landing", { state: "hidden" });
      expect(await page.evaluate(() => document.activeElement!.id) === "start", "it does not land on the start button");
      await page.keyboard.press("Enter");
      await phase(page, "running");
    },
  },
  "the landing page moves, unless it is paused or less movement is asked for": {
    outside: true,
    async run(page) {
      const picture = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>("#landing canvas")!.toDataURL());
      const changes = async () => {
        await page.waitForSelector("#start:not([disabled])", { state: "attached" });
        await page.waitForTimeout(500);
        const before = await picture();
        await page.waitForTimeout(2500);
        return before !== await picture();
      };
      expect(await changes(), "nothing moves");
      await page.click("#pause");
      expect(!await changes(), "it moves while paused");
      expect(await page.innerText("#pause") === "Play", "the button does not offer to go on");
      await page.click("#pause");
      expect(await changes(), "it does not go on");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.reload();
      expect(!await changes(), "it moves all the same");
      expect(!await page.isVisible("#pause"), "it offers to pause what is not moving");
    },
  },
  "a link to a machine never shows the landing page": {
    outside: true,
    async run(page) {
      const other = await page.context().newPage();
      await other.goto(`${page.url()}#${encode(firstBell)}`, { waitUntil: "commit" });
      await other.waitForSelector("#landing", { state: "attached" });
      // Styles come late from the development server, so `check:build` is what looks at the first moment itself.
      expect(!await other.evaluate(() => document.documentElement.classList.contains("landing")), "it is there at first");
      await told(other, /^Somebody sent you this machine/, 30_000);
      expect(!await other.isVisible("#landing"), "it is there in the end");
      await page.evaluate((hash) => { location.hash = hash; }, encode(firstBell));
      await page.waitForSelector("#landing", { state: "hidden" });
    },
  },
  "the landing page fits, from small phones to big screens": {
    outside: true,
    async run(page) {
      await page.waitForSelector("#pause");
      for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1024, 768], [1280, 720], [2560, 1300]] as const) {
        await page.setViewportSize({ width, height });
        const wrong = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#landing h1, #landing p, #enter, #pause")].filter((e) => {
          const { left, right, top, bottom } = e.getBoundingClientRect();
          return left < 8 || top < 8 || right > innerWidth - 8 || bottom > innerHeight - 8 || e.scrollWidth > e.clientWidth + 1;
        }).map((e) => e.id || e.tagName));
        expect(wrong.length === 0, `at ${width} by ${height} these do not fit: ${wrong.join(", ")}`);
      }
    },
  },
  "accessibility rules are kept on the landing page": {
    outside: true, only: "chromium", options: phone,
    async run(page) {
      await page.waitForSelector("#start:not([disabled])", { state: "attached" });
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
      expect(violations.length === 0, violations.map(({ id, nodes }) => `${id} at ${nodes.map((n) => n.target.join(" ")).join(", ")}`).join("; "));
    },
  },
};
