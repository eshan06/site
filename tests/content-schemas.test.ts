import { describe, expect, it } from "vitest";

import { experienceSchema, profileSchema, projectSchema } from "../src/lib/content-schemas.ts";

const profile = {
  name: "Fixture Person",
  handle: "fixture",
  byline: "Test byline.",
  intro: "An intro paragraph.",
  sameAs: ["https://github.com/eshan06"],
  avatar: "https://github.com/eshan06.png",
  launched: false,
};

const project = {
  title: "Alpha",
  summary: "Does alpha things.",
  order: 1,
  year: 2025,
  confirmed: false,
};

const role = {
  company: "Fixture Company",
  role: "Fixture Role",
  start: "2025-05",
  end: "2025-07",
  location: "Boston, MA",
  bullets: ["Did a thing."],
};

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

  it("accepts a role and no year", () => {
    const undated = { ...project, role: "Co-founder & CTO", year: undefined };
    expect(projectSchema.parse(undated)).toEqual({ ...undated, tags: [] });
  });

  it.each([
    ["a missing confirmed flag", { ...project, confirmed: undefined }],
    ["a confirmed flag that is a string", { ...project, confirmed: "yes" }],
    ["a missing order", { ...project, order: undefined }],
    ["an order below 1", { ...project, order: 0 }],
    ["a fractional order", { ...project, order: 1.5 }],
    ["a blank role", { ...project, role: " " }],
    ["a fractional year", { ...project, year: 2025.5 }],
    ["a year written as text", { ...project, year: "2025" }],
    ["a repo that is not a URL", { ...project, repo: "eshan06/alpha" }],
    ["an unknown field", { ...project, client: "someone" }],
  ])("rejects %s", (_, value) => {
    expect(projectSchema.safeParse(value).success).toBe(false);
  });
});

describe("experienceSchema", () => {
  it("accepts a role", () => {
    expect(experienceSchema.parse(role)).toEqual(role);
  });

  it("accepts a role that starts and ends in the same month", () => {
    const short = { ...role, end: role.start };
    expect(experienceSchema.parse(short)).toEqual(short);
  });

  it.each([
    ["a missing company", { ...role, company: undefined }],
    ["a blank role", { ...role, role: " " }],
    ["a month not written YYYY-MM", { ...role, start: "May 2025" }],
    ["a thirteenth month", { ...role, end: "2025-13" }],
    ["an end before the start", { ...role, start: "2025-07", end: "2025-05" }],
    ["no bullets", { ...role, bullets: [] }],
    ["a blank bullet", { ...role, bullets: [" "] }],
    ["an unknown field such as address", { ...role, address: "somewhere" }],
  ])("rejects %s", (_, value) => {
    expect(experienceSchema.safeParse(value).success).toBe(false);
  });
});
