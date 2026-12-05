import { defineCollection } from "astro:content";
import { file, glob } from "astro/loaders";
import { parse } from "yaml";

import { experienceSchema, profileSchema, projectSchema } from "./lib/content-schemas.ts";

/** The one entry id of the `profile` collection. */
export const PROFILE_ID = "profile";

const profile = defineCollection({
  // `profile.yaml` holds one profile at its top level; key it as one entry.
  loader: file("src/content/profile.yaml", {
    parser: (text) => ({ [PROFILE_ID]: parse(text) as Record<string, unknown> }),
  }),
  schema: profileSchema,
});

const projects = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/projects" }),
  schema: projectSchema,
});

const experience = defineCollection({
  // `experience.yaml` keys each role by an id, such as `amazon`.
  loader: file("src/content/experience.yaml", {
    parser: (text) => parse(text) as Record<string, Record<string, unknown>>,
  }),
  schema: experienceSchema,
});

export const collections = { profile, projects, experience };
