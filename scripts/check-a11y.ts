// `npm run check:a11y`: serves the built site and the built fixture on free ports,
// then runs Playwright against them (see `playwright.config.ts`).
// Run `npm run build` first; the npm script builds the fixture itself.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FIXTURE_URL_ENV,
  OUTPUT_DIR_ENV,
  SITE_URL_ENV,
  startCheckServers,
} from "./check-servers.ts";

const servers = await startCheckServers();
const outputDir = await mkdtemp(join(tmpdir(), "check-a11y-"));
const child = spawn("npx", ["--no-install", "playwright", "test", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: {
    ...process.env,
    [SITE_URL_ENV]: servers.siteUrl,
    [FIXTURE_URL_ENV]: servers.fixtureUrl,
    [OUTPUT_DIR_ENV]: outputDir,
  },
});
const [code] = (await once(child, "exit")) as [number | null];
await servers.close();
await rm(outputDir, { recursive: true, force: true });
process.exit(code ?? 1);
