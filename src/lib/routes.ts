// Loads the content collections into the route table.
// Every page and generated file reads routes only through `getRoutes()`.
import { getCollection, getEntry } from "astro:content";
import type { Graph } from "schema-dts";

import { PROFILE_ID } from "../content.config.ts";
import type { AgentFileInput } from "./agent-files.ts";
import type { Profile } from "./content-schemas.ts";
import { siteGraph } from "./json-ld.ts";
import { buildRoutes, publishedProjects, type Route } from "./route-table.ts";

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

/** The site origin from Astro's `site` config, which absolute links and JSON-LD `@id`s need. */
export function siteOrigin(site: URL | undefined): string {
  if (!site) throw new Error("astro.config.mjs must set `site`: agent files use absolute links.");
  return site.origin;
}

/** Everything the agent files are built from. `site` is Astro's `site` config. */
export async function getAgentFileInput(site: URL | undefined): Promise<AgentFileInput> {
  return {
    routes: await getRoutes(),
    profile: await getProfile(),
    site: siteOrigin(site),
  };
}

/** The JSON-LD graph of the route at `path`. `site` is Astro's `site` config. */
export async function getRouteJsonLd(path: string, site: URL | undefined): Promise<Graph> {
  const route = (await getRoutes()).find((candidate) => candidate.path === path);
  if (!route) throw new Error(`The route table has no ${path} route.`);
  return route.toJsonLd(siteOrigin(site));
}

/** The JSON-LD graph of a page that is not a route, such as the 404: the owner and the site. */
export async function getSiteJsonLd(site: URL | undefined): Promise<Graph> {
  const projects = publishedProjects(await getCollection("projects"));
  return siteGraph(await getProfile(), projects, siteOrigin(site));
}
