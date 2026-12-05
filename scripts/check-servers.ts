// The two sites the accessibility and performance checks serve:
// the real build, with its `/agent` function, and the test fixture, whose content holds a
// confirmed project page.
// Each check run binds both servers to free ports the OS picks, so two runs never collide,
// and hands their addresses to its consumers through the environment.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { serve } from "./static-server.ts";

export const SITE_DIST = "dist";

/** The site build's Build Output API directory, where the `/agent` function is bundled. */
export const SITE_OUTPUT = ".vercel/output";

/** The fixture's one confirmed project. */
export const FIXTURE_PROJECT = "/projects/confirmed-project";

/** The environment variables that carry each server's address to the check's consumers. */
export const SITE_URL_ENV = "CHECK_SITE_URL";
export const FIXTURE_URL_ENV = "CHECK_FIXTURE_URL";

/** The environment variable that carries the run's own Playwright output directory. */
export const OUTPUT_DIR_ENV = "CHECK_OUTPUT_DIR";

/** The running servers of one check run and the address each one listens on. */
export interface CheckServers {
  siteUrl: string;
  fixtureUrl: string;
  close(): Promise<void>;
}

async function listen(dir: string, outputDir?: string): Promise<{ server: Server; url: string }> {
  const server = serve(dir, 0, outputDir);
  await once(server, "listening");
  const { address, port } = server.address() as AddressInfo;
  return { server, url: `http://${address}:${port}` };
}

/** Builds the fixture into `outDir`, with a cache directory of its own, so concurrent runs share no build files. */
async function buildFixture(workDir: string, outDir: string): Promise<void> {
  const child = spawn(
    "npx",
    ["--no-install", "astro", "build", "--root", "tests/fixtures/site", "--outDir", outDir],
    {
      stdio: "inherit",
      env: { ...process.env, FIXTURE_CACHE_DIR: join(workDir, "cache") },
    },
  );
  const [code] = (await once(child, "exit")) as [number | null];
  if (code !== 0) throw new Error(`The fixture build failed with exit status ${code}.`);
}

/** Builds the fixture, serves it and the site on free ports, and returns their addresses. */
export async function startCheckServers(): Promise<CheckServers> {
  const workDir = await mkdtemp(join(tmpdir(), "check-fixture-"));
  const fixtureDist = join(workDir, "dist");
  try {
    await buildFixture(workDir, fixtureDist);
  } catch (error) {
    await rm(workDir, { recursive: true, force: true });
    throw error;
  }
  const [site, fixture] = await Promise.all([listen(SITE_DIST, SITE_OUTPUT), listen(fixtureDist)]);
  return {
    siteUrl: site.url,
    fixtureUrl: fixture.url,
    close: async () => {
      await Promise.all(
        [site.server, fixture.server].map(
          (server) => new Promise((resolve) => server.close(resolve)),
        ),
      );
      await rm(workDir, { recursive: true, force: true });
    },
  };
}

/** The addresses a check run exported, for consumers running inside it (the Playwright config and specs). */
export function checkServerUrls(): { siteUrl: string; fixtureUrl: string } {
  const siteUrl = process.env[SITE_URL_ENV];
  const fixtureUrl = process.env[FIXTURE_URL_ENV];
  if (!siteUrl || !fixtureUrl) {
    throw new Error(
      `${SITE_URL_ENV} and ${FIXTURE_URL_ENV} are unset: run the browser checks with \`npm run check:a11y\`.`,
    );
  }
  return { siteUrl, fixtureUrl };
}
