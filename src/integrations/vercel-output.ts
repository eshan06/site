// Astro integration that keeps the `@astrojs/vercel` build serving the site the way it did
// before the adapter, with `/agent` as its one function:
//
// - The adapter switches `build.format` to `directory`; this switches it back to `file`, so every
//   page stays `<path>.html` (what the checks, the static server, and production expect).
// - The adapter writes the Build Output API (`.vercel/output/`), where Vercel no longer applies
//   `vercel.json`'s `cleanUrls` to static files. Vercel's documented way to serve `blog.html` at
//   `/blog` there is an `overrides` entry, so this adds one per HTML page.
// - Astro sends its internal on-demand routes (`/_image`, `/_server-islands/*`) to the function
//   too; this site uses neither, so only `/agent` reaches it.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import type { AstroIntegration } from "astro";

/** The only path the function serves. */
export const FUNCTION_PATHS = ["/agent"] as const;

type Route = Record<string, unknown>;

export interface VercelConfig {
  version: number;
  routes?: Route[];
  overrides?: Record<string, { path?: string; contentType?: string }>;
  [key: string]: unknown;
}

/** A route that sends its path to a function: it has a `dest` that is not a static file path. */
export function isFunctionRoute(route: Route): boolean {
  return typeof route["dest"] === "string" && !String(route["dest"]).startsWith("/");
}

/** The route `src` the adapter writes for a function path, such as `^/agent$`. */
export function functionRouteSrc(path: string): string {
  return `^${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
}

/**
 * Finishes the adapter's `config.json`: one `overrides` entry per static HTML page (`a/b.html`
 * served at `a/b`; `index.html` is served at `/` already), the 404 route pointed at the 404 page's
 * clean path, and function routes for `FUNCTION_PATHS` only.
 */
export function finishConfig(config: VercelConfig, htmlFiles: readonly string[]): VercelConfig {
  const overrides = { ...config.overrides };
  for (const file of htmlFiles) {
    if (file === "index.html") continue;
    overrides[file] = { ...overrides[file], path: file.replace(/\.html$/, "") };
  }
  const allowed = new Set(FUNCTION_PATHS.map(functionRouteSrc));
  const routes = (config.routes ?? [])
    .filter((route) => !isFunctionRoute(route) || allowed.has(String(route["src"])))
    .map((route) => (route["dest"] === "/404.html" ? { ...route, dest: "/404" } : route));
  return { ...config, routes, overrides };
}

async function htmlFilesIn(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
}

export function vercelOutput(): AstroIntegration {
  let root = "";
  return {
    name: "vercel-output",
    hooks: {
      // Runs after the adapter's setup, so `file` wins over the adapter's `directory`.
      "astro:config:setup": ({ config, updateConfig }) => {
        root = fileURLToPath(config.root);
        updateConfig({ build: { format: "file" } });
      },
      // Runs after the adapter has written `config.json`. `dir` holds the prerendered pages,
      // which the adapter copies to `.vercel/output/static` as they are.
      "astro:build:done": async ({ dir, logger }) => {
        const path = join(root, ".vercel/output/config.json");
        const config = JSON.parse(await readFile(path, "utf8")) as VercelConfig;
        const finished = finishConfig(config, await htmlFilesIn(fileURLToPath(dir)));
        await writeFile(path, `${JSON.stringify(finished, null, "\t")}\n`);
        logger.info(
          `${Object.keys(finished.overrides ?? {}).length} clean URLs; the function serves ${FUNCTION_PATHS.join(", ")} only.`,
        );
      },
    },
  };
}
