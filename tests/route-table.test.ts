import { describe, expect, it } from "vitest";

import type { ExperienceData, Profile, ProjectData } from "../src/lib/content-schemas.ts";
import {
  buildRoutes,
  experienceMeta,
  formatMonth,
  sortedExperience,
  twinPathFor,
  type ExperienceEntry,
  type ProjectEntry,
} from "../src/lib/route-table.ts";

const profile: Profile = {
  name: "Fixture Person",
  handle: "fixture",
  byline: "Test byline.",
  intro: "An intro paragraph.",
  sameAs: ["https://github.com/eshan06"],
  avatar: "https://github.com/eshan06.png",
  launched: false,
};

let nextOrder = 1;

/** A confirmed project; each one gets its own `order` unless the test sets one. */
function project(id: string, data: Partial<ProjectData>, body?: string): ProjectEntry {
  return {
    id,
    data: {
      title: id,
      summary: `About ${id}.`,
      order: nextOrder++,
      year: 2025,
      tags: [],
      confirmed: true,
      ...data,
    },
    body,
  };
}

function role(id: string, data: Partial<ExperienceData> = {}): ExperienceEntry {
  return {
    id,
    data: {
      company: `Company ${id}`,
      role: `Role ${id}`,
      start: "2025-05",
      end: "2025-07",
      location: "Boston, MA",
      bullets: [`Did ${id} things.`],
      ...data,
    },
  };
}

describe("experience helpers", () => {
  it("writes a month in words", () => {
    expect(formatMonth("2026-05")).toBe("May 2026");
    expect(formatMonth("2023-12")).toBe("December 2023");
    expect(() => formatMonth("2023-13")).toThrow(/YYYY-MM/);
  });

  it("writes when and where a role ran", () => {
    expect(experienceMeta({ start: "2025-05", end: "2025-07", location: "Boston, MA" })).toBe(
      "May 2025 - July 2025 · Boston, MA",
    );
  });

  it("sorts roles newest first, then by end month, then by company", () => {
    const sorted = sortedExperience([
      role("a", { company: "B", start: "2025-05", end: "2025-07" }),
      role("b", { start: "2023-06", end: "2023-08" }),
      role("c", { company: "A", start: "2025-05", end: "2025-07" }),
      role("d", { start: "2025-05", end: "2025-09" }),
      role("e", { start: "2026-05", end: "2026-08" }),
    ]);
    expect(sorted.map((entry) => entry.id)).toEqual(["e", "d", "c", "a", "b"]);
  });
});

describe("twinPathFor", () => {
  it("maps both home views to /index.md and other pages to <path>.md", () => {
    expect(twinPathFor("/")).toBe("/index.md");
    expect(twinPathFor("/humans")).toBe("/index.md");
    expect(twinPathFor("/projects/alpha")).toBe("/projects/alpha.md");
  });
});

describe("buildRoutes", () => {
  it("lists /, /humans, then confirmed projects in their order, whatever their year", () => {
    const routes = buildRoutes({
      profile,
      projects: [
        project("third", { order: 3, year: 2026 }),
        project("first", { order: 1, year: 2023 }),
        project("second", { order: 2 }),
      ],
    });

    expect(routes.map(({ path, twinPath, kind }) => ({ path, twinPath, kind }))).toEqual([
      { path: "/", twinPath: "/index.md", kind: "agent-home" },
      { path: "/humans", twinPath: "/index.md", kind: "human-home" },
      { path: "/projects/first", twinPath: "/projects/first.md", kind: "project" },
      { path: "/projects/second", twinPath: "/projects/second.md", kind: "project" },
      { path: "/projects/third", twinPath: "/projects/third.md", kind: "project" },
    ]);
  });

  it("rejects two confirmed projects that share an order", () => {
    expect(() =>
      buildRoutes({ profile, projects: [project("a", { order: 1 }), project("b", { order: 1 })] }),
    ).toThrow(/share order 1/);
  });

  it("lets an unconfirmed project share an order with a confirmed one", () => {
    const routes = buildRoutes({
      profile,
      projects: [project("shown", { order: 1 }), project("draft", { order: 1, confirmed: false })],
    });
    expect(routes.map((route) => route.path)).toEqual(["/", "/humans", "/projects/shown"]);
  });

  it("renders the work experience above the projects, newest role first", () => {
    const [agent] = buildRoutes({
      profile,
      projects: [project("alpha", { title: "Alpha" })],
      experience: [
        role("older", { start: "2023-06", end: "2023-08", location: "Montclair, NJ" }),
        role("newer", {
          company: "Newer Co",
          role: "Intern",
          start: "2026-05",
          end: "2026-08",
          location: "Seattle, WA",
          bullets: ["Built one thing.", "Fixed another."],
        }),
      ],
    });

    const markdown = agent?.toMarkdown() ?? "";
    expect(markdown).toContain(
      [
        "## Experience",
        "",
        "### Intern, Newer Co",
        "",
        "May 2026 - August 2026 · Seattle, WA",
        "",
        "- Built one thing.",
        "- Fixed another.",
        "",
        "### Role older, Company older",
        "",
        "June 2023 - August 2023 · Montclair, NJ",
        "",
        "- Did older things.",
        "",
        "## Projects",
      ].join("\n"),
    );
  });

  it("leaves the Experience section out when there is no experience", () => {
    const [agent] = buildRoutes({ profile, projects: [] });
    expect(agent?.toMarkdown()).not.toContain("## Experience");
  });

  it("gives each route its title and summary", () => {
    const [agent, human, alpha] = buildRoutes({
      profile,
      projects: [project("alpha", { title: "Alpha", summary: "Does alpha things." })],
    });

    expect([agent?.title, agent?.summary]).toEqual(["Fixture Person", "Test byline."]);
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
        "# Fixture Person",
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
            role: "Co-founder",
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
        "- Role: Co-founder",
        "- Year: 2024",
        "- Tags: astro, typescript",
        "- Repository: <https://github.com/eshan06/alpha>",
        "- Live: <https://alpha.example.com>",
        "",
        "## Details",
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

  it("leaves the facts list out when a project has no facts", () => {
    const routes = buildRoutes({ profile, projects: [project("bare", { year: undefined })] });
    expect(routes[2]?.toMarkdown()).toBe("# bare\n\n> About bare.\n");
  });

  it("rejects a confirmed project whose file name is not a slug", () => {
    expect(() => buildRoutes({ profile, projects: [project("Bad_Name", {})] })).toThrow(/slug/);
  });
});
