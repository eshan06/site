// The Markdown twin of every page: `/index.md` for `/` and `/humans`, `/<path>.md` for the rest.
import type { APIRoute, GetStaticPaths } from "astro";

import { twinDocument, twinRoutes } from "../lib/agent-files.ts";
import { getRoutes, type Route } from "../lib/routes.ts";

export const getStaticPaths = (async () => {
  const routes = await getRoutes();
  return twinRoutes(routes).map((route) => ({
    params: { twin: route.twinPath.replace(/^\//, "").replace(/\.md$/, "") },
    props: { route },
  }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props, site }) => {
  if (!site) throw new Error("astro.config.mjs must set `site`: twins use absolute links.");
  const { route } = props as { route: Route };
  const updated = new Date().toISOString().slice(0, 10);
  return new Response(twinDocument(route, site.origin, updated), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
