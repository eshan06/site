// The `check:agent` checks (A1 to A5, A7, and A11), run on the built site in `dist/`
// and the Vercel build output in `.vercel/output/`.
// This module is pure: `check-agent.ts` reads the files and prints the results.
import { parse } from "yaml";

import {
  FUNCTION_PATHS,
  functionRouteSrc,
  isFunctionRoute,
} from "../src/integrations/vercel-output.ts";
import { LLMS_FULL_MAX_BYTES, splitTwin } from "../src/lib/agent-files.ts";
import { FORBIDDEN_KEYS, personId, projectId, websiteId } from "../src/lib/json-ld.ts";
import { twinPathFor } from "../src/lib/route-table.ts";

export type CheckId = "A1" | "A2" | "A3" | "A4" | "A5" | "A7" | "A11";

export interface Failure {
  check: CheckId;
  message: string;
}

export interface CheckInput {
  /** Text files in `dist/`, keyed by POSIX path relative to it, such as `projects/alpha.md`. */
  files: ReadonlyMap<string, string>;
  /** The parsed `vercel.json`. */
  vercelJson: unknown;
  /** The site origin the build linked to, such as `https://eshan06.vercel.app`. */
  site: string;
  /** What the Vercel adapter wrote to `.vercel/output/`. A11 runs only when it is given. */
  vercelOutput?: VercelOutput;
}

export interface VercelOutput {
  /** The function folders in `.vercel/output/functions/`, such as `_render.func`. */
  functions: readonly string[];
  /** The parsed `.vercel/output/config.json`. */
  config: unknown;
}

export const CHECK_NAMES: Record<CheckId, string> = {
  A1: "Route parity",
  A2: "llms.txt parses",
  A3: "llms.txt links resolve",
  A4: "llms-full.txt completeness",
  A5: "JSON-LD",
  A7: "Headers config",
  A11: "One function",
};

/** Built HTML files that are not routes. */
const NON_ROUTE_PAGES = new Set(["404.html", "500.html"]);

// ---------------------------------------------------------------- dist paths

/** The URL path of a built HTML file: `index.html` is `/`, `a/b.html` is `/a/b`. */
export function pagePathOf(file: string): string {
  return file === "index.html" ? "/" : `/${file.replace(/\.html$/, "")}`;
}

/** The `dist/` file a URL path is served from, under `cleanUrls`. */
export function distFileOf(path: string): string {
  if (path === "/") return "index.html";
  const file = path.replace(/^\//, "");
  return /\.[a-z0-9]+$/i.test(file) ? file : `${file}.html`;
}

function pages(files: ReadonlyMap<string, string>): string[] {
  return [...files.keys()].filter((file) => file.endsWith(".html") && !NON_ROUTE_PAGES.has(file));
}

function twins(files: ReadonlyMap<string, string>): string[] {
  return [...files.keys()].filter((file) => file.endsWith(".md"));
}

// ---------------------------------------------------------------- A1

interface LinkTag {
  rel?: string;
  type?: string;
  href?: string;
}

/** Every `<link>` tag in an HTML document, with its attributes. */
export function linkTags(html: string): LinkTag[] {
  return [...html.matchAll(/<link\b([^>]*)>/gi)].map(([, attrs = ""]) => {
    const tag: Record<string, string> = {};
    for (const [, name = "", , value = ""] of attrs.matchAll(/([a-z-]+)\s*=\s*(["'])(.*?)\2/gi)) {
      tag[name.toLowerCase()] = value;
    }
    return tag;
  });
}

/** `href` as a site path, when it is relative or on the site's origin. */
function sitePath(href: string, site: string): string | undefined {
  const url = new URL(href, `${site}/`);
  return url.origin === new URL(site).origin ? url.pathname : undefined;
}

function checkRouteParity({ files, site }: CheckInput): Failure[] {
  const failures: Failure[] = [];
  const fail = (message: string) => failures.push({ check: "A1", message });
  const pagesByTwin = new Map<string, string[]>();

  for (const file of pages(files)) {
    const path = pagePathOf(file);
    const twin = twinPathFor(path);
    pagesByTwin.set(twin, [...(pagesByTwin.get(twin) ?? []), path]);
    if (!files.has(twin.slice(1))) fail(`${path} has no Markdown twin at ${twin}.`);

    const tags = linkTags(files.get(file) ?? "");
    const alternates = tags.filter(
      (tag) => tag.rel?.split(/\s+/).includes("alternate") && tag.type === "text/markdown",
    );
    if (alternates.length !== 1 || sitePath(alternates[0]?.href ?? "", site) !== twin) {
      fail(`${path} needs exactly one <link rel="alternate" type="text/markdown" href="${twin}">.`);
    }
    const describedBy = tags.filter((tag) => tag.rel?.split(/\s+/).includes("describedby"));
    if (describedBy.length !== 1 || sitePath(describedBy[0]?.href ?? "", site) !== "/llms.txt") {
      fail(`${path} needs exactly one <link rel="describedby" href="/llms.txt">.`);
    }
  }

  for (const file of twins(files)) {
    const twin = `/${file}`;
    const owners = pagesByTwin.get(twin) ?? [];
    if (owners.length === 0) fail(`${twin} has no HTML page.`);

    const parts = splitTwin(files.get(file) ?? "");
    const frontmatter = parts ? (parse(parts.frontmatter) as Record<string, unknown>) : undefined;
    if (!frontmatter || typeof frontmatter["title"] !== "string") {
      fail(`${twin} does not start with frontmatter holding a title, then a back-link.`);
      continue;
    }
    const url = frontmatter["url"];
    const canonical = typeof url === "string" ? sitePath(url, site) : undefined;
    if (typeof url !== "string" || !/^https?:\/\//.test(url) || !canonical) {
      fail(`${twin} frontmatter url must be an absolute URL on ${site}.`);
    } else if (owners.length > 0 && !owners.includes(canonical)) {
      fail(`${twin} frontmatter url ${url} is not one of its pages (${owners.join(", ")}).`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(frontmatter["updated"]))) {
      fail(`${twin} frontmatter updated must be a YYYY-MM-DD date.`);
    }
  }
  return failures;
}

// ---------------------------------------------------------------- A2

export interface LlmsLink {
  name: string;
  url: string;
  notes?: string;
  section: string;
}

export interface LlmsTxt {
  title: string;
  summary: string;
  sections: string[];
  links: LlmsLink[];
}

const LIST_ITEM = /^\s*[-*+]\s/;
const LINK_ITEM = /^[-*+] \[((?:\\.|[^\]\\])+)\]\(([^()\s]+)\)(?:: (\S.*))?$/;

/**
 * Parses `llms.txt` to the llmstxt.org v2.1 grammar: an H1, a summary blockquote, optional notes
 * with no H1 or H2, then H2 sections whose list items are each `[name](url)` with optional notes.
 */
export function parseLlmsTxt(text: string): { result?: LlmsTxt; errors: string[] } {
  const errors: string[] = [];
  const lines = text.split("\n");
  let i = 0;
  const skipBlank = () => {
    while (i < lines.length && lines[i]?.trim() === "") i++;
  };

  skipBlank();
  const h1 = /^# (\S.*)$/.exec(lines[i] ?? "");
  if (!h1) return { errors: ["The first line must be an H1 (`# Name`)."] };
  const title = h1[1] ?? "";
  i++;

  skipBlank();
  const quote: string[] = [];
  while (i < lines.length && lines[i]?.startsWith(">")) {
    quote.push((lines[i] ?? "").replace(/^>\s?/, ""));
    i++;
  }
  if (quote.join("").trim() === "")
    errors.push("A summary blockquote (`> ...`) must follow the H1.");

  const sections: string[] = [];
  const links: LlmsLink[] = [];
  let section: string | undefined;
  for (; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const lineNo = i + 1;
    if (/^# /.test(line)) {
      errors.push(`Line ${lineNo}: only the first line may be an H1.`);
    } else if (/^## /.test(line)) {
      section = line.slice(3).trim();
      sections.push(section);
    } else if (section !== undefined && LIST_ITEM.test(line)) {
      const match = LINK_ITEM.exec(line);
      if (!match) {
        errors.push(
          `Line ${lineNo}: a list item must be \`- [name](url)\` or \`- [name](url): notes\`.`,
        );
        continue;
      }
      const [, name = "", url = "", notes] = match;
      if (!URL.canParse(url)) errors.push(`Line ${lineNo}: ${url} is not an absolute URL.`);
      links.push({ name, url, section, ...(notes ? { notes } : {}) });
    }
  }
  if (sections.length === 0) errors.push("There must be at least one H2 section of links.");

  return { result: { title, summary: quote.join(" ").trim(), sections, links }, errors };
}

function checkLlmsTxtParses({ files }: CheckInput): Failure[] {
  const text = files.get("llms.txt");
  if (text === undefined) return [{ check: "A2", message: "dist/llms.txt is missing." }];
  return parseLlmsTxt(text).errors.map((message) => ({ check: "A2", message }));
}

// ---------------------------------------------------------------- A3

function checkLlmsTxtLinks({ files, site }: CheckInput): Failure[] {
  const { result } = parseLlmsTxt(files.get("llms.txt") ?? "");
  if (!result) return [{ check: "A3", message: "llms.txt could not be parsed (see A2)." }];
  const failures: Failure[] = [];
  const linked = new Set<string>();

  for (const link of result.links) {
    if (!URL.canParse(link.url)) continue;
    const path = sitePath(link.url, site);
    if (path === undefined) continue; // External links are checked weekly, not per PR.
    linked.add(path);
    if ((FUNCTION_PATHS as readonly string[]).includes(path)) continue; // Served by the function (A11).
    const file = distFileOf(path);
    if (!files.has(file)) {
      failures.push({ check: "A3", message: `${link.url} has no file at dist/${file}.` });
    }
  }
  for (const file of twins(files)) {
    if (!linked.has(`/${file}`)) {
      failures.push({ check: "A3", message: `/${file} is not linked from llms.txt.` });
    }
  }
  if (!linked.has("/llms-full.txt")) {
    failures.push({ check: "A3", message: "llms.txt does not link /llms-full.txt." });
  }
  return failures;
}

// ---------------------------------------------------------------- A4

function checkLlmsFull({ files }: CheckInput): Failure[] {
  const full = files.get("llms-full.txt");
  if (full === undefined) return [{ check: "A4", message: "dist/llms-full.txt is missing." }];
  const failures: Failure[] = [];
  const bytes = Buffer.byteLength(full, "utf8");
  if (bytes > LLMS_FULL_MAX_BYTES) {
    failures.push({
      check: "A4",
      message: `llms-full.txt is ${bytes} bytes, over the ${LLMS_FULL_MAX_BYTES} byte budget.`,
    });
  }
  for (const file of twins(files)) {
    const body = splitTwin(files.get(file) ?? "")?.body;
    if (!body || !full.includes(body)) {
      failures.push({ check: "A4", message: `llms-full.txt lacks the body of /${file}.` });
    }
  }
  return failures;
}

// ---------------------------------------------------------------- A5

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The text of every `<script type="application/ld+json">` element in an HTML document. */
export function jsonLdScripts(html: string): string[] {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(([, attrs = ""]) => /\btype\s*=\s*(["']?)application\/ld\+json\1/i.test(attrs))
    .map(([, , text = ""]) => text);
}

/** Every object anywhere in a JSON value, including the value itself. */
function objectsIn(value: unknown): JsonObject[] {
  if (Array.isArray(value)) return value.flatMap(objectsIn);
  if (!isObject(value)) return [];
  return [value, ...Object.values(value).flatMap(objectsIn)];
}

function types(node: JsonObject): string[] {
  const type = node["@type"];
  return (Array.isArray(type) ? type : [type]).filter((t): t is string => typeof t === "string");
}

/** The `@id` a property points to, when it is a reference such as `{ "@id": "..." }`. */
function refId(value: unknown): string | undefined {
  return isObject(value) && typeof value["@id"] === "string" ? value["@id"] : undefined;
}

/**
 * Problems with one page's JSON-LD. `path` is the page's URL path, or undefined for a page that is
 * not a route, such as the 404; `where` names the page in messages.
 */
export function jsonLdProblems(
  html: string,
  path: string | undefined,
  site: string,
  where = path ?? "this page",
): string[] {
  const scripts = jsonLdScripts(html);
  if (scripts.length !== 1) {
    return [`${where} has ${scripts.length} JSON-LD scripts; it needs exactly one graph.`];
  }

  let doc: unknown;
  try {
    doc = JSON.parse(scripts[0] ?? "");
  } catch (error) {
    return [`${where} JSON-LD is not valid JSON: ${(error as Error).message}`];
  }
  if (!isObject(doc) || doc["@context"] !== "https://schema.org" || !Array.isArray(doc["@graph"])) {
    return [`${where} JSON-LD must be one { "@context": "https://schema.org", "@graph": [...] }.`];
  }

  const problems: string[] = [];
  const nodes = doc["@graph"];
  const ids = new Set<string>();
  for (const node of nodes) {
    const id = isObject(node) ? node["@id"] : undefined;
    if (!isObject(node) || typeof id !== "string" || types(node).length === 0) {
      problems.push(`${where} JSON-LD has a graph node without an @id and an @type.`);
      continue;
    }
    if (ids.has(id)) problems.push(`${where} JSON-LD defines ${id} twice.`);
    ids.add(id);
  }

  const unresolved = new Set<string>();
  for (const object of objectsIn(nodes)) {
    for (const key of Object.keys(object)) {
      if (FORBIDDEN_KEYS.includes(key)) {
        problems.push(
          `${where} JSON-LD has a "${key}" key; the site publishes no contact details.`,
        );
      }
    }
    const id = object["@id"];
    if (Object.keys(object).length === 1 && typeof id === "string" && !ids.has(id)) {
      unresolved.add(id);
    }
  }
  for (const id of unresolved) {
    problems.push(`${where} JSON-LD refers to ${id}, which no node in its graph defines.`);
  }

  const byId = (id: string) => nodes.find((node) => isObject(node) && node["@id"] === id);
  const person = byId(personId(site));
  if (!isObject(person) || !types(person).includes("Person")) {
    problems.push(`${where} JSON-LD lacks the Person ${personId(site)}.`);
  } else {
    for (const key of ["name", "url"]) {
      if (typeof person[key] !== "string" || person[key] === "") {
        problems.push(`${where} JSON-LD Person lacks ${key}.`);
      }
    }
    const sameAs = person["sameAs"];
    if (
      !Array.isArray(sameAs) ||
      sameAs.length === 0 ||
      !sameAs.every((url) => typeof url === "string" && /^https:\/\//.test(url))
    ) {
      problems.push(`${where} JSON-LD Person needs sameAs: a list of https profile URLs.`);
    }
  }

  const website = byId(websiteId(site));
  if (!isObject(website) || !types(website).includes("WebSite")) {
    problems.push(`${where} JSON-LD lacks the WebSite ${websiteId(site)}.`);
  } else if (refId(website["author"]) !== personId(site)) {
    problems.push(`${where} JSON-LD WebSite author must be ${personId(site)}.`);
  }

  if (path === "/" || path === "/humans") {
    const url = new URL(path, `${site}/`).href;
    const page = nodes.find((node) => isObject(node) && types(node).includes("ProfilePage"));
    if (!isObject(page)) {
      problems.push(`${where} JSON-LD lacks a ProfilePage.`);
    } else {
      if (page["url"] !== url) problems.push(`${where} JSON-LD ProfilePage url must be ${url}.`);
      if (refId(page["mainEntity"]) !== personId(site)) {
        problems.push(`${where} JSON-LD ProfilePage mainEntity must be ${personId(site)}.`);
      }
    }
  } else if (path?.startsWith("/projects/")) {
    const code = byId(projectId(site, path));
    if (!isObject(code) || !types(code).includes("SoftwareSourceCode")) {
      problems.push(`${where} JSON-LD lacks the SoftwareSourceCode ${projectId(site, path)}.`);
    } else if (refId(code["author"]) !== personId(site)) {
      problems.push(`${where} JSON-LD SoftwareSourceCode author must be ${personId(site)}.`);
    }
  }
  return problems;
}

function checkJsonLd({ files, site }: CheckInput): Failure[] {
  return [...files.keys()]
    .filter((file) => file.endsWith(".html"))
    .flatMap((file) =>
      jsonLdProblems(
        files.get(file) ?? "",
        NON_ROUTE_PAGES.has(file) ? undefined : pagePathOf(file),
        site,
        `/${file}`,
      ),
    )
    .map((message) => ({ check: "A5", message }));
}

// ---------------------------------------------------------------- A7

interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

/** The headers `vercel.json` sets on a path. Sources are read as anchored regular expressions. */
export function headersFor(vercelJson: unknown, path: string): Map<string, string> {
  const rules = ((vercelJson as { headers?: HeaderRule[] } | undefined)?.headers ?? []).filter(
    (rule) => {
      try {
        return new RegExp(`^${rule.source}$`).test(path);
      } catch {
        return false;
      }
    },
  );
  const headers = new Map<string, string>();
  for (const rule of rules) {
    for (const { key, value } of rule.headers) headers.set(key.toLowerCase(), value);
  }
  return headers;
}

/** The headers each kind of path must get, checked on sample paths. */
export const REQUIRED_HEADERS: { paths: string[]; headers: Record<string, string> }[] = [
  {
    paths: ["/index.md", "/projects/alpha.md"],
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      vary: "Accept",
      link: '</llms.txt>; rel="describedby"',
      "x-content-type-options": "nosniff",
    },
  },
  {
    paths: ["/llms.txt", "/llms-full.txt"],
    headers: { "content-type": "text/plain; charset=utf-8" },
  },
  { paths: ["/", "/humans", "/projects/alpha"], headers: { vary: "Accept" } },
];

function checkHeadersConfig({ vercelJson }: CheckInput): Failure[] {
  const failures: Failure[] = [];
  for (const { paths, headers } of REQUIRED_HEADERS) {
    for (const path of paths) {
      const actual = headersFor(vercelJson, path);
      for (const [key, value] of Object.entries(headers)) {
        if (actual.get(key) !== value) {
          failures.push({
            check: "A7",
            message: `vercel.json must set ${key}: ${value} on ${path} (it sets ${actual.get(key) ?? "nothing"}).`,
          });
        }
      }
    }
  }
  return failures;
}

// ---------------------------------------------------------------- A11

interface OutputConfig {
  routes?: Record<string, unknown>[];
  overrides?: Record<string, { path?: string }>;
}

function checkVercelOutput({ files, vercelOutput }: CheckInput): Failure[] {
  const fail = (message: string): Failure => ({ check: "A11", message });
  if (!vercelOutput) return [];
  const failures: Failure[] = [];

  if (vercelOutput.functions.length !== 1) {
    failures.push(
      fail(
        `The build must emit exactly one Vercel Function; it emitted ${vercelOutput.functions.length} (${vercelOutput.functions.join(", ") || "none"}).`,
      ),
    );
  }

  const config = (vercelOutput.config ?? {}) as OutputConfig;
  const served = (config.routes ?? [])
    .filter(isFunctionRoute)
    .map((route) => String(route["src"]))
    .sort();
  const expected = FUNCTION_PATHS.map(functionRouteSrc).sort();
  if (served.join(" ") !== expected.join(" ")) {
    failures.push(
      fail(
        `The function must serve ${expected.join(", ")} only; config.json sends ${served.join(", ") || "nothing"} to it.`,
      ),
    );
  }

  // Clean URLs: every page but the home page is served without `.html`.
  for (const file of files.keys()) {
    if (!file.endsWith(".html") || file === "index.html") continue;
    const path = file.replace(/\.html$/, "");
    if (config.overrides?.[file]?.path !== path) {
      failures.push(fail(`config.json must serve ${file} at /${path} (an "overrides" entry).`));
    }
  }
  return failures;
}

// ---------------------------------------------------------------- all

const CHECKS: Record<CheckId, (input: CheckInput) => Failure[]> = {
  A1: checkRouteParity,
  A2: checkLlmsTxtParses,
  A3: checkLlmsTxtLinks,
  A4: checkLlmsFull,
  A5: checkJsonLd,
  A7: checkHeadersConfig,
  A11: checkVercelOutput,
};

/** Runs every check; an empty list of failures for a check means it passed. */
export function runAgentChecks(input: CheckInput): Map<CheckId, Failure[]> {
  return new Map((Object.keys(CHECKS) as CheckId[]).map((id) => [id, CHECKS[id](input)] as const));
}
