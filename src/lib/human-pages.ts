// Loads what the human view renders.
// The route table decides which pages exist; the content collections supply their details.
import { getCollection, getEntry, type CollectionEntry } from "astro:content";

import { PROFILE_ID } from "../content.config.ts";
import type { Profile } from "./content-schemas.ts";
import { sortedExperience, type ExperienceEntry } from "./route-table.ts";
import { getRoutes, type Route } from "./routes.ts";

export interface ProjectPage {
  route: Route;
  entry: CollectionEntry<"projects">;
}

export interface HumanHome {
  profile: Profile;
  route: Route;
  /** The owner's work experience, newest role first. */
  experience: ExperienceEntry[];
  projects: ProjectPage[];
}

export async function getProfile(): Promise<Profile> {
  const profile = await getEntry("profile", PROFILE_ID);
  if (!profile) {
    throw new Error("src/content/profile.yaml is missing or could not be parsed.");
  }
  return profile.data;
}

/** Every project page, in route-table order. */
export async function getProjectPages(): Promise<ProjectPage[]> {
  const routes = (await getRoutes()).filter((route) => route.kind === "project");
  return Promise.all(
    routes.map(async (route) => {
      const slug = slugOf(route);
      const entry = await getEntry("projects", slug);
      if (!entry) throw new Error(`The route table lists ${route.path}, but no project "${slug}".`);
      return { route, entry };
    }),
  );
}

export async function getHumanHome(): Promise<HumanHome> {
  const routes = await getRoutes();
  const route = routes.find((candidate) => candidate.kind === "human-home");
  if (!route) throw new Error("The route table has no /humans route.");
  return {
    profile: await getProfile(),
    route,
    experience: sortedExperience(await getCollection("experience")),
    projects: await getProjectPages(),
  };
}

/** `getStaticPaths` for `src/pages/projects/[slug].astro`. */
export async function getProjectPaths() {
  const pages = await getProjectPages();
  return pages.map((page) => ({ params: { slug: slugOf(page.route) }, props: page }));
}

function slugOf(route: Route): string {
  const slug = route.path.split("/").at(-1);
  if (!slug) throw new Error(`Project route ${route.path} has no slug.`);
  return slug;
}
