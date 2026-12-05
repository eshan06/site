// `/robots.txt`: every crawler is welcome, and AI agents are named with a Content-Signal line.
import type { APIRoute } from "astro";

import { robotsTxt } from "../lib/agent-files.ts";

export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error("astro.config.mjs must set `site`: robots.txt links the sitemap.");
  return new Response(robotsTxt(site.origin), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
