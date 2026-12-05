// `/llms-full.txt`: every Markdown twin in one file, in `llms.txt` order.
import type { APIRoute } from "astro";

import { llmsFullTxt } from "../lib/agent-files.ts";
import { getAgentFileInput } from "../lib/routes.ts";

export const GET: APIRoute = async ({ site }) =>
  new Response(llmsFullTxt(await getAgentFileInput(site)), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
