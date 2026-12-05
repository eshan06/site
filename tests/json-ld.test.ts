import { describe, expect, it } from "vitest";

import type { Profile, ProjectData } from "../src/lib/content-schemas.ts";
import {
  FORBIDDEN_KEYS,
  personId,
  projectId,
  serializeJsonLd,
  siteGraph,
  webPageId,
  websiteId,
} from "../src/lib/json-ld.ts";
import { buildRoutes, type ProjectEntry } from "../src/lib/route-table.ts";

const SITE = "https://site.example";

const profile: Profile = {
  name: "Fixture Person",
  handle: "fixture",
  byline: "Test byline.",
  intro: "An intro paragraph.",
  affiliation: "Fixture University",
  sameAs: ["https://github.com/eshan06", "https://www.linkedin.com/in/someone/"],
  avatar: "https://github.com/eshan06.png",
  launched: false,
};

let nextOrder = 1;

/** A confirmed project; each one gets its own `order` unless the test sets one. */
function project(id: string, data: Partial<ProjectData> = {}): ProjectEntry {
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
  };
}

type Node = Record<string, unknown>;

function nodes(graph: { "@graph": readonly unknown[] }): Node[] {
  return graph["@graph"] as Node[];
}

function graphFor(path: string, projects: ProjectEntry[] = [], input: Profile = profile) {
  const route = buildRoutes({ profile: input, projects }).find((r) => r.path === path);
  if (!route) throw new Error(`no route ${path}`);
  return route.toJsonLd(SITE);
}

function nodeOf(graph: { "@graph": readonly unknown[] }, type: string): Node {
  const node = nodes(graph).find((candidate) => candidate["@type"] === type);
  if (!node) throw new Error(`no ${type} node`);
  return node;
}

/** Every key at any depth of a JSON value. */
function keysIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysIn);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => [key, ...keysIn(child)]);
}

describe("stable @ids", () => {
  it("names each node from the site origin and the page path", () => {
    expect(personId(SITE)).toBe("https://site.example/#person");
    expect(websiteId(`${SITE}/`)).toBe("https://site.example/#website");
    expect(webPageId(SITE, "/humans")).toBe("https://site.example/humans#webpage");
    expect(projectId(SITE, "/projects/alpha")).toBe("https://site.example/projects/alpha#project");
  });
});

describe("siteGraph", () => {
  it("holds the Person and a WebSite the Person wrote, from the profile and projects", () => {
    const projects = [
      project("a", { tags: ["typescript", "swift"] }),
      project("b", { tags: ["swift", "go"] }),
    ];
    expect(siteGraph(profile, projects, SITE)).toEqual({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Person",
          "@id": "https://site.example/#person",
          name: "Fixture Person",
          alternateName: "fixture",
          url: "https://site.example/",
          image: "https://github.com/eshan06.png",
          description: "Test byline.",
          affiliation: { "@type": "CollegeOrUniversity", name: "Fixture University" },
          knowsAbout: ["typescript", "swift", "go"],
          sameAs: ["https://github.com/eshan06", "https://www.linkedin.com/in/someone/"],
        },
        {
          "@type": "WebSite",
          "@id": "https://site.example/#website",
          url: "https://site.example/",
          name: "fixture",
          description: "Test byline.",
          author: { "@id": "https://site.example/#person" },
        },
      ],
    });
  });

  it("leaves out affiliation and knowsAbout when the content has none", () => {
    const bare: Profile = { ...profile };
    delete bare.affiliation;
    const person = nodeOf(siteGraph(bare, [project("a")], SITE), "Person");
    expect(person).not.toHaveProperty("affiliation");
    expect(person).not.toHaveProperty("knowsAbout");
  });
});

describe("route graphs", () => {
  const projects = [
    project("old", { title: "Old", order: 2, year: 2023 }),
    project("new", { title: "New", order: 1, year: 2025 }),
    project("hidden", { title: "Hidden", tags: ["secret-tag"], confirmed: false }),
  ];

  it("gives / and /humans a ProfilePage about the Person, and a list of the projects", () => {
    for (const path of ["/", "/humans"]) {
      const graph = graphFor(path, projects);
      expect(nodes(graph).map((node) => node["@type"])).toEqual([
        "Person",
        "WebSite",
        "ProfilePage",
        "ItemList",
      ]);
      expect(nodeOf(graph, "ProfilePage")).toEqual({
        "@type": "ProfilePage",
        "@id": webPageId(SITE, path),
        url: new URL(path, SITE).href,
        name: path === "/" ? "fixture" : "Fixture Person",
        description: "Test byline.",
        isPartOf: { "@id": "https://site.example/#website" },
        mainEntity: { "@id": "https://site.example/#person" },
      });
      expect(nodeOf(graph, "ItemList")["itemListElement"]).toEqual([
        { "@type": "ListItem", position: 1, name: "New", url: "https://site.example/projects/new" },
        { "@type": "ListItem", position: 2, name: "Old", url: "https://site.example/projects/old" },
      ]);
    }
  });

  it("leaves out the project list when there are no projects", () => {
    expect(nodes(graphFor("/")).map((node) => node["@type"])).toEqual([
      "Person",
      "WebSite",
      "ProfilePage",
    ]);
  });

  it("gives a project page a WebPage and a SoftwareSourceCode by the Person", () => {
    const full = project("alpha", {
      title: "Alpha",
      summary: "About alpha.",
      year: 2024,
      repo: "https://github.com/eshan06/alpha",
      live: "https://alpha.example",
      tags: ["astro", "typescript"],
    });
    const graph = graphFor("/projects/alpha", [full]);
    expect(nodes(graph).map((node) => node["@type"])).toEqual([
      "Person",
      "WebSite",
      "WebPage",
      "SoftwareSourceCode",
    ]);
    expect(nodeOf(graph, "WebPage")["mainEntity"]).toEqual({
      "@id": "https://site.example/projects/alpha#project",
    });
    expect(nodeOf(graph, "SoftwareSourceCode")).toEqual({
      "@type": "SoftwareSourceCode",
      "@id": "https://site.example/projects/alpha#project",
      name: "Alpha",
      description: "About alpha.",
      url: "https://site.example/projects/alpha",
      author: { "@id": "https://site.example/#person" },
      dateCreated: "2024",
      codeRepository: "https://github.com/eshan06/alpha",
      keywords: "astro, typescript",
      targetProduct: {
        "@type": "SoftwareApplication",
        name: "Alpha",
        url: "https://alpha.example",
      },
    });
  });

  it("leaves out the repository, keywords, and live product a project does not have", () => {
    const code = nodeOf(graphFor("/projects/bare", [project("bare")]), "SoftwareSourceCode");
    expect(code).not.toHaveProperty("codeRepository");
    expect(code).not.toHaveProperty("keywords");
    expect(code).not.toHaveProperty("targetProduct");
  });

  it("leaves out dateCreated when the project has no year", () => {
    const graph = graphFor("/projects/undated", [project("undated", { year: undefined })]);
    expect(nodeOf(graph, "SoftwareSourceCode")).not.toHaveProperty("dateCreated");
  });

  it("never mentions an unconfirmed project", () => {
    for (const path of ["/", "/humans", "/projects/new"]) {
      const text = JSON.stringify(graphFor(path, projects));
      expect(text).not.toContain("Hidden");
      expect(text).not.toContain("hidden");
      expect(text).not.toContain("secret-tag");
    }
  });

  it("defines every @id it refers to, once", () => {
    for (const path of ["/", "/humans", "/projects/new"]) {
      const graph = nodes(graphFor(path, projects));
      const ids = graph.map((node) => node["@id"]);
      expect(new Set(ids).size).toBe(ids.length);
      const refs = JSON.stringify(graph).match(/\{"@id":"[^"]+"\}/g) ?? [];
      for (const ref of refs) expect(ids).toContain((JSON.parse(ref) as Node)["@id"]);
    }
  });

  it("never carries an email, telephone, or address key", () => {
    const graphs = [
      siteGraph(profile, projects, SITE),
      ...["/", "/humans", "/projects/old", "/projects/new"].map((path) => graphFor(path, projects)),
    ];
    for (const graph of graphs) {
      for (const key of FORBIDDEN_KEYS) expect(keysIn(graph)).not.toContain(key);
    }
  });
});

describe("serializeJsonLd", () => {
  it("escapes text that could end the script element, and still parses back", () => {
    const graph = siteGraph(
      { ...profile, byline: "</script><script>alert(1)</script> & \u2028" },
      [],
      SITE,
    );
    const text = serializeJsonLd(graph);
    expect(text).not.toMatch(/[<>&\u2028]/);
    expect(JSON.parse(text)).toEqual(graph);
  });
});
