// Loads the content collections into the route table.
// Every page and generated file reads routes only through `getRoutes()`.
import { getCollection, getEntry } from "astro:content";

import { PROFILE_ID } from "../content.config.ts";
import { buildRoutes, type Route } from "./route-table.ts";

export { twinPathFor, type Route, type RouteKind } from "./route-table.ts";

export async function getRoutes(): Promise<Route[]> {
  const profile = await getEntry("profile", PROFILE_ID);
  if (!profile) {
    throw new Error("src/content/profile.yaml is missing or could not be parsed.");
  }
  const projects = await getCollection("projects");
  return buildRoutes({ profile: profile.data, projects });
}
