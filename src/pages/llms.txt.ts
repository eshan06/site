// `/llms.txt`: the site index for agents, generated from the route table.
import type { APIRoute } from "astro";

import { llmsTxt } from "../lib/agent-files.ts";
import { getAgentFileInput } from "../lib/routes.ts";

export const GET: APIRoute = async ({ site }) =>
  new Response(llmsTxt(await getAgentFileInput(site)), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
