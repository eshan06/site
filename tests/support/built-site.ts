// A built site in memory, made the way the real build makes it, for the agent check and smoke tests.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  llmsFullTxt,
  llmsTxt,
  robotsTxt,
  sitemapXml,
  twinDocument,
  twinRoutes,
} from "../../src/lib/agent-files.ts";
import type { Profile } from "../../src/lib/content-schemas.ts";
import { buildRoutes } from "../../src/lib/route-table.ts";

export const SITE = "https://site.example";

/** Narrows away `undefined`, failing the test when a value is missing. */
export function defined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("expected a value");
  return value;
}

export const VERCEL_JSON = JSON.parse(
  await readFile(fileURLToPath(new URL("../../vercel.json", import.meta.url)), "utf8"),
) as unknown;

const profile: Profile = {
  name: "Fixture Person",
  handle: "fixture",
  byline: "Test byline.",
  tagline: "A fixture profile.",
  intro: "An intro paragraph.",
  sameAs: ["https://github.com/eshan06"],
  avatar: "https://github.com/eshan06.png",
  launched: false,
};

export function page(twin: string): string {
  return `<!doctype html><html><head><title>t</title><link rel="alternate" type="text/markdown" href="${twin}"><link rel="describedby" href="/llms.txt"></head><body></body></html>`;
}

/** A `dist/` built the way the site builds it, with one project. */
export function goodDist(): Map<string, string> {
  const routes = buildRoutes({
    profile,
    projects: [
      {
        id: "alpha",
        data: { title: "Alpha", summary: "About alpha.", year: 2025, tags: [], confirmed: true },
        body: "Alpha body.",
      },
    ],
  });
  const input = { routes, profile, site: SITE };
  const files = new Map<string, string>([
    ["index.html", page("/index.md")],
    ["humans.html", page("/index.md")],
    ["projects/alpha.html", page("/projects/alpha.md")],
    ["404.html", "<html><head><title>404</title></head></html>"],
    ["llms.txt", llmsTxt(input)],
    ["llms-full.txt", llmsFullTxt(input)],
    ["robots.txt", robotsTxt(SITE)],
    ["sitemap.xml", sitemapXml(routes, SITE)],
  ]);
  for (const route of twinRoutes(routes)) {
    files.set(route.twinPath.slice(1), twinDocument(route, SITE, "2026-12-04"));
  }
  return files;
}
