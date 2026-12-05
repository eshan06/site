// `/sitemap.xml`: every HTML page in the route table.
import type { APIRoute } from "astro";

import { sitemapXml } from "../lib/agent-files.ts";
import { getAgentFileInput } from "../lib/routes.ts";

export const GET: APIRoute = async ({ site }) => {
  const { routes, site: origin } = await getAgentFileInput(site);
  return new Response(sitemapXml(routes, origin), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
