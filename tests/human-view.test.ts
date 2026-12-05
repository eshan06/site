import { describe, expect, it } from "vitest";

import { documentTitle, linkLabel, projectListMeta, projectMeta } from "../src/lib/human-view.ts";

describe("linkLabel", () => {
  it("names well-known profile hosts", () => {
    expect(linkLabel("https://github.com/eshan06")).toBe("GitHub");
    expect(linkLabel("https://www.linkedin.com/in/someone")).toBe("LinkedIn");
    expect(linkLabel("https://twitter.com/someone")).toBe("X");
  });

  it("shows any other link as its address without a trailing slash", () => {
    expect(linkLabel("https://example.dev/")).toBe("example.dev");
    expect(linkLabel("https://example.dev/notes/")).toBe("example.dev/notes");
  });
});

describe("projectMeta", () => {
  it("joins the role, the year, and the tags", () => {
    expect(projectMeta({ role: "CTO", year: 2025, tags: ["cli", "rust"] })).toBe(
      "CTO · 2025 · cli · rust",
    );
  });

  it("shows only the year when there is no role and there are no tags", () => {
    expect(projectMeta({ year: 2024, tags: [] })).toBe("2024");
  });

  it("leaves out a year the project does not have", () => {
    expect(projectMeta({ tags: ["swift"] })).toBe("swift");
  });
});

describe("projectListMeta", () => {
  it("gives the role and the year, when known", () => {
    expect(projectListMeta({ role: "CTO", year: 2026 })).toEqual(["CTO", "2026"]);
    expect(projectListMeta({ year: 2026 })).toEqual(["2026"]);
    expect(projectListMeta({})).toEqual([]);
  });
});

describe("documentTitle", () => {
  it("appends the site's name", () => {
    expect(documentTitle("Some Project", "Eshan Shah")).toBe("Some Project · Eshan Shah");
  });

  it("does not repeat the site's name", () => {
    expect(documentTitle("Eshan Shah", "Eshan Shah")).toBe("Eshan Shah");
  });
});
