import { defineConfig, devices } from "@playwright/test";

import { checkServerUrls, OUTPUT_DIR_ENV } from "./scripts/check-servers.ts";

// `npm run check:a11y`: Playwright and axe-core against the built site and the built fixture.
// `scripts/check-a11y.ts` serves both on free ports and passes their addresses in.
export default defineConfig({
  testDir: "e2e",
  outputDir: process.env[OUTPUT_DIR_ENV] ?? "test-results",
  forbidOnly: !!process.env["CI"],
  reporter: process.env["CI"] ? "github" : "list",
  use: { ...devices["Desktop Chrome"], baseURL: checkServerUrls().siteUrl },
  projects: [
    { name: "normal motion" },
    { name: "reduced motion", use: { contextOptions: { reducedMotion: "reduce" } } },
  ],
});
