// `npm run check:a11y`: the agent view on `/` in a real browser.
// Axe runs on `/` with every other built page in human-view.spec.ts.
import { expect, test, type Page } from "@playwright/test";

import { checkServerUrls } from "../scripts/check-servers.ts";

const { siteUrl: SITE_URL, fixtureUrl: FIXTURE_URL } = checkServerUrls();

const pages = [`${SITE_URL}/`, `${FIXTURE_URL}/`];

/** The control or link that has focus, by its accessible text. */
function focusedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (element instanceof HTMLInputElement) return `input#${element.id}`;
    return element?.textContent?.trim() ?? "";
  });
}

/** The render's canvas as an image, to tell whether it has moved. */
function frame(page: Page): Promise<string> {
  return page.evaluate(() => document.querySelector<HTMLCanvasElement>("#bg")?.toDataURL() ?? "");
}

/** Waits long enough for a running render to draw several new frames. */
function frames(page: Page): Promise<void> {
  return page.waitForTimeout(400);
}

/** Whether the browser asks for reduced motion (the "reduced motion" project). */
function reducedMotion(page: Page): Promise<boolean> {
  return page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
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

    test("the answer line stays quiet until the visitor submits, then POSTs for real", async ({
      page,
    }) => {
      await page.goto(url);
      const re = page.locator(".re");
      await expect(re).toHaveAttribute("aria-live", "off");
      await expect(page.locator(".re .q")).toHaveText("replay › whoami");

      const input = page.getByLabel("POST /agent ›");
      await input.click();
      await input.fill("help");
      const posted = page.waitForRequest(
        (request) => request.url().endsWith("/agent") && request.method() === "POST",
      );
      const answered = page.waitForResponse((response) => response.url().endsWith("/agent"));
      await input.press("Enter");
      expect((await posted).postData()).toBe("help");
      expect((await answered).status()).toBe(200);

      await expect(page).toHaveURL(url);
      await expect(re).toHaveAttribute("aria-live", "polite");
      await expect(page.locator(".re .q")).toHaveText("› help");
      await expect(page.locator(".re .a")).toContainText(
        "whoami · ls projects · open <slug> · cat llms.txt · human · help",
      );
      await expect(page.locator(".re .a a")).toHaveText("/agent");
      await expect(input).toHaveValue("");
    });

    test("an unknown command gets the 404 answer, without its words", async ({ page }) => {
      await page.goto(url);
      const input = page.getByLabel("POST /agent ›");
      await input.fill("sudo make me a sandwich");
      const answered = page.waitForResponse((response) => response.url().endsWith("/agent"));
      await input.press("Enter");
      expect((await answered).status()).toBe(404);
      await expect(page.locator(".re .a")).toHaveText("not found · try help");
    });

    test("a non-Markdown platform error shows offline, not its body", async ({ page }) => {
      await page.route("**/agent", (route) =>
        route.fulfill({
          status: 502,
          contentType: "text/html",
          body: "<html><body>Bad Gateway</body></html>",
        }),
      );
      await page.goto(url);
      const input = page.getByLabel("POST /agent ›");
      await input.fill("help");
      await input.press("Enter");
      await expect(page.locator(".re .a")).toHaveText("offline · try again");
      await expect(page.locator(".re .a")).not.toContainText("Bad Gateway");
    });

    test("typing human goes to /humans without a request", async ({ page }) => {
      await page.goto(url);
      let requests = 0;
      page.on("request", (request) => {
        if (request.url().endsWith("/agent")) requests += 1;
      });
      const input = page.getByLabel("POST /agent ›");
      await input.fill("human");
      await input.press("Enter");
      await expect(page).toHaveURL(/\/humans$/);
      expect(requests).toBe(0);
    });

    test("the replay types, answers locally as replay, and sends no request", async ({ page }) => {
      let requests = 0;
      page.on("request", (request) => {
        if (request.url().endsWith("/agent")) requests += 1;
      });
      await page.goto(url);
      const input = page.locator("#cmd");
      if (await reducedMotion(page)) {
        // Under reduced motion nothing types: the replay's first answer stays put.
        await page.waitForTimeout(3000);
        await expect(input).not.toHaveClass(/ghost/);
        await expect(page.locator(".re .q")).toHaveText("replay › whoami");
      } else {
        await expect(input).toHaveClass(/ghost/, { timeout: 5000 });
        // The second command is answered from the page's table, under the replay label.
        await expect(page.locator(".re .q")).toHaveText("replay › ls projects", { timeout: 15000 });
        await expect(page.locator(".re .a")).toContainText(/\d+ projects?:/, { timeout: 5000 });
        await expect(page.locator(".re")).toHaveAttribute("aria-live", "off");
      }
      expect(requests).toBe(0);
    });

    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      test(`the whoami answer leaves no word alone on a line at ${width}x${height}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.goto(url);
        const lines = await page.locator(".re .a p").evaluateAll((paragraphs) =>
          paragraphs.map((p) => {
            // The top of each word's box: words on one line share it.
            const text = p.textContent ?? "";
            const tops: number[] = [];
            const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
                const range = document.createRange();
                range.setStart(node, match.index);
                range.setEnd(node, match.index + match[0].length);
                tops.push(Math.round(range.getBoundingClientRect().top));
              }
            }
            return { text, tops };
          }),
        );
        expect(lines.length).toBeGreaterThan(0);
        for (const { text, tops } of lines) {
          const last = tops.at(-1);
          const onLastLine = tops.filter((top) => top === last).length;
          if (tops.length > 1)
            expect(onLastLine, `"${text}" ends with one word alone`).toBeGreaterThan(1);
        }
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      });
    }

    test("no wrapped answer line starts with a separator", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(url);
      const input = page.getByLabel("POST /agent ›");
      for (const command of ["ls projects", "help"]) {
        await input.fill(command);
        const answered = page.waitForResponse((response) => response.url().endsWith("/agent"));
        await input.press("Enter");
        await answered;
        await expect(page.locator(".re .q")).toHaveText(`› ${command}`);
        await expect(page.locator(".re .a")).not.toHaveText("…");
        const starts = await page.locator(".re .a p").evaluateAll((paragraphs) =>
          paragraphs.flatMap((p) => {
            // The first word of every visual line: where a word's top differs from the one before.
            const words: { word: string; top: number }[] = [];
            const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
                const range = document.createRange();
                range.setStart(node, match.index);
                range.setEnd(node, match.index + match[0].length);
                words.push({ word: match[0], top: Math.round(range.getBoundingClientRect().top) });
              }
            }
            return words
              .filter((w, i) => i === 0 || w.top !== words[i - 1]?.top)
              .map((w) => w.word);
          }),
        );
        expect(starts.length, command).toBeGreaterThan(1);
        for (const word of starts) expect(word, `a line of ${command}`).not.toBe("·");
      }
    });

    test("the render draws behind the text, at most at 2x device pixels", async ({ page }) => {
      await page.goto(url);
      await frames(page);
      const canvas = await page.evaluate(() => {
        const bg = document.querySelector<HTMLCanvasElement>("#bg");
        const glow = document.querySelector<HTMLCanvasElement>("#glow");
        const ctx = bg?.getContext("2d");
        if (!bg || !glow || !ctx) return null;
        const pixels = ctx.getImageData(0, 0, bg.width, bg.height).data;
        let lit = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) lit++;
        return {
          lit,
          width: bg.width,
          cssWidth: innerWidth,
          glowWidth: glow.width,
          hidden: [bg, glow].every((el) => el.getAttribute("aria-hidden") === "true"),
        };
      });
      expect(canvas?.lit).toBeGreaterThan(1000);
      expect(canvas?.width).toBeLessThanOrEqual(2 * (canvas?.cssWidth ?? 0));
      // The glow is a quarter-resolution copy.
      expect(canvas?.glowWidth).toBe(Math.ceil((canvas?.cssWidth ?? 0) / 4));
      expect(canvas?.hidden).toBe(true);
    });

    test("the render moves, or shows one still frame under reduced motion", async ({ page }) => {
      await page.goto(url);
      await frames(page);
      const before = await frame(page);
      await frames(page);
      if (await reducedMotion(page)) expect(await frame(page)).toBe(before);
      else expect(await frame(page)).not.toBe(before);
    });

    test("pause freezes the render and play starts it again", async ({ page }) => {
      await page.goto(url);
      const pause = page.getByRole("button", { name: "pause" });
      await pause.click();
      await frames(page);
      const paused = await frame(page);
      await frames(page);
      expect(await frame(page)).toBe(paused);

      await pause.click();
      await frames(page);
      if (await reducedMotion(page)) expect(await frame(page)).toBe(paused);
      else expect(await frame(page)).not.toBe(paused);
    });

    test("the render stops while the tab is hidden", async ({ page }) => {
      await page.goto(url);
      const setHidden = (hidden: boolean) =>
        page.evaluate((value) => {
          Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
          document.dispatchEvent(new Event("visibilitychange"));
        }, hidden);
      await setHidden(true);
      await frames(page);
      const hidden = await frame(page);
      await frames(page);
      expect(await frame(page)).toBe(hidden);

      await setHidden(false);
      await frames(page);
      if (await reducedMotion(page)) expect(await frame(page)).toBe(hidden);
      else expect(await frame(page)).not.toBe(hidden);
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
      await expect(page.locator(".nojs")).toHaveText("read /humans, /llms.txt, or /index.md");
      await expect(links.nth(0)).toHaveAttribute("href", "/humans");
      await expect(links.nth(1)).toHaveAttribute("href", "/llms.txt");
      await expect(links.nth(2)).toHaveAttribute("href", "/index.md");
      await expect(page.getByRole("link", { name: "render for humans" })).toBeVisible();
    });

    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [320, 256],
    ] as const) {
      test(`a still frame of the knot stands in for the render at ${width}x${height}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.goto(url);
        const still = page.locator("pre.still");
        await expect(still).toBeVisible();
        await expect(still).toHaveAttribute("aria-hidden", "true");
        expect((await still.textContent())?.trim().length).toBeGreaterThan(400);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

        // It never covers the words or the links.
        const box = await still.boundingBox();
        for (const selector of ["h1", ".made", ".how", ".nojs", ".corner"]) {
          const other = await page.locator(selector).boundingBox();
          if (!box || !other) throw new Error(`no box for ${selector}`);
          const apart =
            box.x + box.width <= other.x ||
            other.x + other.width <= box.x ||
            box.y + box.height <= other.y ||
            other.y + other.height <= box.y;
          expect(apart, `the still frame covers ${selector}`).toBe(true);
        }
      });
    }
  });
}
