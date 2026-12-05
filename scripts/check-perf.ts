// `npm run check:perf`: Lighthouse CI with the human-page budget (`lighthouserc.json`)
// against the built site and the built fixture, served as Vercel serves them.
// Run `npm run build` first; the npm script builds the fixture itself.
import { spawn } from "node:child_process";
import { once } from "node:events";

import { chromium } from "@playwright/test";

import { FIXTURE_DIST, FIXTURE_PORT, SITE_DIST, SITE_PORT } from "./check-servers.ts";
import { serve } from "./static-server.ts";

// Lighthouse drives the same Chromium build as the accessibility check.
const env = {
  ...process.env,
  CHROME_PATH: process.env["CHROME_PATH"] ?? chromium.executablePath(),
};

/** Runs one `lhci` command and resolves with its exit status; the servers keep serving meanwhile. */
async function lhci(command: string): Promise<number> {
  const child = spawn("npx", ["--no-install", "lhci", command], { stdio: "inherit", env });
  const [code] = (await once(child, "exit")) as [number | null];
  return code ?? 1;
}

const servers = [serve(SITE_DIST, SITE_PORT), serve(FIXTURE_DIST, FIXTURE_PORT)];
await Promise.all(servers.map((server) => once(server, "listening")));

let status = await lhci("collect");
if (status === 0) {
  status = await lhci("assert");
  // Write the reports even when the budget fails, so the failure can be read.
  await lhci("upload");
}

await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
process.exit(status);
