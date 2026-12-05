import { describe, expect, it } from "vitest";

import {
  finishConfig,
  functionRouteSrc,
  isFunctionRoute,
} from "../src/integrations/vercel-output.ts";

/** The `config.json` routes `@astrojs/vercel` writes for this site. */
const ADAPTER_CONFIG = {
  version: 3,
  routes: [
    { src: "^/(.*)/$", headers: { Location: "/$1" }, status: 308 },
    { handle: "filesystem" },
    { src: "^/_server-islands/([^/]+?)$", dest: "_render" },
    { src: "^/_image$", dest: "_render" },
    { src: "^/agent$", dest: "_render" },
    { src: "^/.*$", dest: "/404.html", status: 404 },
  ],
};

describe("finishConfig", () => {
  const finished = finishConfig(ADAPTER_CONFIG, [
    "404.html",
    "humans.html",
    "index.html",
    "projects/alpha.html",
  ]);

  it("serves every page but the home page at its clean URL", () => {
    expect(finished.overrides).toEqual({
      "404.html": { path: "404" },
      "humans.html": { path: "humans" },
      "projects/alpha.html": { path: "projects/alpha" },
    });
  });

  it("sends only /agent to the function, and the rest to the 404 page's clean path", () => {
    expect(finished.routes).toEqual([
      { src: "^/(.*)/$", headers: { Location: "/$1" }, status: 308 },
      { handle: "filesystem" },
      { src: "^/agent$", dest: "_render" },
      { src: "^/.*$", dest: "/404", status: 404 },
    ]);
    expect(finished.version).toBe(3);
  });

  it("keeps overrides the adapter already set", () => {
    const config = { ...ADAPTER_CONFIG, overrides: { "a.html": { contentType: "text/html" } } };
    expect(finishConfig(config, ["a.html"]).overrides).toEqual({
      "a.html": { contentType: "text/html", path: "a" },
    });
  });
});

describe("route helpers", () => {
  it("tells function routes from static ones", () => {
    expect(isFunctionRoute({ src: "^/agent$", dest: "_render" })).toBe(true);
    expect(isFunctionRoute({ src: "^/.*$", dest: "/404" })).toBe(false);
    expect(isFunctionRoute({ handle: "filesystem" })).toBe(false);
  });

  it("writes the anchored source the adapter writes", () => {
    expect(functionRouteSrc("/agent")).toBe("^/agent$");
    expect(functionRouteSrc("/a.b")).toBe("^/a\\.b$");
  });
});
