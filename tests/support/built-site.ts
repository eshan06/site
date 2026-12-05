// A built site in memory, made the way the real build makes it, for the agent check and smoke tests.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import type { VercelOutput } from "../../scripts/agent-checks.ts";
import { finishConfig } from "../../src/integrations/vercel-output.ts";
import { agentHelp, buildAnswerTable } from "../../src/lib/agent-answers.ts";
import type { AgentEndpoint } from "../../src/lib/agent-endpoint.ts";
import {
  llmsFullTxt,
  llmsTxt,
  robotsTxt,
  sitemapXml,
  twinDocument,
  twinRoutes,
  type AgentFileInput,
} from "../../src/lib/agent-files.ts";
import type { Profile } from "../../src/lib/content-schemas.ts";
import { serializeJsonLd, siteGraph } from "../../src/lib/json-ld.ts";
import { buildRoutes, type ProjectEntry } from "../../src/lib/route-table.ts";

export const SITE = "https://site.example";

/** Narrows away `undefined`, failing the test when a value is missing. */
export function defined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("expected a value");
  return value;
}

export const VERCEL_JSON = JSON.parse(
  await readFile(fileURLToPath(new URL("../../vercel.json", import.meta.url)), "utf8"),
) as unknown;

export const profile: Profile = {
  name: "Fixture Person",
  handle: "fixture",
  byline: "Test byline.",
  intro: "An intro paragraph.",
  sameAs: ["https://github.com/eshan06"],
  avatar: "https://github.com/eshan06.png",
  launched: false,
};

function project(id: string, title: string, order = 1): ProjectEntry {
  return {
    id,
    data: { title, summary: `About ${id}.`, order, year: 2025, tags: [], confirmed: true },
    body: `${title} body.`,
  };
}

const PROJECTS = [project("alpha", "Alpha")];

/** What the agent files and the `/agent` answers are built from, with one project. */
export function agentInput(): AgentFileInput {
  return { routes: buildRoutes({ profile, projects: PROJECTS }), profile, site: SITE };
}

/** The `/agent` endpoint the fixture builds, never rate limited unless told. */
export function agentEndpoint(rateLimited = false): AgentEndpoint {
  const input = agentInput();
  return {
    table: buildAnswerTable(input),
    help: agentHelp(input),
    rateLimited: () => Promise.resolve(rateLimited),
  };
}

/** A `<script type="application/ld+json">` element holding a graph. */
export function jsonLdScript(graph: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(graph)}</script>`;
}

/**
 * The JSON-LD element the route table gives the page at `path`. A project page the fixture does
 * not hold gets a project of its own, so tests can add pages that still carry a valid graph.
 */
export function jsonLdFor(path: string): string {
  const slug = /^\/projects\/([^/]+)$/.exec(path)?.[1];
  const projects =
    slug && !PROJECTS.some((p) => p.id === slug)
      ? [...PROJECTS, project(slug, slug, PROJECTS.length + 1)]
      : PROJECTS;
  const route = buildRoutes({ profile, projects }).find((candidate) => candidate.path === path);
  const graph = route ? route.toJsonLd(SITE) : siteGraph(profile, projects, SITE);
  return `<script type="application/ld+json">${serializeJsonLd(graph)}</script>`;
}

/**
 * A built HTML page linking `twin`, with the JSON-LD graph of the page at `path`, which defaults
 * to the twin's first page.
 */
export function page(twin: string, path?: string): string {
  const twinPath = new URL(twin, SITE).pathname;
  path ??= twinPath === "/index.md" ? "/" : twinPath.replace(/\.md$/, "");
  return `<!doctype html><html><head><title>t</title><link rel="alternate" type="text/markdown" href="${twin}"><link rel="describedby" href="/llms.txt">${jsonLdFor(path)}</head><body></body></html>`;
}

/** The `.vercel/output/` the adapter and `vercel-output` write for `files`: one function, for `/agent`. */
export function goodVercelOutput(files: ReadonlyMap<string, string>): VercelOutput {
  const adapterConfig = {
    version: 3,
    routes: [
      { handle: "filesystem" },
      { src: "^/_server-islands/([^/]+?)$", dest: "_render" },
      { src: "^/_image$", dest: "_render" },
      { src: "^/agent$", dest: "_render" },
      { src: "^/.*$", dest: "/404.html", status: 404 },
    ],
  };
  const html = [...files.keys()].filter((file) => file.endsWith(".html"));
  return { functions: ["_render.func"], config: finishConfig(adapterConfig, html) };
}

/** A `dist/` built the way the site builds it, with one project. */
export function goodDist(): Map<string, string> {
  const input = agentInput();
  const { routes } = input;
  const files = new Map<string, string>([
    ["index.html", page("/index.md")],
    ["humans.html", page("/index.md", "/humans")],
    ["projects/alpha.html", page("/projects/alpha.md")],
    ["404.html", `<html><head><title>404</title>${jsonLdFor("/404")}</head></html>`],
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
