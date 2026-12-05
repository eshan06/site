// `npm run check:a11y`: the agent view on `/` in a real browser.
// Axe runs on `/` with every other built page in human-view.spec.ts.
import { expect, test, type Page } from "@playwright/test";

import { checkServerUrls } from "../scripts/check-servers.ts";

const { siteUrl: SITE_URL, fixtureUrl: FIXTURE_URL } = checkServerUrls();

const pages = [`${SITE_URL}/`, `${FIXTURE_URL}/`];

/** The files agents read, listed under the heading. */
const FILES = ["/llms.txt", "/llms-full.txt", "/index.md", "/sitemap.xml", "/robots.txt"];

/** The control or link that has focus, by its text. */
function focusedText(page: Page): Promise<string> {
  return page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
}

/** Where the engine centred the render (`--cx`, `--cy-pos`, in CSS pixels). */
function renderCentre(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(() => {
    const style = document.documentElement.style;
    return {
      x: parseFloat(style.getPropertyValue("--cx")),
      y: parseFloat(style.getPropertyValue("--cy-pos")),
    };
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
    test("has the header words and the files agents read, nothing else", async ({ page }) => {
      await page.goto(url);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(/^# \S.*$/);
      await expect(page.locator(".made")).toHaveText("made for agents");
      const list = page.getByRole("list", { name: "Files for agents" });
      await expect(list.getByRole("listitem")).toHaveText(FILES);
      // Named, never linked: the files are for agents, who find them through the head tags.
      await expect(list.getByRole("link")).toHaveCount(0);
      // No prompt, no answer line, no instructions.
      await expect(page.locator("form, input, .re, .how")).toHaveCount(0);
    });

    test("focus goes render for humans, then pause, and skips the files", async ({ page }) => {
      await page.goto(url);
      const seen: string[] = [];
      for (let step = 0; step < 2 + FILES.length; step += 1) {
        await page.keyboard.press("Tab");
        seen.push(await focusedText(page));
      }
      expect(seen.slice(0, 2)).toEqual(["render for humans ↗", "pause"]);
      for (const path of FILES) expect(seen).not.toContain(path);
    });

    test("nothing types and nothing calls /agent while the render keeps its beat", async ({
      page,
    }) => {
      let requests = 0;
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/agent") requests += 1;
      });
      await page.goto(url);
      // Past the render's first beat (2.8 s) and its swirl.
      await page.waitForTimeout(4000);
      await expect(page.locator("form, input, .re")).toHaveCount(0);
      expect(requests).toBe(0);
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

    test("wide layout: header top left, the render to its right", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(url);
      const header = (await page.locator("header").boundingBox()) ?? { x: 0, y: 0, width: 0 };
      expect(header.x).toBe(30);
      expect(header.y).toBeLessThan(60);
      const centre = await renderCentre(page);
      expect(centre.x).toBeGreaterThan(header.x + header.width);
      expect(centre.y).toBe(900 / 2);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("stacked layout: the render sits under the header", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(url);
      const header = (await page.locator("header").boundingBox()) ?? { y: 0, height: Infinity };
      const centre = await renderCentre(page);
      expect(centre.x).toBe(390 / 2);
      expect(centre.y).toBeGreaterThan(header.y + header.height);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("reflows at 320x256 with no horizontal scroll or overlap", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 256 });
      await page.goto(url);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

      // Every block of text is reachable by scrolling down and none overlaps another.
      const boxes = await page.evaluate(() =>
        [".corner", "h1", ".made", ".files"].map((selector) => {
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

    test("the files stay named and the pause toggle hides", async ({ page }) => {
      await page.goto(url);
      await expect(page.getByRole("button", { name: "pause" })).toBeHidden();
      const list = page.getByRole("list", { name: "Files for agents" });
      await expect(list.getByRole("listitem")).toHaveText(FILES);
      await expect(list.getByRole("link")).toHaveCount(0);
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
        for (const selector of ["h1", ".made", ".files", ".corner"]) {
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

test.describe("/agent, for agents", () => {
  test("llms.txt lists it", async ({ request }) => {
    const llms = await (await request.get(`${SITE_URL}/llms.txt`)).text();
    expect(llms).toMatch(/^- \[POST \/agent\]\(\S+\/agent\): /m);
  });

  test("GET lists the commands and POST answers them, from the built function", async ({
    request,
  }) => {
    const help = await request.get(`${SITE_URL}/agent`);
    expect(help.status()).toBe(200);
    expect(help.headers()["content-type"]).toContain("text/markdown");
    expect(await help.text()).toContain("- `whoami`: ");

    const whoami = await request.post(`${SITE_URL}/agent`, {
      data: "whoami",
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
    expect(whoami.status()).toBe(200);
    expect(whoami.headers()["content-type"]).toContain("text/markdown");
    expect(await whoami.text()).toMatch(/\[\/index\.md\]\(\S+\/index\.md\)/);

    const unknown = await request.post(`${SITE_URL}/agent`, { data: "sudo make me a sandwich" });
    expect(unknown.status()).toBe(404);
    expect(await unknown.text()).not.toContain("sandwich");
  });
});
