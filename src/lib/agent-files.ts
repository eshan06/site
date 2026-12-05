// Builds the files agents read: the Markdown twins, `llms.txt`, `llms-full.txt`, `robots.txt`,
// and `sitemap.xml`. Every one of them is generated from the route table.
// This module is pure so it can be unit tested; the endpoints in `src/pages/` feed it.
import { stringify } from "yaml";

import type { Profile } from "./content-schemas.ts";
import {
  experiencePeriod,
  linkText,
  sortedExperience,
  type ExperienceEntry,
  type Route,
} from "./route-table.ts";

/** What every agent file needs: the route table, the profile, and the site origin. */
export interface AgentFileInput {
  routes: readonly Route[];
  profile: Profile;
  /** The owner's work experience, in any order; `llms.txt` lists it. */
  experience?: readonly ExperienceEntry[] | undefined;
  /** The site origin, such as `https://eshan06.vercel.app`, with no trailing slash. */
  site: string;
}

/** The largest `llms-full.txt` allowed (check A4). */
export const LLMS_FULL_MAX_BYTES = 200 * 1024;

/** The line under a twin's frontmatter that links back to the site index. */
export function backLink(site: string): string {
  return `Index of this site: [llms.txt](${absoluteUrl(site, "/llms.txt")})`;
}

/** The absolute URL of a path on the site. */
export function absoluteUrl(site: string, path: string): string {
  return new URL(path, `${site.replace(/\/$/, "")}/`).href;
}

/**
 * One route per Markdown twin, in route table order.
 * `/` and `/humans` share `/index.md`; the first route, `/`, speaks for it.
 */
export function twinRoutes(routes: readonly Route[]): Route[] {
  const seen = new Set<string>();
  return routes.filter((route) => {
    if (seen.has(route.twinPath)) return false;
    seen.add(route.twinPath);
    return true;
  });
}

/** A twin file: YAML frontmatter, a back-link to `llms.txt`, then the page's Markdown. */
export function twinDocument(route: Route, site: string, updated: string): string {
  const frontmatter = stringify({
    title: route.title,
    url: absoluteUrl(site, route.path),
    updated,
  });
  return `---\n${frontmatter}---\n\n${backLink(site)}\n\n${route.toMarkdown()}`;
}

/** Splits a twin file into its frontmatter and its body (the page's Markdown, after the back-link). */
export function splitTwin(text: string): { frontmatter: string; body: string } | undefined {
  const match = /^---\n([\s\S]*?)\n---\n\n[^\n]*\n\n/.exec(text);
  if (!match) return undefined;
  return { frontmatter: match[1] ?? "", body: text.slice(match[0].length) };
}

function sentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function profileLinkName(url: string): string {
  const { hostname, pathname } = new URL(url);
  return `${hostname.replace(/^www\./, "")}${pathname}`.replace(/\/$/, "");
}

/** The work experience as `llms.txt` notes: one line per role, newest first. */
function experienceNotes(experience: readonly ExperienceEntry[], homeUrl: string): string[] {
  if (experience.length === 0) return [];
  return [
    "### Experience",
    "",
    ...sortedExperience(experience).map(
      ({ data }) => `- ${data.role}, ${data.company}, ${data.location} (${experiencePeriod(data)})`,
    ),
    "",
    `Each role's details are on the [home page](${homeUrl}).`,
    "",
  ];
}

/** `llms.txt`, written to the llmstxt.org v2.1 grammar. */
export function llmsTxt({ routes, profile, site, experience = [] }: AgentFileInput): string {
  const url = (path: string) => absoluteUrl(site, path);
  const home = routes.find((route) => route.kind === "agent-home");
  if (!home) throw new Error("The route table has no agent home route.");
  const projects = routes.filter((route) => route.kind === "project");

  const projectLines =
    projects.length === 0
      ? ["No projects yet."]
      : [
          `${projects.length} ${projects.length === 1 ? "project" : "projects"}.`,
          "",
          ...projects.map(
            (route) => `- [${linkText(route.title)}](${url(route.twinPath)}): ${route.summary}`,
          ),
        ];

  return [
    `# ${profile.handle}`,
    "",
    `> ${profile.name}: ${sentence(profile.byline)} This site is written for agents first; humans are welcome.`,
    "",
    sentence(profile.intro),
    "",
    "Every page has a Markdown twin: add `.md` to its URL (`/index.md` for the home page).",
    "",
    "### Structured data",
    "",
    "Every HTML page embeds one schema.org JSON-LD graph: the Person who owns this site, the WebSite, and what the page is about.",
    "",
    ...experienceNotes(experience, url(home.twinPath)),
    "## Start here",
    "",
    `- [Home](${url(home.twinPath)}): Who this is, ${experience.length > 0 ? "work experience, " : ""}and the projects`,
    "",
    "## Projects",
    "",
    ...projectLines,
    "",
    "## Talk to it",
    "",
    `- [POST /agent](${url("/agent")}): One command in, such as \`whoami\`, Markdown out; GET lists the commands`,
    "",
    "## Elsewhere",
    "",
    ...profile.sameAs.map((link) => `- [${linkText(profileLinkName(link))}](${link})`),
    "",
    "## Full text",
    "",
    `- [llms-full.txt](${url("/llms-full.txt")}): Every page, one file`,
    "",
  ].join("\n");
}

/** `llms-full.txt`: every twin's Markdown in `llms.txt` order, each after its source URL. */
export function llmsFullTxt({ routes, profile, site }: AgentFileInput): string {
  const sections = twinRoutes(routes).map(
    (route) => `Source: <${absoluteUrl(site, route.twinPath)}>\n\n${route.toMarkdown()}`,
  );
  const text = [
    `# ${profile.handle}: full text`,
    "",
    "> Every page of this site as Markdown, in the order `/llms.txt` lists them.",
    "",
    sections.join("\n---\n\n"),
  ].join("\n");

  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > LLMS_FULL_MAX_BYTES) {
    throw new Error(
      `llms-full.txt is ${bytes} bytes, over the ${LLMS_FULL_MAX_BYTES} byte budget.`,
    );
  }
  return text;
}

/** AI agents `robots.txt` names, each welcome to read and cite the site. */
export const AI_AGENTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Amazonbot",
  "meta-externalagent",
  "DuckAssistBot",
  "MistralAI-User",
] as const;

/** The Content Signals the site sends: search, answers, and AI training are welcome. */
export const CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=yes";

/** `robots.txt`: everyone may crawl, AI agents are named, and the sitemap is listed. */
export function robotsTxt(site: string): string {
  return [
    "# This site is made for agents. Every crawler is welcome, AI agents included.",
    "# Content-Signal states how the content may be used: https://contentsignals.org",
    "",
    "User-agent: *",
    `Content-Signal: ${CONTENT_SIGNAL}`,
    "Allow: /",
    "",
    ...AI_AGENTS.map((agent) => `User-agent: ${agent}`),
    `Content-Signal: ${CONTENT_SIGNAL}`,
    "Allow: /",
    "",
    `Sitemap: ${absoluteUrl(site, "/sitemap.xml")}`,
    "",
  ].join("\n");
}

const XML_ENTITIES: Record<string, string> = {
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  "'": "&apos;",
  '"': "&quot;",
};

function escapeXml(text: string): string {
  return text.replace(/[<>&'"]/g, (char) => XML_ENTITIES[char] ?? char);
}

/** `sitemap.xml`: every HTML route in the route table. */
export function sitemapXml(routes: readonly Route[], site: string): string {
  const urls = [...new Set(routes.map((route) => absoluteUrl(site, route.path)))];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
}
