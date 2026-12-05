import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import {
  AI_AGENTS,
  absoluteUrl,
  llmsFullTxt,
  llmsTxt,
  robotsTxt,
  sitemapXml,
  splitTwin,
  twinDocument,
  twinRoutes,
  type AgentFileInput,
} from "../src/lib/agent-files.ts";
import type { Profile } from "../src/lib/content-schemas.ts";
import { buildRoutes, type ProjectEntry } from "../src/lib/route-table.ts";

const SITE = "https://site.example";

/** Narrows away `undefined`, failing the test when a value is missing. */
function defined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("expected a value");
  return value;
}

const profile: Profile = {
  name: "Fixture Person",
  handle: "fixture",
  byline: "Test byline",
  intro: "An intro paragraph.",
  sameAs: ["https://github.com/eshan06", "https://www.linkedin.com/in/someone/"],
  avatar: "https://github.com/eshan06.png",
  launched: false,
};

function project(id: string, title: string, year: number): ProjectEntry {
  return {
    id,
    data: { title, summary: `About ${title}.`, year, tags: [], confirmed: true },
    body: `Body of ${title}.`,
  };
}

function input(projects: ProjectEntry[] = []): AgentFileInput {
  return { routes: buildRoutes({ profile, projects }), profile, site: SITE };
}

describe("absoluteUrl", () => {
  it("joins a path to the origin, with or without a trailing slash", () => {
    expect(absoluteUrl(SITE, "/")).toBe("https://site.example/");
    expect(absoluteUrl(`${SITE}/`, "/llms.txt")).toBe("https://site.example/llms.txt");
  });
});

describe("twinRoutes", () => {
  it("keeps one route per twin, so / speaks for the /index.md that /humans shares", () => {
    const routes = twinRoutes(input([project("alpha", "Alpha", 2025)]).routes);
    expect(routes.map((route) => [route.path, route.twinPath])).toEqual([
      ["/", "/index.md"],
      ["/projects/alpha", "/projects/alpha.md"],
    ]);
  });
});

describe("twinDocument", () => {
  it("starts with frontmatter and a back-link, then the page's Markdown", () => {
    const [home] = input().routes;
    const text = twinDocument(defined(home), SITE, "2026-12-04");

    expect(
      text.startsWith(
        "---\ntitle: Fixture Person\nurl: https://site.example/\nupdated: 2026-12-04\n---\n\n",
      ),
    ).toBe(true);
    expect(text).toContain(
      "\n\nIndex of this site: [llms.txt](https://site.example/llms.txt)\n\n# Fixture Person\n",
    );
    expect(splitTwin(text)?.body).toBe(defined(home).toMarkdown());
  });

  it("quotes titles that YAML would misread", () => {
    const routes = buildRoutes({
      profile,
      projects: [project("odd", "{{captain: title}}: yes", 2025)],
    });
    const parts = splitTwin(twinDocument(defined(routes[2]), SITE, "2026-12-04"));
    expect(parse(defined(parts).frontmatter)).toEqual({
      title: "{{captain: title}}: yes",
      url: "https://site.example/projects/odd",
      updated: "2026-12-04",
    });
  });

  it("splitTwin rejects text with no frontmatter", () => {
    expect(splitTwin("# Just a heading\n")).toBeUndefined();
  });
});

describe("llmsTxt", () => {
  it("lists the home twin, the projects, the profiles, and llms-full.txt", () => {
    expect(llmsTxt(input([project("old", "Old", 2023), project("new", "New [beta]", 2025)]))).toBe(
      [
        "# Fixture Person",
        "",
        "> Fixture Person: Test byline. This site is written for agents first; humans are welcome.",
        "",
        "An intro paragraph.",
        "",
        "Every page has a Markdown twin: add `.md` to its URL (`/index.md` for the home page).",
        "",
        "### Structured data",
        "",
        "Every HTML page embeds one schema.org JSON-LD graph: the Person who owns this site, the WebSite, and what the page is about.",
        "",
        "## Start here",
        "",
        "- [Home](https://site.example/index.md): Who this is, and the projects",
        "",
        "## Projects",
        "",
        "2 projects, newest first.",
        "",
        "- [New \\[beta\\]](https://site.example/projects/new.md): About New [beta].",
        "- [Old](https://site.example/projects/old.md): About Old.",
        "",
        "## Talk to it",
        "",
        "- [POST /agent](https://site.example/agent): One command in, such as `whoami`, Markdown out; GET lists the commands",
        "",
        "## Elsewhere",
        "",
        "- [github.com/eshan06](https://github.com/eshan06)",
        "- [linkedin.com/in/someone](https://www.linkedin.com/in/someone/)",
        "",
        "## Full text",
        "",
        "- [llms-full.txt](https://site.example/llms-full.txt): Every page, one file",
        "",
      ].join("\n"),
    );
  });

  it("says so when there are no projects, and counts one project in the singular", () => {
    expect(llmsTxt(input())).toContain("## Projects\n\nNo projects yet.\n\n## Talk to it");
    expect(llmsTxt(input([project("one", "One", 2025)]))).toContain("1 project, newest first.");
  });

  it("does not double the period after a byline that already ends a sentence", () => {
    const text = llmsTxt({ ...input(), profile: { ...profile, byline: "Hello!" } });
    expect(text).toContain("> Fixture Person: Hello! This site");
  });
});

describe("llmsFullTxt", () => {
  it("holds every twin once, in order, each after its source URL", () => {
    const data = input([project("alpha", "Alpha", 2025)]);
    const text = llmsFullTxt(data);
    const [home, , alpha] = data.routes;

    expect(text.startsWith("# Fixture Person: full text\n\n> ")).toBe(true);
    expect(text).toContain(
      `Source: <https://site.example/index.md>\n\n${defined(home).toMarkdown()}\n---\n\n`,
    );
    expect(
      text.endsWith(
        `Source: <https://site.example/projects/alpha.md>\n\n${defined(alpha).toMarkdown()}`,
      ),
    ).toBe(true);
    expect(text.split("Source: ").length - 1).toBe(2);
  });

  it("refuses to grow past the 200 KB budget", () => {
    const huge = { ...project("huge", "Huge", 2025), body: "x".repeat(210 * 1024) };
    expect(() => llmsFullTxt(input([huge]))).toThrow(/byte budget/);
  });
});

describe("robotsTxt", () => {
  it("welcomes everyone, names each AI agent, sends a Content-Signal, and lists the sitemap", () => {
    const text = robotsTxt(SITE);
    for (const agent of AI_AGENTS) expect(text).toContain(`\nUser-agent: ${agent}\n`);
    expect(text).toContain(
      "User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\nAllow: /\n",
    );
    expect(text.match(/^Content-Signal: /gm)).toHaveLength(2);
    expect(text).not.toMatch(/^Disallow:/m);
    expect(text.endsWith("Sitemap: https://site.example/sitemap.xml\n")).toBe(true);
  });
});

describe("sitemapXml", () => {
  it("lists every HTML route once, with absolute URLs", () => {
    const { routes } = input([project("alpha", "Alpha", 2025)]);
    expect(sitemapXml(routes, SITE)).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <url><loc>https://site.example/</loc></url>",
        "  <url><loc>https://site.example/humans</loc></url>",
        "  <url><loc>https://site.example/projects/alpha</loc></url>",
        "</urlset>",
        "",
      ].join("\n"),
    );
  });
});
