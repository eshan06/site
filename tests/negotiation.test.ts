import { afterEach, describe, expect, it, vi } from "vitest";

import { headersFor } from "../scripts/agent-checks.ts";
import middleware, {
  canonicalOrigin,
  config,
  markdownHeaders,
  negotiatedTwin,
} from "../middleware.ts";
import { buildRoutes, twinPathFor } from "../src/lib/route-table.ts";
import { VERCEL_JSON } from "./support/built-site.ts";

const ORIGIN = "https://preview.example";

/** Runs the middleware on a request for `path` with the given `Accept` header. */
function run(path: string, accept?: string): Response {
  const headers = new Headers(accept === undefined ? {} : { accept });
  return middleware(new Request(`${ORIGIN}${path}`, { headers }));
}

/** Where the middleware sent a request: the rewrite target's path, or `next` for pass-through. */
function outcome(response: Response): string {
  const target = response.headers.get("x-middleware-rewrite");
  if (target !== null) return new URL(target).pathname;
  return response.headers.get("x-middleware-next") === "1" ? "next" : "neither";
}

/** Vercel matches a matcher against the whole path. */
const matcher = new RegExp(`^${config.matcher}$`);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("negotiatedTwin", () => {
  it("maps / and /humans to /index.md and a project page to its own twin", () => {
    expect(negotiatedTwin("/")).toBe("/index.md");
    expect(negotiatedTwin("/humans")).toBe("/index.md");
    expect(negotiatedTwin("/projects/alpha")).toBe("/projects/alpha.md");
    expect(negotiatedTwin("/projects/two-words")).toBe("/projects/two-words.md");
  });

  it("refuses paths that cannot be a page", () => {
    for (const path of [
      "/nope",
      "/humans/",
      "/projects",
      "/projects/",
      "/projects/Alpha",
      "/projects/alpha/beta",
      "/projects/-alpha",
      "/index.md",
      "/projects/alpha.md",
    ]) {
      expect(negotiatedTwin(path), path).toBeNull();
    }
  });

  it("agrees with the route table on every page", () => {
    const routes = buildRoutes({
      profile: {
        name: "Fixture Person",
        handle: "fixture",
        byline: "Test byline.",
        intro: "An intro paragraph.",
        sameAs: [],
        avatar: "https://github.com/eshan06.png",
        launched: false,
      },
      projects: ["alpha", "two-words"].map((id, index) => ({
        id,
        data: {
          title: id,
          summary: `About ${id}.`,
          order: index + 1,
          year: 2025,
          tags: [],
          confirmed: true,
        },
        body: "Body.",
      })),
    });
    expect(routes.map((route) => route.path)).toEqual([
      "/",
      "/humans",
      "/projects/alpha",
      "/projects/two-words",
    ]);
    for (const route of routes) {
      expect(negotiatedTwin(route.path)).toBe(route.twinPath);
      expect(twinPathFor(route.path)).toBe(route.twinPath);
    }
  });
});

describe("canonicalOrigin", () => {
  it("prefers the production host and falls back to the request origin", () => {
    const url = new URL(`${ORIGIN}/humans`);
    expect(canonicalOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "eshan06.vercel.app" }, url)).toBe(
      "https://eshan06.vercel.app",
    );
    expect(canonicalOrigin({}, url)).toBe(ORIGIN);
  });
});

describe("markdownHeaders", () => {
  it("carries every header vercel.json gives a .md file, plus the canonical link", () => {
    const headers = markdownHeaders("https://site.example/humans");
    const lower = new Map(
      Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
    );
    for (const [key, value] of headersFor(VERCEL_JSON, "/index.md")) {
      if (key === "link") continue;
      expect(lower.get(key), key).toBe(value);
    }
    expect(lower.get("link")).toBe(
      '<https://site.example/humans>; rel="canonical", </llms.txt>; rel="describedby"',
    );
  });
});

describe("middleware matcher", () => {
  it("runs on page paths, including unknown ones", () => {
    for (const path of ["/", "/humans", "/projects/alpha", "/nope", "/projects/alpha/beta"]) {
      expect(matcher.test(path), path).toBe(true);
    }
  });

  it("never runs on .md twins, text files, or assets", () => {
    for (const path of [
      "/index.md",
      "/projects/alpha.md",
      "/llms.txt",
      "/llms-full.txt",
      "/robots.txt",
      "/sitemap.xml",
      "/favicon.svg",
      "/_astro/page.abc123.js",
      "/humans.html",
    ]) {
      expect(matcher.test(path), path).toBe(false);
    }
  });
});

describe("middleware", () => {
  it("rewrites a Markdown request to the page's twin with the Markdown headers", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "eshan06.vercel.app");
    const response = run("/humans", "text/markdown");
    expect(outcome(response)).toBe("/index.md");
    expect(response.headers.get("vary")).toBe("Accept");
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("link")).toBe(
      '<https://eshan06.vercel.app/humans>; rel="canonical", </llms.txt>; rel="describedby"',
    );
    expect(outcome(run("/", "text/markdown"))).toBe("/index.md");
    expect(outcome(run("/projects/alpha", "text/markdown"))).toBe("/projects/alpha.md");
  });

  it("links the canonical page on the request origin when Vercel gives no production host", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(run("/", "text/markdown").headers.get("link")).toBe(
      `<${ORIGIN}/>; rel="canonical", </llms.txt>; rel="describedby"`,
    );
  });

  it("follows the Accept header's quality values", () => {
    const cases: [string | undefined, string][] = [
      ["text/markdown", "/index.md"],
      ["text/x-markdown", "/index.md"],
      ["text/markdown, text/html;q=0.9", "/index.md"],
      ["text/html;q=0.5, text/markdown;q=0.8", "/index.md"],
      ["text/markdown;q=0", "next"],
      ["text/markdown;q=0, text/html", "next"],
      ["text/html", "next"],
      ["text/html, text/markdown;q=0.5", "next"],
      ["text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "next"],
      ["*/*", "next"],
      [undefined, "next"],
    ];
    for (const [accept, expected] of cases) {
      expect(outcome(run("/", accept)), String(accept)).toBe(expected);
    }
  });

  it("passes a path that cannot be a page through, so it keeps its HTML 404", () => {
    expect(outcome(run("/nope", "text/markdown"))).toBe("next");
    expect(outcome(run("/projects/alpha/beta", "text/markdown"))).toBe("next");
  });
});
