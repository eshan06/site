// Words for the agent view on `/` (approved prototype 05).
// Kept free of Astro so they can be unit tested; the page takes the name and byline from the profile.
import type { Profile } from "./content-schemas.ts";

/** The line under the `# <name>` heading. */
export const MADE_FOR = "made for agents";

/**
 * The files agents read, listed under the heading as bare links. `/index.md` is the home page's
 * Markdown twin; the page passes its route's twin path so the list follows the route table.
 */
export function agentFiles(homeTwin: string): string[] {
  return ["/llms.txt", "/llms-full.txt", homeTwin, "/sitemap.xml", "/robots.txt"];
}

/** The page's meta description. */
export function agentDescription(profile: Pick<Profile, "name" | "byline">): string {
  return `${profile.name}, ${MADE_FOR}. ${profile.byline}`;
}
