// Zod schemas for every piece of site content.
// `src/content.config.ts` applies them to the content collections, so bad data fails the build.
// The placeholder guard reuses `profileSchema` to read the `launched` flag.
import { z } from "astro/zod";

const text = z.string().trim().min(1);
const httpsUrl = z.url({ protocol: /^https$/ });

export const profileSchema = z.strictObject({
  /** Full name: the `Person.name` and the `/humans` title. */
  name: text,
  /** Handle: the `# eshan06` heading and `Person.alternateName`. */
  handle: z.string().regex(/^[a-z0-9-]+$/, "handle must be lowercase letters, digits, or dashes"),
  /** One-line bio shown under the name, and the summary of the home routes. */
  byline: text,
  /** One or two sentences for the human view. */
  intro: text,
  /** The school or organization the owner belongs to, for `Person.affiliation`. */
  affiliation: text.optional(),
  /** The owner's own public profiles, for `Person.sameAs`. */
  sameAs: z.array(httpsUrl).min(1),
  /** Avatar image URL, for `Person.image`. */
  avatar: httpsUrl,
  /** `true` once real content replaces every placeholder; production builds then refuse placeholders. */
  launched: z.boolean(),
});

export type Profile = z.infer<typeof profileSchema>;

export const projectSchema = z.strictObject({
  title: text,
  /** One line about the project. */
  summary: text,
  /** Where the project sits in every project list: 1 comes first. */
  order: z.int().min(1),
  /** The owner's role on the project, such as `Co-founder & CTO`. */
  role: text.optional(),
  year: z.int().min(2000).max(2100).optional(),
  repo: httpsUrl.optional(),
  live: httpsUrl.optional(),
  tags: z.array(text).default([]),
  /** Only a project the owner approved for this public site may set this to `true`. */
  confirmed: z.boolean(),
});

export type ProjectData = z.infer<typeof projectSchema>;

/** A month written `YYYY-MM`, such as `2026-05`. */
const month = z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, "a month must be written YYYY-MM");

/** One role from the owner's own work experience, as the owner wrote it. */
export const experienceSchema = z
  .strictObject({
    company: text,
    role: text,
    /** The first month of the role. */
    start: month,
    /** The last month of the role. */
    end: month,
    /** City and region only; never a street address (see AGENTS.md). */
    location: text,
    bullets: z.array(text).min(1),
  })
  .refine((entry) => entry.start <= entry.end, {
    message: "a role cannot end before it starts",
    path: ["end"],
  });

export type ExperienceData = z.infer<typeof experienceSchema>;
