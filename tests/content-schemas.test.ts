import { describe, expect, it } from "vitest";

import { profileSchema, projectSchema } from "../src/lib/content-schemas.ts";

const profile = {
  name: "Fixture Person",
  handle: "fixture",
  byline: "Test byline.",
  intro: "An intro paragraph.",
  sameAs: ["https://github.com/eshan06"],
  avatar: "https://github.com/eshan06.png",
  launched: false,
};

const project = { title: "Alpha", summary: "Does alpha things.", year: 2025, confirmed: false };

describe("profileSchema", () => {
  it("accepts a complete profile", () => {
    expect(profileSchema.parse(profile)).toEqual(profile);
  });

  it("accepts an affiliation", () => {
    const withAffiliation = { ...profile, affiliation: "Fixture University" };
    expect(profileSchema.parse(withAffiliation)).toEqual(withAffiliation);
  });

  it.each([
    ["a missing name", { ...profile, name: undefined }],
    ["a blank byline", { ...profile, byline: "  " }],
    ["a blank affiliation", { ...profile, affiliation: " " }],
    ["a tagline, which the profile no longer has", { ...profile, tagline: "A fixture profile." }],
    ["a handle with capitals", { ...profile, handle: "Eshan06" }],
    ["no sameAs links", { ...profile, sameAs: [] }],
    ["a non-https link", { ...profile, sameAs: ["http://github.com/eshan06"] }],
    ["a launched flag that is not a boolean", { ...profile, launched: "no" }],
    ["an unknown field such as email", { ...profile, email: "someone" }],
  ])("rejects %s", (_, value) => {
    expect(profileSchema.safeParse(value).success).toBe(false);
  });
});

describe("projectSchema", () => {
  it("accepts a project and defaults tags to none", () => {
    expect(projectSchema.parse(project)).toEqual({ ...project, tags: [] });
  });

  it.each([
    ["a missing confirmed flag", { ...project, confirmed: undefined }],
    ["a confirmed flag that is a string", { ...project, confirmed: "yes" }],
    ["a fractional year", { ...project, year: 2025.5 }],
    ["a year written as text", { ...project, year: "2025" }],
    ["a repo that is not a URL", { ...project, repo: "eshan06/alpha" }],
    ["an unknown field", { ...project, client: "someone" }],
  ])("rejects %s", (_, value) => {
    expect(projectSchema.safeParse(value).success).toBe(false);
  });
});
