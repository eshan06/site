// `npm run check:a11y`: the agent view on `/` in a real browser.
// Axe runs on `/` with every other built page in human-view.spec.ts.
import { expect, test, type Page } from "@playwright/test";

import { FIXTURE_URL, SITE_URL } from "../scripts/check-servers.ts";

const pages = [`${SITE_URL}/`, `${FIXTURE_URL}/`];

/** The control or link that has focus, by its accessible text. */
function focusedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (element instanceof HTMLInputElement) return `input#${element.id}`;
    return element?.textContent?.trim() ?? "";
  });
}

/** How far the page scrolls sideways; 0 or less means no horizontal scroll. */
function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

for (const url of pages) {
  const name = url.startsWith(FIXTURE_URL) ? "fixture /" : "/";

  test.describe(name, () => {
    test("has the header words", async ({ page }) => {
      await page.goto(url);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(/^# \S+$/);
      await expect(page.locator(".made")).toHaveText("made for agents");
      await expect(page.locator(".how")).toHaveText(
        "read /llms.txt, or send Accept: text/markdown to any URL",
      );
    });

    test("focus goes render for humans, pause, /llms.txt, then the prompt", async ({ page }) => {
      await page.goto(url);
      const seen: string[] = [];
      for (let step = 0; step < 4; step += 1) {
        await page.keyboard.press("Tab");
        seen.push(await focusedText(page));
      }
      expect(seen).toEqual(["render for humans ↗", "pause", "/llms.txt", "input#cmd"]);
    });

    test("render for humans and pause sit top right, at least 24 px tall", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(url);
      const humans = page.getByRole("link", { name: "render for humans" });
      const pause = page.getByRole("button", { name: "pause" });
      await expect(humans).toHaveAttribute("href", "/humans");

      const a = (await humans.boundingBox()) ?? { x: 0, y: Infinity, width: 0, height: 0 };
      const b = (await pause.boundingBox()) ?? { x: 0, y: Infinity, width: 0, height: 0 };
      expect(a.y).toBeLessThan(40);
      expect(b.y).toBeLessThan(40);
      expect(a.x + a.width).toBeLessThanOrEqual(b.x);
      expect(b.x + b.width).toBeGreaterThan(1440 - 40);
      for (const box of [a, b]) {
        expect(box.height).toBeGreaterThanOrEqual(24);
        expect(box.width).toBeGreaterThanOrEqual(24);
      }
    });

    test("pause toggles and holds for the session", async ({ page }) => {
      await page.goto(url);
      const pause = page.getByRole("button", { name: "pause" });
      const root = page.locator("html");
      await expect(pause).toHaveAttribute("aria-pressed", "false");
      await expect(root).not.toHaveAttribute("data-paused");

      await pause.click();
      await expect(pause).toHaveAttribute("aria-pressed", "true");
      await expect(root).toHaveAttribute("data-paused", "");

      await page.reload();
      await expect(pause).toHaveAttribute("aria-pressed", "true");
      await pause.click();
      await expect(pause).toHaveAttribute("aria-pressed", "false");
      await expect(root).not.toHaveAttribute("data-paused");
    });

    test("the prompt stays on the page and the answer line stays quiet", async ({ page }) => {
      await page.goto(url);
      const input = page.getByLabel("POST /agent ›");
      await input.fill("help");
      await input.press("Enter");
      await expect(page).toHaveURL(url);
      await expect(page.locator(".re")).toHaveAttribute("aria-live", "off");
      await expect(page.locator(".re .q")).toHaveText("› whoami");
    });

    test("wide layout: header top left, prompt bottom left", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(url);
      const header = (await page.locator("header").boundingBox()) ?? { x: 0, y: 0, width: 0 };
      const talk = (await page.locator(".talk").boundingBox()) ?? { x: 0, y: 0, width: 0 };
      expect(header.y).toBeLessThan(60);
      expect(talk.x).toBe(30);
      expect(talk.width).toBe(440);
      expect(talk.y).toBeGreaterThan(900 / 2);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("stacked layout: the prompt spans the width at the bottom", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(url);
      const talk = (await page.locator(".talk").boundingBox()) ?? { x: 0, y: 0, width: 0 };
      expect(talk.x).toBe(18);
      expect(talk.width).toBe(390 - 36);
      expect(talk.y).toBeGreaterThan(844 / 2);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("reflows at 320x256 with no horizontal scroll or overlap", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 256 });
      await page.goto(url);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

      // Every block of text is reachable by scrolling down and none overlaps another.
      const boxes = await page.evaluate(() =>
        [".corner", "h1", ".made", ".how", ".re", ".talk form"].map((selector) => {
          const rect = document.querySelector(selector)?.getBoundingClientRect();
          return rect
            ? {
                selector,
                top: rect.top + scrollY,
                bottom: rect.bottom + scrollY,
                right: rect.right,
              }
            : { selector, top: 0, bottom: 0, right: Infinity };
        }),
      );
      for (const box of boxes) expect(box.right, box.selector).toBeLessThanOrEqual(320);
      for (let index = 1; index < boxes.length; index += 1) {
        const above = boxes[index - 1];
        const box = boxes[index];
        expect(box?.top, `${box?.selector} below ${above?.selector}`).toBeGreaterThanOrEqual(
          above?.bottom ?? Infinity,
        );
      }
      const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(scrollHeight).toBeGreaterThanOrEqual((boxes.at(-1)?.bottom ?? Infinity) - 1);
    });
  });

  test.describe(`${name} without JavaScript`, () => {
    test.use({ javaScriptEnabled: false });

    test("links replace the prompt and the pause toggle", async ({ page }) => {
      await page.goto(url);
      await expect(page.locator(".talk")).toBeHidden();
      await expect(page.getByRole("button", { name: "pause" })).toBeHidden();
      const links = page.locator(".nojs a");
      await expect(links).toHaveText(["/humans", "/llms.txt", "/index.md"]);
      await expect(links.nth(0)).toHaveAttribute("href", "/humans");
      await expect(links.nth(1)).toHaveAttribute("href", "/llms.txt");
      await expect(links.nth(2)).toHaveAttribute("href", "/index.md");
      await expect(page.getByRole("link", { name: "render for humans" })).toBeVisible();
    });
  });
}
