import { describe, expect, it } from "vitest";

import {
  distFileOf,
  headersFor,
  jsonLdScripts,
  linkTags,
  pagePathOf,
  parseLlmsTxt,
  runAgentChecks,
  type CheckId,
  type VercelOutput,
} from "../scripts/agent-checks.ts";
import {
  SITE,
  VERCEL_JSON,
  defined,
  goodDist,
  goodVercelOutput,
  jsonLdFor,
  jsonLdScript,
  page,
} from "./support/built-site.ts";

function failures(
  files: Map<string, string>,
  vercelJson: unknown = VERCEL_JSON,
  vercelOutput: VercelOutput = goodVercelOutput(files),
) {
  const results = runAgentChecks({ files, vercelJson, site: SITE, vercelOutput });
  return Object.fromEntries(
    [...results].map(([id, list]) => [id, list.map((f) => f.message)]),
  ) as Record<CheckId, string[]>;
}

function only(
  files: Map<string, string>,
  check: CheckId,
  vercelJson?: unknown,
  vercelOutput?: VercelOutput,
): string[] {
  const all = failures(files, vercelJson, vercelOutput);
  for (const [id, list] of Object.entries(all)) {
    if (id !== check) expect(list, `${id} should pass`).toEqual([]);
  }
  return all[check];
}

describe("path helpers", () => {
  it("maps built files to URL paths and back", () => {
    expect(pagePathOf("index.html")).toBe("/");
    expect(pagePathOf("projects/alpha.html")).toBe("/projects/alpha");
    expect(distFileOf("/")).toBe("index.html");
    expect(distFileOf("/humans")).toBe("humans.html");
    expect(distFileOf("/projects/alpha.md")).toBe("projects/alpha.md");
    expect(distFileOf("/llms-full.txt")).toBe("llms-full.txt");
  });

  it("reads link tags with either quote style", () => {
    expect(
      linkTags(`<link rel='describedby' href="/llms.txt"><LINK REL="icon" href='/x'>`),
    ).toEqual([
      { rel: "describedby", href: "/llms.txt" },
      { rel: "icon", href: "/x" },
    ]);
  });
});

describe("runAgentChecks", () => {
  it("passes a site built from the route table", () => {
    expect(failures(goodDist())).toEqual({
      A1: [],
      A2: [],
      A3: [],
      A4: [],
      A5: [],
      A7: [],
      A11: [],
    });
  });

  it("passes while /humans has no page yet, because / still owns /index.md", () => {
    const files = goodDist();
    files.delete("humans.html");
    expect(failures(files)).toEqual({ A1: [], A2: [], A3: [], A4: [], A5: [], A7: [], A11: [] });
  });

  describe("A1 route parity", () => {
    it("fails a page without its twin", () => {
      const files = goodDist();
      files.set("projects/beta.html", page("/projects/beta.md"));
      expect(failures(files).A1).toEqual([
        "/projects/beta has no Markdown twin at /projects/beta.md.",
      ]);
    });

    it("fails a twin without its page", () => {
      const files = goodDist();
      files.delete("projects/alpha.html");
      expect(only(files, "A1")).toEqual(["/projects/alpha.md has no HTML page."]);
    });

    it("fails a page whose discovery links are missing or wrong", () => {
      const files = goodDist();
      files.set("humans.html", `<html><head><title>h</title>${jsonLdFor("/humans")}</head></html>`);
      files.set("projects/alpha.html", page("/index.md", "/projects/alpha"));
      expect(only(files, "A1")).toEqual([
        '/humans needs exactly one <link rel="alternate" type="text/markdown" href="/index.md">.',
        '/humans needs exactly one <link rel="describedby" href="/llms.txt">.',
        '/projects/alpha needs exactly one <link rel="alternate" type="text/markdown" href="/projects/alpha.md">.',
      ]);
    });

    it("accepts absolute discovery links on the site's origin", () => {
      const files = goodDist();
      files.set(
        "index.html",
        page(`${SITE}/index.md`).replace('"/llms.txt"', `"${SITE}/llms.txt"`),
      );
      expect(failures(files).A1).toEqual([]);
    });

    it("fails a twin whose frontmatter is missing or points at another page", () => {
      const files = goodDist();
      files.set(
        "index.md",
        defined(files.get("index.md")).replace(`url: ${SITE}/`, `url: ${SITE}/projects/alpha`),
      );
      files.set("projects/alpha.md", "# Alpha\n");
      expect(failures(files).A1).toEqual([
        `/index.md frontmatter url ${SITE}/projects/alpha is not one of its pages (/, /humans).`,
        "/projects/alpha.md does not start with frontmatter holding a title, then a back-link.",
      ]);
    });
  });

  describe("A2 llms.txt parses", () => {
    it("fails when llms.txt is missing", () => {
      const files = goodDist();
      files.delete("llms.txt");
      expect(failures(files).A2).toEqual(["dist/llms.txt is missing."]);
    });

    it.each([
      ["no H1 first", "## Section\n- [a](https://a.example)\n", "The first line must be an H1"],
      ["no blockquote", "# T\n\n## S\n\n- [a](https://a.example)\n", "A summary blockquote"],
      ["a second H1", "# T\n\n> s\n\n# Again\n\n## S\n", "only the first line may be an H1"],
      ["a bare list item", "# T\n\n> s\n\n## S\n\n- just text\n", "a list item must be"],
      ["a relative link", "# T\n\n> s\n\n## S\n\n- [a](/a.md)\n", "is not an absolute URL"],
      ["no sections", "# T\n\n> s\n\nNotes only.\n", "at least one H2 section"],
    ])("rejects %s", (_, text, error) => {
      expect(parseLlmsTxt(text).errors.join("\n")).toContain(error);
    });

    it("reads names, URLs, notes, and sections, and allows H3 notes", () => {
      const { result, errors } = parseLlmsTxt(
        "# T\n\n> One.\n> Two.\n\n### Notes\nText.\n\n## S\n\nSummary.\n\n- [a \\[b\\]](https://a.example/x.md): Notes here\n- [c](https://c.example)\n",
      );
      expect(errors).toEqual([]);
      expect(result).toEqual({
        title: "T",
        summary: "One. Two.",
        sections: ["S"],
        links: [
          { name: "a \\[b\\]", url: "https://a.example/x.md", notes: "Notes here", section: "S" },
          { name: "c", url: "https://c.example", section: "S" },
        ],
      });
    });
  });

  describe("A3 llms.txt links resolve", () => {
    it("fails a link to a file the build did not write", () => {
      const files = goodDist();
      files.set("llms.txt", `${files.get("llms.txt")}\n## More\n\n- [Gone](${SITE}/gone.md)\n`);
      expect(only(files, "A3")).toEqual([`${SITE}/gone.md has no file at dist/gone.md.`]);
    });

    it("fails a twin llms.txt does not link", () => {
      const files = goodDist();
      files.set("llms.txt", defined(files.get("llms.txt")).replace(/^- \[Alpha\].*\n/m, ""));
      expect(only(files, "A3")).toEqual(["/projects/alpha.md is not linked from llms.txt."]);
    });

    it("ignores external links", () => {
      const files = goodDist();
      files.set(
        "llms.txt",
        `${files.get("llms.txt")}\n## More\n\n- [Ext](https://elsewhere.example/x.md)\n`,
      );
      expect(failures(files).A3).toEqual([]);
    });
  });

  describe("A4 llms-full.txt completeness", () => {
    it("fails when a twin's body is missing", () => {
      const files = goodDist();
      files.set("llms-full.txt", defined(files.get("llms-full.txt")).replace("Alpha body.", ""));
      expect(only(files, "A4")).toEqual(["llms-full.txt lacks the body of /projects/alpha.md."]);
    });

    it("fails past 200 KB", () => {
      const files = goodDist();
      files.set("llms-full.txt", `${files.get("llms-full.txt")}${"x".repeat(205 * 1024)}`);
      expect(only(files, "A4")).toEqual([expect.stringMatching(/over the 204800 byte budget/)]);
    });
  });

  describe("A5 JSON-LD", () => {
    /** The graph of a built page, parsed, so a test can change it and put it back. */
    function graphOf(
      files: Map<string, string>,
      file: string,
    ): { "@graph": Record<string, unknown>[] } {
      const html = defined(files.get(file));
      return JSON.parse(defined(jsonLdScripts(html)[0])) as { "@graph": Record<string, unknown>[] };
    }

    function withGraph(files: Map<string, string>, file: string, graph: unknown) {
      const html = defined(files.get(file)).replace(
        /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
        jsonLdScript(graph),
      );
      files.set(file, html);
    }

    function node(graph: { "@graph": Record<string, unknown>[] }, type: string) {
      return defined(graph["@graph"].find((candidate) => candidate["@type"] === type));
    }

    it("reads ld+json scripts and skips other scripts", () => {
      const html = `<script type="application/ld+json">{"a":1}</script><script>x()</script><script type='application/ld+json'>[]</script>`;
      expect(jsonLdScripts(html)).toEqual(['{"a":1}', "[]"]);
    });

    it("fails a page with no graph or with two graphs", () => {
      const files = goodDist();
      files.set(
        "humans.html",
        defined(files.get("humans.html")).replace(/<script[\s\S]*<\/script>/, ""),
      );
      const index = defined(files.get("index.html"));
      files.set("index.html", index.replace("</head>", `${jsonLdFor("/")}</head>`));
      expect(only(files, "A5")).toEqual([
        "/index.html has 2 JSON-LD scripts; it needs exactly one graph.",
        "/humans.html has 0 JSON-LD scripts; it needs exactly one graph.",
      ]);
    });

    it("fails invalid JSON and a document that is not one graph", () => {
      const files = goodDist();
      withGraph(files, "index.html", "{");
      files.set("index.html", defined(files.get("index.html")).replace('"{"', "{"));
      withGraph(files, "humans.html", { "@context": "https://schema.org", "@type": "Person" });
      expect(only(files, "A5")).toEqual([
        expect.stringMatching(/^\/index\.html JSON-LD is not valid JSON: /),
        expect.stringMatching(/^\/humans\.html JSON-LD must be one \{ "@context"/),
      ]);
    });

    it("fails an unresolved @id and a node defined twice", () => {
      const files = goodDist();
      const graph = graphOf(files, "projects/alpha.html");
      graph["@graph"].push({ ...node(graph, "WebSite") });
      node(graph, "WebPage")["isPartOf"] = { "@id": `${SITE}/#elsewhere` };
      withGraph(files, "projects/alpha.html", graph);
      expect(only(files, "A5")).toEqual([
        `/projects/alpha.html JSON-LD defines ${SITE}/#website twice.`,
        `/projects/alpha.html JSON-LD refers to ${SITE}/#elsewhere, which no node in its graph defines.`,
      ]);
    });

    it("fails a Person missing name, url, or sameAs", () => {
      const files = goodDist();
      const graph = graphOf(files, "404.html");
      const person = node(graph, "Person");
      delete person["name"];
      person["url"] = "";
      person["sameAs"] = ["http://insecure.example"];
      withGraph(files, "404.html", graph);
      expect(only(files, "A5")).toEqual([
        "/404.html JSON-LD Person lacks name.",
        "/404.html JSON-LD Person lacks url.",
        "/404.html JSON-LD Person needs sameAs: a list of https profile URLs.",
      ]);
    });

    it("fails a page without the Person or a WebSite authored by it", () => {
      const files = goodDist();
      const graph = graphOf(files, "index.html");
      graph["@graph"] = graph["@graph"].filter((n) => n["@type"] !== "Person");
      withGraph(files, "index.html", graph);
      const site = graphOf(files, "humans.html");
      node(site, "WebSite")["author"] = { "@id": `${SITE}/#website` };
      withGraph(files, "humans.html", site);
      expect(only(files, "A5")).toEqual([
        `/index.html JSON-LD refers to ${SITE}/#person, which no node in its graph defines.`,
        `/index.html JSON-LD lacks the Person ${SITE}/#person.`,
        `/humans.html JSON-LD WebSite author must be ${SITE}/#person.`,
      ]);
    });

    it("fails a home page without its ProfilePage", () => {
      const files = goodDist();
      const graph = graphOf(files, "humans.html");
      graph["@graph"] = graph["@graph"].filter((n) => n["@type"] !== "ProfilePage");
      withGraph(files, "humans.html", graph);
      const index = graphOf(files, "index.html");
      node(index, "ProfilePage")["url"] = `${SITE}/humans`;
      withGraph(files, "index.html", index);
      expect(only(files, "A5")).toEqual([
        `/index.html JSON-LD ProfilePage url must be ${SITE}/.`,
        "/humans.html JSON-LD lacks a ProfilePage.",
      ]);
    });

    it("fails a project page without its SoftwareSourceCode by the Person", () => {
      const files = goodDist();
      files.set("projects/beta.html", page("/projects/alpha.md", "/projects/alpha"));
      const graph = graphOf(files, "projects/alpha.html");
      delete node(graph, "SoftwareSourceCode")["author"];
      withGraph(files, "projects/alpha.html", graph);
      const messages = failures(files).A5;
      expect(messages).toEqual([
        `/projects/alpha.html JSON-LD SoftwareSourceCode author must be ${SITE}/#person.`,
        `/projects/beta.html JSON-LD lacks the SoftwareSourceCode ${SITE}/projects/beta#project.`,
      ]);
    });

    it.each(["email", "telephone", "address"])("fails a %s key anywhere in the graph", (key) => {
      const files = goodDist();
      const graph = graphOf(files, "index.html");
      const person = node(graph, "Person");
      person["affiliation"] = { "@type": "CollegeOrUniversity", name: "U", [key]: "x" };
      withGraph(files, "index.html", graph);
      expect(only(files, "A5")).toEqual([
        `/index.html JSON-LD has a "${key}" key; the site publishes no contact details.`,
      ]);
    });
  });

  describe("A7 headers config", () => {
    it("passes the real vercel.json", () => {
      expect(failures(goodDist()).A7).toEqual([]);
    });

    it("fails when the .md and .txt rules are gone", () => {
      const vercelJson = {
        headers: [{ source: "/((?!.*\\.).*)", headers: [{ key: "Vary", value: "Accept" }] }],
      };
      const messages = only(goodDist(), "A7", vercelJson);
      expect(messages).toContain(
        "vercel.json must set content-type: text/markdown; charset=utf-8 on /index.md (it sets nothing).",
      );
      expect(messages).toContain(
        "vercel.json must set content-type: text/plain; charset=utf-8 on /llms.txt (it sets nothing).",
      );
      expect(messages).toHaveLength(10);
    });

    it("reads sources as anchored patterns, so HTML paths do not get the .md headers", () => {
      expect(headersFor(VERCEL_JSON, "/humans").get("content-type")).toBeUndefined();
      expect(headersFor(VERCEL_JSON, "/humans").get("vary")).toBe("Accept");
      expect(headersFor(VERCEL_JSON, "/index.md.html").get("content-type")).toBeUndefined();
      expect(headersFor(VERCEL_JSON, "/robots.txt").size).toBe(0);
    });
  });

  describe("A11 one function", () => {
    const output = (config: unknown, functions = ["_render.func"]): VercelOutput => ({
      functions,
      config,
    });

    it("passes the adapter's output once vercel-output finishes it", () => {
      const files = goodDist();
      expect(failures(files).A11).toEqual([]);
    });

    it("accepts the /agent link in llms.txt, which the function serves", () => {
      expect(goodDist().get("llms.txt")).toContain(`(${SITE}/agent)`);
      expect(failures(goodDist()).A3).toEqual([]);
    });

    it("fails a build with no function or with two", () => {
      const files = goodDist();
      const { config } = goodVercelOutput(files);
      expect(only(files, "A11", undefined, output(config, []))).toEqual([
        "The build must emit exactly one Vercel Function; it emitted 0 (none).",
      ]);
      expect(only(files, "A11", undefined, output(config, ["_render.func", "api.func"]))).toEqual([
        "The build must emit exactly one Vercel Function; it emitted 2 (_render.func, api.func).",
      ]);
    });

    it("fails when the function serves more than /agent, or not /agent", () => {
      const files = goodDist();
      const { config } = goodVercelOutput(files);
      const routes = (config as { routes: Record<string, unknown>[] }).routes;
      const extra = {
        ...(config as object),
        routes: [...routes, { src: "^/_image$", dest: "_render" }],
      };
      expect(only(files, "A11", undefined, output(extra))).toEqual([
        "The function must serve ^/agent$ only; config.json sends ^/_image$, ^/agent$ to it.",
      ]);
      const none = { ...(config as object), routes: routes.filter((r) => r["dest"] !== "_render") };
      expect(only(files, "A11", undefined, output(none))).toEqual([
        "The function must serve ^/agent$ only; config.json sends nothing to it.",
      ]);
    });

    it("fails a page served without its clean URL", () => {
      const files = goodDist();
      const { config } = goodVercelOutput(files);
      const overrides = { ...(config as { overrides: object }).overrides } as Record<
        string,
        unknown
      >;
      delete overrides["humans.html"];
      expect(only(files, "A11", undefined, output({ ...(config as object), overrides }))).toEqual([
        'config.json must serve humans.html at /humans (an "overrides" entry).',
      ]);
    });
  });
});
