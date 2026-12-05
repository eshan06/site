// `npm run check:a11y`: the human view in a real browser, plus axe-core on every built page.
import { readdirSync } from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { checkServerUrls, FIXTURE_PROJECT, SITE_DIST } from "../scripts/check-servers.ts";

const { siteUrl: SITE_URL, fixtureUrl: FIXTURE_URL } = checkServerUrls();

const MISSING = "/no-such-page";

/** Every HTML page of the real build, as the URL path it is served at. */
const builtPages = readdirSync(SITE_DIST, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".html"))
  .map((file) => {
    const path = `/${file.replace(/\\/g, "/").replace(/\.html$/, "")}`;
    if (path === "/index") return "/";
    if (path === "/404") return MISSING;
    return path;
  })
  .sort();

/** The human view: `/humans`, a project page, and the 404, on the site and on the fixture. */
const humanPages = [
  `${SITE_URL}/humans`,
  `${SITE_URL}${MISSING}`,
  `${FIXTURE_URL}/humans`,
  `${FIXTURE_URL}${FIXTURE_PROJECT}`,
  `${FIXTURE_URL}${MISSING}`,
];

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const violations = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    targets: violation.nodes.map((node) => node.target.join(" ")),
  }));
  expect(violations).toEqual([]);
}

test.describe("axe on every built page", () => {
  test("the build has the human pages", () => {
    expect(builtPages).toEqual(expect.arrayContaining(["/", "/humans", MISSING]));
  });

  for (const path of builtPages) {
    test(`${path} has no axe violations`, async ({ page }) => {
      await page.goto(`${SITE_URL}${path}`);
      await expectNoAxeViolations(page);
    });
  }

  for (const url of humanPages.filter((url) => url.startsWith(FIXTURE_URL))) {
    test(`fixture ${new URL(url).pathname} has no axe violations`, async ({ page }) => {
      await page.goto(url);
      await expectNoAxeViolations(page);
    });
  }
});

test.describe("human view", () => {
  for (const url of humanPages) {
    const name = `${url.startsWith(FIXTURE_URL) ? "fixture " : ""}${new URL(url).pathname}`;

    test(`${name} is plain text with no JavaScript`, async ({ page }) => {
      const loaded: string[] = [];
      page.on("request", (request) => loaded.push(request.resourceType()));
      const response = await page.goto(url);
      const html = (await response?.text()) ?? "";

      // The one script is the JSON-LD graph, which is data that browsers never run.
      expect(html.match(/<script\b[^>]*>/gi)).toEqual(['<script type="application/ld+json">']);
      expect(html).not.toMatch(/<link[^>]+rel="?stylesheet/i);
      expect(html).not.toMatch(/<img/i);
      expect(loaded).toEqual(["document"]);
      expect(await page.locator("h1").count()).toBe(1);
    });

    test(`${name} offers "render for agents" top right and at the end`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(url);

      const top = page.getByRole("navigation", { name: "View" }).getByRole("link");
      await expect(top).toHaveText("render for agents ↗");
      await expect(top).toHaveAccessibleName("render for agents");
      await expect(top).toHaveAttribute("href", "/");
      const box = (await top.boundingBox()) ?? { x: 0, y: Infinity, width: 0, height: 0 };
      expect(box.y).toBeLessThan(40);
      expect(box.x + box.width).toBeGreaterThan(1440 - 40);
      expect(box.height).toBeGreaterThanOrEqual(24);

      const last = page.locator("main a").last();
      await expect(last).toHaveText("← render for agents");
      await expect(last).toHaveAttribute("href", "/");

      await page.keyboard.press("Tab");
      await expect(top).toBeFocused();
    });

    test(`${name} is one 600 px column in black serif text on white`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(url);
      const style = await page.evaluate(() => {
        const main = document.querySelector("main") ?? document.body;
        const box = getComputedStyle(main);
        const body = getComputedStyle(document.body);
        const paddingLeft = parseFloat(box.paddingLeft);
        return {
          // The text column: the content box inside the padding.
          columnWidth: main.clientWidth - paddingLeft - parseFloat(box.paddingRight),
          columnLeft: main.getBoundingClientRect().left + paddingLeft,
          background: getComputedStyle(document.documentElement).backgroundColor,
          color: getComputedStyle(document.documentElement).color,
          font: body.fontFamily,
        };
      });
      expect(style.columnWidth).toBe(600);
      expect(style.columnLeft).toBe((1440 - 600) / 2);
      expect(style.background).toBe("rgb(255, 255, 255)");
      expect(style.color).toBe("rgb(17, 17, 17)");
      expect(style.font).toMatch(/^Georgia/);
    });

    test(`${name} reflows at 320 px with no horizontal scroll`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 256 });
      await page.goto(url);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("a missing page answers 404 with the plain text page", async ({ page }) => {
    const response = await page.goto(`${SITE_URL}${MISSING}`);
    expect(response?.status()).toBe(404);
    await expect(page.locator("h1")).toHaveText("Not found");
    await expect(page.getByRole("link", { name: "Eshan Shah" })).toHaveAttribute("href", "/humans");
  });

  test("/humans lists confirmed projects only, from the content", async ({ page }) => {
    await page.goto(`${FIXTURE_URL}/humans`);
    await expect(page.locator("h1")).toHaveText("Fixture Person");
    await expect(page.locator("main > p.grey").first()).toHaveText("fixture · Test byline.");
    const projects = page.locator("h2:text-is('Projects') + ul > li");
    await expect(projects).toHaveCount(1);
    await expect(projects.first()).toContainText("Confirmed Project 2025");
    await expect(projects.first()).toContainText("A confirmed fixture project.");
    await expect(page.locator("main")).not.toContainText("Draft Project");
    await expect(page.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/eshan06",
    );
  });

  test("/humans lists the work experience above the projects", async ({ page }) => {
    await page.goto(`${FIXTURE_URL}/humans`);
    const headings = await page.locator("main h2").allTextContents();
    expect(headings).toEqual(["Experience", "Projects", "Links"]);
    const roles = page.locator("h2:text-is('Experience') + ul > li");
    await expect(roles).toHaveCount(1);
    await expect(roles.first()).toContainText("Fixture Role, Fixture Company");
    await expect(roles.first().locator(".grey")).toHaveText(
      "May 2025 - July 2025 · Fixture City, NJ",
    );
    await expect(roles.first().locator("ul.points > li")).toHaveText([
      "Did one fixture thing.",
      "Did a second fixture thing.",
    ]);
  });

  test("a project page shows the project's details and body", async ({ page }) => {
    await page.goto(`${FIXTURE_URL}${FIXTURE_PROJECT}`);
    await expect(page.locator("h1")).toHaveText("Confirmed Project");
    await expect(page.locator("main > p.grey").first()).toHaveText("2025 · fixture");
    await expect(page.locator("main")).toContainText("Body of the confirmed fixture project.");
    await expect(page.locator("main")).toContainText(
      "Also as Markdown: /projects/confirmed-project.md",
    );
    await expect(page.getByRole("link", { name: "/projects/confirmed-project.md" })).toHaveCount(0);
  });

  test("a keyboard walks /humans to a project and back", async ({ page }) => {
    await page.goto(`${FIXTURE_URL}/humans`);

    const project = page.getByRole("link", { name: "Confirmed Project" });
    await tabTo(page, project);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${FIXTURE_URL}${FIXTURE_PROJECT}`);

    await tabTo(page, page.getByRole("link", { name: "← all projects" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${FIXTURE_URL}/humans`);

    await tabTo(page, page.getByRole("link", { name: "← render for agents" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${FIXTURE_URL}/`);
  });
});

/** Presses Tab until `target` has focus, failing if it never does. */
async function tabTo(page: Page, target: ReturnType<Page["locator"]>) {
  for (let step = 0; step < 20; step += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target link.");
}
