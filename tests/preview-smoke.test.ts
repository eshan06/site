import { describe, expect, it } from "vitest";

import { config, negotiate } from "../middleware.ts";
import { headersFor } from "../scripts/agent-checks.ts";
import {
  MISSING_PAGE,
  deploymentOrigin,
  smoke,
  smokeAgent,
  UNKNOWN_COMMAND,
  type Fetch,
} from "../scripts/preview-smoke.ts";
import { handleAgentRequest } from "../src/lib/agent-endpoint.ts";
import { ICONS } from "../src/lib/icons.ts";
import { SITE, VERCEL_JSON, agentEndpoint, goodDist } from "./support/built-site.ts";

const ORIGIN = "https://preview.example";

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  md: "text/markdown",
  png: "image/png",
  svg: "image/svg+xml",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml",
};

const MATCHER = new RegExp(`^${config.matcher}$`);

/** The built file `cleanUrls` serves for a path. */
function fileFor(pathname: string): string {
  if (pathname === "/") return "index.html";
  return /\.\w+$/.test(pathname) ? pathname.slice(1) : `${pathname.slice(1)}.html`;
}

/**
 * Serves a built site the way Vercel does: the Routing Middleware on paths its matcher takes,
 * `cleanUrls` paths, a default Content-Type by extension, the `vercel.json` headers on top, then
 * the headers a middleware rewrite adds; a missing file gets `404.html` with status 404.
 * `/agent` goes to the function. The middleware links canonical pages on `siteOrigin`, the
 * fixture site's production origin unless a test gives another. The site icons from `public/`
 * are served too, unless `icons` is false.
 */
function vercel(
  files: Map<string, string>,
  vercelJson: unknown = VERCEL_JSON,
  { runMiddleware = true, endpoint = agentEndpoint(), siteOrigin = SITE, icons = true } = {},
): Fetch {
  const served = new Map(files);
  if (icons) for (const icon of ICONS) served.set(icon.href.slice(1), "icon");
  return async (url, init) => {
    let { pathname } = new URL(url);
    if (pathname === "/agent") return handleAgentRequest(new Request(url, init), endpoint);
    const extra = new Headers();
    if (runMiddleware && MATCHER.test(pathname)) {
      const result = negotiate(new Request(url, init), siteOrigin);
      const target = result.headers.get("x-middleware-rewrite");
      if (target !== null) {
        pathname = new URL(target).pathname;
        for (const [key, value] of result.headers) {
          if (!key.startsWith("x-middleware-")) extra.set(key, value);
        }
      }
    }
    const found = served.get(fileFor(pathname));
    const file = found === undefined ? "404.html" : fileFor(pathname);
    const headers = new Headers({ "content-type": TYPES[file.split(".").at(-1) ?? ""] ?? "" });
    for (const [key, value] of headersFor(vercelJson, pathname)) headers.set(key, value);
    for (const [key, value] of extra) headers.set(key, value);
    return new Response(served.get(file) ?? "not found", {
      status: found === undefined ? 404 : 200,
      headers,
    });
  };
}

describe("deploymentOrigin", () => {
  it("accepts a URL with or without a scheme", () => {
    expect(deploymentOrigin("site-abc.vercel.app")).toBe("https://site-abc.vercel.app");
    expect(deploymentOrigin("https://site-abc.vercel.app/x")).toBe("https://site-abc.vercel.app");
  });
});

describe("smoke", () => {
  it("passes a deployment that serves the built site with the vercel.json headers", async () => {
    const lines: string[] = [];
    expect(await smoke(ORIGIN, vercel(goodDist()), (line) => lines.push(line))).toEqual([]);
    expect(lines).toContain(
      "200 /index.md  content-type: text/markdown; charset=utf-8  vary: Accept",
    );
    expect(lines).toContain("200 /llms.txt  content-type: text/plain; charset=utf-8  vary: ");
    expect(lines.some((line) => line.startsWith("200 /projects/alpha.md "))).toBe(true);
    expect(lines.some((line) => line.startsWith("200 /projects/alpha "))).toBe(true);
    expect(lines).toContain(
      "200 /humans (Accept: text/markdown)  content-type: text/markdown; charset=utf-8  vary: Accept",
    );
    expect(lines).toContain(
      "200 /projects/alpha (Accept: text/markdown;q=0)  content-type: text/html; charset=utf-8  vary: Accept",
    );
    expect(lines).toContain(
      `404 ${MISSING_PAGE} (Accept: text/markdown)  content-type: text/html; charset=utf-8  vary: Accept`,
    );
  });

  it("fails a deployment where the middleware does not run", async () => {
    const problems = await smoke(ORIGIN, vercel(goodDist(), VERCEL_JSON, { runMiddleware: false }));
    expect(problems).toEqual(
      expect.arrayContaining([
        "/ (Accept: text/markdown): Content-Type text/html; charset=utf-8, expected text/markdown; charset=utf-8.",
        '/humans (Accept: text/markdown): Link lacks <https://site.example/humans>; rel="canonical".',
        "/projects/alpha (Accept: text/markdown): body is not /projects/alpha.md.",
      ]),
    );
    expect(problems).toHaveLength(9);
  });

  it("fails a deployment that does not serve the site icons", async () => {
    const problems = await smoke(ORIGIN, vercel(goodDist(), VERCEL_JSON, { icons: false }));
    expect(problems).toEqual(ICONS.map((icon) => `${icon.href}: status 404, expected 200.`));
  });

  it("fails a canonical link that does not point at the production origin", async () => {
    const fetch = vercel(goodDist(), VERCEL_JSON, { siteOrigin: ORIGIN });
    expect(await smoke(ORIGIN, fetch)).toEqual([
      '/ (Accept: text/markdown): Link lacks <https://site.example/>; rel="canonical".',
      '/humans (Accept: text/markdown): Link lacks <https://site.example/humans>; rel="canonical".',
      '/projects/alpha (Accept: text/markdown): Link lacks <https://site.example/projects/alpha>; rel="canonical".',
    ]);
  });

  it("fails negotiation that ignores q=0 or rewrites twins and missing pages", async () => {
    const real = vercel(goodDist());
    /** Serves Markdown whenever the header names it, and appends `.md` to any path. */
    const careless: Fetch = async (url, init) => {
      if (!new Headers(init?.headers).get("accept")?.includes("text/markdown"))
        return real(url, init);
      const { pathname } = new URL(url);
      const twin = pathname === "/" || pathname === "/humans" ? "/index.md" : `${pathname}.md`;
      return real(new URL(twin, url).href);
    };
    expect(await smoke(ORIGIN, careless)).toEqual(
      expect.arrayContaining([
        "/ (Accept: text/markdown;q=0): Content-Type text/markdown; charset=utf-8, expected text/html.",
        "/index.md (Accept: text/markdown): status 404, expected 200.",
        "/llms.txt (Accept: text/markdown): status 404, expected 200.",
        `${MISSING_PAGE} (Accept: text/markdown): Content-Type text/markdown; charset=utf-8, expected text/html.`,
      ]),
    );
  });

  it("fails a deployment that ignores the vercel.json headers", async () => {
    const problems = await smoke(ORIGIN, vercel(goodDist(), {}));
    expect(problems).toEqual(
      expect.arrayContaining([
        "/index.md: Content-Type text/markdown, expected text/markdown; charset=utf-8.",
        "/index.md: Vary lacks Accept.",
        '/index.md: Link lacks </llms.txt>; rel="describedby".',
        "/index.md: X-Content-Type-Options is not nosniff.",
        "/: Vary lacks Accept.",
      ]),
    );
  });

  it("fails a missing twin, a page without its discovery link, and robots without a signal", async () => {
    const files = goodDist();
    files.delete("projects/alpha.md");
    files.set("index.html", "<html><head></head></html>");
    files.set("robots.txt", "User-agent: *\nAllow: /\n");
    expect(await smoke(ORIGIN, vercel(files))).toEqual([
      '/: no <link rel="alternate"> to /index.md.',
      "/projects/alpha.md: status 404, expected 200.",
      "/robots.txt: no Content-Signal line.",
    ]);
  });

  it("fails when llms.txt is missing", async () => {
    const files = goodDist();
    files.delete("llms.txt");
    expect(await smoke(ORIGIN, vercel(files))).toEqual(["/llms.txt: status 404, expected 200."]);
  });
});

describe("smokeAgent", () => {
  const ORIGIN_ = "https://preview.example";

  it("passes the real handler and logs each call", async () => {
    const lines: string[] = [];
    expect(
      await smokeAgent(ORIGIN_, vercel(goodDist()), (line) => lines.push(line), "fixture"),
    ).toEqual([]);
    expect(lines).toEqual([
      "200 GET /agent  content-type: text/markdown; charset=utf-8",
      "200 POST /agent whoami  content-type: text/markdown; charset=utf-8",
      "404 POST /agent unknown  content-type: text/markdown; charset=utf-8",
      "413 POST /agent too long  content-type: text/markdown; charset=utf-8",
      "405 PUT /agent  content-type: text/markdown; charset=utf-8",
    ]);
  });

  it("fails an endpoint that echoes input, ignores the cap, or answers every method", async () => {
    const sloppy: Fetch = async (_url, init) => {
      const body = typeof init?.body === "string" ? init.body : "";
      return new Response(`you said ${body}`, {
        headers: { "content-type": "text/markdown; charset=utf-8" },
      });
    };
    expect(await smokeAgent(ORIGIN_, sloppy, undefined, "fixture")).toEqual([
      'GET /agent: Cache-Control is "", expected public.',
      "GET /agent: the command list does not name whoami.",
      "POST /agent whoami: the answer does not name fixture.",
      "POST /agent whoami: the answer does not link /index.md.",
      "POST /agent unknown: status 200, expected 404.",
      "POST /agent too long: status 200, expected 413.",
      "PUT /agent: status 200, expected 405.",
    ]);
  });

  it("fails a 404 that echoes the command", async () => {
    const echo: Fetch = async (url, init) =>
      init?.body === UNKNOWN_COMMAND
        ? new Response(`not found: ${UNKNOWN_COMMAND}`, {
            status: 404,
            headers: { "content-type": "text/markdown; charset=utf-8" },
          })
        : handleAgentRequest(new Request(url, init), agentEndpoint());
    expect(await smokeAgent(ORIGIN_, echo)).toEqual([
      "POST /agent unknown: the answer echoes the input.",
    ]);
  });

  it("accepts the public Cache-Control Vercel sends after keeping s-maxage for its CDN", async () => {
    // What the real preview answered: Vercel strips s-maxage from the client's copy.
    const stripped: Fetch = async (url, init) => {
      const response = await handleAgentRequest(new Request(url, init), agentEndpoint());
      const headers = new Headers(response.headers);
      if (init?.method === "GET") headers.set("cache-control", "public");
      return new Response(await response.text(), { status: response.status, headers });
    };
    expect(await smokeAgent(ORIGIN_, stripped, undefined, "fixture")).toEqual([]);
  });

  it("fails a command list the CDN may not share", async () => {
    const private_: Fetch = async (url, init) => {
      const response = await handleAgentRequest(new Request(url, init), agentEndpoint());
      const headers = new Headers(response.headers);
      if (init?.method === "GET") headers.set("cache-control", "no-store");
      return new Response(await response.text(), { status: response.status, headers });
    };
    expect(await smokeAgent(ORIGIN_, private_, undefined, "fixture")).toEqual([
      'GET /agent: Cache-Control is "no-store", expected public.',
    ]);
  });

  it("is part of the deployment smoke test", async () => {
    const files = goodDist();
    const missing: Fetch = async (url, init) =>
      new URL(url).pathname === "/agent"
        ? new Response("not found", { status: 404 })
        : vercel(files)(url, init);
    expect(await smoke(ORIGIN, missing)).toContain("GET /agent: status 404, expected 200.");
  });
});
