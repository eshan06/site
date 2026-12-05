import { defineConfig, devices } from "@playwright/test";

import {
  FIXTURE_DIST,
  FIXTURE_PORT,
  FIXTURE_URL,
  SITE_DIST,
  SITE_PORT,
  SITE_URL,
} from "./scripts/check-servers.ts";

// `npm run check:a11y`: Playwright and axe-core against the built site and the built fixture.
// Run `npm run build` first; the script builds the fixture itself.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env["CI"],
  reporter: process.env["CI"] ? "github" : "list",
  use: { ...devices["Desktop Chrome"], baseURL: SITE_URL },
  projects: [
    { name: "normal motion" },
    { name: "reduced motion", use: { contextOptions: { reducedMotion: "reduce" } } },
  ],
  webServer: [
    {
      command: `node scripts/static-server.ts ${SITE_DIST} ${SITE_PORT}`,
      url: `${SITE_URL}/humans`,
      reuseExistingServer: false,
    },
    {
      command: `node scripts/static-server.ts ${FIXTURE_DIST} ${FIXTURE_PORT}`,
      url: `${FIXTURE_URL}/humans`,
      reuseExistingServer: false,
    },
  ],
});
