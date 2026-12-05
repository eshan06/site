import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";

import IndexPage from "../src/pages/index.astro";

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
});
