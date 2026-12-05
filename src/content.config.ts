import { defineCollection } from "astro:content";
import { file, glob } from "astro/loaders";
import { parse } from "yaml";

import { profileSchema, projectSchema } from "./lib/content-schemas.ts";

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

export const collections = { profile, projects };
