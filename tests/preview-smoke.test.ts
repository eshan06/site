import { describe, expect, it } from "vitest";

import { headersFor } from "../scripts/agent-checks.ts";
import { deploymentOrigin, smoke, type Fetch } from "../scripts/preview-smoke.ts";
import { VERCEL_JSON, goodDist } from "./support/built-site.ts";

const ORIGIN = "https://preview.example";

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  md: "text/markdown",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml",
};

/**
 * Serves a built site the way Vercel does: `cleanUrls` paths, a default Content-Type by
 * extension, then the `vercel.json` headers on top.
 */
function vercel(files: Map<string, string>, vercelJson: unknown = VERCEL_JSON): Fetch {
  return async (url) => {
    const { pathname } = new URL(url);
    const file =
      pathname === "/"
        ? "index.html"
        : /\.\w+$/.test(pathname)
          ? pathname.slice(1)
          : `${pathname.slice(1)}.html`;
    const text = files.get(file);
    if (text === undefined) return new Response("not found", { status: 404 });
    const headers = new Headers({ "content-type": TYPES[file.split(".").at(-1) ?? ""] ?? "" });
    for (const [key, value] of headersFor(vercelJson, pathname)) headers.set(key, value);
    return new Response(text, { headers });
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
