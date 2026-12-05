// Loads the content collections into the route table.
// Every page and generated file reads routes only through `getRoutes()`.
import { getCollection, getEntry } from "astro:content";

import { PROFILE_ID } from "../content.config.ts";
import type { AgentFileInput } from "./agent-files.ts";
import type { Profile } from "./content-schemas.ts";
import { buildRoutes, type Route } from "./route-table.ts";

export { twinPathFor, type Route, type RouteKind } from "./route-table.ts";

async function getProfile(): Promise<Profile> {
  const profile = await getEntry("profile", PROFILE_ID);
  if (!profile) {
    throw new Error("src/content/profile.yaml is missing or could not be parsed.");
  }
  return profile.data;
}

export async function getRoutes(): Promise<Route[]> {
  const projects = await getCollection("projects");
  return buildRoutes({ profile: await getProfile(), projects });
}

/** Everything the agent files are built from. `site` is Astro's `site` config. */
export async function getAgentFileInput(site: URL | undefined): Promise<AgentFileInput> {
  if (!site) throw new Error("astro.config.mjs must set `site`: agent files use absolute links.");
  return {
    routes: await getRoutes(),
    profile: await getProfile(),
    site: site.origin,
  };
}
