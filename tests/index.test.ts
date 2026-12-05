import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it, vi } from "vitest";

import { siteGraph } from "../src/lib/json-ld.ts";
import IndexPage from "../src/pages/index.astro";

// The container renders without Astro's content layer, so the page's graph comes from here.
const GRAPH = siteGraph(
  {
    name: "Fixture Person",
    handle: "fixture",
    byline: "Test byline.",
    intro: "An intro paragraph.",
    sameAs: ["https://github.com/eshan06"],
    avatar: "https://github.com/eshan06.png",
    launched: false,
  },
  [],
  "https://site.example",
);

vi.mock("../src/lib/routes.ts", () => ({ getRouteJsonLd: () => Promise.resolve(GRAPH) }));

describe("placeholder home page", () => {
  it("renders the agent-first placeholder", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(IndexPage);

    expect(html).toMatch(/<html lang="en"[ >]/);
    expect(html).toMatch(/<h1[^>]*>.*# .*eshan06<\/h1>/s);
    expect(html).toContain("made for agents");
    expect(html).toContain("under construction");
  });

  it("links its Markdown twin and llms.txt for agents", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(IndexPage);

    expect(html).toContain('<link rel="alternate" type="text/markdown" href="/index.md">');
    expect(html).toContain('<link rel="describedby" href="/llms.txt">');
  });

  it("embeds the page's one JSON-LD graph", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(IndexPage);

    const scripts = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)];
    expect(scripts.map(([, json]) => JSON.parse(json ?? "") as unknown)).toEqual([GRAPH]);
  });
});
