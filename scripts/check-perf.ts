// `npm run check:perf`: Lighthouse CI with the human-page budget (`lighthouserc.json`)
// against the built site and the built fixture, served as Vercel serves them on free ports.
// `lighthouserc.json` names the servers `{site}` and `{fixture}`; this script fills in their addresses.
// Each run collects in its own temp directory and writes reports to its own subdirectory, so runs never share files.
// Run `npm run build` first; the npm script builds the fixture itself.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { chromium } from "@playwright/test";

import { startCheckServers } from "./check-servers.ts";

// Lighthouse drives the same Chromium build as the accessibility check.
const env = {
  ...process.env,
  CHROME_PATH: process.env["CHROME_PATH"] ?? chromium.executablePath(),
};

interface LighthouseConfig {
  ci: {
    collect: { url: string[] };
    assert: { assertMatrix: { matchingUrlPattern: string }[] };
    upload: { outputDir: string };
  };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `lighthouserc.json` with `{site}` and `{fixture}` replaced by the servers' addresses. */
export function resolveConfig(
  config: LighthouseConfig,
  siteUrl: string,
  fixtureUrl: string,
  reportsDir: string,
): LighthouseConfig {
  const fill = (text: string, wrap: (url: string) => string) =>
    text.replaceAll("{site}", wrap(siteUrl)).replaceAll("{fixture}", wrap(fixtureUrl));
  const resolved = structuredClone(config);
  resolved.ci.collect.url = config.ci.collect.url.map((url) => fill(url, (u) => u));
  for (const entry of resolved.ci.assert.assertMatrix) {
    entry.matchingUrlPattern = fill(entry.matchingUrlPattern, escapeRegExp);
  }
  resolved.ci.upload.outputDir = reportsDir;
  return resolved;
}

/** Runs one `lhci` command and resolves with its exit status; the servers keep serving meanwhile. */
async function lhci(command: string, configPath: string, cwd: string): Promise<number> {
  const bin = resolve("node_modules/.bin/lhci");
  const child = spawn(bin, [command, `--config=${configPath}`], { stdio: "inherit", env, cwd });
  const [code] = (await once(child, "exit")) as [number | null];
  return code ?? 1;
}

if (import.meta.main) {
  const servers = await startCheckServers();
  const template = JSON.parse(await readFile("lighthouserc.json", "utf8")) as LighthouseConfig;
  const dir = await mkdtemp(join(tmpdir(), "check-perf-"));
  const configPath = join(dir, "lighthouserc.json");
  await writeFile(
    configPath,
    JSON.stringify(
      resolveConfig(
        template,
        servers.siteUrl,
        servers.fixtureUrl,
        resolve(".lighthouseci/reports", basename(dir)),
      ),
    ),
  );

  let status = await lhci("collect", configPath, dir);
  if (status === 0) {
    status = await lhci("assert", configPath, dir);
    // Write the reports even when the budget fails, so the failure can be read.
    await lhci("upload", configPath, dir);
  }

  await servers.close();
  await rm(dir, { recursive: true, force: true });
  process.exit(status);
}
