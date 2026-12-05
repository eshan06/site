import { describe, expect, it } from "vitest";

import type { Profile, ProjectData } from "../src/lib/content-schemas.ts";
import { buildRoutes, twinPathFor, type ProjectEntry } from "../src/lib/route-table.ts";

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

function project(id: string, data: Partial<ProjectData>, body?: string): ProjectEntry {
  return {
    id,
    data: { title: id, summary: `About ${id}.`, year: 2025, tags: [], confirmed: true, ...data },
    body,
  };
}

describe("twinPathFor", () => {
  it("maps both home views to /index.md and other pages to <path>.md", () => {
    expect(twinPathFor("/")).toBe("/index.md");
    expect(twinPathFor("/humans")).toBe("/index.md");
    expect(twinPathFor("/projects/alpha")).toBe("/projects/alpha.md");
  });
});

describe("buildRoutes", () => {
  it("lists /, /humans, then confirmed projects newest first", () => {
    const routes = buildRoutes({
      profile,
      projects: [
        project("older", { year: 2023 }),
        project("newer-b", { year: 2025, title: "B" }),
        project("newer-a", { year: 2025, title: "A" }),
      ],
    });

    expect(routes.map(({ path, twinPath, kind }) => ({ path, twinPath, kind }))).toEqual([
      { path: "/", twinPath: "/index.md", kind: "agent-home" },
      { path: "/humans", twinPath: "/index.md", kind: "human-home" },
      { path: "/projects/newer-a", twinPath: "/projects/newer-a.md", kind: "project" },
      { path: "/projects/newer-b", twinPath: "/projects/newer-b.md", kind: "project" },
      { path: "/projects/older", twinPath: "/projects/older.md", kind: "project" },
    ]);
  });

  it("gives each route its title and summary", () => {
    const [agent, human, alpha] = buildRoutes({
      profile,
      projects: [project("alpha", { title: "Alpha", summary: "Does alpha things." })],
    });

    expect([agent?.title, agent?.summary]).toEqual(["fixture", "A fixture profile."]);
    expect([human?.title, human?.summary]).toEqual(["Fixture Person", "Test byline."]);
    expect([alpha?.title, alpha?.summary]).toEqual(["Alpha", "Does alpha things."]);
  });

  it("never routes or mentions an unconfirmed project", () => {
    const routes = buildRoutes({
      profile,
      projects: [project("shown", {}), project("hidden", { title: "Hidden", confirmed: false })],
    });

    expect(routes.map((route) => route.path)).not.toContain("/projects/hidden");
    for (const route of routes) {
      expect(route.toMarkdown()).not.toContain("Hidden");
      expect(route.toMarkdown()).not.toContain("hidden");
    }
  });

  it("renders the home Markdown with the intro, projects, and links", () => {
    const [agent, human] = buildRoutes({
      profile,
      projects: [project("alpha", { title: "Alpha [beta]", summary: "Does alpha things." })],
    });

    expect(agent?.toMarkdown()).toBe(
      [
        "# fixture",
        "",
        "> A fixture profile.",
        "",
        "Fixture Person: Test byline.",
        "",
        "An intro paragraph.",
        "",
        "## Projects",
        "",
        "- [Alpha \\[beta\\]](/projects/alpha): Does alpha things.",
        "",
        "## Links",
        "",
        "- [github.com/eshan06](https://github.com/eshan06)",
        "",
      ].join("\n"),
    );
    expect(human?.toMarkdown()).toBe(agent?.toMarkdown());
  });

  it("says so when there are no confirmed projects", () => {
    const [agent] = buildRoutes({ profile, projects: [project("draft", { confirmed: false })] });
    expect(agent?.toMarkdown()).toContain("## Projects\n\nNo projects yet.\n");
  });

  it("renders a project's Markdown with its facts and body", () => {
    const routes = buildRoutes({
      profile,
      projects: [
        project(
          "alpha",
          {
            title: "Alpha",
            summary: "Does alpha things.",
            year: 2024,
            tags: ["astro", "typescript"],
            repo: "https://github.com/eshan06/alpha",
            live: "https://alpha.example.com",
          },
          "\nThe body.\n",
        ),
      ],
    });

    expect(routes[2]?.toMarkdown()).toBe(
      [
        "# Alpha",
        "",
        "> Does alpha things.",
        "",
        "- Year: 2024",
        "- Tags: astro, typescript",
        "- Repository: <https://github.com/eshan06/alpha>",
        "- Live: <https://alpha.example.com>",
        "",
        "The body.",
        "",
      ].join("\n"),
    );
  });

  it("omits facts and a body the project does not have", () => {
    const routes = buildRoutes({ profile, projects: [project("bare", { title: "Bare" })] });
    expect(routes[2]?.toMarkdown()).toBe("# Bare\n\n> About bare.\n\n- Year: 2025\n");
  });

  it("rejects a confirmed project whose file name is not a slug", () => {
    expect(() => buildRoutes({ profile, projects: [project("Bad_Name", {})] })).toThrow(/slug/);
  });
});
